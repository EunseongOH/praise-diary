import { test, expect, type Page } from '@playwright/test';

type Lab = { seek(t: number): void; play(): Promise<Record<string, unknown>>; liveScenes(): number; info(): { geometries: number; textures: number } | null;
  pose(n: number, pick: number, t: number): { px: number; py: number; angle: number; scale: number; lidX: number; lidY: number; lidRot: number };
  setWebgl(v: boolean): void; setCork(v: Record<string, number>): void };
declare global { interface Window { __glassLab: Lab } }
const NUM = /-?\d+(?:\.\d+)?(?:e-?\d+)?/g;
const open = async (page: Page, query = '') => { await page.goto('/glass-lab.html?' + query); await page.waitForFunction(() => !!window.__glassLab); };
/** Pixels of the 3-D canvas that differ from the page backdrop, read in the same task as the render. */
const painted = (page: Page, t = 0, tol = 24) => page.evaluate(([t, tol]) => {
  const c = document.querySelector<HTMLCanvasElement>('.lab-gl canvas'); if (!c) return -1;
  window.__glassLab.seek(t); const x = document.createElement('canvas'); x.width = c.width; x.height = c.height;
  const g = x.getContext('2d')!; g.drawImage(c, 0, 0); const d = g.getImageData(0, 0, x.width, x.height).data; let n = 0;
  for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i]! - 30) + Math.abs(d[i + 1]! - 28) + Math.abs(d[i + 2]! - 39) > tol) n++;
  return n;
}, [t, tol] as const);

test('3D and SVG study panels follow the V10 timeline exactly', async ({ page }) => {
  await open(page, 'entries=10&pick=1');
  await expect(page.locator('[data-panel]')).toHaveCount(3);
  for (const t of [0, 150, 420, 700, 1200, 1600, 2100, 2700]) {
    const r = await page.evaluate(t => {
      const lab = window.__glassLab; lab.seek(t);
      const read = (kind: string) => { const el = document.querySelector<SVGElement>(`[data-kind=${kind}] .picked`)!, lid = document.querySelector<SVGElement>(`[data-kind=${kind}] .jar-lid`)!; return [el.style.transform, lid.style.transform]; };
      return { v10: read('v10'), svg: read('improved'), pose: lab.pose(5, 1, t) };
    }, t);
    expect(r.svg).toEqual(r.v10); // the SVG study keeps V10's own motion
    if (t === 0) continue; // V10 has not written transforms yet (style.transform keeps ~6 significant digits → 1e-3)
    const nums = r.v10[0]!.match(NUM)!.map(Number), lid = r.v10[1]!.match(NUM)!.map(Number), p = r.pose;
    [p.px, p.py, p.angle, p.scale].forEach((v, i) => expect(Math.abs(v - nums[i]!)).toBeLessThan(1e-3));
    [p.lidX, p.lidY, p.lidRot].forEach((v, i) => expect(Math.abs(v - lid[i]!)).toBeLessThan(1e-3));
  }
});

test('3D jar, cork and the opened note fade out like V10', async ({ page }) => {
  const errors: string[] = []; page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await open(page, 'entries=10&pick=0');
  const total = await page.evaluate(() => { const c = document.querySelector('.lab-gl canvas') as HTMLCanvasElement; return c.width * c.height; });
  expect(await painted(page, 0)).toBeGreaterThan(total * 0.05);
  // V10: jar and cork gone by 1530 ms, the opened note gone by 2480 ms. Only anti-aliasing noise may remain.
  expect(await painted(page, 2700)).toBeLessThan(total * 0.002);
  // Once the note turns transparent (2070 ms+), the faded glass must not cut a jar-shaped hole in it (12/07 user report).
  const opaque = await painted(page, 2060, 4); // near-exact backdrop: the darkened note is only ~25 levels above it
  expect(await painted(page, 2100, 4)).toBeGreaterThan(opaque * 0.9);
  // …and the note hands over to the reading card, as in the app.
  expect(await page.evaluate(() => { window.__glassLab.seek(2700); return getComputedStyle(document.querySelector('.lab-gl .diary-paper')!).opacity; })).toBe('1');
  expect(errors).toEqual([]);
});

