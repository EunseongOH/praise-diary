/**
 * Real app navigation (review build, demo date 2026-12-20, fake diaries only). Compares the glyph sources each screen
 * is really using (entry id : grapheme index : slot, never text), not just "a canvas is visible".
 */
import { test, expect, type Page } from '@playwright/test';

const KEY = 'praise-diary:prototype:v1';
const day = (n: number) => `2026-12-${String(n).padStart(2, '0')}`;
const entry = (id: string, n: number, body: string, hour = 12) =>
  ({ id, entryDate: day(n), createdAt: `${day(n)}T${hour}:00:00.000Z`, title: `제목 ${id}`, body, referencePrompt: '가상 질문' });
type Entry = ReturnType<typeof entry>;
const THREE = [entry('a', 15, '연두구름을 보았다.'), entry('b', 16, '분홍종이를 접었다.'), entry('c', 17, '파란우산을 폈다.')];

async function start(page: Page, entries: Entry[], extra: object = {}) {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width: 390, height: 860 });
  await page.addInitScript(([key, state]) => { if (!sessionStorage.getItem(key)) sessionStorage.setItem(key, state); },
    [KEY, JSON.stringify({ entries, reflections: [], letterDrawUnlockedAt: null, boundaryHour: 0, reducedMotion: false, ideas: [], ...extra })] as const);
  await page.goto('/');
  return errors;
}
const stored = (page: Page) => page.evaluate(key => JSON.parse(sessionStorage.getItem(key)!), KEY);
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** the glyph sources of the only artwork on this screen, once it shows the expected number of days */
async function sources(page: Page, days: number) {
  // Days and glyphs come from ONE read: while the saved screen changes from the still picture to its growth event, the
  // hook lists no artwork for a moment, so a second read could miss the one that was just checked.
  let found: { days: number; glyphs: string[] }[] = [];
  await expect.poll(async () => {
    found = await page.evaluate(() => window.__snowflakeReview?.sources().map(({ days, glyphs }) => ({ days, glyphs })) ?? []);
    return found.map(s => s.days);
  }, { timeout: 30_000 }).toEqual([days]);
  return found[0]!.glyphs;
}
/** home, collection tile and month detail must draw exactly the same glyphs; ends on home */
async function sameEverywhere(page: Page, days: number) {
  const home = await sources(page, days);
  await button(page, '도감').click();
  expect(await sources(page, days), 'collection tile').toEqual(home);
  await page.locator('.month-tile[data-month="2026-12"]').click();
  expect(await sources(page, days), 'month detail').toEqual(home);
  await button(page, '뒤로가기').click();
  await button(page, '홈').click();
  await sources(page, days);
  return home;
}
const ids = (glyphs: string[]) => [...new Set(glyphs.map(g => g.split(':')[0]!))].sort();
async function openFromCalendar(page: Page, date: string, title: string) {
  await button(page, '달력으로 보기').click();
  await page.locator(`[data-date="${date}"]`).click();
  await button(page, '이날의 칭찬 보기').click();
  await page.locator('.diary-row').filter({ hasText: title }).click();
}
async function backToArtwork(page: Page) {
  await button(page, '뒤로가기').click();
  await button(page, '작품으로 보기').click();
}

test('add, edit and delete keep home, saved screen, collection and detail on the same glyphs', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = await start(page, THREE, {
    reflections: [{ id: 'r', entryId: 'a', body: '작품에없는마음', reflectionDate: day(18), createdAt: 'x', updatedAt: 'x' }],
  });
  expect(ids(await sameEverywhere(page, 3))).toEqual(['a', 'b', 'c']);

  // edit: the two-character body leaves no position of the longer old body
  await openFromCalendar(page, day(17), '제목 c');
  await button(page, '일기 수정하기').click();
  await page.getByRole('textbox', { name: '나에게 남길 칭찬' }).fill('좋다');
  await button(page, '수정 완료').click();
  await expect(page.getByText('수정한 내용을 저장했어요.')).toBeVisible();
  await button(page, '뒤로가기').click();
  await backToArtwork(page);
  const edited = (await sameEverywhere(page, 3)).filter(g => g.startsWith('c:'));
  expect(edited.length).toBeGreaterThan(0);
  expect(edited.every(g => Number(g.split(':')[1]) < 2)).toBe(true);

  // new day, then a second diary on the same day: the saved screen settles on the same glyphs as home
  for (const [body, days] of [['새로운 날의 칭찬이다.', 4], ['같은 날 한 번 더 칭찬한다.', 4]] as const) {
    await page.getByRole('button', { name: /^칭찬 하나 (더 )?남기기$/ }).last().click();
    await page.getByRole('textbox', { name: '나에게 남길 칭찬' }).fill(body);
    await page.locator('button.ui-button--full', { hasText: '칭찬 남기기' }).click();
    await expect(page.getByText('칭찬을 잘 남겼어요.')).toBeVisible();
    const newest = (await stored(page)).entries.at(-1) as Entry;
    expect(newest.entryDate).toBe(day(20));
    // New day count may already match while a newly added same-day glyph is still
    // being calculated. Wait for the *actual new source*, not just the old day count.
    await expect.poll(async () => ids(await sources(page, days)), { timeout: 30_000 }).toContain(newest.id);
    const saved = await sources(page, days);
    await button(page, '홈으로 돌아가기').click();
    expect(await sameEverywhere(page, days)).toEqual(saved);
  }

  // delete one of two (same days), then the last one of that date (one day less)
  for (const [impact, days] of [['이 일기를 삭제하면 그래픽에서 해당 글자가 사라져요.', 4], ['12월의 눈꽃이 조금 녹아요.', 3]] as const) {
    const target = ((await stored(page)).entries as Entry[]).filter(e => e.entryDate === day(20)).at(-1)!;
    await openFromCalendar(page, day(20), target.body);
    await button(page, '일기 삭제하기').click();
    await expect(page.getByRole('alertdialog')).toContainText(impact);
    await page.getByRole('alertdialog').getByRole('button', { name: '삭제하기', exact: true }).click();
    await expect(page.getByText('일기를 삭제했어요.')).toBeVisible();
    await backToArtwork(page);
    expect(ids(await sameEverywhere(page, days))).not.toContain(target.id);
  }
  expect(errors).toEqual([]);
});

