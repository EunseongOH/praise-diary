/**
 * Choosing the date of a new diary in the real app screens (browser storage, fake diaries). The clock is fixed, so the
 * result never depends on the day the tests run. The demo has no account, so its first date is the launch date. Join
 * months are tested with the real server code in tests/firebase and tests/draft-sync.
 */
import { test, expect, type Page } from '@playwright/test';

const DIARIES = 'praise-diary:prototype:v1', DRAFT = 'dajeongrok:draft:v2:browser-preview:new-current';
const entry = (id: string, entryDate: string, body: string) => ({ id, entryDate, createdAt: `${entryDate}T03:00:00.000Z`, body });
const ENTRIES = [entry('a', '2027-03-07', '3월 7일 첫 글'), entry('b', '2027-03-07', '3월 7일 둘째 글'), entry('c', '2027-01-04', '1월 글')];

async function start(page: Page, { now = '2027-03-20T12:00:00+09:00', entries = ENTRIES, boundaryHour = 0 } = {}) {
  await page.clock.setFixedTime(new Date(now));
  await page.route('https://**/*', route => route.abort());
  await page.addInitScript(([key, state]) => { if (!sessionStorage.getItem(key)) sessionStorage.setItem(key, state); },
    [DIARIES, JSON.stringify({ entries, reflections: [], letterDrawUnlockedAt: null, boundaryHour, reducedMotion: true, ideas: [] })] as const);
  await page.goto('/');
}
const saved = (page: Page) => page.evaluate(key => JSON.parse(sessionStorage.getItem(key)!).entries as ReturnType<typeof entry>[], DIARIES);
const draft = (page: Page) => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null'), DRAFT);
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const plus = (page: Page) => page.locator('.home-toolbar-actions').getByRole('button', { name: '칭찬 남기기', exact: true });
const bottom = (page: Page) => page.locator('.home-integrated > .ui-button--primary');
const day = (page: Page, date: string) => page.locator(`.home-integrated [data-date="${date}"]`);
const selected = (page: Page) => page.locator('.home-integrated [data-date][aria-pressed=true]');
const body = (page: Page) => page.getByRole('textbox', { name: '나에게 남길 칭찬' });
const writerDate = (page: Page) => page.getByRole('button', { name: /^일기를 남길 날짜/ });
const picker = (page: Page) => page.getByRole('dialog', { name: '일기를 남길 날짜 선택' });
const pick = (page: Page, date: string) => picker(page).locator(`[data-date="${date}"]`);
const confirm = (page: Page) => picker(page).getByRole('button', { name: /로 변경$/ });
const note = (page: Page) => page.getByText('지난달에 대한 칭찬은 기록은 남지만, 작품에는 반영되지 않아요.', { exact: true });
const heading = (page: Page) => picker(page).locator('.ui-period-heading');
async function choose(page: Page, date: string) {
  await pick(page, date).click();
  await confirm(page).click();
  await expect(picker(page)).toHaveCount(0);
}
const back = (page: Page) => button(page, '뒤로가기').click();
const save = (page: Page) => page.locator('.writer-layout .ui-button--full');
async function showMonth(page: Page, label: string, list = '달력 월 선택') {
  await page.getByRole('combobox', { name: list }).click();
  await page.getByRole('option', { name: label }).click();
}
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('DATEWIN-06/08: the artwork home, and a calendar without a selected date, always start with today', async ({ page }) => {
  await start(page);
  await showMonth(page, '2027년 1월', '작품 월 선택');
  await expect(bottom(page)).toHaveText('이달의 칭찬 보기'); // as before
  await plus(page).click();
  await expect(writerDate(page)).toHaveAttribute('data-value', '2027-03-20');
  await expect(writerDate(page)).toHaveText('3월 20일');
  await back(page);

  await button(page, '달력으로 보기').click(); // still January
  for (const write of [plus, bottom]) {
    await expect(bottom(page)).toHaveText('오늘의 칭찬 남기기');
    await write(page).click();
    await expect(writerDate(page)).toHaveAttribute('data-value', '2027-03-20');
    await back(page);
  }
  await button(page, '이달의 칭찬 보기').click(); // a past month's diaries can still be read from the calendar
  await expect(page.getByText('1월 글')).toBeVisible();
});

