/**
 * Local emulator only (npm run test:firebase), fake users and fake diaries only.
 * The custom tokens are emulator tokens: this does NOT prove that real Toss sign-in works.
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, inMemoryPersistence, initializeAuth, signInAnonymously, signInWithCustomToken, signOut } from 'firebase/auth';
import {
  collection, collectionGroup, connectFirestoreEmulator, deleteDoc, doc, getDoc, getDocs, getFirestore,
  setDoc, setLogLevel, updateDoc, writeBatch, type Firestore,
} from 'firebase/firestore';
import { CachedDiaryRepository } from '../../src/data/access/cachedRepository';
import { FirestoreDiaryRepository } from '../../src/data/access/firestoreRepository';
import { toEngine } from '../../src/graphics/snowflake/sourceAdapter';
import { buildSnap } from '../../src/graphics/snowflake/core/snowflakeGrowthReplay/snapshots';

const PROJECT = 'demo-dajeongrok-local';
const FIRESTORE = process.env.FIRESTORE_EMULATOR_HOST, AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!FIRESTORE || !AUTH || process.env.GCLOUD_PROJECT !== PROJECT) {
  throw new Error(`Refusing to run: start with "npm run test:firebase" (emulators, project ${PROJECT}).`);
}
const [host = '', port = ''] = FIRESTORE.split(':');
setLogLevel('silent'); // expected permission errors would print document paths

let env: RulesTestEnvironment;
const apps: FirebaseApp[] = [];
test.beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: PROJECT,
    firestore: { host, port: Number(port), rules: fs.readFileSync('backend/firebase/firestore.rules', 'utf8') } });
});
test.beforeEach(() => env.clearFirestore());
test.afterEach(async () => { await Promise.all(apps.splice(0).map(app => deleteApp(app))); });
test.afterAll(() => env.cleanup());

function client(firestorePort = Number(port)) {
  const app = initializeApp({ projectId: PROJECT, apiKey: 'demo-key' }, `app-${Math.random()}`);
  apps.push(app);
  const auth = initializeAuth(app, { persistence: inMemoryPersistence });
  connectAuthEmulator(auth, `http://${AUTH}`, { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, host, firestorePort);
  return { auth, db };
}
/** one device: emulator custom token -> Firebase ID token -> Security Rules */
async function device(uid: string, firestorePort?: number) {
  const c = client(firestorePort);
  await signInWithCustomToken(c.auth, JSON.stringify({ uid }));
  return { ...c, repo: new FirestoreDiaryRepository(c.db, c.auth) };
}
const code = (p: Promise<unknown>) => p.then(() => 'resolved', e => (e as { code?: string }).code ?? String(e));
const day = (n: number) => `2026-11-${String(n).padStart(2, '0')}`;
const draft = (id: string, n: number, body = '가상 칭찬을 남겼다.') => ({ id, entryDate: day(n), createdAt: `${day(n)}T12:00:00.000Z`, body });
const note = (id: string, entryId: string, body = '가상 마음') =>
  ({ id, entryId, body, reflectionDate: day(20), createdAt: `${day(20)}T12:00:00.000Z`, updatedAt: `${day(20)}T12:00:00.000Z` });

