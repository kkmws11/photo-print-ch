#!/usr/bin/env node
/**
 * Downloads third-party sticker artwork and registers it in the catalogue.
 *
 * `generate_sticker_collection.py` draws the original set. This is the other
 * half: it pulls ready-made artwork from an openly licensed emoji set, so the
 * booth gains a few hundred designs without anyone drawing them, and it records
 * the licence in `docs/ATTRIBUTION.md` so the credit travels with the files.
 *
 *   node scripts/fetch_stickers.mjs             # download whatever is missing
 *   node scripts/fetch_stickers.mjs --dry-run   # report only, touch nothing
 *   node scripts/fetch_stickers.mjs --force     # re-download the whole set
 *
 * Why the names are fetched instead of written here
 * -------------------------------------------------
 * A hand-written label is a hand-written lie waiting to happen: the set grows
 * and somebody mislabels a sticker that no one catches until a guest picks it.
 * The codepoints below are the only thing this file decides; the display name
 * and the filename slug both come from the Unicode CLDR dataset at run time, so
 * `1f600` is always called "grinning face" and always lands in
 * `twemoji-grinning-face.svg`.
 *
 * The contract the rest of the app relies on
 * ------------------------------------------
 * - Every file is `twemoji-<slug>.svg` and every one of them is listed in
 *   `assets/catalog.json`. `sticker.test.ts` fails on an orphaned file *or* on
 *   a catalogue entry with no artwork, in both directions.
 * - No sticker may carry lettering: `sticker.test.ts` rejects `<text>` and
 *   `font-family`, so the normaliser refuses any payload containing either.
 * - Every sticker gets explicit `width`/`height`. A viewBox on its own leaves
 *   `naturalWidth` at 0 in some browsers, and `containBox` then has no ratio to
 *   fit, which collapses the sticker instead of drawing it.
 * - Re-running is a no-op: unchanged artwork is not rewritten, and the
 *   catalogue keeps every existing entry and its order.
 */
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MANIFEST } from './sticker-manifest.mjs';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const STICKERS_DIR = resolve(ROOT, 'sticker-artwork/stickers');
const CATALOG_FILE = resolve(ROOT, 'sticker-artwork/catalog.json');
const ATTRIBUTION_FILE = resolve(ROOT, 'docs/ATTRIBUTION.md');

/** The artwork being pulled, and the terms it comes with. */
const SET = {
  name: 'Twemoji',
  version: '15.1.0',
  license: 'CC-BY 4.0',
  holder: 'Twitter, Inc. and other contributors',
  home: 'https://github.com/jdecked/twemoji',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/'
};

/**
 * Unicode CLDR names, used for the label and the filename slug. Only consulted
 * for its names, never shipped: the artwork itself comes from Twemoji.
 */
const NAMES = {
  home: 'https://cdn.jsdelivr.net/npm/unicode-emoji-json@0.9.0/data-by-emoji.json',
  license: 'MIT',
  home_page: 'https://github.com/muan/emojilib'
};

// Two mirrors, tried in order: a CDN hiccup should not abort a 500-file run.
const artworkUrls = code => [
  `https://cdn.jsdelivr.net/gh/jdecked/twemoji@${SET.version}/assets/svg/${code}.svg`,
  `https://raw.githubusercontent.com/jdecked/twemoji/main/assets/svg/${code}.svg`
];

const PREFIX = 'twemoji-';
const CONCURRENCY = 8;

// ==========================================================================
// 1. Resolve every codepoint to a name, a slug and a category
// ==========================================================================

const dryRun = process.argv.includes('--dry-run');
const force = process.argv.includes('--force');

/** `1f600` -> the character it names, used as the key into the CLDR dataset. */
const characterOf = code => String.fromCodePoint(parseInt(code, 16));

/**
 * The CLDR dataset is keyed by character, and a good part of it is keyed with
 * the U+FE0F variation selector the codepoint is usually written with. Both
 * spellings mean the same emoji, so both are tried.
 */
const lookupName = (names, code) => {
  const character = characterOf(code);
  return names[character] ?? names[character + '\uFE0F'] ?? null;
};

