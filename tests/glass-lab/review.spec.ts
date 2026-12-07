import { test, type Page, type Browser } from '@playwright/test';
import fs from 'node:fs';
// @review: stills, motion frames, videos and performance for the glass-jar lab → artifacts/glass-lab/ (not committed).
const OUT = 'artifacts/glass-lab', GLASS = ['clear', 'soft', 'refraction'], CORK = ['slender', 'rounded', 'compressed', 'artisan'], RIM = ['fine', 'rolled', 'ground'];
fs.mkdirSync(OUT + '/video', { recursive: true });
type Lab = { seek(t: number): void; play(): Promise<Record<string, number | null | object>>; info(): Record<string, unknown> | null };
declare global { interface Window { __glassLab: Lab } }
const open = async (page: Page, query: string) => { await page.goto('/glass-lab.html?' + query); await page.waitForFunction(() => !!window.__glassLab); await page.waitForTimeout(400); };

test('@review stills and motion frames', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 1180, height: 1200 }, deviceScaleFactor: 2 }); // tall enough that the pinned stage keeps 310 px jars
  for (const g of GLASS) for (const view of ['whole', 'zoom']) { await open(page, `glass=${g}&view=${view}&cork=compressed&rim=rolled`); await page.locator('.lab-panels').screenshot({ path: `${OUT}/${view}-${g}.png` }); }
  for (const c of CORK) for (const r of RIM) for (const only of ['svg', '3d']) {
    await open(page, `only=${only}&view=zoom&cork=${c}&rim=${r}&glass=clear`);
    await page.locator(only === '3d' ? '.lab-gl canvas' : '[data-panel=svg] .lab-jar').screenshot({ path: `${OUT}/m-${only}-${c}-${r}.png` });
  }
  for (const view of ['whole', 'zoom', 'notes']) { await open(page, `view=${view}`); await page.locator('.lab-panels').screenshot({ path: `${OUT}/chosen-${view}.png` }); } // 12/06 user pick (defaults)
  for (const [name, q] of [['gstar-plain', 'glass=chosen&paper=plain'], ['crisp-p1', 'glass=crisp&paper=fiber']]) { // note clarity: old G* (IOR 1) vs G4 Crisp + P1
    await open(page, `only=3d&view=notes&${q}`); await page.locator('.lab-gl canvas').screenshot({ path: `${OUT}/notes-${name}.png` });
  }
  for (const pal of ['v10', 'bright']) { await open(page, `only=3d&view=notes&palette=${pal}`); await page.locator('.lab-gl canvas').screenshot({ path: `${OUT}/palette-${pal}.png` }); } // 12/07 note colours
  await open(page, '');
  for (const t of [1900, 2070, 2160, 2300, 2700]) { await page.evaluate(t => window.__glassLab.seek(t), t); await page.locator('.lab-panels').screenshot({ path: `${OUT}/handoff-${t}.png` }); } // unrolled note → reading card
  await open(page, 'view=notes&pick=2');
  for (const t of [0, 500, 1000]) { await page.evaluate(t => window.__glassLab.seek(t), t); await page.locator('.lab-panels').screenshot({ path: `${OUT}/settle-${t}.png` }); }
  for (const paper of ['plain', 'fiber', 'washi']) for (const t of [0, 1800]) {
    await open(page, `only=3d&paper=${paper}`); await page.evaluate(t => window.__glassLab.seek(t), t);
    await page.locator('.lab-gl canvas').screenshot({ path: `${OUT}/paper-${paper}-${t}.png` });
  }
  await open(page, '');
  for (const t of [0, 400, 800, 1200, 1600, 2070, 2400]) { await page.evaluate(t => window.__glassLab.seek(t), t); await page.locator('.lab-panels').screenshot({ path: `${OUT}/frame-${t}.png` }); }
  await page.close();
});

test('@review videos', async ({ browser }) => {
  for (const name of ['v10', 'svg', '3d-clear', '3d-soft', '3d-refraction']) {
    const ctx = await browser.newContext({ viewport: { width: 400, height: 480 }, recordVideo: { dir: `${OUT}/video`, size: { width: 400, height: 480 } } });
    const page = await ctx.newPage(), [only, glass = 'clear'] = name.split('-');
    await open(page, `only=${only}&glass=${glass}`); await page.evaluate(() => window.scrollTo(0, 120)); await page.waitForTimeout(500);
    await page.evaluate(() => window.__glassLab.play()); await page.waitForTimeout(600);
    const video = page.video()!; await ctx.close(); fs.renameSync(await video.path(), `${OUT}/video/${name}.webm`);
  }
});

