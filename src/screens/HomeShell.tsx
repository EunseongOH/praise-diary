import { CalendarGrid } from '../components/Calendar';
import { Button, CompactSelect, IconButton, TextAction } from '../components/ui';
import { Icon } from '../components/icons';
import { ArtworkSlot } from '../graphics/ArtworkSlot';
import type { SnowflakePlayback } from '../graphics/snowflake/SnowflakeArtwork';
import type { DiaryEntry, MonthId, MonthTheme } from '../data/types';
import { COPY } from '../content/copy';
import { formatMonth, monthOf, shortDay, type EntryWindow } from '../lib/date';

export type HomeMode = 'art' | 'calendar';
export type HomeSaveFeedback = {
  eventId: string; month: MonthId; message: string;
  playback?: SnowflakePlayback; closed: boolean; faded?: boolean; unlock?: boolean;
};
type HomeProps = {
  month: MonthId; months: MonthId[]; mode: HomeMode; today: string; window: EntryWindow;
  /** Only in the calendar, and only a date of the month on screen. Both write buttons use it. Without it, they use today. */
  selectedDay?: string; onSelectDay: (day: string | null) => void;
  /** recordedDays: every date of this month with a diary, for the calendar. artwork: only what this month's artwork is made of. */
  theme?: MonthTheme; recordedDays: ReadonlySet<string>; artwork: DiaryEntry[]; reducedMotion: boolean;
  /** Real server only: this month is still being read, or could not be read. Never shown as an empty month. */
  status?: 'loading' | 'failed'; onRetry?: () => void;
  onMonth: (month: MonthId) => void; onMode: (mode: HomeMode) => void;
  onWrite: () => void; onSettings: () => void; onDay: (day: string) => void;
  onMonthEntries: () => void; onAllEntries: () => void; onArt: () => void;
  onIdea?: () => void;
  /** The brief, dismissible hint is a first-run sandbox preview, never a repeated overlay. */
  firstVisitHint?: boolean; onDismissFirstVisitHint?: () => void;
  saveFeedback?: HomeSaveFeedback | null; onSavePlaybackState?: (phase: 'preparing' | 'replaying' | 'settled') => void;
};

