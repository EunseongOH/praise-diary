import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeReminderApi} from './reminder-service.mjs';
import {makeReminderDispatch,minuteSlotKst,serviceDayKst,readDispatchControl} from './reminder-dispatch.mjs';

function mockFirestore(){
 const data=new Map();
 function ref(path){
  return {path,id:path.split('/').at(-1),parent:{id:path.split('/').at(-2),parent:path.split('/').length>2?ref(path.split('/').slice(0,-2).join('/')):null},
    collection:name=>col(path+'/'+name),get:async()=>snap(path),update:async patch=>data.set(path,{...data.get(path),...patch})};
 }
 function snap(path){return {exists:data.has(path),data:()=>data.get(path),id:path.split('/').at(-1),ref:ref(path)};}
 function col(path){
  const values=()=>[...data.entries()].filter(([name])=>name.startsWith(path+'/') && name.split('/').length===path.split('/').length+1);
  const query=(filters=[],limit=1000)=>({path,filters,
    where(k,op,value){return query([...filters,[k,op,value]],limit)},
    limit(n){return query(filters,n)},
    async get(){const docs=values().filter(([,d])=>filters.every(([k,,v])=>d[k]===v)).slice(0,limit).map(([p])=>snap(p));return {docs,size:docs.length,empty:docs.length===0};}});
  return {doc:id=>ref(path+'/'+id),...query()};
 }
 // Firestore orders a collection-group query by document path; startAfter takes the last snapshot of a page.
 const db={queries:0,collection:name=>col(name),collectionGroup:name=>({
   where(k,op,v){const filters=[[k,op,v]];let after=null;return {
     where(k,op,v){filters.push([k,op,v]);return this},
     startAfter(s){after=s.ref.path;return this},
     limit(n){return {async get(){db.queries++;const docs=[...data.entries()].filter(([p,d])=>p.includes('/'+name+'/') && filters.every(([k,,v])=>d[k]===v))
       .map(([p])=>p).sort().filter(p=>after===null||p>after).slice(0,n).map(p=>snap(p));return {docs,size:docs.length};}}}
   }}
 }),runTransaction:async fn=>fn({
     get:async item=> typeof item.get==='function'&&item.filters?item.get():item.get(),
     getAll:async(...items)=>Promise.all(items.map(item=>item.get())),
     set:(item,value)=>data.set(item.path,value),
     update:(item,patch)=>data.set(item.path,{...data.get(item.path),...patch})
 })};
 return {db,data};
}
const origin='https://mini.test';
const DELIVERED={accepted:true,pushSent:1,messages:1,failReasons:[]};
function req(path,method='GET',body,token='good'){
 return new Request('https://api.invalid'+path,{method,headers:{Origin:origin,Authorization:'Bearer '+token,
 ...(body!==undefined?{'Content-Type':'application/vnd.dajeongrok+json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
}
test('opt-in is owner authenticated, verified by Toss, reschedulable and removes key on OFF',async()=>{
 const {db,data}=mockFirestore();
 data.set('userLifecycle/u_verified',{status:'active',contentEpoch:1});
 data.set('users/u_verified/entryIndex/diary1',{entryDate:'2026-12-12'});
 const api=makeReminderApi({db,verifyIdToken:async token=>token==='good'?{uid:'u_verified',firebase:{sign_in_provider:'custom'}}:null,
  exchangeCodeWithToss:async code=>({subject:code==='wrong'?'someone-else':'verified-subject'}),
  deriveAppUserId:async({verifiedSubject})=>verifiedSubject==='verified-subject'?'u_verified':'u_else',
  pepper:'x'.repeat(32),allowedOrigins:[origin],now:()=>Date.UTC(2026,11,12)});
 const run=async(...args)=>{const r=await api(req(...args));return {status:r.status,...await r.json()}};
 assert.equal((await run('/reminder')).enabled,false);
 assert.equal((await run('/reminder/offer','POST',{})).first,true);
 assert.equal((await run('/reminder/offer','POST',{})).first,false);
 assert.equal((await run('/reminder/enable','PUT',{minuteOfDay:1230,code:'wrong'})).status,401);
 assert.equal((await run('/reminder/enable','PUT',{minuteOfDay:1231,code:'good'})).status,422);
 assert.equal(data.get('users/u_verified/reminders/current').anonKey,undefined);
 const enabled=await run('/reminder/enable','PUT',{minuteOfDay:1230,code:'good'});
 assert.equal(enabled.enabled,true);assert.equal(enabled.minuteOfDay,1230);
 assert.equal(Object.hasOwn(enabled,'anonKey'),false);
 assert.equal(data.get('users/u_verified/reminders/current').anonKey,'verified-subject');
 assert.equal((await run('/reminder/time','PUT',{minuteOfDay:1110})).minuteOfDay,1110);
 assert.equal((await run('/reminder/disable','POST',{})).enabled,false);
 assert.equal(Object.hasOwn(data.get('users/u_verified/reminders/current'),'anonKey'),false);
 assert.equal((await run('/reminder/time','PUT',{minuteOfDay:1200})).status,409);
 assert.equal((await run('/reminder/enable','PUT',{minuteOfDay:1200,code:'good','ownerId':'other'})).status,422);
});
test('date utility follows 30-minute Korea slots and per-user day boundary',()=>{
 assert.equal(minuteSlotKst(Date.UTC(2026,11,12,9,0)),1080);
 assert.equal(minuteSlotKst(Date.UTC(2026,11,12,11,42)),1230);
 assert.equal(serviceDayKst(Date.UTC(2026,11,11,17,30),4),'2026-12-11');
 assert.equal(serviceDayKst(Date.UTC(2026,11,11,17,30),0),'2026-12-12');
});
test('dispatcher skips already-written dates and never sends twice',async()=>{
 const {db,data}=mockFirestore(),at=Date.UTC(2026,11,12,11,30); // 20:30 KST
 data.set('userLifecycle/u_A',{status:'active',contentEpoch:1});
 data.set('users/u_A/preferences/current',{boundaryHour:0});
 data.set('users/u_A/reminders/current',{enabled:true,contentEpoch:1,minuteOfDay:1230,anonKey:'anon-A'});
 data.set('users/u_A/entryIndex/id0',{entryDate:'2026-12-11'});
 data.set('userLifecycle/u_B',{status:'active',contentEpoch:1});
 data.set('users/u_B/preferences/current',{boundaryHour:0});
 data.set('users/u_B/reminders/current',{enabled:true,contentEpoch:1,minuteOfDay:1230,anonKey:'anon-B'});
 data.set('users/u_B/entryIndex/id1',{entryDate:'2026-12-12'});
 data.set('ops/reminderDispatch',{mode:'all'});
 const sent=[];
 const dispatch=makeReminderDispatch({db,sendMessage:async v=>{sent.push(v.anonKey);return DELIVERED;},now:()=>at});
 const first=await dispatch();assert.equal(first.attempted,1);assert.deepEqual(sent,['anon-A']);
 await dispatch();assert.deepEqual(sent,['anon-A']);
 assert.equal(data.get('users/u_A/reminders/current').lastAttemptServiceDate,'2026-12-12');
});

test('many eligible users send with bounded parallelism, once per calendar day',async()=>{
 const {db,data}=mockFirestore();
 const at=Date.UTC(2026,11,12,11,30);
 for(let i=0;i<20;i++){
  const id='u_'+i;
  data.set('userLifecycle/'+id,{status:'active',contentEpoch:1});
  data.set('users/'+id+'/preferences/current',{boundaryHour:0});
  data.set('users/'+id+'/entryIndex/old',{entryDate:'2026-12-11'});
  data.set('users/'+id+'/reminders/current',{enabled:true,contentEpoch:1,minuteOfDay:1230,anonKey:'anon_'+i});
 }
 data.set('ops/reminderDispatch',{mode:'all'});
 let active=0,peak=0,calls=0;
 const dispatch=makeReminderDispatch({db,now:()=>at,maxConcurrent:4,
  sendMessage:async()=>{
   active++;peak=Math.max(peak,active);calls++;
   await new Promise(resolve=>setTimeout(resolve,3));
   active--;return DELIVERED;
  }});
 const first=await dispatch();
 assert.equal(first.attempted,20);
 assert.equal(first.accepted,20);
 assert.equal(first.failed,0);
 assert.equal(first.truncated,false);
 assert.ok(peak>1 && peak<=4,'actual parallelism respects configured worker cap');
 const second=await dispatch();
 assert.equal(second.attempted,0);
 assert.equal(calls,20);
});

function seedUsers(data,n,{prefix='u_',minuteOfDay=1230}={}){
 for(let i=0;i<n;i++){
  const id=prefix+String(i).padStart(4,'0');
  data.set('userLifecycle/'+id,{status:'active',contentEpoch:1});
  data.set('users/'+id+'/entryIndex/old',{entryDate:'2026-12-11'});
  data.set('users/'+id+'/reminders/current',{enabled:true,contentEpoch:1,minuteOfDay,anonKey:'anon_'+id});
 }
}
const AT=Date.UTC(2026,11,12,11,30); // 20:30 KST
test('runtime switch fails closed: missing, unknown or malformed control sends nothing',async()=>{
 for(const control of [undefined,{mode:'ALL'},{mode:'allowlist'},{mode:'allowlist',allowUids:[]},
   {mode:'allowlist',allowUids:['a','b','c','d','e','f']},{mode:'allowlist',allowUids:['bad/uid']}]){
  const {db,data}=mockFirestore();seedUsers(data,3);
  if(control)data.set('ops/reminderDispatch',control);
  let calls=0;
  const r=await makeReminderDispatch({db,now:()=>AT,sendMessage:async()=>{calls++;return DELIVERED;}})();
  assert.equal(calls,0);assert.equal(r.mode,'off');assert.equal(r.eligible,0);
  assert.equal(data.get('users/u_0000/reminders/current').lastAttemptServiceDate,undefined,'off never claims the day');
 }
 assert.equal(readDispatchControl({mode:'allowlist',allowUids:['op'],testDeploymentId:'not-a-uuid'}).testDeploymentId,null);
});
test('allowlist reaches only the listed account and leaves everyone else unclaimed',async()=>{
 const {db,data}=mockFirestore();seedUsers(data,5);
 data.set('ops/reminderDispatch',{mode:'allowlist',allowUids:['u_0003'],testDeploymentId:'019abfe8-fd68-7021-9cdc-30d6053cc009'});
 const sent=[];
 const r=await makeReminderDispatch({db,now:()=>AT,sendMessage:async v=>{sent.push(v.anonKey);return DELIVERED;}})();
 assert.deepEqual(sent,['anon_u_0003']);
 assert.equal(r.test,true);assert.equal(r.excluded,4);assert.equal(r.pushSent,1);
 for(const id of ['u_0000','u_0001','u_0002','u_0004'])
  assert.equal(data.get('users/'+id+'/reminders/current').lastAttemptServiceDate,undefined);
});
test('pagination covers every page once; per-run cap and time budget report truncation',async()=>{
 const {db,data}=mockFirestore();seedUsers(data,25);
 data.set('ops/reminderDispatch',{mode:'all'});
 const sent=new Set();
 const r=await makeReminderDispatch({db,now:()=>AT,pageSize:4,sendMessage:async v=>{sent.add(v.anonKey);return DELIVERED;}})();
 assert.equal(sent.size,25);assert.equal(r.attempted,25);assert.equal(r.truncated,false);
 assert.ok(db.queries>=7,'25 users / page 4 needs 7 pages');

 const capped=mockFirestore();seedUsers(capped.data,10);capped.data.set('ops/reminderDispatch',{mode:'all'});
 const c=await makeReminderDispatch({db:capped.db,now:()=>AT,pageSize:4,maxPerRun:6,sendMessage:async()=>DELIVERED})();
 assert.equal(c.attempted,6);assert.equal(c.truncated,true);

 const slow=mockFirestore();seedUsers(slow.data,10);slow.data.set('ops/reminderDispatch',{mode:'all'});
 let clock=AT;
 const s=await makeReminderDispatch({db:slow.db,now:()=>clock,maxConcurrent:1,timeBudgetMs:1000,
  sendMessage:async()=>{clock+=400;return DELIVERED;}})();
 assert.ok(s.attempted<10);assert.equal(s.truncated,true);
});
test('result classes: rejected, accepted without push, unknown outcome are counted, none resent',async()=>{
 const {db,data}=mockFirestore();seedUsers(data,4);
 data.set('ops/reminderDispatch',{mode:'all'});
 const replies={
  anon_u_0000:DELIVERED,
  anon_u_0001:{accepted:true,pushSent:0,messages:1,failReasons:['TERMS_DISAGREED_MEMBER']},
  anon_u_0002:{accepted:false,pushSent:0,messages:0,failReasons:[],errorCode:'4010'},
 };
 let calls=0;
 const dispatch=makeReminderDispatch({db,now:()=>AT,sendMessage:async({anonKey})=>{calls++;
  if(anonKey==='anon_u_0003')throw Error('timeout');return replies[anonKey];}});
 const r=await dispatch();
 assert.deepEqual({accepted:r.accepted,pushSent:r.pushSent,notDelivered:r.notDelivered,rejected:r.rejected,failed:r.failed},
  {accepted:2,pushSent:1,notDelivered:1,rejected:1,failed:1});
 assert.deepEqual(r.failReasons,{TERMS_DISAGREED_MEMBER:1});
 assert.equal(data.get('users/u_0000/reminders/current').lastSuccessServiceDate,'2026-12-12');
 assert.equal(data.get('users/u_0003/reminders/current').lastSuccessServiceDate,undefined);
 await dispatch();assert.equal(calls,4,'failures and timeouts are not retried in the same day');
 assert.equal(JSON.stringify(r).includes('anon_'),false,'stats never contain target keys');
});
test('opt-out, other slot, deleted account and write between claim and send are skipped',async()=>{
 const {db,data}=mockFirestore();seedUsers(data,4);
 data.set('ops/reminderDispatch',{mode:'all'});
 data.set('users/u_0000/reminders/current',{...data.get('users/u_0000/reminders/current'),enabled:false});
 data.set('users/u_0001/reminders/current',{...data.get('users/u_0001/reminders/current'),minuteOfDay:1110});
 data.set('userLifecycle/u_0002',{status:'deleting',contentEpoch:1});
 const sent=[];
 const realGet=data.get.bind(data);
 // u_0003 writes today's diary right after the claim transaction commits.
 data.get=path=>{const v=realGet(path);
  if(path==='users/u_0003/reminders/current'&&v?.lastAttemptServiceDate&&!data.has('users/u_0003/entryIndex/today'))
   data.set('users/u_0003/entryIndex/today',{entryDate:'2026-12-12'});
  return v;};
 const r=await makeReminderDispatch({db,now:()=>AT,sendMessage:async v=>{sent.push(v.anonKey);return DELIVERED;}})();
 assert.deepEqual(sent,[]);assert.equal(r.attempted,0);
});

// --- The operator's single test: the only path that may message someone who already wrote today. ---
const BUNDLE='019abfe8-fd68-7021-9cdc-30d6053cc009';
const testWindow=(patch={})=>({mode:'operator-test',testId:'test-20261212',uid:'u_0001',testDeploymentId:BUNDLE,kstDate:'2026-12-12',
 minuteOfDay:1230,expiresAt:{toMillis:()=>AT+20*60000},ignoreWrittenToday:true,...patch});
function writtenToday(data,n){for(let i=0;i<n;i++)data.set('users/u_'+String(i).padStart(4,'0')+'/entryIndex/today',{entryDate:'2026-12-12'});}
const runAt=async(db,at=AT,reply=async()=>DELIVERED)=>{
 const sent=[];const r=await makeReminderDispatch({db,now:()=>at,sendMessage:async v=>{sent.push(v);return reply(v);}})();
 return {r,sent};
};
test('operator test: one message to that account although today is written, diary untouched, switch off again',async()=>{
 const {db,data}=mockFirestore();seedUsers(data,4);writtenToday(data,4);
 data.set('ops/reminderDispatch',testWindow());
 const diary=JSON.stringify([...data].filter(([k])=>k.includes('/entryIndex/')));
 let modeWhileSending;
 const {r,sent}=await runAt(db,AT,async()=>{modeWhileSending=data.get('ops/reminderDispatch').mode;return DELIVERED;});
 assert.equal(modeWhileSending,'off','already off before the request leaves: a crash here cannot send again');
 assert.deepEqual(sent,[{anonKey:'anon_u_0001',testDeploymentId:BUNDLE}]);
 assert.equal(r.pushSent,1);assert.equal(db.queries,0,'never lists subscribers');
 assert.deepEqual(data.get('ops/reminderDispatch'),{mode:'off',closedTestId:'test-20261212'});
 assert.equal(JSON.stringify([...data].filter(([k])=>k.includes('/entryIndex/'))),diary);
 for(const id of ['u_0000','u_0002','u_0003'])assert.equal(data.get('users/'+id+'/reminders/current').lastAttemptKstDate,undefined);
 assert.equal((await runAt(db)).sent.length,0,'second run in the same slot');
 data.set('ops/reminderDispatch',testWindow({testId:'test-second-1'}));
 assert.equal((await runAt(db)).r.skipReasons.already_attempted,1,'even a new window cannot send twice in a day');
});
test('operator test: "all" and "allowlist" ignore every exception field and keep skipping people who wrote today',async()=>{
 for(const control of [{...testWindow(),mode:'all'},{...testWindow(),mode:'allowlist',allowUids:['u_0001']}]){
  const {db,data}=mockFirestore();seedUsers(data,3);writtenToday(data,3);
  data.set('ops/reminderDispatch',control);
  const {r,sent}=await runAt(db);
  assert.equal(sent.length,0);assert.ok(r.skipReasons.written>=1);
  assert.equal(data.get('users/u_0001/reminders/current').lastAttemptKstDate,undefined,'skipped before the day is claimed');
 }
});
test('operator test: needs every field; before the slot it waits, after it closes itself',async()=>{
 for(const patch of [{uid:undefined},{uid:'a/b'},{testId:'x'},{testDeploymentId:undefined},{testDeploymentId:'latest'},{kstDate:'today'},
   {minuteOfDay:1231},{expiresAt:undefined},{expiresAt:'2099'},{ignoreWrittenToday:'true'},{ignoreWrittenToday:false}]){
  const {db,data}=mockFirestore();seedUsers(data,3);data.set('ops/reminderDispatch',testWindow(patch));
  assert.equal((await runAt(db)).sent.length,0,JSON.stringify(patch));
  assert.deepEqual(readDispatchControl(testWindow(patch),AT),{mode:'off'},JSON.stringify(patch));
 }
 const longWindow=testWindow({expiresAt:{toMillis:()=>AT+9e9}});
 assert.equal(readDispatchControl(longWindow,AT).mode,'operator-test');
 assert.equal(readDispatchControl(longWindow,AT+30*60000).mode,'off','the slot end closes it even when expiresAt is later');
 const early=mockFirestore();seedUsers(early.data,3);early.data.set('ops/reminderDispatch',testWindow());
 const e=await runAt(early.db,AT-30*60000);
 assert.equal(e.sent.length,0);assert.equal(e.r.pendingTest,true);assert.equal(early.data.get('ops/reminderDispatch').mode,'operator-test');
 for(const [patch,at] of [[{},AT+30*60000],[{expiresAt:{toMillis:()=>AT+9e9}},AT+30*60000],[{expiresAt:{toMillis:()=>AT-1}},AT],[{kstDate:'2026-12-11'},AT],[{expiresAt:{toMillis:()=>AT+9e9}},AT+24*3600000]]){
  const late=mockFirestore();seedUsers(late.data,3);late.data.set('ops/reminderDispatch',testWindow(patch));
  assert.equal((await runAt(late.db,at)).sent.length,0);
  assert.deepEqual(late.data.get('ops/reminderDispatch'),{mode:'off',closedTestId:'test-20261212'});
 }
});
test('operator test: consent, account, chosen time and target key are still required, and the window closes',async()=>{
 const cases={not_enabled:d=>d.set('users/u_0001/reminders/current',{...d.get('users/u_0001/reminders/current'),enabled:false}),
  other_time:d=>d.set('users/u_0001/reminders/current',{...d.get('users/u_0001/reminders/current'),minuteOfDay:1110}),
  account:d=>d.set('userLifecycle/u_0001',{status:'withdrawn',contentEpoch:1}),
  no_diary:d=>d.delete('users/u_0001/entryIndex/old')};
 for(const [reason,change] of Object.entries(cases)){
  const {db,data}=mockFirestore();seedUsers(data,3);change(data);data.set('ops/reminderDispatch',testWindow());
  const {r,sent}=await runAt(db);
  assert.equal(sent.length,0,reason);assert.deepEqual(r.skipReasons,{[reason]:1});
  assert.equal(data.get('ops/reminderDispatch').mode,'off');
 }
});
test('operator test: a lost answer or a refusal is never resent and leaves the switch off',async()=>{
 for(const reply of [async()=>{throw Error('timeout');},async()=>({accepted:false,errorCode:'4010'})]){
  const {db,data}=mockFirestore();seedUsers(data,3);data.set('ops/reminderDispatch',testWindow());
  const first=await runAt(db,AT,reply);
  assert.equal(first.sent.length,1);assert.equal(data.get('ops/reminderDispatch').mode,'off');
  assert.equal((await runAt(db,AT,reply)).sent.length,0);
 }
});
test('closing an old test never overwrites a newer setting; off stops a run between pages',async()=>{
 const {db,data}=mockFirestore();seedUsers(data,12);data.set('ops/reminderDispatch',{mode:'all'});
 let calls=0;
 const r=await makeReminderDispatch({db,now:()=>AT,pageSize:4,maxConcurrent:1,sendMessage:async()=>{
  if(++calls===2)data.set('ops/reminderDispatch',{mode:'off'});return DELIVERED;}})();
 assert.equal(calls,4,'the page in progress finishes, the next never starts');assert.equal(r.stopped,true);
 const other=mockFirestore();seedUsers(other.data,3);other.data.set('ops/reminderDispatch',testWindow());
 await runAt(other.db,AT,async()=>{other.data.set('ops/reminderDispatch',{mode:'allowlist',allowUids:['u_0002']});return DELIVERED;});
 assert.equal(other.data.get('ops/reminderDispatch').mode,'allowlist');
});
