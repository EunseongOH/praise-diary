/**
 * Motion in the real screens (review build, fake diaries). Functional checks plus screenshots for human review.
 * Frame times are attached as desktop measurements only: they are not a phone result and have no pass threshold.
 */
import { test, expect, type Page } from '@playwright/test';
import { lightI, newPose, poseI } from '../../src/graphics/snowflake/core/h3Refinement/engine';
import { buildSnap } from '../../src/graphics/snowflake/core/snowflakeGrowthReplay/snapshots';
import { startSeedMotion, withSeedMotion } from '../../src/graphics/snowflake/seedMotion';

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
    await open(page, days);
    expect(await frames(page, 600), `${days} days: running`).toBeGreaterThan(2);
    const same = await changed(page, 4, 4), later = await changed(page, 4, 9), oneFrame = await changed(page, 4, 4 + 1 / 60);
    expect(same.ink).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.__snowflakeReview!.sources()[0]!.moving), `${days} days: moving glyphs`).toBeGreaterThan(0);
    expect(same.share).toBe(0);
    expect(later.share, `${days} days`).toBeGreaterThan(0);
    expect(oneFrame.share, `${days} days`).toBeLessThan(later.share);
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

test('day 1 + a same-day diary: the saved screen also starts moving after the event', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, 1);
  // the review seed is on an earlier date, so first make today the only diary date
  await page.evaluate(key => {
    sessionStorage.setItem(key, JSON.stringify({ entries: [{ id: 'one', entryDate: '2026-12-20', createdAt: '2026-12-20T00:00:00.000Z', body: '작은 일을 끝냈다.' }],
      reflections: [], letterDrawUnlockedAt: null, boundaryHour: 0, reducedMotion: false, ideas: [] }));
  }, KEY);
  await page.goto('/');
  await expect(canvas(page)).toBeVisible({ timeout: 30_000 });
  await save(page);
  await expect.poll(() => page.evaluate(() => [...window.__snowflakeReview!.events.values()].at(-1)?.().phase), { timeout: 40_000 }).toBe('done');
  // glyphs that have really started (a screenshot would also change because of the twinkling light)
  await expect.poll(() => page.evaluate(() => window.__snowflakeReview!.sources().map(x => [x.days, x.moving]))).toEqual([[1, 6]]);
});

test('day-1 seed motion: six ring glyphs start exactly at rest, ease in without a jump, and no other day changes', () => {
  test.setTimeout(120_000);
  const day = (n: number) => '2026-12-' + String(n).padStart(2, '0');
  const entry = (n: number, id = 'e' + n) => ({ id, entryDate: day(n), createdAt: day(n) + 'T12:00:00Z', body: '조금 망설였지만 스스로 작은 일을 시작했다.' });
  const build = (days: number, extra = false, still = false) => buildSnap(
    [...Array.from({ length: days }, (_, i) => entry(i + 1)), ...(extra ? [entry(days, 'same')] : [])], days, day(days), { still, seed: 'v1' });

  for (const extra of [false, true]) {
    const rest = build(1, extra), before = JSON.stringify([rest.is.movers, [...rest.is.dynamic]]), seed = withSeedMotion(rest, 10);
    expect(seed.is.movers).toHaveLength(6);
    expect(seed.is.rs.st.active).toBe(rest.is.rs.st.active); // same glyphs, sources and positions
    let move = 0, fade = 0, glow = 0;
    const p = newPose(), q = newPose(), lp = { L: 0, tier: 0 as 0 | 1 | 2 }, lq = { L: 0, tier: 0 as 0 | 1 | 2 };
    for (const { i } of seed.is.movers) {
      for (const t of [0, 10]) {
        poseI(rest.is, i, t, p); poseI(seed.is, i, t, q);
        for (const k of ['x', 'y', 'z', 'a', 'b', 'c', 'd', 'opacity', 'spark'] as const) expect(q[k], k + ' at rest').toBeCloseTo(p[k], 9);
        lightI(rest.is, i, t, p, lp); lightI(seed.is, i, t, q, lq);
        expect(lq.L, 'light at rest').toBeCloseTo(lp.L, 9);
        expect(lq.tier).toBe(lp.tier);
      }
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let f = 600; f <= 3600; f++) {
        poseI(seed.is, i, f / 60, p); lightI(seed.is, i, f / 60, p, lp);
        poseI(seed.is, i, (f + 1) / 60, q); lightI(seed.is, i, (f + 1) / 60, q, lq);
        move = Math.max(move, Math.hypot(q.x - p.x, q.y - p.y)); fade = Math.max(fade, Math.abs(q.opacity - p.opacity)); glow = Math.max(glow, Math.abs(lq.L - lp.L));
        x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
      }
      expect(Math.hypot(x1 - x0, y1 - y0), 'each ring glyph really travels').toBeGreaterThan(2);
    }
    console.log('SEED ' + JSON.stringify({ extra, glyphs: rest.is.rs.st.active.length, move, fade, glow }));
    expect(move).toBeLessThan(0.034); // not faster than the existing days
    expect(fade).toBeLessThan(0.005);
    expect(glow).toBeLessThan(0.01);

    const waiting = withSeedMotion(rest, Infinity);
    poseI(rest.is, waiting.is.movers[0]!.i, 50, p); poseI(waiting.is, waiting.is.movers[0]!.i, 50, q);
    expect(q.x).toBeCloseTo(p.x, 9);
    startSeedMotion(waiting, 50); startSeedMotion(waiting, 90);
    expect(waiting.is.movers.every(m => m.startAt === 50)).toBe(true);
    expect(JSON.stringify([rest.is.movers, [...rest.is.dynamic]])).toBe(before); // the cached snapshot is never changed
  }
  const reduced = build(1, false, true);
  expect(withSeedMotion(reduced, 0)).toBe(reduced);
  for (const days of [2, 8, 15]) {
    const s = build(days);
    expect(withSeedMotion(s, 0)).toBe(s);
    expect(s.is.movers.some(m => m.startAt !== undefined)).toBe(false);
  }
});
