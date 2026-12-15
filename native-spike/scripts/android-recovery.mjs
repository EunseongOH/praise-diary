// Disposable emulator only. Never clear app data on a physical device.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const pkg='com.dajeongrok.spike', component=pkg+'/.MainActivity';
const dir=fileURLToPath(new URL('../qa-apk/',import.meta.url));
const adb=(...args)=>execFileSync('adb',args,{encoding:'utf8',timeout:30000}).trim();
const pause=ms=>new Promise(r=>setTimeout(r,ms));
assert.equal(adb('shell','getprop','ro.kernel.qemu'),'1','refusing non-emulator');
const apk=readdirSync(dir).filter(f=>f.endsWith('.apk'));
assert.equal(apk.length,1);
adb('install','-r',path.join(dir,apk[0]));
adb('shell','pm','clear',pkg);
const marker='QA offline recovery synthetic record 7391';
async function connect(){
  adb('shell','am','start','-n',component);
  for(let i=0;i<60;i++){
    try {
      const pid=adb('shell','pidof',pkg).split(/\s+/)[0];
      assert.match(pid,/^\d+$/);
      const sockets=adb('shell','cat','/proc/net/unix');
      if(!sockets.includes('@webview_devtools_remote_'+pid))throw Error('no socket');
      adb('forward','tcp:9227','localabstract:webview_devtools_remote_'+pid);
      const version=await fetch('http://127.0.0.1:9227/json/version',{signal:AbortSignal.timeout(2000)}).then(r=>r.json());
      if(!version.webSocketDebuggerUrl)throw Error('no CDP endpoint');
      const browser=await chromium.connectOverCDP('http://127.0.0.1:9227',{timeout:5000});
      const page=browser.contexts().flatMap(c=>c.pages()).find(p=>p.url().startsWith('https://localhost')||p.url().startsWith('http://localhost'));
      if(page)return {browser,page};
      await browser.close().catch(()=>{});
    }catch { /* WebView cold boot; retry bounded */ }
    await pause(1000);
  }
  throw Error('debug WebView unavailable');
}
let active;
try {
  active=await connect();
  let page=active.page;
  await page.getByText('첫 방문 속도·저장 검수',{exact:true}).click();
  await page.getByTestId('first-input').fill(marker);
  await page.getByTestId('first-save').click();
  await page.getByTestId('first-saved').waitFor({timeout:20000});
  assert.equal(await page.getByText(marker,{exact:true}).count(),1);
  const first=adb('shell','run-as',pkg,'cat','no_backup/guest-first-v1.enc');
  const envelope=JSON.parse(first);
  assert.equal(envelope.v,1);assert.ok(envelope.iv&&envelope.ct);
  assert.ok(!first.includes(marker),'plaintext in vault');
  adb('shell','am','force-stop',pkg);
  await active.browser.close().catch(()=>{});active=undefined;
  active=await connect();page=active.page;
  await page.getByText('첫 방문 속도·저장 검수',{exact:true}).click();
  await page.getByTestId('first-saved').waitFor({timeout:20000});
  assert.equal(await page.getByText(marker,{exact:true}).count(),1);
  assert.equal(await page.getByTestId('first-input').count(),0);
  const recovered=adb('shell','run-as',pkg,'cat','no_backup/guest-first-v1.enc');
  assert.equal(recovered,first,'opening existing vault should not rewrite it');
  // Simulate corrupted ciphertext only in this disposable debug app, never a real user's vault.
  adb('shell','am','force-stop',pkg);
  await active.browser.close().catch(()=>{});active=undefined;
  adb('shell','run-as',pkg,'sh','-c',"'printf corrupt > no_backup/guest-first-v1.enc'");
  active=await connect();page=active.page;
  await page.getByText('첫 방문 속도·저장 검수',{exact:true}).click();
  await page.getByRole('alert').waitFor({timeout:20000});
  await page.getByTestId('first-input').fill('QA must not overwrite');
  await page.getByTestId('first-save').click();
  await page.waitForFunction(()=>!document.querySelector('[data-testid="first-save"]')?.disabled);
  assert.equal(await page.getByTestId('first-saved').count(),0);
  assert.equal(adb('shell','run-as',pkg,'cat','no_backup/guest-first-v1.enc'),'corrupt');
  console.log('Android emulator: saved ciphertext, process death recovery, corrupt vault refusal PASS. Not physical-device performance.');
} finally {
  try{adb('shell','am','force-stop',pkg);}catch{}
  await active?.browser.close().catch(()=>{});
  try{adb('forward','--remove','tcp:9227');}catch{}
}
