import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readCampaign, campaignDeepLink, readLaunchCampaign, isPublicShareLink } from '../src/analytics/campaign.mjs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('organic channel links carry distinct source and same campaign without identifiers',()=>{
  for(const source of ['tiktok','youtube','instagram','x','threads']){
    const url=campaignDeepLink({source,medium:'organic_social',campaign:'launch_2026_12',content:'short_01'});
    assert.ok(url.startsWith('intoss://dajeongrok?'));
    assert.deepEqual(readCampaign(new URL(url).search),{utm_source:source,utm_medium:'organic_social',utm_campaign:'launch_2026_12',utm_content:'short_01'});
  }
});
test('only explicitly allowlisted safe tags can travel into event params',()=>{
  assert.deepEqual(readCampaign('?utm_source=tiktok&utm_medium=organic_social&utm_campaign=launch_2026_12&entry=private+diary'),{
    utm_source:'tiktok',utm_medium:'organic_social',utm_campaign:'launch_2026_12'});
  assert.deepEqual(readCampaign('?utm_source=hello@example.com&utm_medium=organic_social&utm_campaign=test'),{});
  assert.deepEqual(readCampaign('?utm_source=instagram&utm_medium=organic_social&utm_campaign=a%2Fb'),{});
  assert.deepEqual(readCampaign('?utm_source=x&utm_campaign=launch_2026_12'),{});
  assert.throws(()=>campaignDeepLink({source:'not_social',medium:'organic_social',campaign:'launch_2026_12'}));
  assert.throws(()=>campaignDeepLink({source:'x',medium:'organic_social',campaign:'contact@example.com'}));
});
test('SDK uses the typed envelope, defaults off in release builder, and cannot collect diary content',()=>{
  const sdk=read('src/analytics/events.ts'),builder=read('scripts/build-ait-review.mjs');
  assert.match(sdk,/gate\.push\(\{log_name:event,log_type:'event',params:\{\.\.\.tags,\.\.\.sanitized\}\}\)/);
  assert.match(sdk,/VITE_BEHAVIOR_ANALYTICS==='1'/);
  assert.match(builder,/VITE_BEHAVIOR_ANALYTICS: behaviorAnalytics/);
  assert.match(builder,/resolveBehaviorAnalytics\(mode, rollout, registration\)/);
  assert.doesNotMatch(sdk,/writerBody|writerTitle|uid|entryId|draftId|searchQuery|query:/);
});

test('cold launch uses the native URL, private QR JSON and safe web fallback',()=>{
  const query='utm_source=instagram&utm_medium=organic_social&utm_campaign=launch_2026_12&utm_content=profile_01';
  const tags=readCampaign(query);
  assert.deepEqual(readLaunchCampaign('intoss://dajeongrok?'+query,'?utm_source=x&utm_medium=paid_social&utm_campaign=other'),tags);
  assert.deepEqual(readLaunchCampaign('intoss://dajeongrok','?'+query),tags);
  assert.deepEqual(readLaunchCampaign(undefined,'?'+query),tags);
  const privateURL='intoss-private://dajeongrok?_deploymentId=test&queryParams='+encodeURIComponent(JSON.stringify({...tags,diary:'private'}));
  assert.deepEqual(readLaunchCampaign(privateURL),tags);
  const wrapped='?queryParams='+encodeURIComponent(JSON.stringify({...tags,diary:'private'}));
  assert.deepEqual(readLaunchCampaign('intoss://dajeongrok'+wrapped),tags);
  assert.deepEqual(readLaunchCampaign(undefined,wrapped),tags);
  assert.deepEqual(readLaunchCampaign('intoss://dajeongrok?queryParams=bad','?'+query),{});
  assert.deepEqual(readLaunchCampaign('intoss://dajeongrok'+wrapped+'&utm_source=invalid'),{});
  assert.deepEqual(readLaunchCampaign('intoss://another-app','?'+query),{});
  assert.deepEqual(readLaunchCampaign('intoss://dajeongrok?utm_source=invalid','?'+query),{});
  assert.deepEqual(readLaunchCampaign('intoss-private://dajeongrok?queryParams=bad','?'+query),{});
});
test('only HTTPS SDK responses are accepted and operator UI is isolated from release',()=>{
  assert.equal(isPublicShareLink('https://example.test/link'),true);
  assert.equal(isPublicShareLink('intoss-private://dajeongrok'),false);
  assert.equal(isPublicShareLink('http://example.test'),false);
  assert.equal(isPublicShareLink('https://user:pass@example.test'),false);
  assert.match(read('src/screens/SettingsScreen.tsx'),/VITE_AIT_REVIEW_BUILD === '1' && import.meta.env.VITE_BACKEND !== 'firebase'/);
  assert.match(read('src/screens/CampaignShareQA.tsx'),/await getTossShareLink\(deepLink, SHARE_OG_IMAGE_URL\)/);
  assert.match(read('src/screens/CampaignShareQA.tsx'),/CompactSelect<CampaignSource>/);
  assert.doesNotMatch(read('src/screens/CampaignShareQA.tsx'),/<(?:select|option)\b/);
  assert.match(read('scripts/build-ait-review.mjs'),/campaign-operator-qa/);
  assert.match(read('src/main.tsx'),/setCampaignAttribution\(initialURL, window.location.search\)/);
});
