// The real app screens connected to LOCAL emulators, for npm run test:draft-sync only. Never deploy dist-draft-sync.
//   node scripts/draft-sync-emulator.mjs   -> builds dist-draft-sync/ and serves it on http://127.0.0.1:4177
import { spawnSync } from 'node:child_process';
const env = { ...process.env, VITE_DRAFT_SYNC_EMULATOR: '1', VITE_SNOWFLAKE_ARTWORK: '1' };
for (const args of [['vite', 'build', '--outDir', 'dist-draft-sync'],
  ['vite', 'preview', '--outDir', 'dist-draft-sync', '--host', '127.0.0.1', '--port', '4177', '--strictPort']]) {
  const { status } = spawnSync('npx', args, { env, stdio: 'inherit', shell: process.platform === 'win32' });
  if (status) process.exit(status);
}
