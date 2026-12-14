import { defineConfig } from 'vitest/config';

// Tests that run the whole API need a database. They are switched off until a test
// database (a separate Neon branch) is set up — user decision 14 Dec 2026.
// The file-reading, date and DOK55 regression tests still run.
export default defineConfig({
  test: {
    exclude: ['**/node_modules/**', 'test/api.test.js', 'test/employees.test.js', 'test/equipment-and-text.test.js', 'test/report.test.js'],
  },
});
