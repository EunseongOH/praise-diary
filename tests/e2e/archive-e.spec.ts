import { test, expect, type Page } from '@playwright/test';

const seed=(page:Page)=>page.addInitScript(()=>{
 const entries=Array.from({length:65},(_,i)=>{const entryDate=i<40?'2026-10-01':'2025-12-01';return {id:'archive-'+i,entryDate,createdAt:entryDate+'T12:'+String(i%60).padStart(2,'0')+':00Z',title:'기록 '+i,body:'나에게 건넨 용기 '+i}});
 const reflections=[{id:'r1',entryId:'archive-45',body:'다시 읽은 마음, 산들바람 같은 하루',reflectionDate:'2026-11-01',createdAt:'2026-11-01T00:00:00Z',updatedAt:'2026-11-01T00:00:00Z'}];
 sessionStorage.setItem('praise-diary:prototype:v1',JSON.stringify({entries,reflections,ideas:[],letterDrawUnlockedAt:'2026-11-01',boundaryHour:0,reducedMotion:true}));
});

test('F archive: minimal list, search modal without a period filter or counts, independent pagination and restoration',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await seed(page);
 await page.goto('/');
 await page.getByRole('button',{name:'내가 남긴 칭찬 보기'}).click();
 const base=page.locator('.archive-base'), rows=base.locator('.diary-row');
 await expect(rows).toHaveCount(30);
 await expect(page.getByRole('searchbox')).toHaveCount(0);
 await expect(page.getByText(/\d+\s*\/\s*\d+개/)).toHaveCount(0); // no "30 / 65개"
 await base.getByRole('button',{name:'더 보기',exact:true}).click();
 await expect(rows).toHaveCount(60);
 const target=rows.nth(45);
 const id=await target.getAttribute('data-entry-id');
 await target.scrollIntoViewIfNeeded();
 await target.click();
 await page.getByRole('button',{name:'뒤로가기',exact:true}).click();
 await expect(rows).toHaveCount(60);
 await expect(base.locator('.diary-row[data-entry-id="'+id+'"]')).toBeFocused();
 await base.getByRole('button',{name:'칭찬 검색하기'}).click();
 const overlay=page.getByRole('dialog',{name:'칭찬 검색',exact:true}),search=overlay.getByRole('searchbox',{name:'칭찬 검색'});
 await expect(search).toBeFocused();
 const field=overlay.locator('.ui-search-field .ui-field-shell');
 expect(await field.evaluate(el=>({radius:getComputedStyle(el).borderRadius,line:getComputedStyle(el,'::after').height,shadow:getComputedStyle(el).boxShadow}))).toEqual({radius:'0px',line:'2px',shadow:'none'});
 const initialField=await field.boundingBox();
 await search.blur();
 expect(await field.evaluate(el=>getComputedStyle(el,'::after').height)).toBe('1px');
 expect((await field.boundingBox())?.height).toBe(initialField?.height);
 await search.focus();
 // SRCH-01/04: open = the dim list, nothing searched; no period filter in search
 await expect(page.locator('.archive-search-dim')).toBeVisible();
 await expect(overlay.getByRole('button',{name:/기간 선택/})).toHaveCount(0);
 await search.fill('용기');
 const results=overlay.locator('.diary-row');
 await expect(results).toHaveCount(30);
 await expect(results.first().locator('mark')).toContainText('용기');
 await expect(overlay.locator('.ui-list-section-header')).toHaveCount(0);
 await expect(overlay.getByText(/칭찬 \d+개|\d+\s*\/\s*\d+개|개 이상/)).toHaveCount(0); // SRCH-05: never a count
 // SRCH-05: 30 at a time by cursor; the button goes after the last page
 await overlay.getByRole('button',{name:'더 보기',exact:true}).click();
 await expect(results).toHaveCount(60);
 await overlay.getByRole('button',{name:'더 보기',exact:true}).click();
 await expect(results).toHaveCount(65);
 await expect(overlay.getByRole('button',{name:'더 보기',exact:true})).toHaveCount(0);
 const toggle=overlay.getByRole('button',{name:'마음이 담긴 칭찬'});
 const before=await toggle.boundingBox();
 await toggle.click();
 await expect(results).toHaveCount(1);
 await expect(toggle).toHaveAttribute('aria-pressed','true');
 expect((await toggle.boundingBox())?.width).toBe(before?.width);
 await results.first().click();
 await page.getByRole('button',{name:'뒤로가기',exact:true}).click();
 await expect(search).toHaveValue('용기');
 await expect(results).toHaveCount(1);
 await expect(results.first()).toBeFocused();
 // SRCH-03: clearing the text keeps the filter: every diary with a reflection
 await overlay.getByRole('button',{name:'검색어 지우기'}).click();
 await expect(results).toHaveCount(1);
 await toggle.click();
 await expect(page.locator('.archive-search-dim')).toBeVisible();
 // SRCH-07: a reflection match says where it was found
 await search.fill('산들바람');
 await expect(results).toHaveCount(1);
 await expect(results.first().locator('.diary-row__context')).toContainText('덧붙인 마음에서');
 await expect(results.first().locator('.diary-row__context mark')).toHaveText('산들바람');
 await search.fill('없는 검색어');
 await expect(overlay.getByText('찾는 칭찬이 없어요.')).toBeVisible();
 await overlay.getByRole('button',{name:'검색 조건 초기화'}).click();
 await expect(search).toHaveValue('');
 await expect(page.locator('.archive-search-dim')).toBeVisible();
 // SRCH-08: longer than 200 letters is explained, not searched
 await search.fill('가'.repeat(201));
 await expect(overlay.getByRole('alert')).toHaveText('검색어는 200자까지 입력할 수 있어요.');
 await search.fill('');
 for(const width of [320,360,390,430]){
  await page.setViewportSize({width,height:720});
  const box=await toggle.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  expect(box!.x+box!.width).toBeLessThanOrEqual(width);
  expect(await overlay.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
 }
 await expect(page.locator('select,datalist,dialog')).toHaveCount(0);
 expect(page.url()).not.toContain('%'); // SRCH-13: never in the URL
 await overlay.getByRole('button',{name:'검색 닫기'}).click();
 await expect(overlay).toHaveCount(0);
 await expect(base.getByRole('button',{name:'칭찬 검색하기'})).toBeFocused();
 await expect(rows).toHaveCount(60);
});

