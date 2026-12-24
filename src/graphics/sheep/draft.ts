/**
 * January's open choices — motion, palette and how days 16+ fly — until the user decides (draft M7 · C7 · flurry orbit).
 * Change BASE here; every surface follows. Review builds (VITE_JOURNEY_REVIEW=1, no backend) also read
 * ?motion= &palette= &air= so the options can be compared in the real screens; every other build compiles to BASE.
 */
export type AirStyle = 'orbit' | 'drift' | 'rise';
export const MOTION_CHOICES = ['M7', 'M8', 'M9', 'M6'] as const;
export const PALETTE_CHOICES = ['C3', 'C4', 'C7'] as const;
export const AIR_CHOICES = ['orbit', 'drift', 'rise'] as const;
export type Draft = { preset: (typeof MOTION_CHOICES)[number]; palette: (typeof PALETTE_CHOICES)[number]; late: 'flurry'; air: AirStyle };

const BASE: Draft = { preset: 'M7', palette: 'C7', late: 'flurry', air: 'orbit' };
export const SHEEP_REVIEW = import.meta.env.VITE_JOURNEY_REVIEW === '1' && import.meta.env.VITE_BACKEND !== 'firebase';
const pick = <T extends string>(list: readonly T[], value: string | null, fallback: T): T => (list as readonly string[]).includes(value ?? '') ? value as T : fallback;
export const DRAFT: Draft = SHEEP_REVIEW && typeof location !== 'undefined'
  ? (q => ({ preset: pick(MOTION_CHOICES, q.get('motion'), BASE.preset), palette: pick(PALETTE_CHOICES, q.get('palette'), BASE.palette),
      late: 'flurry' as const, air: pick(AIR_CHOICES, q.get('air'), BASE.air) }))(new URLSearchParams(location.search))
  : BASE;
/** M6 is the v0.9.1 port (lab code): its own glyph order, the old eye, days 16+ standing still. Review only. */
export const LEGACY = DRAFT.preset === 'M6';
