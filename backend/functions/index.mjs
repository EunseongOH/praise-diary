/** Cloud Functions (2nd gen) entry. NOT DEPLOYED: deploying needs the Blaze plan, Secret Manager values and the user's
 * approval. Deploy only these three functions, never a bare `firebase deploy`:
 *   firebase deploy --only functions:dajeongrok --project dajeongrok-a5f49   (the codebase holds exactly these three)
 *
 *   tossAuth  POST {code}: Toss one-time code -> mTLS exchange -> HMAC user ID -> Firebase custom token.
 *             The only function with the Toss certificate, private key and UID pepper.
 *   diaryApi  the draft and diary-save API (backend/drafts/draft-api.mjs). Owner = the verified Firebase ID token.
 *   dailyCleanup  every day at 04:30 KST: expired trash and its reflections, unfinished withdrawals, withdrawal records
 *             after their retention (sweepExpired). Deploying it also creates a Cloud Scheduler job: separate approval.
 *             Expired support tickets too. Abandoned drafts are removed by the Firestore TTL policy on drafts.expiresAt.
 *
 * Firebase Admin uses the runtime service account (no key file). Secrets come from Secret Manager as environment values
 * and never use a VITE_ name. ALLOWED_ORIGINS is the exact HTTPS origin list of the Toss WebView, checked by both.
 */
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret, defineString } from 'firebase-functions/params';
import { createAuthService } from '../auth/auth-service.mjs';
import { makeDraftApi, makeRateLimit, sweepExpired } from '../drafts/draft-api.mjs';
import { serveFetch } from './fetch-adapter.mjs';

const TOSS_MTLS_CERT = defineSecret('TOSS_MTLS_CERT');
const TOSS_MTLS_PRIVATE_KEY = defineSecret('TOSS_MTLS_PRIVATE_KEY');
const AUTH_UID_PEPPER = defineSecret('AUTH_UID_PEPPER');
const ALLOWED_ORIGINS = defineString('ALLOWED_ORIGINS');
/** Its own runtime account, not the default compute one (which has Editor on the whole project). It needs only:
 * roles/datastore.user, roles/firebaseauth.admin (delete a user who leaves), roles/iam.serviceAccountTokenCreator on
 * itself (custom tokens are signed with signBlob, no key file), and secretAccessor on the three secrets (granted by the
 * deploy). Creating it is part of the deploy approval. */
const serviceAccount = 'dajeongrok-functions@dajeongrok-a5f49.iam.gserviceaccount.com';
// Seoul, the same region as the Firestore database. No minimum instances: nothing runs, and nothing is paid, while idle.
// diaryApi also limits each user to 120 requests a minute per instance.
const common = { region: 'asia-northeast3', serviceAccount, invoker: 'public', cors: false, memory: '256MiB', timeoutSeconds: 30 };

initializeApp();
/** The privacy notice users confirm before their first save. ponytail: a draft version until the real terms and privacy
 * policy are published; changing it asks every user to confirm again before their next save. */
const NOTICE_VERSION = '2026-12-draft';
/** Limited retention for closed-account safety records and optional exit feedback.
 * 90 days; old records retain their original retentionUntil until separately migrated.
 * Keep the privacy notice in sync before any deployment. */
const WITHDRAWAL_RETENTION_DAYS = 90;
const deleteAuthUser = uid => getAuth().deleteUser(uid);
const origins = () => ALLOWED_ORIGINS.value().split(',').map(origin => origin.trim()).filter(Boolean);

let auth;
// 300 sign-ins a minute per instance x 5 instances stays under Toss's 3,000 calls a minute for the app.
const signInLimit = makeRateLimit(300);
const busy = () => new Response(JSON.stringify({ error: 'rate_limited' }), { status: 429,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
export const tossAuth = onRequest({ ...common, maxInstances: 5, secrets: [TOSS_MTLS_CERT, TOSS_MTLS_PRIVATE_KEY, AUTH_UID_PEPPER] },
  serveFetch(() => {
    auth ??= createAuthService({ auth: getAuth(), db: getFirestore(), env: {
      TOSS_MTLS_CERT: TOSS_MTLS_CERT.value(), TOSS_MTLS_PRIVATE_KEY: TOSS_MTLS_PRIVATE_KEY.value(),
      AUTH_UID_PEPPER: AUTH_UID_PEPPER.value(), AUTH_ALLOWED_ORIGINS: ALLOWED_ORIGINS.value(),
    } });
    return request => signInLimit('all') > 0 ? busy() : auth(request);
  }));

let api;
export const diaryApi = onRequest({ ...common, maxInstances: 10 },
  serveFetch(() => api ??= makeDraftApi({ db: getFirestore(), verifyIdToken: token => getAuth().verifyIdToken(token),
    deleteAuthUser, noticeVersion: NOTICE_VERSION, retentionDays: WITHDRAWAL_RETENTION_DAYS, allowedOrigins: origins() })));

// Counts only, never paths or text.
export const dailyCleanup = onSchedule({ region: 'asia-northeast3', serviceAccount, schedule: '30 4 * * *', timeZone: 'Asia/Seoul',
  maxInstances: 1, timeoutSeconds: 540, memory: '256MiB', retryCount: 0 },
  async () => {
    const result = await sweepExpired({ db: getFirestore(), deleteAuthUser });
    // One structured line (jsonPayload in Cloud Logging): counts and failed kinds only.
    console.log(JSON.stringify({ severity: result.failed.length ? 'ERROR' : 'INFO', message: 'cleanup', ...result }));
    // The other kinds already ran. Failing the run marks the day in Cloud Scheduler and the error log alert.
    if (result.failed.length) throw Error(`cleanup_failed: ${result.failed.join(',')}`);
  });
