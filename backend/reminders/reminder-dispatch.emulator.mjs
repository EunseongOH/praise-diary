/** Real Firestore transactions (local emulator, demo project only): parallel scheduler runs send once.
 * Run: npm run test:reminders:emulator */
import {test,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {initializeApp} from 'firebase-admin/app';
import {getFirestore,Timestamp} from 'firebase-admin/firestore';
import {makeReminderDispatch} from './reminder-dispatch.mjs';
const PROJECT='demo-dajeongrok-local';
if(!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST??''))throw Error('emulator only');
const db=getFirestore(initializeApp({projectId:PROJECT}));
const AT=Date.UTC(2026,11,12,11,30); // 20:30 KST
const ok={accepted:true,pushSent:1,messages:1,failReasons:[]};
const control=db.collection('ops').doc('reminderDispatch');
const window=()=>({mode:'operator-test',testId:'emulator-test',uid:'rem_1',testDeploymentId:'019abfe8-fd68-7021-9cdc-30d6053cc009',
 kstDate:'2026-12-12',minuteOfDay:1230,expiresAt:Timestamp.fromMillis(AT+1200000),ignoreWrittenToday:true});
async function seed(id,{today=false,...patch}={}){
 await db.doc('userLifecycle/'+id).set({status:'active',contentEpoch:1});
 await db.doc('users/'+id+'/preferences/current').set({boundaryHour:0});
 await db.doc('users/'+id+'/entryIndex/old').set({entryDate:'2026-12-11'});
 if(today)await db.doc('users/'+id+'/entryIndex/today').set({entryDate:'2026-12-12'});
 await db.doc('users/'+id+'/reminders/current').set({enabled:true,contentEpoch:1,minuteOfDay:1230,anonKey:'key_'+id,...patch});
}
beforeEach(async()=>{await fetch('http://'+process.env.FIRESTORE_EMULATOR_HOST+'/emulator/v1/projects/'+PROJECT+'/databases/(default)/documents',{method:'DELETE'});});
const parallel=async n=>{
 const sent=[];
 const runs=await Promise.all(Array.from({length:n},()=>makeReminderDispatch({db,now:()=>AT,pageSize:2,sendMessage:async v=>{sent.push(v.anonKey);return ok;}})()));
 return {sent,runs};
};
test('five parallel runs of one operator test send exactly one message',async()=>{
 for(const id of ['rem_0','rem_1','rem_2'])await seed(id,{today:true});
 await control.set(window());
 const {sent}=await parallel(5);
 assert.deepEqual(sent,['key_rem_1']);
 assert.deepEqual((await control.get()).data(),{mode:'off',closedTestId:'emulator-test'});
 assert.equal((await db.doc('users/rem_0/reminders/current').get()).data().lastAttemptKstDate,undefined);
});
test('five parallel normal runs: each subscriber once, people who wrote today never, real pages',async()=>{
 for(let i=0;i<5;i++)await seed('rem_'+i,{today:i===4});
 await seed('rem_off',{enabled:false});await seed('rem_other',{minuteOfDay:1110});
 await control.set({mode:'all'});
 const {sent}=await parallel(5);
 assert.deepEqual(sent.sort(),['key_rem_0','key_rem_1','key_rem_2','key_rem_3']);
});
