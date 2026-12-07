/** 12-hour emergency draft recovery on this device: never a substitute for a confirmed diary save.
 * One new-diary draft, plus one edit draft per diary (by entryId, never by date).
 * No SDK import here, so the logic can be tested in Node. See draftStorage.ts for the real storage.
 */
import { makeId } from '../lib/id.ts';

export const DRAFT_TTL_MS = 12 * 60 * 60 * 1000;
export const DRAFT_IDLE_MS = 800;
export const DRAFT_MAX_WAIT_MS = 4_000;
const CLOCK_TOLERANCE_MS = 5 * 60_000;
/** Far above the 12,000 characters that can be saved: text that is too long must still be recoverable. */
const MAX_STORED_TEXT = 200_000;
const RETRY_MS = [2_000, 5_000, 15_000, 30_000];
export const retryDelay = (failures: number) => RETRY_MS[Math.min(Math.max(failures, 1), RETRY_MS.length) - 1]!;

export type DraftSlot = 'new-current' | `edit-${string}`;
export type DraftContent = { entryDate: string; title: string; body: string; referencePrompt?: string };
export type LocalDraftV2 = DraftContent & {
  schemaVersion: 2;
  /** New for every writing session. A new diary is saved with this same ID, so one draft can become only one diary. */
  draftId: string;
  /** This device's copy of the draft. Another device that continues the same draft gets its own. */
  writerId: string;
  /** The stored copy this one was made from, and may therefore replace. */
  previousWriterId?: string;
  /** The draft this one was split from after a conflict. */
  continuesDraftId?: string;
  mode: 'new' | 'edit';
  entryId?: string;
  baseRevision?: number;
  /** Device clock: for display and local expiry only, never proof of a date or of permission. */
  startedAtClient: number;
  lastEditedAtClient: number;
  clientChangeSeq: number;
  /** Server state. All zero until a verified account and a server are connected. */
  lastAckedChangeSeq: number;
  serverVersion: number;
  serverExpiresAt?: number;
  ownerEpoch: number;
  contentEpoch: number;
};
export const hasUnsyncedChanges = (d: LocalDraftV2) => d.clientChangeSeq > d.lastAckedChangeSeq;
/** The server's time is used only if the server has this exact text. */
export const draftExpiresAt = (d: LocalDraftV2) =>
  d.serverExpiresAt !== undefined && !hasUnsyncedChanges(d) ? d.serverExpiresAt : d.lastEditedAtClient + DRAFT_TTL_MS;

/** The diary being edited. Without one, the draft is for a new diary. */
export type DraftTarget = { id: string; revision: number };
export const slotFor = (target?: Pick<DraftTarget, 'id'>): DraftSlot => target ? `edit-${target.id}` : 'new-current';
export const slotOf = (draft: LocalDraftV2) => slotFor(draft.entryId ? { id: draft.entryId } : undefined);

export function newDraft(content: DraftContent, target?: DraftTarget, epochs = { ownerEpoch: 0, contentEpoch: 0 }): LocalDraftV2 {
  return {
    ...content, schemaVersion: 2, draftId: makeId(), writerId: makeId(),
    ...(target ? { mode: 'edit' as const, entryId: target.id, baseRevision: target.revision } : { mode: 'new' as const }),
    startedAtClient: 0, lastEditedAtClient: 0, clientChangeSeq: 0,
    lastAckedChangeSeq: 0, serverVersion: 0, ownerEpoch: epochs.ownerEpoch, contentEpoch: epochs.contentEpoch,
  };
}
/** Keeps this device's text as a separate draft that the server has not seen. The other version stays untouched. */
export function splitDraft(draft: LocalDraftV2): LocalDraftV2 {
  return { ...draft, draftId: makeId(), writerId: makeId(), previousWriterId: draft.writerId, continuesDraftId: draft.draftId,
    clientChangeSeq: 1, lastAckedChangeSeq: 0, serverVersion: 0, serverExpiresAt: undefined };
}
export const sameContent = (a: DraftContent, b: DraftContent) => a.entryDate === b.entryDate &&
  a.title === b.title && a.body === b.body && a.referencePrompt === b.referencePrompt;
