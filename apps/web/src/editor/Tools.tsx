import { useEffect, useState } from 'react';
import { useBoothStore } from '../booth/store';
import { loadFrames, type FrameOverlay } from '../frames';
import {
  decodePattern,
  defaultPattern,
  encodePattern,
  INK_COLORS,
  PAPER_COLORS,
  patternName,
  PATTERN_PRESETS,
  PATTERN_SHAPES,
  patternPreviewCss,
  SIZES,
  SOLID_COLORS,
  type PatternPreset,
  type PatternSpec
} from './backgrounds';

/**
 * Frame & background picker.
 *
 * The booth decorates with exactly one real value, `backgroundColor`, which is
 * either a flat hex colour or a recolourable pattern. The sidebar exposes that
 * one value through three clearly separated groups — ready-made frames, flat
 * colours, and a custom pattern editor — instead of inventing settings the
 * renderer cannot honour.
 */
export function BackgroundTool() {
  const store = useBoothStore();
  // The admin can switch the whole uploaded-frame system off; in that case the
  // collection tab and the picker disappear entirely.
  const framesEnabled = store.config?.framesEnabled !== false;
  const current = store.backgroundColor;
  const [tab, setTab] = useState<'collection' | 'frames' | 'colors' | 'custom'>('frames');
  const [spec, setSpec] = useState<PatternSpec>(() => decodePattern(current) ?? defaultPattern());
  const [frameOverlays, setFrameOverlays] = useState<FrameOverlay[]>([]);

  useEffect(() => {
    let alive = true;
    if (!framesEnabled) {
      // The admin has switched the uploaded-frame system off — drop any cached
      // frames so the picker can't leak stale ones.
      setFrameOverlays([]);
      return () => {
        alive = false;
      };
    }
    void loadFrames().then(catalog => {
      if (alive) {
        setFrameOverlays(catalog.frames);
        // Land the guest on the collection tab when there is something to show.
        if (catalog.frames.length > 0) setTab(current => (current === 'frames' ? 'collection' : current));
      }
    });
    return () => {
      alive = false;
    };
  }, [framesEnabled]);

  // Follow the store when the guest changes the background from somewhere else
  // (the launcher default, or a restored session) without fighting their edits.
  useEffect(() => {
    const next = decodePattern(current);
    if (next) setSpec(next);
  }, [current]);

  const apply = (patch: Partial<PatternSpec>) => {
    const next = { ...spec, ...patch };
    setSpec(next);
    store.setBackgroundColor(encodePattern(next));
    // Picking any classic background means the admin frame is no longer in use —
    // the admin frame IS the frame, not a decoration on top of another one.
    store.setFrameOverlay(null);
  };

  const useSolid = (value: string) => {
    store.setBackgroundColor(value);
    store.setFrameOverlay(null);
  };
  const isSolid = SOLID_COLORS.some(colour => colour.value.toLowerCase() === current.toLowerCase());

  // Check which preset matches current selection
  const decodedCurrent = decodePattern(current);
  const activePreset = PATTERN_PRESETS.find(p => {
    if (p.spec) {
      if (!decodedCurrent) return false;
      return (
        decodedCurrent.shape === p.spec.shape &&
        decodedCurrent.ink.toLowerCase() === p.spec.ink.toLowerCase() &&
        decodedCurrent.paper.toLowerCase() === p.spec.paper.toLowerCase() &&
        decodedCurrent.size === p.spec.size
      );
    }
    return current.toLowerCase() === p.value.toLowerCase();
  });

  const handleSelectPreset = (preset: PatternPreset) => {
    if (preset.spec) {
      setSpec(preset.spec);
      store.setBackgroundColor(encodePattern(preset.spec));
    } else {
      store.setBackgroundColor(preset.value);
    }
    store.setFrameOverlay(null);
  };

  const paperName = (val: string) => PAPER_COLORS.find(p => p.value.toLowerCase() === val.toLowerCase())?.name ?? val;
  const inkName = (val: string) => INK_COLORS.find(i => i.value.toLowerCase() === val.toLowerCase())?.name ?? val;
  const framePresets = PATTERN_PRESETS.filter(preset => preset.spec);

  const currentLabel = activePreset
    ? activePreset.name
    : isSolid
      ? `สีพื้น ${current.toUpperCase()}`
      : `ลาย${patternName(spec.shape)} (${paperName(spec.paper)} + ${inkName(spec.ink)})`;

  const selectedOverlay = frameOverlays.find(frame => frame.id === store.frameOverlay) ?? null;
  const selectionLabel = tab === 'collection'
    ? (selectedOverlay ? selectedOverlay.name : 'ไม่ใส่กรอบ')
    : currentLabel;

  const handleRandomize = () => {
    // Generate a truly random, unique custom pattern combination that differs from current
    let nextSpec: PatternSpec;
    let attempts = 0;
    do {
      const shape = PATTERN_SHAPES[Math.floor(Math.random() * PATTERN_SHAPES.length)]?.id ?? 'stars';
      const paper = PAPER_COLORS[Math.floor(Math.random() * PAPER_COLORS.length)]?.value ?? '#ffffff';

      // Filter out ink colors that match or clash with paper
      const availableInks = INK_COLORS.filter(ink => ink.value.toLowerCase() !== paper.toLowerCase());
      const ink = availableInks[Math.floor(Math.random() * availableInks.length)]?.value ?? '#18181b';

      const sizeChoice = SIZES[Math.floor(Math.random() * SIZES.length)]?.value ?? 28;

      nextSpec = { shape, ink, paper, size: sizeChoice };
      attempts++;
    } while (
      attempts < 10 &&
      encodePattern(nextSpec) === current
    );

    setSpec(nextSpec);
    store.setBackgroundColor(encodePattern(nextSpec));
    store.setFrameOverlay(null);
    setTab('custom');
  };

  return (
    <>
      <div className="pb-editor__section-head pb-editor__section-head--with-sub">
        <div>
          <span className="pb-editor__section-title">กรอบและพื้นหลัง</span>
          <span className="pb-editor__section-sub">แตะกรอบเพื่อใช้ · เปลี่ยนลายได้ตลอด</span>
        </div>
        <button
          type="button"
          className="pb-random-style-btn"
          onClick={handleRandomize}
          disabled={tab === 'collection'}
          aria-label="สุ่มลายกรอบรูป"
          title={tab === 'collection' ? 'สุ่มเฉพาะแท็บกรอบ' : 'สุ่มลายกรอบให้อัตโนมัติ'}
        >
          <span aria-hidden="true">🎲</span> สุ่มลาย
        </button>
      </div>

      <div className="pb-current-selection-card">
        {tab === 'collection' ? (
          <span className="pb-current-selection-swatch pb-current-selection-swatch--frame" aria-hidden="true">
            {selectedOverlay ? <img src={selectedOverlay.src} alt="" /> : <span className="pb-current-selection-frame-none">✕</span>}
          </span>
        ) : (
          <span
            className="pb-current-selection-swatch"
            style={{ background: isSolid ? current : patternPreviewCss(spec) }}
            aria-hidden="true"
          />
        )}
        <div className="pb-current-selection-info">
          <span className="pb-current-selection-label">{tab === 'collection' ? 'กรอบที่เลือก' : 'ลายที่เลือก'}</span>
          <strong className="pb-current-selection-name">{selectionLabel}</strong>
        </div>
      </div>

      <div className="pb-segmented" role="tablist" aria-label="หมวดหมู่การตกแต่ง">
        {framesEnabled && frameOverlays.length > 0 && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'collection'}
            className={tab === 'collection' ? 'is-active' : ''}
            onClick={() => setTab('collection')}
          >
            คอลเลกชัน
          </button>
        )}
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'frames'}
          className={tab === 'frames' ? 'is-active' : ''}
          onClick={() => setTab('frames')}
        >
          กรอบ
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'colors'}
          className={tab === 'colors' ? 'is-active' : ''}
          onClick={() => setTab('colors')}
        >
          สีพื้น
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'custom'}
          className={tab === 'custom' ? 'is-active' : ''}
          onClick={() => setTab('custom')}
        >
          ปรับแต่ง
        </button>
      </div>

      {tab === 'collection' && framesEnabled && frameOverlays.length > 0 && (
        <>
          <p className="pb-overlay-caption">กรอบนี้สร้างด้วย AI *</p>
          <p className="pb-overlay-under-caption">
            หาก{" "}<b>ไม่ต้องการ</b>{" "}ใช้รูปจาก{" "}
            <span className="pb-overlay-under-caption-AI">AI</span>{" "}
            ใช้ กรอบทั่วไปได้ที่แท็บ <b>กรอบ</b>
          </p>
          <div className="pb-overlay-grid" role="group" aria-label="กรอบชุดพิเศษ">
            <button
              type="button"
              className={`pb-overlay-card pb-overlay-card--none ${!store.frameOverlay ? 'is-active' : ''}`}
              onClick={() => store.setFrameOverlay(null)}
              aria-pressed={!store.frameOverlay}
            >
              <span className="pb-overlay-thumb pb-overlay-thumb--none" aria-hidden="true">✕</span>
              <span className="pb-overlay-name">ไม่ใส่กรอบ</span>
            </button>
            {frameOverlays.map(frame => {
              const isActive = store.frameOverlay === frame.id;
              return (
                <button
                  key={frame.id}
                  type="button"
                  className={`pb-overlay-card ${isActive ? 'is-active' : ''}`}
                  onClick={() => store.setFrameOverlay(isActive ? null : frame.id)}
                  aria-pressed={isActive}
                >
                  <span className="pb-overlay-thumb" aria-hidden="true">
                    <img src={frame.src} alt="" loading="lazy" />
                    {isActive && <span className="pb-overlay-check">✓</span>}
                  </span>
                  <span className="pb-overlay-name">{frame.name}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {tab === 'frames' && (
        <div className="pb-frame-grid" role="group" aria-label="กรอบสำเร็จรูป">
          {framePresets.map(preset => {
            const isActive = activePreset?.id === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                className={`pb-frame-card ${isActive ? 'is-active' : ''}`}
                onClick={() => handleSelectPreset(preset)}
                aria-pressed={isActive}
              >
                <span
                  className="pb-frame-card__swatch"
                  style={{ background: preset.spec ? patternPreviewCss(preset.spec) : preset.value }}
                  aria-hidden="true"
                />
                <span className="pb-frame-card__name">{preset.name}</span>
              </button>
            );
          })}
        </div>
      )}

      {tab === 'colors' && (
        <>
          <div className="pb-editor__section-head">
            <span className="pb-editor__section-title">สีพื้นเรียบ</span>
            <span className="pb-editor__section-value">{isSolid ? current.toUpperCase() : '—'}</span>
          </div>
          <div className="pb-swatch-grid" role="group" aria-label="สีพื้นเรียบ">
            {SOLID_COLORS.map(colour => (
              <button
                key={colour.value}
                type="button"
                className={`pb-swatch ${current.toLowerCase() === colour.value.toLowerCase() ? 'is-active' : ''}`}
                style={{ background: colour.value }}
                onClick={() => useSolid(colour.value)}
                title={colour.name}
                aria-label={`สีพื้น ${colour.name}`}
                aria-pressed={current.toLowerCase() === colour.value.toLowerCase()}
              />
            ))}
            <span className="pb-swatch pb-swatch--custom" title="เลือกสีพื้นอิสระ">
              <input
                type="color"
                value={isSolid ? current : '#ffffff'}
                onChange={event => useSolid(event.target.value)}
                aria-label="เลือกสีพื้นเอง"
              />
              <span aria-hidden="true">+</span>
            </span>
          </div>
        </>
      )}

      {tab === 'custom' && (
        <>
          <div className="pb-editor__section-head">
            <span className="pb-editor__section-title">ลวดลาย</span>
          </div>
          <div className="pb-shape-grid" role="group" aria-label="เลือกลวดลาย">
            {PATTERN_SHAPES.map(shape => {
              const preview = patternPreviewCss({ ...spec, shape: shape.id });
              const active = !isSolid && spec.shape === shape.id;
              return (
                <button
                  key={shape.id}
                  type="button"
                  className={`pb-shape-card ${active ? 'is-active' : ''}`}
                  onClick={() => apply({ shape: shape.id })}
                  aria-pressed={active}
                >
                  <span className="pb-shape-card__swatch" style={{ background: preview }} aria-hidden="true" />
                  <strong>{shape.name}</strong>
                </button>
              );
            })}
          </div>

          <div className="pb-editor__section-head">
            <span className="pb-editor__section-title">สีลวดลาย</span>
            <span className="pb-editor__section-value">{spec.ink.toUpperCase()}</span>
          </div>
          <div className="pb-swatch-grid" role="group" aria-label="สีลวดลาย">
            {INK_COLORS.map(ink => (
              <button
                key={ink.value}
                type="button"
                className={`pb-swatch ${spec.ink.toLowerCase() === ink.value.toLowerCase() ? 'is-active' : ''}`}
                style={{ background: ink.value }}
                onClick={() => apply({ ink: ink.value })}
                title={ink.name}
                aria-label={`สีลาย ${ink.name}`}
                aria-pressed={spec.ink.toLowerCase() === ink.value.toLowerCase()}
              />
            ))}
            <span className="pb-swatch pb-swatch--custom" title="เลือกสีลายอิสระ">
              <input
                type="color"
                value={spec.ink}
                onChange={event => apply({ ink: event.target.value })}
                aria-label="เลือกสีลายเอง"
              />
              <span aria-hidden="true">+</span>
            </span>
          </div>

          <div className="pb-editor__section-head">
            <span className="pb-editor__section-title">สีพื้นหลัง</span>
            <span className="pb-editor__section-value">{spec.paper.toUpperCase()}</span>
          </div>
          <div className="pb-swatch-grid" role="group" aria-label="สีพื้นหลัง">
            {PAPER_COLORS.map(paper => (
              <button
                key={paper.value}
                type="button"
                className={`pb-swatch ${spec.paper.toLowerCase() === paper.value.toLowerCase() ? 'is-active' : ''}`}
                style={{ background: paper.value }}
                onClick={() => apply({ paper: paper.value })}
                title={paper.name}
                aria-label={`สีพื้นหลัง ${paper.name}`}
                aria-pressed={spec.paper.toLowerCase() === paper.value.toLowerCase()}
              />
            ))}
            <span className="pb-swatch pb-swatch--custom" title="เลือกสีพื้นหลังอิสระ">
              <input
                type="color"
                value={spec.paper}
                onChange={event => apply({ paper: event.target.value })}
                aria-label="เลือกสีพื้นหลังเอง"
              />
              <span aria-hidden="true">+</span>
            </span>
          </div>

          <div className="pb-editor__section-head">
            <span className="pb-editor__section-title">ขนาดลวดลาย</span>
          </div>
          <div className="pb-density" role="group" aria-label="ขนาดลวดลาย">
            {SIZES.map(size => (
              <button
                key={size.value}
                type="button"
                className={spec.size === size.value && !isSolid ? 'is-active' : ''}
                onClick={() => apply({ size: size.value })}
                aria-pressed={spec.size === size.value && !isSolid}
              >
                {size.name}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
