import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
/* Real pixels: Canvas against WebGL, every way the GPU can fail, and the surfaces the app would mount. */
/* eslint-disable @typescript-eslint/no-explicit-any */
const ready = (page: Page) => page.waitForFunction(() => (window as any).__january?.hosts.a.sculpture);
const status = (page: Page) => page.evaluate(() => (window as any).__january.hosts.a.status());
const until = (page: Page, renderer: string, reason = '') => expect.poll(async () => { const s = await status(page); return `${s.renderer} ${s.reason}`; }, { timeout: 15000 }).toContain(`${renderer} ${reason}`);
/** What is visible on the stage, read from the layers a person sees. Redraws first: a WebGL buffer is only readable in the task that drew it. */
const seen = (page: Page) => page.evaluate(() => {
  const h = (window as any).__january.hosts.a, l = h.layers(); h.redraw();
  const s = h.status(), c: HTMLCanvasElement = s.renderer === 'webgl' ? l.webgl : l.canvas, k = document.createElement('canvas'); k.width = k.height = 360; const g = k.getContext('2d')!; g.drawImage(c, 0, 0, 360, 360);
  const d = g.getImageData(0, 0, 360, 360).data; let ink = 0; for (let i = 3; i < d.length; i += 4) ink += d[i]! / 255;
  return { ink: Math.round(ink), shown: getComputedStyle(c).visibility, other: getComputedStyle(c === l.webgl ? l.canvas : l.webgl).visibility };
});
const content = (page: Page) => page.evaluate(() => { const L = (window as any).__january, s = L.hosts.a.sculpture; return { keys: s.glyphs.map(L.glyphKey).join(','), days: s.days, stages: s.stages }; });
const gl = async (page: Page) => page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); const e = g?.getExtension('WEBGL_debug_renderer_info'); return g ? String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER)) : 'none'; });

