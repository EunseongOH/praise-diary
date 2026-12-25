/**
 * Review builds only: how January grows, one tap per day. Day N is drawn by the app's own saved-screen artwork (ArtworkSlot, `saved`)
 * from N fictional diaries, with the line the app shows after that save: 1–14 the day's part, 15 the replay and the finish, 16–31 the
 * letters that circle the picture. Nothing is saved.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { selectSavedCopy } from '../content/savedCopy';
import { themeFor } from '../data/themes';
import { ArtworkSlot } from '../graphics/ArtworkSlot';
import { JANUARY_LAB_ENTRIES } from './januaryLab/fixtures';

const LAST = JANUARY_LAB_ENTRIES.length, GOAL = 15, PAUSE_MS = 900;

export default function JanuaryGrowthTour({ onClose }: { onClose: () => void }) {
  const [{ day, run }, setAt] = useState({ day: 1, run: 0 });
  const [auto, setAuto] = useState(false);
  const [phase, setPhase] = useState<'preparing' | 'replaying' | 'settled'>('preparing');
  const go = (to: number) => { setPhase('preparing'); setAt(at => ({ day: Math.min(LAST, Math.max(1, to)), run: at.run + 1 })); };
  // the artwork plays each save id once, so every showing of a day is a save of its own
  const eventId = `tour-${day}-${run}`, theme = themeFor('2027-01'), kind = day === GOAL ? 'complete' as const : 'growth' as const;
  const entries = useMemo(() => JANUARY_LAB_ENTRIES.slice(0, day).map((entry, i) => i === day - 1 ? { ...entry, id: eventId } : entry), [day, eventId]);
  const text = kind === 'complete' && phase !== 'settled' ? '칭찬을 남겼어요.'
    : selectSavedCopy({ theme, mode: kind, beforeDays: day - 1, afterDays: day, postGoalCounter: Math.max(0, day - GOAL - 1) }).text;
  const [slide, setSlide] = useState<number | null>(null); // while the slider moves, only the number follows the finger
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => { // the home artwork behind this screen stops, so a phone draws one picture, as on the saved screen
    document.body.classList.add('january-tour-open'); close.current?.focus();
    return () => document.body.classList.remove('january-tour-open');
  }, []);
  useEffect(() => {
    if (!auto || phase !== 'settled') return;
    if (day === LAST) { setAuto(false); return; }
    const timer = window.setTimeout(() => go(day + 1), PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [auto, phase, day]);

  useEffect(() => {
    if (slide === null) return;
    const timer = window.setTimeout(() => { setSlide(null); go(slide); }, 220);
    return () => window.clearTimeout(timer);
  }, [slide]);

  return <section className="january-tour" role="dialog" aria-modal="true" aria-label="1월 작품이 자라는 모습" data-day={day} data-phase={phase}>
    <header className="january-tour__head"><strong>{day}일째{day === GOAL ? ' · 완성' : day > GOAL ? ' · 완성 뒤' : ''}</strong>
      <button ref={close} type="button" className="ui-button ui-button--secondary" onClick={onClose}>닫기</button></header>
    <p className="january-tour__copy" aria-live="polite">{text}</p>
    <div className="january-tour__stage"><ArtworkSlot theme={theme} writtenDays={day} letterCount={entries.length} entries={entries}
      variant="saved" playback={{ kind, eventId }} onPlaybackState={setPhase} /></div>
    <label className="january-tour__days"><span>1일</span>
      <input type="range" min={1} max={LAST} value={slide ?? day} aria-label="며칠째" aria-valuetext={`${slide ?? day}일째`} onChange={event => { setAuto(false); setSlide(Number(event.target.value)); }} />
      <span>{LAST}일</span></label>
    <div className="january-tour__actions">
      <button type="button" className="ui-button ui-button--secondary" disabled={day === 1} onClick={() => { setAuto(false); go(day - 1); }}>이전 날</button>
      <button type="button" className="ui-button ui-button--secondary" onClick={() => { setAuto(false); go(day); }}>다시 보기</button>
      <button type="button" className="ui-button ui-button--secondary" disabled={day === LAST} onClick={() => { setAuto(false); go(day + 1); }}>다음 날</button>
    </div>
    <button type="button" className="ui-button ui-button--primary" onClick={() => { if (!auto) go(day === LAST ? 1 : day); setAuto(!auto); }}>
      {auto ? '멈추기' : day === 1 || day === LAST ? '1일째부터 이어서 보기' : `${day}일째부터 이어서 보기`}</button>
  </section>;
}
