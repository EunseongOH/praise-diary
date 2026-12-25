/**
 * One diary month as a sculpture: which glyph sits in which slot, when it was born, and how it looks at time t.
 * Built when the diary changes; `compose` only rewrites the frame. It knows nothing about Canvas or WebGL.
 */
import { AIR_BASE as SLOT_COUNT, AIR_PER, EYE_SLOT, STAGES, SUN_X, SUN_Y, WORLD, clamp, hash, mix, orbitOf, smooth, slotAt, type Slot } from './geometry';
import type { AirStyle } from './draft';
import { glyphKey, type Assignment, type Glyph } from './assign';
import { createFrame, sortFrame, type Beat, type Frame, type MotionParams } from './motion/frame';
import { fibreAt, fleece, pose } from './motion/structure';
import { ribbonAt, type Band } from './motion/ribbon';
import { Particles, clampSpread } from './motion/particles';
import { sky, solarAt } from './motion/solar';
import { Sunrise, opening } from './motion/sunrise';
import type { Pose } from './motion/structure';
import { lightFrame, materialOf, paletteTable, type PaletteId } from './lighting';

export const RAMP_S = 2.4, BIRTH_S = 1.15;
export type View = { params: MotionParams; palette: PaletteId; light: number; still: boolean; /** seconds since the completion moment began, or null */ moment: number | null; /** how fast new glyphs are written in (2.5 in the 0 → 15 replay) */ tempo?: number; /** how days 16+ fly (default orbit) */ air?: AirStyle };
/** 15일 완성 study: two light waves leave the sun and the rings make an extra quarter turn. Every added term is back to rest at the end. */
export const MOMENT_S = 6;
const momentSpin = (e: number) => Math.PI / 2 * smooth(e / MOMENT_S);

export class Sculpture {
  readonly n: number;
  readonly slots: Slot[];
  readonly glyphs: readonly Glyph[];
  readonly days: number;
  readonly stages: number;
  /** 1 = bold cut (structural lines) */ readonly heavy: Uint8Array;
  readonly sun: Uint8Array;
  /** seconds on the presentation clock when the glyph appeared; −∞ = it was already there */ readonly born: Float64Array;
  readonly frame: Frame;
  readonly particles: Particles;
  /** height of the sun (days 10–15) */ readonly sunrise: Sunrise;
  private material: Uint8Array;
  /** when each day opened (−∞ = already there) */ private openedAt: Float64Array;
  private particleAt: Int16Array;
  /** index of the eye glyph, −1 before day 7 */ private eye: number;
  /** phase and speed of each particle's slow rise and fall */ private bob: Float32Array;
  private keys: Map<string, number>;
  private o = pose();
  private band: Band = { front: 0, squash: 1, cross: 0 };

  /** `prev` keeps unchanged glyphs exactly where they are; `now` is the birth time of new ones (omit to show them at once). */
  constructor(a: Assignment, prev?: Sculpture | null, now?: number, tempo = 1) {
    this.glyphs = a.glyphs; this.days = a.days; this.stages = a.stages;
    const n = (this.n = a.glyphs.length); this.slots = a.glyphs.map(g => slotAt(g.slot));
    this.heavy = Uint8Array.from(this.slots, s => (s.layer === 2 ? 1 : 0)); this.sun = Uint8Array.from(this.slots, s => (s.kind === 'sun' ? 1 : 0)); this.material = Uint8Array.from(this.slots, materialOf);
    this.openedAt = Float64Array.from({ length: STAGES + 1 }, (_, d) => (prev && d <= prev.stages ? prev.openedAt[d]! : now ?? -Infinity));
    this.keys = new Map(a.glyphs.map((g, i) => [glyphKey(g), i])); this.eye = a.glyphs.findIndex(g => g.slot === EYE_SLOT);
    this.born = Float64Array.from(a.glyphs, g => { const o = prev?.keys.get(glyphKey(g)); return o != null ? prev!.born[o]! : now ?? -Infinity; });
    const drift = this.slots.filter(s => s.particle); let k = 0;
    this.particleAt = Int16Array.from(this.slots, s => (s.particle ? k++ : -1));
    this.bob = Float32Array.from(drift.flatMap(s => [hash(s.id, 64) * 6.283, 0.22 + hash(s.id, 65) * 0.24]));
    this.particles = new Particles(drift, clampSpread(a.stages), prev?.particles);
    this.sunrise = new Sunrise(a.stages, prev?.sunrise, now, tempo);
    this.frame = createFrame(n);
  }

