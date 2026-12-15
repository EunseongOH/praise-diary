import { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { ArtworkSlot } from '../src/graphics/ArtworkSlot';
import { JarArtwork } from '../src/components/JarArtwork';
import { DECEMBER_PREVIEW_ENTRIES } from '../src/data/brandPreviewFixtures';
import { themeFor } from '../src/data/themes';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import '@fontsource/gowun-batang/400.css';
import '../src/styles/tokens.css';
import '../src/styles/app.css';
import '../src/styles/components.css';
import './spike.css';

type Scene = 'snowflake' | 'jar' | 'keyboard';
type Sample = { count: number; median: number; p95: number };
function useFrameSample(scene: Scene, revision: number, days: number, reduced: boolean, pick: number) {
  const [sample, setSample] = useState<Sample | null>(null);
  useEffect(() => {
    setSample(null);
    let raf = 0, previous = 0, started = 0;
    const frames: number[] = [];
    const stop = () => { cancelAnimationFrame(raf); previous = 0; started = 0; frames.length = 0; };
    const tick = (t: number) => {
      if (!started) started = t;
      if (previous && t - started > 1000) frames.push(t - previous);
      previous = t;
      if (t - started >= 6000 && frames.length) {
        const sorted = [...frames].sort((a,b) => a-b);
        const quantile = (p: number) => sorted[Math.min(sorted.length-1, Math.floor(sorted.length*p))]!;
        setSample({ count: sorted.length, median: quantile(.5), p95: quantile(.95) });
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    const restart = () => { stop(); setSample(null); if (!document.hidden) raf = requestAnimationFrame(tick); };
    document.addEventListener('visibilitychange', restart);
    restart();
    return () => { stop(); document.removeEventListener('visibilitychange', restart); };
  }, [scene, revision, days, reduced, pick]);
  return sample;
}
function Spike() {
  const [scene, setScene] = useState<Scene>('snowflake');
  const [days, setDays] = useState(15);
  const [reduced, setReduced] = useState(false);
  const [revision, setRevision] = useState(0);
  const [pick, setPick] = useState(-1);
  const [finished, setFinished] = useState(false);
  const [engine, setEngine] = useState('확인 중');
  const sample = useFrameSample(scene, revision, days, reduced, pick);
  const entries = useMemo(() => DECEMBER_PREVIEW_ENTRIES.slice(0, days), [days]);
  useEffect(() => {
    const read = () => {
      if (scene === 'jar') {
        const node = document.querySelector('[data-engine="three"],[data-engine="3d"],.rediscover-jar__canvas');
        const active = document.querySelector('[data-engine]:not(.rediscover-jar--inactive)');
        setEngine(active?.getAttribute('data-engine') ?? (node ? '3D canvas present (not proof of paint)' : '확인 중'));
      } else if (scene === 'snowflake') {
        const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="flake-canvas"]');
        setEngine(canvas ? 'Canvas (' + canvas.width + ' × ' + canvas.height + ')' : '확인 중');
      } else setEngine('입력');
    };
    read();
    const timer = window.setInterval(read, 500);
    return () => window.clearInterval(timer);
  }, [scene, revision, days, pick]);
  const choose = (next: Scene) => { setScene(next); setPick(-1); setFinished(false); setRevision(r => r+1); };
  const draw = () => { setPick(0); setFinished(false); };
  return <main className="spike-shell">
    <header><h1>다정록 기기 검수</h1><p>개발 전용 · 가상 기록만 사용 · 저장/로그인/분석 없음</p></header>
    <nav aria-label="검수 장면">
      <button aria-pressed={scene==='snowflake'} onClick={()=>choose('snowflake')}>눈꽃</button>
      <button aria-pressed={scene==='jar'} onClick={()=>choose('jar')}>유리병</button>
      <button aria-pressed={scene==='keyboard'} onClick={()=>choose('keyboard')}>한글 입력</button>
    </nav>
    {scene !== 'keyboard' && <div className="spike-controls">
      {(scene==='jar' ? [1,2,5,15] : [1,5,15]).map(n=><button key={n} aria-pressed={days===n} onClick={()=>{setDays(n);setPick(-1);setFinished(false);}}>{n}{scene==='jar'?'개':'일'}</button>)}
      {scene==='snowflake' && <label><input type="checkbox" checked={reduced} onChange={e=>setReduced(e.target.checked)}/> 움직임 줄이기</label>}
      <button onClick={()=>{setRevision(r=>r+1);setPick(-1);setFinished(false);}}>다시 렌더링</button>
    </div>}
    <section className="spike-stage" aria-label="실제 서비스 렌더러">
      {scene==='snowflake' && <ArtworkSlot key={revision} theme={themeFor('2026-12')} entries={entries} writtenDays={days} letterCount={entries.length} reducedMotion={reduced} variant="home"/>}
      {scene==='jar' && <div className="spike-jar"><JarArtwork key={revision} entryCount={days} pick={pick} reducedMotion={false} onComplete={()=>setFinished(true)}/></div>}
      {scene==='keyboard' && <label>가상 문장 입력 (저장되지 않음)<textarea autoComplete="off" spellCheck={false} placeholder="테스트 문장만 입력해 주세요."/></label>}
    </section>
    {scene==='jar' && <div className="spike-controls"><button onClick={draw} disabled={pick>=0}>쪽지 꺼내기</button><button onClick={()=>{setPick(-1);setFinished(false);}}>병 닫기</button><span role="status">{finished?'꺼내기 완료':''}</span></div>}
    <dl className="spike-diagnostics">
      <dt>환경</dt><dd>{Capacitor.getPlatform()} / {Capacitor.isNativePlatform()?'native':'browser'}</dd>
      <dt>렌더러 표시</dt><dd data-testid="engine">{engine}</dd>
      <dt>프레임 간격</dt><dd data-testid="frame-sample">{sample ? `중앙 ${sample.median.toFixed(1)}ms · p95 ${sample.p95.toFixed(1)}ms · ${sample.count}개` : '측정 중'}</dd>
      <dt>기기 화면</dt><dd>{window.innerWidth} × {window.innerHeight} CSS px / DPR {window.devicePixelRatio}</dd>
    </dl>
    <p>프레임 값은 WebView의 rAF 간격이며 실제 GPU FPS나 렌더링 성공을 보증하지 않아요. 작품과 움직임을 직접 확인하세요.</p>
  </main>;
}
createRoot(document.getElementById('root')!).render(<Spike/>);
