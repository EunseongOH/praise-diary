/** Explicit, operator-only test to ONE linked Toss test account.
 * Uses Toss's send-test-message endpoint, never the production send-message endpoint.
 * Do not run until an approved bundle deployment ID and consenting test account are known.
 * Never accept credentials, UID, or a target key on the command line or print them.
 */
import https from 'node:https';
import {X509Certificate,createPrivateKey} from 'node:crypto';
import {buildReminderTestWireRequest,approvedReminderResponse} from '../backend/reminders/toss-send.mjs';

/** Optional safer target retrieval: authenticated Google ADC reads ONLY one requested account
 * after its SDK agreement was confirmed, never lists all registered users. */
async function consentingFirebaseTarget(uid){
  if(!/^u_[0-9a-f]{64}(?:_g[1-9]\d*)?$/.test(uid))throw Error('test_uid_invalid');
  const {initializeApp,applicationDefault}=await import('firebase-admin/app');
  const {getFirestore}=await import('firebase-admin/firestore');
  const app=initializeApp({credential:applicationDefault(),projectId:'dajeongrok-a5f49'},'one-account-smoke');
  const db=getFirestore(app);
  const [life,reminder]=await Promise.all([
    db.collection('userLifecycle').doc(uid).get(),
    db.collection('users').doc(uid).collection('reminders').doc('current').get(),
  ]);
  const current=life.data(), saved=reminder.data();
  if(current?.status!=='active' || !saved?.enabled ||
    saved.contentEpoch!==current.contentEpoch || !saved.consentAt ||
    typeof saved.anonKey!=='string' || !saved.anonKey.trim())throw Error('test_account_has_no_active_agreement');
  return saved.anonKey;
}

if(process.argv.length!==3 || process.argv[2]!=='--send-test-only'){
 console.error('Test delivery is disabled; specify --send-test-only with secrets and a consenting test account in environment.');
 process.exitCode=2;
}else{
 const cert=process.env.TOSS_MTLS_CERT, key=process.env.TOSS_MTLS_PRIVATE_KEY;
 const deploymentId=process.env.TOSS_TEST_DEPLOYMENT_ID;
 const uid=process.env.TOSS_TEST_FIREBASE_UID;
 const providedKey=process.env.TOSS_TEST_ANON_KEY;
 try{
  if(!cert||!key||!deploymentId)throw Error('test_config_missing');
  if(Boolean(uid)===Boolean(providedKey))throw Error('test_target_ambiguous');
  // A local operator must deliberately confirm the test targets their OWN consenting account.
  if(process.env.TOSS_TEST_OWN_ACCOUNT_ONLY!=='YES')throw Error('test_confirmation_required');
  const anonKey=uid?await consentingFirebaseTarget(uid):providedKey;
  if(!new X509Certificate(cert).checkPrivateKey(createPrivateKey(key)))throw Error('test_config_invalid');
  const wire=buildReminderTestWireRequest({anonKey,deploymentId});
  const agent=new https.Agent({cert,key,keepAlive:false, rejectUnauthorized:true,minVersion:'TLSv1.2'});
  const response=await new Promise((resolve,reject)=>{
   const req=https.request(wire.url,{method:'POST',agent,headers:wire.headers,signal:AbortSignal.timeout(7000)},res=>{
     let body='',bytes=0;
     res.on('data',buf=>{bytes+=buf.length;if(bytes>32*1024)req.destroy();else body+=buf.toString('utf8');});
     res.on('end',()=>resolve({status:res.statusCode,body}));
     res.on('error',reject);
   });
   req.on('error',reject);req.end(wire.body);
  });
  let parsed;
  try{parsed=JSON.parse(response.body);}catch{throw Error('provider_response_invalid');}
  if(!approvedReminderResponse(response.status,parsed))throw Error('provider_test_rejected');
  // No user identifier, deployment ID or provider message ID in stdout/stderr.
  const pushes=parsed.success.sentPushCount??0,inbox=parsed.success.sentInboxCount??0;
  console.log(JSON.stringify({testEndpoint:'send-test-message',apiAccepted:true,
   messages:parsed.success.msgCount,pushes,inbox,actualDeviceDelivery:'not_verified'}));
  if(pushes===0)process.exitCode=1; // API may accept but OS push was not delivered.
 }catch{
  console.error('Test send was not verified. Check approved campaign, consenting test target, deployment, mTLS and provider status.');
  process.exitCode=1;
 }
}
