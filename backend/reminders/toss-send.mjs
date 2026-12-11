/** Sends one approved functional template over mTLS. NO retries, redirects or user logging.
 * Secrets and the anonKey must never be embedded in Vite/public assets.
 */
import {X509Certificate,createPrivateKey} from 'node:crypto';
import https from 'node:https';

export const REMINDER_TEMPLATE_CODE='dajeongrok-diary-reminder';
export const REMINDER_SEND_URL='https://apps-in-toss-api.toss.im/api-partner/v1/apps-in-toss/messenger/send-message';
export const REMINDER_TEST_URL='https://apps-in-toss-api.toss.im/api-partner/v1/apps-in-toss/messenger/send-test-message';

/** Toss's reviewed test-send endpoint, never the production scheduled send. */
export function buildReminderTestWireRequest({anonKey,deploymentId}){
  const {headers}=buildReminderWireRequest({anonKey});
  if(typeof deploymentId!=='string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(deploymentId))
    throw Error('reminder_test_deployment');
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
/** HTTP success is not enough: Toss also sends resultType FAIL in JSON. */
export function approvedReminderResponse(status, result){
  return status===200 && result?.resultType==='SUCCESS' &&
    Number.isInteger(result?.success?.msgCount) && result.success.msgCount>0;
}
export function createTossReminderSender({cert,key,templateSetCode,timeoutMs=5000}) {
  if(templateSetCode !== REMINDER_TEMPLATE_CODE)
    throw Error('reminder_config_template');
  try{
    if(!new X509Certificate(cert).checkPrivateKey(createPrivateKey(key)))throw Error();
  }catch{throw Error('reminder_config_cert');}
  const agent=new https.Agent({cert,key,keepAlive:false,minVersion:'TLSv1.2',rejectUnauthorized:true});
  return async ({anonKey})=>{
    const wire=buildReminderWireRequest({anonKey,templateSetCode});
    const response=await new Promise((resolve,reject)=>{
      const req=https.request(wire.url,{agent,method:'POST',signal:AbortSignal.timeout(timeoutMs),headers:wire.headers},res=>{
        let text='',bytes=0;
        res.on('data',chunk=>{bytes+=chunk.length;if(bytes>32*1024)req.destroy();else text+=chunk.toString('utf8');});
        res.on('end',()=>resolve({code:res.statusCode,body:text}));
        res.on('error',reject);
      });
      req.on('error',reject);req.end(wire.body);
    });
    let result;
    try{result=JSON.parse(response.body);}catch{throw Error('reminder_response_invalid');}
    // A success HTTP code can contain a business-level FAIL response.
    if(!approvedReminderResponse(response.code,result))
      throw Error('reminder_not_accepted');
    return true;
  };
}
