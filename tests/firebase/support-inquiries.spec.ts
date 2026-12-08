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

test('SUP-05: an account withdrawal erases its inquiries along with other private data', async () => {
  const { gateway } = await device('A');
  await gateway.submitSupport({ requestId: 'withdraw1', kind: 'question', message: '탈퇴 전에 남긴 가상 문의예요.' });
  await gateway.withdraw({ ownerEpoch: 1, contentEpoch: 1 });
  expect((await adminDb.collection('users').doc('A').collection('supportTickets').get()).empty).toBe(true);
  await expect(gateway.listSupport()).rejects.toThrow();
});
