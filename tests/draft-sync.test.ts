/** Device + server coordination with a fake clock, fake storage and a scripted server. Fake diaries only.
 * The real server rules are tested in tests/firebase, and the real screens in tests/draft-sync.
 */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { DraftSyncError } from '../src/data/access/contract.ts';
import type {
  BeginDraftRequest, CommitEntryRequest, CommitReceipt, DraftErrorCode, DraftLookup, DraftSyncGateway, PutDraftRequest, ServerDraft,
} from '../src/data/access/contract.ts';
import { draftExpiresAt, newDraft, type DraftContent, type LocalDraftV2 } from '../src/data/draftRecovery.ts';
import { createDrafts, reconcile } from '../src/data/draftSync.ts';

const START = Date.parse('2026-12-10T03:00:00Z'), HOUR = 3_600_000, TODAY = '2026-12-10', YESTERDAY = '2026-12-09';
const EPOCHS = { ownerEpoch: 1, contentEpoch: 1 };
const text = (body: string, more: Partial<DraftContent> = {}): DraftContent => ({ entryDate: TODAY, title: '', body, ...more });
const settle = async () => { for (let i = 0; i < 200; i++) await Promise.resolve(); };
const fail = (code: DraftErrorCode, commit?: CommitReceipt) => new DraftSyncError(code, commit);
const receiptFor = (r: CommitEntryRequest, entryId = r.draftId, revision = 1): CommitReceipt => ({ entryId, revision, entryDate: r.entryDate,
  createdAt: 'c', updatedAt: 'u', mutationId: r.mutationId, writerId: r.writerId, changeSeq: r.clientChangeSeq, artworkClosed: false });

function setup(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START });
  const data = new Map<string, string>();
  const device = { broken: false };
  const check = () => { if (device.broken) throw Error('storage_failed'); };
  const storage = { scope: async () => 'uid-A', raw: {
    async get(k: string) { check(); return data.get(k) ?? null; },
    async set(k: string, v: string) { check(); data.set(k, v); },
    async remove(k: string) { check(); data.delete(k); },
  } };
  const log = { begins: [] as BeginDraftRequest[], puts: [] as Array<[number, PutDraftRequest]>, closes: [] as string[], commits: [] as CommitEntryRequest[], status: [] as string[], changed: 0 };
  let version = 0;
  const server: { [K in 'begin' | 'put' | 'close' | 'commit' | 'lookup' | 'status']: (...args: never[]) => unknown } = {
    begin: () => {}, close: () => {}, status: () => null,
    put: (r: PutDraftRequest) => ({ serverVersion: ++version, ackedChangeSeq: r.clientChangeSeq, expiresAt: Date.now() + 12 * HOUR, serverNow: Date.now() }),
    commit: (r: CommitEntryRequest) => receiptFor(r),
    lookup: (): DraftLookup => ({ ...EPOCHS, serverNow: Date.now(), draft: null, session: null }),
  };
  const call = async <T>(name: keyof typeof server, ...args: unknown[]) => await server[name](...args as never[]) as T;
  const gateway: DraftSyncGateway = {
    getAccount: async () => ({ ...EPOCHS, earliestEntryDate: '2026-12-01', serverNow: Date.now(), notice: { required: null, confirmed: null } }),
    rejoin: async () => EPOCHS,
    confirmNotice: async () => {},
    async beginDraft(r) { log.begins.push(r); await call('begin', r); return { sessionId: `session-${r.draftId}-${r.entryDate}` }; },
    getDraft: (slot, draftId) => call('lookup', slot, draftId),
    async putDraft(_slot, r) { log.puts.push([Date.now() - START, r]); return call('put', r); },
    async closeDraft(slot, r) { await call('close', slot, r); log.closes.push(r.draftId); },
    async commitEntry(r) { log.commits.push(r); return call('commit', r); },
    async getCommitStatus(id) { log.status.push(id); return call('status', id); },
    saveBoundaryHour: async () => {},
    deleteEntry: async () => true,
    deleteAll: async () => EPOCHS,
    withdraw: async () => {},
    listTrash: async () => [],
    restoreEntry: async () => ({ revision: 2 }),
    purgeTrashed: async () => true,
  };
  const start = () => createDrafts({ storage, sync: { gateway, epochs: EPOCHS, onAccountChanged: () => { log.changed++; } } });
  const drafts = start();
  /** Small steps, so timers that are set by finished async work also run at the right time. */
  const tick = async (ms: number) => {
    for (let left = ms; left > 0; left -= 100) { t.mock.timers.tick(Math.min(left, 100)); await settle(); }
    await settle();
  };
  const stored = (slot = 'new-current') => JSON.parse(data.get(`dajeongrok:draft:v2:uid-A:${slot}`) ?? 'null') as LocalDraftV2 | null;
  const write = () => drafts.open(drafts.create(text('')));
  return { data, device, log, server, drafts, start, tick, stored, write };
}

