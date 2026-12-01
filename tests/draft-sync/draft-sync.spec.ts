/**
 * Real app screens -> real draft API over HTTP -> local Auth and Firestore emulators. One browser context = one device.
 * Fake users and fake diaries only. This does NOT test real Toss sign-in, Toss Storage, phones or a real Firebase project.
 */
import http from 'node:http';
import { test, expect, type Browser, type BrowserContext, type Page, type Route } from '@playwright/test';
import { makeDraftApi } from '../../backend/drafts/draft-api.mjs';
import { PROJECT, adminAuth, adminDb, host, port } from '../firebase/support';

const API = 'http://127.0.0.1:4180', HOUR = 3_600_000;
/** The server clock runs normally, plus this offset. */
const server = { offset: 0 };
const log: Array<{ call: string; draftId: string; body: string; status: number }> = [];
let listener: http.Server;
let running = 0;

test.beforeAll(async () => {
  const handle = makeDraftApi({ db: adminDb, verifyIdToken: (token: string) => adminAuth.verifyIdToken(token),
    allowedOrigins: ['http://127.0.0.1:4177'], now: () => Date.now() + server.offset });
  const answer = async (request: http.IncomingMessage, response: http.ServerResponse) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks);
    const sent = body.length ? JSON.parse(body.toString()) as { draftId?: string; body?: string } : {};
    const result: Response = await handle(new Request(API + request.url, {
      method: request.method, headers: request.headers as Record<string, string>, ...(body.length ? { body } : {}) }));
    if (request.method !== 'OPTIONS') {
      log.push({ call: `${request.method} ${request.url!.split('?')[0]}`, draftId: sent.draftId ?? '', body: sent.body ?? '', status: result.status });
    }
    response.writeHead(result.status, Object.fromEntries(result.headers));
    response.end(Buffer.from(await result.arrayBuffer()));
  };
  listener = http.createServer((request, response) => {
    running++;
    // Counted until the work ends, not until the browser disconnects. A request cut off halfway is dropped.
    void answer(request, response).catch(() => { response.destroy(); }).finally(() => { running--; });
  });
  await new Promise<void>(resolve => { listener.listen(4180, '127.0.0.1', resolve); });
});
test.afterAll(() => new Promise<void>(resolve => { listener.close(() => resolve()); listener.closeAllConnections(); }));