export function HomeShell(p: HomeProps) {
  const current = p.month === monthOf(p.today);
  // A month opens on its first day in Korea, even if the user's diary day is still in the month before.
  const future = p.month > monthOf(p.window.latest);
  const days = p.recordedDays, artworkDays = new Set(p.artwork.map(e => e.entryDate)).size;
  const monthIndex = p.months.indexOf(p.month);
  const writeLabel = p.firstVisitHint ? '첫 칭찬 남기기' : p.selectedDay ? `${shortDay(p.selectedDay)}의 칭찬 남기기`
    : !current ? COPY.home.newEntry : days.has(p.today) ? '칭찬 하나 더 남기기' : '칭찬 하나 남기기';
  const move = (delta: number) => {
    const next = p.months[monthIndex + delta];
    if (next) p.onMonth(next);
  };
  return <section className="home-integrated">
    <header className="home-toolbar">
      {p.mode === 'art' ? <CompactSelect label="작품 월 선택" value={p.month} options={p.months.map(month=>({value:month,label:formatMonth(month)}))} onChange={p.onMonth}/> : <span className="home-toolbar-spacer" aria-hidden="true"/>}
      <div className="home-toolbar-actions">
        <IconButton icon="plus" label="칭찬 남기기" onClick={p.onWrite}/>
        <IconButton icon={p.mode === 'art' ? 'calendar' : 'image'} label={p.mode === 'art' ? '달력으로 보기' : '작품으로 보기'} aria-pressed={p.mode === 'calendar'} onClick={() => p.onMode(p.mode === 'art' ? 'calendar' : 'art')}/>
        <IconButton icon="settings" label="설정" onClick={p.onSettings}/>
      </div>
    </header>
    {p.mode === 'calendar' && <div className="home-calendar-navigation">
      <IconButton icon="chevron-left" label="이전 달" disabled={monthIndex <= 0} onClick={() => move(-1)}/>
      <CompactSelect label="달력 월 선택" value={p.month} options={p.months.map(month=>({value:month,label:formatMonth(month)}))} onChange={p.onMonth}/>
      <IconButton icon="chevron-right" label="다음 달" disabled={monthIndex >= p.months.length - 1} onClick={() => move(1)}/>
    </div>}
    {future ? <div className="home-locked">
      <Icon name="lock" size="navigation"/>
      <h1 className="section-title">{p.theme ? '아직 열리지 않은 작품이에요' : '아직 정해지지 않은 작품이에요'}</h1>
      <p className="description">{p.theme ? '이달이 찾아오면 작품을 만나볼 수 있어요.' : '이달의 그래픽은 아직 준비 중이에요.'}</p>
      {!p.theme && p.onIdea && <TextAction onClick={p.onIdea}>이런 그래픽은 어때요? 의견 남기기</TextAction>}
    </div> : p.status ? <div className="home-loading" role={p.status === 'failed' ? 'alert' : 'status'}>
      {p.saveFeedback && <div className="home-save-feedback home-save-feedback--pending">
        <p className="home-save-feedback__message">{p.saveFeedback.message}</p>
        {p.saveFeedback.closed && <p className="home-save-feedback__detail">{COPY.write.notInArtwork}</p>}
      </div>}
      <p className="description">{p.status === 'failed' ? COPY.loading.failed : COPY.loading.busy}</p>
      {p.status === 'failed' && <TextAction onClick={() => p.onRetry?.()}>{COPY.loading.retry}</TextAction>}
    </div> : p.mode === 'art' ? <>
      {p.theme && <h1 className="home-artwork-title">{p.theme.title}</h1>}
      <div className="home-artwork-stage">
        {p.theme ? <button className="illustration-stage__view" type="button" onClick={p.onArt} aria-label="월간 작품 보기">
          <ArtworkSlot theme={p.theme} writtenDays={artworkDays} letterCount={p.artwork.length} entries={p.artwork} reducedMotion={p.reducedMotion} letterSource={p.artwork.map(e => e.body).join(' ')}
            variant={p.saveFeedback?.playback ? 'saved' : 'home'} playback={p.saveFeedback?.playback} onPlaybackState={p.onSavePlaybackState}/>
        </button> : <ArtworkSlot writtenDays={artworkDays} letterCount={p.artwork.length} entries={p.artwork}/>}
      </div>
      <div className="home-save-feedback" data-active={Boolean(p.saveFeedback)} data-faded={Boolean(p.saveFeedback?.faded)}>
        {p.saveFeedback && <p className="home-save-feedback__message" role="status">{p.saveFeedback.message}</p>}
        {p.saveFeedback?.closed && <p className="home-save-feedback__detail">{COPY.write.notInArtwork}</p>}
      </div>
      <p className="home-artwork-count">{artworkDays}일의 칭찬</p>
      {current && days.size === 0 && !p.firstVisitHint && <p className="home-empty-copy">오늘의 나에게 칭찬 하나 남겨볼까요?</p>}
      {current && p.firstVisitHint && <aside className="home-first-hint" aria-label="첫 칭찬 안내">
        <div className="home-first-hint__copy">
          <p className="home-first-hint__title">오늘의 작은 칭찬부터 시작해요.</p>
          <p>아래 버튼을 눌러 칭찬을 남겨보세요. 남긴 글자들이 모여 이달의 작품을 만들어요.</p>
        </div>
        <button type="button" className="home-first-hint__close" onClick={p.onDismissFirstVisitHint} aria-label="첫 칭찬 안내 닫기">닫기</button>
      </aside>}
    </> : <div className="home-calendar-area">
      <CalendarGrid month={p.month} label={`${formatMonth(p.month)} 기록 달력`} today={p.today} selected={p.selectedDay} window={p.window}
        entryDays={days} onSelect={day => p.onSelectDay(day === p.selectedDay ? null : day)} onView={p.onDay}/>
    </div>}
    {!future && (p.mode === 'calendar' ? <>
      <Button className="ui-button--full" onClick={p.onWrite}>{writeLabel}</Button>
      {/* Below, so that selecting a date never moves the write button. */}
      {p.selectedDay && days.has(p.selectedDay) && <Button variant="secondary" className="ui-button--full" onClick={() => p.onDay(p.selectedDay!)}>이날의 칭찬 보기</Button>}
    </> : <Button className="ui-button--full" onClick={current ? p.onWrite : p.onMonthEntries}>{current ? writeLabel : COPY.collection.monthEntries}</Button>)}
    <div className="home-all-entries">
      {p.mode === 'calendar' && !future && !current && <TextAction onClick={p.onMonthEntries}>{COPY.collection.monthEntries}</TextAction>}
      <TextAction onClick={p.onAllEntries}>내가 남긴 칭찬 보기</TextAction>
    </div>
  </section>;
}
