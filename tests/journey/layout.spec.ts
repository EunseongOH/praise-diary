import { expect, test, type Page } from '@playwright/test';

/**
 * Mobile layout regression (P1, 2026-12-08 Android Toss report: tab bar too high with an empty band below it, buttons
 * hidden behind it, home artwork and write button not on one screen). Checked on bounding rects, not screenshots.
 * The Toss SDK's SafeArea is emulated with window.__appsInTossConstants; CSS env() with the CDP safe-area override.
 */
type Rect = { top: number; bottom: number; height: number };
async function open(page: Page, scenario: string, { env = 0, sdk = null as number | null, textScale = 1 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: env, bottomMax: env } });
  if (sdk !== null) await page.addInitScript(bottom => { (window as any).__appsInTossConstants = { safeAreaInsets: { top: 0, left: 0, right: 0, bottom } }; }, sdk);
  if (textScale !== 1) await page.addInitScript(scale => document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = `${scale * 100}%`; }), textScale);
  await page.goto(`/?journey=${scenario}&reset=1`);
  await expect(page.locator('.entry-experience')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('.bottom-navigation')).toBeVisible();
}
const rect = (page: Page, selector: string) => page.locator(selector).first().evaluate(e => {
  const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height };
}) as Promise<Rect>;
/** Rects once the stage has settled (it is sized in a frame after layout). */
async function home(page: Page) {
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  return { stage: await rect(page, '.home-artwork-stage'), cta: await rect(page, '.home-integrated > .ui-button--full'),
    nav: await rect(page, '.bottom-navigation'), item: await rect(page, '.bottom-navigation__item'), inner: await page.evaluate(() => innerHeight) };
}

for (const [width, height] of [[360, 640], [360, 740], [390, 780], [390, 844], [430, 932]] as const) {
  test(`홈 ${width}×${height}: 작품과 칭찬 버튼이 스크롤 없이 하단 탭 위에 함께 보인다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const scenario of ['empty-return', 'one', 'ten']) {
      await open(page, scenario);
      const m = await home(page);
      expect(m.stage.height, `${scenario}: artwork stage`).toBeGreaterThanOrEqual(160);
      expect(m.stage.bottom, `${scenario}: artwork above the button`).toBeLessThanOrEqual(m.cta.top);
      expect(m.cta.bottom, `${scenario}: button above the tab bar`).toBeLessThanOrEqual(m.nav.top);
      expect(m.nav.bottom).toBeCloseTo(m.inner, 0);
    }
  });
}

test('하단 안전 영역은 토스 SDK 값 하나만 쓴다: CSS env 48px가 있어도 SDK가 0이면 빈 띠가 없다', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await open(page, 'one', { env: 48, sdk: 0 });
  let m = await home(page);
  expect(m.nav.bottom - m.item.bottom, 'no band below the tab items').toBeLessThanOrEqual(1);
  expect(m.nav.height).toBeLessThanOrEqual(72);
  expect(m.cta.bottom).toBeLessThanOrEqual(m.nav.top);
  // The SDK reports a home-indicator area: the items move above it, exactly once.
  // (A new page each time: init scripts stay with the page they were added to.)
  page = await page.context().newPage();
  await page.setViewportSize({ width: 360, height: 640 });
  await open(page, 'one', { env: 0, sdk: 34 });
  m = await home(page);
  expect(m.nav.bottom - m.item.bottom).toBeCloseTo(34, 0);
  expect(m.cta.bottom).toBeLessThanOrEqual(m.nav.top);
  // Outside Toss (no SDK) the CSS env() value is the only one.
  page = await page.context().newPage();
  await page.setViewportSize({ width: 360, height: 640 });
  await open(page, 'one', { env: 24 });
  m = await home(page);
  expect(m.nav.bottom - m.item.bottom).toBeCloseTo(24, 0);
  // The tab targets stay at least 44px tall and are not clipped.
  expect(m.item.height).toBeGreaterThanOrEqual(44);
});

test('글자 200%와 320px: 하단 탭이 어떤 화면의 마지막 버튼도 가리지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page, 'ten', { textScale: 2 });
  // Home: the write button may need a scroll, but is never under the tab bar, also when focus brings it into view.
  await page.locator('.home-integrated > .ui-button--full').focus();
  expect((await rect(page, '.home-integrated > .ui-button--full')).bottom).toBeLessThanOrEqual((await rect(page, '.bottom-navigation')).top);
  for (const tab of ['꺼내보기', '도감']) {
    await page.locator('.bottom-navigation').getByRole('button', { name: tab }).click();
    await page.waitForTimeout(800);
    await page.evaluate(() => window.scrollTo(0, document.scrollingElement!.scrollHeight));
    const last = await page.evaluate(() => Math.max(...[...document.querySelectorAll('.app-content button, .app-content a, .app-content p')]
      .filter(e => e.getClientRects().length).map(e => e.getBoundingClientRect().bottom)));
    expect(last, `${tab}: last item above the tab bar`).toBeLessThanOrEqual((await rect(page, '.bottom-navigation')).top + 0.5);
  }
});

test('첫 방문 안내, 달력형 홈, 저장 직후 안내가 있어도 칭찬 버튼이 첫 화면에 남는다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await open(page, 'new'); // the splash is skipped by the helper's wait; the first-visit hint is on screen
  await expect(page.getByText('오늘의 작은 칭찬부터 시작해요.')).toBeVisible();
  let m = await home(page);
  expect(m.cta.bottom).toBeLessThanOrEqual(m.nav.top);
  expect(m.stage.bottom).toBeLessThanOrEqual(m.cta.top);

  await open(page, 'one');
  const before = await home(page);
  await page.locator('.home-integrated > .ui-button--full').click();
  await page.getByLabel('나에게 남길 칭찬').fill('따뜻한 차를 끓여 천천히 마셨다.');
  await page.getByRole('button', { name: '칭찬 남기기', exact: true }).click();
  await expect(page.locator('.home-save-feedback__message').first()).toBeVisible();
  m = await home(page);
  // The saved message arrives in its reserved row: the button keeps its place.
  expect(Math.abs(m.cta.top - before.cta.top)).toBeLessThanOrEqual(1);
  expect(m.cta.bottom).toBeLessThanOrEqual(m.nav.top);

  await page.getByRole('button', { name: '달력으로 보기' }).click();
  const cal = await rect(page, '.home-integrated > .ui-button--full'), nav = await rect(page, '.bottom-navigation');
  expect(cal.bottom, 'calendar home: write button above the tab bar').toBeLessThanOrEqual(nav.top);
});
