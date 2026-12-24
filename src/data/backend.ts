import type { AccountEpochs, ArchiveSearchPage, ArchiveSearchRequest, DraftSyncGateway, EntryIndex, EntryRecord, NoticeState, ReflectionRecord, SupportInput, SupportTicket, TrashedEntry, UserPreferences, WithdrawReason } from './access/contract.ts';
import type { FirestoreDiaryRepository } from './access/firestoreRepository.ts';
import type { ArtworkChoices, MonthId } from './types.ts';
import type { ReminderGateway } from './access/reminderGateway.ts';

/** What this account has already seen. Stored per account on the server (artworkSeen), never per device. */
export type AccountVisit = {
  first: boolean; month: boolean; homeHint: boolean;
  mark: (kind: 'first' | 'month' | 'home') => Promise<void>;
};
/** Every diary of what was asked for, with each one's number of reflections (from the text-free index). */
export type LoadedEntries = { entries: EntryRecord[]; counts: Map<string, number> };

/** Everything the app needs from ONE verified account. Create it only after sign-in and the account check succeed.
 * Diaries are read per screen: a month (home, artwork), a day (calendar), a page (all diaries), or everything (search,
 * collection). Reflections are read when their diary is opened. */
export type DiaryBackend = {
  gateway: DraftSyncGateway;
  epochs: AccountEpochs;
  /** From the server: the first date a new diary may have. null = unknown, so no new diary can be written. */
  earliestEntryDate: string | null;
  /** The server's time, in milliseconds. */
  now: () => number;
  /** Device storage name for this account. Must reject once another user is signed in. */
  scope: () => Promise<string>;
  /** Must hide every private screen at once and clear all memory, including artwork made from diary text. Also used after
   * "delete all", so the app starts again from the server. */
  onAccountChanged: () => void;
  preferences: UserPreferences;
  /** Only available when the real notification endpoint and approved template are configured. */
  reminder?:ReminderGateway;
  visit: AccountVisit;
  /** Months that offer several artworks: what this account has chosen. A choice never changes. */
  artworkChoices: ArtworkChoices;
  /** Resolves with the choice in force: one made earlier on another device wins. Rejects if it was not saved. */
  chooseArtwork: (month: MonthId, artworkKey: string) => Promise<string>;
  /** The month on the home screen at start, already loaded: its diaries and their reflection counts. */
  startMonth: MonthId;
  entries: EntryRecord[];
  counts: Map<string, number>;
  /** How many diaries the account has, at start. */
  entryTotal: number;
  /** The privacy notice to confirm before saving. */
  readonly notice: NoticeState;
  /** Server-backed user questions and future artwork proposals, not a public message board. */
  submitSupport?: (input: SupportInput) => Promise<{ id: string; duplicate: boolean; serverNow: number }>;
  listSupport?: () => Promise<SupportTicket[]>;
  confirmNotice: () => Promise<void>;
  /** Diaries dated from..to, inclusive. */
  /** withCounts: false when the reflection counts are already known (the whole index was read). */
  loadRange: (from: string, to: string, withCounts?: boolean) => Promise<LoadedEntries>;
  /** The calendar: which days of a month have diaries, without any text. */
  loadDays: (month: MonthId) => Promise<EntryIndex[]>;
  /** Newest first. nextCursor null = the last page. */
  /** `known`: diaries whose reflection count the app already has, so their index is not read again. */
  loadArchivePage: (cursor: string | null, limit: number, known: ReadonlySet<string>) => Promise<LoadedEntries & { nextCursor: string | null }>;
  loadAll: () => Promise<LoadedEntries>;
  /** Archive search on the server: title, text and reflections. Fills up to request.limit, or to the last diary. */
  searchArchive: (request: ArchiveSearchRequest, wanted?: () => boolean) => Promise<ArchiveSearchPage>;
  /** Every diary's id and date, without text: rediscovery draws from it. */
  listIndex: () => Promise<EntryIndex[]>;
  listReflections: (entryId: string) => Promise<ReflectionRecord[]>;
  /** Firestore documents this device has read, for cost checks. */
  readCount: () => number;
  getEntry: (id: string) => Promise<EntryRecord | null>;
  saveBoundaryHour: (hour: number) => Promise<void>;
  /** Saved on the server before the screen changes. Never boundaryHour (see saveBoundaryHour). */
  savePreferences: (patch: Partial<Pick<UserPreferences, 'reducedMotion' | 'rediscoverUnlockedAt' | 'postGoalCopyCounter'>>) => Promise<void>;
  /** To the trash for 7 days, with its reflections. */
  deleteEntry: (id: string, expectedRevision: number) => Promise<boolean>;
  listTrash: () => Promise<TrashedEntry[]>;
  /** The restored diary and its reflections, read again from the server. */
  restoreEntry: (id: string) => Promise<{ entry: EntryRecord; reflections: ReflectionRecord[] }>;
  purgeTrashed: (id: string) => Promise<void>;
  deleteAll: () => Promise<void>;
  /** Closes the account and deletes everything on the server. Afterwards this backend must not be used again. */
  withdraw: (reason: WithdrawReason) => Promise<void>;
  reflectionStore: Pick<FirestoreDiaryRepository, 'saveReflection' | 'deleteReflection'>;
};