test('Canvas and WebGL draw the same frame, and both match the browser\'s own text: position, size, rotation, colour and opacity', async ({ page }) => {
  const errors: string[] = []; page.on('console', m => { if (m.type() === 'error' && !m.text().includes('404')) errors.push(m.text()); }); page.on('pageerror', e => errors.push(e.message));
  await page.goto('/january-lab.html?t=15'); await ready(page); await until(page, 'webgl', 'verified'); console.log('GPU:', await gl(page));
  for (const [days, zoom, motion] of [[1, 100, 'M7'], [5, 100, 'M7'], [10, 100, 'M7'], [15, 100, 'M7'], [15, 300, 'M7'], [15, 100, 'M8'], [15, 100, 'M6']] as const) {
    const r = await page.evaluate(async ([days, zoom, motion]) => {
      const L = (window as any).__january, h = L.hosts.a; L.set('days', String(days)); L.set('zoom', String(zoom)); L.set('motion-a', motion); L.seek(15); await new Promise(f => setTimeout(f, 700)); h.redraw();
      const W = h.status().px, l = h.layers(), pixels = (c: HTMLCanvasElement) => { const k = document.createElement('canvas'); k.width = k.height = W; const g = k.getContext('2d', { willReadFrequently: true })!; g.fillStyle = '#1E1C27'; g.fillRect(0, 0, W, W); g.drawImage(c, 0, 0); return g.getImageData(0, 0, W, W).data; };
      const B = pixels(l.webgl), f = h.compose(15); l.canvas.width = l.canvas.height = W; h.canvas.draw(f, h.camera); const A = pixels(l.canvas);
      // reference: the same frame written with fillText
      const ref = document.createElement('canvas'); ref.width = ref.height = W; const q = ref.getContext('2d')!, type = h.options.type, cam = h.camera, z = (W / 720) * cam.zoom; q.textAlign = 'center'; q.textBaseline = 'middle';
      for (const i of f.order as Uint16Array) { if (f.alpha[i] < 0.012) continue; const s = (f.size[i] * z) / 46, c = Math.cos(f.rot[i]) * s, n = Math.sin(f.rot[i]) * s, sq = f.squash[i]; q.setTransform(c, n, -n * sq, c * sq, (f.x[i] - cam.x) * z + W / 2, (f.y[i] - cam.y) * z + W / 2); q.globalAlpha = f.alpha[i]; q.font = `${h.sculpture.heavy[i] ? type.bold : type.regular} 46px ${type.family}`; q.fillStyle = `rgb(${f.rgb[i * 3]},${f.rgb[i * 3 + 1]},${f.rgb[i * 3 + 2]})`; q.fillText(h.sculpture.glyphs[i].glyph, 0, 0); }
      const T = pixels(ref), against = (P: Uint8ClampedArray) => { let pt = 0, pp = 0, tt = 0, ep = 0, et = 0; for (let i = 0; i < T.length; i += 4) { const p = Math.max(0, P[i]! + P[i + 1]! + P[i + 2]! - 97), t = Math.max(0, T[i]! + T[i + 1]! + T[i + 2]! - 97); pt += p * t; pp += p * p; tt += t * t; ep += p; et += t; } return [+(pt / Math.sqrt(pp * tt)).toFixed(3), +(ep / et).toFixed(3)]; }, textCanvas = against(A), textGL = against(B);
      let inkA = 0, inkB = 0, eA = 0, eB = 0, sum = 0, big = 0, xy = 0, xx = 0, yy = 0; const la = new Float32Array(W * W), lb = new Float32Array(W * W); const rgbA = [0, 0, 0], rgbB = [0, 0, 0];
      for (let i = 0, n = 0; i < A.length; i += 4, n++) {
        const a = Math.max(0, A[i]! - 30 + A[i + 1]! - 28 + A[i + 2]! - 39), b = Math.max(0, B[i]! - 30 + B[i + 1]! - 28 + B[i + 2]! - 39), d = Math.max(Math.abs(A[i]! - B[i]!), Math.abs(A[i + 1]! - B[i + 1]!), Math.abs(A[i + 2]! - B[i + 2]!));
        if (a > 60) inkA++; if (b > 60) inkB++; eA += a; eB += b; sum += d; if (d > 48) big++; la[n] = a; lb[n] = b; xy += a * b; xx += a * a; yy += b * b;
        for (let c = 0; c < 3; c++) { if (a > 250) rgbA[c]! += A[i + c]! / 1000; if (a > 250) rgbB[c]! += B[i + c]! / 1000; }
      }
      // position: no offset of even one pixel fits better than none
      let best = [0, 0], top = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { let c = 0; for (let y = 2; y < W - 2; y++) for (let x = 2; x < W - 2; x++) c += la[y * W + x]! * lb[(y + dy) * W + x + dx]!; if (c > top) { top = c; best = [dx, dy]; } }
      const r = (x: number, p = 3) => +x.toFixed(p);
      return { renderer: h.status().renderer, W, ink: r(inkB / inkA), energy: r(eB / eA), meanDiff: r(sum / (W * W)), over48: r((100 * big) / Math.max(1, inkA), 1), bestOffset: best, correlation: r(xy / Math.sqrt(xx * yy)), textCanvas, textGL, colour: rgbA.map((v, c) => r(rgbB[c]! / v)) };
    }, [days, zoom, motion] as const);
    console.log(motion, 'day', days, 'zoom', zoom, JSON.stringify(r));
    expect(r.renderer).toBe('webgl'); expect(Math.abs(r.ink - 1)).toBeLessThan(0.12); expect(Math.abs(r.energy - 1)).toBeLessThan(0.1); expect(r.bestOffset).toEqual([0, 0]); expect(r.correlation).toBeGreaterThan(0.97); for (const [like, ink] of [r.textCanvas, r.textGL]) { expect(like).toBeGreaterThan(0.93); expect(Math.abs(ink! - 1)).toBeLessThan(0.12); } for (const c of r.colour) expect(Math.abs(c - 1)).toBeLessThan(0.12);
  }
  expect(errors).toEqual([]);
});

test('nothing at 0 days: no glyph, no light, no outline', async ({ page }) => {
  await page.goto('/january-lab.html?days=0&t=5'); await ready(page); await page.waitForTimeout(500);
  expect(await page.evaluate(() => { const l = (window as any).__january.hosts.a.layers(); let n = 0; for (const c of Object.values(l) as HTMLCanvasElement[]) { if (c.style.visibility === 'hidden') continue; const k = document.createElement('canvas'); k.width = k.height = 200; const g = k.getContext('2d')!; g.drawImage(c, 0, 0, 200, 200); n += g.getImageData(0, 0, 200, 200).data.reduce((a, v) => a + v, 0); } return n; })).toBe(0);
});