/** Clearing the whole text is a real edit of an existing diary, but leaves nothing to restore in a new one. */
export const isWorthRestoring = (d: LocalDraftV2) =>
  d.mode === 'edit' || Boolean(d.title.trim() || d.body.trim() || d.referencePrompt);

const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isId = (value: unknown) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const isRecent = (at: unknown, now: number) => typeof at === 'number' && Number.isFinite(at) &&
  at <= now + CLOCK_TOLERANCE_MS && now < at + DRAFT_TTL_MS;
const isContent = (d: Partial<DraftContent>) =>
  typeof d.entryDate === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(d.entryDate) &&
  typeof d.body === 'string' && d.body.length <= MAX_STORED_TEXT &&
  typeof d.title === 'string' && d.title.length <= MAX_STORED_TEXT &&
  (d.referencePrompt === undefined || (typeof d.referencePrompt === 'string' && d.referencePrompt.length <= 500));

/** Valid, not expired, and stored for exactly this slot: another diary's draft is never returned. */
export function isRecoverableDraft(value: unknown, slot: DraftSlot, now = Date.now()): value is LocalDraftV2 {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const d = value as Partial<LocalDraftV2>;
  return d.schemaVersion === 2 && isId(d.draftId) && isId(d.writerId) && isContent(d) &&
    (d.mode === 'new'
      ? slot === 'new-current' && d.entryId === undefined
      : d.mode === 'edit' && isId(d.entryId) && slot === `edit-${d.entryId}` && isCount(d.baseRevision)) &&
    typeof d.startedAtClient === 'number' && Number.isFinite(d.startedAtClient) &&
    isCount(d.clientChangeSeq) && isCount(d.lastAckedChangeSeq) && isCount(d.serverVersion) &&
    isCount(d.ownerEpoch) && isCount(d.contentEpoch) && (d.serverExpiresAt === undefined || isCount(d.serverExpiresAt)) &&
    (d.previousWriterId === undefined || isId(d.previousWriterId)) &&
    (d.continuesDraftId === undefined || isId(d.continuesDraftId)) && isRecent(d.lastEditedAtClient, now);
}
function parseDraft(raw: string | null, slot: DraftSlot, now: number): LocalDraftV2 | null {
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return isRecoverableDraft(value, slot, now) ? value : null;
  } catch { return null; }
}
/** PR #18 stored one new-diary draft and only its last edit time. Its expiry must not move. */
function fromV1(raw: string | null, now: number): LocalDraftV2 | null {
  if (raw === null) return null;
  try {
    const d = JSON.parse(raw) as DraftContent & { version?: unknown; lastEditedAt: number };
    if (d.version !== 1 || !isContent(d) || !isRecent(d.lastEditedAt, now)) return null;
    const { entryDate, title, body, referencePrompt, lastEditedAt } = d;
    return { ...newDraft({ entryDate, title, body, referencePrompt }),
      startedAtClient: lastEditedAt, lastEditedAtClient: lastEditedAt, clientChangeSeq: 1 };
  } catch { return null; }
}

const dateParts = (date: Date) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const part = (name: string) => parts.find(item => item.type === name)?.value ?? '';
  return { year: part('year'), month: part('month'), day: part('day') };
};