  compose(t: number, v: View): Frame {
    const { frame: f, slots, o, band } = this, p = v.params, still = v.still;
    const x = clamp(t / RAMP_S), ramp = still ? 0 : smooth(x), turn = still ? 0 : t >= RAMP_S ? t - RAMP_S / 2 : RAMP_S * (x * x * x - x * x * x * x / 2);
    const e = still ? null : v.moment, live = e != null && e >= 0 && e < MOMENT_S, spin = e == null || still ? 0 : momentSpin(e);
    const beat: Beat = { t: still ? 0 : t, ramp, turn, wave: live ? (e! % 2.6) * 330 - 60 : -1, waveGain: live ? (e! < 2.6 ? 1 : e! < 5.2 ? 0.55 : 0) : 0 };
    const blend = still || !p.particles ? 0 : this.particles.seek(t, p), swim = Math.min(1, p.particles * 2) * ramp;
    const sunPower = clamp((this.stages - 9) / 5), tempo = v.tempo ?? 1, sunk = still ? this.sunrise.to : this.sunrise.sunk(t, tempo);
    for (let i = 0; i < this.n; i++) {
      const s = slots[i]!; let alpha = s.alpha, size = s.size, squash = 1, nx = s.snx, ny = s.sny, nz = s.snz;
      if (s.air) { squash = airAt(o, s, beat, ramp, v.air); alpha *= o.glow; o.glow = 0.25 * ramp * squash; }
      else if (s.kind === 'sun') {
        solarAt(o, band, s, beat, p, spin);
        const age = (t - this.born[i]!) * tempo;
        if (!still && age < BIRTH_S + 0.35) { // the ring opens, the ray grows: every glyph at once, from the inside out
          const q = clamp((age - (s.ring ? 0 : 0.35)) / BIRTH_S), ease = 1 - (1 - q) ** 3, dx = o.x - SUN_X, dy = o.y - SUN_Y, k = opening(s, Math.sqrt(dx * dx + dy * dy), ease);
          o.x = SUN_X + dx * k; o.y = SUN_Y + dy * k; alpha *= smooth(q * 1.6); size *= s.ring ? k : 1; o.glow += 0.5 * ease * (1 - q);
        }
        o.y += sunk; squash = band.squash; nx = 0; ny = 0; nz = 1;
        if (s.side) { alpha *= (0.72 + 0.34 * band.front) * (1 - 0.9 * band.cross); size *= (1 + 0.1 * band.front) * (1 - 0.2 * band.cross * Math.max(0, band.front)); }
        alpha *= sky(o.x, o.y, s.size);
      } else if (s.particle) {
        const k = this.particleAt[i]!, P = this.particles; o.rot = s.rot; o.glow = 0; o.z = s.z; o.tilt = 0;
        o.x = s.x + (P.px[k]! + (P.x[k]! - P.px[k]!) * blend - s.x) * swim; o.y = s.y + (P.py[k]! + (P.y[k]! - P.py[k]!) * blend - s.y) * swim;
        const phase = this.bob[k * 2]!, bob = Math.sin(beat.t * this.bob[k * 2 + 1]! + phase), open = P.popen[k]! + (P.open[k]! - P.popen[k]!) * blend, lift = open * (0.55 + 0.45 * bob);
        o.z += swim * (-16 + 46 * lift); o.rot += swim * 0.32 * Math.sin(beat.t * 0.31 + phase * 2);
        alpha = mix(alpha * (0.2 + 0.8 * open), open * (0.4 + 0.42 * lift), swim); // under a fibre it fades away instead of showing through size *= 1 + swim * (-0.06 + 0.34 * lift); o.glow = swim * 0.5 * lift;
        fleece(o, o.x, o.y, p.structure * ramp, beat.t);
      } else if (s.side) {
        ribbonAt(o, band, s, beat, p); squash = band.squash;
        // where the band passes over its line it gives way: hidden behind it, faint and smaller in front, so the line stays legible
        alpha = Math.min(1, alpha * (1 + (band.front < 0 ? 0.6 : 0.2) * band.front)) * (1 - band.cross * (0.86 - 0.06 * clamp(band.front * 4, -1, 1))); size *= (1 + (band.front < 0 ? 0.18 : 0.3) * band.front) * (1 - 0.2 * band.cross * Math.max(0, band.front)); o.glow += (s.role === 'contour' ? 0.2 : 0.42) * Math.max(0, band.front);
        nx += s.nx * o.tilt; ny += s.ny * o.tilt;
      } else { fibreAt(o, s, s.x, s.y, beat, p); nx += Math.cos(s.rot) * o.tilt * 0.6; ny += Math.sin(s.rot) * o.tilt * 0.6; }
      if (i === this.eye) o.glow += 1; // the eye catches the light: the brightest point of the face
      if (s.until && s.until <= this.stages) alpha *= still ? 0 : 1 - smooth(((t - this.openedAt[s.until]!) * tempo - 0.35) / 0.7); // the tuft in front has grown over it
      let X = o.x, Y = o.y, Z = o.z;
      if (!still && (s.kind !== 'sun' || s.air) && (t - this.born[i]!) * tempo < BIRTH_S + 1.4) { // a curve is written from its first glyph to its last
        const q = clamp(((t - this.born[i]!) * tempo - s.t * 0.85 - hash(s.particle ? s.id : s.group, 90) * 0.5) / BIRTH_S), ease = 1 - (1 - q) ** 3, back = (1 - ease) * (s.particle ? 0 : 13);
        X -= Math.cos(o.rot) * back; Y -= Math.sin(o.rot) * back; Z -= (1 - ease) * 14; alpha *= ease; o.glow += 0.7 * ease * (1 - q);
      }
      f.x[i] = X; f.y[i] = Y; f.z[i] = Z; f.rot[i] = o.rot; f.squash[i] = squash; f.size[i] = size * (still ? 1 : 520 / (520 - Z) / (520 / (520 - s.z))); f.alpha[i] = clamp(alpha);
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz); f.nx[i] = nx / l; f.ny[i] = ny / l; f.nz[i] = nz / l; f.glow[i] = o.glow;
    }
    lightFrame(f, this.material, paletteTable(v.palette), sunPower, v.light, SUN_Y + sunk);
    sortFrame(f, this.sun);
    return f;
  }

  /** Source of the glyph under a world point, from the frame on screen. */
  hit(x: number, y: number): Glyph | null {
    let best = -1, d = Infinity; const f = this.frame;
    for (let i = 0; i < this.n; i++) { if (f.alpha[i]! < 0.14) continue; const r = Math.hypot(f.x[i]! - x, f.y[i]! - y); if (r < d && r < Math.max(12, f.size[i]! * 1.3)) { d = r; best = i; } }
    return best < 0 ? null : this.glyphs[best]!;
  }
  /** glyphs a person can actually see now (hidden ring slots behind the sheep are not counted) */
  visible() { let c = 0; for (let i = 0; i < this.n; i++) if (this.frame.alpha[i]! > 0.05) c++; return c; }
}
/**
 * A glyph of a later date (days 16+), by style:
 *   orbit  circles the sheep (every third one the sun) like a scrap of paper in the wind: drifts, swells and dips, turns over
 *   drift  the wind carries it across the picture from left to right, tumbling, and round again outside the frame
 *   rise   warm air: it rises from below the sheep towards the sun, fading in at the bottom and out near the top
 * Every path starts at its rest pose (ramp 0, turn 0), so still pictures and the first frame agree. Returns the squash;
 * o.glow carries the visibility (hidden behind the sheep, softened in front of it, faded at the ends of a rise).
 */
