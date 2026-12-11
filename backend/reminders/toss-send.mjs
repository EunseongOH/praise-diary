/** Sends one approved functional template over mTLS. NO retries, redirects or user logging.
 * Secrets and the anonKey must never be embedded in Vite/public assets.
 */
import {X509Certificate,createPrivateKey} from 'node:crypto';
import https from 'node:https';

const SEND_URL='https://apps-in-toss-api.toss.im/api-partner/v1/apps-in-toss/messenger/send-message';
export function createTossReminderSender({cert,key,templateSetCode,timeoutMs=5000}) {
  if(typeof templateSetCode!=='string'||!/^dajeongrok-[A-Za-z0-9_-]{1,100}$/.test(templateSetCode))
    throw Error('reminder_config_template');
  try{
    if(!new X509Certificate(cert).checkPrivateKey(createPrivateKey(key)))throw Error();
  }catch{throw Error('reminder_config_cert');}
  const agent=new https.Agent({cert,key,keepAlive:false,minVersion:'TLSv1.2',rejectUnauthorized:true});
  return async ({anonKey})=>{
    if(typeof anonKey!=='string'||!anonKey||anonKey.length>1024)throw Error('reminder_invalid_target');
    const body=JSON.stringify({templateSetCode,context:{}});
    const response=await new Promise((resolve,reject)=>{
      const req=https.request(SEND_URL,{agent,method:'POST',signal:AbortSignal.timeout(timeoutMs),headers:{
        'Content-Type':'application/json','Content-Length':Buffer.byteLength(body),'x-anon-key':anonKey}},res=>{
        let text='',bytes=0;
        res.on('data',chunk=>{bytes+=chunk.length;if(bytes>32*1024)req.destroy();else text+=chunk.toString('utf8');});
        res.on('end',()=>resolve({code:res.statusCode,body:text}));
        res.on('error',reject);
      });
      req.on('error',reject);req.end(body);
    });
    let result;
    try{result=JSON.parse(response.body);}catch{throw Error('reminder_response_invalid');}
    // A success HTTP code can contain a business-level FAIL response.
    if(response.code!==200||result?.resultType!=='SUCCESS'||result?.success?.msgCount<1)
      throw Error('reminder_not_accepted');
    return true;
  };
}
