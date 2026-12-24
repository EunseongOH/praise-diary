/**
 * Local emulator only (npm run test:firebase), fake users and fake diaries only.
 * The custom tokens are emulator tokens: this does NOT prove that real Toss sign-in works.
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { signInAnonymously, signInWithCustomToken, signOut } from 'firebase/auth';
import { collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc, writeBatch, type Firestore } from 'firebase/firestore';
import type { DiaryEntry } from '../../src/data/types';
import { CachedDiaryRepository } from '../../src/data/access/cachedRepository';
import { FirestoreDiaryRepository } from '../../src/data/access/firestoreRepository';
import { toEngine } from '../../src/graphics/snowflake/sourceAdapter';
import { buildSnap } from '../../src/graphics/snowflake/core/snowflakeGrowthReplay/snapshots';
import { PROJECT, adminDb, client, closeClients, code, device, host, port } from './support';

let env: RulesTestEnvironment;
test.beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: PROJECT,
    firestore: { host, port: Number(port), rules: fs.readFileSync('backend/firebase/firestore.rules', 'utf8') } });
});
test.beforeEach(() => env.clearFirestore());
test.afterEach(closeClients);
test.afterAll(() => env.cleanup());

/** Saved diaries, written the way the server writes them. Creating one through the API is tested in draft-api.spec.ts. */
async function seed(uid: string, ...entries: DiaryEntry[]) {
  const batch = adminDb.batch(), user = adminDb.collection('users').doc(uid);
  for (const { id, body, title, referencePrompt, entryDate, createdAt } of entries) {
    const meta = { ownerId: uid, entryDate, createdAt, updatedAt: createdAt, revision: 1 };
    batch.set(user.collection('entries').doc(id), { ...meta, body, ...(title ? { title } : {}), ...(referencePrompt ? { referencePrompt } : {}) });
    batch.set(user.collection('entryIndex').doc(id), { ...meta, reflectionCount: 0 });
  }
  await batch.commit();
}
/** A deletion as the server does it: the diary and its index leave together (the trash is tested in draft-api.spec.ts). */
async function remove(uid: string, id: string) {
  const user = adminDb.collection('users').doc(uid);
  await adminDb.batch().delete(user.collection('entries').doc(id)).delete(user.collection('entryIndex').doc(id)).commit();
}
/** An edit, written the way the server writes it. Editing through the API is tested in draft-api.spec.ts. */
async function edit(uid: string, id: string, body: string) {
  const batch = adminDb.batch(), user = adminDb.collection('users').doc(uid);
  for (const [name, change] of [['entries', { body }], ['entryIndex', {}]] as const) batch.update(user.collection(name).doc(id), { ...change, revision: 2 });
  await batch.commit();
}
const day = (n: number) => `2026-11-${String(n).padStart(2, '0')}`;
const draft = (id: string, n: number, body = '가상 칭찬을 남겼다.') => ({ id, entryDate: day(n), createdAt: `${day(n)}T12:00:00.000Z`, body });
const note = (id: string, entryId: string, body = '가상 마음') =>
  ({ id, entryId, body, reflectionDate: day(20), createdAt: `${day(20)}T12:00:00.000Z`, updatedAt: `${day(20)}T12:00:00.000Z` });

