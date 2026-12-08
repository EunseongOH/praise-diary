/**
 * Shared studio parts. Screens are REAL captures (shared/app/*.png from capture-app.mjs), never redrawn UI.
 * Materials (paper, grain) are SVG filters on real text, no generated imagery.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { FLAKE_VIEW, glyphPoints, type GlyphPoint } from './engine';

export const C = {
  bg: '#1E1C27', surface: '#282631', paper: '#302A3A', ink: '#E9E4F2', muted: '#B8AEC8', accent: '#D3C2EF',
  plum: '#514D65', violet: '#8E819E', ivory: '#E3D9D1', page: '#E8E0D8', inkDark: '#2A2536', cream: '#F4ECDC', apricot: '#F8E1C6',
};

export const appShot = (name: string) => new URL(`../shared/app/${name}.png`, import.meta.url).href;

/** Film-grain / gouache-paper texture over a whole area (the splash illustration has the same tooth). */
export function Grain({ opacity = 0.18, freq = 0.85, blend = 'soft-light', id = 'g' }: { opacity?: number; freq?: number; blend?: CSSProperties['mixBlendMode']; id?: string }) {
  return <svg className="grain" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity, mixBlendMode: blend, pointerEvents: 'none' }}>
    <filter id={'grain-' + id}><feTurbulence type="fractalNoise" baseFrequency={freq} numOctaves={3} stitchTiles="stitch" />
      <feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  .9 .9 .9 0 -.9" /></filter>
    <rect width="100%" height="100%" filter={`url(#grain-${id})`} />
  </svg>;
}

type Box = { x: number; y: number; w?: number; h?: number };
const abs = ({ x, y, w, h }: Box, extra?: CSSProperties): CSSProperties => ({ position: 'absolute', left: x, top: y, width: w, height: h, ...extra });

/** Two-line main copy. serif = Gowun Batang Bold (brand), sans = Pretendard SemiBold (legibility alternative). */
export function Headline({ lines, x, y, size = 54, color = C.ink, align = 'left', width = 560, style }: { lines: string[]; x: number; y: number; size?: number; color?: string; align?: 'left' | 'right' | 'center'; width?: number; style?: CSSProperties }) {
  return <h1 className="headline" style={abs({ x, y, w: width }, { fontSize: size, color, textAlign: align, ...style })}>
    {lines.map((l, i) => <span key={i}>{l}</span>)}
  </h1>;
}

/**
 * A phone: thin dark bezel around a real capture. 3D tilt by rotateY/rotateX (perspective), rotate = in-plane.
 * The screen is clipped by its own radius; nothing is drawn on top of the captured UI.
 */
export function Phone({ src, x, y, w, rotate = 0, ry = 0, rx = 0, crop, style, shadow = 'soft', children }: { src: string; x: number; y: number; w: number; rotate?: number; ry?: number; rx?: number; crop?: number; style?: CSSProperties; shadow?: 'soft' | 'deep' | 'none'; children?: ReactNode }) {
  const bezel = Math.round(w * 0.032), screenW = w - bezel * 2, screenH = Math.round(screenW * 844 / 390), h = (crop ?? screenH) + bezel * 2;
  return <div className={`phone phone--${shadow}`} style={abs({ x, y, w, h }, { borderRadius: w * 0.15, padding: bezel,
    transform: `perspective(2400px) rotateY(${ry}deg) rotateX(${rx}deg) rotate(${rotate}deg)`, ...style })}>
    <div className="phone__screen" style={{ borderRadius: w * 0.15 - bezel, height: crop ?? screenH }}>
      <img src={src} alt="" style={{ width: screenW, height: screenH }} />
      {children}
    </div>
  </div>;
}

