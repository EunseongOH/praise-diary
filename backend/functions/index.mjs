/** Cloud Functions (2nd gen) entry. NOT DEPLOYED: deploying needs the Blaze plan, Secret Manager values and the user's
 * approval. Deploy only these two functions, never a bare `firebase deploy`:
 *   firebase deploy --only functions:dajeongrok --project <approved project>
 *
 *   tossAuth  POST {code}: Toss one-time code -> mTLS exchange -> HMAC user ID -> Firebase custom token.
 *             The only function with the Toss certificate, private key and UID pepper.
 *   diaryApi  the draft and diary-save API (backend/drafts/draft-api.mjs). Owner = the verified Firebase ID token.
 *
 * Firebase Admin uses the runtime service account (no key file). Secrets come from Secret Manager as environment values
 * and never use a VITE_ name. ALLOWED_ORIGINS is the exact HTTPS origin list of the Toss WebView, checked by both.
 */
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret, defineString } from 'firebase-functions/params';
import { createAuthService } from '../auth/auth-service.mjs';
import { makeDraftApi, makeRateLimit } from '../drafts/draft-api.mjs';
import { serveFetch } from './fetch-adapter.mjs';

const TOSS_MTLS_CERT = defineSecret('TOSS_MTLS_CERT');
const TOSS_MTLS_PRIVATE_KEY = defineSecret('TOSS_MTLS_PRIVATE_KEY');
const AUTH_UID_PEPPER = defineSecret('AUTH_UID_PEPPER');
const ALLOWED_ORIGINS = defineString('ALLOWED_ORIGINS');
// Seoul, the same region as the Firestore database. diaryApi also limits each user to 120 requests a minute per instance.
const common = { region: 'asia-northeast3', invoker: 'public', cors: false, memory: '256MiB', timeoutSeconds: 30 };

initializeApp();
const origins = () => ALLOWED_ORIGINS.value().split(',').map(origin => origin.trim()).filter(Boolean);

let auth;
// 300 sign-ins a minute per instance x 5 instances stays under Toss's 3,000 calls a minute for the app.
const signInLimit = makeRateLimit(300);
const busy = () => new Response(JSON.stringify({ error: 'rate_limited' }), { status: 429,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
export const tossAuth = onRequest({ ...common, maxInstances: 5, secrets: [TOSS_MTLS_CERT, TOSS_MTLS_PRIVATE_KEY, AUTH_UID_PEPPER] },
  serveFetch(() => {
    auth ??= createAuthService({ auth: getAuth(), env: {
      TOSS_MTLS_CERT: TOSS_MTLS_CERT.value(), TOSS_MTLS_PRIVATE_KEY: TOSS_MTLS_PRIVATE_KEY.value(),
      AUTH_UID_PEPPER: AUTH_UID_PEPPER.value(), AUTH_ALLOWED_ORIGINS: ALLOWED_ORIGINS.value(),
    } });
    return request => signInLimit('all') > 0 ? busy() : auth(request);
  }));

let api;
export const diaryApi = onRequest({ ...common, maxInstances: 10 },
  serveFetch(() => api ??= makeDraftApi({ db: getFirestore(), verifyIdToken: token => getAuth().verifyIdToken(token),
    allowedOrigins: origins() })));