test('DATEWIN-07/09/10/11: any allowed date can be selected, both write buttons use it, and reading diaries still works', async ({ page }) => {
  await start(page);
  await button(page, '달력으로 보기').click();
  await expect(day(page, '2027-03-09')).toHaveAttribute('aria-label', '2027년 3월 9일 기록 없음');
  await day(page, '2027-03-09').click();
  await expect(selected(page)).toHaveAttribute('data-date', '2027-03-09');
  await expect(bottom(page)).toHaveText('3월 9일의 칭찬 남기기');
  await expect(button(page, '이날의 칭찬 보기')).toHaveCount(0);
  for (const write of [plus, bottom]) {
    await write(page).click();
    await expect(writerDate(page)).toHaveAttribute('data-value', '2027-03-09');
    await expect(body(page)).toHaveAttribute('placeholder', /^그날의 나에게/);
    await writerDate(page).click();
    await expect(picker(page).locator('[data-date][aria-pressed=true]')).toHaveAttribute('data-date', '2027-03-09');
    await page.keyboard.press('Escape');
    await back(page);
    await expect(selected(page)).toHaveAttribute('data-date', '2027-03-09');
  }
  await day(page, '2027-03-09').click(); // pressing it again removes the selection
  await expect(selected(page)).toHaveCount(0);
  await expect(bottom(page)).toHaveText('칭찬 하나 남기기');

  // A date with diaries: selecting it does not leave the calendar, and its diaries are one press away.
  await expect(day(page, '2027-03-07')).toHaveAttribute('aria-label', '2027년 3월 7일 기록 있음');
  const writeButton = await bottom(page).boundingBox();
  await day(page, '2027-03-07').click();
  expect(await bottom(page).boundingBox()).toEqual(writeButton); // selecting a date does not move it
  await expect(selected(page)).toHaveAttribute('data-date', '2027-03-07');
  await expect(day(page, '2027-03-07')).toHaveClass(/has-entry/);
  const style = (date: string) => day(page, date).locator('span').evaluate(e => {
    const { backgroundColor, boxShadow } = getComputedStyle(e);
    return { backgroundColor, boxShadow, dot: getComputedStyle(e, '::after').content !== 'none' };
  });
  await page.mouse.move(0, 0);
  const [chosen, today, plain] = [await style('2027-03-07'), await style('2027-03-20'), await style('2027-03-10')];
  expect([chosen.dot, today.dot, chosen.boxShadow, today.backgroundColor]).toEqual([true, false, 'none', plain.backgroundColor]);
  expect(chosen.backgroundColor).not.toBe(plain.backgroundColor);
  expect(today.boxShadow).not.toBe('none');
  await expect(day(page, '2027-03-20')).toHaveAttribute('aria-current', 'date');
  await expect(day(page, '2027-03-20')).toHaveAttribute('aria-pressed', 'false');
  await button(page, '이날의 칭찬 보기').click();
  await expect(page.getByText('3월 7일 첫 글')).toBeVisible();
  await expect(page.getByText('3월 7일 둘째 글')).toBeVisible();
  await back(page);
  await expect(selected(page)).toHaveAttribute('data-date', '2027-03-07');

  // Another month, or the artwork, clears the selection, also after coming back.
  await button(page, '이전 달').click();
  await button(page, '다음 달').click();
  await expect(selected(page)).toHaveCount(0);
  await day(page, '2027-03-07').click();
  await button(page, '작품으로 보기').click();
  await plus(page).click();
  await expect(writerDate(page)).toHaveAttribute('data-value', '2027-03-20');
  await back(page);
  await button(page, '달력으로 보기').click();
  await expect(selected(page)).toHaveCount(0);
});