const slugify = name => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * Flattens the manifest, and refuses to run if a codepoint is claimed twice.
 *
 * The catalogue is a flat list, so a repeated codepoint cannot become two
 * stickers: the first category to reach it takes it and every other category
 * silently loses members. An earlier draft had 155 repeats and the result was
 * `retro_tech` with 66 stickers and `y2k` with 2 - a category telling a guest
 * nothing, and nothing in the build able to report it. A repeat is a mistake in
 * the manifest, so it stops the run instead of quietly reordering the set.
 */
const planned = [];
const claimed = new Map();
const repeats = [];
for (const [category, codes] of Object.entries(MANIFEST)) {
  for (const code of codes) {
    if (claimed.has(code)) {
      repeats.push(`${code} is in both "${claimed.get(code)}" and "${category}"`);
      continue;
    }
    claimed.set(code, category);
    planned.push({ code, category });
  }
}
if (repeats.length) {
  console.error(`${repeats.length} codepoints are listed twice in the manifest:`);
  for (const repeat of repeats) console.error(`  ${repeat}`);
  console.error('\nEach emoji belongs to exactly one category. Remove the repeat.');
  process.exit(1);
}

/**
 * Fetches with a few retries, because a run touches several hundred URLs and
 * one dropped connection is not a reason to abandon the other 499. Without
 * this the script died on an `UND_ERR_CONNECT_TIMEOUT` part-way through and left
 * the catalogue describing stickers that were never written.
 */
const fetchWithRetry = async (url, attempts = 4) => {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return response;
      // 404 is an answer, not a hiccup: the artwork genuinely is not there.
      if (response.status === 404) return response;
      lastError = new Error(`${response.status} ${response.statusText}`);
    } catch (error) {
      lastError = error;
    }
    if (attempt < attempts) {
      await new Promise(resolve => setTimeout(resolve, 250 * attempt));
    }
  }
  throw lastError ?? new Error(`could not reach ${url}`);
};

const names = await fetchWithRetry(NAMES.home).then(async response => {
  if (!response.ok) throw new Error(`Could not read the CLDR names (${response.status}).`);
  return response.json();
});

for (const item of planned) {
  const entry = lookupName(names, item.code);
  if (!entry) {
    // A codepoint with no CLDR name would produce a nameless catalogue entry,
    // which is worse than not having the sticker.
    console.warn(`  skipped ${item.code}: no Unicode name`);
    item.skip = true;
    continue;
  }
  item.name = entry.name.replace(/\b\w/g, letter => letter.toUpperCase());
  item.slug = PREFIX + slugify(entry.name);
  item.file = `${item.slug}.svg`;
  item.assetUrl = `/stickers/${item.file}`;
}

const wanted = planned.filter(item => !item.skip);

// ==========================================================================
// 2. Download and normalise the artwork
// ==========================================================================

/**
 * Rewrites an upstream emoji into something this app can actually draw.
 *
 * - `width`/`height` are added, because `containBox` derives the sticker size
 *   from `naturalWidth`/`naturalHeight` and an SVG without them measures zero.
 * - The licence line is embedded, so a sticker that travels on its own still
 *   says where it came from.
 * - Anything with lettering is rejected rather than written: the collection is
 *   for guests to place themselves, and `sticker.test.ts` fails the build on a
 *   `<text>` element or a `font-family`.
 */
const normalise = (markup, item) => {
  if (/<text\b|font-family/i.test(markup)) {
    throw new Error('contains lettering, which stickers may not carry');
  }
  const open = /<svg\b[^>]*>/i.exec(markup);
  if (!open) throw new Error('is not an SVG');
  const tag = open[0];
  const viewBox = /viewBox="([^"]+)"/i.exec(tag);
  if (!viewBox) throw new Error('has no viewBox');
  const [, , width, height] = viewBox[1].trim().split(/\s+/).map(Number);
  if (!(width > 0) || !(height > 0)) throw new Error('has an empty viewBox');

  const withSize = /width=/i.test(tag)
    ? tag
    : tag.replace(/<svg\b/i, `<svg width="${width}" height="${height}"`);

  // The body starts *at the end of the opening tag*, not one character past it.
  // Upstream files are inconsistent about the newline that follows the tag -
  // some have one, some run straight into the artwork - so skipping a character
  // instead of skipping the tag ate the `<` off the first element of every file
  // without a newline. That is the exact bug this guards: the result is still
  // well-formed XML, because the orphaned "circle fill=..." reads as a text
  // node, so it passed the XML check and every regex in the test suite while
  // rendering as a blank sticker.
  const body = markup.slice(open.index + tag.length).replace(/^\s*\n/, '');
  if (!body.startsWith('<')) {
    throw new Error(`lost the first element of the artwork (body starts "${body.slice(0, 20)}")`);
  }
  const output = `${withSize}\n  <!-- ${SET.name} ${SET.version} · ${SET.license} · ${SET.home} -->\n${body}`;

  // A malformed sticker is not caught by the artwork tests, which only look at
  // the viewBox and at whether a <text> is present: those read a broken file just
  // as happily as a good one. The browser is the only strict reader, and it
  // rejects the file silently, so the nesting is checked here instead.
  if (findUnclosedTag(output) !== null) {
    throw new Error('is not well-formed XML and would not render');
  }
  return output;
};

