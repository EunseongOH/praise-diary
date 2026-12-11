/** Scheduled, at-most-once-per-service-day reminder dispatch.
 * Read only metadata (no diary body); each request uses verified server-only Toss subject.
 * Failures are deliberately not auto-retried: missing one reminder is safer than duplicate pushes.
 */
const KST_OFFSET_MS=9*60*60*1000;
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

export function makeReminderDispatch({db,sendMessage,now=Date.now,maxUsers=400,maxConcurrent=8}) {
  if(!db||typeof sendMessage!=='function'||!Number.isInteger(maxUsers)||maxUsers<1||maxUsers>1000
    || !Number.isInteger(maxConcurrent)||maxConcurrent<1||maxConcurrent>16)throw Error('reminder_config');
  return async function dispatch() {
    const at=now(), minuteOfDay=minuteSlotKst(at);
    // Firestore composite COLLECTION_GROUP index: enabled ASC, minuteOfDay ASC.
    const list=await db.collectionGroup('reminders').where('enabled','==',true)
      .where('minuteOfDay','==',minuteOfDay).limit(maxUsers+1).get();
    const docs=list.docs.slice(0,maxUsers);
    let skipped=0,attempted=0,accepted=0,failed=0;
    // Bounded concurrency: a slow 5s API response must not delay 400 users beyond the 540s scheduler timeout.
    // Each document is claimed under a Firestore transaction before it reaches the network.
    let index=0;
    const worker=async()=>{while(index<docs.length){
      const doc=docs[index++];
      if(doc.id!=='current'){skipped++;continue;}
      const userRef=doc.ref.parent.parent;
      if(!userRef || userRef.parent.id!=='users'){skipped++;continue;}
      const uid=userRef.id;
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
          const sameDay=userRef.collection('entryIndex').where('entryDate','==',day).limit(1);
          const written=await tx.get(sameDay);
          if(!written.empty){return null;}
          // A full diary deletion turns reminders OFF. A racing old schedule still must not message an empty account.
          const anyEntry=await tx.get(userRef.collection('entryIndex').limit(1));
          if(anyEntry.empty)return null;
          tx.update(doc.ref,{lastAttemptServiceDate:day,lastAttemptKstDate:wallDay});
          return {anonKey:row.anonKey,day};
        });
      }catch{failed++;continue;}
      if(!claim){skipped++;continue;}
      attempted++;
      // This is a verified, user-initiated schedule. No advertising or content personalization.
      try{
        // Best-effort recheck immediately before network I/O, after any user opt-out.
        const latest=(await doc.ref.get()).data();
        const life=(await db.collection('userLifecycle').doc(uid).get()).data();
        if(life?.status!=='active' || !latest?.enabled || latest.contentEpoch!==life.contentEpoch ||
           latest.minuteOfDay!==minuteOfDay || latest.anonKey!==claim.anonKey){skipped++;continue;}
        // A diary may be saved after the transactional claim; skip it if it appeared before dispatch.
        const newlyWritten=await userRef.collection('entryIndex').where('entryDate','==',claim.day).limit(1).get();
        if(!newlyWritten.empty){skipped++;continue;}
        const result=await sendMessage({anonKey:claim.anonKey});
        if(result===false)throw Error('not_accepted');
        accepted++;
        // A concurrent disable should never resurrect the target key or enable reminders.
        await doc.ref.update({lastSuccessServiceDate:claim.day}).catch(()=>{});
      }catch{failed++;}
    }};
    await Promise.all(Array.from({length:Math.min(maxConcurrent,docs.length)},()=>worker()));
    return {slot:minuteOfDay,eligible:docs.length,attempted,accepted,skipped,failed,
      truncated:list.size>maxUsers};
  };
}
