// Executable SQLite reference model, Node 24 only; NOT shipped in WebView.
// All SQL rows contain only opaque IDs/status + encrypted payload; caller owns native key lifecycle.
// This deliberately models guest import, not the existing server's normal draft commit path.
import { DatabaseSync } from 'node:sqlite';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!/^__.*__$/.test(v);
const epoch=v=>Number.isSafeInteger(v)&&v>=1;
const fail=code=>{throw Error(code);};
const validate=(v,code)=>{if(!v)fail(code);};
const scopeOf=s=>{
  validate(s&&id(s.uid)&&epoch(s.ownerEpoch)&&epoch(s.contentEpoch),'bad_scope');
  return [s.uid,s.ownerEpoch,s.contentEpoch];
};
const equalScope=(a,b)=>a.uid===b.uid&&a.ownerEpoch===b.ownerEpoch&&a.contentEpoch===b.contentEpoch;
const recordOK=r=>r&&id(r.id)&&typeof r.entryDate==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(r.entryDate)&&
  Number.isFinite(Date.parse(r.entryDate))&&new Date(r.entryDate).toISOString().slice(0,10)===r.entryDate&&
  typeof r.body==='string'&&r.body.trim()&&r.body.length<=12000&&typeof r.title==='string'&&r.title.length<=500&&
  typeof r.createdAt==='string'&&Number.isFinite(Date.parse(r.createdAt))&&
  (r.referencePrompt===undefined||(typeof r.referencePrompt==='string'&&r.referencePrompt.length<=500));
