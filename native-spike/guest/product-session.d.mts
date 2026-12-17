import type {FirstRecord,GuestState} from './first-record.mjs';
import type {JournalDriver} from './journal.d.mts';
export type ProductRead={kind:'empty'}|{kind:'ready';entries:FirstRecord[]}|{kind:'first-saved';record:FirstRecord};
export function createProductSession(
  visit:{current():Promise<GuestState>;save(record:FirstRecord):Promise<GuestState>},
  journalFor:(guest:string,first:FirstRecord)=>{open():Promise<FirstRecord[]>;append(record:FirstRecord):Promise<FirstRecord[]>}
):{open():Promise<ProductRead>;save(record:FirstRecord):Promise<Exclude<ProductRead,{kind:'empty'}>>};
export function createVolatileJournalDriver():JournalDriver;
