/**
 * January "red sheep and sun" — sculpture data. Pure (no DOM), so it runs in Node tests and gives the same result on every device.
 * Two baked tables, one index space: slots.json (v0.9.1 study: the sun of every engine, and the old sheep that only the M4–M6
 * ports still draw) and sheep.json (the fleece of curled tufts, scripts/bake-january-sheep.mjs). Nothing here is painted as an outline.
 * World units: the 720 × 720 design square of the study.
 */
import study from './slots.json';
import fleece from './sheep.json';

export const WORLD = 720, SUN_X = 484, SUN_Y = 198, RINGS = [45, 63, 82, 103, 124] as const;
export const TAU = Math.PI * 2;
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (x: number) => { const v = clamp(x); return v * v * (3 - 2 * v); };
/** deterministic 0…1, the same function as every earlier study (so ids keep their character) */
export const hash = (a: number, b = 0) => { const n = Math.sin(a * 127.1 + b * 311.7 + 19.3) * 43758.5453; return n - Math.floor(n); };

export type Kind = 'leg' | 'body' | 'face' | 'ear' | 'cap' | 'horn' | 'sun';
export type Role = '' | 'detail' | 'contour' | 'curl' | 'ring' | 'ray';
export type Slot = {
  /** index in SLOTS */ i: number; id: number; x: number; y: number; rot: number; size: number; alpha: number;
  kind: Kind; role: Role; layer: number; group: number; stage: number;
  /** curve frame: normal, position 0…1 along the curve, curve length */ nx: number; ny: number; t: number; len: number;
  /** auxiliary band: which side of its centre line it rests on (0 = not a band) and how far */ side: number; radius: number;
  reserve: boolean; particle: boolean; ring: boolean; ghost: boolean;
  /** free-flying glyph of a record date after the 15th (AIR), never part of the form */ air: boolean;
  /** the sheep in use (false: the sun and the old study sheep) */ fleece: boolean;
  /** the day a tuft in front covers this letter (0 = never) */ until: number;
  /** resting depth and the surface normal of the rounded body */ z: number; snx: number; sny: number; snz: number;
};

type Table = Omit<typeof study, 'id' | 'source' | 'count'>;
const read = (table: Table, i: number, index: number, id: number, until: number, own: boolean): Slot => {
  const at = (k: Exclude<keyof Table, 'kinds' | 'roles' | 'kind' | 'role'>) => table[k][i]!;
  const kind = table.kinds[table.kind[i]!] as Kind, flags = at('flags'), layer = at('layer'), x = at('x'), y = at('y');
  const u = (x - 375) / 242, v = (y - 405) / 150, dome = Math.sqrt(Math.max(0, 1 - u * u - v * v));
  const surface = kind === 'sun' ? -25 : kind === 'body' ? 8 + 32 * dome : kind === 'cap' ? 24 : kind === 'horn' ? 21 : kind === 'face' ? 18 : kind === 'ear' ? 22 : 6;
  const snx = kind === 'body' ? u * 0.72 : 0, sny = kind === 'body' ? v * 0.72 : 0;
  return {
    i: index, id, x, y, rot: at('rot'), size: at('size'), alpha: at('alpha'), kind, role: table.roles[table.role[i]!] as Role, layer, group: at('group'), stage: at('stage'),
    nx: at('nx'), ny: at('ny'), t: at('t'), len: at('len'), side: at('side'), radius: at('radius'),
    reserve: !!(flags & 1), particle: !!(flags & 2), ring: !!(flags & 4), ghost: !!(flags & 8), air: false, fleece: own, until,
    z: surface + (layer === 2 ? 4 : layer === 3 ? 5 : layer === 1 ? -3 : -8), snx, sny, snz: Math.sqrt(Math.max(0.1, 1 - snx * snx - sny * sny)),
  };
};
const OLD = study.id.length;
export const SLOTS: readonly Slot[] = [...study.id.map((id, i) => read(study, i, i, id, 0, false)), ...fleece.x.map((_, i) => read(fleece, i, OLD + i, 20001 + i, fleece.until[i]!, true))];
/** drawn by the engine in use: the fleece and the sun */
export const DRAWN: readonly Slot[] = SLOTS.filter(s => s.fleece || s.kind === 'sun');
export const EYE_SLOT = OLD + fleece.eye;
export const STAGES = Math.max(...SLOTS.map(s => s.stage));

/**
 * 15일 이후 'flurry' study: each later record date owns AIR_PER glyphs that fly around the finished sheep and sun.
 * Every third one circles the sun (gold, always behind the sheep); the rest circle the sheep in depth. The rest pose is
 * on the orbit, so the still picture shows them too. Phases follow the golden angle, so any count spreads evenly.
 */
