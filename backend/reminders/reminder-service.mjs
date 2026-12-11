/** Authenticated opt-in diary reminder settings. No text or user-chosen IDs are accepted.
 * The anonKey is received ONLY from a fresh, verified Toss mTLS code exchange after the SDK agreement.
 * All reminder documents are server-only (Firestore security rules deny client access).
 * This module NEVER sends a push; that is a separate scheduled, approval-gated function.
 */
import { generationOf, generationUid } from '../auth/verified-user-id.mjs';

export const validReminderMinute = m => Number.isInteger(m) && m >= 0 && m < 1440 && m % 30 === 0;
const isUid = s => typeof s === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(s) && !/^__.*__$/.test(s);
const allowedFields = (o, names) => o && typeof o === 'object' && !Array.isArray(o)
  && Object.keys(o).every(k => names.includes(k)) && names.every(k => Object.hasOwn(o,k));
const status = (code, payload, origin) => new Response(JSON.stringify(payload), {status:code,
  headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin',
    ...(origin ? {'Access-Control-Allow-Origin':origin} : {})}});
const err = (code, label) => Object.assign(new Error(label), { statusCode:code, publicCode:label });
function summary(stored) {
  return { enabled:stored?.enabled === true && typeof stored.anonKey === 'string',
    minuteOfDay:validReminderMinute(stored?.minuteOfDay)?stored.minuteOfDay:null,
    offered: Boolean(stored?.offeredAt) };
}
/**
 * Requests:
 * GET /reminder -> current state
 * POST /reminder/offer -> server-owned first invitation marker, once per account
 * PUT /reminder/enable {minuteOfDay,code} -> verifies a NEW one-time Toss code binds subject to Firebase uid
 * PUT /reminder/time {minuteOfDay} -> no repeated SDK step for an active subscriber
 * POST /reminder/disable {} -> deletes send-target key; deactivation even after Toss's separate switch is off
 */
