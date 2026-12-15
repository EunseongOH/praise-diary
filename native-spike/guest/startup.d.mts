import type {FirstRecordFlow, FirstRecord, GuestState} from './first-record.mjs';
export function createFirstVisit(openFlow:()=>Promise<FirstRecordFlow>):{
  prepareLocal():Promise<FirstRecordFlow>;current():Promise<GuestState>;save(r:FirstRecord):Promise<GuestState>;
  artworkConfirmed():Promise<GuestState>;dismissLink():Promise<GuestState>;
};
