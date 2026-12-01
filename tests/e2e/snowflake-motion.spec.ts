/**
 * Motion in the real screens (review build, fake diaries). Functional checks plus screenshots for human review.
 * Frame times are attached as desktop measurements only: they are not a phone result and have no pass threshold.
 */
import { test, expect, type Page } from '@playwright/test';

const KEY = 'praise-diary:prototype:v1';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const canvas = (page: Page) => page.locator('[data-snowflake="static"] canvas').first();
async function open(page: Page, days: number) {
  await page.setViewportSize({ width: 390, height: 860 });
  await page.goto(`/?snowflakeDays=${days}`);
  if (days) await expect(canvas(page)).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}
async function save(page: Page) {
  await page.getByRole('button', { name: /^칭찬 하나 (더 )?남기기$/ }).last().click();
  await page.getByRole('textbox', { name: '나에게 남길 칭찬' }).fill('오늘은 끝까지 해냈다.');
  await page.locator('button.ui-button--full', { hasText: '칭찬 남기기' }).click();
}
/** share of changed pixels (0–1) between the artwork at two art times */
const changed = (page: Page, from: number, to: number) => page.evaluate(([a, b]) => {
  const c = document.querySelector<HTMLCanvasElement>('[data-snowflake="static"] canvas')!;
  const copy = document.createElement('canvas');
  copy.width = c.width; copy.height = c.height;
  const x = copy.getContext('2d', { willReadFrequently: true })!;
  const at = (t: number) => {
    window.__snowflakeReview!.setTime(t);
    x.clearRect(0, 0, copy.width, copy.height); x.drawImage(c, 0, 0);
    return x.getImageData(0, 0, copy.width, copy.height).data;
  };
  const p = at(a!), q = at(b!);
  let diff = 0, ink = 0;
  for (let i = 0; i < p.length; i += 4) {
    if (p[i + 3]! > 8 || q[i + 3]! > 8) ink++;
    if ([0, 1, 2, 3].some(k => Math.abs(p[i + k]! - q[i + k]!) > 8)) diff++;
  }
  return { ink, share: diff / Math.max(1, ink) };
}, [from, to]);
const frames = (page: Page, ms: number) => page.evaluate(duration => new Promise<number>(resolve => {
  const clocks = [...window.__snowflakeReview!.clocks], before = clocks.reduce((n, c) => n + c.stats.frames, 0);
  setTimeout(() => resolve(clocks.reduce((n, c) => n + c.stats.frames, 0) - before), duration);
}), ms);
/** visible artwork pixels of a screenshot, above and below the centre */
const visible = (page: Page, png: Buffer) => page.evaluate(async src => {
  const img = new Image(); img.src = src; await img.decode();
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const x = c.getContext('2d')!; x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  let top = 0, bottom = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i]! + d[i + 1]! + d[i + 2]! > 240) { if (i / 4 / c.width < c.height / 2) top++; else bottom++; }
  return { top, bottom, all: top + bottom };
}, 'data:image/png;base64,' + png.toString('base64'));
const quantile = (values: number[], q: number) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) * q)] ?? NaN;

test('idle: the artwork really moves, repeats exactly at the same time, and one frame is a much smaller change', async ({ page }, info) => {
  test.setTimeout(240_000);
  const rows: object[] = [];
  for (const days of [1, 2, 3, 5, 8, 10, 14, 15]) {
    // Day 1 has no moving glyph in the approved engine (open design decision), so it is only captured.
    await open(page, days);
    expect(await frames(page, 600), `${days} days: running`).toBeGreaterThan(2);
    const same = await changed(page, 4, 4), later = await changed(page, 4, 9), oneFrame = await changed(page, 4, 4 + 1 / 60);
    expect(same.ink).toBeGreaterThan(0);
    expect(same.share).toBe(0);
    if (days > 1) {
      expect(later.share, `${days} days`).toBeGreaterThan(0);
      expect(oneFrame.share, `${days} days`).toBeLessThan(later.share);
    }
    rows.push({ days, fiveSeconds: later.share, oneFrame: oneFrame.share });
    await page.evaluate(() => window.__snowflakeReview!.setTime(4));
    await page.locator('.home-artwork-stage').screenshot({ path: info.outputPath(`idle-day-${String(days).padStart(2, '0')}.png`) });
  }
  console.log('IDLE ' + JSON.stringify(rows));
});

