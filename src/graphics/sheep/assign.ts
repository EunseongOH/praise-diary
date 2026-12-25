/**
 * Diary text → slots. Renderer-independent: a slot keeps { entryId, offset, glyph } and nothing else about the diary.
 * Only DiaryEntry.body is read. One glyph = one grapheme (Intl.Segmenter); `offset` is the UTF-16 offset in the ORIGINAL body.
 *
 * Growth (확정): distinct record dates open stages 1…15; another diary on the same date only fills reserved slots of its own stage.
 * Dates open stages in the order they were first WRITTEN, so a diary added later for an earlier date takes the next stage
 * instead of renumbering every region after it.
 */
import type { DiaryEntry } from '../../data/types';
import { AIR_BASE, AIR_DAYS, AIR_PER, SLOTS, STAGES, hash, type Slot } from './geometry';
import { EYE_SLOT, stageOf } from './refine';

export type SheepEntry = Pick<DiaryEntry, 'id' | 'entryDate' | 'createdAt' | 'body' | 'artworkExcluded'>;
export type Glyph = { slot: number; glyph: string; entryId: string; offset: number };
/**
 * What record dates 16…31 do — UNDECIDED policy, lab options only ('hold' until the user decides):
 *   hold     the finished form stays; later dates are not shown in it
 *   density  each later date owns a fixed share of the still-empty reserved slots; nothing already placed changes
 *   weave    each later date takes over a fixed share of REPEATED glyphs (a glyph shown for the first time is never replaced)
 *   flurry   the form stays; each later date's first AIR_PER graphemes fly around the sheep and sun (geometry AIR)
 */
export type LatePolicy = 'hold' | 'density' | 'weave' | 'flurry';
export const MONTH_DAYS = 31;

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('ko', { granularity: 'grapheme' }) : null;
function segments(body: string): { glyph: string; offset: number }[] {
  if (segmenter) return Array.from(segmenter.segment(body), s => ({ glyph: s.segment, offset: s.index }));
  let offset = 0;
  return Array.from(body, glyph => { const g = { glyph, offset }; offset += glyph.length; return g; });
}
const VISIBLE = /[^\s\p{C}\p{Z}]/u, WORD = /[\p{L}\p{N}\p{Extended_Pictographic}\p{Regional_Indicator}]/u;
/** Letters, digits and emoji. Punctuation would leave holes in the curves, so it is used only when a diary has nothing else. */
export function graphemesOf(body: string, punctuation = false) {
  const all = segments(body).filter(g => VISIBLE.test(g.glyph)), words = punctuation ? all : all.filter(g => WORD.test(g.glyph));
  return words.length ? words : all;
}

export const byWriting = (a: SheepEntry, b: SheepEntry) => a.createdAt.localeCompare(b.createdAt) || a.entryDate.localeCompare(b.entryDate) || a.id.localeCompare(b.id);
export type Assignment = { days: number; stages: number; dates: string[]; glyphs: Glyph[] };
/** study: the v0.9 / v0.9.1 comparison — punctuation kept and the study's glyph order (the M4–M6 ports must match those files) */
export type AssignOptions = { late?: LatePolicy; study?: boolean };

const byStage = (stage: (s: Slot) => number) => { const m = Array.from({ length: STAGES + 1 }, () => [] as Slot[]); for (const s of SLOTS) m[stage(s)]!.push(s); return m.map(list => [...list.filter(s => !s.ghost), ...list.filter(s => s.ghost)]); };
const stageSlots = byStage(s => s.stage);
/** New engine: lines, rings, rays and bands take the diary's sentences first, in order; fill and particles take what follows. */
const reading = (s: Slot) => (s.ghost ? 3 : s.particle ? 2 : s.layer === 2 || s.side ? 0 : 1);
/**
 * Each line is read along its curve, in the direction its letters face. Letters are kept upright, so a ring reads left to
 * right over the top and again left to right along the bottom: the line is cut where the facing turns and each piece is
 * filled in its own reading direction.
 */
