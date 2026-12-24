import type { DraftContent, DraftSlot } from '../draftRecovery.ts';
import type { DiaryEntry, DiaryReflection, MonthId } from '../types.ts';

/** Data contracts are Firebase/Supabase independent. All IDs are stable across migrations.
 * An authenticated adapter MUST derive ownership from verified auth, not from user input.
 */
export type EntryRecord = DiaryEntry & { updatedAt: string; revision: number };
export type ReflectionRecord = DiaryReflection & { revision: number };
export type EntryDraft = DiaryEntry;
export type EntryEdit = {
  id: string;
  expectedRevision: number;
  body: string;
  title?: string;
  referencePrompt?: string;
};
export type EntryIndex = {
  id: string;
  entryDate: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
  reflectionCount: number;
  /** Count this diary's date as a record, but not as a day of its month's artwork. */
  artworkExcluded?: true;
};
export type CursorPage<T> = { items: T[]; nextCursor: string | null };
export type PageRequest = { limit: number; cursor?: string | null };
export type UserPreferences = {
  boundaryHour: number;
  reducedMotion: boolean;
  rediscoverUnlockedAt: string | null;
  postGoalCopyCounter: number;
  revision: number;
};
export type PreferencesEdit = {
  expectedRevision: number;
  patch: Partial<Pick<UserPreferences, 'boundaryHour' | 'reducedMotion' | 'rediscoverUnlockedAt' | 'postGoalCopyCounter'>>;
};

/** Frontends must not pass a userId/ownerId to any method.
 * Server and database authorization rules remain mandatory for real adapters.
 */
export interface DiaryRepository {
  listMonth(month: MonthId): Promise<EntryRecord[]>;
  listArchivePage(request: PageRequest): Promise<CursorPage<EntryRecord>>;
  listYearIndex(year: number): Promise<EntryIndex[]>;
  getEntry(id: string): Promise<EntryRecord | null>;
  createEntry(draft: EntryDraft): Promise<EntryRecord>;
  updateEntry(edit: EntryEdit): Promise<EntryRecord>;
  deleteEntry(id: string, expectedRevision: number): Promise<boolean>;
  listReflections(entryId: string): Promise<ReflectionRecord[]>;
  saveReflection(reflection: DiaryReflection, expectedRevision?: number): Promise<ReflectionRecord>;
  deleteReflection(entryId: string, reflectionId: string): Promise<boolean>;
  getPreferences(): Promise<UserPreferences>;
  updatePreferences(edit: PreferencesEdit): Promise<UserPreferences>;
  hasSeenArtwork(artworkKey: string): Promise<boolean>;
  markArtworkSeen(artworkKey: string): Promise<void>;
  /** month → artworkKey, for months that offer several artworks. Unchecked: use validChoices(). */
  listArtworkChoices(): Promise<Record<string, string>>;
  /** Made once and never changed. Resolves with the choice that is in force: an earlier one (another device) wins. */
  chooseArtwork(month: MonthId, artworkKey: string): Promise<string>;
}

/** unavailable = offline / timeout: a write may or may not have reached the server, so never show it as saved. */
export type DiaryAccessErrorCode = 'invalid' | 'conflict' | 'not_found' | 'unauthorized' | 'unavailable';
export class DiaryAccessError extends Error {
  readonly code: DiaryAccessErrorCode;
  constructor(code: DiaryAccessErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = 'DiaryAccessError';
  }
}

/** Server copies of unfinished drafts, and the only way to save a new diary. Provider independent.
 * A draft saved on the server is NOT a diary: only a CommitReceipt means the diary was saved.
 */