test('rediscovery stays open after deleting to 9 and then everything; delete-all needs the exact phrase', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = await start(page, Array.from({ length: 10 }, (_, i) => entry(`t${i}`, 10, `가상 칭찬 ${i}`, 10 + i)));
  await openFromCalendar(page, day(10), '제목 t3');
  await button(page, '일기 삭제하기').click();
  await page.getByRole('alertdialog').getByRole('button', { name: '삭제하기', exact: true }).click();
  await expect(page.locator('.diary-row')).toHaveCount(9);
  await button(page, '뒤로가기').click();
  await button(page, '꺼내보기').click();
  await expect(button(page, '칭찬 하나 꺼내보기')).toBeEnabled();

  await button(page, '홈').click();
  await button(page, '설정').click();
  await button(page, '기록 관리').click();
  await button(page, '모든 칭찬일기 삭제').click();
  const dialog = page.getByRole('alertdialog');
  await dialog.getByRole('button', { name: '계속' }).click();
  await dialog.getByLabel('확인 문구').fill('모든 기록');
  await expect(dialog.getByRole('button', { name: '다음' })).toBeDisabled();
  await dialog.getByLabel('확인 문구').fill('모든 기록 삭제');
  await dialog.getByRole('button', { name: '다음' }).click();
  expect((await stored(page)).entries).toHaveLength(9); // nothing is deleted before the last step
  await dialog.getByRole('button', { name: '모두 삭제하기' }).click();
  await expect(page.getByText('모든 칭찬일기를 삭제했어요.')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__snowflakeReview?.builds() ?? 0)).toBe(0); // FREEZE-10: no text in the artwork cache
  const state = await stored(page);
  expect([state.entries, state.reflections]).toEqual([[], []]);
  expect(state.letterDrawUnlockedAt).toBeTruthy();
  await button(page, '뒤로가기').click(); await button(page, '뒤로가기').click();
  await button(page, '꺼내보기').click();
  await expect(page.locator('.rediscover-screen')).toHaveAttribute('data-locked', 'false');
  await expect(page.getByText('지금은 꺼내볼 칭찬이 없어요.')).toBeVisible();
  expect(await page.evaluate(() => window.__snowflakeReview?.sources() ?? [])).toEqual([]);
  expect(errors).toEqual([]);
});

test('FREEZE-10: deleting a diary also clears its text from the artwork cache in memory', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = await start(page, THREE);
  await sources(page, 3);
  const builds = () => page.evaluate(() => window.__snowflakeReview!.builds());
  expect(await builds()).toBeGreaterThan(0);
  await openFromCalendar(page, day(16), '제목 b');
  await button(page, '일기 삭제하기').click();
  await page.getByRole('alertdialog').getByRole('button', { name: '삭제하기' }).click();
  await expect.poll(builds).toBe(0); // a new, empty cache
  await backToArtwork(page);
  expect(ids(await sources(page, 2))).toEqual(['a', 'c']);
  expect(await builds()).toBe(1); // only the new state was built
  expect(errors).toEqual([]);
});

