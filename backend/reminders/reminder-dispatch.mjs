/** Scheduled, at-most-once-per-service-day reminder dispatch.
 * Read only metadata (no diary body); each request uses verified server-only Toss subject.
 * Failures are deliberately not auto-retried: missing one reminder is safer than duplicate pushes.
 *
 * Runtime switch: Firestore ops/reminderDispatch (server-only; clients cannot read or write it).
 *   {mode:'off'}                                   nothing is sent (also when the document is missing or invalid)
 *   {mode:'allowlist', allowUids:[...]}            only these accounts (operator device QA)
 *   {mode:'allowlist', allowUids:[...], testDeploymentId:'<uuid>'}  same, through send-test-message so the push
 *                                                  opens that private bundle
 *   {mode:'all'}                                   every eligible subscriber
 * Changing it takes effect on the next 30-minute run, with no redeploy: this is the kill switch.
 */
const KST_OFFSET_MS=9*60*60*1000;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const minuteSlotKst = at => {
  const date=new Date(at+KST_OFFSET_MS);
  return date.getUTCHours()*60+Math.floor(date.getUTCMinutes()/30)*30;
};
export const serviceDayKst = (at,boundaryHour=0) => {
  const local=new Date(at+KST_OFFSET_MS);
  const bounded=Number.isInteger(boundaryHour)&&boundaryHour>=0&&boundaryHour<=4?boundaryHour:0;
  const adjusted=local.getUTCHours()<bounded?at-24*60*60*1000:at;
  return new Date(adjusted+KST_OFFSET_MS).toISOString().slice(0,10);
};

/** Fail-closed parse of the runtime switch. */
export function readDispatchControl(data){
  const mode=data?.mode;
  if(mode==='all')return {mode};
  if(mode==='allowlist'){
    const allowUids=Array.isArray(data.allowUids)?data.allowUids.filter(u=>typeof u==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(u)):[];
    if(!allowUids.length || allowUids.length>5)return {mode:'off'};
    const testDeploymentId=typeof data.testDeploymentId==='string'&&UUID.test(data.testDeploymentId)?data.testDeploymentId:null;
    return {mode,allowUids:new Set(allowUids),testDeploymentId};
  }
  return {mode:'off'};
}

/**
 * sendMessage({anonKey}) resolves to {accepted,pushSent,failReasons} (toss-send.mjs) and rejects only when the
 * outcome is unknown. pageSize documents are read per query; maxPerRun and timeBudgetMs stop a run that would
 * otherwise outlive the 540s scheduler timeout (reported as truncated, never retried later in the day).
 * ponytail: one scheduler run per slot, sequential pages with bounded parallel sends (~16/s at 8 workers);
 * move to Cloud Tasks fan-out if a single slot regularly exceeds maxPerRun.
 */
