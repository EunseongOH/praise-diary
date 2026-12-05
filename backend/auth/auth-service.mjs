/** Server only, NOT deployed. Connects the whole sign-in:
 *   one-time Toss code -> mTLS exchange -> verified anonKey -> HMAC user ID -> Firebase custom token
 *
 * Secrets arrive as environment variables that the host fills from Google Cloud Secret Manager. They are never read
 * from the repository, and must never use a VITE_ name: Vite copies those into the public app bundle.
 */
import { makeTossAnonymousBridge } from './toss-anonymous-bridge.mjs';
import { createTossMtlsExchange } from './toss-mtls-exchange.mjs';
import { deriveAppUserId, generationUid } from './verified-user-id.mjs';

const APP_ID = 'dajeongrok';
const CUSTOM_TOKEN_LIFETIME_MS = 60 * 60 * 1000; // fixed by Firebase

/** `auth` is firebase-admin Auth, `db` firebase-admin Firestore. Only a subject verified by the mTLS exchange may reach
 * this function. One read per sign-in: the generation, raised when the account is closed (see generationUid). */
export function makeFirebaseSessionIssuer({ auth, db, secretPepper, now = Date.now }) {
  return async ({ subject }) => {
    const base = await deriveAppUserId({ verifiedSubject: subject, appId: APP_ID, secretPepper });
    const uid = generationUid(base, (await db.collection('authGenerations').doc(base).get()).data()?.generation ?? 0);
    const expiresAt = new Date(now() + CUSTOM_TOKEN_LIFETIME_MS).toISOString();
    return { token: await auth.createCustomToken(uid), tokenType: 'firebase_custom_token', expiresAt };
  };
}

/** Throws at startup if a secret is missing or unusable: there is no fallback sign-in.
 * `exchangeOptions` is only for local mock Toss servers.
 */
export function createAuthService({ env, auth, db, exchangeOptions }) {
  if (!db) throw Error('auth_config_db');
  // Changing the pepper changes every user's ID, and they lose access to their diaries.
  if (typeof env.AUTH_UID_PEPPER !== 'string' || env.AUTH_UID_PEPPER.length < 32) throw Error('auth_config_pepper');
  return makeTossAnonymousBridge({
    exchangeCodeWithToss: createTossMtlsExchange({
      ...exchangeOptions, cert: env.TOSS_MTLS_CERT, key: env.TOSS_MTLS_PRIVATE_KEY,
    }),
    issueSession: makeFirebaseSessionIssuer({ auth, db, secretPepper: env.AUTH_UID_PEPPER }),
    allowedOrigins: (env.AUTH_ALLOWED_ORIGINS ?? '').split(',').map(origin => origin.trim()).filter(Boolean),
  });
}
