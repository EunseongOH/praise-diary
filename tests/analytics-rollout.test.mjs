import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolveBehaviorAnalytics} from '../scripts/resolve-behavior-analytics.mjs';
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
test('four operator-issued links are distinct HTTPS links; expected UTM mapping is round-trippable',()=>{
  const {links,medium,name,content}=manifest.campaign;
  assert.deepEqual(Object.keys(links).sort(),['instagram','tiktok','x','youtube']);
  assert.equal(new Set(Object.values(links)).size,4);
  for(const [source,url] of Object.entries(links)){
    assert.match(url,/^https:\/\/tossminiapp\.com\/s\/[A-Za-z0-9]+$/);
    assert.deepEqual(readLaunchCampaign(campaignDeepLink({source,medium,campaign:name,content})),{utm_source:source,utm_medium:medium,utm_campaign:name,utm_content:content});
  }
});