test('DD-02/03: first server save 2.5 s after a pause, then about every 25 s; the device at most every 4 s', async t => {
  const { write, log, tick, stored } = setup(t), writer = write();
  writer.update(text('첫 글자'));
  await tick(2_499);
  assert.equal(log.puts.length, 0);
  await tick(1);
  assert.deepEqual(log.puts.map(([at]) => at), [2_500]);
  for (let i = 1; i <= 1_500; i++) { // 5 minutes of non-stop typing
    writer.update(text('계속 쓰는 글 '.repeat(3) + i));
    await tick(200);
    if (i % 25 === 0) assert.ok(i - Number(stored()!.body.split(' ').at(-1)) <= 21, `device copy at ${i}`);
  }
  const times = log.puts.map(([at]) => at);
  assert.ok(times.length >= 12 && times.length <= 14, String(times.length));
  for (let i = 1; i < times.length; i++) assert.ok(times[i]! - times[i - 1]! >= 25_000 && times[i]! - times[i - 1]! < 26_000, times.join());
  await tick(25_000);
  assert.ok(log.puts.at(-1)![1].body.endsWith(' 1500'));
});

test('non-stop typing from the start is still saved on the server within 25 s', async t => {
  const { write, log, tick } = setup(t), writer = write();
  for (let i = 1; i <= 130; i++) { writer.update(text(String(i))); await tick(200); }
  assert.equal(log.puts.length, 1);
  assert.ok(log.puts[0]![0] <= 25_000, String(log.puts[0]![0]));
});

test('DD-04: five quiet minutes send nothing and change no deadline; an untouched writer never sends text', async t => {
  const { write, log, tick, stored, drafts } = setup(t), writer = write();
  writer.update(text(''));
  await tick(5 * 60_000);
  assert.deepEqual([log.puts.length, log.begins.length, stored()], [0, 1, null]);
  writer.update(text('한 번 쓴 글'));
  await tick(3_500);
  const before = stored()!;
  assert.deepEqual([before.lastAckedChangeSeq, before.serverVersion, draftExpiresAt(before)], [1, 1, START + 5 * 60_000 + 2_500 + 12 * HOUR]);
  writer.update(text('한 번 쓴 글'));
  await tick(5 * 60_000);
  await writer.flush(); await settle();
  assert.equal(log.puts.length, 1);
  assert.deepEqual(stored(), before);
  await writer.release();
  const empty = drafts.open(drafts.create(text('')));
  await empty.release();
  assert.deepEqual(log.closes, []);
});

test('DD-05: offline for two minutes keeps the latest text, backs off, then sends only the newest version', async t => {
  const { write, log, server, tick, stored } = setup(t), writer = write(), put = server.put;
  server.put = () => { throw fail('unavailable'); };
  for (let i = 1; i <= 120; i++) { writer.update(text(`오프라인 ${i}`)); await tick(1_000); }
  await tick(1_000);
  assert.equal(stored()!.body, '오프라인 120');
  assert.deepEqual([stored()!.lastAckedChangeSeq, stored()!.serverVersion], [0, 0]);
  const gaps = log.puts.slice(1).map(([at], i) => Math.round((at - log.puts[i]![0]) / 1000));
  assert.deepEqual(gaps.slice(0, 5), [2, 5, 15, 30, 30].slice(0, Math.min(5, gaps.length)));
  server.put = put;
  const count = log.puts.length;
  await tick(60_000);
  assert.equal(log.puts.length, count + 1);
  assert.equal(log.puts.at(-1)![1].body, '오프라인 120');
  assert.equal(stored()!.lastAckedChangeSeq, stored()!.clientChangeSeq);
});

test('text typed during a server save stays unsynced until it is sent; a lost response is retried with newer text', async t => {
  const { write, log, server, tick, stored } = setup(t), writer = write(), put = server.put;
  let answer = () => {};
  server.put = async (r: PutDraftRequest) => { await new Promise<void>(resolve => { answer = resolve; }); return put(r as never); };
  writer.update(text('보낸 글'));
  await tick(2_500);
  writer.update(text('보내는 중에 더 쓴 글'));
  answer(); await settle();
  await tick(1_000);
  assert.deepEqual([stored()!.body, stored()!.clientChangeSeq, stored()!.lastAckedChangeSeq], ['보내는 중에 더 쓴 글', 2, 1]);
  server.put = () => { throw fail('unavailable'); };
  await tick(25_000);
  server.put = put;
  await tick(2_000);
  const [lost, retry] = log.puts.slice(-2).map(([, r]) => r);
  assert.deepEqual([retry!.mutationId, retry!.body], [lost!.mutationId, lost!.body]); // unchanged text: the same mutation
});

