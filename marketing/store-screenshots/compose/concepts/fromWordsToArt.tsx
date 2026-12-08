/**
 * 시안 3 · From Words to Art — the process, in the splash's evening colours: three days' slips give up their own
 * letters to one flake (01), the third slip is still being written (02, across the seam); the note leaves the jar's
 * screen as a roll (03) and opens into the remembered sentence (04, across the seam).
 */
import { useRef } from 'react';
import { Flake } from '../engine';
import { C, Chars, Grain, Headline, LetterFlight, Light, Paper, Phone, Scroll, appShot, drawnRun, flightsFor } from '../kit';
import { storeEntries, WRITER_ENTRY } from '../../fixtures/diaries.mjs';
import { COPY, KeySentence, RUN_A } from './quietEditorial';
import type { Params } from './index';

function Evening({ children }: { children: React.ReactNode }) {
  return <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, #23202D 0%, #2B2737 38%, #3E3953 72%, #514B66 100%)' }}>
    {children}<Grain opacity={0.3} freq={0.75} id="eve" />
  </div>;
}

/** A slip showing the sentence of `entry` that contains its drawn run, with those letters lifted. */
function useSlip(entryId: string) {
  const entry = storeEntries().find(e => e.id === entryId)!;
  const run = drawnRun(entry.id, entry.body, 6);
  const from = run.length ? entry.body.lastIndexOf('.', run[0]!) + 1 : 0;
  const to = run.length ? entry.body.indexOf('.', run.at(-1)!) + 1 || undefined : undefined;
  return { entry, run, from, to };
}

/** Letters spread along their way, so each slip sends a visible stream that converges on the flake. */
const gather = (k: number, n: number) => 0.78 - 0.56 * k / Math.max(1, n - 1);

function Pair12() {
  const flake = { x: 70, y: 196, size: 500 };
  const refs = [useRef<HTMLParagraphElement>(null), useRef<HTMLParagraphElement>(null), useRef<HTMLParagraphElement>(null)];
  const a = useSlip('store-12-04'), b = useSlip('store-12-15');
  const slips = [
    { s: a, x: 16, y: 800, w: 250, rot: -6, date: '12월 4일' },
    { s: b, x: 196, y: 872, w: 268, rot: 3.5, date: '12월 15일' },
  ];
  const fA = flightsFor(a.entry.id, a.run, { x: 120, y: 200 }, gather);
  const fB = flightsFor(b.entry.id, b.run, { x: 150, y: 230 }, gather);
  const fC = flightsFor(WRITER_ENTRY.id, RUN_A, { x: 120, y: 150 }, gather);
  return <Evening>
    {/* 01 — many days, one flake */}
    <Headline lines={COPY[1]} x={48} y={60} size={54} />
    <Light x={320} y={440} r={300} color="rgba(211,194,239,.10)" />
    <Flake size={flake.size} style={{ position: 'absolute', left: flake.x, top: flake.y }} />
    {slips.map(({ s, x, y, w, rot }, k) => <Paper key={k} x={x} y={y} w={w} h={150} rotate={rot} padding={20} tone={k ? C.cream : C.ivory}>
      <p ref={refs[k]} className="paper-text" style={{ fontSize: 17.5, lineHeight: 1.7 }}><Chars text={s.entry.body} start={s.from} end={s.to} lifted={new Set(s.run)} /></p>
    </Paper>)}
    {/* the third day's slip crosses into 02: it is the diary being written there */}
    <Paper x={448} y={792} w={330} h={190} rotate={-2} padding={22} tone={C.apricot}>
      <p ref={refs[2]} className="paper-text" style={{ fontSize: 18.5, lineHeight: 1.72 }}><Chars text={WRITER_ENTRY.body} start={WRITER_ENTRY.body.indexOf('오늘 할')} lifted={new Set(RUN_A)} /></p>
    </Paper>
    <LetterFlight flights={fA} source={refs[0]} flake={flake} arc={0.2} tintSpeed={2.4} trail={2} />
    <LetterFlight flights={fB} source={refs[1]} flake={flake} arc={-0.1} tintSpeed={2.4} trail={2} />
    <LetterFlight flights={fC} source={refs[2]} flake={flake} arc={-0.2} tintSpeed={2.4} trail={2} />

    {/* 02 — today's slip, being written */}
    <Headline lines={COPY[2]} x={636 + 48} y={60} size={54} width={540} align="right" />
    <Phone src={appShot('writer')} x={636 + 236} y={236} w={338} rotate={3} />
  </Evening>;
}

function Pair34({ season }: { season: Params['season'] }) {
  return <Evening>
    {/* 03 — the drawn note leaves the screen as a roll */}
    <Headline lines={COPY[3]} x={48} y={60} size={54} />
    <Phone src={appShot('rediscover-draw-0900')} x={40} y={270} w={360} rotate={-2} />
    <Light x={560} y={420} r={240} color="rgba(248,225,198,.12)" />

    {/* 04 — it opens into the sentence; the reader keeps the whole day */}
    <Headline lines={COPY[4]} x={636 + 48} y={60} size={54} />
    <Phone src={appShot('reader-' + season)} x={636 + 286} y={596} w={300} rotate={-3} crop={600} />
    {/* one note across the seam: still rolled in 03, open in 04 */}
    <Scroll x={470} y={300} w={770} h={330} ends="lr" curl={15} curlStart={26} padding={56} rotate={-3} bodyLeft={140}>
      <KeySentence size={32} />
    </Scroll>
  </Evening>;
}

export function FromWordsToArt(p: Params) { return p.pair === '12' ? <Pair12 /> : <Pair34 season={p.season} />; }
