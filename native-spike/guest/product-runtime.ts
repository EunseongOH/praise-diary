import { Capacitor, registerPlugin } from '@capacitor/core';
import { platform, visit } from './qa-session';
import { createJournal, type JournalDriver } from './journal.mjs';
import { createProductSession, createVolatileJournalDriver } from './product-session.mjs';
import { selectQAStorage } from './storage-mode.mjs';
const native=registerPlugin<JournalDriver>('GuestJournal');
const volatile=platform==='web'?createVolatileJournalDriver():null;
export const productSession=createProductSession(visit,(guest,seed)=>selectQAStorage(platform,()=>{
    if(!Capacitor.isPluginAvailable('GuestJournal'))throw Error('native_journal_missing');
    return createJournal(native,guest,seed);
  },()=>{
  if(!volatile)throw Error('unsupported_qa_platform');
  return createJournal(volatile,guest,seed); // browser QA only; no native fallback
}));