const contexts: BrowserContext[] = [];
test.beforeEach(async () => {
  const reset = await fetch(`http://${host}:${port}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  expect(reset.ok).toBe(true);
  server.offset = 0;
  log.length = 0;
});
test.afterEach(async () => {
  await Promise.all(contexts.splice(0).map(c => c.close()));
  // A closed browser does not stop a request the server is already handling. It must not reach the next test's data.
  await expect.poll(() => running, { timeout: 30_000 }).toBe(0);
});

async function openDevice(browser: Browser, { user = 'A', time }: { user?: string; time?: string } = {}) {
  const context = await browser.newContext();
  contexts.push(context);
  const page = await context.newPage();
  if (time) {
    server.offset = Date.parse(time) - Date.now();
    await page.clock.install({ time: new Date(time) });
  }
  await page.goto(`/?emulatorUser=${user}`);
  // The first request to freshly started emulators can take more than 5 seconds.
  await expect(page.getByRole('button', { name: '설정' })).toBeVisible({ timeout: 30_000 });
  return page;
}
/** Moves this device and the server forward together. */
async function pass(page: Page, ms: number) {
  server.offset += ms;
  await page.clock.fastForward(ms);
}
const openWriter = (page: Page) => page.getByRole('button', { name: /^칭찬 하나 (더 )?남기기$/ }).last().click();
const body = (page: Page) => page.getByRole('textbox', { name: '나에게 남길 칭찬' });
const save = (page: Page) => page.getByRole('button', { name: '칭찬 남기기', exact: true });
const popup = (page: Page) => page.getByRole('alertdialog');
const choose = (page: Page, name: string) => popup(page).getByRole('button', { name }).click();
const savedScreen = (page: Page) => page.getByText('칭찬을 잘 남겼어요.');
const storage = (page: Page) => page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
const slot = (page: Page, name = 'new-current', user = 'A') =>
  page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null'), `dajeongrok:draft:v2:uid:${user}:${name}`);
const collection = (name: string, user = 'A') => adminDb.collection('users').doc(user).collection(name);
const serverDraft = async (name = 'new-current') => (await collection('drafts').doc(name).get()).data();
const entries = async (user = 'A') => (await collection('entries', user).orderBy('createdAt').get()).docs.map(d => ({ id: d.id, ...d.data() }) as { id: string; body: string; entryDate: string; revision: number });
const puts = () => log.filter(l => l.call.startsWith('PUT') && l.status === 200);
async function waitForSync(text: string, name?: string) {
  await expect.poll(async () => (await serverDraft(name))?.body, { timeout: 40_000 }).toBe(text);
}
async function writeDiary(page: Page, text: string) {
  await openWriter(page);
  await body(page).fill(text);
  await save(page).click();
  await expect(savedScreen(page)).toBeVisible();
  await page.getByRole('button', { name: '홈으로 돌아가기' }).click();
}
async function openDiary(page: Page, text: string) {
  await page.getByRole('button', { name: '내가 남긴 칭찬 보기' }).click();
  await page.getByRole('button', { name: new RegExp(text) }).click();
}
const edit = (page: Page) => page.getByRole('button', { name: '일기 수정하기' }).click();

test('DD-02/04/06/22: another device restores up to the last server save, only from the write button, and idling sends nothing', async ({ browser }) => {
  const phone = await openDevice(browser, { time: '2026-12-10T12:00:00+09:00' });
  expect(log.map(l => l.call)).toEqual(['GET /account']); // no draft is read when the app starts
  await openWriter(phone);
  await body(phone).fill('서버까지 간 글');
  await phone.clock.runFor(2_600);
  await waitForSync('서버까지 간 글');
  await pass(phone, 5 * 60_000);
  expect(puts()).toHaveLength(1);
  await body(phone).fill('서버까지 간 글과 마지막 몇 글자');
  await phone.clock.runFor(1_000);
  expect((await slot(phone)).body).toBe('서버까지 간 글과 마지막 몇 글자');
  await phone.context().close(); // the app is killed before the next server save

  server.offset = Date.parse('2026-12-10T12:10:00+09:00') - Date.now();
  const tablet = await openDevice(browser, { time: '2026-12-10T12:10:00+09:00' });
  await expect(popup(tablet)).toHaveCount(0);
  await openWriter(tablet);
  await expect(popup(tablet)).toContainText('작성하던 칭찬이 있어요');
  await expect(popup(tablet)).toContainText('내일 오전 12시 0분까지');
  await choose(tablet, '이어서 작성하기');
  await expect(body(tablet)).toHaveValue('서버까지 간 글');
  expect(await entries()).toEqual([]);
  const expiresAt = (await serverDraft())!.expiresAt.toMillis();
  await pass(tablet, 60_000);
  expect((await serverDraft())!.expiresAt.toMillis()).toBe(expiresAt);
});

test('DD-05/07: offline text stays on this device, never looks saved, and beats the older server copy', async ({ browser }) => {
  const phone = await openDevice(browser);
  await openWriter(phone);
  await body(phone).fill('온라인에서 쓴 글');
  await waitForSync('온라인에서 쓴 글');
  await phone.route(API + '/**', route => route.abort());
  await body(phone).fill('온라인에서 쓴 글에 오프라인으로 더 쓴 글');
  await save(phone).click();
  await expect(phone.getByText('기록을 저장하지 못했어요.')).toBeVisible();
  await expect(savedScreen(phone)).toHaveCount(0);
  await expect(body(phone)).toHaveValue('온라인에서 쓴 글에 오프라인으로 더 쓴 글');
  await expect(body(phone)).toBeEditable();
  expect([(await serverDraft())!.body, await entries()]).toEqual(['온라인에서 쓴 글', []]);

  await phone.unroute(API + '/**');
  await phone.reload();
  await openWriter(phone);
  await choose(phone, '이어서 작성하기');
  await expect(body(phone)).toHaveValue('온라인에서 쓴 글에 오프라인으로 더 쓴 글');
  await waitForSync('온라인에서 쓴 글에 오프라인으로 더 쓴 글');
});

test('DD-17/18: the last character is saved, and success appears only after the server confirms it', async ({ browser }) => {
  const phone = await openDevice(browser);
  await openWriter(phone);
  await body(phone).fill('자동 저장된 글');
  await waitForSync('자동 저장된 글');
  let confirm = () => {};
  const confirmed = new Promise<void>(resolve => { confirm = resolve; });
  await phone.route(API + '/entries/commit', async route => { await confirmed; await route.continue(); });
  await body(phone).press('End');
  await body(phone).pressSequentially(' 끝!');
  await save(phone).click();
  // Waiting for the server: nothing can be typed, left or cancelled, and no success or artwork is shown.
  await expect(phone.locator('.writer-layout')).toHaveAttribute('aria-busy', 'true');
  await expect.poll(() => phone.locator('.writer-layout').evaluate(e => (e as HTMLElement).inert)).toBe(true);
  await phone.getByRole('button', { name: '뒤로가기' }).click();
  await expect(popup(phone)).toHaveCount(0);
  await expect(savedScreen(phone)).toHaveCount(0);
  await expect(phone.locator('canvas')).toHaveCount(0);
  expect(await entries()).toEqual([]);
  confirm();
  await expect(savedScreen(phone)).toBeVisible();
  expect((await entries()).map(e => e.body)).toEqual(['자동 저장된 글 끝!']);
  expect((await serverDraft())!.body).toBeUndefined();
  expect(await storage(phone)).not.toContain('자동 저장된 글');
  await phone.reload();
  await openWriter(phone);
  await expect(body(phone)).toBeEmpty();
  await expect(popup(phone)).toHaveCount(0);
});

test('DD-13: after a lost save response, the diary exists once; text changed before retrying is kept in that diary', async ({ browser }) => {
  const phone = await openDevice(browser);
  const loseResponse = async (route: Route) => { await route.fetch(); await route.abort(); };
  await openWriter(phone);
  await body(phone).fill('응답만 유실된 글');
  await phone.route(API + '/entries/commit', loseResponse);
  await save(phone).click();
  await expect(savedScreen(phone)).toBeVisible(); // confirmed by asking the server for the result
  expect(await entries()).toHaveLength(1);
  await phone.getByRole('button', { name: '홈으로 돌아가기' }).click();

  await phone.route(API + '/entries/operations/**', route => route.abort());
  await openWriter(phone);
  await body(phone).fill('저장됐지만 확인하지 못한 글');
  await save(phone).click();
  await expect(phone.getByText('기록을 저장하지 못했어요.')).toBeVisible();
  expect(await entries()).toHaveLength(2);
  await phone.unroute(API + '/entries/commit');
  await phone.unroute(API + '/entries/operations/**');
  await body(phone).fill('확인하지 못한 뒤 고친 글');
  await save(phone).click();
  await expect(savedScreen(phone)).toBeVisible();
  expect((await entries()).map(e => [e.body, e.revision])).toEqual([['응답만 유실된 글', 1], ['확인하지 못한 뒤 고친 글', 2]]);
  expect((await collection('entryIndex').get()).size).toBe(2);
});

test('DD-16: cancelling while an autosave is on its way discards the draft on every device, with the same warning as before', async ({ browser }) => {
  const phone = await openDevice(browser);
  let arrive = () => {};
  const held = new Promise<void>(resolve => { arrive = resolve; });
  let waiting = false;
  await phone.route(API + '/drafts/new-current', async route => {
    if (route.request().method() === 'PUT') { waiting = true; await held; }
    await route.continue();
  });
  await openWriter(phone);
  await body(phone).fill('취소할 글');
  await expect.poll(() => waiting).toBe(true);
  await phone.getByRole('button', { name: '뒤로가기' }).click();
  await expect(popup(phone)).toContainText('작성을 그만할까요?');
  await expect(popup(phone)).toContainText('아직 저장하지 않은 내용이 사라질 수 있어요.');
  await choose(phone, '작성 그만하기');
  await expect.poll(() => log.some(l => l.call === 'POST /drafts/new-current/close' && l.status === 200)).toBe(true);
  arrive(); // the autosave reaches the server after the cancel
  await expect.poll(() => log.find(l => l.call.startsWith('PUT'))?.status).toBe(410);
  expect(JSON.stringify((await collection('drafts').get()).docs.map(d => d.data()))).not.toContain('취소할 글');
  expect(await storage(phone)).not.toContain('취소할 글');
  for (const page of [phone, await openDevice(browser)]) {
    await openWriter(page);
    await expect(body(page)).toBeEmpty();
    await expect(popup(page)).toHaveCount(0);
  }
});

test('an offline cancel stays cancelled on this device and reaches the server later; "start over" does not block the new draft', async ({ browser }) => {
  const phone = await openDevice(browser);
  await openWriter(phone);
  await body(phone).fill('오프라인에서 취소할 글');
  await waitForSync('오프라인에서 취소할 글');
  await phone.route(API + '/drafts/*/close', route => route.abort());
  await phone.getByRole('button', { name: '뒤로가기' }).click();
  await choose(phone, '작성 그만하기');
  await expect.poll(() => storage(phone)).toContain(':closing');
  expect(await storage(phone)).not.toContain('오프라인에서 취소할 글');
  await phone.reload();
  await openWriter(phone);
  await expect(body(phone)).toBeEmpty();
  await expect(popup(phone)).toHaveCount(0);
  await phone.unroute(API + '/drafts/*/close');
  await body(phone).fill('새로 쓴 글');
  await waitForSync('새로 쓴 글');
  expect(await storage(phone)).not.toContain(':closing');

  await phone.reload();
  await openWriter(phone);
  await choose(phone, '새로 작성하기');
  await expect(body(phone)).toBeEmpty();
  await body(phone).fill('처음부터 다시 쓴 글');
  await waitForSync('처음부터 다시 쓴 글');
});

test('DD-14: text changed on two devices is never overwritten; each version is offered in turn and both can be saved', async ({ browser }) => {
  const phone = await openDevice(browser), tablet = await openDevice(browser);
  await openWriter(phone);
  await body(phone).fill('함께 본 글');
  await waitForSync('함께 본 글');
  await openWriter(tablet);
  await choose(tablet, '이어서 작성하기');
  await expect(body(tablet)).toHaveValue('함께 본 글');
  server.offset += 30_000;
  await body(tablet).fill('태블릿에서 고친 글');
  await waitForSync('태블릿에서 고친 글');
  await body(phone).fill('휴대폰에서 고친 글');
  await expect.poll(() => log.filter(l => l.call.startsWith('PUT') && l.status === 409).length, { timeout: 40_000 }).toBeGreaterThan(0);
  expect((await serverDraft())!.body).toBe('태블릿에서 고친 글');
  await expect.poll(async () => (await slot(phone)).body).toBe('휴대폰에서 고친 글');

  await phone.reload();
  await openWriter(phone);
  await choose(phone, '이어서 작성하기');
  await expect(phone.getByText('다른 기기에서 작성하던 내용도 그대로 보관하고 있어요.')).toBeVisible();
  await expect(body(phone)).toHaveValue('휴대폰에서 고친 글');
  await save(phone).click();
  await expect(savedScreen(phone)).toBeVisible();
  expect((await serverDraft())!.body).toBe('태블릿에서 고친 글');

  await openWriter(phone);
  await expect(popup(phone)).toContainText('작성하던 칭찬이 있어요');
  await choose(phone, '이어서 작성하기');
  await expect(body(phone)).toHaveValue('태블릿에서 고친 글');
  await save(tablet).click();
  await expect(savedScreen(tablet)).toBeVisible();
  expect((await entries()).map(e => e.body)).toEqual(['휴대폰에서 고친 글', '태블릿에서 고친 글']);
  // The same text, already saved on the tablet, is not saved twice.
  await save(phone).click();
  await expect(phone.getByText('다른 기기에서 이미 저장한 일기예요.')).toBeVisible();
  await expect(body(phone)).toHaveValue('태블릿에서 고친 글');
  expect(await entries()).toHaveLength(2);
});

test('two different drafts: "start over" discards only the shown one and then offers the other', async ({ browser }) => {
  const phone = await openDevice(browser), tablet = await openDevice(browser);
  await openWriter(phone); await openWriter(tablet);
  await body(phone).fill('휴대폰의 글');
  await waitForSync('휴대폰의 글');
  await body(tablet).fill('태블릿의 다른 글');
  await expect.poll(() => log.some(l => l.status === 409)).toBe(true);
  expect((await serverDraft())!.body).toBe('휴대폰의 글');
  await tablet.reload();
  await openWriter(tablet);
  await expect(popup(tablet)).toBeVisible();
  expect((await slot(tablet)).body).toBe('태블릿의 다른 글');
  await choose(tablet, '새로 작성하기');
  await expect(popup(tablet)).toBeVisible();
  await choose(tablet, '이어서 작성하기');
  await expect(body(tablet)).toHaveValue('휴대폰의 글');
});

test('while a restore is being checked, the same draft cannot also be discarded', async ({ browser }) => {
  const phone = await openDevice(browser);
  await openWriter(phone);
  await body(phone).fill('이어 쓸 글');
  await waitForSync('이어 쓸 글');
  const { draftId } = (await serverDraft())!;
  await phone.reload();
  await openWriter(phone);
  await expect(popup(phone)).toBeVisible();
  let answer = () => {};
  const held = new Promise<void>(resolve => { answer = resolve; });
  await phone.route(API + '/drafts/new-current*', async route => { if (route.request().method() === 'GET') await held; await route.continue(); });
  await choose(phone, '이어서 작성하기');
  await expect(popup(phone)).toHaveCount(0);
  await openWriter(phone); // a second tap does nothing while the first is being checked
  answer();
  await expect(body(phone)).toHaveValue('이어 쓸 글');
  expect(log.filter(l => l.call.endsWith('/close')).map(l => l.draftId === draftId ? 'this draft' : 'another draft')).toEqual([]);
  expect((await serverDraft())!.status).toBe('active');
});

test('DD-08/09/15: an edit draft follows its diary across devices; a changed or deleted diary is never overwritten', async ({ browser }) => {
  const phone = await openDevice(browser);
  await writeDiary(phone, '첫 번째 원문');
  await writeDiary(phone, '두 번째 원문');
  await openDiary(phone, '첫 번째 원문');
  await edit(phone);
  await body(phone).fill('첫 번째를 고치는 중');
  const [first, second] = await entries();
  await waitForSync('첫 번째를 고치는 중', `edit-${first!.id}`);

  const tablet = await openDevice(browser);
  await openWriter(tablet);
  await expect(body(tablet)).toBeEmpty();
  await tablet.getByRole('button', { name: '뒤로가기' }).click();
  await openDiary(tablet, '두 번째 원문');
  await edit(tablet);
  await expect(body(tablet)).toHaveValue('두 번째 원문');
  await expect(popup(tablet)).toHaveCount(0);
  await tablet.reload();
  await openDiary(tablet, '첫 번째 원문');
  await edit(tablet);
  await expect(popup(tablet)).toContainText('수정하던 칭찬이 있어요');
  await choose(tablet, '수정 이어하기');
  await expect(body(tablet)).toHaveValue('첫 번째를 고치는 중');
  await body(tablet).fill('태블릿에서 고쳐 저장한 글');
  await tablet.getByRole('button', { name: '수정 완료' }).click();
  await expect(tablet.getByText('수정한 내용을 저장했어요.')).toBeVisible();
  await expect(tablet.getByText('태블릿에서 고쳐 저장한 글')).toBeVisible();

  // The phone still shows its older text and has not seen the save.
  await body(phone).fill('휴대폰에서 예전 글을 고친 글');
  await phone.getByRole('button', { name: '수정 완료' }).click();
  await expect(phone.getByText('다른 기기에서 이미 저장한 일기예요.')).toBeVisible();
  await expect(body(phone)).toHaveValue('휴대폰에서 예전 글을 고친 글');
  expect((await entries()).map(e => [e.id, e.body, e.revision, e.entryDate])).toEqual([
    [first!.id, '태블릿에서 고쳐 저장한 글', 2, first!.entryDate], [second!.id, '두 번째 원문', 1, second!.entryDate]]);

  await phone.reload();
  await openDiary(phone, '태블릿에서 고쳐 저장한 글');
  await edit(phone);
  await expect(popup(phone)).toContainText('이 일기의 내용이 바뀌었어요');
  await choose(phone, '최신 내용 보기');
  expect((await slot(phone, `edit-${first!.id}`)).body).toBe('휴대폰에서 예전 글을 고친 글');

  // An open editor whose diary changes on another device, and then one whose diary is deleted.
  await phone.getByRole('button', { name: '뒤로가기' }).click();
  await phone.getByRole('button', { name: /두 번째 원문/ }).click();
  await edit(phone);
  await body(phone).fill('늦은 수정');
  await waitForSync('늦은 수정', `edit-${second!.id}`);
  await collection('entries').doc(second!.id).update({ body: '서버의 최신 글', revision: 2 });
  await phone.getByRole('button', { name: '수정 완료' }).click();
  await expect(phone.getByText('다른 기기에서 이 일기를 수정했어요.')).toBeVisible();
  await collection('entries').doc(second!.id).delete();
  await phone.getByRole('button', { name: '수정 완료' }).click();
  await expect(phone.getByText('다른 기기에서 이 일기를 삭제했어요.')).toBeVisible();
  await expect(body(phone)).toHaveValue('늦은 수정');
  expect((await entries()).map(e => e.id)).toEqual([first!.id]);
});

test('DD-10/11/19: a draft started on New Year\'s Eve is restored after midnight, saved to December 31, and ends after 12 hours', async ({ browser }) => {
  const phone = await openDevice(browser, { time: '2026-12-31T23:50:00+09:00' });
  await openWriter(phone);
  await body(phone).fill('한 해의 마지막 글');
  await phone.clock.runFor(2_600);
  await waitForSync('한 해의 마지막 글');
  await pass(phone, 11 * HOUR); // 2027-01-01 10:50
  await phone.reload();
  await openWriter(phone);
  await expect(popup(phone)).toContainText('오늘 오전 11시 50분까지');
  await choose(phone, '이어서 작성하기');
  await expect(body(phone)).toHaveValue('한 해의 마지막 글');
  await save(phone).click();
  await expect(phone.getByText('2026년 12월 31일')).toBeVisible();
  await expect(phone.locator('canvas, svg').first()).toBeVisible();
  expect((await entries()).map(e => e.entryDate)).toEqual(['2026-12-31']);
  expect((await collection('entryIndex').get()).docs.map(d => d.data().entryDate)).toEqual(['2026-12-31']);

  // It counts for December's artwork, not January's.
  await phone.getByRole('button', { name: '홈으로 돌아가기' }).click();
  const month = phone.getByRole('combobox', { name: '작품 월 선택' });
  await expect(month).toContainText('2027년 1월');
  await expect(phone.getByText('1일의 칭찬')).toHaveCount(0);
  await month.click();
  await phone.getByRole('option', { name: '2026년 12월' }).click();
  await expect(phone.getByText('1일의 칭찬')).toBeVisible();
  await expect(phone.getByRole('img', { name: /12월의 눈꽃, 1일의 칭찬으로 자란 작품/ }).first()).toBeVisible();

  await save(phone).click(); // a past month has only the + button, which has the same name
  await body(phone).fill('열두 시간 뒤에 사라질 초안');
  await phone.clock.runFor(2_600);
  await waitForSync('열두 시간 뒤에 사라질 초안');
  await phone.context().close();
  server.offset += 12 * HOUR;
  const tablet = await openDevice(browser, { time: '2027-01-01T22:55:00+09:00' });
  await openWriter(tablet);
  await expect(body(tablet)).toBeEmpty();
  await expect(popup(tablet)).toHaveCount(0);
  expect((await serverDraft())!.body).toBe('열두 시간 뒤에 사라질 초안'); // not deleted yet, but never offered
});

test('a date the server refuses keeps the text, never changes the date silently, and can be fixed by the user', async ({ browser }) => {
  const phone = await openDevice(browser);
  server.offset = 3 * 24 * HOUR; // this device's clock is three days behind the server
  await openWriter(phone);
  await body(phone).fill('시계가 틀린 기기의 글');
  const chosen = (await slot(phone))?.entryDate ?? await phone.locator('.writer-meta-row').innerText();
  await save(phone).click();
  await expect(phone.getByText('이 날짜로는 저장할 수 없어요.')).toBeVisible();
  await expect(body(phone)).toHaveValue('시계가 틀린 기기의 글');
  expect([(await slot(phone)).body, await entries()]).toEqual(['시계가 틀린 기기의 글', []]);
  expect(chosen).toBeTruthy();
  server.offset = 0;
  await save(phone).click();
  await expect(savedScreen(phone)).toBeVisible();
  expect((await entries()).map(e => e.entryDate)).toEqual([new Date(Date.now() + 9 * HOUR).toISOString().slice(0, 10)]);
});

test('text over 12,000 characters is kept on the device and the save explains the limit', async ({ browser }) => {
  const phone = await openDevice(browser), long = '가'.repeat(12_001);
  await openWriter(phone);
  await body(phone).fill(long);
  await save(phone).click();
  await expect(phone.getByText('본문은 12,000자까지 쓸 수 있어요.')).toBeVisible();
  await expect.poll(async () => (await slot(phone))?.body.length).toBe(12_001);
  await phone.reload();
  await openWriter(phone);
  await choose(phone, '이어서 작성하기');
  await expect(body(phone)).toHaveValue(long);
  await body(phone).fill(long.slice(1));
  await save(phone).click();
  await expect(savedScreen(phone)).toBeVisible();
});

test('DD-20: switching accounts removes A\'s screen at once, and B never sees A\'s diary, draft or artwork', async ({ browser }) => {
  const page = await openDevice(browser);
  await writeDiary(page, 'A의 비밀 일기');
  await openWriter(page);
  await body(page).fill('A의 비밀 초안');
  await waitForSync('A의 비밀 초안');
  expect(await page.evaluate(() => JSON.stringify({ ...sessionStorage }))).not.toContain('A의 비밀');
  // Everything B's page ever shows, from its first frame, is recorded.
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    const record = () => { seen.push(document.documentElement.textContent + [...document.querySelectorAll('input, textarea')].map(e => (e as HTMLInputElement).value).join()); };
    new MutationObserver(record).observe(document, { childList: true, subtree: true, characterData: true });
  });
  const cleared = page.evaluate(async () => {
    const root = document.getElementById('root')!;
    const empty = new Promise<boolean>(resolve => {
      new MutationObserver(() => { if (!root.childElementCount) { sessionStorage.setItem('cleared', 'yes'); resolve(true); } }).observe(root, { childList: true });
    });
    history.replaceState(null, '', '/?emulatorUser=B');
    await (window as unknown as { emulatorSignIn: (uid: string) => Promise<unknown> }).emulatorSignIn('B');
    return empty;
  }).catch(() => 'reloaded');
  expect([true, 'reloaded']).toContain(await cleared);
  await expect(page.getByRole('button', { name: '설정' })).toBeVisible();
  expect(page.url()).toContain('emulatorUser=B');
  expect(await page.evaluate(() => sessionStorage.getItem('cleared'))).toBe('yes'); // removed before the reload
  await openWriter(page);
  await expect(body(page)).toBeEmpty();
  await expect(popup(page)).toHaveCount(0);
  await body(page).fill('B의 글');
  await save(page).click();
  await expect(savedScreen(page)).toBeVisible();
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.some(text => text.includes('A의 비밀'))).toBe(false);
  expect([(await entries('B')).map(e => e.body), (await entries('A')).map(e => e.body), (await serverDraft())!.body])
    .toEqual([['B의 글'], ['A의 비밀 일기'], 'A의 비밀 초안']);
});

test('DD-21: after "delete all" elsewhere, an old open writer cannot save, and its draft is gone after restart', async ({ browser }) => {
  const phone = await openDevice(browser);
  await openWriter(phone);
  await body(phone).fill('삭제 전에 쓰던 글');
  await waitForSync('삭제 전에 쓰던 글');
  // Like another device's "delete all": the epoch changes first, and the old text is purged later.
  await adminDb.collection('userLifecycle').doc('A').set({ ownerEpoch: 1, contentEpoch: 2, status: 'active' });
  await body(phone).fill('삭제 뒤에도 쓰던 글');
  await save(phone).click();
  await expect(phone.getByText('모든 일기를 삭제했거나 계정 상태가 바뀌어 저장할 수 없어요.')).toBeVisible();
  await expect(savedScreen(phone)).toHaveCount(0);
  expect(await entries()).toEqual([]);
  await phone.reload();
  await openWriter(phone);
  await expect(body(phone)).toBeEmpty();
  await expect(popup(phone)).toHaveCount(0);
  await expect.poll(() => storage(phone)).not.toContain('쓰던 글');
  expect((await serverDraft())!.body).toBe('삭제 전에 쓰던 글');
  await body(phone).fill('새 세대의 글');
  await save(phone).click();
  await expect(savedScreen(phone)).toBeVisible();
  expect((await entries()).map(e => e.body)).toEqual(['새 세대의 글']);
});

test('features that are not connected to the server never look saved or deleted', async ({ browser }) => {
  const phone = await openDevice(browser);
  await writeDiary(phone, '지워지면 안 되는 글');
  await openDiary(phone, '지워지면 안 되는 글');
  await phone.getByRole('button', { name: '일기 삭제하기' }).click();
  await choose(phone, '삭제하기');
  await expect(phone.getByText('아직 서버에 연결하지 않은 기능이에요.')).toBeVisible();
  await expect(phone.getByText('지워지면 안 되는 글')).toBeVisible();
  expect(await entries()).toHaveLength(1);
});

test('the day boundary is saved on the server before it is used', async ({ browser }) => {
  const phone = await openDevice(browser, { time: '2026-12-10T01:30:00+09:00' });
  await phone.getByRole('button', { name: '설정' }).click();
  await phone.getByRole('button', { name: /하루가 바뀌는 시간/ }).click();
  await phone.getByText('오전 3:00').click();
  await expect(phone.getByText('하루가 바뀌는 시간을 변경했어요.')).toBeVisible();
  expect((await collection('preferences').doc('current').get()).data()!.boundaryHour).toBe(3);
  await phone.reload();
  await openWriter(phone);
  await body(phone).fill('새벽에 쓴 글');
  await save(phone).click();
  await expect(phone.getByText('2026년 12월 9일')).toBeVisible();
  expect((await entries()).map(e => e.entryDate)).toEqual(['2026-12-09']);
});
