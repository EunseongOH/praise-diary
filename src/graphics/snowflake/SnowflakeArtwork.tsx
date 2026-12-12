/**
 * The December snowflake for ArtworkSlot. One engine for every screen:
 *   home / detail   I3 idle motion of the month state (Gate 3B R3 stage of the distinct-day count, research 15 stages)
 *   tile            the same state, still frame (no motion, no reward)
 *   preview         same restrained I3 idle motion as home, without replay, interaction or private diary text
 *   saved + event   once per save (event id = the saved entry id):
 *     growth / addition  the day's real change S(before) → S(after) with the smooth G1 schedule (positions never move)
 *     complete           G1 growth replay (rewind → D1 … Dn) + SB-Balanced snowglobe reward, then I3.
 *                        Auto only when the month has a real targetDays and the save crossed it (App `mode`), or — review
 *                        builds only — when the save crossed the research visual stage (14 → 15 distinct days).
 * Reduced motion (app setting or OS): no replay, no particles; the after-save state is shown still.
 * States are built in a worker (shared cache); nothing is shown until the month state exists (no fake artwork).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DiaryEntry } from '../../data/types';
import { SNOWFLAKE_REVIEW, VISUAL_STAGE_DAYS } from './flags';
import { FILM } from '../../data/journeyReview';
import { distinctDays, toEngine } from './sourceAdapter';
import { peekState, requestHistory, requestState, stateNow } from './snapshots';
import { retainsUnchangedEntries } from './retention';
import { SnowflakeStatic } from './SnowflakeStatic';
import { SnowflakeOnboardingGrowth } from './SnowflakeOnboardingGrowth';
import { SnowflakeEvent, newEventStats } from './SnowflakeEvent';
import { EventTimeline } from './eventClock';
import { PresentationClock, newStats } from './clock';
import { registerClock, registerEvent } from './reviewHooks';
import { smoothPlan, type SPlan } from './core/snowflakeGrowthReward/smoothReveal';
import { rewardPlan } from './core/snowflakeGrowthReward/snowglobe';
import { phaseOf, windows } from './core/snowflakeGrowthReward/timeline';
import { dayWindows, eventKind } from './events';
import { PRE } from './core/snowflakeCompletion/timeline';
import type { Snap } from './core/snowflakeGrowthReplay/snapshots';
import type { Entry } from './core/multiHelix/engine';

export type SnowflakeVariant = 'home' | 'detail' | 'tile' | 'saved' | 'preview';
export type SnowflakePlayback = { kind: 'growth' | 'addition' | 'complete'; eventId: string };
export type SnowflakePreviewGrowth = {
  active: boolean; onPrepared: (ready: boolean) => void; onComplete: () => void;
};
type Props = { entries: DiaryEntry[]; reducedMotion: boolean; variant: SnowflakeVariant; playback?: SnowflakePlayback;
  previewGrowth?: SnowflakePreviewGrowth; label: string;
  onPlaybackState?: (phase: 'preparing' | 'replaying' | 'settled') => void };

/** one save plays once per session; a remount within 0.5 s (React StrictMode) is the same play, not a replay */
const started = new Map<string, number>();
const alreadyPlayed = (id: string) => { const t = started.get(id); return t != null && performance.now() - t > 500; };

function useOsReduced() {
  const [v, setV] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => { const m = window.matchMedia?.('(prefers-reduced-motion: reduce)'); if (!m) return; const f = () => setV(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return v;
}
type LoadedMonth = { input: Entry[]; still: boolean; snap: Snap };

/** Retryable month state. Keep a verified unchanged earlier snapshot while an added diary is being drawn. */
function useMonthState(E: Entry[], still: boolean) {
  const [loaded, setLoaded] = useState<LoadedMonth | null>(() => {
    const hit = peekState(E, still);
    return hit ? { input: E, still, snap: hit } : null;
  });
  const [failedFor, setFailedFor] = useState<Entry[] | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setFailedFor(null);
    if (!E.length) { setLoaded(null); return; }
    const hit = peekState(E, still);
    if (hit) { setLoaded({ input: E, still, snap: hit }); return; }
    // If a diary was edited/deleted (or the month changed), release the old
    // snapshot immediately instead of retaining its previous body in React state.
    setLoaded(previous => previous && (previous.still !== still ||
      !retainsUnchangedEntries(previous.input, E)) ? null : previous);
    void requestState(E, still).then(snap => {
      if (alive) { setLoaded({ input: E, still, snap }); setFailedFor(null); }
    }).catch(() => { if (alive) setFailedFor(E); });
    return () => { alive = false; };
  }, [E, still, attempt]);

  const safe = !!loaded && loaded.still === still && retainsUnchangedEntries(loaded.input, E);
  const exact = safe && loaded!.input.length === E.length;
  return {
    state: E.length && safe ? loaded!.snap : null,
    fresh: exact,
    failed: failedFor === E,
    retry: () => { setFailedFor(null); setAttempt(n => n + 1); },
  };
}

