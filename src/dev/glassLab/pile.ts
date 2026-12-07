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

// ───────────────────────── Settled piles (A / B / C) ─────────────────────────
// Each rolled note is a capsule (core half-length CORE, radius ROLL_R). Notes are dropped one at a time and settled under
// gravity with position-based dynamics: jar-wall and capsule-capsule contacts, Coulomb friction, a fixed rod length.
// Only + − × ÷ and sqrt (correctly rounded) are used, so every JS engine computes the same pile: the drop is chaotic and
// trig results differ by ulps between engines. Same records → same pile (cached); a picked note's pile re-settles from it.
export type Layout = 'v10' | 'scatter' | 'nested' | 'settle';
export const LAYOUTS: Record<Layout, { label: string; note: string }> = {
  v10: { label: '현재 (V10 기반)', note: 'V10 SVG 좌표에서 출발, 한 방향, 겹치면 위로 올림 (기존 운영 배치)' },
  scatter: { label: 'A 흩어진', note: '바닥 전체에 서로 다른 방향으로 놓이며 엇갈려 겹침' },
  nested: { label: 'B 포개진', note: '아래층이 나란히 깔리고 위 쪽지가 그 사이 홈에 기대어 쌓임' },
  settle: { label: 'C 물리 정착', note: '병 입구로 하나씩 떨어뜨려 중력·충돌·마찰로 멈춘 그대로' },
};
export const CORE = (ROLL_L - ROLL_R) / 2; // a flat roll end pokes < 1 px out of this capsule; end contacts stay visibly touching
const G = 0.05, DAMP = 0.985, ITER = 8, MU_GLASS = 0.5, MU_PAPER = 0.6, SAMPLES = [0, 0.25, 0.5, 0.75, 1];

/** Integer hash → [0, 1). */
export const hash = (i: number, k: number) => {
  let h = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(k + 7, 0x85ebca77);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};
/** Unit vector at an angle given by u = tan(θ/2): no trig. */
const dir2 = (u: number) => { const d = 1 + u * u; return [(1 - u * u) / d, (2 * u) / d]; };

/** Signed distance (+ inside) and inward normal of the inner glass in the (ρ, y) half plane, on a 1 px grid. */
function interiorField(t: number) {
  const jar = jarInterior(t), wideR = BOTTOM[0]![0]! - t, wideY = 165 - BOTTOM[0]![1]!;
  const line: number[][] = [];
  for (let y = 165 - 121; y > wideY; y -= 2) line.push([jar.wall(y), y]);
  for (let r = wideR; r > 0; r -= 1.5) line.push([r, jar.floor(r)]);
  line.push([0, jar.floor(0)]);
  const inside = (r: number, y: number) => y > jar.floor(Math.min(r, wideR)) && (y <= wideY ? r < wideR : r < jar.wall(y));
  const R0 = 0, R1 = 110, Y0 = Math.floor(jar.floor(0)) - 12, Y1 = 60, W = R1 - R0 + 1, H = Y1 - Y0 + 1, sd = new Float64Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const r = R0 + i, y = Y0 + j; let best = Infinity;
    for (let k = 1; k < line.length; k++) {
      const [ax, ay] = line[k - 1]!, [bx, by] = line[k]!, dx = bx! - ax!, dy = by! - ay!, l = dx * dx + dy * dy;
      const s = l ? Math.max(0, Math.min(1, ((r - ax!) * dx + (y - ay!) * dy) / l)) : 0, ex = ax! + dx * s - r, ey = ay! + dy * s - y;
      best = Math.min(best, ex * ex + ey * ey);
    }
    sd[j * W + i] = (inside(r, y) ? 1 : -1) * Math.sqrt(best);
  }
  const at = (i: number, j: number) => sd[Math.max(0, Math.min(H - 1, j)) * W + Math.max(0, Math.min(W - 1, i))]!;
  /** [signed distance, n_ρ, n_y] by bilinear interpolation; the normal is the field gradient. */
  return (r: number, y: number) => {
    const fx = Math.max(0, Math.min(W - 1.001, r - R0)), fy = Math.max(0, Math.min(H - 1.001, y - Y0)), i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const d = (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
    const gx = (at(i + 1, j) - at(i, j)) * (1 - v) + (at(i + 1, j + 1) - at(i, j + 1)) * v, gy = (at(i, j + 1) - at(i, j)) * (1 - u) + (at(i + 1, j + 1) - at(i + 1, j)) * u;
    const gl = Math.sqrt(gx * gx + gy * gy) || 1;
    FD[0] = d - Math.max(0, R0 - r); FD[1] = gx / gl; FD[2] = gy / gl; return FD;
  };
}
const fields = new Map<number, ReturnType<typeof interiorField>>();
const fieldFor = (t: number) => { let f = fields.get(t); if (!f) { f = interiorField(t); fields.set(t, f); } return f; };

