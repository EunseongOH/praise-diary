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
import { slotAt } from './geometry';
/** What the host and the renderers need from a month's picture. January's is Sculpture; other months bring their own (engine). */
export interface Figure {
  readonly n: number; readonly glyphs: readonly Glyph[]; readonly days: number; readonly stages: number; readonly heavy: Uint8Array; readonly frame: Frame;
  compose(t: number, v: View): Frame; hit(x: number, y: number): Glyph | null; visible(): number;
}
/** Another month's picture in the same host. glow: how much light the letters spread behind themselves (instead of January's sky). */
export type Engine = { figure(a: Assignment, prev: Figure | null, now?: number): Figure; glow: number };

export type Status = { renderer: 'canvas' | 'webgl'; reason: string; glyphs: number; days: number; px: number; fps: number };
export type HostOptions = { type: Type; view: View; live: boolean; gpu: boolean; fps: 30 | 60; atmosphere: boolean; onStatus?: (s: Status) => void; /** lab: replaces the motion (ports of v0.9) */ compose?: (s: Sculpture, t: number, v: View) => Frame; /** omitted = January */ engine?: Engine };
const CHECK_EVERY_S = 8, GLOW_PX = 180, GLOW_EVERY_MS = 100;

export class ArtworkHost {
  readonly clock = new PresentationClock(newStats());
  sculpture: Figure | null = null;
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
    const css = this.root.clientWidth; if (!css) { this.css = 0; return false; } // hidden (display:none): draw nothing until it has a size again
    const px = this.quality.pixels(css), changed = px !== this.flat.width || px !== this.flat.height || css !== this.css; this.css = css;
    if (changed) { this.canvas.resize(px); if (this.gl) this.gl.resize(px); }
    return changed;
  }

  /**
   * New diary state. animate: newly placed glyphs arrive; unchanged ones keep their place and motion.
   * ahead: the state this one will soon become (the saved screen's after-picture): its glyphs join the atlas now, built once.
   */
  setContent(a: Assignment, animate = false, ahead?: Assignment) {
    this.sculpture = this.figure(a, this.sculpture, animate ? this.clock.t : undefined);
    this.ink(false, ahead ? this.keysOf(ahead) : []); this.paintAir();
    this.nextCheck = 0; this.redraw(); this.loadFont(); this.prepareGpu(); this.run();
  }
  private figure(a: Assignment, prev: Figure | null, now?: number): Figure { const e = this.options.engine; return e ? e.figure(a, prev, now) : new Sculpture(a, prev as Sculpture | null, now, this.tempo); }
  private keysOf(a: Assignment) {
    if (!this.options.engine) return a.glyphs.map(g => ({ glyph: g.glyph, heavy: slotAt(g.slot).layer === 2 }));
    const f = this.figure(a, null); return f.glyphs.map((g, i) => ({ glyph: g.glyph, heavy: !!f.heavy[i] }));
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
  /** true when every face the atlas needed was already loaded when it was drawn (else the font's arrival redraws it) */
  private atlasFonts = false;
  private ink(fresh = false, extra: readonly { glyph: string; heavy: boolean }[] = []) {
    const s = this.sculpture!, keys = [...s.glyphs.map((g, i) => ({ glyph: g.glyph, heavy: !!s.heavy[i] })), ...extra], type = this.options.type;
    if (fresh || !this.atlas?.covers(keys, type)) {
      this.atlas = new Atlas(keys, type);
      const text = [...new Set(keys.map(k => k.glyph))].join('');
      this.atlasFonts = !!document.fonts && [type.regular, type.bold].every(w => document.fonts.check(`${w} 46px ${type.family}`, text));
    }
    this.canvas.setContent(s, this.atlas!); if (this.gl) this.attempt(() => this.gl!.setContent(s, this.atlas!));
  }
  /**
   * Draw the atlas for a coming state now — the finished month before a 0 → 15 replay — so stepping through the days never
   * rebuilds or re-uploads it (each rebuild is 20–60 ms, a visible stall at five days a second).
   */
  warm(a: Assignment) { if (this.sculpture) this.ink(false, this.keysOf(a)); }
  /** The letters' own light, blurred by scaling the picture down and up. Ten times a second is enough for something this soft. */
  private glowAt = -Infinity; private soft: HTMLCanvasElement | null = null;
  private paintGlow(from: HTMLCanvasElement, force: boolean) {
    const power = this.options.engine && this.options.atmosphere ? this.options.engine.glow : 0, now = performance.now();
    if (!power || !from.width || (!force && now - this.glowAt < GLOW_EVERY_MS)) return;
    this.glowAt = now; const air = this.air; if (air.width !== GLOW_PX) air.width = air.height = GLOW_PX;
    const g = air.getContext('2d'), small = (this.soft ??= document.createElement('canvas')); if (small.width !== GLOW_PX / 3) small.width = small.height = GLOW_PX / 3;
    const q = small.getContext('2d'); if (!g || !q) return;
    g.globalAlpha = 1; g.globalCompositeOperation = 'copy'; g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, GLOW_PX, GLOW_PX);
    q.globalCompositeOperation = 'copy'; q.imageSmoothingQuality = 'high'; q.drawImage(air, 0, 0, small.width, small.width);
    // near light over far light: near · 0.6 on top of far · 0.55, as in the study
    g.globalCompositeOperation = 'destination-in'; g.fillStyle = `rgba(0,0,0,${power * 0.6})`; g.fillRect(0, 0, GLOW_PX, GLOW_PX);
    g.globalCompositeOperation = 'destination-over'; g.globalAlpha = power * 0.55; g.drawImage(small, 0, 0, GLOW_PX, GLOW_PX);
  }
  private paintAir() { if (this.options.engine) return; paintAtmosphere(this.air, this.sculpture?.stages ?? 0, this.options.atmosphere, this.options.view.palette); }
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
  private redraw() { if (this.alive && this.sculpture && this.css) this.draw(this.clock.t, true); }
  private compose(t: number) {
    const v = this.momentAt == null && this.tempo === 1 ? this.options.view : { ...this.options.view, moment: this.momentAt == null ? null : t - this.momentAt, tempo: this.tempo };
    const f = this.options.compose ? this.options.compose(this.sculpture as Sculpture, t, v) : this.sculpture!.compose(t, v);
    const fade = this.fade; if (fade) { const k = fade.from + (fade.to - fade.from) * Math.min(1, Math.max(0, (performance.now() - fade.at) / fade.ms)); if (k < 1) for (let i = 0; i < f.n; i++) f.alpha[i]! *= k; }
    return f;
  }
  /** writing speed of new glyphs (1 = a day's own pace) */
  tempo = 1;
  private fade: { from: number; to: number; at: number; ms: number } | null = null;
  /** Fade the whole picture to `to` (0…1) over ms; fadeTo(1, 0) clears it. Used by the replay's rewind. */
  fadeTo(to: number, ms: number) { const now = this.fade ? this.fade.from + (this.fade.to - this.fade.from) * Math.min(1, (performance.now() - this.fade.at) / this.fade.ms) : 1; this.fade = to === 1 && !ms ? null : { from: now, to, at: performance.now(), ms: Math.max(1, ms) }; this.run(); }
  private draw(t: number, force = false) {
    const f = this.compose(t);
    if (this.gpuReady && this.gl) {
      const ok = this.attempt(() => {
        this.gl!.draw(f, this.camera);
        if (t >= this.nextCheck || t < this.nextCheck - CHECK_EVERY_S) { this.nextCheck = t + CHECK_EVERY_S; const r = this.gl!.verify(f, this.camera, false); if (!r.ok) throw new Error(r.reason); }
      });
      if (ok) { this.paintGlow(this.deep, force); return; }
    }
    this.canvas.draw(f, this.camera); this.paintGlow(this.flat, force);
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
      if (this.atlasFonts) return; // the atlas already has the real faces: a new day must not redraw it
      this.ink(true); this.redraw();
    }).catch(() => { /* system font is already on screen */ });
  }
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
