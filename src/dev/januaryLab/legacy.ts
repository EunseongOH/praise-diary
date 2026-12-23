/**
 * Comparison only: M4 and M5 (v0.9) and M6 Luminous Weave (v0.9.1), ported from the study HTML onto the new engine's slots and
 * frame, so old and new motion can be compared on the same renderer at the same time. tests/january-lab checks every glyph against
 * the original files. Not imported by src/graphics/sheep. C1–C4 keep the v0.9 material; C5+ are lit by the new lighting.
 */
import { OUTLINES, SLOTS, SUN_X, SUN_Y, TAU, clamp, hash, mix, slotAt, smooth, type Kind, type Slot } from '../../graphics/sheep/geometry';
import { V9, hexLab, labRgb, lightFrame, materialOf, paletteTable } from '../../graphics/sheep/lighting';
import { sortFrame, type Frame } from '../../graphics/sheep/motion/frame';
import type { Sculpture, View } from '../../graphics/sheep/sculpture';

/** the studies' own slots: the new engine's reshaped legs (refine.ts) are not part of them */
const raws = new WeakMap<Sculpture, Slot[]>();
const rawOf = (sc: Sculpture) => { let r = raws.get(sc); if (!r) raws.set(sc, (r = sc.glyphs.map(g => slotAt(g.slot)))); return r; };

export type LegacyId = 'M4' | 'M5' | 'M6';
const CELL = 15, ORDER = OUTLINES.map(([k]) => k);
type Orbit = { phase: number; speed: number; dir: number; rx: number; ry: number; radii: number[] };
type Flow = { points: number[][]; period: number };
type Weave = { rx: number; ry: number; seed: number; period: number; dir: number; radii: number[] };
type Plan = { cells: Map<string, Slot[]>; orbits: Map<number, Orbit>; flows: Map<number, Flow>; weaves: Map<number, Weave> };
let paths: Path2D[] = []; let g: CanvasRenderingContext2D;
const setup = () => { if (paths.length) return; paths = OUTLINES.map(([, d]) => new Path2D(d)); g = document.createElement('canvas').getContext('2d')!; };

function inside(s: Slot, x: number, y: number, r = 0) {
  const k = ORDER.indexOf(s.kind); if (k < 0) return false;
  for (const [dx, dy] of [[0, 0], [-r, 0], [r, 0], [0, -r], [0, r]] as const) { if (!g.isPointInPath(paths[k]!, x + dx, y + dy)) return false; for (let h = k + 1; h < paths.length; h++) if (g.isPointInPath(paths[h]!, x + dx, y + dy)) return false; }
  return true;
}
function clear(plan: Plan, s: Slot, x: number, y: number) {
  if (!inside(s, x, y, s.size * 0.34)) return false;
  const ix = Math.floor(x / CELL), iy = Math.floor(y / CELL);
  for (let i = ix - 1; i <= ix + 1; i++) for (let j = iy - 1; j <= iy + 1; j++) for (const p of plan.cells.get(i + ',' + j) ?? []) if (Math.hypot(p.x - x, p.y - y) < s.size * 0.3 + p.size * 0.39 + 1.1) return false;
  return true;
}
const flowField = (x: number, y: number, t: number): [number, number] => { const a = x * 0.023 + y * 0.013 + t * 0.2, b = y * 0.029 - x * 0.016 - t * 0.16, c = x * 0.011 - y * 0.017 + t * 0.12; return [5.2 * Math.cos(a) + 4.4 * Math.cos(b) - 2.5 * Math.sin(c), -9.2 * Math.cos(a) + 2.4 * Math.cos(b) - 1.6 * Math.sin(c)]; };

