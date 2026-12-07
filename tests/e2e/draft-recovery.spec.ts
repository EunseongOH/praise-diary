import { test, expect, type Page } from '@playwright/test';

/** Device drafts in the real app screens (browser storage, fake diaries). Not a test of real Toss Storage or a server. */
const PREFIX = 'dajeongrok:draft:v2:browser-preview:';
const NEW_KEY = PREFIX + 'new-current';
const V1_KEY = 'dajeongrok:draft:v1:browser-preview';
const DIARIES = 'praise-diary:prototype:v1';
const BODY = '알림 때문에 잠시 나갔지만 여전히 소중한 문장';
const HOUR = 3600_000;

const openWriter = (page: Page) => page.getByRole('button', { name: /^칭찬 하나 (더 )?남기기$/ }).last().click();
const body = (page: Page) => page.getByRole('textbox', { name: '나에게 남길 칭찬' });
const popup = (page: Page) => page.getByRole('alertdialog');
const stored = (page: Page, key = NEW_KEY) => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? 'null'), key);
const expectStored = (page: Page, text: string, key = NEW_KEY) => expect.poll(async () => (await stored(page, key))?.body).toBe(text);
const seedV1 = (page: Page, draft: object) => page.evaluate(([key, value]) => localStorage.setItem(key, value), [V1_KEY, JSON.stringify(draft)] as const);

/** Two fake diaries on the same date. */
async function withTwoDiaries(page: Page) {
  await page.goto('/');
  await page.evaluate(key => {
    const entry = (id: string, title: string, body: string, time: string) => ({ id, entryDate: '2026-11-30', createdAt: `2026-11-30T${time}:00Z`, title, body });
    sessionStorage.setItem(key, JSON.stringify({ entries: [entry('a', '첫 번째 가상 일기', '첫 번째 원문', '01:00'), entry('b', '두 번째 가상 일기', '두 번째 원문', '02:00')],
      reflections: [], letterDrawUnlockedAt: null, boundaryHour: 0, reducedMotion: true, ideas: [] }));
  }, DIARIES);
  await page.reload();
}
async function openDiary(page: Page, title: string) {
  await page.getByRole('button', { name: '내가 남긴 칭찬 보기' }).click();
  await page.getByRole('button', { name: new RegExp(title) }).click();
}
const clickEdit = (page: Page) => page.getByRole('button', { name: '일기 수정하기' }).click();

test('typing is coalesced, restored only after clicking write, with an absolute Korean expiry', async ({ page }) => {
  await page.goto('/');
  await openWriter(page);
  await body(page).fill('앞');
  await body(page).fill('앞으로');
  await body(page).fill(BODY);
  await expectStored(page, BODY);
  const saved = await stored(page);
  expect(saved.schemaVersion).toBe(2);
  expect(saved.lastEditedAtClient).toBeGreaterThan(Date.now() - 10_000);
  expect(saved.entryDate).toMatch(/^20\d\d-/);
  await page.reload();
  await expect(popup(page)).toHaveCount(0);
  await openWriter(page);
  await expect(popup(page)).toContainText('작성하던 칭찬이 있어요');
  await expect(popup(page)).toContainText(/(오늘|내일|\d+월 \d+일) (오전|오후) \d+시 \d+분까지/);
  await popup(page).getByRole('button', { name: '이어서 작성하기' }).click();
  await expect(body(page)).toHaveValue(BODY);
  await page.getByRole('button', { name: '칭찬 남기기', exact: true }).click();
  await expect.poll(() => stored(page)).toBeNull();
});

test('explicit leave keeps existing warning and discards the auxiliary draft', async ({ page }) => {
  await page.goto('/');
  await openWriter(page);
  await body(page).fill('여기서 의도적으로 종료');
  await expectStored(page, '여기서 의도적으로 종료');
  await page.getByRole('button', { name: '뒤로가기' }).click();
  await expect(popup(page)).toContainText('작성을 그만할까요?');
  await expect(popup(page)).toContainText('아직 저장하지 않은 내용이 사라질 수 있어요.');
  await popup(page).getByRole('button', { name: '작성 그만하기' }).click();
  await openWriter(page);
  await expect(popup(page)).toHaveCount(0);
  await expect(body(page)).toBeEmpty();
  // The cancelled text never comes back, even after every timer has run.
  await page.waitForTimeout(5_000);
  expect(await stored(page)).toBeNull();
});

