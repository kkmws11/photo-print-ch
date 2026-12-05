/**
 * Background patterns: every pattern is a shape plus two colours, and the whole
 * choice round-trips through `backgroundColor` as a single string.
 *
 * Wire format: `pattern:<shape>:<ink>:<paper>:<size>`
 *   shape  one of the ids in PATTERN_SHAPES (polka, grid, stars, hearts,
 *          gingham, stripes-v, stripes-h, rainbow-v, pastel-h)
 *   ink    the pattern itself, #rrggbb
 *   paper  the surface behind it, #rrggbb
 *   size   cell size in source pixels, so density survives a resize
 *
 * Both colours are validated before they reach the store, because this string is
 * rendered on a canvas and also stored in the session's `backgroundColor`.
 */

export type PatternShape =
  | 'stars'
  | 'hearts'
  | 'gingham'
  | 'stripes-v'
  | 'stripes-h'
  | 'rainbow-v'
  | 'pastel-h'
  | 'polka'
  | 'grid';

export const PATTERN_SHAPES: ReadonlyArray<{ id: PatternShape; name: string; desc: string; icon: string }> = [
  {
    id: 'stars',
    name: 'ดาว',
    desc: '',
    icon: ''
  },
  {
    id: 'hearts',
    name: 'หัวใจ',
    desc: '',
    icon: ''
  },
  {
    id: 'gingham',
    name: 'สก็อต',
    desc: '',
    icon: ''
  },
  {
    id: 'stripes-v',
    name: 'ริ้วแนวตั้ง',
    desc: '',
    icon: ''
  },
  {
    id: 'stripes-h',
    name: 'ริ้วแนวนอน',
    desc: '',
    icon: ''
  },
  {
    id: 'rainbow-v',
    name: 'สายรุ้งแนวนอน',
    desc: '',
    icon: ''
  },
  {
    id: 'pastel-h',
    name: 'พาสเทลแนวนอน',
    desc: '',
    icon: ''
  },
  {
    id: 'polka',
    name: 'จุดกลม',
    desc: '',
    icon: ''
  },
  {
    id: 'grid',
    name: 'ตาราง',
    desc: '',
    icon: ''
  }
] as const;

/** The display name for a shape, so callers never repeat the Thai literals. */
export const patternName = (shape: PatternShape): string =>
  PATTERN_SHAPES.find(entry => entry.id === shape)?.name ?? 'ลาย';

/**
 * Ink colours for the pattern. Includes white for dark/pastel surfaces as well
 * as vivid and deep tones.
 */
export const INK_COLORS: ReadonlyArray<{ value: string; name: string }> = [
  { value: '#ffffff', name: 'ขาว' },
  { value: '#18181b', name: 'ดำ' },
  { value: '#9ca3af', name: 'เทาอ่อน' },
  { value: '#be185d', name: 'ชมพูเข้ม' },
  { value: '#f472b6', name: 'ชมพูพาสเทล' },
  { value: '#1d4ed8', name: 'น้ำเงิน' },
  { value: '#38bdf8', name: 'ฟ้า' },
  { value: '#047857', name: 'เขียว' },
  { value: '#a16207', name: 'ทอง' },
  { value: '#c2410c', name: 'ส้ม' },
  { value: '#7c3aed', name: 'ม่วง' }
] as const;

/** The surface the pattern sits on. */
export const PAPER_COLORS: ReadonlyArray<{ value: string; name: string }> = [
  { value: '#ffffff', name: 'ขาว' },
  { value: '#fffbeb', name: 'ครีม' },
  { value: '#fce7f3', name: 'ชมพูอ่อน' },
  { value: '#f472b6', name: 'ชมพูสด' },
  { value: '#fef3c7', name: 'เหลืองเนย' },
  { value: '#dbeafe', name: 'ฟ้าพาสเทล' },
  { value: '#dcfce7', name: 'เขียวมิ้นต์' },
  { value: '#f3e8ff', name: 'ม่วงลาเวนเดอร์' },
  { value: '#18181b', name: 'ดำมิดไนท์' }
] as const;

export const PATTERN_PREFIX = 'pattern:';

const HEX = /^#[0-9a-f]{6}$/i;
const SHAPES = new Set<string>(PATTERN_SHAPES.map(shape => shape.id));

export interface PatternSpec {
  shape: PatternShape;
  ink: string;
  paper: string;
  size: number;
}

