import test from 'node:test';
import assert from 'node:assert/strict';
import {assessLaunch} from '../scripts/audit-ait-launch.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const result=assessLaunch();
test('draft app info is within 20 characters with a valid immutable slug candidate',()=>{
 const m=JSON.parse(fs.readFileSync(new URL('../docs/launch/app-registration.draft.json',import.meta.url),'utf8'));
 assert.equal(m.product.displayName,'다정록');
 assert.ok([...m.product.shortDescription].length<=20);
 assert.ok(!/[.!。！]$/.test(m.product.shortDescription));
 assert.match(m.product.appNameCandidate,/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
 assert.ok(m.product.detailDescription.includes('다정한 한마디'));
 assert.ok(m.product.detailDescription.includes('칭찬일기'));
});
test('verified Toss device login and restore do not waive remaining security and legal gates',()=>{
 const m=JSON.parse(fs.readFileSync(new URL('../docs/launch/app-registration.draft.json',import.meta.url),'utf8'));
 const e=m.releaseEvidence;
 const blocked=key=>result.issues.some(x=>x.key===key&&x.level==='blocker');
 assert.equal(blocked('auth_and_cross_user'),!(e.firebaseOrSupabaseAuthAndRulesVerified&&e.crossUserPrivacyTestsPassed));
 assert.equal(blocked('data_controls'),!e.accountDeletionAndExportTested);
 assert.equal(blocked('legal_review'),!e.consentAndRetentionLegallyReviewed);
 assert.equal(blocked('toss_verification'),!e.realTossCodeExchangeVerified);
});
test('never treat local QA or a verified single Toss account as complete launch proof',()=>{
 assert.equal(result.info.includes('never a live Toss/DB security guarantee.'),true);
 assert.equal(result.blockerCount,result.issues.filter(x=>x.level==='blocker').length);
 assert.equal(result.status,result.blockerCount?'NOT_READY':'REVIEW_REQUIRED');
});

test('user confirmed appName registration without falsely claiming inspected private console',()=>{
 const m=JSON.parse(fs.readFileSync(new URL('../docs/launch/app-registration.draft.json',import.meta.url),'utf8'));
 assert.equal(m.product.appNameRegistered,'dajeongrok');
 assert.equal(m.releaseEvidence.consoleAppRegistered,true);
 assert.equal(m.releaseEvidence.verifiedAvailableAppName,true);
 assert.equal(typeof m.registrationEvidence.consoleContentIndependentlyInspected,'boolean');
});

test('device evidence fields remain explicit and in-app support route remains configured',()=>{
 const m=JSON.parse(fs.readFileSync(new URL('../docs/launch/app-registration.draft.json',import.meta.url),'utf8'));
 assert.ok(m.releaseEvidence.deviceCoreFlowVersion);
 assert.equal(m.releaseEvidence.realTossCodeExchangeVerified,true);
 assert.equal(m.releaseEvidence.durableEntriesAndRecoveryTested,true);
 for(const field of ['accountBCrossIsolationVerified','operatorReplySeenOnDevice','crossUserPrivacyTestsPassed']) assert.equal(typeof m.releaseEvidence[field],'boolean');
 assert.equal(m.publisher.makerDisplayName,'오은성');
 assert.equal(m.publisher.supportContactOrUrl,'다정록 앱 내 설정 → 문의하기');
 assert.ok(m.publisher.supportEmail===null||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.publisher.supportEmail));
});


test('notice version cannot remain draft or differ from policy effective dates', () => {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dajeongrok-launch-'));
 const put=(name,body)=>{
   const target=path.join(root,name);
   fs.mkdirSync(path.dirname(target),{recursive:true});
   fs.writeFileSync(target,body);
 };
 try {
   put('docs/launch/app-registration.draft.json',fs.readFileSync(new URL('../docs/launch/app-registration.draft.json',import.meta.url),'utf8'));
   put('package.json',fs.readFileSync(new URL('../package.json',import.meta.url),'utf8'));
   put('docs/legal/terms-draft.md','# 다정록 이용약관\n\n시행일: **2026년 12월 7일**\n');
   put('docs/legal/privacy-policy-draft.md','# 다정록 개인정보 처리방침\n\n- 시행일: **2026년 12월 7일**\n');
   const blocked = () => assessLaunch(root).issues.some(x=>x.key==='notice_version' && x.level==='blocker');
   put('backend/functions/index.mjs',"const NOTICE_VERSION = '2026-12-draft';\n");
   assert.equal(blocked(),true,'draft consent version blocks release');
   put('backend/functions/index.mjs',"const NOTICE_VERSION = '2026-12-07';\n");
   assert.equal(blocked(),false,'an exact published version must be accepted');
   put('backend/functions/index.mjs',"const NOTICE_VERSION = '2026-12-07-v1';\n");
   assert.equal(blocked(),false,'a published date plus revision is allowed');
   put('docs/legal/privacy-policy-draft.md','# 다정록 개인정보 처리방침\n\n- 시행일: **2026년 12월 8일**\n');
   assert.equal(blocked(),true,'different legal effective dates block release');
 } finally {
   fs.rmSync(root,{recursive:true,force:true});
 }
});


