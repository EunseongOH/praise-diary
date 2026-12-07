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

test('a verified account follows only what the server says it has seen', async () => {
  const { accountVisitScenario } = await import('../src/data/entryVisit.ts');
  assert.equal(accountVisitScenario({ first: false, month: false }, true), 'first');
  assert.equal(accountVisitScenario({ first: true, month: false }, false), 'new-month');
  assert.equal(accountVisitScenario({ first: true, month: true }, false), 'empty-return');
  assert.equal(accountVisitScenario({ first: true, month: true }, true), 'return');
});

test('the real build refuses missing, demo or non-HTTPS configuration', async () => {
  const { readRealConfig } = await import('../src/data/realConfig.ts');
  const ok = { VITE_FIREBASE_API_KEY: 'public-web-key', VITE_FIREBASE_PROJECT_ID: 'dajeongrok-a5f49', VITE_FIREBASE_APP_ID: '1:2:web:3',
    VITE_AUTH_EXCHANGE_URL: 'https://asia-northeast3-x.cloudfunctions.net/tossAuth', VITE_DIARY_API_URL: 'https://asia-northeast3-x.cloudfunctions.net/diaryApi' };
  const live = { ...ok, VITE_LIVE_TEST: '1' }, legal = { VITE_TERMS_URL: 'https://example.test/terms', VITE_PRIVACY_URL: 'https://example.test/privacy' };
  assert.deepEqual([readRealConfig(live).projectId, readRealConfig(live).liveTest], ['dajeongrok-a5f49', true]);
  assert.equal(readRealConfig({ ...ok, ...legal }).liveTest, false);
  // A build for real users without published terms, another project, or mixed with the emulator build: refused.
  for (const broken of [ok, { ...ok, VITE_TERMS_URL: legal.VITE_TERMS_URL }, { ...live, VITE_FIREBASE_PROJECT_ID: 'other-project' },
    { ...live, VITE_DRAFT_SYNC_EMULATOR: '1' }]) {
    assert.throws(() => readRealConfig(broken), /backend_config/);
  }
  for (const broken of [{}, { ...live, VITE_FIREBASE_API_KEY: ' ' }, { ...live, VITE_FIREBASE_PROJECT_ID: 'demo-dajeongrok-local' },
    { ...live, VITE_AUTH_EXCHANGE_URL: 'http://127.0.0.1:4180' }, { ...live, VITE_DIARY_API_URL: 'https://' }]) {
    assert.throws(() => readRealConfig(broken), /backend_config/);
  }
});
