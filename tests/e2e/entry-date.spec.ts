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
  await expect(writerDate(page)).toHaveText('오늘 · 03.20');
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
  await expect(button(page, '다음 달')).toBeDisabled();
  await picker(page).locator('.ui-period-heading').click();
  await expect(picker(page).getByRole('button', { name: '2027년 9월' })).toBeDisabled();
  await button(page, '이전 해').click();
  await expect(button(page, '이전 해')).toBeDisabled();
  await expect(picker(page).getByRole('button', { name: '2026년 11월' })).toBeDisabled();
  await expect(picker(page).getByRole('button', { name: '2026년 12월' })).toHaveAttribute('aria-pressed', 'true');
});

test('DATEWIN-12/13: changing the date keeps the title, text and question, and the diary counts for its own month', async ({ page }) => {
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
    await pick(page, date).click();
    await expect(picker(page)).toHaveCount(0);
    await expect(writerDate(page)).toBeFocused();
    await expect(chosen).toContainText(word);
  }
  await expect(chosen).toContainText(question);
  await writerDate(page).click();
  await picker(page).locator('.ui-period-heading').click();
  await picker(page).getByRole('button', { name: '2027년 2월' }).click();
  await pick(page, '2027-02-28').click();
  await expect(writerDate(page)).toHaveText('2027년 2월 28일');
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
  await pick(page, '2027-02-03').click();
  await expect(chosen).toContainText('그날 ');
  await save(page).click();
  await expect(page.getByText('칭찬을 잘 남겼어요.')).toBeVisible();
  await expect(page.getByText('2027년 2월 3일')).toBeVisible();
  expect((await saved(page)).at(-1)).toMatchObject({ entryDate: '2027-02-03', title: '지켜야 할 제목', body: '지켜야 할 본문' });
  await expect.poll(() => draft(page)).toBeNull();

  // "One more" after a past date starts with today.
  await button(page, '칭찬 하나 더 남기기').click();
  await expect(writerDate(page)).toHaveAttribute('data-value', '2027-03-20');
  await back(page);
  await button(page, '홈으로 돌아가기').click();
  await expect(page.locator('.home-artwork-count')).toHaveText('1일의 칭찬'); // March is unchanged
  await showMonth(page, '2027년 2월', '작품 월 선택');
  await expect(page.locator('.home-artwork-count')).toHaveText('1일의 칭찬');
  await button(page, '달력으로 보기').click();
  await expect(page.locator('.home-calendar-day.has-entry')).toHaveAttribute('data-date', '2027-02-03');
  await button(page, '도감').click();
  await page.locator('.month-tile[data-month="2027-02"]').click();
  await expect(page.locator('.collection-meta')).toHaveText('1일의 칭찬');
});

test('several diaries on one past date add one day', async ({ page }) => {
  await start(page);
  for (const text of ['같은 날 첫 글', '같은 날 둘째 글']) {
    await button(page, '달력으로 보기').click();
    await showMonth(page, '2027년 1월');
    await day(page, '2027-01-10').click();
    await bottom(page).click();
    await body(page).fill(text);
    await save(page).click();
    await button(page, '홈으로 돌아가기').click();
    await expect(selected(page)).toHaveCount(0);
    await button(page, '작품으로 보기').click();
    await expect(page.locator('.home-artwork-count')).toHaveText('2일의 칭찬'); // January 4 and 10
  }
  expect((await saved(page)).filter(e => e.entryDate === '2027-01-10')).toHaveLength(2);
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
    await expect(picker(page).locator('.ui-period-heading')).toHaveText(date < '2027' ? '2026년 12월' : '2027년 3월');
    await pick(page, date < '2027' ? '2026-12-01' : '2027-03-20').click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(body(page)).toHaveValue('날짜만 틀린 글');
    await save(page).click();
    await expect(page.getByText('칭찬을 잘 남겼어요.')).toBeVisible();
    await button(page, '홈으로 돌아가기').click();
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
  await pick(page, '2027-01-01').click();
  await body(page).fill('새해 첫 새벽의 글');
  await save(page).click();
  await expect(page.getByText('2027년 1월 1일')).toBeVisible();
  await button(page, '홈으로 돌아가기').click();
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
    const metrics = await picker(page).evaluate(dialog => {
      const box = dialog.getBoundingClientRect();
      return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, sideScroll: dialog.scrollWidth > dialog.clientWidth,
        small: [...dialog.querySelectorAll('button')].filter(b => { const r = b.getBoundingClientRect(); return r.width < 43.9 || r.height < 43.9; }).map(b => b.textContent) };
    });
    expect(metrics).toMatchObject({ sideScroll: false, small: [] });
    expect(metrics.left >= 0 && metrics.right <= width && metrics.top >= 0 && metrics.bottom <= 700).toBe(true);
    await page.screenshot({ path: info.outputPath('picker.png') });

    await page.keyboard.press('ArrowUp'); // February is another page, so focus stays
    await expect(pick(page, '2027-03-07')).toBeFocused();
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press(i % 2 ? 'Tab' : 'Shift+Tab');
      if (i % 2) await page.keyboard.press('Tab');
      expect(await picker(page).evaluate(d => d.contains(document.activeElement))).toBe(true);
    }
    // Moving to the first month disables the button that was pressed. Focus stays in the calendar.
    const headingTop = async () => (await picker(page).locator('.ui-period-heading').boundingBox())!.y;
    const top = await headingTop();
    for (const month of ['2월', '1월', '2026년 12월']) { // five, six and five weeks
      await button(page, '이전 달').focus();
      await page.keyboard.press('Enter');
      await expect(picker(page).locator('.ui-period-heading')).toContainText(month);
      if (font === '100%') expect(await headingTop()).toBeCloseTo(top, 0);
    }
    await expect(picker(page).locator('.ui-period-heading')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(picker(page).getByRole('button', { name: '2026년 12월' })).toHaveAttribute('aria-pressed', 'true');
    expect(Math.abs(await headingTop() - top)).toBeLessThan(8);
    await page.screenshot({ path: info.outputPath('months.png') });
    for (let i = 0; i < 2; i++) { // also when today's month is already shown
      await button(page, '오늘로 이동').click();
      await expect(pick(page, '2027-03-20')).toBeFocused();
    }
    await page.keyboard.press('ArrowLeft');
    await expect(pick(page, '2027-03-19')).toBeFocused();
    await page.keyboard.press('Escape'); // closes without changing the date
    await expect(picker(page)).toHaveCount(0);
    await expect(writerDate(page)).toBeFocused();
    await expect(writerDate(page)).toHaveAttribute('data-value', '2027-03-07');
    await page.keyboard.press('Enter');
    await page.mouse.click(width / 2, 4); // outside
    await expect(picker(page)).toHaveCount(0);
    await expect(body(page)).toHaveValue('그대로 있어야 할 글');
    expect(await noSideScroll(page)).toBe(true);
  });
}
