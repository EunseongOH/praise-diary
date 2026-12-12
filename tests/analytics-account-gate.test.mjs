import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createAccountGate } from '../src/analytics/account-gate.mjs';

const read = path => fs.readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const gateWithLog = limit => { const sent = []; return { sent, gate: createAccountGate(event => sent.push(event), limit) }; };

test('nothing leaves before the server answers; allowed: the first events follow in order', () => {
  const { sent, gate } = gateWithLog();
  gate.push('boot'); gate.push('connection');
  assert.deepEqual(sent, []);
  gate.decide(true); gate.push('ready');
  assert.deepEqual(sent, ['boot', 'connection', 'ready']);
  gate.decide(true); // a retry of the connection never repeats them
  assert.deepEqual(sent, ['boot', 'connection', 'ready']);
});
test('stopped account, or an answer that is missing or not exactly true: launch events are dropped, not postponed', () => {
  for (const answer of [false, undefined, null, 'true', 1]) {
    const { sent, gate } = gateWithLog();
    gate.push('boot'); gate.decide(answer); gate.push('ready'); gate.decide(true); gate.push('later');
    assert.deepEqual(sent, ['later'], String(answer));
  }
});
test('waiting events are bounded while offline', () => {
  const { sent, gate } = gateWithLog(2);
  for (const event of [1, 2, 3]) gate.push(event);
  gate.decide(true);
  assert.deepEqual(sent, [1, 2]);
});
test('every event goes through the gate, fed by the existing account check with no extra request and no user setting', () => {
  const sources = fs.readdirSync(new URL('../src', import.meta.url), { recursive: true }).map(String).filter(name => /\.tsx?$/.test(name));
  const callers = sources.filter(name => /\bAnalytics\.(log|screen|click|impression)\(|\beventLog\(/.test(read('src/' + name.replaceAll('\\', '/'))));
  assert.deepEqual(callers.map(name => name.replaceAll('\\', '/')), ['analytics/events.ts']);
  const events = read('src/analytics/events.ts');
  assert.equal(events.match(/Analytics\.log\(/g).length, 1);
  assert.ok(events.indexOf('Analytics.log(') < events.indexOf('gate.push('));
  const connect = read('src/data/connectBackend.ts');
  assert.ok(connect.indexOf('await gateway.getAccount()') < connect.indexOf('onAnalyticsAllowed?.(account.analyticsAllowed)'));
  assert.match(read('src/data/realBackend.ts'), /onAnalyticsAllowed: setAccountAnalytics/);
  assert.doesNotMatch(read('src/screens/App.tsx'), /analyticsAllowed|analyticsStopped|setAccountAnalytics/);
});
