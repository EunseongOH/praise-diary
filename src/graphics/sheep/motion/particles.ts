/**
 * Inner particles: small glyphs drifting through the space inside the fleece. A fixed-step simulation (so a given time always
 * gives the same picture) with: a divergence-free flow (curl of a moving stream function), damping, a free roaming radius with
 * a soft pull home beyond it, separation between neighbours, and the silhouette distance field as the only wall. There is no
 * closed track, so there is no loop seam, and the wall redirects velocity instead of resetting the position.
 */
import { CELL, DRAWN, GRID, TAU, clamp, fields, hash, sample, smooth, type Slot } from '../geometry';
import type { MotionParams } from './frame';

export const STEP = 1 / 30;
const MODES = Array.from({ length: 6 }, (_, i) => { const a = i * 1.07 + 0.35, k = [0.016, 0.021, 0.028, 0.037, 0.05, 0.066][i]!; return { kx: Math.cos(a) * k, ky: Math.sin(a) * k, w: [0.21, -0.27, 0.33, -0.24, 0.39, -0.31][i]!, a: [1, 0.95, 0.8, 0.65, 0.5, 0.35][i]! / k, p: hash(i, 51) * TAU }; });
/** fastest a particle may swim, units per second (about four times the average of the liveliest motion) */ const TOP = 48;
const SEPARATE = 15, CELLS = Math.ceil(720 / SEPARATE);

/** Distance to the nearest structural glyph at rest: lines only (`bands` false), or lines and the bands winding around them. */
const rails = new Map<boolean, Float32Array>();
export function railField(bands = false) {
  let r = rails.get(bands);
  if (r) return r;
  r = new Float32Array(GRID * GRID).fill(26); rails.set(bands, r);
  for (const s of DRAWN) if ((s.layer === 2 || (bands && s.side)) && !s.particle && s.kind !== 'sun') {
    const X = s.x / CELL, Y = s.y / CELL, R = 13;
    for (let y = Math.max(0, Math.floor(Y - R)); y <= Math.min(GRID - 1, Y + R); y++) for (let x = Math.max(0, Math.floor(X - R)); x <= Math.min(GRID - 1, X + R); x++) {
      const d = Math.hypot(x + 0.5 - X, y + 0.5 - Y) * CELL; if (d < r[y * GRID + x]!) r[y * GRID + x] = d;
    }
  }
  return r;
}

