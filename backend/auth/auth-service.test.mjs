/** Local mock Toss server, throwaway certificates and fake users only. This does NOT prove real Toss sign-in works. */
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createAuthService } from './auth-service.mjs';
import { mockCertificate, startMockToss } from './testing/mock-toss.mjs';
import { createTossMtlsExchange } from './toss-mtls-exchange.mjs';

const ORIGIN = 'https://miniapp.example.test';
const PEPPER = 'mock-pepper-used-only-in-this-test-0123456789';
const DAY = 86_400_000;
const clock = { now: Date.now() };
let toss, tokens;

before(async () => { toss = await startMockToss({ now: () => clock.now }); });
after(() => toss.close());
beforeEach(() => { clock.now = Date.now(); tokens = []; generations.clear(); toss.received.length = 0; toss.reply(null); });

const auth = { createCustomToken: async uid => { tokens.push(uid); return `mock-custom-token-for-${uid}`; } };
/** authGenerations/{base uid}, as firebase-admin Firestore would return it. */
const generations = new Map();
const db = { collection: name => ({ doc: id => ({ get: async () => {
  if (generations.get(id) === 'down') throw Error('private database detail');
  return { data: () => name === 'authGenerations' && generations.has(id) ? { generation: generations.get(id) } : undefined };
} }) }) };
const env = (change = {}) => ({
  TOSS_MTLS_CERT: toss.client.cert, TOSS_MTLS_PRIVATE_KEY: toss.client.key,
  AUTH_UID_PEPPER: PEPPER, AUTH_ALLOWED_ORIGINS: ORIGIN, ...change,
});
const service = (change, exchangeOptions) =>
  createAuthService({ env: env(change), auth, db, exchangeOptions: { url: toss.url, ca: toss.ca.cert, ...exchangeOptions } });
const signIn = async (handle, code) => {
  const response = await handle(new Request('https://auth.example.test/session', {
    method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/vnd.dajeongrok+json' }, body: JSON.stringify({ code }),
  }));
  return { status: response.status, retryAfter: response.headers.get('Retry-After'), body: await response.json() };
};
const exchange = (options = {}) => createTossMtlsExchange({
  cert: toss.client.cert, key: toss.client.key, url: toss.url, ca: toss.ca.cert, ...options });

test('code -> mTLS -> verified user -> custom token; the same user keeps one ID, another user gets another', async () => {
  const handle = service();
  const first = await signIn(handle, toss.issueCode('anon-A'));
  assert.equal(first.status, 200);
  assert.deepEqual(Object.keys(first.body).sort(), ['expiresAt', 'token', 'tokenType']);
  assert.equal(first.body.tokenType, 'firebase_custom_token');
  assert.ok(Math.abs(Date.parse(first.body.expiresAt) - Date.now() - 3_600_000) < 60_000);
  await signIn(handle, toss.issueCode('anon-A'));
  await signIn(handle, toss.issueCode('anon-B'));
  assert.match(tokens[0], /^u_[0-9a-f]{64}$/);
  assert.equal(tokens[1], tokens[0]);
  assert.notEqual(tokens[2], tokens[0]);
  assert.equal(JSON.stringify(first.body).includes('anon-A'), false);
  assert.deepEqual(toss.received.map(r => [r.method, r.path, r.client, Object.keys(r.body).join()])[0],
    ['POST', '/api-partner/v1/apps-in-toss/users/anon-key/exchange', 'mock-mini-app', 'code']);
});

test('an expired, reused or unknown code is 401 and never creates a token', async () => {
  const handle = service();
  const expired = toss.issueCode('anon-A'), used = toss.issueCode('anon-A');
  assert.equal((await signIn(handle, used)).status, 200);
  assert.deepEqual(await signIn(handle, used), { status: 401, retryAfter: null, body: { error: 'verification_failed' } });
  assert.equal((await signIn(handle, 'unknown')).status, 401);
  clock.now += 300_000;
  assert.equal((await signIn(handle, expired)).status, 401);
  assert.equal(tokens.length, 1);
});