test('DD-14: a live conflict splits this text off, keeps its date and device deadline, and stops sending', async t => {
  const { write, log, server, tick, stored } = setup(t), writer = write(), original = writer.current().draftId;
  writer.update(text('함께 본 글'));
  await tick(3_500);
  server.put = () => { throw fail('version_conflict'); };
  writer.update(text('이 기기에만 있는 글'));
  const edited = writer.current().lastEditedAtClient;
  await tick(30_000);
  const split = stored()!;
  assert.notEqual(split.draftId, original);
  assert.deepEqual([split.body, split.continuesDraftId, split.serverVersion, split.lastEditedAtClient, draftExpiresAt(split)],
    ['이 기기에만 있는 글', original, 0, edited, edited + 12 * HOUR]);
  const count = log.puts.length;
  writer.update(text('이 기기에서 계속 쓴 글'));
  await tick(120_000);
  assert.equal(log.puts.length, count);
  assert.equal(stored()!.body, '이 기기에서 계속 쓴 글');
  assert.deepEqual(log.closes, []); // the other version was never closed
});

test('if another draft holds the slot, the text stays on this device and syncs after that draft ends', async t => {
  const { write, log, server, tick, stored } = setup(t), writer = write(), put = server.put;
  server.put = () => { throw fail('slot_conflict'); };
  writer.update(text('기다리는 글'));
  await tick(60_000);
  assert.deepEqual([stored()!.body, stored()!.serverVersion, writer.current().continuesDraftId], ['기다리는 글', 0, undefined]);
  server.put = put;
  await tick(30_000);
  assert.deepEqual([log.puts.at(-1)![1].draftId, stored()!.serverVersion], [writer.current().draftId, 1]);
});

test('a draft closed elsewhere or deleted with the account is never sent again', async t => {
  for (const code of ['closed', 'epoch_changed', 'committed', 'revision_changed', 'entry_missing', 'unauthorized'] as const) {
    await t.test(code, async t => {
      const { write, log, server, tick } = setup(t), writer = write();
      server.put = () => { throw fail(code); };
      writer.update(text('글'));
      await tick(2_500);
      writer.update(text('더 쓴 글'));
      await tick(10 * 60_000);
      assert.deepEqual([log.puts.length, log.begins.length, writer.current().body], [1, 1, '더 쓴 글']);
    });
  }
});

test('writing on after 12 hours starts a new draft; refused text waits for the next edit', async t => {
  const { write, log, server, tick, stored } = setup(t), writer = write(), put = server.put, original = writer.current().draftId;
  for (let i = 1; i <= 5; i++) writer.update(text('글'.repeat(i)));
  await tick(2_500);
  server.put = (r: PutDraftRequest) => { if (r.draftId === original) throw fail('expired'); return put(r as never); };
  writer.update(text('열두 시간 뒤에 쓴 글'));
  await tick(40_000);
  assert.notEqual(log.puts.at(-1)![1].draftId, original);
  assert.equal(stored()!.lastAckedChangeSeq, stored()!.clientChangeSeq);
  for (const code of ['invalid', 'date_not_allowed'] as const) {
    server.put = () => { throw fail(code); };
    writer.update(text(code));
    await tick(60_000);
    const count = log.puts.length;
    await tick(10 * 60_000);
    assert.equal(log.puts.length, count, code);
    server.put = put;
    writer.update(text(code + ' 고침'));
    await tick(60_000);
    assert.equal(stored()!.lastAckedChangeSeq, stored()!.clientChangeSeq, code);
  }
});

test('text refused before a split does not block the new draft', async t => {
  const { write, log, server, tick, stored } = setup(t), writer = write(), put = server.put, original = writer.current().draftId;
  server.put = () => { throw fail('invalid'); };
  for (let i = 1; i <= 5; i++) writer.update(text('긴 글 ' + i));
  await tick(2_500);
  server.put = (r: PutDraftRequest) => { if (r.draftId === original) throw fail('expired'); return put(r as never); };
  writer.update(text('고친 글'));
  await tick(60_000);
  assert.deepEqual([log.puts.at(-1)![1].body, log.puts.at(-1)![1].draftId === original], ['고친 글', false]);
  assert.equal(stored()!.lastAckedChangeSeq, stored()!.clientChangeSeq);
});

