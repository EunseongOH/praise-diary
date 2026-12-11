/**
 * The app's REAL renderers, mounted at poster size. Nothing here re-draws or imitates the artwork:
 *  - Flake: buildSnap (the month state the app builds in its worker) → RefineCanvas (the app's Canvas2D renderer), at a
 *    fixed presentation time, optionally zoomed with the renderer's own zoom/focus inputs.
 *  - Jar:   createJarScene (the release 3D jar, same options as ShaderJarArtwork) → scene.frame(t) at an exact motion time.
 * Every mounted renderer reports when it has painted, so the capture never races a half-drawn canvas.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { buildSnap, type Snap } from '../../../src/graphics/snowflake/core/snowflakeGrowthReplay/snapshots';
import { RefineCanvas } from '../../../src/graphics/snowflake/core/h3Refinement/RefineCanvas';
import { poseI, newPose } from '../../../src/graphics/snowflake/core/h3Refinement/engine';
import { CX, CY, VIEW } from '../../../src/graphics/snowflake/core/fullSnowflake/engine';
import { PresentationClock, newStats } from '../../../src/graphics/snowflake/clock';
import { toEngine } from '../../../src/graphics/snowflake/sourceAdapter';
import { createJarScene, defaultOptions } from '../../../src/dev/glassLab/scene';
import { stackCount } from '../../../src/graphics/rediscover-motion.mjs';
import { registerPileTable } from '../../../src/dev/glassLab/pile';
import nestedTable from '../../../src/dev/glassLab/pile-nested-table.json';
registerPileTable(nestedTable as Record<string, number[]>); // exactly as src/components/JarArtwork.tsx does
import { storeEntries } from '../fixtures/diaries.mjs';

/* ---------- readiness: every renderer registers, capture waits for all ---------- */
const pending = new Set<string>();
let mounted = false;
export function track(id: string) { pending.add(id); return () => { pending.delete(id); }; }
/** main.tsx calls this two frames after the first commit: every renderer has registered by then. */
export const markMounted = () => { mounted = true; };
(window as unknown as { __artboardReady: () => boolean }).__artboardReady = () => mounted && pending.size === 0
  && [...document.images].every(i => i.complete && i.naturalWidth > 0);

/* ---------- snowflake ---------- */
let cached: Snap | null = null;
/** The December month state of the fixture: 15 distinct dates, the app's own still (reduced-motion / tile) state. */
export function monthSnap(): Snap {
  if (cached) return cached;
  const E = toEngine(storeEntries().filter(e => e.entryDate.startsWith('2026-12'))); // the app's month artwork: December only
  const dates = [...new Set(E.map(e => e.entryDate))].sort();
  cached = buildSnap(E, dates.length, dates.at(-1)!, { still: true, seed: 'v1' });
  return cached;
}

export type GlyphPoint = { i: number; glyph: string; entryId: string; offset: number; x: number; y: number; z: number };
/** Where each drawn glyph sits (view units, 300 × 300), with its exact source: diary id + offset in that body. */
export function glyphPoints(snap: Snap = monthSnap()): GlyphPoint[] {
  const is = snap.is, active = is.rs.st.active as unknown as { glyph: string; entryId: string; sourceOffset: number }[];
  return active.map((g, i) => { const f = poseI(is, i, 0, newPose()); return { i, glyph: g.glyph, entryId: g.entryId, offset: g.sourceOffset, x: f.x, y: f.y, z: f.z }; });
}
export const FLAKE_VIEW = VIEW.width;

function painted(c: HTMLCanvasElement) {
  if (!c.width || !c.height) return false;
  const g = c.getContext('2d'); if (!g) return false;
  const d = g.getImageData(0, 0, c.width, c.height).data;
  for (let k = 3; k < d.length; k += 4 * 97) if (d[k]) return true;
  return false;
}

/** The flake at `size` CSS px. zoom/fx/fy are RefineCanvas's own camera inputs (view units). */
export function Flake({ size, zoom = 1, fx = CX, fy = CY, style, className }: { size: number; zoom?: number; fx?: number; fy?: number; style?: CSSProperties; className?: string }) {
  const snap = useMemo(monthSnap, []);
  const [clock] = useState(() => new PresentationClock(newStats()));
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const done = track('flake-' + Math.random());
    let frame = 0;
    const poll = () => { const c = box.current?.querySelector('canvas'); if (c && painted(c)) done(); else frame = requestAnimationFrame(poll); };
    frame = requestAnimationFrame(poll);
    return () => { cancelAnimationFrame(frame); done(); };
  }, []);
  return <div ref={box} className={'flake ' + (className ?? '')} style={{ width: size, height: size, ...style }}>
    <RefineCanvas is={snap.is} clock={clock} zoom={zoom} fx={fx} fy={fy} debug="off" render="optimized" label="12월의 눈꽃" />
  </div>;
}

/* ---------- glass jar ---------- */
export const JAR_ENTRIES = storeEntries().length;
/** The release jar (ShaderJarArtwork options) at motion time `t` ms of the draw (pick = which note rises). */
export function Jar({ width, height, t, pick = 0, style, className, onNote }: { width: number; height: number; t: number; pick?: number; style?: CSSProperties; className?: string; onNote?: (r: DOMRect | null) => void }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const parent = host.current!;
    const done = track('jar-' + Math.random());
    const canvas = document.createElement('canvas');
    canvas.style.width = '100%'; canvas.style.height = '100%'; canvas.style.display = 'block';
    parent.appendChild(canvas);
    const opts = { ...defaultOptions(), count: stackCount(JAR_ENTRIES), pick: t > 0 ? pick : -1, dpr: 3, transmissionScale: 1 };
    const scene = createJarScene(canvas, opts);
    scene.resize(); scene.update(opts); scene.frame(t);
    requestAnimationFrame(() => { scene.frame(t); onNote?.(scene.noteRect()); requestAnimationFrame(done); });
    return () => { done(); scene.dispose(); canvas.remove(); };
  }, [width, height, t, pick]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={host} className={'jar ' + (className ?? '')} style={{ width, height, ...style }} />;
}
