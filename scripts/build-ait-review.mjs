import { spawnSync, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { resolveBehaviorAnalytics, resolveReminderFeature } from './resolve-behavior-analytics.mjs';

/** Seven build modes, each with an explicit purpose:
 * sandbox (default): local-only QA fixtures, sessionStorage, never submit.
 * january-qa: the sandbox with the app clock in January 2027 and fictional diaries, for a phone in the Toss app. Never submit.
 * february-qa: the sandbox with the app clock in February 2027 and fictional diaries, for a phone in the Toss app. Never submit.
 * live-test: real Firebase with testing label, fake diaries only, never submit.
 * reminder-qa: PRIVATE real-account device QA with approved reminder consent and UI ON; sending still OFF.
 * candidate: PRODUCTION-EQUIVALENT code/URLs/Firebase without test UI, but marked
 *   releaseCandidate=true / release=false / doNotSubmit=true until full release gates pass.
 * release: official submission artifact, available ONLY after audit:ait:strict passes.
 *
 * Candidate and release must use clean origin/main with successful CI and the same
 * production backend/legal env. Private candidate analytics remain OFF. Public Firebase settings come from .env.firebase.local,
 * but secret material must never be compiled (the unpacked AIT is scanned).
 * The candidate build exists specifically to permit real-device QA before
 * launch attestations. It cannot mark any strict launch blocker as resolved.
 */
const mode = process.argv[2] ?? 'sandbox';
if (!['sandbox', 'january-qa', 'february-qa', 'live-test', 'reminder-qa', 'candidate', 'release'].includes(mode)) throw Error(`Unknown mode: ${mode}`);
/** the month a phone review bundle opens, in the sandbox only */
const januaryQA = mode === 'january-qa', februaryQA = mode === 'february-qa';
const live = mode === 'live-test', reminderQA = mode === 'reminder-qa';
const candidate = mode === 'candidate' || reminderQA, release = mode === 'release';
const productionSettings = candidate || release;
const real = live || productionSettings;
const PROJECT = 'dajeongrok-a5f49';
const API = `https://asia-northeast3-${PROJECT}.cloudfunctions.net`;
// Release URLs come from the publicly verified, versioned legal manifest.
// A developer's local .env must not silently replace them.
const registration = JSON.parse(readFileSync('docs/launch/app-registration.draft.json', 'utf8'));
const rollout = JSON.parse(readFileSync('docs/launch/update-rollout-2026-12-12.json', 'utf8'));
const behaviorAnalytics = resolveBehaviorAnalytics(mode, rollout, registration);
const reminderFeature = resolveReminderFeature(mode, rollout, registration) === '1';
const termsUrl = registration.publisher.termsUrl ?? '';
const privacyUrl = registration.publisher.privacyPolicyUrl ?? '';
if (productionSettings && !registration.releaseEvidence.privacyTermsPublished)
  throw Error(`${mode}: terms and privacy pages are not confirmed public`);
const env = {
  ...process.env,
  VITE_AIT_REVIEW_BUILD: real ? '' : '1',
  VITE_AIT_NATIVE_NAV: '1',
  VITE_SNOWFLAKE_ARTWORK: '1',
  VITE_GLASS_3D: '1', // B pile + contact shading, SVG fallback on unsupported devices
  // Do not allow test URLs or fake diary entries from a caller's local env.
  VITE_DEMO_DATE: '',
  VITE_SNOWFLAKE_COMPLETION_REPLAY: '',
  VITE_DRAFT_SYNC_EMULATOR: '',
  VITE_JOURNEY_REVIEW: januaryQA || februaryQA ? '1' : '',
  VITE_JOURNEY_DEFAULT: januaryQA ? 'january' : februaryQA ? 'february' : '',
  ...(januaryQA || februaryQA ? { VITE_BACKEND: '' } : {}),
  VITE_FULL_FLOW_DEMO: '',
  // Only the explicitly approved release may collect; never inherit the caller's shell or .env.
  // Private QA builds remain OFF even when the public rollout is approved.
  VITE_BEHAVIOR_ANALYTICS: behaviorAnalytics,
  // Deliberately fail-closed for all distributable bundles. A separate reviewed rollout enables these.
  VITE_REMINDER_FEATURE_ENABLED: reminderFeature ? '1' : '',
  VITE_REMINDER_UI_PREVIEW: '',
  VITE_REMINDER_SENDING_ENABLED: '',
  VITE_REMINDER_API_URL: reminderFeature ? `${API}/reminderApi` : '',
  VITE_REMINDER_TEMPLATE_CODE: reminderFeature ? 'dajeongrok-diary-reminder' : '',
  ...(real ? { VITE_LIVE_TEST: live ? '1' : '', VITE_AUTH_EXCHANGE_URL: `${API}/tossAuth`, VITE_DIARY_API_URL: `${API}/diaryApi` } : {}),
  ...(productionSettings ? { VITE_TERMS_URL: termsUrl, VITE_PRIVACY_URL: privacyUrl } : {}),
};
const httpsUrl = value => /^https:\/\/[^\s/]+(\/\S*)?$/.test(value ?? '');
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

if (real && git('status', '--porcelain', '--untracked-files=no') !== '') throw Error(`${mode}: commit first, so the bundle can be traced.`);
if (productionSettings) {
  git('fetch', '--quiet', 'origin', 'main');
  const head = git('rev-parse', 'HEAD');
  if (head !== git('rev-parse', 'origin/main')) throw Error(`${mode}: build only the commit at origin/main.`);
  const runs = JSON.parse(execFileSync('gh', ['run', 'list', '--commit', head, '--json', 'conclusion,status'], { encoding: 'utf8' }));
  if (!runs.length || runs.some(r => r.status !== 'completed' || r.conclusion !== 'success')) throw Error(`${mode}: CI has not passed for ${head}.`);
}
if (real) {
  // What Vite will see in mode "firebase": .env.firebase.local, then this process's env on top. Values are never printed.
  const { loadEnv } = await import('vite');
  const own = Object.fromEntries(Object.entries(env).filter(([key]) => key.startsWith('VITE_')));
  const resolved = { ...loadEnv('firebase', process.cwd(), 'VITE_'), ...own };
  const wrong = [
    resolved.VITE_BACKEND !== 'firebase' && 'VITE_BACKEND',
    resolved.VITE_FIREBASE_PROJECT_ID !== PROJECT && 'VITE_FIREBASE_PROJECT_ID',
    !resolved.VITE_FIREBASE_API_KEY?.trim() && 'VITE_FIREBASE_API_KEY',
    !resolved.VITE_FIREBASE_APP_ID?.trim() && 'VITE_FIREBASE_APP_ID',
    ...['VITE_AUTH_EXCHANGE_URL', 'VITE_DIARY_API_URL', ...(productionSettings ? ['VITE_TERMS_URL', 'VITE_PRIVACY_URL'] : [])]
      .filter(key => !httpsUrl(resolved[key])),
  ].filter(Boolean);
  if (wrong.length) throw Error(`${mode}: missing or wrong public config (.env.firebase.local): ${wrong.join(', ')}`);
}
run(process.platform==='win32'?'npm.cmd':'npm',['run','build',...(real?['--','--mode','firebase']:[])]);
// Inside the bundle, so a bundle on a phone can be traced to the exact commit. Public data only.
const info = {
  app: 'dajeongrok', reminderQA, reminderFeature, behaviorAnalytics: behaviorAnalytics === '1', version: JSON.parse(readFileSync('package.json', 'utf8')).version,
  sandboxOnly: !real, januaryQA, februaryQA, liveTest: live, releaseCandidate: candidate, release, doNotSubmit: !release,
  commit: git('rev-parse', 'HEAD'), dirty: git('status', '--porcelain', '--untracked-files=no') !== '',
  node: process.version, webFramework: version('@apps-in-toss/web-framework'),
};
writeFileSync('dist/ait-build.json', JSON.stringify(info, null, 2) + '\n');
const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
if (real) {
  // What was really built: the real backend, this project and these endpoints only, never a local or demo server.
  const js = walk('dist').filter(file => file.endsWith('.js')).map(file => readFileSync(file, 'utf8')).join('\n');
  const wrong = [
    !walk('dist').some(file => /realBackend-[^/\\]+\.js$/.test(file)) && 'no real backend chunk',
    !js.includes(`VITE_FIREBASE_PROJECT_ID:"${PROJECT}"`) && 'project id',
    !js.includes(`"${API}/tossAuth"`) && 'auth exchange URL',
    !js.includes(`"${API}/diaryApi"`) && 'diary API URL',
    /localhost|127\.0\.0\.1|demo-dajeongrok/.test(js) && 'local or demo server address',
    js.includes('VITE_LIVE_TEST:"1"') !== live && (live ? 'live-test flag missing' : 'live-test flag in a release'),
    productionSettings && !js.includes(`VITE_TERMS_URL:"${termsUrl}"`) && 'published terms URL mismatch',
    productionSettings && !js.includes(`VITE_PRIVACY_URL:"${privacyUrl}"`) && 'published privacy URL mismatch',
    // QA, review and research switches must be compiled out of a real build (fake data, review panels, URL knobs).
    ...['__DAJEONGROK_REVIEW__', 'campaign-operator-qa', '검수용', 'emulatorUser', 'snowflakeDays', 'get("opt")', "get('opt')"]
      .filter(marker => js.includes(marker)).map(marker => `review/QA code (${marker})`),
    /VITE_DEMO_DATE:"[^"]/.test(js) && 'demo date',
    // Neither private live-test nor release builds should display the old
    // tester-only strip above the app. Build provenance remains in ait-build.json.
    (js.includes('비공개 테스트 · 가상의 일기만 입력해 주세요') ||
      js.includes('live-test-badge')) && 'obsolete live-test UI banner',
  ].filter(Boolean);
  if (wrong.length) throw Error(`${mode}: the built app is not the real build: ${wrong.join(', ')}`);
}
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