/** Paper: real text on a fibrous sheet (SVG lighting on turbulence), a soft bend of light and a layered contact shadow. */
export function Paper({ x, y, w, h, rotate = 0, tone = C.cream, bend = 'right', children, style, className, padding = 28, lift = 1 }: Box & { rotate?: number; tone?: string; bend?: 'right' | 'left' | 'none'; children?: ReactNode; style?: CSSProperties; className?: string; padding?: number; lift?: number }) {
  const shade = bend === 'none' ? 'none' : `linear-gradient(${bend === 'right' ? 100 : 260}deg, rgba(255,255,255,.22) 0%, rgba(255,255,255,0) 28%, rgba(60,40,70,0) 62%, rgba(60,40,70,.10) 88%, rgba(60,40,70,.16) 100%)`;
  return <div className={'paper ' + (className ?? '')} style={abs({ x, y, w, h }, { transform: `rotate(${rotate}deg)`, background: tone, padding,
    boxShadow: `0 ${1 * lift}px ${1.5 * lift}px rgba(30,20,40,.18), 0 ${6 * lift}px ${14 * lift}px rgba(30,20,40,.16), 0 ${22 * lift}px ${44 * lift}px rgba(25,18,35,.22)`, ...(style ?? {}) })}>
    <svg className="paper__fiber" aria-hidden="true">
      <filter id="paper-fiber" x="0" y="0" width="100%" height="100%">
        {/* cotton-paper tooth: fine isotropic grain + sparse short fibres, lit from the window side (top left) */}
        <feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves={3} seed={9} result="n" />
        <feTurbulence type="fractalNoise" baseFrequency=".012 .06" numOctaves={1} seed={4} result="f" />
        <feComposite in="n" in2="f" operator="arithmetic" k2=".8" k3=".2" result="m" />
        <feDiffuseLighting in="m" surfaceScale="1.1" lightingColor="#fff" result="l"><feDistantLight azimuth="225" elevation="62" /></feDiffuseLighting>
        <feColorMatrix in="l" values="0 0 0 0 .2  0 0 0 0 .15  0 0 0 0 .25  -1 0 0 0 .96" />
      </filter>
      <rect width="100%" height="100%" filter="url(#paper-fiber)" />
    </svg>
    <div className="paper__bend" style={{ background: shade }} />
    <div className="paper__body">{children}</div>
  </div>;
}

/** Renders `text` as one span per character, so each character's position can be measured. */
export function Chars({ text, lifted = new Set<number>(), liftedOpacity = 0.28, start = 0, end }: { text: string; lifted?: Set<number>; liftedOpacity?: number; start?: number; end?: number }) {
  // Hangul syllables are one UTF-16 unit each, so string offsets equal the engine's sourceOffset.
  return <>{[...text.slice(start, end)].map((ch, k) => { const i = start + k; return ch === '\n' ? <br key={i} /> : <span key={i} data-o={i} style={lifted.has(i) ? { opacity: liftedOpacity } : undefined}>{ch}</span>; })}</>;
}

/** The longest run of consecutive non-space characters of a diary that are all drawn in the flake (front layer first). */
export function drawnRun(entryId: string, body: string, max = 6): number[] {
  const drawn = new Set(glyphPoints().filter(p => p.entryId === entryId).map(p => p.offset));
  let best: number[] = [], cur: number[] = [];
  for (let i = 0; i <= body.length; i++) {
    const ch = body[i];
    if (ch === ' ') continue; // a space inside a phrase does not break it
    if (i < body.length && drawn.has(i)) cur.push(i); else { if (cur.length > best.length) best = cur; cur = []; }
  }
  return best.slice(0, max);
}

export type Flight = { offset: number; char: string; to: GlyphPoint; p: number };
/**
 * Pick, for each wanted source offset of a diary, the drawn flake glyph that really came from that offset
 * (several copies exist: echo layers) — preferring front-layer copies nearest to `near` (view units).
 */
export function flightsFor(entryId: string, offsets: number[], near: { x: number; y: number }, progress: (k: number, n: number) => number): Flight[] {
  const pts = glyphPoints();
  const out: Flight[] = [];
  offsets.forEach((o, k) => {
    const cands = pts.filter(p => p.entryId === entryId && p.offset === o);
    if (!cands.length) return; // not drawn: the flake never claims a character it does not show
    cands.sort((a, b) => (b.z > 0 ? 1 : 0) - (a.z > 0 ? 1 : 0) || Math.hypot(a.x - near.x, a.y - near.y) - Math.hypot(b.x - near.x, b.y - near.y));
    out.push({ offset: o, char: cands[0]!.glyph, to: cands[0]!, p: progress(k, offsets.length) });
  });
  return out;
}