test('without WebGL the 3D panel shows the SVG fallback and creates no context', async ({ page }) => {
  await open(page, 'webgl=0');
  await expect(page.getByText('WebGL을 쓸 수 없어요 — SVG 대체 화면')).toBeVisible();
  await expect(page.locator('.lab-gl canvas')).toHaveCount(0);
  await expect(page.locator('.lab-gl .lab-fallback svg')).toBeVisible();
  expect(await page.evaluate(() => window.__glassLab.liveScenes())).toBe(0);
});

test('context loss falls back to SVG, restore rebuilds a working scene', async ({ page }) => {
  await open(page);
  expect(await painted(page)).toBeGreaterThan(5000);
  await page.getByRole('button', { name: '컨텍스트 잃기' }).click();
  await expect(page.getByText('WebGL 컨텍스트를 잃었어요 — SVG 대체 화면')).toBeVisible();
  await expect(page.locator('.lab-gl .lab-fallback svg')).toBeVisible();
  await page.getByRole('button', { name: '복구' }).click();
  await expect(page.locator('.lab-gl .lab-fallback')).toHaveCount(0);
  await expect(page.locator('.lab-gl canvas')).toHaveCount(1);
  expect(await page.evaluate(() => window.__glassLab.liveScenes())).toBe(1);
  expect(await painted(page)).toBeGreaterThan(5000);
});

test('updates do not leak GPU objects and leaving the 3D view releases the scene', async ({ page }) => {
  await open(page);
  const before = await page.evaluate(() => window.__glassLab.info()!);
  for (let i = 0; i < 8; i++) {
    await page.getByRole('radio', { name: i % 2 ? '상단 확대' : '전체 병' }).click();
    await page.getByRole('radio', { name: ['K1 슬림', 'K2 둥근 윗면', 'K3 눌려 끼워짐', 'K4 수공예'][i % 4]! }).first().click();
    await page.getByRole('radio', { name: ['G1 Clear Glass', 'G2 Soft Glass', 'G3 Refraction Glass'][i % 3]! }).click();
  }
  const after = await page.evaluate(() => window.__glassLab.info()!);
  expect(after.geometries).toBe(before.geometries);
  expect(after.textures).toBe(before.textures);
  expect(await page.evaluate(() => [window.__glassLab.liveScenes(), document.querySelectorAll('canvas').length])).toEqual([1, 1]);
  await page.getByLabel('WebGL 사용').uncheck();
  expect(await page.evaluate(() => [window.__glassLab.liveScenes(), document.querySelectorAll('canvas').length])).toEqual([0, 0]);
});

test('reduced motion skips the animation like V10', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await expect(page.getByLabel(/움직임 줄이기/)).toBeChecked();
  expect(await page.evaluate(() => window.__glassLab.play())).toEqual({ reducedMotion: true });
  await expect(page.getByText('시간 2700ms')).toBeVisible();
});

test('settled piles A/B/C and contact shading render, play the whole extraction and change the picture', async ({ page }) => {
  const errors: string[] = []; page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = () => page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>('.lab-gl canvas')!; window.__glassLab.seek(0); const x = document.createElement('canvas'); x.width = c.width; x.height = c.height; const g = x.getContext('2d')!; g.drawImage(c, 0, 0); return Array.from(g.getImageData(0, 0, x.width, x.height).data.filter((_, i) => i % 4 !== 3)); });
  const differs = (a: number[], b: number[]) => a.reduce((n, v, i) => n + (Math.abs(v - b[i]!) > 12 ? 1 : 0), 0) / a.length;
  await open(page, 'only=3d&notes=15&pile=v10&contact=none'); const v10 = await shot();
  for (const pile of ['scatter', 'nested', 'settle']) {
    await open(page, `only=3d&notes=15&pick=7&pile=${pile}&contact=none`); const flat = await shot();
    expect(differs(flat, v10), `${pile} differs from the V10 pile`).toBeGreaterThan(0.01);
    await open(page, `only=3d&notes=15&pick=7&pile=${pile}&contact=soft`); const soft = await shot();
    expect(differs(soft, flat), `${pile}: contact shading shows`).toBeGreaterThan(0.002);
    const total = await page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>('.lab-gl canvas')!; return c.width * c.height; });
    await page.evaluate(() => window.__glassLab.play());
    expect(await painted(page, 2700)).toBeLessThan(total * 0.002);
  }
  await open(page, 'only=3d&notes=15&pile=settle&contact=shadowmap'); await page.evaluate(() => window.__glassLab.play());
  expect(errors).toEqual([]);
});
