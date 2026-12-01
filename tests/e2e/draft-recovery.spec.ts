import { test, expect } from '@playwright/test';

const DRAFT_KEY = 'dajeongrok:draft:v1:browser-preview';
const BODY = '알림 때문에 잠시 나갔지만 여전히 소중한 문장';
const openWriter = async (page: import('@playwright/test').Page) => {
  await page.getByRole('button', { name: /^칭찬 하나 (더 )?남기기$/ }).last().click();
};
const body = (page: import('@playwright/test').Page) => page.getByRole('textbox', { name: '나에게 남길 칭찬' });
test('typing is coalesced, restored only after clicking write, with an absolute Korean expiry', async ({ page }) => {
  await page.goto('/');
  await openWriter(page);
  await body(page).fill('앞');
  await body(page).fill('앞으로');
  await body(page).fill(BODY);
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null')?.body, DRAFT_KEY)).toBe(BODY);
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), DRAFT_KEY);
  expect(saved.version).toBe(1);
  expect(saved.lastEditedAt).toBeGreaterThan(Date.now() - 10_000);
  expect(saved.entryDate).toMatch(/^20\d\d-/);
  await page.reload();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await openWriter(page);
  const prompt = page.getByRole('alertdialog');
  await expect(prompt).toContainText('작성하던 칭찬이 있어요');
  await expect(prompt).toContainText(/(오늘|내일|\d+월 \d+일) (오전|오후) \d+시 \d+분까지/);
  await prompt.getByRole('button', { name: '이어서 작성하기' }).click();
  await expect(body(page)).toHaveValue(BODY);
  await page.getByRole('button', { name: '칭찬 남기기', exact: true }).click();
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), DRAFT_KEY)).toBeNull();
});
test('explicit leave keeps existing warning and discards the auxiliary draft', async ({ page }) => {
  await page.goto('/');
  await openWriter(page);
  await body(page).fill('여기서 의도적으로 종료');
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null')?.body, DRAFT_KEY)).toBe('여기서 의도적으로 종료');
  await page.getByRole('button', { name: '뒤로가기' }).click();
  const exit = page.getByRole('alertdialog');
  await expect(exit).toContainText('아직 저장하지 않은 내용이 사라질 수 있어요.');
  await exit.getByRole('button', { name: '작성 그만하기' }).click();
  await openWriter(page);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(body(page)).toBeEmpty();
});
test('expired drafts are discarded and opening a prompt never extends their lifetime', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(([key, lastEditedAt]) => {
    localStorage.setItem(key, JSON.stringify({ version:1, entryDate:'2026-12-01',title:'',body:'expired',lastEditedAt }));
  }, [DRAFT_KEY, Date.now() - 12 * 3600_000 - 1000] as const);
  await openWriter(page);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(body(page)).toBeEmpty();
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), DRAFT_KEY)).toBeNull();
});
test('dismissed recovery dialog leaves the draft intact; new writing discards it', async ({ page }) => {
  await page.goto('/');
  await openWriter(page);
  await body(page).fill('이어 쓸 수도 있는 내용');
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null')?.body, DRAFT_KEY)).toBe('이어 쓸 수도 있는 내용');
  await page.reload();
  await openWriter(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), DRAFT_KEY)).not.toBeNull();
  await openWriter(page);
  await page.getByRole('alertdialog').getByRole('button', { name: '새로 작성하기' }).click();
  await expect(body(page)).toBeEmpty();
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), DRAFT_KEY)).toBeNull();
});

test('rapid edits are grouped instead of writing every keystroke', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(key => {
    const original = Storage.prototype.setItem;
    Object.assign(window, { draftWriteCount: 0 });
    Storage.prototype.setItem = function(k, value) {
      if (k === key) (window as typeof window & { draftWriteCount: number }).draftWriteCount++;
      original.call(this, k, value);
    };
  }, DRAFT_KEY);
  await openWriter(page);
  for (const text of ['한', '한 줄', '한 줄을', '한 줄을 남', '한 줄을 남긴', '한 줄을 남긴다']) {
    await body(page).fill(text);
  }
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null')?.body, DRAFT_KEY))
    .toBe('한 줄을 남긴다');
  const count = await page.evaluate(() => (window as typeof window & { draftWriteCount: number }).draftWriteCount);
  expect(count).toBeLessThanOrEqual(3);
});

test('merely opening or restoring an older draft does not extend its twelve-hour expiry', async ({ page }) => {
  await page.goto('/');
  const lastEditedAt = Date.now() - 5 * 3600_000;
  await page.evaluate(([key, when]) => {
    localStorage.setItem(key, JSON.stringify({
      version: 1, entryDate: '2026-12-01', title: '', body: '5시간 전의 칭찬', lastEditedAt: when,
    }));
  }, [DRAFT_KEY, lastEditedAt] as const);
  await openWriter(page);
  await expect(page.getByRole('alertdialog')).toContainText('까지 이어 쓸 수 있어요.');
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).lastEditedAt, DRAFT_KEY)).toBe(lastEditedAt);
  await page.getByRole('alertdialog').getByRole('button', { name: '이어서 작성하기' }).click();
  await expect(body(page)).toHaveValue('5시간 전의 칭찬');
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).lastEditedAt, DRAFT_KEY)).toBe(lastEditedAt);
  await body(page).fill('방금 이어서 적은 칭찬');
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null')?.body, DRAFT_KEY)).toBe('방금 이어서 적은 칭찬');
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).lastEditedAt, DRAFT_KEY)).toBeGreaterThan(lastEditedAt);
});
