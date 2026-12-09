/** Authenticated inquiries and future-month proposals on emulator only. */
import { test, expect } from '@playwright/test';
import { getDoc, doc } from 'firebase/firestore';
import { sweepExpired } from '../../backend/drafts/draft-api.mjs';
import { adminDb, adminAuth, clock, closeClients, device, kst, PROJECT, host, port } from './support';

const HOUR = 3_600_000;
test.beforeEach(async () => {
  const reset = await fetch('http://' + host + ':' + port + '/emulator/v1/projects/' + PROJECT + '/databases/(default)/documents', { method: 'DELETE' });
  expect(reset.ok).toBe(true);
  clock.now = kst('2026-12-10T12:00:00');
  for (const uid of ['A', 'B']) await adminDb.collection('userLifecycle').doc(uid).set({
    ownerEpoch: 1, contentEpoch: 1, status: 'active', joinedAt: new Date(kst('2026-12-08T10:00:00')),
  });
});
test.afterEach(closeClients);

test('SUP-01: new inquiry is stored under verified owner, appears only in own inbox, and accepts a reply', async () => {
  const a = await device('A'), b = await device('B');
  const request = { requestId: 'ticket1', kind: 'question' as const, message: '도감 화면이 보이지 않아요.' };
  expect(await a.gateway.submitSupport(request)).toMatchObject({ id: 'ticket1', duplicate: false });
  const raw = await adminDb.collection('users').doc('A').collection('supportTickets').doc('ticket1').get();
  expect(raw.data()).toMatchObject({ ownerId: 'A', status: 'received', message: request.message, kind: 'question' });
  expect((await a.gateway.listSupport()).items.map(item => item.id)).toEqual(['ticket1']);
  expect((await b.gateway.listSupport()).items).toHaveLength(0);
  await expect(getDoc(doc(b.db, 'users', 'A', 'supportTickets', 'ticket1'))).rejects.toThrow();
  await raw.ref.update({ status: 'answered', reply: '문의해 주셔서 고마워요.', repliedAt: new Date(clock.now) });
  expect((await a.gateway.listSupport()).items[0]).toMatchObject({ status: 'answered', reply: '문의해 주셔서 고마워요.' });
});

test('SUP-02: future-month artwork proposals work for real users, and the request ID is idempotent', async () => {
  const { gateway } = await device('A');
  const proposal = { requestId: 'idea1', kind: 'artwork' as const, month: '2027-02' as const, message: '봄에 피어나는 연보라색 나무' };
  expect(await gateway.submitSupport(proposal)).toMatchObject({ duplicate: false });
  expect(await gateway.submitSupport(proposal)).toMatchObject({ duplicate: true });
  expect((await adminDb.collection('users').doc('A').collection('supportTickets').get()).size).toBe(1);
  const changed = await gateway.submitSupport({ ...proposal, message: '다른 제안도 들어보세요' }).then(() => 'ok', e => e.code);
  expect(changed).toBe('unavailable'); // request_changed is deliberately not exposed as a detailed client reason.
  const invalid = await gateway.submitSupport({ ...proposal, requestId: 'past', month: '2026-11' }).then(() => 'ok', e => e.code);
  expect(invalid).toBe('invalid'); // untrusted month rejected server-side.
});

test('SUP-03: no more than five submissions per account per day', async () => {
  const { gateway } = await device('A');
  for (let i = 0; i < 5; i++) await gateway.submitSupport({
    requestId: 'support-' + i, kind: 'question', message: '사용 방법에 관한 질문이에요 ' + i,
  });
  expect((await gateway.listSupport()).items).toHaveLength(5);
  await expect(gateway.submitSupport({ requestId: 'support-six', kind: 'question', message: '하루 제한을 넘긴 질문' })).rejects.toThrow();
  clock.now += 24 * HOUR;
  expect(await gateway.submitSupport({ requestId: 'support-next', kind: 'question', message: '다음 날의 질문이에요' }))
    .toMatchObject({ duplicate: false });
});

