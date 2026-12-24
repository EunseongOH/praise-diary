/**
 * Review builds only (VITE_JOURNEY_REVIEW=1, never with a backend): `?journey=<name>` opens the real app with one
 * isolated, FAKE scenario. Each scenario has its own sessionStorage keys (diaries, drafts and first-visit markers), so
 * scenarios never see each other or the reviewer's own test diaries, and nothing is sent to a server.
 * The first-visit choice still runs through the app's own readDeviceVisitScenario(): a scenario only pre-sets the markers
 * a real device would have. Release builds compile JOURNEY to null and drop this module's data.
 */
import type { DiaryEntry, DiaryReflection, PrototypeState } from './types';
import { currentPreviewTime, monthOf, setPreviewClock, todayAndYesterday } from '../lib/date';
import { JANUARY_LAB_ENTRIES } from '../dev/januaryLab/fixtures';
import { FEBRUARY_REVIEW_ENTRIES } from '../dev/februaryEntries';

export const JOURNEYS = {
  new: { label: '신규 사용자', entries: 0, seen: 'none' },
  'empty-return': { label: '기록 없는 재방문', entries: 0, seen: 'month' },
  return: { label: '재방문 사용자', entries: 6, seen: 'month' },
  one: { label: '기록 1개', entries: 1, seen: 'month' },
  ten: { label: '기록 10개 · 꺼내보기 해제', entries: 10, seen: 'month' },
  sixty: { label: '기록 64개 · 쪽지 15개', entries: 64, seen: 'month' },
  'no-gpu': { label: '그래픽 미지원 (SVG)', entries: 10, seen: 'month' },
  reduce: { label: '움직임 줄이기', entries: 10, seen: 'none' },
  'new-month': { label: '새로운 달 첫 진입', entries: 6, seen: 'first' },
  january: { label: '1월 붉은 양과 해', entries: 0, seen: 'month' },
  february: { label: '2월 작품 고르기', entries: 0, seen: 'month' },
} as const;
export type Journey = keyof typeof JOURNEYS;

const isJourney = (value: string | null): value is Journey => value !== null && Object.hasOwn(JOURNEYS, value);
const requested = () => typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('journey');
/** The .ait for phones opens without an address of its own: which scenario it starts in is set when it is built. */
const FALLBACK: string | null = import.meta.env.VITE_JOURNEY_DEFAULT ?? null;
export const JOURNEY: Journey | null = import.meta.env.VITE_JOURNEY_REVIEW === '1' && import.meta.env.VITE_BACKEND !== 'firebase'
  ? ((value: string | null) => isJourney(value) ? value : isJourney(FALLBACK) ? FALLBACK : 'new')(requested()) : null;
export const JOURNEY_NO_GPU = JOURNEY === 'no-gpu';
/**
 * `?journey=january&days=N` (0–30): the clock is January 2027, N dates of the lab's fictional January diaries are written
 * (1st … Nth) and the next save is day N + 1. days=0 is the 1st with only December written: the new-month introduction.
 */
export const JANUARY_DAYS = JOURNEY === 'january' ? Math.min(30, Math.max(0, Math.floor(Number(new URLSearchParams(location.search).get('days')) || 0))) : 0;
if (JOURNEY === 'january') setPreviewClock(new Date(JANUARY_DAYS ? `2027-01-${String(JANUARY_DAYS + 1).padStart(2, '0')}T10:00:00+09:00` : '2027-01-01T09:00:00+09:00'));

/**
 * `?journey=february&days=N` (0–27) `&art=forget-me-not|moon-rabbit`: the clock is February 2027, N dates are written and the next
 * save is day N + 1. Without `art` nothing is chosen yet; days=0 is the 1st: the choice opens by itself.
 */
export const FEBRUARY_DAYS = JOURNEY === 'february' ? Math.min(27, Math.max(0, Math.floor(Number(new URLSearchParams(location.search).get('days')) || 0))) : 0;
if (JOURNEY === 'february') setPreviewClock(new Date(`2027-02-${String(FEBRUARY_DAYS + 1).padStart(2, '0')}T10:00:00+09:00`));
const februaryChoice = () => { const art = new URLSearchParams(location.search).get('art'); return art === 'forget-me-not' || art === 'moon-rabbit' ? { '2027-02': `2027-02/${art}-v1` } as const : {}; };

const prefix = `praise-diary:journey:${JOURNEY}:`;
export const journeyStorageKey = prefix + 'state:v1';
/** Drafts live in localStorage (createDeviceStorage), so their scope is per scenario AND per tab. */
export const journeyDraftScope = () => {
  let tab = sessionStorage.getItem(prefix + 'tab');
  if (!tab) { tab = Math.random().toString(36).slice(2, 10); sessionStorage.setItem(prefix + 'tab', tab); }
  return `journey-${JOURNEY}-${tab}`;
};
/** Same interface as App's localStorage visit store, per tab and per scenario. */
export const journeyVisitStore = {
  getItem: (key: string) => sessionStorage.getItem(prefix + key),
  setItem: (key: string, value: string) => sessionStorage.setItem(prefix + key, value),
};