// A rod: p = [ax, ay, az, bx, by, bz], q = the same one step ago (Verlet). Asleep = held still until something pushes it.
type Body = { p: Float64Array; q: Float64Array; calm: number; awake: boolean; move: number; id: number; tips: number };
const CALM = 0.0008, CALM_STEPS = 40, WAKE = 0.25, FD = new Float64Array(3), FR = new Float64Array(3), CL = new Float64Array(2);
const makeBody = (a: number[], b: number[], id = 0): Body => { const p = new Float64Array([...a, ...b]); return { p, q: p.slice(), calm: 0, awake: true, move: 0, id, tips: 0 }; };
/** Move the point at parameter s of a rod by d (both endpoints share it, so that point moves exactly d). */
function nudge(B: Body, s: number, dx: number, dy: number, dz: number, k = 1) {
  const wa = 1 - s, wb = s, m = k / (wa * wa + wb * wb), ma = wa * m, mb = wb * m, P = B.p;
  P[0]! += dx * ma; P[1]! += dy * ma; P[2]! += dz * ma; P[3]! += dx * mb; P[4]! += dy * mb; P[5]! += dz * mb;
}
/** Coulomb friction: cancel tangential slip (dx, dy, dz) up to μ × penetration → FR. */
function slip(dx: number, dy: number, dz: number, nx: number, ny: number, nz: number, mu: number, pen: number) {
  const dn = dx * nx + dy * ny + dz * nz, tx = dx - dn * nx, ty = dy - dn * ny, tz = dz - dn * nz, tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
  if (tl < 1e-9) return false;
  const k = Math.min(1, (mu * pen) / tl); FR[0] = -tx * k; FR[1] = -ty * k; FR[2] = -tz * k; return true;
}
/** Closest points of two rods → CL = [s, u] (Ericson). */
function closest(A: Float64Array, B: Float64Array) {
  const d1x = A[3]! - A[0]!, d1y = A[4]! - A[1]!, d1z = A[5]! - A[2]!, d2x = B[3]! - B[0]!, d2y = B[4]! - B[1]!, d2z = B[5]! - B[2]!, rx = A[0]! - B[0]!, ry = A[1]! - B[1]!, rz = A[2]! - B[2]!;
  const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, f = d2x * rx + d2y * ry + d2z * rz, c = d1x * rx + d1y * ry + d1z * rz, b = d1x * d2x + d1y * d2y + d1z * d2z, den = a * e - b * b;
  let s = den > 1e-9 ? Math.max(0, Math.min(1, (b * f - c * e) / den)) : 0, u = (b * s + f) / e;
  if (u < 0) { u = 0; s = Math.max(0, Math.min(1, -c / a)); } else if (u > 1) { u = 1; s = Math.max(0, Math.min(1, (b - c) / a)); }
  CL[0] = s; CL[1] = u;
}
const wake = (B: Body) => { if (!B.awake) { B.awake = true; B.calm = 0; B.q.set(B.p); } };

/**
 * Where a rod is held: rod parameters s ∈ [0, 1] of all its contacts (below, beside — friction wedges — and above: a roll
 * pinned under another is held too). Held = see straddles(): a roll balanced across one point, or standing on one end with
 * nothing to lean on, is not — it only looks still. Whether the holds really balance is left to drift(): the physics check.
 */
