/**
 * Puts the sculpture on screen and keeps it there, whatever the GPU does.
 *   1. Canvas draws the first frame.  2. WebGL is prepared afterwards, behind it.  3. The same frame is drawn on the GPU and its
 *   pixels are checked (amount of ink and position).  4. Only then does the GPU canvas become visible and Canvas stop working.
 *   5. Any failure — no context, shader, link, atlas limit, blank frame, context loss — redraws the current frame on Canvas in
 *   the same task and shows it.  6. A restored context goes through steps 2–4 again.
 * Diary text, slot assignment and growth live in Sculpture, outside both renderers, so no failure here can reset them.
 */
import { PresentationClock, newStats } from '../snowflake/clock';
import type { Assignment, Glyph } from './assign';
import { paintAtmosphere } from './lighting';
import type { Frame } from './motion/frame';
import { Quality } from './quality';
import { Atlas } from './render/atlas';
import { CanvasRenderer } from './render/canvas';
import { CENTRE, type Camera, type Type } from './render/glyph';
import { WebGLRenderer } from './render/webgl';
import { Sculpture, type View } from './sculpture';

export type Status = { renderer: 'canvas' | 'webgl'; reason: string; glyphs: number; days: number; px: number; fps: number };
export type HostOptions = { type: Type; view: View; live: boolean; gpu: boolean; fps: 30 | 60; atmosphere: boolean; onStatus?: (s: Status) => void; /** lab: replaces the motion (ports of v0.9) */ compose?: (s: Sculpture, t: number, v: View) => Frame };
const CHECK_EVERY_S = 8;

export class ArtworkHost {
  readonly clock = new PresentationClock(newStats());
  sculpture: Sculpture | null = null;
  readonly frameMs: number[] = []; readonly workMs: number[] = [];
  quality: Quality;
  private air: HTMLCanvasElement; private flat: HTMLCanvasElement; private deep: HTMLCanvasElement;
  private canvas: CanvasRenderer; private gl: WebGLRenderer | null = null; private gpuReady = false; private gpuDead = false; private reason = 'canvas-first';
  private camera: Camera = CENTRE; private css = 0; private lastDraw = -1; private lastNow = 0; private nextCheck = 0; private timer = 0; private alive = true; private onScreen = true; private momentAt: number | null = null;
  private observers: { disconnect(): void }[] = []; private detach: () => void; private fontRun = 0;

