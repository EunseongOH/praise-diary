/** Builds the app's backend for ONE signed-in Firebase user. Shared by the real Toss build and the emulator tests, so
 * both run the same code after sign-in. Nothing private is returned before the account check has finished.
 */
import { onAuthStateChanged, type Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import { createDraftGateway } from './access/draftGateway';
import { FirestoreDiaryRepository } from './access/firestoreRepository';
import type { EntryRecord } from './access/contract';
import type { DiaryBackend } from './backend';
import { SERVICE_START, monthOf, serviceDate } from '../lib/date';

export async function connectBackend({ auth, db, apiBaseUrl, onAccountChanged }: {
  auth: Auth; db: Firestore; apiBaseUrl: string; onAccountChanged: () => void;
}): Promise<DiaryBackend> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw Error('not_signed_in');
  const isCurrentUser = () => auth.currentUser?.uid === uid;
  let clockOffset = 0;
  const gateway = createDraftGateway({ baseUrl: apiBaseUrl, isCurrentUser, getIdToken: () => auth.currentUser!.getIdToken(),
    onServerTime: serverNow => { clockOffset = serverNow - Date.now(); } });
  const repository = new FirestoreDiaryRepository(db, auth);
  // Joins on the first call. Its time comes from the server, never from this device.
  const { ownerEpoch, contentEpoch, earliestEntryDate } = await gateway.getAccount();
  const epochs = { ownerEpoch, contentEpoch };
  const now = () => Date.now() + clockOffset;
  const preferences = await repository.getPreferences();
  // ponytail: loads every diary, as the emulator tests did. Load one month at a time once accounts grow.
  const entries: EntryRecord[] = [];
  for (let cursor: string | null = null, first = true; first || cursor; first = false) {
    const page: Awaited<ReturnType<typeof repository.listArchivePage>> = await repository.listArchivePage({ limit: 100, cursor });
    entries.push(...page.items);
    cursor = page.nextCursor;
  }
  const reflections = await repository.listAllReflections();
  const joinMonth = monthOf(earliestEntryDate ?? SERVICE_START);
  const keys = { first: `${joinMonth}/first-visit`, home: `${joinMonth}/home-hint`,
    month: `${monthOf(serviceDate(new Date(now()), preferences.boundaryHour))}/entry-intro` };
  const [first, homeHint, month] = await Promise.all([
    repository.hasSeenArtwork(keys.first), repository.hasSeenArtwork(keys.home), repository.hasSeenArtwork(keys.month)]);
  if (!isCurrentUser()) throw Error('The account changed during sign-in.');
  onAuthStateChanged(auth, () => { if (!isCurrentUser()) onAccountChanged(); });

  // One preference write at a time, each on the newest server copy: a quick second change must not be refused.
  let preferenceWrites = Promise.resolve();
  return {
    gateway, epochs, earliestEntryDate, now, onAccountChanged, entries, reflections, preferences,
    visit: { first, month, homeHint, mark: kind => repository.markArtworkSeen(keys[kind]) },
    async scope() {
      if (!isCurrentUser()) throw Error('draft_identity_changed');
      return `uid:${uid}`;
    },
    getEntry: id => repository.getEntry(id),
    saveBoundaryHour: hour => gateway.saveBoundaryHour({ boundaryHour: hour, ...epochs }),
    savePreferences: patch => {
      const write = preferenceWrites.then(async () => {
        const { revision } = await repository.getPreferences();
        await repository.updatePreferences({ expectedRevision: revision, patch });
      });
      preferenceWrites = write.catch(() => {});
      return write;
    },
    deleteEntry: (id, expectedRevision) => gateway.deleteEntry(id, { expectedRevision, ...epochs }),
    listTrash: () => gateway.listTrash(),
    async restoreEntry(id) {
      await gateway.restoreEntry(id, epochs);
      const [entry, notes] = await Promise.all([repository.getEntry(id), repository.listReflections(id)]);
      if (!entry) throw Error('entry_missing');
      return { entry, reflections: notes };
    },
    purgeTrashed: async id => { await gateway.purgeTrashed(id, epochs); },
    deleteAll: async () => { await gateway.deleteAll(epochs); },
    withdraw: () => gateway.withdraw(epochs),
    reflectionStore: repository,
  };
}
