import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { MonthTheme } from '../data/types';
import { SNOWFLAKE_REVIEW } from '../graphics/snowflake/flags';
import { bootBrandShownMs } from '../lib/bootSplash';
import { hasMonthlyArtworkPreview, MonthlyArtworkPreview, prefetchMonthlyArtwork, prefetchOnboardingGrowth } from './MonthlyArtworkPreview';

export type EntryScenario = 'first' | 'return' | 'empty-return' | 'new-month';
type Phase = 'brand' | 'intro' | 'reveal' | 'gather' | 'hold' | 'fade';

const phases: Phase[] = ['brand', 'intro', 'reveal', 'gather', 'hold', 'fade'];
// Brand 1.7 s + intro 1.8 s + title .5 s + genuine day-1..15 growth 2.5 s + living hold 1.5 s + fade .5 s = 8.5 s.
// A slow GPU/worker may add up to 2.2 s of preparation, but can never trap the visitor.
const durations = [1700, 1800, 500, 2500, 1500, 500];
const returnBrandDuration = 800;

/** Short fragments from the public, fictional December preview entries ONLY.
 * Never sample or animate text from the signed-in user's private diary. */
const DECEMBER_PREVIEW_WORDS = [
  '차근차근 시작했다', '끝까지 마쳤다', '충분히 쉬었다',
  '다시 시작했다', '나에게 맞는 속도', '나를 칭찬한다',
] as const;

/** Review URLs only. In ordinary builds do not read query strings or make onboarding history. */
export function reviewEntryScenario(search: string, hasEntries: boolean, month: string): EntryScenario | null {
  if (!SNOWFLAKE_REVIEW) return null;
  const q = new URLSearchParams(search);
  const forced = q.get('entryScenario');
  if (forced === 'first' || forced === 'return' || forced === 'empty-return' || forced === 'new-month') return forced;
  if (q.get('entryPreview') !== '1') return null;
  try {
    const seen = sessionStorage.getItem('dajeongrok:entry:v1:seen') === '1';
    const seenMonth = sessionStorage.getItem('dajeongrok:entry:v1:month:' + month) === '1';
    if (!seen) return 'first';
    if (!seenMonth) return 'new-month';
    return hasEntries ? 'return' : 'empty-return';
  } catch { return hasEntries ? 'return' : 'first'; }
}

/** "Seen app" and "seen this month's REAL artwork" are independent.
 * Months without a finished renderer must remain eligible for an introduction later.
 */
export function markEntrySeen(month: string, artworkIntroduced = true) {
  try {
    sessionStorage.setItem('dajeongrok:entry:v1:seen', '1');
    if (artworkIntroduced) sessionStorage.setItem('dajeongrok:entry:v1:month:' + month, '1');
  } catch { /* Review still works if storage is blocked. */ }
}

/** In QA one may inspect a different month's artwork without changing the app's date or records. */
export function reviewEntryMonth(search: string, actualMonth: string): string {
  if (!SNOWFLAKE_REVIEW) return actualMonth;
  const requested = new URLSearchParams(search).get('entryMonth');
  return requested && /^20\d{2}-(0[1-9]|1[0-2])$/.test(requested) ? requested : actualMonth;
}