/** Artboard-space centre and font size of every [data-o] character span inside `source`. */
function useSpanCenters(source: React.RefObject<HTMLElement | null>, layer: React.RefObject<HTMLDivElement | null>) {
  const [from, setFrom] = useState<Map<number, { x: number; y: number; s: number }> | null>(null);
  useLayoutEffect(() => {
    const root = layer.current?.closest('.artboard')?.getBoundingClientRect(), src = source.current;
    if (!root || !src) return;
    const m = new Map<number, { x: number; y: number; s: number }>();
    src.querySelectorAll<HTMLElement>('[data-o]').forEach(el => {
      const r = el.getBoundingClientRect();
      m.set(Number(el.dataset.o), { x: r.left + r.width / 2 - root.left, y: r.top + r.height / 2 - root.top, s: parseFloat(getComputedStyle(el).fontSize) });
    });
    setFrom(m);
  }, [source, layer]);
  return from;
}

/**
 * Characters leaving a paper (measured spans [data-o]) for their glyphs in a flake placed at (fx, fy, fsize).
 * Each character is frozen mid-flight at progress p on a curved path, with a short fading trail behind it.
 * It grows lighter and smaller as it nears its glyph, ending at the glyph's real size and position.
 */
export function LetterFlight({ flights, source, flake, arc = 0.35, color = C.ink, fromColor = C.inkDark, trail = 1, tintSpeed = 1.2, fromFont = 'var(--font-serif)', toFont = 'var(--font-body)' }: {
  flights: Flight[]; source: React.RefObject<HTMLElement | null>; flake: { x: number; y: number; size: number }; arc?: number; color?: string; fromColor?: string; trail?: number; tintSpeed?: number; fromFont?: string; toFont?: string;
}) {
  const layer = useRef<HTMLDivElement>(null), from = useSpanCenters(source, layer);
  const unit = flake.size / FLAKE_VIEW, toSize = 8 * unit; // FONT = 8 view units in the renderer
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const hex = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const tint = (t: number) => { const a = hex(fromColor), b = hex(color); return `rgb(${a.map((v, i) => Math.round(mix(v, b[i]!, t))).join(',')})`; };
  return <div ref={layer} className="flight" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
    {from && flights.flatMap(f => {
      const a = from.get(f.offset); if (!a) return [];
      const b = { x: flake.x + f.to.x * unit, y: flake.y + f.to.y * unit };
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
      const c = { x: (a.x + b.x) / 2 - dy / len * len * arc, y: (a.y + b.y) / 2 + dx / len * len * arc };
      const at = (t: number) => ({ x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t * t * b.x, y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c.y + t * t * b.y });
      return Array.from({ length: trail + 1 }, (_, j) => {
        const t = Math.max(0, f.p - j * 0.11), q = at(t), e = t ** 0.8;
        const size = mix(a.s, toSize, e), op = (j ? 0.22 / j : 1) * (t < 0.04 ? t / 0.04 : 1) * mix(1, 0.85, e);
        const turn = Math.sin(f.offset * 1.7) * 16 * Math.sin(Math.PI * t);
        return <span key={f.offset + '-' + j} className="flight__char" style={{ left: q.x, top: q.y, fontSize: size, opacity: op, color: tint(Math.min(1, e * tintSpeed)),
          transform: `translate(-50%,-50%) rotate(${turn}deg)`, fontFamily: e < 0.45 ? fromFont : toFont, fontWeight: e < 0.45 ? 700 : 480 }}>{f.char}</span>;
      });
    })}
  </div>;
}

type Pt = { x: number; y: number };
const cubic = ([p0, p1, p2, p3]: Pt[], t: number): Pt => ({
  x: (1 - t) ** 3 * p0!.x + 3 * (1 - t) ** 2 * t * p1!.x + 3 * (1 - t) * t * t * p2!.x + t ** 3 * p3!.x,
  y: (1 - t) ** 3 * p0!.y + 3 * (1 - t) ** 2 * t * p1!.y + 3 * (1 - t) * t * t * p2!.y + t ** 3 * p3!.y });