const normalized=r=>({id:r.id,entryDate:r.entryDate,title:r.title,body:r.body,createdAt:r.createdAt,...(r.referencePrompt===undefined?{}:{referencePrompt:r.referencePrompt})});
export function openImportStore(filename,key){
  validate(Buffer.isBuffer(key)&&key.length===32,'bad_key');
  const db=new DatabaseSync(filename);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS guest_record (
      guest_id TEXT NOT NULL, record_id TEXT NOT NULL, payload BLOB NOT NULL,
      PRIMARY KEY(guest_id,record_id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS import_queue (
      mutation_id TEXT PRIMARY KEY, guest_id TEXT NOT NULL, record_id TEXT NOT NULL,
      uid TEXT NOT NULL, owner_epoch INTEGER NOT NULL, content_epoch INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('pending','blocked','acked')),
      reason TEXT, receipt BLOB,
      UNIQUE(guest_id,record_id),
      FOREIGN KEY(guest_id,record_id) REFERENCES guest_record(guest_id,record_id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS queue_scope ON import_queue(uid,owner_epoch,content_epoch,status);
  `);
  const sql=(s,...p)=>db.prepare(s).get(...p);
  const run=(s,...p)=>db.prepare(s).run(...p);
  const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}};
  const aad=(guest,record)=>Buffer.from(JSON.stringify(['dj-import-v1',guest,record]));
  const seal=(value,associated)=>{
    const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);c.setAAD(associated);
    const ct=Buffer.concat([c.update(JSON.stringify(value),'utf8'),c.final()]);
    return Buffer.concat([iv,c.getAuthTag(),ct]);
  };
  const unseal=(value,associated)=>{
    try{const b=Buffer.from(value);validate(b.length>=28,'invalid_cipher');
      const d=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));d.setAAD(associated);d.setAuthTag(b.subarray(12,28));
      return JSON.parse(Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8'));
    }catch{fail('unreadable_payload');}
  };
  const rowScope=r=>({uid:r.uid,ownerEpoch:r.owner_epoch,contentEpoch:r.content_epoch});
  const queueRow=m=>sql('SELECT * FROM import_queue WHERE mutation_id=?',m);
  const readRecord=(guest,record)=>{
    const row=sql('SELECT payload FROM guest_record WHERE guest_id=? AND record_id=?',guest,record);
    return row?unseal(row.payload,aad(guest,record)):null;
  };
  const receiptAAD=r=>Buffer.from(JSON.stringify(['dj-receipt-v1',r.mutation_id,r.guest_id,r.record_id,r.uid,r.owner_epoch,r.content_epoch]));
  return {
    close:()=>db.close(),
    saveGuest(guest,record){
      validate(id(guest)&&recordOK(record),'invalid_record');
      const safe=normalized(record);
      return tx(()=>{
        const old=readRecord(guest,safe.id);
        if(old){validate(JSON.stringify(old)===JSON.stringify(safe),'record_conflict');return false;}
        run('INSERT INTO guest_record VALUES(?,?,?)',guest,safe.id,seal(safe,aad(guest,safe.id)));return true;
      });
    },
    // This receives a verified account scope only after explicit account-link/import consent.
    // Actual authentication and consent proof are enforced by the future adapter/server, not these IDs.
    prepareImport({guest,recordId,mutationId,scope,confirmed}){
      validate(id(guest)&&id(recordId)&&id(mutationId)&&confirmed===true,'invalid_import');
      const [uid,owner,content]=scopeOf(scope);
      return tx(()=>{
        validate(readRecord(guest,recordId),'missing_record');
        const old=sql('SELECT * FROM import_queue WHERE guest_id=? AND record_id=?',guest,recordId);
        if(old){validate(equalScope(rowScope(old),scope),'scope_conflict');return old.mutation_id;}
        validate(!queueRow(mutationId),'mutation_conflict');
        run("INSERT INTO import_queue VALUES(?,?,?,?,?,?,'pending',NULL,NULL)",mutationId,guest,recordId,uid,owner,content);
        return mutationId;
      });
    },
    pending(scope){
      const [uid,owner,content]=scopeOf(scope);
      return db.prepare("SELECT mutation_id,guest_id,record_id FROM import_queue WHERE uid=? AND owner_epoch=? AND content_epoch=? AND status='pending' ORDER BY rowid").all(uid,owner,content)
        .map(r=>({mutationId:r.mutation_id,guest:r.guest_id,record:readRecord(r.guest_id,r.record_id)}));
    },
    // Explicitly quarantine old epochs. Never automatically bind them to a new account/generation.
    quarantineOldEpochs(scope){
      const [uid,owner,content]=scopeOf(scope);
      return run("UPDATE import_queue SET status='blocked',reason='epoch_changed' WHERE uid=? AND (owner_epoch<>? OR content_epoch<>?) AND status='pending'",uid,owner,content).changes;
    },
    block(scope,mutationId,reason){
      scopeOf(scope);validate(['revision_changed','date_not_allowed','epoch_changed','withdrawn','notice_required','conflict'].includes(reason),'bad_reason');
      return tx(()=>{const r=queueRow(mutationId);validate(r&&equalScope(rowScope(r),scope),'scope_conflict');
        if(r.status==='acked')return false;
        run("UPDATE import_queue SET status='blocked',reason=? WHERE mutation_id=?",reason,mutationId);return true;});
    },
    // Must be called ONLY with authenticated, durable server response for this exact import.
    acknowledge(scope,receipt){
      scopeOf(scope);validate(receipt&&id(receipt.mutationId)&&id(receipt.entryId)&&id(receipt.sourceRecordId)&&epoch(receipt.revision)&&typeof receipt.artworkExcluded==='boolean','bad_receipt');
      return tx(()=>{
        const r=queueRow(receipt.mutationId);
        validate(r&&equalScope(rowScope(r),scope)&&receipt.sourceRecordId===r.record_id,'receipt_mismatch');
        const safe={mutationId:receipt.mutationId,sourceRecordId:receipt.sourceRecordId,entryId:receipt.entryId,revision:receipt.revision,artworkExcluded:receipt.artworkExcluded};
        if(r.status==='acked'){validate(JSON.stringify(unseal(r.receipt,receiptAAD(r)))===JSON.stringify(safe),'receipt_conflict');return false;}
        validate(r.status==='pending','import_blocked');
        run("UPDATE import_queue SET status='acked',receipt=? WHERE mutation_id=?",seal(safe,receiptAAD(r)),r.mutation_id);
        // Retain the original for verification; production deletion/retention requires a separate audited policy.
        return true;
      });
    },
    status(scope,mutationId){
      scopeOf(scope);const r=queueRow(mutationId);validate(r&&equalScope(rowScope(r),scope),'scope_conflict');
      return {status:r.status,reason:r.reason};
    },
    readGuest:readRecord
  };
}
