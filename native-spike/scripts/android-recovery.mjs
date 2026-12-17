// Disposable emulator only. CDP page target, rather than Chromium's browser-level endpoint:
// Android WebView does not necessarily expose /json/version with a browser WebSocket.
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const pkg='com.dajeongrok.spike', component=pkg+'/.MainActivity';
const dir=fileURLToPath(new URL('../qa-apk/',import.meta.url));
const raw=(...args)=>execFileSync('adb',args,{encoding:'utf8',timeout:30000}).trim();
const devices=raw('devices').split('\n').slice(1).filter(line=>line.trim());
assert.equal(devices.length,1,'requires exactly one disposable device');
const serial=devices[0].split(/\s+/)[0];
assert.match(serial,/^emulator-\d+$/,'refusing physical device');
const adb=(...args)=>raw('-s',serial,...args);
const binary=(...args)=>execFileSync('adb',['-s',serial,...args],{timeout:30000,maxBuffer:8*1024*1024});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
assert.equal(adb('shell','getprop','ro.kernel.qemu'),'1','refusing non-emulator');
assert.equal(adb('shell','getprop','sys.boot_completed'),'1');
const apk=readdirSync(dir).filter(f=>f.endsWith('.apk'));
assert.equal(apk.length,1);
assert.match(adb('install','-r',path.join(dir,apk[0])),/Success/);
assert.equal(adb('shell','pm','clear',pkg),'Success');
const marker='QA offline recovery synthetic record 7391';
const second='QA same day synthetic 7392', third='QA earlier synthetic 7393', fourth='QA shared writer synthetic 7394';
function pageClient(url){
  return new Promise((resolve,reject)=>{
    const ws=new WebSocket(url), pending=new Map();let next=1;
    const connectTimer=setTimeout(()=>{ws.close();reject(Error('page websocket timeout'));},5000);
    ws.addEventListener('message',e=>{
      const response=JSON.parse(e.data);const p=pending.get(response.id);if(!p)return;
      pending.delete(response.id);clearTimeout(p.timer);
      if(response.error)p.reject(Error(response.error.message));else p.resolve(response.result);
    });
    ws.addEventListener('close',()=>{clearTimeout(connectTimer);for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('page websocket closed'));}pending.clear();});
    ws.addEventListener('error',()=>{clearTimeout(connectTimer);reject(Error('page websocket error'));});
    ws.addEventListener('open',()=>{
      clearTimeout(connectTimer);
      resolve({
        close:()=>ws.close(),
        async evaluate(expression){
          const id=next++;
          const result=await new Promise((resolve,reject)=>{
            const timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP evaluation timeout'));},5000);
            pending.set(id,{resolve,reject,timer});
            ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}}));
          });
          if(result.exceptionDetails)throw Error('page evaluation failed');
          return result.result.value;
        }
      });
    },{once:true});
  });
}
async function connect(launch=true,filename){
  const started=launch?adb('shell','am','start','-W','-n',component):'existing activity';
  if(/Error:|Exception/.test(started))throw Error('QA activity failed to start: '+started);
  let last='not started';
  for(let i=0;i<60;i++){
    let page;
    try{
      const pid=adb('shell','pidof',pkg).split(/\s+/)[0];
      assert.match(pid,/^\d+$/);
      // No /proc/net/unix assumption; some Android builds deny shell access.
      adb('forward','tcp:9227','localabstract:webview_devtools_remote_'+pid);
      const targets=await fetch('http://127.0.0.1:9227/json/list',{signal:AbortSignal.timeout(2000)}).then(r=>r.json());
      const target=targets.find(t=>t.type==='page'&&/^https?:\/\/localhost(?::\d+)?(?:\/|$)/.test(t.url)&&t.webSocketDebuggerUrl&&(!filename||new URL(t.url).pathname.endsWith("/"+filename)));
      if(!target)throw Error('localhost page target absent');
      const url=new URL(target.webSocketDebuggerUrl);
      url.hostname='127.0.0.1';url.port='9227';
      page=await pageClient(url.toString());
      await page.evaluate('document.readyState');
      return page;
    }catch(e){page?.close();last=String(e.message).slice(0,200);}
    await pause(1000);
  }
  console.error('QA activity start status:',started);
  console.error('Last CDP connection failure:',last);
  // Diagnostics are limited to synthetic debug QA app/process, not device-wide logs.
  try{const pid=adb('shell','pidof',pkg).split(/\s+/)[0];if(/^\d+$/.test(pid))console.error(adb('logcat','-d','--pid='+pid,'-t','100').slice(-6000));}catch{}
  throw Error('debug WebView page target unavailable');
}
let page;
const testId=id=>'[data-testid="'+id+'"]';
const exists=selector=>'!!document.querySelector('+JSON.stringify(selector)+')';
async function wait(expression, label, timeout=25000){
  const end=Date.now()+timeout;
  while(Date.now()<end){if(await page.evaluate(expression))return;await pause(250);}
  throw Error('Timed out: '+label);
}
async function open(filename, selector){
  // In-page navigation can tear down the Runtime execution context. Do not await that navigation.
  await page.evaluate('setTimeout(()=>location.href='+JSON.stringify('./'+filename)+',50);true');
  await pause(500);
  // Reconnect after navigation to avoid relying on a page WebSocket across WebView renderer swaps.
  page.close();page=await connect(false,filename);
  await wait(exists(selector),filename);
}
async function fill(selector,value){
  const ok=await page.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e||e.readOnly||e.disabled)return false;
    const proto=e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true;})()`);
  assert.equal(ok,true,'input unavailable');
}
async function click(selector){
  await wait(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});return !!e&&!e.disabled;})()`,selector);
  assert.equal(await page.evaluate(`document.querySelector(${JSON.stringify(selector)}).click();true`),true);
}
const content=(selector,value)=>`document.querySelector(${JSON.stringify(selector)})?.textContent?.includes(${JSON.stringify(value)})===true`;
function stop(){adb('shell','am','force-stop',pkg);page?.close();page=undefined;}
const vault=()=>adb('shell','run-as',pkg,'cat','no_backup/guest-first-v1.enc');
try{
  page=await connect();await open('first-visit.html',testId('first-input'));
  await fill(testId('first-input'),marker);await click(testId('first-save'));
  await wait(exists(testId('first-saved')),'first record acknowledged');
  await wait(content('main',marker),'first text shown');
  const first=vault(), envelope=JSON.parse(first);
  assert.equal(envelope.v,1);assert.ok(envelope.iv&&envelope.ct);assert.ok(!first.includes(marker));
  stop();page=await connect();await open('first-visit.html',testId('first-saved'));
  await wait(content('main',marker),'first text recovered');
  assert.equal(await page.evaluate(exists(testId('first-input'))),false);
  assert.equal(vault(),first,'opening must not rewrite first record');
  console.log('First-record ciphertext and process-death recovery PASS');
  await open('journal-qa.html',testId('journal-count'));
  await wait(content(testId('journal-count'),'1개 기록'),'idempotent first copy');
  assert.equal(vault(),first,'journal copy never rewrites the source');
  await fill(testId('journal-input'),second);await click(testId('journal-save'));
  await wait(content(testId('journal-count'),'2개 기록'),'second record');
  await fill(testId('journal-date'),'2026-12-15');
  await fill(testId('journal-input'),third);await click(testId('journal-save'));
  await wait(content(testId('journal-count'),'3개 기록'),'third record');
  stop();
  const db=binary('exec-out','run-as',pkg,'cat','no_backup/guest-journal-v1.sqlite');
  assert.ok(db.length>0);for(const s of [marker,second,third])assert.ok(!db.includes(Buffer.from(s)),'plaintext in DB');
  page=await connect();await open('journal-qa.html',testId('journal-count'));
  await wait(content(testId('journal-count'),'3개 기록'),'all three records recovered');
  for(const s of [marker,second,third])await wait(content(testId('journal-records'),s),'recovered text');
  assert.equal(vault(),first);
  console.log('Multiple same/prior-day records, non-destructive copy, process death and ciphertext inspection PASS');
  // Verify the actual shared product screen consumes the native journal, not a detached memory copy.
  await open('product-qa.html',testId('shared-saved'));
  await wait(content('.home-artwork-count','2일의 칭찬'),'two recorded days in artwork');
  await click('button[aria-label="칭찬 남기기"]');
  await wait(exists(testId('shared-writer')),'shared writer');
  await fill('textarea[aria-label="나에게 남길 칭찬"]',fourth);
  await click('.writer-layout .ui-button--full');
  await wait(exists(testId('shared-saved')),'shared writer acknowledged');
  await wait(content('.home-artwork-count','2일의 칭찬'),'same day does not add artwork day');
  await click('button[aria-label="달력으로 보기"]');
  await click('button[data-date="2026-12-15"]');
  // Distinguish the original day's list from all records.
  await page.evaluate(`Array.from(document.querySelectorAll('button')).find(e=>e.textContent.trim()==='이날의 칭찬 보기').click();true`);
  await wait(exists('.diary-row'),'day list');
  assert.equal(await page.evaluate('document.querySelectorAll(".diary-row").length'),1);
  assert.equal(await page.evaluate(content('.diary-row',third)),true);
  await click('.diary-row');
  await wait(content(testId('qa-diary-reader'),third),'exact original reader');
  stop();
  page=await connect();await open('journal-qa.html',testId('journal-count'));
  await wait(content(testId('journal-count'),'4개 기록'),'shared writer record survived process death');
  await wait(content(testId('journal-records'),fourth),'shared writer record restored');
  assert.equal(vault(),first);
  const updatedDb=binary('exec-out','run-as',pkg,'cat','no_backup/guest-journal-v1.sqlite');
  for(const s of [marker,second,third,fourth])assert.ok(!updatedDb.includes(Buffer.from(s)),'plaintext in DB');
  console.log('Shared writer native append, per-day list, exact reader and process-death recovery PASS');

  // Existing journal is unchanged by draft writes. Confirm the ack before killing the app.
  const fifth='QA draft process death synthetic 7395',draftFile='no_backup/guest-draft-v1.enc';
  await open('product-qa.html',testId('shared-saved'));
  await click('button[aria-label="칭찬 남기기"]');
  await wait(exists(testId('shared-writer')),'draft writer ready');
  await fill('textarea[aria-label="나에게 남길 칭찬"]',fifth);
  await wait(content(testId('qa-draft-status'),'임시 저장됨'),'native draft acknowledgement');
  const draftCipher=adb('shell','run-as',pkg,'cat',draftFile);
  assert.ok(JSON.parse(draftCipher).ct&&!draftCipher.includes(fifth));
  assert.deepEqual(binary('exec-out','run-as',pkg,'cat','no_backup/guest-journal-v1.sqlite'),updatedDb);
  assert.equal(vault(),first);
  stop();page=await connect();await open('product-qa.html',testId('shared-writer'));
  await wait(`document.querySelector('textarea[aria-label="나에게 남길 칭찬"]')?.value===${JSON.stringify(fifth)}`,'draft restored after force-stop');
  await click('.writer-layout .ui-button--full');
  await wait(exists(testId('shared-saved')),'draft committed');
  stop();page=await connect();await open('product-qa.html',testId('shared-saved'));
  assert.equal(await page.evaluate(exists(testId('shared-writer'))),false);
  await open('journal-qa.html',testId('journal-count'));
  await wait(content(testId('journal-count'),'5개 기록'),'exactly one additional record');
  await wait(content(testId('journal-records'),fifth),'committed draft restored');
  assert.equal(vault(),first);
  console.log('Independent encrypted draft, force-stop restore, one-time commit and cleared-draft restart PASS');


  stop();
  const finalDb=binary('exec-out','run-as',pkg,'cat','no_backup/guest-journal-v1.sqlite');
  adb('shell','run-as',pkg,'sh','-c',"'printf corrupt > no_backup/guest-draft-v1.enc'");
  page=await connect();await open('product-qa.html',testId('shared-saved'));
  await wait(content('[role="alert"]','임시 저장을 확인하지 못했어요'),'draft corruption feedback');
  await click('button[aria-label="칭찬 남기기"]');
  assert.equal(await page.evaluate(exists(testId('shared-writer'))),false);
  assert.equal(adb('shell','run-as',pkg,'cat',draftFile),'corrupt');
  assert.deepEqual(binary('exec-out','run-as',pkg,'cat','no_backup/guest-journal-v1.sqlite'),finalDb);
  assert.equal(vault(),first);
  console.log('Corrupt draft fails closed; existing journal remains readable PASS');
  stop();
  adb('shell','run-as',pkg,'sh','-c',"'printf corrupt > no_backup/guest-journal-v1.sqlite'");
  page=await connect();await open('product-qa.html',testId('journal-recovery'));
  assert.equal(await page.evaluate(exists(testId('shared-saved'))),false);
  await open('journal-qa.html','[role="alert"]');
  assert.equal(await page.evaluate(exists(testId('journal-count'))),false);
  assert.equal(adb('shell','run-as',pkg,'cat','no_backup/guest-journal-v1.sqlite'),'corrupt');
  assert.equal(vault(),first);
  console.log('Corrupt journal refusal and original vault preservation PASS');
  stop();
  adb('shell','run-as',pkg,'sh','-c',"'printf corrupt > no_backup/guest-first-v1.enc'");
  page=await connect();await open('first-visit.html','[role="alert"]');
  await fill(testId('first-input'),'QA must not overwrite');
  await click(testId('first-save'));
  await wait(`!document.querySelector(${JSON.stringify(testId('first-save'))})?.disabled`,'failed write settled');
  assert.equal(await page.evaluate(exists(testId('first-saved'))),false);
  assert.equal(vault(),'corrupt');
  console.log('Corrupt first vault refusal PASS. Emulator only, not physical-device validation.');
} finally {
  try{stop();}catch{}
  try{adb('forward','--remove','tcp:9227');}catch{}
}
