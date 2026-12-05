import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['./vitest.setup.ts'],
    // Test workers must never share one SQLite file: createSession() in two
    // files at once is legal, but isolated directories keep every assertion
    // about global state (stats baselines, counters) deterministic.
    pool: 'forks'
  }
});
