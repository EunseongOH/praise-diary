/** Server-only draft and diary-save API. NOT deployed; tested only with local emulators.
 *
 * `db` is firebase-admin Firestore, which bypasses Security Rules, so this file checks everything itself. The owner
 * is always the verified ID token's user. All times come from the server clock. No text is ever logged.
 *
 *   userLifecycle/{uid}                   joinedAt, ownerEpoch, contentEpoch, status, artworkClosedBefore. Outside
 *                                         users/{uid}, so deleting a user's data cannot reset them. GET /account creates
 *                                         it once, with the server's time. "Delete all" must only raise contentEpoch and
 *                                         keep joinedAt. Account closure sets status 'withdrawn' and withdrawnAt first, then
 *                                         deletes the data (see withdraw). notice: the privacy notice version confirmed.
 *   withdrawalEvents/{random}             why users left, without who: see withdraw.
 *   authGenerations/{base uid}            the generation a returning user signs in with (generationUid). Server only.
 *   users/{uid}/preferences/current       boundaryHour is changed only here (PUT /preferences/boundary-hour).
 *   users/{uid}/writingSessions/{draftId} no text. Holds the date the server checked. Once closed it stays closed, so
 *                                         a late request cannot bring that draft back. Keep closed sessions longer
 *                                         than any device could still retry them.
 *   users/{uid}/drafts/{slot}             the only copy of draft text: new-current or edit-{entryId}
 *   users/{uid}/operations/{mutationId}   no text. Receipt of a saved diary, for retries after a lost response.
 *   users/{uid}/trash/{entryId}           a deleted diary, for 7 days. Its reflections stay in reflections/ unchanged
 *                                         (no client can add to or delete them: their diary is gone) and come back with it.
 *                                         Clients cannot read it: only GET /trash shows it. Expired ones are removed, with
 *                                         their reflections, by the daily cleanup (sweepExpired) or when the account is read.
 *
 * A new diary's ID is its draftId, so one draft can become only one diary.
 *
 * A new diary's date must be between the first day of the month the user joined (never before SERVICE_START) and
 * today in Korea. Every begin, put and commit checks this. An edited diary always keeps its own date.
 *
 * A month closes when the user's diary day (boundaryHour 0-4) enters the next month. Only this file decides it, when
 * a new diary is saved: one first saved after its month closed gets `artworkExcluded`. It is a record only, also in the
 * index, and an edit never changes that. A diary that is in an artwork always gives it its current text: an edit or a
 * deletion corrects a closed artwork, so no earlier text is ever kept. That correction is not new growth.
 */
import { createHash, randomUUID } from 'node:crypto';
import { generationOf, generationUid } from '../auth/verified-user-id.mjs';
import { MAX_QUERY, matchEntry, searchKey } from './archive-search.mjs';

const HOUR = 3_600_000;
const DRAFT_TTL_MS = 12 * HOUR;
const MAX_BODY_BYTES = 128 * 1024;
const SERVICE_START = '2026-12-01';
const TRASH_MS = 7 * 24 * HOUR;
const TRASH_PAGE = 100;
/** Review policy: retain closure safety metadata and optional withdrawal reason for 90 days.
 * Old events retain their stored retentionUntil until an approved cleanup/migration. */
const RETENTION_DAYS = 90;
/** Writes in one batch, below Firestore's 500. */
const BATCH = 400;
/** Archive search (POST /archive/search). Firestore has no substring search, so the server reads the diaries in the
 * archive's order and checks each one with its reflections (fetched with "in" queries of 30 IDs, Firestore's limit, in
 * parallel, SEARCH_NOTE_PAGE at a time). Chunks start at SEARCH_CHUNK diaries, so a common word costs little, and double
 * up to SEARCH_CHUNK_MAX, so a rare one needs fewer round trips. No new chunk starts after SEARCH_MAX_READS documents,
 * SEARCH_DEADLINE_MS or SEARCH_MAX_BYTES, and nothing at all is read beyond SEARCH_CALL_READS: then the call returns what
 * it found with a cursor before the first diary it could not finish, and the app asks again from there. A diary is never
 * skipped and "nothing found" is only said after the last diary was checked. */
const SEARCH_PAGE = 30;
const SEARCH_CHUNK = 30;
const SEARCH_CHUNK_MAX = 240;
const SEARCH_MAX_READS = 2_000;
/** Never more in one call, reflections included. Reserved from the user's budget before the first read. */
const SEARCH_CALL_READS = 3_000;
/** Reflections per query: at most 8 x 50 of them (12,000 letters each at most) are held at once. */
const SEARCH_NOTE_PAGE = 50;
const SEARCH_DEADLINE_MS = 8_000;
const SEARCH_MAX_BYTES = 2 * 1024 * 1024;
const SEARCH_CURSOR_MS = 30 * 60_000;
/** Documents one user's searches may read in a minute, per server instance (see makeSearchReadBudget). */
const SEARCH_READS_PER_MINUTE = 20_000;
/** Searches running at once in one server instance (256 MiB, up to 80 requests at once): the rest get search_limit. */
const SEARCH_PARALLEL = 4;
/** Stored with each withdrawal reason, so the meaning of a code can change later without guessing. */
export const WITHDRAW_REASON_VERSION = 'withdraw-reasons-v1';
const REASONS = ['rarely_used', 'hard_to_keep', 'inconvenient', 'missing_features', 'privacy', 'other', 'no_answer', 'skipped'];
/** Everything here can be created only by this server, or only for a diary that already exists. */
const DIARY_DATA = ['entries', 'entryIndex', 'reflections', 'drafts', 'writingSessions', 'operations', 'trash', 'reminders'];

class ApiError extends Error {
  constructor(status, code, details = {}) { super(code); this.status = status; this.code = code; this.details = details; }
}
const gone = (code, details) => new ApiError(410, code, details);
const conflict = (code, details) => new ApiError(409, code, details);
const invalid = (code = 'invalid') => new ApiError(422, code);

// ---- request validation ----
const isId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value) && !/^__.*__$/.test(value);
const isCount = value => Number.isSafeInteger(value) && value >= 0;
const isDate = value => typeof value === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const isText = max => value => typeof value === 'string' && value.length <= max;
const isMonth = value => typeof value === 'string' && /^20\d{2}-(0[1-9]|1[0-2])$/.test(value);
const EPOCHS = { ownerEpoch: isCount, contentEpoch: isCount };
const CONTENT = { entryDate: isDate, title: isText(500), body: isText(12_000), 'referencePrompt?': isText(500) };
const COPY = { draftId: isId, sessionId: isId, writerId: isId, mutationId: isId, clientChangeSeq: isCount };
const SCHEMAS = {
  begin: { draftId: isId, mode: v => v === 'new' || v === 'edit', entryDate: isDate, 'entryId?': isId, 'baseRevision?': isCount, ...EPOCHS },
  put: { ...COPY, expectedServerVersion: isCount, ...CONTENT, ...EPOCHS },
  close: { draftId: isId, reason: v => v === 'discard' || v === 'replace', ...EPOCHS },
  boundary: { boundaryHour: v => Number.isInteger(v) && v >= 0 && v <= 4, ...EPOCHS },
  epochs: EPOCHS,
  remove: { expectedRevision: isCount, ...EPOCHS },
  commit: { ...COPY, knownServerVersion: isCount, ...CONTENT, ...EPOCHS },
  /** No reason is also accepted: leaving never depends on answering the survey. */
  withdraw: { ...EPOCHS, 'reasonCode?': v => REASONS.includes(v), 'reasonDetail?': v => isText(200)(v) && v.trim() !== '' },
  notice: { version: isText(64), ...EPOCHS },
  search: { query: isText(4 * MAX_QUERY), withReflection: v => typeof v === 'boolean', 'scopeMonth?': isMonth,
    cursor: v => v === null || isText(600)(v), limit: v => Number.isInteger(v) && v >= 1 && v <= SEARCH_PAGE, ...EPOCHS },
  support: { requestId: isId, kind: v => v === 'question' || v === 'artwork',
    message: isText(2000), 'month?': isMonth },
  none: {},
};
/** Unknown fields are refused, so a uid, time or status sent by the client can never be used by mistake. */
function parse(input, schema) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalid();
  const known = Object.entries(schema).map(([key, check]) => [key.replace('?', ''), key.endsWith('?'), check]);
  for (const key of Object.keys(input)) if (!known.some(([name]) => name === key)) throw invalid();
  for (const [key, optional, check] of known) {
    if (input[key] === undefined ? !optional : !check(input[key])) throw invalid();
  }
  // Firestore cannot store half of an emoji.
  return Object.fromEntries(Object.entries(input).map(([k, v]) => [k, typeof v === 'string' ? v.toWellFormed() : v]));
}
function slotParts(slot) {
  if (slot === 'new-current') return { mode: 'new' };
  const entryId = /^edit-(.+)$/.exec(slot)?.[1];
  if (!isId(entryId)) throw invalid();
  return { mode: 'edit', entryId };
}

