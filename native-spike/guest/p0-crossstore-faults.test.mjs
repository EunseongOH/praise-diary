import test from 'node:test';
import assert from 'node:assert/strict';
import {firstRecordFlow} from './first-record.mjs';
import {createJournal} from './journal.mjs';
import {createProductSession,createVolatileJournalDriver} from './product-session.mjs';
import {createDraftStore,createVolatileDraftDriver,sameDraftRecord,DRAFT_TTL_MS} from './draft.mjs';
const time=1797436800000;
const row=(body='QA synthetic')=>({id:crypto.randomUUID(),entryDate:'2026-12-16',title:'QA title',body,createdAt:'2026-12-16T12:00:00.000Z',referencePrompt:'QA question'});
async function fixture(seed=true){
  let value=null,token=null;
  const firstDriver={async read(){return {token,value:structuredClone(value)}},async compareAndSwap(expected,next){if(expected!==token)return false;value=structuredClone(next);token=crypto.randomUUID();return true;}};
  const journalDriver=createVolatileJournalDriver(),draftDriver=createVolatileDraftDriver();
  function product(){
    const flow=firstRecordFlow(firstDriver);
    const visit={current:()=>flow.open(),save:r=>flow.save(r)};
    return createProductSession(visit,(guest,seed)=>createJournal(journalDriver,guest,seed));
  }
  const flow=firstRecordFlow(firstDriver),state=await flow.open();
  const first=row('QA seed'),session=product();
  if(seed)await session.save(first);
  const draft=(now=time,driver=draftDriver)=>createDraftStore(driver,state.localGuestId,()=>now);
  return {first,product,draft,firstDriver,journalDriver,draftDriver,firstSource:()=>structuredClone(value)};
}
const pending=r=>({phase:'pending',updatedAt:time,record:r});
test('crash after pending checkpoint before journal write: no auto-save, explicit exact retry once',async()=>{
  const f=await fixture(),r=row('QA pending not submitted'),original=f.firstSource();
  await f.draft().checkpoint(pending(r));
  const reopenedDraft=f.draft(time+DRAFT_TTL_MS+1),reopenedProduct=f.product();
  assert.deepEqual(await reopenedDraft.open(),pending(r));
  assert.deepEqual((await reopenedProduct.open()).entries,[f.first]);
  await assert.rejects(reopenedDraft.clear(r.id),/refused/);
  assert.deepEqual((await reopenedProduct.save(r)).entries,[f.first,r]);
  await reopenedDraft.clear(r.id,true);
  assert.equal(await f.draft().open(),null);
  assert.deepEqual((await f.product().open()).entries,[f.first,r]);
  assert.deepEqual(f.firstSource(),original);
});
test('crash after journal commit and lost response: exact record survives and pending can reconcile without append',async()=>{
  const f=await fixture(),r=row('QA lost commit acknowledgement'),original=f.firstSource();
  await f.draft().checkpoint(pending(r));
  const append=f.journalDriver.append;let lost=false,additionalAttempts=0;
  f.journalDriver.append=async opts=>{const result=await append(opts);if(opts.record.id===r.id){additionalAttempts++;if(!lost){lost=true;throw Error('lost_ack')}}return result;};
  await assert.rejects(f.product().save(r),/lost_ack/);
  const d=f.draft(time+DRAFT_TTL_MS+1);const saved=await f.product().open();
  const recovered=await d.open();
  assert.equal(recovered.phase,'pending');
  assert.equal(saved.entries.filter(v=>sameDraftRecord(v,recovered.record)).length,1);
  // Model the app's proven exact-match reconciliation after process recreation.
  await d.clear(r.id,true);
  assert.equal(additionalAttempts,1);
  assert.equal(await f.draft().open(),null);
  assert.deepEqual((await f.product().open()).entries,[f.first,r]);
  assert.deepEqual(f.firstSource(),original);
});
test('clear commit acknowledgement lost: journal intact, restart observes tombstone',async()=>{
  const f=await fixture(),r=row('QA clear ack lost'),original=f.firstSource();
  const real=f.draftDriver;
  const driver={read:real.read,async compareAndSwap(token,next){const result=await real.compareAndSwap(token,next);if(next.draft===null)throw Error('clear_ack_lost');return result}};
  const draft=f.draft(time,driver);await draft.checkpoint(pending(r));
  await f.product().save(r);
  await assert.rejects(draft.clear(r.id,true),/clear_ack_lost/);
  assert.equal(await f.draft().open(),null);
  assert.deepEqual((await f.product().open()).entries,[f.first,r]);
  assert.deepEqual(f.firstSource(),original);
});
test('commit fails before journal append: pending preserved and original record bytes unchanged',async()=>{
  const f=await fixture(),r=row('QA write unavailable'),original=f.firstSource();
  await f.draft().checkpoint(pending(r));
  const append=f.journalDriver.append;f.journalDriver.append=async opts=>{if(opts.record.id===r.id)throw Error('disk_full');return append(opts)};
  await assert.rejects(f.product().save(r),/disk_full/);
  assert.deepEqual(await f.draft(time+DRAFT_TTL_MS+1).open(),pending(r));
  assert.deepEqual((await f.product().open()).entries,[f.first]);
  assert.deepEqual(f.firstSource(),original);
});

test('first save durable CAS but response lost: original is recovered, journal seed is copied once',async()=>{
  const f=await fixture(false),r=f.first;
  await f.draft().checkpoint(pending(r));
  const compare=f.firstDriver.compareAndSwap;let firstCommitCalls=0;
  f.firstDriver.compareAndSwap=async(expected,next)=>{
    const ok=await compare(expected,next);
    if(ok&&next.firstRecord){firstCommitCalls++;throw Error('first_ack_lost')}
    return ok;
  };
  await assert.rejects(f.product().save(r),/first_ack_lost/);
  const original=f.firstSource();
  const append=f.journalDriver.append;let unavailable=true;
  f.journalDriver.append=async opts=>{if(unavailable)throw Error('journal_unavailable');return append(opts)};
  const draft=f.draft(time+DRAFT_TTL_MS+1);
  const recovered=await draft.open(),read=await f.product().open();
  assert.deepEqual(read,{kind:'first-saved',record:r});
  assert.equal(sameDraftRecord(read.record,recovered.record),true);
  // The first record itself is proven durable even while journal availability is separate.
  await draft.clear(r.id,true);
  unavailable=false;
  assert.deepEqual((await f.product().open()).entries,[r]);
  assert.equal(firstCommitCalls,1);
  assert.deepEqual(f.firstSource(),original);
  assert.equal(await f.draft().open(),null);
});
test('same id and different payload does not authorize draft cleanup or overwrite',async()=>{
  const f=await fixture(),r=row('QA committed original');
  await f.product().save(r);
  const changed={...r,body:'QA conflicting payload'},original=f.firstSource();
  await f.draft().checkpoint(pending(changed));
  const d=f.draft(),read=await f.product().open(),recovered=await d.open();
  const existing=read.entries.find(v=>v.id===recovered.record.id);
  assert.ok(existing);
  assert.equal(sameDraftRecord(existing,recovered.record),false);
  // A caller must not pass confirmed=true on ID match alone.
  await assert.rejects(f.product().save(changed),/record_conflict/);
  await assert.rejects(d.clear(changed.id),/refused/);
  assert.deepEqual(await f.draft().open(),pending(changed));
  assert.deepEqual((await f.product().open()).entries,[f.first,r]);
  assert.deepEqual(f.firstSource(),original);
});
