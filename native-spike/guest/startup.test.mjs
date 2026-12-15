import test from 'node:test';
import assert from 'node:assert/strict';
import { createFirstVisit } from './startup.mjs';
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return {promise,resolve,reject};};
test('preparing local storage is single-flight; rendering and typing need not await it',async()=>{
  const gate=deferred();let opens=0, saved=0;
  const flow={open:async()=>{await gate.promise;},save:async r=>{saved++;return r;}};
  const visit=createFirstVisit(async()=>{opens++;return flow;});
  const init=visit.prepareLocal();
  assert.equal(init,visit.prepareLocal());
  const save=visit.save({id:'first'});
  await Promise.resolve();assert.equal(opens,1);assert.equal(saved,0);
  gate.resolve();assert.deepEqual(await save,{id:'first'});assert.equal(saved,1);
});
test('initialization failure allows retry, and save never bypasses failed storage',async()=>{
  let opens=0,saves=0;
  const visit=createFirstVisit(async()=>{opens++;if(opens===1)throw Error('unavailable');
    return {open:async()=>{},save:async r=>{saves++;return r;}};});
  await assert.rejects(visit.save({id:'first'}),/unavailable/);
  assert.equal(saves,0);
  assert.deepEqual(await visit.save({id:'first'}),{id:'first'});
  assert.equal(opens,2);assert.equal(saves,1);
});
test('storage acknowledgement is the only save barrier, not artwork or remote services',async()=>{
  const local=deferred(),art=deferred(),remote=deferred();
  const visit=createFirstVisit(async()=>({open:async()=>{},save:async()=>local.promise,markArtworkSeen:async()=>art.promise}));
  let done=false;
  const saving=visit.save({id:'first'}).then(v=>{done=true;return v;});
  await Promise.resolve();assert.equal(done,false);
  local.resolve('durably-saved');assert.equal(await saving,'durably-saved');
  // Neither optional work is resolved; no remote method even exists on the startup coordinator.
  assert.equal(done,true);assert.equal(visit.remote,undefined);
  art.resolve();remote.resolve();
});