test('SUP-04: expiry hides and daily cleanup removes support text after 90 days', async () => {
  const { gateway } = await device('A');
  await gateway.submitSupport({ requestId: 'expire1', kind: 'question', message: '예전에 남긴 가상의 문의예요' });
  clock.now += 91 * 24 * HOUR;
  expect((await gateway.listSupport()).items).toHaveLength(0);
  const report = await sweepExpired({ db: adminDb, deleteAuthUser: (uid: string) => adminAuth.deleteUser(uid), now: () => clock.now });
  expect(report.support).toBe(1);
  expect((await adminDb.collection('users').doc('A').collection('supportTickets').doc('expire1').get()).exists).toBe(false);
});

test('SUP-04b: a failing cleanup step (a missing index, say) does not stop the others, and the run reports it', async () => {
  const past = new Date(clock.now - 1000);
  await adminDb.collection('users').doc('B').collection('trash').doc('t1').set({ ownerId: 'B', purgeAt: past });
  await adminDb.collection('withdrawalEvents').doc('ev1').set({ retentionUntil: past });
  const indexMissing = () => ({ limit: () => ({ get: () => Promise.reject(Object.assign(Error('needs an index'), { code: 9 })) }) });
  const db = new Proxy(adminDb, { get: (target, key) => {
    if (key === 'collectionGroup') return (id: string) => id === 'supportTickets' ? { where: indexMissing } : target.collectionGroup(id);
    const value = Reflect.get(target, key, target);
    return typeof value === 'function' ? value.bind(target) : value;
  } });
  const report = await sweepExpired({ db, deleteAuthUser: (uid: string) => adminAuth.deleteUser(uid), now: () => clock.now });
  expect(report).toMatchObject({ trash: 1, events: 1, failed: ['support'] });
  expect((await adminDb.collection('users').doc('B').collection('trash').doc('t1').get()).exists).toBe(false);
  expect((await adminDb.collection('withdrawalEvents').doc('ev1').get()).exists).toBe(false);
});