test('an expired draft is discarded instead of offered', async ({ page }) => {
  await page.goto('/');
  await seedV1(page, { version: 1, entryDate: '2026-12-01', title: '', body: 'expired', lastEditedAt: Date.now() - 12 * HOUR - 1000 });
  await openWriter(page);
  await expect(body(page)).toBeEmpty();
  await expect(popup(page)).toHaveCount(0);
  expect([await stored(page), await stored(page, V1_KEY)]).toEqual([null, null]);
});

test('a draft that expires while its popup is open is not restored', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await seedV1(page, { version: 1, entryDate: '2026-12-01', title: '', body: '곧 만료', lastEditedAt: await page.evaluate(() => Date.now()) - 12 * HOUR + 60_000 });
  await openWriter(page);
  await expect(popup(page)).toBeVisible();
  await page.clock.fastForward(61_000);
  await popup(page).getByRole('button', { name: '이어서 작성하기' }).click();
  await expect(page.getByText('작성하던 내용의 보관 시간이 지났어요.')).toBeVisible();
  await expect(body(page)).toBeEmpty();
});

test('dismissed recovery dialog leaves the draft intact; new writing discards it', async ({ page }) => {
  await page.goto('/');
  await openWriter(page);
  await body(page).fill('이어 쓸 수도 있는 내용');
  await expectStored(page, '이어 쓸 수도 있는 내용');
  await page.reload();
  await openWriter(page);
  await expect(popup(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(popup(page)).toHaveCount(0);
  expect(await stored(page)).not.toBeNull();
  await openWriter(page);
  await popup(page).getByRole('button', { name: '새로 작성하기' }).click();
  await expect(body(page)).toBeEmpty();
  await expect.poll(() => stored(page)).toBeNull();
});

test('rapid edits are grouped instead of writing every keystroke', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(key => {
    const original = Storage.prototype.setItem;
    Object.assign(window, { draftWriteCount: 0 });
    Storage.prototype.setItem = function (k, value) {
      if (k === key) (window as typeof window & { draftWriteCount: number }).draftWriteCount++;
      original.call(this, k, value);
    };
  }, NEW_KEY);
  await openWriter(page);
  const last = '한 줄을 남긴다 '.repeat(5).trim();
  for (let i = 1; i <= 30; i++) await body(page).fill(last.slice(0, Math.ceil(last.length * i / 30)));
  await expectStored(page, last);
  expect(await page.evaluate(() => (window as typeof window & { draftWriteCount: number }).draftWriteCount)).toBeLessThanOrEqual(3);
});

test('a v1 draft moves to v2; opening or restoring it never extends its twelve hours, typing does', async ({ page }) => {
  await page.goto('/');
  const lastEditedAt = Date.now() - 5 * HOUR;
  await seedV1(page, { version: 1, entryDate: '2026-12-01', title: '', body: '5시간 전의 칭찬', lastEditedAt });
  await openWriter(page);
  await expect(popup(page)).toContainText('까지 이어 쓸 수 있어요.');
  expect((await stored(page)).lastEditedAtClient).toBe(lastEditedAt);
  expect(await stored(page, V1_KEY)).toBeNull();
  await popup(page).getByRole('button', { name: '이어서 작성하기' }).click();
  await expect(body(page)).toHaveValue('5시간 전의 칭찬');
  await page.waitForTimeout(1_500);
  expect((await stored(page)).lastEditedAtClient).toBe(lastEditedAt);
  await body(page).fill('방금 이어서 적은 칭찬');
  await expectStored(page, '방금 이어서 적은 칭찬');
  const edited = await stored(page);
  expect(edited.lastEditedAtClient).toBeGreaterThan(lastEditedAt);
  expect([edited.startedAtClient, edited.entryDate]).toEqual([lastEditedAt, '2026-12-01']);
});

test('DD-08/09: an edit draft is offered only by its own edit button, next to a separate new-diary draft', async ({ page }) => {
  await withTwoDiaries(page);
  await openWriter(page);
  await body(page).fill('새 글의 초안');
  await expectStored(page, '새 글의 초안');
  await page.reload();
  await expect(popup(page)).toHaveCount(0);

  await openDiary(page, '첫 번째 가상 일기');
  await expect(popup(page)).toHaveCount(0);
  await clickEdit(page);
  await expect(popup(page)).toHaveCount(0);
  await body(page).fill('첫 번째를 고치는 중');
  await expectStored(page, '첫 번째를 고치는 중', PREFIX + 'edit-a');
  expect(await stored(page, PREFIX + 'edit-a')).toMatchObject({ mode: 'edit', entryId: 'a', baseRevision: 1, entryDate: '2026-11-30' });
  await page.reload();

  // Same date, different diary: no popup, and its own text.
  await openDiary(page, '두 번째 가상 일기');
  await clickEdit(page);
  await expect(body(page)).toHaveValue('두 번째 원문');
  await expect(popup(page)).toHaveCount(0);
  await page.reload();

  // The write button offers only the new-diary draft.
  await openWriter(page);
  await expect(popup(page)).toContainText('작성하던 칭찬이 있어요');
  await page.keyboard.press('Escape');

  await openDiary(page, '첫 번째 가상 일기');
  await expect(page.getByText('첫 번째 원문')).toBeVisible();
  await clickEdit(page);
  await expect(popup(page)).toContainText('수정하던 칭찬이 있어요');
  await expect(popup(page)).toContainText(/(오늘|내일) (오전|오후) \d+시 \d+분까지 이어 쓸 수 있어요\./);
  await popup(page).getByRole('button', { name: '수정 이어하기' }).click();
  await expect(body(page)).toHaveValue('첫 번째를 고치는 중');
  await page.getByRole('button', { name: '수정 완료' }).click();
  await expect(page.getByText('수정한 내용을 저장했어요.')).toBeVisible();
  await expect.poll(() => stored(page, PREFIX + 'edit-a')).toBeNull();
  expect((await stored(page)).body).toBe('새 글의 초안');
  const saved = await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)!).entries, DIARIES);
  expect(saved.map((e: { id: string; body: string; entryDate: string }) => [e.id, e.body, e.entryDate]))
    .toEqual([['a', '첫 번째를 고치는 중', '2026-11-30'], ['b', '두 번째 원문', '2026-11-30']]);
});

