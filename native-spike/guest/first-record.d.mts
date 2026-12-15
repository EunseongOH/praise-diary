export type FirstRecord = { id:string; entryDate:string; title:string; body:string; createdAt:string; referencePrompt?:string };
export type GuestState = {version:1; revision:number; installationId:string; localGuestId:string; firstRecord:FirstRecord|null; artworkSeen:boolean; linkStatus:'pending'|'linked'|'merge-required'|'dismissed'; accountUid:string|null; backedUpRecordId:string|null};
export type GuestVault = {read():Promise<{token:string|null;value:GuestState|null}>;compareAndSwap(token:string|null,value:GuestState):Promise<boolean>};
export type FirstRecordFlow = {open():Promise<GuestState>; save(record:FirstRecord):Promise<GuestState>; markArtworkSeen():Promise<GuestState>; dismissLink():Promise<GuestState>; shouldOfferLink(s:GuestState):boolean};
export function firstRecordFlow(vault:GuestVault):FirstRecordFlow;
