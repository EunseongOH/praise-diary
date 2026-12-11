// Step 1 of the pipeline: screenshots of the REAL app (journey review build, fake fixture, no backend) at 3× density.
// Output: marketing/store-screenshots/shared/app/<shot>.png (390 × 844 CSS px → 1170 × 2532 px).
// Usage: node marketing/store-screenshots/scripts/capture-app.mjs [shot ...]
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { startAppServer } from './app-server.mjs';
import { seedScript, GPU_ARGS, HIDE_REVIEW_UI } from './shared.mjs';
import { WRITER_ENTRY, storeEntries, READING_DATE } from '../fixtures/diaries.mjs';

const OUT = fileURLToPath(new URL('../shared/app/', import.meta.url));
mkdirSync(OUT, { recursive: true });
const VIEWPORT = { width: 390, height: 844 };

/** Fonts loaded and every snowflake on screen is the finished month state (never the "drawing" placeholder). */
async function settle(page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => document.fonts.check('16px "Pretendard Variable"'), null, { timeout: 15000 }).catch(() => console.warn('  Pretendard not confirmed'));
  await page.waitForFunction(() => [...document.querySelectorAll('.snowflake-wait')].length === 0, null, { timeout: 20000 });
  await page.waitForTimeout(600);
}

async function open(browser, seed) {
  const ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 3, locale: 'ko-KR', timezoneId: 'Asia/Seoul', reducedMotion: 'no-preference' });
  const page = await ctx.newPage();
  await page.addInitScript(seedScript(seed));
  await page.goto(`${base}/?journey=return`);
  await page.addStyleTag({ content: HIDE_REVIEW_UI });
  await page.waitForSelector('.home-integrated');
  return { ctx, page };
}

/** Same pick every run: the reading diary (index among the date-sorted fixture), note #1 of the jar. */
const DRAW_RANDOM = (() => {
  const entries = storeEntries(), index = entries.findIndex(e => e.entryDate === READING_DATE);
  return (index + 0.5) / entries.length;
})();

const SHOTS = {
  async home(browser) {
    const { ctx, page } = await open(browser, {});
    await page.waitForSelector('.home-integrated [data-snowflake="ready"]', { timeout: 30000 });
    await settle(page);
    await page.waitForTimeout(2500); // let the I3 idle light settle into its usual look
    await page.screenshot({ path: OUT + 'home.png' });
    await ctx.close();
  },
  async writer(browser) {
    const { ctx, page } = await open(browser, { withoutWriter: true });
    await page.getByRole('button', { name: '칭찬 하나 남기기', exact: true }).last().click();
    const area = page.getByLabel('나에게 남길 칭찬');
    await area.waitFor();
    await area.fill(WRITER_ENTRY.body);
    await area.evaluate(el => el.blur());
    await settle(page);
    await page.screenshot({ path: OUT + 'writer.png' });
    await ctx.close();
  },
  async rediscover(browser) {
    const { ctx, page } = await open(browser, {});
    await page.getByRole('button', { name: '꺼내보기' }).click();
    await page.waitForSelector('.rediscover-jar[data-ready="true"]', { timeout: 20000 });
    await settle(page);
    await page.screenshot({ path: OUT + 'rediscover.png' });
    // The draw, frame-exact: a fake clock drives requestAnimationFrame, so `runFor(ms)` is the motion's own time.
    await page.evaluate(r => { Math.random = () => r; }, DRAW_RANDOM);
    // Freezing Chromium's virtual clock can stall captureScreenshot in Linux
    // SwiftShader while an active 3D animation is rendering. Windows' native
    // GPU keeps frame-exact screenshots; Linux CI falls back to elapsed time.
    const exactClock = process.platform === 'win32';
    if (exactClock) await page.clock.install();
    await page.getByRole('button', { name: '칭찬 하나 꺼내보기' }).click();
    const advance = (ms) => exactClock ? page.clock.runFor(ms) : page.waitForTimeout(ms);
    for (const [name, ms] of [['draw-0900', 900], ['draw-1500', 600], ['draw-2000', 500]]) {
      await advance(ms);
      await page.screenshot({ path: OUT + `rediscover-${name}.png`, animations: 'allow', timeout: 90000 });
    }
    await advance(2500);
    await page.waitForSelector('.diary-reader-header', { timeout: 10000 });
    await advance(800);
    await page.screenshot({ path: OUT + 'reader-random.png', animations: 'allow', timeout: 90000 });
    await ctx.close();
  },
  async reader(browser) {
    const { ctx, page } = await open(browser, {});
    await page.getByRole('button', { name: '내가 남긴 칭찬 보기' }).click();
    await page.getByText('나에게 맞는 속도').first().click();
    await page.waitForSelector('.diary-reader-header');
    await settle(page);
    await page.screenshot({ path: OUT + 'reader.png' });
    await ctx.close();
  },
};

const want = process.argv.slice(2);
const server = startAppServer();
const base = await server.url;
const browser = await chromium.launch({ args: GPU_ARGS });
try {
  for (const [name, shot] of Object.entries(SHOTS)) {
    if (want.length && !want.includes(name)) continue;
    console.log('capture', name);
    await shot(browser);
  }
} finally { await browser.close(); server.stop(); }
