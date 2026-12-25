import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { closeView, graniteEvent, User } from '@apps-in-toss/web-framework';
import { DraftSyncError, type ArchiveSearchRequest, type CommitReceipt, type EntryIndex, type ReflectionRecord, type WithdrawReason } from '../data/access/contract';
import type { DiaryBackend, LoadedEntries } from '../data/backend';
import { draftExpiresAt, formatDraftExpiry, sameContent, type LocalDraftV2 } from '../data/draftRecovery';
import { createDrafts, type DraftSession, type FoundDraft } from '../data/draftSync';
import { createDeviceStorage } from '../data/draftStorage';
import { windowText } from '../components/Calendar';
import { AppBar, BottomNavigation, Button, Dialog, EmptyState, SegmentedChoice, Stack, TextAction, TextInput, Toast } from '../components/ui';
import type { MainTab } from '../components/ui';
import { DiaryList, type DiaryListVariant } from '../components/content';
import { DiaryContent } from '../components/DiaryContent';
import { JarArtwork } from '../components/JarArtwork';
import { stackCount } from '../graphics/rediscover-motion.mjs';
import { ArtworkSlot, artworkActive } from '../graphics/ArtworkSlot';
import { activeArtworkFor, choosableThemes, clearArtworkCaches } from '../graphics/artworkRegistry';
import { SandboxSnowflakeQA } from './SandboxSnowflakeQA';
import { HomeShell, type HomeMode, type HomeSaveFeedback } from './HomeShell';
import { EntryExperience, markEntrySeen, reviewEntryMonth, reviewEntryScenario, type EntryScenario } from './EntryExperience';
import { dropBootSplash } from '../lib/bootSplash';
import { accountVisitScenario, hasSeenHomeHint, markDeviceEntrySeen, markHomeHintSeen, readDeviceVisitScenario } from '../data/entryVisit';
import { ArchiveScreen, createSearchCache, forgetSearches, type ArchiveSnapshot } from './ArchiveScreen';
import { searchEntries } from '../data/archive.mjs';
import { WriterLayout } from './WriterLayout';
import { SettingsScreen, BoundarySettingsScreen, RecordsSettingsScreen } from './SettingsScreen';
import { ReminderSettingsScreen } from './ReminderSettingsScreen';
import { ReminderOfferDialog } from './ReminderOfferDialog';
import { requestDiaryReminderAgreement } from '../notifications/tossAgreement';
import { reminderTimeText } from '../notifications/reminder-time.mjs';
import type { ReminderState } from '../data/access/reminderGateway';
import type { LaunchIntent } from '../navigation/launch-intent.mjs';
import { SupportScreen } from './SupportScreen';
import { LegalDraftScreen } from './LegalDraftScreen';
import { TrashScreen } from './TrashScreen';
import { WithdrawScreen } from './WithdrawScreen';
import { CollectionScreen, MonthlyGraphicDetail, LockedMonthDetail, GraphicIdeaForm } from './CollectionScreen';
import { ArtworkChoiceScreen, ChooseBeforeSave } from './ArtworkChoice';
import { CHOICE, COPY, artworkPreparing, deleteImpact, savedMessage } from '../content/copy';
import { selectSavedCopy } from '../content/savedCopy';
import { SNOWFLAKE_REVIEW } from '../graphics/snowflake/flags';
import { findPrompt, pickPrompts, type Prompt, type PromptDay } from '../data/prompts';
import { JOURNEY, JOURNEYS, journeyDraftScope, journeyVisitStore } from '../data/journeyReview';
import { FULL_FLOW_DEMO, initialState, loadState, saveState, writtenDays, artworkEntries, artworkFields, monthEntries, chooseDifferentEntry, reflectionsFor, upsertReflection, removeReflection, removeDiary, reflectionCounts } from '../data/store';
import { MONTH_THEMES, UPCOMING_MONTHS, shiftMonth, themeFor, themesFor } from '../data/themes';
import type { DiaryEntry, MonthId, MonthTheme, PrototypeState } from '../data/types';
import { makeId } from '../lib/id';
import { currentWriteCountBand, reminderChoice, shortDurationBucket, track } from '../analytics/events';
import { SERVICE_START, currentPreviewTime, defaultEntryDate, formatDay, formatMonth, isMonthClosed, isWritable, koreanClock, monthOf, relativeDay, serviceDate, shortDay, todayAndYesterday, type EntryWindow } from '../lib/date';

type Screen = 'home' | 'rediscover' | 'memory' | 'collection' | 'month' | 'graphic' | 'list' | 'detail' | 'write' | 'choose' | 'saved' | 'settings' | 'boundary' | 'reminder' | 'locked-month' | 'idea' | 'records' | 'trash' | 'withdraw' | 'support' | 'legal';
/** On the saved screen, no `mode` means the diary's month had already closed: its artwork did not change and is not drawn. */
type Page = { screen: Screen; month?: MonthId; entryId?: string; editId?: string; mode?: 'growth' | 'addition' | 'complete'; previousWrittenDays?: number; day?: string; from?: Screen; savedText?: string; legal?: 'terms' | 'privacy'; fromNotice?: boolean };
const mainScreens: Screen[] = ['home','rediscover','collection'];
// UI review only: no permission SDK call and no persistence/dispatch while previewing.
const REMINDER_UI_PREVIEW = import.meta.env.VITE_REMINDER_UI_PREVIEW === '1' && import.meta.env.VITE_LIVE_TEST !== '1';
// Sandbox first-run markers are device-local and never used as authentication or proof of consent.
/** review builds only: the January options panel (src/dev), never part of a release bundle */
const ReviewPanel = JOURNEY === 'january' ? lazy(() => import('../dev/JanuaryReviewPanel'))
  : JOURNEY === 'february' ? lazy(() => import('../dev/FebruaryReviewPanel')) : null;
const visitStore = JOURNEY ? journeyVisitStore : {
  getItem: (key: string) => window.localStorage.getItem(key),
  setItem: (key: string, value: string) => window.localStorage.setItem(key, value),
};

const revisionOf = (entry: DiaryEntry) => entry.revision ?? 1;
const contentOf = (entry: DiaryEntry) => ({ entryDate: entry.entryDate, title: entry.title ?? '', body: entry.body, referencePrompt: entry.referencePrompt });
/** stale: the saved diary changed after this edit draft was started, so it must not be continued over it. */
type DraftToRestore = FoundDraft & { edit?: DiaryEntry; stale: boolean };
/** Diaries on the real server are read per screen. A key names what was read: month:2026-12, day:2026-12-10, days:2026-12
 * (the calendar, no text), page (all diaries, newest first, a page at a time), all. */
type LoadState = 'loading' | 'failed' | 'done';
const ARCHIVE_SERVER_PAGE = 30;
const newestFirst = (a: DiaryEntry, b: DiaryEntry) => b.entryDate.localeCompare(a.entryDate) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
const LEGAL_LINKS = [
  { id: 'terms', label: COPY.notice.terms },
  { id: 'privacy', label: COPY.notice.privacy },
] as const;
/** Both entry points (first-save notice and settings) use the same in-app document screen.
 * Published HTTPS policy URLs are still provided for external distribution, not in-app navigation. */
function LegalLinks({ onLegal }: { onLegal: (kind: 'terms' | 'privacy') => void }) {
  return <nav className="legal-links" aria-label="약관 및 개인정보 안내">{LEGAL_LINKS.map(link =>
    <button key={link.id} type="button" onClick={() => onLegal(link.id)}>{link.label}</button>
  )}</nav>;
}
function restoreCopy({ draft, edit, stale }: DraftToRestore) {
  const copy = stale ? COPY.draft.stale : edit ? COPY.draft.edit : COPY.draft.new;
  return { ...copy, description: copy.description(formatDraftExpiry(draftExpiresAt(draft))) };
}

/** With a backend, diaries stay in memory only and a save succeeds only after the server confirms it.
 * Without one, this is the sessionStorage demo, and drafts stay on this device.
 */
