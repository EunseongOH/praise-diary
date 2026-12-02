import type { AccountEpochs, DraftSyncGateway, EntryRecord, ReflectionRecord, UserPreferences } from './access/contract.ts';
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
  deleteEntry: (id: string, expectedRevision: number) => Promise<boolean>;
  deleteAll: () => Promise<void>;
  reflectionStore: Pick<FirestoreDiaryRepository, 'saveReflection' | 'deleteReflection'>;
};
