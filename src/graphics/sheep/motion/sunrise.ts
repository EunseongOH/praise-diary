/**
 * Sunrise (days 10–15): the sun comes up from behind the sheep's back instead of being assembled in the sky. Day 10 shows its
 * upper edge, every later day lifts it, and on day 15 it stands at its place in the finished picture. The sheep always covers it.
 * A new day's ring opens outward from the ring before it and new rays grow out of the disc, all their glyphs together.
 */
import { RINGS, STAGES, clamp, mix, smooth, type Slot } from '../geometry';
import { ringOf } from './solar';

const FIRST = 10, LIFT = [66, 53, 39, 24, 11, 0]; // world units below the final place, days 10 … 15
/** how far below its final place the sun rests on a day (before day 10: just under the back) */
export const sunkAt = (stages: number) => (stages < FIRST ? 118 : LIFT[Math.min(stages, STAGES) - FIRST]!);

export const RISE_S = 2.2;
/** From one resting height to the next. It may be redirected while moving (the 0 → 15 replay), so it keeps its speed. */
export class Sunrise {
  private from: number; private speed: number; private at: number;
  readonly to: number;
  constructor(stages: number, prev?: Sunrise | null, now?: number, tempo = 1) {
    this.to = sunkAt(stages);
    const moving = prev && now != null;
    this.from = moving ? prev.sunk(now, tempo) : this.to; this.at = now ?? 0;
    const gap = this.to - this.from, v = moving ? prev.velocity(now, tempo) : 0;
    this.speed = gap < 0 ? clamp(v * RISE_S / tempo, 3 * gap, 0) : 0; // within 3 × the gap the curve cannot overshoot
  }
  private phase(t: number, tempo: number) { return clamp((t - this.at) * tempo / RISE_S); }
  /** world units below the final place at time t */
  sunk(t: number, tempo = 1) { const q = this.phase(t, tempo), k = smooth(q); return this.from + (this.to - this.from) * k + this.speed * q * (1 - q) * (1 - q); }
  private velocity(t: number, tempo: number) { const q = this.phase(t, tempo); return q >= 1 ? 0 : ((this.to - this.from) * 6 * q * (1 - q) + this.speed * (1 - q) * (1 - 3 * q)) * tempo / RISE_S; }
}

/** A sun glyph `q` (0…1) into its arrival: distance from the sun's centre as a share of its place. */
export function opening(s: Slot, r: number, q: number) {
  if (!s.ring) return Math.max(RINGS[4], r - 34 * (1 - q)) / Math.max(1, r); // a ray slides out from under the last ring
  const j = ringOf(s), R: number = RINGS[j]!, inner = j ? RINGS[j - 1]! : R * 0.45;
  return mix(inner / R, 1, q);
}
