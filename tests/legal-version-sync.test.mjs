import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const get = name => fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');

test('policy date, terms effective date and server NOTICE_VERSION refer to one actual launch version',()=>{
  const terms=get('docs/legal/terms-draft.md');
  const privacy=get('docs/legal/privacy-policy-draft.md');
  const server=get('backend/functions/index.mjs');
  const termsDate=/^시행일: \*\*(\d{4})년 (\d{1,2})월 (\d{1,2})일\*\*/m.exec(terms);
  const privacyDate=/^- 시행일: \*\*(\d{4})년 (\d{1,2})월 (\d{1,2})일\*\*/m.exec(privacy);
  const notice=/\bNOTICE_VERSION\s*=\s*['"]([^'"]+)['"]/.exec(server);
  assert.ok(termsDate && privacyDate && notice,'all three version fields required');
  const iso=match=>match[1]+'-'+match[2].padStart(2,'0')+'-'+match[3].padStart(2,'0');
  assert.equal(iso(termsDate),iso(privacyDate));
  assert.equal(notice[1],iso(privacyDate));
  assert.ok(!/draft|test|temp/i.test(notice[1]));
  assert.ok(terms.includes('이 약관은 **'+termsDate[1]+'년 '+Number(termsDate[2])+'월 '+Number(termsDate[3])+'일**부터 적용합니다.'));
});

test('public links and release evidence can only be marked published with real HTTPS URLs',()=>{
  const meta=JSON.parse(get('docs/launch/app-registration.draft.json'));
  const { termsUrl,privacyPolicyUrl }=meta.publisher;
  const publish=meta.releaseEvidence.privacyTermsPublished;
  if(publish){
    assert.match(termsUrl,/^https:\/\/[^\s/]+\/terms(?:\.html)?$/);
    assert.match(privacyPolicyUrl,/^https:\/\/[^\s/]+\/privacy(?:\.html)?$/);
  }
  if(!termsUrl||!privacyPolicyUrl)assert.equal(publish,false);
});