test('future dates and dates before the first allowed one cannot be selected; every allowed month can be reached', async ({ page }) => {
  // July, a month without a theme or a diary, must still be reachable. An old diary outside the window can still be read.
  await start(page, { now: '2027-08-20T12:00:00+09:00', entries: [...ENTRIES, entry('old', '2026-11-29', '범위 밖의 예전 글')] });
  await button(page, '달력으로 보기').click();
  await expect(day(page, '2027-08-20')).toBeEnabled();
  await expect(day(page, '2027-08-21')).toBeDisabled();
  await showMonth(page, '2027년 7월');
  await day(page, '2027-07-31').click();
  await expect(bottom(page)).toHaveText('7월 31일의 칭찬 남기기');
  await showMonth(page, '2026년 12월');
  await expect(day(page, '2026-12-01')).toBeEnabled();
  await showMonth(page, '2026년 11월');
  await expect(day(page, '2026-11-30')).toBeDisabled();
  await expect(day(page, '2026-11-29')).toHaveAttribute('aria-label', '2026년 11월 29일 기록 보기');
  await expect(day(page, '2026-11-29')).not.toHaveAttribute('aria-pressed');
  await day(page, '2026-11-29').click();
  await expect(page.getByText('범위 밖의 예전 글')).toBeVisible();
  await back(page);
  await plus(page).click();
  await expect(writerDate(page)).toHaveAttribute('data-value', '2027-08-20');
  await writerDate(page).click();
  await expect(button(page, '다음 달')).toHaveCount(0); // no empty arrow is left
  await heading(page).click();
  await expect(button(page, '다음 해')).toHaveCount(0);
  await expect(picker(page).getByRole('button', { name: '2027년 9월' })).toBeDisabled();
  await button(page, '이전 해').click();
  await expect(button(page, '이전 해')).toHaveCount(0);
  await expect(button(page, '다음 해')).toBeVisible();
  await expect(picker(page).getByRole('button', { name: '2026년 11월' })).toBeDisabled();
  await expect(picker(page).getByRole('button', { name: '2026년 12월' })).toHaveAttribute('aria-pressed', 'true');
});

test('DATEWIN-12/13, FREEZE-06/09: changing the date keeps the title, text and question; a past month gets the record, but its artwork stays', async ({ page }) => {
  await start(page);
  await plus(page).click();
  await button(page, '제목 추가').click();
  await page.getByRole('textbox', { name: '제목 (선택)' }).fill('지켜야 할 제목');
  await body(page).fill('지켜야 할 본문');
  await button(page, '어떤 칭찬을 남길지 고민되나요?').click();
  const option = page.locator('.ui-prompt-option').first();
  const question = await option.innerText();
  expect(question).toMatch(/^오늘 /);
  await option.click();
  const chosen = page.locator('.writer-selected-prompt');

  for (const [date, word] of [['2027-03-19', '어제 '], ['2027-03-02', '그날 '], ['2027-03-20', '오늘 ']] as const) {
    await writerDate(page).click();
    await choose(page, date);
    await expect(writerDate(page)).toBeFocused();
    await expect(chosen).toContainText(word);
  }
  await expect(chosen).toContainText(question);
  await writerDate(page).click();
  await heading(page).click();
  await picker(page).getByRole('button', { name: '2027년 2월' }).click();
  await pick(page, '2027-02-28').click();
  await page.keyboard.press('Escape'); // not confirmed, so nothing changes
  await expect(writerDate(page)).toHaveAttribute('data-value', '2027-03-20');
  await writerDate(page).click();
  await button(page, '이전 달').click();
  await choose(page, '2027-02-28');
  await expect(writerDate(page)).toHaveText('2월 28일');
  await expect(page.getByRole('textbox', { name: '제목 (선택)' })).toHaveValue('지켜야 할 제목');
  await expect(body(page)).toHaveValue('지켜야 할 본문');
  await expect.poll(() => draft(page)).toMatchObject({ entryDate: '2027-02-28', title: '지켜야 할 제목', body: '지켜야 할 본문' });
  expect((await draft(page)).referencePrompt).toMatch(/^그날 /);

  // Restored, its question still follows a later date change.
  await page.reload();
  await plus(page).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '이어서 작성하기' }).click();
  await expect(writerDate(page)).toHaveAttribute('data-value', '2027-02-28');
  await writerDate(page).click();
  await expect(note(page)).toBeVisible(); // reopened on February
  await choose(page, '2027-02-03');
  await expect(note(page)).toHaveCount(0); // never on the writing screen itself
  await expect(chosen).toContainText('그날 ');
  await save(page).click();
  await expect(page.getByText('마감된 작품에는 반영되지 않아요.', { exact: true })).toBeVisible(); // February had closed
  await expect(page.getByRole('combobox', { name: '작품 월 선택' })).toHaveAttribute('data-value', '2027-02');
  await expect(page.locator('.home-save-feedback__message')).toHaveText('2월 3일의 칭찬으로 기록했어요.'); // the chosen date
  await expect(page.locator('.home-artwork-count')).toHaveText('0일의 칭찬'); // closed artwork did not grow
  expect((await saved(page)).at(-1)).toMatchObject({ entryDate: '2027-02-03', artworkExcluded: true, title: '지켜야 할 제목', body: '지켜야 할 본문' });
  await expect.poll(() => draft(page)).toBeNull();

  // The home toolbar's plus still creates a new diary for today, independently of the viewed month.
  await plus(page).click();
  await expect(writerDate(page)).toHaveAttribute('data-value', '2027-03-20');
  await back(page);
  await expect(page.locator('.home-integrated')).toBeVisible();
  await showMonth(page, '2027년 3월', '작품 월 선택');
  await expect(page.locator('.home-artwork-count')).toHaveText('1일의 칭찬'); // March is unchanged
  await showMonth(page, '2027년 2월', '작품 월 선택');
  await expect(page.locator('.home-artwork-count')).toHaveText('0일의 칭찬');
  await button(page, '달력으로 보기').click();
  await expect(page.locator('.home-calendar-day.has-entry')).toHaveAttribute('data-date', '2027-02-03');
  await button(page, '이달의 칭찬 보기').click();
  await expect(page.getByText('지켜야 할 제목')).toBeVisible();
  await back(page);
  await button(page, '도감').click();
  await page.locator('.month-tile[data-month="2027-02"]').click();
  await expect(page.locator('.collection-meta')).toHaveText('작품에 담긴 칭찬이 없어요');
  await button(page, '이달의 칭찬 보기').click();
  await expect(page.getByText('지켜야 할 제목')).toBeVisible();
});

