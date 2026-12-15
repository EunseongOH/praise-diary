// Pure local-first contract. No Firebase, OAuth, analytics, platform SDK, or network.
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
const uid = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const validDate = value => {
  if (typeof value !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const t = Date.parse(value+'T00:00:00Z');
  return Number.isFinite(t) && new Date(t).toISOString().slice(0,10) === value;
};
const text = (v, max) => typeof v === 'string' && v.length <= max;
function recordValid(r) {
  return r && uuid(r.id) && validDate(r.entryDate) && text(r.title, 200) &&
    text(r.body, 12000) && Boolean(r.body.trim()) &&
    (r.referencePrompt === undefined || text(r.referencePrompt,500)) &&
    typeof r.createdAt === 'string' && Number.isFinite(Date.parse(r.createdAt));
}
function assertState(s) {
  if (!s || s.version !== 1 || !uuid(s.installationId) || !uuid(s.localGuestId) ||
    !Number.isSafeInteger(s.revision) || s.revision < 1 || typeof s.artworkSeen !== 'boolean' ||
    (s.firstRecord !== null && !recordValid(s.firstRecord)) ||
    (s.artworkSeen && !s.firstRecord) ||
    !['pending','linked','merge-required','dismissed'].includes(s.linkStatus) ||
    (!s.artworkSeen && s.linkStatus !== 'pending') ||
    (s.linkStatus === 'linked' && (!s.firstRecord || !uid(s.accountUid) || s.backedUpRecordId !== s.firstRecord.id)) ||
    (s.linkStatus !== 'linked' && (s.accountUid !== null || s.backedUpRecordId !== null))) throw Error('guest_state_invalid');
  return s;
}
const sameRecord = (a,b) => a.id === b.id && a.entryDate === b.entryDate && a.title === b.title &&
  a.body === b.body && a.referencePrompt === b.referencePrompt && a.createdAt === b.createdAt;
const initial = () => ({ version:1, revision:1, installationId:crypto.randomUUID(), localGuestId:crypto.randomUUID(),
  firstRecord:null, artworkSeen:false, linkStatus:'pending', accountUid:null, backedUpRecordId:null });

export function firstRecordFlow(vault) {
  async function update(fn) {
    for (let attempt=0;attempt<8;attempt++) {
      const {token,value} = await vault.read();
      const before = value === null ? null : assertState(value);
      const next = fn(before);
      if (next === before) return structuredClone(before);
      assertState(next);
      if (await vault.compareAndSwap(token,next)) return structuredClone(next);
    }
    throw Error('guest_storage_conflict');
  }
  const requireState = s => { if(!s)throw Error('guest_not_open');return s; };
  const evolve = (s,patch) => ({...s,...patch,revision:s.revision+1});
  return {
    open: () => update(s => s ?? initial()),
    // The caller generates the id once per writing session, not each retry.
    // Validates shape, NOT server date policy; production import must validate dates and closed-month rules.
    save: record => {
      if (!recordValid(record)) throw Error('invalid_first_record');
      const safe = {id:record.id,entryDate:record.entryDate,title:record.title,body:record.body,
        createdAt:record.createdAt,...(record.referencePrompt===undefined?{}:{referencePrompt:record.referencePrompt})};
      return update(state => {
        const s=requireState(state);
        if (s.firstRecord) {
          if (sameRecord(s.firstRecord,safe)) return s;
          throw Error('first_record_already_saved'); // never overwrite a different record
        }
        return evolve(s,{firstRecord:safe});
      });
    },
    markArtworkSeen: () => update(state => {
      const s=requireState(state);
      if (!s.firstRecord) throw Error('record_not_saved');
      return s.artworkSeen?s:evolve(s,{artworkSeen:true});
    }),
    // No login prompt before a durable local save and actual artwork experience.
    shouldOfferLink: s => Boolean(assertState(s).firstRecord && s.artworkSeen && s.linkStatus==='pending'),
    dismissLink: () => update(state => {
      const s=requireState(state);
      if (!s.artworkSeen || s.linkStatus==='linked') throw Error('link_not_available');
      return s.linkStatus==='dismissed'?s:evolve(s,{linkStatus:'dismissed'});
    }),
    // This is a UX state only. Existing-account import must be confirmed by the user and committed by the server.
    markMergeRequired: () => update(state => {
      const s=requireState(state);
      if (!s.artworkSeen || s.linkStatus==='linked') throw Error('link_not_available');
      return s.linkStatus==='merge-required'?s:evolve(s,{linkStatus:'merge-required'});
    }),
    // INTERNAL seam for a future authenticated server adapter, not a proof of identity.
    // The adapter must verify ownership and a durable server import receipt before calling this.
    // Never clear the local diary just because OAuth succeeded or a caller supplies an account ID.
    acceptCommittedBackup: receipt => update(state => {
      const s=requireState(state);
      if (!s.artworkSeen || !receipt || receipt.localGuestId!==s.localGuestId ||
        receipt.recordId!==s.firstRecord?.id || !uid(receipt.accountUid)) throw Error('backup_receipt_mismatch');
      if (s.linkStatus==='linked') {
        if(s.accountUid===receipt.accountUid && s.backedUpRecordId===receipt.recordId)return s;
        throw Error('account_already_linked');
      }
      return evolve(s,{linkStatus:'linked',accountUid:receipt.accountUid,backedUpRecordId:receipt.recordId});
    })
  };
}
