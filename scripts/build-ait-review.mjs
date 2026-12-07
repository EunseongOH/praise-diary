import { spawnSync, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import path from 'node:path';

/** QR sandbox ONLY (default): diaries stay in sessionStorage.
 * `live-test`: the private QR test against the real server (dajeongrok-a5f49), for fake diaries only. Its public web
 * config comes from .env.firebase.local (Vite mode "firebase") and is never printed; it needs a clean, committed tree.
 * Both Vite and ait build inherit the env; no server secret is compiled (check:secrets scans the unpacked bundle).
 * The production release command is deliberately blocked by audit:ait:strict.
 */
const live = process.argv[2] === 'live-test';
const API = 'https://asia-northeast3-dajeongrok-a5f49.cloudfunctions.net';
const env = {
  ...process.env,
  VITE_AIT_REVIEW_BUILD: live ? '' : '1',
  VITE_AIT_NATIVE_NAV: '1',
  VITE_SNOWFLAKE_ARTWORK: '1',
  VITE_GLASS_3D: '1', // B pile + contact shading, SVG fallback on unsupported devices
  // Do not allow test URLs or fake diary entries from a caller's local env.
  VITE_DEMO_DATE: '',
  VITE_SNOWFLAKE_COMPLETION_REPLAY: '',
  VITE_DRAFT_SYNC_EMULATOR: '',
  ...(live ? { VITE_LIVE_TEST: '1', VITE_AUTH_EXCHANGE_URL: `${API}/tossAuth`, VITE_DIARY_API_URL: `${API}/diaryApi` } : {}),
};
function run(command, args) {
  const result=spawnSync(command,args,{
    stdio:'inherit',env,
    shell:process.platform==='win32',
  });
  if (result.error || result.status!==0) {
    throw Error('AIT review build failed: '+command+' '+args.join(' '));
  }
}
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const version = name => JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8')).version;

if (live && git('status', '--porcelain', '--untracked-files=no') !== '') throw Error('live-test: commit first, so the bundle can be traced.');
run(process.platform==='win32'?'npm.cmd':'npm',['run','build',...(live?['--','--mode','firebase']:[])]);
// Inside the bundle, so a bundle on a phone can be traced to the exact commit. Public data only.
const info = {
  app: 'dajeongrok', version: JSON.parse(readFileSync('package.json', 'utf8')).version, sandboxOnly: !live, liveTest: live,
  commit: git('rev-parse', 'HEAD'), dirty: git('status', '--porcelain', '--untracked-files=no') !== '',
  node: process.version, webFramework: version('@apps-in-toss/web-framework'),
};
writeFileSync('dist/ait-build.json', JSON.stringify(info, null, 2) + '\n');
env.NODE_OPTIONS = `${process.env.NODE_OPTIONS ?? ''} --require ${path.resolve('scripts/ait-posix-paths.cjs')}`.trim();
run(process.platform==='win32'?'npx.cmd':'npx',['--no-install','ait','build']);
const roots=['.','build','dist'];
const bundles=roots.filter(existsSync).flatMap(dir=>
  readdirSync(dir,{withFileTypes:true}).filter(e=>e.isFile()&&e.name.endsWith('.ait'))
    .map(e=>path.join(dir,e.name)));
if(bundles.length!==1) throw Error(`Expected one .ait bundle, found ${bundles.length}; inspect SDK build output before uploading.`);

// Check what is really inside: every file must be exactly the build above, nothing else. The files are also unpacked
// into dist-ait-unpacked/, so that `npm run check:secrets` scans the bundle's contents as well.
const { AITReader } = await import('@apps-in-toss/ait-format');
const { findSecrets } = await import('./check-secrets.mjs');
const bytes = readFileSync(bundles[0]), reader = AITReader.fromBuffer(bytes);
const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const built = walk('dist').map(file => path.relative('dist', file).split(path.sep).join('/')).sort();
const entries = reader.listEntries().filter(name => !/[\\/]$/.test(name)).sort();
// The SDK uses the build machine's path separator: a bundle built on Windows has names like "sources/assets\\a.js".
const backslashPaths = entries.filter(name => name.includes('\\')).length;
const META = ['bundle.json', 'project-package.json'];
const unpacked = 'dist-ait-unpacked';
rmSync(unpacked, { recursive: true, force: true });
const different = [], found = [], files = [];
for (const name of entries) {
  const data = Buffer.from(await reader.readEntry(name));
  // SDK metadata (deployment id, config, package.json): not app code, so only the general secret rules apply.
  if (META.includes(name)) { found.push(...findSecrets(`ait-meta/${name}`, data.toString('utf8'))); continue; }
  const file = name.replaceAll('\\', '/').replace(/^sources\//, '');
  if (!name.startsWith('sources/') || file.split('/').includes('..')) { different.push(name); continue; }
  files.push(file);
  mkdirSync(path.dirname(path.join(unpacked, file)), { recursive: true });
  writeFileSync(path.join(unpacked, file), data);
  if (!existsSync(path.join('dist', file)) || !data.equals(readFileSync(path.join('dist', file)))) different.push(name);
}
const missing = built.filter(file => !files.includes(file));
if (different.length || missing.length) throw Error(`The bundle differs from dist/: ${[...different, ...missing].join(', ')}`);
if (found.length) throw Error(`Possible secrets in the bundle metadata: ${found.join(', ')}`);
const inside = JSON.parse(readFileSync(path.join(unpacked, 'ait-build.json'), 'utf8'));
if (inside.commit !== info.commit) throw Error('The bundle does not contain this commit.');
if (reader.appName !== 'dajeongrok') throw Error(`Unexpected app name: ${reader.appName}`);

console.log(live ? 'AIT private live-test bundle (real server, fake diaries only) created:' : 'AIT sandbox-only bundle created:', bundles[0]);
console.log(JSON.stringify({
  file: bundles[0], bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'),
  appName: reader.appName, deploymentId: reader.deploymentId, formatVersion: reader.formatVersion,
  permissions: reader.permissions, appFiles: files.length, sameAsDist: true, backslashPaths, ...info,
}, null, 2));
if (backslashPaths) throw Error('The bundle has "\\" in file names: the path fix (scripts/ait-posix-paths.cjs) did not apply.');
if (info.dirty) console.log('WARNING: built from uncommitted changes. This bundle cannot be traced to a commit; do not upload it.');
console.log('DO NOT submit this bundle for production review until server storage/privacy QA pass.');
