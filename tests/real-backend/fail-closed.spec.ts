import { test, expect } from '@playwright/test';

test('REAL-05: outside Toss the real build never shows a diary screen, never falls back to the demo and can retry', async ({ page }) => {
  const outside: string[] = [];
  await page.route(url => !url.href.startsWith('http://127.0.0.1:4179'), route => { outside.push(route.request().url()); return route.abort(); });
  await page.goto('/');
  await expect(page.getByRole('status')).toContainText('기록을 불러오고 있어요.');
  const failed = page.getByRole('alert');
  await expect(failed).toContainText('연결하지 못했어요.', { timeout: 20_000 });
  await expect(failed).toContainText('연결되기 전에는 칭찬을 저장하지 않아요.');
  for (const name of ['설정', '칭찬 하나 남기기', '내가 남긴 칭찬 보기']) await expect(page.getByRole('button', { name })).toHaveCount(0);
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))).toBe('{}{}');
  // Outside Toss the second attempt fails at once too: the error comes back, never the demo.
  await page.evaluate(() => {
    new MutationObserver(() => { if (document.querySelector('[role=status]')) Object.assign(window, { retried: true }); })
      .observe(document.body, { subtree: true, childList: true, attributes: true });
  });
  await failed.getByRole('button', { name: '다시 시도' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { retried?: boolean }).retried)).toBe(true);
  await expect(page.getByRole('alert')).toContainText('연결하지 못했어요.', { timeout: 20_000 });
  await expect(page.getByRole('button', { name: '설정' })).toHaveCount(0);
  // No Toss code was issued, so nothing was sent to the auth server, Firebase or the diary API. Only the web fonts the
  // page always loads (index.html) went out.
  expect(outside.filter(url => !/^https:\/\/(cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)\//.test(url))).toEqual([]);
  expect(outside.some(url => url.includes('placeholder'))).toBe(false);
});
