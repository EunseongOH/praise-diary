/** Shared local emulator setup. Fake users and fake diaries only. Emulator tokens do NOT prove real Toss sign-in. */
import { initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, inMemoryPersistence, initializeAuth, signInWithCustomToken } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, setLogLevel } from 'firebase/firestore';
import { makeDraftApi } from '../../backend/drafts/draft-api.mjs';
import { createDraftGateway } from '../../src/data/access/draftGateway';
import { FirestoreDiaryRepository } from '../../src/data/access/firestoreRepository';

export const PROJECT = 'demo-dajeongrok-local';
const FIRESTORE = process.env.FIRESTORE_EMULATOR_HOST, AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!FIRESTORE || !AUTH || process.env.GCLOUD_PROJECT !== PROJECT) {
  throw new Error(`Refusing to run: start with "npm run test:firebase" (emulators, project ${PROJECT}).`);
}
export const [host = '', port = ''] = FIRESTORE.split(':');
setLogLevel('silent'); // expected permission errors would print document paths

const admin = initializeAdminApp({ projectId: PROJECT }, 'tests');
/** Bypasses Security Rules, like the real server. Shared by every test file, so it stays open until the run ends. */
export const adminDb = getAdminFirestore(admin);
export const adminAuth = getAdminAuth(admin);

const apps: FirebaseApp[] = [];
export const closeClients = () => Promise.all(apps.splice(0).map(app => deleteApp(app)));

export function client(firestorePort = Number(port)) {
  const app = initializeApp({ projectId: PROJECT, apiKey: 'demo-key' }, `app-${Math.random()}`);
  apps.push(app);
  const auth = initializeAuth(app, { persistence: inMemoryPersistence });
  connectAuthEmulator(auth, `http://${AUTH}`, { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, host, firestorePort);
  return { auth, db };
}

export const ORIGIN = 'https://miniapp.example.test';
/** The server's clock. Device clocks never reach it. */
export const clock = { now: 0 };
export const kst = (time: string) => Date.parse(time + '+09:00');
export const api = makeDraftApi({
  db: adminDb, verifyIdToken: (token: string) => adminAuth.verifyIdToken(token), deleteAuthUser: (uid: string) => adminAuth.deleteUser(uid),
  allowedOrigins: [ORIGIN], now: () => clock.now,
  requestsPerMinute: Infinity, // tested on its own in draft-api.spec.ts
});
/** Runs the real gateway against the real handler, without a network. */
export const callApi = (url: string | URL | Request, init: RequestInit = {}) => api(new Request(String(url), {
  method: init.method, body: init.body, headers: { ...(init.headers as Record<string, string>), Origin: ORIGIN },
})) as Promise<Response>;

/** one device: emulator custom token -> Firebase ID token -> Security Rules and the draft API */
export async function device(uid: string, firestorePort?: number, { token = JSON.stringify({ uid }), handler = api }: {
  /** A custom token from the real sign-in code (makeFirebaseSessionIssuer); then `uid` is only a label. */
  token?: string;
  handler?: (request: Request) => Promise<Response>;
} = {}) {
  const c = client(firestorePort);
  const { user } = await signInWithCustomToken(c.auth, token);
  const gateway = createDraftGateway({
    baseUrl: 'https://api.example.test',
    request: (url, init = {}) => handler(new Request(String(url), { method: init.method, body: init.body,
      headers: { ...(init.headers as Record<string, string>), Origin: ORIGIN } })),
    getIdToken: () => c.auth.currentUser!.getIdToken(), isCurrentUser: () => c.auth.currentUser?.uid === user.uid,
  });
  return { ...c, uid: user.uid, gateway, repo: new FirestoreDiaryRepository(c.db, c.auth) };
}
export const code = (p: Promise<unknown>) => p.then(() => 'resolved', e => (e as { code?: string }).code ?? String(e));
