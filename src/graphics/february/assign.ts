/**
 * Diary text → February slots. Same rules as January (sheep/assign.ts): distinct dates open days 1…15 in the order they were first
 * written, a slot keeps { entryId, offset, glyph }, and only the body is read.
 *   another diary on the same date   takes over letters that were only repeats, then its reserved drifting letters
 *   dates 16 and later               two small flowers (six letters each) that drift around the finished picture
 */
import { byWriting, eyeOf, graphemesOf, type Assignment, type Glyph, type SheepEntry } from '../sheep/assign';
import { CORE, GOAL, type Art } from './art';

export const DRIFT = 2, SPARE = 4, PER_DAY = DRIFT + SPARE, MINI = 6, MINIS = 2, LATE_MAX = 16;
export const hash = (a: number, b = 0) => { const n = Math.sin(a * 127.1 + b * 311.7 + 19.3) * 43758.5453; return n - Math.floor(n); };
/** slot numbers after the baked ones: drifting letters of days 1…15, then the small flowers of days 16+ */
export const driftSlot = (base: number, day: number, j: number) => base + (day - 1) * PER_DAY + j;
export const miniSlot = (base: number, late: number, m: number, j: number) => base + GOAL * PER_DAY + (late * MINIS + m) * MINI + j;

type Char = { glyph: string; offset: number; entryId: string };
const stagesOf = new WeakMap<object, number[][]>();
function stageSlots(art: Art) {
  let found = stagesOf.get(art.data);
  if (!found) { found = Array.from({ length: GOAL + 1 }, () => []); art.data.stage.forEach((st, i) => found![st]!.push(i)); stagesOf.set(art.data, found); }
  return found;
}

export function assign(art: Art, entries: readonly SheepEntry[]): Assignment {
  const dates: string[] = [], text = new Map<string, Char[][]>();
  for (const e of [...entries].sort(byWriting)) {
    if (e.artworkExcluded) continue;
    const chars = graphemesOf(e.body).map(g => ({ ...g, entryId: e.id }));
    if (!chars.length) continue;
    if (!text.has(e.entryDate)) { dates.push(e.entryDate); text.set(e.entryDate, []); }
    text.get(e.entryDate)!.push(chars);
  }
  const base = art.data.kind.length, glyphs: Glyph[] = [], stages = Math.min(GOAL, dates.length), all = stageSlots(art);
  for (let day = 1; day <= stages; day++) {
    const [first, ...more] = text.get(dates[day - 1]!)!, chars = first!, extra = more.flat(), repeats: number[] = [];
    let k = 0;
    for (const slot of all[day]!) {
      if (art.data.kind[slot] === CORE) { glyphs.push({ slot, ...(eyeOf(chars) ?? chars[0]!) }); continue; }
      if (k >= chars.length) repeats.push(glyphs.length);
      glyphs.push({ slot, ...chars[k++ % chars.length]! });
    }
    // at most half of the repeats: the first diary of the day stays readable
    const taken = repeats.sort((a, b) => hash(glyphs[a]!.slot, 11) - hash(glyphs[b]!.slot, 11)).slice(0, Math.min(extra.length, repeats.length >> 1));
    taken.forEach((g, i) => { glyphs[g] = { slot: glyphs[g]!.slot, ...extra[i]! }; });
    for (let j = 0; j < DRIFT; j++) glyphs.push({ slot: driftSlot(base, day, j), ...chars[(j * 7 + 3) % chars.length]! });
    extra.slice(taken.length, taken.length + SPARE).forEach((c, j) => glyphs.push({ slot: driftSlot(base, day, DRIFT + j), ...c }));
  }
  for (let d = GOAL; d < Math.min(dates.length, GOAL + LATE_MAX); d++) {
    const day = text.get(dates[d]!)!, first = day[0]!, last = day[day.length - 1]!;
    for (let m = 0; m < MINIS; m++) for (let j = 0; j < MINI; j++) {
      const from = m && last !== first ? last : first, at = m && last === first ? MINI + j : j;
      glyphs.push({ slot: miniSlot(base, d - GOAL, m, j), ...from[at % from.length]! });
    }
  }
  return { days: dates.length, stages, dates, glyphs };
}
