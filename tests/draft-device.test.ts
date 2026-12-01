/** Device drafts with a fake clock and fake storage. Fake diaries only. Real Toss Storage is NOT covered here. */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import {
  DRAFT_TTL_MS, createDraftStore, createDraftWriter, formatDraftExpiry, isRecoverableDraft, newDraft, slotFor,
  type DraftContent, type LocalDraftV2, type RawStorage,
} from '../src/data/draftRecovery.ts';

const START = Date.parse('2026-12-01T03:00:00Z');
const V1 = 'dajeongrok:draft:v1:S', NEW = 'dajeongrok:draft:v2:S:new-current';
const text = (body: string, more: Partial<DraftContent> = {}): DraftContent => ({ entryDate: '2026-12-01', title: '', body, ...more });
const settle = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };

function setup(t: TestContext, { migrateV1 = false } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START });
  const data = new Map<string, string>(), writes: Array<[number, string]> = [];
  const control = { scope: 'S', fail: false, gate: null as Promise<void> | null };
  const guard = () => { if (control.fail) throw Error('storage_failed'); };
  const raw: RawStorage = {
    async get(key) { guard(); return data.get(key) ?? null; },
    async set(key, value) {
      if (control.gate) await control.gate;
      guard();
      if (!key.endsWith(':slots')) writes.push([Date.now() - START, (JSON.parse(value) as LocalDraftV2).body]);
      data.set(key, value);
    },
    async remove(key) { guard(); data.delete(key); },
  };
  const open = () => createDraftStore({ raw, scope: async () => control.scope, migrateV1 });
  const tick = async (ms: number) => { t.mock.timers.tick(ms); await settle(); };
  const saved = async (body: string, target?: { id: string; revision: number }) => {
    const writer = createDraftWriter(open(), newDraft(text(''), target));
    writer.update(text(body));
    await writer.release();
    return writer.current();
  };
  return { data, writes, control, store: open(), open, tick, saved };
}

test('DD-01: 30 quick edits become one device write with the exact last text, 800 ms after typing stops', async t => {
  const { store, writes, tick } = setup(t);
  const writer = createDraftWriter(store, newDraft(text('')));
  for (let i = 1; i <= 30; i++) { writer.update(text('가'.repeat(i))); await tick(50); }
  await tick(749);
  assert.deepEqual(writes, []);
  await tick(1);
  assert.deepEqual(writes, [[29 * 50 + 800, '가'.repeat(30)]]);
  await tick(60_000);
  assert.equal(writes.length, 1);
});

test('non-stop typing is saved about every 4 seconds', async t => {
  const { store, writes, tick } = setup(t);
  const writer = createDraftWriter(store, newDraft(text('')));
  for (let i = 1; i <= 200; i++) { writer.update(text(String(i))); await tick(100); }
  assert.ok(writes.length >= 4 && writes.length <= 5, String(writes.length));
  for (let i = 1; i < writes.length; i++) {
    const gap = writes[i]![0] - writes[i - 1]![0];
    assert.ok(gap >= 4_000 && gap <= 4_100, String(gap));
  }
  await tick(4_000);
  assert.equal(writes.at(-1)![1], '200');
});

test('opening, re-rendering the same text, or changing only the date of an empty diary creates no draft', async t => {
  const { store, data, tick } = setup(t);
  const writer = createDraftWriter(store, newDraft(text('')));
  writer.update(text(''));
  writer.update(text('', { entryDate: '2026-11-30' }));
  await tick(10_000);
  await writer.release();
  assert.equal(data.size, 0);
});

test('a title alone or a chosen question alone is kept, with its date', async t => {
  for (const content of [text('', { title: '제목만' }), text('', { referencePrompt: '질문만', entryDate: '2026-11-30' })]) {
    await t.test(JSON.stringify(Object.keys(content)), async t => {
      const { store, open, tick } = setup(t);
      createDraftWriter(store, newDraft(text(''))).update(content);
      await tick(800);
      const { entryDate, title, body, referencePrompt } = (await open().read('new-current'))!;
      assert.deepEqual({ entryDate, title, body, ...(referencePrompt ? { referencePrompt } : {}) }, content);
    });
  }
});

