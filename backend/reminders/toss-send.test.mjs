import {test} from 'node:test';
import assert from 'node:assert/strict';
import {REMINDER_TEMPLATE_CODE,REMINDER_SEND_URL,buildReminderWireRequest,approvedReminderResponse} from './toss-send.mjs';

test('approved template and actual API wire format, without diary data or user ID',()=>{
 const wire=buildReminderWireRequest({anonKey:'verified-hash'});
 assert.equal(REMINDER_TEMPLATE_CODE,'dajeongrok-diary-reminder');
 assert.equal(wire.url,'https://apps-in-toss-api.toss.im/api-partner/v1/apps-in-toss/messenger/send-message');
 assert.equal(wire.url,REMINDER_SEND_URL);
 assert.deepEqual(JSON.parse(wire.body),{templateSetCode:'dajeongrok-diary-reminder',context:{}});
 assert.equal(wire.headers['x-anon-key'],'verified-hash');
 assert.equal(wire.headers['Content-Type'],'application/json');
 assert.equal(wire.headers['Content-Length'],Buffer.byteLength(wire.body));
 assert.equal(Object.hasOwn(wire.headers,'x-toss-user-key'),false);
 assert.equal(Object.hasOwn(JSON.parse(wire.body),'deploymentId'),false);
});
test('unknown template and malformed or header-injection target fail closed',()=>{
 for(const templateSetCode of ['dajeongrok-promotional','dajeongrok-','wrong']){
  assert.throws(()=>buildReminderWireRequest({anonKey:'verified-hash',templateSetCode}),/reminder_config_template/);
 }
 for(const anonKey of ['',null,'abc\r\nInjected: yes','    ','x'.repeat(1025)]) {
  assert.throws(()=>buildReminderWireRequest({anonKey}),/reminder_invalid_target/);
 }
});
test('provider response requires 200, SUCCESS, positive integer count',()=>{
 assert.equal(approvedReminderResponse(200,{resultType:'SUCCESS',success:{msgCount:1}}),true);
 for(const [code,payload] of [
  [403,{resultType:'SUCCESS',success:{msgCount:1}}],
  [200,{resultType:'FAIL',error:{errorCode:'INVALID_PARAMETER'}}],
  [200,{resultType:'SUCCESS',success:{msgCount:0}}],
  [200,{resultType:'SUCCESS',success:{msgCount:'1'}}],
  [200,{resultType:'SUCCESS',success:{msgCount:1.5}}],
  [200,{}],
 ])assert.equal(approvedReminderResponse(code,payload),false);
});
