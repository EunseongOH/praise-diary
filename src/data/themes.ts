import type { ArtworkChoices, MonthId, MonthTheme } from './types';

// 목표는 서로 다른 기록일 수다. 2026-12도 정규와 같은 15일(2026-12-13 사용자 확정). null은 숫자 미정.
export const MONTH_THEMES: MonthTheme[] = [
  { month: '2026-12', title: '12월의 눈꽃', kind: 'snowflake', artworkKey: '2026-12/snowflake-v1', targetDays: 15 },
  // The sheep artwork is PLANNED; the key is reserved, not an assertion that a real renderer exists.
  { month: '2027-01', title: '붉은 양과 해', kind: 'sheep', artworkKey: '2027-01/sheep-v1', targetDays: 15 },
  // Two artworks in one month: each person chooses one, once, and keeps it (user decision 2026-12-25).
  { month: '2027-02', title: '물망초', kind: 'forget-me-not', artworkKey: '2027-02/forget-me-not-v1', targetDays: 15 },
  { month: '2027-02', title: '달토끼', kind: 'moon-rabbit', artworkKey: '2027-02/moon-rabbit-v1', targetDays: 15 },
];

export const UPCOMING_MONTHS: MonthId[] = ['2027-03'];

/** Every artwork planned for a month, in the order they are offered. */
export const themesFor = (month: string): MonthTheme[] => MONTH_THEMES.filter(theme => theme.month === month);

/** The month's artwork for this person. A month with several artworks has none until one is chosen. */
export function themeFor(month: string, choices: ArtworkChoices = {}): MonthTheme | undefined {
  const themes = themesFor(month);
  return themes.length > 1 ? themes.find(theme => theme.artworkKey === choices[month as MonthId]) : themes[0];
}

/** Keeps only real choices: a known artwork of a month that offers several. Stored or server data is never trusted as is. */
export function validChoices(value: unknown): ArtworkChoices {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(Object.entries(value).filter(([month, key]) => {
    const themes = themesFor(month); return themes.length > 1 && themes.some(theme => theme.artworkKey === key);
  }));
}

/** Review policy: current month, past descending, then upcoming ascending. */
export function collectionMonths(months: MonthId[],current:MonthId):MonthId[] {
 const unique=[...new Set(months)];
 return [current,...unique.filter(m=>m<current).sort().reverse(),...unique.filter(m=>m>current).sort()];
}

export type CollectionLayout = 'A' | 'B';
export function shiftMonth(month:MonthId,offset:number):MonthId {
 const [year=0,m=1]=month.split('-').map(Number);
 const date=new Date(Date.UTC(year,m-1+offset,1));
 return date.toISOString().slice(0,7) as MonthId;
}
/** V02 review variants. Calendar selection catalog is independent. */
export function collectionGroups(months:MonthId[],current:MonthId,recorded:ReadonlySet<MonthId>,layout:CollectionLayout){
 const past=collectionMonths(months,current).filter(m=>m<=current);
 const archived=layout==='A'?past.filter(m=>m===current||recorded.has(m)):past;
 const next=Array.from({length:layout==='A'?1:2},(_,i)=>shiftMonth(current,i+1));
 const upcoming=layout==='B'?[...new Set([...next,...months.filter(m=>m>current)])].sort():next;
 return {archived,upcoming};
}
