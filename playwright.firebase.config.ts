import { defineConfig } from '@playwright/test';
// Node-only tests against the local Firebase emulators: no browser and no web server. Run with: npm run test:firebase
export default defineConfig({ testDir: './tests/firebase', workers: 1, reporter: 'list', timeout: 60_000 });
