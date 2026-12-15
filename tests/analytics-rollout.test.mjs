import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolveBehaviorAnalytics,resolveReminderFeature} from '../scripts/resolve-behavior-analytics.mjs';
import {campaignDeepLink,readLaunchCampaign} from '../src/analytics/campaign.mjs';
const manifest=JSON.parse(fs.readFileSync(new URL('../docs/launch/update-rollout-2026-12-12.json',import.meta.url),'utf8'));
const config={behaviorAnalytics:{requested:true,approved:true,privacyNoticePublishedRef:'notice evidence',platformProcessingReviewRef:'platform evidence',lawfulBasisAndConsentReviewRef:'legal evidence',verificationPlanRef:'verification plan'}};
const legal={releaseEvidence:{privacyTermsPublished:true,consentAndRetentionLegallyReviewed:true}};
test('only explicitly approved release can collect analytics; all private modes remain OFF',()=>{
  for(const mode of ['sandbox','live-test','reminder-qa','candidate'])assert.equal(resolveBehaviorAnalytics(mode,config,legal),'');
  assert.equal(resolveBehaviorAnalytics('release',config,legal),'1');
  assert.equal(resolveBehaviorAnalytics('release',{behaviorAnalytics:{requested:false}},legal),'');
  assert.throws(()=>resolveBehaviorAnalytics('release',{},legal),/missing analytics rollout decision/);
  assert.throws(()=>resolveBehaviorAnalytics('release',{behaviorAnalytics:{...config.behaviorAnalytics,approved:false}},legal),/not approved/);
  for(const key of ['privacyNoticePublishedRef','platformProcessingReviewRef','lawfulBasisAndConsentReviewRef','verificationPlanRef']){
    assert.throws(()=>resolveBehaviorAnalytics('release',{behaviorAnalytics:{...config.behaviorAnalytics,[key]:null}},legal),/not approved/);
  }
  assert.throws(()=>resolveBehaviorAnalytics('release',config,{releaseEvidence:{privacyTermsPublished:true}}),/not approved/);
});
test('five operator-issued links are distinct HTTPS links; expected UTM mapping is round-trippable',()=>{
  const {links,medium,name,content,ogImageUrl}=manifest.campaign;
  assert.deepEqual(Object.keys(links).sort(),['instagram','threads','tiktok','x','youtube']);
  assert.equal(new Set(Object.values(links)).size,5);
  // Links record the OG image the issuing screen used.
  assert.ok(fs.readFileSync(new URL('../src/screens/CampaignShareQA.tsx',import.meta.url),'utf8').includes(`const SHARE_OG_IMAGE_URL = '${ogImageUrl}';`));
  for(const [source,url] of Object.entries(links)){
    assert.match(url,/^https:\/\/tossminiapp\.com\/s\/[A-Za-z0-9]+$/);
    assert.deepEqual(readLaunchCampaign(campaignDeepLink({source,medium,campaign:name,content})),{utm_source:source,utm_medium:medium,utm_campaign:name,utm_content:content});
  }
});
test('reminder UI: QA build ON, public release only with approval refs, never from analytics approval',()=>{
  const ok={reminderFeature:{requested:true,approved:true,templateApprovalRef:'t',deviceSmokeRef:'d',privacyNoticePublishedRef:'p'}};
  for(const mode of ['sandbox','live-test','candidate'])assert.equal(resolveReminderFeature(mode,ok,legal),'');
  assert.equal(resolveReminderFeature('reminder-qa',{},legal),'1');
  assert.equal(resolveReminderFeature('release',ok,legal),'1');
  assert.equal(resolveReminderFeature('release',{reminderFeature:{requested:false}},legal),'');
  assert.throws(()=>resolveReminderFeature('release',config,legal),/missing reminder rollout decision/);
  assert.throws(()=>resolveReminderFeature('release',{reminderFeature:{...ok.reminderFeature,approved:false}},legal),/not approved/);
  for(const key of ['templateApprovalRef','deviceSmokeRef','privacyNoticePublishedRef'])
    assert.throws(()=>resolveReminderFeature('release',{reminderFeature:{...ok.reminderFeature,[key]:' '}},legal),/not approved/);
  assert.throws(()=>resolveReminderFeature('release',ok,{releaseEvidence:{privacyTermsPublished:false}}),/not approved/);
  // The settings screen is approved with its evidence; automatic sending is a separate decision with its own live-device evidence.
  assert.equal(manifest.reminderFeature.requested,true);assert.equal(manifest.reminderFeature.approved,true);
  assert.equal(resolveReminderFeature('release',manifest,legal),'1');
  assert.equal(manifest.automaticReminder.requested,true);assert.equal(manifest.automaticReminder.approved,true);
  assert.match(manifest.automaticReminder.evidenceRef,/release-evidence/);
});
