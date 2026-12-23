/**
 * Review feature flags (Vite build-time env, statically replaced → with the flag OFF the whole snowflake engine is
 * dead code and not in the bundle). Every .ait build (scripts/build-ait-review.mjs: sandbox, live-test and release) sets
 * VITE_SNOWFLAKE_ARTWORK=1 and clears VITE_SNOWFLAKE_COMPLETION_REPLAY; a plain `vite build` leaves both off. For local
 * reviews set them in `.env.local` (never committed) or via `node scripts/snowflake-review.mjs`.
 *   VITE_SNOWFLAKE_ARTWORK=1              the monthly artwork engines render in ArtworkSlot (home / saved / collection / detail):
 *                                         December snowflake and January sheep (src/graphics/sheep). Off = both left out
 *   VITE_SNOWFLAKE_COMPLETION_REPLAY=1    review only: the 15-stage completion replay + snowglobe reward also plays when a
 *                                         save crosses the visual stage (14 → 15 distinct days) in a month without a
 *                                         product target; also enables the `?snowflakeDays=N` fake-data scenario and test hooks
 */
export const SNOWFLAKE_ARTWORK = import.meta.env.VITE_SNOWFLAKE_ARTWORK === '1';
export const SNOWFLAKE_REVIEW = import.meta.env.VITE_SNOWFLAKE_COMPLETION_REPLAY === '1';
/** research visual stage count (Gate 3B R3 15 stages) — NOT a business target, never shown to the user */
export const VISUAL_STAGE_DAYS = 15;