test('FREEZE-07: several diaries on one past date of this month add one day', async ({ page }) => {
  await start(page);
  for (const text of ['같은 날 첫 글', '같은 날 둘째 글']) {
    await button(page, '달력으로 보기').click();
    await day(page, '2027-03-10').click();
    await bottom(page).click();
    await writerDate(page).click();
    await expect(note(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await body(page).fill(text);
    await save(page).click();
    await expect(page.locator('.artwork-slot')).toHaveCount(1);
    await expect(page.locator('.home-integrated')).toBeVisible();
    await expect(selected(page)).toHaveCount(0);
    await expect(page.locator('.home-artwork-count')).toHaveText('2일의 칭찬'); // March 7 and 10
  }
  expect((await saved(page)).filter(e => e.entryDate === '2027-03-10')).toHaveLength(2);
  expect(JSON.stringify(await saved(page))).not.toContain('artwork');
});

test('FREEZE-01/02/03/04/05: the note appears only for a past month, and arrows only where a month can be opened', async ({ page }) => {
  // FREEZE-01: the launch month. There is nowhere to move, so there is no arrow, month list or note.
  await start(page, { now: '2026-12-20T12:00:00+09:00', entries: [] });
  await plus(page).click();
  await expect(writerDate(page)).toHaveText('12월 20일');
  await writerDate(page).click();
  await expect(heading(page)).toHaveText('2026년 12월');
  await expect(picker(page).locator('.ui-date-header button, .ui-date-header svg')).toHaveCount(0);
  await expect(note(page)).toHaveCount(0);
  await expect(picker(page).locator('p')).toHaveCount(0);

  // FREEZE-02~04: January of someone who could already write in December.
  await page.clock.setFixedTime(new Date('2027-01-08T12:00:00+09:00'));
  await page.reload();
  await plus(page).click();
  await writerDate(page).click();
  for (let i = 0; i < 2; i++) {
    await expect(note(page)).toHaveCount(0);
    await expect(button(page, '다음 달')).toHaveCount(0);
    await expect(pick(page, '2027-01-09')).toBeDisabled();
    await button(page, '이전 달').click();
    await expect(heading(page)).toHaveText('2026년 12월');
    await expect(note(page)).toHaveCount(1);
    await expect(note(page)).toBeVisible();
    await expect(button(page, '이전 달')).toHaveCount(0);
    await expect(pick(page, '2026-12-27')).toBeEnabled();
    const style = await note(page).evaluate(e => { const { fontSize, color, backgroundColor } = getComputedStyle(e); return { fontSize, color, backgroundColor }; });
    expect(style).toEqual({ fontSize: '13px', color: 'rgb(184, 174, 200)', backgroundColor: 'rgba(0, 0, 0, 0)' }); // --type-meta, --muted
    await heading(page).click(); // the list of months is not a past month
    await expect(note(page)).toHaveCount(0);
    await heading(page).click();
    await button(page, '다음 달').click();
  }
  // Closing and reopening checks the shown month again: it opens on the date's own month.
  await button(page, '이전 달').click();
  await pick(page, '2026-12-27').click();
  await expect(confirm(page)).toHaveText('12월 27일로 변경');
  await button(page, '닫기').click();
  await expect(writerDate(page)).toHaveText('1월 8일');
  await writerDate(page).click();
  await expect(note(page)).toHaveCount(0);
});

test('FREEZE-06/08, CLOSE-B: a past month\'s new record changes only its calendar and lists; an edit corrects its artwork and keeps no earlier text', async ({ page }) => {
  await start(page, { now: '2027-01-08T12:00:00+09:00', entries: [entry('dec', '2026-12-20', '마감 때의 본문')] });
  const decemberArtwork = async () => {
    await button(page, '홈').click();
    if (await button(page, '작품으로 보기').count()) await button(page, '작품으로 보기').click();
    await showMonth(page, '2026년 12월', '작품 월 선택');
    return page.locator('.home-artwork-count').innerText();
  };
  expect(await decemberArtwork()).toBe('1일의 칭찬');
  await button(page, '달력으로 보기').click();
  await day(page, '2026-12-27').click();
  await bottom(page).click();
  await body(page).fill('1월에 쓴 12월 글');
  await save(page).click();
  await expect(page.locator('.home-save-feedback__message')).toHaveText('12월 27일의 칭찬으로 기록했어요.');
  await expect(page.getByText('마감된 작품에는 반영되지 않아요.', { exact: true })).toBeVisible();
  await expect(page.getByText('칭찬을 잘 남겼어요.')).toHaveCount(0);
  await expect(page.locator('.home-artwork-count')).toHaveText('1일의 칭찬');
  await button(page, '달력으로 보기').click();
  await expect(page.locator('.home-calendar-day.has-entry')).toHaveCount(2);

  await page.locator('[data-date="2026-12-20"]').click();
  await button(page, '이날의 칭찬 보기').click();
  await page.getByRole('button', { name: /마감 때의 본문/ }).click();
  await button(page, '일기 수정하기').click();
  await body(page).fill('1월에 고친 본문');
  await button(page, '수정 완료').click();
  await expect(page.getByText('1월에 고친 본문')).toBeVisible();
  await expect(page.getByText('마감 때의 본문')).toHaveCount(0); // records and search use the new text only
  expect(await saved(page)).toMatchObject([{ id: 'dec', body: '1월에 고친 본문' }, { entryDate: '2026-12-27', artworkExcluded: true }]);
  // The artwork now uses the new text, so the earlier text is kept nowhere on this device.
  expect(await page.evaluate(() => JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage }))).not.toContain('마감 때의 본문');
  await back(page); await back(page);
  expect(await decemberArtwork()).toBe('1일의 칭찬');
  await showMonth(page, '2027년 1월', '작품 월 선택');
  await expect(page.locator('.home-artwork-count')).toHaveText('0일의 칭찬');

  // FREEZE-10: deleting says what happens to the artwork, and deletes the old text as well.
  await button(page, '내가 남긴 칭찬 보기').click();
  await page.getByRole('button', { name: /1월에 쓴 12월 글/ }).click();
  await button(page, '일기 삭제하기').click();
  await expect(page.getByRole('alertdialog')).toContainText('작품에 담기지 않은 일기라 작품은 그대로예요.');
  await page.getByRole('alertdialog').getByRole('button', { name: '삭제하기' }).click();
  await page.getByRole('button', { name: /1월에 고친 본문/ }).click();
  await button(page, '일기 삭제하기').click();
  await expect(page.getByRole('alertdialog')).toContainText('12월의 눈꽃이 조금 녹아요.');
  await page.getByRole('alertdialog').getByRole('button', { name: '삭제하기' }).click();
  expect(await page.evaluate(() => JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage }))).not.toContain('마감 때의 본문');
});

