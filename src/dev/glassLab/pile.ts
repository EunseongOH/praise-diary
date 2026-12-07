// Glass-jar lab (dev only): physically resting pile of rolled notes inside the 3D jar.
// Each roll is a capsule (radius R, length L). Notes are dropped lowest-first onto the curved inner floor or onto earlier
// rolls; a rod rests on the upper convex hull of its supports, so it tilts only when one end sits on something.
import { notePositions, pileOrder } from '../../graphics/rediscover-motion.mjs';
import { rand } from './neck.ts';

/** Right half of the V10 "round" body below the neck, top → bottom centre: [r, svgY]. */
export const BODY: number[][] = (() => {
  const cubic = (p: number[][], s: number) => { const u = 1 - s; return [0, 1].map(k => u * u * u * p[0]![k]! + 3 * u * u * s * p[1]![k]! + 3 * u * s * s * p[2]![k]! + s * s * s * p[3]![k]!); };
  const segs = [[[194, 119], [194, 132], [209, 139], [224, 152]], [[224, 152], [250, 174], [256, 207], [252, 246]], [[252, 246], [249, 279], [229, 300], [201, 305]], [[201, 305], [187.3, 307.3], [173.7, 308.5], [160, 308.5]]];
  const out: number[][] = [];
  segs.forEach((p, i) => { for (let k = i ? 1 : 0; k <= 16; k++) out.push(cubic(p, k / 16)); });
  return out.map(([x, y]) => [x! - 160, y!]);
})();

export const ROLL_R = 8, ROLL_L = 61; // V10 roll: outer radius 8.4 and width 64, × NOTE_SCALE·0.83
export type Rest = { center: [number, number, number]; axis: [number, number, number]; spin: number };

const lerpBy = (pts: number[][], key: number, val: number, out: number) => { // piecewise-linear lookup on a monotonic column
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1]!, b = pts[i]!; const lo = Math.min(a[key]!, b[key]!), hi = Math.max(a[key]!, b[key]!);
    if (val >= lo && val <= hi) { const t = hi === lo ? 0 : (val - a[key]!) / (b[key]! - a[key]!); return a[out]! + (b[out]! - a[out]!) * t; } }
  return val < Math.min(pts[0]![key]!, pts.at(-1)![key]!) ? (pts[0]![key]! < pts.at(-1)![key]! ? pts[0]![out]! : pts.at(-1)![out]!) : (pts[0]![key]! > pts.at(-1)![key]! ? pts[0]![out]! : pts.at(-1)![out]!);
};
const widest = BODY.reduce((m, p, i) => (p[0]! > BODY[m]![0]! ? i : m), 0), BOTTOM = BODY.slice(widest);

/** World-space helpers for the glass of wall thickness t (world y = 165 − svgY). */
export function jarInterior(t: number) {
  const base = Math.min(t * 2.2, 6);
  return {
    floor: (rho: number) => { const y = lerpBy(BOTTOM, 0, Math.min(rho, BOTTOM[0]![0]!), 1), w = Math.min(1, Math.max(0, (60 - rho) / 30)); return 165 - y + t + (base - t) * w; },
    wall: (worldY: number) => lerpBy(BODY, 1, 165 - worldY, 0) - t,
  };
}

/** Upper convex hull of (s, g) samples, then the line under the centre (s = 0). */
function restLine(s: number[], g: number[]) {
  const hull: number[] = [];
  for (let i = 0; i < s.length; i++) {
    while (hull.length >= 2) { const a = hull.at(-2)!, b = hull.at(-1)!; if ((s[b]! - s[a]!) * (g[i]! - g[a]!) - (g[b]! - g[a]!) * (s[i]! - s[a]!) >= 0) hull.pop(); else break; }
    hull.push(i);
  }
  for (let k = 1; k < hull.length; k++) { const a = hull[k - 1]!, b = hull[k]!;
    if (s[a]! <= 0 && s[b]! >= 0) { const slope = (g[b]! - g[a]!) / (s[b]! - s[a]!); return { y: g[a]! - slope * s[a]!, slope }; } }
  return { y: Math.max(...g), slope: 0 };
}

