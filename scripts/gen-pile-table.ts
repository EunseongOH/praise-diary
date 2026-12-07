// Glass-jar lab: precompute settled piles (A/B/C) for the app's glass thickness → src/dev/glassLab/pile-table.json.
// Run: node --experimental-strip-types scripts/gen-pile-table.ts   (minutes; deterministic, same output every run)
import fs from 'node:fs';
import { settledPile, settledWithout, checkPile, encode, screenLength, type Layout, type Rest } from '../src/dev/glassLab/pile.ts';
// 1 = every roll points the same way in plan view, 0 = no shared direction.
const alignment = (rs: Rest[]) => { const a = rs.map(r => Math.atan2(-r.axis[2], r.axis[0])), c = a.reduce((s, y) => s + Math.cos(2 * y), 0) / a.length, z = a.reduce((s, y) => s + Math.sin(2 * y), 0) / a.length; return Math.hypot(c, z); };
export const foreshortened = (rs: Rest[]) => rs.filter(r => screenLength(r) < 0.45).length / rs.length;
const T = 3.5, COUNTS = [1, 3, 5, 7, 9, 11, 13, 15], LAYOUTS = ['scatter', 'nested', 'settle'] as Exclude<Layout, 'v10'>[], out: Record<string, number[]> = {};
const only = process.argv[2]; // optional: one layout
for (const L of LAYOUTS.filter(l => !only || l === only)) for (const n of COUNTS) {
  for (let seed = 0; seed < 128; seed++) {
    const t0 = Date.now(), all = settledPile(L, n, T, seed), piles: (Rest | null)[][] = [all], fails = checkPile(all, T).map(f => 'all ' + f);
    if (all.some(r => Math.abs(r.axis[1]) > 0.82)) fails.push('all: a roll stands steeper than 55° (reads as stuck in, not resting)');
    const endOn = foreshortened(all); if (endOn > (L === 'nested' ? 0 : 0.2)) fails.push(`all: ${(endOn * 100).toFixed(0)}% of rolls point at the camera`);
    const al = alignment(all); if (n >= 7 && al >= (L === 'nested' ? 0.92 : 0.7)) fails.push(`all: rolls point one way (alignment ${al.toFixed(2)})`); // looks arranged, not fallen
    for (let w = 0; w < n && !fails.length; w++) { const left = settledWithout(L, n, T, w, seed); piles.push(left); fails.push(...checkPile(left.filter((r): r is Rest => !!r), T).map(f => `without ${w} ${f}`)); }
    if (!fails.length && n > 1) { // lifting the top roll (what the 3D scene does) must leave the rest still
      const top = all.reduce((m, r, i) => (r.center[1] > all[m]!.center[1] ? i : m), 0), moved = piles[top + 1]!.flatMap((r, i) => (r ? [Math.hypot(...r.center.map((v, c) => v - all[i]!.center[c]!))] : [])).sort((x, y) => x - y);
      if (moved.at(-1)! >= 10 || moved[Math.floor(moved.length / 2)]! >= 0.5) fails.push('lifting the top roll moves the rest: ' + moved.map(d => d.toFixed(1)).join(' '));
    }
    console.log(`${L} n=${n} seed=${seed} ${fails.length ? 'FAIL ' + fails[0] : 'ok'} ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    if (fails.length && seed < 127) continue;
    if (fails.length) { console.log(`${L} n=${n}: NO SEED PASSES`); process.exitCode = 1; }
    out[`${L}:${n}:${T}:seed`] = [seed];
    piles.forEach((p, i) => { out[`${L}:${n}:${T}:${i - 1}`] = encode(p); });
    break;
  }
}
const file = process.argv[3] ?? 'src/dev/glassLab/pile-table.json', prev = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
fs.writeFileSync(file, JSON.stringify({ ...prev, ...out }) + '\n');
console.log('wrote', file, Object.keys({ ...prev, ...out }).length, 'entries');
