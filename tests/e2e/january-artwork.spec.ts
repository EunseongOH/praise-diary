/**
 * January 2027 in the real screens: the user-facing build with the artwork engines on (scripts/artwork-e2e.mjs), the clock
 * set in January, fictional diaries only (sessionStorage sandbox). December keeps its snowflake; January diaries build the sheep.
 */
import { test, expect, type Page } from '@playwright/test';

type Seed = { id: string; entryDate: string; body: string; artworkExcluded?: boolean };
const KST = (day: string, time = '10:00') => new Date(`${day}T${time}:00+09:00`);
const dec = (n: number): Seed => ({ id: `dec-${n}`, entryDate: `2026-12-${String(n).padStart(2, '0')}`, body: `십이월 ${n}일에는 눈길을 천천히 걸었다.` });
const jan = (n: number): Seed => ({ id: `jan-${n}`, entryDate: `2027-01-${String(n).padStart(2, '0')}`, body: `일월 ${n}일에는 떡국을 먹고 산책을 다녀왔다.` });

/** seen: the device already saw these introductions (first visit, and the months listed) */
async function open(page: Page, at: Date, entries: Seed[], { seen = ['2026-12', '2027-01'], reducedMotion = false, first = true } = {}) {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.route('https://**/*', r => r.abort());
  await page.clock.install({ time: at });
  await page.addInitScript(([state, months, seenFirst]) => {
    if (sessionStorage.getItem('e2e:seeded')) return; // a reload keeps what the test did
    sessionStorage.setItem('e2e:seeded', '1');
    sessionStorage.setItem('praise-diary:prototype:v1', JSON.stringify(state));
    if (seenFirst) localStorage.setItem('dajeongrok:sandbox-visit:v1:first', '1');
    localStorage.setItem('dajeongrok:sandbox-visit:v1:home-hint', '1');
    for (const m of months as string[]) localStorage.setItem('dajeongrok:sandbox-visit:v1:month:' + m, '1');
  }, [{ entries: entries.map(e => ({ createdAt: `${e.entryDate}T21:00:00+09:00`, ...e })), reflections: [], ideas: [], letterDrawUnlockedAt: null, boundaryHour: 0, reducedMotion }, seen, first] as const);
  await page.goto('/');
  return errors;
}
const homeSlot = (page: Page) => page.locator('.home-artwork-stage .artwork-slot').first();
async function write(page: Page, body: string) {
  await page.getByRole('button', { name: /칭찬 하나 (더 )?남기기/ }).first().click();
  await page.getByRole('textbox', { name: '나에게 남길 칭찬' }).fill(body);
  await page.locator('button.ui-button--full', { hasText: '칭찬 남기기' }).click();
}
/** share of bright (red / gold ink) pixels in a screenshot of the element */
async function inked(page: Page, selector: string, path?: string) {
  // one clipped page screenshot: the hold scene lasts 1.5 s, so measure exactly what is saved
  const clip = (await page.locator(selector).first().boundingBox())!;
  const png = (await page.screenshot({ clip, path })).toString('base64');
  return page.evaluate(async b64 => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.max(d[i]!, d[i + 1]!, d[i + 2]!) > 110) n++;
    return n / (c.width * c.height);
  }, png);
}
/** every data-* / aria value on the page: diary text must never appear in them */
const attrs = (page: Page) => page.evaluate(() => [...document.querySelectorAll('*')].flatMap(el => [...el.attributes].filter(a => a.name.startsWith('data-') || a.name.startsWith('aria-')).map(a => a.value)).join('\n'));

