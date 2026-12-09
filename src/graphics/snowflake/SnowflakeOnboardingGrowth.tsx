/**
 * First-visit only: a short, faithful S(1)->S(15) snowflake bloom.
 * Every frame comes from the same Gate 3B R3 snapshots and Gate 3E G1
 * glyph cross-fade as the real saved-screen completion replay.
 *
 * No actual diary text is read here: entries are the fixed brand preview fixtures.
 * The fully-rendered final artwork sits beneath the cover, ready for a seamless
 * handoff to the ordinary I3 idle-motion SnowflakeStatic on completion.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Entry } from './core/multiHelix/engine';
import type { Snap } from './core/snowflakeGrowthReplay/snapshots';
import { CX, CY } from './core/fullSnowflake/engine';
import { newRStats, createReplayRenderer, type RDraw, type RLight } from './core/snowflakeGrowthReplay/rendererAdapter';
import { smoothPlan, sdrawsOf, alphaS } from './core/snowflakeGrowthReward/smoothReveal';
import type { Windows } from './core/snowflakeGrowthReward/timeline';
import { requestHistory } from './snapshots';
import { SnowflakeStatic } from './SnowflakeStatic';

/** 230ms for the tiny seed + 14 rapid transitions (~162ms each). */
export const INTRO_GROWTH_MS = 2500;
const SEED_MS = 230;
/** Blend the last replay frame into the already-mounted I3 canvas; no blank swap. */
const HANDOFF_MS = 240;

/** The same G1 day-boundary planner as the saved-screen replay, only accelerated.
 * No artificial scaling of the final object and no later-day glyphs before their stage. */
function introductionWindows(n: number): Windows {
  const end = INTRO_GROWTH_MS / 1000, seed = SEED_MS / 1000;
  const tau = Array.from({ length: n + 1 }, (_, k) =>
    k === 0 ? Number.NaN : k === 1 ? seed : seed + ((k - 1) / (n - 1)) * (end - seed));
  return {
    len: end, n, rewind: [0, seed], hold: [seed, seed], grow: [seed, end],
    complete: [end, end], reward: [end, end], settle: [end, end],
    tau, mountD15: end, handoff: [end, end],
  };
}

/** Exported pure mapping for exact stage/timing assertions without a GPU. */
export function introductionDay(elapsedMs: number, days = 15): number {
  const t = Math.max(0, Math.min(INTRO_GROWTH_MS, elapsedMs));
  if (t <= SEED_MS) return 1;
  return Math.min(days, 2 + Math.floor(((t - SEED_MS) / (INTRO_GROWTH_MS - SEED_MS)) * (days - 1)));
}

type Props = {
  entries: Entry[];
  final: Snap;
  active: boolean;
  label: string;
  onPrepared: (ready: boolean) => void;
  onComplete: () => void;
};

