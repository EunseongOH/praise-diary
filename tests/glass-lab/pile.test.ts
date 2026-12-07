import assert from 'node:assert/strict';
import test from 'node:test';
import { computePile, gap, jarInterior, ROLL_L, ROLL_R } from '../../src/dev/glassLab/pile.ts';

test('rolled notes rest on the floor or on each other, never inside the glass or each other', () => {
  for (const thickness of [2.5, 3.5, 9.7]) for (const n of [1, 3, 5]) for (const without of [-1, ...Array.from({ length: n }, (_, i) => i)]) {
    const jar = jarInterior(thickness), pile = computePile(n, thickness, without), rests = pile.filter(r => r !== null);
    assert.equal(rests.length, without < 0 ? n : n - 1);
    for (const r of rests) {
      for (const u of [-ROLL_L / 2, 0, ROLL_L / 2]) {
        const x = r.center[0] + r.axis[0] * u, y = r.center[1] + r.axis[1] * u, z = r.center[2] + r.axis[2] * u, rho = Math.hypot(x, z);
        assert.ok(y - ROLL_R >= jar.floor(rho) - 1.5, `above the floor (n${n} t${thickness})`);
        assert.ok(rho + ROLL_R <= jar.wall(y) + 1, `inside the wall (n${n} t${thickness})`);
      }
      // Resting, not floating: something supports it within 1.5 px (floor under some point, or another roll).
      const touches = [-1, -0.5, 0, 0.5, 1].some(k => { const u = (k * ROLL_L) / 2, x = r.center[0] + r.axis[0] * u, y = r.center[1] + r.axis[1] * u, z = r.center[2] + r.axis[2] * u; return y - ROLL_R - jar.floor(Math.hypot(x, z)) < 1.5; })
        || rests.some(o => o !== r && gap(o, r) < 2 * ROLL_R + 1.5);
      assert.ok(touches, 'rests on something');
    }
    for (let a = 0; a < rests.length; a++) for (let b = a + 1; b < rests.length; b++) assert.ok(gap(rests[a]!, rests[b]!) >= 2 * ROLL_R - 1.2, `rolls do not interpenetrate (n${n} t${thickness} gap ${gap(rests[a]!, rests[b]!).toFixed(2)})`);
  }
});
