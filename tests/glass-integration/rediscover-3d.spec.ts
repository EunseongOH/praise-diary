import { test, expect, type Page } from '@playwright/test';

const DATE = '2026-12-07';
const entries = Array.from({ length: 12 }, (_, i) => ({
  id: 'glass-entry-' + i,
  entryDate: i < 6 ? DATE : '2026-12-06',
  createdAt: DATE + 'T00:00:00.000Z',
  title: '기억 ' + i,
  body: '오늘도 차근차근 해냈어. ' + i,
}));
const fixture = {
  entries, reflections: [], letterDrawUnlockedAt: '2026-12-07T00:00:00Z',
  boundaryHour: 0, reducedMotion: false, ideas: [],
};
/** frozen: Playwright's fixed clock also stops performance.now / rAF time, so a 3D draw never advances (it stays
 * mid-draw). Only the context-loss test wants that; every other test runs on real time. */
async function open(page: Page, data: typeof fixture = fixture, { frozen = false } = {}) {
  if (frozen) await page.clock.setFixedTime(new Date('2026-12-07T12:00:00+09:00'));
  await page.route('https://**/*', route => route.abort());
  await page.addInitScript(value => {
    sessionStorage.setItem('praise-diary:prototype:v1', JSON.stringify(value));
    Math.random = () => 0;
  }, data);
  await page.goto('/');
}
async function rediscover(page: Page) {
  await page.getByRole('button', { name: '꺼내보기', exact: true }).click();
  await expect(page.locator('.rediscover-visual-host')).toBeVisible();
}
const readButton = (page: Page) => page.getByRole('button', { name: '칭찬 하나 꺼내보기', exact: true });
const reader = (page: Page) => page.locator('.diary-reader').filter({ has: page.getByRole('button', { name: '닫기', exact: true }) });

test('three.js stays out of home, then loads only on the rediscovery screen', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));
  await open(page);
  await expect(page.locator('.rediscover-jar__canvas')).toHaveCount(0);
  await rediscover(page);
  await expect(page.locator('.rediscover-jar--three[data-ready=true][data-active=true]')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('.rediscover-jar__canvas')).toHaveCount(1);
  await expect(page.locator('.rediscover-visual-host')).toHaveAttribute('data-active-engine', '3d');
  await expect(page.locator('.rediscover-jar--three')).toHaveAttribute('data-pile-layout', 'nested');
  await expect(page.locator('.rediscover-jar--three')).toHaveAttribute('data-contact-shading', 'soft');
  await page.screenshot({ path: info.outputPath('glass-integrated-idle.png'), fullPage: true });

  await readButton(page).click();
  await expect(page.locator('.rediscover-visual-host')).toHaveAttribute('data-active-engine', '3d');
  await expect(readButton(page)).toBeDisabled();
  await expect(page.locator('.rediscover-reader-bridge')).toHaveAttribute('inert', '');
  await page.locator('.rediscover-reader-bridge .diary-paper').evaluate(el => { el.dataset.handoffIdentity = 'same-paper'; });
  await expect(page.locator('.rediscover-reader-bridge .diary-reader')).toHaveCount(1);
  await expect(reader(page)).toBeVisible({ timeout: 10000 });
  await expect(page.locator('.rediscover-reader-bridge')).toHaveAttribute('data-phase', 'ready');
  await expect(page.locator('.rediscover-reader-bridge .diary-paper')).toHaveAttribute('data-handoff-identity', 'same-paper');
  await expect(page.locator('.rediscover-reader-bridge .diary-reader')).toHaveCount(1);
  await expect(page.locator('.rediscover-jar__canvas')).toHaveCount(0); // no ghost jar over the real reading card
  await expect(reader(page).locator('.diary-original')).toContainText('오늘도 차근차근 해냈어.');
  await expect(page.getByRole('button', { name: '닫기', exact: true })).toBeFocused();
  await page.screenshot({ path: info.outputPath('glass-integrated-reader.png'), fullPage: true });

  await page.getByRole('button', { name: '닫기', exact: true }).click();
  await expect(readButton(page)).toBeVisible();
  await expect(page.locator('.rediscover-jar--three[data-ready=true][data-active=true]')).toBeVisible({ timeout: 20000 });
  await readButton(page).click();
  await expect(reader(page)).toBeVisible({ timeout: 10000 });
  await expect(page.locator('.rediscover-reader-bridge')).toHaveAttribute('data-phase', 'ready');
  expect(errors).toEqual([]);
});

test('without WebGL2, the chosen K4/R2* SVG completes the same selected-note journey', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type: string, ...args: unknown[]) {
      if (type === 'webgl2') return null;
      return original.call(this, type as '2d', ...(args as []));
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await open(page);
  await rediscover(page);
  await expect(page.locator('.rediscover-visual-host')).toHaveAttribute('data-active-engine', 'svg');
  await expect(page.locator('.rediscover-jar[data-engine=svg-chosen]')).toBeVisible();
  await expect(page.locator('.rediscover-jar__canvas')).toHaveCount(0);
  await readButton(page).click();
  await expect(reader(page)).toBeVisible({ timeout: 7000 });
  await expect(page.locator('.rediscover-reader-bridge')).toHaveAttribute('data-phase', 'ready');
});