test('1월 첫 방문: 12월을 본 이용자에게 붉은 양과 해 소개가 실제 그래픽으로 나오고, 다시 오면 나오지 않는다', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await open(page, KST('2027-01-01', '09:00'), [dec(3), dec(4)], { seen: ['2026-12'] });
  const intro = page.getByRole('dialog', { name: '다정록 첫 만남' });
  await expect(intro).toHaveAttribute('data-entry-scenario', 'new-month');
  await expect(intro).toHaveAttribute('data-artwork-supported', 'true');
  await expect(intro.getByText('‘붉은 양과 해’를 만들어 봐요.', { exact: false })).toBeVisible({ timeout: 10_000 });
  await expect(intro.getByRole('heading', { name: '붉은 양과 해' })).toBeVisible({ timeout: 10_000 });
  const preview = intro.locator('[data-entry-artwork-preview="sheep"]');
  await expect(preview).toHaveAttribute('data-preview-days', '15');
  await expect(intro).toHaveAttribute('data-entry-growth', 'ready', { timeout: 10_000 });
  await expect(intro.locator('[data-entry-words="gather"]')).toContainText('떡국을 끓였다');
  await page.screenshot({ path: 'test-results/january-intro-gather.png' });
  // after the 1 → 15 growth the finished sheep and sun stay on screen while the introduction holds
  await expect(intro).toHaveAttribute('data-entry-phase', 'hold', { timeout: 10_000 });
  await page.waitForTimeout(300);
  expect(await inked(page, '.entry-experience__artwork-wrap', 'test-results/january-intro-hold.png')).toBeGreaterThan(0.03);
  await expect(intro).toHaveCount(0, { timeout: 20_000 }); // finishes by itself
  await expect(page.locator('.home-artwork-title')).toHaveText('붉은 양과 해');
  await expect(homeSlot(page)).toHaveAttribute('data-artwork-id', '2027-01/sheep-v1');
  await expect(page.getByText('0일의 칭찬')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('dajeongrok:sandbox-visit:v1:month:2027-01'))).toBe('1');
  await page.reload();
  await expect(page.locator('.home-artwork-title')).toHaveText('붉은 양과 해');
  await expect(page.getByRole('dialog', { name: '다정록 첫 만남' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('1월에 처음 온 이용자: 첫 만남 소개에서도 붉은 양과 해가 자란다', async ({ page }) => {
  test.setTimeout(60_000);
  const errors = await open(page, KST('2027-01-02', '09:00'), [], { seen: [], first: false });
  const intro = page.getByRole('dialog', { name: '다정록 첫 만남' });
  await expect(intro).toHaveAttribute('data-entry-scenario', 'first');
  await expect(intro.getByText('매달 하나의 작품이 돼요.')).toBeVisible({ timeout: 10_000 });
  await expect(intro.locator('[data-entry-artwork-preview="sheep"]')).toHaveAttribute('data-preview-days', '15', { timeout: 10_000 });
  await expect(intro).toHaveAttribute('data-entry-growth', 'ready', { timeout: 10_000 });
  await expect(intro).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator('.home-artwork-title')).toHaveText('붉은 양과 해');
  expect(errors).toEqual([]);
});

test('1월 일기는 붉은 양에 쌓이고 12월 눈꽃은 그대로다', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await open(page, KST('2027-01-10'), [dec(1), dec(2), dec(5), jan(2), jan(3)]);
  const slot = homeSlot(page);
  await expect(slot).toHaveAttribute('data-artwork-id', '2027-01/sheep-v1');
  await expect(slot).toHaveAttribute('data-written-days', '2');
  await expect(slot.locator('[data-sheep="live"] canvas').first()).toBeAttached();
  await write(page, '오늘은 미뤄 둔 서랍을 정리했다. 끝까지 해낸 내가 좋다.');
  await expect(page.locator('.home-save-feedback__message')).toHaveText('양이 딛고 설 다리가 생겨났어요.');
  await expect(slot).toHaveAttribute('data-written-days', '3');
  await expect(page.getByText('3일의 칭찬')).toBeVisible();
  // December: the snowflake, three days, unchanged by the January diary
  await page.getByRole('combobox', { name: '작품 월 선택' }).click();
  await page.getByRole('option', { name: '2026년 12월' }).click();
  await expect(page.locator('.home-artwork-title')).toHaveText('12월의 눈꽃');
  await expect(homeSlot(page)).toHaveAttribute('data-artwork-id', '2026-12/snowflake-v1');
  await expect(homeSlot(page)).toHaveAttribute('data-written-days', '3');
  const a = await attrs(page);
  for (const s of ['서랍을 정리했다', '떡국을 먹고', '눈길을 천천히']) expect(a.includes(s)).toBe(false);
  expect(errors).toEqual([]);
});

test('15일째: 완성 문구, 0일부터 다시 채워지는 재생과 완성 연출이 끝까지 진행된다', async ({ page }) => {
  test.setTimeout(90_000);
  const days = Array.from({ length: 14 }, (_, i) => jan(i + 1));
  const errors = await open(page, KST('2027-01-15'), days);
  await expect(homeSlot(page)).toHaveAttribute('data-written-days', '14');
  const gaps = page.evaluate(() => new Promise<number>(done => { let last = performance.now(), worst = 0, n = 0; const tick = (t: number) => { if (n++ > 3) worst = Math.max(worst, t - last); last = t; if (n < 700) requestAnimationFrame(tick); else done(worst); }; requestAnimationFrame(tick); }));
  await write(page, '보름을 채웠다. 매일 나에게 다정한 말을 건넨 내가 고맙다.');
  const message = page.locator('.home-save-feedback__message'), saved = Date.now();
  await expect(message).toHaveText('한 올 한 올 모은 다정함이 붉은 양과 해가 되었어요.');
  await expect(homeSlot(page)).toHaveAttribute('data-written-days', '15');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'test-results/january-complete-replay.png' });
  // the message leaves 4.2 s after the artwork settles: after the 0 → 15 replay and the 6 s study (an ordinary save: ~7 s)
  await expect(message).toHaveCount(0, { timeout: 30_000 });
  expect(Date.now() - saved).toBeGreaterThan(12_000);
  console.log('worst frame gap during the replay (ms):', await gaps);
  expect(errors).toEqual([]);
});