test.describe('adapter with emulator sign-in', () => {
  test('create, edit, conflict and restore on a new device', async () => {
    const a = await device('A');
    await a.repo.createEntry({ ...draft('one', 2), title: '제목', referencePrompt: '질문' });
    await a.repo.createEntry(draft('two', 2));
    await a.repo.createEntry(draft('other-month', 3));
    expect((await a.repo.updateEntry({ id: 'one', expectedRevision: 1, body: '고친 칭찬' })).revision).toBe(2);
    expect(await code(a.repo.updateEntry({ id: 'one', expectedRevision: 1, body: '늦은 수정' }))).toBe('conflict');
    const restored = await (await device('A')).repo.listMonth('2026-11');
    expect(restored.map(e => e.id)).toEqual(['other-month', 'two', 'one']);
    expect(restored.at(-1)).toMatchObject({ body: '고친 칭찬', entryDate: day(2), createdAt: `${day(2)}T12:00:00.000Z`, revision: 2 });
    expect(restored.at(-1)!.title).toBeUndefined();
    expect(await a.repo.listMonth('2026-10')).toEqual([]);
  });

  test('an identical retry is one diary; a different body with the same ID conflicts', async () => {
    const { repo } = await device('A'), entry = draft('same', 2);
    expect(await repo.createEntry(entry)).toEqual(await repo.createEntry(entry));
    expect(await repo.listMonth('2026-11')).toHaveLength(1);
    expect(await code(repo.createEntry({ ...entry, body: '다른 내용' }))).toBe('conflict');
  });

  test('archive pages never repeat or skip, including several diaries with the same time', async () => {
    const { repo } = await device('A');
    for (const [id, n] of [['a', 1], ['b', 1], ['c', 1], ['d', 2], ['e', 3]] as const) await repo.createEntry(draft(id, n));
    const ids: string[] = [];
    let cursor: string | null = null, pages = 0;
    do {
      const page: Awaited<ReturnType<typeof repo.listArchivePage>> = await repo.listArchivePage({ limit: 2, cursor });
      ids.push(...page.items.map(e => e.id)); cursor = page.nextCursor; pages++;
    } while (cursor);
    expect([ids, pages]).toEqual([['e', 'd', 'c', 'b', 'a'], 3]);
  });

  test('the year index has counts and dates but no text, in the result and in the stored document', async () => {
    const { repo, db } = await device('A');
    await repo.createEntry({ ...draft('one', 2, '색인에없는본문'), title: '색인에없는제목' });
    await repo.saveReflection(note('n1', 'one', '색인에없는마음'));
    const stored = (await getDoc(doc(db, 'users/A/entryIndex/one'))).data();
    expect(Object.keys(stored!).sort()).toEqual(['createdAt', 'entryDate', 'ownerId', 'reflectionCount', 'revision', 'updatedAt']);
    const index = await repo.listYearIndex(2026);
    expect(index).toMatchObject([{ id: 'one', entryDate: day(2), revision: 1, reflectionCount: 1 }]);
    expect(JSON.stringify([stored, index])).not.toContain('색인에없는');
    expect(await repo.listYearIndex(2025)).toEqual([]);
  });

  test('reflections: linked to an existing diary, history kept, never change the diary revision', async () => {
    const { repo } = await device('A');
    await repo.createEntry(draft('one', 2)); await repo.createEntry(draft('two', 3));
    expect(await code(repo.saveReflection(note('n', 'missing')))).toBe('not_found');
    await repo.saveReflection(note('n', 'one'));
    expect(await code(repo.saveReflection(note('n', 'two'), 1))).toBe('conflict');
    expect(await code(repo.saveReflection(note('n', 'one')))).toBe('conflict');
    const edited = await repo.saveReflection({ ...note('n', 'one', '고친 마음'), reflectionDate: day(25), createdAt: 'later', updatedAt: 'later' }, 1);
    expect(edited).toMatchObject({ body: '고친 마음', reflectionDate: day(20), createdAt: `${day(20)}T12:00:00.000Z`, updatedAt: 'later', revision: 2 });
    expect((await repo.getEntry('one'))!.revision).toBe(1);
    expect(await repo.deleteReflection('two', 'n')).toBe(false);
    expect(await repo.deleteReflection('one', 'n')).toBe(true);
    expect((await repo.listYearIndex(2026)).map(e => e.reflectionCount)).toEqual([0, 0]);
  });

  test('deleting a diary removes its index and all 30 reflections, and nothing else', async () => {
    const { repo } = await device('A');
    await repo.createEntry(draft('gone', 2)); await repo.createEntry(draft('kept', 2));
    for (let i = 0; i < 30; i++) await repo.saveReflection(note(`n${i}`, 'gone'));
    await repo.saveReflection(note('kept-note', 'kept'));
    expect(await code(repo.deleteEntry('gone', 9))).toBe('conflict');
    expect(await repo.deleteEntry('gone', 1)).toBe(true);
    expect(await repo.deleteEntry('gone', 1)).toBe(false);
    expect(await repo.listReflections('gone')).toEqual([]);
    expect(await repo.listReflections('kept')).toHaveLength(1);
    expect((await repo.listYearIndex(2026)).map(e => e.id)).toEqual(['kept']);
  });

  test('preferences and introduced artworks are per user; the unlock is permanent', async () => {
    const a = (await device('A')).repo, b = (await device('B')).repo;
    expect(await a.getPreferences()).toEqual({ boundaryHour: 0, reducedMotion: false, rediscoverUnlockedAt: null, postGoalCopyCounter: 0, revision: 1 });
    await a.updatePreferences({ expectedRevision: 1, patch: { boundaryHour: 3, reducedMotion: true, rediscoverUnlockedAt: 'unlocked' } });
    expect(await a.getPreferences()).toMatchObject({ boundaryHour: 3, reducedMotion: true, rediscoverUnlockedAt: 'unlocked', revision: 2 });
    expect(await code(a.updatePreferences({ expectedRevision: 2, patch: { rediscoverUnlockedAt: null } }))).toBe('invalid');
    expect(await code(a.updatePreferences({ expectedRevision: 1, patch: { boundaryHour: 0 } }))).toBe('conflict');
    const key = '2026-12/snowflake-v1';
    await a.markArtworkSeen(key); await a.markArtworkSeen(key);
    expect([await a.hasSeenArtwork(key), await b.hasSeenArtwork(key)]).toEqual([true, false]);
    expect((await b.getPreferences()).boundaryHour).toBe(0);
  });

  test('two devices: one edit wins; a delete racing a new reflection leaves no orphan', async () => {
    const one = (await device('A')).repo, two = (await device('A')).repo;
    await one.createEntry(draft('edit', 2));
    const edits = await Promise.all([one, two].map((r, i) => code(r.updateEntry({ id: 'edit', expectedRevision: 1, body: `기기 ${i}` }))));
    expect(edits.sort()).toEqual(['conflict', 'resolved']);
    for (let i = 0; i < 5; i++) {
      const id = `race${i}`;
      await one.createEntry(draft(id, 3));
      const results = await Promise.all([code(one.deleteEntry(id, 1)), code(two.saveReflection(note(`note${i}`, id)))]);
      for (const r of results) expect(['resolved', 'conflict', 'not_found']).toContain(r);
      const entry = await one.getEntry(id), notes = await one.listReflections(id);
      if (!entry) expect(notes).toEqual([]);
      else expect((await one.listYearIndex(2026)).find(e => e.id === id)!.reflectionCount).toBe(notes.length);
    }
  });

  test('sign-out and account switch: the old repository stops, and late results are discarded', async () => {
    expect(() => { const c = client(); return new FirestoreDiaryRepository(c.db, c.auth); }).toThrow('로그인이 필요합니다.');
    const a = await device('A');
    await a.repo.createEntry(draft('private-A', 2));
    const late = code(a.repo.listMonth('2026-11'));
    await signInWithCustomToken(a.auth, JSON.stringify({ uid: 'B' }));
    expect(['resolved', 'unauthorized']).toContain(await late); // resolved only if it finished before the switch
    expect(await code(a.repo.listMonth('2026-11'))).toBe('unauthorized');
    expect(await new FirestoreDiaryRepository(a.db, a.auth).listMonth('2026-11')).toEqual([]);
    await signOut(a.auth);
    expect(await code(a.repo.getEntry('private-A'))).toBe('unauthorized');
  });

  test('unreachable server: reads and writes fail as unavailable, never as saved', async () => {
    // disableNetwork() does not stop transactions, so use a port where nothing listens.
    const a = await device('A', 9);
    expect(await code(a.repo.listMonth('2026-11'))).toBe('unavailable');
    expect(await code(a.repo.createEntry(draft('offline', 2)))).toBe('unavailable');
    expect(await (await device('A')).repo.getEntry('offline')).toBeNull();
  });

  test('an anonymous Firebase account cannot use its own path', async () => {
    const c = client();
    await signInAnonymously(c.auth);
    const repo = new FirestoreDiaryRepository(c.db, c.auth);
    expect(await code(repo.listMonth('2026-11'))).toBe('unauthorized');
    expect(await code(repo.createEntry(draft('anon', 2)))).toBe('unauthorized');
  });

  test('stored diaries drive the real artwork: add, same day, edit, delete, reflection', async () => {
    test.setTimeout(120_000);
    const repo = new CachedDiaryRepository((await device('A')).repo);
    const art = async () => {
      const input = toEngine(await repo.listMonth('2026-11')), dates = [...new Set(input.map(e => e.entryDate))].sort();
      const s = buildSnap(input, dates.length, dates.at(-1)!, { still: true, seed: 'v1' });
      return { days: s.U, glyphs: s.is.rs.st.active.map(g => `${g.entryId}:${g.glyph}`), key: s.sig };
    };
    await repo.createEntry({ ...draft('one', 1, '연두구름'), title: '쀍', referencePrompt: '뷁' });
    await repo.createEntry(draft('two', 2, '분홍종이'));
    const before = await art();
    expect(before.days).toBe(2);
    await repo.createEntry({ ...draft('same', 2, '파란우산'), createdAt: `${day(2)}T13:00:00.000Z` });
    const sameDay = await art();
    expect(sameDay.days).toBe(2);
    expect(sameDay.glyphs.some(g => g.startsWith('same:'))).toBe(true);
    await repo.saveReflection(note('n', 'two', '뛟'));
    expect((await art()).key).toBe(sameDay.key); // a reflection never redraws the artwork
    await repo.updateEntry({ id: 'two', expectedRevision: 1, body: '노란단추' });
    const edited = (await art()).glyphs.filter(g => g.startsWith('two:'));
    expect(edited.length).toBeGreaterThan(0);
    expect(edited.every(g => '노란단추'.includes(g.slice(4)))).toBe(true);
    await repo.deleteEntry('same', 1);
    expect((await art()).glyphs.some(g => g.startsWith('same:'))).toBe(false);
    await repo.deleteEntry('two', 2);
    const after = await art();
    expect(after.days).toBe(1);
    expect(after.glyphs.every(g => g.startsWith('one:') && !/[쀍뷁뛟]/.test(g))).toBe(true);
  });
});