export default function App({ backend, initialIntent = null }: { backend?: DiaryBackend; initialIntent?: LaunchIntent }) {
  const [state, setState] = useState<PrototypeState>(() => backend
    ? { ...initialState(), entries: backend.entries, reflections: [],
      boundaryHour: backend.preferences.boundaryHour, reducedMotion: backend.preferences.reducedMotion,
      // Ten diaries saved before the unlock was recorded: recorded now (below). It is permanent.
      letterDrawUnlockedAt: backend.preferences.rediscoverUnlockedAt ?? (backend.entryTotal >= 10 ? new Date(backend.now()).toISOString() : null),
      postGoalCopyCounter: backend.preferences.postGoalCopyCounter, artworkChoices: backend.artworkChoices }
    : loadState());
  // A month may offer several artworks (February 2027). Which one is this person's is part of the state; the ref lets a save
  // that has just chosen one continue with it.
  const choicesRef = useRef(state.artworkChoices ?? {});
  const themeOf = (month: string) => themeFor(month, choicesRef.current);
  /** The artworks this month still waits to be chosen from (empty: nothing to choose). */
  const openChoice = (month: string): MonthTheme[] => themeOf(month) ? [] : choosableThemes(month);
  const [choosingToSave, setChoosingToSave] = useState(false);
  // ---- Real server: what has been read so far. The demo keeps every diary in memory, so everything is loaded there. ----
  const [entryTotal, setEntryTotal] = useState(() => backend?.entryTotal ?? 0);
  const total = backend ? entryTotal : state.entries.length;
  const [counts, setCounts] = useState(() => new Map(backend?.counts));
  const [loads, setLoads] = useState<Record<string, LoadState>>(() => backend ? { [`month:${backend.startMonth}`]: 'done' } : {});
  const [calendarDays, setCalendarDays] = useState<Record<string, string[]>>({});
  const [archiveCursor, setArchiveCursor] = useState<{ cursor: string | null; floor: DiaryEntry | null; done: boolean }>({ cursor: null, floor: null, done: false });
  /** Raised by every change made here. An answer that was asked for before it may be out of date and is read again. */
  const changes = useRef(0);
  /** Every diary's date, count and artwork flag, never its text (collection tiles, drawing a diary). */
  const [indexItems, setIndexItems] = useState<EntryIndex[]>([]);
  const indexCache = useRef<{ at: number; list: Promise<EntryIndex[]> } | null>(null);
  /** Read once, and again only after a change made here. */
  const readIndex = () => {
    if (indexCache.current?.at !== changes.current) {
      const list = backend!.listIndex();
      indexCache.current = { at: changes.current, list };
      list.catch(() => { if (indexCache.current?.list === list) indexCache.current = null; });
    }
    return indexCache.current.list;
  };
  const inflight = useRef(new Set<string>());
  const loadsRef = useRef(loads);
  loadsRef.current = loads;
  const loaded = (key: string) => !backend || loads.all === 'done' || loads[key] === 'done'
    || (key.startsWith('day:') && loads[`month:${key.slice(4, 11)}`] === 'done');
  const forget = (prefix: string) => setLoads(current => Object.fromEntries(Object.entries(current).filter(([key]) => !key.startsWith(prefix))));
  /** Replaces what was read before for the same diaries (scope), and adds their reflection counts. */
  const merge = ({ entries, counts: found }: LoadedEntries, scope: (entry: DiaryEntry) => boolean) => {
    const ids = new Set(entries.map(entry => entry.id));
    setState(current => ({ ...current, entries: [...current.entries.filter(entry => !scope(entry) && !ids.has(entry.id)), ...entries] }));
    setCounts(current => new Map([...current, ...found]));
  };
  const scopeOf = (key: string) => (entry: DiaryEntry) => key === 'all' || entry.entryDate.startsWith(key.slice(key.indexOf(':') + 1));
  /** Reads one key once. Resolves with the diaries, or null if it failed or became out of date. */
  const fetchKey = async (key: string): Promise<DiaryEntry[] | null> => {
    if (!backend) return null;
    const started = changes.current;
    inflight.current.add(key);
    setLoads(current => ({ ...current, [key]: 'loading' }));
    try {
      if (key === 'index') {
        const index = await readIndex();
        if (started !== changes.current) return null;
        setIndexItems(index);
        setCounts(current => new Map([...current, ...index.map(item => [item.id, item.reflectionCount] as const)]));
        setLoads(current => ({ ...current, index: 'done' }));
        return [];
      }
      if (key.startsWith('days:')) {
        const index = await backend.loadDays(key.slice(5) as MonthId);
        if (started !== changes.current) return null;
        setCalendarDays(current => ({ ...current, [key]: [...new Set(index.map(item => item.entryDate))] }));
        setCounts(current => new Map([...current, ...index.map(item => [item.id, item.reflectionCount] as const)]));
        setLoads(current => ({ ...current, [key]: 'done' }));
        return [];
      }
      const value = key === 'all' ? await backend.loadAll()
        // The counts are already known when the whole index was read.
        : key.startsWith('month:') ? await backend.loadRange(key.slice(6) + '-01', key.slice(6) + '-31', loadsRef.current.index !== 'done')
        : await backend.loadRange(key.slice(4), key.slice(4));
      if (started !== changes.current) return null;
      merge(value, scopeOf(key));
      setLoads(current => ({ ...current, [key]: 'done' }));
      return value.entries;
    } catch {
      setLoads(current => ({ ...current, [key]: 'failed' }));
      return null;
    } finally {
      inflight.current.delete(key);
      // Out of date: forgotten, so the screen that needs it reads it again.
      if (started !== changes.current) setLoads(current => { const { [key]: _old, ...rest } = current; return rest; });
    }
  };
  const need = (key: string) => {
    if (backend && !loaded(key) && !inflight.current.has(key) && loadsRef.current[key] !== 'failed') void fetchKey(key);
  };
  /** After a change made here: the calendar's text-free days are read again when shown. */
  const changed = () => { changes.current++; forgetSearches(searchCache); setCalendarDays({}); forget('days:'); forget('index'); };
  /** Archive search results, in memory only. Every change made here empties it (see changed, saveReflection). */
  const searchCache = useRef(createSearchCache()).current;
  /** The server searches every diary and reflection (backend.searchArchive). The demo searches what is in memory. */
  const searchArchive = backend ? backend.searchArchive : async ({ query, withReflection, scopeMonth, cursor, limit }: ArchiveSearchRequest) => {
    const found = searchEntries(state.entries, state.reflections, { query, withReflection, scopeMonth }), start = Number(cursor ?? 0);
    return { items: found.slice(start, start + limit), nextCursor: start + limit < found.length ? String(start + limit) : null };
  };
  /** A diary opened from search may not have been read yet, or may be newer than what was read. */
  const openFromArchive = (entry: DiaryEntry, snapshot: ArchiveSnapshot, reflectionCount: number) => {
    archiveReturn.current = snapshot;
    if (backend) {
      setState(current => ({ ...current, entries: [...current.entries.filter(e => e.id !== entry.id), entry] }));
      setCounts(current => new Map(current).set(entry.id, reflectionCount));
    }
    navigate({ screen: 'detail', entryId: entry.id });
  };
  const loadArchivePage = async () => {
    if (!backend || archiveCursor.done || loads.all === 'done' || inflight.current.has('page')) return;
    const started = changes.current;
    inflight.current.add('page');
    setLoads(current => ({ ...current, page: 'loading' }));
    try {
      const page = await backend.loadArchivePage(archiveCursor.cursor, ARCHIVE_SERVER_PAGE, new Set(counts.keys()));
      if (started !== changes.current) { setLoads(current => { const { page: _old, ...rest } = current; return rest; }); return; }
      merge(page, () => false);
      setArchiveCursor({ cursor: page.nextCursor, floor: page.entries.at(-1) ?? null, done: page.nextCursor === null });
      setLoads(current => ({ ...current, page: 'done' }));
    } catch { setLoads(current => ({ ...current, page: 'failed' })); } finally { inflight.current.delete('page'); }
  };
  // With a backend, dates follow the server's clock: a wrong device clock must not quietly choose another valid date.
  const readClock = () => backend ? new Date(backend.now()) : currentPreviewTime();
  const [nowForPreview, setNowForPreview] = useState(readClock);
  // With a backend, first-run history belongs to the verified account (server). The AIT sandbox keeps a device marker.
  const sandboxEntryEnabled = !backend && (import.meta.env.VITE_AIT_REVIEW_BUILD === '1' || import.meta.env.VITE_ENTRY_ONBOARDING === '1');
  const entryEnabled = Boolean(backend) || sandboxEntryEnabled;
  const [entryScenario, setEntryScenario] = useState<EntryScenario | null>(() => {
    if (initialIntent?.screen === 'write') return null; // A requested editor is not first-run onboarding.
    const month = monthOf(todayAndYesterday(readClock(), state.boundaryHour).today);
    const hasEntries = total > 0;
    return reviewEntryScenario(window.location.search, hasEntries, month)
      ?? (backend ? accountVisitScenario(backend.visit, hasEntries)
        : sandboxEntryEnabled ? readDeviceVisitScenario(visitStore, month, hasEntries) : null);
  });
  // This first commit already holds the app's own splash (or home): the static brand screen can go without a gap.
  useLayoutEffect(dropBootSplash, []);
  const [homeHintVisible, setHomeHintVisible] = useState(() => entryEnabled && total === 0
    && !(backend ? backend.visit.homeHint : hasSeenHomeHint(visitStore)));

  useEffect(() => {
    if (import.meta.env.VITE_DEMO_DATE) return;
    const interval = window.setInterval(() => setNowForPreview(readClock()), 30_000);
    return () => window.clearInterval(interval);
  }, []);
  const [page, setPage] = useState<Page>({ screen: 'home' });
  const pageRef = useRef(page);
  pageRef.current = page;
  const [stack, setStack] = useState<Page[]>([]);
  const [homeMonth, setHomeMonth] = useState<MonthId | null>(null);
  const [homeMode, setHomeMode] = useState<HomeMode>('art');
  const dismissHomeHint = (action: 'write' | 'dismiss' = 'dismiss') => {
    // The flag may remain true on the calendar, where the hint is not actually visible.
    if (backend && homeHintVisible && page.screen==='home' && homeMode==='art' && !entryScenario && total===0)
      track('dj_home_hint_dismissed',{hint_action:action});
    // Best effort: if it is not saved, the hint may show once more. It never blocks writing.
    if (backend) void backend.visit.mark('home').catch(() => {}); else markHomeHintSeen(visitStore);
    setHomeHintVisible(false);
  };
  useEffect(() => {
    if (backend && !entryScenario && page.screen==='home' && homeMode==='art' && homeHintVisible && total===0)
      track('dj_home_hint_viewed',{},true);
  },[backend,entryScenario,page.screen,homeMode,homeHintVisible,total]);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [homeFeedback, setHomeFeedback] = useState<HomeSaveFeedback | null>(null);
  const [sandboxSnowflakeOpen, setSandboxSnowflakeOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [deleteAllStage, setDeleteAllStage] = useState<0 | 1 | 2 | 3>(0);
  const [noticeOpen, setNoticeOpen] = useState(false);
  useEffect(() => { if (backend && noticeOpen) track('dj_notice_viewed',{},true); },[backend,noticeOpen]);
  const [withdrawn, setWithdrawn] = useState(false);
  const [deletePhrase, setDeletePhrase] = useState('');
  const [drawnId, setDrawnId] = useState<string | null>(null);
  const [pendingDraw, setPendingDraw] = useState<{id:string;pick:number}|null>(null);
  const [monthIdea, setMonthIdea] = useState('');
  const [ideaRequestId, setIdeaRequestId] = useState(makeId);
  const [ideaSaving, setIdeaSaving] = useState(false);
  const [ideaError, setIdeaError] = useState(false);
  const [writerDate, setWriterDate] = useState('');
  const [dateOpen, setDateOpen] = useState(false);
  /** The calendar date chosen when a write button was last pressed. Without one, today when the writer opens.
   * "Start over" uses it. A restored draft always keeps its own date. */
  const requestedDate = useRef<string | undefined>(undefined);
  const collectionReturn=useRef<{month:MonthId;scroll:number}|null>(null);
  const [listVariant,setListVariant]=useState<DiaryListVariant|'F'>('F');
  const archiveReturn=useRef<ArchiveSnapshot|null>(null);
  // Design-review comparison panel: never in a real-server build (compiled out there), only local prototype reviews.
  const reviewMode=import.meta.env.VITE_BACKEND !== 'firebase' && Boolean((window as Window & {__DAJEONGROK_REVIEW__?:boolean}).__DAJEONGROK_REVIEW__);
  // Build-time flag: only true for .ait review bundles; ordinary web reviews are unchanged.
  const nativeNav = import.meta.env.VITE_AIT_NATIVE_NAV === '1';
  const aitReview = import.meta.env.VITE_AIT_REVIEW_BUILD === '1';
  const [drafts] = useState(() => createDrafts(backend
    ? { storage: { ...createDeviceStorage(nativeNav), scope: backend.scope, migrateV1: false }, sync: backend }
    : { storage: createDeviceStorage(nativeNav, JOURNEY ? journeyDraftScope() : FULL_FLOW_DEMO ? 'full-flow-preview' : 'browser-preview') }));
  const draftWriter = useRef<DraftSession | null>(null);
  const writerOrigin = useRef<'home'|'calendar'|'archive'|'rediscover'|'record'|'saved'|'notification'|'other'>('other');
  const savingRef = useRef(false);
  /** Client-session deduplication of the server-confirmed commit receipt; never sent as a log parameter. */
  const observedCommitMutations = useRef(new Set<string>());
  const [saving, setSaving] = useState(false);
  const [writeSaveError,setWriteSaveError] = useState<string|null>(null);
  const openingDraftRef = useRef(false);
  const writerLaunchRef = useRef(false);
  const consumedWriterLink = useRef(false);
  const [draftToRestore, setDraftToRestore] = useState<DraftToRestore | null>(null);
  const nativeBackRef = useRef<() => void>(() => {});
  const [writerTitle, setWriterTitle] = useState('');
  const [writerBody, setWriterBody] = useState('');
  const [writerTitleOpen, setWriterTitleOpen] = useState(false);
  const [writerPrompts, setWriterPrompts] = useState<Prompt[]>(() => pickPrompts());
  const [promptVisible, setPromptVisible] = useState(false);
  const [promptSelected, setPromptSelected] = useState<Prompt | null>(null);
  const [existingPrompt,setExistingPrompt]=useState<string|undefined>();
  // Fixed when the user picks a question or a date. If midnight reworded it, that would look like an edit and extend the draft.
  const [promptDay,setPromptDay]=useState<PromptDay>('today');
  const [leaveWriting, setLeaveWriting] = useState(false);
  const [draftSaved, setDraftSaved] = useState(false);
  const [artworkPhase, setArtworkPhase] = useState<'preparing'|'replaying'|'settled'>('settled');
  const [reminderValue,setReminderValue]=useState<ReminderState>({enabled:false,minuteOfDay:null,offered:false});
  const [reminderLoading,setReminderLoading]=useState(Boolean(backend?.reminder));
  const [reminderSaving,setReminderSaving]=useState(false);
  const reminderSavingRef=useRef(false);
  const [reminderError,setReminderError]=useState(false);
  const [reminderOfferEntryId,setReminderOfferEntryId]=useState<string|null>(null);
  const [reminderOfferVisible,setReminderOfferVisible]=useState(false);
  const reminderAvailable=Boolean(backend?.reminder)||REMINDER_UI_PREVIEW;
  useEffect(()=>{
    if(!backend?.reminder)return;
    let current=true;
    void backend.reminder.get().then(value=>{
      if(current){setReminderValue(value);setReminderLoading(false);setReminderError(false);}
    },()=>{
      if(current){setReminderLoading(false);setReminderError(true);}
    });
    return()=>{current=false;};
  },[backend?.reminder]);
  const [showArtworkWait, setShowArtworkWait] = useState(false);
  const [motionSaving, setMotionSaving] = useState(false);
  const motionSavingRef = useRef(false);
  const [motionError, setMotionError] = useState(false);
  const [boundarySaving, setBoundarySaving] = useState(false);
  const boundarySavingRef = useRef(false);
  const [boundaryError, setBoundaryError] = useState(false);

  // First real save only. Wait until the saved artwork reports settled plus 2.5s.
  // An unavailable server, a backgrounded page or a previous offer must NEVER create a fake opt-in.
  useEffect(()=>{
    if(!reminderOfferEntryId || !reminderAvailable || page.screen!=='home' ||
       homeFeedback?.eventId!==reminderOfferEntryId || artworkPhase!=='settled' ||
       reminderLoading || reminderError || reminderValue.offered || reminderValue.enabled)return;
    let active=true;
    const timer=window.setTimeout(()=>{
      if(backend?.reminder){
        void backend.reminder.markOffer().then(first=>{
          if(!active)return;
          setReminderValue(current=>({...current,offered:true}));
          setReminderOfferEntryId(null);
          if(first && pageRef.current.screen==='home')setReminderOfferVisible(true);
        },()=>{if(active)setReminderOfferEntryId(null);});
      }else if(REMINDER_UI_PREVIEW){
        setReminderValue(current=>({...current,offered:true}));
        setReminderOfferEntryId(null);
        setReminderOfferVisible(true);
      }
    },2500);
    return()=>{active=false;window.clearTimeout(timer);};
  },[reminderOfferEntryId,reminderAvailable,page.screen,homeFeedback?.eventId,
    artworkPhase,reminderLoading,reminderError,reminderValue.offered,reminderValue.enabled,backend?.reminder]);

  // Announce the new screen after a save; a removed submit button must not leave
  // screen-reader and keyboard users without a meaningful focus target.
  useEffect(() => {
    if (page.screen !== 'home' || !homeFeedback) return;
    const frame = window.requestAnimationFrame(() => {
      document.querySelector<HTMLElement>('.home-artwork-title')?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [page.screen, homeFeedback?.eventId]);

  // The save is already committed. Only its decorative growth message expires;
  // a closed month's "not in artwork" fact stays until the user leaves the home.
  useEffect(() => {
    if (!homeFeedback || homeFeedback.closed || page.screen !== 'home' || artworkPhase !== 'settled') return;
    const eventId = homeFeedback.eventId;
    const fade = window.setTimeout(() => setHomeFeedback(current =>
      current?.eventId === eventId ? { ...current, faded: true } : current), 3800);
    const clear = window.setTimeout(() => {
      setHomeFeedback(current => current?.eventId === eventId ? null : current);
      if (homeFeedback.unlock) setToast('이제 꺼내보기에서 예전의 칭찬을 만날 수 있어요.');
    }, 4200);
    return () => { window.clearTimeout(fade); window.clearTimeout(clear); };
  }, [homeFeedback?.eventId, homeFeedback?.closed, homeFeedback?.unlock, artworkPhase, page.screen]);
  useEffect(() => {
    if (page.screen !== 'home') setHomeFeedback(null);
  }, [page.screen]);

  useEffect(() => {
    if (page.screen !== 'saved' || artworkPhase !== 'preparing') { setShowArtworkWait(false); return; }
    const t = window.setTimeout(() => setShowArtworkWait(true), 420);
    return () => window.clearTimeout(t);
  }, [page.screen, page.entryId, artworkPhase]);

  const datesAt = (at: Date) => {
    const entryWindow: EntryWindow = { earliest: backend ? backend.earliestEntryDate : SERVICE_START, latest: koreanClock(at).date };
    return { entryWindow, today: defaultEntryDate(serviceDate(at, state.boundaryHour), entryWindow) };
  };
  const { entryWindow, today } = datesAt(nowForPreview);
  const todayMonth = monthOf(today), newestMonth = monthOf(entryWindow.latest);
  const selectedPromptText=promptSelected?.[promptDay] ?? existingPrompt;
  // The writer ignores unchanged content, so opening, viewing or restoring never extends the twelve hours.
  useEffect(() => {
    if (page.screen !== 'write') return;
    draftWriter.current?.update({ entryDate: writerDate, title: writerTitle, body: writerBody, referencePrompt: selectedPromptText });
  }, [page.screen, writerDate, writerTitle, writerBody, selectedPromptText]);
  useEffect(() => {
    const flushIfHidden = () => {
      if (document.visibilityState === 'hidden') void draftWriter.current?.flush().catch(() => {});
    };
    const flushOnPageHide = () => { void draftWriter.current?.flush().catch(() => {}); };
    document.addEventListener('visibilitychange', flushIfHidden);
    window.addEventListener('pagehide', flushOnPageHide);
    return () => {
      document.removeEventListener('visibilitychange', flushIfHidden);
      window.removeEventListener('pagehide', flushOnPageHide);
    };
  }, []);
  const viewMonth = homeMonth ?? todayMonth;
  // The month can also change by itself at midnight. A date that is not on screen is never used.
  const homeDay = homeMode === 'calendar' && selectedDay && monthOf(selectedDay) === viewMonth ? selectedDay : undefined;
  const isUnlocked = Boolean(state.letterDrawUnlockedAt);
  const currentEntry = page.entryId ? state.entries.find(e => e.id === page.entryId) : undefined;
  const currentMonth = page.month ?? todayMonth;
  const monthTheme = themeOf(currentMonth);
  const activeMainTab: MainTab = mainScreens.includes(page.screen) ? page.screen as MainTab : 'home';
  useEffect(() => {
    // The home React shell exists behind onboarding; it is not a visible home visit until onboarding ends.
    if (backend && !entryScenario && ['home','write','rediscover','collection','list','month','graphic','legal'].includes(page.screen))
      track('dj_screen_viewed',{screen:page.screen as 'home'|'write'|'rediscover'|'collection'|'list'|'month'|'graphic'|'legal'});
  },[backend,page.screen,entryScenario]);

  const persist = (value: PrototypeState) => {
    const next = { ...value, artworkChoices: choicesRef.current };
    if (!backend && !saveState(next)) { setToast('저장하지 못했어요. 다시 시도해 주세요.'); return false; }
    forgetSearches(searchCache);
    setState(next); return true;
  };
  /** Saved first, shown afterwards. A choice is never changed: if another device chose before, that one is used. */
  const chooseArtwork = async (month: MonthId, theme: MonthTheme): Promise<boolean> => {
    let key = theme.artworkKey!;
    if (backend) { try { key = await backend.chooseArtwork(month, key); } catch { return false; } }
    const kept = choosableThemes(month).find(item => item.artworkKey === key);
    if (!kept) return false;
    const next = { ...choicesRef.current, [month]: key };
    if (!backend && !saveState({ ...state, artworkChoices: next })) return false;
    choicesRef.current = next;
    setState(current => ({ ...current, artworkChoices: next }));
    if (kept !== theme) setToast(CHOICE.kept(kept.title));
    return true;
  };
  /** One server write at a time from the buttons below; a second tap is ignored instead of racing the first. */
  const busyRef = useRef(false);
  const serverWrite = async <T,>(work: () => Promise<T>): Promise<T | undefined> => {
    if (busyRef.current) return undefined;
    busyRef.current = true;
    try { return await work(); } finally { busyRef.current = false; }
  };
  // A rediscovery unlock found at start (ten diaries saved before it was recorded) is recorded once. It is permanent.
  useEffect(() => {
    if (backend && state.letterDrawUnlockedAt && !backend.preferences.rediscoverUnlockedAt) {
      void backend.savePreferences({ rediscoverUnlockedAt: state.letterDrawUnlockedAt }).catch(() => {});
    }
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 3300);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  useLayoutEffect(()=>{
    if(page.screen!=='collection'||!collectionReturn.current)return;
    const saved=collectionReturn.current;collectionReturn.current=null;
    const tile=document.querySelector<HTMLButtonElement>(`.collection-screen .month-tile[data-month="${saved.month}"]`)??document.querySelector<HTMLButtonElement>('.collection-screen .month-tile');
    tile?.focus({preventScroll:true});window.scrollTo(0,saved.scroll);
  },[page.screen]);
  const navigate = (next: Page) => {
    if (savingRef.current) return;
    if (page.screen === 'write' && (writerBody.trim() || writerTitle.trim()) && !draftSaved) {
      setLeaveWriting(true); return;
    }
    if(next.screen==='list')archiveReturn.current=null;
    setStack(previous => [...previous, page]);
    setPage(next);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  const back = () => {
    if (savingRef.current || (page.screen === 'boundary' && boundarySavingRef.current)) return;
    if (page.screen === 'write' && (writerBody.trim() || writerTitle.trim()) && !draftSaved) { setLeaveWriting(true); return; }
    // Returning from the first-save terms/privacy preview must reopen the notice,
    // not discard or re-create the writer's unsaved draft.
    if (page.screen === 'legal' && page.fromNotice) setNoticeOpen(true);
    setPage(stack.at(-1) ?? { screen: 'home' });
    setStack(previous => previous.slice(0, -1));
    window.scrollTo(0, 0);
  };
  const openLegalFromNotice = (kind: 'terms' | 'privacy') => {
    // Intentionally bypass navigate()'s leave-writing guard for this read-only
    // subpage. The draft session and controlled writer fields stay untouched.
    if (savingRef.current || !noticeOpen) return;
    setNoticeOpen(false);
    setStack(previous => [...previous, page]);
    setPage({ screen: 'legal', legal: kind, fromNotice: true });
    window.scrollTo(0, 0);
  };
  const toTab = (tab: MainTab) => {
    if (savingRef.current) return;
    setPendingDraw(null);
    collectionReturn.current=null;
    archiveReturn.current=null;
    if (page.screen === 'write' && writerBody.trim()) { setLeaveWriting(true); return; }
    setStack([]); setPage({ screen: tab }); window.scrollTo(0, 0);
  };
  // Use the official Toss native back button in .ait bundles; do not register
  // a handler on the standalone web review. Use a ref so the event subscription
  // is stable while page, dialogs and draft-protection state change.
  nativeBackRef.current = () => {
    if (sandboxSnowflakeOpen) { setSandboxSnowflakeOpen(false); return; }
    if (entryScenario) { setEntryScenario(null); return; }
    if (confirmDelete) { setConfirmDelete(null); return; }
    if (deleteAllStage !== 0) { setDeleteAllStage(0); return; }
    if (noticeOpen) { setNoticeOpen(false); return; }
    if (choosingToSave) { setChoosingToSave(false); return; }
    if (dateOpen) { setDateOpen(false); return; }
    if (leaveWriting) { setLeaveWriting(false); return; }
    if (draftToRestore) { setDraftToRestore(null); return; }
    if (page.screen !== 'home' && mainScreens.includes(page.screen)) { toTab('home'); return; }
    if (page.screen !== 'home') { back(); return; }
    try { void closeView(); } catch { /* Not inside Toss or unable to close. */ }
  };
  useEffect(() => {
    if (!nativeNav) return;
    try {
      const unsubscribe = graniteEvent.addEventListener('backEvent', {
        onEvent: () => nativeBackRef.current(),
      });
      return () => { if (typeof unsubscribe === 'function') unsubscribe(); };
    } catch {
      // Browser and unsupported environments retain the app's existing nav UI.
      return;
    }
  }, [nativeNav]);

  const openWriter = (edit?: DiaryEntry, restored?: LocalDraftV2) => {
    const source=pageRef.current.screen;
    const entryContext:typeof writerOrigin.current =
      source==='home'?(homeMode==='calendar'?'calendar':'home'):
      source==='list'?'archive':source==='rediscover'?'rediscover':
      source==='detail'||source==='memory'?'record':source==='saved'?'saved':'other';
    writerOrigin.current=writerLaunchRef.current?'notification':entryContext;
    writerLaunchRef.current=false;
    const now = readClock();
    setNowForPreview(now);
    const draft = restored ?? drafts.create(edit ? contentOf(edit) : { entryDate: requestedDate.current ?? datesAt(now).today, title: '', body: '' },
      edit && { id: edit.id, revision: revisionOf(edit) });
    draftWriter.current = drafts.open(draft);
    setWriterDate(draft.entryDate);
    setWriterTitle(draft.title);
    setWriterBody(draft.body);
    setWriterTitleOpen(Boolean(draft.title));
    setPromptVisible(false);
    const asked = findPrompt(draft.referencePrompt);
    setPromptSelected(asked?.prompt ?? null);
    setPromptDay(asked?.day ?? 'today');
    setExistingPrompt(asked ? undefined : draft.referencePrompt);
    setDateOpen(false);
    setWriterPrompts(pickPrompts());
    setDraftSaved(false);
    setWriteSaveError(null);
    navigate({ screen: 'write', editId: edit?.id });
    if (backend) track('dj_writer_opened',{mode:edit?'edit':'new',entry_context:entryContext});
  };
  /** Only a draft for this exact write or edit button. Rejects if the drafts cannot be checked safely. */
  const findDraft = async (edit?: DiaryEntry) => {
    const found = await drafts.find(edit);
    if (!found) return null;
    // Nothing changed, or the diary was already saved but its draft could not be removed.
    const finished = edit ? sameContent(found.draft, contentOf(edit))
      : state.entries.some(e => e.id === found.draft.draftId) || Boolean(backend && await backend.getEntry(found.draft.draftId).catch(() => null));
    if (!finished) return found;
    await drafts.discard(found.draft).catch(() => {});
    return null;
  };
  /** The newest saved version, or null if it was deleted. If the server cannot be reached, saving still checks it. */
  const latestEntry = async (entry: DiaryEntry) => {
    if (!backend) return entry;
    const latest = await backend.getEntry(entry.id).catch(() => entry);
    setState(current => ({ ...current, entries: latest
      ? current.entries.map(e => e.id === latest.id ? latest : e)
      : current.entries.filter(e => e.id !== entry.id) }));
    return latest;
  };
  /** One lookup at a time. Its result is ignored if the user has moved to another screen. */
  const lookUp = (work: () => Promise<() => void>) => {
    if (openingDraftRef.current || savingRef.current) return;
    openingDraftRef.current = true;
    const from = pageRef.current;
    void work().then(show => { if (pageRef.current === from) show(); }).finally(() => { openingDraftRef.current = false; });
  };
  const isStale = ({ draft }: FoundDraft, edit?: DiaryEntry) => edit !== undefined && draft.baseRevision !== revisionOf(edit);
  const openOrAsk = (target?: DiaryEntry) => {
    // Not awaited: the store runs one operation at a time, so the lookup below already follows this write.
    void draftWriter.current?.release().catch(() => {});
    lookUp(async () => {
      const edit = target && await latestEntry(target);
      if (edit === null) return () => { setToast(COPY.draft.entryMissing); back(); };
      // Storage is an auxiliary safety net, never a prerequisite for writing. A draft that could not be read is never overwritten.
      const found = await findDraft(edit).catch(() => null);
      return () => found ? setDraftToRestore({ ...found, edit, stale: isStale(found, edit) }) : openWriter(edit);
    });
  };
  const startWrite = (target?: DiaryEntry, date?: string, origin?: 'notification') => {
    if (draftToRestore) return;
    writerLaunchRef.current=origin==='notification';
    requestedDate.current = date; // set even if a lookup is still running, so the newest choice is used
    openOrAsk(target);
  };
  // The authenticated backend is ready before this runs. Reuse the ordinary draft lookup/restore UI:
  // no new draft session is created if the user already has one. React StrictMode remount cleanup
  // must not consume the link before the successful scheduled callback actually runs.
  useEffect(() => {
    if (initialIntent?.screen!=='write' || consumedWriterLink.current) return;
    const timer=window.setTimeout(() => {
      if(consumedWriterLink.current || pageRef.current.screen!=='home' ||
        openingDraftRef.current || savingRef.current) return;
      consumedWriterLink.current=true;
      startWrite(undefined,undefined,'notification');
    },0);
    return () => window.clearTimeout(timer);
  },[initialIntent?.screen]);

  const resumeDraft = () => {
    if (!draftToRestore) return;
    const { edit, stale } = draftToRestore;
    // Closed at once: while this lookup runs, the same draft must not also be discarded.
    setDraftToRestore(null);
    if (stale) return;
    // Check the account and expiry again now, not only when the popup opened.
    // Never reveal a previous Toss user's draft.
    lookUp(() => findDraft(edit).then(found => () => {
      if (found && isStale(found, edit)) { setDraftToRestore({ ...found, edit, stale: true }); return; }
      if (!found) setToast('작성하던 내용의 보관 시간이 지났어요.');
      else if (found.keptOther) setToast(COPY.draft.keptOther);
      openWriter(edit, found?.draft);
      if (backend && found) track('dj_draft_restored',{mode:edit?'edit':'new'});
    }, () => () => setToast('작성하던 내용을 확인할 수 없어요.')));
  };
  const startNewAfterDraft = () => {
    if (!draftToRestore) return;
    const { draft, edit, keptOther } = draftToRestore;
    setDraftToRestore(null);
    const discarded = drafts.discard(draft).catch(() => {});
    // The other device's version is offered next. Only the draft in this popup was discarded.
    if (keptOther) void discarded.then(() => openOrAsk(edit)); else openWriter(edit);
  };
  /** choice: 'ask' = a month waiting for its artwork asks first; 'settled' = chosen just now, or left for later. */
  const saveEntry = async (afterNotice = false, choice: 'ask' | 'settled' = 'ask') => {
    const writer = draftWriter.current;
    if (!writerBody.trim() || savingRef.current) return;
    setWriteSaveError(null);
    const now = readClock(), { entryWindow } = datesAt(now);
    if (!page.editId && !isWritable(writerDate, entryWindow)) { setToast(windowText(entryWindow)); return; }
    // A user tap, NOT the automatic retry after accepting first-save privacy/terms.
    if (backend && !afterNotice && choice === 'ask') track('dj_writer_save_attempted',{mode:page.editId?'edit':'new',first_record:!page.editId&&total===0?'yes':'no',entry_context:writerOrigin.current});
    // The privacy notice comes before the first save on the server. The text on screen stays as it is.
    if (backend?.notice.required && backend.notice.confirmed !== backend.notice.required) { setNoticeOpen(true); return; }
    // Only a diary that will be part of the artwork asks: not an edit, and not a month that has closed.
    const willClose = isMonthClosed(writerDate, serviceDate(now, state.boundaryHour)) || monthOf(writerDate) < (state.artworkClosedBefore ?? '');
    if (choice === 'ask' && !page.editId && !willClose && openChoice(monthOf(writerDate)).length) { setChoosingToSave(true); return; }
    let receipt: CommitReceipt | undefined;
    if (writer?.commit) {
      // Locked until the answer arrives: nothing typed or tapped now could be lost or cancel the save.
      savingRef.current = true; setSaving(true);
      try {
        receipt = await writer.commit({ entryDate: writerDate, title: writerTitle, body: writerBody, referencePrompt: selectedPromptText });
        if (backend && !observedCommitMutations.current.has(receipt.mutationId)) {
          observedCommitMutations.current.add(receipt.mutationId);
          track('dj_diary_saved',{mode:page.editId?'edit':'new',first_record:!page.editId&&total===0?'yes':'no'});
          // ONLY a verified NEW server commit is evidence of diary-writing activity.
          // Event timestamps, not the selected entry date, define write-day retention.
          if (!page.editId) {
            const day=relativeDay(writerDate,serviceDate(new Date(backend.now()),state.boundaryHour));
            track('dj_diary_written',{entry_day:day==='past'?'older':day,
              write_count_band:currentWriteCountBand(total),entry_context:writerOrigin.current});
          }
        }
      } catch (error) {
        const code = error instanceof DraftSyncError ? error.code : 'unavailable';
        if (backend) track('dj_diary_save_failed',{mode:page.editId?'edit':'new',first_record:!page.editId&&total===0?'yes':'no',
          failure:code==='expired'?'expired':['conflict','version_conflict','slot_conflict','revision_changed'].includes(code)?'conflict':code==='unavailable'?'unavailable':'other'});
        setWriteSaveError(COPY.draft.saveFailed[code] ?? COPY.draft.saveFailed.unavailable!);
        return;
      } finally { savingRef.current = false; setSaving(false); }
    }
    // With a backend, only the server decides this. The demo copies its rule.
    const closed = receipt ? receipt.artworkClosed : willClose;
    if (receipt) changed();
    if (page.editId) {
      const edited = state.entries.find(entry => entry.id === page.editId);
      const edit = (entries: DiaryEntry[]) => entries.map(entry => entry.id === page.editId ? { ...entry, ...artworkFields(entry, closed), title: writerTitle.trim() || undefined, body: writerBody.trim(), referencePrompt: selectedPromptText, revision: receipt?.revision ?? revisionOf(entry) + 1 } : entry);
      if (backend) setState(current => ({ ...current, entries: edit(current.entries) }));
      else if (!persist({ ...state, entries: edit(state.entries) })) return;
      // The artwork is corrected to the new text, without any growth or completion motion. The cached artwork is keyed
      // by the old text, so it must not stay in memory.
      if (edited && !edited.artworkExcluded && edited.body !== writerBody.trim()) void clearArtworkCaches();
      if (!receipt) void writer?.discard().catch(() => {});
      setDraftSaved(true);
      setPage(stack.at(-1) ?? { screen: 'detail', entryId: page.editId }); setStack(previous => previous.slice(0,-1));
      setToast('수정한 내용을 저장했어요.'); return;
    }
    const month = monthOf(writerDate);
    const theme = themeOf(month);
    // A diary can be saved independently of the monthly renderer/theme availability.
    const next: DiaryEntry = { id: receipt?.entryId ?? writer?.current().draftId ?? makeId(), createdAt: receipt?.createdAt ?? readClock().toISOString(), entryDate: writerDate, title: writerTitle.trim() || undefined, body: writerBody.trim(), referencePrompt: selectedPromptText, ...artworkFields(undefined, closed), ...(receipt ? { revision: receipt.revision } : {}) };
    // The first confirmed new diary may invite one optional reminder, after the month's actual artwork settles.
    if(total===0 && !closed && artworkActive(theme) &&
       ((backend?.reminder && receipt) || (!backend && REMINDER_UI_PREVIEW)))setReminderOfferEntryId(next.id);
    // The month's other diaries decide the growth. On the server they may not have been read yet: read them now (the new
    // diary is already among them). If that fails, the diary is still saved and the screen shows it without growth.
    let others = state.entries.filter(entry => monthOf(entry.entryDate) === month);
    let monthReady = true;
    if (backend && !loaded(`month:${month}`)) {
      setSaving(true);
      const fetched = await fetchKey(`month:${month}`);
      monthReady = fetched != null;
      others = fetched ?? others;
      setSaving(false);
    }
    others = others.filter(entry => entry.id !== next.id);
    const beforeDays = writtenDays(others, month);
    const newCount = total + 1;
    const unlockTime = !state.letterDrawUnlockedAt && newCount >= 10 ? new Date().toISOString() : state.letterDrawUnlockedAt;
    const afterDays = writtenDays([...others, next], month);
    const target = theme?.targetDays ?? null;
    // An incomplete server month cannot establish how many distinct days existed before save.
    // Keep the confirmed record but do not invent a growth step from partial history.
    const mode = closed || !monthReady ? undefined : target && afterDays >= target && beforeDays < target ? 'complete' : afterDays > beforeDays ? 'growth' : 'addition';
    if (backend && receipt && !page.editId && mode === 'complete' && target)
      track('dj_monthly_goal_reached');
    const feedback = !mode ? { text: savedMessage(undefined, 'growth'), nextCounter: state.postGoalCopyCounter } : selectSavedCopy({ theme, mode, beforeDays, afterDays, postGoalCounter: state.postGoalCopyCounter ?? 0 });
    if (backend) {
      setState(current => ({ ...current, entries: [...current.entries.filter(entry => entry.id !== next.id), next], letterDrawUnlockedAt: unlockTime, postGoalCopyCounter: feedback.nextCounter }));
      setEntryTotal(count => count + 1);
      setCounts(current => new Map(current).set(next.id, 0));
    } else if (!persist({ ...state, entries: [...state.entries, next], letterDrawUnlockedAt: unlockTime, postGoalCopyCounter: feedback.nextCounter })) return;
    // The diary itself is already saved. These only choose later copy and unlock rediscovery, so a failure is retried
    // at the next start (see above) instead of blocking the saved screen.
    const newUnlock = unlockTime !== state.letterDrawUnlockedAt;
    if (backend && (newUnlock || feedback.nextCounter !== state.postGoalCopyCounter)) {
      void backend.savePreferences({ postGoalCopyCounter: feedback.nextCounter ?? 0, ...(newUnlock && unlockTime ? { rediscoverUnlockedAt: unlockTime } : {}) }).catch(() => {});
    }
    if (!receipt) void writer?.discard().catch(() => {});
    setDraftSaved(true);
    setSelectedDay(null);
    const replay = mode && artworkActive(theme) && !state.reducedMotion
      && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setArtworkPhase(replay ? 'preparing' : 'settled');
    setStack([]);
    if (SNOWFLAKE_REVIEW) {
      // The isolated 15-stage snowflake research harness keeps its established
      // saved-screen timing assertions, separate from the new user-facing flow.
      setPage({ screen: 'saved', month, mode, previousWrittenDays: beforeDays, day: writerDate, entryId: next.id, savedText: closed ? COPY.write.savedClosed(shortDay(writerDate)) : feedback.text });
      if (unlockTime && !state.letterDrawUnlockedAt) setToast('이제 꺼내보기에서 예전의 칭찬을 만날 수 있어요.');
    } else {
      setHomeMonth(month);
      setHomeMode('art');
      setHomeFeedback({
        month, eventId: next.id, message: closed ? COPY.write.savedClosed(shortDay(writerDate)) : feedback.text,
        closed, unlock: Boolean(unlockTime && !state.letterDrawUnlockedAt),
        ...(replay ? { playback: { kind: mode!, eventId: next.id } } : {}),
      });
      setPage({ screen: 'home' });
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  };
  const deleteOne = async () => {
    const id = confirmDelete, entry = state.entries.find(e => e.id === id);
    if (!id || !entry) return;
    if (backend) {
      // Removed from the screen only after the server deleted it. Already gone (another device) counts as deleted.
      let removedOnServer = false;
      const done = await serverWrite(() => backend.deleteEntry(id, revisionOf(entry)).then(removed => { removedOnServer = removed; return true; }, error => {
        setConfirmDelete(null);
        setToast(error instanceof DraftSyncError && error.code === 'revision_changed' ? COPY.draft.entryChanged : '삭제하지 못했어요. 다시 시도해 주세요.');
        return false;
      }));
      if (!done) return;
      // A second device may have removed it already: do not count a non-operation twice.
      if (removedOnServer) track('dj_diary_deleted');
      changed();
      setState(current => removeDiary(current, id));
      setEntryTotal(count => count - 1);
    } else if (!persist(removeDiary(state,id))) return;
    void clearArtworkCaches();
    void drafts.forget({ id }).catch(() => {});
    setConfirmDelete(null); back();
    setToast(backend ? COPY.trash.deleted : '일기를 삭제했어요.');
  };
  const restoreOne = async (id: string) => {
    if (!backend) return;
    try {
      const { entry, reflections } = await backend.restoreEntry(id);
      // Restoring is not writing a NEW diary and must reverse a prior deletion in estimates.
      track('dj_diary_restored');
      changed();
      setEntryTotal(count => count + 1);
      setCounts(current => new Map(current).set(entry.id, reflections.length));
      setState(current => ({ ...current, entries: [...current.entries.filter(e => e.id !== id), entry],
        reflections: [...current.reflections.filter(r => r.entryId !== id), ...reflections] }));
      void clearArtworkCaches();
    } catch (error) {
      // Restored on the server, but it could not be read back: start again from the server so the screen matches it.
      if (!(error instanceof DraftSyncError)) backend.onAccountChanged();
      throw error;
    }
  };
  /** Rejects if the server did not finish, so the screen never says it is done when it is not. */
  const withdraw = async (reason: WithdrawReason) => {
    if (!backend) return;
    await backend.withdraw(reason);
    // Nothing of the account stays in memory or on the device. Opening the app again asks before starting again.
    changed();
    void clearArtworkCaches();
    await drafts.clearAll().catch(() => {});
    setState(initialState());
    setCounts(new Map());
    setWithdrawn(true);
  };
  const deleteAll = async () => {
    if (backend) {
      const done = await serverWrite(() => backend.deleteAll().then(() => true, () => false));
      if (!done) { setDeleteAllStage(0); setToast('삭제하지 못했어요. 다시 시도해 주세요.'); return; }
      // Captured before account reload; this is a cached snapshot, not a server atomic delete count.
      track('dj_all_diaries_deleted',{deleted_count:Math.max(0,total)});
      void clearArtworkCaches();
      await drafts.clearAll().catch(() => {});
      backend.onAccountChanged(); // starts again from the server with the new account state
      return;
    }
    if(!persist({...state,entries:[],reflections:[]}))return;
    void clearArtworkCaches();void drafts.clearAll().catch(() => {});
    setDeleteAllStage(0);setDeletePhrase('');setToast('모든 칭찬일기를 삭제했어요.');
  };
  /** Whether it is the last diary of its date needs every diary of that date. */
  const askDelete = async (id: string) => {
    const entry = state.entries.find(e => e.id === id);
    if (backend && entry && !loaded(`day:${entry.entryDate}`) && !await fetchKey(`day:${entry.entryDate}`)) { setToast(COPY.loading.failed); return; }
    setConfirmDelete(id);
  };
  const entryToDelete = confirmDelete ? state.entries.find(e => e.id === confirmDelete) : undefined;
  const lastOnDate = entryToDelete ? artworkEntries(state.entries, monthOf(entryToDelete.entryDate)).filter(e => e.entryDate === entryToDelete.entryDate).length === 1 : false;
  const drawn = state.entries.find(e => e.id === drawnId);
  const completeDraw = (id:string) => {
    if (backend) track('dj_rediscover_completed');
    setPendingDraw(null);
    setDrawnId(id);
    navigate({screen:'memory'});
  };
  const drawingRef = useRef(false);
  /** Every diary may be drawn (a minimum age is not agreed yet). On the server only the text-free index is read for the
   * draw, then the one diary drawn and, when it is opened, its reflections. */
  const startDraw = async () => {
    if(pendingDraw||!isUnlocked||drawingRef.current)return;
    if (backend) track('dj_rediscover_started');
    let entry: DiaryEntry | undefined;
    if (backend) {
      drawingRef.current = true;
      try {
        // A diary deleted on another device since the index was read: the index is read again and drawn from once more,
        // so a draw never ends with nothing on screen.
        for (let attempt = 0; attempt < 2 && !entry; attempt++) {
          if (attempt) indexCache.current = null;
          const pick = chooseDifferentEntry<{ id: string }>(loads.all === 'done' ? state.entries : await readIndex(), drawnId);
          if (!pick) break;
          entry = state.entries.find(e => e.id === pick.id) ?? await backend.getEntry(pick.id) ?? undefined;
          if (!entry && attempt) { indexCache.current = null; setToast(COPY.loading.failed); }
        }
      } catch { setToast(COPY.loading.failed); return; } finally { drawingRef.current = false; }
      const found = entry;
      if (found) setState(current => current.entries.some(e => e.id === found.id) ? current : { ...current, entries: [...current.entries, found] });
    } else entry = chooseDifferentEntry(state.entries, drawnId);
    if(!entry)return;
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){completeDraw(entry.id);return}
    setPendingDraw({id:entry.id,pick:Math.floor(Math.random()*stackCount(total))});
    window.scrollTo(0,0);
  };
  const openMonth = (month: MonthId) => {
    if (backend) track('dj_collection_month_opened',{month_relation:month>newestMonth?'future':month===newestMonth?'current':'past'});
    if(page.screen==='collection')collectionReturn.current={month,scroll:window.scrollY};
    navigate({ screen: month > newestMonth ? 'locked-month' : 'month', month });
  };
  const confirmLeave = () => {
    if (backend) track('dj_writer_discarded',{mode:page.editId?'edit':'new'});
    setLeaveWriting(false);
    void draftWriter.current?.discard().catch(() => {});
    setDraftSaved(true);
    setPage(stack.at(-1) ?? { screen: 'home' });
    setStack(previous => previous.slice(0, -1));
    window.scrollTo(0, 0);
  };
  const allMonths = Array.from(new Set([...MONTH_THEMES.map(m => m.month), ...UPCOMING_MONTHS, todayMonth,
    ...[...state.entries, ...indexItems].map(e => monthOf(e.entryDate))])).sort().reverse();
  // Every month that can be written must be reachable, even without a theme or a diary.
  const writableMonths: MonthId[] = [];
  for (let m = monthOf(entryWindow.earliest ?? entryWindow.latest); m <= newestMonth; m = shiftMonth(m, 1)) writableMonths.push(m);
  const homeMonths = [...new Set([...allMonths, ...writableMonths, viewMonth])].sort();
  const noteCounts=backend?counts:reflectionCounts(state.reflections);
  /** Do not allow overlapping writes whose responses could put a stale value back on screen. */
  const saveReducedMotion = async (checked: boolean) => {
    if (motionSavingRef.current || checked === state.reducedMotion) return;
    motionSavingRef.current = true;
    setMotionSaving(true);
    setMotionError(false);
    try {
      if (backend) {
        await backend.savePreferences({ reducedMotion: checked });
        setState(current => ({ ...current, reducedMotion: checked }));
      } else if (!persist({ ...state, reducedMotion: checked })) {
        setMotionError(true);
      }
    } catch {
      setMotionError(true);
    } finally {
      motionSavingRef.current = false;
      setMotionSaving(false);
    }
  };
  const saveBoundary = async (hour: number): Promise<boolean> => {
    if (boundarySavingRef.current || hour === state.boundaryHour) return false;
    boundarySavingRef.current = true;
    setBoundarySaving(true);
    setBoundaryError(false);
    try {
      // Saved on the server first, so a failed setting is never shown as selected.
      if (backend) {
        await backend.saveBoundaryHour(hour);
        setState(current => ({ ...current, boundaryHour: hour }));
      } else {
        // The demo's copy of the server rule: previously closed months stay closed.
        const closedBefore = monthOf(serviceDate(readClock(), state.boundaryHour));
        if (!persist({ ...state, boundaryHour: hour, artworkClosedBefore: closedBefore > (state.artworkClosedBefore ?? '') ? closedBefore : state.artworkClosedBefore })) {
          setBoundaryError(true);
          return false;
        }
      }
      setToast('하루가 바뀌는 시간을 변경했어요.');
      return true;
    } catch {
      setBoundaryError(true);
      return false;
    } finally {
      boundarySavingRef.current = false;
      setBoundarySaving(false);
    }
  };
  /** Never confirm an opt-in, disable or reschedule before the signed-in server acknowledges it. */
  const chooseReminderTime=async (minuteOfDay:number)=>{
    if(reminderSavingRef.current)return;
    reminderSavingRef.current=true;setReminderSaving(true);setReminderError(false);
    try{
      if(!backend?.reminder && REMINDER_UI_PREVIEW){
        setReminderValue(current=>({...current,enabled:true,minuteOfDay,offered:true}));
        setToast('검수용 시간 선택을 확인했어요. 실제 알림은 발송되지 않아요.');
        back();return;
      }
      if(!backend?.reminder)throw Error('not_available');
      let next:ReminderState;
      if(reminderValue.enabled){
        // Changing the time of an active consent does not reopen the Toss SDK UI.
        next=await backend.reminder.changeTime(minuteOfDay);
      }else{
        // User's tap -> approved native Toss consent -> fresh verified identity -> server activation.
        const template=import.meta.env.VITE_REMINDER_TEMPLATE_CODE??'';
        const agreement=await requestDiaryReminderAgreement(template);
        if(agreement==='agreementRejected'){setToast('알림을 신청하지 않았어요.');return;}
        if(agreement==='updateRequired'){setToast('토스 앱을 업데이트한 뒤 다시 시도해 주세요.');return;}
        if(agreement==='termsRequired'){setToast('토스 앱에서 알림 동의를 확인한 뒤 다시 시도해 주세요.');return;}
        if(agreement!=='newAgreement'&&agreement!=='alreadyAgreed')throw Error('agreement_unavailable');
        const {code}=await User.createAnonymousKeyAuthCode();
        if(!code)throw Error('code_unavailable');
        next=await backend.reminder.enable(minuteOfDay,code);
      }
      track(reminderValue.enabled?'dj_reminder_time_changed':'dj_reminder_enabled',{reminder_choice:reminderChoice(minuteOfDay)});
      setReminderValue(next);setToast('알림 시간을 설정했어요.');back();
    }catch(error){
      const reason=error instanceof Error?error.message:'';
      if(reason==='reminder_not_written'){setToast('칭찬일기를 한 편 쓴 뒤에 알림을 켤 수 있어요.');return;}
      if(reason==='reminder_not_enabled'){
        // Server says OFF (e.g. turned off elsewhere): show the truth instead of a stale ON state.
        setReminderValue(current=>({...current,enabled:false,minuteOfDay:null}));
        setToast('알림이 꺼져 있어요. 알림을 다시 켜 주세요.');return;
      }
      setReminderError(true);
      track('dj_reminder_failed',{failure:'other'});
      setToast('알림 설정을 저장하지 못했어요. 다시 시도해 주세요.');
    }finally{reminderSavingRef.current=false;setReminderSaving(false);}
  };
  const disableReminder=async()=>{
    if(reminderSavingRef.current)return;
    reminderSavingRef.current=true;setReminderSaving(true);setReminderError(false);
    try{
      if(!backend?.reminder && REMINDER_UI_PREVIEW){
        setReminderValue(current=>({...current,enabled:false}));
        setToast('검수용 알림을 껐어요.');return;
      }
      if(!backend?.reminder)throw Error('not_available');
      const next=await backend.reminder.disable();
      track('dj_reminder_disabled');
      setReminderValue(next);setToast('칭찬 기록 알림을 껐어요.');
    }catch{setReminderError(true);setToast('알림을 끄지 못했어요. 다시 시도해 주세요.');}
    finally{reminderSavingRef.current=false;setReminderSaving(false);}
  };
  const toggleReminder=(checked:boolean)=>{
    if(checked){setReminderError(false);navigate({screen:'reminder'});}
    else void disableReminder();
  };
  const saveIdeas = async () => {
    if (monthIdea.trim().length < 10 || !page.month || ideaSaving) return;
    if (backend) {
      if (backend.notice.required && backend.notice.confirmed !== backend.notice.required) { setNoticeOpen(true); return; }
      if (!backend.submitSupport) { setIdeaError(true); return; }
      setIdeaSaving(true); setIdeaError(false);
      try {
        await backend.submitSupport({ requestId: ideaRequestId, kind: 'artwork', month: page.month, message: monthIdea.trim() });
        setMonthIdea(''); setIdeaRequestId(makeId()); setToast('그래픽 의견을 남겼어요.'); back();
      } catch { setIdeaError(true); }
      finally { setIdeaSaving(false); }
      return;
    }
    if (!persist({ ...state, ideas: [...state.ideas, { id: makeId(), month: page.month, text: monthIdea.trim(), createdAt: new Date().toISOString() }] })) return;
    setMonthIdea(''); setToast('테스트용으로 의견을 보관했어요.'); back();
  };

  const pageTitle: Record<Screen, string> = {
    withdraw: COPY.withdraw.action,
    home: COPY.appName, rediscover: '꺼내보기', memory: '꺼내보기', collection: '도감',
    month: formatMonth(currentMonth), graphic: formatMonth(currentMonth), list: page.day ? `${formatDay(page.day)}의 칭찬` : page.month ? `${formatMonth(page.month)}의 칭찬` : '내가 남긴 칭찬',
    detail: '칭찬일기', write: page.editId ? '칭찬 수정하기' : COPY.write.title, saved: '칭찬 남기기',
    settings: '설정', boundary: '하루가 바뀌는 시간', reminder: '칭찬 기록 알림', choose: CHOICE.homeTitle(currentMonth), 'locked-month': formatMonth(currentMonth),
    idea: '그래픽 제안하기', records: '기록 관리', trash: COPY.trash.title, support: '문의하기', legal: page.legal === 'privacy' ? '개인정보 처리방침' : '이용약관',
  };
  const isTabPage = mainScreens.includes(page.screen);
  const showBack = !isTabPage;
  const readerEntry = page.screen==='memory'?drawn:page.screen==='detail'?currentEntry:undefined;
  const isReader = page.screen==='memory'||page.screen==='detail';
  const saveReflection = async (entryId:string, body:string, date:string, id?:string) => {
    const now=new Date().toISOString();
    const note={id:id??makeId(),entryId,body,reflectionDate:date,createdAt:now,updatedAt:now};
    const next=upsertReflection(state,note);
    if(!next)return false;
    if(!backend)return persist(next);
    const old=state.reflections.find(r=>r.id===note.id) as ReflectionRecord|undefined;
    // Shown only after the server saved it.
    const saved=await serverWrite(()=>backend.reflectionStore.saveReflection(old?{...old,body,updatedAt:now}:note,old?.revision).catch(()=>null));
    if(!saved)return false;
    setState(current=>({...current,reflections:current.reflections.some(r=>r.id===saved.id)?current.reflections.map(r=>r.id===saved.id?saved:r):[...current.reflections,saved]}));
    if(!old)setCounts(current=>new Map(current).set(entryId,(current.get(entryId)??0)+1));
    forgetSearches(searchCache);
    return true;
  };
  const deleteReflection = async (entryId:string, id:string) => {
    if(!backend)return persist(removeReflection(state,entryId,id));
    const done=await serverWrite(()=>backend.reflectionStore.deleteReflection(entryId,id).then(()=>true,()=>false));
    if(!done){setToast('삭제하지 못했어요. 다시 시도해 주세요.');return false;}
    setState(current=>removeReflection(current,entryId,id));
    setCounts(current=>new Map(current).set(entryId,Math.max(0,(current.get(entryId)??1)-1)));
    forgetSearches(searchCache);
    return true;
  };

  // What the screen on display needs from the server, read once (see fetchKey).
  const readerId = page.screen==='memory'?drawnId:page.screen==='detail'?page.entryId:pendingDraw?.id;
  /** Collection tiles need text only for months whose artwork exists (December snowflake, January sheep); every other tile is drawn
   * from the index, which has no text. */
  const textMonths = allMonths.filter(month => month <= newestMonth && artworkActive(themeOf(month)));
  const collectionKeys = ['index', ...textMonths.map(month => `month:${month}`)];
  // ponytail: text for every month that has artwork. Once later months get their own artwork, read lightweight monthly
  // snapshots instead (docs/spec/41), never text for every tile.
  const collectionEntries: DiaryEntry[] = !backend || loads.all === 'done' ? state.entries : [
    ...state.entries.filter(entry => textMonths.includes(monthOf(entry.entryDate))),
    ...indexItems.filter(item => !textMonths.includes(monthOf(item.entryDate)))
      .map(({ id, entryDate, createdAt, revision, artworkExcluded }) => ({ id, entryDate, createdAt, revision, body: '', ...(artworkExcluded ? { artworkExcluded } : {}) })),
  ];
  const neededKeys = !backend ? [] : [
    page.screen==='home' && (homeMode==='art' || !loaded(`month:${viewMonth}`)) && (homeMode==='art' ? `month:${viewMonth}` : `days:${viewMonth}`),
    page.screen==='list' && (page.day ? `day:${page.day}` : page.month ? `month:${page.month}` : null),
    (page.screen==='month'||page.screen==='graphic') && `month:${currentMonth}`,
    ...(page.screen==='collection' ? loaded('index') ? collectionKeys : ['index'] : []),
  ].filter((key): key is string => Boolean(key));
  useEffect(() => { neededKeys.forEach(need); }, [neededKeys.join(), loads]);
  useEffect(() => { if (backend && page.screen==='list' && !page.month && !page.day && !archiveCursor.floor) void loadArchivePage(); }, [page]);
  const [notesLoaded, setNotesLoaded] = useState<Set<string>>(() => new Set());
  const [notesFailed, setNotesFailed] = useState<Set<string>>(() => new Set());
  const [notesRetry, setNotesRetry] = useState(0);
  useEffect(() => {
    if (!backend || !readerId || notesLoaded.has(readerId)) return;
    const id = readerId;
    let active = true;
    void backend.listReflections(id).then(notes => {
      if (!active) return;
      setState(current => ({ ...current, reflections: [...current.reflections.filter(r => r.entryId !== id), ...notes] }));
      setNotesLoaded(current => new Set(current).add(id));
      setNotesFailed(current => { const next = new Set(current); next.delete(id); return next; });
    }, () => {
      if (!active) return;
      setNotesFailed(current => new Set(current).add(id));
    });
    return () => { active = false; };
  }, [readerId, backend, notesRetry]);
  const retryReflections = (id: string) => {
    setNotesFailed(current => { const next = new Set(current); next.delete(id); return next; });
    setNotesRetry(current => current + 1);
  };
  /** A failed read is offered again, never shown as "no diaries". */
  const statusOf = (key: string) => loaded(key) ? undefined : loads[key] === 'failed' ? 'failed' as const : 'loading' as const;
  const collectionWait = backend ? collectionKeys.find(key => statusOf(key)) : undefined;
  const retry = (key: string) => { setLoads(current => { const { [key]: _failed, ...rest } = current; return rest; }); };
  const loadingView = (key: string) => statusOf(key) === 'failed'
    ? <EmptyState title={COPY.loading.failed} action={<Button variant="secondary" onClick={() => retry(key)}>{COPY.loading.retry}</Button>}/>
    : <div role="status"><EmptyState title={COPY.loading.busy}/></div>;
  const homeKey = homeMode === 'art' || loaded(`month:${viewMonth}`) ? `month:${viewMonth}` : `days:${viewMonth}`;
  const homeStatus = !backend ? undefined : homeKey.startsWith('days:') ? (loads[homeKey] === 'done' ? undefined : loads[homeKey] === 'failed' ? 'failed' as const : 'loading' as const) : statusOf(homeKey);
  const recordedDays = homeKey.startsWith('days:') ? new Set(calendarDays[homeKey] ?? []) : new Set(monthEntries(state.entries, viewMonth).map(e => e.entryDate));
  // Only log a real, registered artwork in a fully loaded visible home (never a loading placeholder).
  useEffect(() => {
    if (backend && !entryScenario && page.screen==='home' && homeMode==='art' && homeStatus===undefined &&
        recordedDays.size>0 && activeArtworkFor(themeOf(viewMonth)))
      track('dj_artwork_viewed',{artwork_surface:'home',month_relation:viewMonth===newestMonth?'current':'past'});
  },[backend,entryScenario,page.screen,homeMode,homeStatus,recordedDays.size,viewMonth,newestMonth]);
  /** All diaries, newest first, as far as they have been read: nothing older is skipped. */
  const archiveComplete = !backend || loads.all === 'done' || archiveCursor.done;
  const archiveEntries = archiveComplete ? state.entries : state.entries.filter(entry => archiveCursor.floor && newestFirst(entry, archiveCursor.floor) <= 0);
  const pendingEntry = pendingDraw ? state.entries.find(e=>e.id===pendingDraw.id) : undefined;
  const isDrawing = page.screen==='rediscover'&&Boolean(pendingEntry);
  // One physical reader card survives the last frame of the jar animation.
  // It changes from inert preview to interactive memory without being unmounted.
  const handoffRoot = useRef<HTMLDivElement>(null);
  const bridgeEntry = isDrawing ? pendingEntry : page.screen==='memory' ? drawn : undefined;
  // The project's React types predate the HTML inert attribute. Set it before
  // paint so the animated preview cannot be focused or clicked.
  useLayoutEffect(() => {
    if (!handoffRoot.current) return;
    if (isDrawing) handoffRoot.current.setAttribute('inert', '');
    else handoffRoot.current.removeAttribute('inert');
  }, [isDrawing, bridgeEntry?.id]);
  useEffect(() => {
    if (page.screen !== 'memory' || !drawnId) return;
    const frame = requestAnimationFrame(() => {
      handoffRoot.current?.querySelector<HTMLButtonElement>('.diary-reader-header button[aria-label="닫기"]')
        ?.focus({preventScroll:true});
    });
    return () => cancelAnimationFrame(frame);
  }, [page.screen, drawnId]);
  const renderReader=(entry:DiaryEntry,mode:'random'|'direct')=><DiaryContent key={entry.id} entry={entry} reflections={reflectionsFor(state,entry.id)} mode={mode} date={koreanClock(nowForPreview).date}
    reflectionsStatus={!backend || notesLoaded.has(entry.id) ? 'done' : notesFailed.has(entry.id) ? 'failed' : 'loading'}
    onRetryReflections={() => retryReflections(entry.id)}
    onClose={back} onSave={(body,date,id)=>saveReflection(entry.id,body,date,id)} onDelete={id=>deleteReflection(entry.id,id)}
    onEditEntry={()=>startWrite(entry)} onDeleteEntry={()=>void askDelete(entry.id)}/>;
  const isArchiveF=page.screen==='list'&&!page.day&&(!reviewMode||listVariant==='F');
  if (withdrawn) return <main className="app-shell"><div className="app-content app-content--no-tabs" role="status"><EmptyState title={COPY.withdraw.done} description={COPY.withdraw.doneBody}
    action={<Button onClick={() => { try { void closeView(); } catch { /* not inside Toss */ } }}>{COPY.withdraw.close}</Button>} /></div></main>;
  return <div className="app-shell" data-drawing={isDrawing} data-native-nav={nativeNav ? 'true' : 'false'}>
    {aitReview && <div className="ait-review-disclaimer" role="status">
      <p>테스트용 앱 · 실제 일기나 개인정보를 입력하지 마세요.</p>
      {page.screen === 'home' && <button type="button" className="ait-review-snowflake-trigger"
        onClick={() => setSandboxSnowflakeOpen(true)} aria-label="테스트 도구: 12월 눈꽃 렌더링 테스트">테스트 도구</button>}
    </div>}
    {aitReview && sandboxSnowflakeOpen && <SandboxSnowflakeQA onClose={() => setSandboxSnowflakeOpen(false)} />}
    {reminderOfferVisible && page.screen==='home' && !entryScenario &&
      <ReminderOfferDialog onChoose={()=>{setReminderOfferVisible(false);navigate({screen:'reminder'});}}
        onDismiss={()=>setReminderOfferVisible(false)}/>}

    {entryScenario && <EntryExperience scenario={entryScenario} choosesNext={openChoice(todayMonth).length > 0} theme={themeOf(reviewEntryMonth(window.location.search, viewMonth))} reducedMotion={window.matchMedia('(prefers-reduced-motion: reduce)').matches}
      artworkReducedMotion={state.reducedMotion}
      onStageFinished={(stage, elapsedMs) => { if (backend) track('dj_onboarding_stage_finished',{
        entry_scenario:entryScenario ?? undefined,onboarding_stage:stage,duration_bucket:shortDurationBucket(elapsedMs)}); }}
      onArtworkPrepared={(status, elapsedMs) => { if (backend) track('dj_onboarding_artwork_prepared',{
        entry_scenario:entryScenario ?? undefined,render_status:status,duration_bucket:shortDurationBucket(elapsedMs)}); }}
      onStage={(stage, variant) => {
        if (backend) track('dj_onboarding_stage_viewed',{entry_scenario:entryScenario ?? undefined,onboarding_stage:stage,flow_variant:variant,
          motion:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'reduced':'default'},true);
      }}
      onFinish={(artworkIntroduced, method, variant, endingStage) => {
        if (backend) track('dj_onboarding_finished',{entry_scenario:entryScenario ?? undefined,completion_method:method,flow_variant:variant,onboarding_stage:endingStage});
        if (!new URLSearchParams(window.location.search).has('entryScenario')) markEntrySeen(todayMonth, artworkIntroduced);
        // A month with several artworks opens with the choice instead of an introduction, once.
        const choose = (entryScenario === 'first' || entryScenario === 'new-month') && openChoice(todayMonth).length > 0;
        const introduced = artworkIntroduced || choose;
        if (backend) {
          void backend.visit.mark('first').catch(() => {});
          // Unsupported future artworks must remain eligible for a real introduction later.
          if (introduced) void backend.visit.mark('month').catch(() => {});
        } else if (sandboxEntryEnabled) markDeviceEntrySeen(visitStore, todayMonth, introduced);
        setEntryScenario(null);
        if (choose) { setStack([{ screen: 'home' }]); setPage({ screen: 'choose', month: todayMonth }); }
      }} />}
    {page.screen !== 'home' && page.screen !== 'choose' && !isReader && !isArchiveF && <AppBar title={pageTitle[page.screen]} onBack={showBack && !nativeNav ? back : undefined}/>}
    {ReviewPanel ? <Suspense fallback={null}><ReviewPanel /></Suspense> : JOURNEY && <p className="journey-review-badge" role="note">검수 · {JOURNEYS[JOURNEY].label}</p>}
    {FULL_FLOW_DEMO && !JOURNEY && <aside className="full-flow-demo-banner">
      검수용 가상 기록 10건을 사용 중이에요. 기존 일기와 초안은 분리되어 있어요.
    </aside>}
    <main className={`app-content ${!isTabPage ? 'app-content--no-tabs' : ''} ${page.screen === 'home' ? 'app-content--home-integrated' : ''} ${page.screen==='write'?'app-content--writer':''} ${isArchiveF?'app-content--archive-f':''}`} id="main-content">
      {page.screen === 'home' && <HomeShell month={viewMonth} months={homeMonths} mode={homeMode} today={today} window={entryWindow}
        selectedDay={homeDay} onSelectDay={setSelectedDay}
        theme={themeOf(viewMonth)} planned={themesFor(viewMonth).length > 0} choices={openChoice(viewMonth)} onChoose={() => navigate({screen:'choose',month:viewMonth})} recordedDays={recordedDays} artwork={artworkEntries(state.entries, viewMonth)} reducedMotion={state.reducedMotion}
        status={homeStatus} onRetry={() => retry(homeKey)}
        saveFeedback={homeFeedback?.month === viewMonth ? homeFeedback : null}
        onSavePlaybackState={phase => setArtworkPhase(current => current === phase ? current : phase)}
        onMonth={month => { setHomeFeedback(null); setHomeMonth(month); setSelectedDay(null); }} onMode={mode => { setHomeFeedback(null); setHomeMode(mode); setSelectedDay(null); }}
        onWrite={() => { if (homeHintVisible) dismissHomeHint('write'); startWrite(undefined, homeDay); }} onSettings={() => navigate({screen:'settings'})}
        firstVisitHint={entryEnabled && homeHintVisible && !entryScenario && total === 0 && homeMode === 'art'}
        onDismissFirstVisitHint={() => dismissHomeHint('dismiss')}
        onDay={day => navigate({screen:'list', month:viewMonth, day})}
        onMonthEntries={() => navigate({screen:'list', month:viewMonth})}
        onAllEntries={() => navigate({screen:'list'})}
        onArt={() => navigate({screen:'graphic',month:viewMonth})}
        onIdea={() => {setMonthIdea(''); setIdeaError(false); navigate({screen:'idea',month:viewMonth});}}/>}

      {page.screen === 'choose' && <ArtworkChoiceScreen month={currentMonth} themes={choosableThemes(currentMonth)} reducedMotion={state.reducedMotion} onLater={back}
        onChoose={async theme => {
          if (!await chooseArtwork(currentMonth, theme)) return false;
          setStack([]); setHomeMonth(currentMonth === todayMonth ? null : currentMonth); setHomeMode('art'); setPage({ screen: 'home' }); window.scrollTo(0, 0);
          return true;
        }}/>}

      {page.screen === 'write' && <WriterLayout saving={saving} saveError={writeSaveError} editing={Boolean(page.editId)} date={writerDate} today={today} window={entryWindow} dateOpen={dateOpen} onDateOpen={setDateOpen} onDate={value=>{setWriteSaveError(null);setWriterDate(value);setPromptDay(relativeDay(value,today));}}
        title={writerTitle} titleOpen={writerTitleOpen} onTitle={value=>{setWriteSaveError(null);setWriterTitle(value);}} onTitleOpen={setWriterTitleOpen} body={writerBody} onBody={value=>{setWriteSaveError(null);setWriterBody(value);}}
        prompts={writerPrompts} promptOpen={promptVisible} onPromptOpen={setPromptVisible} selectedText={selectedPromptText} onSelect={value=>{setPromptSelected(value);setPromptDay(relativeDay(writerDate,today));}} onClearPrompt={()=>{setPromptSelected(null);setExistingPrompt(undefined);}} onRefreshPrompts={()=>setWriterPrompts(previous=>pickPrompts(previous))} onSave={()=>void saveEntry()}/>}
      {page.screen === 'write' && saving && <p className="sr-only" role="status">칭찬을 저장하고 있어요.</p>}

      {page.screen === 'saved' && <div className="space-stack immersive-detail">
        <div className="month-detail-title"><span className="eyebrow">{page.day && formatDay(page.day)}</span><h1 className="page-title">{page.mode === 'complete' && artworkPhase !== 'settled' ? '칭찬을 남겼어요.' : (page.savedText ?? savedMessage(monthTheme,page.mode ?? 'growth'))}</h1></div>
        {page.mode && <div className="illustration-stage"><ArtworkSlot theme={monthTheme} writtenDays={writtenDays(state.entries,currentMonth)} letterCount={artworkEntries(state.entries,currentMonth).length} entries={artworkEntries(state.entries,currentMonth)} letterSource={artworkEntries(state.entries,currentMonth).map(e => e.body).join(' ')} reducedMotion={state.reducedMotion} fromWrittenDays={page.mode === 'growth' || page.mode === 'complete' ? page.previousWrittenDays : undefined} variant="saved" playback={page.entryId ? { kind: page.mode ?? 'growth', eventId: page.entryId } : undefined} onPlaybackState={phase => setArtworkPhase(current => current === phase ? current : phase)} /></div>}
        <p className="description text-center">{page.mode ? '칭찬을 잘 남겼어요.' : COPY.write.notInArtwork}</p>
        {showArtworkWait && artworkPhase === 'preparing' && <p className="saved-artwork-status" role="status">{artworkPreparing(monthTheme, true)}</p>}
        <div className="action-stack"><Button onClick={() => startWrite()}>칭찬 하나 더 남기기</Button><Button variant="secondary" onClick={() => { setStack([]); setPage({screen:'home'}); }}>홈으로 돌아가기</Button></div>
      </div>}

      {page.screen === 'rediscover' && <section className="rediscover-screen" data-locked={!isUnlocked} aria-busy={isDrawing}>
        {!isUnlocked && <p className="rediscover-top-copy">{COPY.rediscover.locked.split('\n')[0]}</p>}
        <JarArtwork entryCount={total} pick={isDrawing?pendingDraw!.pick:-1} reducedMotion={false}
          onComplete={()=>{if(pendingEntry)completeDraw(pendingEntry.id)}}
          handoffRoot={handoffRoot}/>
        <div className="rediscover-copy">
          {!isUnlocked?<><p className="rediscover-lead">{COPY.rediscover.locked.split('\n').slice(1).join('\n')}</p><p className="description">10개의 칭찬이 모이면, 하나씩 꺼내볼 수 있어요.</p>{total>0&&<p className="small-caption">지금까지 {total}개의 칭찬이 쌓였어요.</p>}</>:total===0?<><h1 className="section-title">{COPY.rediscover.empty}</h1><p className="description">다시 일기를 남기면 언제든 꺼내볼 수 있어요.</p></>:<p className="rediscover-lead">{COPY.rediscover.prompt}</p>}
        </div>
        <div className="rediscover-actions">
          {!isUnlocked||!total?<Button className="ui-button--full" onClick={()=>startWrite()}>{COPY.rediscover.lockedCta}</Button>:<>
            <Button className="ui-button--full" disabled={isDrawing} onClick={()=>void startDraw()}>{COPY.rediscover.draw}</Button>
            <TextAction disabled={isDrawing} onClick={()=>navigate({screen:'list'})}>모든 칭찬 보기</TextAction>
          </>}
        </div>
      </section>}

      {page.screen === 'detail' && (readerEntry ? renderReader(readerEntry,'direct') : <Stack><EmptyState title="기록이 없어요."/><Button onClick={back}>돌아가기</Button></Stack>)}
      {page.screen === 'memory' && !bridgeEntry && <Stack><EmptyState title="기록이 없어요."/><Button onClick={back}>돌아가기</Button></Stack>}

      {page.screen === 'list' && <Stack>
        {reviewMode&&<aside className="writer-review-panel" aria-label="검수용 기록 목록 비교"><Stack gap="controls"><p>검수용 · 기록 목록 비교</p><SegmentedChoice label="기록 목록 시안" value={listVariant} onChange={setListVariant} options={[{value:"A",label:"A 구분선"},{value:"B",label:"B 카드"},{value:"C",label:"C 날짜별"},{value:"F",label:"F 검색"}]}/></Stack></aside>}
        {isArchiveF?(page.month&&statusOf(`month:${page.month}`)?<><AppBar title={pageTitle.list} onBack={back}/>{loadingView(`month:${page.month}`)}</>:<ArchiveScreen key={page.month??'all'} entries={page.month?state.entries:archiveEntries} reflectionCounts={noteCounts} scopeMonth={page.month} heading={pageTitle.list} onBack={back} initial={archiveReturn.current} search={searchArchive} searchCache={searchCache} onOpen={openFromArchive} onWrite={()=>startWrite()}
          onSearchPerformed={(kind,scope)=>{ if (backend) track('dj_search_used',{search_kind:kind,search_scope:scope}); }}
          {...(backend&&!page.month?{total,complete:archiveComplete,status:loads.all==='failed'||loads.page==='failed'?'failed' as const:archiveComplete?undefined:'loading' as const,
            onMore:()=>void loadArchivePage(),onRetry:()=>{retry('all');retry('page');if(!archiveCursor.floor||loads.page==='failed')void loadArchivePage();}}:{})}/>)
          :page.day&&statusOf(`day:${page.day}`)?loadingView(`day:${page.day}`):<DiaryList variant={listVariant==='F'?'A':listVariant} reflectionCounts={noteCounts} entries={page.day ? state.entries.filter(e => e.entryDate === page.day) : page.month ? monthEntries(state.entries,page.month) : state.entries} onOpen={entry => navigate({ screen:'detail', entryId:entry.id })} emptyContent={<EmptyState title="아직 남긴 칭찬이 없어요." description="오늘의 작은 칭찬부터 시작해 볼까요?" action={<Button onClick={() => startWrite()}>칭찬일기 남기러 가기</Button>} />} />}
      </Stack>}
      {page.screen === 'collection' && (collectionWait ? loadingView(collectionWait) : <CollectionScreen months={allMonths} current={newestMonth} entries={collectionEntries} reducedMotion={state.reducedMotion} choices={state.artworkChoices} onOpen={openMonth}/>)}
      {(page.screen === 'month'||page.screen === 'graphic') && (statusOf(`month:${currentMonth}`) ? loadingView(`month:${currentMonth}`) : <MonthlyGraphicDetail month={currentMonth} entries={state.entries} reducedMotion={state.reducedMotion}
        choices={state.artworkChoices} onChoose={() => navigate({screen:'choose',month:currentMonth})}
        onViewed={()=>{ if (backend) track('dj_artwork_viewed',{artwork_surface:'detail',month_relation:currentMonth===newestMonth?'current':'past'}); }}
        onList={()=>navigate({screen:'list',month:currentMonth})}/>)}
      {page.screen === 'locked-month' && <LockedMonthDetail month={currentMonth} onIdea={()=>{setMonthIdea('');setIdeaError(false);navigate({screen:'idea',month:currentMonth})}}/>}
      {page.screen === 'idea' && <GraphicIdeaForm month={currentMonth} value={monthIdea} onChange={value=>{setIdeaError(false);setIdeaRequestId(makeId());setMonthIdea(value);}}
        onSave={()=>void saveIdeas()} saving={ideaSaving} error={ideaError} live={Boolean(backend)}/>}

      {page.screen === 'settings' && <SettingsScreen boundaryHour={state.boundaryHour} reducedMotion={state.reducedMotion}
        motionSaving={motionSaving} motionError={motionError} onBoundary={() => { setBoundaryError(false); navigate({screen:'boundary'}); }}
        onReducedMotion={checked => void saveReducedMotion(checked)}
        {...(reminderAvailable?{onReminder:()=>{setReminderError(false);navigate({screen:'reminder'});},
          onReminderToggle:toggleReminder,reminderEnabled:reminderValue.enabled,
          reminderTime:reminderValue.enabled && reminderValue.minuteOfDay!==null?reminderTimeText(reminderValue.minuteOfDay):null,
          reminderBusy:reminderSaving||reminderLoading,reminderError}:{})}
        onRecords={() => navigate({screen:'records'})} onSupport={() => navigate({screen:'support'})}
        onLegal={legal => navigate({screen:'legal',legal})}/>}
      {reminderAvailable && page.screen === 'reminder' && <ReminderSettingsScreen
        value={reminderValue.minuteOfDay} currentEnabled={reminderValue.enabled}
        saving={reminderSaving||reminderLoading} error={reminderError}
        onConfirm={minute=>{void chooseReminderTime(minute);}}
        previewMode={!backend?.reminder}
        onCancel={back}/>} 
      {page.screen === 'boundary' && <BoundarySettingsScreen hour={state.boundaryHour}
        saving={boundarySaving} error={boundaryError}
        onSave={hour => { void saveBoundary(hour).then(saved => { if (saved) back(); }); }}
        onCancel={back}/>}
      {page.screen === 'records' && <RecordsSettingsScreen count={total} unlocked={isUnlocked} hasBackend={Boolean(backend)}
        onTrash={() => navigate({screen:'trash'})}
        onDeleteAll={() => {setDeleteAllStage(1);setDeletePhrase('');}}
        onWithdraw={() => navigate({screen:'withdraw'})}/>}
      {page.screen === 'withdraw' && backend && <WithdrawScreen onWithdraw={withdraw} onKeep={back} />}
      {page.screen === 'trash' && backend && <TrashScreen load={backend.listTrash} now={backend.now}
        onRestore={item => restoreOne(item.entryId)} onPurge={item => backend.purgeTrashed(item.entryId)} />}
      {page.screen === 'support' && <SupportScreen onSend={backend?.submitSupport} onLoad={backend?.listSupport}
        noticeRequired={Boolean(backend?.notice.required && backend.notice.confirmed !== backend.notice.required)}
        onNotice={() => setNoticeOpen(true)}/>}
      {page.screen === 'legal' && <LegalDraftScreen kind={page.legal ?? 'terms'}
        onSupport={() => navigate({screen:'support'})}/>} 
    </main>
    {bridgeEntry && <div key={bridgeEntry.id} ref={handoffRoot}
      className="rediscover-reader-bridge" data-phase={isDrawing ? 'drawing' : 'ready'}
      aria-hidden={isDrawing ? true : undefined}>
      {renderReader(bridgeEntry,'random')}
    </div>}
    {isTabPage && <BottomNavigation active={activeMainTab} onChange={toTab} />}
    {toast && <Toast message={toast} />}
    {confirmDelete && <Dialog title="이 일기를 삭제할까요?" description={`${deleteImpact(themeOf(monthOf(entryToDelete?.entryDate ?? today)),lastOnDate,!entryToDelete?.artworkExcluded)} ${backend ? COPY.trash.deleteNote : '덧붙인 마음도 함께 삭제되며, 되돌릴 수 없어요.'}`} confirmLabel="삭제하기" danger onConfirm={() => void deleteOne()} onCancel={() => setConfirmDelete(null)} />}
    {choosingToSave && page.screen === 'write' && <ChooseBeforeSave themes={openChoice(monthOf(writerDate))} onBack={() => setChoosingToSave(false)}
      onWithout={() => { setChoosingToSave(false); void saveEntry(true, 'settled'); }}
      onChoose={async theme => {
        if (!await chooseArtwork(monthOf(writerDate), theme)) return false;
        setChoosingToSave(false); void saveEntry(true, 'settled'); return true;
      }}/>}
    {leaveWriting && <Dialog title="작성을 그만할까요?" description="아직 저장하지 않은 내용이 사라질 수 있어요." confirmLabel="작성 그만하기" danger onConfirm={confirmLeave} onCancel={() => setLeaveWriting(false)} />}
    {draftToRestore && <Dialog {...restoreCopy(draftToRestore)} onConfirm={resumeDraft}
      onCancel={startNewAfterDraft} onDismiss={() => setDraftToRestore(null)} />}
    {deleteAllStage===1 && <Dialog title="모든 칭찬일기를 삭제할까요?" description={COPY.deletion.impact} confirmLabel="계속" danger onConfirm={() => setDeleteAllStage(2)} onCancel={() => setDeleteAllStage(0)} />}
    {deleteAllStage===2 && <Dialog title="삭제를 확인해 주세요" description={`정말 삭제하려면 '${COPY.deletion.typePhrase}'를 그대로 입력해 주세요.`} confirmLabel="다음" confirmDisabled={deletePhrase!==COPY.deletion.typePhrase} danger onConfirm={() => setDeleteAllStage(3)} onCancel={() => setDeleteAllStage(0)}><Stack gap="text"><label className="form-label" htmlFor="delete-all-phrase">확인 문구</label><TextInput id="delete-all-phrase" variant="outline" value={deletePhrase} onChange={event => setDeletePhrase(event.target.value)} /></Stack></Dialog>}
    {noticeOpen && backend && <Dialog title={COPY.notice.title} description={backend.notice.confirmed ? `${COPY.notice.changed} ${COPY.notice.body}` : COPY.notice.body} cancelLabel="닫기"
      confirmLabel={backend.notice.confirmed ? COPY.notice.again : COPY.notice.first} onCancel={() => setNoticeOpen(false)}
      onConfirm={() => void serverWrite(() => backend.confirmNotice().then(() => true)).then(confirmed => { if (!confirmed) return; track('dj_notice_confirmed'); setNoticeOpen(false); void saveEntry(true); }, () => { track('dj_notice_confirm_failed',{failure:'unavailable'}); setToast(COPY.notice.failed); })}>
      <LegalLinks onLegal={openLegalFromNotice}/></Dialog>}
    {deleteAllStage===3 && <Dialog title={COPY.deletion.lastStep} description="모든 일기, 덧붙인 마음과 일기에서 만든 그래픽이 사라져요. 다시 되돌릴 수 없어요." confirmLabel="모두 삭제하기" danger onConfirm={() => void deleteAll()} onCancel={() => setDeleteAllStage(0)} />}
  </div>;
}
