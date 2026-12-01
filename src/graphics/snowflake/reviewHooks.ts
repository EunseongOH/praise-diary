/**
 * Review-only test hooks (window.__snowflakeReview), compiled in only when VITE_SNOWFLAKE_COMPLETION_REPLAY=1.
 * They expose clocks, event counters and glyph source positions (entry id : grapheme index : slot) — never diary text.
 */
import type { PresentationClock } from './clock';
import type { Snap } from './core/snowflakeGrowthReplay/snapshots';
import { SNOWFLAKE_REVIEW } from './flags';
import { storeStats } from './snapshots';

type EventInfo = { kind: string; phase: string; e: number; len: number; playing: boolean; leaks: number; frameMs: number[]; frameE: number[]; maxText: number; maxFrost: number; rewardFrames: number };
type Hooks = { surfaces: Set<Snap>; sources: () => { days: number; moving: number; glyphs: string[] }[]; builds: () => number; clocks: Set<PresentationClock>; events: Map<string, () => EventInfo>; setTime: (t: number) => void; pauseAll: () => void };
declare global { interface Window { __snowflakeReview?: Hooks } }

function hooks(): Hooks | null {
  if (!SNOWFLAKE_REVIEW || typeof window === 'undefined') return null;
  if (!window.__snowflakeReview) {
    const clocks = new Set<PresentationClock>(), surfaces = new Set<Snap>();
    window.__snowflakeReview = { surfaces, builds: () => { const s = storeStats(); return s.workerBuilds + s.syncBuilds; }, sources: () => [...surfaces].map(s => ({ days: s.U, moving: s.is.dynamic.reduce((n, d) => n + d, 0) - s.is.movers.filter(m => m.startAt === Infinity).length, glyphs: s.is.rs.st.active.map(g => `${g.entryId}:${g.graphemeIndex}:${g.slot}`) })), clocks, events: new Map(), setTime: t => { for (const c of clocks) { c.pause(); c.setTime(t); } }, pauseAll: () => { for (const c of clocks) c.pause(); } };
  }
  return window.__snowflakeReview;
}
export function registerClock(c: PresentationClock) { const h = hooks(); if (!h) return () => {}; h.clocks.add(c); return () => { h.clocks.delete(c); }; }
/** the settled state a mounted artwork is drawing */
export function registerSurface(s: Snap) { const h = hooks(); if (!h) return () => {}; h.surfaces.add(s); return () => { h.surfaces.delete(s); }; }
export function registerEvent(id: string, info: () => EventInfo) { const h = hooks(); if (!h) return () => {}; h.events.set(id, info); return () => { h.events.delete(id); }; }
