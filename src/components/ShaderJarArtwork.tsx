import { useEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { DRAW_DURATION, stackCount } from '../graphics/rediscover-motion.mjs';
import { createJarScene, defaultOptions, type JarScene, type Options } from '../dev/glassLab/scene';
import { registerPileTable } from '../dev/glassLab/pile';
import nestedTable from '../dev/glassLab/pile-nested-table.json';
import { mix, seg } from '../dev/glassLab/neck';

// Only the precomputed B positions are shipped. Do not simulate 15-note gravity on a phone.
registerPileTable(nestedTable as Record<string, number[]>);

type Props = {
  entryCount: number;
  pick: number;
  preview?: ReactNode;
  handoffRoot?: RefObject<HTMLDivElement | null>;
  active: boolean;
  onComplete?: () => void;
  onReady: (ready: boolean) => void;
};

/** The lab's tested note-to-card handoff, applied to the actual DiaryContent instead of a fake lab card. */
function handoff(root: HTMLElement | null, source: DOMRect | null, t: number) {
  const read = root?.querySelector<HTMLElement>('.diary-paper');
  if (!root || !read) return;
  if (t < 2070 || !source) {
    root.style.opacity = '0';
    read.style.opacity = '0';
    return;
  }
  root.style.opacity = '1';
  read.style.transform = 'none';
  const p = seg(t, 2070, 2480), dest = read.getBoundingClientRect();
  if (!dest.width || !dest.height) return;
  read.style.transformOrigin = 'top left';
  read.style.transform = `translate(${(source.left - dest.left) * (1 - p)}px,${(source.top - dest.top) * (1 - p)}px) scale(${mix(source.width / dest.width, 1, p)},${mix(source.height / dest.height, 1, p)})`;
  read.style.opacity = String(seg(t, 2070, 2160));
  read.querySelectorAll<HTMLElement>('.diary-original,.reflection-section')
    .forEach(el => { el.style.opacity = String(seg(t, 2470, 2680)); });
}

/** Isolated GPU lifecycle: lazy mounted, frame only while drawing, dispose on exit. */
export default function ShaderJarArtwork({ entryCount, pick, preview, handoffRoot, active, onReady, onComplete }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<JarScene | null>(null);
  const opts = useRef<Options>({ ...defaultOptions(), pick: -1, count: stackCount(entryCount),
    dpr: 2, transmissionScale: 1 });
  const complete = useRef(onComplete), report = useRef(onReady);
  complete.current = onComplete; report.current = onReady;
  const [generation, setGeneration] = useState(0);
  const [ready, setReady] = useState(false);
  const count = stackCount(entryCount);
  const drawing = active && pick >= 0 && pick < count;

  useEffect(() => {
    const parent = host.current;
    if (!parent) return;
    // The parent has already checked WebGL2 and released its probe context.
    // Any failure to create the real context is handled below as an SVG fallback.
    const canvas = document.createElement('canvas');
    canvas.className = 'rediscover-jar__canvas';
    canvas.setAttribute('aria-hidden', 'true');
    parent.appendChild(canvas);
    let scene: JarScene | null = null, alive = true, lost = false;
    const reportReady = (value: boolean) => {
      if (!alive) return;
      setReady(value);
      report.current(value);
    };
    const onLost = (event: Event) => {
      event.preventDefault(); // WebGL context may be restored on the same canvas.
      lost = true;
      reportReady(false);
    };
    const onRestore = () => {
      if (!alive) return;
      setGeneration(g => g + 1); // create a fresh scene/canvas, as the lab does.
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestore);
    try {
      scene = createJarScene(canvas, opts.current);
      sceneRef.current = scene;
      reportReady(true);
    } catch {
      reportReady(false); // Missing GPU/driver, shader compile, or canvas budget: SVG can draw.
    }
    const resize = () => {
      if (lost || !scene) return;
      try { scene.resize(); scene.frame(0); }
      catch { reportReady(false); }
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    if (observer) observer.observe(canvas);
    else window.addEventListener('resize', resize);
    return () => {
      alive = false;
      observer?.disconnect(); window.removeEventListener('resize', resize);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestore);
      if (sceneRef.current === scene) sceneRef.current = null;
      try { scene?.dispose(); } catch { /* GPU resources may have been lost */ }
      canvas.remove();
    };
  }, [generation]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !ready) return;
    const next = { ...opts.current, count, pick: drawing ? pick : -1 };
    opts.current = next;
    try { scene.update(next); if (!drawing) scene.frame(0); }
    catch { setReady(false); report.current(false); }
  }, [count, pick, drawing, ready]);

  useEffect(() => {
    if (!drawing || !ready || !sceneRef.current) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    let raf = 0, start: number | undefined, running = true;
    const finish = () => {
      if (!running) return;
      running = false;
      cancelAnimationFrame(raf);
      complete.current?.();
    };
    if (media.matches) { finish(); return; }
    // GPU frames can stop without throwing (background tab/driver scheduling).
    // The confirmed picked diary must always become readable, even if the shader stalls.
    const watchdog = window.setTimeout(finish, DRAW_DURATION + 1200);
    const reduce = () => { if (media.matches) finish(); };
    const hidden = () => { if (document.hidden) finish(); };
    media.addEventListener('change', reduce);
    document.addEventListener('visibilitychange', hidden);
    const tick = (now: number) => {
      if (!running) return;
      const scene = sceneRef.current;
      if (!scene) { finish(); return; }
      start ??= now;
      const elapsed = Math.min(DRAW_DURATION, now - start);
      try {
        scene.frame(elapsed);
        handoff(handoffRoot?.current ?? overlay.current, scene.noteRect(), elapsed);
      } catch {
        running = false;
        report.current(false); // the parent will restart the *same* selected note via SVG.
        return;
      }
      if (elapsed >= DRAW_DURATION) finish();
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      running = false; cancelAnimationFrame(raf); window.clearTimeout(watchdog);
      media.removeEventListener('change', reduce);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [drawing, ready, pick, count, handoffRoot]);

  return <>
    <div ref={host} className="rediscover-jar rediscover-jar--three"
      data-engine="shader-3d" data-ready={ready} data-active={active}
      data-note-count={count} data-pile-layout={opts.current.pile}
      data-contact-shading={opts.current.contact} aria-hidden="true"/>
    {drawing && preview && <div ref={element => { overlay.current = element; element?.setAttribute('inert', ''); }}
      className="rediscover-handoff" aria-hidden="true">{preview}</div>}
  </>;
}
