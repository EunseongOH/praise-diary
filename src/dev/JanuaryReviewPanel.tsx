/** Review builds only (`?journey=january`): open January in the real app with any number of dates already written.
 *  This is how a phone in the Toss app reaches these states (`npm run bundle:ait:january-qa`). */
import { useState } from 'react';
import { CompactSelect } from '../components/ui';
import { JANUARY_DAYS } from '../data/journeyReview';
import JanuaryGrowthTour from './JanuaryGrowthTour';
import './januaryReview.css';

/** what the next save draws (day k of January) */
const part = (k: number) => k <= 2 || k === 5 || k === 6 ? '몸' : k <= 4 ? '다리' : k === 7 ? '눈' : k === 8 ? '귀' : k === 9 ? '뿔' : k === 10 ? '해가 뜨기 시작' : '해';
const dayLabel = (n: number) => n === 0 ? '0일 · 1월 1일 첫 방문 (새 달 소개)' : n < 14 ? `${n}일 · 다음 저장 = ${n + 1}일째 (${part(n + 1)})`
  : n === 14 ? '14일 · 다음 저장 = 15일째 완성 연출' : `${n}일 · 16일 이후 휘날림`;

export default function JanuaryReviewPanel() {
  const [open, setOpen] = useState(false), [tour, setTour] = useState(false);
  const [days, setDays] = useState(String(JANUARY_DAYS));
  const go = () => {
    const q = new URLSearchParams(location.search); // whatever the host app put in the address stays
    q.set('journey', 'january'); q.set('days', days); q.set('reset', '1');
    location.assign(`${location.pathname}?${q}`);
  };
  if (tour) return <JanuaryGrowthTour onClose={() => setTour(false)} />;
  return <aside className="january-review" aria-label="1월 작품 검수">
    <button type="button" className="january-review__toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
      1월 검수
    </button>
    {open && <div className="january-review__sheet">
      <button type="button" className="ui-button ui-button--primary" onClick={() => { setOpen(false); setTour(true); }}>1~31일 자라는 모습 보기</button>
      <p className="january-review__note">앱을 직접 써 보려면 며칠 쓴 상태에서 시작할지 골라 주세요. 지금: {JANUARY_DAYS}일 쓴 상태</p>
      <div className="january-review__field">
        <span aria-hidden="true">이미 쓴 날</span>
        <CompactSelect label="이미 쓴 날" value={days} onChange={setDays}
          options={Array.from({ length: 31 }, (_, n) => ({ value: String(n), label: dayLabel(n) }))} />
      </div>
      <p className="january-review__note">가상 일기만 쓰고 서버에 보내지 않아요. 고른 상태로 처음부터 열려요.</p>
      <button type="button" className="ui-button ui-button--secondary" onClick={go}>이 상태로 열기</button>
    </div>}
  </aside>;
}