test('FREEZE: a month closes with the diary day (03:00), and the note follows it', async ({ page }) => {
  for (const [now, closed] of [['2027-01-01T02:59:00+09:00', false], ['2027-01-01T03:00:00+09:00', true]] as const) {
    await start(page, { now, entries: [], boundaryHour: 3 });
    await plus(page).click();
    await writerDate(page).click();
    if (closed) await button(page, '이전 달').click();
    await expect(heading(page)).toHaveText('2026년 12월');
    await expect(note(page)).toHaveCount(closed ? 1 : 0);
    await choose(page, '2026-12-31');
    await body(page).fill(`마감 ${closed ? '뒤' : '앞'}의 글`);
    await save(page).click();
    await expect(page.getByText(closed ? '마감된 작품에는 반영되지 않아요.' : '작은 눈꽃이 피어나기 시작했어요.', { exact: true })).toBeVisible();
    await expect(page.getByText(closed ? '작은 눈꽃이 피어나기 시작했어요.' : '마감된 작품에는 반영되지 않아요.', { exact: true })).toHaveCount(0);
    // The valid first entry remains in the artwork when a second, closed entry is saved.
    await expect(page.locator('.home-artwork-count')).toHaveText('1일의 칭찬');
  }
  expect((await saved(page) as Array<{ artworkExcluded?: true }>).map(e => e.artworkExcluded)).toEqual([undefined, true]);
});

