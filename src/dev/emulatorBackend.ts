/** LOCAL EMULATOR TESTS ONLY (VITE_DRAFT_SYNC_EMULATOR=1). Any user name can sign in here, so it is left out of every
 * other build. The "demo-" project cannot reach a real Firebase project. Never enter a real diary.
 * After sign-in it runs the same code as the real Toss build (connectBackend).
 */
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, inMemoryPersistence, initializeAuth, signInWithCustomToken, type Auth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';
import { connectBackend } from '../data/connectBackend';
import type { DiaryBackend } from '../data/backend';

let emulator: { auth: Auth; db: Firestore } | undefined;
export async function connectEmulatorBackend(onAccountChanged: () => void): Promise<DiaryBackend> {
  emulator ??= (() => {
    const app = initializeApp({ projectId: 'demo-dajeongrok-local', apiKey: 'demo-key' });
    // In memory only: every start signs in again before anything private is shown.
    const auth = initializeAuth(app, { persistence: inMemoryPersistence });
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    const db = getFirestore(app);
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    return { auth, db };
  })();
  const { auth, db } = emulator;
  const signIn = (uid: string) => signInWithCustomToken(auth, JSON.stringify({ uid }));
  Object.assign(window, { emulatorSignIn: signIn });
  await signIn(new URLSearchParams(window.location.search).get('emulatorUser') ?? 'A');
  const backend = await connectBackend({ auth, db, apiBaseUrl: 'http://127.0.0.1:4180', onAccountChanged });
  Object.assign(window, { backendReads: backend.readCount });
  return backend;
}
