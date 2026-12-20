// Dev-only: rasterize every sticker SVG to a PNG so a human (or agent) can
// eyeball them. Usage: node scripts/render-stickers-preview.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { STICKERS } from '../apps/web/src/editor/stickers.ts';

const outDir = 'scripts/sticker-previews';
mkdirSync(outDir, { recursive: true });
for (const sticker of STICKERS) {
  try {
    const png = new Resvg(sticker.svg, { fitTo: { mode: 'width', value: 240 }, background: '#f5f0e8' }).render().asPng();
    writeFileSync(`${outDir}/${sticker.id}.png`, png);
    console.log(`ok   ${sticker.id}`);
  } catch (error) {
    console.log(`FAIL ${sticker.id}: ${error instanceof Error ? error.message : error}`);
  }
}