test('DATEWIN-14/15: a restored draft keeps its own date; "start over" uses the date that was selected', async ({ page }) => {
  await start(page);
  await button(page, '달력으로 보기').click();
  await day(page, '2027-03-05').click();
  await bottom(page).click();
  await body(page).fill('3월 5일에 쓰던 글');
  await expect.poll(async () => (await draft(page))?.entryDate).toBe('2027-03-05');
  for (const [choice, date, text] of [['이어서 작성하기', '2027-03-05', '3월 5일에 쓰던 글'], ['새로 작성하기', '2027-03-11', '']] as const) {
    await page.reload();
    await button(page, '달력으로 보기').click();
    await day(page, '2027-03-11').click();
    await plus(page).click();
    await page.getByRole('alertdialog').getByRole('button', { name: choice }).click();
    await expect(writerDate(page)).toHaveAttribute('data-value', date);
    await expect(body(page)).toHaveValue(text);
  }
});

test('DATEWIN-16: an existing diary keeps its date, and its editor has no date control', async ({ page }) => {
  await start(page, { entries: [entry('old', '2026-11-29', '범위 밖의 예전 글')] });
  await button(page, '내가 남긴 칭찬 보기').click();
  await page.getByRole('button', { name: /범위 밖의 예전 글/ }).click();
  await button(page, '일기 수정하기').click();
  await expect(page.locator('.writer-date-static')).toHaveText('2026년 11월 29일');
  await expect(writerDate(page)).toHaveCount(0);
  await body(page).fill('고친 예전 글');
  await button(page, '수정 완료').click();
  expect(await saved(page)).toMatchObject([{ id: 'old', entryDate: '2026-11-29', body: '고친 예전 글' }]);
});

test('a draft with a date that is not allowed keeps its text and date, and can be saved after another date is chosen', async ({ page }) => {
  await start(page);
  for (const date of ['2027-03-21', '2026-11-30']) {
    await plus(page).click();
    await body(page).fill('날짜만 틀린 글');
    await expect.poll(async () => (await draft(page))?.body).toBe('날짜만 틀린 글');
    await page.evaluate(([key, entryDate]) => localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), entryDate })), [DRAFT, date] as const);
    // A page that is closing saves its last changes, so the changed draft is opened in a page that has none.
    const stored = await page.evaluate(key => localStorage.getItem(key)!, DRAFT);
    await page.goto('about:blank');
    await page.goto('/');
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [DRAFT, stored] as const);
    await plus(page).click();
    await page.getByRole('alertdialog').getByRole('button', { name: '이어서 작성하기' }).click();
    await expect(writerDate(page)).toHaveAttribute('data-value', date);
    await expect(page.getByRole('alert')).toHaveText('2026년 12월 1일부터 오늘까지 날짜를 선택할 수 있어요.');
    await expect(save(page)).toBeDisabled();
    await expect(body(page)).toHaveValue('날짜만 틀린 글');
    await writerDate(page).click();
    await expect(heading(page)).toHaveText(date < '2027' ? '2026년 12월' : '2027년 3월');
    await expect(confirm(page)).toBeDisabled(); // the draft's own date cannot be confirmed
    await choose(page, date < '2027' ? '2026-12-01' : '2027-03-20');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(body(page)).toHaveValue('날짜만 틀린 글');
    await save(page).click();
    await expect(page.locator('.home-integrated')).toBeVisible(); // saved directly into home
  }
  expect((await saved(page)).slice(-2).map(e => e.entryDate)).toEqual(['2027-03-20', '2026-12-01']);
});

