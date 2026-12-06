import { test, expect } from '@playwright/test';

// Review captures of the real React screens (demo data, fake diaries only). Run on purpose:
//   npx playwright test --project app --grep @shots
// Writes to docs/qa/assets/archive-search/. Not part of npm run test:e2e.
const out='docs/qa/assets/archive-search/';
for(const width of [320,390,430])test(`@shots archive search ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:780});
 await page.addInitScript(()=>{
  const entries=Array.from({length:40},(_,i)=>{const entryDate=`2026-12-${String(28-(i%28)).padStart(2,'0')}`;return {id:'shot-'+i,entryDate,createdAt:entryDate+'T12:'+String(i).padStart(2,'0')+':00Z',title:i%4===0?'산책한 날 '+i:undefined,body:'오늘은 천천히 걸으며 나를 칭찬했다. 가상 기록 '+i}});
  const reflections=[{id:'r1',entryId:'shot-30',body:'다시 읽으니 은하수처럼 반짝이는 하루였다',reflectionDate:'2026-12-29',createdAt:'2026-12-29T00:00:00Z',updatedAt:'2026-12-29T00:00:00Z'}];
  sessionStorage.setItem('praise-diary:prototype:v1',JSON.stringify({entries,reflections,ideas:[],letterDrawUnlockedAt:'2026-12-01',boundaryHour:0,reducedMotion:true}));
 });
 await page.goto('/');
 await page.getByRole('button',{name:'내가 남긴 칭찬 보기'}).click();
 await page.getByRole('button',{name:'칭찬 검색하기'}).click();
 const overlay=page.getByRole('dialog',{name:'칭찬 검색',exact:true}),search=overlay.getByRole('searchbox',{name:'칭찬 검색'});
 await expect(page.locator('.archive-search-dim')).toBeVisible();
 await page.screenshot({path:`${out}${width}-1-open.png`});
 await search.fill('산책');
 await search.press('Enter');
 await expect(overlay.locator('.diary-row').first()).toBeVisible();
 await search.blur();
 await page.screenshot({path:`${out}${width}-2-results.png`});
 await search.fill('은하수');
 await search.press('Enter');
 await expect(overlay.locator('.diary-row__context')).toBeVisible();
 await search.blur();
 await page.screenshot({path:`${out}${width}-3-reflection.png`});
 await search.fill('없는 말');
 await search.press('Enter');
 await expect(overlay.getByText('찾는 칭찬이 없어요.')).toBeVisible();
 await search.blur();
 await page.screenshot({path:`${out}${width}-4-empty.png`});
});