// ---- stored data ----
const millis = value => value.toMillis ? value.toMillis() : value.getTime();
const contentOf = ({ entryDate, title = '', body = '', referencePrompt }) =>
  ({ entryDate, title, body, ...(referencePrompt ? { referencePrompt } : {}) });
const sameContent = (a, b) => JSON.stringify(contentOf(a)) === JSON.stringify(contentOf(b));
const sameEpochs = (a, b) => a.ownerEpoch === b.ownerEpoch && a.contentEpoch === b.contentEpoch;
const epochsOf = ({ ownerEpoch, contentEpoch }) => ({ ownerEpoch, contentEpoch });
/** A finished draft keeps no text. */
const withoutText = ({ title: _title, body: _body, referencePrompt: _prompt, ...rest }, status) => ({ ...rest, status });
const isLive = (draft, account, now) =>
  draft?.status === 'active' && sameEpochs(draft, account) && now < millis(draft.expiresAt);
/** An emptied new draft has nothing to restore, so it does not block another draft. */
const holdsSlot = (draft, account, now) => isLive(draft, account, now) &&
  (draft.mode === 'edit' || Boolean(draft.title?.trim() || draft.body?.trim() || draft.referencePrompt));
/** The last edit the server accepted decides. Before the first one, the time the session started does. */
const validUntil = (session, draft) =>
  millis(draft?.draftId === session.draftId && draft.status === 'active' ? draft.expiresAt : session.expiresAt);

/** A closed account stays closed: starting again is a new generation with its own user ID. */
function readAccount(data) {
  const account = { ownerEpoch: 1, contentEpoch: 1, status: 'active', ...data };
  if (account.status !== 'active') throw gone('epoch_changed');
  return account;
}
const kstDate = at => new Date(at + 9 * HOUR).toISOString().slice(0, 10);
/** null = the join time is unknown. It is never guessed, so no new diary can be written until it has been restored. */
function earliestEntryDate({ joinedAt }) {
  if (!joinedAt) return null;
  const joinMonth = kstDate(millis(joinedAt)).slice(0, 8) + '01';
  return joinMonth > SERVICE_START ? joinMonth : SERVICE_START;
}
function assertNewDate(account, entryDate, at) {
  const earliest = earliestEntryDate(account);
  if (!earliest || entryDate < earliest || entryDate > kstDate(at)) throw invalid('date_not_allowed');
}
const boundaryOf = preferences => {
  const hour = preferences?.boundaryHour;
  return Number.isInteger(hour) && hour >= 0 && hour <= 4 ? hour : 0;
};
/** The month of the user's diary day. Every month before it is closed. */
const serviceMonth = (preferences, at) => kstDate(at - boundaryOf(preferences) * HOUR).slice(0, 7);
/** The date limit above never uses the day boundary. A later boundary never reopens a month: artworkClosedBefore
 * remembers what the boundary before it had already closed. */
function isMonthClosed(entryDate, preferences, account, at) {
  const month = entryDate.slice(0, 7);
  return month < serviceMonth(preferences, at) || month < (account.artworkClosedBefore ?? '');
}
/** Same rule as artworkFields() in src/data/store.ts. `old` is the saved diary before an edit. */
const artworkFields = (old, closed) => (old ? old.artworkExcluded : closed) ? { artworkExcluded: true } : {};
function assertEpochs(account, request) {
  if (!sameEpochs(account, request)) throw gone('epoch_changed');
}
function assertUsable(session, draft, account, now) {
  if (!session || session.status === 'closed') throw gone('closed');
  if (!sameEpochs(session, account)) throw gone('epoch_changed');
  if (session.status === 'committed') throw gone('committed', { commit: session.commit });
  if (now >= validUntil(session, draft)) throw gone('expired');
}
function assertSession(session, request, account, at) {
  if (session.sessionId !== request.sessionId) throw gone('closed');
  if (session.entryDate !== request.entryDate) throw invalid('date_not_allowed');
  if (session.mode === 'new') assertNewDate(account, request.entryDate, at);
}
/** An entry in the trash cannot be edited. (The trash itself is a later stage.) */
const isEditable = entry => entry.exists && !entry.data().deletedAt && (entry.data().status ?? 'active') === 'active';

/** At most `perMinute` calls per key in each minute. Returns how long to wait, or 0.
 * ponytail: in memory, per server instance, so the real limit is perMinute x instances (maxInstances caps it). Move it
 * to a shared store if that is ever too loose. */
export function makeRateLimit(perMinute, now = Date.now) {
  const windows = new Map();
  return key => {
    const at = now();
    let window = windows.get(key);
    if (!window || at - window.start >= 60_000) {
      if (windows.size > 10_000) windows.clear();
      window = { start: at, count: 0 };
      windows.set(key, window);
    }
    return ++window.count > perMinute ? window.start + 60_000 - at : 0;
  };
}

/** Search-only read reservations. The receipt captures its *original* one-minute window:
 * a slow request finishing after rollover must never refund a newer window.
 * General API rate limits remain on makeRateLimit, unchanged.
 *
 * This is an instance-local reservation budget, not a global billing cap: reads for the
 * account/auth check and other non-search operations are outside the search scan counter.
 */
export function makeSearchReadBudget(perMinute, now = Date.now) {
  const windows = new Map();
  return (key, reserved) => {
    const at = now();
    let window = windows.get(key);
    if (!window || at - window.start >= 60_000) {
      if (windows.size > 10_000) windows.clear();
      window = { start: at, count: 0 };
      windows.set(key, window);
    }
    if (window.count + reserved > perMinute) {
      return { waitMs: Math.max(1, window.start + 60_000 - at), release: () => {} };
    }
    window.count += reserved;
    let released = false;
    return {
      waitMs: 0,
      release(actualReads) {
        if (released) return;
        released = true;
        // A previous minute's receipt cannot change the newest minute's reservation.
        // The time check matters even when no new request has refreshed the map yet.
        if (windows.get(key) !== window || now() - window.start >= 60_000) return;
        const spent = Math.max(0, Math.min(reserved, actualReads));
        window.count = Math.max(0, window.count - (reserved - spent));
      },
    };
  };
}