test('OS reduce motion keeps the 3D glass and skips the optional extraction animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await rediscover(page);
  await expect(page.locator('.rediscover-visual-host')).toHaveAttribute('data-active-engine', '3d', { timeout: 20000 });
  await expect(page.locator('.rediscover-jar--three[data-ready=true]')).toBeVisible({ timeout: 20000 });
  await readButton(page).click();
  await expect(reader(page)).toBeVisible({ timeout: 4000 });
});

test('monthly artwork motion setting does not downgrade the 3D jar', async ({ page }) => {
  await open(page, { ...fixture, reducedMotion: true });
  await rediscover(page);
  await expect(page.locator('.rediscover-visual-host')).toHaveAttribute('data-active-engine', '3d', { timeout: 20000 });
  await expect(page.locator('.rediscover-jar--three[data-ready=true]')).toBeVisible({ timeout: 20000 });
  await readButton(page).click();
  await expect(reader(page)).toBeVisible({ timeout: 12000 });
});

test('leaving midway disposes the GPU scene and a new visit can draw normally', async ({ page }) => {
  await open(page);
  await rediscover(page);
  await expect(page.locator('.rediscover-jar--three[data-ready=true]')).toBeVisible({ timeout: 20000 });
  await readButton(page).click();
  // Leave while the note is still being drawn. No actionability wait: on CI's software WebGL one frame can take seconds,
  // so waiting for the tab to be "stable" let the whole draw finish first (run 48358932696: the reader covered the tab).
  await page.getByRole('button', { name: '홈', exact: true }).click({ force: true });
  await expect(reader(page)).toHaveCount(0);
  await expect(page.locator('.rediscover-jar__canvas')).toHaveCount(0);
  await rediscover(page);
  await expect(page.locator('.rediscover-jar--three[data-ready=true]')).toBeVisible({ timeout: 20000 });
  await readButton(page).click();
  await expect(reader(page)).toBeVisible({ timeout: 10000 });
});

test('WebGL context loss during draw falls back without losing the selected diary', async ({ page }) => {
  await open(page, fixture, { frozen: true });
  await rediscover(page);
  const canvas = page.locator('.rediscover-jar__canvas');
  await expect(page.locator('.rediscover-jar--three[data-ready=true]')).toBeVisible({ timeout: 20000 });
  await readButton(page).click();
  await canvas.evaluate((element: HTMLCanvasElement) =>
    element.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext());
  await expect(page.locator('.rediscover-visual-host')).toHaveAttribute('data-active-engine', 'svg', { timeout: 5000 });
  await expect(reader(page)).toBeVisible({ timeout: 7000 });
  await expect(page.locator('.rediscover-reader-bridge')).toHaveAttribute('data-phase', 'ready');
});

test('small screen/200% text keeps the interactive flow operable', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  await rediscover(page);
  await expect(readButton(page)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('glass-integrated-320-zoom.png'), fullPage: true });
  await readButton(page).click();
  await expect(reader(page)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('turning on OS reduced motion mid-extraction completes without downgrading the 3D glass', async ({ page }) => {
  await open(page);
  await rediscover(page);
  await expect(page.locator('.rediscover-jar--three[data-ready=true]')).toBeVisible({ timeout: 20000 });
  await readButton(page).click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(reader(page)).toBeVisible({ timeout: 7000 });
  await expect(page.locator('.rediscover-reader-bridge')).toHaveAttribute('data-phase', 'ready');
});

test('nine diaries stay locked, the first sentence stays above the bottle', async ({ page }) => {
  await open(page, { ...fixture, entries: entries.slice(0, 9), letterDrawUnlockedAt: null });
  await rediscover(page);
  await expect(readButton(page)).toHaveCount(0);
  await expect(page.locator('.rediscover-top-copy')).toHaveText('하루하루 나에게 다정한 말을 모아두어요.');
  await expect(page.locator('.rediscover-copy')).toContainText('10개의 칭찬이 모이면, 하나씩 꺼내볼 수 있어요.');
});

test('failed lazy WebGL chunk leaves the chosen SVG functional', async ({ page }) => {
  let blocked = 0;
  await page.route('**/*ShaderJarArtwork*.js', route => { blocked++; return route.abort(); });
  await open(page);
  await rediscover(page);
  await expect.poll(() => blocked, { timeout: 12000 }).toBeGreaterThan(0);
  await expect(page.locator('.rediscover-visual-host')).toHaveAttribute('data-active-engine', 'svg');
  await expect(page.locator('.rediscover-jar[data-engine="svg-chosen"]')).toBeVisible();
  await readButton(page).click();
  await expect(reader(page)).toBeVisible({ timeout: 7000 });
});

test('complete local scenario is isolated from the real session, shows ten sample diaries and renders snowflake', async ({ page }) => {
  await page.goto('/?fullFlowDemo=1');
  await expect(page.locator('.home-integrated')).toBeVisible();
  await expect(page.locator('.artwork-slot--snowflake')).toBeVisible({ timeout: 12000 });
  await page.getByRole('button', { name: '꺼내보기', exact: true }).click();
  await expect(page.getByRole('button', { name: '칭찬 하나 꺼내보기', exact: true })).toBeVisible();
  await expect(page.locator('.rediscover-visual-host')).toHaveAttribute('data-active-engine', '3d', { timeout: 20000 });
  await expect(page.locator('.rediscover-jar--three[data-note-count="7"]')).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('praise-diary:prototype:v1'))).toBeNull();
  await page.getByRole('button', { name: '칭찬 하나 꺼내보기', exact: true }).click();
  await expect(reader(page)).toBeVisible({ timeout: 12000 });
  await expect(reader(page)).toContainText('검수용 칭찬');
});