export class Particles {
  readonly n: number;
  x: Float32Array; y: Float32Array; px: Float32Array; py: Float32Array;
  /** openness, eased over ~0.6 s: a glyph passing quickly under a fibre dims smoothly instead of blinking */ open: Float32Array; popen: Float32Array;
  private vx: Float32Array; private vy: Float32Array;
  /** the current where each particle is; it changes slowly, so a quarter of them are refreshed per step (NaN = never yet) */ private cx: Float32Array; private cy: Float32Array;
  private head = new Int16Array(CELLS * CELLS); private next: Int16Array;
  private traits: { speed: number; seed: number; roam: number; margin: number; field: Float32Array; rest: number }[];
  steps = 0;
  /** `spread` (0…1): early in the month only part of the body is open, so particles stay nearer their own place. */
  constructor(readonly slots: readonly Slot[], readonly spread: number, prev?: Particles | null) {
    const n = (this.n = slots.length), F = fields();
    const f = () => new Float32Array(n);
    this.x = f(); this.y = f(); this.px = f(); this.py = f(); this.open = f(); this.popen = f(); this.vx = f(); this.vy = f(); this.cx = f().fill(NaN); this.cy = f(); this.next = new Int16Array(n);
    this.traits = slots.map(s => { const field = F[s.kind]; return { speed: 0.25 + hash(s.id, 61) * 1.55, seed: hash(s.id, 62) * 400, roam: 0.65 + hash(s.id, 63) * 0.75, margin: s.size * 0.62 + 1, field, rest: sample(field, s.x, s.y) }; });
    // Adding a diary must not reset the ones already swimming.
    const old = new Map(prev?.slots.map((s, i) => [s.i, i])); this.steps = prev?.steps ?? 0;
    slots.forEach((s, i) => { const o = old.get(s.i); this.x[i] = this.px[i] = s.x; this.y[i] = this.py[i] = s.y; this.open[i] = this.popen[i] = openness(s.x, s.y, s.size); if (o != null) { this.open[i] = prev!.open[o]!; this.popen[i] = prev!.popen[o]!; this.x[i] = prev!.x[o]!; this.y[i] = prev!.y[o]!; this.px[i] = prev!.px[o]!; this.py[i] = prev!.py[o]!; this.vx[i] = prev!.vx[o]!; this.vy[i] = prev!.vy[o]!; this.cx[i] = prev!.cx[o]!; this.cy[i] = prev!.cy[o]!; } });
  }
  reset() { this.slots.forEach((s, i) => { this.x[i] = this.px[i] = s.x; this.y[i] = this.py[i] = s.y; this.open[i] = this.popen[i] = openness(s.x, s.y, s.size); }); this.vx.fill(0); this.vy.fill(0); this.cx.fill(NaN); this.steps = 0; }
  /** Bring the simulation to time t (going back restarts it). Returns the blend between the last two steps. */
  seek(t: number, p: MotionParams) {
    const want = Math.floor(t / STEP) + 1;
    if (want < this.steps) this.reset();
    while (this.steps < want) { this.steps++; this.step(this.steps * STEP, p); }
    return t / STEP - (want - 1);
  }
  private step(t: number, p: MotionParams) {
    const { n, x, y, vx, vy, head, next, slots } = this, amount = p.particles;
    this.px.set(x); this.py.set(y); this.popen.set(this.open); head.fill(-1);
    for (let i = 0; i < n; i++) { const c = (y[i]! / SEPARATE | 0) * CELLS + (x[i]! / SEPARATE | 0); next[i] = head[c]!; head[c] = i; }
    const start = smooth(t / 3), damp = Math.exp(-1.5 * STEP);
    for (let i = 0; i < n; i++) {
      const s = slots[i]!, c = this.traits[i]!, X = x[i]!, Y = y[i]!;
      let fx = this.cx[i]!, fy = this.cy[i]!;
      if (((i + this.steps) & 3) === 0 || fx !== fx) { fx = fy = 0; for (let m = 0; m < MODES.length; m++) { // shared current + a personal offset that grows with the finer modes
        const q = MODES[m]!, own = m < 2 ? 0.12 : 1, g = q.a * Math.cos(q.kx * (X + c.seed * own) + q.ky * (Y - c.seed * own) + q.w * t + q.p);
        fx += g * q.ky; fy -= g * q.kx;
      } this.cx[i] = fx; this.cy[i] = fy; }
      const speed = p.flowSpeed * amount * c.speed * 0.95;
      let ax = fx * speed, ay = fy * speed;
      // free inside the roaming radius, then a pull that grows slowly: no turning point, no snap
      const hx = X - s.x, hy = Y - s.y, home = Math.sqrt(hx * hx + hy * hy), free = p.roam * c.roam * this.spread * Math.max(0.15, Math.min(1.5, amount));
      if (home > free) { const k = (home - free) * 0.5 / home; ax -= hx * k; ay -= hy * k; }
      const gx = X / SEPARATE | 0, gy = Y / SEPARATE | 0;
      for (let a = gy - 1; a <= gy + 1; a++) for (let b = gx - 1; b <= gx + 1; b++) {
        if (a < 0 || b < 0 || a >= CELLS || b >= CELLS) continue;
        for (let j = head[a * CELLS + b]!; j >= 0; j = next[j]!) {
          if (j === i) continue;
          const dx = X - this.px[j]!, dy = Y - this.py[j]!, d = Math.sqrt(dx * dx + dy * dy), reach = (s.size + slots[j]!.size) * 0.78;
          if (d < reach && d > 0.01) { const f = 110 * (1 - d / reach) / d; ax += dx * f; ay += dy * f; }
        }
      }
      // lines and bands push gently: particles stream through the gaps between curls instead of sliding under the letters
      const R = railField(true), rail = sample(R, X, Y), clear = s.size * 0.55 + 6;
      if (rail < clear) { const rx = sample(R, X + 2, Y) - sample(R, X - 2, Y), ry = sample(R, X, Y + 2) - sample(R, X, Y - 2), g = Math.sqrt(rx * rx + ry * ry) || 1, k = 60 * (1 - rail / clear); ax += (rx / g) * k; ay += (ry / g) * k; }
      let wx = (vx[i]! + ax * 1.5 * STEP) * damp, wy = (vy[i]! + ay * 1.5 * STEP) * damp;
      const fast = Math.sqrt(wx * wx + wy * wy); if (fast > TOP) { wx *= TOP / fast; wy *= TOP / fast; } // squeezed between two curls: never a visible hop
      let nx = X + wx * STEP * start, ny = Y + wy * STEP * start;
      const margin = Math.min(c.margin, c.rest), dist = sample(c.field, nx, ny);
      if (dist < margin + 7) {
        let gxn = sample(c.field, nx + 3, ny) - sample(c.field, nx - 3, ny), gyn = sample(c.field, nx, ny + 3) - sample(c.field, nx, ny - 3); const g = Math.sqrt(gxn * gxn + gyn * gyn) || 1; gxn /= g; gyn /= g;
        const into = wx * gxn + wy * gyn; // slide along the wall: remove only the part that points out
        if (into < 0) { const k = smooth((margin + 7 - dist) / 7); wx -= gxn * into * k; wy -= gyn * into * k; }
        if (dist < margin) { const push = Math.min(margin - dist, 0.8); nx += gxn * push; ny += gyn * push; }
      }
      vx[i] = wx; vy[i] = wy; x[i] = nx; y[i] = ny; this.open[i]! += (openness(nx, ny, s.size) - this.open[i]!) * 0.06;
    }
  }
}
/** 0 directly under a line … 1 in open space (bands are kept off by the push above) */
export const openness = (x: number, y: number, size: number) => smooth((sample(railField(), x, y) - size * 0.55) / 9);
export const clampSpread = (stages: number) => clamp(0.3 + stages * 0.07);
