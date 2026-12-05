// Builds the real-backend app (private live test) with PLACEHOLDER addresses into dist-real-check/ and serves it, for the fail-closed
// browser test only. The URLs below do not exist; the test blocks every outside request anyway. Never upload this build.
import { spawnSync } from 'node:child_process';
const env = { ...process.env, VITE_BACKEND: 'firebase', VITE_FIREBASE_API_KEY: 'placeholder-public-key',
  VITE_FIREBASE_PROJECT_ID: 'dajeongrok-a5f49', VITE_LIVE_TEST: '1', VITE_FIREBASE_APP_ID: '1:0:web:placeholder',
  VITE_AUTH_EXCHANGE_URL: 'https://auth.placeholder.invalid/tossAuth', VITE_DIARY_API_URL: 'https://api.placeholder.invalid/diaryApi' };
for (const args of [['vite', 'build', '--outDir', 'dist-real-check'],
  ['vite', 'preview', '--outDir', 'dist-real-check', '--host', '127.0.0.1', '--port', '4179', '--strictPort']]) {
  const { status } = spawnSync('npx', args, { env, stdio: 'inherit', shell: process.platform === 'win32' });
  if (status) process.exit(status);
}