test('DD-04: only a real edit moves the deadline; the first edit time never moves', async t => {
  const { open, tick, saved } = setup(t);
  await saved('처음');
  await tick(3_600_000);
  const store = open();
  const restored = (await store.read('new-current'))!;
  assert.equal(restored.lastEditedAtClient, START);
  const writer = createDraftWriter(store, restored);
  writer.update(text('처음'));
  await writer.flush();
  assert.equal((await open().read('new-current'))!.lastEditedAtClient, START);
  writer.update(text('고침'));
  await tick(800);
  const edited = (await open().read('new-current'))!;
  assert.deepEqual([edited.startedAtClient, edited.lastEditedAtClient, edited.draftId], [START, START + 3_600_000, restored.draftId]);
});

test('DD-19: restorable one millisecond before 12 hours, removed at 12 hours', async t => {
  const { data, open, tick, saved } = setup(t);
  await saved('곧 만료');
  await tick(DRAFT_TTL_MS - 1);
  assert.equal((await open().read('new-current'))?.body, '곧 만료');
  await tick(1);
  assert.equal(await open().read('new-current'), null);
  assert.equal(data.size, 0);
});

test('DD-08/09: new and edit drafts are separate; a same-date diary never gets another diary\'s draft', async t => {
  const { open, saved, data } = setup(t);
  await saved('새 글');
  await saved('A 수정', { id: 'a', revision: 3 });
  const store = open();
  assert.equal((await store.read(slotFor({ id: 'b' }))), null);
  assert.equal((await store.read('new-current'))!.body, '새 글');
  const edit = (await store.read('edit-a'))!;
  assert.deepEqual([edit.body, edit.mode, edit.entryId, edit.baseRevision], ['A 수정', 'edit', 'a', 3]);
  // Even a draft stored under the wrong key is refused.
  data.set('dajeongrok:draft:v2:S:edit-b', JSON.stringify(edit));
  assert.equal(await open().read('edit-b'), null);
  await store.remove('edit-a');
  assert.equal((await store.read('new-current'))!.body, '새 글');
});

test('an emptied edit is kept; an emptied new diary leaves nothing worth restoring', async t => {
  const { open } = setup(t);
  for (const target of [undefined, { id: 'a', revision: 1 }]) {
    const writer = createDraftWriter(open(), newDraft(text('원래 글'), target));
    writer.update(text('고친 글'));
    writer.update(text(''));
    await writer.release();
  }
  assert.equal((await open().read('edit-a'))!.body, '');
  // Kept as an empty record: an older copy must not come back in its place.
  assert.equal((await open().read('new-current'))!.body, '');
});

test('expired drafts of other diaries are cleaned up, and "delete all" removes every draft', async t => {
  const { data, open, tick, saved } = setup(t, { migrateV1: true });
  await saved('오래된 수정', { id: 'old', revision: 1 });
  await tick(DRAFT_TTL_MS - 1_000);
  await saved('새 글');
  await saved('최근 수정', { id: 'recent', revision: 1 });
  await tick(2_000);
  await open().read('new-current');
  assert.equal(data.has('dajeongrok:draft:v2:S:edit-old'), false);
  assert.equal(data.has('dajeongrok:draft:v2:S:edit-recent'), true);
  data.set(V1, '{}');
  await open().clearAll();
  assert.equal(data.size, 0);
});