const SENTENCES: Array<[string, string]> = [
  ['먼저 시작했어', '조금 망설였지만 스스로 일을 시작했다. 작게 시작한 것도 잘한 일이다.'],
  ['포기하지 않았어', '생각보다 시간이 걸렸지만 중간에 포기하지 않았다.'],
  ['나를 돌본 하루', '충분히 쉬면서 마음이 어떤지 들여다봤다.'],
  ['먼저 건넨 안부', '친구에게 먼저 안부를 물었다. 작은 다정함이 반가웠다.'],
  ['한 번 더', '어려운 부분을 그냥 넘기지 않고 다시 시도했다.'],
  ['내 속도', '남들과 비교하지 않고 오늘 할 수 있는 만큼 했다.'],
  ['미뤄둔 일', '계속 미뤄뒀던 일을 끝내고 나니 후련했다.'],
  ['따뜻한 차', '추운 날 따뜻한 차를 끓여 천천히 마셨다.'],
];

/** n fake diaries ending today. Dates stay inside this month and never before the 1st. */
export function journeyEntries(n: number, today: string): DiaryEntry[] {
  const day = Number(today.slice(8, 10)), span = Math.min(day, n <= 10 ? 7 : 28);
  return Array.from({ length: n }, (_, i) => {
    const entryDate = today.slice(0, 8) + String(day - (i % span)).padStart(2, '0');
    const [title, body] = SENTENCES[i % SENTENCES.length]!;
    return { id: `journey-${i + 1}`, entryDate, createdAt: `${entryDate}T${String(9 + (i % 12)).padStart(2, '0')}:00:00.000+09:00`,
      title: `${title} ${i + 1}`, body };
  });
}

function journeyReflections(entries: DiaryEntry[]): DiaryReflection[] {
  return entries.slice(0, 2).map((entry, i) => ({ id: `journey-note-${i + 1}`, entryId: entry.id,
    body: i ? '다시 읽으니 그날의 내가 대견하다.' : '오늘 다시 보니 마음이 따뜻해졌다.',
    reflectionDate: entry.entryDate, createdAt: `${entry.entryDate}T23:00:00.000+09:00`, updatedAt: `${entry.entryDate}T23:00:00.000+09:00` }));
}

/** The scenario's starting state; after that, the tab keeps whatever the reviewer does in its own key. */
export function journeyState(base: PrototypeState, today: string): PrototypeState {
  const spec = JOURNEYS[JOURNEY ?? 'new'];
  const entries = JOURNEY === 'january' ? [...journeyEntries(6, '2026-12-24'), ...JANUARY_LAB_ENTRIES.slice(0, JANUARY_DAYS)]
    : JOURNEY === 'february' ? [...JANUARY_LAB_ENTRIES.slice(0, 6), ...FEBRUARY_REVIEW_ENTRIES.slice(0, FEBRUARY_DAYS)] : journeyEntries(spec.entries, today);
  return { ...base, entries, reflections: journeyReflections(entries), reducedMotion: JOURNEY === 'reduce', ...(JOURNEY === 'february' ? { artworkChoices: februaryChoice() } : {}) };
}

/** Before the app reads anything: `&reset=1` starts the scenario again; a first open pre-sets the visit markers. */
if (JOURNEY) {
  try {
    if (new URLSearchParams(location.search).get('reset') === '1') {
      const scope = journeyDraftScope();
      Object.keys(localStorage).filter(key => key.includes(scope)).forEach(key => localStorage.removeItem(key));
      Object.keys(sessionStorage).filter(key => key.startsWith(prefix)).forEach(key => sessionStorage.removeItem(key));
      const url = new URL(location.href); url.searchParams.delete('reset'); history.replaceState(null, '', url);
    }
    if (!sessionStorage.getItem(prefix + 'seeded')) {
      sessionStorage.setItem(prefix + 'seeded', '1');
      const seen = JOURNEYS[JOURNEY].seen;
      // The marker names are owned by entryVisit.ts; see markDeviceEntrySeen.
      if (seen !== 'none') journeyVisitStore.setItem('dajeongrok:sandbox-visit:v1:first', '1');
      if (seen === 'month') {
        const month = monthOf(todayAndYesterday(currentPreviewTime(), 0).today);
        // January on its 1st: December was seen, January not yet (the new-month introduction)
        if (JOURNEY === 'january') journeyVisitStore.setItem('dajeongrok:sandbox-visit:v1:month:2026-12', '1');
        if (JOURNEY === 'february') journeyVisitStore.setItem('dajeongrok:sandbox-visit:v1:month:2027-01', '1');
        if ((JOURNEY !== 'january' || JANUARY_DAYS > 0) && (JOURNEY !== 'february' || FEBRUARY_DAYS > 0)) journeyVisitStore.setItem('dajeongrok:sandbox-visit:v1:month:' + month, '1');
      }
      if (seen !== 'none') journeyVisitStore.setItem('dajeongrok:sandbox-visit:v1:home-hint', '1');
    }
  } catch { /* storage blocked: the scenario still opens, as a first visit */ }
}
