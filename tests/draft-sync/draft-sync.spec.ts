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
/** notice: the privacy notice version the server asks for. Set before the server starts (see PRIV tests). */
/** busy: how many saves to answer with 429, the way the server's request limit does (RATE-01 tests the limit itself). */
/** slowSearch: the next archive search is answered this much later (an old answer arriving after a newer one). */
/** slowAccount / failAccount: the account check at start is answered later / fails this many times (ENTRY tests). */
const server = { offset: 0, notice: null as string | null, busy: 0, slowSearch: 0, slowAccount: 0, failAccount: 0 };
const log: Array<{ call: string; draftId: string; body: string; status: number }> = [];
let listener: http.Server;
let running = 0;

test.beforeAll(async () => {
  // Made for each request, so a test can ask for the privacy notice (server.notice).
  const handle = (request: Request) => makeDraftApi({ db: adminDb, verifyIdToken: (token: string) => adminAuth.verifyIdToken(token),
    deleteAuthUser: (uid: string) => adminAuth.deleteUser(uid), noticeVersion: server.notice, allowedOrigins: ['http://127.0.0.1:4177'], now: () => Date.now() + server.offset,
    // Every test here signs in as the same few users within a minute. The limit is tested in draft-api.spec.ts (RATE-01).
    requestsPerMinute: Infinity })(request);
  const answer = async (request: http.IncomingMessage, response: http.ServerResponse) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks);
    if (request.url === '/archive/search' && server.slowSearch) {
      const wait = server.slowSearch;
      server.slowSearch = 0;
      await new Promise(resolve => setTimeout(resolve, wait));
    }
    if (request.method === 'GET' && request.url === '/account' && server.slowAccount) {
      await new Promise(resolve => setTimeout(resolve, server.slowAccount));
    }
    if (request.method === 'GET' && request.url === '/account' && server.failAccount > 0) {
      server.failAccount--;
      response.writeHead(503, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': 'http://127.0.0.1:4177' });
      response.end(JSON.stringify({ error: 'unavailable' }));
      return;
    }
    const sent = body.length ? JSON.parse(body.toString()) as { draftId?: string; body?: string } : {};
    const result: Response = server.busy > 0 && request.method === 'POST' && request.url === '/entries/commit' && server.busy--
      ? new Response(JSON.stringify({ error: 'rate_limited', retryAfterMs: 30_000 }), { status: 429, headers: {
        'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': 'http://127.0.0.1:4177' } })
      : await handle(new Request(API + request.url, {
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
  server.notice = null;
  server.busy = 0;
  server.slowSearch = 0;
  server.slowAccount = 0;
  server.failAccount = 0;
  log.length = 0;
});
test.afterEach(async () => {
  await Promise.all(contexts.splice(0).map(c => c.close()));
  // A closed browser does not stop a request the server is already handling. It must not reach the next test's data.
  await expect.poll(() => running, { timeout: 30_000 }).toBe(0);
});

/** deviceTime: a device whose own clock is wrong. */
async function openDevice(browser: Browser, { user = 'A', time, deviceTime = time }: { user?: string; time?: string; deviceTime?: string } = {}) {
  const context = await browser.newContext();
  contexts.push(context);
  const page = await context.newPage();
  if (time) {
    server.offset = Date.parse(time) - Date.now();
    await page.clock.install({ time: new Date(deviceTime!) });
  }
  await enterLikeAUser(page);
  await page.goto(`/?emulatorUser=${user}`);
  // The first request to freshly started emulators can take more than 5 seconds.
  await expect(page.getByRole('button', { name: '설정' })).toBeVisible({ timeout: 30_000 });
  return page;
}
/** Every new account first sees the window scene and one home hint (stored per account on the server). Before each
 * action these are closed the way a user would; the INTRO test below checks them on purpose without this. */
async function enterLikeAUser(page: Page) {
  const entry = page.getByRole('dialog', { name: '다정록 첫 만남' });
  await page.addLocatorHandler(entry, async () => {
    for (let i = 0; i < 10 && await entry.count(); i++) {
      await entry.getByRole('button', { name: /^(건너뛰기|다음|홈으로|작품 고르기)$/ }).first().click({ timeout: 2_000 }).catch(() => {});
    }
  }, { noWaitAfter: true });
  // A month with several artworks (February 2027) then asks which one: left for later here. CHOICE-01 chooses.
  await page.addLocatorHandler(page.getByRole('button', { name: '나중에 고르기' }), later => later.click(), { noWaitAfter: true });
  await page.addLocatorHandler(page.getByRole('button', { name: '첫 칭찬 안내 닫기' }), hint => hint.click(), { noWaitAfter: true });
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
// Save success is shown on the home screen (since 3d9cc29) and only after the server confirmed the save.
const savedScreen = (page: Page) => page.locator('.home-save-feedback__message');
const storage = (page: Page) => page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
const slot = (page: Page, name = 'new-current', user = 'A') =>
  page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? 'null'), `dajeongrok:draft:v2:uid:${user}:${name}`);
const collection = (name: string, user = 'A') => adminDb.collection('users').doc(user).collection(name);
const lifecycle = (user = 'A') => adminDb.collection('userLifecycle').doc(user);
const joined = (time: string) => lifecycle().set({ ownerEpoch: 1, contentEpoch: 1, status: 'active', joinedAt: new Date(time) });
const serverDraft = async (name = 'new-current') => (await collection('drafts').doc(name).get()).data();
const entries = async (user = 'A') => (await collection('entries', user).orderBy('createdAt').get()).docs.map(d => ({ id: d.id, ...d.data() }) as { id: string; body: string; entryDate: string; revision: number });
const day = (page: Page, date: string) => page.locator(`.home-integrated [data-date="${date}"]`);
const writerDate = (page: Page) => page.getByRole('button', { name: /^일기를 남길 날짜/ });
const pick = (page: Page, date: string) => page.locator(`.ui-date-sheet [data-date="${date}"]`);
const confirmDate = (page: Page) => page.locator('.ui-date-sheet').getByRole('button', { name: /로 변경$/ }).click();
const calendar = (page: Page) => page.getByRole('button', { name: '달력으로 보기' }).click();
async function showMonth(page: Page, name: string, list = '달력 월 선택') {
  await page.getByRole('combobox', { name: list }).click();
  await page.getByRole('option', { name }).click();
}
const puts = () => log.filter(l => l.call.startsWith('PUT') && l.status === 200);
async function waitForSync(text: string, name?: string) {
  await expect.poll(async () => (await serverDraft(name))?.body, { timeout: 40_000 }).toBe(text);
}
async function writeDiary(page: Page, text: string) {
  await openWriter(page);
  await body(page).fill(text);
  await save(page).click();
  await expect(savedScreen(page)).toBeVisible();
}
async function openDiary(page: Page, text: string) {
  await page.getByRole('button', { name: '내가 남긴 칭찬 보기' }).click();
  await page.getByRole('button', { name: new RegExp(text) }).click();
}
const edit = (page: Page) => page.getByRole('button', { name: '일기 수정하기' }).click();


test('SUP-UI: real app submits a private inquiry and future artwork idea to the signed-in Firebase account', async ({ browser }) => {
  const page = await openDevice(browser, { time: '2026-12-10T12:00:00+09:00' });
  await page.getByRole('button', { name: '설정', exact: true }).click();
  await page.getByRole('button', { name: '문의하기', exact: true }).click();
  const inquiry = page.getByRole('textbox', { name: '문의 내용' });
  await inquiry.fill('도감 그래픽이 나타나지 않는 문제를 문의합니다.');
  await page.getByRole('button', { name: '문의 보내기' }).click();
  await expect(page.getByText('문의가 접수되었어요.', { exact: false })).toBeVisible();
  await expect(page.getByText('도감 그래픽이 나타나지 않는 문제를 문의합니다.')).toBeVisible();
  expect((await collection('supportTickets').get()).docs.map(d => d.data().kind)).toEqual(['question']);

  await page.getByRole('button', { name: '뒤로가기' }).click();
  await page.getByRole('button', { name: '뒤로가기' }).click();
  await page.getByRole('button', { name: '도감', exact: true }).click();
  await page.locator('.month-tile[data-month="2027-03"]').click();
  await expect(page.getByRole('heading', { name: '아직 정해지지 않은 작품이에요' })).toBeVisible();
  await page.getByRole('button', { name: '이런 그래픽은 어때요? 의견 남기기' }).click();
  await page.getByRole('textbox', { name: '그래픽 아이디어' }).fill('봄날의 바람에 꽃잎이 흩날리는 작품');
  await page.getByRole('button', { name: '의견 남기기', exact: true }).click();
  await expect(page.getByText('그래픽 의견을 남겼어요.')).toBeVisible();
  const tickets = (await collection('supportTickets').get()).docs.map(d => d.data());
  expect(tickets).toHaveLength(2);
  expect(tickets.find(ticket => ticket.kind === 'artwork')).toMatchObject({ month: '2027-03' });
});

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

test('DD-10/11/19, FREEZE-06: a draft started on New Year\'s Eve is restored after midnight and saved to December 31, but December\'s artwork is final', async ({ browser }) => {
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
  // Success is shown on the home of the record's month (since 3d9cc29); December is closed, so it does not grow.
  await expect(savedScreen(phone)).toHaveText('12월 31일의 칭찬으로 기록했어요.');
  await expect(phone.getByText('마감된 작품에는 반영되지 않아요.', { exact: true })).toBeVisible();
  expect((await entries()).map(e => e.entryDate)).toEqual(['2026-12-31']);
  expect((await collection('entryIndex').get()).docs.map(d => d.data().entryDate)).toEqual(['2026-12-31']);

  // It is a December record, but it is in neither December's nor January's artwork.
  const month = phone.getByRole('combobox', { name: '작품 월 선택' });
  await expect(month).toContainText('2026년 12월');
  await expect(phone.locator('.home-artwork-count')).toHaveText('0일의 칭찬');
  await expect(phone.locator('.home-artwork-stage .artwork-slot')).toHaveAttribute('data-written-days', '0');
  await month.click();
  await phone.getByRole('option', { name: '2027년 1월' }).click();
  await expect(phone.getByText('1일의 칭찬')).toHaveCount(0);
  await month.click();
  await phone.getByRole('option', { name: '2026년 12월' }).click();
  await calendar(phone);
  await expect(phone.locator('.home-calendar-day.has-entry')).toHaveAttribute('data-date', '2026-12-31');
  await phone.getByRole('button', { name: '작품으로 보기' }).click();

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
  const phone = await openDevice(browser, { time: '2027-03-20T12:00:00+09:00' });
  await openWriter(phone);
  await expect(writerDate(phone)).toHaveAttribute('data-value', '2027-03-20');
  server.offset -= 24 * HOUR; // for the server, the 20th is now tomorrow
  await body(phone).fill('서버가 거절한 날짜의 글');
  await save(phone).click();
  await expect(phone.getByText('이 날짜로는 저장할 수 없어요.')).toBeVisible();
  await expect(body(phone)).toHaveValue('서버가 거절한 날짜의 글');
  await expect(writerDate(phone)).toHaveAttribute('data-value', '2027-03-20');
  expect([(await slot(phone)).body, (await slot(phone)).entryDate, await entries()]).toEqual(['서버가 거절한 날짜의 글', '2027-03-20', []]);
  await writerDate(phone).click();
  await pick(phone, '2027-03-18').click();
  await confirmDate(phone);
  await save(phone).click();
  await expect(savedScreen(phone)).toBeVisible();
  expect((await entries()).map(e => [e.entryDate, e.body])).toEqual([['2027-03-18', '서버가 거절한 날짜의 글']]);
});

test('DATEWIN-05: a wrong device clock never chooses the date, also when it changes while the app is open', async ({ browser }) => {
  for (const [user, deviceTime] of [['A', '2027-03-17T12:00:00+09:00'], ['B', '2027-05-30T12:00:00+09:00']] as const) {
    const phone = await openDevice(browser, { user, time: '2027-03-20T12:00:00+09:00', deviceTime });
    await expect(phone.getByRole('combobox', { name: '작품 월 선택' })).toContainText('2027년 3월');
    await calendar(phone);
    await expect(day(phone, '2027-03-20')).toHaveAttribute('aria-current', 'date');
    await expect(day(phone, '2027-03-21')).toBeDisabled();
    await phone.clock.setSystemTime(new Date('2027-01-02T12:00:00+09:00')); // the user changes the phone's clock
    await openWriter(phone);
    await expect(writerDate(phone)).toHaveAttribute('data-value', '2027-03-20');
    await writerDate(phone).click();
    await expect(pick(phone, '2027-03-01')).toBeEnabled(); // both joined in March
    await expect(pick(phone, '2027-03-21')).toBeDisabled();
    await expect(phone.getByRole('button', { name: '이전 달' })).toHaveCount(0); // FREEZE-05: the join month is the only month
    await phone.keyboard.press('Escape');
    await body(phone).fill('시계가 틀린 기기의 글');
    await save(phone).click();
    await expect(savedScreen(phone)).toBeVisible();
    expect((await entries(user)).map(e => e.entryDate)).toEqual(['2027-03-20']);
  }
});

test('DATEWIN-04/07/12/13/14: a past date from the calendar, changed in the writer, follows the draft to another device; the closed month gets only the record', async ({ browser }) => {
  await joined('2026-12-20T12:00:00+09:00'); // joined months ago
  const phone = await openDevice(browser, { time: '2027-03-10T12:00:00+09:00' });
  await calendar(phone);
  await showMonth(phone, '2026년 12월');
  await day(phone, '2026-12-01').click();
  await phone.getByRole('button', { name: '12월 1일의 칭찬 남기기' }).click();
  await phone.getByRole('button', { name: '제목 추가' }).click();
  await phone.getByRole('textbox', { name: '제목 (선택)' }).fill('그대로인 제목');
  await body(phone).fill('그대로인 본문');
  await phone.clock.runFor(2_600);
  await waitForSync('그대로인 본문');
  expect((await serverDraft())!.entryDate).toBe('2026-12-01');
  const { draftId } = (await serverDraft())!;

  await writerDate(phone).click();
  await phone.getByRole('button', { name: '다음 달' }).click();
  await pick(phone, '2027-01-15').click();
  await confirmDate(phone);
  await expect(body(phone)).toHaveValue('그대로인 본문');
  await expect.poll(async () => (await collection('writingSessions').doc(draftId).get()).data()!.entryDate).toBe('2027-01-15');
  await pass(phone, 26_000);
  await expect.poll(async () => (await serverDraft())!.entryDate, { timeout: 40_000 }).toBe('2027-01-15');
  expect(await serverDraft()).toMatchObject({ draftId, title: '그대로인 제목', body: '그대로인 본문' });
  expect((await slot(phone)).entryDate).toBe('2027-01-15');
  await phone.context().close();

  const tablet = await openDevice(browser, { time: '2027-03-10T13:00:00+09:00' });
  await calendar(tablet);
  await day(tablet, '2027-03-02').click();
  await tablet.getByRole('button', { name: '3월 2일의 칭찬 남기기' }).click();
  await choose(tablet, '이어서 작성하기');
  await expect(writerDate(tablet)).toHaveAttribute('data-value', '2027-01-15'); // the draft's date, not March 2
  await expect(body(tablet)).toHaveValue('그대로인 본문');
  await save(tablet).click();
  await expect(savedScreen(tablet)).toBeVisible();
  await expect(savedScreen(tablet)).toHaveText('1월 15일의 칭찬으로 기록했어요.'); // the draft's date, a closed month
  expect((await entries()).map(e => [e.id, e.entryDate, e.body])).toEqual([[draftId, '2027-01-15', '그대로인 본문']]);
  expect((await collection('entryIndex').get()).docs.map(d => d.data().entryDate)).toEqual(['2027-01-15']);

  await tablet.reload(); // counted from what the server stored
  for (const [month, days] of [['2026년 12월', 0], ['2027년 3월', 0], ['2027년 1월', 0]] as const) {
    await showMonth(tablet, month, '작품 월 선택');
    await expect(tablet.locator('.home-artwork-count')).toHaveText(`${days}일의 칭찬`);
  }
  await calendar(tablet);
  await expect(tablet.locator('.home-calendar-day.has-entry')).toHaveAttribute('data-date', '2027-01-15');
  await tablet.getByRole('button', { name: '도감' }).click();
  await tablet.locator('.month-tile[data-month="2027-01"]').click();
  await expect(tablet.locator('.collection-meta')).toHaveText('작품에 담긴 칭찬이 없어요');
});

test('FREEZE-06/07/08/12, CLOSE-B: after December closes, a new record never redraws it; an edit corrects it with the new text only, without any motion', async ({ browser }) => {
  await joined('2026-12-20T12:00:00+09:00');
  const old = await openDevice(browser, { time: '2026-12-20T12:00:00+09:00' });
  await writeDiary(old, '12월에 남긴 칭찬 한마디');
  await old.context().close();

  const phone = await openDevice(browser, { time: '2027-01-08T12:00:00+09:00' });
  // Set here, because `reducedMotion` in the Playwright config has no effect.
  await phone.emulateMedia({ reducedMotion: 'reduce' });
  let workers = 0;
  phone.on('worker', () => { workers++; }); // the artwork is computed in a worker
  const artwork = async () => {
    if (await phone.getByRole('button', { name: '작품으로 보기' }).count()) await phone.getByRole('button', { name: '작품으로 보기' }).click();
    await showMonth(phone, '2026년 12월', '작품 월 선택');
    await expect(phone.locator('.home-artwork-count')).toHaveText('1일의 칭찬');
    const canvas = phone.locator('.home-artwork-stage canvas').first();
    await expect(canvas).toBeVisible({ timeout: 30_000 });
    await expect(phone.locator('.home-artwork-stage [data-snowflake="static"]')).toHaveAttribute('data-live', 'off');
    let last = '';
    // Motion is off, so the picture is final as soon as two reads in a row are equal.
    await expect.poll(async () => { const previous = last; last = await canvas.evaluate(e => (e as HTMLCanvasElement).toDataURL()); return last === previous; }).toBe(true);
    return last;
  };
  const before = await artwork();
  const blank = await phone.locator('.home-artwork-stage canvas').first().evaluate(e => {
    const { width, height } = e as HTMLCanvasElement;
    return Object.assign(document.createElement('canvas'), { width, height }).toDataURL();
  });
  expect(before).not.toBe(blank);
  const computed = workers;
  expect(computed).toBeGreaterThan(0);

  await calendar(phone);
  await day(phone, '2026-12-27').click();
  await phone.getByRole('button', { name: '12월 27일의 칭찬 남기기' }).click();
  await writerDate(phone).click();
  await expect(phone.getByText('지난달에 대한 칭찬은 기록은 남지만, 작품에는 반영되지 않아요.', { exact: true })).toHaveCount(1);
  await phone.keyboard.press('Escape');
  await body(phone).fill('1월에 쓴 12월 글');
  await save(phone).click();
  // Shown on December's home: the closed artwork stays as it was (same pixels, same days, no growth motion).
  await expect(savedScreen(phone)).toHaveText('12월 27일의 칭찬으로 기록했어요.');
  await expect(phone.getByText('마감된 작품에는 반영되지 않아요.', { exact: true })).toBeVisible();
  await expect(phone.locator('.home-artwork-count')).toHaveText('1일의 칭찬');
  await calendar(phone); // the home opens on the artwork after a save
  await expect(phone.locator('.home-calendar-day.has-entry')).toHaveCount(2);
  expect(await artwork() === before).toBe(true);

  await calendar(phone);
  await day(phone, '2026-12-20').click();
  await phone.getByRole('button', { name: '이날의 칭찬 보기' }).click();
  await phone.getByRole('button', { name: /12월에 남긴 칭찬 한마디/ }).click();
  await edit(phone);
  await body(phone).fill('1월에 완전히 새로 고쳐 쓴 본문');
  await phone.getByRole('button', { name: '수정 완료' }).click();
  await expect(phone.getByText('수정한 내용을 저장했어요.')).toBeVisible();
  await phone.getByRole('button', { name: '뒤로가기' }).click();
  await expect(phone.getByText('1월에 완전히 새로 고쳐 쓴 본문')).toBeVisible();
  await phone.getByRole('button', { name: '뒤로가기' }).click();
  // The correction is not growth: no saved screen, no completion and the same number of days.
  await expect(savedScreen(phone)).toHaveCount(0);
  await expect(phone.getByText(/피어났어요|완성됐어요/)).toHaveCount(0);
  const after = await artwork();
  expect(after).not.toBe(before);
  const recomputed = workers;
  for (let i = 0; i < 2; i++) { // opening the old month again and again
    await phone.getByRole('button', { name: '도감' }).click();
    await phone.locator('.month-tile[data-month="2026-12"]').click();
    await expect(phone.locator('.collection-meta')).toHaveText('1일의 칭찬');
    await expect(phone.locator('.collection-detail-stage canvas').first()).toBeVisible();
    await phone.getByRole('button', { name: '뒤로가기' }).click();
    await phone.getByRole('button', { name: '홈', exact: true }).click();
  }
  expect(workers).toBe(recomputed); // computed once for the new text, then reused
  expect(await artwork() === after).toBe(true);
  // The earlier text is on no device storage, and the server keeps none of it.
  expect(await phone.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))).not.toContain('12월에 남긴 칭찬 한마디');
  expect((await entries() as Array<Record<string, unknown>>).map(e => [e.entryDate, e.body, e.artworkExcluded, 'artworkBody' in e])).toEqual([
    ['2026-12-20', '1월에 완전히 새로 고쳐 쓴 본문', undefined, false],
    ['2026-12-27', '1월에 쓴 12월 글', true, false]]);
  // A new start from the server's data draws the corrected picture.
  await phone.reload();
  expect(await artwork() === after).toBe(true);

  await showMonth(phone, '2027년 1월', '작품 월 선택');
  await expect(phone.locator('.home-artwork-count')).toHaveText('0일의 칭찬');
  await writeDiary(phone, '1월 글');
  await expect(phone.locator('.home-artwork-count')).toHaveText('1일의 칭찬');
});

