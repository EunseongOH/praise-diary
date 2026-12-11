import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { assessLaunch } from '../scripts/audit-ait-launch.mjs';
import { assessCandidate, BUILD_PREREQUISITES } from '../scripts/audit-ait-candidate.mjs';
const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');

test('candidate permits packaging with only non-build launch blockers but never changes full audit', () => {
  const audit = {status:'NOT_READY',blockerCount:1,issues:[{key:'auth_and_cross_user',level:'blocker',reason:'fixture: cross-account check pending'}]};
  const candidate = assessCandidate(audit);
  assert.equal(candidate.okayToBuild, true);
  assert.equal(audit.status, 'NOT_READY');
  assert.ok(audit.blockerCount > 0);
  assert.equal(candidate.releaseBlockers, audit.blockerCount);
  for (const issue of candidate.failed) assert.ok(BUILD_PREREQUISITES.includes(issue.key));
});
test('candidate preflight rejects published-law, privacy or build configuration errors', () => {
  const baseline = assessLaunch();
  for (const key of ['legal_urls', 'notice_version', 'production_repository', 'external_fonts']) {
    const changed = { ...baseline, issues: [...baseline.issues, { key, level: 'blocker', reason: 'test-only' }] };
    assert.equal(assessCandidate(changed).okayToBuild, false, key);
  }
});
test('candidate and release use production settings; strict submission path stays locked', () => {
  const src = read('scripts/build-ait-review.mjs');
  const pkg = JSON.parse(read('package.json'));
  assert.match(src, /const productionSettings = candidate \|\| release/);
  assert.match(src, /if \(productionSettings\) \{/);
  assert.match(src, /productionSettings \? \{ VITE_TERMS_URL: termsUrl, VITE_PRIVACY_URL: privacyUrl \}/);
  assert.match(src, /VITE_LIVE_TEST: live \? '1' : ''/);
  assert.match(src, /releaseCandidate: candidate, release, doNotSubmit: !release/);
  assert.match(src, /sameAsDist: true/);
  assert.match(src, /obsolete live-test UI banner/);
  assert.match(src, /published terms URL mismatch/);
  assert.match(src, /published privacy URL mismatch/);
  assert.match(pkg.scripts['bundle:ait:candidate'], /audit:ait:candidate/);
  assert.match(pkg.scripts['bundle:ait:candidate'], /check:secrets/);
  assert.match(pkg.scripts['bundle:ait:release'], /audit:ait:strict/);
  assert.doesNotMatch(pkg.scripts['bundle:ait:candidate'], /audit:ait:strict/);
});
test('no automatic console upload, review request or production publish', () => {
  const code = read('scripts/build-ait-review.mjs');
  const command = JSON.parse(read('package.json')).scripts['bundle:ait:candidate'];
  assert.doesNotMatch(code + command, /bundle_test_push|bundle_upload|bundle_review|submit_review|firebase deploy/i);
});
