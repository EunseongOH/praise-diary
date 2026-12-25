// Bakes the second January sheep (2026-12-25) into src/graphics/sheep/sheep.json: slots for diary glyphs plus the silhouettes
// motion and occlusion need. The sun stays in slots.json (scripts/bake-january-slots.mjs).
// Wool is a fleece of overlapping tufts. Each tuft is ONE line: it runs along the tuft's outer edge and curls into its middle, so
// a line of the diary reads from the outline into the curl. A tuft in front covers the one behind; `until` is the day it does so,
// so the covered letters are still there before that day. No dependencies: node scripts/bake-january-sheep.mjs
import fs from 'node:fs';

const TAU = Math.PI * 2, CX = 384, CY = 408;
const hash = (a, b = 0) => { const n = Math.sin(a * 127.1 + b * 311.7 + 19.3) * 43758.5453; return n - Math.floor(n); };
const smooth = x => { const v = Math.max(0, Math.min(1, x)); return v * v * (3 - 2 * v); };

/** M/L/Q/C/Z, absolute → points */
function trace(d, per = 24) {
  const w = d.match(/[MLQCZ]|-?[\d.]+/g), out = []; let i = 0, x = 0, y = 0; const n = () => Number(w[i++]);
  while (i < w.length) {
    const c = w[i++];
    if (c === 'M') out.push([x = n(), y = n()]);
    else if (c === 'L') { const X = n(), Y = n(); for (let k = 1; k <= per; k++) out.push([x + (X - x) * k / per, y + (Y - y) * k / per]); x = X; y = Y; }
    else if (c === 'Q') { const a = n(), b = n(), X = n(), Y = n(); for (let k = 1; k <= per; k++) { const t = k / per, m = 1 - t; out.push([m * m * x + 2 * m * t * a + t * t * X, m * m * y + 2 * m * t * b + t * t * Y]); } x = X; y = Y; }
    else if (c === 'C') { const a = n(), b = n(), e = n(), f = n(), X = n(), Y = n(); for (let k = 1; k <= per; k++) { const t = k / per, m = 1 - t; out.push([m ** 3 * x + 3 * m * m * t * a + 3 * m * t * t * e + t ** 3 * X, m ** 3 * y + 3 * m * m * t * b + 3 * m * t * t * f + t ** 3 * Y]); } x = X; y = Y; }
  }
  return out;
}
const inside = (poly, x, y) => { let v = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = poly[i], [c, d] = poly[j]; if (b > y !== d > y && x < (c - a) * (y - b) / (d - b) + a) v = !v; } return v; };
const circle = (x, y, r) => `M${(x + r).toFixed(1)} ${y.toFixed(1)} ` + Array.from({ length: 28 }, (_, k) => `L${(x + r * Math.cos((k + 1) * TAU / 28)).toFixed(1)} ${(y + r * Math.sin((k + 1) * TAU / 28)).toFixed(1)}`).join(' ') + ' Z';
const poly = pts => 'M' + pts.map(p => p.map(v => v.toFixed(1)).join(' ')).join(' L') + ' Z';

const slots = [], shapes = []; let group = 300;
/** Lines of letters along points; `cover` = what lies in front of it. */
function line(kind, role, pts, { size, end = size, space = 0.9, stage, alpha = 1, band = 0, bandTo = 1, z = 0, cover = [], layer = 2, from = 0 }) {
  const g = group++, arc = [0]; for (let i = 1; i < pts.length; i++) arc.push(arc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const len = arc.at(-1), at = s => { let i = 1; while (i < arc.length - 1 && arc[i] < s) i++; const u = (s - arc[i - 1]) / Math.max(1e-6, arc[i] - arc[i - 1]); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u]; };
  // letters get smaller toward the end of the line, and stand closer accordingly
  const marks = []; for (let s = size * space / 2; s < len - end * 0.35;) { const z = size + (end - size) * s / len; marks.push([s, z]); s += z * space; }
  const gap = marks.length > 1 ? (len - end * space / 2 - marks.at(-1)[0]) / marks.length : 0;
  marks.forEach(([s0, sz], k) => {
    const s = s0 + gap * (k + 0.5), [x, y] = at(s), [ax, ay] = at(Math.max(0, s - 2)), [bx, by] = at(Math.min(len, s + 2));
    let rot = Math.atan2(by - ay, bx - ax); if (rot > Math.PI / 2) rot -= Math.PI; else if (rot < -Math.PI / 2) rot += Math.PI;
    const base = { kind, role, group: g, stage, nx: -Math.sin(rot), ny: Math.cos(rot), t: from + (1 - from) * s / len, len, rot, flags: 0, z };
    const add = (X, Y, more) => { let until = 0; for (const c of cover) if (inside(c.poly, X, Y)) { if (c.stage <= stage) return; until = until ? Math.min(until, c.stage) : c.stage; } slots.push({ ...base, x: X, y: Y, until, side: 0, radius: 0, ...more }); };
    add(x, y, { size: sz, alpha, layer });
    if (band && base.t < bandTo && k % 1 === 0) { // the auxiliary line winds on the inner side
      const [mx, my] = pts.centre ?? [x, y], side = (mx - x) * base.nx + (my - y) * base.ny > 0 ? 1 : -1;
      add(x + base.nx * band * side, y + base.ny * band * side, { size: sz * 0.72, alpha: 0.8, layer: 3, side, radius: band });
    }
  });
  return g;
}

