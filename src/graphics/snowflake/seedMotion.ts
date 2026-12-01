/**
 * Day-1 idle motion (user decision 2026-12-01: some glyphs move from day 1, like every other day).
 * The Living Core moves inner-hex glyphs, which only open on day 2–3, so the day-1 seed had nothing to move. Here the
 * micro ring between the seed's arms uses the same orbit (radius, depth, 20 s period); nucleus, rosette and spokes stay
 * still and keep the shape. Idle display only: cached snapshots, collection tiles and save-event replays are unchanged.
 * Each glyph starts exactly on its resting pose and light, then eases in (moverGain), so nothing jumps.
 */
import { CX, CY } from './core/fullSnowflake/engine';
import { CORE_MOTION, type Mover } from './core/h3Refinement/engine';
import { restOpacity } from './core/layeredCrystal/engine';
import type { Snap } from './core/snowflakeGrowthReplay/snapshots';

/** A copy of a day-1 snapshot whose micro ring starts moving at art time `startAt`; any other snapshot is returned as is. */
export function withSeedMotion(snap: Snap, startAt: number): Snap {
  const { is } = snap;
  if (snap.stage !== 1 || is.still || is.movers.length) return snap;
  const movers: Mover[] = [], moverOf = is.moverOf.slice(), dynamic = is.dynamic.slice();
  is.rs.st.active.forEach((g, i) => {
    const meta = snap.meta[g.slot]!, s = is.rs.st.geo.slots[g.slot]!;
    if (meta.motif !== `${meta.arm}:micro` || g.run.startsWith('fill:')) return;
    const r = Math.hypot(s.x - CX, s.y - CY) || 1, group = (meta.arm % 2) as 0 | 1;
    moverOf[i] = movers.length;
    dynamic[i] = 1;
    movers.push({ i, slot: g.slot, edge: meta.arm, cell: 0, group, ox: s.x, oy: s.y, oz: s.z, nx: (s.x - CX) / r, ny: (s.y - CY) / r,
      R: CORE_MOTION.R, Rz: CORE_MOTION.Rz, amp: 1, ph: Math.PI * group - (2 * Math.PI * CORE_MOTION.wave * meta.arm) / 6,
      size: s.size, rot: s.rot, rest: restOpacity(s), startAt });
  });
  return { ...snap, is: { ...is, movers, moverOf, dynamic } };
}

/** Start a seed that was created waiting (startAt = Infinity). Only touches the copy made above. */
export function startSeedMotion(snap: Snap, t: number) {
  for (const m of snap.is.movers) if (m.startAt === Infinity) m.startAt = t;
}