function supportParams(B: Body, bodies: Body[], field: ReturnType<typeof interiorField>) {
  const P = B.p, out: number[] = [];
  for (let k = 0; k <= 8; k++) {
    const s = k / 8, x = P[0]! + (P[3]! - P[0]!) * s, y = P[1]! + (P[4]! - P[1]!) * s, z = P[2]! + (P[5]! - P[2]!) * s, r = field(Math.sqrt(x * x + z * z), y);
    if (r[0]! - ROLL_R < 0.4) out.push(s);
  }
  for (const O of bodies) {
    if (O === B) continue;
    const R = O.p; closest(P, R); const s = CL[0]!, u = CL[1]!;
    const dx = P[0]! + (P[3]! - P[0]!) * s - R[0]! - (R[3]! - R[0]!) * u, dy = P[1]! + (P[4]! - P[1]!) * s - R[1]! - (R[4]! - R[1]!) * u, dz = P[2]! + (P[5]! - P[2]!) * s - R[2]! - (R[5]! - R[2]!) * u;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz); if (dist - 2 * ROLL_R > 0.4) continue;
    out.push(s);
    // Nearly parallel rods touch along a line: add the ends of the overlap, not just one closest point.
    const ax = P[3]! - P[0]!, ay = P[4]! - P[1]!, az = P[5]! - P[2]!, bx = R[3]! - R[0]!, by = R[4]! - R[1]!, bz = R[5]! - R[2]!, la = ax * ax + ay * ay + az * az;
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx, sin2 = (cx * cx + cy * cy + cz * cz) / (la * (bx * bx + by * by + bz * bz));
    if (sin2 < 0.03) for (const e of [0, 3]) out.push(Math.max(0, Math.min(1, ((R[e]! - P[0]!) * ax + (R[e + 1]! - P[1]!) * ay + (R[e + 2]! - P[2]!) * az) / la)));
  }
  return out;
}
const SPAN = 0.02; // ≈ 1 px of the 53 px core on each side of the centre of mass
/** Held = its supports span ≥ 20 % of the rod (≈ 11 px) and reach the centre of mass from both sides (1 px margin): a roll balanced on one point fails. */
const straddles = (s: number[]) => s.length > 0 && Math.max(...s) - Math.min(...s) >= 0.2 && Math.min(...s) <= 0.5 + SPAN && Math.max(...s) >= 0.5 - SPAN;
/** Tip it if it is not propped; true when it is. */
const propOrTip = (B: Body, bodies: Body[], field: ReturnType<typeof interiorField>) => { if (B.tips >= 200) return true; const s = supportParams(B, bodies, field); if (straddles(s)) return true; tip(B, s); return false; };
/**
 * Tip an unsupported rod (deterministic). Lying: press its unsupported end down, like a seesaw finding its side.
 * Standing (steep): push its top end sideways so it falls over.
 */
function tip(B: Body, params: number[]) {
  const P = B.p, dx = P[3]! - P[0]!, dy = P[4]! - P[1]!, dz = P[5]! - P[2]!, l = Math.sqrt(dx * dx + dz * dz), steep = Math.abs(dy) > 1.4 * l;
  if (steep) {
    const top = dy > 0 ? 3 : 0, sign = hash(B.id, 31 + B.tips) < 0.5 ? -1 : 1, nx = l > 1e-3 ? -dz / l : 1, nz = l > 1e-3 ? dx / l : 0;
    P[top]! += nx * 0.6 * sign; P[top + 2]! += nz * 0.6 * sign;
  } else {
    const mean = params.length ? params.reduce((a, b) => a + b, 0) / params.length : hash(B.id, 37 + B.tips), free = mean >= 0.5 ? 0 : 3;
    P[free + 1]! -= 0.6;
  }
  B.calm = 0; B.tips++;
}

