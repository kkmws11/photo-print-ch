/**
 * Sticker catalogue.
 *
 * Every sticker is a hand-drawn vector (120x120 viewBox) defined in code, so
 * it stays crisp at print resolution, needs no binary assets and loads
 * instantly. The same SVG string is used for the picker preview and
 * for the canvas render (as a data URL), so what the guest taps is exactly
 * what gets baked into the final.
 *
 * Gradient and filter ids are prefixed with the sticker id, so every
 * definition in the document is unique - inline previews of several stickers
 * on one page never collide on `url(#...)`.
 *
 * Placed stickers are stored as fractions of the sheet (x/y of the centre and
 * size as a fraction of the sheet width), never pixels, so a preview and the
 * 1080x3200 print show the sticker in the same place at the same relative size.
 */

export type StickerCategoryId = 'christmas' | 'cute' | 'decor' | 'food' | 'face';

export interface StickerCategory {
  id: StickerCategoryId;
  name: string;
}

export const STICKER_CATEGORIES: readonly StickerCategory[] = [
  { id: 'christmas', name: 'คริสต์มาส' },
  { id: 'cute', name: 'น่ารัก' },
  { id: 'decor', name: 'ตกแต่ง' },
  { id: 'food', name: 'ของหวาน' },
  { id: 'face', name: 'พร็อพ' }
] as const;

export interface StickerDef {
  id: string;
  name: string;
  category: StickerCategoryId;
  /** Full <svg> document, 120x120 viewBox, transparent background. */
  svg: string;
}

/** A sticker the guest has placed on the sheet. */
export interface PlacedSticker {
  instanceId: string;
  stickerId: string;
  /** Centre, as a fraction of the sheet width / height (0..1). */
  x: number;
  y: number;
  /** Width as a fraction of the sheet width (0.05..0.6). */
  size: number;
  /** Degrees, clockwise. */
  rotation: number;
  flip: boolean;
}

export const MAX_STICKERS = 12;
export const MIN_STICKER_SIZE = 0.05;
export const MAX_STICKER_SIZE = 0.6;
export const DEFAULT_STICKER_SIZE = 0.18;

const OUTLINE = 'stroke="#704955" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"';

/** A cream die-cut contour follows the combined silhouette of the illustration. */
const svg = (id: string, inner: string, defs = ''): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120" aria-hidden="true"><defs>${defs}<filter id="sh-${id}" x="-25%" y="-25%" width="150%" height="150%"><feMorphology in="SourceAlpha" operator="dilate" radius="2.7" result="edge"/><feFlood flood-color="#fffaf2" result="cream"/><feComposite in="cream" in2="edge" operator="in" result="cut"/><feDropShadow in="cut" dx="0" dy="1.5" stdDeviation="1.3" flood-color="#694959" flood-opacity=".28" result="shadow"/><feMerge><feMergeNode in="shadow"/><feMergeNode in="cut"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><g filter="url(#sh-${id})"><g transform="translate(6 6) scale(.9)">${inner}</g></g></svg>`;

/** Restrained color transitions keep the small printed illustrations readable. */
const grad = (name: string, from: string, to: string): string =>
  `<linearGradient id="${name}" x1="15%" y1="0%" x2="85%" y2="100%"><stop offset="0" stop-color="${from}"/><stop offset="100%" stop-color="${to}"/></linearGradient>`;

/** Regular star polygon points. */
const starPoints = (cx: number, cy: number, outer: number, inner: number, points = 5, rotate = -Math.PI / 2): string => {
  const out: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = rotate + (i * Math.PI) / points;
    out.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return out.join(' ');
};

/** A 4-point sparkle. */
const sparkle = (cx: number, cy: number, r: number, fill = '#eab96b'): string =>
  `<path d="M ${cx} ${cy - r} Q ${cx + r * 0.18} ${cy - r * 0.18} ${cx + r} ${cy} Q ${cx + r * 0.18} ${cy + r * 0.18} ${cx} ${cy + r} Q ${cx - r * 0.18} ${cy + r * 0.18} ${cx - r} ${cy} Q ${cx - r * 0.18} ${cy - r * 0.18} ${cx} ${cy - r} Z" fill="${fill}" ${OUTLINE}/>`;

const face = (cx: number, cy: number, eyeR = 3.4, smileR = 6): string =>
  `<circle cx="${cx - smileR}" cy="${cy}" r="${eyeR}" fill="#503943"/><circle cx="${cx + smileR}" cy="${cy}" r="${eyeR}" fill="#503943"/><path d="M ${cx - smileR * 0.7} ${cy + smileR * 0.7} Q ${cx} ${cy + smileR * 1.6} ${cx + smileR * 0.7} ${cy + smileR * 0.7}" fill="none" stroke="#503943" stroke-width="3.2" stroke-linecap="round"/>`;

/** Soft white gloss on a round/oval surface. */
const gloss = (cx: number, cy: number, rx: number, ry: number, rotate = -24): string =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#fffaf2" opacity="0.55" transform="rotate(${rotate} ${cx} ${cy})"/>`;

const bauble = (name: string, body: string, dark: string, detail: string): string => `
  <path d="M 52 14 h16 l-2 10 h-12 Z" fill="url(#${name}-cap)" ${OUTLINE}/>
  <circle cx="60" cy="68" r="40" fill="url(#${name}-body)" ${OUTLINE}/>
  ${gloss(48, 52, 9, 6)}
  ${detail}
  <circle cx="60" cy="68" r="40" fill="none" stroke="${dark}" stroke-width="3" opacity="0.45"/>`;