// v0.9.1 clearance field: 360 grid, antialiased fill coverage > 0, two-pass chamfer
const fieldCache = new Map<string, Float32Array>();
function field(kind: Kind | 'sheep') {
  let f = fieldCache.get(kind); if (f) return f;
  const S = 360, c = document.createElement('canvas'); c.width = c.height = S; const q = c.getContext('2d', { willReadFrequently: true })!; q.scale(0.5, 0.5); q.fillStyle = '#fff';
  if (kind === 'sheep') for (const p of paths) q.fill(p); else { const k = ORDER.indexOf(kind); q.fill(paths[k]!); q.globalCompositeOperation = 'destination-out'; for (const p of paths.slice(k + 1)) q.fill(p); }
  const d = q.getImageData(0, 0, S, S).data, D = Math.SQRT2;
  const dist = (want: boolean) => { const o = new Float32Array(S * S); for (let i = 0; i < o.length; i++) o[i] = !!d[i * 4 + 3] === want ? 1e4 : 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x; let v = o[i]!; if (x) v = Math.min(v, o[i - 1]! + 1); if (y) { v = Math.min(v, o[i - S]! + 1); if (x) v = Math.min(v, o[i - S - 1]! + D); if (x < S - 1) v = Math.min(v, o[i - S + 1]! + D); } o[i] = v; }
    for (let y = S - 1; y >= 0; y--) for (let x = S - 1; x >= 0; x--) { const i = y * S + x; let v = o[i]!; if (x < S - 1) v = Math.min(v, o[i + 1]! + 1); if (y < S - 1) { v = Math.min(v, o[i + S]! + 1); if (x) v = Math.min(v, o[i + S - 1]! + D); if (x < S - 1) v = Math.min(v, o[i + S + 1]! + D); } o[i] = v; }
    return o; };
  const a = dist(true), b = dist(false); f = a.map((v, i) => (v - b[i]!) * 2); fieldCache.set(kind, f); return f;
}
function at(f: Float32Array, x: number, y: number) { const S = 360, X = clamp(x / 2 - 0.5, 0, S - 1), Y = clamp(y / 2 - 0.5, 0, S - 1), ix = Math.floor(X), iy = Math.floor(Y), jx = Math.min(S - 1, ix + 1), jy = Math.min(S - 1, iy + 1); return mix(mix(f[iy * S + ix]!, f[iy * S + jx]!, X - ix), mix(f[jy * S + ix]!, f[jy * S + jx]!, X - ix), Y - iy); }

