import {test} from 'node:test';
import assert from 'node:assert/strict';
import {REMINDER_TEMPLATE_CODE,REMINDER_SEND_URL,REMINDER_TEST_URL,buildReminderWireRequest,buildReminderTestWireRequest,approvedReminderResponse,classifyReminderResponse} from './toss-send.mjs';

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
test('provider response: accepted, push handed off and fail reasons are separate facts',()=>{
 const ok={resultType:'SUCCESS',success:{msgCount:1,sentPushCount:1,sentInboxCount:1,fail:{sentPush:[]}}};
 assert.deepEqual(classifyReminderResponse(200,ok),{accepted:true,pushSent:1,messages:1,failReasons:[]});
 assert.equal(approvedReminderResponse(200,ok),true);
 // Notifications off in Toss settings: accepted, message counted, but no push (staff answer, techchat 5259).
 const off={resultType:'SUCCESS',success:{msgCount:1,sentPushCount:0,fail:{sentPush:[{contentId:'c',reachedFailReason:'TERMS_DISAGREED_MEMBER'}]}}};
 assert.deepEqual(classifyReminderResponse(200,off),{accepted:true,pushSent:0,messages:1,failReasons:['TERMS_DISAGREED_MEMBER']});
 assert.equal(approvedReminderResponse(200,off),false,'msgCount alone is not a delivered push');
 // Unknown reasons are not echoed into logs.
 assert.deepEqual(classifyReminderResponse(200,{resultType:'SUCCESS',success:{sentPushCount:0,fail:{sentPush:[{reachedFailReason:'user 123 secret'}]}}}).failReasons,['OTHER']);
 for(const [code,payload] of [
  [403,ok],
  [200,{resultType:'FAIL',error:{errorCode:'INVALID_PARAMETER'}}],
  [200,{resultType:'SUCCESS',success:{msgCount:1}}],
  [200,{resultType:'SUCCESS',success:{sentPushCount:'1'}}],
  [200,{resultType:'SUCCESS',success:{sentPushCount:1.5}}],
  [200,{resultType:'SUCCESS',success:null}],
  [200,{}],
 ])assert.equal(approvedReminderResponse(code,payload),false);
 assert.equal(classifyReminderResponse(200,{resultType:'FAIL',error:{errorCode:'4010'}}).errorCode,'4010');
 assert.equal(classifyReminderResponse(200,{resultType:'FAIL',error:{errorCode:'bad code\n'}}).errorCode,'UNKNOWN');
 assert.equal(classifyReminderResponse(200,{resultType:'FAIL',error:{errorCode:'INVALID_PARAMETER'}}).accepted,false);
});

test('test-only endpoint requires UUID and never includes subscriber content or production URL',()=>{
 const deploymentId='019abfe8-fd68-7021-9cdc-30d6053cc009';
 const wire=buildReminderTestWireRequest({anonKey:'consenting-test-anonkey',deploymentId});
 assert.equal(wire.url,REMINDER_TEST_URL);
 assert.notEqual(wire.url,REMINDER_SEND_URL);
 assert.deepEqual(JSON.parse(wire.body),{templateSetCode:REMINDER_TEMPLATE_CODE,deploymentId,context:{}});
 assert.equal(wire.headers['x-anon-key'],'consenting-test-anonkey');
 assert.equal(wire.headers['Content-Length'],Buffer.byteLength(wire.body));
 for(const invalid of ['','20261212','uuid',null])assert.throws(
  ()=>buildReminderTestWireRequest({anonKey:'test',deploymentId:invalid}),/reminder_test_deployment/);
});
