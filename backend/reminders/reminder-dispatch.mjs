/** Scheduled, at-most-once-per-service-day reminder dispatch.
 * Read only metadata (no diary body); each request uses verified server-only Toss subject.
 * Failures are deliberately not auto-retried: missing one reminder is safer than duplicate pushes.
 *
 * Runtime switch: Firestore ops/reminderDispatch (server-only; clients cannot read or write it).
 *   {mode:'off'}                                   nothing is sent (also when the document is missing or invalid)
 *   {mode:'allowlist', allowUids:[...]}            only these accounts (operator device QA)
 *   {mode:'allowlist', allowUids:[...], testDeploymentId:'<uuid>'}  same, through send-test-message so the push
 *                                                  opens that private bundle
 *   {mode:'operator-test', ...}                    ONE test message to ONE account at ONE slot, see readDispatchControl
 *   {mode:'all'}                                   every eligible subscriber
 * Changing it takes effect on the next 30-minute run, or between pages of a run in progress, with no redeploy:
 * this is the kill switch.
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

const isUid=u=>typeof u==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(u);
const millis=v=>typeof v?.toMillis==='function'?v.toMillis():NaN;
/** Fail-closed parse of the runtime switch.
 * operator-test is the only mode that may message someone who already wrote today. It needs every field:
 *   {mode, testId, uid, testDeploymentId, kstDate:'YYYY-MM-DD', minuteOfDay, expiresAt:Timestamp, ignoreWrittenToday:true}
 * and counts only inside that exact 30-minute slot, before expiresAt. Earlier it waits; later it reads as off.
 * The claim transaction turns the switch off before the request leaves, so it can be used once. */
export function readDispatchControl(data,at=Date.now()){
  const mode=data?.mode;
  if(mode==='operator-test'){
    const {testId,uid,testDeploymentId,kstDate,minuteOfDay}=data, expiresAt=millis(data.expiresAt);
    if(typeof testId!=='string'||!/^[A-Za-z0-9_-]{8,64}$/.test(testId)||!isUid(uid)
      ||typeof testDeploymentId!=='string'||!UUID.test(testDeploymentId)
      ||!/^\d{4}-\d{2}-\d{2}$/.test(kstDate??'')||!Number.isInteger(minuteOfDay)||minuteOfDay<0||minuteOfDay>1410||minuteOfDay%30
      ||!Number.isFinite(expiresAt)||data.ignoreWrittenToday!==true)return {mode:'off'};
    const slotStart=Date.parse(kstDate+'T00:00:00Z')-KST_OFFSET_MS+minuteOfDay*60000;
    if(at>=expiresAt||at>=slotStart+30*60000)return {mode:'off',expiredTestId:testId};
    if(at<slotStart)return {mode:'off',pendingTest:true};
    return {mode,testId,uid,testDeploymentId,expiresAt:Math.min(expiresAt,slotStart+30*60000)};
  }
  if(mode==='all')return {mode};
  if(mode==='allowlist'){
    const allowUids=Array.isArray(data.allowUids)?data.allowUids.filter(isUid):[];
    if(!allowUids.length || allowUids.length>5)return {mode:'off'};
    const testDeploymentId=typeof data.testDeploymentId==='string'&&UUID.test(data.testDeploymentId)?data.testDeploymentId:null;
    return {mode,allowUids:new Set(allowUids),testDeploymentId};
  }
  return {mode:'off'};
}

/**
 * sendMessage({anonKey,testDeploymentId}) resolves to {accepted,pushSent,failReasons} (toss-send.mjs) and rejects only when the
 * outcome is unknown. pageSize documents are read per query; maxPerRun and timeBudgetMs stop a run that would
 * otherwise outlive the 540s scheduler timeout (reported as truncated, never retried later in the day).
 * ponytail: one scheduler run per slot, sequential pages with bounded parallel sends (~16/s at 8 workers);
 * move to Cloud Tasks fan-out if a single slot regularly exceeds maxPerRun.
 */