/** Removes everything under users/{uid}. Safe to repeat. */
const eraseUserData = (db, uid) => db.recursiveDelete(db.collection('users').doc(uid));
const deleteSignIn = (deleteAuthUser, uid) => deleteAuthUser(uid).catch(error => { if (error?.code !== 'auth/user-not-found') throw error; });
/** A trashed diary for good: its reflections in batches (any number of them), then the diary. Until the last step the
 * trash document stays, so a run that stops part way is continued by the next one. Returns the reflections removed. */
async function removeTrashed(db, trash) {
  const notes = trash.parent.parent.collection('reflections').where('entryId', '==', trash.id).limit(BATCH);
  let removed = 0;
  for (let page = await notes.get(); !page.empty; page = await notes.get()) {
    const batch = db.batch();
    page.docs.forEach(doc => batch.delete(doc.ref));
    await batch.commit();
    removed += page.size;
  }
  await trash.delete();
  return removed;
}
/** The last steps of a withdrawal: the data, then the Firebase Auth user, so its refresh token stops working and an old
 * device cannot sign in silently. Safe to repeat, also from the daily cleanup after a failure part way. */
async function finishWithdrawal(db, deleteAuthUser, uid) {
  await eraseUserData(db, uid);
  await deleteSignIn(deleteAuthUser, uid);
  const account = db.collection('userLifecycle').doc(uid);
  await db.runTransaction(async tx => {
    if ((await tx.get(account)).data()?.status === 'withdrawn') tx.update(account, { dataDeleted: true });
  });
}

/** `onSearchStats`: numbers only (documents read, time), for cost checks in tests; never text, IDs or the query.
 * `deleteAuthUser(uid)` deletes the Firebase Auth user. `noticeVersion`: the privacy notice every account must have
 * confirmed before its text reaches the server (a draft or a diary), or null when none is required (tests that are not
 * about it). `retentionDays`: how long a withdrawal record is kept. */
