import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from './config.js';
import { db } from './db.js';
import { now } from './util.js';

/**
 * Admin-authored overlay frames.
 *
 * The artwork is a transparent-PNG strip (chroma-keyed in the admin's browser);
 * it lives on disk under DATA_DIR/frames/<id>.png. This module owns the
 * definition row: the normalized photo-cell geometry (so the booth renders
 * straight into the frame's windows instead of the base layout) plus the
 * operator-facing metadata. Guests pick from enabled frames; the admin sees
 * everything, including disabled ones.
 */

export interface FrameCell { x: number; y: number; width: number; height: number }

export interface FrameDef {
  id: string;
  name: string;
  cells: FrameCell[];
  enabled: boolean;
  sort: number;
  createdAt: string;
  updatedAt: string;
}

interface FrameRow {
  id: string;
  name: string;
  cells: string;
  enabled: number;
  sort: number;
  created_at: string;
  updated_at: string;
}

const framesDir = () => {
  const dir = join(config.dataDir, 'frames');
  mkdirSync(dir, { recursive: true });
  return dir;
};
export const frameFilePath = (id: string) => join(framesDir(), `${id}.png`);

const parseCells = (raw: string): FrameCell[] => {
  const parsed = JSON.parse(raw) as unknown;
  if (!Array.isArray(parsed)) throw new Error('Stored frame cells are corrupt');
  return parsed as FrameCell[];
};

const toDef = (row: FrameRow): FrameDef => ({
  id: row.id,
  name: row.name,
  cells: parseCells(row.cells),
  enabled: row.enabled === 1,
  sort: row.sort,
  createdAt: row.created_at,
  updatedAt: row.updated_at
});

export const listFrames = (): FrameDef[] =>
  (db.prepare('SELECT * FROM frame_defs ORDER BY sort ASC, created_at ASC').all() as FrameRow[]).map(toDef);

export const listEnabledFrames = (): FrameDef[] =>
  (db.prepare('SELECT * FROM frame_defs WHERE enabled = 1 ORDER BY sort ASC, created_at ASC').all() as FrameRow[]).map(toDef);

export const getFrame = (id: string): FrameDef | null => {
  const row = db.prepare('SELECT * FROM frame_defs WHERE id = ?').get(id) as FrameRow | undefined;
  return row ? toDef(row) : null;
};

export const createFrame = (input: { name: string; cells: FrameCell[]; imagePng: Buffer }): FrameDef => {
  const id = randomUUID();
  const stamp = now();
  const path = frameFilePath(id);
  writeFileSync(path, input.imagePng);
  db.prepare('INSERT INTO frame_defs (id, name, cells, enabled, sort, created_at, updated_at) VALUES (?, ?, ?, 1, 0, ?, ?)')
    .run(id, input.name, JSON.stringify(input.cells), stamp, stamp);
  return getFrame(id)!;
};

export interface FramePatch {
  name?: string;
  cells?: FrameCell[];
  enabled?: boolean;
  sort?: number;
}

export const updateFrame = (id: string, patch: FramePatch): FrameDef | null => {
  const existing = getFrame(id);
  if (!existing) return null;
  const stamp = now();
  const next = {
    name: patch.name ?? existing.name,
    cells: patch.cells ?? existing.cells,
    enabled: patch.enabled ?? existing.enabled,
    sort: patch.sort ?? existing.sort
  };
  db.prepare('UPDATE frame_defs SET name = ?, cells = ?, enabled = ?, sort = ?, updated_at = ? WHERE id = ?')
    .run(next.name, JSON.stringify(next.cells), next.enabled ? 1 : 0, next.sort, stamp, id);
  return getFrame(id);
};

export const deleteFrame = (id: string): boolean => {
  const existing = getFrame(id);
  if (!existing) return false;
  db.prepare('DELETE FROM frame_defs WHERE id = ?').run(id);
  try { unlinkSync(frameFilePath(id)); } catch { /* already gone */ }
  return true;
};

export const frameExistsOnDisk = (id: string) => existsSync(frameFilePath(id));
export const readFramePng = (id: string) => readFileSync(frameFilePath(id));
