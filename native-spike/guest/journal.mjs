// Append-only QA coordinator. The native adapter is the persistence boundary.
// The first-record vault is retained and copied by immutable ID, never migrated destructively.
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
function normalized(r){
  if(!r||!uuid(r.id)||typeof r.entryDate!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(r.entryDate)||
    !Number.isFinite(Date.parse(r.entryDate))||new Date(r.entryDate).toISOString().slice(0,10)!==r.entryDate||
    typeof r.body!=='string'||!r.body.trim()||r.body.length>12000||typeof r.title!=='string'||r.title.length>200||
    typeof r.createdAt!=='string'||!Number.isFinite(Date.parse(r.createdAt))||new Date(r.createdAt).toISOString()!==r.createdAt||
    (r.referencePrompt!==undefined&&(typeof r.referencePrompt!=='string'||r.referencePrompt.length>500)))throw Error('invalid_journal_record');
  return {id:r.id,entryDate:r.entryDate,title:r.title,body:r.body,createdAt:r.createdAt,...(r.referencePrompt===undefined?{}:{referencePrompt:r.referencePrompt})};
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function checked(rows){
  if(!Array.isArray(rows)||rows.length>100)throw Error('invalid_journal_response');
  const result=rows.map(normalized);
  if(new Set(result.map(r=>r.id)).size!==result.length)throw Error('duplicate_journal_id');
  return result;
}
function confirmed(rows,record){
  const safe=checked(rows);
  if(!safe.some(r=>same(r,record)))throw Error('journal_commit_not_confirmed');
  return safe;
}
export function createJournal(driver,guest,firstRecord){
  if(!uuid(guest))throw Error('invalid_guest');
  const seed=normalized(firstRecord);
  let ready;
  async function appendRecord(record){
    const response=await driver.append({guest,record});
    if(typeof response?.inserted!=='boolean')throw Error('invalid_journal_response');
    return confirmed(response.records,record);
  }
  async function prepare(){
    if(!ready){
      const attempt=appendRecord(seed);
      ready=attempt;
      void attempt.catch(()=>{if(ready===attempt)ready=undefined;});
    }
    await ready;
  }
  const assertSeed=rows=>confirmed(rows,seed);
  return {
    async open(){await prepare();return assertSeed((await driver.list({guest})).records);},
    async append(record){const safe=normalized(record);await prepare();return assertSeed(await appendRecord(safe));}
  };
}