export function makeReminderApi({db,verifyIdToken,exchangeCodeWithToss,deriveAppUserId,pepper,allowedOrigins,now=Date.now}) {
  if (!db || typeof verifyIdToken!=='function' || typeof exchangeCodeWithToss!=='function'
    || typeof deriveAppUserId!=='function' || typeof pepper!=='string' || pepper.length<32
    || !Array.isArray(allowedOrigins) || !allowedOrigins.length) throw Error('reminder_config');
  const readBody = async request => {
    if (!(request.headers.get('Content-Type')??'').toLowerCase().startsWith('application/vnd.dajeongrok+json')) throw err(415,'invalid');
    if (Number(request.headers.get('Content-Length')) > 4096) throw err(413,'invalid');
    const raw=await request.text();
    if (raw.length>4096) throw err(413,'invalid');
    try { return JSON.parse(raw); } catch { throw err(422,'invalid'); }
  };
  const withAccount = async uid => {
    const life=await db.collection('userLifecycle').doc(uid).get();
    if (!life.exists || life.data()?.status!=='active') throw err(410,'account_unavailable');
    return life.data();
  };
  return async request => {
    const origin=request.headers.get('Origin');
    if (!origin || !allowedOrigins.includes(origin)) return status(403,{error:'unauthorized'},null);
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{
      'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization,Content-Type',
      'Access-Control-Allow-Methods':'GET,PUT,POST,OPTIONS','Access-Control-Max-Age':'300',
      'Cache-Control':'no-store','Vary':'Origin'}});
    try {
      const token=/^Bearer (\S+)$/.exec(request.headers.get('Authorization')??'')?.[1];
      if(!token) throw err(401,'unauthorized');
      let user;try {user=await verifyIdToken(token);}catch{throw err(401,'unauthorized');}
      if(!isUid(user?.uid) || user?.firebase?.sign_in_provider!=='custom') throw err(401,'unauthorized');
      const uid=user.uid;
      const activeAccount=await withAccount(uid);
      const ref=db.collection('users').doc(uid).collection('reminders').doc('current');
      const route=new URL(request.url).pathname;
      if(request.method==='GET' && route==='/reminder'){
        const saved=(await ref.get()).data();
        const active=saved?.contentEpoch===activeAccount.contentEpoch?saved:null;
        return status(200,{...summary(active),serverNow:now()},origin);
      }
      if(request.method==='POST' && route==='/reminder/offer'){
        const body=await readBody(request);if(!allowedFields(body,[]))throw err(422,'invalid');
        // Only after an actual diary commit, not an arbitrary page visit.
        const index=await db.collection('users').doc(uid).collection('entryIndex').limit(1).get();
        if(index.empty)throw err(409,'not_written');
        const first=await db.runTransaction(async tx=>{
          const [life,saved]=await tx.getAll(db.collection('userLifecycle').doc(uid),ref);
          if(life.data()?.status!=='active')throw err(410,'account_unavailable');
          const prev=saved.data();
          if(prev?.offeredAt || prev?.enabled)return false;
          tx.set(ref,{...prev,enabled:false,minuteOfDay:prev?.minuteOfDay??null,
            offeredAt:new Date(now()),updatedAt:new Date(now())},{merge:false});
          return true;
        });
        return status(200,{first,serverNow:now()},origin);
      }
      if(request.method==='PUT' && route==='/reminder/enable'){
        const body=await readBody(request);
        if(!allowedFields(body,['minuteOfDay','code']) || !validReminderMinute(body.minuteOfDay) ||
           typeof body.code!=='string' || body.code.length<1 || body.code.length>3500)throw err(422,'invalid');
        // The signed-in UID is derived from exactly the Toss identity proven by THIS fresh exchange.
        let verified;
        try{verified=await exchangeCodeWithToss(body.code);}catch{throw err(503,'verification_unavailable');}
        if(typeof verified?.subject!=='string' || !verified.subject) throw err(401,'unauthorized');
        const {generation}=generationOf(uid);
        const base=await deriveAppUserId({verifiedSubject:verified.subject,appId:'dajeongrok',secretPepper:pepper});
        if(generationUid(base,generation)!==uid)throw err(401,'unauthorized');
        const result=await db.runTransaction(async tx=>{
          const [life,saved]=await tx.getAll(db.collection('userLifecycle').doc(uid),ref);
          if(life.data()?.status!=='active')throw err(410,'account_unavailable');
          const existing=await tx.get(db.collection('users').doc(uid).collection('entryIndex').limit(1));
          if(existing.empty)throw err(409,'not_written');
          const prev=saved.data()??{}, at=new Date(now());
          const next={enabled:true,minuteOfDay:body.minuteOfDay,contentEpoch:life.data().contentEpoch,anonKey:verified.subject,
            offeredAt:prev.offeredAt??at,consentAt:at,lastAttemptServiceDate:prev.lastAttemptServiceDate??null,
            lastAttemptKstDate:prev.lastAttemptKstDate??null,lastSuccessServiceDate:prev.lastSuccessServiceDate??null,updatedAt:at,version:(prev.version??0)+1};
          tx.set(ref,next);
          return summary(next);
        });
        return status(200,{...result,serverNow:now()},origin);
      }
      if(request.method==='PUT' && route==='/reminder/time'){
        const body=await readBody(request);
        if(!allowedFields(body,['minuteOfDay']) || !validReminderMinute(body.minuteOfDay))throw err(422,'invalid');
        const result=await db.runTransaction(async tx=>{
          const [life,saved]=await tx.getAll(db.collection('userLifecycle').doc(uid),ref);
          if(life.data()?.status!=='active')throw err(410,'account_unavailable');
          const prev=saved.data();
          if(!prev?.enabled || typeof prev.anonKey!=='string' || prev.contentEpoch!==life.data().contentEpoch)throw err(409,'not_enabled');
          if(prev.minuteOfDay===body.minuteOfDay)return summary(prev);
          tx.update(ref,{minuteOfDay:body.minuteOfDay,updatedAt:new Date(now()),version:(prev.version??0)+1});
          return summary({...prev,minuteOfDay:body.minuteOfDay});
        });
        return status(200,{...result,serverNow:now()},origin);
      }
      if(request.method==='POST' && route==='/reminder/disable'){
        const body=await readBody(request);if(!allowedFields(body,[]))throw err(422,'invalid');
        const result=await db.runTransaction(async tx=>{
          const [life,saved]=await tx.getAll(db.collection('userLifecycle').doc(uid),ref);
          if(life.data()?.status!=='active')throw err(410,'account_unavailable');
          const prev=saved.data();
          if(!prev)return summary(null);
          // Replace the entire document; do not retain the send-target identity after opt-out.
          const next={enabled:false,minuteOfDay:prev.minuteOfDay??null,offeredAt:prev.offeredAt??null,
            lastAttemptServiceDate:prev.lastAttemptServiceDate??null,
            lastAttemptKstDate:prev.lastAttemptKstDate??null,updatedAt:new Date(now()),version:(prev.version??0)+1};
          tx.set(ref,next);
          return summary(next);
        });
        return status(200,{...result,serverNow:now()},origin);
      }
      throw err(404,'invalid');
    }catch(error){
      return status(error?.statusCode??503,{error:error?.publicCode??'unavailable'},origin);
    }
  };
}