test('the date is checked when the writer opens and as soon as it changes; a late old check cannot win', async t => {
  const { write, log, server, tick } = setup(t), writer = write(), put = server.put;
  await settle();
  assert.deepEqual(log.begins.map(b => b.entryDate), [TODAY]);
  writer.update(text('', { entryDate: YESTERDAY }));
  await settle();
  assert.deepEqual([log.begins.map(b => b.entryDate), log.puts.length], [[TODAY, YESTERDAY], 0]);
  let refused = 0;
  server.put = (r: PutDraftRequest) => { if (!refused++) throw fail('date_not_allowed'); return put(r as never); };
  writer.update(text('어제의 글', { entryDate: YESTERDAY }));
  await tick(2_500);
  assert.deepEqual(log.begins.map(b => b.entryDate), [TODAY, YESTERDAY, YESTERDAY]);
  assert.equal(writer.current().lastAckedChangeSeq, writer.current().clientChangeSeq);
});

test('DATEWIN-20: while date checks are still on their way, only the newest date is used, saved and committed', async t => {
  const { write, log, server, tick, stored } = setup(t), writer = write(), put = server.put, commit = server.commit;
  const answers: Array<() => void> = [];
  server.begin = () => new Promise<void>(resolve => { answers.push(resolve); });
  const content = (entryDate: string) => text('날짜를 바꿔도 그대로인 글', { entryDate, title: '제목', referencePrompt: '질문' });
  // Like the server: it refuses a date other than the last one it checked.
  let checked = '';
  const check = (r: { entryDate: string }) => { if (r.entryDate !== checked) throw fail('date_not_allowed'); };
  server.put = (r: PutDraftRequest) => { check(r); return put(r as never); };
  server.commit = (r: CommitEntryRequest) => { check(r); return commit(r as never); };
  const answer = async () => { checked = log.begins.at(-1)!.entryDate; answers.shift()!(); await settle(); };
  writer.update(content(TODAY));
  await tick(2_500); // the first save is waiting for the first check
  for (const date of [YESTERDAY, '2026-12-03', '2026-12-05']) { writer.update(content(date)); await answer(); }
  await answer();
  assert.deepEqual(log.begins.map(b => b.entryDate), [TODAY, YESTERDAY, '2026-12-03', '2026-12-05']);
  assert.deepEqual(log.puts.map(([, r]) => [r.entryDate, r.title, r.body, r.referencePrompt, r.sessionId.endsWith('2026-12-05')]),
    [['2026-12-05', '제목', '날짜를 바꿔도 그대로인 글', '질문', true]]);
  await tick(4_000);
  assert.deepEqual([stored()!.entryDate, stored()!.lastAckedChangeSeq], ['2026-12-05', stored()!.clientChangeSeq]);

  checked = YESTERDAY; // a late request for an older date reached the server after the newest one
  const saved = writer.commit!(content('2026-12-05'));
  await settle();
  await answer();
  assert.equal((await saved).entryDate, '2026-12-05');
  assert.deepEqual(log.commits.map(c => c.entryDate), ['2026-12-05', '2026-12-05']);
});

test('a date the server does not allow is checked once, keeps the text, and works again after another date is chosen', async t => {
  const { write, log, server, tick, stored } = setup(t), writer = write();
  server.begin = (r: BeginDraftRequest) => { if (r.entryDate < '2026-12-01') throw fail('date_not_allowed'); };
  writer.update(text('지켜야 할 글', { entryDate: '2026-11-30' }));
  await tick(60_000);
  const checks = log.begins.length;
  await tick(10 * 60_000);
  assert.deepEqual([log.begins.length, log.puts.length, stored()!.body, stored()!.entryDate], [checks, 0, '지켜야 할 글', '2026-11-30']);
  await assert.rejects(writer.commit!(text('지켜야 할 글', { entryDate: '2026-11-30' })), { code: 'date_not_allowed' });
  assert.deepEqual([log.commits.length, stored()!.body], [0, '지켜야 할 글']);
  writer.update(text('지켜야 할 글', { entryDate: YESTERDAY }));
  await tick(60_000);
  assert.deepEqual(log.puts.map(([, r]) => [r.body, r.entryDate]), [['지켜야 할 글', YESTERDAY]]);
});