function readingOrder(list: Slot[]) {
  const groups = new Map<string, Slot[]>(), rest = list.filter(s => reading(s)).sort((a, b) => reading(a) - reading(b)), out: Slot[] = [];
  for (const s of list) if (!reading(s)) { const k = `${s.group}|${s.side}`; groups.set(k, [...(groups.get(k) ?? []), s]); }
  for (const g of groups.values()) {
    g.sort((a, b) => a.t - b.t);
    let run: Slot[] = [], dir = 0;
    g.forEach((a, i) => {
      const m = g[i ? i - 1 : 0]!, n = g[Math.min(g.length - 1, i + 1)]!, d = Math.sign((n.x - m.x) * Math.cos(a.rot) + (n.y - m.y) * Math.sin(a.rot)) || dir || 1;
      if (run.length && d !== dir) { out.push(...(dir < 0 ? run.reverse() : run)); run = []; }
      dir = d; run.push(a);
    });
    out.push(...(dir < 0 ? run.reverse() : run));
  }
  return [...out, ...rest];
}
const stageLines = byStage(stageOf).map(readingOrder);
/** How much a grapheme looks like an open round eye: ㅇ above and below, a flat vowel between (응 5, 옹 5, 오 3), 0/o 5. */
function roundness(g: string) {
  if (/^[0oOㅇ○●◯⭕]$/u.test(g)) return 5;
  const c = g.codePointAt(0)! - 0xac00;
  if (g.length !== 1 || c < 0 || c > 11171) return 0;
  const [first, vowel, last] = [Math.floor(c / 588), Math.floor((c % 588) / 28), c % 28];
  return (first === 11 ? 2 : 0) + (last === 21 ? 2 : 0) + ([8, 13, 18].includes(vowel) ? 1 : 0);
}
/** the eye takes the roundest grapheme of its own diary (the first one, if several); a diary without one keeps its order */
export const eyeOf = <C extends { glyph: string }>(chars: C[]) => { let best = -1, at = -1; chars.forEach((c, i) => { const r = roundness(c.glyph); if (r > best) { best = r; at = i; } }); return best >= 2 ? chars[at] : undefined; };
const byPriority = (a: Slot, b: Slot) => hash(a.id, 11) - hash(b.id, 11);
/** Reserved slots are shared out by slot id, so same-day text and later dates can never compete for one. */
const lateShare = (s: Slot) => hash(s.id, 210) < 0.4, shareOf = (s: Slot) => Math.floor(hash(s.id, 211) * (MONTH_DAYS - STAGES));

export function assign(entries: readonly SheepEntry[], { late = 'hold', study = false }: AssignOptions = {}): Assignment {
  const dates: string[] = [], text = new Map<string, { glyph: string; offset: number; entryId: string }[][]>();
  for (const e of [...entries].sort(byWriting)) {
    if (e.artworkExcluded) continue;
    const chars = graphemesOf(e.body, study).map(g => ({ ...g, entryId: e.id }));
    if (!chars.length) continue;
    if (!text.has(e.entryDate)) { dates.push(e.entryDate); text.set(e.entryDate, []); }
    text.get(e.entryDate)!.push(chars);
  }
  const glyphs: Glyph[] = [], repeated: number[] = [];
  const stages = Math.min(STAGES, dates.length);
  for (let st = 1; st <= stages; st++) {
    const [first, ...more] = text.get(dates[st - 1]!)!, slots = (study ? stageSlots : stageLines)[st]!, chars = first!, extra = more.flat();
    const free = slots.filter(s => s.reserve && (late !== 'density' || !lateShare(s))).sort(byPriority).slice(0, extra.length);
    const filled = new Map(free.map((s, i) => [s.i, extra[i]!]));
    let k = 0;
    for (const s of slots) {
      const c = s.reserve ? filled.get(s.i) : (!study && s.i === EYE_SLOT && eyeOf(chars)) || chars[k % chars.length];
      if (!s.reserve && k++ >= chars.length && s.kind !== 'face') repeated.push(glyphs.length);
      if (c) glyphs.push({ slot: s.i, ...c });
    }
  }
  if (late !== 'hold') for (let d = STAGES; d < dates.length; d++) {
    const chars = text.get(dates[d]!)!.flat(), share = d - STAGES;
    if (late === 'flurry') { if (share < AIR_DAYS) chars.slice(0, AIR_PER).forEach((c, j) => glyphs.push({ slot: AIR_BASE + share * AIR_PER + j, ...c })); }
    else if (late === 'density') SLOTS.filter(s => s.reserve && lateShare(s) && shareOf(s) === share).sort(byPriority).slice(0, chars.length).forEach((s, i) => glyphs.push({ slot: s.i, ...chars[i]! }));
    else repeated.filter(g => shareOf(SLOTS[glyphs[g]!.slot]!) === share).slice(0, chars.length).forEach((g, i) => { glyphs[g] = { slot: glyphs[g]!.slot, ...chars[i]! }; });
  }
  return { days: dates.length, stages, dates, glyphs };
}
/** identity of a placed glyph: unchanged key = the glyph did not move or change */
export const glyphKey = (g: Glyph) => `${g.slot}|${g.entryId}|${g.offset}|${g.glyph}`;
