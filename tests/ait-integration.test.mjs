import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';

const read = path => fs.readFileSync(new URL('../'+path,import.meta.url),'utf8');
const m=JSON.parse(read('docs/launch/app-registration.draft.json'));
const pkg=JSON.parse(read('package.json'));
test('AIT 3.x config is tied to registered dajeongrok and has no unnecessary permissions',()=>{
  const config=read('apps-in-toss.config.ts');
  assert.match(config, /@apps-in-toss\/web-framework\/config/);
  assert.match(config,/appName: 'dajeongrok'/);
  assert.match(config,/webBundleDir: 'dist'/);
  assert.match(config,/permissions: \[\]/);
  assert.match(config,/withBackButton: true/);
  assert.ok(pkg.dependencies['@apps-in-toss/web-framework'].startsWith('^3.'));
  assert.ok(pkg.devDependencies['@apps-in-toss/devtools'].startsWith('^3.'));
  assert.ok(!fs.existsSync(new URL('../granite.config.ts',import.meta.url)));
});
test('release stays fail-closed despite verified real Toss login and diary restore',()=>{
  assert.ok(pkg.scripts['bundle:ait:release'].includes('audit:ait:strict'));
  assert.equal(m.releaseEvidence.realTossCodeExchangeVerified,true);
  assert.equal(m.releaseEvidence.durableEntriesAndRecoveryTested,true);
  for(const field of ['crossUserPrivacyTestsPassed','accountBCrossIsolationVerified','operatorReplySeenOnDevice']) assert.equal(typeof m.releaseEvidence[field],'boolean');
  assert.equal(m.releaseEvidence.privacyTermsPublished,true);
 assert.match(m.publisher.termsUrl,/^https:\/\/[^\s/]+\/terms$/);
 assert.match(m.publisher.privacyPolicyUrl,/^https:\/\/[^\s/]+\/privacy$/);
});
test('review bundle is clearly marked, does not ship personal sample diaries or production signing secrets',()=>{
 const builder=read('scripts/build-ait-review.mjs');
 const app=read('src/screens/App.tsx');
 assert.match(builder,/VITE_AIT_REVIEW_BUILD: real \? '' : '1'/); // the QR sandbox is the review build; live-test and release are not
 assert.match(builder,/missing or wrong public config/); // a real build without its Firebase config fails instead of becoming a demo
 assert.match(builder,/the built app is not the real build/);
 assert.match(builder,/VITE_DEMO_DATE: ''/);
 // fake January and February scenarios exist in their own sandbox modes only, never in a real build
 assert.match(builder,/VITE_JOURNEY_REVIEW: januaryQA \|\| februaryQA \? '1' : ''/);
 assert.match(builder,/VITE_JOURNEY_DEFAULT: januaryQA \? 'january' : februaryQA \? 'february' : ''/);
 assert.match(builder,/const januaryQA = mode === 'january-qa', februaryQA = mode === 'february-qa'/);
 assert.match(builder,/const real = live \|\| productionSettings/);
 assert.match(builder,/VITE_SNOWFLAKE_COMPLETION_REPLAY: ''/);
 assert.match(app,/실제 일기나 개인정보를 입력하지 마세요/);
 assert.match(app,/graniteEvent.addEventListener\('backEvent'/);
 assert.doesNotMatch(app, /live-test-badge|COPY\.liveTest|비공개 테스트 · 가상의 일기만 입력해 주세요/);
 const copy=read('src/content/copy.ts'),css=read('src/styles/app.css');
 assert.doesNotMatch(copy,/liveTest: '비공개 테스트/);
 assert.doesNotMatch(css,/\.live-test-badge/);
 assert.match(builder,/obsolete live-test UI banner/);
});
test('App-in-Toss name, subtitle and long description meet visible console limits',()=>{
 assert.equal(m.product.englishDisplayName,'Dajeongrok');
 assert.ok([...m.product.englishDisplayName].length<=15);
 assert.ok([...m.product.shortDescription].length<=20);
 assert.ok([...m.product.detailDescription].length<=500);
 assert.ok([...m.product.detailDescription].length>200);
 assert.equal(m.product.appNameRegistered,'dajeongrok');
 assert.ok(m.product.detailDescription.includes('작품'));
 assert.ok(m.product.detailDescription.includes('유리병'));
 assert.ok(m.product.detailDescription.includes('칭찬일기'));
});

test('AIT sandbox tests REAL idle, first, growth, same-day, completion, reduced motion without saving fake entries', () => {
 const source=read('src/screens/SandboxSnowflakeQA.tsx');
 const app=read('src/screens/App.tsx');
 const engine=read('src/graphics/snowflake/SnowflakeArtwork.tsx');
 const css=read('src/styles/components.css');
 const smoke=read('scripts/smoke-ait-snowflake.mjs');
 assert.match(source,/previewFor\(theme\)/);
 assert.match(source,/variant=\{eventScenario \? 'saved' : 'home'\}/);
 assert.match(source,/id: 'additional-praise-ait-qa-/);
 for(const mode of ["'idle'", "'first'", "'growth'", "'addition'", "'complete'", "'reduced'"]) {
   assert.ok(source.includes(mode), 'missing scene '+mode);
 }
 assert.doesNotMatch(source,/variant="preview"|\breducedMotion variant="preview"/);
 assert.doesNotMatch(source,/saveState|localStorage|sessionStorage/);
 assert.match(engine,/event\.before\.length === 0/);
 assert.match(engine,/function SnowflakeFirstGrowth/);
 assert.match(css,/@keyframes snowflake-first-grow/);
 assert.match(smoke,/idle motion must move glyphs/);
 assert.match(smoke,/First-day centre-out reveal/);
 assert.match(css,/@keyframes snowflake-first-grow \{[^@]*from \{ clip-path: circle\(0 at 50% 50%\)/);
 assert.match(smoke,/canvas\[data-fx="reward"\]/);
 assert.match(smoke,/OS prefers-reduced-motion/);
 assert.match(app,/aitReview && sandboxSnowflakeOpen/);
 assert.match(app,/sandboxSnowflakeOpen.*setSandboxSnowflakeOpen\(false\)/);
});

test('release legal URLs are sourced from the verified published manifest, not from local env overrides',()=>{
  const builder=read('scripts/build-ait-review.mjs');
  assert.match(builder,/const registration = JSON\.parse\(readFileSync\('docs\/launch\/app-registration\.draft\.json'/);
  assert.match(builder,/VITE_TERMS_URL: termsUrl, VITE_PRIVACY_URL: privacyUrl/);
  assert.match(builder,/published terms URL mismatch/);
  assert.match(builder,/published privacy URL mismatch/);
  assert.equal(m.releaseEvidence.privacyTermsPublished,true);
  assert.equal(m.publisher.termsUrl,'https://dajeongrok-legal.vercel.app/terms');
  assert.equal(m.publisher.privacyPolicyUrl,'https://dajeongrok-legal.vercel.app/privacy');
});