test('leaving the screen stops every artwork clock; collection tiles never run; returning resumes one', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, 8);
  for (let i = 0; i < 5; i++) {
    await button(page, '설정').click();
    expect(await page.evaluate(() => [window.__snowflakeReview!.clocks.size, window.__snowflakeReview!.sources().length])).toEqual([0, 0]);
    await button(page, '뒤로가기').click();
    await expect(canvas(page)).toBeVisible();
    await expect.poll(() => page.evaluate(() => [...window.__snowflakeReview!.clocks].map(c => c.stats.loops))).toEqual([1]);
  }
  await button(page, '도감').click();
  await expect(canvas(page)).toBeVisible();
  expect(await frames(page, 500)).toBe(0);
});

for (const [from, kind] of [[0, 'first'], [4, 'growth'], [14, 'complete']] as const) {
  test(`saving ${from} → ${from + 1} days plays once (${kind}), settles, and idles; nothing plays before a successful save`, async ({ page }, info) => {
    test.setTimeout(120_000);
    await open(page, from);
    await page.evaluate(() => {
      const original = Storage.prototype.setItem;
      Object.assign(window, { restoreStorage: () => { Storage.prototype.setItem = original; } });
      Storage.prototype.setItem = () => { throw new Error('test quota'); };
    });
    await save(page);
    await expect(page.getByText('저장하지 못했어요. 다시 시도해 주세요.')).toBeVisible();
    await expect(page.locator('[data-snowflake="event"], [data-snowflake="first-growth"], [data-fx]')).toHaveCount(0);
    await page.evaluate(() => (window as unknown as { restoreStorage: () => void }).restoreStorage());
    await page.locator('button.ui-button--full', { hasText: '칭찬 남기기' }).click();

    const stage = page.locator('.illustration-stage');
    const shot = (name: string) => stage.screenshot({ path: info.outputPath(`${kind}-${name}.png`) });
    if (kind === 'first') {
      const art = page.locator('[data-snowflake="first-growth"]');
      await expect(art).toHaveAttribute('data-phase', 'replaying', { timeout: 20_000 });
      // Frozen at fixed times: the seed must grow visibly from its centre, not be wiped in from the bottom.
      const seen: { top: number; bottom: number; all: number }[] = [];
      for (const ms of [300, 700, 1100, 1799]) {
        await art.evaluate((el, t) => { for (const a of el.getAnimations()) { a.pause(); a.currentTime = t; } }, ms);
        seen.push(await visible(page, await shot(`1-at-${ms}ms`)));
      }
      console.log('FIRST ' + JSON.stringify(seen));
      const full = seen.at(-1)!;
      expect(seen[1]!.all, 'partly grown at 700 ms').toBeGreaterThan(0);
      expect(seen[1]!.all, 'partly grown at 700 ms').toBeLessThan(full.all * 0.95);
      seen.forEach((v, i) => {
        if (i) expect(v.all).toBeGreaterThanOrEqual(seen[i - 1]!.all);
        if (v.all > 20) expect(Math.min(v.top, v.bottom) / Math.max(v.top, v.bottom), 'both halves grow together').toBeGreaterThan(0.5);
      });
      await art.evaluate(el => { for (const a of el.getAnimations()) a.play(); });
      await expect(art).toHaveAttribute('data-phase', 'settled', { timeout: 10_000 });
    } else {
      const event = () => page.evaluate(() => {
        const e = [...window.__snowflakeReview!.events.values()].at(-1)?.();
        return e ? { kind: e.kind, phase: e.phase, e: e.e, leaks: e.leaks, frameMs: e.frameMs } : null;
      });
      await expect.poll(async () => (await event())?.e ?? -9, { timeout: 30_000, intervals: [30] }).toBeGreaterThan(0.2);
      await shot('1-early');
      await expect.poll(async () => (await event())?.phase, { timeout: 40_000 }).toBe('done');
      const done = (await event())!;
      expect([done.kind, done.leaks]).toEqual([kind, 0]);
      expect(done.frameMs.length).toBeGreaterThan(0);
      console.log(`FRAMES ${kind} ` + JSON.stringify({ count: done.frameMs.length, p50: quantile(done.frameMs, 0.5), p95: quantile(done.frameMs, 0.95), max: Math.max(...done.frameMs) }));
      await expect(page.locator('[data-fx]')).toHaveCount(0);
    }
    await shot('2-settled');
    expect(await frames(page, 600)).toBeGreaterThan(2);
    const entries = await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)!).entries.length, KEY);
    expect(entries).toBe(from + 1);

    // open the writer and come back to the same saved screen: no second play
    await button(page, '칭찬 하나 더 남기기').click();
    await button(page, '뒤로가기').click();
    await expect(page.getByText('칭찬을 잘 남겼어요.')).toBeVisible();
    await expect(canvas(page)).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('[data-snowflake="event"], [data-snowflake="first-growth"], [data-fx]')).toHaveCount(0);
  });
}
