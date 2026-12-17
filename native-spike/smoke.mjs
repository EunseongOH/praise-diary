import { chromium } from '@playwright/test';
import { preview } from 'vite';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const server=await preview({configFile:fileURLToPath(new URL('./vite.config.mts',import.meta.url)),preview:{host:'127.0.0.1',port:4188,strictPort:true}});
let browser;
try {
  browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors=[], external=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
    if (new URL(route.request().url()).origin==='http://127.0.0.1:4188') return route.continue();
    external.push(route.request().url());return route.abort();
  });
  await page.goto('http://127.0.0.1:4188');
  await page.locator('[data-testid="flake-canvas"]').waitFor({timeout:45000});
  await page.waitForFunction(()=>{
    const c=document.querySelector('[data-testid="flake-canvas"]');
    if(!c?.width||!c?.height)return false;
    const ctx=c.getContext('2d');if(!ctx)return false;
    const pixels=ctx.getImageData(0,0,c.width,c.height).data;
    let n=0;for(let i=3;i<pixels.length;i+=4){if(pixels[i]>20&&++n>=20)return true;}return false;
  },{},{timeout:45000});
  await page.getByRole('button',{name:'유리병',exact:true}).click();
  await page.locator('[data-active-engine="3d"]').waitFor({timeout:30000});
  // SVG fallback alone is not a 3D pass.
  await page.locator('[data-engine="shader-3d"][data-ready="true"] .rediscover-jar__canvas').waitFor({timeout:30000});
  await page.getByRole('button',{name:'쪽지 꺼내기'}).click();
  await page.getByText('꺼내기 완료',{exact:true}).waitFor({timeout:15000});
  await page.getByRole('button',{name:'한글 입력'}).click();
  await page.locator('textarea').fill('가상 테스트 문장');
  assert.equal(await page.locator('textarea').inputValue(),'가상 테스트 문장');
  // Independently load the lightweight first-visit page; block its artwork module until save.
  let release; const gate=new Promise(resolve=>{release=resolve;});
  let artRequested=0;
  await page.route('**/assets/first-artwork-*.js',async route=>{artRequested++;await gate;await route.continue();});
  await page.goto('http://127.0.0.1:4188/first-visit.html');
  await page.getByTestId('first-input').fill('가상 칭찬 테스트');
  assert.equal(artRequested,0);
  assert.equal(await page.getByTestId('link-offer').count(),0);
  await page.getByTestId('first-save').click();
  await page.getByTestId('first-saved').waitFor();
  assert.equal(await page.getByTestId('link-offer').count(),0);
  release();
  await page.getByTestId('artwork-confirm').waitFor({timeout:45000});
  await page.getByTestId('artwork-confirm').click();
  await page.getByTestId('link-offer').waitFor();
  await page.getByRole('button',{name:'나중에 하기'}).click();
  await page.getByTestId('guest-continue').waitFor();
  assert.equal(await page.getByText('가상 칭찬 테스트',{exact:true}).count(),1);
  await page.goto('http://127.0.0.1:4188/product-qa.html');
  await page.getByLabel('나에게 남길 칭찬').fill('공통 화면 가상 기록 237');
  await page.getByRole('button',{name:'칭찬 남기기',exact:true}).click();
  await page.getByTestId('shared-saved').waitFor({timeout:45000});
  await page.getByText('1일의 칭찬',{exact:true}).waitFor();
  await page.getByRole('button',{name:'내가 남긴 칭찬 보기'}).click();
  await page.locator('.diary-list').waitFor();
  await page.getByRole('button',{name:'도감',exact:true}).click();
  await page.locator('.collection-screen').waitFor();
  await page.goto('http://127.0.0.1:4188/journal-qa.html');
  await page.getByTestId('journal-unavailable').waitFor();
  assert.equal(await page.getByTestId('journal-save').count(),0);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('Browser smoke passed; physical-device GPU, keyboard IME and native lifecycle remain unverified.');
} finally { await browser?.close(); await new Promise(resolve=>server.httpServer.close(resolve)); }