test('the day boundary only suggests a date: after midnight the new date, month and artwork are already open', async ({ page }) => {
  await start(page, { now: '2027-01-01T01:00:00+09:00', entries: [], boundaryHour: 3 });
  await plus(page).click();
  await expect(writerDate(page)).toHaveAttribute('data-value', '2026-12-31');
  await writerDate(page).click();
  await button(page, '다음 달').click();
  await expect(pick(page, '2027-01-02')).toBeDisabled();
  await expect(note(page)).toHaveCount(0);
  await choose(page, '2027-01-01');
  await body(page).fill('새해 첫 새벽의 글');
  await save(page).click();
  await expect(page.getByRole('combobox', { name: '작품 월 선택' })).toHaveAttribute('data-value', '2027-01');
  await showMonth(page, '2026년 12월', '작품 월 선택');
  await button(page, '달력으로 보기').click();
  await expect(day(page, '2026-12-31')).toHaveAttribute('aria-current', 'date');
  await button(page, '다음 달').click();
  await expect(page.locator('.home-calendar-day.has-entry')).toHaveAttribute('data-date', '2027-01-01');
  await button(page, '도감').click();
  await page.locator('.month-tile[data-month="2027-01"]').click();
  await expect(page.locator('.collection-meta')).toHaveText('1일의 칭찬');
});

test('a selected date is not used after midnight moves the home screen to the next month', async ({ page }) => {
  await start(page, { now: '2027-03-31T23:59:50+09:00' });
  await button(page, '달력으로 보기').click();
  await day(page, '2027-03-30').click();
  await page.clock.install({ time: new Date('2027-03-31T23:59:50+09:00') });
  await page.reload();
  await button(page, '달력으로 보기').click();
  await day(page, '2027-03-30').click();
  await page.clock.runFor(60_000);
  await expect(page.getByRole('combobox', { name: '달력 월 선택' })).toHaveAttribute('data-value', '2027-04');
  await expect(selected(page)).toHaveCount(0);
  await plus(page).click();
  await expect(writerDate(page)).toHaveAttribute('data-value', '2027-04-01');
});