/* ---- wool ---- */
const EDGE = 17, tufts = [];
{ // even steps along a rounded box, so neighbouring tufts always meet
  const at = a => { const n = 2.5, c = Math.cos(a), q = Math.sin(a), k = (Math.abs(c) ** n + Math.abs(q) ** n) ** (-1 / n); return [CX + 200 * k * c, CY + 116 * k * q]; };
  const ring = Array.from({ length: 1441 }, (_, i) => at(i / 1440 * TAU + 0.12)), arc = [0]; for (let i = 1; i < ring.length; i++) arc.push(arc[i - 1] + Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]));
  for (let i = 0; i < EDGE; i++) {
    const want = arc.at(-1) * (i + 0.5 + 0.12 * (hash(i, 21) - 0.5)) / EDGE, j = arc.findIndex(v => v >= want), [x, y] = ring[j], [ax, ay] = ring[Math.max(0, j - 5)], [bx, by] = ring[Math.min(1440, j + 5)];
    tufts.push({ x, y, r: 35 + 5 * (hash(i, 1) - 0.5) + (y < CY ? 2 : -1), out: Math.atan2(-(bx - ax), by - ay), edge: true });
  }
}
tufts.push({ x: 256, y: 292, r: 34, out: -Math.PI / 2, edge: true }); // the nape, closing the wool behind the horn
const rows = [[330, [262, 337, 412, 484]], [390, [226, 300, 376, 452, 526]], [451, [262, 338, 414, 490]]];
rows.forEach(([y, xs], j) => xs.forEach((x, i) => tufts.push({ x: x + 5 * (hash(i, j + 5) - 0.5), y: y + 8 * (hash(i, j + 9) - 0.5), r: 40 + 4 * (hash(i, j + 3) - 0.5), out: -Math.PI / 2 - 0.35 + 0.5 * (hash(i, j + 7) - 0.5), edge: false })));
// growth: lower tufts first, from the chest backwards; the back closes on day 9
const order = [...tufts].sort((a, b) => (b.y - a.y) * 1.25 + (a.x - b.x) * 0.55), top = t => t.y < 345, low = order.filter(t => !top(t)), high = tufts.filter(top).sort((a, b) => a.x - b.x);
const DAYS = [1, 1, 2, 2, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 7, 7, 7, 7, 7, 7]; low.forEach((t, i) => { t.stage = DAYS[Math.floor(i * 18 / low.length)]; }); high.forEach((t, i) => { t.stage = i < high.length * 0.55 ? 8 : 9; });
// front to back = later to earlier, inner over edge on the same day: what grows covers what was there
tufts.sort((a, b) => a.stage - b.stage || Number(b.edge) - Number(a.edge) || a.x - b.x);
for (const t of tufts) t.poly = trace(circle(t.x, t.y, t.r + 7.5), 1);