test('edit draft: cancel and "start over" discard only that draft; a removed question stays removed', async ({ page }) => {
  await withTwoDiaries(page);
  await page.evaluate(key => {
    const state = JSON.parse(sessionStorage.getItem(key)!);
    state.entries[0].referencePrompt = '가상 질문';
    sessionStorage.setItem(key, JSON.stringify(state));
  }, DIARIES);
  await page.reload();
  await openDiary(page, '첫 번째 가상 일기');
  await clickEdit(page);
  await page.getByRole('button', { name: '선택한 질문 제거' }).click();
  await expectStored(page, '첫 번째 원문', PREFIX + 'edit-a');
  await page.reload();
  await openDiary(page, '첫 번째 가상 일기');
  await clickEdit(page);
  await popup(page).getByRole('button', { name: '수정 이어하기' }).click();
  await expect(body(page)).toHaveValue('첫 번째 원문');
  await expect(page.getByText('가상 질문')).toHaveCount(0);
  await page.getByRole('button', { name: '뒤로가기' }).click();
  await popup(page).getByRole('button', { name: '작성 그만하기' }).click();
  await expect.poll(() => stored(page, PREFIX + 'edit-a')).toBeNull();
  await clickEdit(page);
  await expect(popup(page)).toHaveCount(0);
  await body(page).fill('다시 고치는 중');
  await expectStored(page, '다시 고치는 중', PREFIX + 'edit-a');
  await page.reload();
  await openDiary(page, '첫 번째 가상 일기');
  await clickEdit(page);
  await popup(page).getByRole('button', { name: '새로 수정하기' }).click();
  await expect(body(page)).toHaveValue('첫 번째 원문');
  await expect.poll(() => stored(page, PREFIX + 'edit-a')).toBeNull();
});

test('DD-15 (device): if the saved diary changed, its edit draft is kept and cannot overwrite it', async ({ page }) => {
  await withTwoDiaries(page);
  await openDiary(page, '첫 번째 가상 일기');
  await clickEdit(page);
  await body(page).fill('예전 원문에서 시작한 수정');
  await expectStored(page, '예전 원문에서 시작한 수정', PREFIX + 'edit-a');
  await page.evaluate(key => {
    const state = JSON.parse(sessionStorage.getItem(key)!);
    Object.assign(state.entries[0], { body: '다른 곳에서 저장한 최신 원문', revision: 2 });
    sessionStorage.setItem(key, JSON.stringify(state));
  }, DIARIES);
  await page.reload();
  await openDiary(page, '첫 번째 가상 일기');
  await clickEdit(page);
  await expect(popup(page)).toContainText('이 일기의 내용이 바뀌었어요');
  await popup(page).getByRole('button', { name: '최신 내용 보기' }).click();
  await expect(page.getByText('다른 곳에서 저장한 최신 원문')).toBeVisible();
  expect((await stored(page, PREFIX + 'edit-a')).body).toBe('예전 원문에서 시작한 수정');
});

