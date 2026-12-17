import { Capacitor, registerPlugin } from '@capacitor/core';
import { android, visit } from './qa-session';
import { createJournal, type JournalDriver } from './journal.mjs';
import { createProductSession, createVolatileJournalDriver } from './product-session.mjs';
const native=registerPlugin<JournalDriver>('GuestJournal');
const volatile=android?null:createVolatileJournalDriver();
export const productSession=createProductSession(visit,(guest,seed)=>{
  if(android){
    if(!Capacitor.isPluginAvailable('GuestJournal'))throw Error('native_journal_missing');
    return createJournal(native,guest,seed);
  }
  return createJournal(volatile!,guest,seed); // browser/iOS QA only; no Android fallback
});
