import { Capacitor, registerPlugin } from '@capacitor/core';
import type { GuestState, GuestVault } from './first-record.mjs';

interface NativeVault {
  read(): Promise<{token:string|null; value:GuestState|null}>;
  compareAndSwap(options:{expected:string|null;value:GuestState}):Promise<{committed:boolean}>;
}
const plugin=registerPlugin<NativeVault>('GuestVault');
export function nativeGuestVault():GuestVault {
  if(!['android','ios'].includes(Capacitor.getPlatform())||!Capacitor.isPluginAvailable('GuestVault'))throw Error('native_vault_missing');
  return {
    async read(){
      const result=await plugin.read();
      if(!result||!((result.token===null&&result.value===null)||(typeof result.token==='string'&&result.value!==null&&typeof result.value==='object')))throw Error('native_vault_bad_response');
      return result;
    },
    async compareAndSwap(expected,value){
      const result=await plugin.compareAndSwap({expected,value});
      if(typeof result.committed!=='boolean')throw Error('native_vault_bad_response');
      return result.committed;
    }
  };
}

