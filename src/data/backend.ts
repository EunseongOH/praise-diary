import type { AccountEpochs, DraftSyncGateway, EntryRecord, ReflectionRecord, TrashedEntry, UserPreferences } from './access/contract.ts';
import type { FirestoreDiaryRepository } from './access/firestoreRepository.ts';

/** What this account has already seen. Stored per account on the server (artworkSeen), never per device. */
export type AccountVisit = {
  first: boolean; month: boolean; homeHint: boolean;
  mark: (kind: 'first' | 'month' | 'home') => Promise<void>;
};

/** Everything the app needs from ONE verified account. Create it only after sign-in and the account check succeed. */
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
  entries: EntryRecord[];
  reflections: ReflectionRecord[];
  preferences: UserPreferences;
  visit: AccountVisit;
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
  withdraw: () => Promise<void>;
  reflectionStore: Pick<FirestoreDiaryRepository, 'saveReflection' | 'deleteReflection'>;
};
