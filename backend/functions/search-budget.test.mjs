import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSearchReadBudget } from '../drafts/draft-api.mjs';

test('SRCH-24: an old search cannot refund the next one-minute window', () => {
  let at = 0;
  const budget = makeSearchReadBudget(5_000, () => at);
  const old = budget('same-user', 3_000);
  assert.equal(old.waitMs, 0);

  // The request is still in flight when the instance moves into a new window.
  at = 60_001;
  const current = budget('same-user', 3_000);
  assert.equal(current.waitMs, 0);

  // If the old 2,500 unused reads were credited to the new window,
  // another 3,000-read search would incorrectly pass.
  old.release(500);
  assert.ok(budget('same-user', 3_000).waitMs > 0);
  const remaining = budget('same-user', 2_000);
  assert.equal(remaining.waitMs, 0);
  remaining.release(2_000);
  current.release(3_000);
  assert.ok(budget('same-user', 1).waitMs > 0);
});

test('SRCH-24: a refund is not carried forward when no other search ran at rollover', () => {
  let at = 0;
  const budget = makeSearchReadBudget(3_000, () => at);
  const old = budget('same-user', 3_000);
  at = 60_000;
  old.release(0);
  assert.equal(budget('same-user', 3_000).waitMs, 0);
  assert.ok(budget('same-user', 1).waitMs > 0);
});

test('SRCH-24: successful same-window refunds preserve capacity and are idempotent', () => {
  let at = 0;
  const budget = makeSearchReadBudget(6_000, () => at);
  const first = budget('same-user', 3_000);
  first.release(1_000);
  first.release(0); // A duplicate finally must not return the same reservation twice.
  assert.equal(budget('same-user', 5_000).waitMs, 0);
  assert.ok(budget('same-user', 1).waitMs > 0);
});

test('SRCH-24: rejected reservations never create capacity and other users stay isolated', () => {
  let at = 100;
  const budget = makeSearchReadBudget(3_000, () => at);
  const a = budget('A', 3_000);
  const denied = budget('A', 3_000);
  assert.ok(denied.waitMs > 0);
  denied.release(0);
  assert.ok(budget('A', 1).waitMs > 0);
  assert.equal(budget('B', 3_000).waitMs, 0);

  a.release(1_000);
  assert.equal(budget('A', 2_000).waitMs, 0);
  assert.ok(budget('A', 1).waitMs > 0);
});

test('SRCH-24: a late release cannot change reservations made under a new window', () => {
  let at = 0;
  const budget = makeSearchReadBudget(4_000, () => at);
  const a = budget('A', 3_000);
  at = 60_001;
  const b = budget('A', 3_000);
  assert.equal(b.waitMs, 0);
  a.release(0);
  assert.ok(budget('A', 1_001).waitMs > 0);
  b.release(2_000);
  assert.equal(budget('A', 2_000).waitMs, 0);
});

test('SRCH-24: searches at the same time each reserve first and give back only their own unread part, in any order', () => {
  let at = 0;
  const budget = makeSearchReadBudget(9_000, () => at);
  const [a, b, c] = [budget('A', 3_000), budget('A', 3_000), budget('A', 3_000)];
  assert.ok([a, b, c].every(r => r.waitMs === 0));
  assert.ok(budget('A', 1).waitMs > 0); // all 9,000 reserved while three are running
  at = 30_000;
  b.release(1_000); // 2,000 back
  a.release(3_000); // nothing back
  c.release(0); // 3,000 back
  c.release(0); // a second release changes nothing
  assert.equal(budget('A', 3_000).waitMs, 0); // 4,000 + 3,000
  assert.ok(budget('A', 3_000).waitMs > 0); // would be 10,000
  assert.equal(budget('A', 2_000).waitMs, 0); // exactly 9,000
  // Reads reported above the reservation give nothing back and take nothing more.
  const d = budget('B', 3_000);
  d.release(5_000);
  assert.equal(budget('B', 6_000).waitMs, 0);
  assert.ok(budget('B', 1).waitMs > 0);
});