export const defaultPattern = (): PatternSpec => ({
  shape: 'stars',
  ink: '#18181b',
  paper: '#ffffff',
  size: 28
});

/** Build the string the store and the server both see. */
export const encodePattern = (spec: PatternSpec): string =>
  `${PATTERN_PREFIX}${spec.shape}:${spec.ink}:${spec.paper}:${Math.round(spec.size)}`;

/**
 * Parse a stored background value. Returns null unless it is a complete, valid
 * pattern string, so a truncated or hand-edited value can never paint garbage.
 */
export const decodePattern = (value: string | null | undefined): PatternSpec | null => {
  if (!value || !value.startsWith(PATTERN_PREFIX)) return null;
  const parts = value.slice(PATTERN_PREFIX.length).split(':');
  if (parts.length !== 4) return null;
  const [shape, ink, paper, rawSize] = parts as [string, string, string, string];
  if (!SHAPES.has(shape)) return null;
  if (!HEX.test(ink) || !HEX.test(paper)) return null;
  const size = Number(rawSize);
  if (!Number.isFinite(size) || size < 8 || size > 120) return null;
  return { shape: shape as PatternShape, ink: ink.toLowerCase(), paper: paper.toLowerCase(), size };
};

/** The flat colours a guest can pick when they do not want a pattern. */
export const SOLID_COLORS: ReadonlyArray<{ value: string; name: string }> = [
  { value: '#ffffff', name: 'ขาวคลีน' },
  { value: '#f5f0e8', name: 'ครีมอบอุ่น' },
  { value: '#fce7f3', name: 'ชมพูพาสเทล' },
  { value: '#fef3c7', name: 'เหลืองเนย' },
  { value: '#dbeafe', name: 'ฟ้าเบบี้บลู' },
  { value: '#dcfce7', name: 'เขียวมิ้นต์' },
  { value: '#f3e8ff', name: 'ม่วงลาเวนเดอร์' },
  { value: '#fed7aa', name: 'ส้มพีช' },
  { value: '#e2e8f0', name: 'เทาพรีเมียม' },
  { value: '#18181b', name: 'ดำมิดไนท์' }
] as const;

/** Density presets, in source pixels. Smaller means a busier pattern. */
export const SIZES: ReadonlyArray<{ value: number; name: string }> = [
  { value: 18, name: 'ถี่' },
  { value: 28, name: 'กลาง' },
  { value: 44, name: 'โปร่ง' }
] as const;

export interface PatternPreset {
  id: string;
  name: string;
  value: string;
  spec?: PatternSpec;
}

/**
 * The ready-made frames. Each one is a shape in two colours, named for exactly
 * what it is - a guest picking a frame does not want a mood board, they want to
 * know which one they are about to print.
 */
