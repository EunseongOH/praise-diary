import assert from 'node:assert/strict';
import test from 'node:test';
import { jarMarkup } from '../../src/graphics/rediscover-motion.mjs';
import { CORKS, RIMS, improvedJarMarkup, neckGeometry } from '../../src/dev/glassLab/neck.ts';

test('the study swaps only the cork and mouth of the V10 markup', () => {
  for (const c of Object.values(CORKS)) for (const r of Object.values(RIMS)) for (const [n, pick] of [[1, 0], [3, -1], [5, 2]] as const) {
    const v10 = jarMarkup(n, pick, 't'), svg = improvedJarMarkup(n, pick, 't', c.p, r.p);
    assert.equal((svg.match(/data-note-index=/g) ?? []).length, n);
    assert.equal(svg.includes('data-moving-surface'), pick >= 0);
    assert.equal((svg.match(/class="jar-lid"/g) ?? []).length, 1);
    assert.ok(svg.includes('class="contact-shadow"'));
    assert.ok(!svg.includes('rx="38"') && v10.includes('rx="38"'), 'V10 rim ellipse replaced');
    assert.equal(svg.slice(0, svg.indexOf('<g class="jar-lid"')).length > 0, true);
    assert.ok(!/NaN|undefined/.test(svg));
  }
});
test('the cork fills the opening: contact radius sits just inside the glass wall', () => {
  for (const c of Object.values(CORKS)) for (const r of Object.values(RIMS)) {
    const g = neckGeometry(c.p, r.p);
    assert.ok(g.contact < g.inner && g.inner - g.contact < 0.5);
    assert.ok(g.radius(0) <= g.inner + 0.2, 'no overlap with the glass at the rim');
  }
});