/** Absolute KST expiry time, not a fragile countdown or the device's timezone. */
export function formatDraftExpiry(expiresAt: number, now = Date.now()): string {
  const expiry = new Date(expiresAt);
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

export interface RawStorage {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}
export type DraftStorage = {
  raw: RawStorage;
  /** Re-checked before every operation. Must reject if the account changed, so one account never reads another's draft. */
  scope(): Promise<string>;
  /** Only where the v1 draft is known to belong to the same scope. */
  migrateV1?: boolean;
};
const V1_PREFIX = 'dajeongrok:draft:v1:';
const V2_PREFIX = 'dajeongrok:draft:v2:';
export class DraftSlotOccupiedError extends Error {}
export type ClosingDraft = { slot: DraftSlot; draftId: string; ownerEpoch: number; contentEpoch: number };

export type DraftStore = ReturnType<typeof createDraftStore>;
/** All operations run one at a time, so a slow native write can never land after a later removal. */
export function createDraftStore({ raw, scope, migrateV1 = false }: DraftStorage, now: () => number = Date.now) {
  let chain: Promise<unknown> = Promise.resolve();
  const written = new Map<string, string>(); // key -> the writerId this app run last stored there
  const locked = <T>(work: (base: string, scopeId: string) => Promise<T>): Promise<T> => {
    const next = chain.then(async () => {
      const scopeId = await scope();
      return work(`${V2_PREFIX}${scopeId}:`, scopeId);
    });
    chain = next.catch(() => {});
    return next;
  };
  // Storage cannot list its keys. The index lets expired drafts and "delete all diaries" reach every slot.
  const readSlots = async (base: string): Promise<DraftSlot[]> => {
    try {
      const slots: unknown = JSON.parse(await raw.get(base + 'slots') ?? '[]');
      return Array.isArray(slots) ? slots.filter((s): s is DraftSlot => typeof s === 'string') : [];
    } catch (error) {
      if (error instanceof SyntaxError) return [];
      throw error;
    }
  };
  const writeSlots = (base: string, slots: DraftSlot[]) =>
    slots.length ? raw.set(base + 'slots', JSON.stringify(slots)) : raw.remove(base + 'slots');
  const drop = async (base: string, slot: DraftSlot) => {
    await raw.remove(base + slot);
    written.delete(base + slot);
    await writeSlots(base, (await readSlots(base)).filter(s => s !== slot));
  };
  const put = async (base: string, draft: LocalDraftV2, stillWanted: () => boolean) => {
    const slot = slotOf(draft), key = base + slot;
    if (written.get(key) !== draft.writerId) {
      // The slot may hold text that could not be read when writing started, even for this same draftId if it was
      // continued from the server. Never overwrite it unseen.
      const other = parseDraft(await raw.get(key), slot, now());
      if (other && ![draft.writerId, draft.previousWriterId].includes(other.writerId) && isWorthRestoring(other)) {
        throw new DraftSlotOccupiedError();
      }
      const slots = await readSlots(base);
      // Listed first: a crash here leaves an empty slot, never an unlisted private draft.
      if (!slots.includes(slot)) await writeSlots(base, [...slots, slot]);
    }
    if (!stillWanted()) return;
    await raw.set(key, JSON.stringify(draft));
    written.set(key, draft.writerId);
  };
  const readClosing = async (base: string): Promise<ClosingDraft[]> => {
    try {
      const closing: unknown = JSON.parse(await raw.get(base + 'closing') ?? '[]');
      return Array.isArray(closing) ? closing as ClosingDraft[] : [];
    } catch (error) {
      if (error instanceof SyntaxError) return [];
      throw error;
    }
  };

  return {
    /** Called only from the matching write or edit button. */
    read: (slot: DraftSlot): Promise<LocalDraftV2 | null> => locked(async (base, scopeId) => {
      for (const other of await readSlots(base)) {
        if (other === slot) continue;
        const text = await raw.get(base + other);
        if (!parseDraft(text, other, now())) await drop(base, other).catch(() => {});
      }
      const text = await raw.get(base + slot);
      const draft = parseDraft(text, slot, now());
      if (draft) return draft;
      if (text !== null) await drop(base, slot).catch(() => {});
      if (!migrateV1 || slot !== 'new-current') return null;
      const v1Text = await raw.get(V1_PREFIX + scopeId);
      if (v1Text === null) return null;
      const migrated = fromV1(v1Text, now());
      // The v1 copy is removed only after the v2 copy is saved.
      if (migrated) await put(base, migrated, () => true);
      await raw.remove(V1_PREFIX + scopeId).catch(() => {});
      return migrated;
    }),
    write: (draft: LocalDraftV2, stillWanted: () => boolean) => locked(base => put(base, draft, stillWanted)),
    /** With a draftId, removes the draft only if the slot still holds that draft. */
    remove: (slot: DraftSlot, draftId?: string) => locked(async base => {
      const stored = parseDraft(await raw.get(base + slot), slot, now());
      if (!draftId || !stored || stored.draftId === draftId) await drop(base, slot);
    }),
    /** "Delete all diaries" also deletes every draft. */
    clearAll: () => locked(async (base, scopeId) => {
      for (const slot of new Set<DraftSlot>(['new-current', ...await readSlots(base)])) await raw.remove(base + slot);
      if (migrateV1) await raw.remove(V1_PREFIX + scopeId);
      await raw.remove(base + 'slots');
      await raw.remove(base + 'closing');
      written.clear();
    }),
    /** Cancelled drafts that the server has not confirmed yet. IDs only, no text. */
    closing: () => locked(readClosing),
    addClosing: (draft: ClosingDraft) => locked(async base => {
      const others = (await readClosing(base)).filter(d => d.draftId !== draft.draftId);
      await raw.set(base + 'closing', JSON.stringify([...others, draft]));
    }),
    removeClosing: (draftId: string) => locked(async base => {
      const others = (await readClosing(base)).filter(d => d.draftId !== draftId);
      await (others.length ? raw.set(base + 'closing', JSON.stringify(others)) : raw.remove(base + 'closing'));
    }),
  };
}

export type DraftWriter = ReturnType<typeof createDraftWriter>;
/** Groups typing into occasional device writes for ONE draft. After release() or discard(), it never writes again. */
export function createDraftWriter(store: DraftStore, initial: LocalDraftV2, now: () => number = Date.now) {
  let draft = initial;
  let kept = initial.clientChangeSeq > 0; // an untouched writer never creates a draft
  let dirty = false, closed = false, failures = 0;
  let idleTimer: ReturnType<typeof setTimeout> | undefined, maxTimer: ReturnType<typeof setTimeout> | undefined;
  let lastWrite: Promise<void> = Promise.resolve();
  const cancelTimers = () => {
    clearTimeout(idleTimer); clearTimeout(maxTimer);
    idleTimer = maxTimer = undefined;
  };
  const flush = (): Promise<void> => {
    cancelTimers();
    if (!dirty || closed) return lastWrite;
    dirty = false;
    lastWrite = store.write(draft, () => !closed).then(() => { failures = 0; }, error => {
      if (!closed && !(error instanceof DraftSlotOccupiedError)) {
        dirty = true;
        failures++;
        maxTimer ??= setTimeout(flushQuietly, retryDelay(failures));
      }
      throw error;
    });
    return lastWrite;
  };
  const flushQuietly = () => { void flush().catch(() => {}); };
  const schedule = () => {
    if (!kept) return;
    dirty = true;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(flushQuietly, DRAFT_IDLE_MS);
    maxTimer ??= setTimeout(flushQuietly, DRAFT_MAX_WAIT_MS);
  };
  return {
    current: () => draft,
    /** Only a real change of content moves the 12-hour deadline. */
    update(content: DraftContent) {
      if (closed || sameContent(draft, content)) return;
      const at = now();
      draft = { ...draft, ...content, referencePrompt: content.referencePrompt,
        startedAtClient: draft.startedAtClient || at, lastEditedAtClient: at, clientChangeSeq: draft.clientChangeSeq + 1 };
      kept ||= isWorthRestoring(draft);
      schedule();
    },
    /** IDs and server state only. Not a user edit, so the deadline stays. */
    patch(change: Partial<Omit<LocalDraftV2, 'title' | 'body' | 'referencePrompt' | 'lastEditedAtClient'>>) {
      if (closed) return;
      draft = { ...draft, ...change };
      schedule();
    },
    flush,
    /** Leaves the writer but keeps the draft for later. */
    async release() {
      try { await flush(); } finally { closed = true; cancelTimers(); }
    },
    /** Explicit cancel, or the diary was saved: this draft only. */
    discard() {
      closed = true; cancelTimers();
      return store.remove(slotOf(draft), draft.draftId);
    },
  };
}
