/**
 * February 2027 for ArtworkSlot: 물망초 and 달토끼 are the same component with different data (see ForgetMeNot.tsx, MoonRabbit.tsx).
 *   home / detail   live month state          tile     the same state, still, Canvas only, no GPU context
 *   saved           the day's change once per save id; `complete` replays day 0 → 15 and then one wave of light, once
 *   preview         fictional entries; previewGrowth replays stage 1 → n, then hands over to the live state
 * Timing and the once-per-save rule are January's (sheep/SheepArtwork.tsx), so every month answers a save in the same rhythm.
 */
import { useEffect, useRef, useState } from 'react';
import type { ArtworkRendererProps } from '../artworkRegistry';
import type { SheepEntry } from '../sheep/assign';
import { ArtworkHost, type HostOptions } from '../sheep/host';
import { PRESETS } from '../sheep/motion/frame';
import type { Art } from './art';
import { assign } from './assign';
import { FebruaryFigure, MOMENT_S, WRITTEN_S } from './figure';

export const februaryOptions = (art: Art, variant: ArtworkRendererProps['variant'], still: boolean): HostOptions => ({
  type: { family: "'Pretendard Variable', Pretendard, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif", regular: 500, bold: 700 },
  view: { params: PRESETS.M7, palette: 'C7', light: 1, still: still || variant === 'tile', moment: null }, // params, palette and light are January's; unused here
  live: variant !== 'tile', gpu: variant !== 'tile', fps: 30, atmosphere: true,
  engine: { figure: (a, prev, now) => new FebruaryFigure(art, a, prev, now), glow: art.glow },
});
/** seconds after the save */
export const REPLAY = { rewind: [0.35, 0.8], first: 0.95, step: 0.19, tempo: 2.5 } as const;
export const replayMomentAt = (days: number) => REPLAY.first + (days - 1) * REPLAY.step + WRITTEN_S / REPLAY.tempo;
const GROW_MS = 2600, STAGE_MS = 165, WRITTEN_MS = (WRITTEN_S / REPLAY.tempo) * 1000;
const played = new Map<string, number>();
/** a remount within 0.5 s (React StrictMode) is the same play */
const alreadyPlayed = (id: string) => { const t = played.get(id); return t != null && performance.now() - t > 500; };

function useOsReduced() {
  const [v, set] = useState(() => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => { const m = window.matchMedia?.('(prefers-reduced-motion: reduce)'); if (!m) return; const f = () => set(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return v;
}

export function FebruaryArtwork({ art, entries, reducedMotion, variant, playback, previewGrowth, onPlaybackState }: ArtworkRendererProps & { art: Art }) {
  const still = useOsReduced() || reducedMotion, root = useRef<HTMLDivElement>(null), host = useRef<ArtworkHost | null>(null);
  const callbacks = useRef({ onPlaybackState, previewGrowth }); callbacks.current = { onPlaybackState, previewGrowth };
  const signature = entries.map(e => `${e.id}\u0000${e.entryDate}\u0000${e.createdAt}\u0000${e.artworkExcluded ?? ''}\u0000${e.body}`).join('\u0001');
  const latest = useRef<readonly SheepEntry[]>(entries); latest.current = entries;
  const growing = variant === 'preview' && !!previewGrowth && !still, active = !!previewGrowth?.active, eventId = playback?.eventId;
  const grown = useRef(false);

  useEffect(() => {
    const h = (host.current = new ArtworkHost(root.current!, februaryOptions(art, variant, still)));
    return () => { host.current = null; h.dispose(); };
  }, [art, variant, still]);

  useEffect(() => {
    const h = host.current!, all = latest.current, timers: number[] = [], later = (ms: number, f: () => void) => { timers.push(window.setTimeout(f, ms)); };
    const full = assign(art, all), upTo = (n: number) => assign(art, all.filter(e => { const d = full.dates.indexOf(e.entryDate); return d >= 0 && d < n; }));
    if (variant === 'saved') {
      const before = all.filter(e => e.id !== eventId);
      if (!playback || still || before.length === all.length || alreadyPlayed(playback.eventId)) { h.setContent(full); callbacks.current.onPlaybackState?.('settled'); return; }
      if (!played.has(playback.eventId)) played.set(playback.eventId, performance.now());
      callbacks.current.onPlaybackState?.('preparing');
      h.setContent(assign(art, before), false, full); // one atlas for before, after and the whole replay: no stall mid-play
      if (playback.kind === 'complete') {
        const s = (x: number) => x * 1000;
        later(s(REPLAY.rewind[0]), () => { h.fadeTo(0, s(REPLAY.rewind[1] - REPLAY.rewind[0])); callbacks.current.onPlaybackState?.('replaying'); });
        later(s(REPLAY.rewind[1]), () => { h.setContent(upTo(0)); h.fadeTo(1, 0); h.tempo = REPLAY.tempo; });
        full.dates.forEach((_, k) => later(s(REPLAY.first + k * REPLAY.step), () => h.setContent(upTo(k + 1), true)));
        later(s(replayMomentAt(full.dates.length)), () => { h.tempo = 1; h.playMoment(); });
        later(s(replayMomentAt(full.dates.length) + MOMENT_S), () => callbacks.current.onPlaybackState?.('settled'));
        return () => { for (const t of timers) window.clearTimeout(t); h.tempo = 1; h.fadeTo(1, 0); };
      }
      later(350, () => { h.setContent(full, true); callbacks.current.onPlaybackState?.('replaying'); });
      later(350 + GROW_MS, () => callbacks.current.onPlaybackState?.('settled'));
    } else if (growing) {
      // after the growth (or if it was cut short) the finished picture stays
      if (!active) { if (grown.current) h.setContent(full); else { h.setContent(upTo(0)); callbacks.current.previewGrowth?.onPrepared(true); } }
      else {
        grown.current = true; h.tempo = REPLAY.tempo; h.warm(full);
        full.dates.forEach((_, i) => later(i * STAGE_MS, () => h.setContent(upTo(i + 1), true)));
        later(full.dates.length * STAGE_MS + WRITTEN_MS, () => { h.tempo = 1; callbacks.current.previewGrowth?.onComplete(); });
      }
    } else h.setContent(full);
    return () => { for (const t of timers) window.clearTimeout(t); };
  }, [art, variant, still, signature, eventId, growing, active]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={root} data-february={art.id} data-motion={still || variant === 'tile' ? 'still' : 'live'} style={{ position: 'relative', width: '100%', aspectRatio: '1' }} />;
}