test.describe('security rules against direct SDK calls', () => {
  const meta = { ownerId: 'A', entryDate: day(2), createdAt: 'c', updatedAt: 'u', revision: 1 };
  const entry = { ...meta, body: '가상 본문' }, index = { ...meta, reflectionCount: 0 };
  const reflection = { ownerId: 'A', entryId: 'e', body: '마음', reflectionDate: day(3), createdAt: 'c', updatedAt: 'u', revision: 1 };
  const prefs = { ownerId: 'A', boundaryHour: 0, reducedMotion: false, rediscoverUnlockedAt: null, postGoalCopyCounter: 0, revision: 2 };
  const as = (uid: string) => env.authenticatedContext(uid).firestore() as unknown as Firestore;
  const pair = (db: Firestore, e: object, i: object, id = 'new') =>
    writeBatch(db).set(doc(db, `users/A/entries/${id}`), e).set(doc(db, `users/A/entryIndex/${id}`), i).commit();
  const DOCS: Record<string, object> = {
    'entries/e': entry, 'entryIndex/e': { ...index, reflectionCount: 1 }, 'reflections/r': reflection,
    'preferences/current': { ...prefs, rediscoverUnlockedAt: 'unlocked' },
    'artworkSeen/2026-12__snowflake-v1': { ownerId: 'A', artworkKey: '2026-12/snowflake-v1', seenAt: 's' },
    'ideas/i': { month: '2027-02', body: '벚꽃', createdAt: 'c' }, 'monthlySnapshots/2026-12': { mediaKey: 'private' },
  };
  test.beforeEach(() => env.withSecurityRulesDisabled(async context => {
    const db = context.firestore() as unknown as Firestore;
    for (const [path, data] of Object.entries(DOCS)) await setDoc(doc(db, `users/A/${path}`), data);
  }));

  test('B, signed-out and anonymous users cannot get, list, create, update or delete anything of A', async () => {
    const strangers = [as('B'), env.unauthenticatedContext().firestore() as unknown as Firestore,
      env.authenticatedContext('A', { firebase: { sign_in_provider: 'anonymous' } } as never).firestore() as unknown as Firestore];
    for (const db of strangers) {
      for (const [path, data] of Object.entries(DOCS)) {
        const name = path.split('/')[0]!, ref = doc(db, `users/A/${path}`);
        await assertFails(getDoc(ref));
        await assertFails(getDocs(collection(db, `users/A/${name}`)));
        await assertFails(setDoc(doc(db, `users/A/${name}/intruder`), data));
        await assertFails(updateDoc(ref, { revision: 2 }));
        await assertFails(deleteDoc(ref));
      }
      await assertFails(pair(db, entry, index));
      for (const name of ['entries', 'entryIndex', 'reflections']) await assertFails(getDocs(collectionGroup(db, name)));
    }
    await assertFails(getDocs(collectionGroup(as('A'), 'entries')));
    await assertFails(setDoc(doc(as('B'), 'users/B/reflections/x'), { ...reflection, ownerId: 'B' })); // A's diary is not B's
  });

  test('closed paths stay closed even for the owner', async () => {
    const db = as('A');
    for (const path of ['users/A', 'users/A/monthlySnapshots/2026-12', 'other/doc']) {
      await assertFails(getDoc(doc(db, path)));
      await assertFails(setDoc(doc(db, path), { a: 1 }));
    }
    await assertFails(setDoc(doc(db, 'artworkCatalog/x'), { a: 1 }));
  });

  test('a diary needs its matching index, a real non-future date, valid text and no extra fields', async () => {
    const db = as('A');
    await assertSucceeds(pair(db, entry, index, 'valid'));
    await assertFails(setDoc(doc(db, 'users/A/entries/alone'), entry));
    await assertFails(setDoc(doc(db, 'users/A/entryIndex/alone'), index));
    await assertFails(pair(db, entry, { ...index, entryDate: day(3) }));
    await assertFails(pair(db, entry, { ...index, reflectionCount: 4 }));
    await assertFails(pair(db, entry, { ...index, body: '본문' }));
    for (const entryDate of ['2099-01-01', '2026-02-31', '2026-13-01', '20261102']) {
      await assertFails(pair(db, { ...entry, entryDate }, { ...index, entryDate }));
    }
    for (const bad of [{ body: '' }, { body: 'a'.repeat(12001) }, { body: 1 }, { ownerId: 'B' }, { reflections: [] }, { title: 1 }]) {
      await assertFails(pair(db, { ...entry, ...bad }, index));
    }
    await assertFails(pair(db, { ...entry, revision: 2 }, { ...index, revision: 2 }));
  });

  test('an edit cannot move the date, rewrite history or skip a revision; a delete needs both documents', async () => {
    const db = as('A'), stored = DOCS['entryIndex/e']!;
    const edit = (change: object) => pair(db, { ...entry, revision: 2, ...change }, { ...stored, revision: 2, ...change }, 'e');
    for (const bad of [{ entryDate: day(1) }, { createdAt: 'x' }, { revision: 3 }, { revision: 1 }]) await assertFails(edit(bad));
    await assertFails(updateDoc(doc(db, 'users/A/entries/e'), { body: '색인 없이', revision: 2 }));
    await assertFails(deleteDoc(doc(db, 'users/A/entries/e')));
    await assertFails(deleteDoc(doc(db, 'users/A/entryIndex/e')));
    await assertSucceeds(edit({ updatedAt: 'u2' }));
  });

  test('reflections need a diary and a matching count, and cannot be moved to another diary', async () => {
    const db = as('A');
    const add = (entryId: string, count: number) => writeBatch(db)
      .set(doc(db, 'users/A/reflections/new'), { ...reflection, entryId })
      .update(doc(db, 'users/A/entryIndex/e'), { reflectionCount: count }).commit();
    await assertFails(setDoc(doc(db, 'users/A/reflections/new'), reflection));
    await assertFails(add('e', 3));
    await assertFails(add('missing', 2));
    await assertFails(updateDoc(doc(db, 'users/A/reflections/r'), { entryId: 'other', revision: 2 }));
    await assertFails(updateDoc(doc(db, 'users/A/reflections/r'), { createdAt: 'x', revision: 2 }));
    await assertFails(deleteDoc(doc(db, 'users/A/reflections/r')));
    await assertSucceeds(add('e', 2));
  });

  test('preferences use reducedMotion (not the old reduceMotion) and cannot re-lock rediscovery', async () => {
    const db = as('A'), ref = doc(db, 'users/A/preferences/current');
    await assertFails(setDoc(ref, { ...prefs, rediscoverUnlockedAt: null, revision: 3 }));
    await assertFails(setDoc(ref, { ...prefs, rediscoverUnlockedAt: 'unlocked', boundaryHour: 5, revision: 3 }));
    const { reducedMotion: _removed, ...rest } = prefs;
    await assertFails(setDoc(ref, { ...rest, reduceMotion: true, rediscoverUnlockedAt: 'unlocked', revision: 3 }));
    await assertFails(deleteDoc(ref));
    await assertSucceeds(setDoc(ref, { ...prefs, rediscoverUnlockedAt: 'unlocked', reducedMotion: true, revision: 3 }));
  });
});