export const PATTERN_PRESETS: ReadonlyArray<PatternPreset> = [
  {
    id: 'preset-stars-mono',
    name: 'ดาวมินิมอล',
    value: 'pattern:stars:#18181b:#ffffff:28',
    spec: { shape: 'stars', ink: '#18181b', paper: '#ffffff', size: 28 }
  },
  {
    id: 'preset-hearts-pink',
    name: 'หัวใจหวานชมพู',
    value: 'pattern:hearts:#ffffff:#f472b6:28',
    spec: { shape: 'hearts', ink: '#ffffff', paper: '#f472b6', size: 28 }
  },
  {
    id: 'preset-rainbow-vertical',
    name: 'สายรุ้งสดใส',
    value: 'pattern:rainbow-v:#ef4444:#ffffff:24',
    spec: { shape: 'rainbow-v', ink: '#ef4444', paper: '#ffffff', size: 24 }
  },
  {
    id: 'preset-pastel-stripes',
    name: 'พาสเทลละมุน',
    value: 'pattern:pastel-h:#4a90e2:#ffffff:24',
    spec: { shape: 'pastel-h', ink: '#4a90e2', paper: '#ffffff', size: 24 }
  },
  {
    id: 'preset-gingham-blue',
    name: 'สก็อตฟ้าสดใส',
    value: 'pattern:gingham:#38bdf8:#ffffff:28',
    spec: { shape: 'gingham', ink: '#38bdf8', paper: '#ffffff', size: 28 }
  },
  {
    id: 'preset-gingham-black',
    name: 'สก็อตขาวดำ',
    value: 'pattern:gingham:#18181b:#ffffff:28',
    spec: { shape: 'gingham', ink: '#18181b', paper: '#ffffff', size: 28 }
  },
  {
    id: 'preset-stars-midnight',
    name: 'ดาวกลางคืน',
    value: 'pattern:stars:#fbbf24:#18181b:28',
    spec: { shape: 'stars', ink: '#fbbf24', paper: '#18181b', size: 28 }
  },
  {
    id: 'preset-hearts-cherry',
    name: 'หัวใจเชอร์รีครีม',
    value: 'pattern:hearts:#be185d:#fffbeb:24',
    spec: { shape: 'hearts', ink: '#be185d', paper: '#fffbeb', size: 24 }
  },
  {
    id: 'preset-stripes-chic',
    name: 'ริ้วชิคขาวดำ',
    value: 'pattern:stripes-v:#18181b:#ffffff:28',
    spec: { shape: 'stripes-v', ink: '#18181b', paper: '#ffffff', size: 28 }
  },
  {
    id: 'preset-polka-pink',
    name: 'จุดชมพูพาสเทล',
    value: 'pattern:polka:#f472b6:#ffffff:28',
    spec: { shape: 'polka', ink: '#f472b6', paper: '#ffffff', size: 28 }
  },
  {
    id: 'preset-polka-mint',
    name: 'จุดมิ้นต์สดชื่น',
    value: 'pattern:polka:#047857:#dcfce7:28',
    spec: { shape: 'polka', ink: '#047857', paper: '#dcfce7', size: 28 }
  },
  {
    id: 'preset-stripes-sky',
    name: 'ริ้วฟ้าซัมเมอร์',
    value: 'pattern:stripes-h:#38bdf8:#ffffff:28',
    spec: { shape: 'stripes-h', ink: '#38bdf8', paper: '#ffffff', size: 28 }
  },
  {
    id: 'preset-gingham-lilac',
    name: 'สก็อตลาเวนเดอร์',
    value: 'pattern:gingham:#7c3aed:#f3e8ff:28',
    spec: { shape: 'gingham', ink: '#7c3aed', paper: '#f3e8ff', size: 28 }
  },
  {
    id: 'preset-hearts-lilac',
    name: 'หัวใจม่วงละมุน',
    value: 'pattern:hearts:#7c3aed:#ffffff:28',
    spec: { shape: 'hearts', ink: '#7c3aed', paper: '#ffffff', size: 28 }
  },
  {
    id: 'preset-stars-sky',
    name: 'ดาวลอยฟ้า',
    value: 'pattern:stars:#ffffff:#38bdf8:28',
    spec: { shape: 'stars', ink: '#ffffff', paper: '#38bdf8', size: 28 }
  },
  {
    id: 'preset-solid-white',
    name: 'ขาวคลีน',
    value: '#ffffff'
  },
  {
    id: 'preset-solid-cream',
    name: 'ครีมอบอุ่น',
    value: '#f5f0e8'
  },
  {
    id: 'preset-solid-black',
    name: 'ดำคลาสสิก',
    value: '#18181b'
  }
];

