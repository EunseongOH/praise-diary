// Glass-jar design lab (dev/review only, glass-lab.html). The app never imports this file.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { applyJarFrame, jarMarkup, stackCount, DRAW_DURATION } from '../../graphics/rediscover-motion.mjs';
import { CORKS, RIMS, CROPS, improvedJarMarkup, seg, mix, type Cork, type Crop, type Rim } from './neck';
import { LAYOUTS, registerPileTable, type Layout } from './pile';
import pileTable from './pile-table.json';
// Settled piles A/B/C, precomputed (scripts/gen-pile-table.ts). Only the lab loads them: the app keeps the V10 pile until a layout is chosen.
registerPileTable(pileTable as Record<string, number[]>);
import { GLASSES, PAPERS, PALETTES, CONTACTS, type Contact, createJarScene, liveScenes, defaultOptions, v10Pose, type Glass, type JarScene, type Options, type Paper } from './scene';
import '../../styles/tokens.css';
import './lab.css';

type Draw = (t: number) => void;
type Clock = { t: number; drawers: Set<Draw> };
const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
const pickKey = <T,>(rec: Record<string, T>, k: string, d: string) => (q.get(k) && rec[q.get(k)!] ? q.get(k)! : d);

function useClockDraw(clock: Clock, draw: Draw | null) {
  useEffect(() => { if (!draw) return; clock.drawers.add(draw); draw(clock.t); return () => { clock.drawers.delete(draw); }; }, [clock, draw]);
}

/** Stand-in for the app's reading card (fake fixture text). V10 darkens the unrolled note to --paper and hands it over to this card. */
function ReadCard({ cardRef }: { cardRef: React.Ref<HTMLDivElement> }) {
  return <div ref={cardRef} className="lab-read" aria-hidden="true"><article className="diary-paper">
    <section className="diary-original"><time>12월 6일 · 가상 기록</time><p>미뤄 둔 일을 끝까지 해낸 나, 오늘 정말 잘했어.</p></section>
    <section className="reflection-section"><time>12월 7일에 덧붙인 마음</time><p>다시 읽으니 조금 더 뿌듯해.</p></section>
  </article></div>;
}
/** V10's hand-off (applyJarFrame overlay branch) for a source rect that is not an SVG element (the 3D note). */
function handoff(overlay: HTMLElement | null, src: DOMRect | null, t: number) {
  const read = overlay?.querySelector<HTMLElement>('.diary-paper'); if (!overlay || !read) return;
  if (t < 2070 || !src) { overlay.style.opacity = '0'; read.style.opacity = '0'; return; }
  overlay.style.opacity = '1'; read.style.transform = 'none';
  const p = seg(t, 2070, 2480), r = read.getBoundingClientRect();
  read.style.transformOrigin = 'top left';
  read.style.transform = `translate(${(src.left - r.left) * (1 - p)}px,${(src.top - r.top) * (1 - p)}px) scale(${mix(src.width / r.width, 1, p)},${mix(src.height / r.height, 1, p)})`;
  read.style.opacity = String(seg(t, 2070, 2160));
  read.querySelectorAll<HTMLElement>('.diary-original,.reflection-section').forEach(e => (e.style.opacity = String(seg(t, 2470, 2680))));
}

function SvgJar({ kind, count, pick, cork, rim, zoom, clock, id }: { kind: 'v10' | 'improved'; count: number; pick: number; cork: Cork; rim: Rim; zoom: Crop; clock: Clock; id: string }) {
  const root = useRef<HTMLDivElement>(null), card = useRef<HTMLDivElement>(null);
  const html = useMemo(() => (kind === 'v10' ? jarMarkup(count, pick, id) : improvedJarMarkup(count, pick, id, cork, rim)), [kind, count, pick, cork, rim, id]);
  const [draw, setDraw] = useState<Draw | null>(null);
  useLayoutEffect(() => {
    const el = root.current!; el.innerHTML = html;
    const c = zoom ? CROPS[zoom] : null; el.querySelector('svg')!.setAttribute('viewBox', c ? `${c.x} ${c.y} ${c.w} ${c.h}` : '0 0 320 330');
    // V10's own frame function drives both SVG panels; the study only fades its contact shadow as the cork leaves.
    setDraw(() => (t: number) => {
      if (pick >= 0 && pick < count) applyJarFrame(el, zoom ? null : card.current, count, pick, t);
      el.querySelectorAll<SVGElement>('.contact-shadow').forEach(s => (s.style.opacity = String(1 - seg(t, 50, 220))));
    });
  }, [html, zoom, count, pick]);
  useClockDraw(clock, draw);
  return <div className="lab-jar-wrap"><div ref={root} className="lab-jar" data-zoom={!!zoom} data-kind={kind} aria-hidden="true"/>{!zoom && <ReadCard cardRef={card}/>}</div>;
}