/** One position-based step. sleep = let calm rods fall asleep. Returns how many rods are still awake. */
function step(bodies: Body[], field: ReturnType<typeof interiorField>, sleep: boolean) {
  for (const B of bodies) if (B.awake) for (let e = 0; e < 6; e++) { const v = (B.p[e]! - B.q[e]!) * DAMP - (e % 3 === 1 ? G : 0); B.q[e] = B.p[e]!; B.p[e]! += v; }
  for (let it = 0; it < ITER; it++) {
    for (const B of bodies) { // glass
      if (!B.awake) continue;
      const P = B.p, Q = B.q;
      for (const s of SAMPLES) {
        const x = P[0]! + (P[3]! - P[0]!) * s, y = P[1]! + (P[4]! - P[1]!) * s, z = P[2]! + (P[5]! - P[2]!) * s, rho = Math.sqrt(x * x + z * z);
        const r = field(rho, y), d = r[0]!; if (d >= ROLL_R) continue;
        const ux = rho > 1e-6 ? x / rho : 1, uz = rho > 1e-6 ? z / rho : 0, nx = r[1]! * ux, ny = r[2]!, nz = r[1]! * uz, pen = ROLL_R - d;
        nudge(B, s, nx * pen, ny * pen, nz * pen);
        const dx = (P[0]! - Q[0]!) * (1 - s) + (P[3]! - Q[3]!) * s, dy = (P[1]! - Q[1]!) * (1 - s) + (P[4]! - Q[4]!) * s, dz = (P[2]! - Q[2]!) * (1 - s) + (P[5]! - Q[5]!) * s;
        if (slip(dx, dy, dz, nx, ny, nz, MU_GLASS, pen)) nudge(B, s, FR[0]!, FR[1]!, FR[2]!);
      }
    }
    for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) { // paper on paper
      const A = bodies[i]!, B = bodies[j]!; if (!A.awake && !B.awake) continue;
      const P = A.p, R = B.p, e0 = (P[0]! + P[3]! - R[0]! - R[3]!) / 2, e1 = (P[1]! + P[4]! - R[1]! - R[4]!) / 2, e2 = (P[2]! + P[5]! - R[2]! - R[5]!) / 2, far = 2 * CORE + 2 * ROLL_R;
      if (e0 * e0 + e1 * e1 + e2 * e2 > far * far) continue;
      closest(P, R); const s = CL[0]!, u = CL[1]!;
      const ax = P[0]! + (P[3]! - P[0]!) * s, ay = P[1]! + (P[4]! - P[1]!) * s, az = P[2]! + (P[5]! - P[2]!) * s, bx = R[0]! + (R[3]! - R[0]!) * u, by = R[1]! + (R[4]! - R[1]!) * u, bz = R[2]! + (R[5]! - R[2]!) * u;
      const dx = ax - bx, dy = ay - by, dz = az - bz, dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      // A moving roll wakes a sleeping one it touches: when a support slides away, what rested on it must follow.
      if (A.awake !== B.awake && dist < 2 * ROLL_R + 0.5 && (A.awake ? A : B).move > 0.02) wake(A.awake ? B : A);
      if (dist >= 2 * ROLL_R || dist < 1e-9) continue;
      const nx = dx / dist, ny = dy / dist, nz = dz / dist, pen = 2 * ROLL_R - dist;
      if (pen > WAKE) { wake(A); wake(B); } // a real push wakes a sleeping rod; a graze leaves it as a fixed support
      const wa = A.awake ? (B.awake ? 0.5 : 1) : 0, wb = B.awake ? (A.awake ? 0.5 : 1) : 0;
      nudge(A, s, nx * pen * wa, ny * pen * wa, nz * pen * wa); nudge(B, u, -nx * pen * wb, -ny * pen * wb, -nz * pen * wb);
      const Q = A.q, S = B.q;
      const mx = (P[0]! - Q[0]!) * (1 - s) + (P[3]! - Q[3]!) * s - (R[0]! - S[0]!) * (1 - u) - (R[3]! - S[3]!) * u;
      const my = (P[1]! - Q[1]!) * (1 - s) + (P[4]! - Q[4]!) * s - (R[1]! - S[1]!) * (1 - u) - (R[4]! - S[4]!) * u;
      const mz = (P[2]! - Q[2]!) * (1 - s) + (P[5]! - Q[5]!) * s - (R[2]! - S[2]!) * (1 - u) - (R[5]! - S[5]!) * u;
      if (slip(mx, my, mz, nx, ny, nz, MU_PAPER, pen)) { nudge(A, s, FR[0]!, FR[1]!, FR[2]!, wa); nudge(B, u, FR[0]!, FR[1]!, FR[2]!, -wb); }
    }
    for (const B of bodies) { // rigid rod length
      if (!B.awake) continue;
      const P = B.p, dx = P[3]! - P[0]!, dy = P[4]! - P[1]!, dz = P[5]! - P[2]!, l = Math.sqrt(dx * dx + dy * dy + dz * dz), k = (l - 2 * CORE) / (2 * l);
      P[0]! += dx * k; P[1]! += dy * k; P[2]! += dz * k; P[3]! -= dx * k; P[4]! -= dy * k; P[5]! -= dz * k;
    }
  }
  let awake = 0;
  for (const B of bodies) {
    if (!B.awake) continue;
    let most = 0; for (let e = 0; e < 6; e++) most = Math.max(most, Math.abs(B.p[e]! - B.q[e]!));
    B.move = most; B.calm = most < CALM ? B.calm + 1 : 0;
    if (sleep && B.calm >= CALM_STEPS) { if (!propOrTip(B, bodies, field)) awake++; else { B.awake = false; B.q.set(B.p); } } else awake++;
  }
  return awake;
}
/** Run until every rod is asleep (or a step cap). */
function settle(bodies: Body[], field: ReturnType<typeof interiorField>, cap: number) {
  let steps = 0; while (steps < cap && step(bodies, field, true) > 0) steps++;
  return steps;
}
/** Final pass with nobody asleep, so no roll stays propped on a sleeping one that would really give way. */
export let lastPolish = 0;
function polish(bodies: Body[], field: ReturnType<typeof interiorField>, cap: number) {
  bodies.forEach(wake); let steps = 0;
  while (steps < cap) {
    step(bodies, field, false); steps++;
    if (!bodies.every(B => B.calm >= CALM_STEPS)) continue;
    if (bodies.map(B => propOrTip(B, bodies, field)).every(Boolean)) break;
  }
  bodies.forEach(B => { B.awake = false; B.q.set(B.p); });
  lastPolish = steps; return steps;
}