const plans = new WeakMap<Sculpture, Plan>();
function planOf(sc: Sculpture): Plan {
  const hit = plans.get(sc); if (hit) return hit;
  setup();
  const plan: Plan = { cells: new Map(), orbits: new Map(), flows: new Map(), weaves: new Map() }, drift = rawOf(sc).filter(s => s.particle);
  for (const s of rawOf(sc)) if (!s.particle && !s.ghost) { const k = Math.floor(s.x / CELL) + ',' + Math.floor(s.y / CELL); plan.cells.set(k, [...(plan.cells.get(k) ?? []), s]); }
  for (const s of drift) {
    const rx = 6 + hash(s.id, 34) * 13, ry = 5 + hash(s.id, 35) * 10, radii = Array.from({ length: 24 }, (_, i) => { const a = (i * TAU) / 24, dx = Math.cos(a) * rx * 1.5, dy = Math.sin(a) * ry * 1.5; let ok = 0; for (let k = 1; k <= 12; k++) { const f = k / 12; if (!clear(plan, s, s.x + dx * f, s.y + dy * f)) break; ok = f; } return ok; });
    plan.orbits.set(s.id, { phase: hash(s.id, 31) * TAU, speed: 0.00022 + hash(s.id, 32) * 0.00022, dir: hash(s.id, 33) > 0.5 ? 1 : -1, rx, ry, radii: radii.map((v, i) => Math.min(v, radii[(i + 23) % 24]! * 0.65 + v * 0.35, radii[(i + 1) % 24]! * 0.65 + v * 0.35)) });
  }
  for (const s of drift) {
    const seed = hash(s.id, 66) * TAU, period = 18 + hash(s.id, 67) * 20, N = 96, dt = period / N, points = [[0, 0, 0]], max = 16 + hash(s.id, 68) * 32; let x = 0, y = 0, vx = 0, vy = 0;
    for (let i = 1; i <= N; i++) {
      const time = i * dt, [fx, fy] = flowField(s.x + x + seed * 9, s.y + y, time + seed * 3), back = smooth((i / N - 0.7) / 0.3);
      vx = (vx + (fx - x * 0.25) * dt * 0.55) * 0.86; vy = (vy + (fy - y * 0.25) * dt * 0.55) * 0.86; let nx = x + vx * dt, ny = y + vy * dt; const d = Math.hypot(nx, ny); if (d > max) { nx *= max / d; ny *= max / d; }
      if (!clear(plan, s, s.x + nx, s.y + ny)) { const good = [[x + vy * dt * 0.85, y - vx * dt * 0.85], [x - vy * dt * 0.85, y + vx * dt * 0.85], [x * 0.85, y * 0.85]].find(([a, b]) => clear(plan, s, s.x + a!, s.y + b!)); [nx, ny] = (good as [number, number] | undefined) ?? [x, y]; vx *= 0.45; vy *= 0.45; }
      x = nx; y = ny; let ax = x * (1 - back), ay = y * (1 - back); if (!clear(plan, s, s.x + ax, s.y + ay)) { ax = 0; ay = 0; }
      points.push([ax, ay, Math.sin((time / period) * TAU + seed) * 16 * (1 - back) * smooth(i / 8)]);
    }
    points[N] = [0, 0, 0]; plan.flows.set(s.id, { points, period });
    const f = field(s.kind), wx = 24 + hash(s.id, 101) * 36, wy = 19 + hash(s.id, 102) * 29, margin = Math.max(3, s.size * 0.68), radii = Array.from({ length: 64 }, (_, i) => { const a = (i * TAU) / 64, dx = Math.cos(a) * wx, dy = Math.sin(a) * wy; let ok = 0; for (let k = 1; k <= 32; k++) { const q = k / 32; if (at(f, s.x + dx * q, s.y + dy * q) < margin) break; ok = q; } return ok; });
    plan.weaves.set(s.id, { rx: wx, ry: wy, seed: hash(s.id, 100) * TAU, period: 11 + hash(s.id, 103) * 18, dir: hash(s.id, 104) > 0.5 ? 1 : -1, radii: radii.map((r, i) => Math.min(r, radii[(i + 63) % 64]!, radii[(i + 1) % 64]!)) });
  }
  plans.set(sc, plan); return plan;
}
type P = { x: number; y: number; z: number; rot: number };
function orbitPose(plan: Plan, s: Slot, t: number, amount: number): P {
  const p = plan.orbits.get(s.id)!, a = t * p.speed * p.dir + p.phase, flow = Math.sin(s.y * 0.025 + t * 0.00013) + Math.cos(s.x * 0.021 - t * 0.00011);
  const dx = (Math.cos(a) * p.rx + Math.sin(a * 0.59 + p.phase) * 3 + flow * 1.8) * amount, dy = (Math.sin(a) * p.ry + Math.cos(a * 0.71 + p.phase) * 2 - flow * 1.2) * amount;
  const q = ((Math.atan2(dy / p.ry, dx / p.rx) + TAU) % TAU) / TAU * 24, i = Math.floor(q), u = q - i, e = u * u * (3 - 2 * u), f = p.radii[i]! * (1 - e) + p.radii[(i + 1) % 24]! * e;
  let k = Math.min(1, (1.38 * f) / Math.max(0.001, Math.hypot(dx / p.rx, dy / p.ry)));
  if (!clear(plan, s, s.x + dx * k, s.y + dy * k)) k *= 0.72; if (!clear(plan, s, s.x + dx * k, s.y + dy * k)) k = 0;
  return { x: s.x + dx * k, y: s.y + dy * k, z: Math.sin(a * 0.81) * 9 * amount, rot: Math.sin(a * 0.63) * 0.24 * amount };
}
function flowPose(plan: Plan, s: Slot, t: number, a: number): P {
  const p = plan.flows.get(s.id)!, u = ((((t / 1000 / p.period + hash(s.id, 69)) % 1) + 1) % 1) * (p.points.length - 1), i = Math.floor(u), f = smooth(u - i), p0 = p.points[i]!, p1 = p.points[i + 1]!, q = orbitPose(plan, s, t * 0.91, a);
  const dx = mix(p0[0]!, p1[0]!, f) * a * 0.65 + (q.x - s.x) * 0.65, dy = mix(p0[1]!, p1[1]!, f) * a * 0.65 + (q.y - s.y) * 0.65; let k = 1;
  for (let j = 0; j < 5 && !clear(plan, s, s.x + dx * k, s.y + dy * k); j++) k *= 0.65; if (!clear(plan, s, s.x + dx * k, s.y + dy * k)) k = 0;
  return { x: s.x + dx * k, y: s.y + dy * k, z: mix(p0[2]!, p1[2]!, f) * a * 1.5 + q.z * 1.1, rot: q.rot * 0.9 };
}
function weavePose(plan: Plan, s: Slot, t: number, k: number): P {
  const p = plan.weaves.get(s.id)!, n = p.radii.length, a = ((t / 1000) * TAU) / p.period * p.dir + p.seed, angle = a + 0.55 * Math.sin(a * 0.43 + p.seed) + 0.28 * Math.sin(s.x * 0.026 + s.y * 0.019 + t * 0.00019), q = ((((angle % TAU) + TAU) % TAU) / TAU) * n, i = Math.floor(q), v = smooth(q - i);
  const r = mix(p.radii[i]!, p.radii[(i + 1) % n]!, v) * 0.87 * Math.min(1, k), pulse = 0.77 + 0.23 * Math.sin(a * 0.61 + p.seed), dx = Math.cos(angle) * p.rx * r * pulse, dy = Math.sin(angle) * p.ry * r * pulse;
  let x = s.x + dx, y = s.y + dy; const d = at(field(s.kind), x, y), margin = Math.max(3, s.size * 0.68); if (d < margin) { const f = clamp(d / margin); x = s.x + dx * f; y = s.y + dy * f; }
  return { x, y, z: -10 + Math.sin(a * 0.84 + p.seed) * 18 * Math.min(1.4, k), rot: Math.sin(a * 0.7 + p.seed) * 0.29 * Math.min(1, k) };
}
function railGap(plan: Plan, x: number, y: number) { const ix = Math.floor(x / CELL), iy = Math.floor(y / CELL); let d = 24; for (let i = ix - 2; i <= ix + 2; i++) for (let j = iy - 2; j <= iy + 2; j++) for (const p of plan.cells.get(i + ',' + j) ?? []) if (p.layer === 2) d = Math.min(d, Math.hypot(p.x - x, p.y - y) - p.size * 0.4); return d; }

