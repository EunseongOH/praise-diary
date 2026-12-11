/** Explicit, operator-only test to ONE linked Toss test account.
 * Uses Toss's send-test-message endpoint, never the production send-message endpoint.
 * Do not run until an approved bundle deployment ID and consenting test account are known.
 * Never accept credentials, UID, or a target key on the command line or print them.
 */
import https from 'node:https';
import {X509Certificate,createPrivateKey} from 'node:crypto';
import {buildReminderTestWireRequest,approvedReminderResponse} from '../backend/reminders/toss-send.mjs';

if(process.argv.length!==3 || process.argv[2]!=='--send-test-only'){
 console.error('Test delivery is disabled; specify --send-test-only with secrets and a consenting test account in environment.');
 process.exitCode=2;
}else{
 const cert=process.env.TOSS_MTLS_CERT, key=process.env.TOSS_MTLS_PRIVATE_KEY;
 const anonKey=process.env.TOSS_TEST_ANON_KEY, deploymentId=process.env.TOSS_TEST_DEPLOYMENT_ID;
 try{
  if(!cert||!key||!anonKey||!deploymentId)throw Error('test_config_missing');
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
  console.log(JSON.stringify({testEndpoint:'send-test-message',accepted:true,
   messages:parsed.success.msgCount,pushes:parsed.success.sentPushCount??0,
   inbox:parsed.success.sentInboxCount??0}));
 }catch{
  console.error('Test send was not verified. Check approved campaign, consenting test target, deployment, mTLS and provider status.');
  process.exitCode=1;
 }
}
