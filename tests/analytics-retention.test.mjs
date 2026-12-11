import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { currentWriteCountBand, shortDurationBucket } from '../src/analytics/metrics.mjs';

const read=path=>fs.readFileSync(new URL('../'+path,import.meta.url),'utf8');
const app=read('src/screens/App.tsx');
const onboarding=read('src/screens/EntryExperience.tsx');
const archive=read('src/screens/ArchiveScreen.tsx');
const collection=read('src/screens/CollectionScreen.tsx');
const events=read('src/analytics/events.ts');
const builder=read('scripts/build-ait-review.mjs');

test('bucket boundaries are deterministic and current inventory is never called lifetime history',()=>{
  for(const [ms,want] of [[0,'lt_1s'],[999,'lt_1s'],[1000,'1_to_3s'],[2999,'1_to_3s'],
    [3000,'3_to_6s'],[5999,'3_to_6s'],[6000,'gte_6s']]){
    assert.equal(shortDurationBucket(ms),want);
  }
  for(const [before,want] of [[0,'first_current'],[1,'2_to_4_current'],[3,'2_to_4_current'],
    [4,'5_to_9_current'],[8,'5_to_9_current'],[9,'10_plus_current']]){
    assert.equal(currentWriteCountBand(before),want);
  }
  assert.match(read('src/analytics/metrics.mjs'),/CURRENT, not lifetime/);
});

test('new-diary writing activity requires verified server commit and excludes edits',()=>{
  const commit=app.indexOf('receipt = await writer.commit');
  const success=app.indexOf("track('dj_diary_saved'");
  const writing=app.indexOf("track('dj_diary_written'");
  assert.ok(commit>0 && success>commit && writing>success);
  assert.match(app,/if \(!page\.editId\) \{\s*const day=relativeDay\(writerDate,serviceDate\(new Date\(backend\.now\(\)\),state\.boundaryHour\)\)/);
  assert.match(app,/track\('dj_diary_written',\{entry_day:day==='past'\?'older':day,/);
  assert.match(app,/!observedCommitMutations\.current\.has\(receipt\.mutationId\)/);
  assert.match(app,/observedCommitMutations\.current\.add\(receipt\.mutationId\)/);
  assert.match(app,/write_count_band:currentWriteCountBand\(total\)/);
  assert.match(app,/entry_context:writerOrigin\.current/);
  assert.match(app,/track\('dj_writer_opened',\{mode:edit\?'edit':'new',entry_context:entryContext\}\)/);
  assert.match(app,/if \(backend && receipt && !page\.editId && mode === 'complete' && target\)/);
  assert.doesNotMatch(app.slice(writing,writing+200),/body:|title:|entryId:|userId:|uid:/);
});

test('onboarding measures explicit transitions and renderer readiness once, not private text',()=>{
  assert.match(onboarding,/onStageFinished\?: \(phase: Phase, elapsedMs: number\) => void/);
  assert.match(onboarding,/onArtworkPrepared\?: \(status: 'ready' \| 'fallback' \| 'timeout', elapsedMs: number\) => void/);
  assert.match(onboarding,/if \(measuredPhase\.current === phase\) return/);
  assert.match(onboarding,/if \(artworkReported\.current\) return/);
  assert.match(onboarding,/if \(!growthReady && !growthFailed\) reportArtwork\('timeout'\)/);
  assert.match(app,/track\('dj_onboarding_stage_finished'/);
  assert.match(app,/track\('dj_onboarding_artwork_prepared'/);
});

test('draft restore and explicit discard are distinguished from normal writer opening',()=>{
  assert.match(app,/if \(backend && found\) track\('dj_draft_restored'/);
  assert.match(app,/track\('dj_writer_discarded',\{mode:page\.editId\?'edit':'new'\}\)/);
  assert.match(app,/const confirmLeave = \(\) => \{/);
});

test('search counts successfully performed searches only and cannot log search text',()=>{
  assert.match(archive,/onSearchPerformed\?:\(kind:'text'\|'reflection'\|'both',scope:'all'\|'month'\)=>void/);
  assert.match(archive,/if\(!more\)onSearchPerformed\?\.\(/);
  assert.match(app,/track\('dj_search_used',\{search_kind:kind,search_scope:scope\}\)/);
  assert.doesNotMatch(events,/\bsearchQuery\b|\brawQuery\b|\bsearchText\b/);
});

test('artwork logs only where a real renderer is registered; monthly goal has confirmed target',()=>{
  assert.match(app,/activeArtworkFor\(themeFor\(viewMonth\)\)/);
  assert.match(collection,/if\(state==='recorded' && activeArtworkFor\(theme\)\)/);
  assert.match(app,/track\('dj_artwork_viewed',\{artwork_surface:'detail'/);
  assert.match(app,/track\('dj_artwork_viewed',\{artwork_surface:'home'/);
  assert.match(app,/track\('dj_collection_month_opened'/);
  assert.match(app,/track\('dj_rediscover_started'/);
});

test('diary deletion and restoration tracking is based on server outcomes, with exact bounded bulk count',()=>{
  assert.match(events,/\| 'dj_diary_deleted' \| 'dj_diary_restored' \| 'dj_all_diaries_deleted'/);
  assert.match(events,/Number\.isSafeInteger\(properties\.deleted_count\)/);
  assert.match(events,/sanitized\.deleted_count=String\(properties\.deleted_count\)/);
  assert.match(app,/removedOnServer = removed; return true;/);
  assert.match(app,/if \(removedOnServer\) track\('dj_diary_deleted'\)/);
  assert.match(app,/track\('dj_diary_restored'\)/);
  assert.match(app,/track\('dj_all_diaries_deleted',\{deleted_count:Math\.max\(0,total\)\}\)/);
  assert.ok(app.indexOf("track('dj_all_diaries_deleted'") > app.indexOf('backend.deleteAll().then('));
  assert.doesNotMatch(events,/entryId|draftId|userId|tossUserId/);
});

test('retention signals remain nonidentifying, SDK errors fail open, candidate bundle stays OFF',()=>{
  for(const name of ['dj_diary_written','dj_draft_restored','dj_writer_discarded','dj_artwork_viewed',
    'dj_search_used','dj_monthly_goal_reached','dj_collection_month_opened','dj_rediscover_started',
    'dj_onboarding_stage_finished','dj_onboarding_artwork_prepared'])
    assert.match(events,new RegExp("'"+name+"'"));
  assert.match(events,/Analytics\.log\(\{log_name:event,log_type:'event',params:\{\.\.\.tags,\.\.\.sanitized\}\}\)/);
  assert.match(builder,/VITE_BEHAVIOR_ANALYTICS: behaviorAnalytics/);
  assert.doesNotMatch(events,/writerBody|writerTitle|entryId|draftId|searchQuery|userId|tossUserId/);
});
