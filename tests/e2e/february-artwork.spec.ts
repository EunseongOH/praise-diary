/**
 * February 2027 in the real screens (scripts/artwork-e2e.mjs): two artworks, each person keeps one. The clock is set in
 * February, all diaries are fictional (sessionStorage sandbox).
 */
import { test, expect, type Page } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
type Seed = { id: string; entryDate: string; body: string };
const KST = (day: string, time = '10:00') => new Date(`${day}T${time}:00+09:00`);
const on = (month: string, n: number, body: string): Seed => ({ id: `${month}-${n}`, entryDate: `2027-${month}-${String(n).padStart(2, '0')}`, body });
const jan = (n: number) => on('01', n, `일월 ${n}일에는 떡국을 먹고 산책을 다녀왔다.`);
const feb = (n: number) => on('02', n, `이월 ${n}일에는 화분에 물을 주고 창가에 앉아 오래 하늘을 보았다. 천천히 쉬어 준 나를 칭찬한다.`);
const FLOWER = '2027-02/forget-me-not-v1', MOON = '2027-02/moon-rabbit-v1', shots = 'docs/qa/february-artwork-2026-12-25';
const KEY = 'praise-diary:prototype:v1';

async function open(page: Page, at: Date, entries: Seed[], { seen = ['2026-12', '2027-01', '2027-02'], first = true, choice = null as string | null, reducedMotion = false } = {}) {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.route('https://**/*', r => r.abort());
  await page.clock.install({ time: at });
  await page.addInitScript(([key, state, months, seenFirst]) => {
    if (sessionStorage.getItem('e2e:seeded')) return;
    sessionStorage.setItem('e2e:seeded', '1'); sessionStorage.setItem(key as string, JSON.stringify(state));
    if (seenFirst) localStorage.setItem('dajeongrok:sandbox-visit:v1:first', '1');
    localStorage.setItem('dajeongrok:sandbox-visit:v1:home-hint', '1');
    for (const m of months as string[]) localStorage.setItem('dajeongrok:sandbox-visit:v1:month:' + m, '1');
  }, [KEY, { entries: entries.map(e => ({ createdAt: `${e.entryDate}T21:00:00+09:00`, ...e })), reflections: [], ideas: [], letterDrawUnlockedAt: null, boundaryHour: 0, reducedMotion,
    ...(choice ? { artworkChoices: { '2027-02': choice } } : {}) }, seen, first] as const);
  await page.goto('/');
  return errors;
}
const stored = (page: Page) => page.evaluate(key => { const s = JSON.parse(sessionStorage.getItem(key)!); return { choice: s.artworkChoices?.['2027-02'] ?? null, entries: s.entries.length }; }, KEY);
const slot = (page: Page) => page.locator('.home-artwork-stage .artwork-slot').first();
/** the brand scene of a returning visitor covers the first 0.8 s */
const entered = (page: Page) => expect(page.getByRole('dialog', { name: '다정록 첫 만남' })).toHaveCount(0, { timeout: 15_000 });
const chooser = (page: Page) => page.getByRole('heading', { name: '2월의 작품을 골라 주세요' });
async function write(page: Page, body: string) {
  await page.locator('button.ui-button--full', { hasText: /남기기/ }).click();
  await page.getByRole('textbox', { name: '나에게 남길 칭찬' }).fill(body);
  await page.locator('button.ui-button--full', { hasText: '칭찬 남기기' }).click();
}
const ready = (page: Page, id: string, within = '.home-artwork-stage') => expect(page.locator(`${within} [data-february="${id}"] canvas[data-layer="canvas"]`).first()).toBeAttached();
/** share of pixels brighter than the background */
async function inked(page: Page, selector: string) {
  const png = (await page.locator(selector).first().screenshot()).toString('base64');
  return page.evaluate(async b64 => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.max(d[i]!, d[i + 1]!, d[i + 2]!) > 100) n++; return n / (c.width * c.height);
  }, png);
}
const noSideways = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