test('SRCH-02: search waits 400 ms after typing, never while a letter is composed; Enter searches at once; old answers are not shown as new',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await seed(page);
 await page.clock.install();
 await page.goto('/');
 await page.getByRole('button',{name:'내가 남긴 칭찬 보기'}).click();
 await page.getByRole('button',{name:'칭찬 검색하기'}).click();
 const overlay=page.getByRole('dialog',{name:'칭찬 검색',exact:true}),search=overlay.getByRole('searchbox',{name:'칭찬 검색'}),results=overlay.locator('.diary-row');
 await page.clock.pauseAt(new Date(Date.now()+60_000));
 await search.fill('용기 1');
 await expect(overlay.getByRole('status')).toHaveText('검색 중이에요.');
 await page.clock.runFor(399);
 await expect(results).toHaveCount(0);
 await page.clock.runFor(1);
 await expect(results.first()).toBeVisible();
 // A letter being composed (IME) is not searched, however long it takes; its end starts the 400 ms.
 await search.evaluate(el=>el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true})));
 await search.fill('용기 2');
 await page.clock.runFor(2_000);
 await expect(results).toHaveCount(0); // the old results are not shown for the new text
 await expect(overlay.getByRole('status')).toHaveText('검색 중이에요.');
 await search.evaluate(el=>el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'2'})));
 await page.clock.runFor(399);
 await expect(results).toHaveCount(0);
 await page.clock.runFor(1);
 await expect(results.first()).toContainText('용기 2');
 // Enter: at once, no waiting
 await search.fill('기록 64');
 await search.press('Enter');
 await expect(results).toHaveCount(1);
 await expect(results.first()).toContainText('기록 64');
});

