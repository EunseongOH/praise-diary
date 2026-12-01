import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { COPY } from '../content/copy';
import { shiftMonth } from '../data/themes';
import type { MonthId } from '../data/types';
import { formatDay, formatMonth, isMonthClosed, isWritable, monthOf, shortDay, type EntryWindow } from '../lib/date';
import { Icon } from './icons';
import { ActionGroup, Button, IconButton, TextAction, useModal } from './ui';

/** Calendar layout uses calendar dates, not device timezone or diary-day boundary. */
export function calendarCells(month: MonthId): Array<string | null> {
  const first = new Date(`${month}-01T12:00:00Z`);
  const year = first.getUTCFullYear(), monthIndex = first.getUTCMonth();
  const length = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const offset = first.getUTCDay();
  return Array.from({length: Math.ceil((offset + length) / 7) * 7}, (_, i) => {
    const day = i - offset + 1;
    return day > 0 && day <= length ? `${month}-${String(day).padStart(2,'0')}` : null;
  });
}
const weekdays = ['일','월','화','수','목','금','토'];

/** Arrow keys move between the enabled buttons of a grid. */
const arrowKeys = (columns: number) => (event: KeyboardEvent<HTMLElement>) => {
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
  if (!step) return;
  event.preventDefault();
  const cells = [...event.currentTarget.querySelectorAll('button')];
  for (let i = cells.indexOf(document.activeElement as HTMLButtonElement) + step; cells[i]; i += step) {
    if (!cells[i]!.disabled) { cells[i]!.focus(); return; }
  }
};

/** Used on the home screen and in the writer, so "today", "selected" and "unavailable" look the same in both.
 * A date outside the window cannot be selected. If it already has a diary, pressing it opens that diary instead.
 */
export function CalendarGrid({ month, label, today, selected, window: range, entryDays, onSelect, onView }: {
  month: MonthId; label: string; today: string; selected?: string; window: EntryWindow;
  entryDays?: ReadonlySet<string>; onSelect: (day: string) => void; onView?: (day: string) => void;
}) {
  return <div className="home-calendar-grid" role="group" aria-label={label} onKeyDown={arrowKeys(7)}>
    {weekdays.map(d => <span className="home-weekday" key={d}>{d}</span>)}
    {calendarCells(month).map((day, i) => {
      if (!day) return <span key={`blank-${i}`} aria-hidden="true"/>;
      const writable = isWritable(day, range), hasEntry = Boolean(entryDays?.has(day));
      const status = !entryDays ? '' : !hasEntry ? ' 기록 없음' : writable ? ' 기록 있음' : ' 기록 보기';
      return <button type="button" key={day} data-date={day} className={`home-calendar-day ${hasEntry ? 'has-entry' : ''}`}
        disabled={!writable && !(hasEntry && onView)} aria-label={formatDay(day) + status}
        aria-current={day === today ? 'date' : undefined} aria-pressed={writable ? day === selected : undefined}
        onClick={() => writable ? onSelect(day) : onView?.(day)}>
        <span className="home-calendar-day__mark" aria-hidden="true">{Number(day.slice(-2))}</span>
      </button>;
    })}
  </div>;
}

export const windowText = ({ earliest }: EntryWindow) =>
  earliest === null ? COPY.write.dateUnknown : COPY.write.dateRange(formatDay(earliest));

type DatePickerProps = { date: string; today: string; window: EntryWindow; onChange: (date: string) => void };
/** The screen owns `open`, so that Toss's back button can close the calendar first. */
export function DatePicker({ open, onOpenChange, ...props }: DatePickerProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { date, today } = props;
  return <div className="ui-compact-select">
    <button type="button" className="ui-compact-select__trigger" aria-label={`일기를 남길 날짜: ${date === today ? '오늘, ' : ''}${formatDay(date)}`}
      aria-haspopup="dialog" aria-expanded={open} data-value={date} onClick={() => onOpenChange(true)}>
      <span className="ui-compact-select__label">{shortDay(date)}</span>
      <Icon name="chevron-down" size="inline"/>
    </button>
    {open && createPortal(<DateSheet {...props} onClose={() => onOpenChange(false)}/>, document.body)}
  </div>;
}

