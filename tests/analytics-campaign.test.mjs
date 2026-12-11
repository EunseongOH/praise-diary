import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readCampaign, campaignDeepLink } from '../src/analytics/campaign.mjs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('four organic channel links carry distinct source and same campaign without identifiers',()=>{
  for(const source of ['tiktok','youtube','instagram','x']){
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
  assert.match(sdk,/Analytics\.log\(\{log_name:event,log_type:'event',params:\{\.\.\.tags,\.\.\.sanitized\}\}\)/);
  assert.match(sdk,/VITE_BEHAVIOR_ANALYTICS==='1'/);
  assert.match(builder,/VITE_BEHAVIOR_ANALYTICS: ''/);
  assert.doesNotMatch(sdk,/writerBody|writerTitle|uid|entryId|draftId|searchQuery|query:/);
});
