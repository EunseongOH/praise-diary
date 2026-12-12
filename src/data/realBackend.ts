/** The real build (VITE_BACKEND=firebase): Toss sign-in -> our auth server -> Firebase custom token -> the account.
 *
 *   User.createAnonymousKeyAuthCode()  one-time code from the Toss app (SDK 3.12.0, checked in its type declarations)
 *   POST VITE_AUTH_EXCHANGE_URL {code}  the server exchanges it with Toss over mTLS and returns a Firebase custom token
 *   signInWithCustomToken               in memory only: every start signs in again, so another Toss user never
 *                                       inherits this session
 *   connectBackend                      the same account check and loading as the emulator tests
 *
 * Every value here is public web configuration. Server secrets never use a VITE_ name. There is no fallback: if anything
 * is missing or fails, this throws and the app shows an error, never the sessionStorage demo.
 */
import { User } from '@apps-in-toss/web-framework';
import { initializeApp, type FirebaseApp } from 'firebase/app';
import { inMemoryPersistence, initializeAuth, signInWithCustomToken, type Auth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { createTossSessionClient } from './access/tossSessionClient';
import { connectBackend } from './connectBackend';
import { readRealConfig } from './realConfig';
import type { DiaryBackend } from './backend';
import { setAccountAnalytics } from '../analytics/events';

let firebase: { app: FirebaseApp; auth: Auth } | undefined;
export async function connectRealBackend(onAccountChanged: () => void): Promise<DiaryBackend> {
  const { apiKey, projectId, appId, authExchangeUrl, apiBaseUrl } = readRealConfig(import.meta.env);
  // Once per page: "try again" and starting again after a withdrawal sign in again on the same instance.
  firebase ??= (app => ({ app, auth: initializeAuth(app, { persistence: inMemoryPersistence }) }))(
    initializeApp({ apiKey, projectId, appId, authDomain: `${projectId}.firebaseapp.com` }));
  const { app, auth } = firebase;
  const session = await createTossSessionClient({
    serverUrl: authExchangeUrl,
    // A Toss app that never answers must not leave the app loading forever.
    createAuthCode: () => Promise.race([User.createAnonymousKeyAuthCode().then(({ code }) => code),
      new Promise<never>((_, reject) => { setTimeout(() => reject(Error('toss_code_timeout')), 10_000); })]),
  })();
  if (session.tokenType !== 'firebase_custom_token') throw Error('backend_session');
  await signInWithCustomToken(auth, session.token);
  return connectBackend({ auth, db: getFirestore(app), apiBaseUrl, onAccountChanged, onAnalyticsAllowed: setAccountAnalytics });
}
