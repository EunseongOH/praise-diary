// Windows-safe, single command for testing real 3D jar + December snowflake.
// The release flags, database and normal diary storage are untouched.
import { spawn } from 'node:child_process';
const env = { ...process.env, VITE_GLASS_3D: '1', VITE_SNOWFLAKE_ARTWORK: '1',
  VITE_SNOWFLAKE_COMPLETION_REPLAY: '0', VITE_FULL_FLOW_DEMO: '1' };
const port = process.argv[2] ?? '5181';
console.log('다정록 전체 UX 검수: http://127.0.0.1:' + port + '/');
console.log('가상 기록 10건(별도 저장): http://127.0.0.1:' + port + '/?fullFlowDemo=1');
const child = spawn(process.execPath,
  ['./node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', port, '--strictPort'],
  { env, stdio: 'inherit' });
child.on('exit', code => { process.exitCode = code ?? 1; });