for (const [width, font] of [[320, '100%'], [320, '200%'], [390, '100%'], [430, '100%']] as const) {
  test(`DATEWIN-22: calendars fit and work with a keyboard at ${width}px and ${font} text`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 700 });
    await start(page);
    await page.evaluate(size => { document.documentElement.style.fontSize = size; }, font);
    await button(page, '달력으로 보기').click();
    await day(page, '2027-03-07').click();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    await expect(day(page, '2027-03-15')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(selected(page)).toHaveAttribute('data-date', '2027-03-15');
    await page.keyboard.press('ArrowDown'); // the 22nd is in the future
    await expect(day(page, '2027-03-15')).toBeFocused();
    await day(page, '2027-03-07').click();
    await page.mouse.move(0, 0);
    expect(await noSideScroll(page)).toBe(true);
    await page.screenshot({ path: info.outputPath('home.png'), fullPage: true });

    await bottom(page).click();
    await body(page).fill('그대로 있어야 할 글');
    await writerDate(page).focus();
    await page.keyboard.press('Enter');
    await expect(pick(page, '2027-03-07')).toBeFocused();
    const metrics = () => picker(page).evaluate(sheet => {
      const box = sheet.getBoundingClientRect(), boxes = [...sheet.children].map(e => e.getBoundingClientRect());
      return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, sideScroll: sheet.scrollWidth > sheet.clientWidth,
        small: [...sheet.querySelectorAll('button')].filter(b => { const r = b.getBoundingClientRect(); return r.width < 43.9 || r.height < 43.9; }).map(b => b.textContent),
        // A part that is squeezed lets its text run over the next one, although the boxes themselves do not overlap.
        overlap: boxes.some((b, i) => i > 0 && b.top < boxes[i - 1]!.bottom - 0.5) || [...sheet.children].some(e => e.scrollHeight > e.clientHeight + 1) };
    });
    const expectFits = async () => {
      const m = await metrics();
      expect(m).toMatchObject({ sideScroll: false, small: [], overlap: false });
      expect(m.left >= 0 && m.right <= width && m.top >= 0 && Math.abs(m.bottom - 700) < 1).toBe(true); // a sheet at the bottom
    };
    await expectFits();
    await page.screenshot({ path: info.outputPath('picker.png') });

    await page.keyboard.press('ArrowUp'); // February is another page, so focus stays
    await expect(pick(page, '2027-03-07')).toBeFocused();
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press(i % 2 ? 'Tab' : 'Shift+Tab');
      if (i % 2) await page.keyboard.press('Tab');
      expect(await picker(page).evaluate(d => d.contains(document.activeElement))).toBe(true);
    }
    const headingTop = async () => (await heading(page).boundingBox())!;
    const before = await headingTop();
    for (const month of ['2월', '1월', '2026년 12월']) { // five, six and five weeks, with the note
      await button(page, '이전 달').focus();
      await page.keyboard.press('Enter');
      await expect(heading(page)).toContainText(month);
      await expect(note(page)).toBeVisible();
      await expectFits();
      if (font === '100%') {
        const now = await headingTop();
        expect([now.x, now.y, now.width].map(Math.round)).toEqual([before.x, before.y, before.width].map(Math.round));
      }
    }
    await note(page).scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath('past.png') });
    await confirm(page).scrollIntoViewIfNeeded();
    await expect(confirm(page)).toBeInViewport({ ratio: 1 });
    // The arrow that was pressed is gone in the first month. Focus stays in the calendar.
    await expect(button(page, '이전 달')).toHaveCount(0);
    await expect(heading(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(picker(page).getByRole('button', { name: '2026년 12월' })).toHaveAttribute('aria-pressed', 'true');
    await expect(note(page)).toHaveCount(0);
    await expectFits();
    await page.screenshot({ path: info.outputPath('months.png') });
    for (let i = 0; i < 2; i++) { // also when today's month is already shown
      await button(page, '오늘로 이동').click();
      await expect(pick(page, '2027-03-20')).toBeFocused();
    }
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter'); // selected, but not confirmed
    await expect(confirm(page)).toHaveText('3월 19일로 변경');
    await page.keyboard.press('Escape');
    await expect(picker(page)).toHaveCount(0);
    await expect(writerDate(page)).toBeFocused();
    await expect(writerDate(page)).toHaveAttribute('data-value', '2027-03-07');
    await page.keyboard.press('Enter');
    await page.mouse.click(width / 2, 4); // outside
    await expect(picker(page)).toHaveCount(0);
    await writerDate(page).press('Enter');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await confirm(page).press('Enter');
    await expect(writerDate(page)).toBeFocused();
    await expect(writerDate(page)).toHaveText('3월 8일');
    await expect(body(page)).toHaveValue('그대로 있어야 할 글');
    expect(await noSideScroll(page)).toBe(true);
  });
}

test('CLOSE-A: in the demo too, moving the day boundary later never reopens a month that had already closed', async ({ page }) => {
  await start(page, { now: '2027-01-01T00:30:00+09:00', entries: [] }); // with 00:00, December closed half an hour ago
  await button(page, '설정').click();
  await page.getByRole('button', { name: /하루가 바뀌는 시간/ }).click();
  await page.getByText('오전 4:00').click();
  expect(await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)!).boundaryHour, DIARIES)).toBe(0);
  await page.getByRole('button', { name: '저장하기' }).click();
  await expect(page.getByText('하루가 바뀌는 시간을 변경했어요.')).toBeVisible();
  expect(await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)!).artworkClosedBefore, DIARIES)).toBe('2027-01');
  await back(page); // saved -> settings, then home
  await plus(page).click();
  await expect(writerDate(page)).toHaveText('12월 31일'); // the diary day is December 31 again
  await body(page).fill('설정을 바꾼 뒤에 쓴 글');
  await save(page).click();
  await expect(page.locator('.home-save-feedback__message')).toHaveText('12월 31일의 칭찬으로 기록했어요.');
  await expect(page.getByText('마감된 작품에는 반영되지 않아요.', { exact: true })).toBeVisible();
  expect(await saved(page)).toMatchObject([{ entryDate: '2026-12-31', artworkExcluded: true }]);
});
