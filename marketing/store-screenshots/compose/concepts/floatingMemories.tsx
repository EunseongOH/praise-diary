/**
 * 시안 2 · Floating Memories — the real objects float out of the screens into a dusk room: the month's flake next to
 * the home screen it lives on, fed by the letters of one diary; the jar in front of its own screen; the drawn diary read on the reader, large.
 */
import { useRef } from 'react';
import { Flake, Jar, glyphPoints } from '../engine';
import { C, Chars, Grain, Headline, LetterStream, Light, Paper, Phone, appShot, flightsFor } from '../kit';
import { WRITER_ENTRY } from '../../fixtures/diaries.mjs';
import { COPY } from './quietEditorial';
import type { Params } from './index';

/** The one explanatory line image 01 carries next to its slip (user request 2026-12-09). */
export const CAPTION_01 = '일기에 쓴 글자가 모여 눈꽃이 돼요';

function Dusk({ children }: { children: React.ReactNode }) {
  return <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(70% 55% at 22% 18%, rgba(81,77,101,.55) 0%, rgba(81,77,101,0) 100%), radial-gradient(60% 50% at 85% 85%, rgba(142,129,158,.20) 0%, rgba(142,129,158,0) 100%), linear-gradient(180deg, #24212E 0%, ${C.bg} 55%, ${C.bg} 100%)` }}>
    {children}<Grain opacity={0.22} freq={0.8} id="dusk" />
  </div>;
}

function Pair12() {
  const slip = useRef<HTMLParagraphElement>(null);
  const flake = { x: 6, y: 206, size: 520 };
  // Every character of the 12-26 diary the flake really drew, spread evenly along one stream (golden-ratio steps).
  const drawn = [...new Set(glyphPoints().filter(p => p.entryId === WRITER_ENTRY.id).map(p => p.offset))].sort((a, b) => a - b);
  const fl = flightsFor(WRITER_ENTRY.id, drawn, { x: 150, y: 150 }, (k, n) => 0.98 - 0.8 * k / (n - 1)); // text order: the sentence flows in head first
  return <Dusk>
    {/* 01 — the month's flake beside its home screen; the whole diary it grew from */}
    <Headline lines={COPY[1]} x={48} y={64} size={54} />
    <Light x={266} y={466} r={300} color="rgba(211,194,239,.09)" />
    <Flake size={flake.size} style={{ position: 'absolute', left: flake.x, top: flake.y }} />
    <Phone src={appShot('home')} x={404} y={452} w={216} rotate={6} ry={-10} shadow="deep" crop={452} />
    <Paper x={24} y={790} w={404} h={214} rotate={-3} padding={24} tone={C.cream}>
      <p className="paper-text" style={{ fontSize: 14, color: C.violet, marginBottom: 6 }}>12월 26일</p>
      <p ref={slip} className="paper-text" style={{ fontSize: 18.5, lineHeight: 1.72 }}><Chars text={WRITER_ENTRY.body} lifted={new Set(fl.map(f => f.offset))} liftedOpacity={0.36} /></p>
    </Paper>
    <LetterStream flights={fl} source={slip} flake={flake} spine={[{ x: 230, y: 800 }, { x: 0, y: 800 }, { x: -10, y: 520 }, { x: 205, y: 480 }]} />
    <p style={{ position: 'absolute', left: 452, top: 944, width: 160, margin: 0, fontSize: 18, lineHeight: 1.5, fontWeight: 500, color: C.muted, letterSpacing: '-0.01em', wordBreak: 'keep-all' }}>{CAPTION_01}</p>

    {/* 02 — the writer in the middle; the sentence being written lifts off, quietly */}
    <Headline lines={COPY[2]} x={636 + 48} y={64} size={54} />
    <Light x={636 + 318} y={600} r={420} color="rgba(211,194,239,.10)" />
    <p className="paper-text" style={{ position: 'absolute', left: 636 + 48, top: 236, width: 540, fontSize: 21, lineHeight: 1.5, color: C.muted, transform: 'rotate(-1.5deg)', textShadow: '0 4px 18px rgba(10,8,16,.7)' }}>
      오늘 할 수 있는 만큼 해낸 나를 인정해 주고 싶다.
    </p>
    <Phone src={appShot('writer')} x={636 + 143} y={292} w={350} rotate={-1.5} shadow="deep" />
  </Dusk>;
}

function Pair34() {
  return <Dusk>
    {/* 03 — the release jar, larger than its own screen, cork off, the apricot note rising */}
    <Headline lines={COPY[3]} x={48} y={64} size={54} />
    <Phone src={appShot('rediscover-draw-0900')} x={34} y={600} w={236} rotate={-7} ry={12} shadow="deep" crop={470} />
    <Jar width={600} height={620} t={1000} style={{ position: 'absolute', left: 80, top: 238, mixBlendMode: 'lighten' }} />

    <Headline lines={COPY[4]} x={636 + 48} y={64} size={54} />
    {/* 04 — no paper: the reader itself, large and upright */}
    <Light x={636 + 318} y={620} r={440} color="rgba(248,225,198,.09)" />
    <Phone src={appShot('reader')} x={636 + 98} y={248} w={440} shadow="deep" />
  </Dusk>;
}

export function FloatingMemories(p: Params) { return p.pair === '12' ? <Pair12 /> : <Pair34 />; }
