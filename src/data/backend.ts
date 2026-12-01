import type { AccountEpochs, DraftSyncGateway, EntryRecord } from './access/contract.ts';

/** Everything the app needs from ONE verified account. Create it only after sign-in and the account check succeed.
 * The normal app has none yet: real Toss sign-in is still unverified.
 */
export type DiaryBackend = {
  gateway: DraftSyncGateway;
  epochs: AccountEpochs;
  /** Device storage name for this account. Must reject once another user is signed in. */
  scope: () => Promise<string>;
  /** Must hide every private screen at once and clear all memory, including artwork made from diary text. */
  onAccountChanged: () => void;
  entries: EntryRecord[];
  boundaryHour: number;
  getEntry: (id: string) => Promise<EntryRecord | null>;
  saveBoundaryHour: (hour: number) => Promise<void>;
};