const webglAvailable = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } };

function GlJar({ opts, clock, enabled, fallback, onScene }: { opts: Options; clock: Clock; enabled: boolean; fallback: React.ReactNode; onScene: (s: JarScene | null) => void }) {
  const box = useRef<HTMLDivElement>(null), wrap = useRef<HTMLDivElement>(null), card = useRef<HTMLDivElement>(null), cvRef = useRef<HTMLCanvasElement | null>(null), sceneRef = useRef<JarScene | null>(null), optsRef = useRef(opts);
  const [state, setState] = useState<'ok' | 'none' | 'lost'>('ok'), [generation, setGeneration] = useState(0), [draw, setDraw] = useState<Draw | null>(null);
  optsRef.current = opts;
  useEffect(() => {
    if (!enabled || !webglAvailable()) { setState('none'); return; }
    // A fresh canvas per scene: dispose() forces the old context lost, so it can never be reused.
    const cv = document.createElement('canvas'); cv.className = 'lab-jar'; cv.setAttribute('aria-hidden', 'true'); cv.dataset.zoom = String(!!optsRef.current.zoom);
    wrap.current!.prepend(cv); cvRef.current = cv;
    let scene: JarScene, restoredNow = false;
    try { scene = createJarScene(cv, optsRef.current); } catch { cv.remove(); setState('none'); return; }
    sceneRef.current = scene; onScene(scene); setState('ok');
    const lost = (e: Event) => { e.preventDefault(); setState('lost'); };
    // Rebuild everything on a fresh canvas. Forcing the just-restored context lost again blocked the main thread for
    // seconds on SwiftShader (the same loseContext() stall the app avoids), so that one dispose keeps it.
    const restored = () => { restoredNow = true; setGeneration(g => g + 1); };
    cv.addEventListener('webglcontextlost', lost); cv.addEventListener('webglcontextrestored', restored);
    const ro = new ResizeObserver(() => { scene.resize(); scene.frame(clock.t); }); ro.observe(cv);
    setDraw(() => (t: number) => { scene.frame(t); handoff(card.current, scene.noteRect(), t); });
    return () => {
      ro.disconnect(); cv.removeEventListener('webglcontextlost', lost); cv.removeEventListener('webglcontextrestored', restored);
      setDraw(null); scene.dispose(restoredNow); cv.remove(); sceneRef.current = null; cvRef.current = null; onScene(null);
    };
  }, [enabled, generation, clock, onScene]);
  useEffect(() => { if (cvRef.current) cvRef.current.dataset.zoom = String(!!opts.zoom); sceneRef.current?.update(opts); sceneRef.current?.frame(clock.t); }, [opts, clock]);
  useClockDraw(clock, state === 'ok' ? draw : null);
  // A lost context returns null from getExtension, so keep the handle taken before the loss.
  const loser = useRef<WEBGL_lose_context | null>(null);
  const lose = (restore: boolean) => { if (!restore) loser.current = cvRef.current?.getContext('webgl2')?.getExtension('WEBGL_lose_context') ?? null; if (restore) loser.current?.restoreContext(); else loser.current?.loseContext(); };
  // While lost the canvas stays mounted so its own "restored" event can arrive; the SVG covers it.
  return <div ref={box} className="lab-gl" data-state={state}>
    <div ref={wrap} className="lab-jar-wrap">{state === 'ok' && !opts.zoom && <ReadCard cardRef={card}/>}</div>
    {state !== 'ok' && <div className="lab-fallback"><p className="lab-note">{state === 'lost' ? 'WebGL 컨텍스트를 잃었어요 — SVG 대체 화면' : 'WebGL을 쓸 수 없어요 — SVG 대체 화면'}</p>{fallback}</div>}
    {enabled && state !== 'none' && <div className="lab-row"><button type="button" onClick={() => lose(false)} disabled={state === 'lost'}>컨텍스트 잃기</button><button type="button" onClick={() => lose(true)} disabled={state !== 'lost'}>복구</button></div>}
  </div>;
}

