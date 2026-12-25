import { lazy } from 'react';
import type { ComponentType } from 'react';
import type { DiaryEntry, MonthTheme } from '../data/types';
import { DECEMBER_PREVIEW_ENTRIES, FEBRUARY_PREVIEW_ENTRIES, JANUARY_PREVIEW_ENTRIES } from '../data/brandPreviewFixtures';
import { themesFor } from '../data/themes';
import { SNOWFLAKE_ARTWORK } from './snowflake/flags';
import type { SnowflakeVariant, SnowflakePlayback, SnowflakePreviewGrowth } from './snowflake/SnowflakeArtwork';

/**
 * One registry for Home, Collection, Saved and first-of-month introduction.
 * A new artwork needs ONE versioned registration + a MonthTheme.artworkKey.
 *
 * Never resolve modules by untrusted URL or server-provided JavaScript. Only
 * compiled, reviewed renderers can be activated by an approved app release.
 */
export type ArtworkRendererProps = {
  entries: DiaryEntry[];
  reducedMotion: boolean;
  variant: SnowflakeVariant; // extend the shared viewport union when introducing a truly new renderer
  playback?: SnowflakePlayback;
  previewGrowth?: SnowflakePreviewGrowth;
  label: string;
  onPlaybackState?: (phase: 'preparing' | 'replaying' | 'settled') => void;
};
export type ArtworkRenderer = ComponentType<ArtworkRendererProps>;
export type ArtworkPreview = {
  /** Fictional records (never a user's diary). Each distinct entryDate advances one visual stage. */
  entries: readonly DiaryEntry[];
  days: number;
  /** Short phrases cut from `entries`, shown drifting in while the introduction grows the artwork. */
  words: readonly string[];
  /** Optional asynchronous warmup using the SAME renderer's data pipeline. */
  prefetch?: (reducedMotion: boolean) => Promise<unknown>;
};
export type ArtworkRegistration = {
  id: string;
  kind: string;
  version: number;
  release: 'ready' | 'planned';
  /** Build-time switch. A planned entry must not have an active renderer. */
  renderer: ArtworkRenderer | null;
  /** Only supply when a real, matching complete-stage artwork is ready. */
  preview?: ArtworkPreview;
};

const SnowflakeRenderer: ArtworkRenderer | null = SNOWFLAKE_ARTWORK
  ? lazy(() => import('./snowflake/SnowflakeArtwork').then(module => ({ default: module.SnowflakeArtwork })))
  : null;

const SheepRenderer: ArtworkRenderer | null = SNOWFLAKE_ARTWORK
  ? lazy(() => import('./sheep/SheepArtwork').then(module => ({ default: module.SheepArtwork })))
  : null;

const ForgetMeNotRenderer: ArtworkRenderer | null = SNOWFLAKE_ARTWORK
  ? lazy(() => import('./february/ForgetMeNot').then(module => ({ default: module.ForgetMeNot })))
  : null;
const MoonRabbitRenderer: ArtworkRenderer | null = SNOWFLAKE_ARTWORK
  ? lazy(() => import('./february/MoonRabbit').then(module => ({ default: module.MoonRabbit })))
  : null;
const FEBRUARY_WORDS = ['작은 것을 돌본 하루', '먼저 안부를 물은 나', '솔직하게 물어본 용기', '나를 위해 떼어 둔 시간', '쉬어 준 것도 잘한 일', '나에게도 다정했다'];

async function prefetchSnowflakePreview(reducedMotion: boolean): Promise<void> {
  const [{ requestState }, { toEngine }] = await Promise.all([
    import('./snowflake/snapshots'),
    import('./snowflake/sourceAdapter'),
    import('./snowflake/SnowflakeArtwork'), // the renderer the preview mounts, so its reveal does not wait for it
  ]);
  await requestState(toEngine(DECEMBER_PREVIEW_ENTRIES), reducedMotion);
}

/** After a diary is deleted. Every renderer that keeps diary text in memory must be cleared here. */
export async function clearArtworkCaches(): Promise<void> {
  if (SNOWFLAKE_ARTWORK) (await import('./snowflake/snapshots')).clearSnapshots();
}

