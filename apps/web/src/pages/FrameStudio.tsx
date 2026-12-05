import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from '../api';
import {
  clampCell,
  drawStudioPreview,
  evenCells,
  processArtwork,
  sampleDominantGreen,
  type CellRect
} from '../admin/frameStudio';
import type { FrameOverlayDto } from '../api';
import { ErrorBanner } from '../booth/ui';

/**
 * Frame Studio — the operator's workshop for overlay frames.
 *
 * Upload a strip artwork with chroma-keyed windows (Gemini output works out of
 * the box): the browser keys the green out, finds the four window holes, and
 * maps the photos straight into them at render time. The operator can then
 * nudge any of the four slots until the strip sits perfectly inside the art —
 * no code changes, no rebuilds.
 */

interface Artwork {
  name: string;
  source: ImageData;
  /** The untouched file, kept so re-keying always starts from clean pixels. */
  originalSource: ImageData;
  /** True when editing an already-keyed frame from disk (no re-key applied). */
  alreadyKeyed: boolean;
  /** The id of an existing frame being edited, or null for a fresh upload. */
  editingId: string | null;
}

const stripRatio = 3200 / 1080;

/** Turns an artwork filename into a guest-friendly Thai-safe slug candidate. */
const suggestedFrameName = (fileName: string): string => {
  const stem = fileName.replace(/\.(png|jpe?g|webp)$/i, '');
  // AI-bootcamp artefacts buy us nothing here — drop generator prefixes so
  // the default label reads like a real collection piece, not a dump filename.
  const cleaned = stem
    .replace(/^Gemini[\s_-]*Generated[\s_-]*Image[\s_-]*/i, '')
    .replace(/^Gemini[\s_-]*/i, '')
    .replace(/^AI[\s_-]*/i, '')
    .replace(/^frames?[\s_-]*/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  return (cleaned || stem).slice(0, 60);
};

export function FrameStudio({
  adminKey,
  framesEnabled,
  onToggleFramesEnabled
}: {
  adminKey: string;
  framesEnabled?: boolean;
  onToggleFramesEnabled?: (enabled: boolean) => void;
}) {
  const [frames, setFrames] = useState<FrameOverlayDto[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bulkImport, setBulkImport] = useState<{ total: number; done: number; results: Array<{ name: string; ok: boolean }> } | null>(null);

  const [artwork, setArtwork] = useState<Artwork | null>(null);
  const [keyEnabled, setKeyEnabled] = useState(true);
  const [keyColor, setKeyColor] = useState<[number, number, number]>([0, 255, 0]);
  const [tolerance, setTolerance] = useState(90);
  const [pickingKey, setPickingKey] = useState(false);
  const [name, setName] = useState('');
  const [cells, setCells] = useState<CellRect[]>(evenCells());
  const [detectedCells, setDetectedCells] = useState<CellRect[]>(evenCells());
  const [processedSource, setProcessedSource] = useState<ImageData | null>(null);
  const [processedPng, setProcessedPng] = useState<string | null>(null);

  const artworkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const processedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refresh = useCallback(async () => {
    try {
      const { frames: list } = await api.adminListFrames(adminKey);
      setFrames([...list].sort((a, b) => a.sort - b.sort || a.createdAt.localeCompare(b.createdAt)));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'โหลดรายการกรอบไม่ได้');
    }
  }, [adminKey]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /* --- Re-key whenever the artwork, key colour or tolerance changes --- */
  useEffect(() => {
    if (!artwork) return;
    const timer = setTimeout(() => {
      setBusy(true);
      try {
        const { imageData, windows } = processArtwork(
          artwork.originalSource,
          keyEnabled ? keyColor : null,
          tolerance
        );
        setProcessedSource(imageData);
        setDetectedCells(windows);
        // A freshly uploaded artwork starts life on the detected geometry.
        // The operator's manual nudges survive re-keying.
        if (!artwork.alreadyKeyed) setCells(windows);
      } finally {
        setBusy(false);
      }
    }, 150);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artwork, keyEnabled, keyColor, tolerance]);

  /* --- Bake the PNG once per processed image, not per slider tick --- */
  useEffect(() => {
    if (!processedSource) return;
    const canvas = processedCanvasRef.current ?? document.createElement('canvas');
    processedCanvasRef.current = canvas;
    canvas.width = processedSource.width;
    canvas.height = processedSource.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.putImageData(processedSource, 0, 0);
    setProcessedPng(canvas.toDataURL('image/png'));
  }, [processedSource]);

  /* --- Live composite preview --- */
  useEffect(() => {
    const target = previewCanvasRef.current;
    if (!target) return;
    const source = processedSource;
    const overlay = processedCanvasRef.current;
    drawStudioPreview(target, cells, source ? overlay : null);
  }, [cells, processedSource]);


  const handleBulkImport = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    setError(null);
    setNote(null);
    setBulkImport({ total: files.length, done: 0, results: [] });

    const results: Array<{ name: string; ok: boolean }> = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i]!;
      if (!file.type.startsWith('image/')) {
        results.push({ name: file.name, ok: false });
        setBulkImport({ total: files.length, done: i + 1, results: [...results] });
        continue;
      }
      try {
        const bitmap = await createImageBitmap(file);
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('canvas ไม่ได้');
        ctx.drawImage(bitmap, 0, 0);
        const source = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const key = sampleDominantGreen(source);
        const { imageData: keyed, windows } = processArtwork(source, key, key ? 90 : 0);
        // Bake keyed PNG
        const outCanvas = document.createElement('canvas');
        outCanvas.width = keyed.width;
        outCanvas.height = keyed.height;
        const outCtx = outCanvas.getContext('2d');
        if (!outCtx) throw new Error('canvas ไม่ได้');
        outCtx.putImageData(keyed, 0, 0);
        const pngDataUrl = outCanvas.toDataURL('image/png');
        const name = suggestedFrameName(file.name);
        await api.adminCreateFrame(adminKey, { name, cells: windows, image: pngDataUrl });
        results.push({ name, ok: true });
        bitmap.close();
      } catch (cause) {
        console.warn('bulk import failed for', file.name, cause);
        results.push({ name: file.name, ok: false });
      }
      setBulkImport({ total: files.length, done: i + 1, results: [...results] });
    }

    setBusy(false);
    setBulkImport(null);
    const okCount = results.filter(r => r.ok).length;
    if (okCount > 0) {
      setNote(`นำเข้า ${okCount} กรอบสำเร็จ${results.length > okCount ? ` (${results.length - okCount} ไฟล์ไม่สำเร็จ)` : ''}`);
      await refresh();
    } else {
      setError('นำเข้าไม่สำเร็จเลย — ลองใช้ไฟล์ PNG/JPEG');
    }
  };

  const loadFile = async (file: File) => {
    setError(null);
    setNote(null);
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('เบราว์เซอร์ไม่รองรับการอ่านรูป');
      ctx.drawImage(bitmap, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const dominant = sampleDominantGreen(imageData);
      setKeyColor(dominant ?? [0, 255, 0]);
      setKeyEnabled(Boolean(dominant));
      setTolerance(90);
      setName(suggestedFrameName(file.name));
      setArtwork({ name: file.name, source: imageData, originalSource: imageData, alreadyKeyed: false, editingId: null });
      setCells(evenCells());
      bitmap.close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'อ่านไฟล์นี้ไม่ได้');
    }
  };


  const startEdit = async (frame: FrameOverlayDto) => {
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      const response = await fetch(frame.fileUrl, { cache: 'no-cache' });
      if (!response.ok) throw new Error('โหลดไฟล์กรอบไม่ได้');
      const bitmap = await createImageBitmap(await response.blob());
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('เบราว์เซอร์ไม่รองรับการอ่านรูป');
      ctx.drawImage(bitmap, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      setArtwork({ name: frame.name, source: imageData, originalSource: imageData, alreadyKeyed: true, editingId: frame.id });
      setKeyEnabled(false);
      setName(frame.name);
      setCells(frame.cells.map(cell => ({ ...cell })));
      setProcessedSource(imageData);
      setDetectedCells(frame.cells.map(cell => ({ ...cell })));
      bitmap.close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'เปิดกรอบนี้ไม่ได้');
    } finally {
      setBusy(false);
    }
  };

  const closeStudio = () => {
    setArtwork(null);
    setProcessedSource(null);
    setProcessedPng(null);
    setPickingKey(false);
  };

  const save = async () => {
    if (!artwork || !processedPng) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError('ตั้งชื่อกรอบก่อนบันทึก');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (artwork.editingId) {
        await api.adminUpdateFrame(adminKey, artwork.editingId, { name: trimmed, cells });
        setNote(`บันทึก "${trimmed}" แล้ว`);
      } else {
        await api.adminCreateFrame(adminKey, { name: trimmed, cells, image: processedPng });
        setNote(`เพิ่มกรอบ "${trimmed}" แล้ว — ลูกค้าเลือกใช้ได้ทันที`);
      }
      closeStudio();
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'บันทึกไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (frame: FrameOverlayDto) => {
    if (!window.confirm(`ลบกรอบ "${frame.name}" ?`)) return;
    setBusy(true);
    setError(null);
    try {
      await api.adminDeleteFrame(adminKey, frame.id);
      setNote(`ลบ "${frame.name}" แล้ว`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'ลบไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleEnabled = async (frame: FrameOverlayDto) => {
    setBusy(true);
    setError(null);
    try {
      await api.adminUpdateFrame(adminKey, frame.id, { enabled: !frame.enabled });
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'อัปเดตไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  const updateCell = (index: number, patch: Partial<CellRect>) => {
    setCells(current => current.map((cell, i) => (i === index ? clampCell({ ...cell, ...patch }) : cell)));
  };

  const pickKeyFromPreview = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (!pickingKey || !artwork) return;
    const canvas = artworkCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((event.clientX - rect.left) / rect.width) * canvas.width);
    const y = Math.floor(((event.clientY - rect.top) / rect.height) * canvas.height);
    const data = canvas.getContext('2d')?.getImageData(x, y, 1, 1)?.data;
    if (data) {
      setKeyColor([data[0]!, data[1]!, data[2]!]);
      setKeyEnabled(true);
      setPickingKey(false);
    }
  };

  // Draw the raw artwork once per artwork (used for key picking).
  useEffect(() => {
    const canvas = artworkCanvasRef.current;
    if (!canvas || !artwork) return;
    canvas.width = artwork.source.width;
    canvas.height = artwork.source.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const offscreen = document.createElement('canvas');
    offscreen.width = artwork.originalSource.width;
    offscreen.height = artwork.originalSource.height;
    offscreen.getContext('2d')?.putImageData(artwork.originalSource, 0, 0);
    ctx.drawImage(offscreen, 0, 0);
  }, [artwork]);

  /* --- render --- */
  const inStudio = artwork !== null;

  return (
    <section className="settings-card" aria-labelledby="card-frames-title">
      <header className="settings-card-header">
        <span className="settings-card-icon" aria-hidden="true">🖼</span>
        <div>
          <h2 id="card-frames-title">อัปโหลดกรอบ</h2>
          <p>อัปโหลดกรอบของงานนี้ — สร้างด้วย AI · ลูกค้าจะเลือกใช้ได้</p>
        </div>
      </header>

      <div className="frame-studio-steps" aria-hidden="true">
        <span><b>1</b> อัปโหลดกรอบ</span>
        <span><b>2</b> จัดรูปให้พอดี</span>
        <span><b>3</b> บันทึกให้ลูกค้าใช้</span>
      </div>

      <label className="settings-switch-card">
        <div className="settings-switch-text">
          <strong>เปิดให้ลูกค้าเลือกกรอบที่อัปโหลด</strong>
          <small>ปิดแล้ว กลับฝั่งลูกค้าจะไม่เห็นแท็บคอลเลกชัน และรูปที่ถ่ายจะไม่ใช้กรอบที่อัปโหลด</small>
        </div>
        <div className="settings-switch">
          <input
            type="checkbox"
            checked={framesEnabled !== false}
            onChange={event => onToggleFramesEnabled?.(event.target.checked)}
            aria-label="เปิดให้ลูกค้าเลือกกรอบที่อัปโหลด"
          />
          <span className="settings-switch-slider" aria-hidden="true" />
        </div>
      </label>

      {error && <ErrorBanner message={error} onClose={() => setError(null)} />}
      <small className="settings-hint frame-studio-footnote">
        💡 ลูกค้าเลือกใช้กรอบคลาสสิก (ลายดาว หัวใจ จุด) ได้เสมอ ไม่ต้องเลือกกรอบนี้ก็ได้
      </small>
      {note && <div className="settings-stats-toast" role="status">{note}</div>}

      {!inStudio && (
        <>
          <div className="settings-field">
            <label className="settings-field-label" htmlFor="frame-upload-input">เพิ่มกรอบใหม่</label>
            <div className="settings-logo-actions">
              <label className="pb-btn pb-btn--secondary pb-btn--sm settings-logo-upload-button">
                + อัปโหลดทีละกรอบ (PNG/JPEG)
                <input
                  id="frame-upload-input"
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={event => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = '';
                    if (file) void loadFile(file);
                  }}
                />
              </label>
              <label className="pb-btn pb-btn--ghost pb-btn--sm settings-logo-upload-button">
                + อัปโหลดหลายไฟล์พร้อมกัน
                <input
                  id="frame-bulk-input"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  onChange={event => {
                    const files = Array.from(event.currentTarget.files ?? []);
                    event.currentTarget.value = '';
                    if (files.length) void handleBulkImport(files);
                  }}
                />
              </label>
            </div>
            {bulkImport && (
              <div className="frame-studio-bulk-progress" aria-live="polite">
                <div className="frame-studio-bulk-bar">
                  <div className="frame-studio-bulk-fill" style={{ width: `${(bulkImport.done / bulkImport.total) * 100}%` }} />
                </div>
                <span className="frame-studio-bulk-text">กำลังนำเข้า {bulkImport.done}/{bulkImport.total} …</span>
              </div>
            )}
            <small className="settings-hint">
              กรอบพื้นเขียวล้วน (ลายที่สร้างด้วย AI) ใช้ได้ทันที — ระบบลบเขียวและจับช่องให้เอง
            </small>
          </div>

          <div className="settings-field">
            <label className="settings-field-label">
              กรอบที่อัปโหลดแล้ว {frames.length > 0 ? `(${frames.length})` : ''}
            </label>
            {frames.length === 0 ? (
              <p className="settings-hint">ยังไม่มีกรอบ — อัปโหลดกรอบแรก</p>
            ) : (
              <div className="frame-studio-list">
                {frames.map(frame => (
                  <div key={frame.id} className={`frame-studio-item ${frame.enabled ? '' : 'is-disabled'}`}>
                    <div className="frame-studio-thumb" aria-hidden="true">
                      <img src={frame.fileUrl} alt="" loading="lazy" />
                    </div>
                    <div className="frame-studio-meta">
                      <strong>{frame.name}</strong>
                      <span className={`frame-studio-status ${frame.enabled ? 'is-on' : 'is-off'}`}>{frame.enabled ? '● ลูกค้าเห็น' : '● ซ่อนไว้'}</span>
                    </div>
                    <div className="frame-studio-actions">
                      <button type="button" className="pb-btn pb-btn--ghost pb-btn--sm" onClick={() => void startEdit(frame)} disabled={busy}>แก้รูป</button>
                      <button type="button" className="pb-btn pb-btn--ghost pb-btn--sm" onClick={() => void handleToggleEnabled(frame)} disabled={busy}>{frame.enabled ? 'ซ่อน' : 'แสดง'}</button>
                      <button type="button" className="pb-btn pb-btn--ghost pb-btn--sm" onClick={() => void handleDelete(frame)} disabled={busy}>ลบ</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {inStudio && (
        <div className="frame-studio-layout">
          {/* Left: the raw artwork (for key picking) and the live composite */}
          <div className="frame-studio-previews">
            <div className="frame-studio-preview-block">
              <span className="frame-studio-preview-label">ภาพต้นฉบับ (คลิกเพื่อเลือกสีพื้น)</span>
              <canvas
                ref={artworkCanvasRef}
                className={`frame-studio-canvas ${pickingKey ? 'is-picking' : ''}`}
                onClick={pickKeyFromPreview}
                aria-label="ภาพต้นฉบับกรอบ"
              />
              <div className="frame-studio-key-row">
                <label className="frame-studio-toggle">
                  <input type="checkbox" checked={keyEnabled} onChange={event => setKeyEnabled(event.target.checked)} disabled={busy} />
                  ลบสีพื้น (chroma key)
                </label>
                {keyEnabled && (
                  <>
                    <span className="frame-studio-swatch" style={{ background: `rgb(${keyColor[0]} ${keyColor[1]} ${keyColor[2]})` }} title="สีพื้นที่จะลบ" />
                    <button type="button" className={`pb-btn pb-btn--ghost pb-btn--sm ${pickingKey ? 'is-active' : ''}`} onClick={() => setPickingKey(value => !value)}>{pickingKey ? 'กำลังเลือกจุด…' : 'เลือกสีเอง'}</button>
                  </>
                )}
              </div>
              {keyEnabled && (
                <label className="frame-studio-tolerance">
                  ความไวของการลบสี: {tolerance}
                  <input type="range" min={20} max={160} step={2} value={tolerance} onChange={event => setTolerance(Number(event.target.value))} disabled={busy} />
                </label>
              )}
            </div>

            <div className="frame-studio-preview-block">
              <span className="frame-studio-preview-label">ตัวอย่างจริง (รูปทดสอบลงกรอบ)</span>
              <canvas ref={previewCanvasRef} className="frame-studio-canvas" width={216} height={Math.round(216 * stripRatio)} aria-label="ตัวอย่างการวางรูปในกรอบ" />
            </div>
          </div>

          {/* Right: name, geometry sliders, actions */}
          <div className="frame-studio-controls">
            <div className="settings-field">
              <label className="settings-field-label" htmlFor="frame-name-input">ชื่อกรอบ (ชื่อที่ลูกค้าจะเห็น)</label>
              <input id="frame-name-input" type="text" className="settings-input" maxLength={80} autoFocus value={name} onChange={event => setName(event.target.value)} placeholder="เช่น กระต่ายพิกเซล ชมพู" />
            </div>

            {cells.map((cell, index) => (
              <fieldset key={index} className="frame-studio-slot">
                <legend>ช่องที่ {index + 1}</legend>
                {(['x', 'y', 'width', 'height'] as const).map(axis => (
                  <label key={axis} className="frame-studio-slider">
                    <span>{axis === 'x' ? 'ซ้าย ↔' : axis === 'y' ? 'บน ↕' : axis === 'width' ? 'กว้าง' : 'สูง'}</span>
                    <input type="range" min={0} max={1000} step={2} value={Math.round(cell[axis] * 1000)} onChange={event => updateCell(index, { [axis]: Number(event.target.value) / 1000 })} disabled={busy} aria-label={`ช่องที่ ${index + 1} ${axis}`} />
                    <span className="frame-studio-value">{Math.round(cell[axis] * 1000) / 10}%</span>
                  </label>
                ))}
              </fieldset>
            ))}

            <div className="frame-studio-actions">
              <button type="button" className="pb-btn pb-btn--ghost pb-btn--sm" onClick={() => setCells(detectedCells.map(cell => ({ ...cell })))} disabled={busy}>↺ รีเซ็ตจากที่ระบบจับได้</button>
              <button type="button" className="pb-btn pb-btn--ghost pb-btn--sm" onClick={() => setCells(evenCells())} disabled={busy}>↺ ตำแหน่งมาตรฐาน</button>
            </div>
            <div className="frame-studio-actions">
              <button type="button" className="pb-btn pb-btn--secondary pb-btn--sm" onClick={closeStudio} disabled={busy}>ยกเลิก</button>
              <button type="button" className="pb-btn pb-btn--primary pb-btn--sm" onClick={() => void save()} disabled={busy || !name.trim()} title={!name.trim() ? 'ตั้งชื่อกรอบก่อนบันทึก' : undefined}>{artwork.editingId ? 'บันทึกการแก้ไข' : 'บันทึกกรอบ'}</button>
              {!name.trim() && <small className="settings-hint">ยังไม่ได้ตั้งชื่อกรอบ — กรุณาตั้งชื่อก่อนบันทึก</small>}
            </div>
            <small className="settings-hint">
              {artwork.editingId ? 'กำลังแก้ไขกรอบที่มีอยู่ — ตำแหน่งและชื่อเท่านั้น' : 'กรอบที่บันทึกแล้วจะโผล่ในตัวเลือกของลูกค้าทันที'}
            </small>
          </div>
        </div>
      )}
    </section>
  );
}