test('CLOSE-B: editing a diary in an artwork rebuilds it from the new text only, with no growth or completion motion', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = await start(page, THREE);
  const before = await sources(page, 3);
  const builds = () => page.evaluate(() => window.__snowflakeReview!.builds());
  expect(await builds()).toBeGreaterThan(0);
  await openFromCalendar(page, day(16), '제목 b');
  await button(page, '일기 수정하기').click();
  await page.getByRole('textbox', { name: '나에게 남길 칭찬' }).fill('짧게고침');
  await button(page, '수정 완료').click();
  await expect(page.getByText('수정한 내용을 저장했어요.')).toBeVisible();
  await expect.poll(builds).toBe(0); // the cache keyed by the old text is gone
  await expect(page.getByText(/피어났어요|완성됐어요|조금 더/)).toHaveCount(0);
  await button(page, '뒤로가기').click(); // from the diary to the day's list
  await backToArtwork(page);
  const after = await sources(page, 3); // the same days: a correction is not growth
  expect(ids(after)).toEqual(['a', 'b', 'c']);
  expect(after.filter(g => g.startsWith('b:')).every(g => Number(g.split(':')[1]) < [...'짧게고침'].length)).toBe(true);
  expect(after).not.toEqual(before);
  expect(await builds()).toBe(1);
  expect(errors).toEqual([]);
});

test('a diary saved to an earlier date of this month is in the same artwork on every screen', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = await start(page, THREE);
  await sameEverywhere(page, 3);
  await button(page, '달력으로 보기').click();
  await page.locator(`[data-date="${day(2)}"]`).click(); // before every other diary
  await page.locator('.home-integrated > .ui-button--primary').click();
  await page.getByRole('textbox', { name: '나에게 남길 칭찬' }).fill('하얀조개를 주웠다.');
  await page.locator('button.ui-button--full', { hasText: '칭찬 남기기' }).click();
  await expect(page.getByText('칭찬을 잘 남겼어요.')).toBeVisible();
  const saved = (await stored(page)).entries as Entry[];
  expect(saved.at(-1)).toMatchObject({ entryDate: day(2) });
  const onSavedScreen = await sources(page, 4);
  await button(page, '홈으로 돌아가기').click();
  await button(page, '작품으로 보기').click();
  const everywhere = await sameEverywhere(page, 4);
  expect(everywhere).toEqual(onSavedScreen);
  expect(ids(everywhere)).toEqual(['a', 'b', 'c', saved.at(-1)!.id].sort());

  // Another diary on the same earlier date adds its letters, but no day.
  await button(page, '달력으로 보기').click();
  await page.locator(`[data-date="${day(2)}"]`).click();
  await page.locator('.home-integrated > .ui-button--primary').click();
  await page.getByRole('textbox', { name: '나에게 남길 칭찬' }).fill('노란단풍을 모았다.');
  await page.locator('button.ui-button--full', { hasText: '칭찬 남기기' }).click();
  await expect(page.getByText('칭찬을 잘 남겼어요.')).toBeVisible();
  await button(page, '홈으로 돌아가기').click();
  await button(page, '작품으로 보기').click();
  expect(ids(await sameEverywhere(page, 4))).toContain(((await stored(page)).entries as Entry[]).at(-1)!.id);
  expect(errors).toEqual([]);
});

test('a failed save keeps the draft and never shows success; leaving asks first; yesterday is saved as yesterday', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = await start(page, THREE);
  await page.getByRole('button', { name: /^칭찬 하나 남기기$/ }).last().click();
  const body = page.getByRole('textbox', { name: '나에게 남길 칭찬' });
  const save = page.locator('button.ui-button--full', { hasText: '칭찬 남기기' });
  await expect(save).toBeDisabled();
  await body.fill('지켜야 할 가상 초안');
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Object.assign(window, { restoreStorage: () => { Storage.prototype.setItem = original; } });
    Storage.prototype.setItem = () => { throw new Error('test quota'); };
  });
  await save.click();
  await expect(page.getByText('저장하지 못했어요. 다시 시도해 주세요.')).toBeVisible();
  await expect(body).toHaveValue('지켜야 할 가상 초안');
  await expect(page.getByText('칭찬을 잘 남겼어요.')).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { restoreStorage: () => void }).restoreStorage());

  await button(page, '뒤로가기').click();
  await page.getByRole('alertdialog').getByRole('button', { name: '취소' }).click();
  await expect(body).toHaveValue('지켜야 할 가상 초안');

  await page.getByRole('button', { name: /^일기를 남길 날짜/ }).click();
  await page.locator('.ui-date-sheet [data-date="2026-12-19"]').click();
  await page.getByRole('button', { name: '12월 19일로 변경' }).click();
  await expect(body).toHaveValue('지켜야 할 가상 초안');
  await save.click();
  await expect(page.getByText('칭찬을 잘 남겼어요.')).toBeVisible();
  const entries = (await stored(page)).entries as Entry[];
  expect(entries).toHaveLength(4);
  expect(entries.at(-1)).toMatchObject({ entryDate: day(19), body: '지켜야 할 가상 초안' });

  await button(page, '칭찬 하나 더 남기기').click();
  await button(page, '제목 추가').click();
  await page.getByRole('textbox', { name: '제목 (선택)' }).fill('제목만 쓴 초안');
  await button(page, '뒤로가기').click();
  await page.getByRole('alertdialog').getByRole('button', { name: '작성 그만하기' }).click();
  expect((await stored(page)).entries).toHaveLength(4);
  expect(errors).toEqual([]);
});