/** Nothing changes until the date is confirmed. */
function DateSheet({ date, today, window: range, onChange, onClose }: DatePickerProps & { onClose: () => void }) {
  const last = monthOf(range.latest);
  const first = range.earliest !== null && range.earliest < range.latest ? monthOf(range.earliest) : last;
  const within = (month: MonthId) => month < first ? first : month > last ? last : month;
  const [picked, setPicked] = useState(date);
  const [view, setView] = useState<{ month: MonthId; choosingMonth: boolean; focus?: string }>(
    () => ({ month: within(monthOf(date)), choosingMonth: false }));
  const { month, choosingMonth } = view, year = month.slice(0, 4);
  const panel = useRef<HTMLElement>(null), heading = useRef<HTMLButtonElement>(null);
  useModal(panel, onClose, ['[aria-pressed=true]', '[aria-current=date]:not(:disabled)']);
  // After moving, the focused button may be gone. Focus must not leave the calendar.
  useEffect(() => {
    const active = document.activeElement;
    const target = view.focus && panel.current?.querySelector<HTMLElement>(`[data-date="${view.focus}"]:not(:disabled)`);
    if (target) target.focus();
    else if (!active || !panel.current?.contains(active) || active.matches(':disabled')) heading.current?.focus();
  }, [view]);
  // An arrow exists only if there is a month (or year) in that direction.
  const arrow = (by: -1 | 1) => {
    const [at, end] = [month, by < 0 ? first : last].map(m => choosingMonth ? m.slice(0, 4) : m) as [string, string];
    return (by < 0 ? at > end : at < end) && <IconButton icon={by < 0 ? 'chevron-left' : 'chevron-right'}
      label={`${by < 0 ? '이전' : '다음'} ${choosingMonth ? '해' : '달'}`}
      onClick={() => setView({ month: within(shiftMonth(month, choosingMonth ? by * 12 : by)), choosingMonth })}/>;
  };
  const title = <span aria-live="polite">{choosingMonth ? `${year}년` : formatMonth(month)}</span>;
  return <div className="dialog-backdrop ui-date-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={panel} className="dialog ui-date-sheet" role="dialog" aria-modal="true" aria-label="일기를 남길 날짜 선택">
      <div className="ui-date-header">
        {arrow(-1)}
        {first === last ? <div className="ui-period-heading">{title}</div>
          : <button ref={heading} type="button" className="ui-period-heading" aria-expanded={choosingMonth} onClick={() => setView({ month, choosingMonth: !choosingMonth })}>
            {title}<Icon name="chevron-down" size="inline"/>
          </button>}
        {arrow(1)}
      </div>
      {choosingMonth ? <div className="ui-period-grid" role="group" aria-label="월 선택" onKeyDown={arrowKeys(3)}>
        {Array.from({ length: 12 }, (_, i) => {
          const value = `${year}-${String(i + 1).padStart(2, '0')}` as MonthId;
          return <button key={value} type="button" className="ui-period-cell" aria-label={formatMonth(value)} aria-pressed={value === month}
            disabled={value < first || value > last} onClick={() => setView({ month: value, choosingMonth: false })}>{i + 1}월</button>;
        })}
      </div> : <CalendarGrid month={month} label={`${formatMonth(month)} 날짜 선택`} today={today} selected={picked} window={range} onSelect={setPicked}/>}
      <div className="ui-date-note" aria-live="polite">
        {!choosingMonth && isMonthClosed(`${month}-01`, today) && <p className="small-caption">{COPY.write.pastMonth}</p>}
      </div>
      <ActionGroup>
        <TextAction onClick={() => setView({ month: within(monthOf(today)), choosingMonth: false, focus: today })}>오늘로 이동</TextAction>
        <TextAction onClick={onClose}>닫기</TextAction>
        <Button size="compact" disabled={!isWritable(picked, range)} onClick={() => { onChange(picked); onClose(); }}>{shortDay(picked)}로 변경</Button>
      </ActionGroup>
    </section>
  </div>;
}
