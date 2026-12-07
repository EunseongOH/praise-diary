import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { BODY, CORE, ROLL_R, svgPile, screenLength, checkPile, computePile, pileFor, registerPileTable, reachableRolls, chosenExposedRoll, settledPile, settledWithout, type Layout, type Rest } from '../../src/dev/glassLab/pile.ts';

// Settled piles A/B/C (glass-jar lab): the precomputed table the lab ships, checked note by note.
const T = 3.5, COUNTS = [1, 3, 5, 7, 9, 11, 13, 15], LAYOUTS = ['scatter', 'nested', 'settle'] as Exclude<Layout, 'v10'>[];
const table = JSON.parse(fs.readFileSync('src/dev/glassLab/pile-table.json', 'utf8')) as Record<string, number[]>;
registerPileTable(table);
const rests = (p: (Rest | null)[]) => p.filter((r): r is Rest => r !== null);
const alignment = (rs: Rest[]) => { // 1 = every roll points the same way (in plan), 0 = no shared direction
  const a = rs.map(r => Math.atan2(-r.axis[2], r.axis[0])), c = a.reduce((s, y) => s + Math.cos(2 * y), 0) / a.length, s = a.reduce((s2, y) => s2 + Math.sin(2 * y), 0) / a.length;
  return Math.hypot(c, s);
};
const top = (rs: Rest[]) => Math.max(...rs.flatMap(r => [-1, 1].map(k => r.center[1] + r.axis[1] * k * CORE + ROLL_R)));

test('every pile and every pile after a pick: inside the glass, no roll through another, touching, supported, at rest', () => {
  for (const L of LAYOUTS) for (const n of COUNTS) {
    assert.ok(table[`${L}:${n}:${T}:seed`], `${L} n${n} is in the table`);
    for (let w = -1; w < n; w++) {
      assert.ok(table[`${L}:${n}:${T}:${w}`], `${L} n${n} without ${w} is in the table`);
      const pile = pileFor(L, n, T, w);
      assert.equal(pile.length, n); assert.equal(rests(pile).length, w < 0 ? n : n - 1);
      if (w >= 0) assert.equal(pile[w], null);
      assert.deepEqual(checkPile(rests(pile), T), [], `${L} n${n} without ${w}`);
    }
  }
});

test('the table is reproducible: the same records give the same pile', () => {
  for (const L of LAYOUTS) for (const n of [7, 15]) {
    const seed = table[`${L}:${n}:${T}:seed`]![0]!, fresh = settledPile(L, n, T, seed), stored = rests(pileFor(L, n, T));
    fresh.forEach((r, i) => { for (let c = 0; c < 3; c++) { assert.ok(Math.abs(r.center[c]! - stored[i]!.center[c]!) < 0.011, `${L} n${n} note ${i}`); assert.ok(Math.abs(r.axis[c]! - stored[i]!.axis[c]!) < 2e-4); } });
    const w = n - 1, left = rests(settledWithout(L, n, T, w, seed)), storedLeft = rests(pileFor(L, n, T, w));
    left.forEach((r, i) => { for (let c = 0; c < 3; c++) assert.ok(Math.abs(r.center[c]! - storedLeft[i]!.center[c]!) < 0.011, `${L} n${n} without ${w} note ${i}`); });
  }
});

test('after a pick nothing flies about; lifting the top roll (what the 3D scene does) barely disturbs the rest', () => {
  for (const L of LAYOUTS) for (const n of [3, 5, 7, 9, 11, 13, 15]) {
    const all = pileFor(L, n, T), highest = all.reduce((m, r, i) => (r!.center[1] > all[m]!.center[1] ? i : m), 0);
    for (const w of [0, Math.floor(n / 2), n - 1, highest]) {
      const left = pileFor(L, n, T, w), moved = left.flatMap((r, i) => (r ? [Math.hypot(...r.center.map((v, c) => v - all[i]!.center[c]!))] : [])).sort((a, b) => a - b);
      if (!moved.length) continue;
      assert.ok(moved.at(-1)! < 40, `${L} n${n} without ${w}: a roll moved ${moved.at(-1)!.toFixed(1)} px`); // a bottom roll taken out: the pile slumps, it does not jump
      if (w === highest) {
        assert.ok(moved.at(-1)! < 10, `${L} n${n} without the top roll: ${moved.map(d => d.toFixed(1)).join(' ')}`);
        assert.ok(moved[Math.floor(moved.length / 2)]! < 0.5, `${L} n${n} without the top roll, median: ${moved.map(d => d.toFixed(1)).join(' ')}`);
      }
    }
  }
});

