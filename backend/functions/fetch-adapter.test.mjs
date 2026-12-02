import assert from 'node:assert/strict';
import test from 'node:test';
import { serveFetch } from './fetch-adapter.mjs';

const fakeRes = () => {
  const res = { statusCode: 0, headers: {}, body: null };
  return Object.assign(res, {
    status: code => { res.statusCode = code; return res; },
    setHeader: (name, value) => { res.headers[name] = value; },
    send: body => { res.body = body; },
  });
};

test('passes method, path, query, headers and the raw body through, and the response back', async () => {
  let seen;
  const serve = serveFetch(() => async request => {
    seen = { method: request.method, url: request.url, origin: request.headers.get('origin'), body: await request.text() };
    return new Response('{"ok":true}', { status: 201, headers: { 'Access-Control-Allow-Origin': 'https://a.example' } });
  });
  const res = fakeRes();
  await serve({ method: 'POST', url: '/drafts/new-current?draftId=d1', headers: { origin: 'https://a.example', 'content-type': 'application/json' },
    rawBody: Buffer.from('{"code":"x"}') }, res);
  assert.deepEqual(seen, { method: 'POST', url: 'https://function.invalid/drafts/new-current?draftId=d1', origin: 'https://a.example', body: '{"code":"x"}' });
  assert.equal(res.statusCode, 201);
  assert.equal(res.headers['access-control-allow-origin'], 'https://a.example');
  assert.equal(res.body.toString(), '{"ok":true}');
});

test('a GET never forwards a body', async () => {
  const serve = serveFetch(() => async request => new Response(String(request.body === null)));
  const res = fakeRes();
  await serve({ method: 'GET', url: '/account', headers: {}, rawBody: Buffer.from('ignored') }, res);
  assert.equal(res.body.toString(), 'true');
});

test('startup failures answer 503 and log only fixed config codes, never secret or diary text', async () => {
  const logged = [];
  for (const error of [Error('auth_config_pepper'), Object.assign(Error('-----BEGIN PRIVATE KEY----- 비밀'), { code: 'config_mismatch' }),
    Error('users/A/entries 비밀 원문')]) {
    const res = fakeRes();
    await serveFetch(() => { throw error; }, line => logged.push(line))({ method: 'POST', url: '/', headers: {} }, res);
    assert.equal(res.statusCode, 503);
    assert.equal(res.body.toString(), '{"error":"unavailable"}');
    assert.equal(res.headers['cache-control'], 'no-store');
  }
  assert.deepEqual(logged, ['startup failed: auth_config_pepper', 'startup failed: config_mismatch']);
});