test('DATEWIN-17/18: someone who joins at 01:00 with a 03:00 boundary starts in their join month, and rejoining devices keep it', async ({ browser }) => {
  await collection('preferences').doc('current').set({ ownerId: 'A', boundaryHour: 3, reducedMotion: false, rediscoverUnlockedAt: null, postGoalCopyCounter: 0, revision: 2 });
  const phone = await openDevice(browser, { time: '2027-01-01T01:00:00+09:00' });
  const joinedAt = (await lifecycle().get()).data()!.joinedAt.toMillis();
  await expect(phone.getByRole('combobox', { name: '작품 월 선택' })).toContainText('2027년 1월');
  await openWriter(phone);
  await expect(writerDate(phone)).toHaveAttribute('data-value', '2027-01-01'); // December 31 would be before the join month
  await writerDate(phone).click();
  // FREEZE-05: December cannot be opened, so there is no arrow and no note.
  await expect(phone.locator('.ui-date-header button')).toHaveCount(0);
  await expect(phone.locator('.ui-date-note p')).toHaveCount(0);
  await phone.keyboard.press('Escape');
  await body(phone).fill('가입 첫 새벽의 글');
  await save(phone).click();
  await expect(savedScreen(phone)).toBeVisible();
  expect((await entries()).map(e => e.entryDate)).toEqual(['2027-01-01']);

  const later = await openDevice(browser, { time: '2027-06-10T12:00:00+09:00' }); // a new phone
  expect((await lifecycle().get()).data()!.joinedAt.toMillis()).toBe(joinedAt);
  await calendar(later);
  await showMonth(later, '2026년 12월');
  await expect(day(later, '2026-12-31')).toBeDisabled();
  await showMonth(later, '2027년 1월');
  await expect(day(later, '2027-01-01')).toBeEnabled();
});

