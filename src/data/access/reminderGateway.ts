import { validReminderMinute } from '../../notifications/reminder-time.mjs';

export type ReminderState = {enabled:boolean;minuteOfDay:number|null;offered:boolean};
export type ReminderGateway = {
  get:()=>Promise<ReminderState>;
  markOffer:()=>Promise<boolean>;
  enable:(minuteOfDay:number,code:string)=>Promise<ReminderState>;
  changeTime:(minuteOfDay:number)=>Promise<ReminderState>;
  disable:()=>Promise<ReminderState>;
};

/** Authenticated server gateway. No Firebase UID or Toss anonKey is ever supplied by the client. */
export function createReminderGateway({baseUrl,isCurrentUser,getIdToken,request=fetch}:{
  baseUrl:string;
  isCurrentUser:()=>boolean;
  getIdToken:()=>Promise<string>;
  request?:typeof fetch;
}):ReminderGateway{
  if(!/^https:\/\//.test(baseUrl)&&!/^http:\/\/127\.0\.0\.1:\d+$/.test(baseUrl))
    throw Error('invalid_reminder_url');
  const check=()=>{if(!isCurrentUser())throw Error('account_changed');};
  async function send<T>(method:'GET'|'PUT'|'POST',path:string,body?:object):Promise<T>{
    check();
    const token=await getIdToken();check();
    let response:Response;
    try{
      response=await request(baseUrl.replace(/\/$/,'')+path,{method,
        headers:{Authorization:`Bearer ${token}`,...(body?{'Content-Type':'application/vnd.dajeongrok+json'}:{})},
        ...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',credentials:'omit',
        redirect:'error',signal:AbortSignal.timeout(10000)});
    }catch{check();throw Error('reminder_unavailable');}
    check();
    if(!response.ok)throw Error('reminder_unavailable');
    const payload=await response.json() as T;check();
    return payload;
  }
  const safeMinute=(minute:number)=>{
    if(!validReminderMinute(minute))throw Error('invalid_reminder_time');
    return minute;
  };
  return {
    get:()=>send('GET','/reminder'),
    markOffer:async()=> (await send<{first:boolean}>('POST','/reminder/offer',{})).first,
    enable:(minuteOfDay,code)=>send('PUT','/reminder/enable',{minuteOfDay:safeMinute(minuteOfDay),code}),
    changeTime:minuteOfDay=>send('PUT','/reminder/time',{minuteOfDay:safeMinute(minuteOfDay)}),
    disable:()=>send('POST','/reminder/disable',{}),
  };
}