/* ---- head ---- */
const faceD = 'M182 288 C152 286 132 298 120 320 C109 341 88 349 78 367 C71 383 82 400 103 402 C130 405 156 401 176 385 C196 368 210 344 210 314 Z';
const earD = 'M186 336 C204 326 232 340 243 366 C246 378 236 384 224 380 C202 374 184 356 186 336 Z';
const HORN = { x: 226, y: 304, r: 37 };
const capT = [[141, 291, 19], [168, 271, 24], [206, 261, 26]].map(([x, y, r], i) => ({ x, y, r, out: -Math.PI / 2 - 0.5 + i * 0.35, stage: 8, poly: trace(circle(x, y, r + 3), 1) }));
const face = { stage: 7, poly: trace(faceD) }, ear = { stage: 8, poly: trace(earD) }, horn = { stage: 9, poly: trace(circle(HORN.x, HORN.y, HORN.r + 7), 1) };
const head = [face, ...capT, ear, horn];

/* ---- lines ---- */
const spiral = (t, turns, inner, open = 0) => { const p = Array.from({ length: 260 }, (_, i) => { const u = i / 259, a = t.out - 1.95 + u * TAU * turns, r = t.r * (1 - (1 - inner) * smoothstepLate(u, open)); return [t.x + Math.cos(a) * r, t.y + Math.sin(a) * r]; }); p.centre = [t.x, t.y]; return p; };
const smoothstepLate = (u, from) => { const v = Math.max(0, (u - from) / (1 - from)); return v ** 1.05; };
tufts.forEach((t, i) => line('body', 'curl', spiral(t, 1.62, 0.2, 0.24), { size: t.edge ? 10.6 : 10.4, end: 7.6, stage: t.stage, band: t.edge ? 0 : 9.4, bandTo: 0.42, cover: [...tufts.slice(i + 1), ...head] }));
capT.forEach((t, i) => line('cap', 'curl', spiral(t, 1.4, 0.24, 0.24), { size: 9, end: 7, stage: 8, cover: [...capT.slice(i + 1), ear, horn] }));
line('face', 'contour', trace(faceD), { size: 9.2, stage: 7, cover: [...capT, ear, horn] });
line('face', 'detail', trace('M86 383 Q104 392 124 381'), { size: 5.6, stage: 7 }); // mouth
line('face', 'detail', trace('M88 366 Q93 362 97 366'), { size: 5, stage: 7 }); // nostril
line('face', 'detail', trace('M127 329 Q138 320 150 328'), { size: 6, stage: 7 }); // lid
slots.push({ kind: 'face', role: '', group: group++, stage: 7, nx: 0, ny: 1, t: 0, len: 0, rot: 0, flags: 0, x: 139, y: 340, size: 12, alpha: 1, layer: 2, side: 0, radius: 0, until: 0, eye: true });
line('ear', 'contour', trace(earD), { size: 8.6, stage: 8, cover: [horn] });
line('ear', 'detail', trace('M200 346 Q218 352 230 370'), { size: 6.6, stage: 8, cover: [horn] });
// horn: two parallel lines that narrow to one point, thick where it leaves the head
const ram = off => { const p = Array.from({ length: 260 }, (_, i) => { const u = i / 259, a = Math.PI * 1.02 + u * TAU * 1.42, r = HORN.r * (1 - 0.8 * u) - off * (1 - 0.55 * u); return [HORN.x + Math.cos(a) * r, HORN.y + Math.sin(a) * r]; }); p.centre = [HORN.x, HORN.y]; return p; };
line('horn', 'contour', ram(0), { size: 10.4, end: 5.6, stage: 9 });
line('horn', 'detail', ram(10.4).slice(0, 205), { size: 8, end: 4.8, stage: 9 });

