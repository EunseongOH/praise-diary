/**
 * Structural lines: every curve is one connected fibre. All glyphs of a curve read the same travelling wave, so a glyph never
 * trembles on its own; the wool curls also wind and unwind a little around their own eye. The head is a rigid group (a small
 * nod), so the expression cannot break. `fibreAt` also carries the ribbons, which is why a band never leaves its fibre.
 */
import { DRAWN, SUN_X, SUN_Y, TAU, clamp, hash, type Kind, type Role, type Slot } from '../geometry';
import { waveAt, type Beat, type MotionParams } from './frame';

type Fibre = { phase: number; speed: number; k: number; eyeX: number; eyeY: number };
const fibres = new Map<number, Fibre>();
for (const s of DRAWN) if (s.len > 0 && !s.side && !s.ring && !fibres.has(s.group)) {
  const own = DRAWN.filter(o => o.group === s.group && !o.side), inner = own.filter(o => o.t > 0.45), eye = inner.length ? inner : own;
  // whole waves on every curve: a closed contour has no step where it meets itself
  fibres.set(s.group, { phase: hash(s.group, 41) * TAU, speed: 0.8 + hash(s.group, 42) * 0.45, k: (TAU * Math.max(1, Math.round(s.len / 84))) / s.len,
    eyeX: eye.reduce((a, o) => a + o.x, 0) / eye.length, eyeY: eye.reduce((a, o) => a + o.y, 0) / eye.length });
}

export type Pose = { x: number; y: number; z: number; rot: number; tilt: number; glow: number };
export const pose = (): Pose => ({ x: 0, y: 0, z: 0, rot: 0, tilt: 0, glow: 0 });
const HEAD = new Set<Kind>(['face', 'ear', 'cap', 'horn']), NECK_X = 214, NECK_Y = 338;

/** The whole fleece breathes as one soft body: wavelengths of 300+ units, so neighbours always move together. */
export function fleece(o: Pose, x: number, y: number, amount: number, t: number) {
  const a = Math.sin(0.0115 * x + 0.4 + 0.5 * t), b = Math.sin(0.0165 * y - 0.36 * t), c = Math.sin(0.0125 * x - 0.58 * t + 1.1), d = Math.sin(0.0125 * (x + y) + 0.41 * t);
  const root = clamp((606 - y) / 95); // hooves stay on the ground
  o.x += amount * root * (1.5 * a + 0.9 * b); o.y += amount * root * (1.9 * c + 0.9 * d);
  o.z += amount * 5 * c;
}

export const AMPLITUDE = (kind: Kind, role: Role) => kind === 'body' || kind === 'cap' ? (role === 'curl' ? 1.9 : role === 'contour' ? 0.85 : 0.9) : 0.3;

/** Point `u` (0…1) of a fibre whose resting place is (x, y) with normal (nx, ny) → its place at this beat. */
export function fibreAt(o: Pose, s: Slot, x: number, y: number, b: Beat, p: MotionParams) {
  const amount = p.structure * b.ramp, f = fibres.get(s.group);
  o.x = x; o.y = y; o.z = s.z; o.rot = s.rot; o.tilt = 0; o.glow = 0;
  if (amount > 0) {
    if (f) {
      const w = b.t * p.fibreSpeed * f.speed, at = s.t * s.len * f.k, a1 = at - w + f.phase, a2 = 2 * at + 0.63 * w + 1.7 * f.phase, A = AMPLITUDE(s.kind, s.role) * amount;
      const d = A * (0.75 * Math.sin(a1) + 0.3 * Math.sin(a2));
      o.x += s.nx * d; o.y += s.ny * d;
      o.rot += A * f.k * (0.75 * Math.cos(a1) + 0.6 * Math.cos(a2)); // the glyph keeps lying on the bent curve
      const soft = s.kind === 'body' || s.kind === 'cap' ? 1 : 0.35;
      o.z += 9 * amount * soft * Math.cos(a1); o.tilt = 0.5 * amount * soft * Math.sin(a1);
      const g = Math.sin(0.5 * at - 0.8 * w + f.phase); o.glow = amount * 0.5 * g * g * g * g * Math.max(0, g) * soft; // a highlight travelling along the fibre
      if (s.role === 'curl') { // winds toward its eye
        const turn = 0.2 * amount * s.t * s.t * Math.sin(0.55 * w + 2.1 * f.phase - 1.1 * s.t), c = Math.cos(turn), n = Math.sin(turn), dx = o.x - f.eyeX, dy = o.y - f.eyeY;
        o.x = f.eyeX + dx * c - dy * n; o.y = f.eyeY + dx * n + dy * c; o.rot += turn;
      }
    }
    if (HEAD.has(s.kind)) {
      const nod = amount * (0.012 * Math.sin(0.42 * b.t) + 0.006 * Math.sin(0.91 * b.t + 1)), dx = o.x - NECK_X, dy = o.y - NECK_Y;
      o.x -= dy * nod; o.y += dx * nod; o.rot += nod;
      const hx = o.x, hy = o.y; o.x = NECK_X; o.y = NECK_Y; fleece(o, NECK_X, NECK_Y, amount, b.t); o.x += hx - NECK_X; o.y += hy - NECK_Y; // one shared offset: rigid
    } else fleece(o, x, y, amount, b.t);
  }
  if (b.wave >= 0) { const dx = o.x - SUN_X, dy = o.y - SUN_Y, r = Math.hypot(dx, dy) || 1, v = waveAt(b, r); o.x += (dx / r) * 5 * v; o.y += (dy / r) * 5 * v; o.z += 14 * v; o.glow += 0.6 * v; }
}