export const AIR_DAYS = 16, AIR_PER = 36, AIR_BASE = SLOTS.length;
export const AIR: readonly Slot[] = Array.from({ length: AIR_DAYS * AIR_PER }, (_, k) => {
  const d = Math.floor(k / AIR_PER), j = k % AIR_PER, sun = j % 3 === 0, id = 900000 + k, phase = ((k * 0.618034) % 1) * TAU;
  const { cx, cy, ax, ay, depth } = orbitOf(sun, d, id), a = phase;
  return {
    i: AIR_BASE + k, id, x: cx + ax * Math.cos(a), y: cy + ay * Math.sin(a), rot: (hash(id, 3) - 0.5) * 0.9, size: 10 + 3.5 * hash(id, 4), alpha: 0.62 + 0.3 * hash(id, 5),
    kind: sun ? 'sun' : 'body', role: sun ? 'ray' : '', layer: 1, group: id, stage: 0, nx: 0, ny: 0, t: j / AIR_PER, len: phase, side: 0, radius: 0,
    reserve: false, particle: false, ring: false, ghost: false, air: true, fleece: false, until: 0, z: depth * Math.sin(a), snx: 0, sny: 0, snz: 1,
  };
});
/** orbit of an AIR glyph: centre, radii, depth reach. Later dates fly a little wider. */
export function orbitOf(sun: boolean, d: number, id: number) {
  const r = 1 + 0.02 * (d % 4) + 0.03 * hash(id, 6); // the sun's orbit passes outside its rays; the sheep's passes below its feet
  return sun ? { cx: SUN_X, cy: SUN_Y, ax: 184 * r, ay: 168 * r, depth: 40 } : { cx: 360, cy: 445, ax: 305 * r, ay: 185 * r, depth: 75 };
}
export const slotAt = (i: number) => (i < AIR_BASE ? SLOTS[i]! : AIR[i - AIR_BASE]!);

/** Silhouettes, back to front (several shapes may share a kind). Constraints for motion and occlusion only. */
export const OUTLINES = fleece.outlines as unknown as readonly (readonly [Kind, string])[];
/** the study sheep's, for its ports */
export const STUDY_OUTLINES: readonly (readonly [Kind, string])[] = [
  ['leg', 'M219 515 Q220 539 207 601 L238 601 Q252 564 253 527 Z M275 535 Q276 566 264 610 L294 610 Q309 570 307 536 Z M477 529 Q480 568 466 609 L496 609 Q512 572 510 531 Z M530 509 Q539 554 520 600 L550 600 Q565 565 559 515 Z'],
  ['body', 'M183 326 C162 300 179 275 212 283 C217 256 250 249 274 272 C290 248 325 251 342 278 C365 256 397 262 412 285 C442 265 474 277 483 300 C513 283 548 301 552 325 C582 323 604 350 591 375 C621 390 620 423 601 438 C620 463 603 492 575 496 C577 525 550 542 526 534 C515 562 479 568 459 548 C438 570 406 568 390 550 C368 573 333 568 318 550 C293 570 265 557 253 541 C224 552 197 535 192 512 C160 509 145 482 156 457 C127 439 128 405 153 390 C133 365 151 337 183 326 Z'],
  ['face', 'M192 290 Q150 281 130 306 Q111 332 88 348 Q71 366 90 386 Q110 406 139 402 Q168 399 180 375 Q192 357 209 337 Z'],
  ['ear', 'M165 308 Q126 278 117 298 Q119 316 155 326 Z M190 331 Q230 340 237 365 Q210 382 178 354 Z'],
  ['cap', 'M136 307 C117 292 128 271 150 270 C149 248 178 238 192 252 C208 234 236 241 241 260 C263 251 285 270 276 289 C298 308 275 330 253 320 C235 340 212 320 205 309 C184 328 164 316 159 305 Z'],
  ['horn', 'M202 275 C231 245 278 264 278 304 C278 332 254 349 237 334 C218 318 238 297 250 312 C259 290 238 282 222 293 Z'],
];

