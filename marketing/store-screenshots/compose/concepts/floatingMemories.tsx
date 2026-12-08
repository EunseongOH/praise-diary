/**
 * 시안 2 · Floating Memories — the real objects float out of the screens into a dusk room: the flake grows past the
 * phone until its Korean letters are readable, the jar stands in front of its own screen, the drawn note opens in air.
 */
import { useRef } from 'react';
import { Flake, Jar } from '../engine';
import { C, Chars, Grain, Headline, LetterFlight, Light, Paper, Phone, Scroll, appShot, flightsFor } from '../kit';
import { WRITER_ENTRY } from '../../fixtures/diaries.mjs';
import { COPY, KeySentence, RUN_A } from './quietEditorial';
import type { Params } from './index';

function Dusk({ children }: { children: React.ReactNode }) {
  return <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(70% 55% at 22% 18%, rgba(81,77,101,.55) 0%, rgba(81,77,101,0) 100%), radial-gradient(60% 50% at 85% 85%, rgba(142,129,158,.20) 0%, rgba(142,129,158,0) 100%), linear-gradient(180deg, #24212E 0%, ${C.bg} 55%, ${C.bg} 100%)` }}>
    {children}<Grain opacity={0.22} freq={0.8} id="dusk" />
  </div>;
}

const LAST_SENTENCE = WRITER_ENTRY.body.indexOf('오늘 할');

function Pair12() {
  const strip = useRef<HTMLParagraphElement>(null);
  const flake = { x: -170, y: 118, size: 940 };
  const fl = flightsFor(WRITER_ENTRY.id, RUN_A, { x: 120, y: 150 }, (k, n) => 0.88 - (k / (n - 1)) * 0.6);
  return <Dusk>
    {/* 01 — the month's flake at poster size: its branches ARE sentences */}
    <div style={{ position: 'absolute', left: 0, top: 0, width: 636, height: 1048, overflow: 'hidden' }}>
      <Flake size={flake.size} style={{ position: 'absolute', left: flake.x, top: flake.y }} />
    </div>
    <div style={{ position: 'absolute', left: 0, top: 0, width: 636, height: 300, background: 'linear-gradient(180deg, rgba(30,28,39,.92) 40%, rgba(30,28,39,0))' }} />
    <Headline lines={COPY[1]} x={48} y={64} size={54} />
    <Phone src={appShot('home')} x={392} y={600} w={236} rotate={7} ry={-10} shadow="deep" crop={470} />
    <Paper x={22} y={884} w={372} h={110} rotate={-4} padding={22} tone={C.cream}>
      <p ref={strip} className="paper-text" style={{ fontSize: 20, lineHeight: 1.75 }}><Chars text={WRITER_ENTRY.body} start={LAST_SENTENCE} lifted={new Set(RUN_A)} /></p>
    </Paper>
    <LetterFlight flights={fl} source={strip} flake={flake} arc={-0.12} tintSpeed={2.5} />

    {/* 02 — the sentence being written lifts off the writer */}
    <Light x={636 + 360} y={520} r={420} color="rgba(211,194,239,.10)" />
    <Phone src={appShot('writer')} x={636 + 236} y={150} w={346} rotate={-4} ry={14} shadow="deep" />
    <p className="paper-text" style={{ position: 'absolute', left: 636 + 40, top: 336, width: 330, fontSize: 30, lineHeight: 1.62, fontWeight: 700, color: C.ink, textShadow: '0 6px 24px rgba(10,8,16,.8)' }}>
      오늘 할 수 있는 만큼<br />해낸 나를<br />인정해 주고 싶다.
    </p>
    <Headline lines={COPY[2]} x={636 + 48} y={866} size={54} />
  </Dusk>;
}

function Pair34({ season }: { season: Params['season'] }) {
  return <Dusk>
    {/* 03 — the release jar, larger than its own screen, cork off, the apricot note rising */}
    <Headline lines={COPY[3]} x={48} y={64} size={54} />
    <Phone src={appShot('rediscover-draw-0900')} x={34} y={600} w={236} rotate={-7} ry={12} shadow="deep" crop={470} />
    <Jar width={600} height={620} t={1000} style={{ position: 'absolute', left: 80, top: 238, mixBlendMode: 'lighten' }} />

    {/* 04 — the same note, opened in the air over the reader */}
    <Light x={636 + 330} y={420} r={380} color="rgba(248,225,198,.10)" />
    <Phone src={appShot('reader-' + season)} x={636 + 300} y={500} w={300} rotate={5} ry={-8} shadow="deep" crop={640} />
    <Scroll x={636 + 34} y={250} w={480} h={340} padding={46} curl={12} transform="perspective(1600px) rotateY(16deg) rotateX(6deg) rotate(-4deg)" lift={1.8}>
      <KeySentence size={31} />
    </Scroll>
    <Headline lines={COPY[4]} x={636 + 48} y={64} size={54} />
  </Dusk>;
}

export function FloatingMemories(p: Params) { return p.pair === '12' ? <Pair12 /> : <Pair34 season={p.season} />; }