test('DATEWIN-20: the answer for an older date, arriving after the date was changed, is never used', async ({ browser }) => {
  const phone = await openDevice(browser, { time: '2027-03-20T12:00:00+09:00' });
  const answers: Array<() => void> = [];
  const asked: string[] = [];
  await phone.route(API + '/draft-sessions', async route => {
    asked.push((route.request().postDataJSON() as { entryDate: string }).entryDate);
    await new Promise<void>(resolve => { answers.push(resolve); });
    await route.continue();
  });
  await openWriter(phone);
  await body(phone).fill('날짜를 계속 바꾼 글');
  await expect.poll(() => asked).toEqual(['2027-03-20']);
  for (const date of ['2027-03-03', '2027-03-11']) {
    await writerDate(phone).click();
    await pick(phone, date).click();
    await confirmDate(phone);
  }
  answers.shift()!();
  await expect.poll(() => asked).toEqual(['2027-03-20', '2027-03-11']); // the date in between is skipped
  answers.shift()!();
  await phone.clock.runFor(3_000);
  await waitForSync('날짜를 계속 바꾼 글');
  expect((await serverDraft())!.entryDate).toBe('2027-03-11');
  expect(log.filter(l => l.status >= 400)).toEqual([]);

  // Another device sets this draft's session to a different date. This screen still saves to the date it shows.
  const { draftId } = (await serverDraft())!;
  await collection('writingSessions').doc(draftId).update({ entryDate: '2027-03-03' });
  await save(phone).click();
  await expect.poll(() => asked.length).toBe(3);
  await expect(savedScreen(phone)).toHaveCount(0);
  answers.shift()!();
  await expect(savedScreen(phone)).toBeVisible();
  expect((await entries()).map(e => [e.entryDate, e.body])).toEqual([['2027-03-11', '날짜를 계속 바꾼 글']]);
});

test('if another date is chosen while drafts are still being checked, the writer opens with the newest one', async ({ browser }) => {
  const phone = await openDevice(browser, { time: '2027-03-20T12:00:00+09:00' });
  let answer = () => {};
  const held = new Promise<void>(resolve => { answer = resolve; });
  let waiting = false;
  await phone.route(API + '/drafts/new-current*', async route => { waiting = true; await held; await route.continue(); });
  await calendar(phone);
  for (const date of ['2027-03-04', '2027-03-05']) {
    await day(phone, date).click();
    await save(phone).click(); // the + button
    await expect.poll(() => waiting).toBe(true);
  }
  answer();
  await expect(writerDate(phone)).toHaveAttribute('data-value', '2027-03-05');
});

