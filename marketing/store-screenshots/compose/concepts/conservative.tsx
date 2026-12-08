/**
 * 제출용 보수안 · Screens only — each image is one real app screen, upright, with the main copy above it.
 * No object leaves a screen, no mockup tilt: for the case where the console reviewer prefers plain screenshots.
 */
import { C, Grain, Headline, Phone, appShot } from '../kit';
import { COPY } from './quietEditorial';
import type { Params } from './index';

function Slot({ k, shot }: { k: 1 | 2 | 3 | 4; shot: string }) {
  const left = (k - 1) % 2 * 636;
  return <>
    <Headline lines={COPY[k]} x={left + 48} y={72} size={52} width={540} align="center" />
    <Phone src={appShot(shot)} x={left + 118} y={268} w={400} crop={760} shadow="soft" />
  </>;
}

export function Conservative(p: Params) {
  return <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, #2B2836 0%, ${C.bg} 60%)` }}>
    {p.pair === '12' ? <><Slot k={1} shot="home" /><Slot k={2} shot="writer" /></>
      : <><Slot k={3} shot="rediscover-draw-0900" /><Slot k={4} shot={'reader-' + p.season} /></>}
    <Grain opacity={0.16} id="cons" />
  </div>;
}