test('rolls do not all point one way, and many notes spread out instead of stacking up', () => {
  for (const n of [7, 9, 11, 13, 15]) {
    const v10 = rests(computePile(n, T));
    for (const L of LAYOUTS) {
      const rs = rests(pileFor(L, n, T));
      assert.ok(alignment(rs) < (L === 'nested' ? 0.92 : 0.7), `${L} n${n} alignment ${alignment(rs).toFixed(2)} (V10 ${alignment(v10).toFixed(2)})`);
      if (n === 15) assert.ok(top(rs) < top(v10) - 10, `${L} n15 top ${top(rs).toFixed(0)} vs V10 ${top(v10).toFixed(0)}`);
      assert.ok(rs.every(r => Math.abs(r.axis[1]) <= 0.82), `${L} n${n}: no roll stands steeper than 55°`);
      const endOn = rs.filter(r => screenLength(r) < 0.45).length / rs.length; // rolls pointing at the camera read as stubs
      assert.ok(endOn <= (L === 'nested' ? 0 : 0.2), `${L} n${n}: ${(endOn * 100).toFixed(0)}% of rolls point at the camera`);
    }
  }
});

test('B pile picks multiple reachable upper-layer notes, never only the single highest note', () => {
  for (const n of COUNTS) {
    const pile = pileFor('nested', n, T), picks = reachableRolls(pile);
    assert.ok(picks.length >= Math.min(n, 2), 'B has at least two accessible rolls where possible');
    assert.ok(picks.length <= 4);
    const choices = new Set(Array.from({ length: n * 2 }, (_, seed) => chosenExposedRoll(pile, seed)));
    assert.deepEqual([...choices].sort((a, b) => a - b), picks);
    for (const p of choices) {
      assert.ok(p >= 0 && p < n);
      assert.deepEqual(checkPile(rests(pileFor('nested', n, T, p)), T), [], 'after any exposed roll is removed the rest remain stable');
    }
  }
});

test('the SVG fallback draws the B pile from the 3D camera: every roll inside the V10 jar, the same lifted roll, settled into the table pile', () => {
  const halfWidth = (y: number) => { let w = 0; for (let i = 1; i < BODY.length; i++) { const [r0, y0] = BODY[i - 1]!, [r1, y1] = BODY[i]!; if ((y - y0!) * (y - y1!) <= 0) w = Math.max(w, r0! + (r1! - r0!) * ((y - y0!) / ((y1! - y0!) || 1))); } return w; };
  for (const n of COUNTS) {
    const plain = svgPile(n);
    assert.deepEqual([...plain.order].sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i), `n${n} draws every roll once`);
    plain.positions.forEach(([x, y, rot], i) => {
      assert.ok(Math.abs(x! - 160) < halfWidth(y!) && y! < 308.5, `n${n} roll ${i} at ${x!.toFixed(0)},${y!.toFixed(0)} is inside the jar`);
      assert.ok(rot! > -90 && rot! <= 90, `n${n} roll ${i} rotation ${rot}`);
    });
    if (n >= 7) { const xs = plain.positions.map(p => p[0]!); assert.ok(Math.max(...xs) - Math.min(...xs) > 60, `n${n} uses the floor left to right`); }
    for (let draw = 0; draw < 4; draw++) {
      const lift = chosenExposedRoll(pileFor('nested', n, T), draw), { positions, settle } = svgPile(n, lift), left = svgPile(n).positions;
      assert.ok(lift >= 0 && lift < n);
      positions.forEach((p, i) => assert.deepEqual(settle(i, 0), p, 'starts where the pile is'));
      assert.deepEqual(positions, left, 'the same pile before the pick');
    }
  }
});
