import type {FirstRecord} from './first-record.mjs';
export type Draft={phase:'editing'|'pending';updatedAt:number;record:FirstRecord};
export type DraftEnvelope={version:1;guest:string;revision:number;draft:Draft|null};
export type DraftDriver={read():Promise<{token:string|null;value:DraftEnvelope|null}>;compareAndSwap(token:string|null,value:DraftEnvelope):Promise<boolean>};
export type DraftStore={open():Promise<Draft|null>;checkpoint(d:Draft):Promise<void>;clear(id:string,confirmed?:boolean):Promise<void>};
export const DRAFT_TTL_MS:number;
export function sameDraftRecord(a:FirstRecord,b:FirstRecord):boolean;
export function createDraftStore(driver:DraftDriver,guest:string,now?:()=>number):DraftStore;
export function createVolatileDraftDriver():DraftDriver;