async function measure(browser: Browser, profile: 'desktop' | 'mobile-emulation') {
  const mobile = profile === 'mobile-emulation', rows: Record<string, unknown>[] = [];
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } : { viewport: { width: 1180, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
  if (mobile) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  for (const [name, query] of [['v10', 'only=v10'], ['svg', 'only=svg'], ...GLASS.map(g => [`3d-${g}`, `only=3d&glass=${g}`]), ['3d-clear-lowpower', 'only=3d&glass=clear&dpr=1.5&tscale=0.5'],
    // 12/08 pile study: 15 notes, every layout × contact mode (entries=10 below is overridden by notes=15)
    ...['v10', 'scatter', 'nested', 'settle'].flatMap(pile => ['none', 'soft', 'shadowmap'].map(c => [`15-${pile}-${c}`, `only=3d&notes=15&pick=7&pile=${pile}&contact=${c}`]))]) {
    await open(page, query + '&entries=10');
    const runs = [] as Record<string, number>[];
    for (let i = 0; i < 3; i++) { await page.evaluate(() => window.__glassLab.seek(0)); runs.push(await page.evaluate(() => window.__glassLab.play()) as Record<string, number>); }
    const med = (k: string) => { const v = runs.map(r => r[k]).filter((x): x is number => typeof x === 'number').sort((a, b) => a - b); return v.length ? v[1] ?? v[0] : null; };
    const nav = await page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming; return { domContentLoadedMs: Math.round(n.domContentLoadedEventEnd), loadMs: Math.round(n.loadEventEnd) }; });
    rows.push({ name, avgFps: med('avgFps'), p95FrameMs: med('p95FrameMs'), maxFrameMs: med('maxFrameMs'), longFrames: med('longFrames'), avgRenderMs: med('avgRenderMs'), heapMB: med('heapMB'), gl: (runs[0] as unknown as { gl: unknown }).gl, ...nav });
  }
  await ctx.close();
  return rows;
}
test('@review performance', async ({ browser }) => {
  test.setTimeout(20 * 60_000); // 18 rows × 3 runs × 2 profiles
  const result = { at: new Date().toISOString(), desktop: await measure(browser, 'desktop'), mobileEmulation: await measure(browser, 'mobile-emulation') };
  fs.writeFileSync(`${OUT}/perf.json`, JSON.stringify(result, null, 1));
});

// 12/08 pile study → artifacts/glass-lab/piles/: real three.js renders of every layout and count, contact modes, picks, phone widths, videos.
const PILES = ['v10', 'scatter', 'nested', 'settle'], contactOf = (pile: string) => (pile === 'v10' ? 'none' : 'soft');
test('@review piles', async ({ browser }) => {
  const dir = `${OUT}/piles`; fs.mkdirSync(dir + '/video', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 900, height: 1100 }, deviceScaleFactor: 2 });
  for (const pile of PILES) for (const n of [3, 5, 7, 9, 11, 13, 15]) { await open(page, `only=3d&notes=${n}&pile=${pile}&contact=${contactOf(pile)}`); await page.locator('.lab-gl canvas').screenshot({ path: `${dir}/count-${pile}-${n}.png` }); }
  for (const pile of PILES) for (const c of ['none', 'soft', 'shadowmap']) { await open(page, `only=3d&notes=15&pile=${pile}&contact=${c}&view=notes`); await page.locator('.lab-gl canvas').screenshot({ path: `${dir}/contact-${pile}-${c}.png` }); }
  for (const pile of PILES) { // others settle into the gap (V10 timing 330–800 ms)
    await open(page, `only=3d&notes=15&pick=7&pile=${pile}&contact=${contactOf(pile)}&view=notes`);
    for (const t of [0, 1000]) { await page.evaluate(t => window.__glassLab.seek(t), t); await page.locator('.lab-gl canvas').screenshot({ path: `${dir}/pick-${pile}-${t}.png` }); }
  }
  await page.close();
  for (const w of [320, 390, 430]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 760 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }), pg = await ctx.newPage();
    for (const pile of PILES) { await open(pg, `only=3d&notes=15&pile=${pile}&contact=${contactOf(pile)}`); await pg.locator('.lab-gl canvas').screenshot({ path: `${dir}/w${w}-${pile}.png` }); }
    await ctx.close();
  }
});
test('@review pile videos', async ({ browser }) => {
  const dir = `${OUT}/piles/video`; fs.mkdirSync(dir, { recursive: true });
  for (const pile of PILES) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 520 }, deviceScaleFactor: 2, recordVideo: { dir, size: { width: 390, height: 520 } } }), page = await ctx.newPage();
    await open(page, `only=3d&notes=15&pick=7&pile=${pile}&contact=${contactOf(pile)}`); await page.evaluate(() => window.scrollTo(0, 120)); await page.waitForTimeout(800);
    await page.evaluate(() => window.__glassLab.play()); await page.waitForTimeout(600);
    const video = page.video()!; await ctx.close(); fs.renameSync(await video.path(), `${dir}/pile-${pile}.webm`);
  }
});
