import { defineConfig } from '@playwright/test';

/** Whole-journey review build (npm run build:journey), always rebuilt: never a stale or release dist/.
 * Default GPU = SwiftShader, as on CI. JOURNEY_GPU=1 uses the machine's GPU (D3D11 on Windows) for real-speed motion. */
const gpu = process.env.JOURNEY_GPU === '1'
  ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']
  : ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
export default defineConfig({
  testDir: './tests/journey',
  workers: 1,
  retries: 0,
  reporter: 'line',
  timeout: 120_000,
  use: {
    browserName: 'chromium',
    baseURL: 'http://127.0.0.1:4191',
    viewport: { width: 390, height: 844 },
    launchOptions: { args: gpu },
  },
  webServer: {
    command: 'node scripts/dev-journey.mjs build && npx vite preview --outDir dist-journey --port 4191 --strictPort',
    url: 'http://127.0.0.1:4191',
    reuseExistingServer: false,
    timeout: 240_000,
  },
});
