// Whole-journey review: splash → home → write → snowflake → 3D jar → collection → settings, with isolated FAKE
// scenarios (src/data/journeyReview.ts). `build` writes dist-journey/ for a static preview. No server, no real diaries.
import { spawn } from 'node:child_process';
export const JOURNEY_ENV = { VITE_JOURNEY_REVIEW: '1', VITE_ENTRY_ONBOARDING: '1', VITE_GLASS_3D: '1', VITE_SNOWFLAKE_ARTWORK: '1',
  VITE_SNOWFLAKE_COMPLETION_REPLAY: '0', VITE_FULL_FLOW_DEMO: '', VITE_BACKEND: '', VITE_DRAFT_SYNC_EMULATOR: '', VITE_DEMO_DATE: '' };
const env = { ...process.env, ...JOURNEY_ENV };
const vite = './node_modules/vite/bin/vite.js';
const build = process.argv[2] === 'build';
const port = (build ? process.argv[3] : process.argv[2]) ?? '5191';
const args = build ? [vite, 'build', '--outDir', 'dist-journey', '--emptyOutDir'] : [vite, '--host', '127.0.0.1', '--port', port, '--strictPort'];
if (!build) console.log(`다정록 전체 여정 검수: http://127.0.0.1:${port}/ (첫 방문)  ·  시나리오 목록: http://127.0.0.1:${port}/journey.html`);
const child = spawn(process.execPath, args, { env, stdio: 'inherit' });
child.on('exit', code => { process.exitCode = code ?? 1; });