test('without a join time, no date is guessed: new text is kept but not saved, and existing diaries can be read and edited', async ({ browser }) => {
  const phone = await openDevice(browser);
  await writeDiary(phone, '가입 기록이 사라지기 전의 글');
  await lifecycle().delete();
  await phone.reload();
  await openWriter(phone);
  await body(phone).fill('저장할 수 없는 글');
  await expect(phone.getByRole('alert')).toHaveText('지금은 새 일기를 저장할 수 없어요. 작성한 내용은 그대로 있어요.');
  await expect(save(phone)).toBeDisabled();
  await expect.poll(async () => (await slot(phone))?.body).toBe('저장할 수 없는 글');
  await phone.reload();
  await calendar(phone);
  // Today has a diary, so it can be opened, but it cannot be selected for a new one.
  await expect(phone.locator('.home-calendar-day:enabled')).toHaveCount(1);
  await expect(phone.locator('.home-calendar-day[aria-pressed]')).toHaveCount(0);
  await phone.locator('.home-calendar-day:enabled').click();
  await phone.getByRole('button', { name: /가입 기록이 사라지기 전의 글/ }).click();
  await edit(phone);
  await body(phone).fill('고친 글');
  await phone.getByRole('button', { name: '수정 완료' }).click();
  await expect(phone.getByText('수정한 내용을 저장했어요.')).toBeVisible();
  expect([(await entries()).map(e => [e.body, e.revision]), (await lifecycle().get()).exists]).toEqual([[['고친 글', 2]], false]);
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
  await lifecycle().update({ contentEpoch: 2 });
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

test('REAL-01, FIRE-02/05, TRASH-UI: a diary and its reflection come back after the app is closed; delete, restore and purge all go through the server', async ({ browser }) => {
  const phone = await openDevice(browser);
  await writeDiary(phone, '앱을 껐다 켜도 남는 가상 칭찬');
  await phone.context().close(); // the app is closed: nothing stays in memory
  const again = await openDevice(browser);
  await openDiary(again, '앱을 껐다 켜도 남는 가상 칭찬');
  await again.getByRole('button', { name: '오늘의 마음 덧붙이기' }).click();
  await again.getByRole('textbox', { name: '오늘의 마음' }).fill('가상으로 덧붙인 마음');
  await again.getByRole('button', { name: '남기기', exact: true }).click();
  await expect(again.getByRole('textbox', { name: '오늘의 마음' })).toHaveCount(0); // closes only after the server saved it
  await expect(again.getByText('가상으로 덧붙인 마음')).toBeVisible();
  expect((await collection('reflections').get()).docs.map(d => d.data().body)).toEqual(['가상으로 덧붙인 마음']);
  await again.context().close();

  const third = await openDevice(browser);
  await openDiary(third, '앱을 껐다 켜도 남는 가상 칭찬');
  await expect(third.getByText('가상으로 덧붙인 마음')).toBeVisible();
  const sizes = async () => Promise.all(['entries', 'entryIndex', 'reflections', 'trash'].map(async n => (await collection(n).get()).size));
  const deleteShown = async (page: Page) => {
    await page.getByRole('button', { name: '일기 삭제하기' }).click();
    await expect(popup(page)).toContainText('7일 동안');
    await choose(page, '삭제하기');
    await expect(page.getByText('일기를 삭제했어요. 7일 안에 되살릴 수 있어요.')).toBeVisible();
  };
  const openTrash = async (page: Page) => {
    await page.reload();
    await expect(page.getByRole('button', { name: '설정' })).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: '설정' }).click();
    await page.getByRole('button', { name: '기록 관리' }).click();
    await page.getByRole('button', { name: '최근 삭제한 기록' }).click();
  };
  await deleteShown(third);
  expect(await sizes()).toEqual([0, 0, 1, 1]); // the reflection waits in the trash with its diary
  await third.reload();
  await expect(third.getByRole('button', { name: '설정' })).toBeVisible({ timeout: 30_000 });
  await third.getByRole('button', { name: '내가 남긴 칭찬 보기' }).click();
  await expect(third.getByText('앱을 껐다 켜도 남는 가상 칭찬')).toHaveCount(0);

  await openTrash(third);
  await expect(third.getByText('7일 뒤 사라져요')).toBeVisible();
  for (const width of [320, 390, 430]) { // DEV-06: no sideways scrolling, and 44px touch targets
    await third.setViewportSize({ width, height: 800 });
    expect(await third.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${width}px`).toBe(true);
    for (const name of ['되살리기', '바로 지우기']) {
      expect((await third.getByRole('button', { name }).boundingBox())!.height, `${width}px ${name}`).toBeGreaterThanOrEqual(44);
    }
  }
  await third.getByRole('button', { name: '되살리기' }).click();
  await expect(third.getByText('일기를 되살렸어요.')).toBeVisible();
  await expect(third.getByText('최근 삭제한 기록이 없어요.')).toBeVisible();
  expect(await sizes()).toEqual([1, 1, 1, 0]);
  await third.reload();
  await expect(third.getByRole('button', { name: '설정' })).toBeVisible({ timeout: 30_000 });
  await openDiary(third, '앱을 껐다 켜도 남는 가상 칭찬');
  await expect(third.getByText('가상으로 덧붙인 마음')).toBeVisible();

  await deleteShown(third);
  await openTrash(third);
  await third.getByRole('button', { name: '바로 지우기' }).click();
  await choose(third, '바로 지우기');
  await expect(third.getByText('일기를 완전히 지웠어요.')).toBeVisible();
  expect(await sizes()).toEqual([0, 0, 0, 0]);
});

test('REAL-02: a delete that the server refuses leaves the diary on screen and on the server', async ({ browser }) => {
  const phone = await openDevice(browser), tablet = await openDevice(browser);
  await writeDiary(phone, '다른 기기가 고친 가상 칭찬');
  await tablet.reload();
  await openDiary(tablet, '다른 기기가 고친 가상 칭찬');
  await collection('entries').doc((await entries())[0]!.id).update({ revision: 2 }); // edited elsewhere meanwhile
  await tablet.getByRole('button', { name: '일기 삭제하기' }).click();
  await choose(tablet, '삭제하기');
  await expect(tablet.getByText('다른 기기에서 이 일기를 수정했어요. 최신 내용을 확인한 뒤 다시 삭제해 주세요.')).toBeVisible();
  await expect(tablet.getByText('다른 기기가 고친 가상 칭찬')).toBeVisible();
  expect(await entries()).toHaveLength(1);
});

test('REAL-03: the motion setting is saved on the server first and follows the account to a new device', async ({ browser }) => {
  const phone = await openDevice(browser);
  await phone.getByRole('button', { name: '설정' }).click();
  const toggle = phone.getByRole('switch', { name: '작품 움직임 줄이기' });
  await phone.getByText('작품 움직임 줄이기').click(); // changes only after the server saved it
  await expect(toggle).toBeChecked();
  expect((await collection('preferences').doc('current').get()).data()).toMatchObject({ reducedMotion: true, boundaryHour: 0 });
  const tablet = await openDevice(browser);
  await tablet.getByRole('button', { name: '설정' }).click();
  await expect(tablet.getByRole('switch', { name: '작품 움직임 줄이기' })).toBeChecked();
});

test('REAL-04, FIRE-05: "delete all" deletes on the server, starts the app again, and never touches another account', async ({ browser }) => {
  const other = await openDevice(browser, { user: 'B' });
  await writeDiary(other, 'B의 가상 칭찬');
  const phone = await openDevice(browser);
  await writeDiary(phone, '전부 지울 가상 칭찬');
  await phone.getByRole('button', { name: '설정' }).click();
  await phone.getByRole('button', { name: '기록 관리' }).click();
  await phone.getByRole('button', { name: '모든 칭찬일기 삭제' }).click();
  await choose(phone, '계속');
  await phone.getByLabel('확인 문구').fill('모든 기록 삭제');
  await choose(phone, '다음');
  await choose(phone, '모두 삭제하기');
  await expect(phone.getByRole('button', { name: '설정' })).toBeVisible({ timeout: 30_000 }); // started again
  expect([await entries(), (await lifecycle().get()).data()!.contentEpoch, (await entries('B')).map(e => e.body)])
    .toEqual([[], 2, ['B의 가상 칭찬']]);
  await expect.poll(() => storage(phone)).not.toContain('전부 지울');
  await phone.getByRole('button', { name: '내가 남긴 칭찬 보기' }).click();
  await expect(phone.getByText('전부 지울 가상 칭찬')).toHaveCount(0);
});

test('WD-01..10/12, REAL-07, DEL-16/18: the reason is optional, only the last button deletes, and only on the server\'s answer; opening again asks before starting empty', async ({ browser }) => {
  const other = await openDevice(browser, { user: 'B' });
  await writeDiary(other, 'B의 가상 칭찬');
  const phone = await openDevice(browser);
  await writeDiary(phone, '탈퇴로 지울 가상 칭찬');
  const toWithdraw = async () => {
    await phone.getByRole('button', { name: '설정' }).click();
    await phone.getByRole('button', { name: '기록 관리' }).click();
    await phone.getByRole('button', { name: '탈퇴하기' }).click();
  };
  await toWithdraw();
  await expect(phone.getByRole('heading', { name: '다정록을 떠나시는 이유를 알려주세요.' })).toBeVisible();
  const next = phone.getByRole('button', { name: '다음', exact: true }), radios = phone.getByRole('radio');
  await expect(radios).toHaveCount(7);
  await expect(next).toBeDisabled(); // WD-01
  await phone.getByRole('radio', { name: '원하는 기능이 부족해요' }).check();
  await phone.getByRole('radio', { name: '기타' }).check(); // WD-02: one answer at a time
  await expect(phone.getByRole('radio', { name: '원하는 기능이 부족해요' })).not.toBeChecked();
  const detail = phone.getByRole('textbox', { name: '떠나시는 이유' }); // WD-03
  await expect(next).toBeDisabled();
  await detail.fill('   '); // WD-04
  await expect(next).toBeDisabled();
  await detail.fill('가'.repeat(205)); // WD-05
  await expect(detail).toHaveValue('가'.repeat(200));
  await detail.fill('가상의 다른 이유');
  await phone.getByRole('radio', { name: '답변하고 싶지 않아요' }).check(); // WD-06: the typed text is not sent
  await expect(detail).toHaveCount(0);
  await next.click();
  await expect(phone.getByText('삭제한 기록은 다시 가입해도 복구할 수 없어요.')).toBeVisible();
  const confirmPhrase = phone.getByRole('textbox', { name: '탈퇴 확인 문구' });
  await expect(phone.getByRole('button', { name: '탈퇴하기' })).toBeDisabled();
  await confirmPhrase.fill('잘못된 문구');
  await expect(phone.getByRole('button', { name: '탈퇴하기' })).toBeDisabled();
  await confirmPhrase.fill('다정록 탈퇴');
  await expect(phone.getByRole('button', { name: '탈퇴하기' })).toBeEnabled();
  await phone.getByRole('button', { name: '계속 이용하기' }).click(); // WD-08
  await expect.poll(async () => (await lifecycle().get()).data()?.status).toBe('active');
  expect((await entries()).map(e => e.body)).toEqual(['탈퇴로 지울 가상 칭찬']);

  // WD-10: the server cannot be reached. Nothing says it is done.
  await phone.getByRole('button', { name: '탈퇴하기' }).click(); // back on 기록 관리
  await phone.getByRole('button', { name: '사유를 남기지 않고 계속하기' }).click(); // WD-07
  await phone.getByRole('textbox', { name: '탈퇴 확인 문구' }).fill('다정록 탈퇴');
  await phone.route(`${API}/account/withdraw`, route => route.abort());
  await phone.route(`${API}/account`, route => route.abort());
  await phone.getByRole('button', { name: '탈퇴하기' }).click();
  await expect(phone.getByRole('alert')).toContainText('탈퇴하지 못했어요');
  await expect(phone.getByText('탈퇴했어요.')).toHaveCount(0);
  await phone.unroute(`${API}/account/withdraw`);
  await phone.unroute(`${API}/account`);
  await expect(phone.getByRole('textbox', { name: '탈퇴 확인 문구' })).toHaveValue('다정록 탈퇴');
  await phone.getByRole('button', { name: '탈퇴하기' }).click();
  await expect(phone.getByText('탈퇴했어요.')).toBeVisible({ timeout: 30_000 });
  await expect(phone.getByText('탈퇴로 지울 가상 칭찬')).toHaveCount(0);
  expect((await lifecycle().get()).data()).toMatchObject({ status: 'withdrawn', dataDeleted: true });
  expect((await adminDb.collection('withdrawalEvents').get()).docs.map(d => d.data().reasonCode)).toEqual(['skipped']);
  expect(log.filter(l => l.call === 'POST /account/withdraw' && l.status === 200)).toHaveLength(1);
  expect((await adminDb.collection('users').doc('A').listCollections()).length).toBe(0);
  expect((await entries('B')).map(e => e.body)).toEqual(['B의 가상 칭찬']);
  await expect.poll(() => storage(phone)).not.toContain('탈퇴로 지울');
  await phone.context().close();

  // WD-12: the next sign-in is the next generation (tossAuth reads authGenerations; the emulator build is told the ID),
  // and opening the app again never joins by itself.
  expect((await adminDb.collection('authGenerations').doc('A').get()).data()).toEqual({ generation: 1 });
  const reopen = async (user: string) => {
    const context = await browser.newContext();
    contexts.push(context);
    const page = await context.newPage();
    await enterLikeAUser(page);
    await page.goto(`/?emulatorUser=${user}`);
    await expect(page.getByRole('heading', { name: '다정록을 다시 시작할까요?' })).toBeVisible({ timeout: 30_000 });
    return page;
  };
  // A sign-in of the closed account (a token from before) can never start again.
  const stale = await reopen('A');
  await stale.getByRole('button', { name: '새로 시작하기' }).click();
  await expect(stale.getByText('시작하지 못했어요.')).toBeVisible();
  expect((await lifecycle().get()).data()).toMatchObject({ status: 'withdrawn' });
  const again = await reopen('A_g1');
  await again.getByRole('button', { name: '새로 시작하기' }).click();
  await expect(again.getByRole('button', { name: '설정' })).toBeVisible({ timeout: 30_000 });
  await again.getByRole('button', { name: '내가 남긴 칭찬 보기' }).click();
  await expect(again.getByText('아직 남긴 칭찬이 없어요.')).toBeVisible();
  expect((await lifecycle('A_g1').get()).data()).toMatchObject({ status: 'active', ownerEpoch: 1 });
  expect((await lifecycle().get()).data()).toMatchObject({ status: 'withdrawn' });
});


// Opening either legal document from the initial notice is read-only navigation.
// A writer's unsaved text survives; returning to the app resumes the same notice
// without opening a leave-writing dialog or sending any diary content to the server.
test('PRIV-NAV: first-save legal links use the settings in-app pages and back restores notice and draft', async ({ browser }) => {
  server.notice = '2026-12-10';
  const phone = await openDevice(browser);
  await openWriter(phone);
  const draftText = '약관 읽고 돌아와도 그대로 남는 가상 칭찬';
  await body(phone).fill(draftText);
  await save(phone).click();
  const notice = popup(phone);
  await expect(notice).toContainText('내 칭찬을 안전하게 보관할게요.');

  const title = notice.getByRole('heading', { name: '내 칭찬을 안전하게 보관할게요.' });
  const terms = notice.getByRole('button', { name: '이용약관 보기' });
  const size = async (locator: ReturnType<Page['locator']>) => locator.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  expect(await size(title)).toBeGreaterThan(await size(terms));
  expect(await terms.evaluate(el => getComputedStyle(el).fontWeight)).not.toBe('700');
  const initialUrl = phone.url();
  for (const [label, heading] of [
    ['이용약관 보기', '이용약관'], ['개인정보 처리방침 보기', '개인정보 처리방침'],
  ]) {
    await notice.getByRole('button', { name: label }).click();
    await expect(notice).toHaveCount(0);
    await expect(phone.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    await expect(phone.locator('.legal-document')).toBeVisible();
    await expect(phone.getByRole('link', { name: '웹에서 전문 보기' })).toHaveCount(0);
    await expect(phone.getByRole('alertdialog')).toHaveCount(0); // never prompts to abandon unsaved writing
    expect(phone.url()).toBe(initialUrl); // not a Vercel domain, popup or new navigation
    await phone.getByRole('button', { name: '뒤로가기' }).click();
    await expect(body(phone)).toHaveValue(draftText);
    await expect(notice).toContainText('내 칭찬을 안전하게 보관할게요.');
  }
  expect(await entries()).toEqual([]);
  await choose(phone, '확인하고 첫 칭찬 저장하기');
  await expect(savedScreen(phone)).toBeVisible();
  expect((await entries()).map(e => e.body)).toEqual([draftText]);
});

test('PRIV-02/03/05/06/07/08: the privacy notice comes before the first save only, no text reaches the server before it, and a failed confirmation saves nothing', async ({ browser }) => {
  server.notice = 'notice-ui-1';
  const phone = await openDevice(browser);
  await openWriter(phone);
  await body(phone).fill('안내를 보고 저장할 가상 칭찬');
  // PRIV-08: longer than the autosave pause, yet the draft stays on this device only until the notice is confirmed.
  await phone.waitForTimeout(4_000);
  expect(log.filter(l => l.body.includes('안내를 보고'))).toEqual([]);
  expect((await collection('drafts').get()).size).toBe(0);
  await save(phone).click();
  await expect(popup(phone)).toContainText('내 칭찬을 안전하게 보관할게요.');
  // In-app document buttons must work without public URLs; never show draft placeholders.
  await expect(popup(phone).getByRole('button', { name: '이용약관 보기' })).toBeVisible();
  await expect(popup(phone).getByRole('button', { name: '개인정보 처리방침 보기' })).toBeVisible();
  await choose(phone, '닫기'); // PRIV-06
  await expect(body(phone)).toHaveValue('안내를 보고 저장할 가상 칭찬');
  expect(await entries()).toEqual([]);
  await save(phone).click();
  await phone.route(`${API}/account/notice`, route => route.abort()); // PRIV-07
  await choose(phone, '확인하고 첫 칭찬 저장하기');
  await expect(phone.getByText('확인 내용을 저장하지 못했어요.')).toBeVisible();
  expect(await entries()).toEqual([]);
  await phone.unroute(`${API}/account/notice`);
  await choose(phone, '확인하고 첫 칭찬 저장하기');
  await expect(savedScreen(phone)).toBeVisible();
  expect((await lifecycle().get()).data()!.notice).toMatchObject({ version: 'notice-ui-1' }); // PRIV-04
  await phone.getByRole('button', { name: '칭찬 하나 더 남기기' }).click(); // PRIV-05: not again
  await body(phone).fill('두 번째 가상 칭찬');
  await save(phone).click();
  await expect(savedScreen(phone)).toBeVisible();
  expect((await entries()).map(e => e.body)).toEqual(['안내를 보고 저장할 가상 칭찬', '두 번째 가상 칭찬']);
});

/** A fake diary stored the way the server stores it. */
async function seed(id: string, entryDate: string, text: string, user = 'A') {
  const meta = { ownerId: user, entryDate, createdAt: `${entryDate}T03:00:00.000Z`, updatedAt: `${entryDate}T03:00:00.000Z`, revision: 1 };
  await collection('entries', user).doc(id).set({ ...meta, body: text });
  await collection('entryIndex', user).doc(id).set({ ...meta, reflectionCount: 0 });
}
test('FETCH-01/02/03/06/08/12/13: start reads only this month; the calendar, a day, pages, search and a draw each read what they show', async ({ browser }) => {
  await lifecycle().set({ ownerEpoch: 1, contentEpoch: 1, status: 'active', joinedAt: new Date('2026-12-01T00:00:00+09:00') });
  for (let i = 0; i < 40; i++) await seed(`dec${i}`, `2026-12-${String(1 + (i % 28)).padStart(2, '0')}`, `12월 가상 칭찬 ${i}`);
  await seed('jan1', '2027-01-05', '1월 가상 칭찬');
  await seed('feb1', '2027-02-03', '2월 가상 칭찬');
  // Rediscovery already unlocked, so the start does not also record it (one more read, once).
  await collection('preferences').doc('current').set({ ownerId: 'A', boundaryHour: 0, reducedMotion: false,
    rediscoverUnlockedAt: '2026-12-20T00:00:00.000Z', postGoalCopyCounter: 0, revision: 2 });
  const phone = await openDevice(browser, { time: '2027-02-10T12:00:00+09:00' });
  const reads = () => phone.evaluate(() => (window as unknown as { backendReads: () => number }).backendReads());
  // February: its diary and index (2), the count (1), preferences (1), three "seen" marks (3),
  // and the artwork chosen for months that offer several (1, from February 2027 on). Before, every diary and
  // every reflection was read at start: 42 + 1 (no reflections) + 4 = 47.
  expect(await reads()).toBe(8);
  await expect(phone.getByText('1일의 칭찬')).toBeVisible();
  // The calendar of January: dates only, never the text.
  await calendar(phone);
  await phone.getByRole('button', { name: '이전 달' }).click();
  await expect(day(phone, '2027-01-05')).toHaveClass(/has-entry/);
  expect(await reads()).toBe(9);
  await expect(phone.getByText('1월 가상 칭찬')).toHaveCount(0);
  await day(phone, '2027-01-05').click();
  await phone.getByRole('button', { name: '이날의 칭찬 보기' }).click();
  await expect(phone.getByText('1월 가상 칭찬')).toBeVisible();
  expect(await reads()).toBe(11);
  // All diaries: one page of 30 (with the index of its dates), more on request.
  await phone.goto('/?emulatorUser=A');
  await expect(phone.getByRole('button', { name: '설정' })).toBeVisible({ timeout: 30_000 });
  const start = await reads();
  await phone.getByRole('button', { name: '내가 남긴 칭찬 보기' }).click();
  await expect(phone.locator('.archive-base .diary-row')).toHaveCount(30);
  await expect(phone.getByText(/\d+\s*\/\s*\d+개/)).toHaveCount(0); // no count
  // A page of 30 (+1 to know there is more) and the reflection counts not known yet (February's came with the start).
  expect(await reads() - start).toBe(31 + 29);
  await phone.getByRole('button', { name: '더 보기' }).click();
  await expect(phone.locator('.diary-row')).toHaveCount(42);
  // SRCH-01: opening search reads nothing. The server searches; this device reads no diary for it.
  const beforeSearch = await reads();
  await phone.getByRole('button', { name: '칭찬 검색하기' }).click();
  await expect(phone.locator('.archive-search-dim')).toBeVisible();
  expect(await reads()).toBe(beforeSearch);
  expect(log.filter(l => l.call === 'POST /archive/search')).toHaveLength(0);
  const field = phone.getByPlaceholder('칭찬 검색하기');
  await field.fill('가상 칭찬 0');
  await field.press('Enter');
  await expect(phone.locator('.archive-search-results .diary-row')).toHaveCount(1);
  await expect(phone.locator('.archive-search-results .diary-row')).toContainText('12월 가상 칭찬 0');
  expect(await reads()).toBe(beforeSearch);
  expect(log.filter(l => l.call === 'POST /archive/search')).toHaveLength(1);
  // FETCH-08: drawing a diary reads the index (no text) and only the one diary that was picked, then its reflections.
  await phone.goto('/?emulatorUser=A');
  await expect(phone.getByRole('button', { name: '설정' })).toBeVisible({ timeout: 30_000 });
  await phone.evaluate(() => { Math.random = () => 0; });
  const before = await reads();
  await phone.getByRole('button', { name: '꺼내보기', exact: true }).click();
  await phone.getByRole('button', { name: '칭찬 하나 꺼내보기', exact: true }).click();
  await expect(phone.getByText('12월 가상 칭찬 0', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect.poll(async () => await reads() - before).toBe(42 + 1 + 1); // its reflections are read just after the text shows
  // FETCH-09: the next draw reuses that index: only the diary drawn and its reflections.
  const second = await reads();
  await phone.getByRole('button', { name: '닫기', exact: true }).click();
  await phone.getByRole('button', { name: '칭찬 하나 꺼내보기', exact: true }).click();
  await expect(phone.getByText(/^12월 가상 칭찬 [1-9]\d*$/)).toBeVisible({ timeout: 10_000 }); // never the same one twice in a row
  await expect.poll(async () => await reads() - second).toBe(1 + 1);
  // FETCH-07: the collection draws its tiles from the same index; text only for months whose artwork is drawn:
  // December (40) and January (1). February's is not chosen here, so its text is not read.
  const third = await reads();
  await phone.getByRole('button', { name: '도감', exact: true }).click();
  await expect(phone.locator('.month-tile[data-month="2026-12"]')).toContainText('28일의 칭찬');
  await expect(phone.locator('.month-tile[data-month="2027-01"]')).toBeVisible();
  expect(await reads() - third).toBe(40 + 1);
});

/** A fake reflection stored the way the app stores it, with its diary's count. */
test('CHOICE-01: the artwork chosen on one device is the account\'s, before and after a restart, and a second device cannot choose another', async ({ browser }) => {
  await lifecycle().set({ ownerEpoch: 1, contentEpoch: 1, status: 'active', joinedAt: new Date('2027-02-01T00:00:00+09:00') });
  const choices = async () => (await collection('artworkChoices').get()).docs.map(d => [d.id, d.data().artworkKey]);
  const time = '2027-02-10T12:00:00+09:00', art = (page: Page) => page.locator('.home-artwork-stage .artwork-slot');
  const phone = await openDevice(browser, { time }), tablet = await openDevice(browser, { time }); // neither has chosen yet
  const writeAndChoose = async (page: Page, text: string, name: string) => {
    await page.getByRole('button', { name: /남기기$/ }).last().click();
    await body(page).fill(text); await save(page).click();
    await popup(page).getByRole('button', { name, exact: true }).click();
    await choose(page, `${name}에 담아 저장하기`);
    await expect(savedScreen(page)).toBeVisible();
  };
  await writeAndChoose(phone, '전화기에서 쓴 가상 칭찬', '달토끼');
  expect(await choices()).toEqual([['2027-02', '2027-02/moon-rabbit-v1']]);
  await expect(art(phone)).toHaveAttribute('data-artwork-id', '2027-02/moon-rabbit-v1');
  await writeAndChoose(tablet, '태블릿에서 쓴 가상 칭찬', '물망초');
  expect(await choices()).toEqual([['2027-02', '2027-02/moon-rabbit-v1']]);
  await expect(art(tablet)).toHaveAttribute('data-artwork-id', '2027-02/moon-rabbit-v1');
  expect((await entries()).length).toBe(2);
  await phone.goto('/?emulatorUser=A');
  await expect(art(phone)).toHaveAttribute('data-artwork-id', '2027-02/moon-rabbit-v1', { timeout: 30_000 });
});
async function seedNote(id: string, entryId: string, text: string) {
  await collection('reflections').doc(id).set({ ownerId: 'A', entryId, body: text, reflectionDate: '2026-12-20',
    createdAt: '2026-12-20T03:00:00.000Z', updatedAt: '2026-12-20T03:00:00.000Z', revision: 1 });
  await collection('entryIndex').doc(entryId).update({ reflectionCount: 1 });
}
test('SRCH-01/03/07/09/10/14: the server searches; a diary opened from it returns to the same list; own changes and reopening ask the server again; an old answer is never shown', async ({ browser }) => {
  await lifecycle().set({ ownerEpoch: 1, contentEpoch: 1, status: 'active', joinedAt: new Date('2026-12-01T00:00:00+09:00') });
  for (let i = 0; i < 45; i++) await seed(`d${i}`, `2026-12-${String(1 + (i % 28)).padStart(2, '0')}`, `가상 칭찬 ${i}`);
  await seedNote('n1', 'd3', '은하수처럼 반짝인 마음');
  const phone = await openDevice(browser, { time: '2026-12-29T12:00:00+09:00' });
  const reads = () => phone.evaluate(() => (window as unknown as { backendReads: () => number }).backendReads());
  const searches = () => log.filter(l => l.call === 'POST /archive/search').length;
  await phone.getByRole('button', { name: '내가 남긴 칭찬 보기' }).click();
  await expect(phone.locator('.archive-base .diary-row')).toHaveCount(30);
  const start = await reads();
  await phone.getByRole('button', { name: '칭찬 검색하기' }).click();
  const overlay = phone.getByRole('dialog', { name: '칭찬 검색', exact: true }), field = overlay.getByRole('searchbox', { name: '칭찬 검색' });
  const results = overlay.locator('.diary-row'), filter = overlay.getByRole('button', { name: '마음이 담긴 칭찬' });
  expect(searches()).toBe(0);
  // SRCH-03: the filter alone asks the server; d3 is older than the first page.
  await filter.click();
  await expect(results).toHaveCount(1);
  await expect(results.first()).toHaveAttribute('data-entry-id', 'd3');
  await filter.click();
  // SRCH-07: found in a reflection, said so in the row
  await field.fill('은하수');
  await expect(results).toHaveCount(1);
  await expect(results.first().locator('.diary-row__context')).toContainText('덧붙인 마음에서');
  expect(await reads()).toBe(start); // the server read the diaries, not this device
  // SRCH-05: page by cursor, never a count
  await field.fill('가상 칭찬');
  await expect(results).toHaveCount(30);
  await overlay.getByRole('button', { name: '더 보기', exact: true }).click();
  await expect(results).toHaveCount(45);
  await expect(overlay.getByRole('button', { name: '더 보기', exact: true })).toHaveCount(0);
  await expect(overlay.getByText(/칭찬 \d+개|\d+\s*\/\s*\d+개|개 이상/)).toHaveCount(0); // (a reflection badge's "마음 1개" is not a count of results)
  // SRCH-10: a diary opened from search comes back to the same list, without asking again
  const asked = searches();
  const older = (await results.nth(40).locator('.diary-row__untitled').textContent())!; // not on the first page of the list
  await results.nth(40).click();
  await expect(phone.locator('.diary-content, main').getByText(older, { exact: true }).first()).toBeVisible();
  await phone.getByRole('button', { name: '뒤로가기', exact: true }).click();
  await expect(results).toHaveCount(45);
  await expect(results.nth(40)).toBeFocused();
  expect(searches()).toBe(asked);
  // A reflection added from search: the list is searched again on return, with the new reflection.
  await field.fill('은하수');
  await expect(results).toHaveCount(1);
  await results.first().click();
  await phone.getByRole('button', { name: '오늘의 마음 덧붙이기' }).click();
  await phone.getByRole('textbox', { name: '오늘의 마음' }).fill('은하수 두 번째 마음');
  await phone.getByRole('button', { name: '남기기', exact: true }).click();
  await expect(phone.getByRole('textbox', { name: '오늘의 마음' })).toHaveCount(0);
  const beforeReturn = searches();
  await phone.getByRole('button', { name: '뒤로가기', exact: true }).click();
  await expect(results).toHaveCount(1);
  await expect.poll(searches).toBe(beforeReturn + 1);
  await expect(results.first().locator('.diary-row__reflection-count, .diary-reflection-count')).toContainText('2');
  // Another device writes; reopening search asks the server again, so it is found.
  await seed('other', '2026-12-28', '은하수를 본 다른 기기의 가상 칭찬');
  await overlay.getByRole('button', { name: '검색 닫기' }).click();
  await phone.getByRole('button', { name: '칭찬 검색하기' }).click();
  await field.fill('은하수');
  await expect(results).toHaveCount(2);
  await expect(results.first()).toHaveAttribute('data-entry-id', 'other');
  // SRCH-09: an older, slower answer never replaces the newer one
  server.slowSearch = 1_500;
  await field.fill('가상 칭찬 1');
  await field.press('Enter');
  await field.fill('가상 칭찬 2');
  await field.press('Enter');
  await expect(results.first()).toContainText('가상 칭찬 2');
  await expect.poll(() => running, { timeout: 10_000 }).toBe(0); // the slow one has answered
  await expect(results.first()).toContainText('가상 칭찬 2');
  await expect(results.filter({ hasText: '가상 칭찬 1' })).toHaveCount(0);
  // SRCH-13: never in a URL or this device's storage
  expect(log.filter(l => l.call === 'POST /archive/search').every(l => l.body === '')).toBe(true);
  expect(await storage(phone)).not.toContain('은하수');
  expect(phone.url()).not.toContain('%');
});

test('SRCH-04/20/21/22: a month list searches only its month on the server; a diary deleted from the results is gone on return; an account switch during a search never shows the first account\'s answer', async ({ browser }) => {
  await joined('2026-12-01T00:00:00+09:00');
  for (let i = 0; i < 5; i++) await seed(`dec${i}`, `2026-12-${10 + i}`, `12월 눈 가상 칭찬 ${i}`);
  await seed('jan0', '2027-01-05', '1월 눈 가상 칭찬');
  await lifecycle('B').set({ ownerEpoch: 1, contentEpoch: 1, status: 'active', joinedAt: new Date('2026-12-01T00:00:00+09:00') });
  await seed('b0', '2026-12-11', 'B의 눈 가상 칭찬', 'B');
  const phone = await openDevice(browser, { time: '2027-01-10T12:00:00+09:00' });
  const searches = () => log.filter(l => l.call === 'POST /archive/search').length;
  // SRCH-04 on screen: December's list searches December only, on the server.
  await calendar(phone);
  await showMonth(phone, '2026년 12월');
  await phone.getByRole('button', { name: '이달의 칭찬 보기' }).click();
  await phone.getByRole('button', { name: '칭찬 검색하기' }).click();
  const overlay = phone.getByRole('dialog', { name: '칭찬 검색', exact: true }), field = overlay.getByRole('searchbox', { name: '칭찬 검색' });
  const results = overlay.locator('.diary-row');
  await field.fill('눈');
  await expect(results).toHaveCount(5);
  expect(await results.evaluateAll(rows => rows.map(row => row.getAttribute('data-entry-id')))).toEqual(['dec4', 'dec3', 'dec2', 'dec1', 'dec0']);
  expect(searches()).toBe(1);
  // SRCH-20: delete a diary opened from the results; back in the same search, asked again, without it.
  await results.nth(2).click();
  await expect(phone.getByText('12월 눈 가상 칭찬 2', { exact: true }).first()).toBeVisible();
  await phone.getByRole('button', { name: '일기 삭제하기' }).click();
  await choose(phone, '삭제하기');
  await expect(phone.getByText('일기를 삭제했어요. 7일 안에 되살릴 수 있어요.')).toBeVisible();
  await expect(overlay).toBeVisible();
  await expect(results).toHaveCount(4);
  await expect(overlay.locator('.diary-row[data-entry-id="dec2"]')).toHaveCount(0);
  expect(searches()).toBe(2);
  expect((await collection('trash').doc('dec2').get()).exists).toBe(true);
  // SRCH-21: a search still on its way when the account changes. B's screen, from its first frame, never shows A's text.
  await overlay.getByRole('button', { name: '검색 닫기' }).click();
  server.slowSearch = 1_500;
  await field.waitFor({ state: 'detached' });
  await phone.getByRole('button', { name: '칭찬 검색하기' }).click();
  await field.fill('가상 칭찬');
  await field.press('Enter');
  await expect.poll(() => running).toBeGreaterThan(0);
  await phone.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    new MutationObserver(() => { seen.push(document.documentElement.textContent ?? ''); }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  await phone.evaluate(async () => {
    history.replaceState(null, '', '/?emulatorUser=B');
    await (window as unknown as { emulatorSignIn: (uid: string) => Promise<unknown> }).emulatorSignIn('B');
  }).catch(() => 'reloaded');
  await expect(phone.getByRole('button', { name: '설정' })).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => running, { timeout: 10_000 }).toBe(0); // A's slow answer has come back
  await phone.getByRole('button', { name: '내가 남긴 칭찬 보기' }).click();
  await phone.getByRole('button', { name: '칭찬 검색하기' }).click();
  await field.fill('눈');
  await expect(results).toHaveCount(1);
  await expect(results.first()).toHaveAttribute('data-entry-id', 'b0');
  const seen = await phone.evaluate(() => (window as unknown as { seen?: string[] }).seen ?? []);
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.some(text => text.includes('12월 눈') || text.includes('1월 눈'))).toBe(false);
  expect(await storage(phone)).not.toContain('눈 가상');
});

test('REDISC-01..08: opening the draw reads nothing; a draw reads the text-free index once, then only the diary drawn; own saves, deletes and restores refresh the candidates; a diary deleted elsewhere is never shown', async ({ browser }) => {
  test.setTimeout(240_000);
  await joined('2026-12-01T00:00:00+09:00');
  for (let i = 0; i < 12; i++) await seed(`d${String(i).padStart(2, '0')}`, `2026-12-${String(1 + i).padStart(2, '0')}`, `가상 쪽지 ${i}`);
  await seedNote('n1', 'd05', '쪽지에 덧붙인 가상 마음 하나');
  await seedNote('n2', 'd05', '쪽지에 덧붙인 가상 마음 둘');
  await collection('preferences').doc('current').set({ ownerId: 'A', boundaryHour: 0, reducedMotion: true,
    rediscoverUnlockedAt: '2026-12-12T00:00:00.000Z', postGoalCopyCounter: 0, revision: 2 });
  // January: December's diaries are not read at start, so reading the drawn one shows in the counts.
  const phone = await openDevice(browser, { time: '2027-01-20T12:00:00+09:00' });
  const reads = () => phone.evaluate(() => (window as unknown as { backendReads: () => number }).backendReads());
  // The candidates are the index in its query order (date, then ID): d00 … d11. r picks pool[floor(r * pool.length)].
  const pickWith = (r: number) => phone.evaluate(value => { Math.random = () => value; }, r);
  const drawButton = phone.getByRole('button', { name: '칭찬 하나 꺼내보기', exact: true });
  const drawAndRead = async (r: number, text: string) => {
    await pickWith(r);
    const before = await reads();
    await drawButton.click();
    await expect(phone.getByText(text, { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect.poll(async () => (await reads()) - before, { timeout: 5_000 }).toBeGreaterThan(0);
    await phone.waitForTimeout(300); // reflections of the drawn diary (counted once)
    const spent = (await reads()) - before;
    await phone.getByRole('button', { name: '닫기', exact: true }).click();
    return spent;
  };
  const openDraw = async () => {
    const before = await reads();
    await phone.getByRole('button', { name: '꺼내보기', exact: true }).click();
    await expect(drawButton).toBeVisible();
    return (await reads()) - before;
  };
  const home = async () => {
    const tab = phone.getByRole('button', { name: '홈', exact: true });
    for (let i = 0; i < 5 && !await tab.isVisible(); i++) await phone.getByRole('button', { name: '뒤로가기', exact: true }).click();
    await tab.click();
  };
  // REDISC-01: opening the draw screen reads nothing.
  expect(await openDraw()).toBe(0);
  // REDISC-02/04/08: the first draw reads the 12 index documents (no text), the one diary drawn and its reflections.
  expect(await drawAndRead(0, '가상 쪽지 0')).toBe(12 + 1 + 1);
  // REDISC-03/08: the next draw reuses the index: only the diary drawn (d05, the previous one excluded) and its 2 reflections.
  expect(await drawAndRead(4.5 / 11, '가상 쪽지 5')).toBe(1 + 2);
  await expect(phone.getByText('쪽지에 덧붙인 가상 마음 둘')).toHaveCount(0); // closed again
  // REDISC-06: d07 is deleted on another device while this index is cached. Its text is never shown: the index is read
  // again and the draw picks from what is there now (d05 still excluded: d00…d04, d06, d08…d11).
  for (const name of ['entries', 'entryIndex']) await collection(name).doc('d07').delete();
  const spent = await drawAndRead(6.5 / 11, '가상 쪽지 6'); // position 5 of the 10 left
  await expect(phone.getByText('가상 쪽지 7', { exact: true })).toHaveCount(0);
  expect(spent).toBe(1 + 11 + 1 + 1); // the missing diary, the index again, the diary drawn, its reflections
  // REDISC-05: a diary saved here is a candidate at once (it is the newest, so the last of the pool).
  await home();
  await writeDiary(phone, '새로 남긴 가상 쪽지');
  await openDraw();
  expect(await drawAndRead(0.999, '새로 남긴 가상 쪽지')).toBe(12 + 1); // index again; its text is already here
  // Deleted here: no longer a candidate.
  await home();
  await openDiary(phone, '새로 남긴 가상 쪽지');
  await phone.getByRole('button', { name: '일기 삭제하기' }).click();
  await choose(phone, '삭제하기');
  await expect(phone.getByText('일기를 삭제했어요. 7일 안에 되살릴 수 있어요.')).toBeVisible();
  await home();
  await openDraw();
  expect(await drawAndRead(0.999, '가상 쪽지 11')).toBe(11 + 1); // the index again; its text came with the list opened above
  // Restored here: a candidate again.
  await home();
  await phone.getByRole('button', { name: '설정' }).click();
  await phone.getByRole('button', { name: '기록 관리' }).click();
  await phone.getByRole('button', { name: '최근 삭제한 기록' }).click();
  await phone.getByRole('button', { name: '되살리기' }).first().click();
  await expect(phone.getByText('일기를 되살렸어요.')).toBeVisible();
  await home();
  await openDraw();
  expect(await drawAndRead(0.999, '새로 남긴 가상 쪽지')).toBeGreaterThanOrEqual(12);
});

test('REDISC-09: after an account switch the draw reads only the new account\'s index; the old index and text never reach its screen', async ({ browser }) => {
  for (const user of ['A', 'B']) {
    await lifecycle(user).set({ ownerEpoch: 1, contentEpoch: 1, status: 'active', joinedAt: new Date('2026-12-01T00:00:00+09:00') });
    await collection('preferences', user).doc('current').set({ ownerId: user, boundaryHour: 0, reducedMotion: true,
      rediscoverUnlockedAt: '2026-12-12T00:00:00.000Z', postGoalCopyCounter: 0, revision: 2 });
  }
  for (let i = 0; i < 6; i++) await seed(`a${i}`, `2026-12-0${1 + i}`, `A의 가상 쪽지 ${i}`);
  await seed('b0', '2026-12-03', 'B의 가상 쪽지', 'B');
  const phone = await openDevice(browser, { time: '2027-01-20T12:00:00+09:00' });
  const reads = () => phone.evaluate(() => (window as unknown as { backendReads: () => number }).backendReads());
  await phone.getByRole('button', { name: '꺼내보기', exact: true }).click();
  await phone.evaluate(() => { Math.random = () => 0; });
  await phone.getByRole('button', { name: '칭찬 하나 꺼내보기', exact: true }).click();
  await expect(phone.getByText('A의 가상 쪽지 0', { exact: true })).toBeVisible({ timeout: 10_000 });
  await phone.getByRole('button', { name: '닫기', exact: true }).click();
  // B signs in on the same device. Everything B's page shows from its first frame is recorded.
  await phone.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    new MutationObserver(() => { seen.push(document.documentElement.textContent ?? ''); }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  await phone.evaluate(async () => {
    history.replaceState(null, '', '/?emulatorUser=B');
    await (window as unknown as { emulatorSignIn: (uid: string) => Promise<unknown> }).emulatorSignIn('B');
  }).catch(() => 'reloaded');
  await expect(phone.getByRole('button', { name: '설정' })).toBeVisible({ timeout: 30_000 });
  await phone.getByRole('button', { name: '꺼내보기', exact: true }).click();
  await phone.evaluate(() => { Math.random = () => 0; });
  const before = await reads();
  await phone.getByRole('button', { name: '칭찬 하나 꺼내보기', exact: true }).click();
  await expect(phone.getByText('B의 가상 쪽지', { exact: true })).toBeVisible({ timeout: 10_000 });
  await phone.waitForTimeout(300);
  expect(await reads() - before).toBe(1 + 1 + 1); // B's index (1), B's diary, its reflections: A's cached index is gone
  const seen = await phone.evaluate(() => (window as unknown as { seen?: string[] }).seen ?? []);
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.some(text => text.includes('A의 가상'))).toBe(false);
  expect(await storage(phone)).not.toContain('A의 가상');
});

test('REDISC-10 @perf: reads, bytes and time of a draw for 10, 100, 1,000 and 5,000 diaries (emulator and Chromium on this PC, not a bill or a phone)', async ({ browser }) => {
  test.setTimeout(1_800_000);
  const rows: string[] = [];
  for (const n of [10, 100, 1_000, 5_000]) {
    const reset = await fetch(`http://${host}:${port}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
    expect(reset.ok).toBe(true);
    await joined('2026-12-01T00:00:00+09:00');
    await collection('preferences').doc('current').set({ ownerId: 'A', boundaryHour: 0, reducedMotion: true,
      rediscoverUnlockedAt: '2026-12-12T00:00:00.000Z', postGoalCopyCounter: 0, revision: 2 });
    // December, many a day; about 200 letters each (a typical entry is shorter). Every 10th has one reflection.
    const user = adminDb.collection('users').doc('A');
    for (let start = 0; start < n; start += 400) {
      const batch = adminDb.batch();
      for (let i = start; i < Math.min(n, start + 400); i++) {
        const id = `p${String(i).padStart(5, '0')}`, day = `2026-12-${String(1 + (i % 31)).padStart(2, '0')}`;
        const meta = { ownerId: 'A', entryDate: day, createdAt: `${day}T03:${String(i % 60).padStart(2, '0')}:00.000Z`, updatedAt: `${day}T03:00:00.000Z`, revision: 1 };
        batch.set(user.collection('entries').doc(id), { ...meta, body: `가상 쪽지 ${i} ` + '오늘도 나에게 다정한 말을 건넸다. '.repeat(10) });
        batch.set(user.collection('entryIndex').doc(id), { ...meta, reflectionCount: i % 10 === 0 ? 1 : 0 });
        if (i % 10 === 0) batch.set(user.collection('reflections').doc(`${id}n`), { ownerId: 'A', entryId: id, body: '가상 마음', reflectionDate: '2026-12-20',
          createdAt: '2026-12-20T03:00:00.000Z', updatedAt: '2026-12-20T03:00:00.000Z', revision: 1 });
      }
      await batch.commit();
    }
    const phone = await openDevice(browser, { time: '2027-01-20T12:00:00+09:00' });
    const reads = () => phone.evaluate(() => (window as unknown as { backendReads: () => number }).backendReads());
    // Bytes the page received from the Firestore emulator (uncompressed, local): Chrome's own network counter.
    const cdp = await phone.context().newCDPSession(phone);
    const urls = new Map<string, string>();
    let bytes = 0;
    cdp.on('Network.requestWillBeSent', e => urls.set(e.requestId, e.request.url));
    cdp.on('Network.dataReceived', e => { if (urls.get(e.requestId)?.includes(`:${port}/`)) bytes += e.encodedDataLength || e.dataLength; });
    await cdp.send('Network.enable');
    // Started again with the counter on: Firestore keeps one long connection that would otherwise go uncounted.
    await phone.reload();
    await expect(phone.getByRole('button', { name: '설정' })).toBeVisible({ timeout: 30_000 });
    await phone.getByRole('button', { name: '꺼내보기', exact: true }).click();
    const draw = async (r: number) => {
      await phone.evaluate(value => { Math.random = () => value; }, r);
      const [r0, b0, t0] = [await reads(), bytes, Date.now()];
      await phone.getByRole('button', { name: '칭찬 하나 꺼내보기', exact: true }).click();
      await expect(phone.locator('.diary-content, main').getByText(/^가상 쪽지 \d+ /).first()).toBeVisible({ timeout: 60_000 });
      const ms = Date.now() - t0;
      await phone.waitForTimeout(500); // the reflections of the drawn diary
      const result = { reads: (await reads()) - r0, kb: ((bytes - b0) / 1024).toFixed(1), ms };
      await phone.getByRole('button', { name: '닫기', exact: true }).click();
      return result;
    };
    const first = await draw(0.37), second = await draw(0.71);
    // A save here empties the index cache: the next draw reads the index again (the new diary's text is already here).
    await phone.getByRole('button', { name: '홈', exact: true }).click();
    await writeDiary(phone, '측정용 새 가상 쪽지');
    await phone.getByRole('button', { name: '꺼내보기', exact: true }).click();
    const third = await draw(0.37);
    for (const [label, m] of [['첫 꺼내보기', first], ['두 번째(캐시)', second], ['저장 뒤', third]] as const) {
      rows.push(`| ${n} | ${label} | ${m.reads} | ${m.kb} | ${m.ms} |`);
      console.log(rows.at(-1));
    }
    await cdp.detach();
    await phone.context().close();
  }
  console.log(['| 일기 | 경우 | 읽기 | 받은 KB | 누르고 본문까지 ms |', '|---|---|---|---|---|', ...rows].join('\n'));
});

test('INTRO-07: the first visit belongs to the account on the server, never to the device', async ({ browser }) => {
  const open = async (user: string) => {
    const context = await browser.newContext();
    contexts.push(context);
    const page = await context.newPage();
    await page.emulateMedia({ reducedMotion: 'reduce' }); // moves only when the user taps
    server.offset = Date.parse('2026-12-10T12:00:00+09:00') - Date.now();
    await page.clock.install({ time: new Date('2026-12-10T12:00:00+09:00') });
    await page.goto(`/?emulatorUser=${user}`);
    return page;
  };
  const entry = (page: Page) => page.getByRole('dialog', { name: '다정록 첫 만남' });
  const first = await open('C');
  await expect(entry(first)).toHaveAttribute('data-entry-scenario', 'first', { timeout: 30_000 });
  await entry(first).getByRole('button', { name: '다음' }).click();
  await entry(first).getByRole('button', { name: '홈으로' }).click();
  await first.getByRole('button', { name: '첫 칭찬 안내 닫기' }).click();
  await expect.poll(async () => (await collection('artworkSeen', 'C').get()).docs.map(d => d.id).sort())
    .toEqual(['2026-12__entry-intro', '2026-12__first-visit', '2026-12__home-hint']);
  expect(await storage(first)).not.toContain('sandbox-visit');

  const secondDevice = await open('C');
  await expect(entry(secondDevice)).toHaveAttribute('data-entry-scenario', 'empty-return', { timeout: 30_000 });
  await entry(secondDevice).getByRole('button', { name: '홈으로' }).click();
  await expect(secondDevice.getByRole('button', { name: '첫 칭찬 안내 닫기' })).toHaveCount(0);
  const someoneElse = await open('D');
  await expect(entry(someoneElse)).toHaveAttribute('data-entry-scenario', 'first', { timeout: 30_000 });
});

test('the day boundary is saved on the server before it is used', async ({ browser }) => {
  const phone = await openDevice(browser, { time: '2026-12-10T01:30:00+09:00' });
  await phone.getByRole('button', { name: '설정' }).click();
  await phone.getByRole('button', { name: /하루가 바뀌는 시간/ }).click();
  await phone.getByText('오전 3:00').click();
  await phone.getByRole('button', { name: '저장하기' }).click(); // applied only when saved (settings boundary sheet)
  await expect(phone.getByText('하루가 바뀌는 시간을 변경했어요.')).toBeVisible();
  expect((await collection('preferences').doc('current').get()).data()!.boundaryHour).toBe(3);
  expect((await lifecycle().get()).data()!.artworkClosedBefore).toBe('2026-12'); // through the server, which closes months
  await phone.reload();
  await openWriter(phone);
  await body(phone).fill('새벽에 쓴 글');
  await save(phone).click();
  await expect(savedScreen(phone)).toBeVisible();
  expect((await entries()).map(e => e.entryDate)).toEqual(['2026-12-09']);
});

test('RATE-04: "too many requests" keeps the text, asks to try again later, and the next try saves it once', async ({ browser }) => {
  const phone = await openDevice(browser);
  await openWriter(phone);
  await body(phone).fill('잠시 뒤에 저장할 가상 칭찬');
  server.busy = 4; // more than the automatic retries of one save
  await save(phone).click();
  await expect(phone.getByText('잠시 후 다시 저장해 주세요')).toBeVisible();
  await expect(body(phone)).toHaveValue('잠시 뒤에 저장할 가상 칭찬');
  await expect(savedScreen(phone)).toHaveCount(0);
  expect(await entries()).toEqual([]);
  server.busy = 0;
  await save(phone).click();
  await expect(savedScreen(phone)).toBeVisible();
  expect((await entries()).map(e => e.body)).toEqual(['잠시 뒤에 저장할 가상 칭찬']);
});

test('FETCH-11: a slow read says it is loading, a failed one offers to try again; neither looks like "no diaries"', async ({ browser }) => {
  await lifecycle().set({ ownerEpoch: 1, contentEpoch: 1, status: 'active', joinedAt: new Date('2026-12-01T00:00:00+09:00') });
  await seed('old', '2026-12-05', '12월의 가상 칭찬');
  const phone = await openDevice(browser, { time: '2027-02-10T12:00:00+09:00' });
  // The database answers slowly, then not at all (offline).
  await phone.route('http://127.0.0.1:8080/**', async route => { await new Promise(resolve => setTimeout(resolve, 2_000)); await route.abort(); });
  await phone.getByRole('button', { name: '내가 남긴 칭찬 보기' }).click();
  await expect(phone.getByRole('status')).toContainText('기록을 불러오고 있어요');
  await expect(phone.getByText('기록을 불러오지 못했어요')).toBeVisible({ timeout: 30_000 });
  await expect(phone.getByText('아직 남긴 칭찬이 없어요.')).toHaveCount(0);
  await phone.unroute('http://127.0.0.1:8080/**');
  await phone.getByRole('button', { name: '다시 불러오기' }).click();
  await expect(phone.getByText('12월의 가상 칭찬')).toBeVisible({ timeout: 30_000 });
});

/* ENTRY: the whole way in, on the real app and the real sign-in path (emulators). 2026-12-08 phone report: the private
 * real-server bundle showed "기록을 불러오고 있어요." on a dark screen BEFORE the brand splash, because the splash lived inside
 * the app, which only started after sign-in and the first reads. Every frame is recorded from the first one. */
type Step = { at: number; state: string };
async function openRecorded(browser: Browser, user: string, time: string, { motion = false, timezoneId }: { motion?: boolean; timezoneId?: string } = {}) {
  const context = await browser.newContext({ reducedMotion: motion ? 'no-preference' : 'reduce', ...(timezoneId ? { timezoneId } : {}) });
  contexts.push(context);
  const page = await context.newPage();
  server.offset = Date.parse(time) - Date.now(); // the app's dates come from the server's clock
  await page.addInitScript(() => {
    const steps: Array<{ at: number; state: string }> = [];
    (window as unknown as { __entrySteps: typeof steps }).__entrySteps = steps;
    const visible = (e: Element | null) => Boolean(e && (e as HTMLElement).getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
    const read = () => {
      const boot = document.getElementById('boot-splash');
      const entry = document.querySelector('.entry-experience');
      if (boot) return visible(boot.querySelector('.boot-splash__status')) ? 'brand+loading' : 'brand';
      if (entry) return `entry:${entry.getAttribute('data-entry-scenario')}:${entry.getAttribute('data-entry-phase')}`;
      if (document.querySelector('[role=alert]')?.textContent?.includes('연결하지 못했어요')) return 'error';
      if ([...document.querySelectorAll('[role=status]')].some(e => e.textContent?.includes('기록을 불러오고 있어요') && visible(e))) return 'loading';
      if (document.querySelector('.bottom-navigation')) return 'home';
      return 'blank';
    };
    const sample = () => {
      const state = read();
      if (steps.at(-1)?.state !== state) steps.push({ at: Math.round(performance.now()), state });
      requestAnimationFrame(sample);
    };
    // The script runs after parsing, before any frame of the app; the brand screen is already in the document.
    document.addEventListener('DOMContentLoaded', sample, { once: true });
  });
  await page.goto(`/?emulatorUser=${user}`);
  return page;
}
const steps = (page: Page) => page.evaluate(() => (window as unknown as { __entrySteps: Step[] }).__entrySteps);
const states = async (page: Page) => [...new Set((await steps(page)).map(s => s.state))];
const entryDialog = (page: Page) => page.getByRole('dialog', { name: '다정록 첫 만남' });
const seenKeys = async (user: string) => (await collection('artworkSeen', user).get()).docs.map(d => d.id).sort();
const seen = (user: string, keys: string[]) => Promise.all(keys.map(key => collection('artworkSeen', user).doc(key.replace('/', '__'))
  .set({ ownerId: user, artworkKey: key, seenAt: '2026-12-05T03:00:00.000Z' })));
const shots = 'docs/qa/entry-2026-12-08';

test('ENTRY-01 (P0): a new account sees the brand first, then the service introduction with the December artwork, then home', async ({ browser }) => {
  server.slowAccount = 6_000; // a slow Toss sign-in / account check
  const page = await openRecorded(browser, 'N1', '2026-12-10T12:00:00+09:00', { motion: true });
  await expect(page.locator('#boot-splash')).toBeVisible();
  await page.screenshot({ path: `${shots}/01-first-paint-brand.png` });
  await expect(page.locator('#boot-splash .boot-splash__status')).toBeVisible({ timeout: 5_000 }); // still loading: said under the brand
  await page.screenshot({ path: `${shots}/02-slow-sign-in-brand-loading.png` });
  await expect(entryDialog(page)).toHaveAttribute('data-entry-scenario', 'first', { timeout: 30_000 });
  await expect(entryDialog(page).getByText('매달 하나의 작품이 돼요.')).toBeVisible({ timeout: 5_000 });
  await page.screenshot({ path: `${shots}/03-first-intro.png` });
  await expect(entryDialog(page).getByRole('heading', { name: '12월의 눈꽃' })).toBeVisible({ timeout: 6_000 });
  await expect(entryDialog(page)).toHaveAttribute('data-entry-phase', 'hold', { timeout: 6_000 });
  await page.screenshot({ path: `${shots}/04-first-december-artwork.png` });
  await expect(entryDialog(page)).toHaveCount(0, { timeout: 8_000 });
  await expect(page.getByText('오늘의 작은 칭찬부터 시작해요.')).toBeVisible();
  await expect(page.getByRole('button', { name: '첫 칭찬 남기기' })).toBeVisible(); // the first-visit name of the write button
  await page.screenshot({ path: `${shots}/05-first-home.png` });

  const list = await states(page);
  console.log('ENTRY-01 frames:', JSON.stringify(await steps(page)));
  // The brand is the first frame. Nothing else comes before the app's own splash: no loading screen, no blank screen.
  expect(list[0]).toBe('brand');
  // The splash's own brand step may last no frame at all: the brand was already shown for longer than it.
  expect(list.filter(x => x !== 'entry:first:brand')).toEqual(['brand', 'brand+loading', 'entry:first:intro', 'entry:first:reveal',
    'entry:first:gather', 'entry:first:hold', 'entry:first:fade', 'home']);
  // The brand was already on screen for the whole sign-in: the splash does not start its time again.
  const s = await steps(page), mounted = s.find(x => x.state.startsWith('entry:'))!.at, intro = s.find(x => x.state === 'entry:first:intro')!.at;
  expect(intro - mounted).toBeLessThan(400);
  expect(await seenKeys('N1')).toEqual(['2026-12__entry-intro', '2026-12__first-visit']);

  // The first-write path is the ordinary writer.
  await page.getByRole('button', { name: '첫 칭찬 남기기' }).click();
  await expect(page.getByRole('textbox', { name: '나에게 남길 칭찬' })).toBeVisible();
});

test('ENTRY-02: the next start in the same month is brand then home, never the introduction again (also with many diaries and after the app returns from the background)', async ({ browser }) => {
  await joined('2026-12-02T03:00:00.000Z');
  await seen('A', ['2026-12/first-visit', '2026-12/home-hint', '2026-12/entry-intro']);
  for (let i = 1; i <= 30; i++) await seed(`many${i}`, `2026-12-${String(Math.min(i, 9)).padStart(2, '0')}`, `가상 칭찬 ${i}`);
  const page = await openRecorded(browser, 'A', '2026-12-10T12:00:00+09:00', { motion: true });
  await expect(page.locator('.bottom-navigation')).toBeVisible({ timeout: 30_000 });
  await expect(entryDialog(page)).toHaveCount(0);
  const list = await states(page);
  console.log('ENTRY-02 frames:', JSON.stringify(await steps(page)));
  expect(list[0]).toBe('brand');
  expect(list.filter(x => x !== 'brand' && x !== 'brand+loading')).toEqual(['entry:return:brand', 'home']);
  // No added wait: the short brand ends 0.8 s after the brand FIRST appeared, or at once if sign-in took longer.
  const s = await steps(page), brandAt = s[0]!.at, mounted = s.find(x => x.state.startsWith('entry:'))!.at, home = s.find(x => x.state === 'home')!.at;
  expect(home - mounted).toBeLessThanOrEqual(Math.max(0, 800 - (mounted - brandAt)) + 300);
  expect(await page.getByText('매달 하나의 작품이 돼요.').count()).toBe(0);

  // Back from the background: nothing starts again.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
  });
  await page.waitForTimeout(1_000);
  await expect(entryDialog(page)).toHaveCount(0);
  await expect(page.locator('#boot-splash')).toHaveCount(0);
  // A restart (the app closed and opened again) is the same as the first check above.
  await page.reload();
  await expect(page.locator('.bottom-navigation')).toBeVisible({ timeout: 30_000 });
  expect((await states(page)).filter(x => x.startsWith('entry:'))).toEqual(['entry:return:brand']);
});