test('missing secrets stop the server at startup, before any code is sent', () => {
  for (const name of ['TOSS_MTLS_CERT', 'TOSS_MTLS_PRIVATE_KEY']) {
    for (const value of [undefined, '', '  \n']) assert.throws(() => service({ [name]: value }), { code: 'config_missing' });
  }
  for (const value of [undefined, 'too-short']) assert.throws(() => service({ AUTH_UID_PEPPER: value }), /auth_config_pepper/);
  for (const value of [undefined, '', 'http://miniapp.example.test', '*']) assert.throws(() => service({ AUTH_ALLOWED_ORIGINS: value }));
  assert.equal(toss.received.length, 0);
});

test('damaged, mismatched, expired and not-yet-valid certificates are refused, without quoting them', () => {
  const make = options => { const c = mockCertificate({ cn: 'bad', issuer: toss.ca, ...options }); return { cert: c.cert, key: c.key }; };
  const damaged = toss.client.cert.replace(/\n[A-Za-z0-9+/]{20}/, '\n!!');
  const cases = [
    [{ cert: 'not a certificate' }, 'config_invalid'], [{ cert: damaged }, 'config_invalid'], [{ key: 'not a key' }, 'config_invalid'],
    [{ cert: toss.client.key, key: toss.client.cert }, 'config_invalid'], // swapped
    [{ key: mockCertificate({ cn: 'other' }).key }, 'config_mismatch'],
    [make({ from: Date.now() - 2 * DAY, to: Date.now() - DAY }), 'config_expired'],
    [make({ from: Date.now() + DAY, to: Date.now() + 2 * DAY }), 'config_expired'],
    [{ url: 'http://localhost/' }, 'config_invalid'],
  ];
  for (const [options, code] of cases) {
    assert.throws(() => exchange(options), error => {
      assert.deepEqual([error.code, error.message, error.cause], [code, code, undefined]);
      return true;
    });
  }
});

test('a certificate that expires while the server is running stops sign-in', async () => {
  const run = exchange({ now: () => clock.now });
  await run(toss.issueCode('anon-A'));
  clock.now += 2 * DAY;
  await assert.rejects(run('code'), { code: 'config_expired' });
  assert.equal(toss.received.length, 1);
});

test('mTLS works both ways: an untrusted client is rejected, and codes never go to an untrusted server', async () => {
  const stranger = mockCertificate({ cn: 'stranger', issuer: mockCertificate({ cn: 'mock-ca' }) });
  const code = toss.issueCode('anon-A');
  assert.equal((await signIn(service({ TOSS_MTLS_CERT: stranger.cert, TOSS_MTLS_PRIVATE_KEY: stranger.key }), code)).status, 503);
  assert.equal((await signIn(service({}, { ca: undefined }), code)).status, 503);
  assert.deepEqual([toss.received.length, tokens.length], [0, 0]);
  assert.equal((await signIn(service(), code)).status, 200); // the code was never used
});

