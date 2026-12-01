import { defineConfig } from '@playwright/test';
// Real app screens + real draft API + local emulators. Run with: npm run test:draft-sync
export default defineConfig({
  testDir: './tests/draft-sync', workers: 1, reporter: 'list', timeout: 90_000,
  use: { browserName: 'chromium', baseURL: 'http://127.0.0.1:4177', reducedMotion: 'reduce' },
  // Never reuse a running server: it could be an older build.
  webServer: { command: 'node scripts/draft-sync-emulator.mjs', url: 'http://127.0.0.1:4177', reuseExistingServer: false, timeout: 180_000 },
});
