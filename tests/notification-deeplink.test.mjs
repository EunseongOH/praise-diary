import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseLaunchIntent } from '../src/navigation/launch-intent.mjs';

test('only dajeongrok write deep links open a blank writer',()=>{
  for(const url of ['intoss://dajeongrok/write','intoss://dajeongrok/write?campaign=reminder','intoss://dajeongrok/write#foo',
    'intoss-private://dajeongrok/write?_deploymentId=019abfe8-fd68-7021-9cdc-30d6053cc009&host=appsInTossHost']){
    assert.deepEqual(parseLaunchIntent(url),{screen:'write'});
  }
  for(const url of ['intoss://dajeongrok/','intoss://dajeongrok/settings','intoss://other/write',
    'intoss-private://dajeongrok?_deploymentId=019abfe8-fd68-7021-9cdc-30d6053cc009','intoss-private://other/write','intoss-privatex://dajeongrok/write',
    'intoss://dajeongrok/write/extra','intoss://dajeongrok/writer','https://phishing.invalid/write',
    'javascript:alert(1)','',null,7,'intoss://dajeongrok/write/'.repeat(1024)]){
    assert.equal(parseLaunchIntent(url),null);
  }
  assert.deepEqual(parseLaunchIntent(undefined,'/write'),{screen:'write'});
  assert.equal(parseLaunchIntent(undefined,'/settings'),null);
  assert.equal(parseLaunchIntent(undefined,'/write/other'),null);
});

test('writer deep link reuses auth-ready existing draft/restore flow and leaves ordinary boot intact',()=>{
  const main=readFileSync('src/main.tsx','utf8');
  const app=readFileSync('src/screens/App.tsx','utf8');
  assert.match(main,/Environment\.initialURL/);
  assert.match(main,/parseLaunchIntent\(initialURL, window\.location\.pathname\)/);
  assert.match(main,/load\(\)\.then\(backend =>/);
  assert.match(main,/<App backend=\{backend\} initialIntent=\{initialIntent\}/);
  assert.match(app,/if \(initialIntent\?\.screen === 'write'\) return null;/);
  assert.match(app,/startWrite\(undefined,undefined,'notification'\)/);
  assert.match(app,/found \? setDraftToRestore/); // draft restore flow must remain intact
  assert.match(app,/openOrAsk\(target\)/);
  assert.match(app,/consumedWriterLink\.current=true/);
  assert.match(app,/return \(\) => window\.clearTimeout\(timer\)/);
  assert.match(app,/writerLaunchRef\.current\?'notification':entryContext/);
});
