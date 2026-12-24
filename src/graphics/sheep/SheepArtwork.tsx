/**
 * January 2027 "붉은 양과 해" for ArtworkSlot (registry 2027-01/sheep-v1, built in when VITE_SNOWFLAKE_ARTWORK=1).
 *   home / detail   live month state          tile     the same state, still, Canvas only, no GPU context
 *   saved           the day's change once per save id; `complete` replays day 0 → 15 and then the 15일 완성 study, once
 *   preview         fictional entries; previewGrowth replays stage 1 → n, then hands over to the live state
 * The once-per-save rule is the December rule: the app passes `playback` only right after a save, and an id plays once per
 * session, so re-entering or reloading the app never replays it.
 */
import { useEffect, useRef, useState } from 'react';
import type { ArtworkRendererProps } from '../artworkRegistry';
import { assign, type SheepEntry } from './assign';
import { ArtworkHost, type HostOptions } from './host';
import { PRESETS } from './motion/frame';
import { BIRTH_S, MOMENT_S } from './sculpture';
import { DRAFT, LEGACY, SHEEP_REVIEW } from './draft';

export { DRAFT } from './draft';
/** assignment options of every surface (M6, review only, needs the v0.9.1 glyph order) */
const LATE = { late: DRAFT.late, study: LEGACY } as const;
export const sheepOptions = (variant: ArtworkRendererProps['variant'], still: boolean): HostOptions => ({
  type: { family: "'Pretendard Variable', Pretendard, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif", regular: 500, bold: 700 },
  view: { params: PRESETS[DRAFT.preset === 'M6' ? 'M7' : DRAFT.preset], palette: DRAFT.palette, light: 1, still: still || variant === 'tile', moment: null, air: DRAFT.air },
  live: variant !== 'tile', gpu: variant !== 'tile', fps: 30, atmosphere: variant !== 'tile',
});
const GROW_MS = 2600, STAGE_MS = 165;
/**
 * 15일 완성 replay, in the December rhythm (spec 31: rewind, D1 → D15 with every stage shown, then the reward). Study numbers.
 * Seconds after the save: the saved picture stays until `rewind[0]`, fades out by `rewind[1]`, day k is laid in at
 * first + (k − 1)·step with glyphs written `tempo` times faster, and the moment starts once the last day is written.
 */
export const REPLAY = { rewind: [0.35, 0.8], first: 0.95, step: 0.19, tempo: 2.5 } as const;
export const replayMomentAt = (days: number) => REPLAY.first + (days - 1) * REPLAY.step + (BIRTH_S + 0.85 + 0.5) / REPLAY.tempo;
/** ms until the glyphs of the last day are fully written at the replay tempo (the longest curve starts 0.85 + 0.5 s late) */
const WRITTEN_MS = (BIRTH_S + 0.85 + 0.5) / REPLAY.tempo * 1000;
const played = new Map<string, number>();
/** a remount within 0.5 s (React StrictMode) is the same play */
const alreadyPlayed = (id: string) => { const t = played.get(id); return t != null && performance.now() - t > 500; };

function useOsReduced() {
  const [v, set] = useState(() => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => { const m = window.matchMedia?.('(prefers-reduced-motion: reduce)'); if (!m) return; const f = () => set(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return v;
}

export function SheepArtwork({ entries, reducedMotion, variant, playback, previewGrowth, onPlaybackState }: ArtworkRendererProps) {
  const still = useOsReduced() || reducedMotion, root = useRef<HTMLDivElement>(null), host = useRef<ArtworkHost | null>(null);
  const callbacks = useRef({ onPlaybackState, previewGrowth }); callbacks.current = { onPlaybackState, previewGrowth };
  const signature = entries.map(e => `${e.id}\u0000${e.entryDate}\u0000${e.createdAt}\u0000${e.artworkExcluded ?? ''}\u0000${e.body}`).join('\u0001');
  const latest = useRef<readonly SheepEntry[]>(entries); latest.current = entries;
  const growing = variant === 'preview' && !!previewGrowth && !still, active = !!previewGrowth?.active, eventId = playback?.eventId;
  const grown = useRef(false);

  useEffect(() => {
    const h = (host.current = new ArtworkHost(root.current!, sheepOptions(variant, still)));
    if (SHEEP_REVIEW && LEGACY) void import('../../dev/januaryLab/legacy').then(m => { if (host.current === h) h.setOptions({ compose: m.legacyCompose('M6') }); });
    return () => { host.current = null; h.dispose(); };
  }, [variant, still]);

  useEffect(() => {
    const h = host.current!, all = latest.current, timers: number[] = [], later = (ms: number, f: () => void) => { timers.push(window.setTimeout(f, ms)); };
    const full = assign(all, LATE);
    if (variant === 'saved') {
      const before = all.filter(e => e.id !== eventId);
      if (!playback || still || before.length === all.length || alreadyPlayed(playback.eventId)) { h.setContent(full); callbacks.current.onPlaybackState?.('settled'); return; }
      if (!played.has(playback.eventId)) played.set(playback.eventId, performance.now());
      callbacks.current.onPlaybackState?.('preparing');
      h.setContent(assign(before, LATE), false, full); // one atlas for before, after and the whole replay: no stall mid-play
      if (playback.kind === 'complete') {
        const dates = full.dates, upTo = (n: number) => assign(all.filter(e => dates.indexOf(e.entryDate) < n), LATE), s = (x: number) => x * 1000;
        later(s(REPLAY.rewind[0]), () => { h.fadeTo(0, s(REPLAY.rewind[1] - REPLAY.rewind[0])); callbacks.current.onPlaybackState?.('replaying'); });
        later(s(REPLAY.rewind[1]), () => { h.setContent(upTo(0)); h.fadeTo(1, 0); h.tempo = REPLAY.tempo; });
        dates.forEach((_, k) => later(s(REPLAY.first + k * REPLAY.step), () => h.setContent(upTo(k + 1), true)));
        later(s(replayMomentAt(dates.length)), () => { h.tempo = 1; h.playMoment(); });
        later(s(replayMomentAt(dates.length) + MOMENT_S), () => callbacks.current.onPlaybackState?.('settled'));
        return () => { for (const t of timers) window.clearTimeout(t); h.tempo = 1; h.fadeTo(1, 0); };
      }
      later(350, () => { h.setContent(full, true); callbacks.current.onPlaybackState?.('replaying'); });
      later(350 + GROW_MS, () => callbacks.current.onPlaybackState?.('settled'));
    } else if (growing) {
      const dates = full.dates, upTo = (n: number) => assign(all.filter(e => dates.indexOf(e.entryDate) < n && dates.includes(e.entryDate)), LATE);
      // after the growth (or if it was cut short) the finished picture stays: the introduction holds it on screen.
      // The growth writes glyphs as fast as the 15일 replay (tempo), so the sun is whole before the hold.
      if (!active) { if (grown.current) h.setContent(full); else { h.setContent(upTo(0)); callbacks.current.previewGrowth?.onPrepared(true); } }
      else { grown.current = true; h.tempo = REPLAY.tempo; h.warm(full); dates.forEach((_, i) => later(i * STAGE_MS, () => h.setContent(upTo(i + 1), true))); later(dates.length * STAGE_MS + WRITTEN_MS, () => callbacks.current.previewGrowth?.onComplete()); }
    } else h.setContent(full);
    return () => { for (const t of timers) window.clearTimeout(t); };
  }, [variant, still, signature, eventId, growing, active]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={root} data-sheep={still || variant === 'tile' ? 'still' : 'live'} style={{ position: 'relative', width: '100%', aspectRatio: '1' }} />;
}