/** Detect a genuinely painted 2D artwork, not just a mounted React component. */
async function snowflakeInk(page: Page) {
  const canvas = page.locator('.home-artwork-stage canvas[data-testid="flake-canvas"]');
  if (!await canvas.count()) return { pixels: 0, width: 0, height: 0, visible: false };
  return canvas.evaluate((element: HTMLCanvasElement) => {
    const ctx = element.getContext('2d');
    if (!ctx) return { pixels: 0, width: element.width, height: element.height, visible: false };
    const data = ctx.getImageData(0, 0, element.width, element.height).data;
    let pixels = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i]! > 20) pixels++;
      if (pixels >= 100) break;
    }
    const bounds = element.getBoundingClientRect(), style = getComputedStyle(element);
    return { pixels, width: bounds.width, height: bounds.height,
      visible: bounds.width > 50 && bounds.height > 50 && style.visibility !== 'hidden' && Number(style.opacity) > 0 };
  });
}

test('a NEW saved diary paints nontransparent snowflake pixels on home (not merely a placeholder DOM)', async ({ page }, info) => {
  test.setTimeout(70_000);
  await open(page, { ...fixture, entries: [], letterDrawUnlockedAt: null });
  await expect(page.locator('.home-artwork-count')).toHaveText('0일의 칭찬');
  await page.getByRole('button', { name: '칭찬 남기기', exact: true }).click();
  await page.getByRole('textbox', { name: '나에게 남길 칭찬' }).fill('오늘 해낸 나를 칭찬해.');
  await page.getByRole('button', { name: '칭찬 남기기', exact: true }).click();
  await expect(page.locator('.home-artwork-count')).toHaveText('1일의 칭찬');
  await expect(page.getByText('작품을 준비하고 있어요.')).toHaveCount(0);
  await expect.poll(async () => (await snowflakeInk(page)).pixels, { timeout: 30000 }).toBeGreaterThan(30);
  expect((await snowflakeInk(page)).visible).toBe(true);
  await page.locator('.home-artwork-stage').screenshot({ path: info.outputPath('snowflake-real-day-01.png') });
});

test('one real local diary shows a real first-day December snowflake, not the unavailable placeholder', async ({ page }) => {
  await open(page, { ...fixture, entries: entries.slice(0, 1), letterDrawUnlockedAt: null });
  await expect(page.locator('.home-artwork-count')).toHaveText('1일의 칭찬');
  await expect(page.locator('.artwork-slot--snowflake')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('[data-snowflake="static"]')).toBeVisible({ timeout: 25000 });
  await expect.poll(async () => (await snowflakeInk(page)).pixels, { timeout: 30000 }).toBeGreaterThan(30);
  await expect(page.getByText('작품을 준비하고 있어요.')).toHaveCount(0);
});

test('fifteen 3D notes remain drawable from a large private diary history', async ({ page }, info) => {
  test.setTimeout(70_000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  const many = Array.from({length:75},(_,i)=>({
    ...entries[i % entries.length]!,id:'many-note-'+i,
    body:'오늘도 나를 위한 좋은 말을 남겼어. '+i,
  }));
  await open(page,{...fixture,entries:many});
  await rediscover(page);
  const full = page.locator('.rediscover-jar--three[data-note-count="15"][data-ready=true]');
  await expect(full).toBeVisible({timeout:25000});
  await page.locator('.rediscover-visual-host').screenshot({path:info.outputPath('jar-15-notes.png')});
  await readButton(page).click();
  await expect(reader(page)).toBeVisible({timeout:13000});
  await expect(reader(page).locator('.diary-original')).toContainText('오늘도 나를 위한 좋은 말을');
  await expect(page.locator('.rediscover-reader-bridge')).toHaveAttribute('data-phase','ready');
  expect(errors).toEqual([]);
});
