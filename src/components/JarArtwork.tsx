import { Component, lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { DRAW_DURATION, applyJarFrame, jarMarkup, stackCount } from '../graphics/rediscover-motion.mjs';
import { CORKS, RIMS, improvedJarMarkup, seg } from '../dev/glassLab/neck';
import { JOURNEY_NO_GPU } from '../data/journeyReview';
import { chosenExposedRoll, pileFor, registerPileTable, svgPile } from '../dev/glassLab/pile';
import nestedTable from '../dev/glassLab/pile-nested-table.json';

// Only precomputed B positions are shipped (3D and SVG). Never settle a pile on a phone.
// The 2-roll stage takes the pre-settled left/right pair remaining after removing the third
// roll from the validated 3-roll B pile. That pair is supported by the glass floor.
// Reuse the individual poses after a draw: extracting either independent roll doesn't shift the other.
const table = nestedTable as Record<string, number[]>;
const twoRolls = table['nested:3:3.5:0'];
if (!twoRolls || twoRolls.length !== 12) throw new Error('two-note pile table is missing');
registerPileTable({
  ...table,
  'nested:2:3.5:-1': [...twoRolls],
  'nested:2:3.5:0': twoRolls.slice(6),
  'nested:2:3.5:1': twoRolls.slice(0, 6),
});

/**
 * WebGL is deliberately opt-in until real iOS/Android Toss WebView verification.
 * When disabled, V10 stays byte-for-byte the original operating experience.
 * When enabled, the chosen K4/R2* SVG is an always-available fallback.
 * Three.js is loaded only after opening 꺼내보기 (never on home or write).
 */
const GLASS_3D = import.meta.env.VITE_GLASS_3D === '1';
const ShaderJarArtwork = GLASS_3D ? lazy(() => import('./ShaderJarArtwork')) : null;

/** Suspense handles the loading state, this boundary handles a rejected lazy import.
 * A missing 3D chunk must never prevent the user's diary being rediscovered. */
class JarLoadBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export type JarProps = {
  entryCount: number; pick?: number; onComplete?: () => void; reducedMotion: boolean; preview?: ReactNode;
  handoffRoot?: RefObject<HTMLDivElement | null>;
};
type SvgProps = JarProps & { improved?: boolean; hidden?: boolean };
/** The 3D bright palette (scene.ts PALETTES.bright) as SVG paper [shade, paper, ink], toned to how the lit 3D paper
 * reads inside the glass. scene.ts is not imported here: it pulls in three.js. */
const BRIGHT_PAPER = ['#e4d8f5', '#f4ecdc', '#f8e1c6', '#d2e4ef'].map(hex => [0.86, 1, 0.62].map(k =>
  '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')));

