/**
 * One February month at time t. The host (sheep/host.ts) and both renderers see only the frame, exactly as in January.
 *   물망초   stems sway in a slow wind, each flower turns on its own stalk, petals open pink and turn blue
 *   달토끼   the crescent fills letter by letter, the rabbit's pestle rises and falls by about four units
 */
import type { Assignment, Glyph } from '../sheep/assign';
import { glyphKey } from '../sheep/assign';
import type { Figure } from '../sheep/host';
import { createFrame, type Frame } from '../sheep/motion/frame';
import type { View } from '../sheep/sculpture';
import { BUD, CLOUD, CORE, EYE, FUR, GOAL, LEAF, MOON, MOONLIGHT, NEVER, PETAL, RABBIT, SKY, STEM, type Art, type Rgb } from './art';
import { MINI, PER_DAY, hash } from './assign';

const TAU = Math.PI * 2, WHITE: Rgb = [255, 255, 255];
const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x), mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (x: number) => { x = clamp(x); return x * x * (3 - 2 * x); };
/** seconds: motion eases in so the first frame is the still picture · a line of letters is fully written */
export const RAMP_S = 2.4, WRITTEN_S = 1.9, MOMENT_S = 5.2, BLOOM_S = 2.2;
/** colour of the opening flower per day: how pink it still is, how much of its white throat is still folded in */
const BLUSH = [0.8, 0.52, 0.26, 0.08, 0], FOLDED = [1, 0.75, 0.15, 0, 0];
const between = (a: readonly number[], u: number) => { const j = Math.min(a.length - 2, Math.floor(u)); return mix(a[j]!, a[j + 1]!, u - j); };
const wind = (t: number, x: number, y: number) => Math.sin(0.62 * t - x * 0.006 + y * 0.002) + 0.45 * Math.sin(1.13 * t - x * 0.011 + 1.7);

export class FebruaryFigure implements Figure {
  readonly n: number; readonly glyphs: readonly Glyph[]; readonly days: number; readonly stages: number;
  readonly heavy: Uint8Array; readonly frame: Frame;
  /** growth seconds (they run faster in the 0 → 15 replay): when each letter and each day began */
  private born: Float64Array; private opened: Float64Array; private grown = 0; private last = NaN;
  private keys: Map<string, number>;
  private live: { x: number; y: number; r: number; ct: number; st: number; ca: number; sa: number; spin: number; cs: number; ss: number; on: boolean; cup: number; size: number; there: number; from: number[]; to: number[]; k: number }[] = [];
  private c = new Float32Array(3);
  /** slot → its row in the opening flower's `way` */
  private opening = new Map<number, number>();

  constructor(readonly art: Art, a: Assignment, prev?: Figure | null, now?: number) {
    const old = prev instanceof FebruaryFigure && prev.art === art ? prev : null, n = (this.n = a.glyphs.length), base = art.data.kind.length;
    this.glyphs = a.glyphs; this.days = a.days; this.stages = a.stages;
    if (old) { this.grown = old.grown; this.last = old.last; }
    const born = now == null ? -Infinity : this.grown;
    this.keys = new Map(a.glyphs.map((g, i) => [glyphKey(g), i]));
    this.born = Float64Array.from(a.glyphs, g => { const i = old?.keys.get(glyphKey(g)); return i == null ? born : old!.born[i]!; });
    this.opened = Float64Array.from({ length: a.days + 1 }, (_, d) => (old && d <= old.days ? old.opened[d]! : born));
    this.heavy = Uint8Array.from(a.glyphs, g => (g.slot < base ? art.data.bold[g.slot]! : g.slot >= base + GOAL * PER_DAY ? 1 : 0));
    this.frame = createFrame(n); for (let i = 0; i < n; i++) this.frame.order[i] = i;
    if (art.id === 'forget-me-not') art.data.bloom.slots.forEach((s, i) => this.opening.set(s, i));
  }