export type AccountEpochs = { ownerEpoch: number; contentEpoch: number };
export type SupportInput = { requestId: string; kind: 'question' | 'artwork'; message: string; month?: MonthId };
export type SupportTicket = {
  id: string; kind: 'question' | 'artwork'; message: string; month?: MonthId;
  createdAt: number; status: 'received' | 'answered'; reply: string | null; repliedAt: number | null;
};
export type CommitReceipt = {
  entryId: string; revision: number; entryDate: string; createdAt: string; updatedAt: string;
  mutationId: string; writerId: string; changeSeq: number;
  /** Decided by the server: this diary's month had already closed, so this save did not change its artwork. */
  artworkClosed: boolean;
};
/** The server issues a session only after checking the date. It also expires, so it is checked again on every save. */
export type BeginDraftRequest = AccountEpochs & {
  draftId: string; entryDate: string;
} & ({ mode: 'new' } | { mode: 'edit'; entryId: string; baseRevision: number });
type DraftWrite = AccountEpochs & DraftContent & {
  draftId: string; sessionId: string; writerId: string; mutationId: string; clientChangeSeq: number;
};
export type PutDraftRequest = DraftWrite & { expectedServerVersion: number };
export type CommitEntryRequest = DraftWrite & { knownServerVersion: number };
/** Times are server times in milliseconds. */
export type PutDraftResult = { serverVersion: number; ackedChangeSeq: number; expiresAt: number; serverNow: number };
export type ServerDraft = DraftContent & {
  draftId: string; sessionId: string; mode: 'new' | 'edit'; entryId?: string; baseRevision?: number;
  serverVersion: number; lastWriterId: string; lastChangeSeq: number;
  startedAt: number; acceptedEditAt: number; expiresAt: number;
};
export type DraftLookup = AccountEpochs & {
  serverNow: number;
  draft: ServerDraft | null;
  /** The state of the draftId that was asked about. null = the server has never seen it. */
  session: { status: 'active' | 'expired' | 'closed' } | { status: 'committed'; commit: CommitReceipt } | null;
};
export interface DraftSyncGateway {
  /** The first call after sign-in also records when the user joined. earliestEntryDate is the first date a new diary may
   * have. null = the join time is unknown, so no new diary can be written. */
  getAccount(): Promise<AccountEpochs & { earliestEntryDate: string | null; serverNow: number; notice: NoticeState;
    /** false = the operator stopped usage statistics for this account on request. Missing (older server) = not allowed. */
    analyticsAllowed?: boolean }>;
  submitSupport(input: SupportInput): Promise<{ id: string; duplicate: boolean; serverNow: number }>;
  listSupport(): Promise<{ items: SupportTicket[]; serverNow: number }>;
  /** After a withdrawal, getAccount fails with 'withdrawn' until the user chooses to start again here, with nothing. */
  rejoin(): Promise<AccountEpochs>;
  /** Records, with the server's time, that the user saw this version of the privacy notice. */
  confirmNotice(request: AccountEpochs & { version: string }): Promise<void>;
  beginDraft(request: BeginDraftRequest): Promise<{ sessionId: string }>;
  getDraft(slot: DraftSlot, draftId?: string): Promise<DraftLookup>;
  putDraft(slot: DraftSlot, request: PutDraftRequest): Promise<PutDraftResult>;
  closeDraft(slot: DraftSlot, request: AccountEpochs & { draftId: string; reason: 'discard' | 'replace' }): Promise<void>;
  commitEntry(request: CommitEntryRequest): Promise<CommitReceipt>;
  getCommitStatus(mutationId: string): Promise<CommitReceipt | null>;
  /** Months that the old boundary had already closed stay closed. */
  saveBoundaryHour(request: AccountEpochs & { boundaryHour: number }): Promise<void>;
  /** Moves a diary to the trash for 7 days and removes its edit draft. Its reflections stay with it. false: it was already gone. */
  deleteEntry(entryId: string, request: AccountEpochs & { expectedRevision: number }): Promise<boolean>;
  /** Trashed diaries that have not expired, newest deletion first. */
  listTrash(): Promise<TrashedEntry[]>;
  /** Back with its own date, text and reflections. 'expired' after 7 days, 'entry_missing' if it is no longer there. */
  restoreEntry(entryId: string, request: AccountEpochs): Promise<{ revision: number }>;
  /** Removes it and its reflections for good. false: it was already gone. */
  purgeTrashed(entryId: string, request: AccountEpochs): Promise<boolean>;
  /** Deletes every diary, reflection and draft. Returns the new epochs; every older draft is refused from now on. */
  deleteAll(request: AccountEpochs): Promise<AccountEpochs>;
  /** Closes the account and deletes all of its data and its sign-in. The reason is optional and kept without the user. */
  withdraw(request: AccountEpochs & WithdrawReason): Promise<void>;
  /** One step of an archive search (POST /archive/search). Entries come as stored, to be checked with
   * fromFirestoreDocument. Fewer than `limit` items with a cursor: the server stopped early, ask again from there. */
  searchArchive(request: ArchiveSearchRequest & AccountEpochs): Promise<{ items: (Omit<ArchiveSearchItem, 'entry'> & { entry: { id: string } & Record<string, unknown> })[]; nextCursor: string | null }>;
}
/** The query travels only in a request body, never in a URL, log or storage. Empty only with withReflection. */
export type ArchiveSearchRequest = { query: string; withReflection: boolean; scopeMonth?: string; cursor: string | null; limit: number };
/** Where a result matched. A reflection match carries a few words of that reflection. */
export type ArchiveMatch = { field: 'title' | 'body' } | { field: 'reflection'; snippet: string };
/** match null: no query (only the reflection filter). */
export type ArchiveSearchItem = { entry: EntryRecord; reflectionCount: number; match: ArchiveMatch | null };
/** nextCursor null: every diary has been checked. */
export type ArchiveSearchPage = { items: ArchiveSearchItem[]; nextCursor: string | null };
/** required: the version every account must confirm before saving (null: none). confirmed: what this account confirmed. */
export type NoticeState = { required: string | null; confirmed: string | null };
export const WITHDRAW_REASONS = ['rarely_used', 'hard_to_keep', 'inconvenient', 'missing_features', 'privacy', 'other', 'no_answer'] as const;
/** No reasonCode = left without answering. reasonDetail only with 'other', at most 200 characters. */
export type WithdrawReason = { reasonCode?: (typeof WITHDRAW_REASONS)[number] | 'skipped'; reasonDetail?: string };
export type TrashedEntry = {
  entryId: string; entryDate: string; title: string;
  /** The first 80 characters of the text, to recognise it. */
  preview: string; revision: number;
  /** Server times in milliseconds. */
  deletedAt: number; purgeAt: number;
};
const DRAFT_ERRORS = [
  'unauthorized', 'rate_limited', 'invalid', 'date_not_allowed', 'conflict',
  /** Another device saved a newer version of this draft, or a different draft in this slot. Keep both. */
  'version_conflict', 'slot_conflict',
  /** The saved diary being edited changed, or was deleted. */
  'revision_changed', 'entry_missing',
  /** This draft can never be written again. epoch_changed: all diaries were deleted or the account was closed. */
  'closed', 'committed', 'expired', 'epoch_changed',
  /** The account was closed. Only rejoin() starts it again. */
  'withdrawn',
  /** The privacy notice must be confirmed (again) before saving. notice_changed: the version on screen is not current. */
  'notice_required', 'notice_changed',
  /** No clear answer. The write may or may not have reached the server, so never show it as saved. */
  'unavailable',
  /** Search: too much searched in the last minute (try again later), or a cursor from an older search (search again). */
  'search_limit', 'search_expired',
] as const;
export type DraftErrorCode = (typeof DRAFT_ERRORS)[number];
export const isDraftErrorCode = (value: unknown): value is DraftErrorCode => (DRAFT_ERRORS as readonly unknown[]).includes(value);
export class DraftSyncError extends Error {
  readonly code: DraftErrorCode;
  /** Only with 'committed'. */
  readonly commit?: CommitReceipt;
  constructor(code: DraftErrorCode, commit?: CommitReceipt) {
    super(code);
    this.name = 'DraftSyncError';
    this.code = code;
    this.commit = commit;
  }
}

/** No private details in the year index. Metadata only, never body or title. */
export function makeEntryIndex(entry: EntryRecord, reflectionCount: number): EntryIndex {
  const { id, entryDate, createdAt, updatedAt, revision, artworkExcluded } = entry;
  return { id, entryDate, createdAt, updatedAt, revision, reflectionCount, ...(artworkExcluded ? { artworkExcluded } : {}) };
}
