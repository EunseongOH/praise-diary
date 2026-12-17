// CI only: create and destroy a dedicated new simulator, never touch physical devices or an existing simulator.
import {execFileSync} from 'node:child_process';
import {readFileSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const app=resolve(process.argv[2]??'');
assert.ok(app.endsWith('/App.app')&&existsSync(join(app,'Info.plist')),'Expected the built QA simulator App.app');
const pkg='com.dajeongrok.spike';
const plist=execFileSync('/usr/libexec/PlistBuddy',['-c','Print CFBundleIdentifier',join(app,'Info.plist')],{encoding:'utf8'}).trim();
assert.equal(plist,pkg,'Refusing any non-QA bundle');
const sim=(...args)=>execFileSync('xcrun',['simctl',...args],{encoding:'utf8',timeout:240000,maxBuffer:8*1024*1024}).trim();
const runtimes=JSON.parse(sim('list','runtimes','-j')).runtimes
  .filter(r=>r.isAvailable&&r.identifier.includes('.iOS-')).sort((a,b)=>b.version.localeCompare(a.version,undefined,{numeric:true}));
assert.ok(runtimes.length,'No available iOS simulator runtime; persistence test cannot run');
const runtime=runtimes[0];
const types=JSON.parse(sim('list','devicetypes','-j')).devicetypes.filter(t=>t.name.startsWith('iPhone'));
const supported=new Set((runtime.supportedDeviceTypes??[]).map(t=>t.identifier));
const candidates=types.filter(t=>!supported.size||supported.has(t.identifier));
const selected=candidates.find(t=>t.name==='iPhone 16')??candidates.find(t=>t.name==='iPhone 17')??candidates.at(-1);
assert.ok(selected,'No supported iPhone simulator device type');
const run=randomUUID();
const udid=sim('create','DajeongrokQA-'+run,selected.identifier,runtime.identifier);
assert.match(udid,/^[0-9a-f-]{36}$/i);
const pause=ms=>new Promise(r=>setTimeout(r,ms));
try {
  sim('boot',udid);
  sim('bootstatus',udid,'-b');
  sim('install',udid,app);
  const container=sim('get_app_container',udid,pkg,'data');
  assert.ok(container.includes('/data/Containers/Data/Application/'),'Unexpected simulator data container');
  const testDir=join(container,'Library','Application Support','DajeongrokNativeSelfTest-'+run);
  const result=join(testDir,'result.txt');
  const first=join(testDir,'guest-first-v1.enc'),journal=join(testDir,'guest-journal-v1.enc');
  async function phase(name){
    // Each launch runs a new native process, not the previous WebView/session.
    if(name!=='write')sim('terminate',udid,pkg);
    sim('launch',udid,pkg,'--dj-store-run='+run,'--dj-store-phase='+name);
    const end=Date.now()+60000;
    while(Date.now()<end){
      if(existsSync(result)){
        const status=readFileSync(result,'utf8');
        if(status==='FAIL:'+name||status.startsWith('FAIL:'+name+':'))throw Error('Native storage self-test failed: '+status);
        if(status==='PASS:'+name){console.log('iOS simulator native storage '+name+' PASS');return;}
      }
      await pause(500);
    }
    throw Error('No native self-test result: '+name);
  }
  await phase('write');
  const a=readFileSync(first),b=readFileSync(journal),draft=join(testDir,'guest-draft-v1.enc'),d=readFileSync(draft);
  assert.ok(a.subarray(0,6).equals(Buffer.from('DJIOS1'))&&b.subarray(0,6).equals(Buffer.from('DJIOS1'))&&d.subarray(0,6).equals(Buffer.from('DJIOS1')));
  for(const needle of ['QA iOS first synthetic 5811','QA iOS same day synthetic 5812','QA iOS prior day synthetic 5813']){
    assert.ok(!a.includes(Buffer.from(needle))&&!b.includes(Buffer.from(needle))&&!d.includes(Buffer.from(needle)),'Plaintext payload in encrypted snapshot');
  }
  await phase('read');
  assert.deepEqual(readFileSync(first),a);assert.deepEqual(readFileSync(journal),b);assert.deepEqual(readFileSync(draft),d);
  await phase('corrupt-draft');
  assert.equal(readFileSync(draft,'utf8'),'corrupt');assert.deepEqual(readFileSync(first),a);assert.deepEqual(readFileSync(journal),b);
  await phase('corrupt-journal');
  assert.equal(readFileSync(journal,'utf8'),'corrupt');assert.deepEqual(readFileSync(first),a);
  await phase('corrupt-first');
  assert.equal(readFileSync(first,'utf8'),'corrupt');
  console.log('iOS native Keychain/CryptoKit storage, process death, idempotency, scope and fail-closed corruption checks PASS. No physical-device or UI-bridge claim.');
}finally{
  try{sim('terminate',udid,pkg);}catch{}
  try{sim('shutdown',udid);}catch{}
  try{sim('delete',udid);}catch{}
}
