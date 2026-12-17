// QA-only draft envelope; never reads/writes the first-record or journal files.
// An acknowledged editing draft expires 12 hours after its last edit. An ambiguous
// commit retains the same payload/id until reconciliation; it is never auto-resubmitted.
export const DRAFT_TTL_MS=12*60*60*1000;
const id=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
const str=(v,n)=>typeof v==='string'&&v.length<=n;
const instant=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const day=v=>typeof v==='string'&&/^20\d\d-\d\d-\d\d$/.test(v)&&instant(v+'T00:00:00Z')&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const recordShape=r=>r&&id(r.id)&&day(r.entryDate)&&str(r.title,200)&&str(r.body,12000)&&instant(r.createdAt)&&(r.referencePrompt===undefined||str(r.referencePrompt,500));
const recordKey=r=>JSON.stringify([r.id,r.entryDate,r.title,r.body,r.createdAt,r.referencePrompt??null]);
export const sameDraftRecord=(a,b)=>Boolean(a&&b&&recordKey(a)===recordKey(b));
function validateDraft(d){
  if(!d||!['editing','pending'].includes(d.phase)||!Number.isSafeInteger(d.updatedAt)||d.updatedAt<0||
    !recordShape(d.record)||(!d.record.body.trim()&&d.phase==='pending')||
    !(d.record.body.trim()||d.record.title.trim()||d.record.referencePrompt))throw Error('invalid_draft');
  return {phase:d.phase,updatedAt:d.updatedAt,record:{id:d.record.id,entryDate:d.record.entryDate,title:d.record.title,body:d.record.body,createdAt:d.record.createdAt,...(d.record.referencePrompt===undefined?{}:{referencePrompt:d.record.referencePrompt})}};
}
const key=s=>s===null?null:JSON.stringify([s.guest,s.revision,s.draft?.phase??null,s.draft?.updatedAt??null,s.draft?recordKey(s.draft.record):null]);
export function createDraftStore(driver,guest,now=Date.now){
  if(!id(guest))throw Error('invalid_draft_guest');
  let known,uncertain,chain=Promise.resolve();
  const serial=fn=>{const work=chain.then(fn);chain=work.catch(()=>{});return work;};
  async function read(){
    const snap=await driver.read();
    if(!snap||(snap.token===null)!==(snap.value===null)||(snap.token!==null&&typeof snap.token!=='string'))throw Error('draft_bad_response');
    const v=snap.value;
    if(v!==null){
      if(v?.version!==1||v.guest!==guest||!Number.isSafeInteger(v.revision)||v.revision<1)throw Error('draft_scope_or_schema');
      snap.value={version:1,guest,revision:v.revision,draft:v.draft===null?null:validateDraft(v.draft)};
    }
    if(known===undefined)known=snap.value;
    else if(uncertain&&key(snap.value)===key(uncertain))known=snap.value;
    else if(key(known)!==key(snap.value))throw Error('draft_conflict');
    uncertain=undefined;
    return snap;
  }
  async function replace(snap,draft){
    const next={version:1,guest,revision:(snap.value?.revision??0)+1,draft};
    uncertain=next;
    if(!await driver.compareAndSwap(snap.token,next))throw Error('draft_conflict');
    known=next;uncertain=undefined;
  }
  return {
    open:()=>serial(async()=>{
      const snap=await read(),d=snap.value?.draft??null;
      if(d?.phase==='editing'&&now()-d.updatedAt>=DRAFT_TTL_MS){await replace(snap,null);return null;}
      return structuredClone(d);
    }),
    checkpoint:d=>serial(async()=>{
      const next=validateDraft(d),snap=await read(),old=snap.value?.draft;
      if(old&&old.record.id!==next.record.id)throw Error('draft_identity_conflict');
      if(old?.phase==='pending'){
        if(next.phase==='pending'&&sameDraftRecord(old.record,next.record))return;
        throw Error('draft_commit_pending');
      }
      await replace(snap,next);
    }),
    clear:(recordId,confirmed=false)=>serial(async()=>{
      const snap=await read(),old=snap.value?.draft;
      if(!old)return;
      if(old.record.id!==recordId||(old.phase==='pending'&&!confirmed))throw Error('draft_clear_refused');
      await replace(snap,null);
    })
  };
}
export function createVolatileDraftDriver(){
  let value=null,token=null;
  return {
    async read(){return {token,value:structuredClone(value)};},
    async compareAndSwap(expected,next){if(token!==expected)return false;value=structuredClone(next);token=crypto.randomUUID();return true;}
  };
}
