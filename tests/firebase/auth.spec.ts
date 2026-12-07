/**
 * Local only: mock Toss mTLS server + real firebase-admin + Auth/Firestore emulators, with fake users.
 * The emulator accepts unsigned tokens, so this does NOT prove real Toss sign-in or production token signing.
 */
import { test, expect } from '@playwright/test';
import { deleteApp as deleteAdminApp, initializeApp as initializeAdminApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, inMemoryPersistence, initializeAuth, signInWithCustomToken } from 'firebase/auth';
import { collection, connectFirestoreEmulator, getDocs, getFirestore, setLogLevel } from 'firebase/firestore';
import { createTossSessionClient } from '../../src/data/access/tossSessionClient';
import { createAuthService } from '../../backend/auth/auth-service.mjs';
import { startMockToss } from '../../backend/auth/testing/mock-toss.mjs';

const PROJECT = 'demo-dajeongrok-local';
const FIRESTORE = process.env.FIRESTORE_EMULATOR_HOST, AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!FIRESTORE || !AUTH || process.env.GCLOUD_PROJECT !== PROJECT) {
  throw new Error(`Refusing to run: start with "npm run test:firebase" (emulators, project ${PROJECT}).`);
}
setLogLevel('silent');

test('Toss code -> mTLS -> custom token -> Firebase sign-in: each user reaches only their own path', async () => {
  const toss = await startMockToss();
  const admin = initializeAdminApp({ projectId: PROJECT }, 'auth-spec');
  const apps: ReturnType<typeof initializeApp>[] = [];
  try {
    const origin = 'https://miniapp.example.test';
    const handle = createAuthService({
      auth: getAdminAuth(admin), db: getAdminFirestore(admin), exchangeOptions: { url: toss.url, ca: toss.ca.cert },
      env: { TOSS_MTLS_CERT: toss.client.cert, TOSS_MTLS_PRIVATE_KEY: toss.client.key,
        AUTH_UID_PEPPER: 'mock-pepper-used-only-in-this-test-0123456789', AUTH_ALLOWED_ORIGINS: origin },
    });
    const signIn = async (code: string) => {
      const session = await createTossSessionClient({
        createAuthCode: async () => code, serverUrl: 'https://auth.example.test/session',
        // redirect is a browser fetch option that the in-process handler does not need
        request: async (url, init) => handle(new Request(String(url), { method: init?.method, body: init?.body,
          headers: { ...(init?.headers as Record<string, string>), Origin: origin } })),
      })();
      const app = initializeApp({ projectId: PROJECT, apiKey: 'demo-key' }, `auth-${Math.random()}`);
      apps.push(app);
      const auth = initializeAuth(app, { persistence: inMemoryPersistence });
      connectAuthEmulator(auth, `http://${AUTH}`, { disableWarnings: true });
      const { user } = await signInWithCustomToken(auth, session.token);
      const db = getFirestore(app);
      const [host = '', port = ''] = FIRESTORE.split(':');
      connectFirestoreEmulator(db, host, Number(port));
      return { user, read: (uid: string) => getDocs(collection(db, `users/${uid}/entries`)).then(() => 'allowed', e => e.code as string) };
    };

    const usedCode = toss.issueCode('anon-A');
    const a = await signIn(usedCode), again = await signIn(toss.issueCode('anon-A')), b = await signIn(toss.issueCode('anon-B'));
    expect(a.user.uid).toMatch(/^u_[0-9a-f]{64}$/);
    expect(again.user.uid).toBe(a.user.uid);
    expect(b.user.uid).not.toBe(a.user.uid);

    const idToken = await getAdminAuth(admin).verifyIdToken(await a.user.getIdToken());
    expect([idToken.uid, idToken.firebase.sign_in_provider]).toEqual([a.user.uid, 'custom']);
    expect(JSON.stringify(idToken)).not.toContain('anon-A');

    expect(await a.read(a.user.uid)).toBe('allowed');
    expect(await a.read(b.user.uid)).toBe('permission-denied');
    expect(await b.read(a.user.uid)).toBe('permission-denied');
    await expect(signIn(usedCode)).rejects.toThrow('사용자 인증을 완료하지 못했어요');
  } finally {
    await Promise.all([...apps.map(app => deleteApp(app)), deleteAdminApp(admin), toss.close()]);
  }
});