export const STICKERS: readonly StickerDef[] = [
  /* ------------------------------------------------------------------ *
   * Christmas
   * ------------------------------------------------------------------ */
  {
    id: 'xmas-tree',
    name: 'ต้นคริสต์มาส',
    category: 'christmas',
    svg: svg('xmas-tree', `
      <path d="M52 95h16v15H52z" fill="#b87d5b" ${OUTLINE}/><path d="M60 17Q49 36 25 50L39 51Q25 67 15 72L32 76Q21 91 10 98Q35 111 60 100Q84 111 110 98Q98 91 88 76L105 72Q89 64 81 51L95 50Q70 35 60 17Z" fill="url(#xmas-tree-g2)" ${OUTLINE}/><path d="M32 52Q55 68 86 51M23 78Q60 97 96 78" fill="none" stroke="#f8df9c" stroke-width="3" stroke-linecap="round"/><g fill="#ed8996" stroke="#704955" stroke-width="1.3"><circle cx="44" cy="59" r="5"/><circle cx="76" cy="65" r="5"/><circle cx="35" cy="89" r="5"/><circle cx="79" cy="91" r="5"/></g><polygon points="${starPoints(60,17,12,6)}" fill="#f8df9c" ${OUTLINE}/><path d="M54 78q6 6 12 0" fill="none" stroke="#704955" stroke-width="2" stroke-linecap="round"/>
    `, grad('xmas-tree-trunk', '#a06a35', '#7a4a1f') + grad('xmas-tree-g1', '#78a68c', '#3e675b') + grad('xmas-tree-g2', '#80ad91', '#426e62') + grad('xmas-tree-g3', '#a2c5a1', '#5b8c76') + grad('xmas-tree-star', '#f8df9c', '#d69b4b'))
  },
  {
    id: 'santa-hat',
    name: 'หมวกซานต้า',
    category: 'christmas',
    svg: svg('santa-hat', `
      <path d="M 20 80 Q 25 39 49 24 Q 67 10 91 25 Q 104 33 102 44 Q 83 33 81 56 L 100 80 Z" fill="url(#santa-hat-red)" ${OUTLINE}/>
      <path d="M 28 62 Q 44 44 62 44" fill="none" stroke="#fffaf2" stroke-width="5" stroke-linecap="round" opacity="0.6"/>
      <rect x="14" y="74" width="92" height="20" rx="10" fill="url(#santa-hat-brim)" ${OUTLINE}/>
      <circle cx="102" cy="44" r="12" fill="url(#santa-hat-pom)" ${OUTLINE}/>
      ${gloss(98, 40, 4.5, 3)}
      <path d="M28 70Q36 54 43 50M57 31Q71 23 85 31" stroke="#edb8ce" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M26 82v5m13-5v5m13-5v5m13-5v5m13-5v5m13-5v5" stroke="#d6bba0" stroke-width="1.8" stroke-linecap="round"/>
    `, grad('santa-hat-red', '#db6a72', '#ac405b') + grad('santa-hat-brim', '#fffaf2', '#e2e8f0') + grad('santa-hat-pom', '#fffaf2', '#dbe4ee'))
  },
  {
    id: 'reindeer',
    name: 'กวางเรนเดียร์',
    category: 'christmas',
    svg: svg('reindeer', `
      <g fill="none" stroke="#8d5524" stroke-width="7" stroke-linecap="round">
        <path d="M 36 34 Q 24 14 12 18 M 36 34 Q 32 16 22 12 M 36 34 Q 40 16 50 12"/>
        <path d="M 84 34 Q 96 14 108 18 M 84 34 Q 88 16 98 12 M 84 34 Q 80 16 70 12"/>
      </g>
      <ellipse cx="28" cy="54" rx="13" ry="10" fill="url(#reindeer-ear)" ${OUTLINE}/>
      <ellipse cx="92" cy="54" rx="13" ry="10" fill="url(#reindeer-ear)" ${OUTLINE}/>
      <circle cx="60" cy="68" r="42" fill="url(#reindeer-face)" ${OUTLINE}/>
      <ellipse cx="60" cy="86" rx="20" ry="15" fill="#f7e8cf"/>
      <circle cx="42" cy="60" r="5" fill="#503943"/><circle cx="78" cy="60" r="5" fill="#503943"/>
      <circle cx="44" cy="58" r="1.8" fill="#fffaf2"/><circle cx="80" cy="58" r="1.8" fill="#fffaf2"/>
      <circle cx="60" cy="78" r="11" fill="url(#reindeer-nose)" ${OUTLINE}/>
      ${gloss(56, 74, 3.4, 2.4)}
      <path d="M 48 94 Q 60 102 72 94" fill="none" stroke="#7a4a1f" stroke-width="3.4" stroke-linecap="round"/>
      <circle cx="34" cy="88" r="5" fill="#f7a8b8" opacity="0.8"/><circle cx="86" cy="88" r="5" fill="#f7a8b8" opacity="0.8"/>
      <path d="M37 50q5-4 10-1m26-1q5-3 10 1" fill="none" stroke="#926848" stroke-width="2" stroke-linecap="round"/><path d="M49 42l2-3m9 1v-3m9 5-2-3" stroke="#fff1d9" stroke-width="2" stroke-linecap="round"/>
    `, grad('reindeer-ear', '#c68a4b', '#a56b33') + grad('reindeer-face', '#e2a867', '#c68a4b') + grad('reindeer-nose', '#ff6b6b', '#ac405b'))
  },
  {
    id: 'reindeer-antlers',
    name: 'เขากวาง',
    category: 'christmas',
    svg: svg('reindeer-antlers', `
      <g stroke="#704955" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M37 105Q27 73 35 38L39 18M34 59Q13 50 15 31M35 42Q52 35 52 22M83 105Q93 73 85 38L81 18M86 59Q107 50 105 31M85 42Q68 35 68 22"/></g><g stroke="#c69a72" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M37 105Q27 73 35 38L39 18M34 59Q13 50 15 31M35 42Q52 35 52 22M83 105Q93 73 85 38L81 18M86 59Q107 50 105 31M85 42Q68 35 68 22"/></g><path d="M30 93Q35 85 43 93M77 93Q85 85 90 93" stroke="#f8df9c" stroke-width="3" fill="none" stroke-linecap="round"/>
    `, grad('reindeer-antlers-bone', '#c08a4e', '#8d5524'))
  },
  {
    id: 'gift',
    name: 'กล่องของขวัญ',
    category: 'christmas',
    svg: svg('gift', `
      <rect x="18" y="48" width="84" height="60" rx="8" fill="url(#gift-box)" ${OUTLINE}/>
      <rect x="14" y="34" width="92" height="20" rx="7" fill="url(#gift-lid)" ${OUTLINE}/>
      <rect x="52" y="34" width="16" height="74" fill="url(#gift-ribbon)" ${OUTLINE}/>
      <ellipse cx="44" cy="24" rx="14" ry="9" fill="url(#gift-ribbon)" ${OUTLINE}/>
      <ellipse cx="76" cy="24" rx="14" ry="9" fill="url(#gift-ribbon)" ${OUTLINE}/>
      <circle cx="60" cy="30" r="8" fill="url(#gift-ribbon)" ${OUTLINE}/>
      <path d="M 28 68 h14 M 78 68 h14" stroke="#fffaf2" stroke-width="4" stroke-linecap="round" opacity="0.7"/>
      <path d="M24 58H48M72 58H96" stroke="#ac405b" stroke-width="2.5" stroke-linecap="round"/><g fill="#f8df9c"><circle cx="33" cy="82" r="3"/><circle cx="43" cy="94" r="3"/><circle cx="80" cy="80" r="3"/><circle cx="90" cy="94" r="3"/></g><path d="M43 24Q50 24 56 30M77 24Q70 24 64 30" stroke="#a87b51" stroke-width="1.8" fill="none" stroke-linecap="round"/>
    `, grad('gift-box', '#db6a72', '#ac405b') + grad('gift-lid', '#ed8996', '#db6a72') + grad('gift-ribbon', '#f8df9c', '#d69b4b'))
  },
  {
    id: 'candy-cane',
    name: 'ไม้เท้าคริสต์มาส',
    category: 'christmas',
    svg: svg('candy-cane', `
      <path d="M44 104V39A23 23 0 0 1 90 39V51" fill="none" stroke="#704955" stroke-width="21" stroke-linecap="round"/><path d="M44 104V39A23 23 0 0 1 90 39V51" fill="none" stroke="#fff2df" stroke-width="17" stroke-linecap="round"/><path d="M44 103V39A23 23 0 0 1 90 39V51" fill="none" stroke="#cd5265" stroke-width="17" stroke-dasharray="9 12" /><path d="M46 70Q20 48 20 72Q19 90 46 76Q74 94 72 73Q69 49 46 70Z" fill="#80ad91" ${OUTLINE}/><circle cx="46" cy="74" r="7" fill="#b0cbaa" ${OUTLINE}/>
    `)
  },
  {
    id: 'stocking',
    name: 'ถุงเท้าซานต้า',
    category: 'christmas',
    svg: svg('stocking', `
      <path d="M36 22H73V56Q101 50 104 73Q108 96 80 105L48 108Q32 106 32 87L36 65Z" fill="url(#stocking-red)" ${OUTLINE}/><rect x="29" y="12" width="51" height="23" rx="6" fill="#fff2df" ${OUTLINE}/><path d="M35 19V29M45 19V29M55 19V29M65 19V29" stroke="#d6bba0" stroke-width="2"/><path d="M35 79Q51 76 57 97L51 108M83 58Q81 81 103 80" fill="#edb8ce" stroke="#704955" stroke-width="2"/>${sparkle(54,58,12,'#f8df9c')}
    `, grad('stocking-red', '#db6a72', '#ac405b') + grad('stocking-cuff', '#fffaf2', '#e2e8f0'))
  },
  {
    id: 'snowman',
    name: 'หิมะแสนสุข',
    category: 'christmas',
    svg: svg('snowman', `
      <path d="M34 74L17 55 13 43M86 74L103 55 107 43" fill="none" stroke="#926848" stroke-width="5" stroke-linecap="round"/><ellipse cx="60" cy="85" rx="34" ry="27" fill="url(#snowman-snow)" ${OUTLINE}/><circle cx="60" cy="45" r="26" fill="url(#snowman-snow)" ${OUTLINE}/><path d="M35 57Q60 70 85 57L85 69Q62 82 35 69Z" fill="#cd5265" ${OUTLINE}/><path d="M72 69L87 96 72 99 63 73" fill="#cd5265" ${OUTLINE}/><path d="M36 26L43 8H77L84 26Z" fill="#426e62" ${OUTLINE}/><rect x="28" y="25" width="64" height="8" rx="4" fill="#426e62" ${OUTLINE}/><circle cx="51" cy="43" r="3.5" fill="#503943"/><circle cx="69" cy="43" r="3.5" fill="#503943"/><path d="M59 47L77 52 59 55Z" fill="#e9ab72" stroke="#a96b4e" stroke-width="1.5"/><circle cx="57" cy="85" r="3" fill="#704955"/><circle cx="57" cy="98" r="3" fill="#704955"/>
    `, grad('snowman-snow', '#fffaf2', '#dbeafe') + grad('snowman-scarf', '#db6a72', '#ac405b') + grad('snowman-hat', '#3f3f46', '#18181b'))
  },
  {
    id: 'ornament',
    name: 'ลูกบอล',
    category: 'christmas',
    svg: svg('ornament', bauble('ornament', 'url(#ornament-body)', '#b91c1c', `
      <path d="M 38 64 Q 60 50 82 64" fill="none" stroke="#fffaf2" stroke-width="4" opacity="0.65" stroke-linecap="round"/>
      <path d="M28 68Q60 91 92 68M32 82Q60 101 88 82" fill="none" stroke="#f8df9c" stroke-width="2.5"/><g fill="#f8df9c"><circle cx="42" cy="76" r="2"/><circle cx="60" cy="81" r="2"/><circle cx="78" cy="76" r="2"/></g>
    `), grad('ornament-body', '#ed8996', '#ac405b') + grad('ornament-cap', '#f8df9c', '#e9c46a'))
  },
  {
    id: 'ornament-gold',
    name: 'ลูกบอลทอง',
    category: 'christmas',
    svg: svg('ornament-gold', bauble('ornament-gold', 'url(#ornament-gold-body)', '#b45309', `
      <circle cx="44" cy="72" r="4" fill="#fff3c4"/><circle cx="68" cy="60" r="4" fill="#fff3c4"/><circle cx="60" cy="84" r="4" fill="#fff3c4"/>
      <path d="M60 44L66 58 81 60 70 71 73 87 60 79 47 87 50 71 39 60 54 58Z" fill="#fff2df" stroke="#a87b51" stroke-width="1.5"/>
    `), grad('ornament-gold-body', '#f8df9c', '#d69b4b') + grad('ornament-gold-cap', '#f8df9c', '#e9c46a'))
  },
  {
    id: 'ornament-blue',
    name: 'ลูกบอลฟ้า',
    category: 'christmas',
    svg: svg('ornament-blue', bauble('ornament-blue', 'url(#ornament-blue-body)', '#0369a1', `
      <path d="M60 49V87 M44 59L76 77 M76 59L44 77 M60 56L54 51 M60 56L66 51 M60 80L54 85 M60 80L66 85" stroke="#fffaf2" stroke-width="3.4" stroke-linecap="round" opacity="0.85"/>
      <circle cx="60" cy="68" r="5" fill="#fffaf2"/>
      <path d="M32 86Q60 105 88 86" fill="none" stroke="#fffaf2" stroke-width="2" stroke-dasharray="2 5" stroke-linecap="round"/>
    `), grad('ornament-blue-body', '#c1dce6', '#5689a9') + grad('ornament-blue-cap', '#f8df9c', '#e9c46a'))
  },
  {
    id: 'snowflake',
    name: 'เกล็ดหิมะ',
    category: 'christmas',
    svg: svg('snowflake', `
      <g stroke="#507f9a" stroke-width="7" stroke-linecap="round" fill="none">${[0,60,120,180,240,300].map(deg => `<g transform="rotate(${deg} 60 60)"><path d="M60 60V13M60 30L48 20M60 30L72 20M60 46L47 36M60 46L73 36"/></g>`).join('')}</g><g stroke="#c1dce6" stroke-width="3.5" stroke-linecap="round" fill="none">${[0,60,120,180,240,300].map(deg => `<g transform="rotate(${deg} 60 60)"><path d="M60 60V13M60 30L48 20M60 30L72 20M60 46L47 36M60 46L73 36"/></g>`).join('')}</g><polygon points="${starPoints(60,60,13,8,6)}" fill="#fffaf2" stroke="#507f9a" stroke-width="2"/>
    `, grad('snowflake-blue', '#c1dce6', '#5689a9'))
  },
  {
    id: 'bell',
    name: 'กระดิ่งทอง',
    category: 'christmas',
    svg: svg('bell', `
      <path d="M 60 18 Q 74 18 74 32 Q 88 40 90 62 Q 91 78 84 84 H 36 Q 29 78 30 62 Q 32 40 46 32 Q 46 18 60 18 Z" fill="url(#bell-gold)" ${OUTLINE}/>
      <path d="M 40 44 Q 34 30 44 26" fill="none" stroke="#fffaf2" stroke-width="5" stroke-linecap="round" opacity="0.75"/>
      <rect x="30" y="78" width="60" height="10" rx="5" fill="url(#bell-rim)" ${OUTLINE}/>
      <circle cx="60" cy="94" r="9" fill="url(#bell-rim)" ${OUTLINE}/>
      <circle cx="60" cy="14" r="5" fill="#eab96b" ${OUTLINE}/>
      <path d="M48 42Q40 56 42 70M80 50Q87 65 80 75" fill="none" stroke="#fff1d9" stroke-width="3" stroke-linecap="round"/><path d="M37 83H83" stroke="#a87b51" stroke-width="2" stroke-linecap="round"/>
    `, grad('bell-gold', '#f8df9c', '#d69b4b') + grad('bell-rim', '#d69b4b', '#d97706'))
  },
  {
    id: 'wreath',
    name: 'พวงหรีด',
    category: 'christmas',
    svg: svg('wreath', `
      <circle cx="60" cy="56" r="36" fill="none" stroke="#426e62" stroke-width="11"/>${Array.from({length:16},(_,i)=>`<path d="M60 19Q40 9 45 27Q50 38 60 29Q70 38 75 27Q80 9 60 19Z" fill="${i%2?'#80ad91':'#5b8c76'}" stroke="#426e62" stroke-width="1.5" transform="rotate(${i*22.5} 60 56)"/>`).join('')}<g fill="#cd5265" stroke="#704955" stroke-width="1.3"><circle cx="32" cy="27" r="5"/><circle cx="39" cy="31" r="4"/><circle cx="87" cy="38" r="5"/><circle cx="94" cy="44" r="4"/><circle cx="36" cy="79" r="5"/></g><path d="M60 87Q40 65 31 82Q30 100 60 92Q91 101 90 82Q82 65 60 87Z M53 94L43 110 59 105 64 95 77 110 84 103 68 94" fill="#cd5265" ${OUTLINE}/><circle cx="60" cy="90" r="7" fill="#ed8996" ${OUTLINE}/>
    `, grad('wreath-green', '#80ad91', '#426e62') + grad('wreath-bow', '#ed8996', '#ac405b'))
  },
  {
    id: 'star-gold',
    name: 'ดาวทอง',
    category: 'christmas',
    svg: svg('star-gold', `
      <polygon points="${starPoints(60, 60, 44, 18)}" fill="url(#star-gold-body)" ${OUTLINE}/>
      <polygon points="${starPoints(60, 60, 30, 12)}" fill="#f8df9c" opacity="0.7"/>
      ${sparkle(96, 26, 10, '#fffaf2')}
      ${sparkle(24, 30, 8, '#fffaf2')}
      <path d="M45 49L58 33 61 45M69 78L82 88 79 73" fill="none" stroke="#fff2df" stroke-width="3" stroke-linecap="round"/>
    `, grad('star-gold-body', '#f8df9c', '#d69b4b'))
  },
  {
    id: 'gingerbread-man',
    name: 'คนขนมปังขิง',
    category: 'christmas',
    svg: svg('gingerbread-man', `
      <path d="M44 42Q21 31 16 44Q10 57 31 65L41 69 32 96Q28 110 42 111Q52 113 60 85Q71 113 81 111Q95 108 87 95L79 69 91 62Q109 54 102 43Q95 31 76 43A25 25 0 1 0 44 42Z" fill="url(#gingerbread-body)" ${OUTLINE}/><path d="M18 47q8 2 13 9m57 0q5-7 13-9M34 96q8-2 14 5m24 0q8-7 14-5" fill="none" stroke="#fff3dc" stroke-width="3.5" stroke-linecap="round"/><circle cx="50" cy="27" r="3.2" fill="#503943"/><circle cx="70" cy="27" r="3.2" fill="#503943"/><path d="M53 36q7 6 14 0" fill="none" stroke="#fff3dc" stroke-width="3" stroke-linecap="round"/><path d="M47 48l13 7 13-7v15l-13-7-13 7z" fill="#cd5265" ${OUTLINE}/><circle cx="60" cy="73" r="4" fill="#fff3dc"/><circle cx="60" cy="87" r="4" fill="#fff3dc"/>
    `, grad('gingerbread-body', '#d99a55', '#a56b33'))
  },
  {
    id: 'hot-cocoa',
    name: 'โกโก้อุ่นๆ',
    category: 'christmas',
    svg: svg('hot-cocoa', `
      <path d="M 40 24 Q 44 14 40 6 M 60 22 Q 64 12 60 4 M 80 24 Q 84 14 80 6" fill="none" stroke="#cbd5e1" stroke-width="4" stroke-linecap="round"/>
      <rect x="28" y="44" width="64" height="60" rx="12" fill="url(#hot-cocoa-mug)" ${OUTLINE}/>
      <path d="M 92 56 Q 108 60 102 74 Q 98 84 92 82" fill="none" stroke="url(#hot-cocoa-mug)" stroke-width="9" stroke-linecap="round"/>
      <ellipse cx="60" cy="46" rx="32" ry="8" fill="#8d5524" ${OUTLINE}/>
      <circle cx="46" cy="42" r="9" fill="url(#hot-cocoa-mallow)" ${OUTLINE}/>
      <circle cx="66" cy="40" r="9" fill="url(#hot-cocoa-mallow)" ${OUTLINE}/>
      <circle cx="60" cy="44" r="8" fill="url(#hot-cocoa-mallow)" ${OUTLINE}/>
      <path d="M 40 76 h12 M 68 76 h12" stroke="#fffaf2" stroke-width="4" stroke-linecap="round" opacity="0.7"/>
      <path d="M47 73Q38 62 45 59Q52 54 60 64Q68 54 75 59Q82 64 60 84Z" fill="#f8df9c" stroke="#704955" stroke-width="1.7"/><path d="M34 93H85" stroke="#ac405b" stroke-width="2" stroke-linecap="round"/>
    `, grad('hot-cocoa-mug', '#ed8996', '#ac405b') + grad('hot-cocoa-mallow', '#fffaf2', '#e2e8f0'))
  },
  {
    id: 'elf-hat',
    name: 'หมวกเอลฟ์',
    category: 'christmas',
    svg: svg('elf-hat', `
      <path d="M20 83Q26 28 68 17Q103 7 105 40Q91 24 76 43Q64 61 81 83Z" fill="url(#elf-hat-green)" ${OUTLINE}/><path d="M16 75L35 83 49 73 63 83 77 73 93 83 105 75 100 98H20Z" fill="#cd5265" ${OUTLINE}/><circle cx="104" cy="41" r="7" fill="#f8df9c" ${OUTLINE}/><path d="M38 51Q45 35 61 28" stroke="#c8dec5" stroke-width="4" fill="none" stroke-linecap="round"/>
    `, grad('elf-hat-green', '#80ad91', '#426e62') + grad('elf-hat-brim', '#fffaf2', '#e2e8f0') + grad('elf-hat-bell', '#f8df9c', '#d69b4b'))
  },
  {
    id: 'poinsettia',
    name: 'ดอกคริสต์มาส',
    category: 'christmas',
    svg: svg('poinsettia', `
      ${[0,72,144,216,288].map(deg=>`<path d="M60 60Q28 37 60 6Q92 37 60 60Z" fill="#6d9a80" stroke="#426e62" stroke-width="2" transform="rotate(${deg+25} 60 60)"/>`).join('')}${[0,60,120,180,240,300].map(deg=>`<g transform="rotate(${deg} 60 60)"><path d="M60 60Q34 37 60 13Q85 37 60 60Z" fill="url(#poinsettia-petal)" ${OUTLINE}/><path d="M60 51V27" stroke="#ac405b" stroke-width="1.4" stroke-linecap="round"/></g>`).join('')}<g fill="#f8df9c" stroke="#a87b51" stroke-width="1.3"><circle cx="55" cy="56" r="5"/><circle cx="65" cy="56" r="5"/><circle cx="60" cy="65" r="5"/></g>
    `, grad('poinsettia-petal', '#ed8996', '#ac405b') + grad('poinsettia-centre', '#f8df9c', '#d69b4b') + grad('poinsettia-leaf', '#80ad91', '#426e62'))
  },
  {
    id: 'candle',
    name: 'เทียนคริสต์มาส',
    category: 'christmas',
    svg: svg('candle', `
      <ellipse cx="60" cy="30" rx="16" ry="10" fill="#eab96b" opacity="0.35"/>
      <path d="M 60 16 Q 72 30 60 40 Q 48 30 60 16 Z" fill="url(#candle-flame)" ${OUTLINE}/>
      <path d="M 60 24 Q 66 31 60 36 Q 54 31 60 24 Z" fill="#f8df9c"/>
      <rect x="46" y="42" width="28" height="60" rx="8" fill="url(#candle-body)" ${OUTLINE}/>
      <rect x="46" y="42" width="28" height="12" rx="6" fill="#d69b4b"/>
      <path d="M 52 66 h16 M 52 80 h16" stroke="#d69b4b" stroke-width="4" stroke-linecap="round"/>
      <rect x="38" y="102" width="44" height="8" rx="4" fill="url(#candle-holder)" ${OUTLINE}/>
      <path d="M50 46Q51 64 57 60Q63 55 65 45" fill="#fff1d9" stroke="#a87b51" stroke-width="1.5"/><path d="M47 102Q30 83 22 91Q25 105 47 106M72 104Q88 83 98 93Q96 107 72 108" fill="#80ad91" stroke="#426e62" stroke-width="2"/><circle cx="43" cy="104" r="5" fill="#cd5265"/><circle cx="77" cy="104" r="5" fill="#cd5265"/>
    `, grad('candle-flame', '#fdba74', '#d78a59') + grad('candle-body', '#fffbeb', '#f6dea4') + grad('candle-holder', '#ed8996', '#ac405b'))
  },
  {
    id: 'mitten',
    name: 'ถุงมือ',
    category: 'christmas',
    svg: svg('mitten', `
      <path d="M35 94V40C35 19 45 12 57 12C71 12 78 27 78 47V56Q92 35 103 47Q110 59 92 78L77 94Z" fill="url(#mitten-red)" ${OUTLINE}/><rect x="30" y="89" width="53" height="20" rx="6" fill="#fff2df" ${OUTLINE}/><path d="M40 94V104M50 94V104M60 94V104M70 94V104" stroke="#d6bba0" stroke-width="2"/><path d="M42 67L51 59 60 67 69 59 77 67" stroke="#fff2df" stroke-width="3" fill="none" stroke-linecap="round"/>${sparkle(56,42,11,'#f8df9c')}
    `, grad('mitten-red', '#ed8996', '#ac405b') + grad('mitten-cuff', '#fffaf2', '#e2e8f0'))
  },

  /* ------------------------------------------------------------------ *
   * Cute
   * ------------------------------------------------------------------ */
  {
    id: 'heart-red',
    name: 'หัวใจ',
    category: 'cute',
    svg: svg('heart-red', `
      <path d="M 60 102 C 20 70 12 46 28 30 C 42 16 56 24 60 38 C 64 24 78 16 92 30 C 108 46 100 70 60 102 Z" fill="url(#heart-red-body)" ${OUTLINE}/>
      <path d="M 38 40 Q 46 30 54 36" fill="none" stroke="#fffaf2" stroke-width="5" stroke-linecap="round" opacity="0.75"/>
      <path d="M80 38Q94 45 88 61" fill="none" stroke="#f9dce6" stroke-width="3" stroke-linecap="round"/><path d="M60 93Q87 72 93 60" fill="none" stroke="#ac405b" stroke-width="2" stroke-linecap="round"/>${sparkle(96,22,9,"#f8df9c")}
    `, grad('heart-red-body', '#ed8996', '#ac405b'))
  },
  {
    id: 'sparkle-set',
    name: 'ประกายแวววาว',
    category: 'cute',
    svg: svg('sparkle-set', `
      ${sparkle(48, 48, 26, '#eab96b')}
      ${sparkle(86, 78, 16, '#fffaf2')}
      ${sparkle(30, 88, 12, '#df91ad')}
      ${sparkle(88, 26, 11, '#fffaf2')}
      <circle cx="66" cy="72" r="4" fill="#85b8cf"/>
      <circle cx="66" cy="17" r="3" fill="#eab96b"/><circle cx="107" cy="54" r="2.5" fill="#df91ad"/>
    `)
  },
  {
    id: 'flower-pink',
    name: 'ดอกไม้',
    category: 'cute',
    svg: svg('flower-pink', `
      <path d="M59 65Q57 96 45 110M59 84Q32 75 26 95Q48 105 55 93M59 90Q82 68 95 85Q86 102 60 98" fill="#80ad91" stroke="#426e62" stroke-width="2.5" stroke-linecap="round"/>${[0,72,144,216,288].map(deg => `<path d="M60 52C36 44 38 13 60 12C82 13 84 44 60 52Z" fill="url(#flower-pink-petal)" ${OUTLINE} transform="rotate(${deg} 60 51)"/>`).join('')}<circle cx="60" cy="51" r="13" fill="#f8df9c" ${OUTLINE}/><g fill="#a87b51"><circle cx="56" cy="47" r="1.7"/><circle cx="64" cy="47" r="1.7"/><circle cx="60" cy="55" r="1.7"/></g>
    `, grad('flower-pink-petal', '#f9dce6', '#df91ad') + grad('flower-pink-centre', '#f8df9c', '#d69b4b'))
  },
  {
    id: 'cloud',
    name: 'ก้อนเมฆ',
    category: 'cute',
    svg: svg('cloud', `
      <path d="M28 88C7 86 12 61 31 58C28 39 49 28 63 42C79 30 95 43 93 58C117 66 108 89 92 91Z" fill="url(#cloud-body)" ${OUTLINE}/><ellipse cx="38" cy="75" rx="7" ry="4" fill="#edb8ce"/><ellipse cx="83" cy="75" rx="7" ry="4" fill="#edb8ce"/>${face(60,69,2.5,10)}${sparkle(94,25,9,'#f8df9c')}
    `, grad('cloud-body', '#fffaf2', '#dbeafe'))
  },
  {
    id: 'rainbow',
    name: 'สายรุ้ง',
    category: 'cute',
    svg: svg('rainbow', `
      <path d="M17 88A43 43 0 0 1 103 88" fill="none" stroke="#704955" stroke-width="15" stroke-linecap="round"/>${['#db6a72','#edab83','#f8df9c','#91b7a0','#b9a1cd'].map((color,i)=>`<path d="M${17+i*8} 88 A${43-i*8} ${43-i*8} 0 0 1 ${103-i*8} 88" fill="none" stroke="${color}" stroke-width="9" stroke-linecap="round"/>`).join('')}<path d="M9 91Q6 80 18 78Q20 65 32 74Q43 71 45 84Q51 99 33 100H18Q9 100 9 91ZM75 91Q72 80 84 78Q86 65 98 74Q109 71 111 84Q117 99 99 100H84Q75 100 75 91Z" fill="#fffaf2" ${OUTLINE}/>${sparkle(90,21,9,'#f8df9c')}
    `, grad('rainbow-pink', '#edb8ce', '#b7588b') + grad('rainbow-blue', '#c1dce6', '#5689a9'))
  },
  {
    id: 'balloon',
    name: 'ลูกโป่ง',
    category: 'cute',
    svg: svg('balloon', `
      <ellipse cx="60" cy="44" rx="32" ry="36" fill="url(#balloon-body)" ${OUTLINE}/>
      <path d="M 42 27 Q 35 40 40 49" fill="none" stroke="#fffaf2" stroke-width="5" stroke-linecap="round" opacity="0.75"/>
      <path d="M 56 80 L 54 88 L 66 88 L 64 80 Z" fill="#1d4ed8" ${OUTLINE}/>
      <path d="M 60 88 Q 50 100 58 108 Q 66 114 60 118" fill="none" stroke="#64748b" stroke-width="3.5" stroke-linecap="round"/>
      ${sparkle(92, 20, 9, '#eab96b')}
      <path d="M66 14Q88 22 84 47" fill="none" stroke="#d4e9ef" stroke-width="3" stroke-linecap="round"/><path d="M56 66Q60 71 66 66" fill="none" stroke="#416782" stroke-width="1.8" stroke-linecap="round"/>
    `, grad('balloon-body', '#c1dce6', '#5689a9'))
  },
  {
    id: 'butterfly',
    name: 'ผีเสื้อ',
    category: 'cute',
    svg: svg('butterfly', `
      <path d="M57 55C40 11 10 12 10 41Q7 64 42 65Q15 67 20 87Q30 110 58 74Z M63 55C80 11 110 12 110 41Q113 64 78 65Q105 67 100 87Q90 110 62 74Z" fill="url(#butterfly-wing)" ${OUTLINE}/><path d="M55 59Q34 23 24 31Q15 44 31 51Z M65 59Q86 23 96 31Q105 44 89 51Z M53 69Q31 68 30 83Q39 95 53 69Z M67 69Q89 68 90 83Q81 95 67 69Z" fill="#f9dce6" stroke="#a65e87" stroke-width="1.5"/><path d="M60 38Q48 18 42 20M60 38Q72 18 78 20" stroke="#704955" stroke-width="2.5" fill="none" stroke-linecap="round"/><ellipse cx="60" cy="64" rx="6" ry="25" fill="url(#butterfly-body)" ${OUTLINE}/><g fill="#fffaf2"><circle cx="19" cy="39" r="3"/><circle cx="101" cy="39" r="3"/><circle cx="27" cy="87" r="2.7"/><circle cx="93" cy="87" r="2.7"/></g>
    `, grad('butterfly-wing', '#f9dce6', '#df91ad') + grad('butterfly-wing2', '#edb8ce', '#b7588b') + grad('butterfly-body', '#b9a1cd', '#8671a5'))
  },
  {
    id: 'mushroom',
    name: 'เห็ดน้อย',
    category: 'cute',
    svg: svg('mushroom', `
      <path d="M46 58Q48 77 39 94Q37 108 60 108Q83 108 81 94Q72 77 74 58Z" fill="url(#mushroom-stem)" ${OUTLINE}/><path d="M10 61C9 35 34 12 60 12S111 35 110 61Q95 78 60 72Q25 78 10 61Z" fill="url(#mushroom-cap)" ${OUTLINE}/><g fill="#fff1d9"><ellipse cx="39" cy="34" rx="10" ry="7" transform="rotate(-25 39 34)"/><ellipse cx="77" cy="33" rx="8" ry="10" transform="rotate(25 77 33)"/><ellipse cx="59" cy="56" rx="12" ry="8"/><circle cx="94" cy="53" r="5"/><circle cx="22" cy="53" r="5"/></g>${face(60,88,2.5,7)}
    `, grad('mushroom-cap', '#ed8996', '#ac405b') + grad('mushroom-stem', '#fffbeb', '#f6dea4'))
  },
  {
    id: 'duck-face',
    name: 'เป็ดน้อย',
    category: 'cute',
    svg: svg('duck-face', `
      <path d="M55 21Q42 7 36 18Q32 25 50 29Q30 17 24 29Q19 37 38 37C6 53 12 101 60 105C107 105 114 53 79 35Q68 27 55 21Z" fill="url(#duck-face-body)" ${OUTLINE}/><circle cx="43" cy="57" r="4.6" fill="#503943"/><circle cx="77" cy="57" r="4.6" fill="#503943"/><ellipse cx="32" cy="73" rx="8" ry="5" fill="#edb8ce"/><ellipse cx="88" cy="73" rx="8" ry="5" fill="#edb8ce"/><path d="M40 74Q49 64 60 68Q71 64 80 74Q76 87 60 87Q44 87 40 74Z" fill="#e9ab72" ${OUTLINE}/><path d="M45 76Q60 81 75 76" stroke="#9b6048" stroke-width="1.8" fill="none" stroke-linecap="round"/>
    `, grad('duck-face-body', '#fff0cf', '#f6dea4') + grad('duck-face-beak', '#fdba74', '#ea580c'))
  },
  {
    id: 'cat-face',
    name: 'หน้าแมว',
    category: 'cute',
    svg: svg('cat-face', `
      <path d="M 26 52 L 24 16 Q 50 24 58 48 Z" fill="url(#cat-face-ear)" ${OUTLINE}/>
      <path d="M 94 52 L 96 16 Q 70 24 62 48 Z" fill="url(#cat-face-ear)" ${OUTLINE}/>
      <path d="M 34 44 L 34 28 Q 48 33 52 46 Z" fill="#df91ad"/>
      <path d="M 86 44 L 86 28 Q 72 33 68 46 Z" fill="#df91ad"/>
      <ellipse cx="60" cy="70" rx="42" ry="36" fill="url(#cat-face-body)" ${OUTLINE}/>
      <circle cx="44" cy="66" r="5" fill="#503943"/><circle cx="76" cy="66" r="5" fill="#503943"/>
      <circle cx="46" cy="64" r="1.8" fill="#fffaf2"/><circle cx="78" cy="64" r="1.8" fill="#fffaf2"/>
      <path d="M 54 78 Q 60 75 66 78 L 60 84 Z" fill="#db7093"/>
      <path d="M 60 84 Q 56 90 50 88 M 60 84 Q 64 90 70 88" fill="none" stroke="#8d5524" stroke-width="3" stroke-linecap="round"/>
      <circle cx="36" cy="80" r="4.5" fill="#f7a8b8" opacity="0.85"/><circle cx="84" cy="80" r="4.5" fill="#f7a8b8" opacity="0.85"/>
      <path d="M60 38l-5 12m15-10-3 9M24 72l11 3m-13 6 12-1m62-8-11 3m13 6-12-1" stroke="#b17a51" stroke-width="2" stroke-linecap="round"/><path d="M38 49q7-3 12 0m20 0q7-3 12 0" fill="none" stroke="#b17a51" stroke-width="1.7" stroke-linecap="round"/>
    `, grad('cat-face-ear', '#f4d18b', '#d5a061') + grad('cat-face-body', '#fff0cf', '#f6dea4'))
  },
  {
    id: 'crown',
    name: 'มงกุฎทอง',
    category: 'cute',
    svg: svg('crown', `
      <path d="M 20 86 L 26 34 L 44 58 L 60 24 L 76 58 L 94 34 L 100 86 Z" fill="url(#crown-body)" ${OUTLINE}/>
      <rect x="18" y="82" width="84" height="14" rx="6" fill="url(#crown-band)" ${OUTLINE}/>
      <circle cx="60" cy="68" r="7" fill="#cd5265" ${OUTLINE}/>
      <circle cx="36" cy="70" r="5" fill="#85b8cf" ${OUTLINE}/>
      <circle cx="84" cy="70" r="5" fill="#df91ad" ${OUTLINE}/>
      <circle cx="26" cy="36" r="5" fill="#fffaf2" ${OUTLINE}/>
      <circle cx="94" cy="36" r="5" fill="#fffaf2" ${OUTLINE}/>
      <path d="M29 80H91" stroke="#fff1d9" stroke-width="3" stroke-linecap="round"/><path d="M60 55l7 10-7 10-7-10z" fill="#edb8ce" stroke="#704955" stroke-width="1.5"/>
    `, grad('crown-body', '#f8df9c', '#d69b4b') + grad('crown-band', '#d69b4b', '#d97706'))
  },
  {
    id: 'bunny-ears',
    name: 'หูกระต่าย',
    category: 'cute',
    svg: svg('bunny-ears', `
      <ellipse cx="38" cy="42" rx="16" ry="38" fill="url(#bunny-ears-outer)" ${OUTLINE} transform="rotate(-10 38 42)"/>
      <ellipse cx="82" cy="42" rx="16" ry="38" fill="url(#bunny-ears-outer)" ${OUTLINE} transform="rotate(10 82 42)"/>
      <ellipse cx="38" cy="44" rx="8" ry="26" fill="url(#bunny-ears-inner)" transform="rotate(-10 38 44)"/>
      <ellipse cx="82" cy="44" rx="8" ry="26" fill="url(#bunny-ears-inner)" transform="rotate(10 82 44)"/>
      <path d="M30 26Q28 38 34 55M78 24Q74 38 80 55" fill="none" stroke="#fffaf2" stroke-width="3" stroke-linecap="round"/>
    `, grad('bunny-ears-outer', '#fdf2f8', '#f9dce6') + grad('bunny-ears-inner', '#edb8ce', '#b7588b'))
  },
  {
    id: 'cat-ears',
    name: 'หูแมว',
    category: 'cute',
    svg: svg('cat-ears', `
      <path d="M9 77Q13 55 15 20Q39 22 52 53L40 70Z M111 77Q107 55 105 20Q81 22 68 53L80 70Z" fill="url(#cat-ears-body)" ${OUTLINE}/><path d="M21 29Q35 36 43 53L21 66Z M99 29Q85 36 77 53L99 66Z" fill="#e7a0a8" stroke="#ac6376" stroke-width="1.8"/><path d="M14 72Q26 65 38 69M106 72Q94 65 82 69" fill="none" stroke="#fff1d9" stroke-width="3" stroke-linecap="round"/>
    `, grad('cat-ears-body', '#f4d18b', '#d5a061'))
  },
  {
    id: 'head-bow',
    name: 'โบว์คาดหัว',
    category: 'cute',
    svg: svg('head-bow', `
      <path d="M54 62Q43 89 28 104L49 98 56 108 64 79 72 105 84 97 96 103Q80 85 66 62" fill="#b7588b" ${OUTLINE}/><path d="M58 56Q28 25 15 29Q4 48 14 71Q35 84 58 65Q85 83 106 71Q116 48 105 29Q92 25 62 56Z" fill="url(#head-bow-left)" ${OUTLINE}/><path d="M21 40Q40 43 51 57M99 40Q80 43 69 57M22 67Q38 65 51 62M98 67Q82 65 69 62" fill="none" stroke="#a34f79" stroke-width="2.5" stroke-linecap="round"/><rect x="50" y="48" width="20" height="26" rx="8" fill="#edb8ce" ${OUTLINE}/>
    `, grad('head-bow-left', '#edb8ce', '#b7588b') + grad('head-bow-right', '#df91ad', '#9d497b') + grad('head-bow-centre', '#f8df9c', '#d69b4b'))
  },
  {
    id: 'ribbon-satin',
    name: 'โบว์ซาติน',
    category: 'decor',
    svg: svg('ribbon-satin', `
      <path d="M58 62C35 27 12 19 13 49S36 79 58 66M62 62C85 27 108 19 107 49S84 79 62 66" fill="url(#ribbon-satin-g)" ${OUTLINE}/><path d="M52 66Q49 88 27 101L47 104 58 86 72 104 92 100Q74 88 68 66" fill="url(#ribbon-satin-g)" ${OUTLINE}/><rect x="49" y="49" width="22" height="24" rx="9" fill="#f59dbf" ${OUTLINE}/><path d="M23 39Q36 41 48 55M97 39Q84 41 72 55" fill="none" stroke="#fff2f9" stroke-width="4" stroke-linecap="round"/>
      <path d="M25 60Q37 68 48 64M95 60Q83 68 72 64M43 91L52 79M77 91L68 79" fill="none" stroke="#a65e87" stroke-width="2" stroke-linecap="round"/>
    `, grad('ribbon-satin-g', '#fcd4e9', '#d85591'))
  },
  {
    id: 'pearl-heart',
    name: 'หัวใจมุก',
    category: 'decor',
    svg: svg('pearl-heart', `
      <path d="M60 102C17 76 8 40 33 27Q49 17 60 39Q71 17 87 27C112 40 103 76 60 102Z" fill="url(#pearl-heart-g)" ${OUTLINE}/><path d="M60 89C29 67 25 45 39 39Q51 31 60 49Q69 31 81 39C95 45 91 67 60 89Z" fill="#e5b5dd"/><path d="M31 54Q23 36 43 32" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>${sparkle(96,18,10,'#f7dd99')}
      <path d="M35 48Q29 64 49 82" fill="none" stroke="#fffaf2" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="1 6"/><path d="M85 48Q91 64 71 82" fill="none" stroke="#fffaf2" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="1 6"/>
    `, grad('pearl-heart-g', '#fff3fa', '#c79cdf'))
  },
  {
    id: 'disco-ball',
    name: 'ดิสโก้บอล',
    category: 'decor',
    svg: svg('disco-ball', `
      <circle cx="60" cy="64" r="41" fill="url(#disco-ball-g)" ${OUTLINE}/><g fill="none" stroke="#fff" stroke-width="2.5" opacity=".8"><ellipse cx="60" cy="64" rx="22" ry="41"/><path d="M60 23V105M20 64H100M26 43Q60 56 94 43M26 85Q60 72 94 85"/></g><path d="M60 8V23" stroke="#d0b4ea" stroke-width="5" stroke-linecap="round"/>${sparkle(22,25,12,'#ffe2a5')}${sparkle(100,83,10,'#fff')}
      <path d="M39 43Q49 47 60 48V63H38Z" fill="#f9dce6" opacity=".65"/><path d="M61 65H82L79 82 61 86Z" fill="#f8df9c" opacity=".55"/><path d="M22 64Q60 76 98 64" fill="none" stroke="#fffaf2" stroke-width="1.5"/>
    `, grad('disco-ball-g', '#e5f7ff', '#8589ce'))
  },
  {
    id: 'crescent-moon',
    name: 'พระจันทร์ฝันดี',
    category: 'decor',
    svg: svg('crescent-moon', `
      <path d="M79 15A46 46 0 1 0 105 83A43 43 0 0 1 79 15Z" fill="url(#crescent-moon-g)" ${OUTLINE}/><path d="M36 47Q25 70 43 85" fill="none" stroke="#fff7d7" stroke-width="5" stroke-linecap="round"/>${sparkle(92,32,15,'#e8bbff')}${sparkle(79,60,8,'#fff')}
      <path d="M30 64Q29 81 43 91" fill="none" stroke="#d69b4b" stroke-width="2" stroke-linecap="round"/><circle cx="49" cy="51" r="2.5" fill="#704955"/><path d="M44 61Q49 65 54 61" stroke="#704955" stroke-width="1.8" fill="none" stroke-linecap="round"/><ellipse cx="37" cy="58" rx="5" ry="3" fill="#edb8ce"/>
    `, grad('crescent-moon-g', '#fff1a9', '#e9a953'))
  },
  {
    id: 'cherry-pair',
    name: 'เชอร์รีคู่',
    category: 'food',
    svg: svg('cherry-pair', `
      <path d="M36 65Q58 42 65 17Q74 45 85 72" fill="none" stroke="#497b58" stroke-width="6" stroke-linecap="round"/><path d="M65 20Q90 5 104 26Q83 39 65 20" fill="#8abf86" ${OUTLINE}/><circle cx="34" cy="78" r="24" fill="url(#cherry-pair-g)" ${OUTLINE}/><circle cx="84" cy="82" r="24" fill="url(#cherry-pair-g)" ${OUTLINE}/>${gloss(26,69,7,4)}${gloss(76,73,7,4)}
      <path d="M66 21Q86 21 97 27" fill="none" stroke="#426e62" stroke-width="1.8"/><path d="M22 86Q27 96 39 96M72 90Q77 100 89 100" fill="none" stroke="#9f3d64" stroke-width="2" stroke-linecap="round"/>
    `, grad('cherry-pair-g', '#ff879e', '#c82c60'))
  },
  {
    id: 'strawberry-cake',
    name: 'เค้กสตรอว์เบอร์รี',
    category: 'food',
    svg: svg('strawberry-cake', `
      <path d="M17 56L60 27 104 56V99H17Z" fill="url(#strawberry-cake-g)" ${OUTLINE}/><path d="M17 69H104V83H17Z" fill="#fff4e7"/><path d="M17 56L60 27 104 56Q83 72 64 59Q45 72 17 56" fill="#ffb8d2" ${OUTLINE}/><path d="M49 24Q60 15 71 24Q76 34 60 46Q44 34 49 24" fill="#e7476e"/><path d="M52 23L58 16 61 22 68 15 69 24" fill="#70a677"/><circle cx="57" cy="29" r="1.5" fill="#ffe8b8"/><circle cx="65" cy="32" r="1.5" fill="#ffe8b8"/>
      <path d="M25 90H96" stroke="#b87568" stroke-width="1.8" stroke-dasharray="3 5" stroke-linecap="round"/><circle cx="36" cy="64" r="2" fill="#fffaf2"/><circle cx="82" cy="65" r="2" fill="#fffaf2"/>
    `, grad('strawberry-cake-g', '#ffe2c3', '#eaa084'))
  },
  {
    id: 'bubble-tea',
    name: 'ชานมไข่มุก',
    category: 'food',
    svg: svg('bubble-tea', `
      <path d="M70 39L83 12" stroke="#e98cb1" stroke-width="10" stroke-linecap="round"/><path d="M27 37H93L83 104H37Z" fill="url(#bubble-tea-g)" ${OUTLINE}/><rect x="22" y="27" width="76" height="14" rx="7" fill="#ffedf4" ${OUTLINE}/><g fill="#66454d"><circle cx="46" cy="89" r="6"/><circle cx="60" cy="94" r="6"/><circle cx="75" cy="88" r="6"/><circle cx="54" cy="77" r="5"/><circle cx="69" cy="77" r="5"/></g><path d="M38 48L43 69" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".65"/>
      <path d="M36 59Q58 66 85 59" fill="none" stroke="#fff1d9" stroke-width="2.5" stroke-linecap="round"/><path d="M46 89l1-2m13 7 1-2m14-4 1-2" stroke="#dfae9f" stroke-width="2" stroke-linecap="round"/>
    `, grad('bubble-tea-g', '#ffe4bf', '#bc7956'))
  },
  {
    id: 'heart-glasses',
    name: 'แว่นหัวใจ',
    category: 'face',
    svg: svg('heart-glasses', `
      <path d="M47 56Q60 46 73 56" fill="none" stroke="#704955" stroke-width="6"/><path d="M7 53L16 56M104 56L113 53" stroke="#704955" stroke-width="5" stroke-linecap="round"/>${[0,57].map(x=>`<g transform="translate(${x} 0)"><path d="M31 82C5 66 3 48 16 42Q24 36 31 47Q38 36 46 42C61 49 57 66 31 82Z" fill="url(#heart-glasses-g)" stroke="#704955" stroke-width="2.5"/><path d="M19 49Q14 55 21 62M25 49L29 53" fill="none" stroke="#fffaf2" stroke-width="3" stroke-linecap="round"/></g>`).join('')}
    `, grad('heart-glasses-g', '#f8b5dc', '#9a4e9a'))
  },
  {
    id: 'angel-halo',
    name: 'วงแหวนเทวดา',
    category: 'face',
    svg: svg('angel-halo', `
      <ellipse cx="60" cy="44" rx="47" ry="17" fill="none" stroke="#fff" stroke-width="13"/><ellipse cx="60" cy="44" rx="47" ry="17" fill="none" stroke="url(#angel-halo-g)" stroke-width="8"/>${sparkle(88,20,10,'#fff1a9')}${sparkle(26,72,9,'#ffe2a5')}
      <ellipse cx="60" cy="44" rx="47" ry="17" fill="none" stroke="#a87b51" stroke-width="1.5"/><path d="M24 37Q48 24 74 30" fill="none" stroke="#fffaf2" stroke-width="3" stroke-linecap="round"/>
    `, grad('angel-halo-g', '#fff4bd', '#daa04d'))
  },
  {
    id: 'blush-cheeks',
    name: 'แก้มชมพู',
    category: 'face',
    svg: svg('blush-cheeks', `
      <ellipse cx="29" cy="65" rx="21" ry="12" fill="url(#blush-cheeks-g)" opacity=".85"/><ellipse cx="91" cy="65" rx="21" ry="12" fill="url(#blush-cheeks-g)" opacity=".85"/><path d="M20 59l-4 10m13-10-4 10m13-10-4 10m48-10-4 10m13-10-4 10m13-10-4 10" stroke="#d95c91" stroke-width="2.5" stroke-linecap="round"/>
      <ellipse cx="23" cy="60" rx="8" ry="3" fill="#fff0ef" opacity=".7"/><ellipse cx="85" cy="60" rx="8" ry="3" fill="#fff0ef" opacity=".7"/>
    `, grad('blush-cheeks-g', '#ffc6d8', '#ed7fa7'))
  },
  {
    id: 'bear-cookie',
    name: 'คุกกี้หมี',
    category: 'cute',
    svg: svg('bear-cookie', `
      <circle cx="27" cy="33" r="19" fill="url(#bear-cookie-g)" ${OUTLINE}/><circle cx="93" cy="33" r="19" fill="url(#bear-cookie-g)" ${OUTLINE}/><ellipse cx="60" cy="67" rx="47" ry="40" fill="url(#bear-cookie-g)" ${OUTLINE}/><ellipse cx="60" cy="77" rx="18" ry="14" fill="#ffe3bd"/><circle cx="42" cy="61" r="5" fill="#67473e"/><circle cx="78" cy="61" r="5" fill="#67473e"/><path d="M55 73Q60 68 65 73L60 79Z" fill="#67473e"/><path d="M60 79Q54 88 49 81M60 79Q66 88 71 81" fill="none" stroke="#67473e" stroke-width="3" stroke-linecap="round"/><ellipse cx="31" cy="76" rx="7" ry="4" fill="#f3a8ad"/><ellipse cx="89" cy="76" rx="7" ry="4" fill="#f3a8ad"/>
      <path d="M19 32Q27 20 35 32M85 32Q93 20 101 32" fill="none" stroke="#9e684c" stroke-width="2.5" stroke-linecap="round"/><path d="M44 42l3-2m29 2-3-2" stroke="#fff1d9" stroke-width="2" stroke-linecap="round"/>
    `, grad('bear-cookie-g', '#e8b991', '#b47b59'))
  },
  {
    id: 'winter-mittens',
    name: 'ถุงมือคู่',
    category: 'christmas',
    svg: svg('winter-mittens', `
      <g transform="rotate(-13 35 60)"><path d="M15 88V35Q15 18 30 18T45 35V51Q58 42 63 53Q67 62 49 78V88Z" fill="url(#winter-mittens-g)" ${OUTLINE}/><rect x="12" y="83" width="40" height="17" rx="5" fill="#fff2df" ${OUTLINE}/><path d="M19 88v7m9-7v7m9-7v7m9-7v7M20 67l10-7 10 7" stroke="#d6bba0" stroke-width="2" fill="none" stroke-linecap="round"/>${sparkle(30,43,9,'#fff2df')}</g><g transform="rotate(13 85 60)"><path d="M105 88V35Q105 18 90 18T75 35V51Q62 42 57 53Q53 62 71 78V88Z" fill="url(#winter-mittens-g)" ${OUTLINE}/><rect x="68" y="83" width="40" height="17" rx="5" fill="#fff2df" ${OUTLINE}/><path d="M75 88v7m9-7v7m9-7v7m9-7v7M80 67l10-7 10 7" stroke="#d6bba0" stroke-width="2" fill="none" stroke-linecap="round"/>${sparkle(90,43,9,'#fff2df')}</g>
    `, grad('winter-mittens-g', '#b8d8cd', '#477d80'))
  },
  {
    id: 'santa-face',
    name: 'ซานตาคลอส',
    category: 'christmas',
    svg: svg('santa-face', `
      <path d="M21 55Q9 40 23 29Q33 12 60 15Q86 11 99 30L108 43 92 56" fill="#cd5265" ${OUTLINE}/><path d="M22 43Q58 29 98 43L96 57Q58 46 22 58Z" fill="#fff2df" ${OUTLINE}/><circle cx="105" cy="39" r="10" fill="#fff2df" ${OUTLINE}/><ellipse cx="60" cy="65" rx="35" ry="29" fill="#f2c6a5" ${OUTLINE}/><path d="M24 63Q12 83 28 91Q30 106 47 103Q60 117 73 103Q93 106 95 92Q108 82 96 63Q90 85 78 80Q60 68 42 80Q30 85 24 63Z" fill="#fff2df" ${OUTLINE}/><circle cx="45" cy="62" r="4" fill="#503943"/><circle cx="75" cy="62" r="4" fill="#503943"/><ellipse cx="60" cy="72" rx="8" ry="6" fill="#dc9295" stroke="#704955" stroke-width="1.5"/><path d="M49 89Q60 97 71 89" stroke="#a87b71" stroke-width="2" fill="none" stroke-linecap="round"/>
    `)
  },
  {
    id: 'santa-sleigh',
    name: 'รถเลื่อนซานต้า',
    category: 'christmas',
    svg: svg('santa-sleigh', `
      <path d="M18 87H93Q105 87 105 78M29 76L24 87M81 76L86 87" fill="none" stroke="#b68650" stroke-width="6" stroke-linecap="round"/><path d="M15 47Q29 39 38 57H82Q98 57 94 43Q103 40 108 48Q110 75 87 78H35Q19 77 15 47Z" fill="#cd5265" ${OUTLINE}/><path d="M27 59Q50 71 91 65" fill="none" stroke="#f8df9c" stroke-width="4" stroke-linecap="round"/><rect x="42" y="26" width="24" height="29" rx="3" fill="#80ad91" ${OUTLINE}/><path d="M54 26V55M42 40H66" stroke="#fff2df" stroke-width="3"/><rect x="66" y="16" width="25" height="39" rx="3" fill="#eab96b" ${OUTLINE}/><path d="M78 16V55M66 32H91" stroke="#cd5265" stroke-width="3"/>${sparkle(22,21,9,'#f8df9c')}
    `)
  },
  {
    id: 'snow-globe',
    name: 'ลูกแก้วหิมะ',
    category: 'christmas',
    svg: svg('snow-globe', `
      <circle cx="60" cy="49" r="39" fill="#d9edf1" ${OUTLINE}/><path d="M27 68Q60 58 93 68Q81 87 60 87Q39 87 27 68Z" fill="#fffaf2"/><path d="M60 24L43 47H51L35 65H85L69 47H77Z" fill="#80ad91" stroke="#426e62" stroke-width="2.5" stroke-linejoin="round"/><path d="M60 65V76" stroke="#926848" stroke-width="5"/><g fill="#fffaf2"><circle cx="42" cy="33" r="2"/><circle cx="81" cy="46" r="3"/><circle cx="32" cy="53" r="2"/><circle cx="85" cy="28" r="2"/></g><path d="M30 44Q34 27 50 21" fill="none" stroke="#fffaf2" stroke-width="4" stroke-linecap="round"/><circle cx="60" cy="49" r="39" fill="none" ${OUTLINE}/><path d="M31 83H89L99 105H21Z" fill="#b7588b" ${OUTLINE}/><path d="M32 94H88" stroke="#f8df9c" stroke-width="2.5" stroke-linecap="round"/>
    `)
  },
  {
    id: 'holly-berries',
    name: 'ฮอลลี่เบอร์รี',
    category: 'christmas',
    svg: svg('holly-berries', `
      <path d="M59 70Q21 81 10 40Q26 44 33 27Q42 42 57 28Q54 43 66 49Z" fill="#80ad91" ${OUTLINE}/><path d="M61 67Q87 88 110 47Q91 48 87 30Q76 44 64 31Q68 47 55 53Z" fill="#5b8c76" ${OUTLINE}/><path d="M23 46Q45 47 60 66M98 48Q78 49 62 66" fill="none" stroke="#426e62" stroke-width="2.5" stroke-linecap="round"/><g fill="#cd5265" stroke="#704955" stroke-width="2"><circle cx="48" cy="72" r="13"/><circle cx="72" cy="72" r="13"/><circle cx="60" cy="91" r="13"/></g><g fill="#f9dce6"><circle cx="44" cy="67" r="3"/><circle cx="68" cy="67" r="3"/><circle cx="56" cy="86" r="3"/></g>
    `)
  },
  {
    id: 'penguin-scarf',
    name: 'เพนกวินผ้าพันคอ',
    category: 'christmas',
    svg: svg('penguin-scarf', `
      <ellipse cx="60" cy="61" rx="35" ry="47" fill="#536675" ${OUTLINE}/><path d="M27 57Q7 67 16 91Q27 89 36 75M93 57Q113 67 104 91Q93 89 84 75" fill="#536675" ${OUTLINE}/><path d="M60 41Q40 21 32 49Q20 89 60 103Q100 89 88 49Q80 21 60 41Z" fill="#fff2df" ${OUTLINE}/><ellipse cx="42" cy="105" rx="14" ry="6" fill="#e9ab72" ${OUTLINE}/><ellipse cx="78" cy="105" rx="14" ry="6" fill="#e9ab72" ${OUTLINE}/><circle cx="45" cy="49" r="4" fill="#503943"/><circle cx="75" cy="49" r="4" fill="#503943"/><path d="M53 57H67L60 66Z" fill="#e9ab72" ${OUTLINE}/><path d="M30 64Q60 79 90 64V77Q60 91 30 77Z M73 80L88 99 78 103 63 83" fill="#cd5265" ${OUTLINE}/><path d="M39 72L47 75M54 77L62 78M69 77L77 74" stroke="#fff2df" stroke-width="2.5" stroke-linecap="round"/>
    `)
  },
  {
    id: 'polar-bear',
    name: 'หมีขั้วโลก',
    category: 'christmas',
    svg: svg('polar-bear', `
      <circle cx="24" cy="33" r="15" fill="#fff2df" ${OUTLINE}/><circle cx="96" cy="33" r="15" fill="#fff2df" ${OUTLINE}/><circle cx="24" cy="33" r="7" fill="#edb8ce"/><circle cx="96" cy="33" r="7" fill="#edb8ce"/><ellipse cx="60" cy="65" rx="45" ry="38" fill="#fff2df" ${OUTLINE}/><ellipse cx="60" cy="75" rx="17" ry="13" fill="#eddcc8"/><circle cx="43" cy="58" r="4" fill="#503943"/><circle cx="77" cy="58" r="4" fill="#503943"/><path d="M53 71Q60 66 67 71L60 78Z" fill="#503943"/><path d="M60 78Q54 86 49 81M60 78Q66 86 71 81" fill="none" stroke="#503943" stroke-width="2.5" stroke-linecap="round"/><path d="M24 88Q60 103 96 88L94 102Q60 115 26 102Z" fill="#80ad91" ${OUTLINE}/><path d="M36 97L44 100M52 102H60M68 102L76 100" stroke="#fff2df" stroke-width="2.5" stroke-linecap="round"/>
    `)
  },
  {
    id: 'gingerbread-house',
    name: 'บ้านขนมปังขิง',
    category: 'christmas',
    svg: svg('gingerbread-house', `
      <path d="M22 49L60 17 98 49V105H22Z" fill="#c99569" ${OUTLINE}/><path d="M12 50L60 9 108 50 98 61 60 29 22 61Z" fill="#fff2df" ${OUTLINE}/><path d="M48 105V82Q60 67 72 82V105Z" fill="#cd5265" ${OUTLINE}/><rect x="30" y="60" width="15" height="17" rx="3" fill="#f8df9c" ${OUTLINE}/><rect x="75" y="60" width="15" height="17" rx="3" fill="#f8df9c" ${OUTLINE}/><path d="M37 60V77M30 68H45M82 60V77M75 68H90" stroke="#704955" stroke-width="1.5"/><circle cx="60" cy="49" r="9" fill="#80ad91" ${OUTLINE}/><path d="M54 49L60 44 66 49 60 54Z" fill="#fff2df"/><path d="M25 99H43M77 99H95" stroke="#fff2df" stroke-width="3" stroke-dasharray="3 4" stroke-linecap="round"/>
    `)
  },
  {
    id: 'christmas-train',
    name: 'รถไฟคริสต์มาส',
    category: 'christmas',
    svg: svg('christmas-train', `
      <rect x="12" y="53" width="46" height="32" rx="5" fill="#cd5265" ${OUTLINE}/><rect x="43" y="34" width="41" height="51" rx="4" fill="#80ad91" ${OUTLINE}/><rect x="51" y="42" width="25" height="23" rx="3" fill="#fff2df" ${OUTLINE}/><path d="M40 34H87L82 24H45Z" fill="#cd5265" ${OUTLINE}/><path d="M17 53V37H32V53" fill="#eab96b" ${OUTLINE}/><path d="M9 85H106L96 71H84" fill="#eab96b" ${OUTLINE}/><circle cx="27" cy="90" r="13" fill="#536675" ${OUTLINE}/><circle cx="76" cy="90" r="16" fill="#536675" ${OUTLINE}/><circle cx="27" cy="90" r="5" fill="#f8df9c"/><circle cx="76" cy="90" r="6" fill="#f8df9c"/><path d="M23 27Q13 20 22 12M33 26Q40 18 33 11" fill="none" stroke="#c1dce6" stroke-width="4" stroke-linecap="round"/>
    `)
  },
  {
    id: 'christmas-lights',
    name: 'สายไฟคริสต์มาส',
    category: 'christmas',
    svg: svg('christmas-lights', `
      <path d="M10 31Q43 87 110 29" fill="none" stroke="#426e62" stroke-width="5" stroke-linecap="round"/>${[[26,47,-35,'#cd5265'],[49,59,-12,'#eab96b'],[73,54,15,'#80ad91'],[95,40,35,'#85b8cf']].map(([x,y,r,c])=>`<g transform="translate(${x} ${y}) rotate(${r})"><rect x="-5" y="-4" width="10" height="10" rx="2" fill="#426e62"/><path d="M-8 7Q-15 19 0 34Q15 19 8 7Z" fill="${c}" ${OUTLINE}/><path d="M-4 11L-5 18" stroke="#fff2df" stroke-width="2.5" stroke-linecap="round"/></g>`).join('')}
    `)
  },
  {
    id: 'nutcracker',
    name: 'ทหารนัทแครกเกอร์',
    category: 'christmas',
    svg: svg('nutcracker', `
      <rect x="36" y="10" width="48" height="30" rx="4" fill="#536675" ${OUTLINE}/><path d="M36 31H84" stroke="#eab96b" stroke-width="4"/><circle cx="60" cy="23" r="5" fill="#f8df9c"/><rect x="40" y="40" width="40" height="27" rx="6" fill="#f2c6a5" ${OUTLINE}/><circle cx="50" cy="49" r="2.5" fill="#503943"/><circle cx="70" cy="49" r="2.5" fill="#503943"/><path d="M43 56Q51 50 60 57Q69 50 77 56Q72 65 60 59Q48 65 43 56Z" fill="#704955"/><path d="M31 67H89V90H31Z" fill="#cd5265" ${OUTLINE}/><path d="M47 90H58V109H42ZM62 90H73L78 109H62Z" fill="#536675" ${OUTLINE}/><path d="M40 73H80M40 83H80" stroke="#eab96b" stroke-width="3" stroke-linecap="round"/><circle cx="60" cy="73" r="3" fill="#fff2df"/><circle cx="60" cy="83" r="3" fill="#fff2df"/>
    `)
  },
  {
    id: 'christmas-pudding',
    name: 'พุดดิ้งคริสต์มาส',
    category: 'christmas',
    svg: svg('christmas-pudding', `
      <ellipse cx="60" cy="99" rx="47" ry="9" fill="#85b8cf" ${OUTLINE}/><path d="M17 88Q13 43 60 40Q107 43 103 88Q84 105 60 103Q36 105 17 88Z" fill="#a87255" ${OUTLINE}/><path d="M17 66Q15 39 60 39Q105 39 103 66Q93 76 82 64Q72 76 60 65Q48 76 38 64Q27 76 17 66Z" fill="#fff2df" ${OUTLINE}/><path d="M60 39Q34 37 32 16Q49 23 60 30Q66 9 88 12Q89 32 60 39Z" fill="#80ad91" ${OUTLINE}/><circle cx="53" cy="37" r="7" fill="#cd5265" ${OUTLINE}/><circle cx="66" cy="37" r="7" fill="#cd5265" ${OUTLINE}/><g fill="#704955"><circle cx="34" cy="85" r="3"/><circle cx="54" cy="90" r="3"/><circle cx="75" cy="83" r="3"/><circle cx="88" cy="91" r="2.5"/></g>
    `)
  },
  {
    id: 'ice-skates',
    name: 'รองเท้าสเก็ต',
    category: 'christmas',
    svg: svg('ice-skates', `
      <path d="M22 25H59V58Q68 69 83 70Q99 72 98 86H22Z" fill="#d9edf1" ${OUTLINE}/><path d="M22 25H59V40H22Z" fill="#edb8ce" ${OUTLINE}/><path d="M29 46H55M29 55H55M29 64H59" stroke="#704955" stroke-width="2.5" stroke-linecap="round"/><path d="M30 86V97M83 86V97M14 97H98Q109 97 108 87" fill="none" stroke="#7592a1" stroke-width="5" stroke-linecap="round"/><path d="M70 80H88" stroke="#fffaf2" stroke-width="3" stroke-linecap="round"/>${sparkle(88,32,12,'#f8df9c')}
    `)
  },
  {
    id: 'ski-goggles',
    name: 'แว่นสกี',
    category: 'christmas',
    svg: svg('ski-goggles', `
      <rect x="7" y="40" width="106" height="25" rx="10" fill="#536675" ${OUTLINE}/><path d="M17 30Q60 20 103 30L108 62Q101 82 75 79L60 69 45 79Q19 82 12 62Z" fill="#edb8ce" ${OUTLINE}/><path d="M25 37Q60 29 95 37L99 58Q93 70 77 70L60 60 43 70Q27 70 21 58Z" fill="#85b8cf" ${OUTLINE}/><path d="M34 40L24 55M48 37L31 62M82 39L66 58" stroke="#e5f4f4" stroke-width="3" stroke-linecap="round" opacity=".8"/>
    `)
  },
  {
    id: 'winter-scarf',
    name: 'ผ้าพันคอลายถัก',
    category: 'christmas',
    svg: svg('winter-scarf', `
      <path d="M50 49L24 101 47 112 66 55Z" fill="#cd5265" ${OUTLINE}/><path d="M66 50L88 101 66 112 49 57Z" fill="#cd5265" ${OUTLINE}/><path d="M29 91L50 100M34 81L55 90M39 71L60 80M68 100L85 92M64 89L80 81M60 78L75 71" stroke="#f8df9c" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M24 34Q24 15 60 15Q96 15 96 34L93 49Q60 67 27 49Z" fill="#cd5265" ${OUTLINE}/><path d="M30 31Q60 47 90 31M30 41Q60 57 90 41" fill="none" stroke="#f8df9c" stroke-width="3" stroke-linecap="round"/><path d="M29 102L26 109M36 105L33 112M43 108L40 115M71 109L73 116M78 106L81 113M85 103L88 110" stroke="#cd5265" stroke-width="3" stroke-linecap="round"/>
    `)
  },
  {
    id: 'christmas-envelope',
    name: 'จดหมายคริสต์มาส',
    category: 'christmas',
    svg: svg('christmas-envelope', `
      <rect x="12" y="30" width="96" height="66" rx="7" fill="#fff2df" ${OUTLINE}/><path d="M14 34L60 68 106 34M15 93L44 58M105 93L76 58" fill="none" stroke="#b68672" stroke-width="2.5"/><circle cx="60" cy="68" r="17" fill="#cd5265" ${OUTLINE}/><path d="M60 55L63 64H73L65 70 68 79 60 73 52 79 55 70 47 64H57Z" fill="#f8df9c"/><path d="M79 20Q96 4 105 19Q97 32 79 20Z" fill="#80ad91" ${OUTLINE}/><circle cx="82" cy="22" r="5" fill="#cd5265" ${OUTLINE}/>
    `)
  },
  {
    id: 'christmas-cookie-star',
    name: 'คุกกี้รูปดาว',
    category: 'christmas',
    svg: svg('christmas-cookie-star', `
      <polygon points="${starPoints(60,59,48,23)}" fill="#c99569" stroke="#704955" stroke-width="3" stroke-linejoin="round"/><polygon points="${starPoints(60,59,40,18)}" fill="#edb8ce" stroke="#fff2df" stroke-width="2" stroke-linejoin="round"/><g fill="#fff2df"><circle cx="60" cy="28" r="3"/><circle cx="88" cy="49" r="3"/><circle cx="77" cy="80" r="3"/><circle cx="43" cy="80" r="3"/><circle cx="32" cy="49" r="3"/></g>${face(60,55,2.8,8)}
    `)
  },
  {
    id: 'christmas-bells',
    name: 'กระดิ่งคู่ฮอลลี่',
    category: 'christmas',
    svg: svg('christmas-bells', `
      <g transform="rotate(-22 39 65)"><path d="M39 28Q19 28 20 57L13 83H65L58 57Q59 28 39 28Z" fill="#eab96b" ${OUTLINE}/><rect x="14" y="79" width="50" height="9" rx="4" fill="#f8df9c" ${OUTLINE}/><circle cx="39" cy="91" r="7" fill="#b68650" ${OUTLINE}/><path d="M28 46Q24 59 24 71" stroke="#fff2df" stroke-width="3" fill="none" stroke-linecap="round"/></g><g transform="rotate(22 81 65)"><path d="M81 28Q61 28 62 57L55 83H107L100 57Q101 28 81 28Z" fill="#eab96b" ${OUTLINE}/><rect x="56" y="79" width="50" height="9" rx="4" fill="#f8df9c" ${OUTLINE}/><circle cx="81" cy="91" r="7" fill="#b68650" ${OUTLINE}/><path d="M70 46Q66 59 66 71" stroke="#fff2df" stroke-width="3" fill="none" stroke-linecap="round"/></g><path d="M60 32Q31 8 28 25Q25 43 60 37Q95 43 92 25Q89 8 60 32Z" fill="#cd5265" ${OUTLINE}/><circle cx="60" cy="34" r="8" fill="#ed8996" ${OUTLINE}/>
    `)
  },
  {
    id: 'winter-hat',
    name: 'หมวกไหมพรม',
    category: 'christmas',
    svg: svg('winter-hat', `
      <path d="M19 76Q16 25 60 25Q104 25 101 76Z" fill="#80ad91" ${OUTLINE}/><circle cx="60" cy="18" r="13" fill="#fff2df" ${OUTLINE}/><path d="M35 35L43 72M51 27L54 72M69 27L66 72M85 35L77 72" stroke="#426e62" stroke-width="2" fill="none" stroke-linecap="round"/><rect x="13" y="70" width="94" height="23" rx="8" fill="#fff2df" ${OUTLINE}/><path d="M24 77V86M35 77V86M46 77V86M57 77V86M68 77V86M79 77V86M90 77V86" stroke="#d6bba0" stroke-width="2" stroke-linecap="round"/>
    `)
  },
  {
    id: 'christmas-candy',
    name: 'ลูกอมเปปเปอร์มินต์',
    category: 'christmas',
    svg: svg('christmas-candy', `
      <path d="M28 48L8 30 10 78 29 71M92 48L112 30 110 78 91 71" fill="#80ad91" ${OUTLINE}/><circle cx="60" cy="60" r="39" fill="#fff2df" ${OUTLINE}/>${[0,60,120,180,240,300].map(r=>`<path d="M60 60Q87 47 77 27Q87 33 94 46Q83 58 60 60Z" fill="#cd5265" transform="rotate(${r} 60 60)"/>`).join('')}<circle cx="60" cy="60" r="39" fill="none" stroke="#704955" stroke-width="2.4"/><path d="M32 48Q39 33 53 30" stroke="#fffaf2" stroke-width="3" fill="none" stroke-linecap="round"/>
    `)
  },
  {
    id: 'christmas-teddy',
    name: 'เท็ดดี้คริสต์มาส',
    category: 'christmas',
    svg: svg('christmas-teddy', `
      <circle cx="28" cy="34" r="15" fill="#c99569" ${OUTLINE}/><circle cx="92" cy="34" r="15" fill="#c99569" ${OUTLINE}/><ellipse cx="60" cy="79" rx="32" ry="27" fill="#c99569" ${OUTLINE}/><ellipse cx="30" cy="87" rx="13" ry="18" fill="#c99569" ${OUTLINE} transform="rotate(20 30 87)"/><ellipse cx="90" cy="87" rx="13" ry="18" fill="#c99569" ${OUTLINE} transform="rotate(-20 90 87)"/><ellipse cx="44" cy="103" rx="13" ry="9" fill="#f4d5ae" ${OUTLINE}/><ellipse cx="76" cy="103" rx="13" ry="9" fill="#f4d5ae" ${OUTLINE}/><ellipse cx="60" cy="51" rx="36" ry="31" fill="#c99569" ${OUTLINE}/><ellipse cx="60" cy="60" rx="15" ry="11" fill="#f4d5ae"/><circle cx="46" cy="47" r="4" fill="#503943"/><circle cx="74" cy="47" r="4" fill="#503943"/><path d="M55 57Q60 53 65 57L60 62Z" fill="#503943"/><path d="M60 62Q54 69 50 65M60 62Q66 69 70 65" fill="none" stroke="#503943" stroke-width="2" stroke-linecap="round"/><path d="M38 25Q45 6 78 10L89 27Z" fill="#cd5265" ${OUTLINE}/><rect x="34" y="22" width="57" height="9" rx="4" fill="#fff2df" ${OUTLINE}/><circle cx="85" cy="10" r="8" fill="#fff2df" ${OUTLINE}/><path d="M32 75Q60 88 88 75V86Q60 99 32 86Z" fill="#80ad91" ${OUTLINE}/><path d="M42 83L48 85M54 87H60M66 87L72 85" stroke="#fff2df" stroke-width="2.5" stroke-linecap="round"/>
    `)
  },
  {
    id: 'bunny-face',
    name: 'กระต่ายแก้มชมพู',
    category: 'cute',
    svg: svg('bunny-face', `
      <ellipse cx="40" cy="34" rx="15" ry="28" fill="#fff2df" ${OUTLINE} transform="rotate(-12 40 34)"/><ellipse cx="80" cy="34" rx="15" ry="28" fill="#fff2df" ${OUTLINE} transform="rotate(12 80 34)"/><ellipse cx="40" cy="34" rx="7" ry="20" fill="#edb8ce" transform="rotate(-12 40 34)"/><ellipse cx="80" cy="34" rx="7" ry="20" fill="#edb8ce" transform="rotate(12 80 34)"/><ellipse cx="60" cy="78" rx="42" ry="31" fill="#fff2df" ${OUTLINE}/><circle cx="44" cy="73" r="4" fill="#503943"/><circle cx="76" cy="73" r="4" fill="#503943"/><ellipse cx="32" cy="85" rx="7" ry="4" fill="#edb8ce"/><ellipse cx="88" cy="85" rx="7" ry="4" fill="#edb8ce"/><path d="M55 81Q60 77 65 81L60 86Z" fill="#cd5265"/><path d="M60 86Q55 94 50 89M60 86Q65 94 70 89" fill="none" stroke="#503943" stroke-width="2" stroke-linecap="round"/>
    `)
  },
  {
    id: 'fox-face',
    name: 'จิ้งจอกน้อย',
    category: 'cute',
    svg: svg('fox-face', `
      <path d="M19 69L16 14Q43 17 58 42Q77 17 104 14L101 69Q94 105 60 110Q26 105 19 69Z" fill="#df9b69" ${OUTLINE}/><path d="M24 25Q39 29 47 47L25 54ZM96 25Q81 29 73 47L95 54Z" fill="#edb8ce" stroke="#b87568" stroke-width="1.5"/><path d="M20 66Q43 52 60 77Q77 52 100 66Q95 99 60 110Q25 99 20 66Z" fill="#fff2df" ${OUTLINE}/><path d="M36 68Q43 62 50 68M70 68Q77 62 84 68" stroke="#503943" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M53 82Q60 77 67 82L60 89Z" fill="#503943"/><path d="M60 89Q55 96 50 92M60 89Q65 96 70 92" stroke="#503943" stroke-width="2" fill="none" stroke-linecap="round"/>
    `)
  },
  {
    id: 'frog-face',
    name: 'กบน้อย',
    category: 'cute',
    svg: svg('frog-face', `
      <circle cx="34" cy="36" r="21" fill="#80ad91" ${OUTLINE}/><circle cx="86" cy="36" r="21" fill="#80ad91" ${OUTLINE}/><ellipse cx="60" cy="71" rx="49" ry="36" fill="#80ad91" ${OUTLINE}/><circle cx="34" cy="34" r="10" fill="#fff2df"/><circle cx="86" cy="34" r="10" fill="#fff2df"/><circle cx="35" cy="35" r="5" fill="#503943"/><circle cx="85" cy="35" r="5" fill="#503943"/><ellipse cx="29" cy="77" rx="8" ry="5" fill="#edb8ce"/><ellipse cx="91" cy="77" rx="8" ry="5" fill="#edb8ce"/><path d="M41 72Q60 90 79 72" fill="none" stroke="#426e62" stroke-width="3" stroke-linecap="round"/>
    `)
  },
  {
    id: 'otter',
    name: 'นากน้อย',
    category: 'cute',
    svg: svg('otter', `
      <ellipse cx="60" cy="67" rx="34" ry="43" fill="#bc9278" ${OUTLINE}/><circle cx="32" cy="29" r="11" fill="#bc9278" ${OUTLINE}/><circle cx="88" cy="29" r="11" fill="#bc9278" ${OUTLINE}/><ellipse cx="60" cy="46" rx="33" ry="27" fill="#c99569" ${OUTLINE}/><ellipse cx="60" cy="57" rx="20" ry="13" fill="#fff2df"/><circle cx="45" cy="42" r="3.8" fill="#503943"/><circle cx="75" cy="42" r="3.8" fill="#503943"/><path d="M53 53Q60 48 67 53L60 59Z" fill="#503943"/><path d="M60 59Q53 67 49 62M60 59Q67 67 71 62" stroke="#503943" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M60 97C30 78 38 66 49 68Q57 68 60 76Q63 68 71 68C82 66 90 78 60 97Z" fill="#cd5265" ${OUTLINE}/><ellipse cx="38" cy="79" rx="9" ry="14" fill="#bc9278" ${OUTLINE}/><ellipse cx="82" cy="79" rx="9" ry="14" fill="#bc9278" ${OUTLINE}/>
    `)
  },
  {
    id: 'sloth',
    name: 'สลอธ',
    category: 'cute',
    svg: svg('sloth', `
      <ellipse cx="60" cy="64" rx="46" ry="40" fill="#bc9278" ${OUTLINE}/><ellipse cx="60" cy="66" rx="35" ry="30" fill="#fff2df"/><ellipse cx="41" cy="61" rx="13" ry="10" fill="#a87b71" transform="rotate(-20 41 61)"/><ellipse cx="79" cy="61" rx="13" ry="10" fill="#a87b71" transform="rotate(20 79 61)"/><circle cx="43" cy="60" r="4" fill="#503943"/><circle cx="77" cy="60" r="4" fill="#503943"/><path d="M54 72Q60 68 66 72L60 78Z" fill="#503943"/><path d="M48 82Q60 92 72 82" fill="none" stroke="#503943" stroke-width="2.5" stroke-linecap="round"/><path d="M38 27Q48 18 58 28Q66 15 79 27" fill="#bc9278" stroke="#704955" stroke-width="2.5" stroke-linecap="round"/>
    `)
  },
  {
    id: 'paw-print',
    name: 'รอยเท้าแมว',
    category: 'cute',
    svg: svg('paw-print', `
      <path d="M60 52Q47 52 40 70Q22 81 29 96Q38 108 60 96Q82 108 91 96Q98 81 80 70Q73 52 60 52Z" fill="#edb8ce" ${OUTLINE}/>${[[22,45,-25],[45,26,-12],[75,26,12],[98,45,25]].map(([x,y,r])=>`<ellipse cx="${x}" cy="${y}" rx="12" ry="15" fill="#edb8ce" ${OUTLINE} transform="rotate(${r} ${x} ${y})"/>`).join('')}<path d="M38 83Q43 74 51 72" fill="none" stroke="#fff2df" stroke-width="3" stroke-linecap="round"/>
    `)
  },
  {
    id: 'little-ghost',
    name: 'ผีน้อย',
    category: 'cute',
    svg: svg('little-ghost', `
      <path d="M20 94V54Q20 15 60 15Q100 15 100 54V94Q91 107 80 95Q70 108 60 95Q50 108 40 95Q29 107 20 94Z" fill="#fff2df" ${OUTLINE}/><ellipse cx="40" cy="58" rx="5" ry="8" fill="#503943"/><ellipse cx="80" cy="58" rx="5" ry="8" fill="#503943"/><ellipse cx="60" cy="75" rx="7" ry="9" fill="#503943"/><ellipse cx="31" cy="72" rx="7" ry="4" fill="#edb8ce"/><ellipse cx="89" cy="72" rx="7" ry="4" fill="#edb8ce"/>${sparkle(99,23,10,'#f8df9c')}
    `)
  },
  {
    id: 'sleepy-star',
    name: 'ดาวง่วงนอน',
    category: 'cute',
    svg: svg('sleepy-star', `
      <polygon points="${starPoints(60,59,48,24)}" fill="#f8df9c" stroke="#704955" stroke-width="3" stroke-linejoin="round"/><path d="M36 53Q44 61 52 53M68 53Q76 61 84 53" fill="none" stroke="#704955" stroke-width="3" stroke-linecap="round"/><ellipse cx="60" cy="70" rx="5" ry="7" fill="#704955"/><ellipse cx="31" cy="65" rx="6" ry="3.5" fill="#edb8ce"/><ellipse cx="89" cy="65" rx="6" ry="3.5" fill="#edb8ce"/>${sparkle(103,19,9,'#edb8ce')}
    `)
  },
  {
    id: 'tulip',
    name: 'ดอกทิวลิป',
    category: 'decor',
    svg: svg('tulip', `
      <path d="M59 103V46M59 86Q33 57 15 70Q29 103 59 96M59 87Q87 59 105 71Q91 103 59 97" fill="#80ad91" stroke="#426e62" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><path d="M30 18Q47 20 60 38Q73 20 90 18Q101 65 60 71Q19 65 30 18Z" fill="#edb8ce" ${OUTLINE}/><path d="M60 38Q49 45 48 61M60 38Q71 45 72 61" fill="none" stroke="#b7588b" stroke-width="2.5" stroke-linecap="round"/>
    `)
  },
  {
    id: 'daisy-chain',
    name: 'ดอกเดซี่คู่',
    category: 'decor',
    svg: svg('daisy-chain', `
      <path d="M38 48Q61 70 79 88M80 59Q60 82 42 104" stroke="#426e62" stroke-width="4" fill="none" stroke-linecap="round"/>${[[37,40,1],[83,75,.8]].map(([x,y,z])=>`<g transform="translate(${x} ${y}) scale(${z})">${[0,60,120,180,240,300].map(r=>`<ellipse cx="0" cy="-17" rx="10" ry="18" fill="#fff2df" ${OUTLINE} transform="rotate(${r})"/>`).join('')}<circle r="10" fill="#eab96b" ${OUTLINE}/><circle cx="-3" cy="-2" r="2" fill="#fff2df"/></g>`).join('')}
    `)
  },
  {
    id: 'film-camera',
    name: 'กล้องฟิล์ม',
    category: 'decor',
    svg: svg('film-camera', `
      <rect x="10" y="36" width="100" height="61" rx="9" fill="#85b8cf" ${OUTLINE}/><path d="M11 49H109V82H11Z" fill="#536675"/><rect x="22" y="24" width="27" height="15" rx="4" fill="#fff2df" ${OUTLINE}/><rect x="78" y="42" width="21" height="12" rx="3" fill="#fff2df" ${OUTLINE}/><circle cx="60" cy="66" r="26" fill="#fff2df" ${OUTLINE}/><circle cx="60" cy="66" r="19" fill="#536675" ${OUTLINE}/><circle cx="60" cy="66" r="12" fill="#85b8cf" ${OUTLINE}/><path d="M49 62Q51 55 59 54" fill="none" stroke="#fff2df" stroke-width="3" stroke-linecap="round"/>${sparkle(96,18,9,'#f8df9c')}
    `)
  },
  {
    id: 'vinyl-record',
    name: 'แผ่นเสียง',
    category: 'decor',
    svg: svg('vinyl-record', `
      <circle cx="60" cy="60" r="48" fill="#536675" ${OUTLINE}/><circle cx="60" cy="60" r="37" fill="none" stroke="#82939a" stroke-width="1.7"/><circle cx="60" cy="60" r="30" fill="none" stroke="#82939a" stroke-width="1.7"/><circle cx="60" cy="60" r="21" fill="#edb8ce" ${OUTLINE}/><circle cx="60" cy="60" r="5" fill="#fff2df" ${OUTLINE}/><path d="M26 43Q34 24 53 20M67 99Q87 95 95 77" fill="none" stroke="#c1dce6" stroke-width="3" stroke-linecap="round"/>${sparkle(102,18,10,'#f8df9c')}
    `)
  },
  {
    id: 'music-notes',
    name: 'โน้ตเพลง',
    category: 'decor',
    svg: svg('music-notes', `
      <path d="M39 84V30L92 17V72" fill="none" stroke="#704955" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/><path d="M39 84V30L92 17V72" fill="none" stroke="#b9a1cd" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="28" cy="87" rx="16" ry="11" fill="#b9a1cd" ${OUTLINE} transform="rotate(-20 28 87)"/><ellipse cx="81" cy="75" rx="16" ry="11" fill="#b9a1cd" ${OUTLINE} transform="rotate(-20 81 75)"/><path d="M42 40L89 28" stroke="#704955" stroke-width="4" stroke-linecap="round"/>${sparkle(15,34,10,'#f8df9c')}
    `)
  },
  {
    id: 'confetti-popper',
    name: 'ปาร์ตี้ป๊อปเปอร์',
    category: 'decor',
    svg: svg('confetti-popper', `
      <path d="M19 105L43 38 84 79Z" fill="#eab96b" ${OUTLINE}/><path d="M29 78L57 52M24 92L70 66" stroke="#cd5265" stroke-width="6"/><ellipse cx="64" cy="58" rx="29" ry="9" fill="#fff2df" ${OUTLINE} transform="rotate(45 64 58)"/><path d="M60 38Q69 12 85 14M77 47Q98 27 110 37M83 58Q105 56 107 70" fill="none" stroke="#80ad91" stroke-width="4" stroke-linecap="round"/>${sparkle(48,15,9,'#edb8ce')}${sparkle(101,17,10,'#b9a1cd')}<circle cx="96" cy="53" r="4" fill="#cd5265"/>
    `)
  },
  {
    id: 'gem-ring',
    name: 'แหวนเพชร',
    category: 'decor',
    svg: svg('gem-ring', `
      <ellipse cx="60" cy="72" rx="30" ry="34" fill="none" stroke="#704955" stroke-width="12"/><ellipse cx="60" cy="72" rx="30" ry="34" fill="none" stroke="#eab96b" stroke-width="8"/><path d="M33 30L44 14H76L87 30 60 57Z" fill="#c1dce6" ${OUTLINE}/><path d="M33 30H87M44 14L52 30 60 57 68 30 76 14M52 30L60 14 68 30" stroke="#7592a1" stroke-width="1.8" fill="none"/>${sparkle(96,21,10,'#f8df9c')}
    `)
  },
  {
    id: 'shooting-star',
    name: 'ดาวตก',
    category: 'decor',
    svg: svg('shooting-star', `
      <path d="M13 100Q52 93 75 59M14 82Q44 75 64 43M24 107Q62 101 87 69" stroke="#edb8ce" stroke-width="7" fill="none" stroke-linecap="round"/><polygon points="${starPoints(84,37,30,14)}" fill="#f8df9c" stroke="#704955" stroke-width="2.5" stroke-linejoin="round"/><path d="M72 35L81 22" stroke="#fff2df" stroke-width="3" stroke-linecap="round"/>${sparkle(31,39,9,'#b9a1cd')}
    `)
  },
  {
    id: 'heart-lock',
    name: 'กุญแจหัวใจ',
    category: 'decor',
    svg: svg('heart-lock', `
      <path d="M35 55V36Q35 13 60 13Q85 13 85 36V55" fill="none" stroke="#704955" stroke-width="13" stroke-linecap="round"/><path d="M35 55V36Q35 13 60 13Q85 13 85 36V55" fill="none" stroke="#eab96b" stroke-width="8" stroke-linecap="round"/><path d="M60 108C11 80 12 49 34 42Q50 36 60 52Q70 36 86 42C108 49 109 80 60 108Z" fill="#edb8ce" ${OUTLINE}/><circle cx="60" cy="72" r="7" fill="#704955"/><path d="M57 76L54 88H66L63 76Z" fill="#704955"/><path d="M31 53Q23 63 32 74" stroke="#fff2df" stroke-width="3" fill="none" stroke-linecap="round"/>
    `)
  },
  {
    id: 'macaron',
    name: 'มาการอง',
    category: 'food',
    svg: svg('macaron', `
      <path d="M14 55Q12 23 60 23Q108 23 106 55Z" fill="#edb8ce" ${OUTLINE}/><path d="M14 53Q22 48 30 53Q38 48 46 53Q54 48 62 53Q70 48 78 53Q86 48 94 53Q102 48 106 53V65H14Z" fill="#b7588b" ${OUTLINE}/><rect x="17" y="64" width="86" height="12" rx="6" fill="#fff2df" ${OUTLINE}/><path d="M14 76H106Q106 102 60 102Q14 102 14 76Z" fill="#edb8ce" ${OUTLINE}/><path d="M27 42Q39 32 58 32" fill="none" stroke="#fff2df" stroke-width="3" stroke-linecap="round"/>
    `)
  },
  {
    id: 'croissant',
    name: 'ครัวซองต์',
    category: 'food',
    svg: svg('croissant', `
      <path d="M9 78Q8 48 30 29Q45 15 60 18Q75 15 90 29Q112 48 111 78Q107 94 95 102Q99 82 82 70Q72 59 60 65Q48 59 38 70Q21 82 25 102Q13 94 9 78Z" fill="#c99569" ${OUTLINE}/><path d="M25 37Q13 57 23 81L37 70Q27 49 43 29Z" fill="#d69b4b" ${OUTLINE}/><path d="M95 37Q107 57 97 81L83 70Q93 49 77 29Z" fill="#d69b4b" ${OUTLINE}/><path d="M43 24Q60 13 77 24Q91 46 80 69Q60 58 40 69Q29 46 43 24Z" fill="#eab96b" ${OUTLINE}/><path d="M44 35Q60 27 76 35M42 47Q60 40 78 47" fill="none" stroke="#f8df9c" stroke-width="3.5" stroke-linecap="round"/><path d="M16 76L25 88M104 76L95 88" stroke="#704955" stroke-width="2" stroke-linecap="round"/>
    `)
  },
  {
    id: 'donut',
    name: 'โดนัทสตรอว์เบอร์รี',
    category: 'food',
    svg: svg('donut', `
      <path d="M60 14A46 46 0 1 1 60 106A46 46 0 1 1 60 14ZM60 45A15 15 0 1 0 60 75A15 15 0 1 0 60 45Z" fill="#c99569" fill-rule="evenodd" ${OUTLINE}/><path d="M60 14A46 46 0 0 1 106 60Q104 74 92 68Q83 90 73 78Q60 92 47 78Q35 86 28 72Q14 75 14 60A46 46 0 0 1 60 14ZM60 45A15 15 0 1 0 60 75A15 15 0 1 0 60 45Z" fill="#edb8ce" fill-rule="evenodd" ${OUTLINE}/><g stroke-width="3.5" stroke-linecap="round"><path d="M30 34l6 4m27-13 1 7m25 8-5 4m-53 15 5-2m50 0 6 2" stroke="#fff2df"/><path d="M44 25l-3 5m35 2 4-3m-45 46 6-4" stroke="#cd5265"/><path d="M22 47l5-2m64 3 6-3" stroke="#80ad91"/></g>
    `)
  },
  {
    id: 'matcha-latte',
    name: 'มัทฉะลาเต้',
    category: 'food',
    svg: svg('matcha-latte', `
      <path d="M25 42H94L85 104H34Z" fill="#80ad91" ${OUTLINE}/><path d="M29 68H90L85 104H34Z" fill="#fff2df" ${OUTLINE}/><path d="M34 77Q60 88 86 77" stroke="#80ad91" stroke-width="3" fill="none"/><ellipse cx="60" cy="42" rx="35" ry="11" fill="#c4d5a6" ${OUTLINE}/><path d="M60 45Q42 34 49 33Q57 29 60 35Q63 29 71 33Q78 34 60 45Z" fill="#fff2df"/><path d="M45 19Q38 11 45 5M66 19Q73 11 66 5" fill="none" stroke="#c1dce6" stroke-width="4" stroke-linecap="round"/>
    `)
  },
  {
    id: 'ice-cream',
    name: 'ไอศกรีมโคน',
    category: 'food',
    svg: svg('ice-cream', `
      <path d="M31 63H89L60 111Z" fill="#eab96b" ${OUTLINE}/><path d="M37 72L70 96M45 65L77 83M83 71L51 96M75 64L43 83" stroke="#b68650" stroke-width="2" fill="none"/><path d="M26 59Q15 48 28 38Q24 15 49 11Q73 5 79 28Q99 29 93 48Q108 62 91 71Q81 78 70 69Q60 80 48 69Q36 78 26 71Z" fill="#edb8ce" ${OUTLINE}/><path d="M38 31Q43 20 55 19" stroke="#fff2df" stroke-width="4" fill="none" stroke-linecap="round"/><g fill="#fff2df"><circle cx="61" cy="38" r="3"/><circle cx="77" cy="51" r="3"/><circle cx="40" cy="53" r="3"/></g>
    `)
  },
  {
    id: 'pancake-stack',
    name: 'แพนเค้กน้ำผึ้ง',
    category: 'food',
    svg: svg('pancake-stack', `
      <ellipse cx="60" cy="100" rx="49" ry="10" fill="#85b8cf" ${OUTLINE}/><ellipse cx="60" cy="83" rx="43" ry="18" fill="#c99569" ${OUTLINE}/><ellipse cx="60" cy="70" rx="43" ry="18" fill="#eab96b" ${OUTLINE}/><ellipse cx="60" cy="56" rx="43" ry="18" fill="#c99569" ${OUTLINE}/><ellipse cx="60" cy="43" rx="43" ry="18" fill="#eab96b" ${OUTLINE}/><path d="M30 42Q44 31 66 35Q90 35 92 46Q86 55 77 51V65Q68 70 65 59V50Q57 52 48 48Q35 55 30 42Z" fill="#ad7450" ${OUTLINE}/><rect x="49" y="28" width="24" height="15" rx="3" fill="#fff2a9" ${OUTLINE}/><circle cx="87" cy="28" r="7" fill="#cd5265" ${OUTLINE}/>
    `)
  },
  {
    id: 'peach',
    name: 'ลูกพีช',
    category: 'food',
    svg: svg('peach', `
      <path d="M60 30Q35 10 18 40Q1 67 28 95Q44 111 60 103Q76 111 92 95Q119 67 102 40Q85 10 60 30Z" fill="#e9ab92" ${OUTLINE}/><path d="M60 31Q49 62 60 101" fill="none" stroke="#bd786e" stroke-width="2" stroke-linecap="round"/><path d="M60 30Q51 9 39 8Q37 29 60 30Q80 8 97 16Q89 37 60 30Z" fill="#80ad91" ${OUTLINE}/><path d="M29 46Q19 60 29 75" stroke="#fff2df" stroke-width="4" fill="none" stroke-linecap="round"/>
    `)
  },
  {
    id: 'boba-bear',
    name: 'ชานมหมี',
    category: 'food',
    svg: svg('boba-bear', `
      <path d="M68 40L79 12" stroke="#b7588b" stroke-width="9" stroke-linecap="round"/><path d="M28 43H92L81 109H39Z" fill="#d5ab85" ${OUTLINE}/><circle cx="35" cy="37" r="12" fill="#c99569" ${OUTLINE}/><circle cx="85" cy="37" r="12" fill="#c99569" ${OUTLINE}/><rect x="23" y="37" width="74" height="12" rx="6" fill="#fff2df" ${OUTLINE}/><circle cx="48" cy="64" r="4" fill="#503943"/><circle cx="72" cy="64" r="4" fill="#503943"/><ellipse cx="60" cy="73" rx="10" ry="8" fill="#fff2df"/><path d="M55 70L65 70 60 76Z" fill="#503943"/><g fill="#704955"><circle cx="47" cy="94" r="5"/><circle cx="60" cy="100" r="5"/><circle cx="73" cy="94" r="5"/><circle cx="60" cy="87" r="5"/></g>
    `)
  },
  {
    id: 'round-glasses',
    name: 'แว่นกลมวินเทจ',
    category: 'face',
    svg: svg('round-glasses', `
      <path d="M45 57Q60 44 75 57M7 54L14 58M106 58L113 54" fill="none" stroke="#704955" stroke-width="6" stroke-linecap="round"/><circle cx="34" cy="62" r="25" fill="none" stroke="#704955" stroke-width="5"/><circle cx="86" cy="62" r="25" fill="none" stroke="#704955" stroke-width="5"/><path d="M17 57L30 44M21 68L42 47M69 57L82 44M73 68L94 47" stroke="#fff2df" stroke-width="3" stroke-linecap="round"/>
    `)
  },
  {
    id: 'cat-eye-glasses',
    name: 'แว่นแคทอาย',
    category: 'face',
    svg: svg('cat-eye-glasses', `
      <path d="M45 50Q60 43 75 50" fill="none" stroke="#704955" stroke-width="6"/>${[0,1].map(side=>`<g transform="${side?'translate(120 0) scale(-1 1)':''}"><path d="M7 36Q20 46 52 44Q65 47 54 69Q45 86 23 78Q9 71 7 36Z" fill="#b7588b" ${OUTLINE}/><path d="M15 48Q30 54 49 52Q53 60 43 70Q28 77 20 64Z" fill="#536675"/><path d="M23 56L34 67" stroke="#edb8ce" stroke-width="3" stroke-linecap="round"/></g>`).join('')}
    `)
  },
  {
    id: 'star-glasses',
    name: 'แว่นดาว',
    category: 'face',
    svg: svg('star-glasses', `
      <path d="M47 57Q60 48 73 57M5 54L14 59M106 59L115 54" fill="none" stroke="#704955" stroke-width="6" stroke-linecap="round"/><polygon points="${starPoints(33,60,30,15)}" fill="#eab96b" stroke="#704955" stroke-width="3" stroke-linejoin="round"/><polygon points="${starPoints(87,60,30,15)}" fill="#eab96b" stroke="#704955" stroke-width="3" stroke-linejoin="round"/><polygon points="${starPoints(33,60,23,11)}" fill="#536675"/><polygon points="${starPoints(87,60,23,11)}" fill="#536675"/><path d="M24 52L33 61M78 52L87 61" stroke="#fff2df" stroke-width="3" stroke-linecap="round"/>
    `)
  },
  {
    id: 'party-hat',
    name: 'หมวกปาร์ตี้',
    category: 'face',
    svg: svg('party-hat', `
      <path d="M18 98L54 17Q60 7 66 17L102 98Z" fill="#b9a1cd" ${OUTLINE}/><path d="M35 61L59 44 79 65M24 85L57 62 94 85" fill="none" stroke="#edb8ce" stroke-width="9" stroke-linejoin="round"/><ellipse cx="60" cy="98" rx="43" ry="8" fill="#edb8ce" ${OUTLINE}/><circle cx="60" cy="16" r="11" fill="#f8df9c" ${OUTLINE}/>${sparkle(94,29,9,'#f8df9c')}
    `)
  },
  {
    id: 'devil-horns',
    name: 'เขาปีศาจ',
    category: 'face',
    svg: svg('devil-horns', `
      <path d="M15 83Q4 35 34 13Q27 45 55 57Q53 86 15 83Z M105 83Q116 35 86 13Q93 45 65 57Q67 86 105 83Z" fill="#cd5265" ${OUTLINE}/><path d="M22 72Q16 48 27 33M98 72Q104 48 93 33" stroke="#ed8996" stroke-width="4" fill="none" stroke-linecap="round"/>
    `)
  },
  {
    id: 'angel-wings',
    name: 'ปีกนางฟ้า',
    category: 'face',
    svg: svg('angel-wings', `
      <path d="M56 95Q15 100 8 59Q4 39 13 22Q21 14 24 39Q29 53 36 56Q29 32 39 30Q47 32 48 56Q58 61 56 95Z" fill="#fff2df" ${OUTLINE}/><path d="M64 95Q105 100 112 59Q116 39 107 22Q99 14 96 39Q91 53 84 56Q91 32 81 30Q73 32 72 56Q62 61 64 95Z" fill="#fff2df" ${OUTLINE}/><path d="M14 55Q25 79 49 86M21 69Q30 86 48 91M106 55Q95 79 71 86M99 69Q90 86 72 91" fill="none" stroke="#c1a9b1" stroke-width="2.5" stroke-linecap="round"/>${sparkle(60,20,10,'#f8df9c')}
    `)
  },
  {
    id: 'flower-crown',
    name: 'มงกุฎดอกไม้',
    category: 'face',
    svg: svg('flower-crown', `
      <path d="M12 82Q13 34 60 33Q107 34 108 82" fill="none" stroke="#426e62" stroke-width="5" stroke-linecap="round"/><path d="M22 67Q6 48 17 40Q34 47 22 67M98 67Q114 48 103 40Q86 47 98 67" fill="#80ad91" ${OUTLINE}/>${[[27,48,.7,'#edb8ce'],[60,33,.9,'#fff2df'],[93,48,.7,'#edb8ce']].map(([x,y,z,c])=>`<g transform="translate(${x} ${y}) scale(${z})">${[0,72,144,216,288].map(r=>`<ellipse cx="0" cy="-12" rx="8" ry="13" fill="${c}" ${OUTLINE} transform="rotate(${r})"/>`).join('')}<circle r="8" fill="#eab96b" ${OUTLINE}/></g>`).join('')}
    `)
  }
] as const;