test('ENTRY-03: a December member\'s first January start introduces January\'s artwork, not the service again, and only once', async ({ browser }) => {
  await joined('2026-12-05T03:00:00.000Z');
  await seen('A', ['2026-12/first-visit', '2026-12/home-hint', '2026-12/entry-intro']);
  await seed('dec1', '2026-12-20', '12월에 남긴 가상 칭찬');
  const page = await openRecorded(browser, 'A', '2027-01-02T12:00:00+09:00');
  await expect(entryDialog(page)).toHaveAttribute('data-entry-scenario', 'new-month', { timeout: 30_000 });
  await expect(entryDialog(page)).toHaveAttribute('data-artwork-supported', 'true');
  await entryDialog(page).getByRole('button', { name: '다음' }).click();
  await expect(entryDialog(page).getByRole('heading', { name: '붉은 양과 해' })).toBeVisible();
  await page.screenshot({ path: `${shots}/06-january-new-month.png` });
  await expect(entryDialog(page).getByText('매달 하나의 작품이 돼요.')).toHaveCount(0);
  await entryDialog(page).getByRole('button', { name: '홈으로' }).click();
  await expect(page.locator('.bottom-navigation')).toBeVisible();
  await expect.poll(() => seenKeys('A')).toEqual(['2026-12__entry-intro', '2026-12__first-visit', '2026-12__home-hint', '2027-01__entry-intro']);
  expect((await entries()).map(e => [e.id, e.body])).toEqual([['dec1', '12월에 남긴 가상 칭찬']]);
  expect((await states(page))[0]).toBe('brand');
});

