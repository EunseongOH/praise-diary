/** February's diary → slot rules (src/graphics/february/assign.ts) on the baked positions. Fictional text only. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';

const out = await build({ entryPoints: ['src/graphics/february/assign.ts'], bundle: true, format: 'esm', write: false });
const { assign } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0]!.text).toString('base64')) as typeof import('../src/graphics/february/assign.ts');
const arts = ['forget-me-not', 'moon-rabbit'].map(id => ({ id, data: JSON.parse(fs.readFileSync(`src/graphics/february/slots/${id}.json`, 'utf8')), glow: 0 }) as never as import('../src/graphics/february/art.ts').Art);
const entry = (id: string, day: number, body: string, createdAt = `2027-02-${String(day).padStart(2, '0')}T12:00:00Z`) => ({ id, entryDate: `2027-02-${String(day).padStart(2, '0')}`, createdAt, body });
const month = (n: number) => Array.from({ length: n }, (_, i) => entry(`d${i + 1}`, i + 1, `이월 ${i + 1}일, 화분에 물을 주었다. 잘했다!`));
const key = (g: { slot: number; entryId: string; offset: number; glyph: string }) => `${g.slot}|${g.entryId}|${g.offset}|${g.glyph}`;

for (const art of arts) {
  test(`${art.id}: nothing before the first diary, and every mark is a letter at its place in a diary body`, () => {
    assert.equal(assign(art, []).glyphs.length, 0);
    const entries = month(28), a = assign(art, entries), body = new Map(entries.map(e => [e.id, e.body]));
    for (const g of a.glyphs) assert.equal(body.get(g.entryId)!.slice(g.offset, g.offset + g.glyph.length), g.glyph);
    assert.ok(a.glyphs.every(g => /[\p{L}\p{N}]/u.test(g.glyph)));
    assert.equal(new Set(a.glyphs.map(g => g.slot)).size, a.glyphs.length, 'one letter per place');
    assert.equal(a.days, 28); assert.equal(a.stages, 15);
  });
  test(`${art.id}: a later day only adds; days follow the order of writing, not the calendar`, () => {
    for (let n = 1; n < 28; n++) { const before = new Set(assign(art, month(n)).glyphs.map(key)), after = new Set(assign(art, month(n + 1)).glyphs.map(key)); for (const k of before) assert.ok(after.has(k)); assert.ok(after.size > before.size, `day ${n + 1} adds something`); }
    const late = [...month(3), entry('back', 9, '늦게 적은 날')], early = { ...entry('early', 1, '먼저'), entryDate: '2027-02-10', createdAt: '2027-01-31T00:00:00Z' };
    assert.deepEqual(assign(art, late).dates, ['2027-02-01', '2027-02-02', '2027-02-03', '2027-02-09']);
    assert.equal(assign(art, [...late, early]).dates[0], '2027-02-10');
  });
  test(`${art.id}: another diary on the same day shows, keeps the first diary readable, and never replaces a letter shown once`, () => {
    const first = month(2), a = assign(art, first), more = entry('more', 2, '저녁에는 귤을 먹었다', '2027-02-02T20:00:00Z'), b = assign(art, [...first, more]);
    assert.equal(b.days, 2);
    assert.ok(b.glyphs.some(g => g.entryId === 'more'));
    const letters = (x: typeof a) => new Set(x.glyphs.filter(g => g.entryId === 'd2').map(g => g.offset)); assert.deepEqual(letters(b), letters(a));
    assert.ok(assign(art, [entry('long', 1, '가나다라마바사아자차카타파하'.repeat(60)), entry('tiny', 1, '나', '2027-02-01T20:00:00Z')]).glyphs.some(g => g.entryId === 'tiny'), 'even when the first diary has no repeats');
  });
  test(`${art.id}: diaries left out of the artwork and bodies without letters do not count; emoji and long bodies are safe`, () => {
    assert.equal(assign(art, [{ ...entry('x', 1, '늦은 기록'), artworkExcluded: true }, entry('y', 2, '   ')]).glyphs.length, 0);
    const a = assign(art, [entry('e', 1, '👨‍👩‍👧 가족🎂'), entry('l', 2, '긴 글 '.repeat(3000))]); assert.ok(a.glyphs.some(g => g.glyph === '👨‍👩‍👧'));
  });
}
test('forget-me-not: the big flower opens as a whole: every day 11…15 writes into all five petals, and each letter has a place on every day', () => {
  const D = arts[0]!.data as import('../src/graphics/february/art.ts').FlowerData, B = D.bloom, first = D.flowers[B.flower]!.stage;
  assert.equal(first + B.r.length - 1, 15);
  for (let d = 0; d < B.r.length; d++) assert.equal(new Set(B.slots.filter(s => D.stage[s] === first + d && D.petal[s]! >= 0).map(s => D.petal[s])).size, 5, `day ${first + d}`);
  assert.deepEqual(B.slots, D.flower.flatMap((f, i) => (f === B.flower ? [i] : [])));
  for (const w of B.way) { assert.equal(w.length, B.r.length * 4); assert.ok(w.every(Number.isFinite)); }
  B.way.forEach((w, i) => { for (let d = D.stage[B.slots[i]!]! - first; d < B.r.length; d++) assert.ok(Math.hypot(w[d * 4]!, w[d * 4 + 1]!) <= B.r[d]! * 1.1, 'inside the flower of that day'); });
});
test('forget-me-not: a new flower covers what is under it and removes nothing else', async () => {
  const built = await build({ entryPoints: ['src/graphics/february/figure.ts'], bundle: true, format: 'esm', write: false });
  const { FebruaryFigure } = await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0]!.text).toString('base64')) as typeof import('../src/graphics/february/figure.ts');
  const art = arts[0]!, D = art.data as import('../src/graphics/february/art.ts').FlowerData, big = D.flowers[D.bloom.flower]!;
  const draw = (n: number) => { const f = new FebruaryFigure(art, assign(art, month(n))), F = f.compose(0, { still: true, moment: null } as never); return new Map(f.glyphs.map((g, i) => [key(g), { slot: g.slot, x: F.x[i]!, y: F.y[i]!, alpha: F.alpha[i]! }])); };
  const [ox, oy] = D.optical as [number, number], before = draw(10);
  for (let n = 11; n <= 15; n++) {
    const after = draw(n), r = D.bloom.r[n - 11]!; let covered = 0;
    for (const [k, a] of before) {
      if (a.slot >= D.kind.length || D.flower[a.slot]! < 0 || a.alpha < 0.3) continue;
      const b = after.get(k)!, away = Math.hypot(a.x - ox - big.x, a.y - oy - big.y);
      if (away > r * 1.1 + 12) assert.ok(b.alpha > a.alpha * 0.95, `day ${n}: a letter of an earlier flower went although nothing covers it`);
      else if (away < r * 0.6) assert.ok(b.alpha < 0.05, `day ${n}: a covered letter shows through`);
      if (b.alpha < 0.05) covered++;
    }
    if (n === 15) assert.ok(covered > 50);
  }
});
test('the baked positions are the ones the study draws', async () => {
  const { spawnSync } = await import('node:child_process');
  assert.equal(spawnSync(process.execPath, ['scripts/bake-february-slots.mjs', '--check']).status, 0);
});