test('DD-16: cancelling offline is remembered without text, hides the server copy, and is sent before any new text', async t => {
  const { write, log, server, data, tick, start, stored } = setup(t), writer = write(), cancelled = writer.current().draftId;
  let finishPut = () => {};
  const put = server.put;
  server.put = async (r: PutDraftRequest) => { await new Promise<void>(resolve => { finishPut = resolve; }); return put(r as never); };
  writer.update(text('취소할 비밀 글'));
  await tick(2_500);
  server.close = () => { throw fail('unavailable'); };
  await writer.discard();
  finishPut(); await settle(); // the autosave answer arrives after the cancel
  writer.update(text('취소한 뒤'));
  await tick(60_000);
  assert.deepEqual([stored(), JSON.stringify([...data]).includes('글'), log.closes], [null, false, []]);

  server.lookup = (): DraftLookup => ({ ...EPOCHS, serverNow: Date.now(), session: null, draft: serverDraft({ draftId: cancelled }) });
  const reopened = start();
  assert.equal(await reopened.find(), null);
  server.put = put;
  const order: string[] = [];
  server.close = () => { order.push('close'); };
  server.put = (r: PutDraftRequest) => { order.push('put'); return put(r as never); };
  reopened.open(reopened.create(text(''))).update(text('새 글'));
  await tick(2_500);
  assert.deepEqual([order, log.closes], [['close', 'put'], [cancelled]]);
  assert.equal(data.has('dajeongrok:draft:v2:uid-A:closing'), false);
});

test('a cancel is sent once, even while a lookup also waits for it; a second cancel is not missed', async t => {
  const { drafts, log, server } = setup(t);
  const started: string[] = [], answers: Array<() => void> = [];
  server.close = (_slot: string, r: { draftId: string }) => { started.push(r.draftId); return new Promise<void>(resolve => { answers.push(resolve); }); };
  const one = localDraft({ draftId: 'one' }), two = localDraft({ draftId: 'two' });
  await drafts.discard(one);
  const lookedUp = drafts.find();
  await settle();
  assert.deepEqual(started, ['one']);
  await drafts.discard(two);
  await settle();
  answers[0]!(); await settle();
  assert.deepEqual(started, ['one', 'two']);
  answers[1]!(); await settle();
  assert.equal(await lookedUp, null);
  assert.deepEqual([started, log.closes], [['one', 'two'], ['one', 'two']]);
});

const serverDraft = (more: Partial<ServerDraft> = {}): ServerDraft => ({
  ...text('서버 글'), draftId: 'd1', sessionId: 's', mode: 'new', serverVersion: 3, lastWriterId: 'phone', lastChangeSeq: 5,
  startedAt: START - 2 * HOUR, acceptedEditAt: START - HOUR, expiresAt: START + 11 * HOUR, ...more });
const localDraft = (more: Partial<LocalDraftV2> = {}): LocalDraftV2 => ({
  ...newDraft(text('기기 글'), undefined, EPOCHS), draftId: 'd1', writerId: 'phone', startedAtClient: START - 2 * HOUR,
  lastEditedAtClient: START - 60_000, clientChangeSeq: 7, lastAckedChangeSeq: 5, serverVersion: 3, ...more });
const lookup = (more: Partial<DraftLookup> = {}): DraftLookup => ({ ...EPOCHS, serverNow: START, draft: null, session: { status: 'active' }, ...more });
const saved = (writerId: string, changeSeq: number): DraftLookup['session'] => ({ status: 'committed', commit: {
  entryId: 'd1', revision: 1, entryDate: TODAY, createdAt: 'c', updatedAt: 'u', mutationId: 'm', writerId, changeSeq, artworkClosed: false } });