/* ---- legs: three columns of letters and a hoof, the far pair thinner and dimmer ---- */
const LEGS = [[224, 0, 3], [280, 1, 4], [486, 1, 6], [540, 0, 7]];
for (const [x, near, stage] of LEGS) {
  const w = near ? 13 : 10.5, foot = near ? 606 : 596, topY = 508, lean = x < 380 ? -7 : 6, mid = y => x + lean * smooth((y - topY) / (foot - topY));
  const half = y => { const u = (y - topY) / (foot - topY); return w * (1.18 - 0.42 * smooth(u / 0.72) + 0.16 * smooth((u - 0.8) / 0.2)); };
  const side = k => Array.from({ length: 40 }, (_, i) => { const y = topY + (foot - 10 - topY) * i / 39; return [mid(y) + k * half(y) * 0.8, y]; });
  const cover = tufts, a = near ? 1 : 0.6; shapes.push(['leg', poly([...Array.from({ length: 20 }, (_, i) => { const y = topY + (foot + 4 - topY) * i / 19; return [mid(y) - half(y) - 4, y]; }), ...Array.from({ length: 20 }, (_, i) => { const y = foot + 4 - (foot + 4 - topY) * i / 19; return [mid(y) + half(y) + 4, y]; })])]);
  for (const k of near ? [-1, 0, 1] : [-0.75, 0.75]) line('leg', 'contour', side(k), { size: near ? 8.6 : 8, end: near ? 7.4 : 7, space: 0.98, stage, alpha: k === 0 ? a * 0.72 : a, cover });
  line('leg', 'detail', trace(`M${mid(foot) - half(foot) - 1} ${foot - 3} L${mid(foot) + half(foot) + 1} ${foot - 3}`), { size: near ? 9 : 8, stage, alpha: near ? 1 : 0.7, from: 0.85 }); // written after the leg
}

/* ---- loose wool between the lines ---- */
const wool = t => tufts.some(o => inside(o.poly, t[0], t[1])); let k = 0;
for (let y = 270; y < 560; y += 13) for (let x = 150; x < 625; x += 13) {
  const id = ++k, X = x + (hash(id, 1) - 0.5) * 9, Y = y + (hash(id, 2) - 0.5) * 9; if (!wool([X, Y]) || head.some(h => inside(h.poly, X, Y))) continue;
  const near = tufts.filter(t => Math.hypot(t.x - X, t.y - Y) < t.r).sort((a, b) => Math.hypot(a.x - X, a.y - Y) - Math.hypot(b.x - X, b.y - Y))[0]; if (!near || Math.hypot(near.x - X, near.y - Y) > near.r - 6 && near.edge) continue;
  slots.push({ kind: 'body', role: '', group: group++, stage: near.stage, nx: 0, ny: 0, t: 0, len: 0, rot: (hash(id, 4) - 0.5) * 0.7, flags: 2 | (hash(id, 9) < 0.2 ? 1 : 0), x: X, y: Y, size: 5.8 + 1.2 * hash(id, 5), alpha: 0.62, layer: hash(id, 6) < 0.5 ? 0 : 1, side: 0, radius: 0, until: 0 });
}
const outlines = [...shapes, ...tufts.map(t => ['body', circle(t.x, t.y, t.r + 4)]), ['body', circle(CX, CY, 100)], ['body', circle(CX - 90, CY, 90)], ['body', circle(CX + 90, CY, 90)], ['face', faceD], ...capT.map(t => ['cap', circle(t.x, t.y, t.r + 4)]), ['ear', earD], ['horn', circle(HORN.x, HORN.y, HORN.r + 5)]];

const KINDS = ['leg', 'body', 'face', 'ear', 'cap', 'horn', 'sun'], ROLES = ['', 'detail', 'contour', 'curl', 'ring', 'ray'], r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000, col = f => slots.map(f);
const out = { source: 'scripts/bake-january-sheep.mjs', kinds: KINDS, roles: ROLES, eye: slots.findIndex(s => s.eye), outlines,
  x: col(s => r2(s.x)), y: col(s => r2(s.y)), rot: col(s => r3(s.rot)), size: col(s => r2(s.size)), alpha: col(s => r2(s.alpha)), kind: col(s => KINDS.indexOf(s.kind)), role: col(s => ROLES.indexOf(s.role)), layer: col(s => s.layer), group: col(s => s.group), stage: col(s => s.stage),
  nx: col(s => r3(s.nx)), ny: col(s => r3(s.ny)), t: col(s => r3(s.t)), len: col(s => r2(s.len)), side: col(s => s.side), radius: col(s => s.radius), flags: col(s => s.flags), until: col(s => s.until) };
fs.writeFileSync(process.argv[2] ?? 'src/graphics/sheep/sheep.json', '{\n' + Object.entries(out).map(([a, v]) => ` ${JSON.stringify(a)}: ${JSON.stringify(v)}`).join(',\n') + '\n}\n');
const by = {}; for (const s of slots) by[`d${s.stage}`] = (by[`d${s.stage}`] ?? 0) + 1; console.log(slots.length, by, 'covered later', slots.filter(s => s.until).length);