test('DD-16: a slow write that started before discard cannot bring the draft back', async t => {
  const { store, data, writes, control, tick } = setup(t);
  const writer = createDraftWriter(store, newDraft(text('')));
  writer.update(text('저장됨'));
  await tick(800);
  let release = () => {};
  control.gate = new Promise(resolve => { release = resolve; });
  writer.update(text('쓰는 중'));
  await tick(800); // this write is now waiting inside storage
  writer.update(text('줄 서 있음'));
  void writer.flush(); // queued behind the slow write
  const discarded = writer.discard();
  writer.update(text('버린 뒤'));
  control.gate = null;
  release();
  await discarded;
  await tick(60_000);
  assert.equal(data.size, 0);
  assert.equal(await store.read('new-current'), null);
  // Not even written for a moment after the cancel.
  assert.deepEqual(writes.map(w => w[1]), ['저장됨', '쓰는 중']);
  assert.equal(writer.current().body, '줄 서 있음');
});

test('discarding an old draft never removes the newer draft in the same slot', async t => {
  const { open, saved } = setup(t);
  const old = await saved('이전 글');
  await open().remove('new-current', old.draftId);
  await saved('새로 쓴 글');
  await open().remove('new-current', old.draftId);
  assert.equal((await open().read('new-current'))!.body, '새로 쓴 글');
});

test('a draft that could not be read is never overwritten by new writing', async t => {
  const { open, control, writes, tick, saved } = setup(t);
  await saved('읽지 못한 소중한 글');
  const store = open();
  control.fail = true;
  await assert.rejects(store.read('new-current'));
  control.fail = false;
  const writer = createDraftWriter(store, newDraft(text('')));
  writer.update(text('덮어쓰면 안 되는 새 글'));
  await tick(60_000);
  assert.deepEqual(writes.map(w => w[1]), ['읽지 못한 소중한 글']);
  assert.equal((await open().read('new-current'))!.body, '읽지 못한 소중한 글');
});

test('a failed device write keeps the text and retries without another key press', async t => {
  const { store, control, open, tick } = setup(t);
  const writer = createDraftWriter(store, newDraft(text('')));
  control.fail = true;
  writer.update(text('실패해도 남는 글'));
  await tick(800);
  assert.equal(writer.current().body, '실패해도 남는 글');
  control.fail = false;
  await tick(1_999);
  assert.equal(await open().read('new-current'), null);
  await tick(1);
  assert.equal((await open().read('new-current'))!.body, '실패해도 남는 글');
});

test('unseen text is protected even when the same draft is continued from the server', async t => {
  const { open, writes, tick, saved } = setup(t);
  const unseen = await saved('기기에만 있는 최신 글');
  const fromServer = { ...unseen, ...text('서버의 이전 글'), writerId: 'new-copy' };
  const blocked = createDraftWriter(open(), fromServer);
  blocked.update(text('서버의 이전 글에 이어 쓴 글'));
  await tick(60_000);
  assert.deepEqual(writes.map(w => w[1]), ['기기에만 있는 최신 글']);
  // If the stored copy was compared first, it may be replaced.
  const compared = createDraftWriter(open(), { ...fromServer, previousWriterId: unseen.writerId });
  compared.update(text('비교한 뒤 이어 쓴 글'));
  await tick(800);
  assert.equal((await open().read('new-current'))!.body, '비교한 뒤 이어 쓴 글');
});

test('text that is too long to save is still kept and restored', async t => {
  const { open, saved } = setup(t);
  await saved('가'.repeat(12_001));
  assert.equal((await open().read('new-current'))!.body.length, 12_001);
});

test('release saves the last characters and then stops', async t => {
  const { store, open, tick } = setup(t);
  const writer = createDraftWriter(store, newDraft(text('')));
  writer.update(text('마지막 글자까지'));
  await writer.release();
  writer.update(text('닫힌 뒤'));
  await tick(60_000);
  assert.equal((await open().read('new-current'))!.body, '마지막 글자까지');
});

test('DD-20 (device): another account reads nothing, and an unverified account blocks reads and writes', async t => {
  const { control, data, open, saved } = setup(t);
  await saved('A의 글');
  control.scope = 'B';
  assert.equal(await open().read('new-current'), null);
  assert.equal(data.has(NEW), true);
  const blocked = createDraftStore({
    raw: { get: async () => assert.fail('must not read'), set: async () => assert.fail('must not write'), remove: async () => assert.fail('must not remove') },
    scope: async () => { throw Error('draft_identity_changed'); },
  });
  await assert.rejects(blocked.read('new-current'), /identity_changed/);
  await assert.rejects(blocked.write(newDraft(text('글')), () => true), /identity_changed/);
});