  private age(day: number) { return day <= this.days ? this.grown - this.opened[day]! : -1; }
  /** How far the big flower has opened: 0 = the bud of its first day … 4 = fully open. Every day adds one slow, overlapping step. */
  private openness(still: boolean) {
    if (this.art.id !== 'forget-me-not') return 0;
    const B = this.art.data.bloom, first = this.art.data.flowers[B.flower]!.stage; let sum = 0;
    for (let d = 1; d < B.r.length; d++) if (first + d <= this.days) sum += still ? 1 : smooth(this.age(first + d) / BLOOM_S);
    return sum;
  }
  /**
   * A flower lies on top of what was there: it hides only what its petals reach at this moment, and shades what is next to them.
   * Nothing behind it fades by itself, so an earlier flower stays whole until it is really covered. Returns what is left to see.
   */
  private under(own: number, stem: boolean, x: number, y: number, size: number) {
    let left = 1;
    for (let j = own + 1; j < this.live.length; j++) {
      const q = this.live[j]!; if (!q.on || q.there <= 0) continue;
      const r = q.r * q.size, dx = x - q.x, dy = y - q.y, far = r * 1.25 + size; if (dx * dx + dy * dy > far * far) continue;
      const near = dx * q.ca + dy * q.sa, across = -dx * q.sa + dy * q.ca; let along = near / q.ct;
      for (let n = 0; n < 2; n++) along = (near - ((q.cup * (along * along + across * across)) / q.r) * q.st) / q.ct;
      const u = along * q.ca - across * q.sa, w = along * q.sa + across * q.ca, turn = ((Math.atan2(w, u) - q.spin) / TAU + 2) % 1 * q.from.length, a = turn | 0, b = (a + 1) % q.from.length, f = turn - a;
      let reach = mix(mix(q.from[a]!, q.from[b]!, f), mix(q.to[a % q.to.length]!, q.to[b % q.to.length]!, f), q.k);
      if (stem && q.k === 0 && q.from === q.to) reach = Math.max(reach, 1.02); // no stem shows between two petals
      const d = Math.hypot(u, w) - reach * r;
      left *= 1 - q.there * (1 - smooth((d - (stem ? 0.45 * size + 1.5 : 0.08 * size)) / (0.36 * size)));
      const shadow = q.there * 0.5 * (1 - smooth(d / (r * 0.2))); if (shadow > 0) for (let n = 0; n < 3; n++) this.c[n] = this.c[n]! * (1 - shadow);
    }
    return left;
  }
  private ink(r: Rgb) { this.c[0] = r[0]; this.c[1] = r[1]; this.c[2] = r[2]; }
  private toward(r: Rgb, k: number) { const c = this.c; for (let i = 0; i < 3; i++) c[i] = c[i]! + (r[i]! - c[i]!) * k; }
  private ramp(a: Rgb, b: Rgb, d: Rgb, l: number) { const c = this.c, k = l < 0.5 ? l * 2 : l * 2 - 1, p = l < 0.5 ? a : b, q = l < 0.5 ? b : d; for (let i = 0; i < 3; i++) c[i] = p[i]! + (q[i]! - p[i]!) * k; }

