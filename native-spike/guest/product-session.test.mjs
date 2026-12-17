import test from 'node:test';
import assert from 'node:assert/strict';
import {firstRecordFlow} from './first-record.mjs';
import {createJournal} from './journal.mjs';
import {createProductSession,createVolatileJournalDriver} from './product-session.mjs';
const row=(body='QA',entryDate='2026-12-16')=>({id:crypto.randomUUID(),entryDate,title:'',body,createdAt:'2026-12-16T12:00:00.000Z'});
function fixture(driver=createVolatileJournalDriver()){
  let value=null,token=null,firstWrites=0;
  const flow=firstRecordFlow({
    async read(){return {token,value:structuredClone(value)};},
    async compareAndSwap(expected,next){if(expected!==token)return false;value=structuredClone(next);token=crypto.randomUUID();return true;}
  });
  const visit={current:()=>flow.open(),save:r=>{firstWrites++;return flow.save(r);}};
  return {visit,driver,session:createProductSession(visit,(guest,seed)=>createJournal(driver,guest,seed)),firstWrites:()=>firstWrites};
}
test('first save and later saves share one journal, without rewriting original vault',async()=>{
  const f=fixture(),a=row(),b=row('same day'),c=row('prior day','2026-12-15');
  assert.deepEqual(await f.session.open(),{kind:'empty'});
  assert.deepEqual(await f.session.save(a),{kind:'ready',entries:[a]});
  await f.session.save(b);await f.session.save(c);
  assert.deepEqual(await f.session.open(),{kind:'ready',entries:[a,b,c]});
  assert.equal(f.firstWrites(),1);
  assert.deepEqual((await f.visit.current()).firstRecord,a);
});
test('first record durable even when journal fails; recovery never synthesizes empty journal',async()=>{
  const driver=createVolatileJournalDriver(),append=driver.append;driver.append=async()=>{throw Error('disk');};
  const f=fixture(driver),a=row();
  assert.deepEqual(await f.session.save(a),{kind:'first-saved',record:a});
  assert.deepEqual(await f.session.open(),{kind:'first-saved',record:a});
  driver.append=append;
  assert.deepEqual(await f.session.open(),{kind:'ready',entries:[a]});
});
test('additional write acknowledgement loss preserves immutable id and never duplicates',async()=>{
  const f=fixture(),a=row(),b=row('later');
  await f.session.save(a);
  const append=f.driver.append;let fail=true;
  f.driver.append=async opts=>{const v=await append(opts);if(fail){fail=false;throw Error('lost');}return v;};
  await assert.rejects(f.session.save(b),/lost/);
  assert.deepEqual(await f.session.save(b),{kind:'ready',entries:[a,b]});
  assert.equal(f.firstWrites(),1);
});
test('initial read error is not an empty reading; no write is attempted',async()=>{
  let writes=0;
  const session=createProductSession({async current(){throw Error('unreadable');},async save(){writes++;}},()=>{throw Error('must not run');});
  await assert.rejects(session.open(),/unreadable/);
  await assert.rejects(session.save(row()),/unreadable/);
  assert.equal(writes,0);
});
test('different first-record payload with same id is never accepted and source stays intact',async()=>{
  const f=fixture(),a=row();await f.session.save(a);
  await assert.rejects(f.session.save({...a,body:'changed'}),/first_record_already_saved/);
  assert.deepEqual((await f.visit.current()).firstRecord,a);
});
test('volatile adapter is scoped and does not survive a new instance',async()=>{
  const a=createVolatileJournalDriver(),guest=crypto.randomUUID(),other=crypto.randomUUID();
  const r=row();await a.append({guest,record:r});
  await assert.rejects(a.list({guest:other}),/guest_scope_changed/);
  await assert.rejects(createVolatileJournalDriver().list({guest}),/guest_scope_changed/);
});
