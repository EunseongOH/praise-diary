/**
 * Sun: an independent body. Five rings turn at their own pace in alternate directions, each slightly tilted in depth like a
 * gyroscope ring; every ring's band winds around it a whole number of times; rays stay in place and pass a pulse outward and
 * around. Rings are complete circles (baked ghost slots included), so no gap travels; the sheep hides them with a soft edge.
 */
import { RINGS, SUN_X, SUN_Y, TAU, clamp, fields, mix, sample, smooth, type Slot } from '../geometry';
import { waveAt, type Beat, type MotionParams } from './frame';
import { crossing, sideways, type Band } from './ribbon';
import type { Pose } from './structure';

const PERIOD = [64, 88, 112, 140, 176], TWISTS = [3, 4, 5, 7, 8]; // seconds per turn · band windings per ring
export const ringOf = (s: Slot) => clamp(Math.round((s.len / TAU - RINGS[0]) / 20), 0, 4);

export function solarAt(o: Pose, band: Band, s: Slot, b: Beat, p: MotionParams, spin: number) {
  const on = Math.min(1, p.solar) * b.ramp, gain = p.solar * b.ramp;
  o.rot = s.rot; o.z = s.z; o.tilt = 0; o.glow = 0; band.front = 0; band.squash = 1; band.cross = 0;
  if (s.ring) {
    const j = ringOf(s), dir = j % 2 ? -1 : 1, R: number = RINGS[j]!, rest = s.t * TAU, angle = rest + dir * ((b.turn * TAU) / PERIOD[j]!) * p.solar + dir * spin;
    const axis = 0.11 * b.t * (j % 2 ? 1 : -1) + j * 1.3, lean = 0.2 * gain, depth = Math.sin(angle - axis);
    let r: number;
    if (s.side) {
      const th = Math.PI + TWISTS[j]! * rest + b.turn * (0.34 - j * 0.03), reach = s.radius * (1 - 0.18 * on);
      r = mix(Math.hypot(s.x - SUN_X, s.y - SUN_Y), R + reach * sideways(Math.cos(th)), on);
      band.front = Math.sin(th + p.tilt) * on; band.squash = 1 - 0.25 * on * Math.abs(Math.cos(th + p.tilt));
      o.z += 24 * gain * Math.sin(th + p.tilt); band.cross = crossing(r - R);
    } else r = R * (1 + 0.011 * gain * Math.sin(0.5 * b.t - j * 0.9));
    // gyroscope lean: depth along the ring, and the matching slight narrowing of the circle
    const along = Math.cos(angle - axis), k = Math.cos(lean);
    const lx = along * r, ly = depth * r * k, ca = Math.cos(axis), sa = Math.sin(axis);
    o.x = SUN_X + lx * ca - ly * sa; o.y = SUN_Y + lx * sa + ly * ca;
    o.z += 13 * gain * depth; o.rot = s.rot + (angle - rest); o.tilt = depth * 0.5 * on;
    const g = Math.sin(0.5 * (angle - dir * b.t * 0.4) + j); o.glow = 0.35 * gain * g * g * g * g;
  } else {
    const dx = s.x - SUN_X, dy = s.y - SUN_Y, r = Math.sqrt(dx * dx + dy * dy), a = Math.atan2(dy, dx), ray = ((a / TAU) + 1) % 1;
    const turn = b.t * 0.16 + ray * 2 + 8, bump = (lane: number, width: number) => gain * Math.exp(-((((lane % 1) - 0.5) / width) ** 2));
    const pulse = bump(turn - (r - 140) / 70, 0.15), sway = 0.02 * gain * Math.sin(0.33 * b.t + 3 * a); // light runs outward along the ray…
    const out = r + 5 * bump(turn, 0.2) + 1.6 * gain * Math.sin(0.7 * b.t + 5 * a); // …while the ray itself moves as one piece, so its letters never bunch up
    o.x = SUN_X + Math.cos(a + sway) * out; o.y = SUN_Y + Math.sin(a + sway) * out; o.rot += sway; o.z += -12 * on + 22 * pulse; o.glow = 0.75 * pulse;
  }
  if (b.wave < 0) return;
  const v = waveAt(b, Math.hypot(o.x - SUN_X, o.y - SUN_Y)); o.glow += 0.6 * v; o.z += 10 * v;
}
/** 1 in the open sky → 0 behind the sheep, over about one glyph. */
export const sky = (x: number, y: number, size: number) => smooth((-sample(fields().sheep, x, y) - size * 0.2) / (size * 0.95));
