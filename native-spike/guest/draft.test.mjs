import test from 'node:test';
import assert from 'node:assert/strict';
import {createDraftStore,createVolatileDraftDriver,DRAFT_TTL_MS,sameDraftRecord} from './draft.mjs';
const guest=crypto.randomUUID(),now=1797436800000;
const make=(body='QA synthetic')=>({phase:'editing',updatedAt:now,record:{id:crypto.randomUUID(),entryDate:'2026-12-16',title:'QA title',body,createdAt:'2026-12-16T12:00:00.000Z',referencePrompt:'QA prompt'}});
test('independent draft restores title, prior date, prompt and stable id after process recreation',async()=>{
  const driver=createVolatileDraftDriver(),d=make(),store=createDraftStore(driver,guest,()=>now);
  d.record.entryDate='2026-12-15';
  assert.equal(await store.open(),null);await store.checkpoint(d);
  assert.deepEqual(await createDraftStore(driver,guest,()=>now+1).open(),d);
  assert.ok(sameDraftRecord(d.record,d.record));
});
test('exact 12h expiry uses last edit, tombstone survives restart and allows new draft',async()=>{
  const driver=createVolatileDraftDriver(),d=make(),store=createDraftStore(driver,guest,()=>now);
  await store.open();await store.checkpoint(d);
  const changed={...d,updatedAt:now+50,record:{...d.record,body:'latest'}};
  await store.checkpoint(changed);
  assert.deepEqual(await createDraftStore(driver,guest,()=>now+DRAFT_TTL_MS+49).open(),changed);
  const next=createDraftStore(driver,guest,()=>now+DRAFT_TTL_MS+50);
  assert.equal(await next.open(),null);assert.equal((await driver.read()).value.draft,null);
  await next.checkpoint(make('new'));assert.equal((await driver.read()).value.draft.record.body,'new');
});
test('pending never expires or changes; only exact confirmed id can clear',async()=>{
  const driver=createVolatileDraftDriver(),d=make(),store=createDraftStore(driver,guest);
  await store.checkpoint(d);
  const pending={...d,phase:'pending',updatedAt:now+5,record:{...d.record,createdAt:'2026-12-16T12:01:00.000Z'}};
  await store.checkpoint(pending);
  const next=createDraftStore(driver,guest,()=>now+2*DRAFT_TTL_MS);
  assert.deepEqual(await next.open(),pending);
  await assert.rejects(next.checkpoint({...pending,phase:'editing'}),/pending/);
  await assert.rejects(next.checkpoint({...pending,record:{...pending.record,body:'altered'}}),/pending/);
  await assert.rejects(next.clear(d.record.id),/refused/);
  await assert.rejects(next.clear(crypto.randomUUID(),true),/refused/);
  await next.checkpoint({...pending,updatedAt:now+100}); // exact replay, no rewrite
  await next.clear(d.record.id,true);assert.equal(await next.open(),null);
});
test('ack loss after successful CAS can replay without deleting a different draft',async()=>{
  const real=createVolatileDraftDriver(),d=make();let lose=true;
  const driver={read:real.read,async compareAndSwap(token,value){const result=await real.compareAndSwap(token,value);if(lose){lose=false;throw Error('lost_ack');}return result;}};
  const store=createDraftStore(driver,guest,()=>now);
  await store.open();await assert.rejects(store.checkpoint(d),/lost_ack/);
  await store.checkpoint({...d,record:{...d.record,body:'later'}});
  assert.equal((await store.open()).record.body,'later');
  const restarted=createDraftStore(driver,guest,()=>now);
  assert.equal((await restarted.open()).record.id,d.record.id);
});
test('stale concurrent writer refuses overwrite and clear',async()=>{
  const driver=createVolatileDraftDriver(),d=make(),a=createDraftStore(driver,guest),b=createDraftStore(driver,guest);
  await a.open();await b.open();await a.checkpoint(d);
  await assert.rejects(b.checkpoint(make('different')),/conflict/);
  await assert.rejects(b.clear(d.record.id),/conflict/);
  assert.deepEqual((await driver.read()).value.draft,d);
});
test('wrong guest, malformed schema, driver error all fail closed',async()=>{
  const driver=createVolatileDraftDriver(),d=make();
  await createDraftStore(driver,guest).checkpoint(d);
  await assert.rejects(createDraftStore(driver,crypto.randomUUID()).open(),/scope/);
  assert.deepEqual((await driver.read()).value.draft,d);
  let writes=0;
  const corrupt=createDraftStore({async read(){return {token:'x',value:{version:2,guest}};},async compareAndSwap(){writes++;return true;}},guest);
  await assert.rejects(corrupt.checkpoint(d),/schema/);assert.equal(writes,0);
  const unreadable=createDraftStore({async read(){throw Error('disk');},async compareAndSwap(){writes++;return true;}},guest);
  await assert.rejects(unreadable.checkpoint(d),/disk/);assert.equal(writes,0);
});
test('title-only draft accepted, blank pending and invalid date rejected',async()=>{
  const driver=createVolatileDraftDriver(),d=make(''),store=createDraftStore(driver,guest);
  await store.checkpoint(d);
  await assert.rejects(store.checkpoint({...d,phase:'pending'}),/invalid_draft/);
  await assert.rejects(store.checkpoint({...d,record:{...d.record,entryDate:'2026-02-30'}}),/invalid_draft/);
  assert.deepEqual((await driver.read()).value.draft,d);
});
test('failed pre-commit checkpoint does not authorize writing a diary',async()=>{
  const real=createVolatileDraftDriver(),draft=make();let commitCalls=0;
  const store=createDraftStore({read:real.read,async compareAndSwap(){throw Error('storage_full');}},guest);
  const submit=async()=>{await store.checkpoint({...draft,phase:'pending'});commitCalls++;};
  await assert.rejects(submit(),/storage_full/);assert.equal(commitCalls,0);
});
