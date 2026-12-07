import test from 'node:test';
import assert from 'node:assert/strict';
import { retainsUnchangedEntries, type DiarySource } from '../src/graphics/snowflake/retention.ts';

const a: DiarySource = { id: 'a', entryDate: '2026-12-01', createdAt: '2026-12-01T10:00:00+09:00', body: '첫 칭찬' };
const b: DiarySource = { id: 'b', entryDate: '2026-12-02', createdAt: '2026-12-02T10:00:00+09:00', body: '둘째 칭찬' };
const c: DiarySource = { id: 'c', entryDate: '2026-12-03', createdAt: '2026-12-03T10:00:00+09:00', body: '셋째 칭찬' };

test('retains the previous drawing only for identical sources or purely additive saves', () => {
  assert.equal(retainsUnchangedEntries([a, b], [a, b]), true);
  assert.equal(retainsUnchangedEntries([a, b], [c, b, a]), true); // input ordering is not semantic
  assert.equal(retainsUnchangedEntries([], [a]), false); // there is no previous drawing to keep
});

test('never holds stale text after editing or deleting a diary', () => {
  assert.equal(retainsUnchangedEntries([a, b], [a]), false);
  assert.equal(retainsUnchangedEntries([a, b], [a, { ...b, body: '수정한 칭찬' }]), false);
  assert.equal(retainsUnchangedEntries([a, b], [a, { ...b, entryDate: '2026-12-04' }]), false);
  assert.equal(retainsUnchangedEntries([a, b], [a, { ...b, createdAt: '2026-12-02T13:00:00+09:00' }]), false);
  assert.equal(retainsUnchangedEntries([a, b], [a, c]), false);
  assert.equal(retainsUnchangedEntries([a, b], [c, b]), false);
});
