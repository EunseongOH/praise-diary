import test from 'node:test';
import assert from 'node:assert/strict';
import {selectQAStorage} from './storage-mode.mjs';
test('native plugin missing or rejecting on iOS/Android never falls through to volatile storage',async()=>{
  for(const platform of ['ios','android']){
    let fallback=0;
    const web=()=>{fallback++;return 'volatile';};
    assert.throws(()=>selectQAStorage(platform,()=>{throw Error('no plugin');},web),/no plugin/);
    await assert.rejects(selectQAStorage(platform,async()=>{throw Error('locked');},web),/locked/);
    assert.equal(fallback,0);
  }
});
test('only actual web receives volatile storage; unknown platform rejected',()=>{
  let native=0,web=0;
  const a=()=>{native++;return 'native';},b=()=>{web++;return 'volatile';};
  assert.equal(selectQAStorage('ios',a,b),'native');
  assert.equal(selectQAStorage('android',a,b),'native');
  assert.equal(selectQAStorage('web',a,b),'volatile');
  assert.throws(()=>selectQAStorage('unknown',a,b),/unsupported/);
  assert.deepEqual([native,web],[2,1]);
});
