import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('private reminder QA build requires real Firebase and explicitly enables consent UI only in that mode',()=>{
 const builder=readFileSync('scripts/build-ait-review.mjs','utf8');
 const pkg=JSON.parse(readFileSync('package.json','utf8'));
 assert.match(builder,/reminderQA = mode === 'reminder-qa'/);
 assert.match(builder,/VITE_REMINDER_FEATURE_ENABLED: reminderFeature \? '1' : ''/);
 assert.match(builder,/VITE_REMINDER_API_URL: reminderFeature \? \x60\$\{API\}\/reminderApi\x60 : ''/);
 assert.match(builder,/VITE_REMINDER_TEMPLATE_CODE: reminderFeature \? 'dajeongrok-diary-reminder' : ''/);
 assert.match(builder,/VITE_REMINDER_SENDING_ENABLED: ''/);
 assert.match(builder,/const productionSettings = candidate \|\| release/);
 assert.match(builder,/if \(real && git\('status'/);
 assert.match(builder,/git\('fetch', '--quiet', 'origin', 'main'\)/);
 assert.match(builder,/doNotSubmit: !release/);
 assert.match(pkg.scripts['bundle:ait:reminder-qa'],/reminder-qa/);
 assert.match(pkg.scripts['bundle:ait:reminder-qa'],/check:secrets/);
 assert.equal(pkg.scripts['bundle:ait:release'].includes('reminder-qa'),false);
});
test('manual smoke is restricted to one consented target and official test-only endpoint',()=>{
 const smoke=readFileSync('scripts/smoke-reminder-test-send.mjs','utf8');
 const sender=readFileSync('backend/reminders/toss-send.mjs','utf8');
 assert.match(smoke,/--send-test-only/);
 assert.match(smoke,/TOSS_TEST_OWN_ACCOUNT_ONLY/);
 assert.match(smoke,/consentingFirebaseTarget\(uid\)/);
 assert.match(smoke,/saved\.contentEpoch!==current\.contentEpoch/);
 assert.match(smoke,/saved\.consentAt/);
 assert.match(smoke,/TOSS_TEST_FIREBASE_UID/);
 assert.match(smoke,/buildReminderTestWireRequest/);
 assert.match(smoke,/actualDeviceDelivery:'not_verified'/);
 assert.match(sender,/send-test-message/);
 assert.doesNotMatch(smoke,/buildReminderWireRequest\(/);
 assert.doesNotMatch(smoke,/process\.env\.REMINDER_SENDING_ENABLED/);
});