export function makeReminderDispatch({db,sendMessage,now=Date.now,pageSize=400,maxPerRun=5000,maxConcurrent=8,
  timeBudgetMs=420_000}) {
  if(!db||typeof sendMessage!=='function'||!Number.isInteger(pageSize)||pageSize<1||pageSize>1000
    || !Number.isInteger(maxPerRun)||maxPerRun<1||maxPerRun>20000
    || !Number.isInteger(maxConcurrent)||maxConcurrent<1||maxConcurrent>16)throw Error('reminder_config');
  return async function dispatch() {
    const started=now(), at=started, minuteOfDay=minuteSlotKst(at);
    const switchRef=db.collection('ops').doc('reminderDispatch');
    const ctl=readDispatchControl((await switchRef.get()).data(),at);
    const oneTest=ctl.mode==='operator-test';
    /** Turns one test window off, and only that one: a newer setting is never overwritten. */
    const closeTest=testId=>db.runTransaction(async tx=>{
      const saved=(await tx.get(switchRef)).data();
      if(saved?.mode==='operator-test'&&saved.testId===testId)tx.set(switchRef,{mode:'off',closedTestId:testId});
    }).catch(()=>{});
    const stats={slot:minuteOfDay,mode:ctl.mode,test:Boolean(ctl.testDeploymentId),eligible:0,excluded:0,skipped:0,
      attempted:0,accepted:0,pushSent:0,notDelivered:0,rejected:0,failed:0,failReasons:{},rejectCodes:{},skipReasons:{},truncated:false,stopped:false};
    if(ctl.pendingTest)stats.pendingTest=true;
    if(ctl.expiredTestId)await closeTest(ctl.expiredTestId);
    if(ctl.mode==='off')return stats;
    const skip=reason=>{stats.skipped++;stats.skipReasons[reason]=(stats.skipReasons[reason]??0)+1;};
    const processOne=async doc=>{
      if(doc.id!=='current'){skip('not_current');return;}
      const userRef=doc.ref.parent.parent;
      if(!userRef || userRef.parent.id!=='users'){skip('not_user');return;}
      const uid=userRef.id;
      if((ctl.mode==='allowlist' && !ctl.allowUids.has(uid)) || (oneTest && uid!==ctl.uid)){stats.excluded++;return;}
      let claim;
      try {
        claim=await db.runTransaction(async tx=>{
          const lifecycle=db.collection('userLifecycle').doc(uid);
          const prefs=userRef.collection('preferences').doc('current');
          const [account,saved,preference]=await tx.getAll(lifecycle,doc.ref,prefs);
          const row=saved.data();
          if(oneTest){ // still this unused test? A parallel run may have taken it already.
            const live=readDispatchControl((await tx.get(switchRef)).data(),now());
            if(live.mode!=='operator-test'||live.testId!==ctl.testId||live.uid!==uid||live.testDeploymentId!==ctl.testDeploymentId)return {skip:'test_closed'};
          }
          if(account.data()?.status!=='active' || row?.contentEpoch!==account.data()?.contentEpoch)return {skip:'account'};
          if(!row?.enabled || typeof row.anonKey!=='string' || !row.anonKey)return {skip:'not_enabled'};
          if(row.minuteOfDay!==minuteOfDay)return {skip:'other_time'};
          const day=serviceDayKst(at,preference.data()?.boundaryHour??0);
          const wallDay=serviceDayKst(at,0);
          if(row.lastAttemptServiceDate===day || row.lastAttemptKstDate===wallDay)return {skip:'already_attempted'};
          // Index contains no body/title. It is updated atomically with the diary commit.
          // Only the operator's single test ignores today's diary. Every other mode always skips it.
          if(!oneTest){
            const written=await tx.get(userRef.collection('entryIndex').where('entryDate','==',day).limit(1));
            if(!written.empty)return {skip:'written'};
          }
          // A full diary deletion turns reminders OFF. A racing old schedule still must not message an empty account.
          const anyEntry=await tx.get(userRef.collection('entryIndex').limit(1));
          if(anyEntry.empty)return {skip:'no_diary'};
          // The claim is written BEFORE the network call: a crash or retry after this point cannot send twice today.
          tx.update(doc.ref,{lastAttemptServiceDate:day,lastAttemptKstDate:wallDay});
          if(oneTest)tx.set(switchRef,{mode:'off',closedTestId:ctl.testId}); // same commit: used once, off again
          return {anonKey:row.anonKey,day};
        });
      }catch{stats.failed++;return;}
      if(claim.skip){skip(claim.skip);return;}
      // Best-effort recheck immediately before network I/O, after any user opt-out. Past this line the request
      // can no longer be cancelled: an opt-out landing during the HTTP call still lets this one message go.
      try{
        const latest=(await doc.ref.get()).data();
        const life=(await db.collection('userLifecycle').doc(uid).get()).data();
        if(life?.status!=='active' || !latest?.enabled || latest.contentEpoch!==life.contentEpoch ||
           latest.minuteOfDay!==minuteOfDay || latest.anonKey!==claim.anonKey){skip('changed');return;}
        if(oneTest){if(now()>=ctl.expiresAt){skip('test_closed');return;}}
        else{
          const newlyWritten=await userRef.collection('entryIndex').where('entryDate','==',claim.day).limit(1).get();
          if(!newlyWritten.empty){skip('written');return;}
        }
      }catch{stats.failed++;return;}
      stats.attempted++;
      let result;
      try{result=await sendMessage({anonKey:claim.anonKey,testDeploymentId:ctl.testDeploymentId??null});}
      catch{stats.failed++;return;} // unknown outcome: never resent
      if(!result?.accepted){
        const code=result?.errorCode??'UNKNOWN'; // already limited to [A-Z0-9_] by the sender
        stats.rejected++;stats.rejectCodes[code]=(stats.rejectCodes[code]??0)+1;return;
      }
      stats.accepted++;
      const pushes=Number.isInteger(result.pushSent)?result.pushSent:0;
      stats.pushSent+=pushes;
      if(!pushes)stats.notDelivered++;
      for(const reason of result.failReasons??[])stats.failReasons[reason]=(stats.failReasons[reason]??0)+1;
      // A concurrent disable should never resurrect the target key or enable reminders.
      await doc.ref.update({lastSuccessServiceDate:claim.day}).catch(()=>{});
    };
    if(oneTest){
      // Reads this one account's document and nothing else: no subscriber query exists on this path.
      stats.eligible=1;
      try{await processOne(await db.collection('users').doc(ctl.uid).collection('reminders').doc('current').get());}
      catch{stats.failed++;}
      finally{await closeTest(ctl.testId);}
      return stats;
    }
    let cursor=null, seen=0;
    for(;;){
      // The kill switch also stops a run in progress, before its next page.
      if(cursor && readDispatchControl((await switchRef.get()).data(),now()).mode!==ctl.mode){stats.stopped=true;break;}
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