test('v1 drafts move to v2 without extending their deadline, and are removed only after v2 is saved', async t => {
  const { data, control, open } = setup(t, { migrateV1: true });
  const lastEditedAt = START - 5 * 3_600_000;
  const v1 = JSON.stringify({ version: 1, entryDate: '2026-11-30', title: '제목', body: 'v1 글', referencePrompt: '질문', lastEditedAt });
  data.set(V1, v1);
  control.gate = Promise.reject(Error('storage_full'));
  control.gate.catch(() => {});
  await assert.rejects(open().read('new-current'), /storage_full/);
  assert.equal(data.get(V1), v1);
  control.gate = null;
  const moved = (await open().read('new-current'))!;
  assert.deepEqual([moved.entryDate, moved.title, moved.body, moved.referencePrompt, moved.lastEditedAtClient],
    ['2026-11-30', '제목', 'v1 글', '질문', lastEditedAt]);
  assert.equal(data.has(V1), false);
  assert.equal((await open().read('new-current'))!.draftId, moved.draftId);
});

test('an expired or damaged v1 draft is removed, and v1 is left alone when its owner is unknown', async t => {
  const { data, open } = setup(t, { migrateV1: true });
  for (const bad of ['not json', JSON.stringify({ version: 1, entryDate: '2026-12-01', title: '', body: '만료', lastEditedAt: START - DRAFT_TTL_MS })]) {
    data.set(V1, bad);
    assert.equal(await open().read('new-current'), null);
    assert.equal(data.size, 0);
  }
});

test('v1 is not imported when its owner is not proven to be this account', async t => {
  const { data, open } = setup(t);
  data.set(V1, JSON.stringify({ version: 1, entryDate: '2026-12-01', title: '', body: '다른 범위', lastEditedAt: START }));
  assert.equal(await open().read('new-current'), null);
  assert.equal(data.has(V1), true);
});

test('damaged or out-of-range records are never restored', () => {
  const good = { ...newDraft(text('글')), startedAtClient: START, lastEditedAtClient: START, clientChangeSeq: 1 };
  assert.equal(isRecoverableDraft(good, 'new-current', START), true);
  for (const bad of [null, [], 'x', { ...good, schemaVersion: 1 }, { ...good, draftId: '../x' }, { ...good, body: '가'.repeat(200_001) },
    { ...good, title: 1 }, { ...good, entryDate: '어제' }, { ...good, mode: 'edit' }, { ...good, entryId: 'a' },
    { ...good, clientChangeSeq: -1 }, { ...good, lastEditedAtClient: START + 3_600_000 }, { ...good, lastEditedAtClient: NaN }]) {
    assert.equal(isRecoverableDraft(bad, 'new-current', START), false, JSON.stringify(bad)?.slice(0, 200));
  }
});

test('the expiry is an absolute Korean time, also across midnight and the year end', () => {
  const at = (iso: string) => Date.parse(iso);
  assert.equal(formatDraftExpiry(at('2026-12-01T21:20:00+09:00'), at('2026-12-01T10:00:00+09:00')), '오늘 오후 9시 20분');
  assert.equal(formatDraftExpiry(at('2026-12-02T11:59:00+09:00'), at('2026-12-01T23:59:30+09:00')), '내일 오전 11시 59분');
  assert.equal(formatDraftExpiry(at('2027-01-01T11:30:00+09:00'), at('2026-12-31T23:40:00+09:00')), '내일 오전 11시 30분');
  assert.equal(formatDraftExpiry(at('2027-01-01T00:00:00+09:00'), at('2026-12-31T12:00:00+09:00')), '내일 오전 12시 0분');
});