test('only HTTP 200 + SUCCESS + anonKey signs in; every other Toss answer fails without a retry', async t => {
  const json = (status, value, headers = {}) => (_request, response) => {
    response.writeHead(status, { 'Content-Type': 'application/json', ...headers });
    response.end(typeof value === 'string' ? value : JSON.stringify(value));
  };
  const success = { resultType: 'SUCCESS', success: { anonKey: 'anon-A' } };
  const cases = {
    'other FAIL code': json(200, { resultType: 'FAIL', error: { errorCode: '9999', reason: 'private reason' } }),
    'FAIL that also has a key': json(200, { ...success, resultType: 'FAIL' }),
    'other resultType': json(200, { ...success, resultType: 'INTERNAL_ERROR' }),
    'no resultType': json(200, { success: success.success }),
    'SUCCESS without a key': json(200, { resultType: 'SUCCESS', success: {} }),
    'SUCCESS with a blank key': json(200, { resultType: 'SUCCESS', success: { anonKey: ' ' } }),
    'SUCCESS with a non-text key': json(200, { resultType: 'SUCCESS', success: { anonKey: { $ne: '' } } }),
    'null': json(200, 'null'), 'not JSON': json(200, '<html>'), 'HTTP 400': json(400, success), 'HTTP 500': json(500, success),
    'redirect': json(302, success, { Location: toss.url }), 'too large': json(200, 'x'.repeat(100_000)),
    'connection closed': (_request, response) => { response.destroy(); },
    'closed halfway': (_request, response) => { response.writeHead(200, { 'Content-Length': 500 }); response.write('{"resultType":"SUCCESS"'); setTimeout(() => response.destroy(), 20); },
    'no answer (timeout)': () => {},
    'slow answer (timeout)': (_request, response) => {
      const timer = setInterval(() => response.write(' '), 50);
      response.on('close', () => clearInterval(timer));
    },
  };
  const handle = service({}, { timeoutMs: 400 });
  for (const [name, reply] of Object.entries(cases)) {
    await t.test(name, async () => {
      toss.received.length = 0;
      toss.reply(reply);
      assert.deepEqual(await signIn(handle, 'code'), { status: 503, retryAfter: null, body: { error: 'verification_unavailable' } });
      assert.deepEqual([toss.received.length, tokens.length], [1, 0]);
    });
  }
  await t.test('rate limit', async () => {
    toss.reply(json(200, { resultType: 'FAIL', error: { errorCode: '4095', data: { retryAfterSeconds: 7 } } }));
    assert.deepEqual(await signIn(handle, 'code'), { status: 429, retryAfter: '7', body: { error: 'rate_limited' } });
    toss.reply(json(200, { resultType: 'FAIL', error: { errorCode: '4095', data: { retryAfterSeconds: '7\r\nX: y' } } }));
    assert.deepEqual(await signIn(handle, 'code'), { status: 429, retryAfter: null, body: { error: 'rate_limited' } });
  });
});

test('if Firebase cannot create a token, the answer is a server failure, not a rejected user', async () => {
  const handle = createAuthService({
    env: env(), db, exchangeOptions: { url: toss.url, ca: toss.ca.cert },
    auth: { createCustomToken: async () => { throw Error('private signing detail'); } },
  });
  assert.deepEqual(await signIn(handle, toss.issueCode('anon-A')), { status: 502, retryAfter: null, body: { error: 'session_unavailable' } });
});

test('after the account was closed, the same Toss user signs in as the next generation; no database, no sign-in', async () => {
  assert.throws(() => createAuthService({ env: env(), auth }), /auth_config_db/);
  const first = await signIn(service(), toss.issueCode('anon-A'));
  const base = tokens.at(-1);
  assert.equal(first.status, 200);
  assert.match(base, /^u_[0-9a-f]{64}$/); // generation 0 keeps the original ID
  generations.set(base, 2);
  assert.equal((await signIn(service(), toss.issueCode('anon-A'))).status, 200);
  assert.equal(tokens.at(-1), `${base}_g2`);
  generations.set(base, 'down');
  assert.deepEqual(await signIn(service(), toss.issueCode('anon-A')), { status: 502, retryAfter: null, body: { error: 'session_unavailable' } });
  assert.equal(tokens.length, 2);
});

test('secrets, codes and user keys never reach responses or logs', async t => {
  const logged = [];
  for (const method of ['log', 'info', 'warn', 'error', 'debug']) t.mock.method(console, method, (...args) => { logged.push(args.map(String).join(' ')); });
  const code = toss.issueCode('anon-private');
  const answers = [await signIn(service(), code), await signIn(service(), code)];
  toss.reply((_request, response, body) => { response.writeHead(500); response.end(`anon-private ${body.code}`); });
  answers.push(await signIn(service(), code));
  const visible = JSON.stringify([logged, answers]);
  for (const secret of ['PRIVATE KEY', 'CERTIFICATE', PEPPER, code, 'anon-private']) assert.equal(visible.includes(secret), false, secret);
  assert.deepEqual(logged, []);
});