/**
 * Returns the name of the first element left open, or null when the markup is
 * balanced. Enough for SVG: elements nest, self-closing elements do not, and
 * comments and CDATA are skipped so their contents cannot be read as tags.
 */
const findUnclosedTag = markup => {
  const open = [];
  const tokens = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([A-Za-z][\w:-]*)([^>]*?)(\/?)>/g;
  let match;
  while ((match = tokens.exec(markup))) {
    if (match[0].startsWith('<!')) continue;
    const [, slash, name, , selfClosing] = match;
    if (selfClosing) continue;
    if (slash) {
      if (open.pop() !== name) return name;
    } else {
      open.push(name);
    }
  }
  return open.length ? open[open.length - 1] : null;
};

const download = async item => {
  let lastError = 'no mirror responded';
  for (const url of artworkUrls(item.code)) {
    try {
      const response = await fetchWithRetry(url, 2);
      if (!response.ok) {
        lastError = `${response.status} from ${url}`;
        continue;
      }
      return normalise(await response.text(), item);
    } catch (error) {
      lastError = error.message;
    }
  }
  throw new Error(lastError);
};

/** Runs `worker` over `items` a few at a time, so a full run cannot flood. */
const pool = async (items, worker) => {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
      while (queue.length) await worker(queue.shift());
    })
  );
};
// ==========================================================================
// 3. Write the artwork
// ==========================================================================

const written = [];
const failed = [];

await pool(wanted, async item => {
  const target = resolve(STICKERS_DIR, item.file);
  if (!force && !dryRun) {
    const current = await readFile(target, 'utf8').catch(() => null);
    if (current) {
      item.unchanged = true;
      written.push(item);
      return;
    }
  }
  try {
    const markup = await download(item);
    if (!dryRun) await writeFile(target, markup, 'utf8');
    written.push(item);
  } catch (error) {
    failed.push({ ...item, reason: error.message });
  }
});

// ==========================================================================
// 4. Register them in the catalogue
// ==========================================================================

/**
 * Brings the catalogue in line with the manifest: new stickers are appended,
 * and a sticker that moved to another category is corrected in place.
 *
 * Skipping anything already listed looks harmless and is not. Moving an emoji
 * between categories in the manifest left the catalogue showing the old one, so
 * `retro_tech` kept 63 stickers and `y2k` 2 even though the manifest had been
 * rewritten to say otherwise - the manifest and the catalogue disagreed, and
 * only the manifest had been read. The manifest is the source of truth, so an
 * existing entry is updated, not trusted.
 *
 * The file is written back as CRLF JSON, the formatting it is stored in, so a
 * fetch never turns into a whole-file diff.
 */
const register = async items => {
  const raw = await readFile(CATALOG_FILE, 'utf8');
  const catalog = JSON.parse(raw);
  const byUrl = new Map(catalog.stickers.map(sticker => [sticker.assetUrl, sticker]));
  let added = 0;
  let moved = 0;

  for (const item of items) {
    const existing = byUrl.get(item.assetUrl);
    if (existing) {
      if (existing.category !== item.category) {
        existing.category = item.category;
        moved += 1;
      }
      continue;
    }
    const entry = { id: `sticker-${item.slug}`, name: item.name, assetUrl: item.assetUrl, category: item.category };
    catalog.stickers.push(entry);
    byUrl.set(item.assetUrl, entry);
    added += 1;
  }

  if (added || moved) {
    const formatted = (JSON.stringify(catalog, null, 2).replace(/\n/g, '\r\n') + '\r\n');
    if (!dryRun) await writeFile(CATALOG_FILE, formatted, 'utf8');
  }
  return { added, moved };
};