const inkCache = new Map<string, number[]>();
function material(s: Slot, id: keyof typeof V9, z: number, normal: number, light: number, phase: number, power: number) {
  const p = V9[id], sun = s.kind === 'sun', main = s.layer === 2; let a: string, b: string, f: number;
  if (sun) { a = p[4]; b = p[5]; f = (s.role === 'ring' ? 0.48 : 0.23) + light * 0.27; } else if (s.kind === 'horn') { a = p[1]; b = p[3]; f = 0.68; } else if (s.particle) { a = p[0]; b = p[3]; f = 0.4 + clamp((z + 8) / 85) * 0.38; }
  else if (main) { a = p[1]; b = p[2]; f = 0.2 + hash(s.group, 71) * 0.43; } else { a = p[0]; b = p[2]; f = 0.24 + clamp((z + 10) / 83) * 0.6; }
  if (id === 'C4') {
    if (sun) f = s.role === 'ring' ? 0.28 + hash(s.group, 77) * 0.43 : 0.15 + hash(s.group, 78) * 0.25; else if (s.kind === 'horn') { a = '#E9886C'; b = '#FFE1B1'; f = 0.43 + hash(s.group, 79) * 0.25; }
    else if (s.particle) { a = '#BD5476'; b = '#FFC69B'; f = 0.32 + clamp((z + 20) / 85) * 0.48; } else if (main) { a = s.role === 'contour' ? '#FA5A61' : '#F94E53'; b = s.role === 'contour' ? '#FFB18B' : '#FF9D78'; f = 0.18 + hash(s.group, 71) * 0.52; } else { a = '#AA315D'; b = '#FFB58C'; f = 0.15 + clamp((z + 15) / 82) * 0.76; }
  }
  const qf = Math.round(clamp(f) * 20) / 20, ql = Math.round(light * 16) / 16, qn = Math.round(normal * 12) / 12, qp = Math.round(phase * 8) / 8, key = [a, b, qf, ql, qn, qp, power, sun].join('|'); let c = inkCache.get(key);
  if (!c) { const A = hexLab(a), B = hexLab(b), v = A.map((q, i) => mix(q, B[i]!, qf)) as [number, number, number]; if (!sun) { v[0] = clamp(v[0] + power * (ql * 0.065 + qn * 0.025) + qp * 0.012, 0.5, 0.93); v[2] += power * ql * 0.018; } else v[0] = clamp(v[0] + qp * 0.027, 0.65, 0.97); c = labRgb(v); inkCache.set(key, c); }
  return c;
}

