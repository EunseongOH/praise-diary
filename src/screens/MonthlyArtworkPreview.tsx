import { ArtworkSlot } from '../graphics/ArtworkSlot';
import type { SnowflakePreviewGrowth } from '../graphics/snowflake/SnowflakeArtwork';
import { previewFor } from '../graphics/artworkRegistry';
import type { MonthTheme } from '../data/types';

/** Ready to introduce only when the actual renderer and preview fixture both exist. */
export const hasMonthlyArtworkPreview = (theme?: MonthTheme): boolean => Boolean(previewFor(theme));

/** Phrases from the month's public, fictional preview diaries ONLY. Never sample text from the signed-in user's diary. */
export const previewWords = (theme?: MonthTheme): readonly string[] => previewFor(theme)?.preview.words ?? [];

/** Precompute during the splash; never block navigation or write fictional records into the diary store. */
export function prefetchMonthlyArtwork(theme: MonthTheme | undefined, reducedMotion: boolean): void {
  const preview = previewFor(theme)?.preview;
  if (preview?.prefetch) void preview.prefetch(reducedMotion).catch(() => { /* regular rendering retries */ });
}

/** Warm the *real* fifteen prefix snapshots while the opening brand / intro is on
 * screen. This code only runs on the first visit or first supported month.
 * Never send preview text to the backend and never precompute a user's diary. */
export function prefetchOnboardingGrowth(theme: MonthTheme | undefined): void {
  const spec = previewFor(theme);
  if (spec?.artwork.kind !== 'snowflake' || spec.preview.days !== 15) return;
  void Promise.all([
    import('../graphics/snowflake/sourceAdapter'),
    import('../graphics/snowflake/snapshots'),
  ]).then(([{ toEngine }, { requestHistory }]) =>
    requestHistory(toEngine([...spec.preview.entries]), false)).catch(() => {
    // The full artwork is a safe visual fallback on unsupported or slow devices.
  });
}

export function MonthlyArtworkPreview({ theme, reducedMotion, growth }: {
  theme?: MonthTheme; reducedMotion: boolean; growth?: SnowflakePreviewGrowth;
}) {
  const spec = previewFor(theme);
  if (!spec) return null;
  const { artwork, preview } = spec;
  return <div className="entry-experience__preview" data-entry-artwork-preview={artwork.kind}
    data-artwork-id={artwork.id} data-preview-days={preview.days}>
    <ArtworkSlot theme={theme} entries={[...preview.entries]} writtenDays={preview.days}
      letterCount={preview.entries.length} reducedMotion={reducedMotion} variant="preview" previewGrowth={growth} />
  </div>;
}