// Each failure is injected before the page's own code runs.
const FAIL: [string, string, () => void][] = [
  ['context creation fails', 'webgl-unavailable', () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, k: string, ...a: any[]) { return k.startsWith('webgl') ? null : (g as any).call(this, k, ...a); } as any; }],
  ['shader does not compile', 'shader-compile', () => { for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) { const s = C.prototype.shaderSource; C.prototype.shaderSource = function (x: WebGLShader, t: string) { s.call(this, x, t + '\nbroken!'); }; } }],
  ['program does not link', 'program-link', () => { for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) { const s = C.prototype.shaderSource; C.prototype.shaderSource = function (x: WebGLShader, t: string) { s.call(this, x, t.replace('varying vec2 vUV; varying vec4 vInk;', 'varying vec4 vUV; varying vec4 vInk;').replace('vUV = cell.yz + (corner * 0.5 + 0.5) * cellUV;', 'vUV = vec4(0.0);')); }; } }],
  ['atlas is larger than the GPU allows', 'atlas-too-large', () => { for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) { const p = C.prototype.getParameter; C.prototype.getParameter = function (k: number) { return k === 0x0d33 ? 128 : p.call(this, k); }; } }],
  ['GPU returns an empty picture', 'blank-frame', () => { WebGL2RenderingContext.prototype.drawArraysInstanced = () => {}; }],
  ['GPU draws upside down', 'misplaced-frame', () => { const u = WebGL2RenderingContext.prototype.uniform4f; WebGL2RenderingContext.prototype.uniform4f = function (l, a, b, c, d) { u.call(this, l, a, b, c, -d); }; }],
  ['GPU draws mirrored', 'misplaced-frame', () => { const u = WebGL2RenderingContext.prototype.uniform4f; WebGL2RenderingContext.prototype.uniform4f = function (l, a, b, c, d) { u.call(this, l, a, b, -c, d); }; }],
  ['texture upload throws', 'boom', () => { WebGL2RenderingContext.prototype.texImage2D = (() => { throw new Error('boom'); }) as any; }],
];
for (const [name, reason, inject] of FAIL) test(`stays on Canvas when ${name}`, async ({ page }) => {
  const crashes: string[] = []; page.on('pageerror', e => crashes.push(e.message));
  await page.addInitScript(inject); await page.goto('/january-lab.html'); await ready(page); await until(page, 'canvas', reason);
  const a = await seen(page); expect(a.ink).toBeGreaterThan(1500); expect(a).toMatchObject({ shown: 'visible', other: 'hidden' });
  const t = await page.evaluate(() => (window as any).__january.hosts.a.clock.t); await page.waitForTimeout(500); expect(await page.evaluate(() => (window as any).__january.hosts.a.clock.t)).toBeGreaterThan(t); // motion goes on
  expect((await content(page)).stages).toBe(15); expect(crashes).toEqual([]);
});

test('WebGL 1 with instancing is used when WebGL 2 is missing', async ({ page }) => {
  await page.addInitScript(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, k: string, ...a: any[]) { return k === 'webgl2' ? null : (g as any).call(this, k, ...a); } as any; });
  await page.goto('/january-lab.html'); await ready(page); await until(page, 'webgl', 'verified'); expect((await page.evaluate(() => (window as any).__january.hosts.a.gpuInfo())).version).toBe(1); expect((await seen(page)).ink).toBeGreaterThan(1500);
});

