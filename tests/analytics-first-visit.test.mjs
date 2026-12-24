import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read=path=>fs.readFileSync(new URL('../'+path,import.meta.url),'utf8');
const main=read('src/main.tsx');
const app=read('src/screens/App.tsx');
const intro=read('src/screens/EntryExperience.tsx');
const sdk=read('src/analytics/events.ts');
const builder=read('scripts/build-ait-review.mjs');

test('start is JS boot (not a fabricated first-pixel event), connection readiness and failure are distinct',()=>{
  assert.match(main,/track\('dj_boot_started',\{\},true\)/);
  assert.match(main,/track\('dj_app_ready',\{has_entries:backend\.entryTotal>0\?'yes':'no',first_visit:backend\.visit\.first\?'no':'yes',load_duration:loadDurationBucket/);
  assert.match(main,/track\('dj_app_connection_failed',\{failure:'unavailable'\}\)/);
  assert.match(sdk,/loadDurationBucket\(ms:number\)/);
});

test('six real onboarding phases, short mode, skip, Escape and automatic ending use separate classifications',()=>{
  for(const stage of ['brand','intro','reveal','gather','hold','fade'])assert.match(intro,new RegExp("'"+stage+"'"));
  assert.match(intro,/stageCallback\.current\?\.\(phase, short \? 'short' : 'full'\)/);
  assert.match(intro,/finishRef\.current\('escape'\)/);
  assert.match(intro,/finish\('skip'\)/);
  assert.match(app,/track\('dj_onboarding_stage_viewed'/);
  assert.match(app,/track\('dj_onboarding_finished',\{entry_scenario:entryScenario \?\? undefined,completion_method:method,flow_variant:variant,onboarding_stage:endingStage\}\)/);
  assert.match(app,/motion:window\.matchMedia/);
});

test('home is not counted while onboarding overlay obscures it',()=>{
  assert.match(app,/if \(backend && !entryScenario && \['home'/);
  assert.match(app,/\},\[backend,page\.screen,entryScenario\]\)/);
});

test('first home hint is only shown after onboarding; writing from it differs from closing it',()=>{
  assert.match(app,/track\('dj_home_hint_viewed',\{\},true\)/);
  assert.match(app,/track\('dj_home_hint_dismissed',\{hint_action:action\}\)/);
  assert.match(app,/dismissHomeHint\('write'\)/);
  assert.match(app,/dismissHomeHint\('dismiss'\)/);
});

test('user save attempt is once per tap, first-save notice automatic continuation does not duplicate it',()=>{
  assert.match(app,/const saveEntry = async \(afterNotice = false, choice: 'ask' \| 'settled' = 'ask'\)/);
  assert.match(app,/if \(backend && !afterNotice && choice === 'ask'\) track\('dj_writer_save_attempted'/);
  assert.match(app,/void saveEntry\(true\)/);
  // choosing the month's artwork continues the same tap, like the notice
  assert.equal(app.match(/void saveEntry\(true, 'settled'\)/g)?.length,2);
  assert.match(app,/receipt = await writer\.commit/);
  assert.match(app,/track\('dj_diary_saved'/);
  assert.match(app,/if \(backend\) track\('dj_diary_save_failed'/);
  assert.match(app,/track\('dj_notice_confirm_failed'/);
  assert.match(app,/backend\.confirmNotice\(\)\.then\(\(\) => true\)/);
  assert.match(app,/!page\.editId&&total===0\?'yes':'no'/);
});

test('backgrounding is a best-effort signal, not proof of abandonment; no PII and default release remains OFF',()=>{
  assert.match(sdk,/event==='dj_onboarding_stage_viewed'/);
  assert.match(sdk,/track\('dj_app_backgrounded',\{last_step:lastStep/);
  assert.match(sdk,/Visibility does not prove abandonment/);
  assert.match(sdk,/VITE_BEHAVIOR_ANALYTICS==='1'/);
  assert.match(builder,/VITE_BEHAVIOR_ANALYTICS: behaviorAnalytics/);
  assert.doesNotMatch(sdk,/writerBody|writerTitle|entryId|draftId|searchQuery|userId|tossUserId/);
});
