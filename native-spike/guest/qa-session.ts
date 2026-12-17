import { Capacitor } from '@capacitor/core';
import { nativeGuestVault } from './android-vault';
import { firstRecordFlow } from './first-record.mjs';
import { encryptedVault } from './vault.mjs';
import { createFirstVisit } from './startup.mjs';
import { selectQAStorage } from './storage-mode.mjs';

// QA only: native storage on Android/iOS; explicitly volatile on web. Synthetic text only.
// No IndexedDB/localStorage, persistent keys, server or sign-in SDK.
export const platform=Capacitor.getPlatform();
export const android=platform==='android';
export const ios=platform==='ios';
export const nativeDevice=android||ios;
export const visit=createFirstVisit(async()=>selectQAStorage(platform,()=>firstRecordFlow(nativeGuestVault()),async()=>{
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  let token:string|null=null;
  return firstRecordFlow(encryptedVault({
    async read(){return token;},
    async compareAndSwap(expected,next){if(token!==expected)return false;token=next;return true;}
  },key));
}));

