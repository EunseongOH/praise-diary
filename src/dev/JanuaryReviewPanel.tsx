/**
 * Review builds only (`?journey=january`): choose January's open options in the real app — how many dates are already
 * written, motion, palette, how days 16+ fly, and the saved-copy voice. Applying reloads the page with them in the address
 * (src/graphics/sheep/draft.ts, src/content/savedCopy.ts read them); a new day count restarts the scenario.
 */
import { useState } from 'react';
import { CompactSelect } from '../components/ui';
import { DRAFT } from '../graphics/sheep/draft';
import { SHEEP_COPY_ID, SHEEP_COPY_SETS } from '../content/savedCopy';
import { JANUARY_DAYS } from '../data/journeyReview';
import './januaryReview.css';

const MOTIONS = { M7: 'M7 · 숨 쉬는 양털', M8: 'M8 · 깊은 직조', M9: 'M9 · 넓은 유영', M6: 'M6 · v0.9.1 원본 (새 눈·16일 이후 움직임 없음)' };
const COLOURS = { C3: 'C3 · Crimson & Gold', C4: 'C4 · Vermilion & Honey', C7: 'C7 · First Light' };
const AIRS = { orbit: '공전 · 양과 해 둘레를 돌아요', drift: '바람 · 왼쪽에서 오른쪽으로 날려 가요', rise: '햇살 · 아래에서 해 쪽으로 떠올라요' };
/** what the next save draws (day k of January) */
const part = (k: number) => k <= 2 || k === 5 || k === 6 ? '몸' : k <= 4 ? '다리' : k === 7 ? '눈' : k === 8 ? '귀' : k === 9 ? '뿔' : k === 10 ? '해가 뜨기 시작' : '해';
const dayLabel = (n: number) => n === 0 ? '0일 · 1월 1일 첫 방문 (새 달 소개)' : n < 14 ? `${n}일 · 다음 저장 = ${n + 1}일째 (${part(n + 1)})`
  : n === 14 ? '14일 · 다음 저장 = 15일째 완성 연출' : `${n}일 · 16일 이후 휘날림`;

export default function JanuaryReviewPanel() {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ days: String(JANUARY_DAYS), motion: DRAFT.preset as string, palette: DRAFT.palette as string, air: DRAFT.air as string, copy: SHEEP_COPY_ID as string });
  const go = (restart: boolean) => {
    const q = new URLSearchParams({ journey: 'january', ...v });
    if (restart || v.days !== String(JANUARY_DAYS)) q.set('reset', '1');
    location.assign(`${location.pathname}?${q}`);
  };
  const field = (key: keyof typeof v, label: string, options: Record<string, string>) => <div className="january-review__field">
    <span aria-hidden="true">{label}</span>
    <CompactSelect label={label} value={v[key]} options={Object.entries(options).map(([value, text]) => ({ value, label: text }))}
      onChange={value => setV({ ...v, [key]: value })} />
  </div>;
  return <aside className="january-review" aria-label="1월 작품 검수">
    <button type="button" className="january-review__toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
      1월 검수
    </button>
    {open && <div className="january-review__sheet">
      <p className="january-review__note">지금: {JANUARY_DAYS}일 쓴 상태 · {DRAFT.preset} · {DRAFT.palette} · 16일 이후 {AIRS[DRAFT.air].split(' · ')[0]} · 문구 {SHEEP_COPY_ID}</p>
      {field('days', '이미 쓴 날', Object.fromEntries(Array.from({ length: 31 }, (_, n) => [String(n), dayLabel(n)])))}
      {field('motion', '움직임', MOTIONS)}
      {field('palette', '색', COLOURS)}
      {field('air', '16일 이후', AIRS)}
      {field('copy', '저장 문구', Object.fromEntries(Object.entries(SHEEP_COPY_SETS).map(([id, set]) => [id, `${id} · ${set.name}`])))}
      <p className="january-review__note">가상 일기만 쓰고 서버에 보내지 않아요. 날 수를 바꾸면 그 상태로 처음부터 열려요.</p>
      <div className="january-review__actions">
        <button type="button" className="ui-button ui-button--primary" onClick={() => go(false)}>이대로 보기</button>
        <button type="button" className="ui-button" onClick={() => go(true)}>처음부터</button>
      </div>
    </div>}
  </aside>;
}
