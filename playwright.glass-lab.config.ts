import { defineConfig } from '@playwright/test';
// Glass-jar design lab (dev/review only). @review = captures + performance (npm run review:glass-lab), excluded otherwise.
export default defineConfig({
  testDir: './tests/glass-lab', testMatch: /\.spec\.ts$/, workers: 1, reporter: 'line', timeout: 180000,
  use: { browserName: 'chromium', baseURL: 'http://127.0.0.1:4181', launchOptions: { args: ['--ignore-gpu-blocklist', '--enable-gpu'] } },
  ...(process.argv.some(a => a.includes('@review')) ? {} : { grepInvert: /@review/ }),
  // Always a fresh build: a reused preview serves a stale dist-glass-lab and tests pass against old code.
  webServer: { command: 'npx vite build -c vite.glass-lab.config.ts && npx vite preview -c vite.glass-lab.config.ts --port 4181 --strictPort --host 127.0.0.1', url: 'http://127.0.0.1:4181/glass-lab.html', reuseExistingServer: false, timeout: 180000 },
});
