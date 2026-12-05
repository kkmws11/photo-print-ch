import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';

interface StaffScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScan: (jobId: string) => Promise<boolean | void>;
}

// Play pleasant confirmation beep on scan
function playScanBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now); // A5
    osc.frequency.exponentialRampToValueAtTime(1760, now + 0.12); // A6
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  } catch {
    // Ignore audio autoplay restrictions
  }
}

// Helper to extract Print Job ID from scanned content
export function extractJobId(scannedText: string): string {
  const trimmed = scannedText.trim();
  try {
    const url = new URL(trimmed);
    const scanParam = url.searchParams.get('scan');
    if (scanParam) return scanParam.trim();
    if (url.pathname.startsWith('/p/')) {
      const token = url.pathname.replace(/^\/p\//, '').split('/')[0];
      if (token) return decodeURIComponent(token);
    }
    const pathParts = url.pathname.split('/').filter(Boolean);
    const lastPart = pathParts[pathParts.length - 1];
    if (lastPart && (lastPart.startsWith('PJ-') || /^[a-zA-Z0-9_-]{6,}$/.test(lastPart))) {
      return lastPart;
    }
  } catch {
    // Not a URL, use direct string
  }
  return trimmed;
}

export function StaffScannerModal({ isOpen, onClose, onScan }: StaffScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [loadingCamera, setLoadingCamera] = useState<boolean>(true);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [hasTorch, setHasTorch] = useState<boolean>(false);
  const [isTorchOn, setIsTorchOn] = useState<boolean>(false);
  const [continuousScan, setContinuousScan] = useState<boolean>(true);
  const [lastScannedResult, setLastScannedResult] = useState<string | null>(null);
  const [isProcessingScan, setIsProcessingScan] = useState<boolean>(false);

  const scanLockRef = useRef<boolean>(false);
  const lastScannedTimeRef = useRef<Map<string, number>>(new Map());
  const animationFrameRef = useRef<number | null>(null);
  const continuousScanRef = useRef(continuousScan);
  continuousScanRef.current = continuousScan;

  // Stop camera tracks cleanly
  const stopCamera = () => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsTorchOn(false);
  };

  // Start camera stream
  const startCamera = async (deviceIdToUse?: string, modeToUse = facingMode) => {
    stopCamera();
    setLoadingCamera(true);
    setCameraError(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setLoadingCamera(false);
      if (!window.isSecureContext) {
        setCameraError('เบราว์เซอร์ไม่อนุญาตให้เปิดกล้องผ่าน HTTP กรุณาเปิดผ่าน HTTPS (เช่น https://test1.komsan.me) หรือ localhost');
      } else {
        setCameraError('เบราว์เซอร์นี้ไม่รองรับการเปิดกล้อง');
      }
      return;
    }

    try {
      const constraints: MediaStreamConstraints = {
        audio: false,
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          ...(deviceIdToUse
            ? { deviceId: { exact: deviceIdToUse } }
            : { facingMode: { ideal: modeToUse } })
        }
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.setAttribute('playsinline', 'true');
        await videoRef.current.play();
      }

      // Check torch support
      const track = stream.getVideoTracks()[0];
      if (track) {
        const capabilities = (track.getCapabilities?.() || {}) as { torch?: boolean };
        setHasTorch(Boolean(capabilities.torch));
      }

      // Enumerate available video devices
      try {
        const allDevices = await navigator.mediaDevices.enumerateDevices();
        const videoInputs = allDevices.filter(d => d.kind === 'videoinput');
        setDevices(videoInputs);
        if (track) {
          const currentSettings = track.getSettings();
          if (currentSettings.deviceId) {
            setSelectedDeviceId(currentSettings.deviceId);
          }
        }
      } catch {
        // ignore device enum error
      }

      setLoadingCamera(false);
      startScanLoop();
    } catch (err) {
      setLoadingCamera(false);
      if (err instanceof DOMException) {
        if (err.name === 'NotAllowedError') {
          setCameraError('ไม่ได้รับอนุญาตให้ใช้กล้อง กรุณากดอนุญาตการใช้กล้องในเบราว์เซอร์แล้วลองใหม่');
          return;
        }
        if (err.name === 'NotFoundError') {
          setCameraError('ไม่พบกล้องในอุปกรณ์นี้ กรุณาเชื่อมต่อเว็บแคมแล้วลองใหม่');
          return;
        }
        if (err.name === 'NotReadableError') {
          setCameraError('กล้องอาจถูกใช้งานโดยโปรแกรมอื่นอยู่ กรุณาปิดโปรแกรมอื่นแล้วลองใหม่');
          return;
        }
      }
      setCameraError(err instanceof Error ? err.message : 'ไม่สามารถเปิดกล้องได้');
    }
  };

  // Toggle Torch/Flashlight
  const toggleTorch = async () => {
    if (!streamRef.current) return;
    const track = streamRef.current.getVideoTracks()[0];
    if (!track) return;
    try {
      const nextState = !isTorchOn;
      await (track.applyConstraints as (c: unknown) => Promise<void>)({
        advanced: [{ torch: nextState }]
      });
      setIsTorchOn(nextState);
    } catch {
      // Torch apply failed
    }
  };

  // Switch facing mode (Front/Back)
  const flipCamera = () => {
    const nextMode = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextMode);
    void startCamera(undefined, nextMode);
  };

  // Core scan loop using BarcodeDetector API or jsQR fallback
  const startScanLoop = () => {
    // A restart (camera switch, reopen) must not leave the previous frame loop
    // running alongside the new one - every loop pays for getImageData each frame.
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    // Check native BarcodeDetector
    const BarcodeDetectorClass = (window as unknown as { BarcodeDetector?: { new (opts: { formats: string[] }): { detect: (src: ImageBitmapSource) => Promise<{ rawValue: string }[]> } } }).BarcodeDetector;
    const nativeDetector = BarcodeDetectorClass ? new BarcodeDetectorClass({ formats: ['qr_code'] }) : null;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const scanFrame = async () => {
      if (!isOpen || !video || video.readyState < 2 || video.videoWidth === 0) {
        animationFrameRef.current = requestAnimationFrame(scanFrame);
        return;
      }

      if (scanLockRef.current) {
        animationFrameRef.current = requestAnimationFrame(scanFrame);
        return;
      }

      let detectedText: string | null = null;

      // 1. Try Native BarcodeDetector first (GPU-accelerated)
      if (nativeDetector) {
        try {
          const barcodes = await nativeDetector.detect(video);
          const firstBarcode = barcodes[0];
          if (firstBarcode?.rawValue) {
            detectedText = firstBarcode.rawValue;
          }
        } catch {
          // Fallback to jsQR on native detector failure
        }
      }

      // 2. Fallback to jsQR via canvas
      if (!detectedText && ctx) {
        try {
          // Scale down for speed if video is high-res (e.g. 1080p -> 640x360)
          const targetW = Math.min(video.videoWidth, 640);
          const targetH = Math.round(targetW * (video.videoHeight / video.videoWidth));

          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }

          ctx.drawImage(video, 0, 0, targetW, targetH);
          const imageData = ctx.getImageData(0, 0, targetW, targetH);
          const code = jsQR(imageData.data, targetW, targetH, {
            inversionAttempts: 'dontInvert'
          });
          if (code?.data) {
            detectedText = code.data;
          }
        } catch {
          // ignore frame read error
        }
      }

      // Process detected QR Code
      if (detectedText) {
        const jobId = extractJobId(detectedText);
        const now = Date.now();
        const lastTime = lastScannedTimeRef.current.get(jobId) ?? 0;

        // Debounce scan of same code within 3 seconds
        if (now - lastTime > 3000) {
          lastScannedTimeRef.current.set(jobId, now);
          scanLockRef.current = true;
          setIsProcessingScan(true);

          playScanBeep();
          if (navigator.vibrate) {
            navigator.vibrate([60]);
          }

          setLastScannedResult(`สแกนพบ: ${jobId}`);

          try {
            await onScan(jobId);
          } finally {
            setIsProcessingScan(false);
            if (!continuousScanRef.current) {
              onClose();
              return;
            }
            // Release lock after 1.5 seconds for next scan
            window.setTimeout(() => {
              scanLockRef.current = false;
            }, 1500);
          }
        }
      }

      animationFrameRef.current = requestAnimationFrame(scanFrame);
    };

    animationFrameRef.current = requestAnimationFrame(scanFrame);
  };

  useEffect(() => {
    if (isOpen) {
      scanLockRef.current = false;
      void startCamera();
    } else {
      stopCamera();
    }

    return () => {
      stopCamera();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="print-modal-overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className="staff-scanner-modal-card"
        onClick={e => e.stopPropagation()}
        style={{
          width: 'min(500px, 95vw)',
          background: 'rgba(18, 18, 22, 0.96)',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          color: '#ffffff',
          borderRadius: 24,
          overflow: 'hidden',
          boxShadow: '0 32px 80px rgba(0, 0, 0, 0.85)',
          display: 'flex',
          flexDirection: 'column'
        }}
      >
        {/* Header */}
        <header
          style={{
            padding: '18px 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            background: 'rgba(255, 255, 255, 0.02)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ width: 38, height: 38, borderRadius: 12, background: 'rgba(245, 158, 11, 0.12)', border: '1px solid rgba(245, 158, 11, 0.25)', color: '#fbbf24', display: 'grid', placeItems: 'center' }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                <circle cx="12" cy="13" r="4" />
              </svg>
            </div>
            <div>
              <strong style={{ fontSize: 15, display: 'block', color: '#ffffff' }}>สแกน QR Code คิวพิมพ์</strong>
              <small style={{ color: '#a1a1aa', fontSize: 11 }}>เล็งกล้องไปที่ QR Code บนโทรศัพท์ของลูกค้า</small>
            </div>
          </div>
          <button
            type="button"
            className="print-modal-close-btn"
            onClick={onClose}
            aria-label="ปิดหน้าต่างสแกน"
          >
            ✕
          </button>
        </header>

        {/* Viewport / Stage */}
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: 360,
            background: '#0a0908',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden'
          }}
        >
          <video
            ref={videoRef}
            playsInline
            muted
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover'
            }}
          />

          {/* Offscreen canvas for jsQR analysis */}
          <canvas ref={canvasRef} style={{ display: 'none' }} />

          {/* Loading indicator */}
          {loadingCamera && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                background: '#181512',
                zIndex: 3,
                gap: 12
              }}
            >
              <div className="print-pulse-dot" style={{ width: 18, height: 18, background: '#ff6b4a' }} />
              <span style={{ fontSize: 14, color: '#f5f0e8' }}>กำลังเปิดกล้อง…</span>
            </div>
          )}

          {/* Camera Error Message */}
          {cameraError && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(24, 21, 18, 0.95)',
                padding: 24,
                textAlign: 'center',
                zIndex: 4,
                gap: 12
              }}
            >
              <span style={{ fontSize: 36 }}>⚠️</span>
              <strong style={{ fontSize: 15, color: '#fca5a5' }}>{cameraError}</strong>
              <button
                type="button"
                onClick={() => void startCamera()}
                style={{
                  marginTop: 8,
                  padding: '8px 20px',
                  borderRadius: 999,
                  background: '#ff6b4a',
                  color: '#fff',
                  border: 'none',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                ลองเปิดกล้องใหม่อีกครั้ง
              </button>
            </div>
          )}

          {/* Reticle / Aiming Box Overlay */}
          {!cameraError && !loadingCamera && (
            <div
              style={{
                position: 'absolute',
                width: 240,
                height: 240,
                border: isProcessingScan ? '3px solid #22c55e' : '2px solid rgba(255, 255, 255, 0.6)',
                borderRadius: 24,
                boxShadow: isProcessingScan
                  ? '0 0 0 9999px rgba(0, 0, 0, 0.5), 0 0 24px rgba(34, 197, 94, 0.6)'
                  : '0 0 0 9999px rgba(0, 0, 0, 0.5)',
                pointerEvents: 'none',
                transition: 'all 0.2s ease',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                alignItems: 'center'
              }}
            >
              {/* Corner crosshairs */}
              <div
                style={{
                  position: 'absolute',
                  inset: -2,
                  borderRadius: 24,
                  border: isProcessingScan ? '4px solid #22c55e' : '4px solid #ff6b4a',
                  clipPath: 'polygon(0% 0%, 25% 0%, 25% 4px, 4px 4px, 4px 25%, 0% 25%, 0% 75%, 4px 75%, 4px 96%, 25% 96%, 25% 100%, 0% 100%, 100% 100%, 100% 75%, 96% 75%, 96% 96%, 75% 96%, 75% 100%, 100% 100%, 100% 0%, 75% 0%, 75% 4px, 96% 4px, 96% 25%, 100% 25%)'
                }}
              />

              {/* Animated Scan Line */}
              <div
                style={{
                  width: '90%',
                  height: 2,
                  background: isProcessingScan
                    ? '#22c55e'
                    : 'linear-gradient(90deg, transparent, #ff6b4a, transparent)',
                  boxShadow: isProcessingScan ? '0 0 12px #22c55e' : '0 0 8px #ff6b4a',
                  animation: 'scannerLaser 2s ease-in-out infinite'
                }}
              />
            </div>
          )}

          {/* Quick Toolbar on Camera */}
          {!cameraError && !loadingCamera && (
            <div
              style={{
                position: 'absolute',
                top: 12,
                right: 12,
                display: 'flex',
                gap: 8,
                zIndex: 2
              }}
            >
              {hasTorch && (
                <button
                  type="button"
                  onClick={toggleTorch}
                  title={isTorchOn ? 'ปิดไฟฉาย' : 'เปิดไฟฉาย'}
                  style={{
                    background: isTorchOn ? '#ff6b4a' : 'rgba(0, 0, 0, 0.6)',
                    color: '#fff',
                    border: '1px solid rgba(255, 255, 255, 0.2)',
                    width: 38,
                    height: 38,
                    borderRadius: '50%',
                    fontSize: 16,
                    cursor: 'pointer',
                    display: 'grid',
                    placeItems: 'center',
                    backdropFilter: 'blur(4px)'
                  }}
                >
                  ⚡
                </button>
              )}

              <button
                type="button"
                onClick={flipCamera}
                title="สลับกล้องหน้า/หลัง"
                style={{
                  background: 'rgba(0, 0, 0, 0.6)',
                  color: '#fff',
                  border: '1px solid rgba(255, 255, 255, 0.2)',
                  width: 38,
                  height: 38,
                  borderRadius: '50%',
                  fontSize: 16,
                  cursor: 'pointer',
                  display: 'grid',
                  placeItems: 'center',
                  backdropFilter: 'blur(4px)'
                }}
              >
                🔄
              </button>
            </div>
          )}
        </div>

        {/* Footer Controls & Feedback */}
        <footer
          style={{
            padding: '16px 20px',
            background: '#201d19',
            display: 'flex',
            flexDirection: 'column',
            gap: 12
          }}
        >
          {/* Status Message / Notification */}
          <div
            style={{
              padding: '10px 14px',
              borderRadius: 12,
              background: isProcessingScan ? 'rgba(34, 197, 94, 0.15)' : 'rgba(255, 255, 255, 0.05)',
              border: isProcessingScan ? '1px solid #22c55e' : '1px solid rgba(255, 255, 255, 0.1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: 13
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span>{isProcessingScan ? '⚡' : '🎯'}</span>
              <span style={{ color: isProcessingScan ? '#4ade80' : '#d1d5db', fontWeight: 600 }}>
                {isProcessingScan
                  ? 'กำลังบันทึกและออกคิวพิมพ์…'
                  : lastScannedResult
                  ? `✓ ${lastScannedResult}`
                  : 'เล็งกล้องไปที่ QR Code ของลูกค้า'}
              </span>
            </div>

            {/* Toggle continuous mode */}
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                color: '#a69b91',
                cursor: 'pointer'
              }}
            >
              <input
                type="checkbox"
                checked={continuousScan}
                onChange={e => setContinuousScan(e.target.checked)}
                style={{ accentColor: '#ff6b4a' }}
              />
              สแกนต่อเนื่อง
            </label>
          </div>

          {/* Multiple camera devices picker if more than 1 camera */}
          {devices.length > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 12, color: '#a69b91', whiteSpace: 'nowrap' }}>เลือกกล้อง:</span>
              <select
                value={selectedDeviceId}
                onChange={e => {
                  setSelectedDeviceId(e.target.value);
                  void startCamera(e.target.value);
                }}
                style={{
                  flex: 1,
                  height: 36,
                  borderRadius: 10,
                  background: '#181512',
                  color: '#fff',
                  border: '1px solid rgba(255, 255, 255, 0.2)',
                  padding: '0 10px',
                  fontSize: 12,
                  outline: 'none'
                }}
              >
                {devices.map((d, idx) => (
                  <option key={d.deviceId || idx} value={d.deviceId}>
                    {d.label || `กล้อง ${idx + 1}`}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Close button */}
          <button
            type="button"
            onClick={onClose}
            style={{
              height: 44,
              borderRadius: 12,
              background: '#2b2623',
              color: '#ffffff',
              border: 'none',
              fontSize: 14,
              fontWeight: 700,
              cursor: 'pointer',
              transition: 'background 0.15s ease'
            }}
          >
            ปิดหน้าต่างสแกน
          </button>
        </footer>
      </div>

      <style>{`
        @keyframes scannerLaser {
          0% { transform: translateY(-100px); }
          50% { transform: translateY(100px); }
          100% { transform: translateY(-100px); }
        }
      `}</style>
    </div>
  );
}
