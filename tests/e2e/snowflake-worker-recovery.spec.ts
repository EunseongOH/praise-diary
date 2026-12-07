/** Real React snowflake (review build, fake diaries). Exercise worker failures without a mobile device. */
import { test, expect, type Page } from '@playwright/test';

const entries = [
  { id: 'safe-a', entryDate: '2026-12-18', createdAt: '2026-12-18T12:00:00+09:00', title: '첫 칭찬', body: '오늘도 잘 해낸 나를 칭찬해.' },
  { id: 'safe-b', entryDate: '2026-12-19', createdAt: '2026-12-19T12:00:00+09:00', title: '다음 칭찬', body: '조금씩 나아간 나를 응원해.' },
];
const fixture = { entries, reflections: [], letterDrawUnlockedAt: null, boundaryHour: 0, reducedMotion: false, ideas: [] };

async function start(page: Page) {
  await page.addInitScript(value => sessionStorage.setItem('praise-diary:prototype:v1', JSON.stringify(value)), fixture);
  await page.goto('/');
  await expect(page.locator('.home-integrated')).toBeVisible();
}
const drawnDays = (page: Page) => page.evaluate(() => window.__snowflakeReview?.sources()[0]?.days ?? 0);

test('worker module failure triggers a real drawing without waiting for the six-second watchdog', async ({ page }) => {
  await page.addInitScript(() => {
    class BrokenWorker {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      onmessageerror: ((event: MessageEvent) => void) | null = null;
      constructor() { window.setTimeout(() => this.onerror?.(new Event('error')), 10); }
      postMessage() {}
      terminate() {}
    }
    Object.defineProperty(window, 'Worker', { configurable: true, value: BrokenWorker });
  });
  await start(page);
  await expect.poll(() => drawnDays(page), { timeout: 5500 }).toBe(2);
  await expect(page.locator('.home-artwork-stage canvas[data-testid="flake-canvas"]')).toBeVisible();
  await expect(page.getByRole('button', { name: '다시 그리기' })).toHaveCount(0);
});

test('silently stalled worker shows a useful status and eventually computes the real artwork', async ({ page }) => {
  test.setTimeout(25_000);
  await page.addInitScript(() => {
    class SilentWorker {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      onmessageerror: ((event: MessageEvent) => void) | null = null;
      postMessage() {}
      terminate() {}
    }
    Object.defineProperty(window, 'Worker', { configurable: true, value: SilentWorker });
  });
  await start(page);
  await expect(page.getByText('눈꽃을 그리고 있어요.')).toBeVisible({ timeout: 3500 });
  await expect.poll(() => drawnDays(page), { timeout: 12_000 }).toBe(2);
  await expect(page.locator('.home-artwork-stage canvas[data-testid="flake-canvas"]')).toBeVisible();
  await expect(page.getByText('눈꽃을 그리고 있어요.')).toHaveCount(0);
});

test('a saved diary keeps the verified earlier artwork while the new worker request stalls', async ({ page }) => {
  test.setTimeout(25_000);
  await start(page);
  await expect.poll(() => drawnDays(page), { timeout: 12_000 }).toBe(2);
  await page.evaluate(() => {
    // The first snapshot is ready. Only future requests are held back.
    Worker.prototype.postMessage = function () {};
  });
  await page.getByRole('button', { name: '칭찬 남기기', exact: true }).first().click();
  await page.getByRole('textbox', { name: '나에게 남길 칭찬' }).fill('세 번째 칭찬을 남겼어요.');
  await page.getByRole('button', { name: '칭찬 남기기', exact: true }).last().click();
  await expect(page.locator('[data-snowflake="replay-pending"] canvas[data-testid="flake-canvas"]'))
    .toBeVisible({ timeout: 4000 });
  await expect.poll(() => drawnDays(page), { timeout: 12_000 }).toBe(3);
  await expect(page.getByText('칭찬을 잘 남겼어요.')).toBeVisible();
});