const BY_ID = new Map<string, StickerDef>(STICKERS.map(sticker => [sticker.id, sticker]));

export const stickerById = (id: string): StickerDef | undefined => BY_ID.get(id);

export const stickersInCategory = (category: StickerCategoryId): StickerDef[] =>
  STICKERS.filter(sticker => sticker.category === category);

/** Memoised data URL for the canvas renderer. */
const svgUrlCache = new Map<string, string>();
export const stickerSvgUrl = (def: StickerDef): string => {
  let url = svgUrlCache.get(def.id);
  if (!url) {
    url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(def.svg)}`;
    svgUrlCache.set(def.id, url);
  }
  return url;
};

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** The default spot for a freshly tapped sticker: centre, gently fanned so
 *  tapping several in a row does not stack them all in one pile. */
export const defaultPlacement = (index: number): { x: number; y: number; size: number } => {
  const spots: Array<{ x: number; y: number }> = [
    { x: 0.5, y: 0.5 },
    { x: 0.28, y: 0.3 },
    { x: 0.72, y: 0.3 },
    { x: 0.28, y: 0.72 },
    { x: 0.72, y: 0.72 },
    { x: 0.5, y: 0.18 },
    { x: 0.5, y: 0.82 },
    { x: 0.16, y: 0.5 },
    { x: 0.84, y: 0.5 }
  ];
  const spot = spots[index % spots.length]!;
  return { x: spot.x, y: spot.y, size: DEFAULT_STICKER_SIZE };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Validates a raw editJson stickers array (restored from the server or from a
 * hand-edited local snapshot). Unknown sticker ids and out-of-range geometry
 * are dropped or clamped - a bad stored edit must never crash the editor.
 */
export const sanitizePlacedStickers = (raw: unknown): PlacedSticker[] => {
  if (!Array.isArray(raw)) return [];
  const out: PlacedSticker[] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    const { instanceId, stickerId, x, y, size, rotation, flip } = entry;
    if (typeof instanceId !== 'string' || !instanceId || typeof stickerId !== 'string') continue;
    if (!BY_ID.has(stickerId)) continue;
    const numbers = [x, y, size, rotation];
    if (!numbers.every((value): value is number => typeof value === 'number' && Number.isFinite(value))) continue;
    const [nx, ny, nsize, nrotation] = numbers as [number, number, number, number];
    out.push({
      instanceId,
      stickerId,
      x: clamp(nx, 0, 1),
      y: clamp(ny, 0, 1),
      size: clamp(nsize, MIN_STICKER_SIZE, MAX_STICKER_SIZE),
      rotation: clamp(nrotation, -360, 360),
      flip: flip === true
    });
    if (out.length >= MAX_STICKERS) break;
  }
  return out;
};

/** True when a point in canvas pixels falls inside a placed sticker's box
 *  (rotation ignored - a generous hit area is friendlier on a touch kiosk). */
export const stickerContainsPoint = (
  placed: PlacedSticker,
  pointX: number,
  pointY: number,
  canvasWidth: number,
  canvasHeight: number
): boolean => {
  // Generous hit area (and a minimum thumb target) so a tap on a small
  // sticker on a touch kiosk actually lands on it.
  const half = Math.max((placed.size * canvasWidth) / 2 * 1.25, canvasWidth * 0.04);
  return Math.abs(pointX - placed.x * canvasWidth) <= half && Math.abs(pointY - placed.y * canvasHeight) <= half;
};

/**
 * One-tap Christmas look: a deep-blue starry sheet with a wreath, a tree, a
 * gift and a sprinkle of snowflakes tucked into the corners, so the photos
 * stay the focus. Applying it replaces the current stickers (undo restores).
 */
export const CHRISTMAS_PRESET = {
  background: 'pattern:stars:#fbbf24:#14264a:28',
  stickers: [
    { stickerId: 'wreath', x: 0.14, y: 0.08, size: 0.2, rotation: -8, flip: false },
    { stickerId: 'star-gold', x: 0.87, y: 0.09, size: 0.13, rotation: 6, flip: false },
    { stickerId: 'xmas-tree', x: 0.15, y: 0.92, size: 0.22, rotation: -3, flip: false },
    { stickerId: 'gift', x: 0.85, y: 0.93, size: 0.19, rotation: 4, flip: false },
    { stickerId: 'snowflake', x: 0.32, y: 0.06, size: 0.1, rotation: 12, flip: false },
    { stickerId: 'snowflake', x: 0.66, y: 0.2, size: 0.09, rotation: -18, flip: false },
    { stickerId: 'bell', x: 0.5, y: 0.07, size: 0.11, rotation: 0, flip: false }
  ] as Array<Omit<PlacedSticker, 'instanceId'>>
} as const;
