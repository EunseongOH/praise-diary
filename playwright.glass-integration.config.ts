import { defineConfig } from '@playwright/test';

/** Always builds fresh: previous lab rounds showed why reusing a stale server is unsafe. */
export default defineConfig({
  testDir: './tests/glass-integration',
  workers: 1,
  retries: 0,
  reporter: 'line',
  timeout: 45000,
  use: {
    browserName: 'chromium',
    baseURL: 'http://127.0.0.1:4181',
    reducedMotion: 'no-preference',
    trace: 'retain-on-failure', // a rare CI-only failure (2026-12-09, reduced motion mid-draw) needs its trace
    screenshot: 'only-on-failure',
    viewport: { width: 390, height: 844 },
    launchOptions: { args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: 'VITE_GLASS_3D=1 VITE_SNOWFLAKE_ARTWORK=1 VITE_FULL_FLOW_DEMO=1 npx vite build --outDir dist-glass-integration --emptyOutDir && npx vite preview --outDir dist-glass-integration --port 4181 --strictPort',
    url: 'http://127.0.0.1:4181',
    reuseExistingServer: false,
    timeout: 180000,
  },
});