/** Where note k (drop order) enters, per layout. Depends only on k, so a bigger stage is the smaller pile plus new drops. */
function spawn(layout: Exclude<Layout, 'v10'>, k: number, top: number, seed: number): { c: number[]; d: number[] } {
  const h = (q: number) => hash(k, q + 101 * seed);
  if (layout === 'settle') { // through the neck, tilted, a little off-centre, within ±60° of left-right as it enters
    const [ux, uz] = dir2((h(1) - 0.5) * 1.15), lean = 0.18 + 0.27 * h(2), flat = Math.sqrt(1 - lean * lean);
    return { c: [(h(3) - 0.5) * 12, 18, (h(4) - 0.5) * 12], d: [ux! * flat, -lean, uz! * flat] };
  }
  if (layout === 'scatter') { // spread over the whole floor, crossing directions (never pointing at the camera)
    const ring = Math.sqrt(((k * 0.618034 + 0.27 + 0.37 * seed) % 1)), [px, pz] = dir2(((k * 0.381966 + 0.11 + 0.23 * seed) % 1) * 4.6 - 2.3), r = 12 + 34 * ring;
    const [ux, uz] = dir2((h(5) - 0.5) * 1.15); // within ±60° of left-right: readable from the front
    return { c: [px! * r, top + ROLL_R + 4, pz! * r], d: [ux!, 0, uz!] };
  }
  // nested: two columns of left-right rolls (their outer ends ride up the bowl), each layer in the grooves of the one below:
  // 6 on the floor, 4 in its grooves, 3 bridging the two columns, 2 on top.
  const slots: number[][] = [[-31, -17], [31, -17], [-31, 0], [31, 0], [-31, 17], [31, 17], [-31, -8.5], [31, -8.5], [-31, 8.5], [31, 8.5], [0, -17], [0, 0], [0, 17], [0, -8.5], [0, 8.5]];
  const layer = k < 6 ? 0 : k < 10 ? 1 : k < 13 ? 2 : 3, [sx, sz] = slots[Math.min(k, slots.length - 1)]!;
  // A soft chevron: the two columns lean ±14° toward each other, bridging layers cross them at ±12°, ±4° jitter.
  const lean = sx! < 0 ? -0.125 : sx! > 0 ? 0.125 : (layer % 2 ? 0.105 : -0.105), [ux, uz] = dir2(lean + (h(6) - 0.5) * 0.07);
  return { c: [sx!, top + ROLL_R + 3, sz!], d: [ux!, 0, uz!] };
}
const topOf = (bodies: Body[], floor: number) => bodies.reduce((m, B) => Math.max(m, B.p[1]!, B.p[4]!), floor - ROLL_R) + ROLL_R;
const toRest = (B: Body, i: number): Rest => {
  const P = B.p, dx = P[3]! - P[0]!, dy = P[4]! - P[1]!, dz = P[5]! - P[2]!, l = Math.sqrt(dx * dx + dy * dy + dz * dz);
  return { center: [(P[0]! + P[3]!) / 2, (P[1]! + P[4]!) / 2, (P[2]! + P[5]!) / 2], axis: [dx / l, dy / l, dz / l], spin: hash(i, 9) * Math.PI * 2 };
};
const fromRest = (r: Rest, id = 0) => makeBody([0, 1, 2].map(c => r.center[c]! - r.axis[c]! * CORE), [0, 1, 2].map(c => r.center[c]! + r.axis[c]! * CORE), id);
const settled = new Map<string, Rest[]>();
/** Full settled pile for a layout (index = drop order = note index). */
export function settledPile(layout: Exclude<Layout, 'v10'>, n: number, t: number, seed = 0): Rest[] {
  const key = `${layout}:${n}:${t}:${seed}`, hit = settled.get(key); if (hit) return hit;
  const field = fieldFor(t), floor = jarInterior(t).floor(0), bodies: Body[] = [];
  for (let k = 0; k < n; k++) {
    const { c, d } = spawn(layout, k, topOf(bodies, floor), seed);
    bodies.push(makeBody(c.map((x, i) => x - d[i]! * CORE), c.map((x, i) => x + d[i]! * CORE), k));
    settle(bodies, field, 1500);
  }
  polish(bodies, field, 12000);
  const out = bodies.map(toRest); settled.set(key, out); return out;
}
/** The pile after one note is taken out: the rest re-settle from where they were. */
export function settledWithout(layout: Exclude<Layout, 'v10'>, n: number, t: number, without: number, seed = 0): (Rest | null)[] {
  const all = settledPile(layout, n, t, seed), gone = all[without], bodies = all.map((r, i) => fromRest(r, i)).filter((_, i) => i !== without);
  // Only rolls that leaned on the picked one start moving; they wake whatever they push. The rest stay exactly put.
  if (gone) bodies.forEach((B, k) => { const r = all.filter((_, i) => i !== without)[k]!; B.awake = capsuleClearance(r, gone) < 0.6; });
  settle(bodies, fieldFor(t), 1500); polish(bodies, fieldFor(t), 6000);
  let j = 0; return all.map((_, i) => (i === without ? null : toRest(bodies[j++]!, i)));
}
/** For checks: how far each note moves if gravity keeps acting for `steps` more (0 = perfectly at rest). */
export function drift(rests: Rest[], t: number, steps = 240) {
  const bodies = rests.map(fromRest), start = bodies.map(B => B.p.slice());
  for (let s = 0; s < steps; s++) step(bodies, fieldFor(t), false);
  return bodies.map((B, i) => { let m = 0; for (let e = 0; e < 6; e++) m = Math.max(m, Math.abs(B.p[e]! - start[i]![e]!)); return m; });
}
/** For checks: clearance of a capsule to the glass (≥ 0 = not inside the glass) and to another capsule. */
export function glassClearance(r: Rest, t: number) {
  const f = fieldFor(t); let m = Infinity;
  for (let k = 0; k <= 8; k++) { const u = -CORE + (2 * CORE * k) / 8, x = r.center[0] + r.axis[0] * u, y = r.center[1] + r.axis[1] * u, z = r.center[2] + r.axis[2] * u; m = Math.min(m, f(Math.sqrt(x * x + z * z), y)[0]! - ROLL_R); }
  return m;
}
export function capsuleClearance(a: Rest, b: Rest) {
  const A = fromRest(a).p, B = fromRest(b).p; closest(A, B); const s = CL[0]!, u = CL[1]!;
  const e0 = A[0]! + (A[3]! - A[0]!) * s - B[0]! - (B[3]! - B[0]!) * u, e1 = A[1]! + (A[4]! - A[1]!) * s - B[1]! - (B[4]! - B[1]!) * u, e2 = A[2]! + (A[5]! - A[2]!) * s - B[2]! - (B[5]! - B[2]!) * u;
  return Math.sqrt(e0 * e0 + e1 * e1 + e2 * e2) - 2 * ROLL_R;
}

