import type {FirstRecord} from './first-record.mjs';
export type JournalDriver={
  list(opts:{guest:string}):Promise<{records:FirstRecord[]}>;
  append(opts:{guest:string;record:FirstRecord}):Promise<{inserted:boolean;records:FirstRecord[]}>;
};
export function createJournal(driver:JournalDriver,guest:string,firstRecord:FirstRecord):{
  open():Promise<FirstRecord[]>;append(record:FirstRecord):Promise<FirstRecord[]>;
};