test('restore decisions follow the specification table', () => {
  const run = (local: LocalDraftV2 | null, found: DraftLookup, closing: string[] = []) => {
    const { draft, keptOther, close } = reconcile(local, found, closing, START);
    return [draft && `${draft.body}${draft.draftId === 'd1' || draft.draftId === 'd2' ? ` ${draft.draftId}` : ' split'}`, keptOther, close];
  };
  const other = { lastWriterId: 'tablet' };
  const cases: Array<[string, ReturnType<typeof run>, ReturnType<typeof run>]> = [
    ['none / none', run(null, lookup()), [null, false, undefined]],
    ['none / server', run(null, lookup({ draft: serverDraft() })), ['서버 글 d1', false, undefined]],
    ['device / none', run(localDraft(), lookup({ session: null })), ['기기 글 d1', false, undefined]],
    ['DD-07: newer text on this device', run(localDraft(), lookup({ draft: serverDraft() })), ['기기 글 d1', false, undefined]],
    ['lost response: the server already has this device\'s last text', run(localDraft({ serverVersion: 1 }), lookup({ draft: serverDraft({ lastChangeSeq: 7 }) })), ['기기 글 d1', false, undefined]],
    ['the server got text this device had not stored yet', run(localDraft(), lookup({ draft: serverDraft({ lastChangeSeq: 8 }) })), ['서버 글 d1', false, undefined]],
    ['continued on this device from the tablet\'s version', run(localDraft(), lookup({ draft: serverDraft(other) })), ['기기 글 d1', false, undefined]],
    ['newer on the tablet, nothing unsynced here', run(localDraft({ clientChangeSeq: 5 }), lookup({ draft: serverDraft({ ...other, serverVersion: 4 }) })), ['서버 글 d1', false, undefined]],
    ['changed on both devices', run(localDraft(), lookup({ draft: serverDraft({ ...other, serverVersion: 4 }) })), ['기기 글 split', true, undefined]],
    ['changed on both devices to the same text', run(localDraft({ body: '서버 글' }), lookup({ draft: serverDraft({ ...other, serverVersion: 4 }) })), ['서버 글 d1', false, undefined]],
    ['two different drafts', run(localDraft({ draftId: 'd2' }), lookup({ draft: serverDraft(), session: null })), ['기기 글 d2', true, undefined]],
    ['an emptied draft here, another draft on the server', run(localDraft({ draftId: 'd2', body: '' }), lookup({ draft: serverDraft() })), ['서버 글 d1', false, undefined]],
    ['erased here: the older server text does not return', run(localDraft({ body: '' }), lookup({ draft: serverDraft() })), [null, false, 'd1']],
    ['erased here, but newer on the tablet', run(localDraft({ body: '' }), lookup({ draft: serverDraft({ ...other, serverVersion: 4 }) })), ['서버 글 d1', false, undefined]],
    ['closed', run(localDraft(), lookup({ session: { status: 'closed' } })), [null, false, undefined]],
    ['closed, and a new draft exists', run(localDraft(), lookup({ session: { status: 'closed' }, draft: serverDraft({ draftId: 'd2' }) })), ['서버 글 d2', false, undefined]],
    ['expired, all synced', run(localDraft({ clientChangeSeq: 5 }), lookup({ session: { status: 'expired' } })), [null, false, undefined]],
    ['expired on the server, newer text here', run(localDraft(), lookup({ session: { status: 'expired' } })), ['기기 글 split', false, undefined]],
    ['saved from this device', run(localDraft(), lookup({ session: saved('phone', 7) })), [null, false, undefined]],
    ['saved on the tablet, all synced', run(localDraft({ clientChangeSeq: 5 }), lookup({ session: saved('tablet', 1) })), [null, false, undefined]],
    ['saved on the tablet without this device\'s newer text', run(localDraft(), lookup({ session: saved('tablet', 9) })), ['기기 글 split', false, undefined]],
    ['an earlier save from this device, with newer text here', run(localDraft(), lookup({ session: saved('phone', 6) })), ['기기 글 split', false, undefined]],
    ['DD-21: from before "delete all"', run(localDraft(), lookup({ contentEpoch: 2, session: null })), [null, false, undefined]],
    ['cancelled here, not yet on the server', run(localDraft(), lookup({ draft: serverDraft() }), ['d1']), [null, false, undefined]],
  ];
  for (const [name, actual, expected] of cases) assert.deepEqual(actual, expected, name);
});

test('a draft from the server keeps the server deadline, even if this device\'s clock is an hour wrong', () => {
  const now = START + HOUR;
  const { draft } = reconcile(localDraft({ clientChangeSeq: 5 }), lookup({ draft: serverDraft({ serverVersion: 4, lastWriterId: 'tablet' }) }), [], now);
  assert.equal(now - draft!.lastEditedAtClient, HOUR); // edited one real hour ago
  assert.equal(draftExpiresAt(draft!), START + 11 * HOUR);
  assert.deepEqual([draft!.previousWriterId, draft!.writerId === 'phone', draft!.contentEpoch], ['phone', false, 1]);
});

test('lookup: offline shows this device\'s text, any refusal hides it, and a new epoch hides everything', async t => {
  const { write, log, server, tick, start, stored } = setup(t);
  write().update(text('기기에 있는 글'));
  await tick(800);
  const offline = (code: DraftErrorCode) => { server.lookup = () => { throw fail(code); }; };
  offline('unavailable');
  assert.equal((await start().find())!.draft.body, '기기에 있는 글');
  offline('unauthorized');
  await assert.rejects(start().find(), { code: 'unauthorized' });
  assert.equal(log.changed, 0);
  offline('epoch_changed');
  await assert.rejects(start().find(), { code: 'epoch_changed' });
  server.lookup = () => ({ ...EPOCHS, contentEpoch: 2, serverNow: Date.now(), draft: serverDraft(), session: null });
  await assert.rejects(start().find(), { code: 'epoch_changed' });
  assert.equal(log.changed, 2);
  // A server that never answers does not block the writer.
  server.lookup = () => new Promise(() => {});
  const waiting = start().find();
  await settle(); await tick(4_000);
  assert.equal((await waiting)!.draft.body, '기기에 있는 글');
  assert.equal(stored()!.body, '기기에 있는 글');
});

