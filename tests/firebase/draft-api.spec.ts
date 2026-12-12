/**
 * Draft and diary-save API on local emulators: real gateway -> real ID token check -> Admin SDK transactions.
 * Fake users and fake diaries only. The server clock is controlled; device clocks are never sent.
 */
import { test, expect } from '@playwright/test';
import { signInAnonymously, signInWithCustomToken } from 'firebase/auth';
import { WITHDRAW_REASON_VERSION, makeDraftApi, makeRateLimit, sweepExpired } from '../../backend/drafts/draft-api.mjs';
import { makeFirebaseSessionIssuer } from '../../backend/auth/auth-service.mjs';
import { collection, doc, getDocs, setDoc } from 'firebase/firestore';
import { createDraftGateway } from '../../src/data/access/draftGateway';
import type { DraftSlot, DraftSyncGateway } from '../../src/data/access/contract';
import { ORIGIN, PROJECT, adminAuth, adminDb, api, callApi, client, clock, closeClients, code, device, host, kst, port } from './support';

const HOUR = 3_600_000, NEW = 'new-current' as const, TODAY = '2026-12-10', YESTERDAY = '2026-12-09';
const JOINED = kst('2026-12-05T10:00:00'), START = '2026-12-01';
const EPOCHS = { ownerEpoch: 1, contentEpoch: 1 };
test.beforeEach(async () => {
  const reset = await fetch(`http://${host}:${port}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  expect(reset.ok).toBe(true);
  clock.now = kst('2026-12-10T12:00:00');
  for (const uid of ['A', 'B']) await account(uid).set({ ...EPOCHS, status: 'active', joinedAt: new Date(JOINED) });
});
test.afterEach(closeClients);

/** Starts and awaits every call, so none is left running or rejects unnoticed. */
const codes = (...calls: Promise<unknown>[]) => Promise.all(calls.map(code));
const user = (uid = 'A') => adminDb.collection('users').doc(uid);
const stored = async (path: string, uid = 'A') => (await user(uid).collection(path.split('/')[0]!).doc(path.split('/')[1]!).get()).data();
const counts = async (uid = 'A') => Promise.all(['entries', 'entryIndex'].map(async name => (await user(uid).collection(name).get()).size));
const account = (uid = 'A') => adminDb.collection('userLifecycle').doc(uid);
const joinedAt = async (uid = 'A') => (await account(uid).get()).data()?.joinedAt?.toMillis();
const deleteAll = (uid = 'A') => account(uid).update({ contentEpoch: 2 });
const setBoundary = (gateway: DraftSyncGateway, boundaryHour: number) => gateway.saveBoundaryHour({ boundaryHour, ...EPOCHS });

/** One device's copy of one draft. */
async function copy(gateway: DraftSyncGateway, draftId: string, options: { writer?: string; entryDate?: string; edit?: [id: string, revision: number]; begin?: boolean; sessionId?: string; contentEpoch?: number } = {}) {
  const { writer = 'phone', entryDate = TODAY, edit, contentEpoch = 1 } = options;
  const epochs = { ownerEpoch: 1, contentEpoch }, slot: DraftSlot = edit ? `edit-${edit[0]}` : NEW;
  const begin = (date = entryDate) => gateway.beginDraft({ draftId, entryDate: date, ...epochs,
    ...(edit ? { mode: 'edit', entryId: edit[0], baseRevision: edit[1] } : { mode: 'new' }) });
  const sessionId = options.sessionId ?? (await begin()).sessionId;
  const write = (body: string, seq: number, more: object) => ({
    draftId, sessionId, writerId: writer, mutationId: `${writer}_${seq}`, clientChangeSeq: seq, entryDate, title: '', body, ...epochs, ...more });
  return {
    sessionId, begin, slot,
    put: (body: string, seq: number, expectedServerVersion: number, more = {}) => gateway.putDraft(slot, { expectedServerVersion, ...write(body, seq, more) }),
    commit: (body: string, seq: number, knownServerVersion: number, more = {}) =>
      gateway.commitEntry({ knownServerVersion, ...write(body, seq, { mutationId: `${writer}_commit_${seq}`, ...more }) }),
    close: (reason: 'discard' | 'replace' = 'discard') => gateway.closeDraft(slot, { draftId, reason, ...epochs }),
  };
}

test('DD-02/06: a synced draft can be restored on another device, and is not a diary', async () => {
  const phone = (await device('A')).gateway, tablet = (await device('A')).gateway;
  expect(await phone.getAccount()).toEqual({ ...EPOCHS, earliestEntryDate: START, serverNow: clock.now, notice: { required: null, confirmed: null }, analyticsAllowed: true });
  const draft = await copy(phone, 'd1');
  expect(await phone.getDraft(NEW, 'd1')).toEqual({ ...EPOCHS, serverNow: clock.now, draft: null, session: { status: 'active' } });
  expect(await draft.put('가상 칭찬', 1, 0, { title: '제목', referencePrompt: '질문' }))
    .toEqual({ serverVersion: 1, ackedChangeSeq: 1, expiresAt: clock.now + 12 * HOUR, serverNow: clock.now });
  expect((await tablet.getDraft(NEW)).draft).toEqual({
    draftId: 'd1', sessionId: draft.sessionId, mode: 'new', entryDate: TODAY, title: '제목', body: '가상 칭찬', referencePrompt: '질문',
    serverVersion: 1, lastWriterId: 'phone', lastChangeSeq: 1,
    startedAt: clock.now, acceptedEditAt: clock.now, expiresAt: clock.now + 12 * HOUR,
  });
  expect(await counts()).toEqual([0, 0]);
});

test('DD-04: sending the same text again, or only reading it, writes nothing and never extends the deadline', async () => {
  const { gateway } = await device('A'), draft = await copy(gateway, 'd1');
  const first = await draft.put('그대로인 글', 1, 0);
  clock.now += 5 * HOUR;
  await draft.begin();
  await gateway.getDraft(NEW, 'd1');
  expect(await draft.put('그대로인 글', 1, 0)).toMatchObject({ serverVersion: 1, expiresAt: first.expiresAt });
  expect(await draft.put('그대로인 글', 2, 1)).toMatchObject({ serverVersion: 1, ackedChangeSeq: 2, expiresAt: first.expiresAt });
  expect((await gateway.getDraft(NEW)).draft!.expiresAt).toBe(first.expiresAt);
  expect((await draft.put('진짜로 고친 글', 3, 1)).expiresAt).toBe(clock.now + 12 * HOUR);
});

test('DD-13: after a lost response, retries and newer text both work; a late older request changes nothing', async () => {
  const { gateway } = await device('A'), draft = await copy(gateway, 'd1');
  await draft.put('응답을 못 받은 글', 1, 0);
  expect(await draft.put('응답을 못 받은 글', 1, 0)).toMatchObject({ serverVersion: 1 }); // same request again
  clock.now += 25_000;
  expect(await draft.put('더 쓴 글', 2, 0)).toMatchObject({ serverVersion: 2 }); // this device still believes version 0
  expect(await draft.put('응답을 못 받은 글', 1, 0)).toMatchObject({ serverVersion: 2, ackedChangeSeq: 2 });
  expect(await code(draft.put('같은 번호의 다른 글', 2, 2))).toBe('version_conflict');
  expect((await gateway.getDraft(NEW)).draft!.body).toBe('더 쓴 글');
});

test('DD-14: two devices never overwrite each other; a split copy can be saved but does not take the slot', async () => {
  const phone = (await device('A')).gateway, tablet = (await device('A')).gateway;
  clock.now = kst('2026-12-10T14:00:00');
  const one = await copy(phone, 'd1', { entryDate: YESTERDAY });
  await one.put('함께 본 글', 1, 0);
  clock.now += 25_000;
  const two = await copy(tablet, 'd1', { writer: 'tablet', sessionId: one.sessionId, entryDate: YESTERDAY });
  expect(await two.put('태블릿에서 이어 쓴 글', 1, 1)).toMatchObject({ serverVersion: 2 });
  clock.now += 25_000;
  expect(await code(one.put('휴대폰에서 이어 쓴 글', 2, 1))).toBe('version_conflict');
  // Saving would remove the tablet text from the server, so it is refused as well.
  expect(await code(one.commit('휴대폰에서 이어 쓴 글', 2, 1))).toBe('version_conflict');
  expect((await phone.getDraft(NEW)).draft!.body).toBe('태블릿에서 이어 쓴 글');

  clock.now = kst('2026-12-11T00:30:00'); // the chosen date is now two days ago
  const split = await copy(phone, 'd2', { writer: 'phone2', entryDate: YESTERDAY });
  expect(await code(split.put('휴대폰에서 이어 쓴 글', 1, 0))).toBe('slot_conflict');
  expect(await split.commit('휴대폰에서 이어 쓴 글', 1, 0)).toMatchObject({ entryId: 'd2', entryDate: YESTERDAY });
  expect((await tablet.getDraft(NEW)).draft!.body).toBe('태블릿에서 이어 쓴 글');
  expect(await two.commit('태블릿에서 이어 쓴 글', 1, 2)).toMatchObject({ entryId: 'd1' });
  expect(await counts()).toEqual([2, 2]);
});

test('two devices that write at the same moment: exactly one wins', async () => {
  const phone = (await device('A')).gateway, tablet = (await device('A')).gateway;
  const one = await copy(phone, 'd1');
  await one.put('시작', 1, 0);
  clock.now += 25_000;
  const two = await copy(tablet, 'd1', { writer: 'tablet', sessionId: one.sessionId });
  const results = await Promise.all([code(one.put('휴대폰', 2, 1)), code(two.put('태블릿', 1, 1))]);
  expect(results.filter(r => r === 'resolved')).toHaveLength(1);
  expect((await phone.getDraft(NEW)).draft!.serverVersion).toBe(2);
});

test('a different draft in the same slot is never replaced, until it ends or expires', async () => {
  const phone = (await device('A')).gateway, tablet = (await device('A')).gateway;
  await (await copy(phone, 'd1')).put('먼저 쓴 글', 1, 0);
  const other = await copy(tablet, 'd2', { writer: 'tablet' });
  expect(await code(other.put('나중에 쓴 글', 1, 0))).toBe('slot_conflict');
  expect((await tablet.getDraft(NEW)).draft!.body).toBe('먼저 쓴 글');
  await (await copy(phone, 'd1')).close();
  expect(await other.put('나중에 쓴 글', 1, 0)).toMatchObject({ serverVersion: 1 });
  // An emptied new draft is not offered and does not block the next one.
  clock.now += 25_000;
  await other.put('', 2, 1);
  expect((await phone.getDraft(NEW, 'd2'))).toMatchObject({ draft: null, session: { status: 'active' } });
  expect(await (await copy(phone, 'd3')).put('다른 글', 1, 0)).toMatchObject({ serverVersion: 1 });
});

test('DD-16: a discarded draft keeps no text and nothing that arrives later can bring it back', async () => {
  const { gateway } = await device('A'), draft = await copy(gateway, 'd1');
  await draft.put('버릴 글', 1, 0);
  await draft.close(); await draft.close();
  expect(await codes(draft.put('늦은 글', 2, 1), draft.begin(), draft.commit('늦은 글', 2, 1))).toEqual(['closed', 'closed', 'closed']);
  expect(await gateway.getDraft(NEW, 'd1')).toMatchObject({ draft: null, session: { status: 'closed' } });
  expect(JSON.stringify([await stored('drafts/new-current'), await stored('writingSessions/d1')])).not.toContain('글');
  // Discarded before its begin request arrived.
  await gateway.closeDraft(NEW, { draftId: 'd2', reason: 'replace', ...EPOCHS });
  expect(await code(copy(gateway, 'd2'))).toBe('closed');
  // Closing an old draft leaves the new one in the same slot alone.
  await (await copy(gateway, 'd3')).put('새 글', 1, 0);
  await draft.close();
  expect((await gateway.getDraft(NEW)).draft!.body).toBe('새 글');
  expect(await counts()).toEqual([0, 0]);
});

test('a draft cannot be written without a session from the server', async () => {
  const { gateway } = await device('A');
  const forged = await copy(gateway, 'd1', { sessionId: 'made-up-session' });
  expect(await code(forged.put('글', 1, 0))).toBe('closed');
  expect(await code(forged.commit('글', 1, 0))).toBe('closed');
  await copy(gateway, 'd1');
  expect(await code(forged.put('글', 1, 0))).toBe('closed');
  expect([await stored('drafts/new-current'), await counts()]).toEqual([undefined, [0, 0]]);
});

test('DD-17: saving stores the text on screen, not the autosave, and finishes the draft in one step', async () => {
  const { gateway, repo } = await device('A'), draft = await copy(gateway, 'd1', { entryDate: YESTERDAY });
  await draft.put('자동 저장된 글', 1, 0);
  const receipt = await draft.commit('마지막 글자까지 쓴 글', 2, 1, { title: '제목', referencePrompt: '질문' });
  expect(receipt).toEqual({ entryId: 'd1', revision: 1, entryDate: YESTERDAY, createdAt: '2026-12-10T03:00:00.000Z',
    updatedAt: '2026-12-10T03:00:00.000Z', mutationId: 'phone_commit_2', writerId: 'phone', changeSeq: 2, artworkClosed: false });
  expect(await repo.listMonth('2026-12')).toEqual([{ id: 'd1', entryDate: YESTERDAY, createdAt: receipt.createdAt, updatedAt: receipt.updatedAt,
    revision: 1, title: '제목', body: '마지막 글자까지 쓴 글', referencePrompt: '질문' }]);
  expect(await repo.listYearIndex(2026)).toMatchObject([{ id: 'd1', entryDate: YESTERDAY, revision: 1, reflectionCount: 0 }]);
  expect(await code(draft.put('늦게 도착한 자동 저장', 1, 1))).toBe('committed');
  expect(await gateway.getDraft(NEW, 'd1')).toMatchObject({ draft: null, session: { status: 'committed', commit: receipt } });
  const leftovers = JSON.stringify([await stored('drafts/new-current'), await stored('writingSessions/d1'), await stored('operations/phone_commit_2')]);
  for (const text of ['자동 저장된', '마지막 글자', '제목', '질문']) expect(leftovers).not.toContain(text);
});

test('DD-13: a repeated save is one diary; changed text is never reported as the saved one', async () => {
  const { gateway } = await device('A'), draft = await copy(gateway, 'd1');
  expect(await gateway.getCommitStatus('phone_commit_1')).toBeNull();
  const results = await Promise.all([draft.commit('한 번만', 1, 0), draft.commit('한 번만', 1, 0)]);
  expect(results[1]).toEqual(results[0]);
  clock.now += HOUR;
  expect(await draft.commit('한 번만', 1, 0)).toEqual(results[0]);
  expect(await gateway.getCommitStatus('phone_commit_1')).toEqual(results[0]);
  expect(await code(draft.commit('같은 번호의 다른 글', 1, 0))).toBe('conflict');
  const changed = await draft.commit('저장 뒤에 고친 글', 2, 0).catch(e => e);
  expect([changed.code, changed.commit]).toEqual(['committed', results[0]]);
  expect((await stored('entries/d1'))!.body).toBe('한 번만');
  expect(await counts()).toEqual([1, 1]);
});

test('DD-15: an edit keeps its date and reflections; it is refused if the diary changed or was deleted', async () => {
  const { gateway, repo } = await device('A');
  await (await copy(gateway, 'one')).commit('원문', 1, 0, { title: '지울 제목' });
  await (await copy(gateway, 'two', { writer: 'w2' })).commit('같은 날 다른 일기', 1, 0);
  await repo.saveReflection({ id: 'n', entryId: 'one', body: '마음', reflectionDate: TODAY, createdAt: 'c', updatedAt: 'u' });
  clock.now += 40 * 24 * HOUR; // a much older diary can still be edited, with its own date
  const edit = await copy(gateway, 'e1', { edit: ['one', 1], writer: 'w3' });
  const stale = await copy(gateway, 'e2', { edit: ['one', 1], writer: 'w4' });
  await edit.put('고치는 중', 1, 0);
  expect([(await gateway.getDraft('edit-two')).draft, (await gateway.getDraft(NEW)).draft]).toEqual([null, null]);
  expect((await gateway.getDraft('edit-one')).draft).toMatchObject({ mode: 'edit', entryId: 'one', baseRevision: 1, entryDate: TODAY });
  for (const other of ['2027-01-18', YESTERDAY]) expect(await code(copy(gateway, 'e3', { edit: ['one', 1], entryDate: other }))).toBe('date_not_allowed');
  expect(await code(edit.commit('날짜를 바꾼 글', 2, 1, { entryDate: YESTERDAY }))).toBe('date_not_allowed');
  expect(await edit.commit('고친 글', 2, 1)).toMatchObject({ entryId: 'one', revision: 2, entryDate: TODAY, createdAt: '2026-12-10T03:00:00.000Z' });
  expect(await repo.getEntry('one')).toMatchObject({ body: '고친 글', title: undefined, revision: 2, entryDate: TODAY });
  expect((await repo.listYearIndex(2026)).find(e => e.id === 'one')).toMatchObject({ revision: 2, reflectionCount: 1 });

  expect(await code(stale.commit('예전 글에서 고친 글', 1, 0))).toBe('revision_changed');
  expect(await code(copy(gateway, 'e4', { edit: ['one', 1] }))).toBe('revision_changed');
  expect((await repo.getEntry('one'))!.body).toBe('고친 글');

  const late = await copy(gateway, 'e5', { edit: ['one', 2], writer: 'w5' });
  await late.put('지워진 일기의 초안', 1, 0);
  expect(await gateway.deleteEntry('one', { expectedRevision: 2, ...EPOCHS })).toBe(true);
  expect((await gateway.getDraft('edit-one')).draft).toBeNull();
  expect(await code(late.commit('지워진 일기의 초안', 1, 1))).toBe('entry_missing');
  expect(await code(copy(gateway, 'e6', { edit: ['one', 2] }))).toBe('entry_missing');
  // An entry marked deleted the old way cannot be edited either.
  await user().collection('entries').doc('two').update({ deletedAt: 'x' });
  expect(await code(copy(gateway, 'e7', { edit: ['two', 1] }))).toBe('entry_missing');
  expect(await counts()).toEqual([1, 1]);
});

test('DD-10/11: a date stays valid after midnight, a new month or a new year', async () => {
  const { gateway, repo } = await device('A');
  for (const [draftId, start, end, date] of [
    ['midnight', '2026-12-10T23:59:00', '2026-12-11T00:10:00', '2026-12-10'],
    ['older', '2026-12-14T23:59:00', '2026-12-15T00:10:00', '2026-12-02'],
    ['new-year', '2026-12-31T23:59:00', '2027-01-01T00:10:00', '2026-12-31'],
  ] as const) {
    clock.now = kst(start);
    const draft = await copy(gateway, draftId, { entryDate: date, writer: draftId });
    await draft.put('자정 전에 쓴 글', 1, 0);
    clock.now = kst(end);
    await draft.put('자정 뒤에도 이어 쓴 글', 2, 1);
    expect(await draft.commit('자정을 넘겨 저장한 글', 3, 2)).toMatchObject({ entryId: draftId, entryDate: date });
  }
  expect([(await repo.listMonth('2026-12')).map(e => e.id), await repo.listMonth('2027-01')]).toEqual([['new-year', 'midnight', 'older'], []]);

  // The user's day boundary only suggests a date. The limit is always the real date in Korea.
  await setBoundary(gateway, 3);
  clock.now = kst('2027-02-04T23:59:59');
  expect(await code(copy(gateway, 'tomorrow', { entryDate: '2027-02-05' }))).toBe('date_not_allowed');
  clock.now = kst('2027-02-05T00:00:00');
  expect(await (await copy(gateway, 'night', { entryDate: '2027-02-05' })).commit('새벽에 쓴 글', 1, 0)).toMatchObject({ entryDate: '2027-02-05' });
});

test('DATEWIN-01~05/17: a new diary may have any date from the first day of the join month (never before launch) to today in Korea', async () => {
  for (const [uid, joins, now, earliest, allowed, refused] of [
    ['w1', '2026-12-15T09:00:00', '2026-12-15T09:00:00', START, [START, '2026-12-15'], ['2026-11-30', '2026-12-16']],
    ['w2', '2027-01-05T09:00:00', '2027-01-05T09:00:00', '2027-01-01', ['2027-01-01'], ['2026-12-31', '2027-01-06']],
    ['w3', '2027-03-20T09:00:00', '2027-03-20T09:00:00', '2027-03-01', ['2027-03-01', '2027-03-20'], ['2027-02-28', '2027-03-21']],
    ['w4', '2026-12-31T23:59:59', '2027-03-08T12:00:00', START, [START, '2027-01-31', '2027-02-28', '2027-03-08'], ['2026-11-30', '2027-03-09']],
    ['w5', '2027-03-31T12:00:00', '2027-04-01T00:00:00', '2027-03-01', ['2027-03-31', '2027-04-01'], ['2027-04-02']],
    // 00:00 in Korea is still the day, month and year before in UTC. The device's own clock and time zone are never used.
    ['w6', '2027-01-01T00:00:00', '2027-01-01T01:00:00', '2027-01-01', ['2027-01-01'], ['2026-12-31']],
    ['w7', '2026-10-05T12:00:00', '2026-12-01T00:00:00', START, [START], ['2026-11-30', '2026-12-02']],
    ['w8', '2026-11-30T12:00:00', '2026-11-30T23:59:59', START, [], ['2026-11-30', START]],
  ] as const) {
    const { gateway, repo } = await device(uid);
    clock.now = kst(joins);
    expect((await gateway.getAccount()).earliestEntryDate, uid).toBe(earliest);
    if (uid === 'w6') await setBoundary(gateway, 3);
    clock.now = kst(now);
    expect((await gateway.getAccount()).earliestEntryDate, uid).toBe(earliest);
    for (const date of refused) expect(await code(copy(gateway, `${uid}-${date}`, { entryDate: date })), `${uid} ${date}`).toBe('date_not_allowed');
    for (const date of allowed) {
      const draft = await copy(gateway, `${uid}-${date}`, { entryDate: date, writer: `${uid}-${date}` });
      await draft.put('가상 초안', 1, 0);
      expect(await draft.commit('가상 일기', 2, 1), `${uid} ${date}`).toMatchObject({ entryDate: date });
    }
    expect(await counts(uid), uid).toEqual([allowed.length, allowed.length]);
  }
});

test('DATEWIN-04/18: the join time is set once by the server, even with two devices at once, and nothing changes it later', async () => {
  const devices = await Promise.all([1, 2, 3].map(() => device('new')));
  const at = clock.now = kst('2027-01-31T23:59:59');
  const first = await Promise.all(devices.map(d => d.gateway.getAccount()));
  expect(first.map(a => a.earliestEntryDate)).toEqual(Array(3).fill('2027-01-01'));
  expect((await account('new').get()).data()).toEqual({ ...EPOCHS, status: 'active', joinedAt: expect.anything() });
  expect(await joinedAt('new')).toBe(at);

  const { gateway } = devices[0]!;
  clock.now = kst('2027-06-10T12:00:00');
  const reinstalled = (await device('new')).gateway;
  expect((await reinstalled.getAccount()).earliestEntryDate).toBe('2027-01-01');
  const draft = await copy(gateway, 'n1', { entryDate: '2027-01-01' });
  await draft.put('글', 1, 0);
  await draft.commit('글', 2, 1);
  await deleteAll('new');
  expect(await reinstalled.getAccount()).toMatchObject({ contentEpoch: 2, earliestEntryDate: '2027-01-01' });
  expect(await joinedAt('new')).toBe(at);
});

test('DATEWIN-18: devices that join at the same moment, just before and after a new month, all get the same month', async () => {
  const times = [kst('2027-01-31T23:59:59'), kst('2027-02-01T00:00:00')];
  let calls = 0;
  const handle = makeDraftApi({ db: adminDb, verifyIdToken: (t: string) => adminAuth.verifyIdToken(t), deleteAuthUser: async () => {}, allowedOrigins: [ORIGIN], now: () => times[calls++ % 2]! });
  for (const uid of ['r1', 'r2', 'r3', 'r4', 'r5']) {
    const devices = await Promise.all([1, 2, 3, 4].map(() => device(uid)));
    const results = await Promise.all(devices.map(({ auth }) => createDraftGateway({
      baseUrl: 'https://api.example.test', isCurrentUser: () => true, getIdToken: () => auth.currentUser!.getIdToken(),
      request: (url, init) => handle(new Request(String(url), { headers: { ...(init!.headers as Record<string, string>), Origin: ORIGIN } })),
    }).getAccount()));
    const stored = new Date((await joinedAt(uid))! + 9 * HOUR).toISOString().slice(0, 8) + '01';
    expect(results.map(r => r.earliestEntryDate), uid).toEqual(Array(4).fill(stored));
  }
});

test('an account that was never joined, or lost its join time, gets no guessed date and cannot write a new diary', async () => {
  // Not joined yet. Nothing here may count as old data and block joining.
  const { gateway, repo } = await device('late');
  await gateway.closeDraft(NEW, { draftId: 'c1', reason: 'discard', ...EPOCHS });
  await setBoundary(gateway, 3);
  expect(await code(copy(gateway, 'x1'))).toBe('date_not_allowed');
  expect((await account('late').get()).exists).toBe(false);
  expect((await gateway.getAccount()).earliestEntryDate).toBe(START);

  // Existing data without a join time: the diary can still be read and edited.
  const old = await device('A');
  await (await copy(old.gateway, 'one')).commit('예전 일기', 1, 0);
  const open = await copy(old.gateway, 'open', { writer: 'w2' });
  for (const remove of [() => account().update({ joinedAt: null }), () => account().delete()]) {
    await remove();
    expect((await old.gateway.getAccount()).earliestEntryDate).toBeNull();
    expect(await joinedAt()).toBeUndefined();
    expect(await codes(copy(old.gateway, 'new'), open.put('쓰던 글', 1, 0), open.commit('쓰던 글', 1, 0)))
      .toEqual(Array(3).fill('date_not_allowed'));
  }
  const edit = await copy(old.gateway, 'e1', { edit: ['one', 1], writer: 'w3' });
  expect(await edit.commit('고친 예전 일기', 1, 0)).toMatchObject({ entryId: 'one', revision: 2, entryDate: TODAY });
});

/** A real server accepts a signed ID token until it expires (up to an hour), even after its user was deleted. The emulator
 * refuses it at once, so this reads the token like the real server does within that hour. Tests only. */
const tokenWithinItsHour = async (token: string) => {
  const claims = JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString());
  return { ...claims, uid: claims.sub };
};
const lateApi = makeDraftApi({ db: adminDb, verifyIdToken: tokenWithinItsHour, deleteAuthUser: (uid: string) => adminAuth.deleteUser(uid),
  allowedOrigins: [ORIGIN], now: () => clock.now, requestsPerMinute: Infinity });
const issue = makeFirebaseSessionIssuer({ auth: adminAuth, db: adminDb, secretPepper: 'mock-pepper-used-only-in-this-test-0123456789' });
/** The real sign-in after the Toss exchange: the same Toss user, whatever generation the server holds now. */
/** Every user's documents that contain this text. */
const anywhere = async (text: string) => {
  const found: string[] = [];
  for (const one of await adminDb.collection('users').listDocuments()) found.push(...await containing(text, one.id));
  return found;
};
const tossSignIn = async (subject = 'anon-A') => device('', undefined, { token: (await issue({ subject })).token, handler: lateApi });

test('ANALYTICS-STOP: the operator stops statistics for one account; every device and later launch gets the same answer', async () => {
  const [phone, tablet, other] = (await Promise.all([device('A'), device('A'), device('B')])).map(found => found.gateway) as [DraftSyncGateway, DraftSyncGateway, DraftSyncGateway];
  expect((await phone.getAccount()).analyticsAllowed).toBe(true);
  await account().update({ analyticsStopped: true });
  for (const gateway of [phone, tablet, (await device('A')).gateway]) expect((await gateway.getAccount()).analyticsAllowed).toBe(false);
  expect((await other.getAccount()).analyticsAllowed).toBe(true);
  await account().update({ analyticsStopped: 'yes' });
  expect((await phone.getAccount()).analyticsAllowed).toBe(false);
  // "Delete all" keeps the account, so it keeps the stop.
  await phone.deleteAll(EPOCHS);
  expect((await phone.getAccount()).analyticsAllowed).toBe(false);
});

test('AUTH-GEN, WD-12/14: a closed account starts again under a new user ID; tokens from before reach nothing new, also within their hour', async () => {
  const old = await tossSignIn(), tablet = await tossSignIn();
  const base = old.uid;
  expect(tablet.uid).toBe(base); // generation 0 is the original ID: nothing changes for existing users
  await old.gateway.getAccount();
  const draft = await copy(old.gateway, 'd1');
  await draft.commit('탈퇴 전 가상 칭찬', 1, 0);
  await old.gateway.withdraw(EPOCHS);
  expect((await adminDb.collection('authGenerations').doc(base).get()).data()).toEqual({ generation: 1 });
  expect((await adminDb.collection('users').doc(base).listCollections()).length).toBe(0);

  // Another device still holding a token of the closed account (its refresh token is gone with the Firebase user).
  const reads = async (who: typeof old, uid: string) => getDocs(collection(who.db, `users/${uid}/entries`)).then(r => r.size, e => e.code as string);
  expect(await reads(tablet, base)).toBe(0); // its own old path is empty
  expect(await codes(tablet.gateway.getAccount(), tablet.gateway.rejoin(), copy(tablet.gateway, 'd2'), tablet.gateway.withdraw(EPOCHS)))
    .toEqual(['withdrawn', 'invalid', 'epoch_changed', 'resolved']);

  // Coming back: the same Toss user signs in as the next generation, is asked first, and starts empty.
  const back = await tossSignIn();
  expect(back.uid).toBe(`${base}_g1`);
  expect(await code(back.gateway.getAccount())).toBe('withdrawn'); // never joined without asking
  expect(await back.gateway.rejoin()).toEqual({ ownerEpoch: 1, contentEpoch: 1 });
  expect(await back.gateway.rejoin()).toEqual({ ownerEpoch: 1, contentEpoch: 1 }); // a retry
  expect(await back.gateway.getAccount()).toMatchObject({ earliestEntryDate: '2026-12-01' });
  const fresh = await copy(back.gateway, 'n1');
  await fresh.commit('재가입 후 가상 칭찬', 1, 0);
  expect(await reads(back, back.uid)).toBe(1);

  // Tokens from before reach nothing of the new generation: neither the rules nor the API, neither reading nor writing.
  expect(await reads(tablet, back.uid)).toBe('permission-denied');
  expect(await code(setDoc(doc(tablet.db, `users/${back.uid}/preferences/current`), { ownerId: back.uid }))).toBe('permission-denied');
  expect(await codes(tablet.gateway.getAccount(), copy(tablet.gateway, 'd3'), tablet.gateway.deleteEntry('n1', { expectedRevision: 1, ...EPOCHS })))
    .toEqual(['withdrawn', 'epoch_changed', 'epoch_changed']);
  expect(await stored('entries/n1', back.uid)).toMatchObject({ body: '재가입 후 가상 칭찬' });
  expect(await anywhere('탈퇴 전 가상 칭찬')).toEqual([]);

  // A second withdrawal and return: generation 2, again empty.
  await back.gateway.withdraw(EPOCHS);
  expect((await tossSignIn()).uid).toBe(`${base}_g2`);
  expect(await anywhere('재가입 후 가상 칭찬')).toEqual([]);
  // Another Toss user is never affected.
  expect((await tossSignIn('anon-B')).uid).not.toMatch(/_g/);
});

test('AUTH-GEN: a sign-in at the same moment as the withdrawal, a server failure part way, and a lost answer all end in one closed account', async () => {
  // Sign-in and withdrawal at once: the sign-in gets either the closed ID (then only "start again" is offered, and
  // refused) or the next one. The next sign-in always gets the next one.
  const phone = await tossSignIn(), base = phone.uid;
  await phone.gateway.getAccount();
  await saveNew(phone.gateway, 'one', TODAY, '동시에 지워질 가상 칭찬');
  const [, racer] = await Promise.all([phone.gateway.withdraw(EPOCHS), tossSignIn()]);
  if (racer.uid === base) expect(await codes(racer.gateway.getAccount(), racer.gateway.rejoin())).toEqual(['withdrawn', 'invalid']);
  else expect(racer.uid).toBe(`${base}_g1`);
  expect((await tossSignIn()).uid).toBe(`${base}_g1`);
  expect(await anywhere('동시에 지워질 가상 칭찬')).toEqual([]);

  // The Firebase user is deleted, then the server fails before recording it: the answer is a failure, a retry finishes.
  const next = await tossSignIn(), uid = next.uid;
  await next.gateway.rejoin();
  await saveNew(next.gateway, 'two', TODAY, '실패 중에 지울 가상 칭찬');
  let failOnce = true;
  const failing = makeDraftApi({ db: adminDb, verifyIdToken: tokenWithinItsHour, allowedOrigins: [ORIGIN], now: () => clock.now,
    deleteAuthUser: async (id: string) => { await adminAuth.deleteUser(id); if (failOnce) { failOnce = false; throw Error('private failure'); } } });
  const broken = await device('', undefined, { token: (await issue({ subject: 'anon-A' })).token, handler: failing });
  expect(await code(broken.gateway.withdraw(EPOCHS))).toBe('unavailable');
  expect((await adminDb.collection('userLifecycle').doc(uid).get()).data()).toMatchObject({ status: 'withdrawn', dataDeleted: false });
  expect(await anywhere('실패 중에 지울 가상 칭찬')).toEqual([]); // the data went first
  expect(await code(adminAuth.getUser(uid))).toBe('auth/user-not-found');
  // The answer of the retry is lost as well: the work is done all the same, and a third try changes nothing.
  await broken.gateway.withdraw(EPOCHS).catch(() => {});
  expect((await adminDb.collection('userLifecycle').doc(uid).get()).data()).toMatchObject({ dataDeleted: true });
  await broken.gateway.withdraw(EPOCHS);
  expect((await adminDb.collection('withdrawalEvents').get()).size).toBe(2);
  expect((await adminDb.collection('authGenerations').doc(base).get()).data()).toEqual({ generation: 2 });
});

test('AUTH-GEN: after the retention, a returning user is simply new; a generation that is still in use is never forgotten', async () => {
  const sweep = () => sweepExpired({ db: adminDb, deleteAuthUser: (uid: string) => adminAuth.deleteUser(uid), now: () => clock.now });
  const first = await tossSignIn(), base = first.uid;
  await first.gateway.getAccount();
  await first.gateway.withdraw(EPOCHS);
  // A token of the closed account wrote a setting in its last hour; and the user started again.
  await adminDb.doc(`users/${base}/preferences/current`).set({ ownerId: base, reducedMotion: true });
  const again = await tossSignIn();
  await again.gateway.rejoin();
  clock.now += 91 * 24 * HOUR;
  expect(await sweep()).toMatchObject({ accounts: 1, events: 1 });
  expect((await adminDb.collection('users').doc(base).listCollections()).length).toBe(0);
  expect((await adminDb.collection('authGenerations').doc(base).get()).exists).toBe(true); // generation 1 is in use
  expect((await tossSignIn()).uid).toBe(`${base}_g1`);

  await again.gateway.withdraw(EPOCHS);
  clock.now += 91 * 24 * HOUR;
  expect(await sweep()).toMatchObject({ accounts: 1 });
  expect((await adminDb.collection('authGenerations').doc(base).get()).exists).toBe(false);
  const later = await tossSignIn();
  expect(later.uid).toBe(base);
  expect(await later.gateway.getAccount()).toMatchObject({ ownerEpoch: 1, contentEpoch: 1 }); // a new user, nothing kept
});

test('DATEWIN-19: every save checks the window again, not only the first check of the date', async () => {
  const { gateway } = await device('A');
  clock.now = kst('2026-12-11T00:00:00');
  const early = await copy(gateway, 'early', { entryDate: '2026-12-11' }), old = await copy(gateway, 'old', { entryDate: START, writer: 'w2' });
  clock.now -= 1; // today is the 10th again
  expect(await codes(early.put('글', 1, 0), early.commit('글', 1, 0))).toEqual(['date_not_allowed', 'date_not_allowed']);
  clock.now = kst('2027-02-10T12:00:00');
  await account().update({ joinedAt: new Date(kst('2027-02-01T00:00:00')) });
  const fresh = await copy(gateway, 'fresh', { entryDate: '2027-02-01', writer: 'w3' });
  await user().collection('writingSessions').doc('fresh').update({ entryDate: '2027-01-31' }); // even if a session were wrong
  expect(await codes(fresh.put('글', 1, 0, { entryDate: '2027-01-31' }), fresh.commit('글', 1, 0, { entryDate: '2027-01-31' })))
    .toEqual(['date_not_allowed', 'date_not_allowed']);
  expect(await codes(old.put('글', 1, 0))).toEqual(['expired']);
  expect(await counts()).toEqual([0, 0]);
});

test('DD-12: the server refuses forged dates, times, owners and other users\' sessions', async () => {
  const { gateway, auth } = await device('A');
  for (const date of ['2026-06-10', '2026-11-30', '2026-12-11', '2099-01-01']) {
    expect(await code(copy(gateway, 'x', { entryDate: date })), date).toBe('date_not_allowed');
  }
  for (const date of ['2026-02-31', '2026-13-01', '20261210', '']) expect(await code(copy(gateway, 'x', { entryDate: date })), date).toBe('invalid');
  const draft = await copy(gateway, 'd1');
  // Another date needs a new check, and a closed or foreign session never lends its date.
  expect(await code(draft.put('글', 1, 0, { entryDate: YESTERDAY }))).toBe('date_not_allowed');
  expect(await code(draft.commit('글', 1, 0, { entryDate: '2026-06-10' }))).toBe('date_not_allowed');
  expect(await code(draft.begin('2026-06-10'))).toBe('date_not_allowed');
  expect((await draft.begin(YESTERDAY)).sessionId).toBe(draft.sessionId);
  expect(await code(draft.put('글', 1, 0))).toBe('date_not_allowed');
  expect(await draft.put('글', 1, 0, { entryDate: YESTERDAY })).toMatchObject({ serverVersion: 1 });

  const b = (await device('B')).gateway;
  expect((await b.getDraft(NEW, 'd1'))).toMatchObject({ draft: null, session: null });
  expect(await code((await copy(b, 'd1', { sessionId: draft.sessionId })).put('B가 쓴 글', 1, 1))).toBe('closed');

  const token = await auth.currentUser!.getIdToken();
  const call = (body: object) => callApi('https://api.example.test/draft-sessions', { method: 'POST', body: JSON.stringify(body),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/vnd.dajeongrok+json' } });
  const good = { draftId: 'z', mode: 'new', entryDate: TODAY, ...EPOCHS };
  for (const extra of [{ uid: 'B' }, { ownerId: 'B' }, { serverStartedAt: 0 }, { expiresAt: 9e15 }, { status: 'active' },
    { joinedAt: 0 }, { createdAt: '2020-01-01' }, { earliestEntryDate: '2020-01-01' }, { continuesDraftId: 'd1' },
    { artworkExcluded: false }, { artworkClosed: false }, { activeArtworkMonth: '2026-06' }]) {
    expect((await call({ ...good, ...extra })).status, JSON.stringify(extra)).toBe(422);
  }
  for (const bad of [{ draftId: '../B' }, { draftId: '__x__' }, { mode: 'edit' }, { mode: 'edit', entryId: 'a/b', baseRevision: 1 }, { ownerEpoch: -1 }]) {
    expect((await call({ ...good, ...bad })).status, JSON.stringify(bad)).toBe(422);
  }
  expect((await call(good)).status).toBe(200);
  expect(await counts('B')).toEqual([0, 0]);
});

test('DD-19: usable one millisecond before 12 hours and refused at 12 hours, even though nothing was deleted', async () => {
  const { gateway } = await device('A'), draft = await copy(gateway, 'd1'), start = clock.now;
  await draft.put('곧 만료될 글', 1, 0);
  clock.now = start + 12 * HOUR - 1;
  expect((await gateway.getDraft(NEW, 'd1'))).toMatchObject({ draft: { body: '곧 만료될 글' }, session: { status: 'active' } });
  clock.now = start + 12 * HOUR;
  expect(await gateway.getDraft(NEW, 'd1')).toMatchObject({ draft: null, session: { status: 'expired' } });
  expect(await codes(draft.put('늦은 글', 2, 1), draft.begin(), draft.commit('늦은 글', 2, 1))).toEqual(['expired', 'expired', 'expired']);
  expect((await stored('drafts/new-current'))!.body).toBe('곧 만료될 글'); // TTL has not deleted it yet
  // An expired draft no longer holds the slot. The same date can be used by a new draft.
  clock.now = kst('2026-12-12T01:00:00');
  await (await copy(gateway, 'd3')).put('새 글', 1, 0);
  expect((await gateway.getDraft(NEW)).draft!.draftId).toBe('d3');
});

test('DD-19b: once the TTL policy on drafts.expiresAt deletes an expired draft, nothing changes for the app', async () => {
  const { gateway } = await device('A'), draft = await copy(gateway, 'd1'), start = clock.now;
  const ttlDelete = () => user().collection('drafts').doc(NEW).delete(); // what Firestore TTL does, some time after expiresAt
  await draft.put('곧 만료될 글', 1, 0);
  clock.now = start + 12 * HOUR;
  await ttlDelete();
  expect(await gateway.getDraft(NEW, 'd1')).toMatchObject({ draft: null, session: { status: 'expired' } });
  expect(await codes(draft.put('늦은 글', 2, 1), draft.begin(), draft.commit('늦은 글', 2, 1))).toEqual(['expired', 'expired', 'expired']);
  // A finished draft keeps no text but keeps its expiresAt, so TTL removes it too. Its receipt lives in operations/.
  const saved = await copy(gateway, 'd2');
  await saved.put('저장할 글', 1, 0);
  const receipt = await saved.commit('저장할 글', 2, 1);
  clock.now += 12 * HOUR;
  await ttlDelete();
  expect(await saved.commit('저장할 글', 2, 1)).toEqual(receipt);
  expect(await gateway.getDraft(NEW, 'd2')).toMatchObject({ draft: null, session: { status: 'committed', commit: receipt } });
  expect(await counts()).toEqual([1, 1]);
});

test('DATEWIN-21: only 12 hours without an edit ends a draft; there is no 48-hour limit for past dates', async () => {
  const { gateway } = await device('A'), draft = await copy(gateway, 'd1', { entryDate: START }), start = clock.now;
  let version = 0;
  for (let hours = 0; hours <= 110; hours += 11) {
    clock.now = start + hours * HOUR;
    expect((await draft.put(`${hours}시간째 글`, ++version, version - 1)).expiresAt).toBe(clock.now + 12 * HOUR);
  }
  clock.now += 12 * HOUR - 1;
  expect(await draft.commit('닷새 뒤에 저장한 글', 99, version)).toMatchObject({ entryDate: START });
  const idle = await copy(gateway, 'd2', { entryDate: START, writer: 'w2' });
  await idle.put('그대로 둔 글', 1, 0);
  clock.now += 12 * HOUR;
  expect(await codes(idle.put('늦은 글', 2, 1), idle.commit('늦은 글', 2, 1))).toEqual(['expired', 'expired']);
});

/** Saves one new diary and returns its receipt. */
async function saveNew(gateway: DraftSyncGateway, id: string, entryDate: string, body: string) {
  return (await copy(gateway, id, { entryDate, writer: `w-${id}` })).commit(body, 1, 0);
}
async function saveEdit(gateway: DraftSyncGateway, id: string, entryDate: string, body: string, revision: number, more = {}) {
  return (await copy(gateway, `edit-${id}-${revision}`, { entryDate, edit: [id, revision], writer: `e-${id}-${revision}` })).commit(body, 1, 0, more);
}
/** What the server stored about the artwork, in the diary and in its index. No earlier text is ever kept. */
const artworkOf = async (id: string) => {
  const entry = (await stored(`entries/${id}`))!;
  expect((await stored(`entryIndex/${id}`))!.artworkExcluded).toBe(entry.artworkExcluded);
  expect(Object.keys(entry)).not.toContain('artworkBody');
  return entry.artworkExcluded;
};
/** Every document of the user that contains this text. */
const containing = async (text: string, uid = 'A') => {
  const all = await Promise.all((await user(uid).listCollections()).map(c => c.get()));
  return all.flatMap(c => c.docs).filter(d => JSON.stringify(d.data()).includes(text)).map(d => d.ref.path);
};

test('FREEZE-06/07: a diary saved after its month closed is only a record; this month, including its past dates, still counts', async () => {
  const { gateway, repo } = await device('A');
  clock.now = kst('2026-12-20T12:00:00');
  expect((await saveNew(gateway, 'in-time', '2026-12-18', '12월에 쓴 글')).artworkClosed).toBe(false);
  clock.now = kst('2027-01-08T12:00:00');
  const late = await saveNew(gateway, 'late', '2026-12-27', '1월에 쓴 12월 글');
  expect(late).toMatchObject({ entryId: 'late', entryDate: '2026-12-27', artworkClosed: true });
  expect((await saveNew(gateway, 'january', '2027-01-02', '1월 글')).artworkClosed).toBe(false);
  expect([await artworkOf('in-time'), await artworkOf('late'), await artworkOf('january')]).toEqual([undefined, true, undefined]);
  // Both are in the month's list, and the year index can count records and artwork days separately without any text.
  expect((await repo.listMonth('2026-12')).map(e => [e.id, e.artworkExcluded])).toEqual([['late', true], ['in-time', undefined]]);
  expect((await repo.listYearIndex(2026)).map(e => [e.id, e.artworkExcluded])).toEqual([['late', true], ['in-time', undefined]]);
  expect(await gateway.getCommitStatus('w-late_commit_1')).toEqual(late);
});

test('CLOSE-A: a month closes at the user\'s day boundary (00:00-04:00 in Korea), judged when the server saves the diary', async () => {
  for (const hour of [0, 1, 2, 3, 4]) {
    const uid = `b${hour}`, { gateway } = await device(uid);
    clock.now = kst('2026-12-10T12:00:00');
    await gateway.getAccount();
    await setBoundary(gateway, hour);
    const closesAt = kst('2027-01-01T00:00:00') + hour * HOUR;
    for (const [id, at, closed] of [['before', closesAt - 1000, false], ['at', closesAt, true]] as const) {
      clock.now = at;
      expect((await saveNew(gateway, `${uid}-${id}`, '2026-12-31', '12월 31일의 글')).artworkClosed, `${hour} ${id}`).toBe(closed);
    }
  }
  // The example in the policy, for 04:00.
  const { gateway } = await device('b4');
  for (const [at, closed] of [['2026-12-31T23:50:00', false], ['2027-01-01T02:00:00', false], ['2027-01-01T03:59:00', false], ['2027-01-01T04:00:00', true]] as const) {
    clock.now = kst(at);
    expect((await saveNew(gateway, `ex-${at.slice(11, 13)}${at.slice(14, 16)}`, '2026-12-31', '글')).artworkClosed, at).toBe(closed);
  }
  // A broken setting never keeps an old month open.
  await user('b4').collection('preferences').doc('current').update({ boundaryHour: 9_999 });
  clock.now = kst('2027-01-01T01:00:00');
  expect((await saveNew(gateway, 'broken-setting', '2026-12-31', '글')).artworkClosed).toBe(true);
});

test('CLOSE-A: writing across the boundary keeps the date and text; only the time of the save decides, and a retry keeps that answer', async () => {
  const { gateway } = await device('A');
  await setBoundary(gateway, 4);
  const extra = { title: '제목', referencePrompt: '질문' };
  for (const [id, savedAt, closed] of [['in-time', '2027-01-01T03:59:59', false], ['too-late', '2027-01-01T04:00:00', true]] as const) {
    clock.now = kst('2026-12-31T23:50:00');
    const draft = await copy(gateway, id, { entryDate: '2026-12-31', writer: `w-${id}` });
    await draft.put('자정 전에 쓴 글', 1, 0, extra);
    clock.now = kst('2027-01-01T03:30:00');
    await draft.put('새벽에도 이어 쓴 글', 2, 1, extra);
    clock.now = kst(savedAt);
    const receipt = await draft.commit('새벽에 저장한 글', 3, 2, extra);
    expect(receipt, id).toMatchObject({ entryDate: '2026-12-31', artworkClosed: closed });
    expect(await stored(`entries/${id}`), id).toMatchObject({ entryDate: '2026-12-31', body: '새벽에 저장한 글', ...extra });
    // The answer was lost: a retry after the boundary gets the same decision, and no second diary.
    clock.now = kst('2027-01-01T05:00:00');
    expect(await draft.commit('새벽에 저장한 글', 3, 2, extra), id).toEqual(receipt);
    expect(await gateway.getCommitStatus(`w-${id}_commit_3`), id).toEqual(receipt);
  }
  // A save that never reached the server is decided when it does.
  clock.now = kst('2027-01-01T03:00:00');
  const failed = await copy(gateway, 'failed', { entryDate: '2026-12-31', writer: 'w-failed' });
  clock.now = kst('2027-01-01T04:00:01');
  expect(await failed.commit('다시 저장한 글', 1, 0)).toMatchObject({ entryDate: '2026-12-31', artworkClosed: true });
  expect(await counts()).toEqual([3, 3]);
});

test('CLOSE-A: changing the day boundary never reopens a closed month, only the server can change it, and it needs no join', async () => {
  const { gateway, repo } = await device('A');
  clock.now = kst('2027-01-01T00:30:00'); // with 00:00, December closed half an hour ago
  for (const hour of [4, 0, 3, 4]) {
    clock.now += 10 * 60_000;
    await setBoundary(gateway, hour);
    expect((await saveNew(gateway, `after-${hour}-${clock.now}`, '2026-12-31', '글')).artworkClosed, String(hour)).toBe(true);
  }
  expect((await account().get()).data()).toMatchObject({ artworkClosedBefore: '2027-01' });
  expect(await repo.getPreferences()).toMatchObject({ boundaryHour: 4, revision: 5 });
  // Before the old boundary closed it, a later boundary keeps the month open as usual.
  const other = (await device('B')).gateway;
  clock.now = kst('2026-12-31T23:00:00');
  await setBoundary(other, 4);
  clock.now = kst('2027-01-01T02:00:00');
  expect((await saveNew(other, 'open', '2026-12-31', '글')).artworkClosed).toBe(false);
  expect((await account('B').get()).data()!.artworkClosedBefore).toBe('2026-12');

  expect(await code(repo.updatePreferences({ expectedRevision: 5, patch: { boundaryHour: 0 } }))).toBe('unauthorized');
  for (const body of [{ boundaryHour: 5, ...EPOCHS }, { boundaryHour: 1.5, ...EPOCHS }, { boundaryHour: 1 }, { boundaryHour: 1, ...EPOCHS, artworkClosedBefore: '2026-01' }]) {
    expect(await code(gateway.saveBoundaryHour(body as never)), JSON.stringify(body)).toBe('invalid');
  }
  await deleteAll();
  expect(await code(setBoundary(gateway, 1))).toBe('epoch_changed');
  // Not joined yet: the setting is saved, but no join record is created, so joining still works.
  const { gateway: fresh } = await device('fresh');
  await setBoundary(fresh, 2);
  expect((await account('fresh').get()).exists).toBe(false);
  expect((await fresh.getAccount()).earliestEntryDate).toBe('2027-01-01'); // joined now, in January
});

test('FREEZE-08 / CLOSE-B: an edit after the month closed corrects its artwork with the new text and keeps no earlier text', async () => {
  const { gateway, repo } = await device('A');
  await saveNew(gateway, 'one', TODAY, '처음 쓴 민감한 글');
  clock.now = kst('2027-01-08T12:00:00');
  expect((await saveEdit(gateway, 'one', TODAY, '1월에 고친 글', 1)).artworkClosed).toBe(true);
  expect(await artworkOf('one')).toBeUndefined(); // still in the artwork, with its current text
  expect(await repo.getEntry('one')).toMatchObject({ body: '1월에 고친 글', revision: 2 });
  expect(await containing('민감한')).toEqual([]); // not in the diary, its draft, receipts or sessions
  // A record that was never in the artwork stays out of it, whatever its text becomes.
  await saveNew(gateway, 'late', '2026-12-27', '기록만 남는 글');
  await saveEdit(gateway, 'late', '2026-12-27', '기록만 남는 글을 고침', 1);
  expect(await artworkOf('late')).toBe(true);
  // A device that opens the month again gets only the new text.
  const other = (await device('A')).repo;
  expect((await other.listMonth('2026-12')).map(e => [e.id, e.body, e.artworkExcluded]))
    .toEqual([['late', '기록만 남는 글을 고침', true], ['one', '1월에 고친 글', undefined]]);
});

test('FREEZE-10: deleting a diary removes it, and its part of the artwork, from every server document except the trash', async () => {
  const { gateway, repo } = await device('A');
  await saveNew(gateway, 'one', TODAY, '비밀 본문');
  clock.now = kst('2027-01-08T12:00:00');
  await saveEdit(gateway, 'one', TODAY, '고친 비밀 본문', 1);
  expect(await containing('비밀 본문')).toEqual(['users/A/entries/one']);
  expect((await (await device('B')).repo.listMonth('2026-12'))).toEqual([]);
  expect(await gateway.deleteEntry('one', { expectedRevision: 2, ...EPOCHS })).toBe(true);
  expect(await repo.listMonth('2026-12')).toEqual([]); // gone from the artwork's input at once
  expect(await containing('비밀 본문')).toEqual(['users/A/trash/one']); // only the current text, for 7 days
  expect(await gateway.purgeTrashed('one', EPOCHS)).toBe(true);
  expect(await containing('비밀 본문')).toEqual([]);
});

test('two devices that save an edit of the same diary at the same moment: exactly one wins', async () => {
  const { gateway } = await device('A'), other = (await device('A')).gateway;
  await saveNew(gateway, 'one', TODAY, '원문');
  const edits = await Promise.all([gateway, other].map((g, i) => copy(g, `race${i}`, { edit: ['one', 1], writer: `race${i}` })));
  const results = await codes(...edits.map((e, i) => e.commit(`기기 ${i}`, 1, 0)));
  expect(results.sort()).toEqual(['resolved', 'revision_changed']);
  expect((await stored('entries/one'))!.revision).toBe(2);
});

test('DD-21: after "delete all" or account closure, an old device cannot recreate anything', async () => {
  const { gateway } = await device('A'), draft = await copy(gateway, 'd1');
  await draft.put('지운 세대의 글', 1, 0);
  await (await copy(gateway, 'saved', { writer: 'w2' })).commit('지운 세대의 일기', 1, 0);
  await deleteAll();
  expect(await codes(draft.put('늦은 글', 2, 1), draft.commit('늦은 글', 2, 1), draft.begin(), copy(gateway, 'never-synced'),
    gateway.getCommitStatus('w2_commit_1'))).toEqual(Array(5).fill('epoch_changed'));
  await draft.close();
  expect(await gateway.getDraft(NEW, 'd1')).toMatchObject({ contentEpoch: 2, draft: null, session: { status: 'closed' } });
  // Claiming the new epoch does not help an old session.
  const relabelled = await copy(gateway, 'd1', { sessionId: draft.sessionId, contentEpoch: 2 });
  expect(await code(relabelled.put('늦은 글', 2, 1))).toBe('epoch_changed');
  expect(await code(relabelled.commit('늦은 글', 2, 1))).toBe('epoch_changed');
  // A new draft after the deletion works, even though old text is still waiting to be purged.
  await (await copy(gateway, 'd2', { contentEpoch: 2, writer: 'w3' })).put('새로 시작한 글', 1, 0);
  expect((await gateway.getDraft(NEW)).draft!.body).toBe('새로 시작한 글');

  for (const status of ['purging', 'withdrawn']) {
    await account().update({ status });
    expect(await codes(gateway.getAccount(), gateway.getDraft(NEW), copy(gateway, 'd4', { contentEpoch: 2 })))
      .toEqual([status === 'withdrawn' ? 'withdrawn' : 'epoch_changed', 'epoch_changed', 'epoch_changed']);
  }
});

test('DD-20: only a custom-token user reaches the API, and late answers are dropped after an account switch', async () => {
  const a = await device('A');
  await (await copy(a.gateway, 'd1')).put('A만 보는 글', 1, 0);
  expect((await (await device('B')).gateway.getDraft(NEW)).draft).toBeNull();

  const anonymous = client();
  await signInAnonymously(anonymous.auth);
  for (const token of ['', 'not-a-token', await anonymous.auth.currentUser!.getIdToken()]) {
    const response = await callApi('https://api.example.test/drafts/new-current', { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    expect([response.status, await response.json()]).toEqual([401, { error: 'unauthorized' }]);
  }

  let release = () => {}, answered = false;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  const slow = createDraftGateway({
    baseUrl: 'https://api.example.test', getIdToken: () => a.auth.currentUser!.getIdToken(), isCurrentUser: () => a.auth.currentUser?.uid === 'A',
    request: async (url, init) => { const response = await callApi(url as string, init); answered = response.ok; await waiting; return response; },
  });
  const late = code(slow.getDraft(NEW));
  await expect.poll(() => answered).toBe(true); // A's text has left the server, but has not reached the app
  await signInWithCustomToken(a.auth, JSON.stringify({ uid: 'B' }));
  release();
  expect(await late).toBe('unauthorized');
  expect(await code(a.gateway.getDraft(NEW))).toBe('unauthorized');
});

test('limits: text length, request size, save frequency, broken emoji, and blank diaries', async () => {
  const { gateway, auth } = await device('A'), draft = await copy(gateway, 'd1');
  for (const bad of [{ body: '가'.repeat(12_001) }, { title: '가'.repeat(501) }, { referencePrompt: '가'.repeat(501) }, { clientChangeSeq: 1.5 }]) {
    expect(await code(draft.put('글', 1, 0, bad))).toBe('invalid');
  }
  expect(await draft.put('👍'.repeat(6_000), 1, 0)).toMatchObject({ serverVersion: 1 }); // 12,000 characters, 24 KB
  clock.now += 4_999;
  expect(await code(draft.put('너무 잦은 저장', 2, 1))).toBe('rate_limited');
  clock.now += 1;
  expect(await draft.put('반쪽 이모지 \ud83d', 2, 1)).toMatchObject({ serverVersion: 2 });
  expect(await draft.put('반쪽 이모지 \ud83d', 2, 1)).toMatchObject({ serverVersion: 2 });
  clock.now += 5_000;
  expect(await draft.put('', 3, 2, { title: '제목만' })).toMatchObject({ serverVersion: 3 });
  for (const blank of ['', '  \n ']) expect(await code(draft.commit(blank, 4, 3))).toBe('invalid');
  expect(await counts()).toEqual([0, 0]);

  const token = await auth.currentUser!.getIdToken();
  const huge = await callApi('https://api.example.test/entries/commit', { method: 'POST', body: JSON.stringify({ body: 'a'.repeat(200_000) }),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/vnd.dajeongrok+json' } });
  expect(huge.status).toBe(413);
});

test('HTTP boundary: exact origins, no caching, and no text, path or provider detail in errors or logs', async () => {
  const logged: string[] = [], originals = { ...console };
  for (const method of ['log', 'info', 'warn', 'error'] as const) console[method] = (...args: unknown[]) => { logged.push(args.map(String).join(' ')); };
  try {
    const preflight = await callApi('https://api.example.test/drafts/new-current', { method: 'OPTIONS' });
    expect([preflight.status, preflight.headers.get('Access-Control-Allow-Origin')]).toEqual([204, ORIGIN]);
    for (const headers of [{}, { Origin: 'https://evil.example' }]) {
      const response: Response = await api(new Request('https://api.example.test/account', { headers }));
      expect([response.status, response.headers.get('Access-Control-Allow-Origin')]).toEqual([403, null]);
    }
    const { auth } = await device('A'), token = await auth.currentUser!.getIdToken();
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/vnd.dajeongrok+json', Origin: ORIGIN };
    for (const [path, status] of [['/', 404], ['/users/B', 404], ['/drafts/edit-', 422], ['/drafts/other', 422], ['/drafts/%E0%A4%A', 422]] as const) {
      expect((await callApi('https://api.example.test' + path, { headers })).status, path).toBe(status);
    }
    // Plain application/json is refused: Cloud Functions parses it before this code and logs the start of a broken body.
    for (const type of ['application/json', 'text/plain']) {
      const refused = await callApi('https://api.example.test/account/notice', { method: 'POST', headers: { ...headers, 'Content-Type': type }, body: '{}' });
      expect(refused.status, type).toBe(415);
    }
    const broken = makeDraftApi({ allowedOrigins: [ORIGIN], deleteAuthUser: async () => {}, verifyIdToken: (t: string) => adminAuth.verifyIdToken(t),
      db: { collection: () => { throw Error('users/A/drafts 비밀 원문'); } } as never });
    const failed: Response = await broken(new Request('https://api.example.test/entries/commit', { method: 'POST', headers, body: '{"body":"비밀 원문"}' }));
    expect([failed.status, await failed.json(), failed.headers.get('Cache-Control')]).toEqual([503, { error: 'unavailable' }, 'no-store']);
    const noKeys = makeDraftApi({ db: adminDb, deleteAuthUser: async () => {}, allowedOrigins: [ORIGIN], verifyIdToken: async () => { throw Object.assign(Error(), { code: 'auth/internal-error' }); } });
    expect((await noKeys(new Request('https://api.example.test/account', { headers }))).status).toBe(503);
  } finally { Object.assign(console, originals); }
  expect(logged).toEqual([]);
  for (const allowedOrigins of [[], ['*'], ['https://*.example'], ['http://example.test']]) {
    expect(() => makeDraftApi({ db: adminDb, verifyIdToken: async () => ({}), deleteAuthUser: async () => {}, allowedOrigins })).toThrow();
  }
  {
    expect(() => makeDraftApi({ db: adminDb, verifyIdToken: async () => ({}), allowedOrigins: [ORIGIN] } as never)).toThrow();
  }
});

test('DEL-01 / TRASH-01: deleting moves a diary to the trash with its reflections; restore brings both back, purge removes both', async () => {
  const phone = await device('A'), b = await device('B');
  const saved = await (await copy(phone.gateway, 'd1')).commit('지울 가상 칭찬', 1, 0);
  await phone.repo.saveReflection({ id: 'r1', entryId: 'd1', body: '덧붙인 가상 마음', reflectionDate: TODAY, createdAt: 'x', updatedAt: 'x' });
  await (await copy(phone.gateway, 'e1', { edit: ['d1', saved.revision] })).put('고치던 가상 글', 1, 0);
  const remove = (gateway: DraftSyncGateway, revision: number, epochs = EPOCHS) => gateway.deleteEntry('d1', { expectedRevision: revision, ...epochs });

  expect(await codes(remove(phone.gateway, saved.revision + 1), remove(phone.gateway, saved.revision, { ownerEpoch: 1, contentEpoch: 2 })))
    .toEqual(['revision_changed', 'epoch_changed']);
  expect(await remove(b.gateway, saved.revision)).toBe(false); // the owner is the token's user: B never reaches A's diary
  expect(await counts()).toEqual([1, 1]);
  expect(await remove(phone.gateway, saved.revision)).toBe(true);
  expect(await counts()).toEqual([0, 0]);
  expect(await stored('drafts/edit-d1')).toBeUndefined();
  expect(await remove(phone.gateway, saved.revision)).toBe(false); // a retry after a lost answer
  expect((await user().collection('reflections').get()).size).toBe(1); // kept with its diary, shown nowhere
  expect(await phone.gateway.listTrash()).toEqual([{ entryId: 'd1', entryDate: TODAY, title: '', preview: '지울 가상 칭찬',
    revision: saved.revision + 1, deletedAt: clock.now, purgeAt: clock.now + 7 * 24 * HOUR }]);
  expect(await b.gateway.listTrash()).toEqual([]);
  expect(await codes(b.gateway.restoreEntry('d1', EPOCHS), b.gateway.purgeTrashed('d1', EPOCHS))).toEqual(['entry_missing', 'resolved']);
  expect(await phone.gateway.listTrash()).toHaveLength(1); // B's purge reached only B's own (empty) trash

  // An edit started before the deletion can never save into the restored diary.
  expect(await phone.gateway.restoreEntry('d1', EPOCHS)).toEqual({ revision: saved.revision + 2 });
  expect(await code(phone.gateway.restoreEntry('d1', EPOCHS))).toBe('entry_missing');
  expect(await stored('entries/d1')).toMatchObject({ body: '지울 가상 칭찬', entryDate: TODAY, revision: saved.revision + 2 });
  expect(await stored('entryIndex/d1')).toMatchObject({ reflectionCount: 1, revision: saved.revision + 2 });
  expect(await phone.repo.listReflections('d1')).toHaveLength(1);
  expect(await phone.gateway.listTrash()).toEqual([]);

  expect(await remove(phone.gateway, saved.revision + 2)).toBe(true);
  expect(await phone.gateway.purgeTrashed('d1', EPOCHS)).toBe(true);
  expect(await phone.gateway.purgeTrashed('d1', EPOCHS)).toBe(false);
  for (const name of ['entries', 'entryIndex', 'reflections', 'trash']) expect((await user().collection(name).get()).size, name).toBe(0);
  expect(JSON.stringify(await Promise.all(['writingSessions', 'operations'].map(async n => (await user().collection(n).get()).docs.map(d => d.data())))))
    .not.toMatch(/가상/);
});

test('TRASH-02: after 7 days a diary cannot be restored, and the next account or trash read removes it with its reflections', async () => {
  const { gateway, repo } = await device('A');
  await saveNew(gateway, 'old', TODAY, '오래된 가상 칭찬');
  await saveNew(gateway, 'new', TODAY, '최근 가상 칭찬');
  await repo.saveReflection({ id: 'r1', entryId: 'old', body: '가상 마음', reflectionDate: TODAY, createdAt: 'x', updatedAt: 'x' });
  await gateway.deleteEntry('old', { expectedRevision: 1, ...EPOCHS });
  clock.now += 6 * 24 * HOUR;
  await gateway.deleteEntry('new', { expectedRevision: 1, ...EPOCHS });
  clock.now += 24 * HOUR; // 'old' expires exactly now
  expect(await code(gateway.restoreEntry('old', EPOCHS))).toBe('expired');
  expect((await user().collection('trash').get()).size).toBe(2); // nothing is removed by a refused restore
  await gateway.getAccount();
  expect((await user().collection('trash').get()).docs.map(d => d.id)).toEqual(['new']);
  expect((await user().collection('reflections').get()).size).toBe(0);
  expect((await gateway.listTrash()).map(i => i.entryId)).toEqual(['new']);
  expect(await containing('오래된 가상 칭찬')).toEqual([]);
  expect(await gateway.restoreEntry('new', EPOCHS)).toEqual({ revision: 3 });
});

test('TRASH-03: a reflection saved while the diary is being deleted is either refused or kept with it, never orphaned', async () => {
  const phone = await device('A'), tablet = await device('A');
  for (let i = 0; i < 5; i++) {
    const id = `race${i}`;
    await saveNew(phone.gateway, id, TODAY, '경쟁하는 가상 칭찬');
    const results = await codes(phone.gateway.deleteEntry(id, { expectedRevision: 1, ...EPOCHS }),
      tablet.repo.saveReflection({ id: `n${i}`, entryId: id, body: '가상 마음', reflectionDate: TODAY, createdAt: 'x', updatedAt: 'x' }));
    expect(results[0]).toBe('resolved');
    const notes = (await user().collection('reflections').where('entryId', '==', id).get()).size;
    expect(notes).toBe(results[1] === 'resolved' ? 1 : 0);
    await phone.gateway.restoreEntry(id, EPOCHS);
    expect((await stored(`entryIndex/${id}`))!.reflectionCount).toBe(notes);
  }
});

test('RATE-01: each user has a request limit per minute; another user is not affected', async () => {
  const limited = makeDraftApi({ db: adminDb, verifyIdToken: (token: string) => adminAuth.verifyIdToken(token), deleteAuthUser: async () => {},
    allowedOrigins: [ORIGIN], now: () => clock.now, requestsPerMinute: 3 });
  const gatewayFor = async (uid: string) => {
    const c = client();
    await signInWithCustomToken(c.auth, JSON.stringify({ uid }));
    return createDraftGateway({ baseUrl: 'https://api.example.test', getIdToken: () => c.auth.currentUser!.getIdToken(),
      isCurrentUser: () => c.auth.currentUser?.uid === uid,
      request: (url, init = {}) => limited(new Request(String(url), { method: init.method, body: init.body,
        headers: { ...(init.headers as Record<string, string>), Origin: ORIGIN } })) });
  };
  const a = await gatewayFor('A'), b = await gatewayFor('B');
  // Sent at once, they reach the limit in the order their tokens are checked: any one of the four may be the refused one.
  expect((await codes(a.getAccount(), a.getAccount(), a.getAccount(), a.getAccount())).sort()).toEqual(['rate_limited', 'resolved', 'resolved', 'resolved']);
  expect(await code(b.getAccount())).toBe('resolved');
  clock.now += 60_000;
  expect(await code(a.getAccount())).toBe('resolved');
  const limit = makeRateLimit(2, () => clock.now);
  expect([limit('x'), limit('x'), limit('x') > 0, limit('y')]).toEqual([0, 0, true, 0]);
});

test('DEL-02: "delete all" raises contentEpoch first, deletes every diary and draft, keeps the join and settings', async () => {
  const phone = await device('A'), tablet = await device('A'), b = await device('B');
  await (await copy(phone.gateway, 'd1')).commit('가상 칭찬 하나', 1, 0);
  await (await copy(b.gateway, 'b1')).commit('B의 가상 칭찬', 1, 0);
  await phone.repo.saveReflection({ id: 'r1', entryId: 'd1', body: '가상 마음', reflectionDate: TODAY, createdAt: 'x', updatedAt: 'x' });
  await saveNew(phone.gateway, 't1', TODAY, '휴지통의 가상 칭찬');
  await phone.gateway.deleteEntry('t1', { expectedRevision: 1, ...EPOCHS }); // "delete all" also empties the trash
  const open = await copy(tablet.gateway, 'd2');
  await open.put('다른 기기에서 쓰던 가상 글', 1, 0);
  await setBoundary(phone.gateway, 3);
  await phone.repo.markArtworkSeen('2026-12/first-visit');

  expect(await phone.gateway.deleteAll(EPOCHS)).toEqual({ ownerEpoch: 1, contentEpoch: 2 });
  for (const name of ['entries', 'entryIndex', 'reflections', 'drafts', 'writingSessions', 'operations', 'trash']) {
    expect((await user().collection(name).get()).size, name).toBe(0);
  }
  expect(await joinedAt()).toBe(JOINED);
  expect(await stored('preferences/current')).toMatchObject({ boundaryHour: 3 });
  expect(await phone.repo.hasSeenArtwork('2026-12/first-visit')).toBe(true);
  expect(await counts('B')).toEqual([1, 1]);
  // Every older draft, save and repeat is refused, so nothing deleted can come back and nothing newer is deleted.
  expect(await codes(open.put('늦은 글', 2, 1), open.commit('늦은 글', 2, 1), phone.gateway.deleteAll(EPOCHS)))
    .toEqual(['epoch_changed', 'epoch_changed', 'epoch_changed']);
  expect(await phone.gateway.getAccount()).toMatchObject({ ownerEpoch: 1, contentEpoch: 2, earliestEntryDate: START });
  expect(await counts()).toEqual([0, 0]);
});

test('WD-09/11/13/14, DEL-03: closing the account stops every write, keeps only the reason without the user, deletes all of users/{uid} and the sign-in; a retry succeeds', async () => {
  const phone = await device('A');
  await (await copy(phone.gateway, 'd1')).commit('가상 칭찬', 1, 0);
  await phone.repo.markArtworkSeen('2026-12/first-visit');
  const withdraw = (more: object, epochs = EPOCHS) => phone.gateway.withdraw({ ...epochs, ...more } as never);
  // A typed reason goes only with "other", at most 200 characters, never empty.
  expect(await codes(withdraw({ reasonCode: 'privacy', reasonDetail: '기타 글' }), withdraw({ reasonCode: 'other' }),
    withdraw({ reasonCode: 'other', reasonDetail: '   ' }), withdraw({ reasonCode: 'other', reasonDetail: '가'.repeat(201) }),
    withdraw({ reasonCode: 'unknown' }), withdraw({ reasonCode: 'other', reasonDetail: '가' }, { ownerEpoch: 1, contentEpoch: 2 })))
    .toEqual([...Array(5).fill('invalid'), 'epoch_changed']);
  expect((await account().get()).data()).toMatchObject({ status: 'active' });

  await withdraw({ reasonCode: 'other', reasonDetail: '  가상의 이유  ' });
  const closed = (await account().get()).data()!;
  expect(closed).toMatchObject({ status: 'withdrawn', dataDeleted: true });
  expect(closed.retentionUntil.toMillis() - closed.withdrawnAt.toMillis()).toBe(90 * 24 * HOUR);
  expect((await user().listCollections()).length).toBe(0);
  expect(await code(adminAuth.getUser('A'))).toBe('auth/user-not-found');
  const events = (await adminDb.collection('withdrawalEvents').get()).docs.map(d => d.data());
  expect(events).toEqual([{ withdrawnOn: TODAY, reasonCode: 'other', reasonDetail: '가상의 이유', reasonPolicyVersion: WITHDRAW_REASON_VERSION,
    retentionUntil: closed.retentionUntil }]);

  // The sign-in is gone: the emulator refuses this device's token at once (a real ID token can stay valid up to an hour,
  // and then meets the closed account). A retry after a new sign-in records nothing new.
  expect(await code(withdraw({ reasonCode: 'rarely_used' }))).toBe('unauthorized');
  const again = await device('A');
  await again.gateway.withdraw({ ...EPOCHS, reasonCode: 'rarely_used' });
  expect((await adminDb.collection('withdrawalEvents').get()).size).toBe(1);
  expect(await codes(again.gateway.getAccount(), copy(again.gateway, 'd2'))).toEqual(['withdrawn', 'epoch_changed']);
  expect(await counts('B')).toEqual([0, 0]);

  // Leaving without answering is never refused.
  const other = await device('B');
  await other.gateway.withdraw(EPOCHS);
  expect((await adminDb.collection('withdrawalEvents').where('reasonCode', '==', 'skipped').get()).size).toBe(1);
});

test('TRASH-04..07/10: the daily cleanup removes an expired diary and its reflections without the user, is safe to repeat and to resume', async () => {
  const a = await device('A'), b = await device('B');
  await saveNew(a.gateway, 'old', TODAY, '오래된 가상 칭찬');
  await a.repo.saveReflection({ id: 'r1', entryId: 'old', body: '가상 마음', reflectionDate: TODAY, createdAt: 'x', updatedAt: 'x' });
  await saveNew(b.gateway, 'b1', TODAY, 'B의 가상 칭찬');
  await a.gateway.deleteEntry('old', { expectedRevision: 1, ...EPOCHS });
  clock.now += HOUR;
  await b.gateway.deleteEntry('b1', { expectedRevision: 1, ...EPOCHS });
  const purgeAt = (await stored('trash/old'))!.purgeAt.toMillis();
  expect(await stored('reflections/r1')).not.toHaveProperty('purgeAt'); // untouched: removed with its diary by the cleanup
  // A trashed diary's reflection can be neither changed nor removed by the app.
  expect(await codes(a.repo.saveReflection({ id: 'r1', entryId: 'old', body: '고친 마음', reflectionDate: TODAY, createdAt: 'x', updatedAt: 'y' }, 1),
    a.repo.deleteReflection('old', 'r1'))).toEqual(['not_found', 'resolved']);
  expect(await stored('reflections/r1')).toBeDefined();
  // B can never see or touch A's trash.
  expect(await codes(b.gateway.restoreEntry('old', EPOCHS), b.gateway.purgeTrashed('old', EPOCHS))).toEqual(['entry_missing', 'resolved']);
  expect(await stored('trash/old')).toBeDefined();

  const sweep = () => sweepExpired({ db: adminDb, deleteAuthUser: (uid: string) => adminAuth.deleteUser(uid), now: () => clock.now });
  clock.now = purgeAt - 1; // TRASH-04: the last moment it can still come back
  expect(await sweep()).toMatchObject({ trash: 0, reflections: 0 });
  clock.now = purgeAt; // A never opens the app again
  expect(await sweep()).toMatchObject({ trash: 1, reflections: 1 });
  expect(await containing('가상 마음')).toEqual([]);
  expect(await containing('오래된 가상 칭찬')).toEqual([]);
  expect(await stored('trash/b1', 'B')).toBeDefined(); // B's is an hour younger
  expect(await sweep()).toMatchObject({ trash: 0, reflections: 0 }); // repeat
  // A run that stopped part way leaves the diary in the trash with some of its reflections: the next run finishes it.
  await user().collection('trash').doc('half').set({ entryDate: TODAY, body: '반쯤 지운 가상 칭찬', purgeAt: new Date(purgeAt), purging: true });
  await user().collection('reflections').doc('left').set({ entryId: 'half', body: '남은 가상 마음' });
  expect(await sweep()).toMatchObject({ trash: 1, reflections: 1 });
  expect(await containing('남은 가상 마음')).toEqual([]);
  expect(await stored('trash/b1', 'B')).toBeDefined();
});

test('TRASH-05/07: a diary with 600 reflections is deleted, restored, purged and swept in batches; a purge in progress cannot be restored', async () => {
  const { gateway } = await device('A');
  const sweep = () => sweepExpired({ db: adminDb, deleteAuthUser: (uid: string) => adminAuth.deleteUser(uid), now: () => clock.now });
  const withNotes = async (id: string, count: number) => {
    await saveNew(gateway, id, TODAY, '마음이 많은 가상 칭찬');
    for (let from = 0; from < count; from += 400) {
      const batch = adminDb.batch();
      for (let i = from; i < Math.min(count, from + 400); i++) batch.set(user().collection('reflections').doc(`${id}-${i}`),
        { ownerId: 'A', entryId: id, body: '가상 마음', reflectionDate: TODAY, createdAt: 'x', updatedAt: 'x', revision: 1 });
      await batch.commit();
    }
    await user().collection('entryIndex').doc(id).update({ reflectionCount: count });
  };
  const notesOf = async (id: string) => (await user().collection('reflections').where('entryId', '==', id).count().get()).data().count;
  await withNotes('big', 600);
  await gateway.deleteEntry('big', { expectedRevision: 1, ...EPOCHS }); // more than one transaction could ever write
  expect(await gateway.restoreEntry('big', EPOCHS)).toEqual({ revision: 3 });
  expect((await stored('entryIndex/big'))!.reflectionCount).toBe(600);
  await gateway.deleteEntry('big', { expectedRevision: 3, ...EPOCHS });
  await withNotes('mine', 450);
  await gateway.deleteEntry('mine', { expectedRevision: 1, ...EPOCHS });
  await user().collection('trash').doc('mine').update({ purging: true }); // a purge that stopped part way
  expect(await code(gateway.restoreEntry('mine', EPOCHS))).toBe('entry_missing');
  expect((await gateway.listTrash()).map(item => item.entryId)).toEqual(['big']);
  expect(await gateway.purgeTrashed('mine', EPOCHS)).toBe(true);
  expect(await notesOf('mine')).toBe(0);
  clock.now += 7 * 24 * HOUR;
  expect(await sweep()).toMatchObject({ trash: 1, reflections: 600 });
  expect([await notesOf('big'), (await user().collection('trash').get()).size]).toEqual([0, 0]);
});

test('WD-11: a withdrawal that stopped part way is finished by the cleanup, and withdrawal records go after their retention', async () => {
  const phone = await device('A');
  await saveNew(phone.gateway, 'one', TODAY, '지우다 멈춘 가상 칭찬');
  const retentionUntil = new Date(clock.now + 90 * 24 * HOUR);
  await account().update({ status: 'withdrawn', withdrawnAt: new Date(clock.now), dataDeleted: false, retentionUntil });
  await adminDb.collection('withdrawalEvents').doc('e1').set({ withdrawnOn: TODAY, reasonCode: 'skipped', reasonPolicyVersion: WITHDRAW_REASON_VERSION, retentionUntil });
  const sweep = () => sweepExpired({ db: adminDb, deleteAuthUser: (uid: string) => adminAuth.deleteUser(uid), now: () => clock.now });
  expect(await sweep()).toMatchObject({ withdrawals: 1, events: 0, accounts: 0 });
  expect(await containing('지우다 멈춘 가상 칭찬')).toEqual([]);
  expect(await code(adminAuth.getUser('A'))).toBe('auth/user-not-found');
  expect((await account().get()).data()).toMatchObject({ dataDeleted: true });
  clock.now = retentionUntil.getTime();
  expect(await sweep()).toMatchObject({ withdrawals: 0, events: 1, accounts: 1 });
  expect([(await account().get()).exists, (await adminDb.collection('withdrawalEvents').get()).size]).toEqual([false, 0]);
  expect((await account('B').get()).exists).toBe(true); // active accounts have no retentionUntil
});

test('PRIV-01/04/05/07/08: no text reaches the server, as a draft or a diary, before the current privacy notice is confirmed there with its time', async () => {
  const noticed = makeDraftApi({ db: adminDb, verifyIdToken: (token: string) => adminAuth.verifyIdToken(token), deleteAuthUser: async () => {},
    noticeVersion: 'notice-test-1', allowedOrigins: [ORIGIN], now: () => clock.now, requestsPerMinute: Infinity });
  const c = client();
  await signInWithCustomToken(c.auth, JSON.stringify({ uid: 'A' }));
  const gateway = createDraftGateway({ baseUrl: 'https://api.example.test', getIdToken: () => c.auth.currentUser!.getIdToken(),
    isCurrentUser: () => c.auth.currentUser?.uid === 'A',
    request: (url, init = {}) => noticed(new Request(String(url), { method: init.method, body: init.body,
      headers: { ...(init.headers as Record<string, string>), Origin: ORIGIN } })) });
  // Signed in with Toss is not the same as having seen the notice.
  expect((await gateway.getAccount()).notice).toEqual({ required: 'notice-test-1', confirmed: null });
  const draft = await copy(gateway, 'd1'); // a session holds the date only, no text
  expect(await codes(draft.put('안내 전에 쓴 가상 글', 1, 0), draft.commit('안내 전에 쓴 가상 글', 2, 0))).toEqual(['notice_required', 'notice_required']);
  expect(await containing('안내 전에 쓴 가상 글')).toEqual([]);
  expect(await codes(gateway.confirmNotice({ version: 'notice-old', ...EPOCHS }), gateway.confirmNotice({ version: 'notice-test-1', ownerEpoch: 1, contentEpoch: 2 })))
    .toEqual(['notice_changed', 'epoch_changed']);
  await gateway.confirmNotice({ version: 'notice-test-1', ...EPOCHS });
  expect((await account().get()).data()!.notice).toEqual({ version: 'notice-test-1', confirmedAt: expect.anything() });
  expect((await account().get()).data()!.notice.confirmedAt.toMillis()).toBe(clock.now);
  expect((await gateway.getAccount()).notice).toEqual({ required: 'notice-test-1', confirmed: 'notice-test-1' });
  await draft.put('안내 전에 쓴 가상 글', 1, 0);
  expect((await gateway.getDraft(NEW)).draft!.body).toBe('안내 전에 쓴 가상 글');
  expect(await draft.commit('안내 전에 쓴 가상 글', 2, 1)).toMatchObject({ entryId: 'd1' });
  // The notice changes: confirmed again before the next save.
  const changed = makeDraftApi({ db: adminDb, verifyIdToken: (token: string) => adminAuth.verifyIdToken(token), deleteAuthUser: async () => {},
    noticeVersion: 'notice-test-2', allowedOrigins: [ORIGIN], now: () => clock.now });
  const res = await changed(new Request('https://api.example.test/account', { headers: { Authorization: `Bearer ${await c.auth.currentUser!.getIdToken()}`, Origin: ORIGIN } }));
  expect((await res.json()).notice).toEqual({ required: 'notice-test-2', confirmed: 'notice-test-1' });
});