type Spec<T> = [keyof T & string, string, number, number, number][];
const GLASS_SPEC: Spec<Glass> = [['transmission', '투과율', 0, 1, 0.01], ['ior', '굴절률', 1, 2.2, 0.01], ['roughness', '표면 거칠기', 0, 1, 0.01], ['thickness', '두께', 0.5, 10, 0.1], ['tint', '라벤더 기운', 0, 1, 0.01], ['highlight', '하이라이트', 0, 1, 0.01], ['light', '조명 세기', 0, 2, 0.01], ['angle', '조명 각도', -90, 90, 1], ['dispersion', '분산(무지개)', 0, 1, 0.01], ['clarity', '투과 선명도 (쪽지 또렷함)', 0, 1, 0.01]];
const CORK_SPEC: Spec<Cork> = [['height', '높이', 16, 40, 0.5], ['dome', '상단 곡률', 0, 1, 0.01], ['taper', '측면 테이퍼', -2, 10, 0.1], ['insert', '삽입 깊이', 6, 28, 0.5], ['pores', '점조직 밀도', 0, 2.5, 0.05], ['rough', '표면 거칠기', 0, 1, 0.01], ['tone', '색상 톤 (차가움↔따뜻함)', -1, 1, 0.01], ['contrast', '윗면·측면 재질 차이', 0, 1, 0.01], ['bulge', '눌려 부푼 정도', 0, 1, 0.01], ['irregular', '수공예 불균일', 0, 1, 0.01]];
const PAPER_SPEC: Spec<Paper> = [['grain', '고운 결', 0, 1, 0.01], ['fiber', '섬유·펄프', 0, 1, 0.01], ['edge', '가장자리 톤', 0, 1, 0.01], ['glow', '빛 머금음', 0, 1, 0.01], ['depth', '말림 안쪽 음영', 0, 1, 0.01], ['outline', '종이 가장자리 선', 0, 1, 0.01]];
const RIM_SPEC: Spec<Rim> = [['height', '림 두께', 2, 9, 0.1], ['bead', '림 돌출', 0, 7, 0.1], ['wall', '유리 벽 두께', 1.5, 7, 0.1], ['round', '림 둥글기', 0, 1, 0.01], ['inner', '입구 안쪽 타원', 0, 1, 0.01], ['shadow', '내벽 그림자', 0, 1, 0.01], ['highlight', '유리 하이라이트', 0, 1, 0.01], ['contact', '코르크 접촉부 그림자', 0, 1, 0.01], ['depth', '삽입부 비침', 0, 1, 0.01], ['persp', '원근 타원 비율', 0.1, 0.35, 0.005]];

function Group<T extends Record<string, number>>({ title, presets, keyName, value, spec, onPreset, onChange }: { title: string; presets: Record<string, { label: string; note: string }>; keyName: string; value: T; spec: Spec<T>; onPreset: (k: string) => void; onChange: (v: T) => void }) {
  return <fieldset className="lab-group"><legend>{title}</legend>
    <div className="lab-row" role="radiogroup" aria-label={title}>{Object.entries(presets).map(([k, p]) => <button key={k} type="button" role="radio" aria-checked={k === keyName} onClick={() => onPreset(k)}>{p.label}</button>)}</div>
    <p className="lab-note">{presets[keyName]?.note}</p>
    {spec.map(([k, label, min, max, step]) => <label key={k} className="lab-slider"><span>{label}</span><input type="range" min={min} max={max} step={step} value={value[k]} onChange={e => onChange({ ...value, [k]: Number(e.target.value) })}/><output>{(value[k] as number).toFixed(step < 0.1 ? 2 : 1)}</output></label>)}
  </fieldset>;
}

