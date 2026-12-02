import assert from 'node:assert/strict';
import test from 'node:test';
import { hasSeenHomeHint, markDeviceEntrySeen, markHomeHintSeen, readDeviceVisitScenario } from '../src/data/entryVisit.ts';
import type { VisitStore } from '../src/data/entryVisit.ts';

function device(): VisitStore {
  const items = new Map<string,string>();
  return { getItem: key => items.get(key) ?? null, setItem: (key,value) => { items.set(key,value); } };
}

test('first device visit, repeat visit, and first visit to a new month', () => {
  const storage = device();
  assert.equal(readDeviceVisitScenario(storage, '2026-12', false), 'first');
  markDeviceEntrySeen(storage, '2026-12', true);
  assert.equal(readDeviceVisitScenario(storage, '2026-12', false), 'empty-return');
  assert.equal(readDeviceVisitScenario(storage, '2026-12', true), 'return');
  assert.equal(readDeviceVisitScenario(storage, '2027-01', true), 'new-month');
});

test('unsupported monthly preview does not consume a later real introduction', () => {
  const storage = device();
  markDeviceEntrySeen(storage, '2027-01', false);
  assert.equal(readDeviceVisitScenario(storage, '2027-01', true), 'new-month');
  markDeviceEntrySeen(storage, '2027-01', true);
  assert.equal(readDeviceVisitScenario(storage, '2027-01', true), 'return');
});

test('the home hint is shown once and dismissed independently of the brand splash', () => {
  const storage = device();
  assert.equal(hasSeenHomeHint(storage), false);
  markDeviceEntrySeen(storage, '2026-12', true);
  assert.equal(hasSeenHomeHint(storage), false);
  markHomeHintSeen(storage);
  assert.equal(hasSeenHomeHint(storage), true);
});

test('blocked local storage never blocks the home or exposes private content', () => {
  const storage: VisitStore = { getItem: () => { throw Error('denied'); }, setItem: () => { throw Error('denied'); } };
  assert.equal(readDeviceVisitScenario(storage, '2026-12', false), 'first');
  assert.equal(hasSeenHomeHint(storage), false);
  assert.doesNotThrow(() => markDeviceEntrySeen(storage, '2026-12', true));
  assert.doesNotThrow(() => markHomeHintSeen(storage));
});