const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

/**
 * The gathering version of LetterFlight: the characters leave the paper, fall into one shared stream (`spine`, a
 * cubic in artboard px) and only at its end (`peel` → 1) part for the glyph each one really became. Progress follows
 * text order, so the sentence flows into the flake head first; a soft light line draws the stream itself.
 */
export function LetterStream({ flights, source, flake, spine, peel = 0.74, color = C.ink, fromColor = C.inkDark, glow = '211,194,239' }: {
  flights: Flight[]; source: React.RefObject<HTMLElement | null>; flake: { x: number; y: number; size: number }; spine: Pt[]; peel?: number; color?: string; fromColor?: string; glow?: string;
}) {
  const layer = useRef<HTMLDivElement>(null), from = useSpanCenters(source, layer);
  const unit = flake.size / FLAKE_VIEW, toSize = 8 * unit;
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const hex = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const tint = (t: number) => { const a = hex(fromColor), b = hex(color); return `rgb(${a.map((v, i) => Math.round(mix(v, b[i]!, t))).join(',')})`; };
  const s0 = spine[0]!, s3 = spine[3]!;
  // progress = fraction of the stream's LENGTH (even spacing), not of the curve parameter
  const lens = [0]; for (let i = 1, prev = cubic(spine, 0); i <= 200; i++) { const c = cubic(spine, i / 200); lens.push(lens[i - 1]! + Math.hypot(c.x - prev.x, c.y - prev.y)); prev = c; }
  const byLength = (u: number) => { const L = u * lens[200]!; let i = 1; while (i < 200 && lens[i]! < L) i++; return (i - 1 + (L - lens[i - 1]!) / Math.max(1e-6, lens[i]! - lens[i - 1]!)) / 200; };
  const d = `M${s0.x},${s0.y} C${spine[1]!.x},${spine[1]!.y} ${spine[2]!.x},${spine[2]!.y} ${s3.x},${s3.y}`;
  return <div ref={layer} className="flight" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
    <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
      <defs><linearGradient id="stream" gradientUnits="userSpaceOnUse" x1={s0.x} y1={s0.y} x2={s3.x} y2={s3.y}>
        <stop offset="0" stopColor={`rgb(${glow})`} stopOpacity="0" /><stop offset=".55" stopColor={`rgb(${glow})`} stopOpacity=".5" /><stop offset="1" stopColor={`rgb(${glow})`} stopOpacity="0" />
      </linearGradient><filter id="stream-blur"><feGaussianBlur stdDeviation="7" /></filter></defs>
      <path d={d} fill="none" stroke="url(#stream)" strokeWidth={34} filter="url(#stream-blur)" opacity={0.35} />
      <path d={d} fill="none" stroke="url(#stream)" strokeWidth={1.2} opacity={0.8} />
    </svg>
    {from && flights.map(f => {
      const a = from.get(f.offset); if (!a) return null;
      const b = { x: flake.x + f.to.x * unit, y: flake.y + f.to.y * unit }, t = byLength(f.p);
      const on = cubic(spine, t), leave = 1 - smooth(t / 0.16), land = smooth((t - peel) / (1 - peel));
      const q = { x: mix(on.x + (a.x - s0.x) * leave, b.x, land), y: mix(on.y + (a.y - s0.y) * leave, b.y, land) };
      const e = smooth(t), lit = Math.min(1, e * 1.5);
      return <span key={f.offset} className="flight__char" style={{ left: q.x, top: q.y, fontSize: mix(a.s, toSize, e), color: tint(Math.min(1, e * 2.2)),
        textShadow: `0 0 ${Math.round(4 + 9 * lit)}px rgba(${glow},${(0.75 * lit).toFixed(2)})`, transform: 'translate(-50%,-50%)',
        fontFamily: e < 0.45 ? 'var(--font-serif)' : 'var(--font-body)', fontWeight: e < 0.45 ? 700 : 480 }}>{f.char}</span>;
    })}
  </div>;
}