test('losing the GPU mid-motion shows Canvas at once, keeps the diary state, and comes back', async ({ page }) => {
  await page.goto('/january-lab.html'); await ready(page); await until(page, 'webgl', 'verified'); await page.waitForTimeout(1500);
  const before = await content(page), ink = (await seen(page)).ink;
  for (let round = 0; round < 3; round++) {
    const gap = await page.evaluate(() => new Promise<{ ms: number; frames: number; ink: number }>(done => {
      const h = (window as any).__january.hosts.a, c = h.layers().webgl as HTMLCanvasElement, g = c.getContext('webgl2')!; document.getElementById('lose')!.click();
      let t = 0, n = 0; const look = () => { if (g.isContextLost() && !t) t = performance.now(); if (h.status().renderer === 'webgl') { if (t) n++; requestAnimationFrame(look); return; }
        const f = h.layers().canvas as HTMLCanvasElement, k = document.createElement('canvas'); k.width = k.height = 100; const q = k.getContext('2d')!; q.drawImage(f, 0, 0, 100, 100); done({ ms: t ? performance.now() - t : 0, frames: n, ink: q.getImageData(0, 0, 100, 100).data.reduce((a, v) => a + v, 0) }); }; look();
    }));
    console.log('context loss → Canvas', gap.ms.toFixed(1), 'ms,', gap.frames, 'screen frames'); expect(gap.ink, 'Canvas already has the picture when it is shown').toBeGreaterThan(0); expect(gap.frames).toBeLessThan(12);
    expect(await status(page)).toMatchObject({ renderer: 'canvas', reason: 'context-lost' }); expect(await content(page)).toEqual(before); const c = await seen(page); expect(c.ink / ink).toBeGreaterThan(0.85); expect(c.shown).toBe('visible');
    await page.waitForTimeout(250); await page.click('#restore'); await until(page, 'webgl', 'verified'); expect(await content(page)).toEqual(before); expect((await seen(page)).ink / ink).toBeGreaterThan(0.85);
  }
});

test('a picture that goes blank later is noticed and replaced by Canvas', async ({ page }) => {
  await page.goto('/january-lab.html'); await ready(page); await until(page, 'webgl', 'verified');
  await page.evaluate(() => { WebGL2RenderingContext.prototype.drawArraysInstanced = () => {}; }); await until(page, 'canvas', 'blank-frame'); expect((await seen(page)).ink).toBeGreaterThan(1500);
});

test('editing and deleting while on either renderer updates glyph and source together', async ({ page }) => {
  await page.goto('/january-lab.html?days=5&t=10'); await ready(page); await until(page, 'webgl', 'verified');
  await page.fill('#body', '고쳐쓴하루'); await page.click('#edit');
  const r = await page.evaluate(() => { const L = (window as any).__january, s = L.hosts.a.sculpture, e = L.entries().find((x: any) => x.body === '고쳐쓴하루'); return { own: s.glyphs.filter((g: any) => g.entryId === e.id).every((g: any) => e.body.substr(g.offset, g.glyph.length) === g.glyph), n: s.glyphs.filter((g: any) => g.entryId === e.id).length }; });
  expect(r.own).toBe(true); expect(r.n).toBeGreaterThan(0); await page.click('#del'); expect((await content(page)).stages).toBe(4);
});

test('touching a glyph opens the diary it came from', async ({ page }) => {
  await page.goto('/january-lab.html?t=15'); await ready(page); await until(page, 'webgl', 'verified');
  for (const zoom of ['100', '250']) {
    await page.evaluate(z => (window as any).__january.set('zoom', z), zoom);
    const p = await page.evaluate(() => { const h = (window as any).__january.hosts.a, f = h.sculpture.frame, cam = h.camera, css = h.css, r = h.root.getBoundingClientRect(); let best = -1; for (let i = 0; i < f.n; i++) { const X = ((f.x[i] - cam.x) * cam.zoom) / 720 + 0.5, Y = ((f.y[i] - cam.y) * cam.zoom) / 720 + 0.5; if (X < 0.2 || X > 0.8 || Y < 0.2 || Y > 0.8 || f.alpha[i] < 0.9) continue; if (best < 0 || f.z[i] > f.z[best]) best = i; } return { x: r.left + (((f.x[best] - cam.x) * cam.zoom) / 720 + 0.5) * css, y: r.top + (((f.y[best] - cam.y) * cam.zoom) / 720 + 0.5) * css, glyph: h.sculpture.glyphs[best].glyph }; });
    await page.mouse.click(p.x, p.y); expect(await page.textContent('#source mark')).toBe(p.glyph);
  }
});

