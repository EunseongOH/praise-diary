/**
 * 시안 1 · Quiet Editorial — an essay-book page: warm ivory, dark "plates" holding the real artwork like printed
 * photographs, one diary slip, wide margins. Sentence → artwork is told by a handful of letters only.
 */
import { useRef } from 'react';
import { Flake, Jar } from '../engine';
import { C, Chars, Grain, Headline, LetterFlight, Phone, Paper, Scroll, appShot, flightsFor } from '../kit';
import { WRITER_ENTRY, KEY_SENTENCE } from '../../fixtures/diaries.mjs';
import type { Params } from './index';

export const COPY = {
  1: ['나에게 남긴 칭찬이', '달마다 작품으로'], 2: ['오늘도 나에게', '다정한 한 줄'],
  3: ['잊고 있던 칭찬을', '하나씩 꺼내요'], 4: ['그날의 다정함이', '오늘의 행복으로'],
};
/** Characters of the 12-26 diary that ARE drawn in the flake (engine glyph sources), in two readable runs. */
export const RUN_A = [53, 54, 56, 57, 59, 60, 62]; // 만큼 해낸 나를 인
export const RUN_B = [0, 1, 3, 5, 6]; // 해야 할 일을

export function KeySentence({ size, weight = 700, color = C.inkDark, leading = 1.72 }: { size: number; weight?: number; color?: string; leading?: number }) {
  return <p className="paper-text" style={{ fontSize: size, lineHeight: leading, fontWeight: weight, color }}>
    {KEY_SENTENCE.map((l, i) => <span key={i} style={{ display: 'block' }}>{l}</span>)}
  </p>;
}

function Page({ children }: { children: React.ReactNode }) {
  return <div style={{ position: 'absolute', inset: 0, background: `radial-gradient(120% 80% at 15% 0%, #F0E9E2 0%, ${C.page} 45%, #DCD2CA 100%)` }}>
    {children}<Grain opacity={0.32} blend="multiply" freq={0.7} id="page" />
  </div>;
}

function Pair12() {
  const slip = useRef<HTMLParagraphElement>(null);
  const flake = { x: 52, y: 292, size: 548 };
  const fl = [
    ...flightsFor(WRITER_ENTRY.id, RUN_A, { x: 120, y: 150 }, (k, n) => 0.86 - (k / (n - 1)) * 0.62),
    ...flightsFor(WRITER_ENTRY.id, RUN_B, { x: 165, y: 122 }, (k, n) => 0.8 - (k / (n - 1)) * 0.55),
  ];
  return <Page>
    {/* 01 — the artwork as a printed plate; the slip it grew from */}
    <Headline lines={COPY[1]} x={48} y={68} size={54} color={C.inkDark} />
    <div style={{ position: 'absolute', left: 48, top: 252, width: 556, height: 612, background: C.bg }} />
    <Flake size={flake.size} style={{ position: 'absolute', left: flake.x, top: flake.y }} />
    <Paper x={26} y={812} w={384} h={178} rotate={-3.5} padding={26}>
      <p ref={slip} className="paper-text" style={{ fontSize: 19.5, lineHeight: 1.8 }}><Chars text={WRITER_ENTRY.body} lifted={new Set([...RUN_A, ...RUN_B])} /></p>
    </Paper>
    <LetterFlight flights={fl} source={slip} flake={flake} arc={0.16} tintSpeed={3} />

    {/* 02 — the real writer, nothing added */}
    <Headline lines={COPY[2]} x={636 + 48} y={68} size={54} color={C.inkDark} width={540} align="right" />
    <Phone src={appShot('writer')} x={636 + 222} y={258} w={344} rotate={2.5} />
  </Page>;
}

function Pair34({ season }: { season: Params['season'] }) {
  return <Page>
    {/* 03 — the jar plate at the moment the cork is off and a note rises */}
    <Headline lines={COPY[3]} x={48} y={68} size={54} color={C.inkDark} />
    <div style={{ position: 'absolute', left: 48, top: 252, width: 540, height: 640, background: C.bg, overflow: 'hidden' }}>
      <Jar width={560} height={578} t={1000} style={{ position: 'absolute', left: -10, top: 44 }} />
    </div>
    {/* 04 — the same apricot note, opened: the reader behind it */}
    <Headline lines={COPY[4]} x={636 + 48} y={68} size={54} color={C.inkDark} />
    <Phone src={appShot('reader-' + season)} x={636 + 56} y={560} w={300} rotate={-5} crop={600} />
    <Scroll x={636 + 84} y={290} w={512} h={318} rotate={2.5} padding={44} curl={12}>
      <KeySentence size={29} />
    </Scroll>
  </Page>;
}

export function QuietEditorial(p: Params) { return p.pair === '12' ? <Pair12 /> : <Pair34 season={p.season} />; }
