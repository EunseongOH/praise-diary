/**
 * Ribbons: each auxiliary band winds around its fibre on a tilted 3D orbit (normal × depth plane). Same idea as the December
 * crystal's bands (Gate 2F `orbitAt`: lateral R·sinθ, depth Rz·cosθ), extended to full turns.
 *   - the orbit is tilted, so the side nearest the viewer is bright and large and the far side is small and dim: depth reads even
 *     where front and back do not overlap, which is what a 340 px screen needs;
 *   - the reach to each side is measured once against the silhouette, so a glyph turns inside its room instead of hitting an edge.
 */
import { SLOTS, TAU, clamp, fields, hash, sample, smooth, type Slot } from '../geometry';
import type { Beat, MotionParams } from './frame';
import { fibreAt, type Pose } from './structure';

type Room = { lo: number; hi: number };
let rooms: Map<number, Room> | null = null;
const REACH = 1.2; // the swing is a little wider than the resting distance
const OUTSIDE = 2; // a contour band may lean this far over the edge, less than half a glyph
function room(s: Slot): Room {
  if (!rooms) {
    rooms = new Map();
    const F = fields(), groups = new Map<number, Slot[]>();
    for (const b of SLOTS) if (b.side && !b.ring) groups.set(b.group, [...(groups.get(b.group) ?? []), b]);
    for (const list of groups.values()) {
      list.sort((a, b) => a.t - b.t);
      const raw = list.map(b => {
        const cx = b.x - b.nx * b.radius * b.side, cy = b.y - b.ny * b.radius * b.side, f = F[b.kind];
        const reach = (dir: number) => { let r = 0; while (r < b.radius * REACH && sample(f, cx + b.nx * (r + 0.5) * dir, cy + b.ny * (r + 0.5) * dir) > -OUTSIDE) r += 0.5; return r; };
        // On the inside of a tight bend the band's circle shrinks and letters would pile up: stay within 0.3 of the bend radius (spacing there shrinks by the same share).
        const a = list.find(o => o.t > b.t + 0.02) ?? b, z = [...list].reverse().find(o => o.t < b.t - 0.02) ?? b;
        let da = a.rot - z.rot; da -= Math.PI * Math.round(da / Math.PI); // legible angles are folded by 180°
        const bend = Math.abs(a.t - z.t) * b.len / Math.max(0.02, Math.abs(da)), tight = (dir: number) => {
          const ax = a.x - a.nx * a.radius * a.side, ay = a.y - a.ny * a.radius * a.side, zx = z.x - z.nx * z.radius * z.side, zy = z.y - z.ny * z.radius * z.side;
          return ((ax + zx) / 2 - cx) * b.nx * dir + ((ay + zy) / 2 - cy) * b.ny * dir > 0.05 ? bend * 0.3 : 1e3;
        };
        return { lo: -Math.min(reach(-1), tight(-1)), hi: Math.min(reach(1), tight(1)) };
      });
      // neighbours share their room, so the band stays one smooth ribbon
      list.forEach((b, i) => {
        let lo = 0, hi = 0, w = 0;
        for (let k = -3; k <= 3; k++) { const o = raw[i + k]; if (o) { const g = 4 - Math.abs(k); lo += Math.max(o.lo, raw[i]!.lo) * g; hi += Math.min(o.hi, raw[i]!.hi) * g; w += g; } }
        rooms!.set(b.i, { lo: lo / w, hi: hi / w });
      });
    }
  }
  return rooms.get(s.i)!;
}

const turning = new Map(SLOTS.filter(s => s.side).map(s => [s.group, (hash(s.group, 72) > 0.5 ? 1 : -1) * (0.8 + 0.4 * hash(s.group, 73))]));
/** front: −1 far side … 1 near side · cross: 1 while the band glyph lies on its line's glyphs, 0 once clear of them */
export type Band = { front: number; squash: number; cross: number };
/** a band glyph this far from its line's centre (world units) touches the line's glyphs */
export const crossing = (off: number) => 1 - smooth((Math.abs(off) - 2.5) / 7);
/** Passes the crossing quickly and rests on the sides: two glyphs share one spot only for a moment. */
export const sideways = (c: number) => c * (1.5 - 0.5 * c * c);
export function ribbonAt(o: Pose, band: Band, s: Slot, b: Beat, p: MotionParams) {
  const cx = s.x - s.nx * s.radius * s.side, cy = s.y - s.ny * s.radius * s.side, amount = clamp(p.ribbon * b.ramp, 0, 1.6), on = Math.min(1, amount);
  fibreAt(o, s, cx, cy, b, p);
  const r = room(s), pace = turning.get(s.group)!, dir = Math.sign(pace), speed = (TAU / p.turnSeconds) * Math.abs(pace);
  const th = (s.side > 0 ? 0 : Math.PI) + dir * (b.turn * speed + ((s.t * s.len) / p.pitch) * TAU); // the winding is fixed: scaling it by `on` would spin every band through several turns while motion eases in
  const orbit = (r.lo + r.hi) / 2 + ((r.hi - r.lo) / 2) * sideways(Math.cos(th)), off = s.side * s.radius + (orbit - s.side * s.radius) * on;
  // The fibre has turned a little since rest; use its present normal.
  const turn = o.rot - s.rot, c = Math.cos(turn), n = Math.sin(turn), nx = s.nx * c - s.ny * n, ny = s.nx * n + s.ny * c;
  o.x += nx * off; o.y += ny * off;
  const depth = Math.sin(th + p.tilt);
  o.z += p.bandDepth * amount * depth;
  o.tilt = Math.cos(th) * on * 0.8;
  band.front = depth * on; band.squash = 1 - 0.3 * on * Math.abs(Math.cos(th + p.tilt)); band.cross = crossing(off);
}