  constructor(readonly root: HTMLElement, public options: HostOptions) {
    const layer = (name: string) => { const c = document.createElement('canvas'); c.dataset.layer = name; c.setAttribute('aria-hidden', 'true'); c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none'; root.appendChild(c); return c; };
    if (getComputedStyle(root).position === 'static') root.style.position = 'relative';
    this.air = layer('air'); this.flat = layer('canvas'); this.deep = layer('webgl'); this.deep.style.visibility = 'hidden';
    this.canvas = new CanvasRenderer(this.flat); this.quality = this.newQuality();
    this.deep.addEventListener('webglcontextlost', this.lost); this.deep.addEventListener('webglcontextrestored', this.restored);
    this.measure();
    const size = new ResizeObserver(() => { if (this.measure()) this.redraw(); }); size.observe(root);
    const seen = new IntersectionObserver(es => { this.onScreen = es[es.length - 1]!.isIntersecting; this.run(); }); seen.observe(root);
    this.observers = [size, seen]; this.detach = this.clock.attach();
    this.clock.subscribe(this.tick);
  }
  private newQuality() { return new Quality(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, this.options.fps); }
  private measure() {
    const css = this.root.clientWidth; if (!css) return false;
    const px = this.quality.pixels(css), changed = px !== this.flat.width || px !== this.flat.height || css !== this.css; this.css = css;
    if (changed) { this.canvas.resize(px); if (this.gl) this.gl.resize(px); }
    return changed;
  }

  /** New diary state. animate: newly placed glyphs arrive; unchanged ones keep their place and motion. */
  setContent(a: Assignment, animate = false) {
    this.sculpture = new Sculpture(a, this.sculpture, animate ? this.clock.t : undefined);
    this.ink(); this.paintAir();
    this.nextCheck = 0; this.redraw(); this.loadFont(); this.prepareGpu(); this.run();
  }
  setOptions(next: Partial<HostOptions>) {
    const before = this.options; this.options = { ...before, ...next };
    if (next.type && this.sculpture) { this.ink(); this.loadFont(); }
    if (next.fps && next.fps !== before.fps) { this.quality = this.newQuality(); this.measure(); }
    if (next.gpu === true && !before.gpu) { this.gpuDead = false; this.prepareGpu(); }
    if (next.gpu === false) this.toCanvas('canvas-chosen');
    this.paintAir(); this.redraw(); this.run();
  }
  /** One atlas for both renderers; rebuilt only for a glyph it does not hold, or when the web font has arrived. */
  private atlas: Atlas | null = null;
  private ink(fresh = false) {
    const s = this.sculpture!, keys = s.glyphs.map((g, i) => ({ glyph: g.glyph, heavy: !!s.heavy[i] }));
    if (fresh || !this.atlas?.covers(keys, this.options.type)) this.atlas = new Atlas(keys, this.options.type);
    this.canvas.setContent(s, this.atlas!); if (this.gl) this.attempt(() => this.gl!.setContent(s, this.atlas!));
  }
  private paintAir() { paintAtmosphere(this.air, this.sculpture?.stages ?? 0, this.options.atmosphere, this.options.view.palette); }
  setCamera(c: Camera) { const half = 360 / c.zoom; this.camera = { zoom: c.zoom, x: Math.min(720 - half, Math.max(half, c.x)), y: Math.min(720 - half, Math.max(half, c.y)) }; this.redraw(); }
  setRelief(v: number) { this.relief = v; if (this.gl) this.gl.relief = v; this.redraw(); }
  private relief = 0;
  /** 15일 완성 study. The caller decides that this save is the completing one; a remount never calls it. */
  playMoment() { this.momentAt = this.clock.t; this.run(); }
  /** still picture at an exact time (comparison, tests) */
  seek(t: number) { this.clock.pause(); this.clock.t = t; this.redraw(); }
  /** CSS position inside the root → source glyph */
  pick(cssX: number, cssY: number): Glyph | null { const k = 720 / (this.css * this.camera.zoom); return this.sculpture?.hit(this.camera.x + (cssX - this.css / 2) * k, this.camera.y + (cssY - this.css / 2) * k) ?? null; }

  paused = false;
  run() { const go = this.alive && this.options.live && !this.options.view.still && !this.paused && this.onScreen && !!this.sculpture?.n; if (go && document.visibilityState !== 'hidden') { this.lastDraw = -1; this.clock.play(); } else if (!go) this.clock.pause(); }
  private tick = (t: number) => {
    if (!this.clock.playing) return;
    const now = performance.now(), gap = now - this.lastNow, due = 1000 / this.quality.level.fps;
    if (this.lastDraw >= 0 && gap < due - 4) return;
    const first = this.lastDraw < 0; this.lastDraw = t; this.lastNow = now;
    this.draw(t);
    const work = performance.now() - now;
    if (first) return;
    this.frameMs.push(gap); this.workMs.push(work); if (this.frameMs.length > 4000) { this.frameMs.splice(0, 2000); this.workMs.splice(0, 2000); }
    if (this.quality.observe(gap, work, this.gpuReady)) { this.measure(); this.redraw(); }
  };
  private redraw() { if (this.alive && this.sculpture && this.css) this.draw(this.clock.t); }
  private compose(t: number) {
    const v = this.momentAt == null ? this.options.view : { ...this.options.view, moment: t - this.momentAt };
    return this.options.compose ? this.options.compose(this.sculpture!, t, v) : this.sculpture!.compose(t, v);
  }
  private draw(t: number) {
    const f = this.compose(t);
    if (this.gpuReady && this.gl) {
      const ok = this.attempt(() => {
        this.gl!.draw(f, this.camera);
        if (t >= this.nextCheck || t < this.nextCheck - CHECK_EVERY_S) { this.nextCheck = t + CHECK_EVERY_S; const r = this.gl!.verify(f, this.camera, false); if (!r.ok) throw new Error(r.reason); }
      });
      if (ok) return;
    }
    this.canvas.draw(f, this.camera);
  }
  /** GPU work that may fail. On failure Canvas is on screen before this returns. */
  private attempt(work: () => void) { try { work(); return true; } catch (e) { this.toCanvas(e instanceof Error ? e.message.split('\n')[0]!.slice(0, 120) : 'webgl-failed'); return false; } }
  private toCanvas(reason: string) {
    const was = this.gpuReady; this.gpuReady = false; this.gpuDead = true; this.reason = reason; window.clearTimeout(this.timer);
    if (this.gl && reason !== 'context-lost') { try { this.gl.dispose(); } catch { /* the context may already be gone */ } } this.gl = null;
    if (was && this.sculpture && this.css) this.canvas.draw(this.compose(this.clock.t), this.camera);
    this.flat.style.visibility = 'visible'; this.deep.style.visibility = 'hidden'; this.report();
  }
  private prepareGpu() {
    if (!this.options.gpu || this.gpuDead || this.gl || !this.sculpture?.n || !this.options.live) { this.report(); return; }
    window.clearTimeout(this.timer); this.report();
    this.timer = window.setTimeout(() => { // after the first Canvas frame has been painted
      if (!this.alive || !this.sculpture || !this.css) return;
      this.attempt(() => { this.gl = new WebGLRenderer(this.deep); this.gl.relief = this.relief; this.gl.resize(this.flat.width); this.gl.setContent(this.sculpture!, this.atlas!); this.handOver(); });
    }, 60);
  }
  private handOver() {
    if (!this.gl || !this.sculpture) return;
    const f = this.compose(this.clock.t); this.gl.draw(f, this.camera); const r = this.gl.verify(f, this.camera);
    if (!r.ok) throw new Error(r.reason);
    if (r.reason !== 'verified') { this.timer = window.setTimeout(() => { if (this.alive) this.attempt(() => this.handOver()); }, 250); return; } // still growing from nothing
    this.gpuReady = true; this.reason = 'verified'; this.nextCheck = this.clock.t + CHECK_EVERY_S;
    this.deep.style.visibility = 'visible'; this.flat.style.visibility = 'hidden'; this.report();
  }
  private lost = (e: Event) => { e.preventDefault(); this.toCanvas('context-lost'); };
  private restored = () => { if (this.alive && this.options.gpu) { this.gpuDead = false; this.gl = null; this.reason = 'context-restored'; this.prepareGpu(); } };
  private loadFont() {
    const { type } = this.options, text = [...new Set(this.sculpture?.glyphs.map(g => g.glyph))].join(''), run = ++this.fontRun; if (!text || !document.fonts) return;
    void Promise.all([type.regular, type.bold].map(w => document.fonts.load(`${w} 46px ${type.family}`, text))).then(faces => {
      if (!this.alive || run !== this.fontRun || !faces.flat().length) return;
      const key = faces.flat().length + text; if (key === this.fontKey) return; this.fontKey = key;
      this.ink(true); this.redraw();
    }).catch(() => { /* system font is already on screen */ });
  }
  private fontKey = '';
  private report() { this.options.onStatus?.(this.status()); }
  status(): Status { return { renderer: this.gpuReady ? 'webgl' : 'canvas', reason: this.reason, glyphs: this.sculpture?.n ?? 0, days: this.sculpture?.days ?? 0, px: this.flat.width, fps: this.quality.level.fps }; }
  gpuInfo() { return this.gl?.info() ?? null; }
  layers() { return { air: this.air, canvas: this.flat, webgl: this.deep }; }
  dispose() {
    this.alive = false; window.clearTimeout(this.timer); this.clock.pause(); this.detach(); for (const o of this.observers) o.disconnect();
    this.deep.removeEventListener('webglcontextlost', this.lost); this.deep.removeEventListener('webglcontextrestored', this.restored);
    try { this.gl?.dispose(); } catch { /* already lost */ } this.gl = null; this.canvas.dispose(); this.atlas = null; this.sculpture = null; this.root.replaceChildren();
  }
}
