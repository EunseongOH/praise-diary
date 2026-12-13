import { test, expect } from '@playwright/test';

const TODAY = '2026-12-10';
const entry = (id: string, day: string) => ({
  id, entryDate: day, createdAt: day + 'T03:00:00.000+09:00', body: '오늘 해낸 일을 알아봐 줬어.',
});
const fixture = (entries: ReturnType<typeof entry>[] = []) => ({
  entries, reflections: [], ideas: [], boundaryHour: 0, reducedMotion: true,
  letterDrawUnlockedAt: null,
});
async function open(page: import('@playwright/test').Page, entries: ReturnType<typeof entry>[] = [], today = TODAY) {
  await page.clock.setFixedTime(new Date(today + 'T12:00:00+09:00'));
  await page.route('https://**/*', route => route.abort());
  await page.addInitScript(data => sessionStorage.setItem('praise-diary:prototype:v1', JSON.stringify(data)), fixture(entries));
  await page.goto('/');
}
async function save(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: '칭찬 남기기', exact: true }).click();
  await page.getByRole('textbox', { name: '나에게 남길 칭찬' }).fill('오늘의 작은 성취');
  await page.getByRole('button', { name: '칭찬 남기기', exact: true }).click();
}

for (const width of [320, 390, 430]) {
  test('new praise grows on home without an intermediate page (' + width + 'px)', async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page);
    await save(page);
    await expect(page.locator('.home-integrated')).toBeVisible();
    await expect(page.getByRole('heading', { name: '12월의 눈꽃' })).toBeVisible();
    await expect(page.locator('.home-save-feedback__message')).toHaveText('작은 눈꽃이 피어나기 시작했어요.');
    await page.screenshot({ path: info.outputPath('home-save-' + width + '.png'), fullPage: true });
    await expect(page.locator('.home-artwork-count')).toHaveText('1일의 칭찬');
    await expect(page.getByRole('button', { name: '홈으로 돌아가기' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '칭찬 하나 더 남기기' })).toBeVisible();

    const baseline = await page.getByRole('button', { name: '칭찬 하나 더 남기기' }).boundingBox();
    await page.clock.runFor(4650);
    await expect(page.locator('.home-save-feedback__message')).toHaveCount(0);
    const after = await page.getByRole('button', { name: '칭찬 하나 더 남기기' }).boundingBox();
    expect(after?.y).toBeCloseTo(baseline!.y, 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    if (width === 320) {
      await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    }
  });
}

test('same-date save says a note was added, not that the snowflake grew by a day', async ({ page }) => {
  await open(page, [entry('existing', TODAY)]);
  await save(page);
  await expect(page.locator('.home-save-feedback__message')).toHaveText('눈꽃에 칭찬이 하나 더 쌓였어요.');
  await expect(page.locator('.home-artwork-count')).toHaveText('1일의 칭찬');
});

test('December: the 15th written day shows the completion line once, the 16th does not repeat it', async ({ page }) => {
  const days = (n: number) => Array.from({ length: n }, (_, i) => entry('d' + i, '2026-12-' + String(i + 1).padStart(2, '0')));
  await open(page, days(14), '2026-12-15');
  await save(page);
  await expect(page.locator('.home-artwork-count')).toHaveText('15일의 칭찬');
  await expect(page.locator('.home-save-feedback__message')).toHaveText('차곡차곡 모은 다정함이 하나의 눈꽃이 되었어요.');
  await page.clock.setFixedTime(new Date('2026-12-16T12:00:00+09:00'));
  await page.clock.runFor(4650);
  await save(page);
  await expect(page.locator('.home-artwork-count')).toHaveText('16일의 칭찬');
  await expect(page.locator('.home-save-feedback__message')).toHaveText('나에게 다정함 한 스푼을 더했어요.');
});

test('leaving home cancels the temporary success message', async ({ page }) => {
  await open(page);
  await save(page);
  await page.getByRole('button', { name: '도감' }).click();
  await page.getByRole('button', { name: '홈' }).click();
  await expect(page.locator('.home-save-feedback__message')).toHaveCount(0);
});

test('rediscovery locked story is readable on both sides of the jar', async ({ page }, info) => {
  await open(page, [entry('existing', TODAY)]);
  await page.getByRole('button', { name: '꺼내보기', exact: true }).click();
  const section = page.locator('.rediscover-screen[data-locked=true]');
  const top = section.locator('.rediscover-top-copy');
  const bottom = section.locator('.rediscover-copy');
  await expect(top).toHaveText('하루하루 나에게 다정한 말을 모아두어요.');
  await expect(bottom).toContainText('문득 하나를 꺼내 읽는 날,');
  await expect(bottom).toContainText('10개의 칭찬이 모이면');
  await page.screenshot({ path: info.outputPath('rediscover-locked.png'), fullPage: true });
  expect(await top.evaluate(e => e.compareDocumentPosition(document.querySelector('.rediscover-jar')) & Node.DOCUMENT_POSITION_FOLLOWING)).toBeTruthy();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});

test('an open select list keeps its width while it is scrolled', async ({ page }) => {
  await open(page, [entry('a', '2026-12-09')]);
  await expect(page.getByRole('combobox', { name: '작품 월 선택' })).toBeVisible();
  // Phones round the 1px border to device pixels (0.71px at 2.8125x); the emulated pixel ratio does not.
  await page.addStyleTag({ content: '.ui-select-popup{border-width:0!important}' });
  await page.getByRole('combobox', { name: '작품 월 선택' }).click();
  const list = page.getByRole('listbox', { name: '작품 월 선택' });
  const width = () => list.evaluate(node => node.getBoundingClientRect().width);
  const before = await width();
  for (let i = 0; i < 10; i++) await list.evaluate(node => { node.dispatchEvent(new Event('scroll')); });
  expect(await width()).toBe(before);
});