test('after both devices changed a draft, the split is stable and "start over" offers the other version next', async t => {
  const { write, log, server, tick, start, stored } = setup(t), writer = write();
  writer.update(text('이 기기에만 있는 글'));
  await writer.release();
  const draftId = writer.current().draftId;
  server.lookup = (_slot: string, asked?: string): DraftLookup => lookup({ serverNow: Date.now(),
    draft: serverDraft({ draftId, lastWriterId: 'tablet' }), session: asked === draftId ? { status: 'active' } : null });
  const drafts = start(), first = (await drafts.find())!;
  assert.deepEqual([first.draft.body, first.keptOther, first.draft.continuesDraftId], ['이 기기에만 있는 글', true, draftId]);
  assert.deepEqual([(await start().find())!.draft.draftId, stored()!.draftId], [first.draft.draftId, first.draft.draftId]);
  await drafts.discard(first.draft);
  await tick(0);
  assert.deepEqual(log.closes, [first.draft.draftId]);
  const next = (await drafts.find())!;
  assert.deepEqual([next.draft.body, next.draft.draftId, next.keptOther], ['서버 글', draftId, false]);
});

test('DD-17: saving sends the text on screen at once, trimmed, and then removes this draft', async t => {
  const { write, log, tick, stored } = setup(t), writer = write();
  writer.update(text('자동 저장된 글'));
  await tick(3_500);
  const receipt = await writer.commit!(text(' 마지막 글자까지 \n', { title: ' 제목 ', referencePrompt: '질문' }));
  const sent = log.commits[0]!;
  assert.deepEqual([sent.body, sent.title, sent.referencePrompt, sent.knownServerVersion, receipt.entryId],
    ['마지막 글자까지', '제목', '질문', 1, writer.current().draftId]);
  await tick(60_000);
  assert.deepEqual([stored(), log.puts.length, log.closes], [null, 1, []]);
  await assert.rejects(writer.commit!(text('두 번째')));
  assert.equal(log.commits.length, 1);
});

test('looking up a server draft stores nothing on this device', async t => {
  const { drafts, server, data } = setup(t);
  server.lookup = () => lookup({ serverNow: Date.now(), session: null, draft: serverDraft() });
  assert.equal((await drafts.find())!.draft.body, '서버 글');
  assert.equal(data.size, 0);
});

test('a save does not wait for a stuck autosave, and that autosave\'s late answer changes nothing', async t => {
  const { write, log, server, tick, stored } = setup(t), writer = write();
  let answer = (_error: unknown) => {};
  server.put = () => new Promise((_, reject) => { answer = reject; });
  writer.update(text('자동 저장 중'));
  await tick(2_500);
  let finishCommit = () => {};
  server.commit = async (r: CommitEntryRequest) => { await new Promise<void>(resolve => { finishCommit = resolve; }); return receiptFor(r); };
  const commit = writer.commit!(text('저장할 글')), draftId = writer.current().draftId;
  await settle();
  assert.equal(log.commits.length, 1);
  answer(fail('version_conflict')); await settle();
  assert.equal(writer.current().draftId, draftId);
  finishCommit();
  assert.equal((await commit).entryId, draftId);
  assert.equal(stored(), null);
});

test('DD-18: a failed save keeps the text and draft, goes on saving the draft, and can be retried', async t => {
  for (const code of ['unavailable', 'date_not_allowed', 'invalid', 'revision_changed', 'epoch_changed', 'rate_limited'] as const) {
    await t.test(code, async t => {
      const { write, log, server, tick, stored } = setup(t), writer = write(), commit = server.commit;
      server.commit = () => { throw fail(code); };
      await assert.rejects(writer.commit!(text('잃으면 안 되는 글')), { code });
      assert.equal(stored()!.body, '잃으면 안 되는 글');
      writer.update(text('잃으면 안 되는 글에 더 쓴 글'));
      await tick(3_500);
      assert.deepEqual([stored()!.body, log.puts.length], ['잃으면 안 되는 글에 더 쓴 글', 1]);
      server.commit = commit;
      await writer.commit!(text('다시 저장한 글'));
      assert.deepEqual([log.commits.at(-1)!.body, stored()], ['다시 저장한 글', null]);
    });
  }
});