/** A rolled paper cylinder (the jar's note before it opens). `axis` = direction of the roll's length. */
export function Roll({ x, y, length, r, tone = C.apricot, rotate = 0, axis = 'h', taper, style }: { x: number; y: number; length: number; r: number; tone?: string; rotate?: number; axis?: 'h' | 'v'; taper?: number; style?: CSSProperties }) {
  // taper: width at the far end ÷ near end (v: bottom is far) — the roll recedes into the screen
  const clip = taper == null ? undefined : axis === 'v' ? `polygon(0 0, 100% 0, ${50 + taper * 50}% 100%, ${50 - taper * 50}% 100%)` : `polygon(0 ${50 - taper * 50}%, 100% 0, 100% 100%, 0 ${50 + taper * 50}%)`;
  const across = axis === 'h' ? 180 : 90;
  return <div className="roll" style={{ position: 'absolute', left: x, top: y, width: axis === 'h' ? length : r * 2, height: axis === 'h' ? r * 2 : length, borderRadius: r,
    transform: `rotate(${rotate}deg)`, background: `linear-gradient(${across}deg, rgba(70,48,80,.16) 0%, rgba(255,255,255,.38) 30%, rgba(255,255,255,.10) 52%, rgba(70,48,80,.08) 78%, rgba(60,40,70,.26) 100%), ${tone}`,
    boxShadow: '0 1px 2px rgba(20,14,30,.22), 0 8px 18px rgba(20,14,30,.20)', clipPath: clip, ...style }} />;
}

/** A note just unrolled from the jar: a flat sheet whose ends still curl (shaded cylinders at both edges). */
export function Scroll({ x, y, w, h, rotate = 0, tone = C.apricot, curl = 13, curlStart, ends = 'tb', children, padding = 44, bodyLeft = 0, transform, lift = 1.4 }: { x: number; y: number; w: number; h: number; rotate?: number; tone?: string; curl?: number; curlStart?: number; ends?: 'tb' | 'lr'; children?: ReactNode; padding?: number; bodyLeft?: number; transform?: string; lift?: number }) {
  // curlStart: the first end is still a thick roll (the part not yet opened)
  const v = ends === 'tb', c0 = curlStart ?? curl;
  return <div style={{ position: 'absolute', left: x, top: y, width: w, height: h, transform: transform ?? `rotate(${rotate}deg)` }}>
    <Paper x={v ? 0 : c0} y={v ? curl : 0} w={v ? w : w - curl - c0} h={v ? h - curl * 2 : h} tone={tone} padding={padding} lift={lift} bend="none"
      style={v ? { background: `linear-gradient(180deg, rgba(70,48,80,.12) 0%, rgba(255,255,255,0) 9%, rgba(255,255,255,.10) 40%, rgba(255,255,255,0) 75%, rgba(70,48,80,.14) 100%), ${tone}` }
        : { background: `linear-gradient(90deg, rgba(70,48,80,.12) 0%, rgba(255,255,255,0) 8%, rgba(255,255,255,.10) 45%, rgba(255,255,255,0) 80%, rgba(70,48,80,.14) 100%), ${tone}` }}><div style={{ paddingLeft: bodyLeft }}>{children}</div></Paper>
    {v ? <><Roll x={-3} y={0} length={w + 6} r={curl} tone={tone} /><Roll x={-3} y={h - curl * 2} length={w + 6} r={curl} tone={tone} /></>
      : <><Roll x={0} y={-3} length={h + 6} r={c0} tone={tone} axis="v" /><Roll x={w - curl * 2} y={-3} length={h + 6} r={curl} tone={tone} axis="v" /></>}
  </div>;
}

/** Soft light pooled in the scene (window light of the splash), never a neon glow. */
export function Light({ x, y, r, color = 'rgba(227,217,209,.16)', style }: { x: number; y: number; r: number; color?: string; style?: CSSProperties }) {
  return <div style={{ position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: '50%', background: `radial-gradient(closest-side, ${color}, rgba(0,0,0,0))`, pointerEvents: 'none', ...style }} />;
}
