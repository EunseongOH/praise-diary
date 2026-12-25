/**
 * Typography of the new engine on top of the baked v0.9.1 slots (the M4–M6 ports keep the raw slots, so their parity holds).
 *   - a line glyph on a tight bend shrinks until the inner edges of neighbours keep a gap (spacing 0.82 em along the line);
 *     a curl therefore tapers into its centre instead of piling up there;
 *   - the eye is one clear glyph instead of four 4.6-unit specks;
 *   - fill glyphs that sit on a line glyph at rest are not shown;
 *   - face: no scattered fill, nostril and mouth drawn as fine strokes, so the eye (a round glyph, assign.ts) is what you see;
 *   - legs: no scattered fill; each leg narrows from the body to the ankle and widens a little at the hoof;
 *   - days: no line glyph waits alone in empty space for the rest of its line (stageOf).
 * Per SLOTS index; computed once.
 */
import { SLOTS, slotAt, smooth, type Slot } from './geometry';

const EYE = { x: 136, y: 342, scale: 2.5 };
const LEG = { ankle: 0.34, hoof: 0.1, at: 0.82 };
/** width of a leg at u (0 = top, 1 = hoof), relative to the drawn study */
const legWidth = (u: number) => 1 - LEG.ankle * smooth(u / LEG.at) + LEG.hoof * smooth((u - LEG.at) / (1 - LEG.at));
/** size factor and visibility per slot */
export const LOOK = (() => {
  const scale = new Float32Array(SLOTS.length).fill(1), hidden = new Uint8Array(SLOTS.length), groups = new Map<number, number[]>();
  for (const s of SLOTS) if (s.layer === 2 && !s.side && !s.ghost && s.kind !== 'sun' && s.len > 0) groups.set(s.group, [...(groups.get(s.group) ?? []), s.i]);
  for (const list of groups.values()) {
    list.sort((a, b) => SLOTS[a]!.t - SLOTS[b]!.t);
    const k = list.map((_, j) => {
      if (list.length < 3) return 1;
      const m = Math.min(list.length - 2, Math.max(1, j)), a = SLOTS[list[m - 1]!]!, b = SLOTS[list[m]!]!, c = SLOTS[list[m + 1]!]!; // an end uses the bend next to it
      const t1 = Math.atan2(b.y - a.y, b.x - a.x), t2 = Math.atan2(c.y - b.y, c.x - b.x), turn = Math.abs(Math.atan2(Math.sin(t2 - t1), Math.cos(t2 - t1)));
      const rho = Math.hypot(c.x - a.x, c.y - a.y) / 2 / Math.max(turn, 1e-3) / b.size;
      return Math.min(1, 0.82 / (0.72 + 0.41 / rho)); // inner-edge gap ≥ 0.72 of the glyph
    });
    list.forEach((i, j) => { scale[i] = (k[Math.max(0, j - 1)]! + 2 * k[j]! + k[Math.min(k.length - 1, j + 1)]!) / 4; });
  }
  const eye = SLOTS.filter(s => s.kind === 'face' && s.layer === 2 && !s.role && Math.hypot(s.x - EYE.x, s.y - EYE.y) < 6).sort((a, b) => b.y - a.y);
  eye.forEach((s, j) => { if (j) hidden[s.i] = 1; else scale[s.i] = EYE.scale; }); // the lowest one: clear of the eyelid above
  for (const s of SLOTS) {
    if ((s.kind === 'face' || s.kind === 'leg') && s.layer < 2) hidden[s.i] = 1;
    if (s.kind === 'face' && s.role === 'detail' && (s.group === 3 || s.group === 4)) scale[s.i] = 0.72; // nostril, mouth
  }
  // legs: move each contour glyph toward the leg's axis, then turn it with the new tangent
  const dx = new Float32Array(SLOTS.length), drot = new Float32Array(SLOTS.length), legs = new Map<number, Slot[]>();
  for (const s of SLOTS) if (s.kind === 'leg' && s.layer === 2) legs.set(s.group, [...(legs.get(s.group) ?? []), s]);
  for (const g of legs.values()) {
    g.sort((a, b) => a.t - b.t);
    const ys = g.map(s => s.y), top = Math.min(...ys), h = Math.max(...ys) - top, cx = g.reduce((a, s) => a + s.x, 0) / g.length;
    const nx = g.map(s => cx + (s.x - cx) * legWidth((s.y - top) / h));
    g.forEach((s, j) => {
      dx[s.i] = nx[j]! - s.x;
      const m = Math.max(0, j - 1), n = Math.min(g.length - 1, j + 1);
      if (n === m) return;
      const was = Math.atan2(g[n]!.y - g[m]!.y, g[n]!.x - g[m]!.x), now = Math.atan2(g[n]!.y - g[m]!.y, nx[n]! - nx[m]!);
      drot[s.i] = Math.atan2(Math.sin(now - was), Math.cos(now - was));
      if ((s.y - top) / h > 0.97) scale[s.i] = Math.min(scale[s.i]!, 0.8); // the hoof row is narrower now
    });
  }
  // a fill glyph that already lies on a line glyph at rest only muddies the line
  const lines = SLOTS.filter(s => s.layer === 2 && !s.side && !s.ghost && s.kind !== 'sun');
  for (const s of SLOTS) if (s.layer < 2 && !s.particle && !s.side && lines.some(l => Math.hypot(l.x - s.x, l.y - s.y) < 0.62 * (l.size * scale[l.i]! + s.size) / 2)) hidden[s.i] = 1;
  return { scale, hidden, dx, drot };
})();
export const EYE_SLOT = SLOTS.findIndex(s => s.kind === 'face' && s.layer === 2 && !s.role && !LOOK.hidden[s.i] && LOOK.scale[s.i] === EYE.scale);
/**
 * The day a slot opens. The baked study cut everything along one diagonal: a few glyphs of a line floated days before the rest
 * of it, and one curl stood alone on top of an open body. Here the wool closes row by row and the head arrives as a head:
 *   days 1–7  the lower and the middle row of curls, left to right, with the legs; day 7 the face
 *   day 8     the whole top row, the wool cap, the ears and the neck pieces that lie against them
 *   day 9     the last arc of the back, with the horn; from day 10 on every day belongs to the sun (motion/sunrise.ts)
 */
const CURL_DAY: Readonly<Record<number, number>> = { 36: 5, 31: 6, 37: 7, 23: 8, 24: 8, 25: 8, 26: 8 };
const TOP_ROW = 325;
export function stageOf(s: Slot): number {
  if (s.kind === 'cap') return 8;
  if (s.kind === 'face') return s.role === 'contour' && s.x > 192 ? 8 : s.stage; // the cheek line behind the ear
  if (s.kind !== 'body') return s.stage;
  if (s.role === 'curl') return CURL_DAY[s.group] ?? s.stage;
  if (s.y < TOP_ROW && s.stage < 8) return 8;
  return Math.min(s.stage, 9);
}
/** the slot as the new engine draws it (legs reshaped); other slots unchanged */
export function shaped(i: number): Slot {
  const s = slotAt(i), dx = LOOK.dx[i] ?? 0;
  return dx || LOOK.drot[i] ? { ...s, x: s.x + dx, rot: s.rot + LOOK.drot[i]! } : s;
}
