import { Capacitor } from '@capacitor/core';
import { androidGuestVault } from './android-vault';
import { firstRecordFlow } from './first-record.mjs';
import { encryptedVault } from './vault.mjs';
import { createFirstVisit } from './startup.mjs';

// QA-only ephemeral storage: synthetic text only; never use this adapter in production.
// No IndexedDB/localStorage, persistent keys, server or sign-in SDK.
export const android=Capacitor.getPlatform()==='android';
export const visit=createFirstVisit(async()=>{
  if(android)return firstRecordFlow(androidGuestVault()); // no plaintext/memory fallback on Android
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  let token:string|null=null;
  return firstRecordFlow(encryptedVault({
    async read(){return token;},
    async compareAndSwap(expected,next){if(token!==expected)return false;token=next;return true;}
  },key));
});
