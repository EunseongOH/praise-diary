/** 12-hour emergency draft recovery: never a substitute for a confirmed diary save.
 * The standalone browser uses a review-only key. Apps-in-Toss uses native Storage,
 * scoped to the current app-local anonymous key for accidental account isolation.
 * This local identifier is NOT authentication and must never authorize server data.
 */
import { Storage, User } from '@apps-in-toss/web-framework';

export const DRAFT_TTL_MS = 12 * 60 * 60 * 1000;
export const DRAFT_IDLE_MS = 800;
export const DRAFT_MAX_WAIT_MS = 4_000;

export type WritingDraft = {
  version: 1;
  entryDate: string;
  title: string;
  body: string;
  referencePrompt?: string;
  lastEditedAt: number;
};

const PREFIX = 'dajeongrok:draft:v1:';
const REVIEW_KEY = PREFIX + 'browser-preview';

export function isRecoverableDraft(value: unknown, now = Date.now()): value is WritingDraft {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const d = value as Partial<WritingDraft>;
  return d.version === 1 &&
    typeof d.entryDate === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(d.entryDate) &&
    typeof d.body === 'string' && d.body.length <= 12000 &&
    typeof d.title === 'string' && d.title.length <= 500 &&
    (d.referencePrompt === undefined || (typeof d.referencePrompt === 'string' && d.referencePrompt.length <= 500)) &&
    Boolean(d.title.trim() || d.body.trim()) &&
    typeof d.lastEditedAt === 'number' && Number.isFinite(d.lastEditedAt) &&
    d.lastEditedAt <= now + 5 * 60_000 && now < d.lastEditedAt + DRAFT_TTL_MS;
}

const dateParts = (date: Date) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const part = (name: string) => parts.find(item => item.type === name)?.value ?? '';
  return { year: part('year'), month: part('month'), day: part('day') };
};

/** Absolute KST expiry time, not a fragile countdown or the device's timezone. */
export function formatDraftExpiry(lastEditedAt: number, now = Date.now()): string {
  const expiry = new Date(lastEditedAt + DRAFT_TTL_MS);
  const calendar = dateParts(expiry);
  const today = dateParts(new Date(now));
  const tomorrow = dateParts(new Date(now + 86_400_000));
  const id = (d: ReturnType<typeof dateParts>) => d.year + '-' + d.month + '-' + d.day;
  const when = id(calendar) === id(today) ? '오늘' : id(calendar) === id(tomorrow) ? '내일'
    : Number(calendar.month) + '월 ' + Number(calendar.day) + '일';
  const parts = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit', hour12: true,
  }).formatToParts(expiry);
  const part = (name: string) => parts.find(item => item.type === name)?.value ?? '';
  return when + ' ' + part('dayPeriod') + ' ' + Number(part('hour')) + '시 ' + Number(part('minute')) + '분';
}

interface RawStore {
  read(): Promise<string | null>;
  write(value: string): Promise<void>;
  remove(): Promise<void>;
}

function createRawStore(native: boolean): RawStore {
  if (!native) return {
    async read() { return localStorage.getItem(REVIEW_KEY); },
    async write(value) { localStorage.setItem(REVIEW_KEY, value); },
    async remove() { localStorage.removeItem(REVIEW_KEY); },
  };

  // Bind the session to one Toss identity; if an account changes in-place, fail
  // closed rather than opening or writing the previous account's private draft.
  let originalHash: Promise<string> | undefined;
  const key = async () => {
    originalHash ??= User.getAnonymousKey().then(result => {
      if (result.type !== 'HASH' || !result.hash) throw Error('draft_identity_unavailable');
      return result.hash;
    });
    const original = await originalHash;
    const latest = await User.getAnonymousKey();
    if (latest.type !== 'HASH' || latest.hash !== original) throw Error('draft_identity_changed');
    return PREFIX + 'toss:' + original;
  };
  return {
    async read() { return Storage.getItem(await key()); },
    async write(value) { await Storage.setItem(await key(), value); },
    async remove() { await Storage.removeItem(await key()); },
  };
}

/** Serializes asynchronous native Storage calls, coalesces typing, prevents
 * stale pending writes from reviving a draft after discard or final save.
 */
export function createDraftAutosaver(native: boolean) {
  const store = createRawStore(native);
  let pending: WritingDraft | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let maxTimer: ReturnType<typeof setTimeout> | null = null;
  let generation = 0;
  let chain: Promise<void> = Promise.resolve();
  const cancelTimers = () => {
    if (idleTimer !== null) clearTimeout(idleTimer);
    if (maxTimer !== null) clearTimeout(maxTimer);
    idleTimer = null; maxTimer = null;
  };
  const flush = (): Promise<void> => {
    const snapshot = pending;
    if (!snapshot) return chain;
    pending = null;
    cancelTimers();
    const atGeneration = generation;
    chain = chain.catch(() => {}).then(async () => {
      if (atGeneration === generation) await store.write(JSON.stringify(snapshot));
    });
    return chain;
  };
  const schedule = (snapshot: WritingDraft) => {
    pending = snapshot;
    if (idleTimer !== null) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { void flush().catch(() => {}); }, DRAFT_IDLE_MS);
    if (maxTimer === null) maxTimer = setTimeout(() => { void flush().catch(() => {}); }, DRAFT_MAX_WAIT_MS);
  };
  const clear = (): Promise<void> => {
    generation += 1;
    pending = null;
    cancelTimers();
    chain = chain.catch(() => {}).then(() => store.remove());
    return chain;
  };
  const read = async (): Promise<WritingDraft | null> => {
    await flush().catch(() => {});
    const raw = await store.read();
    if (!raw) return null;
    let value: unknown;
    try { value = JSON.parse(raw); } catch { value = null; }
    if (isRecoverableDraft(value)) return value;
    await clear().catch(() => {});
    return null;
  };
  return { schedule, flush, clear, read };
}
