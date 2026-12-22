import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import type { BoothConfig, LayoutDefinition } from '@photo-booth/shared';
import { DISPLAY_AD_URL_PATTERN, EVENT_ID_ERROR, EVENT_ID_PATTERN, MAX_COUNTDOWN_PRESETS, MAX_BRANDING_LOGOS, MAX_BRAND_TEXT, MAX_DISPLAY_ADS, MAX_DISPLAY_AD_INTERVAL, MIN_DISPLAY_AD_INTERVAL, brandingLogoUrls, displayAdIntervalSeconds, displayAdUrls } from '@photo-booth/shared';
import { Link } from 'react-router-dom';
import * as api from '../api';
import type { BoothStats } from '../api';
import { BoothHeader, StatusChip, ErrorBanner } from '../booth/ui';
import { AdminLogin } from '../components/AdminLogin';
import { formatBytes, loadCatalog } from '../catalog';
import { FrameStudio } from './FrameStudio';
import { playCountdownTone } from '../camera/capture';

const COUNTDOWN_PRESETS = [7, 10, 15, 20, 30];

const RESOLUTION_OPTIONS = [
  { value: '1280x720', width: 1280, height: 720, label: '1280×720 (HD)' },
  { value: '1920x1080', width: 1920, height: 1080, label: '1920×1080 (Full HD)' },
  { value: '2560x1440', width: 2560, height: 1440, label: '2560×1440 (2K)' },
  { value: '3840x2160', width: 3840, height: 2160, label: '3840×2160 (4K)' }
];

const COLOR_PRESETS = [
  { name: 'ครีมมินิมอล', value: '#f5f0e8' },
  { name: 'ขาวสะอาด', value: '#ffffff' },
  { name: 'ดำคลาสสิก', value: '#18181b' },
  { name: 'ชมพูพาสเทล', value: '#fce7f3' },
  { name: 'ฟ้าพาสเทล', value: '#e0f2fe' },
  { name: 'เหลืองนวล', value: '#fef3c7' },
  { name: 'ม่วงพาสเทล', value: '#f3e8ff' },
  { name: 'เขียวมินต์', value: '#dcfce7' }
];

const CameraIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 8.5h2.2l1.3-2h8.9l1.4 2H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1Z" />
    <circle cx="12" cy="13.4" r="3.4" />
  </svg>
);

const PaletteIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
    <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
    <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
    <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
    <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.5-.7 1.5-1.5 0-.4-.2-.8-.4-1.1-.3-.4-.4-.8-.4-1.4 0-1.1.9-2 2-2h2.3c3.8 0 7-3.2 7-7 0-5-4.5-9-10-9Z" />
  </svg>
);

const AudioIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
  </svg>
);

const StorageIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <ellipse cx="12" cy="5" rx="9" ry="3" />
    <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
    <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
  </svg>
);

const FrameIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="2.5" />
    <circle cx="8.5" cy="8.5" r="1.5" />
    <path d="m21 15-4.5-4.5L7 20" />
  </svg>
);

const SETTINGS_TABS = [
  { id: 'camera', label: 'กล้อง', icon: CameraIcon },
  { id: 'branding', label: 'หน้าตาและโลโก้', icon: PaletteIcon },
  { id: 'frames', label: 'กรอบรูป', icon: FrameIcon },
  { id: 'audio', label: 'เสียงและคิวพิมพ์', icon: AudioIcon },
  { id: 'data', label: 'ข้อมูลงาน', icon: StorageIcon }
] as const;

type SettingsTabId = (typeof SETTINGS_TABS)[number]['id'];

const initialSettingsTab = (): SettingsTabId => {
  const hash = window.location.hash.replace(/^#/, '');
  return SETTINGS_TABS.some(tab => tab.id === hash) ? (hash as SettingsTabId) : 'camera';
};

const MAX_LOGO_DATA_URL_LENGTH = 170_000;

const resizeLogoToDataUrl = async (file: File): Promise<string> => {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('กรุณาใช้ไฟล์โลโก้แบบ PNG, WebP หรือ JPEG เท่านั้น');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('ไฟล์โลโก้ใหญ่เกินไป (สูงสุด 5 MB)');
  }

  const bitmap = await createImageBitmap(file);
  try {
    for (const maxSide of [512, 384, 256, 192, 128]) {
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('เบราว์เซอร์นี้ไม่สามารถย่อขนาดโลโก้ได้');
      context.clearRect(0, 0, width, height);
      context.drawImage(bitmap, 0, 0, width, height);

      const dataUrl = canvas.toDataURL('image/webp', 0.86);
      if (dataUrl.length <= MAX_LOGO_DATA_URL_LENGTH) return dataUrl;
    }
    throw new Error('ลดขนาดโลโก้ไม่ได้ กรุณาใช้ไฟล์ที่เรียบง่ายหรือขนาดเล็กลง');
  } finally {
    bitmap.close();
  }
};

const MAX_DISPLAY_AD_DATA_URL_LENGTH = 2_000_000;

const resizeDisplayAdToDataUrl = async (file: File): Promise<string> => {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('กรุณาใช้ไฟล์รูปโฆษณาแบบ PNG, WebP หรือ JPEG เท่านั้น');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('ไฟล์รูปโฆษณาใหญ่เกินไป (สูงสุด 12 MB)');
  }

  const bitmap = await createImageBitmap(file);
  try {
    for (const maxSide of [1920, 1600, 1280, 1024, 768]) {
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('เบราว์เซอร์นี้ไม่สามารถย่อขนาดรูปโฆษณาได้');
      context.clearRect(0, 0, width, height);
      context.drawImage(bitmap, 0, 0, width, height);

      const dataUrl = canvas.toDataURL('image/webp', 0.85);
      if (dataUrl.length <= MAX_DISPLAY_AD_DATA_URL_LENGTH) return dataUrl;
    }
    throw new Error('ลดขนาดรูปโฆษณาไม่ได้ กรุณาใช้ไฟล์ที่เล็กลง');
  } finally {
    bitmap.close();
  }
};