// Precomputed piles (gen-pile-table): the drop takes 10–1700 ms and a re-settle after a pick up to ~300 ms in Node,
// too slow for a phone at the moment of picking. Whoever ships a layout registers its table; anything missing is computed.
type Table = Record<string, number[]>; // `${layout}:${n}:${t}:${without}` → [cx, cy, cz, ax, ay, az] per remaining note (`…:seed` → [seed])
let table: Table = {};
export const registerPileTable = (t: Table) => { table = { ...table, ...t }; };
const decode = (flat: number[], n: number, without: number): (Rest | null)[] => {
  let j = 0; return Array.from({ length: n }, (_, i) => {
    if (i === without) return null;
    const f = flat.slice(j * 6, j * 6 + 6); j++;
    return { center: [f[0]!, f[1]!, f[2]!], axis: [f[3]!, f[4]!, f[5]!], spin: hash(i, 9) * Math.PI * 2 };
  });
};
export const encode = (rests: (Rest | null)[]) => rests.flatMap(r => (r ? [...r.center.map(v => Math.round(v * 100) / 100), ...r.axis.map(v => Math.round(v * 1e4) / 1e4)] : []));
/** Rest poses for a layout (index = note index; `without` = the picked note, left out and the rest re-settled). */
export function pileFor(layout: Layout, n: number, t: number, without = -1): (Rest | null)[] {
  if (layout === 'v10') return computePile(n, t, without);
  const hit = table[`${layout}:${n}:${t}:${without}`];
  if (hit) return decode(hit, n, without);
  return without >= 0 && without < n ? settledWithout(layout, n, t, without) : settledPile(layout, n, t); // lab only (e.g. another glass thickness)
}