export function SnowflakeOnboardingGrowth({ entries, final, active, label, onPrepared, onComplete }: Props) {
  const [history, setHistory] = useState<Snap[] | null>(null);
  const [finished, setFinished] = useState(false);
  const [failed, setFailed] = useState(false);
  const [blend, setBlend] = useState(false);
  const [blendDone, setBlendDone] = useState(false);
  const callbacks = useRef({ onPrepared, onComplete });
  callbacks.current = { onPrepared, onComplete };
  const coverRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const started = useRef(false);
  // If the worker or GPU takes too long, the parent advances to 'hold'.
  // Never leave an opaque blank canvas covering the completed preview.
  useEffect(() => {
    if (active) started.current = true;
    else if (started.current && !finished) setFinished(true);
  }, [active, finished]);
  // Only a successfully painted D15 frame may blend. On a worker/GPU failure
  // or parent timeout the empty cover disappears immediately (fail open).
  useEffect(() => {
    if (!finished || !blend) return;
    const timer = window.setTimeout(() => setBlendDone(true), HANDOFF_MS + 60);
    return () => window.clearTimeout(timer);
  }, [finished, blend]);

  useEffect(() => {
    let current = true;
    void requestHistory(entries, false).then(result => {
      if (!current) return;
      if (result.length !== 15) throw new Error('intro_growth_requires_15_real_stages');
      setHistory(result);
      callbacks.current.onPrepared(true);
    }).catch(() => {
      if (!current) return;
      setFailed(true);
      setFinished(true);
      callbacks.current.onPrepared(false);
    });
    return () => { current = false; };
  }, [entries]);

  const plans = useMemo(() => {
    if (!history) return null;
    const w = introductionWindows(history.length);
    return { w, stages: history.slice(1).map((snap, i) =>
      smoothPlan(i + 2, history[i]!, snap, w, 'G1')) };
  }, [history]);

  useEffect(() => {
    if (!active || !plans || !history || finished || failed) return;
    const canvas = canvasRef.current, cover = coverRef.current;
    if (!canvas || !cover) return;
    let frame = 0, elapsed = 0, last = 0, alive = true;
    let renderer: ReturnType<typeof createReplayRenderer>;
    try {
      renderer = createReplayRenderer(canvas, history.at(-1)!.is, newRStats());
      renderer.setView(1, CX, CY);
    } catch {
      setFailed(true); setFinished(true);
      callbacks.current.onComplete();
      return;
    }
    const draws: RDraw[] = [], lights: RLight[] = [];
    let lastDay = -1;
    const onFrame = (now: number) => {
      if (!alive) return;
      if (document.visibilityState !== 'visible') { last = 0; frame = requestAnimationFrame(onFrame); return; }
      if (last) elapsed += Math.min(90, now - last);
      last = now;
      const t = Math.min(INTRO_GROWTH_MS, elapsed) / 1000;
      const day = introductionDay(elapsed, history.length);
      if (day !== lastDay) {
        cover.setAttribute('data-growth-day', String(day));
        lastDay = day;
      }
      draws.length = 0; lights.length = 0;
      let state = history[0]!.is;
      if (day === 1) {
        const alpha = Math.min(1, t / (SEED_MS / 1000));
        const amount = alpha * alpha * (3 - 2 * alpha);
        state.rs.st.active.forEach((_, i) => draws.push({ is: state, i, alpha: amount }));
        state.particles.forEach((_, i) => lights.push({ is: state, i, alpha: amount }));
      } else {
        const plan = plans.stages[day - 2]!;
        const states = [plan.P.is, plan.C.is] as const;
        const { useC, draws: glyphs } = sdrawsOf(plan, t);
        for (const item of glyphs) draws.push({ is: states[item.st], i: item.i, alpha: item.alpha });
        const p = plan.partP.map(x => ({ is: plan.P.is, i: x.i, alpha: alphaS(x, t), dir: x.dir }));
        const c = plan.partC.map(x => ({ is: plan.C.is, i: x.i, alpha: alphaS(x, t), dir: x.dir }));
        for (const item of useC ? [...c, ...p.filter(x => x.dir !== 0)] : [...p, ...c.filter(x => x.dir !== 0)]) {
          if (item.alpha > 0) lights.push({ is: item.is, i: item.i, alpha: item.alpha });
        }
        state = plan.C.is;
      }
      try { renderer.draw(t, draws, lights, state); } catch {
        setFailed(true); setFinished(true); callbacks.current.onComplete(); return;
      }
      if (elapsed >= INTRO_GROWTH_MS) {
        // The replay canvas now holds the exact final S(15) frame.
        // Keep it covering the pre-rendered I3 canvas during the blend.
        setBlend(true);
        setFinished(true);
        callbacks.current.onComplete();
        return;
      }
      frame = requestAnimationFrame(onFrame);
    };
    frame = requestAnimationFrame(onFrame);
    const resize = () => renderer.resize();
    window.addEventListener('resize', resize);
    return () => { alive = false; cancelAnimationFrame(frame); window.removeEventListener('resize', resize); };
  }, [active, plans, history, finished, failed]);

  const coverVisible = !finished || (blend && !blendDone);
  return <div className="snowflake-onboarding-growth" data-growth-status={failed ? 'fallback' : finished ? 'complete' : history ? active ? 'playing' : 'ready' : 'preparing'}
    data-growth-day={finished ? '15' : undefined}
    data-growth-handoff={blend ? blendDone ? 'settled' : 'blending' : 'none'}>
    <SnowflakeStatic snap={final} live={finished} label={label} />
    {coverVisible && <div ref={coverRef} className="snowflake-onboarding-growth__cover"
      data-growth-day={finished ? '15' : history ? '1' : '0'}
      data-handoff={blend && finished ? 'blending' : 'replay'}
      onTransitionEnd={event => {
        if (event.target === event.currentTarget && event.propertyName === 'opacity' && blend) setBlendDone(true);
      }}>
      <canvas ref={canvasRef} className="snowflake-onboarding-growth__canvas" aria-hidden="true" />
    </div>}
  </div>;
}
