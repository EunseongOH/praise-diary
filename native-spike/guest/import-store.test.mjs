import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,readFileSync,rmSync,readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { openImportStore } from './import-store.mjs';
const account={uid:'member_a',ownerEpoch:1,contentEpoch:1};
const other={...account,uid:'member_b'};
const newer={...account,contentEpoch:2};
const record={id:'entry_a',entryDate:'2026-12-16',title:'synthetic_title_8967',body:'synthetic_private_body_8967',createdAt:'2026-12-16T00:00:00Z'};
const input={guest:'guest_a',recordId:record.id,mutationId:'mutation_a',scope:account,confirmed:true};
const receipt={mutationId:'mutation_a',sourceRecordId:record.id,entryId:'server_entry_a',revision:1,artworkExcluded:false};
function fixture(t){
  const dir=mkdtempSync(path.join(tmpdir(),'dj-import-')),file=path.join(dir,'local.sqlite'),key=randomBytes(32);
  let store=openImportStore(file,key);
  t.after(()=>{try{store.close();}catch{}rmSync(dir,{recursive:true,force:true});});
  return {get store(){return store;},dir,file,key,reopen(k=key){store.close();store=openImportStore(file,k);return store;}};
}
test('guest record survives reopening and no private text exists in database or WAL',t=>{
  const f=fixture(t);f.store.saveGuest('guest_a',record);
  for(const name of readdirSync(f.dir)){
    const contents=readFileSync(path.join(f.dir,name));assert.ok(!contents.includes(Buffer.from(record.body)));assert.ok(!contents.includes(Buffer.from(record.title)));
  }
  assert.deepEqual(f.reopen().readGuest('guest_a',record.id),record);
  assert.equal(f.store.saveGuest('guest_a',record),false);
  assert.throws(()=>f.store.saveGuest('guest_a',{...record,body:'different'}),/record_conflict/);
});
test('no import without consent; retries keep one mutation; queue survives reopening',t=>{
  const f=fixture(t),s=f.store;s.saveGuest('guest_a',record);
  assert.throws(()=>s.prepareImport({...input,confirmed:false}),/invalid_import/);
  assert.equal(s.prepareImport(input),'mutation_a');
  assert.equal(s.prepareImport({...input,mutationId:'retry_id'}),'mutation_a');
  assert.deepEqual(f.reopen().pending(account),[{mutationId:'mutation_a',guest:'guest_a',record}]);
});
test('account switching cannot leak pending records or rebind existing import',t=>{
  const {store:s}=fixture(t);s.saveGuest('guest_a',record);s.prepareImport(input);
  assert.deepEqual(s.pending(other),[]);
  assert.throws(()=>s.prepareImport({...input,scope:other}),/scope_conflict/);
  assert.throws(()=>s.acknowledge(other,receipt),/receipt_mismatch/);
});
test('delete-all epoch change quarantines old pending mutations and refuses late ack',t=>{
  const {store:s}=fixture(t);s.saveGuest('guest_a',record);s.prepareImport(input);
  assert.deepEqual(s.pending(newer),[]);assert.equal(s.quarantineOldEpochs(newer),1);
  assert.deepEqual(s.pending(account),[]);assert.equal(s.status(account,'mutation_a').reason,'epoch_changed');
  assert.throws(()=>s.acknowledge(account,receipt),/import_blocked/);
  assert.throws(()=>s.prepareImport({...input,scope:newer}),/scope_conflict/);
});
test('ack is scoped, idempotent and retains original on revision or date conflict',t=>{
  const f=fixture(t),s=f.store;s.saveGuest('guest_a',record);s.prepareImport(input);
  assert.throws(()=>s.acknowledge(account,{...receipt,sourceRecordId:'different'}),/receipt_mismatch/);
  assert.equal(s.acknowledge(account,receipt),true);
  assert.equal(f.reopen().acknowledge(account,receipt),false);
  assert.throws(()=>f.store.acknowledge(account,{...receipt,entryId:'different'}),/receipt_conflict/);
  assert.deepEqual(f.store.pending(account),[]);assert.deepEqual(f.store.readGuest('guest_a',record.id),record);
  const second={...record,id:'entry_b'};f.store.saveGuest('guest_a',second);
  f.store.prepareImport({...input,recordId:second.id,mutationId:'mutation_b'});
  f.store.block(account,'mutation_b','date_not_allowed');
  assert.deepEqual(f.store.pending(account),[]);assert.deepEqual(f.store.readGuest('guest_a',second.id),second);
});
test('wrong encryption key fails closed',t=>{
  const f=fixture(t);f.store.saveGuest('guest_a',record);f.reopen(randomBytes(32));
  assert.throws(()=>f.store.readGuest('guest_a',record.id),/unreadable_payload/);
  assert.throws(()=>f.store.saveGuest('guest_a',record),/unreadable_payload/);
  assert.deepEqual(f.reopen().readGuest('guest_a',record.id),record);
});
