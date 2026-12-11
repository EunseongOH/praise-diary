/** Sends one approved functional template over mTLS. NO retries, redirects or user logging.
 * Secrets and the anonKey must never be embedded in Vite/public assets.
 */
import {X509Certificate,createPrivateKey} from 'node:crypto';
import https from 'node:https';

export const REMINDER_TEMPLATE_CODE='dajeongrok-diary-reminder';
export const REMINDER_SEND_URL='https://apps-in-toss-api.toss.im/api-partner/v1/apps-in-toss/messenger/send-message';
export const REMINDER_TEST_URL='https://apps-in-toss-api.toss.im/api-partner/v1/apps-in-toss/messenger/send-test-message';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

/** Toss's reviewed test-send endpoint, never the production scheduled send. */
export function buildReminderTestWireRequest({anonKey,deploymentId}){
  const {headers}=buildReminderWireRequest({anonKey});
  if(typeof deploymentId!=='string' || !UUID.test(deploymentId)) throw Error('reminder_test_deployment');
  const body=JSON.stringify({templateSetCode:REMINDER_TEMPLATE_CODE,deploymentId,context:{}});
  return {url:REMINDER_TEST_URL,body,headers:{...headers,'Content-Length':Buffer.byteLength(body)}};
}

/** Inspectable wire contract, with a strict single recipient and no diary data. */
export function buildReminderWireRequest({anonKey,templateSetCode=REMINDER_TEMPLATE_CODE}){
  if(templateSetCode!==REMINDER_TEMPLATE_CODE)throw Error('reminder_config_template');
  if(typeof anonKey!=='string'||!anonKey.trim()||anonKey.length>1024||/[\r\n]/.test(anonKey))
    throw Error('reminder_invalid_target');
  const body=JSON.stringify({templateSetCode,context:{}});
  return {url:REMINDER_SEND_URL,body,headers:{
    'Content-Type':'application/json','Content-Length':Buffer.byteLength(body),'x-anon-key':anonKey,
  }};
}

/** Known per-message reasons (Toss staff, techchat 5259/4344). Anything else is reported as OTHER, never echoed. */
const REACH_FAIL=new Set(['TERMS_DISAGREED_MEMBER','INSUFFICIENT_INFO_MEMBER','PERSONAL_ADS_DISAGREEMENT']);
const count=v=>Number.isInteger(v)&&v>=0?v:0;
/**
 * Splits what Toss tells us into three separate facts. None of them proves the phone displayed the push.
 *  accepted   HTTP 200 + resultType SUCCESS: the request was valid and taken (business errors are also HTTP 200).
 *  pushSent   success.sentPushCount: Toss handed it to its push channel. 0 is normal when the user turned
 *             the mini-app's notifications off in Toss settings (staff: "Count가 0으로 반환돼요").
 *  failReasons fail.sentPush[].reachedFailReason, normalised to a fixed code set.
 */
export function classifyReminderResponse(status,result){
  const success=result?.success;
  const accepted=status===200 && result?.resultType==='SUCCESS' && success!==null && typeof success==='object';
  if(!accepted)return {accepted:false,pushSent:0,messages:0,failReasons:[],errorCode:
    typeof result?.error?.errorCode==='string'&&/^[A-Z0-9_]{1,40}$/.test(result.error.errorCode)?result.error.errorCode:'UNKNOWN'};
  const failed=Array.isArray(success.fail?.sentPush)?success.fail.sentPush:[];
  return {accepted:true,pushSent:count(success.sentPushCount),messages:count(success.msgCount),
    failReasons:failed.map(item=>REACH_FAIL.has(item?.reachedFailReason)?item.reachedFailReason:'OTHER')};
}
/** Kept for the smoke script: accepted by the API AND at least one push handed to the channel. */
export function approvedReminderResponse(status,result){
  const r=classifyReminderResponse(status,result);
  return r.accepted && r.pushSent>0;
}

function postOnce(agent,wire,timeoutMs){
  return new Promise((resolve,reject)=>{
    const req=https.request(wire.url,{agent,method:'POST',signal:AbortSignal.timeout(timeoutMs),headers:wire.headers},res=>{
      let text='',bytes=0;
      res.on('data',chunk=>{bytes+=chunk.length;if(bytes>32*1024)req.destroy();else text+=chunk.toString('utf8');});
      res.on('end',()=>resolve({code:res.statusCode,body:text}));
      res.on('error',reject);
    });
    req.on('error',reject);req.end(wire.body);
  });
}
/** Returns a function that sends one message and resolves to classifyReminderResponse's result.
 * It rejects only when the outcome is unknown (network error, timeout, unreadable body): callers must NOT retry,
 * because Toss may already have sent it. A business FAIL resolves with accepted:false. */
export function createTossReminderSender({cert,key,templateSetCode,timeoutMs=5000,testDeploymentId=null}) {
  if(templateSetCode !== REMINDER_TEMPLATE_CODE) throw Error('reminder_config_template');
  if(testDeploymentId!==null && !UUID.test(String(testDeploymentId))) throw Error('reminder_test_deployment');
  try{
    if(!new X509Certificate(cert).checkPrivateKey(createPrivateKey(key)))throw Error();
  }catch{throw Error('reminder_config_cert');}
  const agent=new https.Agent({cert,key,keepAlive:false,minVersion:'TLSv1.2',rejectUnauthorized:true});
  return async ({anonKey})=>{
    const wire=testDeploymentId?buildReminderTestWireRequest({anonKey,deploymentId:testDeploymentId})
      :buildReminderWireRequest({anonKey,templateSetCode});
    const response=await postOnce(agent,wire,timeoutMs);
    let result;
    try{result=JSON.parse(response.body);}catch{throw Error('reminder_response_invalid');}
    return classifyReminderResponse(response.code,result);
  };
}