function Lab() {
  const clock = useMemo<Clock>(() => ({ t: num('t', 0), drawers: new Set() }), []);
  const [glassKey, setGlassKey] = useState(pickKey(GLASSES, 'glass', 'crisp')), [glass, setGlass] = useState<Glass>({ ...GLASSES[glassKey]!.p });
  const [corkKey, setCorkKey] = useState(pickKey(CORKS, 'cork', 'artisan')), [cork, setCork] = useState<Cork>({ ...CORKS[corkKey]!.p });
  const [rimKey, setRimKey] = useState(pickKey(RIMS, 'rim', 'chosen')), [rim, setRim] = useState<Rim>({ ...RIMS[rimKey]!.p });
  const [paletteKey, setPaletteKey] = useState(pickKey(PALETTES, 'palette', 'bright')), [pile, setPile] = useState(pickKey(LAYOUTS, 'pile', 'v10') as Layout), [contact, setContact] = useState(pickKey(CONTACTS, 'contact', 'soft') as Contact);
  const [paperKey, setPaperKey] = useState(pickKey(PAPERS, 'paper', 'chosen')), [paper, setPaper] = useState<Paper>({ ...PAPERS[paperKey]!.p });
  const [count, setCount] = useState(q.has('notes') ? num('notes', 5) : stackCount(num('entries', 10))), [pick, setPick] = useState(num('pick', 0));
  const [zoom, setZoom] = useState<Crop>(q.get('view') === 'zoom' ? 'neck' : q.get('view') === 'notes' ? 'notes' : false), [t, setT] = useState(clock.t), [webgl, setWebgl] = useState(q.get('webgl') !== '0');
  const systemReduce = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)'), []);
  const [reduce, setReduce] = useState(q.get('reduce') === '1' || systemReduce.matches), [dpr, setDpr] = useState(num('dpr', 2)), [tScale, setTScale] = useState(num('tscale', 1));
  const [perf, setPerf] = useState<Record<string, unknown> | null>(null), scene = useRef<JarScene | null>(null), raf = useRef(0);
  const only = q.get('only'); // captures: show one panel
  useEffect(() => { const f = () => setReduce(systemReduce.matches); systemReduce.addEventListener('change', f); return () => systemReduce.removeEventListener('change', f); }, [systemReduce]);
  const seek = useCallback((v: number) => { clock.t = v; setT(v); clock.drawers.forEach(d => d(v)); }, [clock]);
  const opts = useMemo<Options>(() => ({ ...defaultOptions(), glass, cork, rim, paper, palette: paletteKey, pile, contact, count, pick, zoom, dpr, transmissionScale: tScale }), [glass, cork, rim, paper, paletteKey, pile, contact, count, pick, zoom, dpr, tScale]);
  const onScene = useCallback((s: JarScene | null) => { scene.current = s; }, []);
  const play = useCallback(() => new Promise<Record<string, unknown>>(resolve => {
    cancelAnimationFrame(raf.current);
    if (reduce) { seek(DRAW_DURATION); const r = { reducedMotion: true }; setPerf(r); resolve(r); return; } // V10 skips the motion too
    const deltas: number[] = [], render0 = scene.current?.stats.renderMs.length ?? 0; let start: number | undefined, last: number | undefined;
    const tick = (now: number) => {
      start ??= now; if (last !== undefined) deltas.push(now - last); last = now;
      const e = Math.min(DRAW_DURATION, now - start); clock.t = e; clock.drawers.forEach(d => d(e));
      if (e < DRAW_DURATION) { raf.current = requestAnimationFrame(tick); return; }
      setT(e);
      const sorted = [...deltas].sort((a, b) => a - b), renderMs = scene.current?.stats.renderMs.slice(render0) ?? [];
      const r = { frames: deltas.length, avgFps: +(1000 / (deltas.reduce((a, b) => a + b, 0) / deltas.length)).toFixed(1), p95FrameMs: +(sorted[Math.floor(sorted.length * 0.95)] ?? 0).toFixed(1), maxFrameMs: +(sorted.at(-1) ?? 0).toFixed(1),
        longFrames: deltas.filter(d => d > 25).length, avgRenderMs: renderMs.length ? +(renderMs.reduce((a, b) => a + b, 0) / renderMs.length).toFixed(2) : null, gl: scene.current ? { ...scene.current.info(), createMs: +scene.current.createMs.toFixed(1) } : null,
        heapMB: (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory ? +((performance as unknown as { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize / 1048576).toFixed(1) : null };
      setPerf(r); resolve(r);
    };
    raf.current = requestAnimationFrame(tick);
  }), [clock, reduce, seek]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  useEffect(() => { const pause = () => { if (document.hidden) cancelAnimationFrame(raf.current); }; document.addEventListener('visibilitychange', pause); return () => document.removeEventListener('visibilitychange', pause); }, []);
  useEffect(() => { (window as unknown as Record<string, unknown>).__glassLab = { seek, play, liveScenes, info: () => scene.current ? { ...scene.current.info(), createMs: +scene.current.createMs.toFixed(1) } : null, pose: v10Pose, stats: () => scene.current?.stats ?? null, setWebgl, setGlass, setCork, setRim, setPaper, setReduce }; }, [seek, play]);
  const changed = (a: object, b: object) => JSON.stringify(a) !== JSON.stringify(b);
  const svgImproved = (z: Crop) => <SvgJar kind="improved" count={count} pick={pick} cork={cork} rim={rim} zoom={z} clock={clock} id={`imp${z || ''}`}/>;
  const panels = [
    ['v10', 'V10 원본 (SVG, 운영 중)', <SvgJar kind="v10" count={count} pick={pick} cork={cork} rim={rim} zoom={zoom} clock={clock} id="v10"/>],
    ['svg', `SVG 개선안 · ${CORKS[corkKey]!.label} + ${RIMS[rimKey]!.label}`, svgImproved(zoom)],
    ['3d', `3D 시안 · ${GLASSES[glassKey]!.label}`, <GlJar opts={opts} clock={clock} enabled={webgl} fallback={svgImproved(zoom)} onScene={onScene}/>],
  ] as const;
  return <main className="lab">
    <header><h1>꺼내보기 유리병 연구실</h1><p className="lab-note">개발·검수 전용 화면입니다. 운영 꺼내보기 화면은 바뀌지 않아요. 쪽지와 기록은 모두 가상 예시입니다.</p></header>
    {/* Pinned while scrolling so the jars stay visible next to the sliders below. */}
    <div className={only ? undefined : 'lab-stage'}>
    <section className="lab-toolbar" aria-label="보기와 재생">
      <div className="lab-row" role="radiogroup" aria-label="보기"><button type="button" role="radio" aria-checked={!zoom} onClick={() => setZoom(false)}>전체 병</button><button type="button" role="radio" aria-checked={zoom === 'neck'} onClick={() => setZoom('neck')}>상단 확대</button><button type="button" role="radio" aria-checked={zoom === 'notes'} onClick={() => setZoom('notes')}>쪽지 확대</button></div>
      <div className="lab-row" role="radiogroup" aria-label="쪽지 색 (3D)">{Object.entries(PALETTES).map(([k, p]) => <button key={k} type="button" role="radio" aria-checked={k === paletteKey} onClick={() => setPaletteKey(k)}><span className="lab-swatches">{p.colors.map(c => <i key={c} style={{ background: c }}/>)}</span>{p.label}</button>)}</div>
      <div className="lab-row" role="radiogroup" aria-label="쪽지 쌓임 (3D)">{Object.entries(LAYOUTS).map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={k === pile} onClick={() => setPile(k as Layout)}>{l.label}</button>)}</div>
      <div className="lab-row" role="radiogroup" aria-label="접촉 그림자 (3D)">{Object.entries(CONTACTS).map(([k, c]) => <button key={k} type="button" role="radio" aria-checked={k === contact} onClick={() => setContact(k as Contact)}>{c.label}</button>)}</div>
      <div className="lab-row" role="radiogroup" aria-label="쪽지 수">{[1, 3, 5, 7, 9, 11, 13, 15].map(n => <button key={n} type="button" role="radio" aria-checked={n === count} onClick={() => { setCount(n); setPick(0); }}>쪽지 {n}</button>)}</div>
      <div className="lab-row" role="radiogroup" aria-label="꺼낼 쪽지">{Array.from({ length: count }, (_, i) => <button key={i} type="button" role="radio" aria-checked={i === pick} onClick={() => setPick(i)}>{i + 1}번</button>)}</div>
      <button type="button" className="lab-primary" onClick={() => { seek(0); void play(); }}>꺼내기 재생</button>
      <label className="lab-slider lab-time"><span>시간 {Math.round(t)}ms</span><input type="range" min={0} max={DRAW_DURATION} step={10} value={t} onChange={e => { cancelAnimationFrame(raf.current); seek(Number(e.target.value)); }}/></label>
      <label className="lab-inline"><input type="checkbox" checked={reduce} onChange={e => setReduce(e.target.checked)}/>움직임 줄이기{systemReduce.matches ? ' (시스템 설정 켜짐)' : ''}</label>
      <label className="lab-inline"><input type="checkbox" checked={webgl} onChange={e => setWebgl(e.target.checked)}/>WebGL 사용</label>
    </section>
    <section className={`lab-panels${only ? ' lab-panels--only' : ''}`} aria-label="비교">
      {panels.filter(([k]) => !only || only === k).map(([k, label, node]) => <figure key={k} className="lab-panel" data-panel={k}><figcaption>{label}</figcaption>{node}</figure>)}
    </section>
    </div>
    {!only && <>
      <section aria-label="코르크 4종 비교"><h2>코르크 4종 · 상단 확대 (현재 림: {RIMS[rimKey]!.label})</h2><div className="lab-strip">
        {Object.entries(CORKS).map(([k, c]) => <button key={k} type="button" className="lab-card" aria-pressed={k === corkKey} onClick={() => { setCorkKey(k); setCork({ ...c.p }); }}><SvgJar kind="improved" count={count} pick={-1} cork={k === corkKey ? cork : c.p} rim={rim} zoom="neck" clock={clock} id={`k${k}`}/><span>{c.label}</span><small>{c.note}</small></button>)}
      </div></section>
      <section aria-label="림 3종 비교"><h2>입구·림 3종 · 상단 확대 (현재 코르크: {CORKS[corkKey]!.label})</h2><div className="lab-strip">
        {Object.entries(RIMS).map(([k, r]) => <button key={k} type="button" className="lab-card" aria-pressed={k === rimKey} onClick={() => { setRimKey(k); setRim({ ...r.p }); }}><SvgJar kind="improved" count={count} pick={-1} cork={cork} rim={k === rimKey ? rim : r.p} zoom="neck" clock={clock} id={`r${k}`}/><span>{r.label}</span><small>{r.note}</small></button>)}
      </div></section>
      <section className="lab-controls" aria-label="재질과 조명">
        <Group title={`유리 재질·조명 (3D)${changed(glass, GLASSES[glassKey]!.p) ? ' · 수정됨' : ''}`} presets={GLASSES} keyName={glassKey} value={glass} spec={GLASS_SPEC} onPreset={k => { setGlassKey(k); setGlass({ ...GLASSES[k]!.p }); }} onChange={setGlass}/>
        <Group title={`코르크${changed(cork, CORKS[corkKey]!.p) ? ' · 수정됨' : ''}`} presets={CORKS} keyName={corkKey} value={cork} spec={CORK_SPEC} onPreset={k => { setCorkKey(k); setCork({ ...CORKS[k]!.p }); }} onChange={setCork}/>
        <Group title={`입구·림${changed(rim, RIMS[rimKey]!.p) ? ' · 수정됨' : ''}`} presets={RIMS} keyName={rimKey} value={rim} spec={RIM_SPEC} onPreset={k => { setRimKey(k); setRim({ ...RIMS[k]!.p }); }} onChange={setRim}/>
        <Group title={`쪽지 종이 셰이더 (3D)${changed(paper, PAPERS[paperKey]!.p) ? ' · 수정됨' : ''}`} presets={PAPERS} keyName={paperKey} value={paper} spec={PAPER_SPEC} onPreset={k => { setPaperKey(k); setPaper({ ...PAPERS[k]!.p }); }} onChange={setPaper}/>
        <fieldset className="lab-group"><legend>성능</legend>
          <label className="lab-slider"><span>최대 픽셀 비율</span><input type="range" min={1} max={3} step={0.25} value={dpr} onChange={e => setDpr(Number(e.target.value))}/><output>{dpr}</output></label>
          <label className="lab-slider"><span>투과 해상도</span><input type="range" min={0.25} max={1} step={0.05} value={tScale} onChange={e => setTScale(Number(e.target.value))}/><output>{tScale}</output></label>
          <pre className="lab-perf" data-testid="perf">{perf ? JSON.stringify(perf, null, 1) : '재생하면 프레임 측정값이 나와요.'}</pre>
        </fieldset>
      </section>
    </>}
  </main>;
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><Lab/></React.StrictMode>);
