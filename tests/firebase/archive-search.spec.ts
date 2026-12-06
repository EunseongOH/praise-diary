/**
 * Archive search (POST /archive/search) on the local emulators: real gateway -> real ID token check -> the server scan.
 * Fake users and fake diaries only. Read counts are the server's own (onSearchStats): what the emulator was asked for,
 * not a bill. SRCH numbers are those of docs/spec/50 section 7.
 */
import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { connectBackend } from '../../src/data/connectBackend';
import { createDraftGateway } from '../../src/data/access/draftGateway';
import { makeDraftApi } from '../../backend/drafts/draft-api.mjs';
import { searchEntries } from '../../src/data/archive.mjs';
import type { ArchiveSearchRequest } from '../../src/data/access/contract';
import { ORIGIN, PROJECT, adminAuth, adminDb, clock, closeClients, code, device, host, kst, port } from './support';

const EPOCHS = { ownerEpoch: 1, contentEpoch: 1 };
type Stats = { entryReads: number; noteReads: number; queries: number; items: number; done: boolean; ms: number };
let stats: Stats[] = [];
const searchApi = (more: Partial<Parameters<typeof makeDraftApi>[0]> = {}) => makeDraftApi({
  db: adminDb, verifyIdToken: (token: string) => adminAuth.verifyIdToken(token), deleteAuthUser: (uid: string) => adminAuth.deleteUser(uid),
  allowedOrigins: [ORIGIN], now: () => clock.now, requestsPerMinute: Infinity, onSearchStats: (s: Stats) => stats.push(s), ...more,
});
const api = searchApi();
test.beforeEach(async () => {
  const reset = await fetch(`http://${host}:${port}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  expect(reset.ok).toBe(true);
  clock.now = kst('2026-12-10T12:00:00');
  stats = [];
  for (const uid of ['A', 'B']) await adminDb.collection('userLifecycle').doc(uid).set({ ...EPOCHS, status: 'active', joinedAt: new Date(kst('2026-12-01T10:00:00')) });
});
test.afterEach(closeClients);

type Diary = { id: string; entryDate: string; createdAt: string; body: string; title?: string };
type Note = { id: string; entryId: string; body: string; createdAt: string };
/** Stored the way the server stores them, many at a time. */
async function seed(diaries: Diary[], notes: Note[] = [], uid = 'A') {
  const user = adminDb.collection('users').doc(uid), counts = new Map<string, number>();
  notes.forEach(n => counts.set(n.entryId, (counts.get(n.entryId) ?? 0) + 1));
  const writes: [FirebaseFirestore.DocumentReference, object][] = [];
  for (const d of diaries) {
    const meta = { ownerId: uid, entryDate: d.entryDate, createdAt: d.createdAt, updatedAt: d.createdAt, revision: 1 };
    writes.push([user.collection('entries').doc(d.id), { ...meta, body: d.body, ...(d.title ? { title: d.title } : {}) }]);
    writes.push([user.collection('entryIndex').doc(d.id), { ...meta, reflectionCount: counts.get(d.id) ?? 0 }]);
  }
  for (const n of notes) writes.push([user.collection('reflections').doc(n.id), { ownerId: uid, entryId: n.entryId, body: n.body,
    reflectionDate: n.createdAt.slice(0, 10), createdAt: n.createdAt, updatedAt: n.createdAt, revision: 1 }]);
  for (let i = 0; i < writes.length; i += 400) {
    const batch = adminDb.batch();
    writes.slice(i, i + 400).forEach(([ref, data]) => batch.set(ref, data));
    await batch.commit();
  }
}
/** n diaries over five years, newest first by index; `body(i)` decides what each says. Some share a date and a time. */
const diaries = (n: number, body: (i: number) => string = i => `가상 기록 ${i}`): Diary[] => Array.from({ length: n }, (_, i) => {
  const day = new Date(Date.UTC(2026, 11, 31) - Math.floor(i / 3) * 86_400_000).toISOString().slice(0, 10);
  return { id: `e${String(i).padStart(5, '0')}`, entryDate: day, createdAt: `${day}T0${i % 2}:00:00.000Z`, body: body(i) };
});
const ask = (q: string, more: Partial<ArchiveSearchRequest> = {}) => ({ query: q, withReflection: false, cursor: null, limit: 30, ...EPOCHS, ...more });
/** Every page, the way the app asks: again from the cursor until it is null. */
async function all(gateway: Awaited<ReturnType<typeof device>>['gateway'], request: ReturnType<typeof ask>) {
  const ids: string[] = [];
  let cursor: string | null = null, calls = 0;
  do {
    const page = await gateway.searchArchive({ ...request, cursor });
    ids.push(...page.items.map(item => item.entry.id));
    cursor = page.nextCursor; calls++;
  } while (cursor);
  return { ids, calls };
}
const expected = (list: Diary[], notes: Note[], query: string, withReflection = false, scopeMonth?: string) =>
  searchEntries(list.map(d => ({ ...d })), notes.map(n => ({ ...n, reflectionDate: n.createdAt.slice(0, 10), updatedAt: n.createdAt })),
    { query, withReflection, scopeMonth }).map(item => item.entry.id);

test('SRCH-05/06: 0, 1, 29, 30, 31, 60 and 61 results page by 30 without a gap or a repeat, and the last page has no cursor', async () => {
  // Every third diary matches, so most pages end in the middle of a chunk of 30.
  const list = diaries(183, i => i % 3 === 0 ? `맞는 가상 칭찬 ${i}` : `다른 가상 기록 ${i}`);
  await seed(list);
  const { gateway } = await device('A', undefined, { handler: api });
  for (const n of [0, 1, 29, 30, 31, 60, 61]) {
    const want = list.filter((_, i) => i % 3 === 0).slice(0, n).map(d => d.id);
    // The n newest matches are the only ones that say "끝" at the end.
    const scoped = list.map((d, i) => i % 3 === 0 && want.includes(d.id) ? { ...d, body: d.body + ' 끝' } : d);
    await seed(scoped);
    const { ids, calls } = await all(gateway, ask('끝'));
    expect(ids, `${n} results`).toEqual(want);
    // 30 and 60: the last full page cannot know it was the last, so one more call ends with nothing new.
    expect(calls).toBe(Math.floor(n / 30) + 1);
    await seed(list); // back to no "끝"
  }
  // A page that is full on its 30th result, with no further result in the rest of its chunk, still says "maybe more":
  // the next call checks the rest and ends with nothing new.
  const page = await gateway.searchArchive(ask('맞는'));
  expect(page.items.map(item => item.entry.id)).toEqual(list.filter((_, i) => i % 3 === 0).slice(0, 30).map(d => d.id));
  expect(page.nextCursor).not.toBeNull();
});

test('SRCH-06: a page full in the middle of a chunk continues with the very next diary, for every pattern of matches', async () => {
  const list = diaries(250, i => (i * 7) % 11 < 4 ? `패턴 맞음 ${i}` : `패턴 아님 ${i}`);
  await seed(list);
  const { gateway } = await device('A', undefined, { handler: api });
  const { ids } = await all(gateway, ask('맞음'));
  expect(ids).toEqual(expected(list, [], '맞음'));
  expect(new Set(ids).size).toBe(ids.length);
});

test('SRCH-07: title, text and reflections; one result per diary; the newest matching reflection; the filter is an AND', async () => {
  const list: Diary[] = [
    { id: 'all3', entryDate: '2026-12-09', createdAt: '2026-12-09T01:00:00.000Z', title: '산책 제목', body: '산책 본문' },
    { id: 'body', entryDate: '2026-12-08', createdAt: '2026-12-08T01:00:00.000Z', title: '다른 제목', body: '오늘 산책을 했다' },
    { id: 'note', entryDate: '2026-12-07', createdAt: '2026-12-07T01:00:00.000Z', body: '본문에는 없음' },
    { id: 'plain', entryDate: '2026-12-06', createdAt: '2026-12-06T01:00:00.000Z', body: '마음만 있는 기록' },
    { id: 'none', entryDate: '2026-12-05', createdAt: '2026-12-05T01:00:00.000Z', body: '아무것도 아님' },
  ];
  const notes: Note[] = [
    { id: 'n1', entryId: 'all3', body: '산책 마음', createdAt: '2026-12-10T01:00:00.000Z' },
    { id: 'n2', entryId: 'note', body: '처음 덧붙인 산책 마음', createdAt: '2026-12-10T01:00:00.000Z' },
    { id: 'n3', entryId: 'note', body: '나중에 덧붙인 산책 이야기', createdAt: '2026-12-11T01:00:00.000Z' },
    { id: 'n4', entryId: 'plain', body: '관계없는 마음', createdAt: '2026-12-10T01:00:00.000Z' },
  ];
  await seed(list, notes);
  const { gateway } = await device('A', undefined, { handler: api });
  const found = (await gateway.searchArchive(ask('산책'))).items;
  expect(found.map(item => [item.entry.id, item.match?.field, item.reflectionCount])).toEqual([['all3', 'title', 1], ['body', 'body', 0], ['note', 'reflection', 2]]);
  expect(found[2]!.match).toEqual({ field: 'reflection', snippet: '나중에 덧붙인 산책 이야기' });
  // The filter alone: every diary with a reflection, nothing to point at.
  expect((await gateway.searchArchive(ask('', { withReflection: true }))).items.map(item => [item.entry.id, item.match])).toEqual([['all3', null], ['note', null], ['plain', null]]);
  // Both: a match AND a reflection. Off means every diary, not "only those without".
  expect((await gateway.searchArchive(ask('산책', { withReflection: true }))).items.map(item => item.entry.id)).toEqual(['all3', 'note']);
  expect((await gateway.searchArchive(ask('기록'))).items.map(item => item.entry.id)).toEqual(['plain']);
  // The demo finds the same.
  expect(expected(list, notes, '산책')).toEqual(['all3', 'body', 'note']);
});

test('SRCH-08: NFC, case, spaces, emoji and the 200-letter limit; a reflection snippet never cuts an emoji', async () => {
  const nfd = '한글'.normalize('NFD');
  const list: Diary[] = [
    { id: 'nfd', entryDate: '2026-12-09', createdAt: '2026-12-09T01:00:00.000Z', body: `분해된 ${nfd} 글자` },
    { id: 'case', entryDate: '2026-12-08', createdAt: '2026-12-08T01:00:00.000Z', body: 'Hello   World\n두 줄' },
    { id: 'emoji', entryDate: '2026-12-07', createdAt: '2026-12-07T01:00:00.000Z', body: '오늘 🍀👨‍👩‍👧 행운' },
    { id: 'long', entryDate: '2026-12-06', createdAt: '2026-12-06T01:00:00.000Z', body: '가' },
  ];
  const notes: Note[] = [{ id: 'n1', entryId: 'long', body: '😀'.repeat(40) + ' 찾는말 ' + '😀'.repeat(40), createdAt: '2026-12-10T01:00:00.000Z' }];
  await seed(list, notes);
  const { gateway } = await device('A', undefined, { handler: api });
  const ids = async (q: string) => (await gateway.searchArchive(ask(q))).items.map(item => item.entry.id);
  expect(await ids('한글')).toEqual(['nfd']);
  expect(await ids('hello world 두')).toEqual(['case']);
  expect(await ids('  HELLO  ')).toEqual(['case']);
  expect(await ids('🍀👨‍👩‍👧')).toEqual(['emoji']);
  expect(await ids('.*')).toEqual([]); // literal, never a pattern
  const snippet = (await gateway.searchArchive(ask('찾는말'))).items[0]!.match;
  expect(snippet?.field).toBe('reflection');
  const text = (snippet as { snippet: string }).snippet;
  expect(text).toContain('찾는말');
  expect(text.replace(/^…|…$/g, '')).toMatch(/^(😀)* 찾는말 (😀)*$/u);
  expect(text.isWellFormed()).toBe(true);
  expect(await code(gateway.searchArchive(ask('가'.repeat(200))))).toBe('resolved');
  expect(await code(gateway.searchArchive(ask('가'.repeat(201))))).toBe('invalid');
  expect(await code(gateway.searchArchive(ask('   ')))).toBe('invalid'); // nothing to search and no filter
  expect(await code(gateway.searchArchive({ ...ask('가'), limit: 31 }))).toBe('invalid');
  expect(await code(gateway.searchArchive({ ...ask('가'), scopeMonth: '2026-13' }))).toBe('invalid');
});

test('SRCH-04: a month search stays in its month; trash, drafts and another month are never found', async () => {
  await seed([
    { id: 'dec', entryDate: '2026-12-31', createdAt: '2026-12-31T01:00:00.000Z', body: '눈 오는 날' },
    { id: 'nov', entryDate: '2026-11-30', createdAt: '2026-11-30T01:00:00.000Z', body: '눈 오는 날' },
  ]);
  const user = adminDb.collection('users').doc('A');
  await user.collection('trash').doc('gone').set({ ownerId: 'A', entryDate: '2026-12-20', createdAt: '2026-12-20T01:00:00.000Z', body: '눈 오는 날', revision: 2 });
  await user.collection('reflections').doc('orphan').set({ ownerId: 'A', entryId: 'gone', body: '눈', createdAt: '2026-12-21T01:00:00.000Z' });
  await user.collection('drafts').doc('new-current').set({ ownerId: 'A', body: '눈 오는 날 초안' });
  const { gateway } = await device('A', undefined, { handler: api });
  expect((await gateway.searchArchive(ask('눈'))).items.map(item => item.entry.id)).toEqual(['dec', 'nov']);
  expect((await gateway.searchArchive(ask('눈', { scopeMonth: '2026-12' }))).items.map(item => item.entry.id)).toEqual(['dec']);
  expect((await gateway.searchArchive(ask('눈', { scopeMonth: '2026-11' }))).items.map(item => item.entry.id)).toEqual(['nov']);
});

test('SRCH-11: only the signed-in user\'s diaries; a cursor of another user, query or epoch is refused; old tokens fail', async () => {
  await seed(diaries(40, i => `A의 가상 칭찬 ${i}`));
  await seed(diaries(5, i => `B의 가상 칭찬 ${i}`), [], 'B');
  const a = await device('A', undefined, { handler: api }), b = await device('B', undefined, { handler: api });
  expect((await b.gateway.searchArchive(ask('가상'))).items.map(item => item.entry.ownerId)).toEqual(Array(5).fill('B'));
  expect((await b.gateway.searchArchive(ask('A의'))).items).toEqual([]);
  const { nextCursor } = await a.gateway.searchArchive(ask('가상'));
  expect(nextCursor).not.toBeNull();
  expect(Buffer.from(nextCursor!, 'base64url').toString()).not.toContain('가상'); // a hash, never the query
  expect(await code(b.gateway.searchArchive(ask('가상', { cursor: nextCursor })))).toBe('search_expired');
  expect(await code(a.gateway.searchArchive(ask('다른 말', { cursor: nextCursor })))).toBe('search_expired');
  expect(await code(a.gateway.searchArchive(ask('가상', { cursor: nextCursor, withReflection: true })))).toBe('search_expired');
  expect(await code(a.gateway.searchArchive(ask('가상', { cursor: 'not-a-cursor' })))).toBe('search_expired');
  const forged = JSON.parse(Buffer.from(nextCursor!, 'base64url').toString());
  expect(await code(a.gateway.searchArchive(ask('가상', { cursor: Buffer.from(JSON.stringify({ ...forged, extra: 1 })).toString('base64url') })))).toBe('search_expired');
  clock.now += 31 * 60_000;
  expect(await code(a.gateway.searchArchive(ask('가상', { cursor: nextCursor })))).toBe('search_expired');
  // "Delete all" on another device: an old screen's epochs are refused.
  await adminDb.collection('userLifecycle').doc('A').update({ contentEpoch: 2 });
  expect(await code(a.gateway.searchArchive(ask('가상')))).toBe('epoch_changed');
  // A closed account, and the next generation before it chose to start again.
  await adminDb.collection('userLifecycle').doc('A').update({ status: 'withdrawn' });
  expect(await code(a.gateway.searchArchive(ask('가상', { contentEpoch: 2 })))).toBe('epoch_changed');
  const next = await device('A_g1', undefined, { handler: api });
  expect(await code(next.gateway.searchArchive(ask('가상')))).toBe('withdrawn');
  // No token, a wrong origin, GET with the query in the URL: refused before anything is read.
  const raw = (init: RequestInit & { origin?: string; url?: string }) => api(new Request(init.url ?? 'https://api.example.test/archive/search', {
    method: init.method ?? 'POST', body: init.body, headers: { Origin: init.origin ?? ORIGIN, 'Content-Type': 'application/vnd.dajeongrok+json', ...(init.headers as object) } }));
  expect((await raw({ body: JSON.stringify(ask('가상')) })).status).toBe(401);
  expect((await raw({ body: JSON.stringify(ask('가상')), origin: 'https://evil.example' })).status).toBe(403);
  const token = await a.auth.currentUser!.getIdToken();
  expect((await raw({ method: 'GET', url: 'https://api.example.test/archive/search?query=가상', headers: { Authorization: `Bearer ${token}` } })).status).toBe(404);
  expect(stats.every(s => Object.values(s).every(v => typeof v === 'number' || typeof v === 'boolean'))).toBe(true);
});

test('SRCH-12: one call reads at most its budget and says where to go on; a user\'s budget per minute ends in search_limit, never "nothing"', async () => {
  // 3,000 diaries, the only match is the oldest one.
  const list = diaries(3000, i => i === 2999 ? '가장 오래된 단 하나' : `평범한 가상 기록 ${i}`);
  await seed(list);
  const { gateway } = await device('A', undefined, { handler: api });
  const first = await gateway.searchArchive(ask('단 하나'));
  expect(first.items).toEqual([]);
  expect(first.nextCursor).not.toBeNull(); // not "nothing": the rest was not checked yet
  expect(stats[0]!.entryReads + stats[0]!.noteReads).toBeLessThanOrEqual(3_000); // never more in one call
  const { ids } = await all(gateway, ask('단 하나'));
  expect(ids).toEqual([list[2999]!.id]);
  // Time: a slow call stops after its deadline (8 s) and continues from its cursor.
  let t = clock.now;
  const slow = searchApi({ now: () => (t += 2_000) });
  const late = await device('A', undefined, { handler: slow });
  const step = await late.gateway.searchArchive(ask('단 하나'));
  expect(step.items).toEqual([]);
  expect(stats.at(-1)!.entryReads).toBeLessThan(500); // stopped by time, long before its read budget
  expect(step.nextCursor).not.toBeNull();
  // The user's budget: 6,000 reads a minute here. Each call first reserves 3,000 and gives back what it did not read:
  // two calls of about 2,240 each, then a clear refusal.
  const tight = searchApi({ searchReadsPerMinute: 6_000 });
  const limited = await device('A', undefined, { handler: tight });
  await limited.gateway.searchArchive(ask('단 하나'));
  await limited.gateway.searchArchive(ask('단 하나'));
  const error = await limited.gateway.searchArchive(ask('단 하나')).catch(e => e);
  expect(error.code).toBe('search_limit');
  clock.now += 60_000;
  expect(await code(limited.gateway.searchArchive(ask('단 하나')))).toBe('resolved');
});

test('SRCH-12: the app asks again from each cursor until its page is full or every diary was checked, and stops for a newer search', async () => {
  const list = diaries(2500, i => i === 2499 || i === 1200 ? '드문 가상 문장' : `평범한 가상 기록 ${i}`);
  await seed(list);
  // The real app code (fetch, headers, JSON) to the same handler, with the WebView's Origin. Node's fetch does not take
  // every browser option the app sends, so only this address is answered here; Firebase's own calls are untouched.
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request, init: RequestInit = {}) => String(url).startsWith('https://search.example.test')
    ? api(new Request(String(url), { method: init.method, body: init.body, headers: { ...(init.headers as Record<string, string>), Origin: ORIGIN } }))
    : realFetch(url, init)) as typeof fetch;
  try {
    const { auth, db } = await device('A', undefined, { handler: api });
    const backend = await connectBackend({ auth, db, apiBaseUrl: 'https://search.example.test', onAccountChanged: () => {} });
    stats = [];
    const page = await backend.searchArchive({ query: '드문', withReflection: false, cursor: null, limit: 30 });
    expect(page.items.map(item => item.entry.id)).toEqual([list[1200]!.id, list[2499]!.id]);
    expect(page.nextCursor).toBeNull(); // every diary checked: only now is this all of them
    expect(stats.length).toBeGreaterThanOrEqual(2); // 2,500 diaries need two calls of about 2,000 reads at most
    expect(stats.at(-1)!.done).toBe(true);
    stats = [];
    let asked = 0;
    await expect(backend.searchArchive({ query: '없는', withReflection: false, cursor: null, limit: 30 }, () => asked++ < 1)).rejects.toThrow('search_replaced');
    expect(stats).toHaveLength(1); // a replaced search asks no further
  } finally { globalThis.fetch = realFetch; }
});

test('SRCH-13: the query is never in a URL, a log line or the stats', async () => {
  await seed(diaries(3, () => '비밀 가상 문장'), [{ id: 'n', entryId: 'e00000', body: '비밀 가상 마음', createdAt: '2026-12-10T01:00:00.000Z' }]);
  const lines: string[] = [], urls: string[] = [];
  const keep = { log: console.log, warn: console.warn, error: console.error, info: console.info };
  for (const name of Object.keys(keep) as (keyof typeof keep)[]) console[name] = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
  try {
    const { gateway } = await device('A', undefined, { handler: request => { urls.push(request.url); return api(request); } });
    await gateway.searchArchive(ask('비밀 가상'));
    await code(gateway.searchArchive(ask('비밀 가상', { cursor: 'broken' })));
  } finally { Object.assign(console, keep); }
  expect(urls.every(url => !decodeURIComponent(url).includes('비밀') && !url.includes('?'))).toBe(true);
  expect(lines.join('\n')).not.toContain('비밀');
  expect(JSON.stringify(stats)).not.toContain('비밀');
});

const readsOf = (list: Stats[]) => list.reduce((s, x) => s + x.entryReads + x.noteReads, 0);

test('SRCH-16: simultaneous searches never read more than the user\'s budget a minute', async () => {
  await seed(diaries(3000, i => `평범한 가상 기록 ${i}`));
  const { gateway } = await device('A', undefined, { handler: searchApi({ searchReadsPerMinute: 6_000 }) });
  // Six at once, as fast typing on a slow line could send them. Each one alone would read about 2,000.
  const results = await Promise.all(Array.from({ length: 6 }, () => code(gateway.searchArchive(ask('없는말')))));
  expect(readsOf(stats)).toBeLessThanOrEqual(6_000);
  expect(results.filter(r => r === 'search_limit').length).toBeGreaterThan(0);
  expect(results.every(r => r === 'resolved' || r === 'search_limit')).toBe(true);
  // What a call did not read goes back: after the burst ends, a search in the same minute still runs.
  const fresh = await device('A', undefined, { handler: searchApi({ searchReadsPerMinute: 6_000, searchParallel: 1 }) });
  expect(await code(fresh.gateway.searchArchive(ask('없는말')))).toBe('resolved');
  expect(await code(fresh.gateway.searchArchive(ask('없는말')))).toBe('resolved');
  // One server instance runs a few searches at once (memory); the others are told to try again, not given nothing.
  clock.now += 60_000;
  const both = await Promise.all([0, 1].map(() => code(fresh.gateway.searchArchive(ask('없는말')))));
  expect(both.sort()).toEqual(['resolved', 'search_limit']);
});

test('SRCH-17: many reflections are read in pages, one call never reads more than its limit, and the results stay exact', async () => {
  // The limit is 3,000 (SRCH-12). 600 here keeps the same cases small: the emulator answers each page slowly.
  const capped = searchApi({ searchCallReads: 600 });
  const list = diaries(90, i => `가상 기록 ${i}`);
  const note = (entryId: string, k: number, body = `평범한 마음 ${k}`): Note =>
    ({ id: `${entryId}n${String(k).padStart(4, '0')}`, entryId, body, createdAt: `2026-12-${String(10 + (k % 20)).padStart(2, '0')}T01:00:00.000Z` });
  const notes: Note[] = [
    // 120 on one diary (three pages); two match, and the newer one is the snippet (k 109 is on the 19th, k 5 on the 15th).
    ...Array.from({ length: 120 }, (_, k) => note('e00001', k, k === 5 ? '예전 깊은말 하나' : k === 109 ? '나중 깊은말 둘' : undefined)),
    // 30 diaries in a row with 25 each: more than one call may read, so the first call to reach them finishes none.
    ...list.slice(30, 60).flatMap(d => Array.from({ length: 25 }, (_, k) => note(d.id, k, d.id === 'e00045' && k === 17 ? '여기도 깊은말' : undefined))),
    note('e00080', 0, '마지막 깊은말'),
  ];
  await seed(list, notes);
  const { gateway } = await device('A', undefined, { handler: capped });
  const within = () => stats.every(s => s.entryReads + s.noteReads <= 600);
  const { ids, calls } = await all(gateway, ask('깊은말'));
  expect(ids).toEqual(expected(list, notes, '깊은말'));
  expect(ids).toEqual(['e00001', 'e00045', 'e00080']);
  expect(within(), JSON.stringify(stats)).toBe(true);
  expect(calls).toBeGreaterThan(2);
  expect(stats.some(s => s.entryReads + s.noteReads > 0 && s.items === 0 && !s.done)).toBe(true); // a call that finished none
  const first = (await gateway.searchArchive(ask('깊은말'))).items[0]!;
  expect([first.reflectionCount, first.match]).toEqual([120, { field: 'reflection', snippet: '나중 깊은말 둘' }]);
  // The filter alone counts every reflection, however many pages they take.
  const { ids: withNotes } = await all(gateway, ask('', { withReflection: true }));
  expect(withNotes).toEqual(expected(list, notes, '', true));
  expect(within()).toBe(true);
  // One diary with more reflections than a call may read (only possible by writing to Firestore directly): a clear
  // refusal, never a page that looks complete.
  await seed([], Array.from({ length: 600 }, (_, k) => note('e00000', k)));
  stats = [];
  expect(await code(all(gateway, ask('깊은말')))).toBe('search_limit');
  expect(within()).toBe(true);
});

test('SRCH-18: a cursor is not a secret: a hand-made one only moves within the user\'s own diaries, and its limits hold', async () => {
  await seed(diaries(40, i => `A의 가상 칭찬 ${i}`));
  await seed(diaries(40, i => `B의 가상 칭찬 ${i}`), [], 'B');
  const { gateway } = await device('A', undefined, { handler: api });
  const { nextCursor } = await gateway.searchArchive(ask('가상'));
  const real = JSON.parse(Buffer.from(nextCursor!, 'base64url').toString());
  const make = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  // Everything bound into it is known to the app, so it can be made by hand: it still reads only users/A.
  const bound = createHash('sha256').update(JSON.stringify(['A', '가상', false, null, 1, 1])).digest('base64url');
  const made = await gateway.searchArchive(ask('가상', { cursor: make({ d: '2026-12-31', c: '2026-12-31T01:00:00.000Z', i: 'e00002', f: bound, x: real.x }) }));
  expect(made.items.length).toBeGreaterThan(0);
  expect(made.items.every(item => item.entry.ownerId === 'A')).toBe(true);
  // An expiry beyond 30 minutes, a chunk size out of range, or wrong types: refused.
  expect(await code(gateway.searchArchive(ask('가상', { cursor: make({ ...real, x: real.x + 24 * 3600_000 }) })))).toBe('search_expired');
  for (const s of [0, 241, 1.5, '30']) expect(await code(gateway.searchArchive(ask('가상', { cursor: make({ ...real, s }) })))).toBe('search_expired');
  expect(await code(gateway.searchArchive(ask('가상', { cursor: make({ ...real, c: 5 }) })))).toBe('search_expired');
  expect(await code(gateway.searchArchive(ask('가상', { cursor: make({ ...real, i: '../B' }) })))).toBe('search_expired');
});

test('SRCH-19: only draft and diary saves use keepalive; a search never outlives the page', async () => {
  const seen: { path: string; keepalive?: boolean }[] = [];
  const gateway = createDraftGateway({ baseUrl: 'https://api.example.test', getIdToken: async () => 't', isCurrentUser: () => true,
    request: async (url, init = {}) => { seen.push({ path: new URL(String(url)).pathname, keepalive: init.keepalive }); return new Response('{}'); } });
  const body = { ...EPOCHS } as never;
  await gateway.searchArchive(ask('가상') as never);
  await gateway.beginDraft(body); await gateway.putDraft('new-current', body); await gateway.closeDraft('new-current', body);
  await gateway.commitEntry(body); await gateway.deleteEntry('e1', body); await gateway.getAccount();
  expect(seen.map(s => [s.path, s.keepalive])).toEqual([
    ['/archive/search', false], ['/draft-sessions', true], ['/drafts/new-current', true], ['/drafts/new-current/close', true],
    ['/entries/commit', true], ['/entries/e1/delete', false], ['/account', false]]);
});

test('SRCH-14/15 @perf: reads and time per search for 100, 1,000 and 5,000 diaries (emulator, not a bill)', async () => {
  test.setTimeout(1_800_000);
  const rows: string[] = [];
  for (const n of [100, 1_000, 5_000]) {
    // 0.1 %, 1 %, 10 % and 80 % of the diaries match; every 10th diary has 1 reflection, every 100th has 5.
    const rate = (i: number) => i % 1000 === 7 ? 'r01' : i % 100 === 3 ? 'r1' : i % 10 === 5 ? 'r10' : i % 5 !== 0 ? 'r80' : 'none';
    const list = diaries(n, i => `${'가'.repeat(i % 200)} ${rate(i) === 'r01' ? '희귀말' : rate(i) === 'r1' ? '드문말' : rate(i) === 'r10' ? '보통말' : ''} ${rate(i) !== 'none' ? '흔한말' : ''}`);
    const notes: Note[] = list.flatMap((d, i) => i % 100 === 0 ? Array.from({ length: 5 }, (_, k) => ({ id: `${d.id}n${k}`, entryId: d.id, body: `마음 ${k}`, createdAt: '2026-12-10T01:00:00.000Z' }))
      : i % 10 === 0 ? [{ id: `${d.id}n`, entryId: d.id, body: '마음', createdAt: '2026-12-10T01:00:00.000Z' }] : []);
    await fetch(`http://${host}:${port}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
    await adminDb.collection('userLifecycle').doc('A').set({ ...EPOCHS, status: 'active', joinedAt: new Date(kst('2026-12-01T10:00:00')) });
    await seed(list, notes);
    const { gateway } = await device('A', undefined, { handler: api });
    for (const [label, request] of [['0.1%', ask('희귀말')], ['1%', ask('드문말')], ['10%', ask('보통말')], ['80%', ask('흔한말')], ['0%', ask('없는말')], ['filter', ask('', { withReflection: true })]] as const) {
      const times: number[] = [];
      let firstReads = 0, firstCalls = 0, allReads = 0, allCalls = 0, found = 0;
      for (let run = 0; run < 3; run++) {
        clock.now += 60_000; // a new minute: the user's search budget (SRCH-12) is measured on its own
        stats = [];
        const started = performance.now();
        let cursor: string | null = null, items = 0;
        do { // the first page as the app asks for it
          const page = await gateway.searchArchive({ ...request, cursor, limit: 30 - items });
          items += page.items.length; cursor = page.nextCursor;
        } while (cursor && items < 30);
        times.push(performance.now() - started);
        firstReads = stats.reduce((s, x) => s + x.entryReads + x.noteReads, 0); firstCalls = stats.length;
      }
      stats = [];
      clock.now += 60_000;
      const everything = await all(gateway, request);
      allReads = stats.reduce((s, x) => s + x.entryReads + x.noteReads, 0); allCalls = everything.calls; found = everything.ids.length;
      expect(everything.ids).toEqual(expected(list, notes, request.query, request.withReflection));
      times.sort((a, b) => a - b);
      rows.push(`| ${n} | ${label} | ${found} | ${firstCalls} | ${firstReads} | ${times[1]!.toFixed(0)} | ${times[2]!.toFixed(0)} | ${allCalls} | ${allReads} |`);
      console.log(rows.at(-1));
    }
  }
  console.log(['| 일기 | 일치율 | 결과 | 첫 페이지 호출 | 첫 페이지 읽기 | 중앙값 ms | 최대 ms | 전체 호출 | 전체 읽기 |', ...rows].join('\n'));
});
