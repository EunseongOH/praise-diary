import { defineConfig } from '@playwright/test';
// January artwork engine lab (dev/review only). @review = captures + performance (npm run review:january-lab), excluded otherwise.
// channel 'chromium' = the full browser in new headless mode, which uses the real GPU when the machine has one.
export default defineConfig({
  testDir: './tests/january-lab', outputDir: './artifacts/january-lab/test-results', testMatch: /\.spec\.ts$/, workers: 1, reporter: 'line', timeout: 180000,
  use: { browserName: 'chromium', channel: 'chromium', baseURL: 'http://127.0.0.1:4194', viewport: { width: 1280, height: 1000 }, launchOptions: { args: process.env.SOFTWARE_GPU ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--ignore-gpu-blocklist', '--enable-gpu'] } },
  ...(process.argv.some(a => a.includes('@review')) ? {} : { grepInvert: /@review/ }),
  webServer: { command: 'npx vite build -c vite.january-lab.config.ts && npx vite preview -c vite.january-lab.config.ts --port 4194 --strictPort --host 127.0.0.1', url: 'http://127.0.0.1:4194/january-lab.html', reuseExistingServer: false, timeout: 180000 },
});
