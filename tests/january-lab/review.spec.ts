import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus, totalmem } from 'node:os';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';
/* @review: performance over 60 s per case and the review captures. `npm run review:january-lab`. Emulated phones are a desktop GPU with a slowed CPU, never a device result. */
/* eslint-disable @typescript-eslint/no-explicit-any */
const OUT = 'artifacts/january-lab', SECONDS = Number(process.env.SECONDS ?? 60), STUDY = 'design-system/labs/dajeongrok/january-code-art';
mkdirSync(`${OUT}/captures`, { recursive: true });
const stat = (v: number[]) => { const s = [...v].sort((a, b) => a - b), q = (p: number) => +(s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0).toFixed(1); return { n: s.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1) }; };
const rows: any[] = [];
const CASES = [
  ['desktop M7 WebGL 30fps', 'a=M7', 1280, 1, 1], ['desktop M8 WebGL 30fps', 'a=M8', 1280, 1, 1], ['desktop M9 WebGL 30fps', 'a=M9', 1280, 1, 1], ['desktop M7 WebGL 60fps', 'a=M7&fps60', 1280, 1, 1],
  ['desktop M7 Canvas only 30fps', 'a=M7&gpu=0', 1280, 1, 1], ['emulated phone 340px DPR3 CPU÷2 M7 WebGL', 'a=M7&phone=1', 390, 3, 2], ['emulated phone 340px DPR3 CPU÷2 M7 Canvas only', 'a=M7&phone=1&gpu=0', 390, 3, 2], ['emulated phone 340px DPR3 CPU÷4 M7 WebGL', 'a=M7&phone=1', 390, 3, 4], ['emulated phone 340px DPR3 CPU÷6 M7 WebGL', 'a=M7&phone=1', 390, 3, 6], ['emulated phone 340px DPR3 CPU÷4 M7 Canvas only', 'a=M7&phone=1&gpu=0', 390, 3, 4],
] as const;
for (const [name, q, width, dpr, slow] of CASES) test(`@review performance ${name}`, async ({ browser }) => {
  test.setTimeout((SECONDS + 60) * 1000);
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: dpr, isMobile: width < 500, hasTouch: width < 500 }), page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
  await page.goto(`/january-lab.html?${q}`); await page.waitForFunction(() => (window as any).__january?.hosts.a.sculpture); await page.waitForTimeout(1500);
  if (q.includes('fps60')) await page.evaluate(() => (window as any).__january.set('fps60', true));
  if (slow > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
  await page.waitForTimeout(2500); await cdp.send('HeapProfiler.collectGarbage'); const heap = () => page.evaluate(() => (performance as any).memory.usedJSHeapSize / 1048576); const h0 = await heap();
  await page.evaluate(() => { const h = (window as any).__january.hosts.a; h.frameMs.length = h.workMs.length = 0; }); await page.waitForTimeout(SECONDS * 1000);
  const r = await page.evaluate(() => { const h = (window as any).__january.hosts.a, g = document.createElement('canvas').getContext('webgl2'), e = g?.getExtension('WEBGL_debug_renderer_info'); return { frame: [...h.frameMs], work: [...h.workMs], status: h.status(), gpu: g ? String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER)) : 'none' }; });
  await cdp.send('HeapProfiler.collectGarbage'); const h1 = await heap();
  const late = r.frame.filter(x => x > 1.5 * (1000 / r.status.fps)).length;
  rows.push({ name, seconds: SECONDS, frame: stat(r.frame), work: stat(r.work), fps: +(1000 / (r.frame.reduce((a, b) => a + b, 0) / r.frame.length)).toFixed(1), latePct: +((100 * late) / r.frame.length).toFixed(2), px: r.status.px, renderer: r.status.renderer, targetFps: r.status.fps, heapMB: [+h0.toFixed(1), +h1.toFixed(1)], gpu: r.gpu });
  console.log(JSON.stringify(rows[rows.length - 1])); expect(r.frame.length).toBeGreaterThan(SECONDS * 5); await ctx.close();
});
for (const [file, style] of [['living-v9', 'all'], ['living-v9.1', 'weave']] as const) test(`@review performance original ${file}`, async ({ page }) => {
  test.setTimeout(400000); await page.goto(pathToFileURL(`${STUDY}/${file}.html`).href); await page.waitForTimeout(2500);
  const r = await page.evaluate(([style, s]) => (0, eval)(`new Promise(done=>{ $('day').value=15; $('day').oninput({target:$('day')}); $('motionStyle').value='${style}'; $('motionStyle').dispatchEvent(new Event('change')); const own=draw, work=[], gaps=[]; let last=0; draw=function(t){const a=performance.now(); own(t); const b=performance.now(); work.push(b-a); if(last)gaps.push(a-last); last=a; if(a-from>${Number(s) * 1000}){draw=own; done({work,gaps});}}; const from=performance.now(); })`), [style, 20] as const) as { work: number[]; gaps: number[] };
  rows.push({ name: `original ${file} (${style})`, seconds: 20, frame: stat(r.gaps), work: stat(r.work), fps: +(1000 / (r.gaps.reduce((a, b) => a + b, 0) / r.gaps.length)).toFixed(1) }); console.log(JSON.stringify(rows[rows.length - 1]));
});
test('@review cost of one frame by motion', async ({ page }) => {
  await page.goto('/january-lab.html?t=0'); await page.waitForFunction(() => (window as any).__january?.hosts.a.sculpture);
  const r = await page.evaluate(() => { const L = (window as any).__january, out: any = {}; for (const id of ['M4', 'M6', 'M7', 'M8', 'M9']) { const old = id < 'M7', sc = new L.Sculpture(L.assign(L.entries().slice(0, 15), { punctuation: old })), v = { params: old ? { ...L.PRESETS.M7 } : L.PRESETS[id], palette: 'C5', light: 1, still: false, moment: null }, f = old ? L.legacyCompose(id) : (s: any, t: number) => s.compose(t, v); f(sc, 3, v); const N = id === 'M4' ? 40 : 600, a = performance.now(); for (let k = 0; k < N; k++) f(sc, 3 + k / 30, v); out[id] = +((performance.now() - a) / N).toFixed(2); } return out; });
  rows.push({ name: 'motion + light + sort, ms per frame (main thread)', ...r }); console.log(JSON.stringify(r));
});
test('@review captures', async ({ browser }) => {
  test.setTimeout(400000);
  const shot = async (name: string, q: string, w: number, h: number, dpr: number, sel?: string) => { const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr }), p = await ctx.newPage(); await p.goto(`/january-lab.html?${q}`); await p.waitForFunction(() => (window as any).__january?.hosts.a.sculpture); await p.waitForTimeout(1600); await (sel ? p.locator(sel) : p).screenshot({ path: `${OUT}/captures/${name}.png` }); await ctx.close(); };
  await shot('lab-pc', 'a=M7&b=M6&cmp=1&t=15', 1440, 1000, 1); await shot('lab-mobile', 'phone=1&t=15', 390, 1200, 2);
  for (const m of ['M4', 'M5', 'M6', 'M7', 'M8', 'M9']) await shot(`motion-${m}`, `a=${m}&pa=${m === 'M6' ? 'C4' : m < 'M7' ? 'C1' : 'C5'}&t=15`, 1280, 1000, 1.5, '#stage-a');
  for (const c of ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7']) await shot(`palette-${c}`, `a=M7&pa=${c}&t=15`, 1280, 1000, 1.5, '#stage-a');
  for (const d of [0, 1, 5, 10, 15, 31]) await shot(`day-${d}`, `days=${d}&t=15&phone=1`, 1280, 1000, 2, '#stage-a');
  await shot('renderer-webgl', 't=15', 1280, 1000, 1.5, '#stage-a'); await shot('renderer-canvas', 't=15&gpu=0', 1280, 1000, 1.5, '#stage-a'); await shot('still', 'still=1', 1280, 1000, 1.5, '#stage-a'); await shot('surfaces', 'surfaces=1&t=15', 1440, 1000, 1, '#surfaces');
});
test.afterAll(() => { if (rows.length) writeFileSync(`${OUT}/performance-${Date.now()}.json`, JSON.stringify({ at: new Date().toISOString(), cpu: cpus()[0]!.model, memoryGB: Math.round(totalmem() / 2 ** 30), software: !!process.env.SOFTWARE_GPU, rows }, null, 1)); });