/** M/L/Q/C/Z with absolute coordinates → closed polygons (16 segments per curve, error < 0.1 units). */
function polygons(d: string): number[][] {
  const out: number[][] = [], num = d.match(/[MLQCZ]|-?[\d.]+/g) ?? [];
  let cur: number[] = [], x = 0, y = 0, i = 0;
  const n = () => Number(num[i++]);
  while (i < num.length) {
    const c = num[i++];
    if (c === 'M') { cur = [x = n(), y = n()]; out.push(cur); }
    else if (c === 'L') cur.push(x = n(), y = n());
    else if (c === 'Q' || c === 'C') {
      const p = Array.from({ length: c === 'Q' ? 4 : 6 }, n), q = c === 'Q' ? [x + (p[0]! - x) * 2 / 3, y + (p[1]! - y) * 2 / 3, p[2]! + (p[0]! - p[2]!) * 2 / 3, p[3]! + (p[1]! - p[3]!) * 2 / 3, p[2]!, p[3]!] : p;
      for (let k = 1; k <= 16; k++) { const t = k / 16, m = 1 - t, a = m * m * m, b = 3 * m * m * t, e = 3 * m * t * t, f = t * t * t; cur.push(a * x + b * q[0]! + e * q[2]! + f * q[4]!, a * y + b * q[1]! + e * q[3]! + f * q[5]!); }
      x = q[4]!; y = q[5]!;
    }
  }
  return out;
}

export const CELL = 2, GRID = WORLD / CELL;
/** Non-zero winding fill, sampled at cell centres. */
function fill(mask: Uint8Array, d: string, value: 0 | 1) {
  const polys = polygons(d);
  for (let gy = 0; gy < GRID; gy++) {
    const y = (gy + 0.5) * CELL, hits: [number, number][] = [];
    for (const p of polys) for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length, y0 = p[i + 1]!, y1 = p[j + 1]!;
      if (y0 <= y !== y1 <= y) hits.push([p[i]! + ((y - y0) / (y1 - y0)) * (p[j]! - p[i]!), y1 > y0 ? 1 : -1]);
    }
    hits.sort((a, b) => a[0] - b[0]);
    for (let k = 0, w = 0; k < hits.length - 1; k++) {
      w += hits[k]![1];
      if (w) for (let gx = Math.max(0, Math.ceil(hits[k]![0] / CELL - 0.5)); (gx + 0.5) * CELL < hits[k + 1]![0] && gx < GRID; gx++) mask[gy * GRID + gx] = value;
    }
  }
}
/** Distance to the nearest cell whose mask equals `target` (two-pass chamfer, in cells). */
function distance(mask: Uint8Array, target: 0 | 1) {
  const d = new Float32Array(GRID * GRID), D = Math.SQRT2, g = GRID;
  for (let i = 0; i < d.length; i++) d[i] = mask[i] === target ? 0 : 1e4;
  for (const dir of [1, -1]) for (let a = 0; a < g; a++) for (let b = 0; b < g; b++) {
    const y = dir > 0 ? a : g - 1 - a, x = dir > 0 ? b : g - 1 - b, i = y * g + x, px = x - dir, py = y - dir, nx = x + dir;
    let v = d[i]!;
    if (px >= 0 && px < g) v = Math.min(v, d[y * g + px]! + 1);
    if (py >= 0 && py < g) { v = Math.min(v, d[py * g + x]! + 1); if (px >= 0 && px < g) v = Math.min(v, d[py * g + px]! + D); if (nx >= 0 && nx < g) v = Math.min(v, d[py * g + nx]! + D); }
    d[i] = v;
  }
  return d;
}
/** Signed distance in world units, positive inside. */
function field(paint: (mask: Uint8Array) => void) {
  const mask = new Uint8Array(GRID * GRID); paint(mask);
  const a = distance(mask, 0), b = distance(mask, 1);
  return a.map((v, i) => (v - b[i]!) * CELL);
}
export type Field = Float32Array;
let cache: Record<'sheep' | Kind, Field> | null = null;
/** 'sheep' = the whole silhouette; a kind = its visible part (minus whatever lies in front of it). Built once. */
export function fields() {
  if (cache) return cache;
  const last = (kind: Kind) => OUTLINES.map(([k]) => k).lastIndexOf(kind), own = (kind: Kind) => field(m => { for (const [k, d] of OUTLINES) if (k === kind) fill(m, d, 1); for (const [, d] of OUTLINES.slice(last(kind) + 1)) fill(m, d, 0); });
  const sheep = field(m => { for (const [, d] of OUTLINES) fill(m, d, 1); });
  return (cache = { sheep, leg: own('leg'), body: own('body'), face: own('face'), ear: own('ear'), cap: own('cap'), horn: own('horn'), sun: sheep.map(v => -v) });
}
/** bilinear lookup on a GRID × GRID field */
export function sample(f: Float32Array, x: number, y: number) {
  const X = clamp(x / CELL - 0.5, 0, GRID - 1.001), Y = clamp(y / CELL - 0.5, 0, GRID - 1.001), ix = X | 0, iy = Y | 0, fx = X - ix, fy = Y - iy, i = iy * GRID + ix;
  return (f[i]! * (1 - fx) + f[i + 1]! * fx) * (1 - fy) + (f[i + GRID]! * (1 - fx) + f[i + GRID + 1]! * fx) * fy;
}