test('SRCH-23: search with text at 200 % on 390 and 320 px phones, and with a keyboard or screen reader',async({page})=>{
 await seed(page);
 // Text at 200 % (the phone's or WebView's text size): every size here is in rem. The app's narrowest layout is 320 px
 // (html min-width); page zoom below that scrolls sideways everywhere in the app, not only here.
 for(const width of [390,320]){
  await page.setViewportSize({width,height:844});
  await page.goto('/');
  await page.addStyleTag({content:'html{font-size:200% !important}'});
  await page.getByRole('button',{name:'내가 남긴 칭찬 보기'}).click();
  const open=page.getByRole('button',{name:'칭찬 검색하기'});
  await open.click();
  const overlay=page.getByRole('dialog',{name:'칭찬 검색',exact:true}),search=overlay.getByRole('searchbox',{name:'칭찬 검색'});
  const close=overlay.getByRole('button',{name:'검색 닫기'}),filter=overlay.getByRole('button',{name:'마음이 담긴 칭찬'});
  await expect(search).toBeFocused();
  expect(await page.evaluate(()=>getComputedStyle(document.documentElement).fontSize)).toBe('32px');
  const noSideScroll=()=>page.evaluate(()=>[document.documentElement.scrollWidth-innerWidth,...[...document.querySelectorAll('.archive-search-overlay, .archive-search-results')].map(el=>el.scrollWidth-el.clientWidth)].every(d=>d<=1));
  const inside=async(target:typeof search)=>{const box=(await target.boundingBox())!;return box.x>=0&&box.x+box.width<=width+0.5};
  expect(await noSideScroll(),`${width}px`).toBe(true);
  for(const target of [search,close,filter]) expect(await inside(target),`${width}px`).toBe(true);
  for(const target of [close,filter]) expect((await target.boundingBox())!.height,`${width}px touch`).toBeGreaterThanOrEqual(44);
  expect((await search.boundingBox())!.width,`${width}px field`).toBeGreaterThanOrEqual(120); // room for a few large letters
  // One line: the only filter has the whole row (it had a third of it, and broke into two lines, before v0.16.1).
  const lines=await filter.locator('span').evaluate(el=>{const r=document.createRange();r.selectNodeContents(el);return [...r.getClientRects()].map(x=>Math.round(x.width))});
  expect(lines.length,`${width}px label lines`).toBe(1);
  await expect(filter).toHaveAttribute('aria-pressed','false');
  await search.fill('용기');
  await expect(overlay.locator('.diary-row').first()).toBeVisible();
  await expect(overlay.getByRole('status')).toHaveText('찾은 칭찬을 보여 드려요.'); // announced, never a count
  expect(await noSideScroll(),`${width}px results`).toBe(true);
  const more=overlay.getByRole('button',{name:'더 보기',exact:true});
  await more.scrollIntoViewIfNeeded();
  expect(await inside(more)).toBe(true);
  await search.fill('없는 가상 말');
  await expect(overlay.getByRole('status')).toContainText('찾는 칭찬이 없어요.');
  expect(await noSideScroll(),`${width}px empty`).toBe(true);
  // The keyboard stays in the dialog, and Escape returns to the button that opened it.
  for(let i=0;i<8;i++){await page.keyboard.press('Tab');expect(await page.evaluate(()=>Boolean(document.activeElement?.closest('[role="dialog"]')))).toBe(true)}
  await page.keyboard.press('Escape');
  await expect(overlay).toHaveCount(0);
  await expect(open).toBeFocused();
 }
});
