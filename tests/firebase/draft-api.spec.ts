/**
 * Draft and diary-save API on local emulators: real gateway -> real ID token check -> Admin SDK transactions.
 * Fake users and fake diaries only. The server clock is controlled; device clocks are never sent.
 */
import { test, expect } from '@playwright/test';
import { signInAnonymously, signInWithCustomToken } from 'firebase/auth';
import { makeDraftApi } from '../../backend/drafts/draft-api.mjs';
import { createDraftGateway } from '../../src/data/access/draftGateway';
import type { DraftSlot, DraftSyncGateway } from '../../src/data/access/contract';
import { ORIGIN, PROJECT, adminAuth, adminDb, api, callApi, client, clock, closeClients, code, device, host, kst, port } from './support';

const HOUR = 3_600_000, NEW = 'new-current' as const, TODAY = '2026-12-10', YESTERDAY = '2026-12-09';
const EPOCHS = { ownerEpoch: 1, contentEpoch: 1 };
test.beforeEach(async () => {
  const reset = await fetch(`http://${host}:${port}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  expect(reset.ok).toBe(true);
  clock.now = kst('2026-12-10T12:00:00');
});
test.afterEach(closeClients);

/** Starts and awaits every call, so none is left running or rejects unnoticed. */
const codes = (...calls: Promise<unknown>[]) => Promise.all(calls.map(code));
const user = (uid = 'A') => adminDb.collection('users').doc(uid);
const stored = async (path: string, uid = 'A') => (await user(uid).collection(path.split('/')[0]!).doc(path.split('/')[1]!).get()).data();
const counts = async (uid = 'A') => Promise.all(['entries', 'entryIndex'].map(async name => (await user(uid).collection(name).get()).size));
const deleteAll = (uid = 'A') => adminDb.collection('userLifecycle').doc(uid).set({ ...EPOCHS, contentEpoch: 2, status: 'active' });

/** One device's copy of one draft. */
async function copy(gateway: DraftSyncGateway, draftId: string, options: { writer?: string; entryDate?: string; edit?: [id: string, revision: number]; begin?: boolean; sessionId?: string; continues?: string; contentEpoch?: number } = {}) {
  const { writer = 'phone', entryDate = TODAY, edit, continues, contentEpoch = 1 } = options;
  const epochs = { ownerEpoch: 1, contentEpoch }, slot: DraftSlot = edit ? `edit-${edit[0]}` : NEW;
  const begin = (date = entryDate) => gateway.beginDraft({ draftId, entryDate: date, ...epochs, ...(continues ? { continuesDraftId: continues } : {}),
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
  expect(await phone.getAccount()).toEqual({ ...EPOCHS, serverNow: clock.now });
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

test('DD-14: two devices never overwrite each other; a split copy keeps its date but does not take the slot', async () => {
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
  expect(await code(copy(phone, 'fresh', { entryDate: YESTERDAY }))).toBe('date_not_allowed');
  expect(await code(copy(phone, 'other-date', { entryDate: '2026-12-08', continues: 'd1' }))).toBe('date_not_allowed');
  const split = await copy(phone, 'd2', { writer: 'phone2', entryDate: YESTERDAY, continues: 'd1' });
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
    updatedAt: '2026-12-10T03:00:00.000Z', mutationId: 'phone_commit_2', writerId: 'phone', changeSeq: 2 });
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
  expect(await code(copy(gateway, 'e3', { edit: ['one', 1], entryDate: '2027-01-18' }))).toBe('date_not_allowed');
  expect(await edit.commit('고친 글', 2, 1)).toMatchObject({ entryId: 'one', revision: 2, entryDate: TODAY, createdAt: '2026-12-10T03:00:00.000Z' });
  expect(await repo.getEntry('one')).toMatchObject({ body: '고친 글', title: undefined, revision: 2, entryDate: TODAY });
  expect((await repo.listYearIndex(2026)).find(e => e.id === 'one')).toMatchObject({ revision: 2, reflectionCount: 1 });

  expect(await code(stale.commit('예전 글에서 고친 글', 1, 0))).toBe('revision_changed');
  expect(await code(copy(gateway, 'e4', { edit: ['one', 1] }))).toBe('revision_changed');
  expect((await repo.getEntry('one'))!.body).toBe('고친 글');

  const late = await copy(gateway, 'e5', { edit: ['one', 2], writer: 'w5' });
  await late.put('지워진 일기의 초안', 1, 0);
  expect(await repo.deleteEntry('one', 2)).toBe(true);
  expect((await gateway.getDraft('edit-one')).draft).toBeNull();
  expect(await code(late.commit('지워진 일기의 초안', 1, 1))).toBe('entry_missing');
  expect(await code(copy(gateway, 'e6', { edit: ['one', 2] }))).toBe('entry_missing');
  // A diary in the trash (a later stage) cannot be edited either.
  await user().collection('entries').doc('two').update({ deletedAt: 'x' });
  expect(await code(copy(gateway, 'e7', { edit: ['two', 1] }))).toBe('entry_missing');
  expect(await counts()).toEqual([1, 1]);
});

test('DD-10/11: a session started before midnight, 03:00 or the new year still saves to its first date', async () => {
  const { gateway, repo } = await device('A');
  for (const [draftId, start, end, date] of [
    ['midnight', '2026-12-10T23:59:00', '2026-12-11T00:10:00', '2026-12-10'],
    ['yesterday', '2026-12-14T23:59:00', '2026-12-15T00:10:00', '2026-12-13'], // two days ago when it is saved
    ['new-year', '2026-12-31T23:59:00', '2027-01-01T00:10:00', '2026-12-31'],
  ] as const) {
    clock.now = kst(start);
    const draft = await copy(gateway, draftId, { entryDate: date, writer: draftId });
    await draft.put('자정 전에 쓴 글', 1, 0);
    clock.now = kst(end);
    await draft.put('자정 뒤에도 이어 쓴 글', 2, 1);
    expect(await draft.commit('자정을 넘겨 저장한 글', 3, 2)).toMatchObject({ entryId: draftId, entryDate: date });
  }
  expect([(await repo.listMonth('2026-12')).map(e => e.id), await repo.listMonth('2027-01')]).toEqual([['new-year', 'yesterday', 'midnight'], []]);

  await repo.updatePreferences({ expectedRevision: 1, patch: { boundaryHour: 3 } });
  clock.now = kst('2027-02-05T02:59:00'); // with a 03:00 boundary, "today" is still the 4th
  const night = await copy(gateway, 'night', { entryDate: '2027-02-03', writer: 'night' });
  expect(await code(copy(gateway, 'too-early', { entryDate: '2027-02-05' }))).toBe('date_not_allowed');
  clock.now = kst('2027-02-05T03:01:00');
  expect(await code(copy(gateway, 'too-late', { entryDate: '2027-02-03' }))).toBe('date_not_allowed');
  await copy(gateway, 'now-fine', { entryDate: '2027-02-05' });
  expect(await night.commit('새벽에 쓴 글', 1, 0)).toMatchObject({ entryDate: '2027-02-03' });
});

test('DD-12: the server refuses forged dates, times, owners and other users\' sessions', async () => {
  const { gateway, auth } = await device('A');
  for (const date of ['2026-06-10', '2026-12-08', '2026-12-11', '2099-01-01']) {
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
  clock.now = kst('2026-12-12T01:00:00');
  expect(await code(copy(b, 'b1', { entryDate: YESTERDAY, continues: 'd1' }))).toBe('date_not_allowed');

  clock.now = kst('2026-12-10T12:00:00');
  const token = await auth.currentUser!.getIdToken();
  const call = (body: object) => callApi('https://api.example.test/draft-sessions', { method: 'POST', body: JSON.stringify(body),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
  const good = { draftId: 'z', mode: 'new', entryDate: TODAY, ...EPOCHS };
  for (const extra of [{ uid: 'B' }, { ownerId: 'B' }, { serverStartedAt: 0 }, { expiresAt: 9e15 }, { status: 'active' }]) {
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
  // An expired draft no longer holds the slot, and cannot lend its date.
  clock.now = kst('2026-12-12T01:00:00');
  expect(await code(copy(gateway, 'd2', { continues: 'd1' }))).toBe('date_not_allowed');
  await (await copy(gateway, 'd3', { entryDate: '2026-12-12' })).put('새 글', 1, 0);
  expect((await gateway.getDraft(NEW)).draft!.draftId).toBe('d3');
});

test('editing every few hours keeps a draft alive, but not past the proposed 48-hour limit', async () => {
  const { gateway } = await device('A'), draft = await copy(gateway, 'd1'), start = clock.now;
  let version = 0;
  for (let hours = 0; hours < 48; hours += 11) {
    clock.now = start + hours * HOUR;
    const saved = await draft.put(`${hours}시간째 글`, ++version, version - 1);
    expect(saved.expiresAt).toBe(Math.min(clock.now + 12 * HOUR, start + 48 * HOUR));
  }
  const split = await copy(gateway, 'd2', { continues: 'd1', writer: 'split' }); // a split copy gets no extra time
  clock.now = start + 48 * HOUR;
  expect(await code(draft.commit('너무 늦은 글', 9, version))).toBe('expired');
  expect(await code(split.commit('너무 늦은 글', 1, 0))).toBe('expired');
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
    await adminDb.collection('userLifecycle').doc('A').set({ ownerEpoch: 1, contentEpoch: 2, status });
    expect(await codes(gateway.getAccount(), gateway.getDraft(NEW), copy(gateway, 'd4', { contentEpoch: 2 }))).toEqual(Array(3).fill('epoch_changed'));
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
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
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
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Origin: ORIGIN };
    for (const [path, status] of [['/', 404], ['/users/B', 404], ['/drafts/edit-', 422], ['/drafts/other', 422], ['/drafts/%E0%A4%A', 422]] as const) {
      expect((await callApi('https://api.example.test' + path, { headers })).status, path).toBe(status);
    }
    const broken = makeDraftApi({ allowedOrigins: [ORIGIN], verifyIdToken: (t: string) => adminAuth.verifyIdToken(t),
      db: { collection: () => { throw Error('users/A/drafts 비밀 원문'); } } as never });
    const failed: Response = await broken(new Request('https://api.example.test/entries/commit', { method: 'POST', headers, body: '{"body":"비밀 원문"}' }));
    expect([failed.status, await failed.json(), failed.headers.get('Cache-Control')]).toEqual([503, { error: 'unavailable' }, 'no-store']);
    const noKeys = makeDraftApi({ db: adminDb, allowedOrigins: [ORIGIN], verifyIdToken: async () => { throw Object.assign(Error(), { code: 'auth/internal-error' }); } });
    expect((await noKeys(new Request('https://api.example.test/account', { headers }))).status).toBe(503);
  } finally { Object.assign(console, originals); }
  expect(logged).toEqual([]);
  for (const allowedOrigins of [[], ['*'], ['https://*.example'], ['http://example.test']]) {
    expect(() => makeDraftApi({ db: adminDb, verifyIdToken: async () => ({}), allowedOrigins })).toThrow();
  }
});