export function EntryExperience({ scenario, reducedMotion, artworkReducedMotion = false, theme, onFinish, onStage, onStageFinished, onArtworkPrepared }: {
  scenario: EntryScenario; reducedMotion: boolean; artworkReducedMotion?: boolean;
  theme?: MonthTheme; onFinish: (artworkIntroduced: boolean, method: 'automatic' | 'skip' | 'escape', variant: 'short' | 'full', endingStage: Phase) => void;
  onStage?: (phase: Phase, variant: 'short' | 'full') => void;
  onStageFinished?: (phase: Phase, elapsedMs: number) => void;
  onArtworkPrepared?: (status: 'ready' | 'fallback' | 'timeout', elapsedMs: number) => void;
}) {
  const supportedArtwork = hasMonthlyArtworkPreview(theme);
  // The user's setting affects only monthly artwork, not the introductory copy or the 3D jar.
  const artworkStill = reducedMotion || artworkReducedMotion;
  // 2027-01 has no live artwork yet. Do not misrepresent an unavailable preview as finished.
  const short = scenario === 'return' || scenario === 'empty-return' || !supportedArtwork;
  const [phase, setPhase] = useState<Phase>('brand');
  const [growthReady, setGrowthReady] = useState(false);
  const [growthFailed, setGrowthFailed] = useState(false);
  // The same brand scene was already on screen while signing in (index.html): its time counts, so nothing waits longer.
  const [brandShown] = useState(bootBrandShownMs);
  const callback = useRef(onFinish);
  callback.current = onFinish;
  const stageCallback = useRef(onStage);
  stageCallback.current = onStage;
  const stageFinishedCallback = useRef(onStageFinished);
  stageFinishedCallback.current = onStageFinished;
  const artworkCallback = useRef(onArtworkPrepared);
  artworkCallback.current = onArtworkPrepared;
  const stageStartedAt = useRef(performance.now() - brandShown);
  const measuredPhase = useRef<Phase | null>(null);
  const artworkStartedAt = useRef<number | null>(null);
  const artworkReported = useRef(false);
  const completeStage = () => {
    if (measuredPhase.current === phase) return;
    measuredPhase.current = phase;
    stageFinishedCallback.current?.(phase, Math.max(0, performance.now() - stageStartedAt.current));
  };
  const advanceTo = (next: Phase) => {
    completeStage();
    stageStartedAt.current = performance.now();
    setPhase(next);
  };
  const reportArtwork = (status: 'ready' | 'fallback' | 'timeout') => {
    if (artworkReported.current) return;
    artworkReported.current = true;
    artworkCallback.current?.(status, Math.max(0, performance.now() - (artworkStartedAt.current ?? performance.now())));
  };
  const completed = useRef(false);
  useEffect(() => { stageCallback.current?.(phase, short ? 'short' : 'full');
    if (phase === 'gather' && artworkStartedAt.current === null) artworkStartedAt.current = performance.now();
  }, [phase, short]);
  const skipRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const finish = (method: 'automatic' | 'skip' | 'escape' = 'automatic') => {
    if (completed.current) return;
    completed.current = true;
    completeStage();
    callback.current(!short && supportedArtwork, method, short ? 'short' : 'full', phase);
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;
  useEffect(() => {
    const original = document.querySelector<HTMLElement>('.app-shell');
    if (original) original.inert = true;
    // The skip control is hidden during the moving brand scene, where focusing it fails silently. Focus the dialog
    // itself then (no visible ring), so assistive technology starts inside it and Tab reaches the skip control next.
    const skip = skipRef.current;
    (skip && getComputedStyle(skip).visibility !== 'hidden' ? skip : dialogRef.current)?.focus({ preventScroll: true });
    return () => { if (original) original.inert = false; };
  }, []);
  useEffect(() => {
    if (short) return;
    prefetchMonthlyArtwork(theme, artworkStill);
    if (!artworkStill) prefetchOnboardingGrowth(theme);
  }, [theme?.month, artworkStill, short]);
  useEffect(() => {
    if (reducedMotion) return;
    if (short) {
      const t = window.setTimeout(() => finishRef.current(), Math.max(0, returnBrandDuration - brandShown));
      return () => window.clearTimeout(t);
    }
    // Each scene starts its own clock once it is on screen. Timers set all at once from the start would come due
    // together after a stall (a slow phone starting the artwork renderer) and skip the scenes that show the artwork.
    const index = phases.indexOf(phase);
    // The gathering words must move in sync with the real, precomputed 1..15 growth;
    // allow a short preparation grace period, but fail open to the finished artwork.
    const isSnowflakeGrowth = !artworkStill && theme?.artworkKey === '2026-12/snowflake-v1';
    if (phase === 'gather' && isSnowflakeGrowth) {
      const safety = window.setTimeout(() => {
        if (!growthReady && !growthFailed) reportArtwork('timeout');
        advanceTo('hold');
      }, growthFailed ? 400 : growthReady ? 5000 : 3500);
      return () => window.clearTimeout(safety);
    }
    const wait = index ? durations[index]! : Math.max(0, durations[0]! - brandShown);
    const next = phases[index + 1];
    const t = window.setTimeout(() => next ? advanceTo(next) : finishRef.current(), wait);
    return () => window.clearTimeout(t);
  }, [scenario, reducedMotion, artworkStill, theme?.artworkKey, short, phase, growthReady, growthFailed]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); finishRef.current('escape'); } };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, []);
  const advance = () => {
    if (reducedMotion && !short && phase === 'brand') { advanceTo('hold'); return; }
    finish('skip');
  };
  const newMonth = scenario === 'new-month';
  const showBrand = short || phase === 'brand';
  const showMonthly = !short && phase !== 'brand' && phase !== 'intro';
  const isArtworkVisible = phase === 'gather' || phase === 'hold' || phase === 'fade';
  const snowflakeGrowth = !artworkStill && theme?.artworkKey === '2026-12/snowflake-v1';
  const gatherWords = phase === 'gather' && snowflakeGrowth && growthReady && !growthFailed;
  const title = theme?.title ?? '이번 달의 작품';
  return createPortal(<section ref={dialogRef} tabIndex={-1} className="entry-experience" role="dialog" aria-modal="true"
    aria-label="다정록 첫 만남" data-entry-scenario={scenario} data-entry-phase={phase}
    data-motion={reducedMotion ? 'off' : 'on'} data-artwork-motion={artworkStill ? 'off' : 'on'}
    data-entry-growth={snowflakeGrowth ? growthFailed ? 'fallback' : growthReady ? 'ready' : 'preparing' : 'disabled'}
    data-brand-art={showBrand ? 'window' : 'none'}
    data-artwork-supported={supportedArtwork ? 'true' : 'false'}>
    {showBrand && <img className="entry-experience__brand-art"
      src={import.meta.env.BASE_URL + 'assets/branding/entry-window.webp'}
      alt="" aria-hidden="true" draggable={false} loading="eager" />}
    <div className="entry-experience__stage">
      {showBrand && <div className="entry-experience__brand">
        <h1>다정록</h1><p>오늘도 나에게 다정한 한 줄</p>
      </div>}
      {!short && phase === 'intro' && <div className="entry-experience__copy" aria-live="off">
        {newMonth
          ? <p>이번 달에도 다정함을 모아서<br /><strong>‘{title}’</strong>을 만들어 봐요.</p>
          : <><p>하루하루 나에게 건넨 칭찬이 모여</p><p>매달 하나의 작품이 돼요.</p></>}
      </div>}
      {showMonthly && <div className="entry-experience__monthly">
        <p className="entry-experience__eyebrow">이번 달의 작품</p>
        <h2>{title}</h2>
        <div className="entry-experience__artwork-stage">
          <div className="entry-experience__artwork-wrap" aria-hidden={!isArtworkVisible}>
            <MonthlyArtworkPreview theme={theme} reducedMotion={artworkStill}
              growth={snowflakeGrowth ? {
                active: phase === 'gather',
                onPrepared: ready => { reportArtwork(ready ? 'ready' : 'fallback'); if (ready) setGrowthReady(true); else setGrowthFailed(true); },
                onComplete: () => { if (phase === 'gather') advanceTo('hold'); },
              } : undefined} />
          </div>
          {gatherWords && <div className="entry-experience__words" data-entry-words="gather" aria-hidden="true">
            {DECEMBER_PREVIEW_WORDS.map((word, index) =>
              <span className="entry-experience__word" key={index}>{word}</span>)}
          </div>}
        </div>
      </div>}
    </div>
    <button ref={skipRef} type="button" className="entry-experience__skip" onClick={advance}>
      {reducedMotion ? (!short && phase === 'brand' ? '다음' : '홈으로') : '건너뛰기'}
    </button>
  </section>, document.body);
}