test("ENTRY-04: the month to introduce follows the app's own day (00:00, or 03:00 if chosen), in Korean time on any device clock", async ({ browser }) => {
  await joined('2026-12-05T03:00:00.000Z');
  await seen('A', ['2026-12/first-visit', '2026-12/home-hint', '2026-12/entry-intro']);
  const boundary = (hour: number) => collection('preferences').doc('current')
    .set({ ownerId: 'A', boundaryHour: hour, reducedMotion: false, rediscoverUnlockedAt: null, postGoalCopyCounter: 0, revision: 1 });
  const scenarioAt = async (time: string) => {
    const page = await openRecorded(browser, 'A', time, { timezoneId: 'America/Los_Angeles' });
    await expect(entryDialog(page)).toBeVisible({ timeout: 30_000 });
    return entryDialog(page).getAttribute('data-entry-scenario');
  };
  // The day changes at 03:00: 1 January 02:00 is still 31 December, so December is still the month on screen.
  await boundary(3);
  expect(await scenarioAt('2027-01-01T02:00:00+09:00')).toMatch(/^(empty-)?return$/);
  expect(await scenarioAt('2027-01-01T03:30:00+09:00')).toBe('new-month');
  // The day changes at 00:00: January from 00:00.
  await boundary(0);
  expect(await scenarioAt('2026-12-31T23:50:00+09:00')).toMatch(/^(empty-)?return$/);
  expect(await scenarioAt('2027-01-01T00:10:00+09:00')).toBe('new-month');
  // January has no finished artwork: it is never marked as introduced, the service introduction never comes back.
  expect(await seenKeys('A')).toEqual(['2026-12__entry-intro', '2026-12__first-visit', '2026-12__home-hint']);
});

