/**
 * Test isolation guard.
 *
 * The server tests import the real `config`/`db` modules, which resolve
 * DATA_DIR at import time. Without this file every `npm test` run reads and
 * writes the operator's live `./data` directory: it creates test sessions,
 * flips `printEnabled` in the real settings table and leaves dummy files
 * behind. Every worker therefore gets a throwaway DATA_DIR of its own before
 * any test module is imported, and removes it when the worker exits.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const testDataDir = mkdtempSync(join(tmpdir(), 'photo-booth-test-'));
process.env.DATA_DIR = testDataDir;
process.env.NODE_ENV = 'test';
// dotenv does not override variables that are already set, so this wins over
// DATA_DIR=./data in the developer's .env.

process.on('exit', () => {
  try {
    rmSync(testDataDir, { recursive: true, force: true });
  } catch {
    // Best effort: a locked file on Windows must not fail the run.
  }
});