test('SUP-04c: every cleanup kind deletes only what expired, a failing document or kind does not stop the rest, and a rerun changes nothing', async () => {
  const past = new Date(clock.now - 1000), future = new Date(clock.now + HOUR);
  const users = adminDb.collection('users'), life = adminDb.collection('userLifecycle'), events = adminDb.collection('withdrawalEvents');
  // trash (and its reflection), support, withdrawal events: one expired and one not, each
  await users.doc('A').collection('trash').doc('old').set({ ownerId: 'A', purgeAt: past });
  await users.doc('A').collection('reflections').doc('r-old').set({ ownerId: 'A', entryId: 'old', body: '지울 가상 마음' });
  await users.doc('A').collection('trash').doc('new').set({ ownerId: 'A', purgeAt: future });
  await users.doc('A').collection('supportTickets').doc('old').set({ ownerId: 'A', message: '지울 가상 문의예요', expiresAt: past });
  await users.doc('A').collection('supportTickets').doc('new').set({ ownerId: 'A', message: '남을 가상 문의예요', expiresAt: future });
  await events.doc('old').set({ retentionUntil: past });
  await events.doc('new').set({ retentionUntil: future });
  // two withdrawals that stopped part way (W1's sign-in deletion fails once), and one account past its retention
  for (const uid of ['W1', 'W2']) {
    await life.doc(uid).set({ ownerEpoch: 1, contentEpoch: 1, status: 'withdrawn', dataDeleted: false, retentionUntil: future });
    await users.doc(uid).collection('entries').doc('e').set({ ownerId: uid, body: '탈퇴 중 남은 가상 칭찬' });
  }
  await life.doc('X').set({ ownerEpoch: 1, contentEpoch: 1, status: 'withdrawn', dataDeleted: true, retentionUntil: past });

  // first run: the trash query fails (no index, say) and W1's sign-in cannot be deleted
  const trashFails = new Proxy(adminDb, { get: (target, key) => {
    if (key === 'collectionGroup') return (id: string) => id === 'trash'
      ? { where: () => ({ limit: () => ({ get: () => Promise.reject(Object.assign(Error('needs an index'), { code: 9 })) }) }) }
      : target.collectionGroup(id);
    const value = Reflect.get(target, key, target);
    return typeof value === 'function' ? value.bind(target) : value;
  } });
  let w1Fails = true;
  const deleteAuthUser = (uid: string) => uid === 'W1' && w1Fails ? Promise.reject(Object.assign(Error('auth down'), { code: 'auth/internal-error' }))
    : adminAuth.deleteUser(uid);
  const logged: string[] = [];
  const realError = console.error;
  console.error = (line: string) => { logged.push(line); };
  try {
    expect(await sweepExpired({ db: trashFails, deleteAuthUser, now: () => clock.now }))
      .toEqual({ trash: 0, reflections: 0, support: 1, withdrawals: 1, events: 1, accounts: 1, failed: ['trash', 'withdrawals'] });
  } finally { console.error = realError; }
  expect(logged.map(line => JSON.parse(line))).toEqual([
    { severity: 'ERROR', message: 'cleanup step failed', step: 'trash', errors: 1, code: '9' },
    { severity: 'ERROR', message: 'cleanup step failed', step: 'withdrawals', errors: 1, code: 'auth/internal-error' },
  ]);
  expect(logged.join()).not.toMatch(/가상|W1|W2|users\//); // no text, user or path
  expect((await life.doc('W2').get()).data()).toMatchObject({ dataDeleted: true }); // W1 failing did not stop W2
  expect((await life.doc('W1').get()).data()).toMatchObject({ dataDeleted: false });

  // the next day everything recovers; then a rerun has nothing left to do
  w1Fails = false;
  const sweep = () => sweepExpired({ db: adminDb, deleteAuthUser, now: () => clock.now });
  expect(await sweep()).toEqual({ trash: 1, reflections: 1, support: 0, withdrawals: 1, events: 0, accounts: 0, failed: [] });
  expect(await sweep()).toEqual({ trash: 0, reflections: 0, support: 0, withdrawals: 0, events: 0, accounts: 0, failed: [] });
  const exists = async (ref: FirebaseFirestore.DocumentReference) => (await ref.get()).exists;
  expect(await Promise.all([
    exists(users.doc('A').collection('trash').doc('old')), exists(users.doc('A').collection('reflections').doc('r-old')),
    exists(users.doc('A').collection('supportTickets').doc('old')), exists(events.doc('old')), exists(life.doc('X')),
    exists(users.doc('W1').collection('entries').doc('e')), exists(users.doc('W2').collection('entries').doc('e')),
  ])).toEqual([false, false, false, false, false, false, false]);
  // nothing that had not expired was touched, and active accounts stay
  expect(await Promise.all([
    exists(users.doc('A').collection('trash').doc('new')), exists(users.doc('A').collection('supportTickets').doc('new')),
    exists(events.doc('new')), exists(life.doc('A')), exists(life.doc('B')), exists(life.doc('W1')), exists(life.doc('W2')),
  ])).toEqual([true, true, true, true, true, true, true]);
});

test('SUP-05: an account withdrawal erases its inquiries along with other private data', async () => {
  const { gateway } = await device('A');
  await gateway.submitSupport({ requestId: 'withdraw1', kind: 'question', message: '탈퇴 전에 남긴 가상 문의예요.' });
  await gateway.withdraw({ ownerEpoch: 1, contentEpoch: 1 });
  expect((await adminDb.collection('users').doc('A').collection('supportTickets').get()).empty).toBe(true);
  await expect(gateway.listSupport()).rejects.toThrow();
});
