import { test, expect } from '@playwright/test';

test('AIT sandbox: first entry shows the actual brand artwork and one compact home hint, not a tour', async ({page}) => {
  await page.clock.install({ time: new Date('2026-12-20T12:00:00+09:00') });
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/');
  const entry = page.getByRole('dialog', {name:'다정록 첫 만남'});
  await expect(entry).toBeVisible();
  await expect(entry.getByRole('heading', {name:'다정록'})).toBeVisible();
  await expect(entry.getByText('오늘도 나에게 다정한 한 줄')).toBeVisible();

  // Motion-reduction respects manual reading instead of autoplay.
  await entry.getByRole('button', {name:'다음'}).click();
  await expect(entry.getByText('12월의 눈꽃')).toBeVisible();
  await expect(entry.locator('[data-entry-artwork-preview="snowflake"]')).toBeVisible({timeout:30_000});
  await expect(entry).toHaveAttribute('data-artwork-motion', 'off');
  await expect(entry.locator('.entry-experience__words')).toHaveCount(0);
  await expect(entry.locator('.snowflake-artwork[data-live="off"]')).toBeVisible({timeout:30_000});
  await entry.getByRole('button', {name:'홈으로'}).click();
  await expect(entry).toHaveCount(0);

  const intro = page.getByRole('complementary', {name:'첫 칭찬 안내'});
  await expect(intro).toBeVisible();
  await expect(intro.getByText('오늘의 작은 칭찬부터 시작해요.')).toBeVisible();
  await expect(page.getByRole('button',{name:'첫 칭찬 남기기'})).toBeVisible();

  await intro.getByRole('button', {name:'첫 칭찬 안내 닫기'}).click();
  await expect(intro).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('dialog',{name:'다정록 첫 만남'})).toBeVisible();
  // Return visit: only the short brand; no repeated monthly preview or tutorial.
  await expect(page.locator('.entry-experience')).toHaveAttribute('data-entry-scenario','empty-return');
  await page.getByRole('button',{name:'홈으로'}).click();
  await expect(page.getByRole('complementary', {name:'첫 칭찬 안내'})).toHaveCount(0);
});

test('AIT sandbox: first-write CTA opens the existing writer without inventing a record', async ({page}) => {
  await page.clock.install({ time: new Date('2026-12-20T12:00:00+09:00') });
  await page.setViewportSize({width: 320, height: 640});
  await page.goto('/');
  await page.getByRole('dialog',{name:'다정록 첫 만남'}).getByRole('button',{name:'다음'}).click();
  await page.getByRole('dialog',{name:'다정록 첫 만남'}).getByRole('button',{name:'홈으로'}).click();
  await page.getByRole('button',{name:'첫 칭찬 남기기'}).click();
  await expect(page.getByRole('textbox', {name:'나에게 남길 칭찬'})).toBeVisible();
  await expect(page.getByRole('complementary', {name:'첫 칭찬 안내'})).toHaveCount(0);
  await expect(page.locator('[data-date="2026-12-20"]')).toHaveCount(0); // Writer shows a date button, not home calendar.
  await expect(page.getByRole('button', {name:/일기를 남길 날짜/})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});


test('first visit gathers fictional diary phrases into a living December snowflake without a longer introduction', async ({ page }) => {
  // The default review E2E disables movement. This test explicitly exercises
  // the real non-reduced first-visit path and never signs in or saves a diary.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const entry = page.getByRole('dialog', { name: '다정록 첫 만남' });
  await expect(entry).toHaveAttribute('data-entry-scenario', 'first');
  await expect(entry).toHaveAttribute('data-artwork-motion', 'on');

  await expect(entry).toHaveAttribute('data-entry-phase', 'gather', { timeout: 8000 });
  const words = entry.locator('[data-entry-words="gather"] .entry-experience__word');
  await expect(words).toHaveCount(6);
  await expect(entry.locator('.snowflake-onboarding-growth')).toBeVisible({ timeout: 20_000 });

  await expect(entry).toHaveAttribute('data-entry-phase', 'hold', { timeout: 6500 });
  await expect(entry.locator('.snowflake-artwork[data-live="on"]')).toBeVisible({ timeout: 10000 });
  await expect(entry.locator('.entry-experience__word')).toHaveCount(0);
  await expect.poll(() => entry.locator('.entry-experience__artwork-wrap')
    .evaluate(element => getComputedStyle(element).animationName))
    .toContain('entry-artwork-breathe');
  await expect(entry).toHaveCount(0, { timeout: 4000 });
});


test('first visit genuinely blooms through the fifteen real preview stages', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/?journey=new&reset=1');
  const entry = page.getByRole('dialog', { name: '다정록 첫 만남' });
  await expect(entry).toHaveAttribute('data-entry-growth', 'ready', { timeout: 20000 });
  await expect(entry).toHaveAttribute('data-entry-phase', 'gather', { timeout: 15000 });
  const cover = entry.locator('.snowflake-onboarding-growth__cover');
  await expect(cover).toBeVisible({ timeout: 20000 });
  await expect.poll(async () => Number(await cover.getAttribute('data-growth-day')), { timeout: 4000 })
    .toBeGreaterThanOrEqual(2);
  const growth = entry.locator('.snowflake-onboarding-growth');
  await expect(growth).toHaveAttribute('data-growth-status', 'complete', { timeout: 15000 });
  await expect(growth).toHaveAttribute('data-growth-day', '15');
  await expect(growth).toHaveAttribute('data-growth-handoff', 'settled', { timeout: 5000 });
  // After the crossfade there must be precisely one final I3 canvas, never
  // a transparent replay canvas or a blank covering layer.
  await expect(growth.locator('.snowflake-onboarding-growth__cover')).toHaveCount(0);
  await expect(growth.locator('.snowflake-artwork[data-live="on"] canvas')).toHaveCount(1);
});