// Every sticker, not just the ones re-downloaded. Whether the artwork needed
// fetching says nothing about whether its catalogue entry is right: a category
// moved in the manifest still has to be applied when the file on disk is
// already the one we want, and skipping those is what left `retro_tech` with 63
// stickers and `y2k` with 2 after the manifest was rewritten.
const { added: addedCount, moved: movedCount } = await register(written);

/**
 * Drops everything the manifest no longer asks for.
 *
 * The manifest is the single source of truth for the downloaded set, so a
 * codepoint deleted from it has to take its file and its catalogue entry with
 * it. Without this, curating the set would be impossible: the first draft kept
 * its mistakes forever, because the only way to remove a sticker was to delete
 * a file and then hand-edit 500 lines of JSON, and `sticker.test.ts` fails the
 * moment a file and a catalogue entry disagree.
 *
 * Only `twemoji-` entries are ever touched. The hand-drawn artwork is not this
 * script's to remove.
 */
const prune = async keep => {
  const raw = await readFile(CATALOG_FILE, 'utf8');
  const catalog = JSON.parse(raw);
  const dropped = catalog.stickers.filter(
    sticker => sticker.assetUrl.startsWith(`/stickers/${PREFIX}`) && !keep.has(sticker.assetUrl)
  );
  if (!dropped.length) return [];

  const remaining = catalog.stickers.filter(sticker => !dropped.includes(sticker));
  const formatted = (JSON.stringify({ ...catalog, stickers: remaining }, null, 2).replace(/\n/g, '\r\n') + '\r\n');
  if (!dryRun) {
    await writeFile(CATALOG_FILE, formatted, 'utf8');
    for (const sticker of dropped) {
      await unlink(resolve(STICKERS_DIR, sticker.assetUrl.replace('/stickers/', ''))).catch(() => undefined);
    }
  }
  return dropped;
};

const dropped = await prune(new Set(wanted.map(item => item.assetUrl)));

// ==========================================================================
// 5. Credit the source
// ==========================================================================

/**
 * CC-BY asks for attribution, and a credit nobody can find is not a credit. It
 * is written next to the artwork rather than into a README nobody opens, and it
 * lists the files so an operator can see exactly what came from where.
 */
const credit = async () => {
  const lines = [
    '# Third-party assets',
    '',
    'Stickers are not all drawn by this project. This file records where the',
    'downloaded ones came from and under which terms.',
    '',
    `## ${SET.name} (stickers/twemoji-*.svg)`,
    '',
    `- Source: ${SET.home} (release ${SET.version})`,
    `- Licence: ${SET.license} - ${SET.licenseUrl}`,
    `- Copyright: ${SET.holder}`,
    '- Retrieved by: `node scripts/fetch_stickers.mjs`',
    '',
    `${written.length} files. The names and filename slugs come from the Unicode`,
    `CLDR dataset via [\`unicode-emoji-json\`](${NAMES.home}) (${NAMES.license});`,
    'no artwork is taken from that project, only the labels.',
    '',
    '| File | Sticker |',
    '| --- | --- |',
    ...written
      .slice()
      .sort((a, b) => a.file.localeCompare(b.file))
      .map(item => `| \`assets/stickers/${item.file}\` | ${item.name} |`),
    '',
    'The artwork in this repository that is *not* listed above is original work',
    'generated by `scripts/generate_sticker_collection.py`.',
    ''
  ];
  if (!dryRun) await writeFile(ATTRIBUTION_FILE, lines.join('\n'), 'utf8');
};

await credit();

// ==========================================================================
// 6. Report
// ==========================================================================

console.log(
  [
    `${wanted.length} sticker${wanted.length === 1 ? '' : 's'} in the manifest across ` +
      `${Object.keys(MANIFEST).length} categories`,
    `${written.length} present (${written.filter(item => item.unchanged).length} already on disk)`,
    `${addedCount} catalogue ${addedCount === 1 ? 'entry' : 'entries'} added` +
      (movedCount ? `, ${movedCount} moved to another category` : ''),
    dropped.length ? `${dropped.length} no longer in the manifest, removed` : 'nothing to prune',
    failed.length ? `${failed.length} failed to download` : 'no download failures'
  ].join('\n')
);
for (const item of failed) console.warn(`  ${item.code} ${item.name ?? item.slug}: ${item.reason}`);
if (failed.length) process.exitCode = 1;