test('ENTRY-05: when the account check fails, the brand gives way to an error with retry, never to an empty home; nothing is marked seen', async ({ browser }) => {
  server.failAccount = 1;
  const page = await openRecorded(browser, 'N2', '2026-12-10T12:00:00+09:00');
  await expect(page.getByText('연결하지 못했어요.')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#boot-splash')).toHaveCount(0);
  await page.screenshot({ path: `${shots}/07-account-check-failed.png` });
  expect(await states(page)).toEqual(['brand', 'error']);
  expect(await seenKeys('N2')).toEqual([]);
  await page.getByRole('button', { name: '다시 시도' }).click();
  await expect(entryDialog(page)).toHaveAttribute('data-entry-scenario', 'first', { timeout: 30_000 });
  expect((await states(page)).slice(0, 2)).toEqual(['brand', 'error']);
});

test('ENTRY-05b: at no DOM change between the brand and the error screen is the page empty (not only at sampled frames)', async ({ browser }) => {
  server.failAccount = 1;
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  contexts.push(context);
  const page = await context.newPage();
  await page.addInitScript(() => {
    (window as unknown as { __emptyMoments: number }).__emptyMoments = 0;
    new MutationObserver(() => {
      if (document.readyState === 'loading') return; // the brand screen is parsed after #root
      if (!document.getElementById('boot-splash') && !document.querySelector('#root .app-shell, #root .entry-experience')) {
        (window as unknown as { __emptyMoments: number }).__emptyMoments++;
      }
    }).observe(document, { subtree: true, childList: true });
  });
  await page.goto('/?emulatorUser=E5B');
  await expect(page.getByText('연결하지 못했어요.')).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => (window as unknown as { __emptyMoments: number }).__emptyMoments)).toBe(0);
});

test('ENTRY-06: a broken graphics worker does not hold the introduction: it still ends on home by itself', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'no-preference' });
  contexts.push(context);
  await context.route(/snapshotWorker.*\.js/, route => route.abort());
  const page = await context.newPage();
  server.offset = Date.parse('2026-12-10T12:00:00+09:00') - Date.now();
  await page.goto('/?emulatorUser=N3');
  await expect(entryDialog(page)).toHaveAttribute('data-entry-scenario', 'first', { timeout: 30_000 });
  await expect(entryDialog(page)).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('.bottom-navigation')).toBeVisible();
});
