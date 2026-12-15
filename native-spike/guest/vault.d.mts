import type {GuestVault} from './first-record.mjs';
export function encryptedVault(raw:{read():Promise<string|null>;compareAndSwap(expected:string|null,next:string):Promise<boolean>},key:CryptoKey):GuestVault;