/** A hand can choose from several EXPOSED upper-layer rolls, not always the single highest.
 * Only the visible note is representational: the randomly selected diary is chosen separately.
 * Limit candidates to the upper 12 world units and never try to pull a deep, buried roll.
 */
export function reachableRolls(rests: readonly (Rest | null)[]): number[] {
  const visible = rests.flatMap((r, i) => r ? [{
    i, top: r.center[1] + Math.abs(r.axis[1]) * CORE + ROLL_R,
  }] : []).sort((a, b) => b.top - a.top || a.i - b.i);
  if (!visible.length) return [];
  const ceiling = visible[0]!.top;
  let choices = visible.filter(p => p.top >= ceiling - 12).slice(0, 4);
  // Two visibly accessible candidates make the first few rediscoveries less repetitive.
  if (choices.length < Math.min(2, visible.length)) choices = visible.slice(0, Math.min(2, visible.length));
  return choices.map(p => p.i).sort((a, b) => a - b);
}
export function chosenExposedRoll(rests: readonly (Rest | null)[], drawIndex: number): number {
  const choices = reachableRolls(rests);
  if (!choices.length) return -1;
  return choices[((drawIndex % choices.length) + choices.length) % choices.length]!;
}

/** The B pile as the 3D camera sees it, in the V10 SVG frame (viewBox 320×330, world y = 165 − svgY), so the SVG
 * fallback draws the same pile as the 3D jar. lift: the roll taken out; the others then settle into the table's pile
 * without it, as in 3D. persp: the chosen rim's ellipse ratio, i.e. the 3D camera elevation (scene.ts frameCamera). */
