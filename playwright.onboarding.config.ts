import { defineConfig } from '@playwright/test';

// Uses the already-built AIT sandbox dist/ after npm run bundle:ait:review.
// Never switches a production or Firebase project on.
export default defineConfig({
  testDir: './tests/onboarding', workers: 1, reporter: 'line',
  timeout: 60_000,
  use: { browserName: 'chromium', baseURL: 'http://127.0.0.1:4178', contextOptions: { reducedMotion: 'reduce' } }, // use.reducedMotion is not a Playwright option
  webServer: {
    command: 'npm run preview -- --port 4178 --strictPort',
    url: 'http://127.0.0.1:4178',
    reuseExistingServer: false, timeout: 30_000,
  },
});