test.describe('adapter with emulator sign-in', () => {
  test('a saved and edited diary is complete on a new device', async () => {
    const a = await device('A');
    await seed('A', { ...draft('one', 2), title: '제목', referencePrompt: '질문' }, draft('two', 2), draft('other-month', 3));
    await edit('A', 'one', '고친 칭찬');
    const restored = await (await device('A')).repo.listMonth('2026-11');
    expect(restored.map(e => e.id)).toEqual(['other-month', 'two', 'one']);
    expect(restored.at(-1)).toMatchObject({ body: '고친 칭찬', entryDate: day(2), createdAt: `${day(2)}T12:00:00.000Z`, revision: 2 });
    expect(restored.at(-1)).toMatchObject({ title: '제목', referencePrompt: '질문' });
    expect(await a.repo.listMonth('2026-10')).toEqual([]);
  });

  test('new diaries and edits cannot skip the server: the adapter refuses both', async () => {
    const { repo } = await device('A');
    expect(await code(repo.createEntry())).toBe('unauthorized');
    expect(await repo.listMonth('2026-11')).toEqual([]);
    await seed('A', draft('one', 2));
    expect(await code(repo.updateEntry())).toBe('unauthorized');
    expect((await repo.getEntry('one'))!.revision).toBe(1);
  });

  test('archive pages never repeat or skip, including several diaries with the same time', async () => {
    const { repo } = await device('A');
    await seed('A', draft('a', 1), draft('b', 1), draft('c', 1), draft('d', 2), draft('e', 3));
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
    await seed('A', { ...draft('one', 2, '색인에없는본문'), title: '색인에없는제목' });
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
    await seed('A', draft('one', 2)); await seed('A', draft('two', 3));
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

  test('a client cannot delete a diary: only the server does, into the 7-day trash', async () => {
    const { repo } = await device('A');
    await seed('A', draft('kept', 2));
    expect(await code(repo.deleteEntry())).toBe('unauthorized');
    expect((await repo.listYearIndex(2026)).map(e => e.id)).toEqual(['kept']);
  });

  test('preferences and introduced artworks are per user; the unlock is permanent', async () => {
    const a = (await device('A')).repo, b = (await device('B')).repo;
    expect(await a.getPreferences()).toEqual({ boundaryHour: 0, reducedMotion: false, rediscoverUnlockedAt: null, postGoalCopyCounter: 0, revision: 1 });
    // Only the server changes the day boundary (it also closes months), so a client cannot, not even when creating.
    expect(await code(a.updatePreferences({ expectedRevision: 1, patch: { boundaryHour: 3 } }))).toBe('unauthorized');
    await a.updatePreferences({ expectedRevision: 1, patch: { reducedMotion: true, rediscoverUnlockedAt: 'unlocked' } });
    expect(await a.getPreferences()).toMatchObject({ boundaryHour: 0, reducedMotion: true, rediscoverUnlockedAt: 'unlocked', revision: 2 });
    expect(await code(a.updatePreferences({ expectedRevision: 2, patch: { boundaryHour: 3 } }))).toBe('unauthorized');
    expect(await code(a.updatePreferences({ expectedRevision: 2, patch: { rediscoverUnlockedAt: null } }))).toBe('invalid');
    expect(await code(a.updatePreferences({ expectedRevision: 1, patch: { reducedMotion: false } }))).toBe('conflict');
    const key = '2026-12/snowflake-v1';
    await a.markArtworkSeen(key); await a.markArtworkSeen(key);
    expect([await a.hasSeenArtwork(key), await b.hasSeenArtwork(key)]).toEqual([true, false]);
    expect((await b.getPreferences()).boundaryHour).toBe(0);
  });

  test('an artwork is chosen once per account: two devices end with the same one', async () => {
    const one = (await device('A')).repo, two = (await device('A')).repo, other = (await device('B')).repo;
    const flower = '2027-02/forget-me-not-v1', moon = '2027-02/moon-rabbit-v1';
    const [first, second] = await Promise.all([one.chooseArtwork('2027-02', flower), two.chooseArtwork('2027-02', moon)]);
    expect(first).toBe(second);
    expect(await one.chooseArtwork('2027-02', first === flower ? moon : flower)).toBe(first);
    expect(await two.listArtworkChoices()).toEqual({ '2027-02': first });
    expect(await other.listArtworkChoices()).toEqual({});
  });

  test('sign-out and account switch: the old repository stops, and late results are discarded', async () => {
    expect(() => { const c = client(); return new FirestoreDiaryRepository(c.db, c.auth); }).toThrow('로그인이 필요합니다.');
    const a = await device('A');
    await seed('A', draft('private-A', 2));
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
    await seed('A', draft('one', 2));
    expect(await code(a.repo.saveReflection(note('n', 'one')))).toBe('unavailable');
    expect(await (await device('A')).repo.listReflections('one')).toEqual([]);
  });

  test('an anonymous Firebase account cannot use its own path', async () => {
    const c = client();
    await signInAnonymously(c.auth);
    const repo = new FirestoreDiaryRepository(c.db, c.auth);
    expect(await code(repo.listMonth('2026-11'))).toBe('unauthorized');
    expect(await code(repo.updatePreferences({ expectedRevision: 1, patch: { boundaryHour: 1 } }))).toBe('unauthorized');
  });

  test('stored diaries drive the real artwork: add, same day, edit, delete, reflection', async () => {
    test.setTimeout(120_000);
    const repo = new CachedDiaryRepository((await device('A')).repo);
    const art = async () => {
      const input = toEngine(await repo.listMonth('2026-11')), dates = [...new Set(input.map(e => e.entryDate))].sort();
      const s = buildSnap(input, dates.length, dates.at(-1)!, { still: true, seed: 'v1' });
      return { days: s.U, glyphs: s.is.rs.st.active.map(g => `${g.entryId}:${g.glyph}`), key: s.sig };
    };
    await seed('A', { ...draft('one', 1, '연두구름'), title: '쀍', referencePrompt: '뷁' });
    await seed('A', draft('two', 2, '분홍종이'));
    const before = await art();
    expect(before.days).toBe(2);
    await seed('A', { ...draft('same', 2, '파란우산'), createdAt: `${day(2)}T13:00:00.000Z` });
    repo.invalidateMonth('2026-11'); // the app does this after the server confirms a new diary
    const sameDay = await art();
    expect(sameDay.days).toBe(2);
    expect(sameDay.glyphs.some(g => g.startsWith('same:'))).toBe(true);
    await repo.saveReflection(note('n', 'two', '뛟'));
    expect((await art()).key).toBe(sameDay.key); // a reflection never redraws the artwork
    await edit('A', 'two', '노란단추');
    repo.invalidateMonth('2026-11');
    const edited = (await art()).glyphs.filter(g => g.startsWith('two:'));
    expect(edited.length).toBeGreaterThan(0);
    expect(edited.every(g => '노란단추'.includes(g.slice(4)))).toBe(true);
    await remove('A', 'same');
    repo.invalidateMonth('2026-11');
    expect((await art()).glyphs.some(g => g.startsWith('same:'))).toBe(false);
    await remove('A', 'two');
    repo.invalidateMonth('2026-11');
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
    'artworkChoices/2027-02': { ownerId: 'A', month: '2027-02', artworkKey: '2027-02/moon-rabbit-v1', chosenAt: 'c' },
    'ideas/i': { month: '2027-02', body: '벚꽃', createdAt: 'c' }, 'monthlySnapshots/2026-12': { mediaKey: 'private' },
    'trash/t': { ...meta, body: '휴지통의 가상 본문', deletedAt: 'd', purgeAt: 'p' },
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

  test('a chosen artwork cannot be changed or removed by its owner, and only a well-formed choice is accepted', async () => {
    const db = as('A'), ref = (month: string) => doc(db, `users/A/artworkChoices/${month}`);
    const choice = (month: string, artworkKey = `${month}/moon-rabbit-v1`) => ({ ownerId: 'A', month, artworkKey, chosenAt: 'c' });
    await assertSucceeds(getDoc(ref('2027-02')));
    await assertFails(setDoc(ref('2027-02'), choice('2027-02', '2027-02/forget-me-not-v1')));
    await assertFails(updateDoc(ref('2027-02'), { artworkKey: '2027-02/forget-me-not-v1' }));
    await assertFails(deleteDoc(ref('2027-02')));
    for (const bad of [choice('2027-04'), choice('2027-03', '2027-02/moon-rabbit-v1'), choice('2027-03', '2027-03/../x'), { ...choice('2027-03'), ownerId: 'B' },
      { ...choice('2027-03'), extra: 1 }, { ownerId: 'A', month: '2027-03', artworkKey: '2027-03/x-v1' }]) await assertFails(setDoc(ref('2027-03'), bad));
    await assertFails(setDoc(ref('2027-13'), choice('2027-13')));
    await assertSucceeds(setDoc(ref('2027-03'), choice('2027-03')));
  });

  test('closed paths stay closed even for the owner', async () => {
    const db = as('A');
    // The trash is shown only through the server. ideas and artworkCatalog have no user yet, so they stay closed.
    for (const path of ['users/A', 'users/A/monthlySnapshots/2026-12', 'users/A/trash/t', 'users/A/ideas/i', 'artworkCatalog/x', 'other/doc']) {
      await assertFails(getDoc(doc(db, path)));
      await assertFails(setDoc(doc(db, path), { a: 1 }));
      await assertFails(deleteDoc(doc(db, path)));
    }
    for (const name of ['trash', 'ideas']) await assertFails(getDocs(collection(db, `users/A/${name}`)));
    await assertFails(getDocs(collection(db, 'artworkCatalog')));
  });

  test('only the server can create a diary: not even a valid one, dated today or six months ago', async () => {
    const db = as('A'), today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
    for (const entryDate of [today, day(2), '2026-06-01']) await assertFails(pair(db, { ...entry, entryDate }, { ...index, entryDate }));
  });

  test('drafts, sessions, receipts and account epochs are closed to every client, including the owner', async () => {
    const paths = ['users/A/drafts/new-current', 'users/A/drafts/edit-e', 'users/A/writingSessions/d', 'users/A/operations/m', 'userLifecycle/A'];
    await env.withSecurityRulesDisabled(async context => {
      for (const path of paths) await setDoc(doc(context.firestore() as unknown as Firestore, path), { body: '가상 초안' });
    });
    for (const db of [as('A'), as('B'), env.unauthenticatedContext().firestore() as unknown as Firestore]) {
      for (const path of paths) {
        await assertFails(getDoc(doc(db, path)));
        await assertFails(getDocs(collection(db, path.slice(0, path.lastIndexOf('/')))));
        await assertFails(setDoc(doc(db, path), { body: '덮어쓰기' }));
        await assertFails(deleteDoc(doc(db, path)));
      }
      await assertFails(getDocs(collectionGroup(db, 'drafts')));
    }
  });

  test('FREEZE: a client cannot edit or delete a diary, its artwork fields or its index', async () => {
    const db = as('A'), stored = DOCS['entryIndex/e']!;
    // Even an edit that keeps both documents consistent: it would also change a closed month's artwork.
    for (const change of [{ updatedAt: 'u2' }, { entryDate: day(1) }, { createdAt: 'x' }, {}]) {
      await assertFails(pair(db, { ...entry, body: '직접 고친 본문', revision: 2, ...change }, { ...stored, revision: 2, ...change }, 'e'));
    }
    for (const change of [{ body: '본문' }, { title: '제목' }, { artworkExcluded: true }, { artworkBody: '본문' }, { ownerId: 'B' }, { revision: 2 }]) {
      await assertFails(updateDoc(doc(db, 'users/A/entries/e'), change));
      // With a valid count change. Otherwise the count rule alone would refuse it.
      await assertFails(updateDoc(doc(db, 'users/A/entryIndex/e'), { ...change, reflectionCount: 2 }));
    }
    for (const reflectionCount of [3, -1, '2', 1.5]) await assertFails(updateDoc(doc(db, 'users/A/entryIndex/e'), { reflectionCount }));
    await assertFails(deleteDoc(doc(db, 'users/A/entries/e')));
    await assertFails(deleteDoc(doc(db, 'users/A/entryIndex/e')));
    // Not even both together: deleting goes through the server's trash.
    await assertFails(writeBatch(db).delete(doc(db, 'users/A/entries/e')).delete(doc(db, 'users/A/entryIndex/e')).commit());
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
    // While its diary is in the trash (no index), a reflection can be neither added nor deleted by the client.
    await env.withSecurityRulesDisabled(async context => {
      const admin = context.firestore() as unknown as Firestore;
      await writeBatch(admin).delete(doc(admin, 'users/A/entries/e')).delete(doc(admin, 'users/A/entryIndex/e')).commit();
    });
    await assertFails(deleteDoc(doc(db, 'users/A/reflections/r')));
    await assertFails(add('e', 3));
  });

  test('preferences use reducedMotion (not the old reduceMotion) and cannot re-lock rediscovery', async () => {
    const db = as('A'), ref = doc(db, 'users/A/preferences/current');
    await assertFails(setDoc(ref, { ...prefs, rediscoverUnlockedAt: null, revision: 3 }));
    for (const boundaryHour of [5, 3]) await assertFails(setDoc(ref, { ...prefs, rediscoverUnlockedAt: 'unlocked', boundaryHour, revision: 3 }));
    const { reducedMotion: _removed, ...rest } = prefs;
    await assertFails(setDoc(ref, { ...rest, reduceMotion: true, rediscoverUnlockedAt: 'unlocked', revision: 3 }));
    await assertFails(deleteDoc(ref));
    await assertSucceeds(setDoc(ref, { ...prefs, rediscoverUnlockedAt: 'unlocked', reducedMotion: true, revision: 3 }));
    // Creating the settings directly cannot set the day boundary either: only the server changes it.
    const fresh = doc(as('C'), 'users/C/preferences/current');
    await assertFails(setDoc(fresh, { ...prefs, ownerId: 'C', boundaryHour: 3 }));
    await assertSucceeds(setDoc(fresh, { ...prefs, ownerId: 'C' }));
  });
});