export function makeReminderDispatch({db,sendMessage,now=Date.now,pageSize=400,maxPerRun=5000,maxConcurrent=8,
  timeBudgetMs=420_000,control}) {
  if(!db||typeof sendMessage!=='function'||!Number.isInteger(pageSize)||pageSize<1||pageSize>1000
    || !Number.isInteger(maxPerRun)||maxPerRun<1||maxPerRun>20000
    || !Number.isInteger(maxConcurrent)||maxConcurrent<1||maxConcurrent>16)throw Error('reminder_config');
  return async function dispatch() {
    const started=now(), at=started, minuteOfDay=minuteSlotKst(at);
    const ctl=control??readDispatchControl((await db.collection('ops').doc('reminderDispatch').get()).data());
    const stats={slot:minuteOfDay,mode:ctl.mode,test:Boolean(ctl.testDeploymentId),eligible:0,excluded:0,skipped:0,
      attempted:0,accepted:0,pushSent:0,notDelivered:0,rejected:0,failed:0,failReasons:{},truncated:false};
    if(ctl.mode==='off')return stats;
    const processOne=async doc=>{
      if(doc.id!=='current'){stats.skipped++;return;}
      const userRef=doc.ref.parent.parent;
      if(!userRef || userRef.parent.id!=='users'){stats.skipped++;return;}
      const uid=userRef.id;
      if(ctl.mode==='allowlist' && !ctl.allowUids.has(uid)){stats.excluded++;return;}
      let claim;
      try {
        claim=await db.runTransaction(async tx=>{
          const lifecycle=db.collection('userLifecycle').doc(uid);
          const prefs=userRef.collection('preferences').doc('current');
          const [account,saved,preference]=await tx.getAll(lifecycle,doc.ref,prefs);
          const row=saved.data();
          if(account.data()?.status!=='active' || row?.contentEpoch!==account.data()?.contentEpoch || !row?.enabled || row.minuteOfDay!==minuteOfDay
             || typeof row.anonKey!=='string' || !row.anonKey){return null;}
          const day=serviceDayKst(at,preference.data()?.boundaryHour??0);
          const wallDay=serviceDayKst(at,0);
          if(row.lastAttemptServiceDate===day || row.lastAttemptKstDate===wallDay){return null;}
          // Index contains no body/title. It is updated atomically with the diary commit.
          const written=await tx.get(userRef.collection('entryIndex').where('entryDate','==',day).limit(1));
          if(!written.empty){return null;}
          // A full diary deletion turns reminders OFF. A racing old schedule still must not message an empty account.
          const anyEntry=await tx.get(userRef.collection('entryIndex').limit(1));
          if(anyEntry.empty)return null;
          // The claim is written BEFORE the network call: a crash or retry after this point cannot send twice today.
          tx.update(doc.ref,{lastAttemptServiceDate:day,lastAttemptKstDate:wallDay});
          return {anonKey:row.anonKey,day};
        });
      }catch{stats.failed++;return;}
      if(!claim){stats.skipped++;return;}
      // Best-effort recheck immediately before network I/O, after any user opt-out. Past this line the request
      // can no longer be cancelled: an opt-out landing during the HTTP call still lets this one message go.
      try{
        const latest=(await doc.ref.get()).data();
        const life=(await db.collection('userLifecycle').doc(uid).get()).data();
        if(life?.status!=='active' || !latest?.enabled || latest.contentEpoch!==life.contentEpoch ||
           latest.minuteOfDay!==minuteOfDay || latest.anonKey!==claim.anonKey){stats.skipped++;return;}
        const newlyWritten=await userRef.collection('entryIndex').where('entryDate','==',claim.day).limit(1).get();
        if(!newlyWritten.empty){stats.skipped++;return;}
      }catch{stats.failed++;return;}
      stats.attempted++;
      let result;
      try{result=await sendMessage({anonKey:claim.anonKey});}
      catch{stats.failed++;return;} // unknown outcome: never resent
      if(!result?.accepted){stats.rejected++;return;}
      stats.accepted++;
      const pushes=Number.isInteger(result.pushSent)?result.pushSent:0;
      stats.pushSent+=pushes;
      if(!pushes)stats.notDelivered++;
      for(const reason of result.failReasons??[])stats.failReasons[reason]=(stats.failReasons[reason]??0)+1;
      // A concurrent disable should never resurrect the target key or enable reminders.
      await doc.ref.update({lastSuccessServiceDate:claim.day}).catch(()=>{});
    };
    let cursor=null, seen=0;
    for(;;){
      let query=db.collectionGroup('reminders').where('enabled','==',true).where('minuteOfDay','==',minuteOfDay);
      if(cursor)query=query.startAfter(cursor);
      const page=await query.limit(pageSize).get();
      if(!page.docs.length)break;
      cursor=page.docs.at(-1);
      const docs=page.docs.slice(0,Math.max(0,maxPerRun-seen));
      seen+=docs.length; stats.eligible+=docs.length;
      let index=0;
      const worker=async()=>{while(index<docs.length){
        if(now()-started>timeBudgetMs){stats.truncated=true;return;}
        await processOne(docs[index++]);
      }};
      await Promise.all(Array.from({length:Math.min(maxConcurrent,docs.length)},()=>worker()));
      if(stats.truncated)break;
      if(seen>=maxPerRun){stats.truncated=page.docs.length>docs.length||page.docs.length===pageSize;break;}
      if(page.docs.length<pageSize)break;
    }
    return stats;
  };
}
