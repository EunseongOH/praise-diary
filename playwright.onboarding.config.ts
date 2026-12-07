import { defineConfig } from '@playwright/test';

// Uses the already-built AIT sandbox dist/ after npm run bundle:ait:review.
// Never switches a production or Firebase project on.
export default defineConfig({
  testDir: './tests/onboarding', workers: 1, reporter: 'line',
  timeout: 60_000,
  use: { browserName: 'chromium', baseURL: 'http://127.0.0.1:4178', contextOptions: { reducedMotion: 'reduce' } }, // use.reducedMotion is not a Playwright option
  webServer: {
    // The files unpacked from the .ait bundle itself (npm run bundle:ait:review), never dist/: test:e2e rebuilds dist/
    // for the web, so serving dist/ here made the result depend on which command ran last.
    command: 'npm run preview -- --outDir dist-ait-unpacked --port 4178 --strictPort',
    url: 'http://127.0.0.1:4178',
    reuseExistingServer: false, timeout: 30_000,
  },
});
