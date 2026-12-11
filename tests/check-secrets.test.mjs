/** Every secret here is fake and assembled while the test runs, so this file does not trip the check itself. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { findSecrets, isSecretFile } from '../scripts/check-secrets.mjs';

const fake = 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo';
const pem = (label, newline = '\n') => ['-----BEGIN ', label, '-----', newline, fake, newline, '-----END ', label, '-----'].join('');
const rules = (text, file = 'docs/a.md') => findSecrets(file, text).map(found => found.split(' ').at(-1));

test('finds keys, certificates and tokens, also with escaped line breaks', () => {
  for (const label of ['PRIVATE KEY', 'RSA PRIVATE KEY', 'EC PRIVATE KEY', 'ENCRYPTED PRIVATE KEY', 'CERTIFICATE']) {
    for (const newline of ['\n', '\r\n', '\\n', '\\\\n']) assert.deepEqual(rules(pem(label, newline)), ['pem-block'], label);
  }
  assert.deepEqual(rules(['{"private', '_key": "', fake, '"}'].join('')), ['service-account-key']);
  assert.deepEqual(rules(['gh', 'p_', fake].join('')), ['github-token']);
  assert.deepEqual(rules(['VITE_', 'TOSS_MTLS_CERT'].join('')), ['secret-in-frontend-env']);
  assert.deepEqual(rules(['AUTH_UID', '_PEPPER=', fake].join('')), ['server-secret-value']);
  assert.deepEqual(rules(['C:', 'Users', 'someone', 'my_secret', 'x'].join('\\')), ['local-secret-path']);
});

test('server-only names are allowed in the backend and docs, but not in the app or its bundle', () => {
  const text = ['const value = env.TOSS', '_MTLS_CERT;'].join('');
  assert.deepEqual(rules(text, 'backend/auth/a.mjs'), []);
  for (const file of ['src/data/a.ts', 'dist/assets/a.js', 'dist-snowflake/assets/a.js', 'dist-ait-unpacked/assets/a.js']) {
    assert.deepEqual(rules(text, file), ['server-only-name-in-app']);
  }
});

test('the emulator sign-in is refused in the normal app build only', () => {
  const text = 'signIn(new URLSearchParams(location.search).get("emulatorUser"))';
  assert.deepEqual(rules(text, 'dist/assets/a.js'), ['emulator-code-in-app']);
  assert.deepEqual(rules(text, 'dist-ait-unpacked/assets/a.js'), ['emulator-code-in-app']); // the .ait's contents
  assert.deepEqual(rules(text, 'dist-draft-sync/assets/a.js'), []);
});

test('eval and the Function constructor are refused in the app build, also as a library method', () => {
  for (const text of ['x.prefilter.ev' + 'al(t,e)', 'ev' + 'al("1")', '(0,ev' + 'al)(s)', 'new Func' + 'tion("return 1")', 'Func' + 'tion("a","b")']) {
    assert.deepEqual(rules(text, 'dist-ait-unpacked/assets/a.js'), ['eval-in-app'], text);
  }
  for (const text of ['evaluate(t)', 'wrapUserFunction(t)', 'MSApp.execUnsafeLocalFunction(f)', 'retrieval(x)', '{evaluate:()=>1}']) {
    assert.deepEqual(rules(text, 'dist/assets/a.js'), [], text);
  }
});

test('reports the place and rule but never the secret', () => {
  assert.deepEqual(findSecrets('a.txt', `one\ntwo\n${pem('PRIVATE KEY')}`), ['a.txt:3 pem-block']);
});

test('code that only mentions a PEM header passes', () => {
  assert.deepEqual(rules('`-----BEGIN ${label}-----\\n${value}`'), []);
});

// The names of the issued files, with a neutral prefix, plus other common formats.
const SECRET_FILES = ['app_public.crt', 'app_private.key', 'backend/auth/a.pem', 'a.cer', 'a.der', 'a.p8', 'a.p12', 'a.pfx', '.env',
  '.env.local', 'backend/.env.production', 'mTLS_인증서_20260101.zip', 'mTLS_인증서_20260101/readme.txt', 'x-firebase-adminsdk-y.json', 'service-account.json'];
test('secret file names are detected and Git ignores every one of them', () => {
  for (const file of SECRET_FILES) {
    assert.equal(isSecretFile(file), true, file);
    assert.equal(spawnSync('git', ['check-ignore', '-q', '--no-index', file]).status, 0, `${file} is not ignored`);
  }
  for (const file of ['.env.example', 'src/lib/id.ts', 'docs/keys.md']) assert.equal(isSecretFile(file), false, file);
});