test('reduced motion shows one still, complete picture', async ({ page }) => {
  await page.goto('/january-lab.html?still=1'); await ready(page); const shot = () => page.evaluate(() => { const L = (window as any).__january.hosts.a; return { playing: L.clock.playing, x: Array.from(L.sculpture.frame.x as Float32Array).join() }; });
  const a = await shot(); await page.waitForTimeout(1200); const b = await shot(); expect(a.playing).toBe(false); expect(b.x).toBe(a.x); expect((await seen(page)).ink).toBeGreaterThan(1500);
});

test('off screen and hidden it stops; leaving the screen frees everything', async ({ page }) => {
  await page.goto('/january-lab.html'); await ready(page); await until(page, 'webgl', 'verified');
  await page.evaluate(() => { document.getElementById('stage-a')!.style.marginTop = '4000px'; }); await expect.poll(() => page.evaluate(() => (window as any).__january.hosts.a.clock.playing)).toBe(false);
  await page.evaluate(() => { document.getElementById('stage-a')!.style.marginTop = ''; }); await expect.poll(() => page.evaluate(() => (window as any).__january.hosts.a.clock.playing)).toBe(true);
  // 24 mounts: the browser allows ~16 live contexts, so a leak would show as a lost or missing context
  const r = await page.evaluate(async () => {
    const L = (window as any).__january, a = L.assign(L.entries().slice(0, 15)), box = document.createElement('div'); box.style.cssText = 'width:200px;height:200px'; document.body.prepend(box); const got: string[] = [];
    for (let i = 0; i < 24; i++) { const h = new L.ArtworkHost(box, L.sheepOptions('home', false)); h.setContent(a); const until = performance.now() + 4000; while (h.status().reason !== 'verified' && performance.now() < until) await new Promise(f => setTimeout(f, 30)); got.push(h.status().reason); h.dispose(); if (i % 3 === 2) { const e = new L.ArtworkHost(box, L.sheepOptions('home', false)); e.setContent(a); e.dispose(); } }
    return { got: [...new Set(got)], left: box.childElementCount };
  });
  expect(r).toEqual({ got: ['verified'], left: 0 });
});