test('DD-13: a lost save response is checked first; the same text keeps its mutationId', async t => {
  const { write, log, server, stored } = setup(t), writer = write();
  server.commit = () => { throw fail('unavailable'); };
  await assert.rejects(writer.commit!(text('한 번만 저장')), { code: 'unavailable' });
  server.status = (id: string) => receiptFor({ ...log.commits[0]!, mutationId: id });
  await writer.commit!(text('한 번만 저장'));
  assert.equal(new Set([...log.commits.map(c => c.mutationId), ...log.status]).size, 1);
  assert.deepEqual([log.status.length, stored()], [2, null]);
});

test('if the first save worked but its answer was lost and the text then changed, that diary is edited, not duplicated', async t => {
  const { write, log, server, data, stored } = setup(t), writer = write(), original = writer.current().draftId;
  server.commit = () => { throw fail('unavailable'); };
  await assert.rejects(writer.commit!(text('처음 저장한 글')));
  const first = receiptFor(log.commits[0]!);
  server.commit = (r: CommitEntryRequest) => {
    if (r.draftId === original) throw fail('committed', first);
    return receiptFor(r, original, 2);
  };
  assert.deepEqual(await writer.commit!(text('고쳐서 다시 저장한 글')).then(r => [r.entryId, r.revision]), [original, 2]);
  const begin = log.begins.at(-1)! as Extract<BeginDraftRequest, { mode: 'edit' }>;
  assert.deepEqual([begin.mode, begin.entryId, begin.baseRevision, begin.entryDate], ['edit', original, 1, TODAY]);
  assert.equal(log.commits.at(-1)!.body, '고쳐서 다시 저장한 글');
  assert.deepEqual([stored(), stored(`edit-${original}`), JSON.stringify([...data]).includes('글')], [null, null, false]);
});

test('saving after a conflict, 12 hours, or a cancel elsewhere makes a separate diary; one saved elsewhere is refused', async t => {
  for (const code of ['version_conflict', 'expired', 'closed'] as const) {
    await t.test(code, async t => {
      const { write, log, server } = setup(t), writer = write(), original = writer.current().draftId;
      server.commit = (r: CommitEntryRequest) => { if (r.draftId === original) throw fail(code); return receiptFor(r); };
      assert.notEqual((await writer.commit!(text('따로 저장할 글'))).entryId, original);
      assert.deepEqual(log.closes, []); // the other version was never closed
    });
  }
  await t.test('never an endless loop', async t => {
    const { write, log, server } = setup(t);
    server.commit = () => { throw fail('expired'); };
    await assert.rejects(write().commit!(text('글')), { code: 'expired' });
    assert.equal(log.commits.length, 4);
  });
  await t.test('committed on another device', async t => {
    const { write, log, server, stored } = setup(t);
    server.commit = (r: CommitEntryRequest) => { throw fail('committed', { ...receiptFor(r), writerId: 'tablet' }); };
    await assert.rejects(write().commit!(text('이 기기의 글')), { code: 'committed' });
    assert.deepEqual([log.commits.length, stored()!.body], [1, '이 기기의 글']);
  });
});

test('broken device storage never blocks the server draft, the cancel, or the save', async t => {
  const { drafts, device, log, server, tick } = setup(t);
  device.broken = true;
  server.lookup = () => lookup({ serverNow: Date.now(), session: null, draft: serverDraft() });
  assert.equal((await drafts.find())!.draft.body, '서버 글');
  const writer = drafts.open(drafts.create(text('')));
  writer.update(text('서버에만 저장되는 글'));
  await tick(2_500);
  assert.equal(log.puts.length, 1);
  assert.equal((await writer.commit!(text('저장할 글'))).entryId, writer.current().draftId);
  const cancelled = drafts.open(drafts.create(text('')));
  cancelled.update(text('취소할 글'));
  await cancelled.discard().catch(() => {});
  await settle();
  assert.deepEqual(log.closes, [cancelled.current().draftId]);
});

test('without a verified account, nothing is sent and drafts stay on this device', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START });
  const data = new Map<string, string>();
  const drafts = createDrafts({ storage: { scope: async () => 'S', raw: {
    get: async k => data.get(k) ?? null, set: async (k, v) => { data.set(k, v); }, remove: async k => { data.delete(k); } } } });
  const writer = drafts.open(drafts.create(text('')));
  writer.update(text('기기에만'));
  t.mock.timers.tick(800); await settle();
  assert.equal(writer.commit, undefined);
  assert.deepEqual((await drafts.find())!.keptOther, false);
  await writer.discard();
  assert.equal(data.size, 0);
});