  compose(t: number, v: View): Frame {
    const still = v.still, f = this.frame, { art } = this, D = art.data, base = D.kind.length, W = art.id === 'forget-me-not' ? art.data : null, M = art.id === 'moon-rabbit' ? art.data : null;
    this.grown = Number.isNaN(this.last) ? 0 : this.grown + Math.max(0, t - this.last) * (v.tempo ?? 1); this.last = t;
    if (still) t = 0;
    const amp = still ? 0 : smooth(t / RAMP_S), [ox, oy] = D.optical as [number, number], c = this.c, sky = SKY;
    const e = still || v.moment == null || v.moment < 0 || v.moment > MOMENT_S ? -1 : v.moment, front = e < 0 ? 0 : (e % 2.6) / 2.6, gain = e < 0 ? 0 : e < 2.6 ? 0.55 : 0.3;
    const B = W?.bloom, stepped = this.openness(still), R = B ? between(B.r, stepped) : 0, turned = B ? between(B.tilt, stepped) : 0, blush = between(BLUSH, stepped), folded = between(FOLDED, stepped);
    if (W) W.flowers.forEach((F, i) => {
      const h = clamp((706 - F.y) / 600), w0 = amp * wind(t, F.x, F.y), w = amp * wind(t + 0.35, F.x, F.y);
      const tilt = (i === B!.flower ? turned : F.tilt) + 0.1 * w + 0.03 * amp * Math.sin(0.9 * t + i), face = F.face + 0.1 * amp * Math.sin(0.37 * t + i * 1.7), spin = 0.035 * amp * Math.sin(0.5 * t + i * 2.1), o = Math.min(1, Math.max(0, this.age(F.stage)) / 1.5);
      this.live[i] = { x: F.x + w0 * 11 * h * h, y: F.y + Math.abs(w0) * 1.6 * h, r: i === B!.flower ? R : F.r, ct: Math.cos(tilt), st: Math.sin(tilt), ca: Math.cos(face), sa: Math.sin(face), spin, cs: Math.cos(spin), ss: Math.sin(spin), on: F.stage <= this.days && o > 0,
        ...(() => { const big = i === B!.flower, j = big ? Math.min(F.reach.length - 2, Math.floor(stepped)) : 0, open = still ? 1 : mix(0.3, 1, 1 - (1 - clamp(this.age(F.stage) / 1.5)) ** 3);
          return { cup: 0.16 + (1 - open) * 0.7, size: open, there: still ? 1 : smooth((this.age(F.stage) - 0.3) / 0.7), from: F.reach[j]!, to: F.reach[big ? j + 1 : 0]!, k: big ? stepped - j : 0 }; })() };
    });
    const pound = still || !M ? 0 : (() => { const p = (t * 0.36) % 1; return 4 * amp * (p < 0.62 ? smooth(p / 0.62) : p < 0.72 ? 1 : 1 - smooth((p - 0.72) / 0.12)); })();
    for (let i = 0; i < this.n; i++) {
      const s = this.glyphs[i]!.slot, A = still ? NEVER : this.grown - this.born[i]!;
      let x: number, y: number, rot: number, size: number, alpha: number, squash = 1, wr: number;
      if (s >= base) { // drifting letters
        const k = s - base, drift = k < GOAL * PER_DAY, id = drift ? 9000 + k : 0;
        wr = smooth(A / 0.9);
        if (drift) {
          const speed = 10 + 8 * hash(id, 1); x = ((hash(id, 2) * 820 + t * speed) % 820) - 50; y = 70 + hash(id, 3) * 520 + 18 * Math.sin(0.5 * t * amp + hash(id, 4) * 9);
          rot = 0.8 * Math.sin(t * 0.4 + id); size = 7 + 2 * hash(id, 5); alpha = 0.55 * smooth((x + 40) / 90) * smooth((760 - x) / 90); this.ink(W ? (hash(id, 6) < 0.3 ? sky.young : sky.edge) : hash(id, 6) < 0.3 ? MOONLIGHT.young : MOONLIGHT.edge);
          if (M) alpha *= smooth((Math.hypot(x - M.moon.x, y - M.moon.y) / M.moon.R - 1.02) / 0.12);
          else for (const q of this.live) if (q.on) alpha *= smooth((Math.hypot(x - q.x, y - q.y) / q.r - 0.95) / 0.25);
        } else {
          const q = k - GOAL * PER_DAY, m = Math.floor(q / MINI), j = q % MINI, T = t * amp, at = D.floats[m % D.floats.length]!;
          x = at[0]! - ox + 7 * Math.sin(T * 0.5 + m); y = at[1]! - oy + 8 * Math.sin(T * 0.37 + m * 2); rot = 0; alpha = 0.95; size = j < 5 ? 9 : 7;
          if (j < 5) { const w = T * 0.22 + m + (j * TAU) / 5; x += 11 * Math.cos(w); y += 11 * Math.sin(w) * (0.86 + 0.14 * Math.sin(T * 0.6 + m)); }
          this.ink(j < 5 ? (W ? sky.edge : MOONLIGHT.edge) : W ? sky.eye : MOONLIGHT.mid);
        }
      } else {
        const kind = D.kind[s]!, stage = D.stage[s]!, place = D.t[s]!, cover = D.cover[s]!;
        x = D.x[s]!; y = D.y[s]!; rot = D.rot[s]!; size = D.size[s]!; alpha = D.alpha[s]!;
        const flower = W ? W.flower[s]! : -1;
        wr = smooth((A - (flower < 0 ? place * (kind === MOON ? 1.1 : 0.9) : 0.15 + 0.5 * place * (W!.rim[s] ? 0.6 : 1))) / 0.7);
        if (wr > 0 && cover <= this.days) alpha *= still ? 0 : 1 - smooth(this.age(cover) / 0.8);
        if (wr <= 0 || alpha < 0.01) { this.hide(i, D.x[s]!, D.y[s]!); continue; }
        if (flower >= 0) {
          const q = this.live[flower]!, F = W!.flowers[flower]!, o = still ? 1 : 1 - (1 - clamp(this.age(stage) / 1.5)) ** 3, open = mix(0.3, 1, o), pe = W!.petal[s]!;
          const way = flower === B!.flower ? B!.way[this.opening.get(s)!]! : null;
          if (way) { // a letter glides from its place in yesterday's flower to its place in today's
            const first = stage - F.stage, from = Math.max(first, Math.min(B!.r.length - 2, Math.floor(stepped))), k = clamp(stepped - from), a = from * 4, b = Math.min(B!.r.length - 1, from + 1) * 4;
            const early = stepped < first ? q.r / B!.r[first]! : 1; // today's letters open together with the petals they join
            x = mix(way[a]!, way[b]!, k) * early; y = mix(way[a + 1]!, way[b + 1]!, k) * early; size = mix(way[a + 3]!, way[b + 3]!, k);
            const turn = way[b + 2]! - way[a + 2]!; rot = way[a + 2]! + Math.atan2(Math.sin(turn), Math.cos(turn)) * k;
          }
          const lx = x, ly = y, u = (lx * q.cs - ly * q.ss) * open, w = (lx * q.ss + ly * q.cs) * open, cup = 0.16 + (pe < 0 ? 0 : 0.05 * amp * Math.sin(1.25 * t + pe * 1.9 + flower * 2.3)) + (1 - open) * 0.7;
          // the flower's plane tilted away from the viewer: along the facing it is shortened, and it is a shallow cup
          const along = u * q.ca + w * q.sa, across = -u * q.sa + w * q.ca, lift = (cup * (u * u + w * w)) / q.r, near = along * q.ct + lift * q.st;
          x = q.x + near * q.ca - across * q.sa; y = q.y + near * q.sa + across * q.ca;
          const R = rot + q.spin, ux = Math.cos(R), uy = Math.sin(R), k = 1 - q.ct, p = (ux * q.ca + uy * q.sa) * k, ax = ux - p * q.ca, ay = uy - p * q.sa, l2 = ax * ax + ay * ay;
          size *= mix(0.6, 1, open) * Math.sqrt(l2); rot = Math.atan2(ay, ax); squash = q.ct / l2; // same area as the tilted letter, no slant
          const rho = Math.hypot(lx, ly) / q.r;
          if (kind === EYE) { this.ink(sky.eye); this.toward(sky.core, clamp(0.25 + ((u * 0.62 + w * 0.78) / F.r) * 1.6) * 0.5); }
          else if (kind === CORE) this.ink(sky.core);
          else if (kind === PETAL) {
            const nx = W!.nx[s]!, ny = W!.ny[s]!, Nx = nx * q.cs - ny * q.ss + q.st * q.ca * 0.7, Ny = nx * q.ss + ny * q.cs + q.st * q.sa * 0.7;
            const light = clamp(0.52 - 0.4 * (Nx * 0.6 + Ny * 0.8) + 0.1 * W!.grain[s]!), dark = W!.under[s]!, body = Math.max(way ? folded : 0, smooth((rho - 0.27) / 0.17));
            this.ramp(sky.deep, sky.mid, sky.edge, light); if (W!.rim[s]) this.toward(sky.rim, 0.45); this.toward(sky.deep, dark);
            for (let j = 0; j < 3; j++) c[j] = mix(sky.throat[j]!, c[j]!, body);
            this.toward(sky.young, still ? 0 : (1 - smooth((A - 1.1) / 2.6)) * 0.8 * body);
            if (way) this.toward(sky.young, blush * body);
            const k2 = (1 + 0.09 * amp * Math.sin(1.1 * t - rho * 5 + pe * 1.3 + flower)) * (0.84 + (0.16 * flower) / (W!.flowers.length - 1)) * (1 - 0.18 * dark);
            for (let j = 0; j < 3; j++) c[j] = Math.min(255, c[j]! * k2);
            if (!W!.rim[s]) alpha *= mix(0.86, 1, light);
          }
        } else if (kind === MOON) {
          const mu = M!.mu[s]!, h = (y - M!.moon.y) / M!.moon.R, edge = Math.sqrt(mu * mu * (1 - h * h) + h * h);
          this.ramp(MOONLIGHT.deep, MOONLIGHT.mid, MOONLIGHT.edge, clamp(0.72 - 0.18 * (mu * -0.5 + h * 0.6) + 0.16 * M!.grain[s]! - 0.38 * smooth((edge - 0.62) / 0.38) + 0.05 * amp * Math.sin(0.5 * t + mu * 4)));
        } else if (kind === RABBIT) { if (M!.pestle[s]) y -= pound; this.ramp(FUR[0], FUR[1], FUR[2], clamp(M!.light[s]!)); }
        else if (kind === CLOUD) { const q = M!.band[s]!; x += 9 * amp * Math.sin(0.16 * t + q * 2); y += 2 * amp * Math.sin(0.3 * t + x * 0.01 + q); this.ink(MOONLIGHT.cloud); }
        else {
          const F = W!, path = F.path[s]!;
          if (path >= 0 && amp > 0) { // a stem's own sentence travels slowly along it
            const pts = F.paths[path]!, L = pts.length / 2 - 1, u = (place + t * 0.012 * amp) % 1, p = u * L, j = Math.min(L - 1, p | 0), q = p - j, x0 = pts[j * 2]!, y0 = pts[j * 2 + 1]!, x1 = pts[j * 2 + 2]!, y1 = pts[j * 2 + 3]!;
            x = mix(x, mix(x0, x1, q), amp); y = mix(y, mix(y0, y1, q), amp); if (amp === 1) rot = Math.atan2(y1 - y0, x1 - x0) + (F.flip[s] ? Math.PI : 0);
            alpha *= mix(1, smooth(u / 0.08) * smooth((1 - u) / 0.08), amp);
          }
          if (kind === BUD) {
            const lx = D.x[s]!, ly = D.y[s]!, bx = F.bx[s]!, by = F.by[s]!, b = still ? 1 : mix(0.4, 1, 1 - (1 - clamp(this.age(stage) / 1.5)) ** 3), light = clamp(0.5 - ((lx - bx) * 0.6 + (ly - by) * 0.8) / 34), layer = F.layer[s]!;
            x = bx + (x - bx) * b; y = by + (y - by) * b;
            if (layer === 2) { this.ink(sky.leaf); this.toward(sky.vein, 0.25 + 0.6 * light); }
            else { this.ink(sky.bud); this.toward(sky.mid, clamp(F.open[s]! * (layer ? 0.35 : 1) * (0.4 + 0.6 * place))); if (layer) this.toward(WHITE, 0.28 * light); else this.toward(sky.deep, 0.12 + 0.25 * (1 - light)); }
          } else if (kind === LEAF) {
            const vein = F.role[s] === 2, lit = F.lit[s];
            if (vein) this.ink(sky.vein); else { this.ink(sky.leaf); this.toward(sky.vein, (lit ? 0.48 : 0.06) + 0.22 * (0.5 + 0.5 * Math.sin(D.x[s]! * 0.02 + D.y[s]! * 0.013 - t * 0.8 * amp))); }
            if (F.role[s] === 3 && !lit) alpha *= 0.8;
          } else if (kind === STEM) { this.ink(sky.stem); if (F.role[s] !== 1) this.toward(F.lit[s] ? sky.vein : sky.leaf, 0.8); this.toward(sky.leaf, clamp((D.y[s]! - 430) / 520)); }
          const h = clamp((706 - y) / 600), g = amp * wind(t, x, y); x += g * 11 * h * h; y += Math.abs(g) * 1.6 * h;
          if (kind === LEAF) y += amp * 2.2 * Math.sin(0.8 * t + stage) * clamp(Math.abs(x - 460) / 200);
        }
      }
      if (W && s < base) { alpha *= this.under(W.flower[s]!, D.kind[s] === STEM, x, y, size); if (alpha < 0.01) { this.hide(i, x, y); continue; } }
      if (!still && A < 2.2) this.toward(WHITE, 0.5 * wr * (1 - smooth(A / 2.2)));
      if (gain) { // the 15th day: a wave of light climbs the stems, or spreads over the moon
        const d = M ? (Math.hypot(x - M.moon.x, y - M.moon.y) - front * 420) / 60 : (706 - y - front * 760) / 70;
        if (d > -3 && d < 3) this.toward(WHITE, gain * Math.exp(-d * d));
      }
      f.x[i] = x + ox; f.y[i] = y + oy; f.rot[i] = rot; f.size[i] = size; f.squash[i] = squash; f.alpha[i] = clamp(alpha * wr);
      const j = i * 3; f.rgb[j] = c[0]!; f.rgb[j + 1] = c[1]!; f.rgb[j + 2] = c[2]!;
    }
    return f;
  }
  private hide(i: number, x: number, y: number) { const f = this.frame; f.x[i] = x; f.y[i] = y; f.size[i] = 1; f.rot[i] = 0; f.squash[i] = 1; f.alpha[i] = 0; }

  hit(x: number, y: number): Glyph | null {
    let best = -1, d = Infinity; const f = this.frame;
    for (let i = 0; i < this.n; i++) { if (f.alpha[i]! < 0.14) continue; const r = Math.hypot(f.x[i]! - x, f.y[i]! - y); if (r < d && r < Math.max(12, f.size[i]! * 1.3)) { d = r; best = i; } }
    return best < 0 ? null : this.glyphs[best]!;
  }
  visible() { let c = 0; for (let i = 0; i < this.n; i++) if (this.frame.alpha[i]! > 0.05) c++; return c; }
}
