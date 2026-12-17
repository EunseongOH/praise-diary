import test from 'node:test';
import assert from 'node:assert/strict';
import {createJournal} from './journal.mjs';
const guest=crypto.randomUUID();
const record=(body='QA synthetic',date='2026-12-16')=>({id:crypto.randomUUID(),entryDate:date,title:'',body,createdAt:'2026-12-16T10:00:00.000Z'});
function fake(){
  const rows=new Map();let owner;
  return {
    rows,
    async list({guest}){if(guest!==owner)throw Error('scope');return {records:[...rows.values()]};},
    async append({guest,record}){
      owner??=guest;if(guest!==owner)throw Error('scope');
      const prev=rows.get(record.id);if(prev&&JSON.stringify(prev)!==JSON.stringify(record))throw Error('conflict');
      if(!prev)rows.set(record.id,structuredClone(record));
      return {inserted:!prev,records:[...rows.values()]};
    }
  };
}
test('first-record copy is non-destructive, repeatable; additional same-day and prior-day records stay independent',async()=>{
  const first=record(),second=record('same day'),third=record('earlier','2026-12-15'),driver=fake();
  const initial=structuredClone(first);
  const journal=createJournal(driver,guest,first);
  assert.deepEqual(await journal.open(),[first]);
  await Promise.all([journal.append(second),journal.append(third)]);
  assert.deepEqual(await createJournal(driver,guest,first).open(),[first,second,third]);
  assert.deepEqual(await journal.append(second),[first,second,third]);
  assert.deepEqual(first,initial);
});
test('reject same id with different payload and another guest; leave all originals',async()=>{
  const first=record(),driver=fake(),journal=createJournal(driver,guest,first);
  await journal.open();
  await assert.rejects(journal.append({...first,body:'changed'}),/conflict/);
  await assert.rejects(createJournal(driver,crypto.randomUUID(),first).open(),/scope/);
  assert.deepEqual(await journal.open(),[first]);
});
test('lost commit response retries same id without duplicate',async()=>{
  const first=record(),second=record('retry'),driver=fake(),journal=createJournal(driver,guest,first);
  await journal.open();
  const append=driver.append;let fail=true;
  driver.append=async args=>{const response=await append(args);if(fail){fail=false;throw Error('response_lost');}return response;};
  await assert.rejects(journal.append(second),/response_lost/);
  assert.deepEqual(await journal.append(second),[first,second]);
});
test('invalid date, duplicate response or missing durable confirmation fail closed',async()=>{
  const first=record(),driver=fake(),journal=createJournal(driver,guest,first);
  await journal.open();
  await assert.rejects(journal.append(record('bad','2026-02-30')),/invalid_journal_record/);
  driver.list=async()=>({records:[first,first]});await assert.rejects(journal.open(),/duplicate_journal_id/);
  driver.append=async()=>({inserted:true,records:[first]});await assert.rejects(journal.append(record()),/journal_commit_not_confirmed/);
});
test('source disappearing from response is not treated as successful import',async()=>{
  const first=record(),driver=fake(),journal=createJournal(driver,guest,first);
  await journal.open();driver.list=async()=>({records:[]});
  await assert.rejects(journal.open(),/journal_commit_not_confirmed/);
});
