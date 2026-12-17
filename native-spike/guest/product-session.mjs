// Product orchestration for isolated QA only. No network/account API.
// A first-record acknowledgement is distinct from journal availability.
const snapshot=r=>JSON.stringify([r.id,r.entryDate,r.title,r.body,r.createdAt,r.referencePrompt??null]);
export function createProductSession(visit,journalFor){
  let active;
  function journal(state){
    if(!state.firstRecord)throw Error('missing_first_record');
    const scope=state.localGuestId+':'+snapshot(state.firstRecord);
    if(active&&active.scope!==scope)throw Error('guest_scope_changed');
    if(!active)active={scope,journal:journalFor(state.localGuestId,state.firstRecord)};
    return active.journal;
  }
  async function read(state){
    if(!state.firstRecord)return {kind:'empty'};
    try{return {kind:'ready',entries:await journal(state).open()};}
    catch{return {kind:'first-saved',record:state.firstRecord};}
  }
  return {
    async open(){return read(await visit.current());},
    async save(record){
      let state=await visit.current();
      if(!state.firstRecord||state.firstRecord.id===record.id){
        // Exact replay of a first-save with acknowledgement loss is checked by the original CAS flow.
        state=await visit.save(record);
        if(!state.firstRecord||snapshot(state.firstRecord)!==snapshot(record))throw Error('first_commit_not_confirmed');
        return read(state); // never claim the first record failed just because journal setup failed
      }
      // Additional records do not go through or rewrite the first-record vault.
      // Failed/ambiguous append is retried by the caller with the same immutable id/payload.
      const entries=await journal(state).append(record);
      return {kind:'ready',entries};
    }
  };
}

// Browser/iOS QA only. Explicitly volatile; not a production fallback or persistent data store.
export function createVolatileJournalDriver(){
  let owner;const rows=new Map();
  const read=()=>Array.from(rows.values(),r=>structuredClone(r));
  return {
    async list({guest}){
      if(owner!==guest)throw Error('guest_scope_changed');
      return {records:read()};
    },
    async append({guest,record}){
      owner??=guest;if(owner!==guest)throw Error('guest_scope_changed');
      const old=rows.get(record.id);
      if(old&&snapshot(old)!==snapshot(record))throw Error('record_conflict');
      if(!old){if(rows.size>=100)throw Error('journal_full');rows.set(record.id,structuredClone(record));}
      return {inserted:!old,records:read()};
    }
  };
}