export function svgPile(n: number, lift = -1, t = 3.5, persp = 0.16) {
  const D = 1500, e = Math.asin(Math.min(0.5, Math.max(0.05, persp))), ce = Math.cos(e), se = Math.sin(e);
  const view = (p: number[]) => { const s = D / (D - (p[1]! * se + p[2]! * ce)); return [160 + p[0]! * s, 165 - (p[1]! * ce - p[2]! * se) * s]; };
  const pose = (r: Rest) => {
    const a = view(r.center.map((c, k) => c - r.axis[k]! * CORE)), b = view(r.center.map((c, k) => c + r.axis[k]! * CORE)), m = view(r.center);
    let rot = (Math.atan2(b[1]! - a[1]!, b[0]! - a[0]!) * 180) / Math.PI;
    if (rot > 90) rot -= 180; else if (rot <= -90) rot += 180;
    return [m[0]!, m[1]!, rot];
  };
  const all = pileFor('nested', n, t), left = lift >= 0 ? pileFor('nested', n, t, lift) : all;
  const positions = all.map(r => pose(r!)), after = left.map((r, i) => (r ? pose(r) : positions[i]!));
  const depth = (r: Rest) => r.center[1] * se + r.center[2] * ce; // towards the camera: drawn later
  const order = all.map((_, i) => i).sort((i, j) => depth(all[i]!) - depth(all[j]!));
  const settle = (i: number, ms: number) => { const k = Math.min(1, Math.max(0, (ms - 300) / 550)), s = k * k * (3 - 2 * k); return positions[i]!.map((v, c) => v + (after[i]![c]! - v) * s); };
  return { positions, order, settle };
}

/** For checks: per note, the support parameters and whether they straddle its centre of mass. */
export function support(rests: Rest[], t: number) {
  const bodies = rests.map((r, i) => fromRest(r, i)), f = fieldFor(t);
  return bodies.map(B => { const s = supportParams(B, bodies, f); return { params: s, propped: straddles(s) }; });
}

/** The checks a pile must pass (the table generator keeps the first seed whose every pile passes; tests re-run them). */
export function checkPile(rests: Rest[], t: number) {
  const fails: string[] = [], sup = support(rests, t), dr = drift(rests, t);
  rests.forEach((r, i) => {
    const glass = glassClearance(r, t), others = rests.filter((_, j) => j !== i).map(o => capsuleClearance(r, o)), near = Math.min(glass, ...others);
    if (glass < -0.5) fails.push(i + ': in the glass ' + glass.toFixed(2));
    if (others.some(c => c < -0.5)) fails.push(i + ': through another roll ' + Math.min(...others).toFixed(2));
    if (near > 0.4) fails.push(i + ': floating ' + near.toFixed(2));
    if (!sup[i]!.propped) fails.push(i + ': not supported on both sides of its centre [' + sup[i]!.params.map(x => x.toFixed(2)).join(' ') + ']');
    if (dr[i]! > 1) fails.push(i + ': not at rest, moves ' + dr[i]!.toFixed(2) + ' px');
  });
  return fails;
}

/** Share of a roll's length the front camera sees (≈ 9° above): 1 = lying across the view, → 0 = pointing at the camera. */
export function screenLength(r: Rest) { const e = 0.16, c = Math.sqrt(1 - e * e); return Math.sqrt(r.axis[0] * r.axis[0] + (r.axis[1] * c - r.axis[2] * e) * (r.axis[1] * c - r.axis[2] * e)); }
