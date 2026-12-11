import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeReminderApi} from './reminder-service.mjs';
import {makeReminderDispatch,minuteSlotKst,serviceDayKst} from './reminder-dispatch.mjs';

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
 const db={collection:name=>col(name),collectionGroup:name=>({
   where(k,op,v){const filters=[[k,op,v]];return {
     where(k,op,v){filters.push([k,op,v]);return this},
     limit(n){return {async get(){const docs=[...data.entries()].filter(([p,d])=>p.includes('/'+name+'/') && filters.every(([k,,v])=>d[k]===v)).slice(0,n).map(([p])=>snap(p));return {docs,size:docs.length};}}}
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
 const sent=[];
 const dispatch=makeReminderDispatch({db,sendMessage:async v=>{sent.push(v.anonKey);return true;},now:()=>at});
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
 let active=0,peak=0,calls=0;
 const dispatch=makeReminderDispatch({db,now:()=>at,maxConcurrent:4,
  sendMessage:async()=>{
   active++;peak=Math.max(peak,active);calls++;
   await new Promise(resolve=>setTimeout(resolve,3));
   active--;return true;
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