test('도감: 1월 타일은 붉은 양, 12월 타일은 눈꽃이고 1월 상세는 1월 일기만 보여준다', async ({ page }) => {
  test.setTimeout(90_000);
  const errors = await open(page, KST('2027-01-20'), [dec(1), dec(2), jan(4), jan(5), jan(9)]);
  await page.getByRole('button', { name: '도감', exact: true }).click();
  const january = page.locator('.month-tile[data-month="2027-01"]'), december = page.locator('.month-tile[data-month="2026-12"]');
  await expect(january.locator('.artwork-slot--sheep')).toHaveAttribute('data-written-days', '3');
  await expect(january).toContainText('붉은 양과 해');
  await expect(january).toContainText('3일의 칭찬');
  await expect(january.locator('.month-slot-caption')).toHaveCount(0);
  await expect(december.locator('.artwork-slot--snowflake')).toHaveAttribute('data-written-days', '2');
  await expect(january.locator('[data-sheep="still"]')).toBeAttached();
  await page.screenshot({ path: 'test-results/january-collection.png' });
  await january.click();
  await expect(page.getByRole('heading', { name: '붉은 양과 해' })).toBeVisible();
  await expect(page.locator('.collection-detail-stage .artwork-slot--sheep')).toHaveAttribute('data-written-days', '3');
  await expect(page.locator('.collection-detail-stage [data-sheep="live"]')).toBeAttached();
  await page.getByRole('button', { name: '이달의 칭찬 보기' }).click();
  await expect(page.getByText('일월 4일에는 떡국을 먹고 산책을 다녀왔다.')).toBeVisible();
  await expect(page.getByText('십이월 1일에는 눈길을 천천히 걸었다.')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('삭제: 그날의 마지막 1월 일기를 지우면 붉은 양 안내가 나오고 작성일 수가 줄어든다', async ({ page }) => {
  test.setTimeout(60_000);
  const errors = await open(page, KST('2027-01-20'), [jan(4), jan(5)]);
  await expect(homeSlot(page)).toHaveAttribute('data-written-days', '2');
  await page.getByRole('button', { name: '내가 남긴 칭찬 보기' }).click();
  await page.getByText('일월 5일에는 떡국을 먹고 산책을 다녀왔다.').click();
  await page.getByRole('button', { name: '일기 삭제하기' }).click();
  await expect(page.getByRole('alertdialog', { name: '이 일기를 삭제할까요?' })).toContainText('1월의 붉은 양이 조금 작아져요.');
  await page.getByRole('button', { name: '삭제하기', exact: true }).click();
  await expect(page.getByText('일월 5일에는 떡국을 먹고 산책을 다녀왔다.')).toHaveCount(0);
  await page.reload();
  await expect(homeSlot(page)).toHaveAttribute('data-written-days', '1');
  expect(errors).toEqual([]);
});

test('움직임 줄이기: 1월 작품은 정지 화면으로 보이고 저장해도 재생하지 않는다', async ({ page }) => {
  test.setTimeout(60_000);
  const errors = await open(page, KST('2027-01-10'), [jan(1)], { reducedMotion: true });
  await expect(homeSlot(page).locator('[data-sheep="still"]')).toBeAttached();
  await write(page, '오늘도 내 속도로 걸었다.');
  await expect(page.locator('.home-save-feedback__message')).toHaveText('양털 위로 칭찬이 한 올 더 감겼어요.');
  await expect(homeSlot(page).locator('[data-sheep="still"]')).toBeAttached();
  await expect(homeSlot(page)).toHaveAttribute('data-written-days', '2');
  expect(errors).toEqual([]);
});
