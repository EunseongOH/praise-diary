/**
 * Glyph provenance (node, no browser, fake diaries only). Stronger than "the glyph occurs somewhere in some body":
 * every visible glyph must match its own entryId + graphemeIndex + sourceOffset, and every diary must be represented.
 * It does NOT claim that every character of a diary is drawn (the approved I3 form has a fixed number of positions).
 */
import { test, expect } from '@playwright/test';
import { buildSnap } from '../../src/graphics/snowflake/core/snowflakeGrowthReplay/snapshots';
import { diffSnaps } from '../../src/graphics/snowflake/core/snowflakeGrowthReplay/identityLedger';
import { graphemes } from '../../src/graphics/snowflake/engine';
import { toEngine } from '../../src/graphics/snowflake/sourceAdapter';
import type { DiaryEntry } from '../../src/data/types';

const TOKENS = ['연두구름', '분홍종이', '파란우산', '노란단추', '하얀접시', '초록연필', '보라모자', '은색열쇠', '갈색의자', '검은고양이', '주황등불', '남색바다', '금빛나팔', '회색조약돌', '붉은목도리', '투명유리', '청록화분'];
const day = (n: number) => `2026-12-${String(n).padStart(2, '0')}`;
const entry = (id: string, n: number, body: string, hour = 12): DiaryEntry =>
  ({ id, entryDate: day(n), createdAt: `${day(n)}T${hour}:00:00Z`, title: '쀍', referencePrompt: '뷁', body });
const month = (days: number) => TOKENS.slice(0, days).map((t, i) => entry(`e${i + 1}`, i + 1, `${t} 곁에서 작은 일을 끝냈다.`));
const snap = (entries: DiaryEntry[]) => {
  const input = toEngine(entries), dates = [...new Set(input.map(e => e.entryDate))].sort();
  return buildSnap(input, dates.length, dates.at(-1)!, { still: false, seed: 'v1' });
};
function expectExactSources(entries: DiaryEntry[], label: string) {
  const s = snap(entries), bodies = new Map(entries.map(e => [e.id, graphemes(e.body)]));
  const wrong = s.is.rs.st.active.filter(g => {
    const source = bodies.get(g.entryId)?.[g.graphemeIndex];
    return !source || source.text !== g.glyph || source.offset !== g.sourceOffset;
  });
  expect(wrong.map(g => g.key), `${label}: glyphs without an exact source`).toEqual([]);
  const shown = new Set(s.is.rs.st.active.map(g => g.entryId));
  expect(entries.filter(e => !shown.has(e.id)).map(e => e.id), `${label}: diaries missing from the artwork`).toEqual([]);
  return s;
}

test('days 0–17: exact source of every glyph, every diary represented, anchors never move', () => {
  test.setTimeout(300_000);
  expect(toEngine([])).toEqual([]);
  let before: ReturnType<typeof snap> | null = null;
  for (let n = 1; n <= TOKENS.length; n++) {
    const after = expectExactSources(month(n), `day ${n}`);
    expect([after.U, after.stage]).toEqual([n, Math.min(n, 15)]);
    const d = diffSnaps(before, after);
    expect([d.anchorMoved, d.anchorFlip, d.positionCollisions], `day ${n}`).toEqual([0, 0, 0]);
    before = after;
  }
});

test('same-day diary joins without a new day; emoji and long bodies keep exact sources', () => {
  test.setTimeout(300_000);
  for (const n of [1, 5, 15]) {
    const base = snap(month(n)), more = expectExactSources([...month(n), entry('same', n, '두번째칭찬을 또렷하게 남겼다.', 13)], `day ${n} + same day`);
    expect([more.U, more.stage]).toEqual([base.U, base.stage]);
  }
  expectExactSources([...month(4), entry('emoji', 5, '👩‍👩‍👧')], 'one ZWJ emoji');
  expectExactSources([...month(4), entry('long', 5, '가나다라마바사아자차'.repeat(100))], '1,000 characters');
});

test('edit and delete remove the old text from the artwork', () => {
  test.setTimeout(300_000);
  const edited = month(5).map(e => (e.id === 'e5' ? { ...e, body: e.body.replace('접', '꽃') } : e));
  const glyphs = expectExactSources(edited, 'edited').is.rs.st.active.filter(g => g.entryId === 'e5').map(g => g.glyph);
  expect(glyphs).toContain('꽃');
  expect(glyphs).not.toContain('접');

  const both = [...month(5), entry('same', 5, '두번째칭찬을 또렷하게 남겼다.', 13)];
  const one = expectExactSources(both.filter(e => e.id !== 'same'), 'one of two deleted');
  expect(one.U).toBe(5);
  expect(one.is.rs.st.active.some(g => g.entryId === 'same')).toBe(false);
  const none = expectExactSources(both.filter(e => e.entryDate !== day(5)), 'last diary of the date deleted');
  expect(none.U).toBe(4);
  expect(none.is.rs.st.active.some(g => g.entryId === 'e5' || g.entryId === 'same')).toBe(false);
});