const PERIODS = [58, 82, 108, 144, 190];
export function legacyCompose(id: LegacyId) {
  return (sc: Sculpture, seconds: number, v: View): Frame => {
    const plan = planOf(sc), f = sc.frame, t = seconds * 1000, amp = v.still ? 0 : id === 'M5' ? 1.35 : id === 'M6' ? 1.18 : 1, weave = id === 'M6', hasSun = rawOf(sc).some(s => s.kind === 'sun'), old = v.palette in V9 ? (v.palette as keyof typeof V9) : null;
    rawOf(sc).forEach((s, i) => {
      const sun = s.kind === 'sun', phase = t * 0.00038 + s.group * 0.81 + s.t * 1.6; let x = s.x, y = s.y, z = s.z, rot = s.rot, alpha = s.ghost ? 0 : s.alpha, normal = 0;
      if (amp && s.particle) { const q = (weave ? weavePose : flowPose)(plan, s, t, amp * v.params.particles); x = q.x; y = q.y; z += q.z; rot += q.rot; if (weave) { const near = smooth((railGap(plan, x, y) + 1) / 11); alpha *= 0.3 + 0.7 * near; z -= 10 * (1 - near); } }
      if (amp && !s.particle && !sun) {
        const k = amp * (s.side ? v.params.ribbon : v.params.structure);
        if (s.side) { const th = t * (0.00024 + hash(s.group, 72) * 0.00021) + s.group * 0.81 + s.t * 1.7, off = s.side * s.radius * (Math.cos(th) - 1) * k * (weave ? 0.8 : 1); x += s.nx * off; y += s.ny * off; z += Math.sin(th) * (weave ? 34 : 25) * k; rot += Math.sin(th) * 0.085 * k; normal = Math.sin(th); alpha *= weave ? 0.62 + 0.38 * (0.5 + 0.5 * normal) : 0.77 + 0.23 * (0.5 + 0.5 * normal); }
        else { const w = (s.role === 'contour' ? 1.2 : s.kind === 'body' || s.kind === 'cap' ? 2.6 : 0.6) * k; x += s.nx * w * Math.sin(phase); y += s.ny * w * Math.sin(phase) + Math.sin(t * 0.0007 + s.x * 0.014 + s.y * 0.008) * k * 0.9; z += Math.cos(phase) * 6.8 * k; rot += Math.sin(phase) * 0.038 * k; }
      }
      if (amp && sun) {
        const k = amp * v.params.solar, dx = x - SUN_X, dy = y - SUN_Y, r = Math.hypot(dx, dy);
        if (s.ring) { const ring = clamp(Math.round((s.len / TAU - 45) / 20), 0, 4), a = ((t / 1000) * TAU) / PERIODS[ring]! * (ring % 2 ? -1 : 1) * k, rr = 1 + Math.sin(phase) * 0.012 * k; x = SUN_X + (dx * Math.cos(a) - dy * Math.sin(a)) * rr; y = SUN_Y + (dx * Math.sin(a) + dy * Math.cos(a)) * rr; rot += a; z += Math.sin(phase) * 10 * k; }
        else { const a = Math.atan2(dy, dx), o = Math.sin(t * 0.0008 - r * 0.08 + s.group * 0.4) * 4 * k; x += Math.cos(a) * o; y += Math.sin(a) * o; z += Math.cos(phase) * 8 * k; }
      }
      const p = amp ? clamp((seconds - sc.born[i]! - (s.group % 7) * 0.025 - (s.id % 5) * 0.014) / 1.25) : 1, ease = 1 - (1 - p) ** 3, dir = sun ? Math.atan2(y - 198, x - 484) : Math.atan2(y - 410, x - 365);
      if (weave && s.particle) { x = mix(s.x, x, ease); y = mix(s.y, y, ease); } else { x -= Math.cos(dir) * (1 - ease) * 16; y -= Math.sin(dir) * (1 - ease) * 16; } z -= (1 - ease) * 12;
      if (sun && !s.ghost) {
        if (weave) alpha *= smooth((-at(field('sheep'), x, y) - s.size * 0.2) / (s.size * 0.95));
        else if (paths.some(q => g.isPointInPath(q, x, y))) alpha = 0; else for (const w of [2.4, 0.8]) { g.lineWidth = s.size * w; if (paths.some(q => g.isPointInStroke(q, x, y))) alpha *= 0.74; }
      }
      if (s.particle && !inside(s, x, y, s.size * 0.24)) { x = s.x; y = s.y; }
      if (!sun && s.side && !inside(s, x, y, 1)) { x = mix(x, s.x, 0.75); y = mix(y, s.y, 0.75); if (!inside(s, x, y, 0)) { x = s.x; y = s.y; } }
      const dx = SUN_X - x, dy = SUN_Y - y, d = Math.hypot(dx, dy), light = hasSun ? Math.max(0, 1 - d / 460) : 0.14, n = clamp((s.snx * dx + s.sny * dy) / Math.max(1, d) + 0.4 + normal * 0.27), glint = v.still ? 0 : Math.sin(t * 0.0006 + s.group * 0.3 - s.t * 4);
      f.x[i] = x; f.y[i] = y; f.z[i] = z; f.rot[i] = rot; f.squash[i] = 1; f.size[i] = s.size * (680 / (680 - z)) * (s.particle ? 1.02 : 1); f.alpha[i] = clamp(ease * alpha * (s.particle ? 0.93 : 1));
      f.nx[i] = s.snx; f.ny[i] = s.sny; f.nz[i] = s.snz; f.glow[i] = 0;
      if (old) { const c = material(s, old, z, n, light, glint, v.light); f.rgb[i * 3] = c[0]!; f.rgb[i * 3 + 1] = c[1]!; f.rgb[i * 3 + 2] = c[2]!; }
    });
    if (!old) lightFrame(f, Uint8Array.from(rawOf(sc), materialOf), paletteTable(v.palette), clamp((sc.stages - 9) / 5), v.light);
    sortFrame(f, sc.sun); return f;
  };
}
export const LEGACY_SLOTS = SLOTS.filter(s => !s.ghost).length;
