// Bakes the February 2027 artworks' glyph positions: design-system/labs/dajeongrok/february-artwork/art.js → src/graphics/february/slots.
// Building the shapes takes seconds (distance fields, overlap tests), far too long for a phone, so the app ships the result.
//   node scripts/bake-february-slots.mjs           writes the files
//   node scripts/bake-february-slots.mjs --check   fails if they differ from the lab source
import fs from 'node:fs';
import vm from 'node:vm';
const root = new URL('../', import.meta.url), at = p => new URL(p, root);
const page = { window: {}, document: { createElement: () => ({ getContext: () => ({}) }) }, Intl, performance };
vm.runInNewContext(fs.readFileSync(at('design-system/labs/dajeongrok/february-artwork/art.js'), 'utf8'), page);
const { shape, COMPS } = page.window.DJ;
const KINDS = ['stem', 'leaf', 'bud', 'petal', 'eye', 'core', 'moon', 'rab', 'cloud'];
const r = (v, d) => { const n = Number((v || 0).toFixed(d)); return Object.is(n, -0) ? 0 : n; };
const bake = (id, extra) => {
  const { S, C } = shape(id), paths = [], pathOf = p => { if (!p) return -1; let i = paths.findIndex(q => q.key === p); if (i < 0) i = paths.push({ key: p, pts: p.flat().map(v => r(v, 1)) }) - 1; return i; };
  const col = (f, d = 0) => S.map(s => r(f(s), d));
  return { kinds: KINDS, kind: S.map(s => KINDS.indexOf(s.k)), stage: col(s => s.st), x: col(s => s.x, 2), y: col(s => s.y, 2), rot: col(s => s.rot, 3), size: col(s => s.size, 2),
    alpha: col(s => s.a, 2), t: col(s => s.t, 3), bold: S.map(s => (s.bold ? 1 : 0)), cover: S.map(s => s.ucov || s.hide || 99), ...extra(S, col, pathOf), paths: paths.map(p => p.pts),
    optical: C.optical ?? [0, 0] };
};
const inside = (p, x, y) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
const flower = bake('F', (S, col, pathOf) => ({
  flower: S.map(s => s.f ?? -1), petal: S.map(s => s.pe ?? -1), rim: S.map(s => (s.lv === 0 ? 1 : 0)), nx: col(s => s.nx, 3), ny: col(s => s.ny, 3), grain: col(s => s.ns, 2),
  under: col(s => s.sh, 2), path: S.map(s => pathOf(s.path)), flip: S.map(s => (s.flip ? 1 : 0)),
  lit: S.map(s => (s.lit ? 1 : 0)), role: S.map(s => (s.main ? 1 : s.vein ? 2 : s.rib ? 3 : 0)), bx: col(s => s.bx, 1), by: col(s => s.by, 1), open: col(s => s.open, 2), layer: col(s => s.ly),
}));
flower.flowers = COMPS.F.flowers.map(f => ({ x: f.x, y: f.y, r: f.R, tilt: r(f.ti * Math.PI / 180, 4), face: r(f.az * Math.PI / 180, 4), spin: r(f.sp * Math.PI / 180, 4), stage: f.st }));
// how far each flower reaches in each direction (part of its radius), on each of its days: what lies under it is hidden by this outline, live
const TURNS = 72;
const reach = G => Array.from({ length: TURNS }, (_, i) => {
  const a = i / TURNS * Math.PI * 2, c = Math.cos(a) * G.R, n = Math.sin(a) * G.R;
  for (let q = 1.12; q > 0; q -= 0.004) if (G.poly.some(p => inside(p, c * q, n * q))) return r(q, 3);
  return 0;
});
flower.flowers.forEach((f, i) => { f.reach = COMPS.F.flowers[i].days.map(reach); });
// the flower that opens over several days: where each of its letters is on each of those days (petals and eye), in the flower's own plane
flower.bloom = (() => {
  const f = COMPS.F.flowers.findIndex(q => q.bloom), F = COMPS.F.flowers[f], B = F.bloom, slots = [], way = [];
  shape('F').S.forEach((s, i) => {
    if (s.f !== f) return;
    const at = s.way ?? B.R.map((R, d) => (F.st + d < s.st ? null : [s.x * R / F.R, s.y * R / F.R, s.rot, s.size * R / F.R]));
    slots.push(i); way.push(at.flatMap(p => { const q = p ?? at.find(Boolean); return [r(q[0], 1), r(q[1], 1), r(q[2], 2), r(q[3], 1)]; }));
  });
  return { flower: f, r: B.R, tilt: B.ti.map(a => r(a * Math.PI / 180, 4)), slots, way };
})();
const moon = bake('M2', (S, col) => ({ mu: col(s => s.mu, 3), grain: col(s => s.ns, 2), light: col(s => s.li, 2), pestle: S.map(s => (s.mv === 'pound' ? 1 : 0)), band: col(s => s.q) }));
moon.moon = COMPS.M2.moon;
/** Where the small flowers of days 16+ float: open sky inside the frame, clear of the artwork, each as far from the others as it can be. */
const floats = data => {
  let seed = 7; const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, [ox, oy] = data.optical, out = [];
  for (let k = 0; k < 32; k++) {
    let best = null, far = -1;
    for (let c = 0; c < 600; c++) {
      const x = 34 + next() * 652, y = 34 + next() * 652; let d = 1e9;
      for (const [a, b] of out) d = Math.min(d, Math.hypot(a - x, b - y));
      if (d <= far) continue;
      if (data.x.some((sx, i) => Math.abs(sx + ox - x) < 34 && Math.abs(data.y[i] + oy - y) < 34)) continue;
      best = [Math.round(x), Math.round(y)]; far = d;
    }
    if (!best) throw new Error('no room for a small flower');
    out.push(best);
  }
  return out;
};
let stale = 0;
for (const [name, data] of [['forget-me-not', flower], ['moon-rabbit', moon]]) {
  data.floats = data.x && floats({ ...data, x: data.flower ? data.kind.map((k, i) => data.x[i] + (data.flower[i] >= 0 ? data.flowers[data.flower[i]].x : 0)) : data.x, y: data.flower ? data.kind.map((k, i) => data.y[i] + (data.flower[i] >= 0 ? data.flowers[data.flower[i]].y : 0)) : data.y });
  const file = at(`src/graphics/february/slots/${name}.json`), text = JSON.stringify(data) + '\n';
  if (process.argv.includes('--check')) { if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) { console.error(`stale: ${name}.json`); stale = 1; } }
  else { fs.mkdirSync(new URL('.', file), { recursive: true }); fs.writeFileSync(file, text); console.log(name, data.x.length, 'slots', (text.length / 1024).toFixed(0) + ' KB'); }
}
process.exit(stale);