console.log({ sandbox: 'AIT sandbox-only bundle created:', 'january-qa': 'AIT sandbox-only JANUARY 2027 review bundle (fictional diaries) created:', 'february-qa': 'AIT sandbox-only FEBRUARY 2027 review bundle (fictional diaries) created:', 'live-test': 'AIT private live-test bundle (real server, fake diaries only) created:',
  candidate: 'AIT PRODUCTION-EQUIVALENT RELEASE CANDIDATE (NOT APPROVED FOR SUBMISSION):',
  'reminder-qa': 'AIT PRIVATE REMINDER QA — TESTER DEVICE ONLY (NOT FOR PRODUCTION):',
  release: 'AIT production bundle created:' }[mode], bundles[0]);
console.log(JSON.stringify({
  file: bundles[0], bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'),
  appName: reader.appName, deploymentId: reader.deploymentId, formatVersion: reader.formatVersion,
  permissions: reader.permissions, appFiles: files.length, sameAsDist: true, backslashPaths, ...info,
}, null, 2));
if (backslashPaths) throw Error('The bundle has "\\" in file names: the path fix (scripts/ait-posix-paths.cjs) did not apply.');
if (info.dirty) console.log('WARNING: built from uncommitted changes. This bundle cannot be traced to a commit; do not upload it.');
if (!release) console.log('DO NOT submit this bundle for production review: full strict launch gates have NOT passed.');
