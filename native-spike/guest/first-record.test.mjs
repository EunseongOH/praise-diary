import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptedVault } from './vault.mjs';
import { firstRecordFlow } from './first-record.mjs';

const key = () => crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
function memoryRaw() {
  let current=null, fail=false;
  return { async read(){return current;},async compareAndSwap(expected,next){
    if(fail) throw Error('disk_full');
    if(current!==expected)return false;current=next;return true;
  },failWrites(value){fail=value;},tamper(value){current=value;} };
}
const record = (patch={}) => ({id:crypto.randomUUID(),entryDate:'2026-12-16',title:'가상 제목',body:'가상 칭찬 문장',createdAt:'2026-12-16T00:00:00Z',...patch});
async function setup() {
  const raw=memoryRaw(), k=await key(), vault=encryptedVault(raw,k), flow=firstRecordFlow(vault);
  return {raw,k,vault,flow,state:await flow.open()};
}
test('concurrent first open has one persistent guest and installation id',async()=>{
  const raw=memoryRaw(),k=await key(),a=firstRecordFlow(encryptedVault(raw,k)),b=firstRecordFlow(encryptedVault(raw,k));
  const states=await Promise.all([a.open(),b.open(),a.open()]);
  assert.equal(new Set(states.map(s=>s.localGuestId)).size,1);
  assert.equal(new Set(states.map(s=>s.installationId)).size,1);
  assert.notEqual(states[0].installationId,states[0].localGuestId);
});
test('no prompt before durable save and artwork; re-open retains data and identity',async()=>{
  const {raw,k,flow,state}=await setup(), r=record();
  assert.equal(flow.shouldOfferLink(state),false);
  await assert.rejects(flow.markArtworkSeen(),/record_not_saved/);
  const saved=await flow.save(r);assert.equal(flow.shouldOfferLink(saved),false);
  const seen=await flow.markArtworkSeen();assert.equal(flow.shouldOfferLink(seen),true);
  const reopened=await firstRecordFlow(encryptedVault(raw,k)).open();
  assert.equal(reopened.localGuestId,state.localGuestId);
  assert.deepEqual(reopened.firstRecord,r);
  assert.equal(reopened.artworkSeen,true);
  const stored=await raw.read();assert.ok(!stored.includes(r.body)&&!stored.includes(r.title)&&!stored.includes(state.localGuestId));
});
test('retry exact first save is idempotent; concurrent competing records cannot overwrite',async()=>{
  const {flow}=await setup(),r=record();
  const [a,b]=await Promise.all([flow.save(r),flow.save(r)]);
  assert.equal(a.revision,b.revision);
  await assert.rejects(flow.save(record()),/first_record_already_saved/);
  assert.deepEqual((await flow.open()).firstRecord,r);
  const x=await setup();const results=await Promise.allSettled([x.flow.save(record()),x.flow.save(record())]);
  assert.equal(results.filter(v=>v.status==='fulfilled').length,1);
});
test('disk failure does not acknowledge save or trigger login',async()=>{
  const {raw,flow}=await setup();raw.failWrites(true);
  await assert.rejects(flow.save(record()),/disk_full/);
  raw.failWrites(false);const s=await flow.open();
  assert.equal(s.firstRecord,null);assert.equal(flow.shouldOfferLink(s),false);
});
test('dismiss or existing-account merge prompt preserves record and identity',async()=>{
  const {flow,state}=await setup(),r=record();
  await flow.save(r);await flow.markArtworkSeen();
  const dismissed=await flow.dismissLink();
  assert.equal(flow.shouldOfferLink(dismissed),false);assert.deepEqual(dismissed.firstRecord,r);
  const pending=await flow.markMergeRequired();
  assert.equal(pending.accountUid,null);assert.equal(pending.localGuestId,state.localGuestId);
  assert.deepEqual(pending.firstRecord,r);
});
test('mismatched receipt cannot change state; correct mock receipt idempotent and retains record',async()=>{
  const {flow,state}=await setup(),r=record();
  await flow.save(r);await flow.markArtworkSeen();
  const receipt={localGuestId:state.localGuestId,recordId:r.id,accountUid:'example_member'};
  await assert.rejects(flow.acceptCommittedBackup({...receipt,localGuestId:crypto.randomUUID()}),/backup_receipt_mismatch/);
  await assert.rejects(flow.acceptCommittedBackup({...receipt,recordId:crypto.randomUUID()}),/backup_receipt_mismatch/);
  assert.equal((await flow.open()).accountUid,null);
  const linked=await flow.acceptCommittedBackup(receipt),retry=await flow.acceptCommittedBackup(receipt);
  assert.equal(linked.revision,retry.revision);assert.deepEqual(linked.firstRecord,r);
  assert.equal(linked.accountUid,'example_member');
  await assert.rejects(flow.acceptCommittedBackup({...receipt,accountUid:'another_member'}),/account_already_linked/);
});
test('wrong key or tampering fails closed; existing ciphertext is not replaced',async()=>{
  const {raw,flow}=await setup();await flow.save(record());
  const original=await raw.read();
  await assert.rejects(firstRecordFlow(encryptedVault(raw,await key())).open(),/vault_unreadable/);
  assert.equal(await raw.read(),original);
  const e=JSON.parse(original);e.ct=(e.ct[0]==='A'?'B':'A')+e.ct.slice(1);raw.tamper(JSON.stringify(e));
  const corrupt=await raw.read();
  await assert.rejects(flow.open(),/vault_unreadable/);assert.equal(await raw.read(),corrupt);
});
test('impossible date and blank body are refused without mutation',async()=>{
  const {flow}=await setup();
  assert.throws(()=>flow.save(record({entryDate:'2026-02-30'})),/invalid_first_record/);
  assert.throws(()=>flow.save(record({body:'  '})),/invalid_first_record/);
  assert.equal((await flow.open()).firstRecord,null);
});