/** Existing V10 draw/reader handoff remains the fallback and reduced-motion path. */
function SvgJarArtwork({ entryCount, pick = -1, onComplete, reducedMotion, preview, handoffRoot, improved = false, hidden = false }: SvgProps) {
  const id = useId(), root = useRef<HTMLDivElement>(null), overlay = useRef<HTMLDivElement | null>(null), done = useRef(onComplete);
  done.current = onComplete;
  const count = stackCount(entryCount), drawing = pick >= 0 && pick < count;
  // The chosen design draws the 3D B pile from the same camera, and lifts the same exposed roll as 3D does.
  const { layout, lifted } = useMemo(() => {
    if (!improved || !count) return { layout: undefined, lifted: pick };
    const lifted = drawing ? chosenExposedRoll(pileFor('nested', count, 3.5), pick) : -1;
    return { layout: { ...svgPile(count, lifted, 3.5, RIMS.chosen!.p.persp), colors: BRIGHT_PAPER }, lifted };
  }, [improved, count, pick, drawing]);
  const markup = useMemo(() => ({ __html: improved
    ? improvedJarMarkup(count, lifted, id, CORKS.artisan!.p, RIMS.chosen!.p, layout)
    : jarMarkup(count, pick, id) }), [count, pick, lifted, layout, id, improved]);
  useEffect(() => {
    if (!drawing || !root.current) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reducedMotion || media.matches) { done.current?.(); return; }
    let raf = 0, start: number | undefined, active = true;
    const finish = () => { if (!active) return; active = false; cancelAnimationFrame(raf); done.current?.(); };
    const change = () => { if (media.matches) finish(); };
    const visibility = () => { if (document.hidden) finish(); };
    media.addEventListener('change', change);
    document.addEventListener('visibilitychange', visibility);
    const tick = (now: number) => {
      if (!active || !root.current) return;
      start ??= now;
      const elapsed = Math.min(DRAW_DURATION, now - start);
      applyJarFrame(root.current, handoffRoot?.current ?? overlay.current, count, lifted, elapsed, layout);
      if (improved) root.current.querySelectorAll<SVGElement>('.contact-shadow')
        .forEach(shadow => { shadow.style.opacity = String(1 - seg(elapsed, 50, 220)); });
      if (elapsed >= DRAW_DURATION) finish();
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      active = false; cancelAnimationFrame(raf); media.removeEventListener('change', change);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [count, pick, lifted, layout, drawing, reducedMotion]);
  return <>
    <div ref={root} className={`rediscover-jar ${hidden ? 'rediscover-jar--inactive' : ''}`}
      data-engine={improved ? 'svg-chosen' : 'svg-v10'} data-note-count={count} data-phase={drawing ? 'select' : 'closed'}
      aria-hidden="true" dangerouslySetInnerHTML={markup}/>
    {drawing && preview && <div ref={el => { overlay.current = el; el?.setAttribute('inert', ''); }}
      className="rediscover-handoff" aria-hidden="true">{preview}</div>}
  </>;
}

/**
 * Choose a renderer once at draw start. A slow import may improve the idle jar,
 * but must NEVER replace an in-progress SVG draw or restart its selected note.
 * Context loss during 3D draw switches to the same selected-note SVG path.
 */
export function JarArtwork(props: JarProps) {
  const [available, setAvailable] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  // A failed capability probe should not fetch the heavy WebGL chunk at all.
  // Release the disposable probe context immediately to respect mobile GPU limits.
  const [webgl2] = useState(() => {
    if (!GLASS_3D || JOURNEY_NO_GPU) return false; // review scenario: behave exactly like a device without WebGL2
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      const supported = Boolean(gl);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      return supported;
    } catch { return false; }
  });
  const [chosen, setChosen] = useState<'svg' | '3d' | null>(null);
  const done = useRef(props.onComplete), finished = useRef(false);
  done.current = props.onComplete;
  const count = stackCount(props.entryCount), pick = props.pick ?? -1, drawing = pick >= 0 && pick < count;
  // Reduced-motion preferences should reduce motion, not replace a supported 3D glass jar with SVG.
  // The host handles shortened draw timing; SVG remains the genuine WebGL failure fallback.
  const webglAllowed = GLASS_3D && webgl2;
  const mode = !webglAllowed || unavailable || !available ? 'svg' : drawing ? (chosen ?? '3d') : '3d';
  // Avoid showing an obviously different SVG jar for a fraction of a second
  // and then swapping it for glass. Keep the same-sized calm loading stage.
  const preparing = webglAllowed && !unavailable && !available && !drawing;
  useEffect(() => {
    if (!preparing) return;
    const timer = window.setTimeout(() => setUnavailable(true), 5500);
    return () => window.clearTimeout(timer);
  }, [preparing]);
  useEffect(() => {
    if (drawing && (!webglAllowed || !available || unavailable)) setChosen('svg');
    else if (drawing && chosen === null) setChosen('3d');
    if (!drawing) { setChosen(null); finished.current = false; }
  }, [drawing, chosen, available, webglAllowed, unavailable]);
  const complete = () => {
    if (finished.current) return;
    finished.current = true;
    done.current?.();
  };
  // A change to the OS accessibility preference finishes the current note handoff
  // without changing the glass renderer or losing the selected diary.
  useEffect(() => {
    if (!drawing) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const finish = () => { if (media.matches) complete(); };
    media.addEventListener('change', finish);
    return () => media.removeEventListener('change', finish);
  }, [drawing]);
  const onReady = (ready: boolean) => {
    if (unavailable) return;
    if (!ready) setUnavailable(true);
    setAvailable(ready);
    if (!ready && drawing && mode === '3d') setChosen('svg');
  };
  if (!GLASS_3D) return <SvgJarArtwork {...props} onComplete={complete}/>;

  const useThree = mode === '3d';
  return <div className="rediscover-visual-host" data-active-engine={preparing ? 'preparing' : mode}>
    <SvgJarArtwork {...props} pick={useThree ? -1 : pick} preview={useThree ? undefined : props.preview}
      onComplete={complete} improved hidden={useThree || preparing}/>
    {preparing && <div className="rediscover-jar-loading" role="status">유리병을 준비하고 있어요.</div>}
    {ShaderJarArtwork && webglAllowed && !unavailable && <JarLoadBoundary onError={() => { setUnavailable(true); setAvailable(false); setChosen('svg'); }}>
      <Suspense fallback={null}>
        <ShaderJarArtwork entryCount={props.entryCount} pick={useThree ? pick : -1}
          onComplete={useThree ? complete : undefined} preview={useThree ? props.preview : undefined}
          handoffRoot={props.handoffRoot} onReady={onReady} active={useThree}/>
      </Suspense>
    </JarLoadBoundary>}
  </div>;
}