test('15일 완성: the saved screen replays day 0 → 15, then the completion study, without a long frame once it moves', async ({ page }) => {
  test.setTimeout(60000);
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/january-lab.html?t=0'); await ready(page);
  const r = await page.evaluate(async () => {
    const L = (window as any).__january, box = document.createElement('div'); box.style.width = '360px'; document.body.prepend(box);
    const es = L.entries().slice(0, 15), log: [string, number][] = [], t0 = performance.now(), gaps: [number, number][] = [];
    let last = t0, run = true; const tick = (now: number) => { gaps.push([now - t0, now - last]); last = now; if (run) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    const root = L.createRoot(box); root.render(L.createElement(L.SheepArtwork, { entries: es, reducedMotion: false, label: '', variant: 'saved', playback: { kind: 'complete', eventId: es[14].id }, onPlaybackState: (s: string) => log.push([s, Math.round(performance.now() - t0)]) }));
    while (!log.some(([s]) => s === 'settled') && performance.now() - t0 < 30000) await new Promise(f => setTimeout(f, 100));
    run = false; root.unmount(); box.remove();
    // the still before-picture holds while the month's glyph atlas is drawn (mount); the motion starts at 'replaying'
    const from = log.find(([s]) => s === 'replaying')?.[1] ?? 0, gap = (g: [number, number][]) => Math.round(Math.max(0, ...g.map(x => x[1])));
    return { log, worst: gap(gaps.filter(([at]) => at > from)), mount: gap(gaps.filter(([at]) => at <= from)), frames: gaps.length };
  });
  console.log(JSON.stringify(r));
  expect(r.log.map(x => x[0])).toEqual(['preparing', 'replaying', 'settled']);
  expect(r.log[2]![1]).toBeGreaterThan(9500); // ~0.8 s rewind + 15 days + writing-in + 6 s study
  expect(r.worst).toBeLessThan(120); expect(errors).toEqual([]);
});

test('works at every place ArtworkSlot would put it', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/january-lab.html?surfaces=1&t=0'); await ready(page);
  const at = (v: string) => page.locator(`[data-surface=${v}]`);
  for (const v of ['home', 'saved', 'detail', 'preview', 'tile']) { await at(v).scrollIntoViewIfNeeded(); await expect(at(v).locator('canvas').first()).toBeAttached(); }
  await expect.poll(() => at('saved').getAttribute('data-phase'), { timeout: 15000 }).toBe('settled');
  // 300 px is also a new canvas's default width: every picture layer must still be square
  expect(await page.locator('[data-surface] canvas').evaluateAll(cs => (cs as HTMLCanvasElement[]).filter(c => c.style.visibility !== 'hidden' && (c.width !== c.height || Math.abs(c.clientWidth - c.clientHeight) > 1)).length)).toBe(0);
  expect(await at('tile').locator('[data-sheep]').getAttribute('data-sheep')).toBe('still');
  expect(await at('tile').locator('[data-layer=webgl]').evaluate((c: HTMLCanvasElement) => c.style.visibility)).toBe('hidden');
  // the same save never plays twice, and the onboarding form reports prepared → complete
  const r = await page.evaluate(async () => {
    const L = (window as any).__january, box = document.createElement('div'); box.style.width = '300px'; document.body.prepend(box); const log: string[] = [], wait = (ms: number) => new Promise(f => setTimeout(f, ms)), es = L.entries().slice(0, 3);
    const show = (p: any) => { const root = L.createRoot(box); root.render(L.createElement(L.SheepArtwork, { entries: es, reducedMotion: false, label: '', ...p })); return root; };
    for (let i = 0; i < 2; i++) { const root = show({ variant: 'saved', playback: { kind: 'growth', eventId: es[2].id }, onPlaybackState: (s: string) => log.push(`${i}:${s}`) }); for (let k = 0; k < 100 && !log.includes(`${i}:settled`); k++) await wait(100); await wait(200); root.unmount(); }
    const grow: string[] = [], G = (active: boolean) => ({ variant: 'preview', previewGrowth: { active, onPrepared: () => grow.push('prepared'), onComplete: () => grow.push('complete') } }), root = L.createRoot(box), el = (a: boolean) => L.createElement(L.SheepArtwork, { entries: L.entries().slice(0, 15), reducedMotion: false, label: '', ...G(a) });
    root.render(el(false)); await wait(300); root.render(el(true)); for (let k = 0; k < 100 && !grow.includes('complete'); k++) await wait(100); root.unmount(); box.remove(); return { log, grow };
  });
  expect(r.log).toEqual(['0:preparing', '0:replaying', '0:settled', '1:settled']); expect(r.grow[0]).toBe('prepared'); expect(r.grow.filter(x => x === 'complete')).toHaveLength(1); expect(errors).toEqual([]);
});

test('app registry: January is the sheep, December keeps the snowflake, both behind the artwork build flag', () => {
  const registry = readFileSync('src/graphics/artworkRegistry.ts', 'utf8');
  expect(registry).toMatch(/'2026-12\/snowflake-v1': \{[^}]*kind: 'snowflake'[^}]*release: 'ready',\s*renderer: SnowflakeRenderer/);
  expect(registry).toMatch(/'2027-01\/sheep-v1': \{[^}]*kind: 'sheep'[^}]*release: 'ready',\s*renderer: SheepRenderer/);
  expect(registry).toMatch(/SheepRenderer: ArtworkRenderer \| null = SNOWFLAKE_ARTWORK/);
  expect(readFileSync('vite.config.ts', 'utf8')).toMatch(/sheep\\\/SheepArtwork\$\/, replacement: '\/src\/graphics\/sheep\/disabled.ts'/);
  // the engine reads only what ArtworkSlot hands it: no store, backend or analytics import
  const files = execFileSync('git', ['ls-files', 'src/graphics/sheep'], { encoding: 'utf8' }).split('\n').filter(f => /\.tsx?$/.test(f));
  const engine = files.filter(f => /from '\.\.\/(\.\.\/)?(data\/(store|backend|realBackend)|analytics)/.test(readFileSync(f, 'utf8')));
  expect(files.length).toBeGreaterThan(10); expect(engine).toEqual([]);
});