for (const width of [320, 390, 430]) {
  test(`every recovery popup fits ${width}px, has 44px buttons, and keeps keyboard focus inside`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 720 });
    await withTwoDiaries(page);
    const check = async (name: string, title: string, buttons: string[]) => {
      await expect(popup(page)).toContainText(title);
      const box = (await popup(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await popup(page).evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
      for (const label of buttons) {
        const button = (await popup(page).getByRole('button', { name: label }).boundingBox())!;
        expect(button.height, label).toBeGreaterThanOrEqual(44);
        expect(button.x + button.width, label).toBeLessThanOrEqual(box.x + box.width);
      }
      for (let i = 0; i < 5; i++) {
        expect(await popup(page).evaluate(e => e.contains(document.activeElement))).toBe(true);
        await page.keyboard.press('Tab');
      }
      await page.screenshot({ path: info.outputPath(`draft-popup-${name}-${width}.png`) });
    };
    await openWriter(page);
    await body(page).fill('새 글의 초안');
    await expectStored(page, '새 글의 초안');
    await page.reload();
    await openWriter(page);
    await check('new', '작성하던 칭찬이 있어요', ['새로 작성하기', '이어서 작성하기']);
    await page.keyboard.press('Escape');

    await openDiary(page, '첫 번째 가상 일기');
    await clickEdit(page);
    await body(page).fill('고치는 중');
    await expectStored(page, '고치는 중', PREFIX + 'edit-a');
    await page.reload();
    await openDiary(page, '첫 번째 가상 일기');
    await clickEdit(page);
    await check('edit', '수정하던 칭찬이 있어요', ['새로 수정하기', '수정 이어하기']);
    await page.evaluate(key => {
      const state = JSON.parse(sessionStorage.getItem(key)!);
      state.entries[0].revision = 2;
      sessionStorage.setItem(key, JSON.stringify(state));
    }, DIARIES);
    await page.reload();
    await openDiary(page, '첫 번째 가상 일기');
    await clickEdit(page);
    await check('stale', '이 일기의 내용이 바뀌었어요', ['새로 수정하기', '최신 내용 보기']);
  });
}

test('midnight during writing keeps the chosen date and question, and does not extend the deadline', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-31T23:58:00+09:00') });
  await page.goto('/');
  await openWriter(page);
  await body(page).fill('한 해의 마지막 칭찬');
  await page.getByRole('button', { name: '어떤 칭찬을 남길지 고민되나요?' }).click();
  await page.locator('.ui-prompt-option').first().click();
  const question = await page.locator('.writer-selected-prompt').innerText();
  await page.clock.runFor(5_000);
  await expectStored(page, '한 해의 마지막 칭찬');
  const before = await stored(page);
  expect(before.entryDate).toBe('2026-12-31');
  await page.clock.runFor(10 * 60_000); // now 2027-01-01 00:08
  expect(await page.locator('.writer-selected-prompt').innerText()).toBe(question);
  expect(await stored(page)).toEqual(before);
  await page.getByRole('button', { name: '칭찬 남기기', exact: true }).click();
  await expect(page.locator('.home-integrated')).toBeVisible();
  await expect(page.locator('.home-save-feedback__message')).toHaveText('12월 31일의 칭찬으로 기록했어요.');
  const saved = await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)!).entries, DIARIES);
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ id: before.draftId, entryDate: '2026-12-31', body: '한 해의 마지막 칭찬' });
});

test('"delete all diaries" also removes every draft on this device', async ({ page }) => {
  await withTwoDiaries(page);
  await openWriter(page);
  await body(page).fill('남으면 안 되는 새 글');
  await expectStored(page, '남으면 안 되는 새 글');
  await page.reload();
  await openDiary(page, '첫 번째 가상 일기');
  await clickEdit(page);
  await body(page).fill('남으면 안 되는 수정');
  await expectStored(page, '남으면 안 되는 수정', PREFIX + 'edit-a');
  await page.reload();
  await page.getByRole('button', { name: '설정' }).click();
  await page.getByRole('button', { name: '기록 관리' }).click();
  await page.getByRole('button', { name: '모든 칭찬일기 삭제' }).click();
  await popup(page).getByRole('button', { name: '계속' }).click();
  const phrase = /'(.+)'를/.exec(await popup(page).innerText())![1]!;
  await popup(page).getByRole('textbox').fill(phrase);
  await popup(page).getByRole('button', { name: '다음' }).click();
  await popup(page).getByRole('button', { name: '모두 삭제하기' }).click();
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('dajeongrok:draft')))).toEqual([]);
});