/** A CSS preview so the picker and the rendered sheet agree. */
export const patternPreviewCss = (spec: PatternSpec): string => {
  const cell = Math.max(6, Math.min(28, spec.size * 0.5));
  if (spec.shape === 'grid') {
    return (
      `conic-gradient(${spec.ink} 25%, ${spec.paper} 0 50%, ` +
      `${spec.ink} 0 75%, ${spec.paper} 0) 0 0 / ${cell * 2}px ${cell * 2}px`
    );
  }
  if (spec.shape === 'gingham') {
    const hex = spec.ink.replace('#', '');
    const r = parseInt(hex.substring(0, 2), 16) || 0;
    const g = parseInt(hex.substring(2, 4), 16) || 0;
    const b = parseInt(hex.substring(4, 6), 16) || 0;
    const rgba = `rgba(${r},${g},${b},0.45)`;
    return `linear-gradient(90deg, ${rgba} 50%, transparent 50%) 0 0 / ${cell * 2}px ${cell * 2}px, linear-gradient(${rgba} 50%, transparent 50%) 0 0 / ${cell * 2}px ${cell * 2}px, ${spec.paper}`;
  }
  if (spec.shape === 'stripes-v') {
    return `repeating-linear-gradient(90deg, ${spec.ink} 0 ${cell}px, ${spec.paper} ${cell}px ${cell * 2}px)`;
  }
  if (spec.shape === 'stripes-h') {
    return `repeating-linear-gradient(180deg, ${spec.ink} 0 ${cell}px, ${spec.paper} ${cell}px ${cell * 2}px)`;
  }
  if (spec.shape === 'rainbow-v') {
    return `linear-gradient(90deg, #ef4444 0% 12.5%, #f97316 12.5% 25%, #eab308 25% 37.5%, #10b981 37.5% 50%, #06b6d4 50% 62.5%, #1d4ed8 62.5% 75%, #7c3aed 75% 87.5%, #ec4899 87.5% 100%) 0 0 / ${cell * 4}px 100%`;
  }
  if (spec.shape === 'pastel-h') {
    return `linear-gradient(180deg, #4a90e2 0% 20%, #50e3c2 20% 40%, #f5d76e 40% 60%, #f5825d 60% 80%, #d1a7e1 80% 100%) 0 0 / 100% ${cell * 3}px`;
  }
  if (spec.shape === 'stars') {
    const s = encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">` +
      `<rect width="48" height="48" fill="${spec.paper}"/>` +
      `<polygon fill="${spec.ink}" points="12,5 14,10 19,10.5 15,14 16.5,19 12,16 7.5,19 9,14 5,10.5 10,10"/>` +
      `<polygon fill="${spec.ink}" points="36,20 37.5,24 42,24.5 38.5,27.5 39.5,32 36,29.5 32.5,32 33.5,27.5 30,24.5 34.5,24"/>` +
      `<polygon fill="${spec.ink}" points="22,34 23,37 26,37.5 23.5,39.5 24.5,42.5 22,41 19.5,42.5 20.5,39.5 18,37.5 21,37"/>` +
      `</svg>`
    );
    return `url("data:image/svg+xml,${s}") 0 0 / ${cell * 2}px ${cell * 2}px`;
  }
  if (spec.shape === 'hearts') {
    const s = encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">` +
      `<rect width="32" height="32" fill="${spec.paper}"/>` +
      `<path fill="${spec.ink}" d="M8,11 C5,6 1,8 1,12 C1,16 8,21 8,21 C8,21 15,16 15,12 C15,8 11,6 8,11 Z"/>` +
      `<path fill="${spec.ink}" d="M24,27 C21,22 17,24 17,28 C17,32 24,37 24,37 C24,37 31,32 31,28 C31,24 27,22 24,27 Z"/>` +
      `</svg>`
    );
    return `url("data:image/svg+xml,${s}") 0 0 / ${cell * 1.5}px ${cell * 1.5}px`;
  }
  if (spec.shape === 'polka') {
    // Playful bubbly confetti polka dots with varied dot sizes:
    // Large bubbles, medium companion bubbles, and tiny fairy sparkle dots.
    const s = encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60" viewBox="0 0 60 60">` +
      `<rect width="60" height="60" fill="${spec.paper}"/>` +
      `<circle fill="${spec.ink}" cx="0" cy="0" r="5.6"/>` +
      `<circle fill="${spec.ink}" cx="60" cy="0" r="5.6"/>` +
      `<circle fill="${spec.ink}" cx="0" cy="60" r="5.6"/>` +
      `<circle fill="${spec.ink}" cx="60" cy="60" r="5.6"/>` +
      `<circle fill="${spec.ink}" cx="30" cy="30" r="5.6"/>` +
      `<circle fill="${spec.ink}" cx="15" cy="45" r="3.6"/>` +
      `<circle fill="${spec.ink}" cx="45" cy="15" r="3.6"/>` +
      `<circle fill="${spec.ink}" cx="14" cy="18" r="2.2"/>` +
      `<circle fill="${spec.ink}" cx="46" cy="42" r="2.2"/>` +
      `<circle fill="${spec.ink}" cx="44" cy="28" r="1.4"/>` +
      `<circle fill="${spec.ink}" cx="16" cy="32" r="1.4"/>` +
      `<circle fill="${spec.ink}" cx="29" cy="12" r="1.4"/>` +
      `<circle fill="${spec.ink}" cx="31" cy="48" r="1.4"/>` +
      `</svg>`
    );
    return `url("data:image/svg+xml,${s}") 0 0 / ${cell * 2}px ${cell * 2}px`;
  }
  return `radial-gradient(${spec.ink} 32%, transparent 33%) 0 0 / ${cell}px ${cell}px, ${spec.paper}`;
};