const artworkRegistry: Readonly<Record<string, ArtworkRegistration>> = Object.freeze({
  '2026-12/snowflake-v1': {
    id: '2026-12/snowflake-v1',
    kind: 'snowflake',
    version: 1,
    release: 'ready',
    renderer: SnowflakeRenderer,
    preview: {
      entries: DECEMBER_PREVIEW_ENTRIES,
      days: DECEMBER_PREVIEW_ENTRIES.length,
      words: ['차근차근 시작했다', '끝까지 마쳤다', '충분히 쉬었다', '다시 시작했다', '나에게 맞는 속도', '나를 칭찬한다'],
      prefetch: prefetchSnowflakePreview,
    },
  },
  '2027-01/sheep-v1': {
    id: '2027-01/sheep-v1',
    kind: 'sheep',
    version: 1,
    release: 'ready',
    renderer: SheepRenderer,
    preview: {
      entries: JANUARY_PREVIEW_ENTRIES,
      days: JANUARY_PREVIEW_ENTRIES.length,
      words: ['떡국을 끓였다', '내가 먼저 말했다', '들어 주었다', '눈 구경을 고른 나', '쉬어 가는 법', '새로운 걸 시작한 용기'],
      prefetch: async () => { await import('./sheep/SheepArtwork'); }, // nothing to precompute: the engine lays out 15 days in a few ms
    },
  },
  // February has two artworks. Each person keeps one of them (themes.ts, artworkChoices).
  '2027-02/forget-me-not-v1': {
    id: '2027-02/forget-me-not-v1', kind: 'forget-me-not', version: 1, release: 'ready', renderer: ForgetMeNotRenderer,
    preview: { entries: FEBRUARY_PREVIEW_ENTRIES, days: FEBRUARY_PREVIEW_ENTRIES.length, words: FEBRUARY_WORDS, prefetch: async () => { await import('./february/ForgetMeNot'); } },
  },
  '2027-02/moon-rabbit-v1': {
    id: '2027-02/moon-rabbit-v1', kind: 'moon-rabbit', version: 1, release: 'ready', renderer: MoonRabbitRenderer,
    preview: { entries: FEBRUARY_PREVIEW_ENTRIES, days: FEBRUARY_PREVIEW_ENTRIES.length, words: FEBRUARY_WORDS, prefetch: async () => { await import('./february/MoonRabbit'); } },
  },
});

/** A legacy snowflake theme with no artworkKey can still resolve its original December artwork. */
export function registrationFor(theme?: MonthTheme): ArtworkRegistration | null {
  if (!theme) return null;
  const id = theme.artworkKey ?? (theme.month === '2026-12' && theme.kind === 'snowflake'
    ? '2026-12/snowflake-v1' : undefined);
  if (!id) return null;
  const registration = artworkRegistry[id];
  return registration && registration.kind === theme.kind ? registration : null;
}

/** Ready requires both the reviewed release declaration and an enabled actual component. */
export function activeArtworkFor(theme?: MonthTheme): ArtworkRegistration | null {
  const registration = registrationFor(theme);
  return registration?.release === 'ready' && registration.renderer ? registration : null;
}

/** Full-size intro is enabled only with the SAME renderer and a complete fictional diary fixture. */
export function previewFor(theme?: MonthTheme): { artwork: ArtworkRegistration; preview: ArtworkPreview } | null {
  const artwork = activeArtworkFor(theme);
  const preview = artwork?.preview;
  if (!artwork || !preview || preview.days <= 0 ||
    new Set(preview.entries.map(entry => entry.entryDate)).size !== preview.days) return null;
  return { artwork, preview };
}

/** The artworks a person can really choose from this month: at least two, all of them drawable in this build. Else empty. */
export function choosableThemes(month: string): MonthTheme[] {
  const themes = themesFor(month);
  return themes.length > 1 && themes.every(activeArtworkFor) ? themes : [];
}