function airAt(o: Pose, s: Slot, b: Beat, ramp: number, style: AirStyle = 'orbit') {
  const sun = s.kind === 'sun', d = Math.floor((s.i - SLOT_COUNT) / AIR_PER), h = hash(s.id, 7);
  let sa: number, fade = 1;
  if (style === 'drift') {
    const span = WORLD + 160, v = 16 + 12 * hash(s.id, 23) + 2 * (d % 4), lane = hash(s.id, 21);
    o.x = -80 + ((hash(s.id, 22) * span + v * b.turn) % span);
    o.y = (sun ? 70 + 260 * lane : 150 + 480 * lane) + ramp * (16 * Math.sin(0.45 * b.t + 6 * h) + 6 * Math.sin(1.2 * b.t + 3 * h));
    sa = Math.sin(s.len + 0.15 * b.turn); o.z = (sun ? 40 : 75) * sa; o.tilt = 0;
    o.rot = s.rot + ramp * (0.8 * Math.sin(0.4 * b.t + 9 * h) + 0.25 * Math.sin(1.5 * b.t + 4 * h));
  } else if (style === 'rise') {
    const span = 640, v = 13 + 9 * hash(s.id, 23), u = (hash(s.id, 22) + v * b.turn / span) % 1, x0 = 70 + 580 * hash(s.id, 21);
    o.y = 690 - span * u; o.x = x0 + (SUN_X - x0) * 0.45 * u + ramp * 16 * Math.sin(0.55 * b.t + 7 * h);
    sa = Math.sin(s.len + 0.2 * b.turn); o.z = 60 * sa; o.tilt = 0;
    o.rot = s.rot + ramp * 0.4 * Math.sin(0.35 * b.t + 9 * h);
    fade = smooth(u / 0.18) * smooth((1 - u) / 0.25);
  } else {
    const { cx, cy, ax, ay, depth } = orbitOf(sun, d, s.id);
    const w = (sun ? -1 : 1) * (0.075 + 0.015 * (d % 3)) * (sun ? 1.3 : 1), a = s.len + w * b.turn, gust = 1 + ramp * (0.045 * Math.sin(0.41 * b.t + 6 * h) + 0.025 * Math.sin(1.3 * b.t + s.len * 3));
    sa = Math.sin(a);
    o.x = cx + ax * gust * Math.cos(a); o.y = cy + ay * gust * sa - ramp * 9 * Math.sin(0.7 * b.t + 11 * h); o.z = depth * sa; o.tilt = 0;
    o.rot = s.rot + ramp * (0.55 * Math.sin(0.5 * b.t + 9 * h) + 0.15 * Math.sin(1.7 * b.t + 4 * h));
  }
  const k = sky(o.x, o.y, s.size), front = sun ? 0 : smooth(0.5 + 2 * sa);
  o.glow = (k + (1 - k) * 0.25 * front) * fade;
  return 1 - ramp * 0.75 * Math.abs(Math.sin(0.23 * b.t + 13 * h)) ** 6; // turning over: thin for a moment, then back
}
export const COMPLETE_DAYS = STAGES;
export { WORLD };
