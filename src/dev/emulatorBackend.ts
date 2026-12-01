/** LOCAL EMULATOR TESTS ONLY (VITE_DRAFT_SYNC_EMULATOR=1). Any user name can sign in here, so it is left out of every
 * other build. The "demo-" project cannot reach a real Firebase project. Never enter a real diary.
 */
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, inMemoryPersistence, initializeAuth, onAuthStateChanged, signInWithCustomToken } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { createDraftGateway } from '../data/access/draftGateway';
import { FirestoreDiaryRepository } from '../data/access/firestoreRepository';
import type { EntryRecord } from '../data/access/contract';
import type { DiaryBackend } from '../data/backend';

export async function connectEmulatorBackend(onAccountChanged: () => void): Promise<DiaryBackend> {
  const app = initializeApp({ projectId: 'demo-dajeongrok-local', apiKey: 'demo-key' });
  // In memory only: every start signs in again before anything private is shown.
  const auth = initializeAuth(app, { persistence: inMemoryPersistence });
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  const signIn = (uid: string) => signInWithCustomToken(auth, JSON.stringify({ uid }));
  Object.assign(window, { emulatorSignIn: signIn });

  const { user: { uid } } = await signIn(new URLSearchParams(window.location.search).get('emulatorUser') ?? 'A');
  const isCurrentUser = () => auth.currentUser?.uid === uid;
  let clockOffset = 0;
  const gateway = createDraftGateway({ baseUrl: 'http://127.0.0.1:4180', isCurrentUser, getIdToken: () => auth.currentUser!.getIdToken(),
    onServerTime: serverNow => { clockOffset = serverNow - Date.now(); } });
  const repository = new FirestoreDiaryRepository(db, auth);
  const { ownerEpoch, contentEpoch, earliestEntryDate } = await gateway.getAccount();
  const { boundaryHour } = await repository.getPreferences();
  // ponytail: loads every diary, which is fine for a few test diaries. The real app must load one month at a time.
  const entries: EntryRecord[] = [];
  for (let cursor: string | null = null, first = true; first || cursor; first = false) {
    const page: Awaited<ReturnType<typeof repository.listArchivePage>> = await repository.listArchivePage({ limit: 100, cursor });
    entries.push(...page.items);
    cursor = page.nextCursor;
  }
  if (!isCurrentUser()) throw Error('The account changed during sign-in.');
  onAuthStateChanged(auth, () => { if (!isCurrentUser()) onAccountChanged(); });

  return {
    gateway, epochs: { ownerEpoch, contentEpoch }, earliestEntryDate, now: () => Date.now() + clockOffset,
    onAccountChanged, entries, boundaryHour,
    async scope() {
      if (!isCurrentUser()) throw Error('draft_identity_changed');
      return `uid:${uid}`;
    },
    getEntry: id => repository.getEntry(id),
    async saveBoundaryHour(hour) {
      const { revision } = await repository.getPreferences();
      await repository.updatePreferences({ expectedRevision: revision, patch: { boundaryHour: hour } });
    },
  };
}
