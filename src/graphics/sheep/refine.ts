/**
 * Typography of the new engine on top of the baked v0.9.1 slots (the M4–M6 ports keep the raw slots, so their parity holds).
 *   - a line glyph on a tight bend shrinks until the inner edges of neighbours keep a gap (spacing 0.82 em along the line);
 *     a curl therefore tapers into its centre instead of piling up there;
 *   - the eye is one clear glyph instead of four 4.6-unit specks;
 *   - fill glyphs that sit on a line glyph at rest are not shown.
 * Per SLOTS index; computed once.
 */
import { SLOTS } from './geometry';

const EYE = { x: 136, y: 342, scale: 2.1 };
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
  // a fill glyph that already lies on a line glyph at rest only muddies the line
  const lines = SLOTS.filter(s => s.layer === 2 && !s.side && !s.ghost && s.kind !== 'sun');
  for (const s of SLOTS) if (s.layer < 2 && !s.particle && !s.side && lines.some(l => Math.hypot(l.x - s.x, l.y - s.y) < 0.62 * (l.size * scale[l.i]! + s.size) / 2)) hidden[s.i] = 1;
  return { scale, hidden };
})();
