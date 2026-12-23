// Build + preview for tests/e2e/january-*.spec.ts: the user-facing flow with the monthly artwork engines ON (December
// snowflake, January sheep), device-local onboarding ON, no demo date (each test sets the clock) and no review hooks.
//   node scripts/artwork-e2e.mjs   → builds dist-e2e-artwork/ and serves it at http://127.0.0.1:4177
import { spawnSync, spawn } from 'node:child_process';
const env = { ...process.env, VITE_SNOWFLAKE_ARTWORK: '1', VITE_ENTRY_ONBOARDING: '1', VITE_SNOWFLAKE_COMPLETION_REPLAY: '', VITE_DEMO_DATE: '' };
const shell = process.platform === 'win32';
const built = spawnSync('npx', ['vite', 'build', '--outDir', 'dist-e2e-artwork', '--emptyOutDir'], { env, stdio: 'inherit', shell });
if (built.status) process.exit(built.status);
const child = spawn('npx', ['vite', 'preview', '--outDir', 'dist-e2e-artwork', '--host', '127.0.0.1', '--port', '4177', '--strictPort'], { env, stdio: 'inherit', shell });
child.on('exit', code => process.exit(code ?? 0));