/** Delayed status avoids a distracting flash on fast devices; retry is only an action on non-tile screens. */
function SnowflakeWait({ failed, retry, interactive = true }: {
  failed: boolean; retry: () => void; interactive?: boolean;
}) {
  const [visible, setVisible] = useState(failed);
  useEffect(() => {
    if (failed) { setVisible(true); return; }
    setVisible(false);
    const timer = window.setTimeout(() => setVisible(true), 350);
    return () => window.clearTimeout(timer);
  }, [failed]);
  return <div className="snowflake-wait" data-snowflake={failed ? 'failed' : 'pending'}
    role={failed ? 'alert' : 'status'} aria-live="polite">
    {visible && <div className="snowflake-wait__copy">
      <p>{failed ? '눈꽃을 보여드리지 못했어요.' : '눈꽃을 그리고 있어요.'}</p>
      {failed && interactive && <button type="button" className="snowflake-wait__retry" onClick={retry}>다시 그리기</button>}
    </div>}
  </div>;
}

export function SnowflakeArtwork({ entries, reducedMotion, variant, playback, previewGrowth, label, onPlaybackState }: Props) {
  const osReduced = useOsReduced();
  const still = reducedMotion || osReduced;
  const sig = entries.map(e => `${e.id}\u0000${e.entryDate}\u0000${e.createdAt}\u0000${e.body}`).join('\u0001');
  const E = useMemo(() => toEngine(entries), [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  const { state, fresh, failed, retry } = useMonthState(E, still);
  const interactive = variant !== 'tile' && variant !== 'preview';
  const event = useMemo(() => {
    if (variant !== 'saved' || !playback || still || alreadyPlayed(playback.eventId)) return null;
    const before = E.filter(e => e.id !== playback.eventId);
    if (before.length === E.length) return null;
    const dB = distinctDays(before), dA = distinctDays(E);
    const kind = eventKind(playback.kind, dB, dA, SNOWFLAKE_REVIEW, VISUAL_STAGE_DAYS);
    return { id: playback.eventId, before, complete: kind === 'complete' && dA >= 2 && before.length > 0, kind };
  }, [variant, playback?.eventId, playback?.kind, still, E]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // A failed initial snapshot must not hold a successful save in "preparing" forever.
    if (variant === 'saved' && (!event || failed)) onPlaybackState?.('settled');
  }, [variant, event, failed, onPlaybackState]);
  if (!E.length) return null;
  // First-ever praise needs the real first snapshot, never fictional day-zero artwork.
  if (event && event.before.length === 0) {
    if (!state || !fresh) return <SnowflakeWait failed={failed} retry={retry} interactive={interactive} />;
    return <SnowflakeFirstGrowth key={event.id} id={event.id} snap={state} label={label} onPlaybackState={onPlaybackState} />;
  }
  if (event) return <SnowflakeSaveEvent key={event.id} id={event.id} before={event.before} after={E} complete={event.complete} kind={event.kind} label={label} fallback={state} onPlaybackState={onPlaybackState} />;
  if (!state) return <SnowflakeWait failed={failed} retry={retry} interactive={interactive} />;
  if (variant === 'preview' && previewGrowth && !still && fresh) return <SnowflakeOnboardingGrowth
    entries={E} final={state} active={previewGrowth.active} onPrepared={previewGrowth.onPrepared}
    onComplete={previewGrowth.onComplete} label={label} />;
  return <div className="snowflake-artwork-frame" data-snowflake={fresh ? 'ready' : failed ? 'previous-failed' : 'previous-pending'}>
    <SnowflakeStatic key={still ? 'still' : 'live'} snap={state} live={!still && variant !== 'tile'} label={label} />
    {!fresh && (failed ? <SnowflakeWait failed retry={retry} interactive={interactive} />
      : <span className="snowflake-wait__sr" role="status">눈꽃을 이어 그리고 있어요.</span>)}
  </div>;
}

/** One real first-day growth, without requiring a fictitious day-zero artwork. */
function SnowflakeFirstGrowth({ id, snap, label, onPlaybackState }: {
  id: string; snap: Snap; label: string;
  onPlaybackState?: (phase: 'preparing' | 'replaying' | 'settled') => void;
}) {
  const [settled, setSettled] = useState(false);
  const notified = useRef(false);
  useEffect(() => {
    if (!started.has(id)) started.set(id, performance.now());
    onPlaybackState?.('replaying');
    // Animation end is the normal path. A stopped/unsupported CSS animation
    // must not permanently trap the user's save-success action.
    const fallback = window.setTimeout(() => {
      if (notified.current) return;
      notified.current = true;
      setSettled(true);
      onPlaybackState?.('settled');
    }, 2600);
    return () => window.clearTimeout(fallback);
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const finish = () => {
    if (notified.current) return;
    notified.current = true;
    setSettled(true);
    onPlaybackState?.('settled');
  };
  return <div className={settled ? 'snowflake-first-grow snowflake-first-grow--settled' : 'snowflake-first-grow'}
    data-snowflake="first-growth" data-phase={settled ? 'settled' : 'replaying'}
    onAnimationEnd={(e) => { if (e.target === e.currentTarget) finish(); }}>
    <SnowflakeStatic snap={snap} live label={label} />
  </div>;
}

function SnowflakeSaveEvent({ id, before, after, complete, kind, label, fallback, onPlaybackState }: { id: string; before: Entry[]; after: Entry[]; complete: boolean; kind: string; label: string; fallback: Snap | null; onPlaybackState?: (phase: 'preparing' | 'replaying' | 'settled') => void }) {
  const [tl] = useState(() => new EventTimeline(new PresentationClock(newStats())));
  const [stats] = useState(newEventStats);
  // inputs: B = the state before the save (normally cached from home), the after state / history from the worker
  const [B, setB] = useState<Snap | null>(() => (before.length ? peekState(before, false) ?? null : null));
  const [final, setFinal] = useState<Snap | null>(() => peekState(after, false) ?? null);
  const [hist, setHist] = useState<Snap[] | null>(null);
  const [replayFailed, setReplayFailed] = useState(false);
  const [replayAttempt, setReplayAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setReplayFailed(false);
    const fail = () => { if (alive) setReplayFailed(true); };
    if (!B && before.length) void requestState(before, false).then(s => { if (alive) setB(s); }).catch(fail);
    if (!final) void requestState(after, false).then(s => { if (alive) setFinal(s); }).catch(fail);
    if (complete && !hist) void requestHistory(after, false).then(s => { if (alive) setHist(s); }).catch(fail);
    return () => { alive = false; };
  }, [replayAttempt]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (replayFailed) onPlaybackState?.('settled'); // A failed animation cannot block the saved diary.
  }, [replayFailed, onPlaybackState]);
  const n = complete ? new Set(after.map(e => e.entryDate)).size : 2;
  const w = useMemo(() => (complete ? windows(7, n) : dayWindows()), [complete, n]);
  // the replay may only start when its first state exists (complete: B + S(1); day: B + after)
  const startable = !!B && (complete ? !!hist : !!final);
  const plans = useMemo(() => new Map<number, SPlan>(), []);
  const plan = useMemo(() => (k: number) => {
    let p = plans.get(k);
    if (!p) {
      p = complete
        ? smoothPlan(k, k === 1 ? B! : hist?.[k - 2] ?? stateNow(prefix(after, k - 1), false), hist?.[k - 1] ?? stateNow(prefix(after, k), false), w, 'G1')
        : smoothPlan(2, B!, final!, w, 'G1');
      plans.set(k, p);
    }
    return p;
  }, [B, final, hist, complete, w, plans, after]);
  const reward = useMemo(() => (complete && final ? rewardPlan('balanced', final, w) : null), [complete, final, w]);
  useEffect(() => tl.attach(), [tl]);
  useEffect(() => registerClock(tl.clock), [tl]);
  useEffect(() => {
    if (!startable) { onPlaybackState?.('preparing'); return; }
    onPlaybackState?.('replaying');
    if (!started.has(id)) started.set(id, performance.now());
    tl.len = w.len;
    tl.speed = FILM && complete ? (new URLSearchParams(location.search).get('speed') === '1' ? 1 : 1.5) : 1;
    tl.onDone = () => { tl.clock.play(); onPlaybackState?.('settled'); }; // real timeline completion, not a timer guess
    tl.start(complete ? -PRE : -0.45);
    return () => { tl.pause(); tl.clock.pause(); };
  }, [startable]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => registerEvent(id, () => ({ kind: complete ? 'complete' : kind, phase: phaseOf(tl.e, w), e: tl.e, len: w.len, playing: tl.playing, leaks: stats.leaks, frameMs: [...tl.frameMs], frameE: [...tl.frameE], maxText: stats.maxText, maxFrost: stats.maxFrost, rewardFrames: stats.rewardFrames })), [id, tl, w, stats, complete, kind]);
  // Saved screen is newly mounted: its older, already verified B snapshot is the
  // safe fallback even when useMonthState has not resolved the just-saved month yet.
  const safeFallback = B ?? fallback;
  if (replayFailed) return <div className="snowflake-artwork-frame" data-snowflake="replay-failed">
    {safeFallback && <SnowflakeStatic snap={safeFallback} live={false} label={label} />}
    <SnowflakeWait failed retry={() => { setReplayFailed(false); setReplayAttempt(n => n + 1); }} />
  </div>;
  if (!startable || !B) return safeFallback
    ? <div className="snowflake-artwork-frame" data-snowflake="replay-pending">
        <SnowflakeStatic snap={safeFallback} live={false} label={label} />
        <span className="snowflake-wait__sr" role="status">눈꽃을 이어 그리고 있어요.</span>
      </div>
    : <SnowflakeWait failed={false} retry={() => setReplayAttempt(n => n + 1)} />;
  return <SnowflakeEvent B={B} final={final} plan={plan} w={w} reward={reward} tl={tl} mountAt={w.mountD15} label={label} stats={stats} />;
}
function prefix(E: Entry[], k: number) { const d = [...new Set(E.map(e => e.entryDate))].sort(); return E.filter(e => e.entryDate <= d[k - 1]!); }