export function Settings() {
  const [config, setConfig] = useState<BoothConfig | null>(null);
  const configRef = useRef(config);
  configRef.current = config;
  const [key, setKey] = useState(() => sessionStorage.getItem('pb-admin-key') ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [layouts, setLayouts] = useState<LayoutDefinition[]>([]);
  const [uploadingAd, setUploadingAd] = useState(false);
  const removedAdUrls = useRef<string[]>([]);
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialSettingsTab);

  // Camera preview & hardware state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraDevices, setCameraDevices] = useState<MediaDeviceInfo[]>([]);
  const [checkingCameras, setCheckingCameras] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [streamResolution, setStreamResolution] = useState<string>('');
  const [negotiatedRes, setNegotiatedRes] = useState<{ width: number; height: number } | null>(null);
  const [cameraMax, setCameraMax] = useState<{ width: number; height: number } | null>(null);
  const [testSnapshotUrl, setTestSnapshotUrl] = useState<string | null>(null);

  // Sound test state
  const [testingSound, setTestingSound] = useState(false);

  // Stats & storage state
  const [stats, setStats] = useState<BoothStats | null>(null);
  const [resettingStats, setResettingStats] = useState(false);
  const [statsMessage, setStatsMessage] = useState<string | null>(null);

  // Stop camera helper
  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setStreamResolution('');
    setNegotiatedRes(null);
    setCameraMax(null);
  };

  // Start live camera stream
  const startCameraStream = async (deviceIdToUse?: string, resolutionToUse?: string) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(window.isSecureContext
        ? 'เบราว์เซอร์นี้ไม่รองรับการเปิดกล้อง กรุณาใช้ Safari หรือ Chrome ผ่าน HTTPS'
        : 'กล้องใช้ได้เฉพาะผ่าน HTTPS หรือ localhost — หน้าที่เปิดผ่าน http:// ธรรมดาจะใช้กล้องไม่ได้เลย (iPad ทุกเบราว์เซอร์)');
      return;
    }

    stopCameraStream();
    setCameraError(null);

    const targetDeviceId = deviceIdToUse !== undefined ? deviceIdToUse : (configRef.current?.camera.defaultDeviceId ?? '');
    const targetRes = resolutionToUse ?? configRef.current?.camera.resolution ?? '1920x1080';
    const [idealWidth, idealHeight] = targetRes.split('x').map(Number);

    const videoConstraints: MediaTrackConstraints = {
      width: { ideal: idealWidth },
      height: { ideal: idealHeight }
    };
    if (targetDeviceId) {
      videoConstraints.deviceId = { exact: targetDeviceId };
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: videoConstraints
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }

      const track = stream.getVideoTracks()[0];
      const settings = track?.getSettings();
      if (settings?.width && settings?.height) {
        const negotiated = { width: settings.width, height: settings.height };
        setNegotiatedRes(negotiated);
        setStreamResolution(`${negotiated.width} × ${negotiated.height} px`);
      } else {
        setNegotiatedRes(null);
        setStreamResolution('กล้องพร้อมใช้งาน');
      }
      try {
        const caps = typeof track?.getCapabilities === 'function'
          ? (track.getCapabilities() as { width?: { max?: number }; height?: { max?: number } })
          : undefined;
        const maxW = Math.floor(caps?.width?.max ?? 0);
        const maxH = Math.floor(caps?.height?.max ?? 0);
        setCameraMax(maxW > 0 && maxH > 0 ? { width: maxW, height: maxH } : null);
      } catch {
        setCameraMax(null);
      }
      setCameraActive(true);
    } catch (cause) {
      setCameraActive(false);
      setNegotiatedRes(null);
      setCameraMax(null);
      const msg = cause instanceof DOMException && cause.name === 'NotAllowedError'
        ? 'ยังไม่ได้รับอนุญาตให้ใช้กล้อง กรุณาเปิดสิทธิ์กล้องในเบราว์เซอร์'
        : cause instanceof Error ? cause.message : 'ไม่สามารถเปิดกล้องได้';
      setCameraError(msg);
    }
  };

  // Find camera devices
  const findCameras = async (autoStart = true) => {
    if (!navigator.mediaDevices?.enumerateDevices) {
      // iPad (and any browser on plain http://) has no mediaDevices at all.
      setCameraError(window.isSecureContext
        ? 'เบราว์เซอร์นี้ไม่รองรับการค้นหากล้อง กรุณาใช้ Safari หรือ Chrome ผ่าน HTTPS'
        : 'กล้องใช้ได้เฉพาะผ่าน HTTPS หรือ localhost — หน้าที่เปิดผ่าน http:// ธรรมดาจะใช้กล้องไม่ได้เลย (iPad ทุกเบราว์เซอร์)');
      return;
    }

    setCheckingCameras(true);
    setCameraError(null);
    let tempStream: MediaStream | null = null;

    try {
      let devices = (await navigator.mediaDevices.enumerateDevices())
        .filter(d => d.kind === 'videoinput');

      if (!devices.length || devices.some(d => !d.label)) {
        if (navigator.mediaDevices.getUserMedia) {
          try {
            tempStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
            devices = (await navigator.mediaDevices.enumerateDevices())
              .filter(d => d.kind === 'videoinput');
          } catch {
            // continue with available devices
          }
        }
      }

      if (tempStream) {
        tempStream.getTracks().forEach((track: MediaStreamTrack) => track.stop());
        tempStream = null;
      }

      // Devices read before the permission grant come back with empty
      // deviceId/label — keeping them would collapse the list to one phantom
      // camera with an empty id, which then got auto-saved into the config.
      const uniqueDevices = [...new Map(devices.map(d => [d.deviceId, d])).values()]
        .filter(d => Boolean(d.deviceId));
      setCameraDevices(uniqueDevices);

      if (uniqueDevices.length === 0) {
        setCameraError('ไม่พบกล้อง — กรุณาอนุญาตการใช้กล้องในเบราว์เซอร์ แล้วกดค้นหาอีกครั้ง');
        return;
      }

      let currentSelectedId = configRef.current?.camera.defaultDeviceId ?? '';
      if (!currentSelectedId || !uniqueDevices.some(d => d.deviceId === currentSelectedId)) {
        if (uniqueDevices[0]?.deviceId) {
          currentSelectedId = uniqueDevices[0].deviceId;
          setConfig(prev => prev ? { ...prev, camera: { ...prev.camera, defaultDeviceId: currentSelectedId } } : prev);
          if (uniqueDevices[0]?.deviceId) setDirty(true);
        }
      }

      if (autoStart && currentSelectedId) {
        void startCameraStream(currentSelectedId);
      }
    } catch (cause) {
      setCameraError(cause instanceof Error ? cause.message : 'ค้นหากล้องไม่สำเร็จ');
    } finally {
      if (tempStream) {
        (tempStream as MediaStream).getTracks().forEach((track: MediaStreamTrack) => track.stop());
      }
      setCheckingCameras(false);
    }
  };

  // Capture test snapshot
  const handleCaptureTest = () => {
    if (!videoRef.current || !cameraActive) return;
    const video = videoRef.current;
    if (!video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (config?.camera.mirror) {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    setTestSnapshotUrl(dataUrl);
  };

  // Test sound
  const handleTestSound = async () => {
    if (testingSound) return;
    setTestingSound(true);
    try {
      await playCountdownTone(3, true);
      await new Promise(r => setTimeout(r, 320));
      await playCountdownTone(2, true);
      await new Promise(r => setTimeout(r, 320));
      await playCountdownTone(1, true);
      await new Promise(r => setTimeout(r, 320));
      await playCountdownTone(0, true);
    } catch {
      // Audio playback error
    } finally {
      setTestingSound(false);
    }
  };

  const logos = brandingLogoUrls(config?.branding);

  const patchBrandingLogos = (update: (logos: string[]) => string[]) => {
    setDirty(true);
    setConfig(current => current
      ? { ...current, branding: { ...current.branding, logoUrls: update(brandingLogoUrls(current.branding)) } }
      : current);
  };

  const handleLogoUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (logos.length >= MAX_BRANDING_LOGOS) {
      setError(`ใส่โลโก้ได้สูงสุด ${MAX_BRANDING_LOGOS} รูป ลบรูปเดิมก่อนถ้าต้องการเปลี่ยน`);
      return;
    }

    setError(null);
    try {
      const logoUrl = await resizeLogoToDataUrl(file);
      patchBrandingLogos(current => [...current, logoUrl].slice(0, MAX_BRANDING_LOGOS));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'ไม่สามารถอัปโหลดโลโก้ได้');
    }
  };

  const removeLogoAt = (index: number) => patchBrandingLogos(current => current.filter((_logo, i) => i !== index));

  const displayAds = displayAdUrls(config?.displayAds);

  const patchDisplayAds = (update: (ads: string[]) => string[]) => {
    setDirty(true);
    setConfig(current => current
      ? { ...current, displayAds: update(displayAdUrls(current.displayAds)) }
      : current);
  };

  const handleAdUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    if (displayAds.length >= MAX_DISPLAY_ADS) {
      setError(`ใส่รูปโฆษณาได้สูงสุด ${MAX_DISPLAY_ADS} รูป ลบรูปเดิมก่อนถ้าต้องการเปลี่ยน`);
      return;
    }
    if (!key.trim()) {
      setError('ต้องใส่รหัสผู้ดูแลก่อนอัปโหลดรูปโฆษณา');
      return;
    }

    setError(null);
    setUploadingAd(true);
    try {
      const dataUrl = await resizeDisplayAdToDataUrl(file);
      const result = await api.adminUploadDisplayAd(key.trim(), dataUrl);
      if (!DISPLAY_AD_URL_PATTERN.test(result.url)) {
        throw new Error('เซิร์ฟเวอร์คืนที่อยู่รูปโฆษณาไม่ถูกต้อง');
      }
      patchDisplayAds(current => [...current, result.url].slice(0, MAX_DISPLAY_ADS));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'ไม่สามารถอัปโหลดรูปโฆษณาได้');
    } finally {
      setUploadingAd(false);
    }
  };

  const removeAdAt = (index: number) => {
    const url = displayAds[index];
    if (url && !removedAdUrls.current.includes(url)) {
      removedAdUrls.current = [...removedAdUrls.current, url];
    }
    patchDisplayAds(current => current.filter((_ad, i) => i !== index));
  };

  const loadStats = async (adminKey: string) => {
    try {
      const data = await api.getStats(adminKey);
      setStats(data);
    } catch {
      // optional stats
    }
  };

  const handleResetStats = async () => {
    if (!key) return;
    if (!window.confirm('คุณต้องการรีเซ็ตสถิติงานนี้ใช่หรือไม่?\n\nหมายเหตุ: จะรีเซ็ตเฉพาะตัวนับสถิติ ไฟล์รูปถ่ายและประวัติเซสชันทั้งหมดจะไม่ถูกลบ')) {
      return;
    }
    setResettingStats(true);
    setStatsMessage(null);
    try {
      await api.resetStats(key);
      setStatsMessage('รีเซ็ตสถิติเริ่มต้นงานใหม่เรียบร้อยแล้ว');
      setTimeout(() => setStatsMessage(null), 3500);
      await loadStats(key);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถรีเซ็ตสถิติได้');
    } finally {
      setResettingStats(false);
    }
  };

  useEffect(() => {
    void loadCatalog()
      .then(cat => setLayouts(cat.layouts))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => window.removeEventListener('beforeunload', warnBeforeUnload);
  }, [dirty]);

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, []);

  useEffect(() => {
    const handleDeviceChange = () => {
      void findCameras(false);
    };
    navigator.mediaDevices?.addEventListener('devicechange', handleDeviceChange);
    return () => {
      navigator.mediaDevices?.removeEventListener('devicechange', handleDeviceChange);
    };
  }, [config?.camera.defaultDeviceId]);

  const load = () => {
    if (!key.trim()) {
      setError('กรุณาใส่รหัสผู้ดูแลเพื่อโหลดการตั้งค่า');
      return;
    }
    setError(null);
    api
      .getSettings(key.trim())
      .then(value => {
        configRef.current = value;
        setConfig(value);
        removedAdUrls.current = [];
        setDirty(false);
        sessionStorage.setItem('pb-admin-key', key.trim());
        void loadStats(key.trim());
        setTimeout(() => {
          void findCameras(true);
        }, 150);
      })
      .catch(cause => setError(cause.message));
  };

  useEffect(() => {
    if (key) load();
  }, []);

  const handleLogout = () => {
    stopCameraStream();
    sessionStorage.removeItem('pb-admin-key');
    setKey('');
    setConfig(null);
    setStats(null);
  };

  // Unauthenticated Lock Gate
  if (!config) {
    return (
      <AdminLogin
        onUnlock={async (k) => {
          setKey(k);
          setError(null);
          try {
            const value = await api.getSettings(k.trim());
            configRef.current = value;
            setConfig(value);
            setDirty(false);
            sessionStorage.setItem('pb-admin-key', k.trim());
            void loadStats(k.trim());
            setTimeout(() => {
              void findCameras(true);
            }, 150);
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'รหัสผ่านไม่ถูกต้อง');
          }
        }}
        busy={saving}
        error={error}
        title="ตั้งค่าตู้ถ่ายภาพ"
        subtitle="ดูแลตู้ถ่ายภาพของคุณ"
      />
    );
  }

  const patch = <K extends keyof BoothConfig>(name: K, value: BoothConfig[K]) => {
    setDirty(true);
    setConfig({ ...config, [name]: value });
  };

  const toggleCountdown = (sec: number) => {
    const exists = config.countdown.includes(sec);
    let next: number[];
    if (exists) {
      if (config.countdown.length <= 1) {
        setError('ต้องมีตัวเลือกเวลานับถอยหลังอย่างน้อย 1 ค่า');
        return;
      }
      next = config.countdown.filter(s => s !== sec);
    } else {
      if (config.countdown.length >= MAX_COUNTDOWN_PRESETS) {
        setError(`เลือกเวลานับถอยหลังได้สูงสุด ${MAX_COUNTDOWN_PRESETS} ค่า`);
        return;
      }
      next = [...config.countdown, sec].sort((a, b) => a - b);
    }
    setError(null);
    setDirty(true);
    setConfig({ ...config, countdown: next });
  };

  const setDefaultCountdown = (sec: number) => {
    const reordered = [sec, ...config.countdown.filter(s => s !== sec)];
    patch('countdown', reordered);
  };

  const save = async () => {
    if (!key) {
      setError('ต้องใส่รหัสผู้ดูแลเพื่อบันทึกการตั้งค่า');
      return;
    }
    if (!config.event.name.trim()) {
      setError('ชื่องานต้องไม่ว่าง');
      return;
    }
    if (!EVENT_ID_PATTERN.test(config.event.id)) {
      setError(`รหัสงานไม่ถูกต้อง: ${EVENT_ID_ERROR}`);
      return;
    }
    if (config.countdown.length === 0) {
      setError('ต้องมีตัวเลือกเวลานับถอยหลังอย่างน้อย 1 ค่า');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await api.saveSettings(key, config);
      setConfig(updated);
      const removedAds = removedAdUrls.current;
      removedAdUrls.current = [];
      for (const url of removedAds) {
        await api.adminDeleteDisplayAd(key, url).catch(() => undefined);
      }
      setSaved(true);
      setDirty(false);
      setTimeout(() => setSaved(false), 2500);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'บันทึกการตั้งค่าไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const defaultCountdownValue = config.countdown[0] ?? 7;
  const selectTab = (tab: SettingsTabId) => {
    setActiveTab(tab);
    try {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${tab}`);
    } catch {
      // ignore history failures
    }
  };
  const discardChanges = () => {
    if (!dirty) return;
    if (!window.confirm('ยกเลิกการเปลี่ยนแปลงทั้งหมดและโหลดค่าที่บันทึกไว้ล่าสุดใช่หรือไม่?')) return;
    void load();
  };

  return (
    <div className="booth-root settings-page-wrap">
      {/* Cinematic vintage light leak and film grain matching DownloadScreen & PublicShare */}
      <div className="settings-leak" aria-hidden="true" />
      <div className="settings-grain" aria-hidden="true" />

      {/* Unified Booth Header */}
      <BoothHeader
        title="ตั้งค่าตู้ถ่ายภาพ"
        subtitle="ดูแลตู้ถ่ายภาพของคุณ"
        actions={
          <div className="settings-header-actions">
            <Link to="/" className="pb-btn pb-btn--ghost pb-btn--sm">
              ← หน้าหลัก
            </Link>
            <Link to="/staff" className="pb-btn pb-btn--secondary pb-btn--sm">
              คิวพิมพ์
            </Link>
            {dirty && (
              <button
                type="button"
                className="pb-btn pb-btn--danger pb-btn--sm"
                onClick={discardChanges}
                title="ยกเลิกการเปลี่ยนแปลงและโหลดค่าที่บันทึกไว้"
              >
                ยกเลิก
              </button>
            )}
            <button
              type="button"
              className="pb-btn pb-btn--primary pb-btn--sm settings-btn-save"
              onClick={() => void save()}
              disabled={saving}
            >
              {saving ? 'กำลังบันทึก…' : dirty ? 'บันทึกการเปลี่ยนแปลง' : saved ? 'บันทึกแล้ว ✓' : 'บันทึก'}
            </button>
            <StatusChip tone={dirty ? 'warn' : 'good'}>
              {dirty ? 'ยังไม่ได้บันทึก' : 'ผู้ดูแล'}
            </StatusChip>
            <button
              type="button"
              className="pb-btn pb-btn--ghost pb-btn--sm"
              onClick={handleLogout}
              title="ออกจากระบบและล็อกหน้าตั้งค่า"
            >
              ออกจากระบบ
            </button>
          </div>
        }
      />

      <main className="settings-shell">
        {/* Hero Section */}
        <div className="settings-hero">
          <div className="settings-hero-content">
            <span className="pb-eyebrow">สำหรับเจ้าของร้าน</span>
            <h1>จัดการตู้ถ่ายภาพของคุณ</h1>
            <p className="settings-lede">
              ทดสอบกล้อง ปรับเสียง โลโก้ สีพื้น และคิวพิมพ์ — ทำได้ในที่เดียว
            </p>
          </div>
          <div className="settings-hero-badge">
            <span className={`pb-chip ${dirty ? 'pb-chip--warn' : saved ? 'pb-chip--good' : 'pb-chip--good'}`}>
              <i className="pb-chip__dot" aria-hidden="true" />
              {dirty ? 'มีค่าที่ยังไม่ได้บันทึก' : saved ? 'บันทึกครบเรียบร้อย' : 'พร้อมใช้งาน'}
            </span>
            {saved && <span className="settings-saved-text">บันทึกสำเร็จ ✓</span>}
          </div>
        </div>

        {error && <ErrorBanner message={error} onClose={() => setError(null)} />}

        {/* Section tabs */}
        <nav className="settings-tabs" role="tablist" aria-label="หมวดการตั้งค่า">
          {SETTINGS_TABS.map(tab => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`settings-tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`settings-panel-${tab.id}`}
                className={`settings-tab ${selected ? 'is-active' : ''}`}
                onClick={() => selectTab(tab.id)}
              >
                <Icon />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="settings-panels">
          <div
            className="settings-panel"
            id="settings-panel-camera"
            role="tabpanel"
            aria-labelledby="settings-tab-camera"
            hidden={activeTab !== 'camera'}
          >
          {/* Card 1: Camera System */}
          <section className="settings-card" aria-labelledby="card-camera-title">
            <header className="settings-card-header">
              <span className="settings-card-icon" aria-hidden="true">
                <CameraIcon />
              </span>
              <div>
                <h2 id="card-camera-title">กล้อง</h2>
                <p>เลือกและทดสอบกล้องที่ใช้ถ่าย</p>
              </div>
            </header>

            {/* Live Camera Preview Box with Viewfinder HUD */}
            <div className="settings-camera-preview">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`settings-camera-video ${config.camera.mirror ? 'is-mirrored' : ''}`}
              />

              {/* Viewfinder corner brackets */}
              <div className="settings-hud-overlay" aria-hidden="true">
                <span className="settings-hud-corner tl" />
                <span className="settings-hud-corner tr" />
                <span className="settings-hud-corner bl" />
                <span className="settings-hud-corner br" />
                <span className="settings-hud-cross" />
              </div>

              <div className="settings-camera-overlay">
                <span className={`settings-camera-badge ${cameraActive ? 'is-live' : cameraError ? 'is-error' : 'is-idle'}`}>
                  <span className="settings-camera-dot" />
                  {cameraActive ? (streamResolution || 'กล้องทำงานปกติ') : cameraError ? 'เชื่อมต่อกล้องไม่ได้' : 'กำลังค้นหากล้อง…'}
                </span>
                {config.camera.mirror && (
                  <span className="settings-camera-badge is-mirror">
                    Mirror ON
                  </span>
                )}
              </div>

              {testSnapshotUrl && (
                <div className="settings-test-snapshot">
                  <img
                    src={testSnapshotUrl}
                    alt="ภาพทดสอบ"
                    className="settings-test-thumbnail"
                    title="ภาพตัวอย่างจากการทดสอบกล้อง"
                  />
                  <button
                    type="button"
                    className="settings-test-clear"
                    onClick={() => setTestSnapshotUrl(null)}
                    aria-label="ลบภาพทดสอบ"
                    title="ลบภาพทดสอบ"
                  >
                    ✕
                  </button>
                </div>
              )}
            </div>

            {/* Camera Selector */}
            <div className="settings-field">
              <label className="settings-field-label" htmlFor="camera-device-select">กล้องที่ใช้อยู่</label>
              <select
                id="camera-device-select"
                className="settings-select"
                value={config.camera.defaultDeviceId}
                onChange={event => {
                  const newDeviceId = event.target.value;
                  patch('camera', { ...config.camera, defaultDeviceId: newDeviceId });
                  void startCameraStream(newDeviceId);
                }}
              >
                <option value="">เลือกกล้อง</option>
                {config.camera.defaultDeviceId && !cameraDevices.some(d => d.deviceId === config.camera.defaultDeviceId) && (
                  <option value={config.camera.defaultDeviceId}>กล้องที่บันทึกไว้</option>
                )}
                {cameraDevices.map((device, index) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label || `กล้อง ${index + 1} (${device.deviceId.slice(0, 8)})`}
                  </option>
                ))}
              </select>

              <div className="settings-camera-actions">
                <button
                  type="button"
                  className="pb-btn pb-btn--secondary pb-btn--sm"
                  onClick={() => void findCameras(true)}
                  disabled={checkingCameras}
                >
                  {checkingCameras ? 'กำลังค้นหา…' : 'ค้นหาใหม่อีกครั้ง'}
                </button>
                <button
                  type="button"
                  className="pb-btn pb-btn--secondary pb-btn--sm"
                  onClick={handleCaptureTest}
                  disabled={!cameraActive}
                  title="ถ่ายรูปทดสอบ 1 รูปจากกล้อง"
                >
                  📸 ถ่ายรูปทดสอบ
                </button>
              </div>
              {cameraError && <small className="settings-hint is-error">{cameraError}</small>}
            </div>

            {/* Resolution Selector */}
            <div className="settings-field">
              <label className="settings-field-label" htmlFor="camera-res-select">ความคมชัดของภาพ</label>
              <select
                id="camera-res-select"
                className="settings-select"
                value={config.camera.resolution}
                onChange={event => {
                  const newRes = event.target.value as typeof config.camera.resolution;
                  patch('camera', { ...config.camera, resolution: newRes });
                  void startCameraStream(config.camera.defaultDeviceId, newRes);
                }}
              >
                {RESOLUTION_OPTIONS.map(option => {
                  const supported = !cameraMax || (option.width <= cameraMax.width && option.height <= cameraMax.height);
                  return (
                    <option key={option.value} value={option.value} disabled={!supported}>
                      {supported ? option.label : `${option.label} — กล้องไม่รองรับ`}
                    </option>
                  );
                })}
              </select>
              <small className="settings-hint">
                {cameraMax
                  ? `กล้องนี้รองรับสูงสุด ${cameraMax.width} × ${cameraMax.height} px — แสดงเฉพาะค่าที่กล้องให้ได้จริง`
                  : cameraActive
                    ? 'ไม่สามารถอ่านความสามารถของกล้องนี้ได้ — ระบบจะใช้ค่าที่ใกล้เคียงที่สุดที่กล้องให้ได้'
                    : 'เปิดกล้องเพื่อดูความละเอียดสูงสุดที่กล้องรองรับจริง'}
              </small>
              {cameraActive && negotiatedRes && (() => {
                const [reqW, reqH] = config.camera.resolution.split('x').map(Number);
                return negotiatedRes.width !== reqW || negotiatedRes.height !== reqH ? (
                  <small className="settings-hint is-error">
                    กล้องไม่สามารถให้ {reqW}×{reqH} ตามที่เลือก — ได้จริง {negotiatedRes.width} × {negotiatedRes.height} px
                  </small>
                ) : null;
              })()}
            </div>

            {/* Mirror Toggle Switch */}
            <label className="settings-switch-card">
              <div className="settings-switch-text">
                <strong>สะท้อนภาพเหมือนกระจก (Mirror)</strong>
                <small>เปิด/ปิดได้ตามวาง ให้ภาพเหมือนกระจกเงา</small>
              </div>
              <div className="settings-switch">
                <input
                  type="checkbox"
                  checked={config.camera.mirror}
                  onChange={event => patch('camera', { ...config.camera, mirror: event.target.checked })}
                />
                <span className="settings-switch-slider" aria-hidden="true" />
              </div>
            </label>
          </section>
          </div>

          <div
            className="settings-panel"
            id="settings-panel-branding"
            role="tabpanel"
            aria-labelledby="settings-tab-branding"
            hidden={activeTab !== 'branding'}
          >
          {/* Card 2: Shooting & Branding */}
          <section className="settings-card" aria-labelledby="card-branding-title">
            <header className="settings-card-header">
              <span className="settings-card-icon" aria-hidden="true">
                <PaletteIcon />
              </span>
              <div>
                <h2 id="card-branding-title">หน้าตาภาพและโลโก้</h2>
                <p>โลโก้ ตัวอักษรข้างโลโก้ เวลานับถอยหลัง และสีพื้นเริ่มต้น</p>
              </div>
            </header>

            <div className="settings-subsection">
              <h3 className="settings-subsection-title">โลโก้และตัวอักษร</h3>
            {/* Logos */}
            <div className="settings-field">
              <label className="settings-field-label">โลโก้ (สูงสุด {MAX_BRANDING_LOGOS} รูป)</label>
              <div className="settings-logo-uploader">
                <div className="settings-logo-preview" aria-label="ตัวอย่างโลโก้">
                  {logos.length > 0 ? (
                    logos.map((logo, index) => (
                      <figure className="settings-logo-thumb" key={`${index}-${logo.slice(0, 32)}`}>
                        <span className="settings-logo-thumb-clip">
                          <img src={logo} alt={`โลโก้ ${index + 1}`} />
                        </span>
                        <button
                          type="button"
                          className="settings-logo-remove-one"
                          onClick={() => removeLogoAt(index)}
                          aria-label={`ลบโลโก้ ${index + 1}`}
                          title="ลบโลโก้นี้"
                        >
                          ✕
                        </button>
                      </figure>
                    ))
                  ) : (
                    <div className="settings-logo-placeholder" aria-hidden="true">
                      <span>ใช้โลโก้เริ่มต้น</span>
                    </div>
                  )}
                </div>
                <div className="settings-logo-actions">
                  {logos.length < MAX_BRANDING_LOGOS && (
                    <label className="pb-btn pb-btn--secondary pb-btn--sm settings-logo-upload-button">
                      {logos.length === 0 ? '+ อัปโหลดโลโก้' : `+ เพิ่มโลโก้ (${logos.length}/${MAX_BRANDING_LOGOS})`}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={event => void handleLogoUpload(event)}
                      />
                    </label>
                  )}
                  {logos.length > 0 && (
                    <button
                      type="button"
                      className="pb-btn pb-btn--ghost pb-btn--sm settings-logo-remove"
                      onClick={() => patch('branding', { ...config?.branding, logoUrls: [] })}
                    >
                      ลบโลโก้ทั้งหมด
                    </button>
                  )}
                </div>
              </div>
              <small className="settings-hint">
                แนะนำไฟล์ PNG หรือ WebP พื้นหลังโปร่งใส — แสดงในหน้าตู้และหน้าแชร์ภาพ
              </small>
            </div>

            {/* Brand Text next to the logo */}
            <div className="settings-field">
              <label className="settings-field-label" htmlFor="brand-text-input">ตัวอักษรข้างโลโก้</label>
              <input
                id="brand-text-input"
                type="text"
                className="settings-input"
                maxLength={MAX_BRAND_TEXT}
                placeholder="เช่น ชื่อร้าน / ชื่อสตูดิโอ"
                value={config?.branding?.brandText ?? ''}
                onChange={event => patch('branding', { ...config?.branding, brandText: event.target.value })}
              />
              <small className="settings-hint">
                แสดงข้างโลโก้ในหน้าตู้และหน้าแชร์ภาพ และเป็นข้อความใหญ่บนจอ /display ตอนจอว่าง (ไม่เกิน {MAX_BRAND_TEXT} ตัวอักษร)
              </small>
            </div>
            </div>

            {/* Idle display ad images */}
            <div className="settings-subsection">
              <h3 className="settings-subsection-title">จอว่าง /display</h3>
            <div className="settings-field">
              <label className="settings-field-label">รูปโฆษณาจอว่าง /display (สูงสุด {MAX_DISPLAY_ADS} รูป)</label>
              <div className="settings-logo-uploader">
                <div className="settings-logo-preview" aria-label="ตัวอย่างรูปโฆษณา">
                  {displayAds.length > 0 ? (
                    displayAds.map((ad, index) => (
                      <figure className="settings-logo-thumb settings-ad-thumb" key={ad}>
                        <span className="settings-logo-thumb-clip">
                          <img src={ad} alt={`รูปโฆษณา ${index + 1}`} />
                        </span>
                        <button
                          type="button"
                          className="settings-logo-remove-one"
                          onClick={() => removeAdAt(index)}
                          aria-label={`ลบรูปโฆษณา ${index + 1}`}
                          title="ลบรูปโฆษณานี้"
                        >
                          ✕
                        </button>
                      </figure>
                    ))
                  ) : (
                    <div className="settings-logo-placeholder" aria-hidden="true">
                      <span>ยังไม่มีรูปโฆษณา — จะแสดงโลโก้/ตัวอักษรข้างโลโก้แทน</span>
                    </div>
                  )}
                </div>
                <div className="settings-logo-actions">
                  {displayAds.length < MAX_DISPLAY_ADS && (
                    <label className="pb-btn pb-btn--secondary pb-btn--sm settings-logo-upload-button">
                      {uploadingAd
                        ? 'กำลังอัปโหลด…'
                        : displayAds.length === 0
                          ? '+ อัปโหลดรูปโฆษณา'
                          : `+ เพิ่มรูปโฆษณา (${displayAds.length}/${MAX_DISPLAY_ADS})`}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        disabled={uploadingAd}
                        onChange={event => void handleAdUpload(event)}
                      />
                    </label>
                  )}
                  {displayAds.length > 0 && (
                    <button
                      type="button"
                      className="pb-btn pb-btn--ghost pb-btn--sm settings-logo-remove"
                      onClick={() => {
                        for (const url of displayAds) {
                          if (!removedAdUrls.current.includes(url)) removedAdUrls.current = [...removedAdUrls.current, url];
                        }
                        patchDisplayAds(() => []);
                      }}
                    >
                      ลบรูปโฆษณาทั้งหมด
                    </button>
                  )}
                </div>
              </div>
              <small className="settings-hint">
                แสดงเต็มจอบนหน้า /display ตอนจอว่าง — ถ้าไม่ใส่รูป จะแสดงโลโก้และตัวอักษรข้างโลโก้จากการตั้งค่าด้านบนแทน (ถ้าไม่มีตัวอักษรจะแสดงแค่โลโก้) อย่าลืมกดบันทึก
              </small>
              <div className="settings-inline-field">
                <label className="settings-field-label" htmlFor="display-ad-interval-input">เวลาสลับรูปโฆษณา (วินาที)</label>
                <input
                  id="display-ad-interval-input"
                  type="number"
                  className="settings-input settings-input--narrow"
                  min={MIN_DISPLAY_AD_INTERVAL}
                  max={MAX_DISPLAY_AD_INTERVAL}
                  step={1}
                  value={displayAdIntervalSeconds(config?.displayAdInterval)}
                  onChange={event => {
                    const value = Number(event.currentTarget.value);
                    if (Number.isFinite(value)) {
                      patch('displayAdInterval', Math.min(MAX_DISPLAY_AD_INTERVAL, Math.max(MIN_DISPLAY_AD_INTERVAL, Math.round(value))));
                    }
                  }}
                />
                <small className="settings-hint">
                  กำหนดได้ {MIN_DISPLAY_AD_INTERVAL}–{MAX_DISPLAY_AD_INTERVAL} วินาที (ค่าเริ่มต้น 6 วินาที)
                </small>
              </div>
            </div>
            </div>

            {/* Countdown Presets */}
            <div className="settings-subsection">
              <h3 className="settings-subsection-title">เวลานับถอยหลังและสีพื้น</h3>
            <div className="settings-field">
              <label className="settings-field-label">ตัวเลือกเวลานับถอยหลัง</label>
              <div className="settings-chip-group">
                {COUNTDOWN_PRESETS.map(sec => {
                  const isChecked = config.countdown.includes(sec);
                  return (
                    <button
                      key={sec}
                      type="button"
                      aria-pressed={isChecked}
                      onClick={() => toggleCountdown(sec)}
                      className={`settings-countdown-chip ${isChecked ? 'is-selected' : ''}`}
                    >
                      {sec} วินาที
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Default Countdown Choice */}
            {config.countdown.length > 1 && (
              <div className="settings-field">
                <label className="settings-field-label" htmlFor="default-countdown-select">เวลานับถอยหลังเริ่มต้น</label>
                <select
                  id="default-countdown-select"
                  className="settings-select"
                  value={defaultCountdownValue}
                  onChange={e => setDefaultCountdown(Number(e.target.value))}
                >
                  {config.countdown.map(sec => (
                    <option key={sec} value={sec}>
                      {sec} วินาที (ค่าเริ่มต้นเมื่อเริ่มรอบใหม่)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Background Color Picker & Palettes */}
            <div className="settings-field">
              <label className="settings-field-label">สีพื้นหลังเฟรมภาพเริ่มต้น</label>
              <div className="settings-color-row">
                <div className="settings-color-input-wrap">
                  <input
                    type="color"
                    value={config.defaultBackground}
                    onChange={event => patch('defaultBackground', event.target.value)}
                    aria-label="เลือกสีพื้นหลังเริ่มต้น"
                  />
                  <span className="settings-color-hex">{config.defaultBackground}</span>
                </div>
                <div className="settings-palette" aria-label="จานสีแนะนำ">
                  {COLOR_PRESETS.map(preset => (
                    <button
                      key={preset.value}
                      type="button"
                      title={preset.name}
                      className={`settings-palette-btn ${config.defaultBackground.toLowerCase() === preset.value.toLowerCase() ? 'is-active' : ''}`}
                      style={{ backgroundColor: preset.value }}
                      onClick={() => patch('defaultBackground', preset.value)}
                      aria-label={preset.name}
                    />
                  ))}
                </div>
              </div>
            </div>
            </div>
          </section>
          </div>

          <div
            className="settings-panel"
            id="settings-panel-frames"
            role="tabpanel"
            aria-labelledby="settings-tab-frames"
            hidden={activeTab !== 'frames'}
          >
          {/* Frame Studio: admin uploads and positions overlay frames */}
          <FrameStudio
            adminKey={key}
            framesEnabled={config.framesEnabled !== false}
            onToggleFramesEnabled={(enabled) => patch('framesEnabled', enabled)}
          />
          </div>

          <div
            className="settings-panel"
            id="settings-panel-audio"
            role="tabpanel"
            aria-labelledby="settings-tab-audio"
            hidden={activeTab !== 'audio'}
          >
          {/* Card 3: Audio & Print Queue */}
          <section className="settings-card" aria-labelledby="card-audio-title">
            <header className="settings-card-header">
              <span className="settings-card-icon" aria-hidden="true">
                <AudioIcon />
              </span>
              <div>
                <h2 id="card-audio-title">เสียงและคิวพิมพ์</h2>
                <p>เสียงนับถอยหลัง และปุ่มขอพิมพ์รูปจากมือถือ</p>
              </div>
            </header>

            <div className="settings-switches-group">
              {/* Sound Toggle + Test Button */}
              <div className="settings-sound-row">
                <label className="settings-switch-card">
                  <div className="settings-switch-text">
                    <strong>เสียงนับถอยหลัง</strong>
                    <small>เสียงบี๊บจังหวะนับถอยหลังและเสียงชัตเตอร์</small>
                  </div>
                  <div className="settings-switch">
                    <input
                      type="checkbox"
                      checked={config.sound}
                      onChange={event => patch('sound', event.target.checked)}
                    />
                    <span className="settings-switch-slider" aria-hidden="true" />
                  </div>
                </label>
                <button
                  type="button"
                  className="pb-btn pb-btn--secondary pb-btn--sm settings-btn-test-sound"
                  onClick={() => void handleTestSound()}
                  disabled={testingSound}
                  title="ทดสอบเล่นเสียงสัญญาณนับถอยหลังออกลำโพง"
                >
                  {testingSound ? 'กำลังเล่นเสียง…' : '🔊 ทดสอบเสียง'}
                </button>
              </div>

              {/* Print Queue Toggle */}
              <label className="settings-switch-card">
                <div className="settings-switch-text">
                  <strong>ปุ่มพิมพ์รูปจากมือถือ</strong>
                  <small>
                    ให้ผู้มาถ่ายกดขอพิมพ์จากมือถือตัวเองได้ (ดูคิวได้ที่หน้า /staff)
                  </small>
                </div>
                <div className="settings-switch">
                  <input
                    type="checkbox"
                    checked={config.printEnabled === true}
                    onChange={event => patch('printEnabled', event.target.checked)}
                  />
                  <span className="settings-switch-slider" aria-hidden="true" />
                </div>
              </label>
            </div>
          </section>
          </div>

          <div
            className="settings-panel"
            id="settings-panel-data"
            role="tabpanel"
            aria-labelledby="settings-tab-data"
            hidden={activeTab !== 'data'}
          >
          {/* Card 4: Event & Storage Management */}
          <section className="settings-card" aria-labelledby="card-storage-title">
            <header className="settings-card-header">
              <span className="settings-card-icon" aria-hidden="true">
                <StorageIcon />
              </span>
              <div>
                <h2 id="card-storage-title">ข้อมูลงาน</h2>
                <p>ชื่องาน ระยะเวลาเก็บไฟล์ และพื้นที่ที่ใช้</p>
              </div>
            </header>

            <div className="settings-field-grid">
              <div className="settings-field settings-field--wide" >
                <label className="settings-field-label" htmlFor="event-name-input">ชื่องาน</label>
              <input
                id="event-name-input"
                className="settings-input"
                value={config.event.name}
                onChange={event => patch('event', { ...config.event, name: event.target.value })}
              />
              <small className="settings-hint">แสดงบนหน้าจอตู้และหน้าแชร์ภาพ</small>
            </div>

            <div className="settings-field">
              <label className="settings-field-label" htmlFor="event-id-input">รหัสงาน</label>
              <input
                id="event-id-input"
                className="settings-input"
                value={config.event.id}
                onChange={event => patch('event', { ...config.event, id: event.target.value.trim() })}
                pattern="[A-Za-z0-9_-]+"
                title={EVENT_ID_ERROR}
              />
              <small className={`settings-hint ${EVENT_ID_PATTERN.test(config.event.id) ? '' : 'is-error'}`}>
                {EVENT_ID_PATTERN.test(config.event.id)
                  ? 'ใช้เป็นชื่อโฟลเดอร์สำหรับจัดเก็บไฟล์ภาพ'
                  : `รหัสงานนี้ใช้ไม่ได้: ${EVENT_ID_ERROR}`}
              </small>
            </div>

            <div className="settings-field">
              <label className="settings-field-label" htmlFor="retention-input">เก็บไฟล์ไว้นาน (ชั่วโมง)</label>
              <input
                id="retention-input"
                className="settings-input"
                type="number"
                min="1"
                max="8760"
                value={config.retentionHours}
                onChange={event => patch('retentionHours', Math.max(1, Number(event.target.value) || 24))}
              />
              <small className="settings-hint">ไฟล์หมดอายุถูกลบอัตโนมัติ</small>
            </div>
            </div>

            {/* Live Storage & Photo Stats */}
            {stats && (
              <div className="settings-stats-section">
                <label className="settings-field-label">สถิติจริง</label>
                <div className="settings-stats-grid">
                  <div className="settings-stat-card">
                    <span className="settings-stat-label">พื้นที่ที่ใช้ไป</span>
                    <strong className="settings-stat-val">{formatBytes(stats.storage.usedBytes)}</strong>
                  </div>
                  <div className="settings-stat-card">
                    <span className="settings-stat-label">รอบถ่ายวันนี้</span>
                    <strong className="settings-stat-val">{stats.today.sessions} รอบ</strong>
                  </div>
                  <div className="settings-stat-card">
                    <span className="settings-stat-label">รูปทั้งหมด</span>
                    <strong className="settings-stat-val">{stats.allTime.photos} รูป</strong>
                  </div>
                </div>

                <div className="settings-reset-card">
                  <div className="settings-reset-info">
                    <strong>เริ่มงานใหม่</strong>
                    <small>รีเซ็ตตัวนับสถิติ (รูปเก่าไม่ถูกลบ)</small>
                  </div>
                  <button
                    type="button"
                    className="pb-btn pb-btn--danger pb-btn--sm"
                    onClick={() => void handleResetStats()}
                    disabled={resettingStats}
                  >
                    {resettingStats ? 'กำลังรีเซ็ต…' : 'รีเซ็ตสถิติงาน'}
                  </button>
                </div>
                {statsMessage && <div className="settings-stats-toast">{statsMessage}</div>}
              </div>
            )}
          </section>
          </div>
        </div>
      </main>

      {dirty && (
        <div className="settings-savebar" role="region" aria-label="บันทึกการเปลี่ยนแปลง">
          <span className="settings-savebar__text">
            <i aria-hidden="true" />
            มีการเปลี่ยนแปลงที่ยังไม่ได้บันทึก
          </span>
          <div className="settings-savebar__actions">
            <button
              type="button"
              className="pb-btn pb-btn--ghost pb-btn--sm"
              onClick={discardChanges}
            >
              ยกเลิก
            </button>
            <button
              type="button"
              className="pb-btn pb-btn--primary pb-btn--sm"
              onClick={() => void save()}
              disabled={saving}
            >
              {saving ? 'กำลังบันทึก…' : 'บันทึกการเปลี่ยนแปลง'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
