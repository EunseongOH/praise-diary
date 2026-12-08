// The REAL app in its journey review mode (src/data/journeyReview.ts): no backend, FAKE data in sessionStorage only.
// The only difference from `npm run dev:journey` is a fixed demo date, so captures do not depend on today's date.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DEMO_DATE } from '../fixtures/diaries.mjs';

// Same values as scripts/dev-journey.mjs (importing it would start its own server). Release builds set none of these.
const JOURNEY_ENV = { VITE_JOURNEY_REVIEW: '1', VITE_ENTRY_ONBOARDING: '1', VITE_GLASS_3D: '1', VITE_SNOWFLAKE_ARTWORK: '1',
  VITE_SNOWFLAKE_COMPLETION_REPLAY: '0', VITE_FULL_FLOW_DEMO: '', VITE_BACKEND: '', VITE_DRAFT_SYNC_EMULATOR: '' };

export const APP_PORT = Number(process.env.STORE_APP_PORT ?? 5291);
const root = fileURLToPath(new URL('../../../', import.meta.url));

export function startAppServer(port = APP_PORT) {
  const env = { ...process.env, ...JOURNEY_ENV, VITE_DEMO_DATE: DEMO_DATE };
  const child = spawn(process.execPath, ['./node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: root, env, stdio: ['ignore', 'pipe', 'inherit'] });
  child.stdout.resume();
  return { url: waitForServer(`http://127.0.0.1:${port}`, child), stop: () => child.kill() };
}

export async function waitForServer(url, child) {
  let exited = false;
  child?.on('exit', () => { exited = true; });
  for (let i = 0; i < 300 && !exited; i++) {
    try { if ((await fetch(url)).ok) return url; } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error('server did not start: ' + url);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const s = startAppServer();
  s.url.then(u => console.log('다정록 (스크린샷용 가상 기록):', u + '/?journey=return'));
}