test('2026 Toss non-game policy: logo mandatory, screenshots optional, game thumbnails not required', () => {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dajeongrok-assets-'));
 const put=(name,body)=>{
  const target=path.join(root,name);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.writeFileSync(target,body);
 };
 try {
  const m=JSON.parse(fs.readFileSync(new URL('../docs/launch/app-registration.draft.json',import.meta.url),'utf8'));
  put('package.json',fs.readFileSync(new URL('../package.json',import.meta.url),'utf8'));
  const flagged = key => assessLaunch(root).issues.some(issue=>issue.key===key && issue.level==='blocker');
  m.publisher.supportEmail=null;
  m.assets.appIcon=null;
  put('docs/launch/app-registration.draft.json',JSON.stringify(m));
  assert.equal(flagged('marketing_assets'),true,'without required logo, fail');
  m.assets.appIcon='assets/approved-600x600-logo.png';
  m.assets.squareThumbnail=null;
  m.assets.wideThumbnail=null;
  m.assets.portraitScreenshots=[];
  put('docs/launch/app-registration.draft.json',JSON.stringify(m));
  assert.equal(flagged('marketing_assets'),false,'no screenshots is permitted for non-game');
  m.assets.portraitScreenshots=['one.png'];
  put('docs/launch/app-registration.draft.json',JSON.stringify(m));
  assert.equal(flagged('marketing_assets'),true,'partial submitted set is rejected');
  m.assets.portraitScreenshots=['one.png','two.png','three.png'];
  put('docs/launch/app-registration.draft.json',JSON.stringify(m));
  assert.equal(flagged('marketing_assets'),false,'minimum valid portrait set');
  assert.equal(flagged('publisher_contacts'),true,'in-app support alone does not satisfy Toss console email');
  m.publisher.supportEmail='test@example.invalid';
  put('docs/launch/app-registration.draft.json',JSON.stringify(m));
  assert.equal(flagged('publisher_contacts'),false,'a syntactically valid console email clears only this static field gate');
 } finally { fs.rmSync(root,{recursive:true,force:true}); }
});

test('legal review: operator self-review is recorded as such, needs the operator to confirm the current version', () => {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dajeongrok-legal-'));
 const put=(name,body)=>{const t=path.join(root,name);fs.mkdirSync(path.dirname(t),{recursive:true});fs.writeFileSync(t,body);};
 try {
  const m=JSON.parse(fs.readFileSync(new URL('../docs/launch/app-registration.draft.json',import.meta.url),'utf8'));
  put('package.json',fs.readFileSync(new URL('../package.json',import.meta.url),'utf8'));
  put('docs/legal/privacy-policy-draft.md','# 다정록 개인정보 처리방침\n\n- 시행일: **2026년 12월 20일**\n');
  const issues=()=>assessLaunch(root).issues;
  const blocked=()=>issues().some(x=>x.key==='legal_review'&&x.level==='blocker');
  const write=()=>put('docs/launch/app-registration.draft.json',JSON.stringify(m));
  // Checked-in state: the operator confirmed exactly the version that is checked in.
  assert.equal(m.legalReview.method,'operator_self');
  assert.equal(m.legalReview.confirmedByOperator,true);
  const [,y,mo,d]=/^- 시행일: \*\*(\d{4})년 (\d{1,2})월 (\d{1,2})일/m.exec(fs.readFileSync(new URL('../docs/legal/privacy-policy-draft.md',import.meta.url),'utf8'));
  assert.equal(m.legalReview.documentVersion,[y,mo.padStart(2,'0'),d.padStart(2,'0')].join('-'));
  assert.equal(m.legalReview.externalCounsel,false);
  m.releaseEvidence.consentAndRetentionLegallyReviewed=true;
  m.legalReview={...m.legalReview,confirmedByOperator:false,confirmedAt:'2026-12-20',documentVersion:'2026-12-20'};
  write();assert.equal(blocked(),true,'the flag alone is not a review');
  m.legalReview.confirmedByOperator=true;m.legalReview.documentVersion='2026-12-10';
  write();assert.equal(blocked(),true,'a confirmation of an older policy version does not carry over');
  m.legalReview.documentVersion='2026-12-20';
  write();assert.equal(blocked(),false);
  assert.equal(issues().some(x=>x.key==='legal_review_scope'&&x.level==='warning'),true,'self-review stays visibly not-counsel');
  m.legalReview.method='external_counsel';m.legalReview.counselRef='';
  write();assert.equal(blocked(),true,'external counsel claim needs a reference');
 } finally { fs.rmSync(root,{recursive:true,force:true}); }
});
