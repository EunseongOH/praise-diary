import { defineConfig } from '@playwright/test';
// The real Toss + Firebase build OUTSIDE the Toss app, with placeholder public config: sign-in must fail closed.
// No request may leave the machine (the test blocks and records them). Run with: npm run test:real:failclosed
export default defineConfig({
  testDir: './tests/real-backend', workers: 1, reporter: 'list', timeout: 60_000,
  use: { browserName: 'chromium', baseURL: 'http://127.0.0.1:4179' },
  webServer: { command: 'node scripts/real-build-preview.mjs', url: 'http://127.0.0.1:4179', reuseExistingServer: false, timeout: 180_000 },
});
