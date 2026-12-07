import { defineConfig } from '@playwright/test';
// Node-only tests against the local Firebase emulators: no browser and no web server. Run with: npm run test:firebase
// @perf tests (thousands of diaries, minutes) run only with: npm run test:search:perf
const perf = process.argv.includes('@perf');
export default defineConfig({ testDir: './tests/firebase', workers: 1, reporter: 'list', timeout: 60_000, ...(perf ? {} : { grepInvert: /@perf/ }) });
