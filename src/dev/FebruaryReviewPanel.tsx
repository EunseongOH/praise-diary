/**
 * Review builds only (`?journey=february`): open February at any day with either artwork, without typing an address. This is how
 * a phone in the Toss app reaches these states (`npm run bundle:ait:february-qa`). Fictional diaries only.
 */
import { useState } from 'react';
import { CompactSelect } from '../components/ui';
import { FEBRUARY_DAYS } from '../data/journeyReview';
import './januaryReview.css';

const ARTS = { none: '아직 고르지 않음', 'forget-me-not': '물망초', 'moon-rabbit': '달토끼' };
const dayLabel = (n: number) => n === 0 ? '0일 · 2월 1일 첫 방문' : n < 14 ? `${n}일 · 다음 저장 = ${n + 1}일째`
  : n === 14 ? '14일 · 다음 저장 = 15일째 완성 연출' : `${n}일 · 다음 저장 = ${n + 1}일째 (작은 꽃)`;
const DAYS = Object.fromEntries(Array.from({ length: 28 }, (_, n) => [String(n), dayLabel(n)]));

export default function FebruaryReviewPanel() {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState(String(FEBRUARY_DAYS));
  const [art, setArt] = useState(() => { const at = new URLSearchParams(location.search).get('art'); return at !== null && Object.hasOwn(ARTS, at) ? at : 'none'; });
  const go = () => {
    const q = new URLSearchParams(location.search); // whatever the host app put in the address stays
    q.set('journey', 'february'); q.set('days', days); q.set('reset', '1');
    if (art === 'none') q.delete('art'); else q.set('art', art);
    location.assign(`${location.pathname}?${q}`);
  };
  return <aside className="january-review" aria-label="2월 작품 검수">
    <button type="button" className="january-review__toggle" aria-expanded={open} onClick={() => setOpen(!open)}>2월 검수</button>
    {open && <div className="january-review__sheet">
      <div className="january-review__field"><span aria-hidden="true">이미 쓴 날</span>
        <CompactSelect label="이미 쓴 날" value={days} options={Object.entries(DAYS).map(([value, label]) => ({ value, label }))} onChange={setDays} /></div>
      <div className="january-review__field"><span aria-hidden="true">고른 작품</span>
        <CompactSelect label="고른 작품" value={art} options={Object.entries(ARTS).map(([value, label]) => ({ value, label }))} onChange={setArt} /></div>
      <p className="january-review__note">가상 일기만 쓰고 서버에 보내지 않아요. 누르면 그 상태로 처음부터 열려요.</p>
      <button type="button" className="ui-button ui-button--primary" onClick={go}>이 상태로 열기</button>
    </div>}
  </aside>;
}