/** Rest poses for every note (index = V10 note index). `without` leaves one note out (after it is picked). */
export function computePile(n: number, thickness: number, without = -1): (Rest | null)[] {
  const jar = jarInterior(thickness), pos = notePositions(n) as number[][], order = pileOrder(n) as number[];
  const placed: Rest[] = [], out: (Rest | null)[] = pos.map(() => null), N = 15;
  // Lowest V10 note first; depth from V10 draw order (back → front); one shared yaw like V10's single skew, ± a little.
  const drop = pos.map((_, i) => i).filter(i => i !== without).sort((a, b) => pos[b]![1]! - pos[a]![1]!);
  for (const i of drop) {
    const [sx] = pos[i]!, rank = order.indexOf(i), yaw = 0.675 + (rand(i, 21) - 0.5) * 0.5;
    const dir = [Math.cos(yaw), 0, -Math.sin(yaw)];
    let cx = sx! - 160, cz = n === 1 ? 0 : (rank - (n - 1) / 2) * 8;
    let line = { y: 0, slope: 0 };
    for (let iter = 0; iter < 6; iter++) {
      const s: number[] = [], g: number[] = [];
      for (let k = 0; k < N; k++) {
        const t = -ROLL_L / 2 + (ROLL_L * k) / (N - 1), qx = cx + dir[0]! * t, qz = cz + dir[2]! * t;
        let need = jar.floor(Math.hypot(qx, qz)) + ROLL_R;
        for (const p of placed) { // stay ≥ 2R from earlier rolls
          const ax = p.axis, hx = ax[0]!, hz = ax[2]!, hh = hx * hx + hz * hz || 1;
          const u = Math.max(-ROLL_L / 2, Math.min(ROLL_L / 2, ((qx - p.center[0]) * hx + (qz - p.center[2]) * hz) / hh));
          const px = p.center[0] + ax[0]! * u, py = p.center[1] + ax[1]! * u, pz = p.center[2] + ax[2]! * u, dh = Math.hypot(qx - px, qz - pz);
          if (dh < 2 * ROLL_R) need = Math.max(need, py + Math.sqrt(4 * ROLL_R * ROLL_R - dh * dh));
        }
        s.push(t); g.push(need);
      }
      line = restLine(s, g);
      // Keep both ends inside the wall at their height; nudge the centre inward if not.
      let over = 0;
      for (const t of [-ROLL_L / 2, ROLL_L / 2]) { const qx = cx + dir[0]! * t, qz = cz + dir[2]! * t; over = Math.max(over, Math.hypot(qx, qz) + ROLL_R - jar.wall(line.y + line.slope * t)); }
      if (over <= 0.01) break;
      const d = Math.hypot(cx, cz) || 1; cx -= (cx / d) * (over + 0.5); cz -= (cz / d) * (over + 0.5);
    }
    const len = Math.hypot(1, line.slope), axis: [number, number, number] = [dir[0]! / len, line.slope / len, dir[2]! / len];
    const rest: Rest = { center: [cx, line.y, cz], axis, spin: rand(i, 23) * Math.PI * 2 };
    if (n > 5) {
      // Larger visual piles sometimes cross between the support-line samples.
      // Lift the later roll just enough to clear earlier rolls. Do not rescale
      // the approved paper geometry or change the old 1/3/5-note poses.
      const clearance = 2 * ROLL_R - 0.25;
      for (let attempt = 0; attempt < 12 && placed.length; attempt++) {
        let nearest = Infinity;
        for (const lower of placed) nearest = Math.min(nearest, gap(rest, lower));
        if (nearest >= clearance) break;
        rest.center[1] += Math.max(0.25, clearance - nearest + 0.2);
      }
    }
    placed.push(rest); out[i] = rest;
  }
  return out;
}

/** Smallest axis-to-axis distance between two rests (for the self-check). */
export function gap(a: Rest, b: Rest) {
  let best = Infinity;
  for (let i = 0; i <= 40; i++) for (let j = 0; j <= 40; j++) {
    const u = -ROLL_L / 2 + (ROLL_L * i) / 40, v = -ROLL_L / 2 + (ROLL_L * j) / 40;
    best = Math.min(best, Math.hypot(a.center[0] + a.axis[0] * u - b.center[0] - b.axis[0] * v, a.center[1] + a.axis[1] * u - b.center[1] - b.axis[1] * v, a.center[2] + a.axis[2] * u - b.center[2] - b.axis[2] * v));
  }
  return best;
}
