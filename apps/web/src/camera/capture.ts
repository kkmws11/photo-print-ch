import { coverCrop } from './crop';

export const captureFrame = (
  video: HTMLVideoElement,
  mirror: boolean,
  lightingColor = '#ffffff',
  targetAspect = video.videoWidth / video.videoHeight
) => new Promise<Blob>((resolve, reject) => {
  if (!video.videoWidth || !video.videoHeight) {
    reject(new Error('The camera preview is not ready yet.'));
    return;
  }

  const safeAspect = Number.isFinite(targetAspect) && targetAspect > 0
    ? targetAspect
    : video.videoWidth / video.videoHeight;
  const crop = coverCrop(video.videoWidth, video.videoHeight, safeAspect);
  const canvas = document.createElement('canvas');
  // Keep the source crop at its native pixel dimensions. Using the full video
  // width here enlarged portrait/4:3 crops before compositing and softened them.
  canvas.width = Math.max(1, Math.round(crop.width));
  canvas.height = Math.max(1, Math.round(crop.height));

  const context = canvas.getContext('2d', { alpha: false });
  if (!context) {
    reject(new Error('Image capture is not supported by this browser.'));
    return;
  }
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  if (mirror) {
    context.translate(canvas.width, 0);
    context.scale(-1, 1);
  }
  context.drawImage(video, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);
  if (lightingColor.toLowerCase() !== '#ffffff') {
    context.save();
    context.globalCompositeOperation = 'screen';
    context.globalAlpha = .18;
    context.fillStyle = lightingColor;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.restore();
  }
  canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error('The photo could not be encoded.')),
    'image/jpeg',
    .98
  );
});
// Reusable singleton AudioContext with DynamicsCompressor to prevent audio driver overload,
// volume spiking, and digital clipping/distortion ("เสียงแตก") on rapid countdown ticks.
let sharedAudioCtx: AudioContext | null = null;
let masterLimiter: DynamicsCompressorNode | null = null;

function getAudioContext(): { ctx: AudioContext; limiter: DynamicsCompressorNode } | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  try {
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
      masterLimiter = null;
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    if (!masterLimiter) {
      masterLimiter = sharedAudioCtx.createDynamicsCompressor();
      masterLimiter.threshold.setValueAtTime(-6, sharedAudioCtx.currentTime);
      masterLimiter.knee.setValueAtTime(20, sharedAudioCtx.currentTime);
      masterLimiter.ratio.setValueAtTime(12, sharedAudioCtx.currentTime);
      masterLimiter.attack.setValueAtTime(0.002, sharedAudioCtx.currentTime);
      masterLimiter.release.setValueAtTime(0.15, sharedAudioCtx.currentTime);
      masterLimiter.connect(sharedAudioCtx.destination);
    }
    return { ctx: sharedAudioCtx, limiter: masterLimiter };
  } catch {
    return null;
  }
}

export const playCountdownTone = async (value: number, sound: boolean) => {
  if (!sound) return;
  const audio = getAudioContext();
  if (!audio) return;
  const { ctx, limiter } = audio;

  const now = ctx.currentTime;

  if (value === 0) {
    // Shutter / Capture: Crisp mechanical shutter click transient + bright celebratory chime
    try {
      // 1. Shutter click transient (filtered micro noise burst)
      const bufferSize = Math.floor(ctx.sampleRate * 0.035);
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1600, now);
      filter.Q.setValueAtTime(2.2, now);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.07, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(limiter);
      noise.start(now);

      // 2. Celebratory harmonious bell chord (C6 1046.5Hz + E6 1318.5Hz)
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const toneGain = ctx.createGain();

      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(1046.5, now);

      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(1318.5, now);

      toneGain.gain.setValueAtTime(0.0001, now);
      toneGain.gain.linearRampToValueAtTime(0.08, now + 0.008);
      toneGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      toneGain.gain.linearRampToValueAtTime(0, now + 0.26);

      osc1.connect(toneGain);
      osc2.connect(toneGain);
      toneGain.connect(limiter);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.26);
      osc2.stop(now + 0.26);
    } catch {
      // Audio is an optional enhancement.
    }
  } else {
    // Countdown (3, 2, 1...): Soft, warm studio marimba chime with melodic ascending pitch
    const pitches: Record<number, number> = {
      1: 783.99, // G5 (brightest anticipation)
      2: 659.25, // E5
      3: 587.33, // D5 (warm & clear)
      4: 523.25, // C5
      5: 440.00  // A4
    };
    const freq = pitches[value] ?? (520 + (value <= 3 ? (4 - value) * 80 : 0));

    try {
      const osc = ctx.createOscillator();
      const oscHarmonic = ctx.createOscillator();
      const toneGain = ctx.createGain();
      const harmonicGain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      // Subtle warm octave overtone
      oscHarmonic.type = 'sine';
      oscHarmonic.frequency.setValueAtTime(freq * 2, now);
      harmonicGain.gain.setValueAtTime(0.02, now);

      // Smooth anti-click envelope: 6ms linear attack, exponential decay, clean zero cut
      toneGain.gain.setValueAtTime(0.0001, now);
      toneGain.gain.linearRampToValueAtTime(0.10, now + 0.006);
      toneGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      toneGain.gain.linearRampToValueAtTime(0, now + 0.13);

      osc.connect(toneGain);
      oscHarmonic.connect(harmonicGain);
      harmonicGain.connect(toneGain);
      toneGain.connect(limiter);

      osc.start(now);
      oscHarmonic.start(now);
      osc.stop(now + 0.14);
      oscHarmonic.stop(now + 0.14);
    } catch {
      // Audio is an optional enhancement.
    }
  }
};
