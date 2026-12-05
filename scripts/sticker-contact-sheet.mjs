/**
 * Renders the sticker collection into labelled contact sheets you can open and
 * look at.
 *
 *   node scripts/sticker-contact-sheet.mjs                 # everything, all sources
 *   node scripts/sticker-contact-sheet.mjs y2k travel     # two categories
 *   node scripts/sticker-contact-sheet.mjs --twemoji       # only the downloaded set
 *   node scripts/sticker-contact-sheet.mjs --sheet faces   # write sheet-faces.png too
 *
 * Every other check in this repository is a regex over the source, and a regex
 * cannot tell you a sticker is ugly, wrong, or covered in text. That is not a
 * hypothetical: 555 of the 561 downloaded stickers were rendering blank because a
 * slice ate the `<` off their first element, and a calendar reading "JUL 17"
 * passed the no-lettering test because its letters are paths. Both were found by
 * rendering the artwork and looking at it. This is the tool for that, so the
 * next person does not have to rediscover it.
 *
 * Needs `@resvg/resvg-js` (a devDependency). It renders the artwork server-side,
 * so no browser is required.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const root = fileURLToPath(new URL('..', import.meta.url));
const catalog = JSON.parse(readFileSync(resolve(root, 'sticker-artwork/catalog.json'), 'utf8'));

const args = process.argv.slice(2);
const flags = args.filter(arg => arg.startsWith('--'));
const names = args.filter(arg => !arg.startsWith('--'));
const sheetOf = flags.find(flag => flag.startsWith('--sheet='))?.slice('--sheet='.length);

const onlyTwemoji = flags.includes('--twemoji');
const wanted = names.length ? new Set(names) : null;

/** The hand-drawn artwork and the downloaded artwork have different boxes. */
const VIEW_BOX = 240;

const entries = catalog.stickers.filter(sticker => {
  if (wanted && !wanted.has(sticker.category)) return false;
  if (onlyTwemoji && !sticker.assetUrl.includes('twemoji-')) return false;
  return true;
});

if (!entries.length) {
  console.error(wanted ? `No stickers in: ${[...wanted].join(', ')}` : 'The catalogue is empty.');
  process.exit(1);
}

const CELL = 120;
const COLS = Number(flags.find(flag => flag.startsWith('--cols='))?.slice('--cols='.length)) || 8;
const rows = Math.ceil(entries.length / COLS);
const svg = [
  `<svg xmlns="http://www.w3.org/2000/svg" width="${COLS * CELL}" height="${rows * CELL}">`,
  '<rect width="100%" height="100%" fill="#ffffff"/>'
];

entries.forEach((entry, index) => {
  const markup = readFileSync(resolve(root, `sticker-artwork${entry.assetUrl}`), 'utf8');
  const open = /<svg\b[^>]*>/i.exec(markup)?.[0];
  if (!open) {
    console.warn(`skipping ${entry.assetUrl}: no <svg> element`);
    return;
  }
  // The closing tag has to come off, or the sheet ends up with a nested </svg>
  // and the whole thing stops parsing.
  const body = markup.slice(markup.indexOf(open) + open.length).replace(/<\/svg>\s*$/i, '');
  const box = /viewBox="[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)"/.exec(open);
  const source = box ? Number(box[1]) : VIEW_BOX;
  const x = (index % COLS) * CELL;
  const y = Math.floor(index / COLS) * CELL;
  const size = CELL - 28;
  svg.push(
    `<g transform="translate(${x + 14},${y + 8}) scale(${(size / source).toFixed(4)})">${body}</g>`,
    `<text x="${x + CELL / 2}" y="${y + CELL - 8}" font-family="sans-serif" font-size="10" ` +
      `text-anchor="middle" fill="#333">${entry.name.replace(/[<>&]/g, '').slice(0, 22)}</text>`
  );
});
svg.push('</svg>');

const sheet = svg.join('\n');
const render = () => new Resvg(sheet, { fitTo: { mode: 'width', value: COLS * CELL } }).render().asPng();

const out = resolve(root, sheetOf ? `sheet-${sheetOf}.png` : 'contact-sheet.png');
writeFileSync(out, render());
console.log(`${out}: ${entries.length} stickers across ${[...new Set(entries.map(e => e.category))].join(', ')}`);