test('2월 첫 방문: 두 작품 가운데 하나를 고르고 확인하면 그 작품으로 시작하며, 다시 묻지도 바꾸지도 않는다', async ({ page }) => {
  test.setTimeout(60_000);
  const errors = await open(page, KST('2027-02-01'), [jan(3)], { seen: ['2026-12', '2027-01'] });
  await expect(chooser(page)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('한 번 고르면 바꿀 수 없어요.')).toBeVisible();
  await ready(page, 'forget-me-not', '.artwork-choice__stage');
  await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/01-choose-forget-me-not.png` });
  await noSideways(page);
  const flower = page.getByRole('button', { name: '물망초', exact: true }), moon = page.getByRole('button', { name: '달토끼', exact: true });
  await expect(flower).toHaveAttribute('aria-pressed', 'true');
  await moon.click();
  await expect(moon).toHaveAttribute('aria-pressed', 'true'); await expect(flower).toHaveAttribute('aria-pressed', 'false');
  expect(await moon.locator('svg').count(), 'selection has no check icon').toBe(0);
  await expect(page.getByText('초승달이 보름달로 차올라요.', { exact: false })).toBeVisible();
  await ready(page, 'moon-rabbit', '.artwork-choice__stage');
  await page.waitForTimeout(700); await page.screenshot({ path: `${shots}/02-choose-moon-rabbit.png` });

  await page.getByRole('button', { name: '달토끼로 시작하기' }).click();
  const confirm = page.getByRole('alertdialog', { name: '달토끼로 시작할까요?' });
  await page.screenshot({ path: `${shots}/03-confirm.png` });
  await confirm.getByRole('button', { name: '더 둘러보기' }).click();
  expect((await stored(page)).choice, 'looking around saves nothing').toBeNull();
  await page.getByRole('button', { name: '달토끼로 시작하기' }).click();
  await confirm.getByRole('button', { name: '시작하기' }).click();

  await expect(page.getByRole('heading', { name: '달토끼' })).toBeVisible();
  await expect(page.getByText('2월은 달토끼와 함께해요.')).toBeVisible();
  await expect(page.getByText('첫 칭찬을 남기면 초승달이 떠요.')).toBeVisible();
  await page.screenshot({ path: `${shots}/04-home-day0.png` });
  expect((await stored(page)).choice).toBe(MOON);
  await page.reload();
  await expect(page.getByText('2월은 달토끼와 함께해요.')).toBeVisible({ timeout: 15_000 });
  await expect(chooser(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: '작품 고르기' })).toHaveCount(0);
  await expect(page.getByText('물망초')).toHaveCount(0);
  expect(errors.filter(e => !/ERR_FAILED/.test(e))).toEqual([]);
});

test('나중에 고르기: 홈에서 기다리고, 첫 칭찬을 저장할 때 고르면 그 칭찬부터 담긴다', async ({ page }) => {
  test.setTimeout(60_000);
  await open(page, KST('2027-02-02'), [jan(3)], { seen: ['2026-12', '2027-01'] });
  await expect(chooser(page)).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: '나중에 고르기' }).click();
  await expect(page.getByRole('heading', { name: '2월의 작품', exact: true })).toBeVisible();
  await expect(page.getByText('아직 2월의 작품을 고르지 않았어요.')).toBeVisible();
  await page.waitForTimeout(600); await page.screenshot({ path: `${shots}/05-home-not-chosen.png` });
  await noSideways(page);
  await page.reload(); // asked by itself only once
  await expect(page.getByText('아직 2월의 작품을 고르지 않았어요.')).toBeVisible({ timeout: 15_000 });

  const text = '미뤄 둔 화분 분갈이를 드디어 했다. 작은 것을 돌본 하루가 마음에 들었다.';
  await write(page, text);
  const dialog = page.getByRole('alertdialog', { name: '어떤 작품에 칭찬을 담을까요?' });
  await expect(dialog).toContainText('고른 작품에 이 칭찬부터 담겨요.');
  await page.waitForTimeout(600); await page.screenshot({ path: `${shots}/06-choose-before-save.png` });
  await dialog.getByRole('button', { name: '계속 쓰기' }).click();
  await expect(page.getByRole('textbox', { name: '나에게 남길 칭찬' })).toHaveValue(text);
  expect(await stored(page)).toEqual({ choice: null, entries: 1 });
  await page.locator('button.ui-button--full', { hasText: '칭찬 남기기' }).click();
  await dialog.getByRole('button', { name: '물망초에 담아 저장하기' }).click();
  await expect(page.getByText('여린 줄기가 올라오고 첫 봉오리가 맺혔어요.')).toBeVisible({ timeout: 10_000 });
  await expect(slot(page)).toHaveAttribute('data-artwork-id', FLOWER);
  await expect(slot(page)).toHaveAttribute('data-written-days', '1');
  expect(await stored(page)).toEqual({ choice: FLOWER, entries: 2 });
  await page.waitForTimeout(2600); await page.screenshot({ path: `${shots}/07-first-praise.png` });
  // the next praise is simply saved
  await write(page, '저녁에는 따뜻한 물로 오래 씻었다.');
  await expect(page.getByText('물망초에 칭찬이 하나 더 담겼어요.')).toBeVisible({ timeout: 10_000 });
  await expect(dialog).toHaveCount(0);
});

test('고른 작품을 저장하지 못하면 알리고 다시 시도할 수 있으며, 일기 저장을 막지 않는다', async ({ page }) => {
  await open(page, KST('2027-02-02'), [jan(3)]);
  await page.getByRole('button', { name: '작품 고르기' }).click();
  const block = (on: boolean) => page.evaluate(([on, key]) => {
    const w = window as unknown as { __set?: typeof Storage.prototype.setItem }; w.__set ??= Storage.prototype.setItem; const real = w.__set;
    Storage.prototype.setItem = on ? function (k: string, v: string) { if (k === key && JSON.parse(v).artworkChoices?.['2027-02']) throw new Error('full'); return real.call(this, k, v); } : real;
  }, [on, KEY] as const);
  await block(true);
  await page.getByRole('button', { name: '물망초로 시작하기' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '시작하기' }).click();
  await expect(page.getByRole('alert')).toContainText('고른 작품을 저장하지 못했어요.');
  await page.screenshot({ path: `${shots}/08-choice-not-saved.png` });
  expect((await stored(page)).choice).toBeNull();
  await page.getByRole('button', { name: '나중에 고르기' }).click();
  await write(page, '연결이 끊겨도 오늘의 칭찬은 남긴다.');
  const dialog = page.getByRole('alertdialog');
  await dialog.getByRole('button', { name: '물망초에 담아 저장하기' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await dialog.getByRole('button', { name: '작품은 나중에 고르고 저장하기' }).click();
  await expect(page.getByText('칭찬을 남겼어요.')).toBeVisible();
  expect(await stored(page)).toEqual({ choice: null, entries: 2 });
  await block(false);
  await page.getByRole('button', { name: '작품 고르기' }).click(); // the diary written meanwhile joins the artwork
  await page.getByRole('button', { name: '달토끼', exact: true }).click();
  await page.getByRole('button', { name: '달토끼로 시작하기' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '시작하기' }).click();
  await expect(slot(page)).toHaveAttribute('data-artwork-id', MOON);
  await expect(slot(page)).toHaveAttribute('data-written-days', '1');
});

for (const [name, id, key, done] of [['물망초', 'forget-me-not', FLOWER, '차곡차곡 모은 다정함이 물망초가 되었어요.'], ['달토끼', 'moon-rabbit', MOON, '차곡차곡 모은 다정함이 보름달이 되었어요.']] as const) {
  test(`${name}: 14일째에서 15일째 칭찬을 남기면 1일부터 다시 자라 완성되고, 다시 와도 되풀이하지 않는다`, async ({ page }) => {
    test.setTimeout(90_000);
    const errors = await open(page, KST('2027-02-15'), Array.from({ length: 14 }, (_, i) => feb(i + 1)), { choice: key });
    await expect(slot(page)).toHaveAttribute('data-written-days', '14', { timeout: 15_000 });
    await entered(page); await ready(page, id); await page.waitForTimeout(700);
    const before = await inked(page, '.home-artwork-stage .artwork-slot');
    await write(page, '보름의 기록을 처음부터 다시 읽었다. 작은 날들이 모여 이렇게 많은 다정함이 되었다.');
    await expect(page.getByText(done)).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(1000); const rewound = await inked(page, '.home-artwork-stage .artwork-slot');
    expect(rewound, 'the replay starts again from the first days').toBeLessThan(before * 0.8);
    await expect.poll(() => inked(page, '.home-artwork-stage .artwork-slot'), { timeout: 15_000 }).toBeGreaterThan(before * 0.95);
    await page.waitForTimeout(6000); await page.screenshot({ path: `${shots}/09-complete-${id}.png` });
    await page.reload(); await entered(page); await ready(page, id); await page.waitForTimeout(900);
    expect(await inked(page, '.home-artwork-stage .artwork-slot')).toBeGreaterThan(before * 0.95);
    expect(errors.filter(e => !/ERR_FAILED/.test(e))).toEqual([]);
  });
}

test('도감과 상세에는 고른 작품만 나오고, 1월은 그대로 붉은 양과 해다', async ({ page }) => {
  await open(page, KST('2027-02-05'), [jan(3), jan(4), feb(1), feb(2), feb(3)], { choice: MOON });
  await page.getByRole('button', { name: '도감' }).click();
  const tile = page.locator('.month-tile[data-month="2027-02"]');
  await expect(tile).toContainText('달토끼'); await expect(tile).toContainText('3일의 칭찬');
  await expect(tile.locator('[data-february="moon-rabbit"][data-motion="still"]')).toBeVisible();
  await expect(page.locator('.month-tile[data-month="2027-01"]')).toContainText('붉은 양과 해');
  await expect(page.getByText('물망초')).toHaveCount(0);
  await page.waitForTimeout(500); await page.screenshot({ path: `${shots}/10-collection.png` });
  await tile.click();
  await ready(page, 'moon-rabbit', '.collection-detail-stage');
});

test('도감: 고르지 않은 2월은 준비 중이 아니라 고르기를 안내한다 · 3월이 와도 고를 수 있다', async ({ page }) => {
  await open(page, KST('2027-03-02'), [feb(1), feb(2)], { seen: ['2027-02', '2027-03'] });
  await page.getByRole('button', { name: '도감' }).click();
  const tile = page.locator('.month-tile[data-month="2027-02"]');
  await expect(tile).toContainText('아직 작품을 고르지 않았어요');
  await tile.click();
  await page.getByRole('button', { name: '작품 고르기' }).click();
  await page.getByRole('button', { name: '물망초로 시작하기' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '시작하기' }).click();
  await expect(slot(page)).toHaveAttribute('data-artwork-id', FLOWER);
  await expect(slot(page)).toHaveAttribute('data-written-days', '2');
});

test('1월에는 2월 작품이 아직 공개되지 않은 작품으로 보인다', async ({ page }) => {
  await open(page, KST('2027-01-20'), [jan(3)]);
  await page.getByRole('button', { name: '도감' }).click();
  const tile = page.locator('.month-tile[data-month="2027-02"]');
  await expect(tile).toContainText('아직 공개되지 않았어요');
  await tile.click();
  await expect(page.getByText('아직 공개되지 않은 작품이에요')).toBeVisible();
  await expect(page.getByRole('button', { name: '작품 고르기' })).toHaveCount(0);
});

test('처음 온 이용자는 소개를 읽고 나서 고른다 · 움직임 줄이기에서는 멈춘 그림', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, KST('2027-02-10'), [], { seen: [], first: false });
  const intro = page.getByRole('dialog', { name: '다정록 첫 만남' });
  await intro.getByRole('button', { name: '다음' }).click();
  await expect(intro.getByText('매달 하나의 작품이 돼요.')).toBeVisible();
  await intro.getByRole('button', { name: '작품 고르기' }).click();
  await expect(chooser(page)).toBeVisible();
  await expect(page.locator('.artwork-choice__stage [data-february]')).toHaveAttribute('data-motion', 'still');
  await page.waitForTimeout(400); const a = await page.locator('.artwork-choice__stage').screenshot(); await page.waitForTimeout(900);
  expect(a.equals(await page.locator('.artwork-choice__stage').screenshot())).toBe(true);
});

test('작은 화면(320×568)과 28일 기록에서도 넘치거나 겹치지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page, KST('2027-02-28'), Array.from({ length: 28 }, (_, i) => feb(i + 1)), { choice: FLOWER });
  await expect(slot(page)).toHaveAttribute('data-written-days', '28', { timeout: 15_000 });
  await entered(page); await ready(page, 'forget-me-not'); await page.waitForTimeout(800); await page.screenshot({ path: `${shots}/11-day28-320.png` });
  await noSideways(page);
});

test('작은 화면(320×568)에서 고르기와 저장 전 고르기', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page, KST('2027-02-02'), []);
  await entered(page); await page.waitForTimeout(600); await page.screenshot({ path: `${shots}/12-not-chosen-320.png` }); await noSideways(page);
  await page.getByRole('button', { name: '작품 고르기' }).click();
  await page.waitForTimeout(600); await page.screenshot({ path: `${shots}/13-choose-320.png`, fullPage: true }); await noSideways(page);
  for (const b of await page.locator('.artwork-choice button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.getByRole('button', { name: '나중에 고르기' }).click();
  await write(page, '작은 화면에서도 잘 읽힌다.');
  const box = (await page.getByRole('alertdialog').boundingBox())!;
  await page.waitForTimeout(600); await page.screenshot({ path: `${shots}/14-before-save-320.png` });
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(320); expect(box.height).toBeLessThanOrEqual(568);
});