export function makeDraftApi({ db, verifyIdToken, deleteAuthUser, allowedOrigins, noticeVersion = null, retentionDays = RETENTION_DAYS,
  now = Date.now, minPutIntervalMs = 5_000, requestsPerMinute = 120, searchReadsPerMinute = SEARCH_READS_PER_MINUTE,
  searchParallel = SEARCH_PARALLEL, searchCallReads = SEARCH_CALL_READS, onSearchStats = () => {} }) {
  if (!(retentionDays > 0)) throw Error('retentionDays');
  if (!db || typeof verifyIdToken !== 'function' || typeof deleteAuthUser !== 'function' || !Array.isArray(allowedOrigins) || !allowedOrigins.length ||
      allowedOrigins.some(origin => !/^https:\/\/[^*]+$|^http:\/\/127\.0\.0\.1:\d+$/.test(origin))) {
    throw Error('Firestore, verified ID tokens and exact origins are required');
  }
  const noticeMissing = account => noticeVersion && account.notice?.version !== noticeVersion;
  const paths = uid => {
    const user = db.collection('users').doc(uid);
    return {
      uid,
      all: name => user.collection(name),
      account: db.collection('userLifecycle').doc(uid),
      session: id => user.collection('writingSessions').doc(id),
      draft: slot => user.collection('drafts').doc(slot),
      operation: id => user.collection('operations').doc(id),
      entry: id => user.collection('entries').doc(id),
      trash: id => user.collection('trash').doc(id),
      index: id => user.collection('entryIndex').doc(id),
      preferences: user.collection('preferences').doc('current'),
      support: id => user.collection('supportTickets').doc(id),
    };
  };

  /** The first call after sign-in also joins. Repeated or simultaneous calls never change joinedAt. A closed account is
   * never joined again here, and neither is the next generation of someone who closed one: the user must choose to start
   * again (POST /account/rejoin). */
  async function getAccount(ref) {
    const result = await db.runTransaction(async tx => {
      let account = (await tx.get(ref.account)).data();
      const at = now();
      if (!account && generationOf(ref.uid).generation > 0) throw gone('withdrawn');
      if (!account) {
        const found = await Promise.all(DIARY_DATA.map(name => tx.get(ref.all(name).limit(1))));
        // With data but no join record, this is not a new user.
        if (found.every(({ empty }) => empty)) {
          account = { ownerEpoch: 1, contentEpoch: 1, status: 'active', joinedAt: new Date(at) };
          tx.set(ref.account, account);
        }
      }
      if (account?.status === 'withdrawn') throw gone('withdrawn');
      account = readAccount(account);
      return { ...epochsOf(account), earliestEntryDate: earliestEntryDate(account), serverNow: at,
        notice: { required: noticeVersion, confirmed: account.notice?.version ?? null },
        // Set only by the operator, in the console, after a request to stop usage statistics. Anything but a missing or
        // false value stops them, so a mistyped value can never turn them back on.
        analyticsAllowed: !account.analyticsStopped };
    });
    await purgeExpired(ref);
    return result;
  }

  /** Starts again after a withdrawal: only the next generation's user ID, which has never held anything, so nothing from
   * before can come back. A token of the closed account (still valid for up to an hour) is refused. Safe to repeat. */
  function rejoin(ref, input) {
    parse(input, SCHEMAS.none);
    if (generationOf(ref.uid).generation === 0) throw invalid();
    return db.runTransaction(async tx => {
      const data = (await tx.get(ref.account)).data(), at = now();
      if (data) return { ...epochsOf(readAccount(data)), serverNow: at }; // a retry; a closed account is refused
      const account = { ownerEpoch: 1, contentEpoch: 1, status: 'active', joinedAt: new Date(at), rejoinedAt: new Date(at) };
      tx.create(ref.account, account);
      return { ...epochsOf(account), serverNow: at };
    });
  }

  /** Records that this account saw the privacy notice of `version`, with the server's time. */
  function confirmNotice(ref, input) {
    const request = parse(input, SCHEMAS.notice);
    if (!noticeVersion || request.version !== noticeVersion) throw invalid('notice_changed');
    return db.runTransaction(async tx => {
      const accountDoc = await tx.get(ref.account), account = readAccount(accountDoc.data()), at = now();
      if (!accountDoc.exists) throw gone('epoch_changed');
      assertEpochs(account, request);
      tx.update(ref.account, { notice: { version: noticeVersion, confirmedAt: new Date(at) } });
      return { serverNow: at };
    });
  }

  /** Also used when the user picks another date: the server checks the new date again. */
  function beginDraft(ref, input) {
    const request = parse(input, SCHEMAS.begin), { draftId, mode, entryDate, entryId, baseRevision } = request;
    const isEdit = mode === 'edit';
    if (isEdit !== (entryId !== undefined) || isEdit !== (baseRevision !== undefined)) throw invalid();
    const slotKey = isEdit ? `edit-${entryId}` : 'new-current';
    return db.runTransaction(async tx => {
      const [accountDoc, sessionDoc, draftDoc, entryDoc] = await tx.getAll(ref.account, ref.session(draftId),
        ref.draft(slotKey), ...(isEdit ? [ref.entry(entryId)] : []));
      const at = now(), account = readAccount(accountDoc.data()), draft = draftDoc.data();
      assertEpochs(account, request);
      let session = sessionDoc.data();
      if (session) {
        assertUsable(session, draft, account, at);
        if (session.slotKey !== slotKey) throw invalid();
      }
      if (isEdit) {
        if (!isEditable(entryDoc)) throw new ApiError(404, 'entry_missing');
        const entry = entryDoc.data();
        if (entry.entryDate !== entryDate) throw invalid('date_not_allowed');
        if (entry.revision !== baseRevision) throw conflict('revision_changed');
      } else assertNewDate(account, entryDate, at);
      if (session?.entryDate === entryDate && session.baseRevision === baseRevision) return { sessionId: session.sessionId };

      session = {
        draftId, slotKey, mode, entryDate, ...(isEdit ? { entryId, baseRevision } : {}), ...epochsOf(account), status: 'active',
        sessionId: session?.sessionId ?? randomUUID(),
        serverStartedAt: session?.serverStartedAt ?? new Date(at),
        expiresAt: session?.expiresAt ?? new Date(at + DRAFT_TTL_MS),
      };
      tx.set(ref.session(draftId), session);
      return { sessionId: session.sessionId };
    });
  }

  async function getDraft(ref, slot, draftId) {
    const { mode, entryId } = slotParts(slot);
    if (draftId !== null && !isId(draftId)) throw invalid();
    const [accountDoc, draftDoc, entryDoc, sessionDoc] = await db.getAll(ref.account, ref.draft(slot),
      entryId ? ref.entry(entryId) : ref.account, draftId ? ref.session(draftId) : ref.account);
    const at = now(), account = readAccount(accountDoc.data()), draft = draftDoc.data();
    const readable = holdsSlot(draft, account, at) && (mode === 'new' || isEditable(entryDoc));
    let session = null;
    if (draftId && sessionDoc.exists) {
      const stored = sessionDoc.data();
      session = !sameEpochs(stored, account) || stored.slotKey !== slot ? { status: 'closed' }
        : stored.status === 'committed' ? { status: 'committed', commit: stored.commit }
        : { status: stored.status === 'active' && at >= validUntil(stored, draft) ? 'expired' : stored.status };
    }
    return {
      ...epochsOf(account), serverNow: at, session,
      draft: readable ? {
        ...contentOf(draft), draftId: draft.draftId, sessionId: draft.sessionId, mode,
        ...(entryId ? { entryId, baseRevision: draft.baseRevision } : {}),
        serverVersion: draft.serverVersion, lastWriterId: draft.lastWriterId, lastChangeSeq: draft.lastChangeSeq,
        startedAt: millis(draft.serverStartedAt), acceptedEditAt: millis(draft.serverAcceptedEditAt), expiresAt: millis(draft.expiresAt),
      } : null,
    };
  }

  function putDraft(ref, slot, input) {
    slotParts(slot);
    const request = parse(input, SCHEMAS.put), { draftId, writerId, mutationId, clientChangeSeq } = request;
    return db.runTransaction(async tx => {
      const [accountDoc, sessionDoc, draftDoc] = await tx.getAll(ref.account, ref.session(draftId), ref.draft(slot));
      const at = now(), account = readAccount(accountDoc.data()), session = sessionDoc.data(), draft = draftDoc.data();
      assertEpochs(account, request);
      // No text reaches the server before the notice: until then the app keeps the draft on the device only.
      if (noticeMissing(account)) throw new ApiError(428, 'notice_required');
      assertUsable(session, draft, account, at);
      assertSession(session, request, account, at);
      if (session.slotKey !== slot) throw invalid();
      const answer = (saved, ackedChangeSeq) =>
        ({ serverVersion: saved.serverVersion, ackedChangeSeq, expiresAt: millis(saved.expiresAt), serverNow: at });

      const mine = isLive(draft, account, at) && draft.draftId === draftId ? draft : undefined;
      if (!mine && holdsSlot(draft, account, at)) throw conflict('slot_conflict'); // another device's draft stays untouched
      if (mine) {
        const sameWriter = mine.lastWriterId === writerId, unchanged = sameContent(mine, request);
        // A retry, or an older request that arrived late. Nothing is written, so the deadline does not move either.
        if (sameWriter && clientChangeSeq < mine.lastChangeSeq) return answer(mine, mine.lastChangeSeq);
        if (unchanged) return answer(mine, clientChangeSeq);
        if (mutationId === mine.lastMutationId || (sameWriter && clientChangeSeq === mine.lastChangeSeq)) throw conflict('version_conflict');
        // If this same copy wrote last, the server text is only an older version of it, even if that response was lost.
        if (!sameWriter && request.expectedServerVersion !== mine.serverVersion) throw conflict('version_conflict');
        // ponytail: limits each draft, not each account. Add a per-user limit at the host before release.
        const waitMs = millis(mine.serverSavedAt) + minPutIntervalMs - at;
        if (waitMs > 0) throw new ApiError(429, 'rate_limited', { retryAfterMs: waitMs });
      }
      const expiresAt = new Date(at + DRAFT_TTL_MS);
      const saved = {
        schemaVersion: 2, draftId, slotKey: slot, mode: session.mode, sessionId: session.sessionId,
        ...(session.mode === 'edit' ? { entryId: session.entryId, baseRevision: session.baseRevision } : {}),
        ...contentOf(request), ...epochsOf(account), status: 'active',
        serverStartedAt: session.serverStartedAt, serverAcceptedEditAt: new Date(at), serverSavedAt: new Date(at), expiresAt,
        serverVersion: (mine?.serverVersion ?? 0) + 1, lastMutationId: mutationId, lastWriterId: writerId, lastChangeSeq: clientChangeSeq,
      };
      tx.set(ref.draft(slot), saved);
      return { serverVersion: saved.serverVersion, ackedChangeSeq: clientChangeSeq, expiresAt: expiresAt.getTime(), serverNow: at };
    });
  }

  /** Safe to repeat. It also blocks a draft whose begin request is still on its way. */
  function closeDraft(ref, slot, input) {
    slotParts(slot);
    const request = parse(input, SCHEMAS.close), { draftId, reason } = request;
    return db.runTransaction(async tx => {
      const [accountDoc, sessionDoc, draftDoc] = await tx.getAll(ref.account, ref.session(draftId), ref.draft(slot));
      const account = readAccount(accountDoc.data()), session = sessionDoc.data(), draft = draftDoc.data();
      // After "delete all", every older draft is already invalid.
      if (!sameEpochs(account, request)) return { status: 'closed' };
      // A user who has not joined has no drafts. A record here would look like old data and block joining.
      if (!accountDoc.exists && !session) return { status: 'closed' };
      if (session && session.slotKey !== slot) throw invalid();
      if (session && session.status !== 'active') return { status: session.status };
      const at = new Date(now());
      tx.set(ref.session(draftId), { draftId, slotKey: slot, ...epochsOf(account), expiresAt: at, ...session, status: 'closed', reason, closedAt: at });
      if (draft?.draftId === draftId) tx.set(ref.draft(slot), withoutText(draft, 'closed'));
      return { status: 'closed' };
    });
  }

  /** Saves the text on the user's screen, not the last autosave, and finishes the draft in the same transaction. */
  function commitEntry(ref, input) {
    const request = parse(input, SCHEMAS.commit), { draftId, writerId, mutationId } = request;
    if (!request.body.trim()) throw invalid();
    return db.runTransaction(async tx => {
      const [accountDoc, operationDoc, sessionDoc, preferencesDoc] =
        await tx.getAll(ref.account, ref.operation(mutationId), ref.session(draftId), ref.preferences);
      const at = now(), account = readAccount(accountDoc.data()), session = sessionDoc.data();
      assertEpochs(account, request);
      if (operationDoc.exists) {
        const { contentEpoch: _epoch, ownerEpoch: _owner, draftId: savedDraftId, ...receipt } = operationDoc.data();
        const saved = (await tx.get(ref.entry(receipt.entryId))).data();
        const changed = saved?.revision === receipt.revision && !sameContent(saved, request);
        if (savedDraftId !== draftId || !sameEpochs(operationDoc.data(), account) || changed) throw conflict('conflict');
        return receipt;
      }
      if (noticeMissing(account)) throw new ApiError(428, 'notice_required');
      const draft = session && (await tx.get(ref.draft(session.slotKey))).data();
      assertUsable(session, draft, account, at);
      assertSession(session, request, account, at);
      const mine = draft?.draftId === draftId && draft.status === 'active' ? draft : undefined;
      // Finishing the draft removes its server text. Never remove another device's text that this one has not seen.
      if (mine && mine.lastWriterId !== writerId && mine.serverVersion !== request.knownServerVersion && !sameContent(mine, request)) {
        throw conflict('version_conflict');
      }

      const isEdit = session.mode === 'edit', entryId = isEdit ? session.entryId : draftId;
      const [entryDoc, indexDoc] = await tx.getAll(ref.entry(entryId), ref.index(entryId));
      const updatedAt = new Date(at).toISOString();
      let old, meta, reflectionCount = 0;
      if (isEdit) {
        if (!isEditable(entryDoc) || !indexDoc.exists) throw new ApiError(404, 'entry_missing');
        old = entryDoc.data();
        if (old.revision !== session.baseRevision) throw conflict('revision_changed');
        meta = { ownerId: old.ownerId, entryDate: old.entryDate, createdAt: old.createdAt, updatedAt, revision: old.revision + 1 };
        reflectionCount = indexDoc.data().reflectionCount;
      } else {
        if (entryDoc.exists) throw conflict('conflict');
        meta = { ownerId: ref.entry(entryId).parent.parent.id, entryDate: session.entryDate, createdAt: updatedAt, updatedAt, revision: 1 };
      }
      const { title, body, referencePrompt } = request;
      const { ownerId: _owner, ...savedMeta } = meta;
      const artworkClosed = isMonthClosed(meta.entryDate, preferencesDoc.data(), account, at);
      const artwork = artworkFields(old, artworkClosed);
      const receipt = { ...savedMeta, entryId, mutationId, writerId, changeSeq: request.clientChangeSeq, artworkClosed };
      tx.set(ref.entry(entryId), { ...meta, body, ...(title ? { title } : {}), ...(referencePrompt ? { referencePrompt } : {}), ...artwork });
      tx.set(ref.index(entryId), { ...meta, reflectionCount, ...(artwork.artworkExcluded ? { artworkExcluded: true } : {}) });
      tx.set(ref.operation(mutationId), { ...receipt, draftId, ...epochsOf(account) });
      tx.set(ref.session(draftId), { ...session, status: 'committed', commit: receipt });
      if (mine) tx.set(ref.draft(session.slotKey), withoutText(mine, 'committed'));
      return receipt;
    });
  }

  /** Before the boundary changes, the months it has already closed are recorded, so they stay closed. */
  function saveBoundaryHour(ref, input) {
    const request = parse(input, SCHEMAS.boundary);
    return db.runTransaction(async tx => {
      const [accountDoc, preferencesDoc] = await tx.getAll(ref.account, ref.preferences);
      const at = now(), account = readAccount(accountDoc.data()), preferences = preferencesDoc.data();
      assertEpochs(account, request);
      const closedBefore = serviceMonth(preferences, at);
      // Without a join record there is no diary to protect, and a record without joinedAt would block joining.
      if (accountDoc.exists && closedBefore > (account.artworkClosedBefore ?? '')) tx.update(ref.account, { artworkClosedBefore: closedBefore });
      const revision = (preferences?.revision ?? 1) + 1;
      tx.set(ref.preferences, { ownerId: ref.uid, reducedMotion: false, rediscoverUnlockedAt: null, postGoalCopyCounter: 0,
        ...preferences, boundaryHour: request.boundaryHour, revision });
      return { revision, serverNow: at };
    });
  }

  /** Moves one diary to the trash for 7 days, removes its index and edit draft text, in one transaction. Its reflections
   * are not touched, so any number of them works. Returns deleted: false if it was already gone, so a retry after a lost
   * answer succeeds. */
  function deleteEntry(ref, entryId, input) {
    const request = parse(input, SCHEMAS.remove);
    if (!isId(entryId)) throw invalid();
    return db.runTransaction(async tx => {
      const [accountDoc, entryDoc, draftDoc] = await tx.getAll(ref.account, ref.entry(entryId), ref.draft(`edit-${entryId}`));
      assertEpochs(readAccount(accountDoc.data()), request);
      const at = now(), purgeAt = new Date(at + TRASH_MS);
      if (!entryDoc.exists) return { deleted: false, serverNow: at };
      const entry = entryDoc.data();
      if (entry.revision !== request.expectedRevision) throw conflict('revision_changed');
      tx.set(ref.trash(entryId), { ...entry, revision: entry.revision + 1, deletedAt: new Date(at), purgeAt });
      tx.delete(entryDoc.ref); tx.delete(ref.index(entryId));
      // The only other copy of its text. A late save of that draft then finds no diary and is refused.
      if (draftDoc.exists) tx.delete(draftDoc.ref);
      return { deleted: true, purgeAt: at + TRASH_MS, serverNow: at };
    });
  }

  /** Diaries in the trash, newest deletion first. Expired ones are removed first. */
  async function listTrash(ref) {
    const account = readAccount((await ref.account.get()).data());
    await purgeExpired(ref);
    const at = now();
    const found = await ref.all('trash').where('purgeAt', '>', new Date(at)).orderBy('purgeAt', 'desc').limit(TRASH_PAGE).get();
    return {
      ...epochsOf(account), serverNow: at,
      items: found.docs.filter(doc => !doc.data().purging).map(doc => {
        const { entryDate, title = '', body = '', revision, deletedAt, purgeAt } = doc.data();
        return { entryId: doc.id, entryDate, title, preview: body.slice(0, 80), revision, deletedAt: millis(deletedAt), purgeAt: millis(purgeAt) };
      }),
    };
  }

  /** Back to the diaries with its own date, text and reflections. The month's artwork takes its text again. */
  function restoreEntry(ref, entryId, input) {
    const request = parse(input, SCHEMAS.epochs);
    if (!isId(entryId)) throw invalid();
    return db.runTransaction(async tx => {
      const [accountDoc, trashDoc, entryDoc] = await tx.getAll(ref.account, ref.trash(entryId), ref.entry(entryId));
      const notes = await tx.get(ref.all('reflections').where('entryId', '==', entryId).count());
      assertEpochs(readAccount(accountDoc.data()), request);
      const at = now();
      if (!trashDoc.exists || entryDoc.exists || trashDoc.data().purging) throw new ApiError(404, 'entry_missing');
      const { deletedAt: _deleted, purgeAt, ...entry } = trashDoc.data();
      if (at >= millis(purgeAt)) throw gone('expired');
      const restored = { ...entry, revision: entry.revision + 1 };
      const { body: _body, title: _title, referencePrompt: _prompt, ...meta } = restored;
      tx.set(ref.entry(entryId), restored);
      tx.set(ref.index(entryId), { ...meta, reflectionCount: notes.data().count });
      tx.delete(trashDoc.ref);
      return { revision: restored.revision, serverNow: at };
    });
  }

  /** Removes a trashed diary and its reflections for good. Safe to repeat. Without a request, only if it has expired.
   * Marked first, so it cannot be restored while its reflections are being removed. */
  async function purgeOne(ref, entryId, request) {
    const purge = await db.runTransaction(async tx => {
      const [accountDoc, trashDoc] = await tx.getAll(ref.account, ref.trash(entryId));
      if (request) assertEpochs(readAccount(accountDoc.data()), request);
      if (!trashDoc.exists || (!request && millis(trashDoc.data().purgeAt) > now())) return false;
      if (!trashDoc.data().purging) tx.update(trashDoc.ref, { purging: true });
      return true;
    });
    if (purge) await removeTrashed(db, ref.trash(entryId));
    return purge;
  }
  async function purgeTrashed(ref, entryId, input) {
    const request = parse(input, SCHEMAS.epochs);
    if (!isId(entryId)) throw invalid();
    return { purged: await purgeOne(ref, entryId, request), serverNow: now() };
  }
  /** Also when the account or the trash is read, so an expired diary never shows up before the daily cleanup
   * (sweepExpired) removes it. */
  async function purgeExpired(ref) {
    const expired = await ref.all('trash').where('purgeAt', '<=', new Date(now())).limit(20).get();
    for (const doc of expired.docs) await purgeOne(ref, doc.id);
  }

  /** "Delete all": a new contentEpoch first, so every older draft, retry and save is refused from now on, then the data.
   * joinedAt, artworkClosedBefore, preferences and what the user has already seen stay. A failure part way leaves the
   * new epoch in place: the app reloads the account and the user can delete again with the new epochs. A repeat with the
   * old epochs is refused, so it can never delete diaries written after the first deletion. */
  async function deleteAll(ref, input) {
    const request = parse(input, SCHEMAS.epochs);
    const epochs = await db.runTransaction(async tx => {
      const accountDoc = await tx.get(ref.account), account = readAccount(accountDoc.data());
      if (!accountDoc.exists) throw gone('epoch_changed');
      assertEpochs(account, request);
      tx.update(ref.account, { contentEpoch: account.contentEpoch + 1 });
      return { ownerEpoch: account.ownerEpoch, contentEpoch: account.contentEpoch + 1 };
    });
    await Promise.all(DIARY_DATA.map(name => db.recursiveDelete(ref.all(name))));
    return { ...epochs, serverNow: now() };
  }

  /** Account closure: the account is closed first, so nothing can be written any more, and the reason is recorded in
   * the same transaction. Then all of users/{uid} and the Firebase Auth user go. A failure part way leaves
   * dataDeleted: false, so a retry or the daily cleanup finishes it; nothing comes back in between.
   *   userLifecycle/{uid}          status, withdrawnAt, dataDeleted, retentionUntil: proves the closure, no reason.
   *   withdrawalEvents/{random}    the reason only: no uid, no time finer than the day, no diary text.
   * Both are removed after retentionUntil. The same transaction raises the generation, so the next sign-in is a new user ID
   * (generationUid): POST /account/rejoin starts it, and no token of this one can reach it. */
  async function withdraw(ref, input) {
    const { reasonCode = 'skipped', reasonDetail, ...request } = parse(input, SCHEMAS.withdraw);
    // A typed reason is kept only with "other". Text from before switching to another answer is never sent or kept.
    if ((reasonCode === 'other') !== (reasonDetail !== undefined)) throw invalid();
    const { base, generation } = generationOf(ref.uid), next = db.collection('authGenerations').doc(base);
    const finished = await db.runTransaction(async tx => {
      const [accountDoc, nextDoc] = await tx.getAll(ref.account, next), data = accountDoc.data();
      // A retry after a lost answer. Once finished, nothing is repeated.
      if (data?.status === 'withdrawn') return data.dataDeleted === true;
      const account = readAccount(data);
      if (!accountDoc.exists) throw gone('epoch_changed');
      assertEpochs(account, request);
      const at = now(), retentionUntil = new Date(at + retentionDays * 24 * HOUR);
      tx.update(ref.account, { status: 'withdrawn', withdrawnAt: new Date(at), dataDeleted: false, retentionUntil });
      tx.set(next, { generation: Math.max(nextDoc.data()?.generation ?? 0, generation + 1) });
      tx.create(db.collection('withdrawalEvents').doc(randomUUID()), { withdrawnOn: kstDate(at), reasonCode,
        ...(reasonDetail ? { reasonDetail: reasonDetail.trim() } : {}), reasonPolicyVersion: WITHDRAW_REASON_VERSION, retentionUntil });
      return false;
    });
    if (!finished) await finishWithdrawal(db, deleteAuthUser, ref.uid);
    return { serverNow: now() };
  }

  /** POST /archive/search: diaries whose title, text or a reflection contains the query (see SEARCH_PAGE), and/or that
   * have a reflection, newest first, one result per diary. Never trash, drafts or other users: only users/{token uid}.
   * The query travels in the body only and is never logged or stored. The cursor is the last diary checked, not the
   * last one found, bound to this user, query, filter, month and epochs, and to 30 minutes. It holds a hash, never the
   * query. ponytail: not signed (no secret here), so the app could make one: it can still only move within the user's
   * own diaries, and the call's limits hold (SRCH-18). Signing needs a server secret; add one if a cursor ever carries
   * more than a position. */
  let searching = 0;
  async function searchArchive(ref, input) {
    const request = parse(input, SCHEMAS.search), query = searchKey(request.query), started = now();
    if (Array.from(query).length > MAX_QUERY || (!query && !request.withReflection)) throw invalid();
    if (searching >= searchParallel) throw new ApiError(429, 'search_limit', { retryAfterMs: 1_000 });
    // The most this call can read is taken first, so calls at the same time can never spend more than the budget.
    const reservation = searchBudget(ref.uid, searchCallReads);
    if (reservation.waitMs > 0) throw new ApiError(429, 'search_limit', { retryAfterMs: reservation.waitMs });
    const stats = { entryReads: 0, noteReads: 0, queries: 0 };
    searching++;
    try { return await scanArchive(ref, request, query, started, stats); } finally {
      searching--;
      reservation.release(stats.entryReads + stats.noteReads);
    }
  }
  async function scanArchive(ref, request, query, started, stats) {
    const accountData = (await ref.account.get()).data();
    if (!accountData && generationOf(ref.uid).generation > 0) throw gone('withdrawn');
    const account = readAccount(accountData);
    assertEpochs(account, request);
    const bound = createHash('sha256').update(JSON.stringify([ref.uid, query, request.withReflection, request.scopeMonth ?? null,
      account.ownerEpoch, account.contentEpoch])).digest('base64url');
    let { last, size } = request.cursor === null ? { last: null, size: SEARCH_CHUNK } : readCursor(request.cursor, bound, started);
    let diaries = ref.all('entries');
    if (request.scopeMonth) diaries = diaries.where('entryDate', '>=', request.scopeMonth + '-01').where('entryDate', '<=', request.scopeMonth + '-31');
    diaries = diaries.orderBy('entryDate', 'desc').orderBy('createdAt', 'desc').orderBy('__name__', 'desc');
    const items = [], reads = () => stats.entryReads + stats.noteReads;
    let bytes = 0, done = false, checked = 0, pending = 0, retrySize;
    /** One page of the reflections of up to 30 diaries, counted into `tally` (count, and the newest one containing the
     * query, in matchEntry's order): never all their text at once. null when it could pass searchCallReads, or the
     * call's time is up. */
    async function notePage(ids, tally, after) {
      if (reads() + pending + SEARCH_NOTE_PAGE > searchCallReads || now() - started >= SEARCH_DEADLINE_MS) return null;
      pending += SEARCH_NOTE_PAGE;
      try {
        const notes = ref.all('reflections').where('entryId', 'in', ids);
        const page = await (after ? notes.startAfter(after) : notes).limit(SEARCH_NOTE_PAGE).get();
        stats.queries++; stats.noteReads += Math.max(1, page.size);
        for (const doc of page.docs) {
          const note = { id: doc.id, ...doc.data() }, t = tally.get(note.entryId);
          if (!t) continue;
          t.count++;
          if (query && searchKey(note.body).includes(query) && (!t.best || note.createdAt > t.best.createdAt ||
            (note.createdAt === t.best.createdAt && note.id > t.best.id))) t.best = note;
        }
        return page;
      } finally { pending -= SEARCH_NOTE_PAGE; }
    }
    // A new chunk of diaries also always fits under searchCallReads.
    scan: while (reads() < Math.min(SEARCH_MAX_READS, searchCallReads - SEARCH_CHUNK_MAX) && now() - started < SEARCH_DEADLINE_MS) {
      const docs = (await (last ? diaries.startAfter(last.d, last.c, last.i) : diaries).limit(size).get()).docs;
      stats.queries++; stats.entryReads += Math.max(1, docs.length);
      if (!docs.length) { done = true; break; }
      // Every reflection of these diaries: its text is searched, and its count is shown (also for the filter alone).
      // First pages at once; a group with more is finished in order, so earlier diaries never wait for later ones.
      const tally = new Map(docs.map(doc => [doc.id, { count: 0, best: null }]));
      const groups = Array.from({ length: Math.ceil(docs.length / 30) }, (_, i) => docs.slice(i * 30, i * 30 + 30).map(doc => doc.id));
      const pages = await Promise.all(groups.map(ids => notePage(ids, tally)));
      let complete = 0;
      for (let g = 0; g < groups.length; g++) {
        let page = pages[g];
        while (page?.size === SEARCH_NOTE_PAGE) page = await notePage(groups[g], tally, page.docs.at(-1));
        if (!page) break;
        complete += groups[g].length;
      }
      for (const doc of docs.slice(0, complete)) {
        const entry = doc.data(), { count, best } = tally.get(doc.id);
        const match = request.withReflection && !count ? undefined : matchEntry(entry, best ? [best] : [], query);
        if (match !== undefined) {
          // A further result: the page is full and there is more. The next call starts with this diary.
          if (items.length === request.limit) break scan;
          const item = { entry: { id: doc.id, ...entry }, reflectionCount: count, match };
          const itemBytes = Buffer.byteLength(JSON.stringify(item));
          if (items.length && bytes + itemBytes > SEARCH_MAX_BYTES) break scan;
          bytes += itemBytes; items.push(item);
        }
        last = { d: entry.entryDate, c: entry.createdAt, i: doc.id };
        checked++;
      }
      if (complete < docs.length) {
        // Reflections ran past this call's reads or time: the first diary not finished is the next call's first. If not
        // even one was finished, the next call reads one diary at a time; one diary alone with that many (only possible
        // by writing to Firestore directly) is refused, never shown as checked.
        if (!checked && size === 1) throw new ApiError(429, 'search_limit');
        if (!checked) retrySize = 1;
        break;
      }
      if (docs.length < size) { done = true; break; }
      if (items.length === request.limit) break;
      // As many as the results so far say are still needed (with a margin), never more than double.
      const hits = items.length;
      size = Math.min(size * 2, SEARCH_CHUNK_MAX, hits ? Math.max(SEARCH_CHUNK, Math.ceil((request.limit - hits) * stats.entryReads / hits * 1.5)) : Infinity);
    }
    onSearchStats({ ...stats, items: items.length, done, ms: now() - started });
    return { items, nextCursor: done ? null : writeCursor(last, retrySize, bound, started), serverNow: now() };
  }
  const writeCursor = (last, size, bound, at) =>
    Buffer.from(JSON.stringify({ ...last, ...(size ? { s: size } : {}), f: bound, x: at + SEARCH_CURSOR_MS })).toString('base64url');
  function readCursor(cursor, bound, at) {
    let value;
    try { value = JSON.parse(Buffer.from(cursor, 'base64url').toString()); } catch { throw gone('search_expired'); }
    const { d, c, i, s, f, x, ...rest } = value ?? {};
    const fromStart = d === undefined && c === undefined && i === undefined;
    if (Object.keys(rest).length || f !== bound || !(x > at && x <= at + SEARCH_CURSOR_MS) ||
      !(fromStart || (isDate(d) && isText(40)(c) && isId(i))) ||
      !(s === undefined || (Number.isInteger(s) && s >= 1 && s <= SEARCH_CHUNK_MAX))) throw gone('search_expired');
    return { last: fromStart ? null : { d, c, i }, size: s ?? SEARCH_CHUNK };
  }

  async function getCommitStatus(ref, mutationId) {
    if (!isId(mutationId)) throw invalid();
    const [accountDoc, operationDoc] = await db.getAll(ref.account, ref.operation(mutationId));
    const account = readAccount(accountDoc.data());
    if (!operationDoc.exists) return { commit: null };
    const { draftId: _draftId, ownerEpoch, contentEpoch, ...receipt } = operationDoc.data();
    assertEpochs(account, { ownerEpoch, contentEpoch });
    return { commit: receipt };
  }

  // In-app questions and future-artwork ideas. Only the verified owner can submit/read.
  // A per-account, server-clock daily counter prevents a client from bypassing the limit with new IDs.
  // Replies are set by the operator in the Firebase Admin console, never by a user request.
  async function submitSupport(ref, raw) {
    const input = parse(raw, SCHEMAS.support);
    const message = input.message.trim();
    if (message.length < 10 || [...message].some(ch => ch.charCodeAt(0) < 32 && ch.charCodeAt(0) !== 9 && ch.charCodeAt(0) !== 10 && ch.charCodeAt(0) !== 13)) throw invalid();
    const at = now(), today = kstDate(at);
    if (input.kind === 'artwork'
      ? (!input.month || input.month <= today.slice(0, 7))
      : input.month !== undefined) throw invalid();
    const ticket = ref.support(input.requestId);
    const result = await db.runTransaction(async tx => {
      const [accountDoc, existing] = await tx.getAll(ref.account, ticket);
      const account = readAccount(accountDoc.data());
      if (existing.exists) {
        const previous = existing.data();
        if (previous.kind === input.kind && previous.message === message && (previous.month ?? null) === (input.month ?? null)) {
          return { id: input.requestId, duplicate: true, serverNow: at };
        }
        throw conflict('request_changed');
      }
      if (noticeMissing(account)) throw new ApiError(428, 'notice_required');
      const used = account.supportDay === today ? (account.supportCount ?? 0) : 0;
      if (used >= 5) throw new ApiError(429, 'rate_limited', { retryAfterMs: 60_000 });
      tx.create(ticket, {
        ownerId: ref.uid, kind: input.kind, message, ...(input.month ? { month: input.month } : {}),
        createdAt: new Date(at), expiresAt: new Date(at + 90 * 24 * HOUR),
        status: 'received', reply: null, repliedAt: null,
      });
      tx.update(ref.account, { supportDay: today, supportCount: used + 1 });
      return { id: input.requestId, duplicate: false, serverNow: at };
    });
    // The operator's new-inquiry alert is a log-based metric on this line: the kind only, never the user or the message.
    if (!result.duplicate) console.log('support_received', input.kind);
    return result;
  }
  async function listSupport(ref) {
    const account = await ref.account.get();
    if (!account.exists) throw gone('account_missing');
    readAccount(account.data()); // A withdrawn account must not read any residual tickets.
    const at = now();
    const docs = await ref.all('supportTickets').orderBy('createdAt', 'desc').limit(50).get();
    const items = docs.docs.filter(d => millis(d.data().expiresAt) > at).slice(0, 30).map(d => {
      const item = d.data();
      return {
        id: d.id, kind: item.kind, ...(item.month ? { month: item.month } : {}),
        message: item.message, createdAt: millis(item.createdAt),
        status: item.status === 'answered' ? 'answered' : 'received',
        reply: typeof item.reply === 'string' ? item.reply : null,
        repliedAt: item.repliedAt ? millis(item.repliedAt) : null,
      };
    });
    return { items, serverNow: at };
  }

  // ---- HTTP ----
  async function owner(request) {
    const token = /^Bearer (\S+)$/.exec(request.headers.get('Authorization') ?? '')?.[1];
    if (!token) throw new ApiError(401, 'unauthorized');
    let user;
    try { user = await verifyIdToken(token); } catch (error) {
      // Google's public keys could not be loaded: the user's token was not rejected.
      throw error?.code === 'auth/internal-error' ? new ApiError(503, 'unavailable') : new ApiError(401, 'unauthorized');
    }
    // As in the Security Rules, only the verified Toss sign-in (custom token) is accepted.
    if (!isId(user?.uid) || user.firebase?.sign_in_provider !== 'custom') throw new ApiError(401, 'unauthorized');
    return paths(user.uid);
  }
  async function readJson(request) {
    // Our own type, never application/json: Cloud Functions parses that before this code runs and logs the start of a
    // body it cannot read, which could be a diary. This one reaches us untouched (rawBody).
    if (!(request.headers.get('Content-Type') ?? '').toLowerCase().startsWith('application/vnd.dajeongrok+json')) throw new ApiError(415, 'invalid');
    if (Number(request.headers.get('Content-Length')) > MAX_BODY_BYTES) throw new ApiError(413, 'invalid');
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > MAX_BODY_BYTES) throw new ApiError(413, 'invalid');
    try { return JSON.parse(new TextDecoder().decode(bytes)); } catch { throw invalid(); }
  }
  const rateLimit = makeRateLimit(requestsPerMinute, now), searchBudget = makeSearchReadBudget(searchReadsPerMinute, now);
  async function route(request) {
    const url = new URL(request.url), ref = await owner(request);
    const waitMs = rateLimit(ref.uid);
    if (waitMs > 0) throw new ApiError(429, 'rate_limited', { retryAfterMs: waitMs });
    let parts;
    try { parts = url.pathname.split('/').slice(1).map(decodeURIComponent); } catch { throw invalid(); }
    const [first, second, third] = parts;
    switch (`${request.method} ${first} ${parts.length}`) {
      case 'GET account 1': return getAccount(ref);
      case 'POST account 2':
        if (second === 'delete-all') return deleteAll(ref, await readJson(request));
        if (second === 'withdraw') return withdraw(ref, await readJson(request));
        if (second === 'rejoin') return rejoin(ref, await readJson(request));
        if (second === 'notice') return confirmNotice(ref, await readJson(request));
        break;
      case 'POST draft-sessions 1': return beginDraft(ref, await readJson(request));
      case 'GET drafts 2': return getDraft(ref, second, url.searchParams.get('draftId'));
      case 'PUT drafts 2': return putDraft(ref, second, await readJson(request));
      case 'POST drafts 3': if (third === 'close') return closeDraft(ref, second, await readJson(request)); break;
      case 'POST entries 2': if (second === 'commit') return commitEntry(ref, await readJson(request)); break;
      case 'POST entries 3': if (third === 'delete') return deleteEntry(ref, second, await readJson(request)); break;
      case 'PUT preferences 2': if (second === 'boundary-hour') return saveBoundaryHour(ref, await readJson(request)); break;
      case 'GET entries 3': if (second === 'operations') return getCommitStatus(ref, third); break;
      case 'POST archive 2': if (second === 'search') return searchArchive(ref, await readJson(request)); break;
      case 'GET support 1': return listSupport(ref);
      case 'POST support 1': return submitSupport(ref, await readJson(request));
      case 'GET trash 1': return listTrash(ref);
      case 'POST trash 3':
        if (third === 'restore') return restoreEntry(ref, second, await readJson(request));
        if (third === 'purge') return purgeTrashed(ref, second, await readJson(request));
        break;
    }
    throw new ApiError(404, 'invalid');
  }

  return async function handle(request) {
    const origin = request.headers.get('Origin');
    const allowed = origin !== null && allowedOrigins.includes(origin);
    const headers = {
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin',
      ...(allowed ? { 'Access-Control-Allow-Origin': origin } : {}),
    };
    const respond = (status, payload) => new Response(JSON.stringify(payload), {
      status, headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' } });
    if (!allowed) return respond(403, { error: 'unauthorized' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...headers,
      'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '300' } });
    try { return respond(200, await route(request)); } catch (error) {
      // Provider errors can quote paths or text, so they are never returned or logged.
      return error instanceof ApiError ? respond(error.status, { error: error.code, ...error.details }) : respond(503, { error: 'unavailable' });
    }
  };
}

/** The daily cleanup, for users who never open the app again. Every step is safe to repeat and to run at the same time as
 * the API, and each document is removed on its own, so a run that stops part way simply continues next time.
 *   trash with purgeAt <= now                a trashed diary and its reflections, 7 days after deletion
 *   userLifecycle with dataDeleted == false  a withdrawal whose deletion stopped part way
 *   withdrawalEvents, userLifecycle          withdrawal records after retentionUntil
 * The trash query needs the collection-group purgeAt override in firestore.indexes.json. At most pageSize x maxPages of
 * each kind per run; the rest waits for the next day. */
export async function sweepExpired({ db, deleteAuthUser, now = Date.now, pageSize = 200, maxPages = 25 }) {
  const at = new Date(now()), removed = { trash: 0, reflections: 0, withdrawals: 0, events: 0, accounts: 0, support: 0 };
  const failed = [];
  // Each kind on its own: one failing query (a missing index, say) must not stop finishing withdrawals, and one failing
  // document must not stop the others of its kind. The run still reports it (`failed`; one structured log line with the
  // kind, how many errors and the first error code: no paths or user IDs), so the scheduler marks the day as failed.
  const each = async (kind, query, step) => {
    let errors = 0, code;
    const fail = error => { errors++; code ??= String(error?.code ?? 'unknown'); };
    try {
      for (let page = 0; page < maxPages; page++) {
        const found = await query.limit(pageSize).get();
        let done = 0;
        for (const doc of found.docs) { try { if (await step(doc)) done++; } catch (error) { fail(error); } }
        if (found.size < pageSize || !done) break;
      }
    } catch (error) { fail(error); }
    if (!errors) return;
    failed.push(kind);
    console.error(JSON.stringify({ severity: 'ERROR', message: 'cleanup step failed', step: kind, errors, code }));
  };
  await each('trash', db.collectionGroup('trash').where('purgeAt', '<=', at), async doc => {
    removed.reflections += await removeTrashed(db, doc.ref);
    return ++removed.trash;
  });
  await each('support', db.collectionGroup('supportTickets').where('expiresAt', '<=', at), async doc => {
    await doc.ref.delete(); return ++removed.support;
  });
  await each('withdrawals', db.collection('userLifecycle').where('dataDeleted', '==', false), async doc => {
    await finishWithdrawal(db, deleteAuthUser, doc.id);
    return ++removed.withdrawals;
  });
  await each('events', db.collection('withdrawalEvents').where('retentionUntil', '<=', at), async doc => { await doc.ref.delete(); return ++removed.events; });
  await each('accounts', db.collection('userLifecycle').where('retentionUntil', '<=', at), async doc => {
    // Only once the data is gone: without this record, leftover data would block joining instead of being deleted.
    if (doc.data().dataDeleted !== true) return false;
    // A token of the closed account can still write a setting in its last hour, or a late sign-in recreate its Firebase
    // user: both go now. Then the generation is forgotten too, unless the user has started again since.
    await eraseUserData(db, doc.id);
    await deleteSignIn(deleteAuthUser, doc.id);
    const { base, generation } = generationOf(doc.id), next = db.collection('authGenerations').doc(base);
    await db.runTransaction(async tx => {
      const [nextDoc, newer] = await tx.getAll(next, db.collection('userLifecycle').doc(generationUid(base, generation + 1)));
      if (nextDoc.data()?.generation === generation + 1 && !newer.exists) tx.delete(next);
      tx.delete(doc.ref);
    });
    return ++removed.accounts;
  });
  return { ...removed, failed };
}
