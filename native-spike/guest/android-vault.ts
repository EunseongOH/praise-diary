import { Capacitor, registerPlugin } from '@capacitor/core';
import type { GuestState, GuestVault } from './first-record.mjs';

interface NativeVault {
  read(): Promise<{token:string|null; value:GuestState|null}>;
  compareAndSwap(options:{expected:string|null;value:GuestState}):Promise<{committed:boolean}>;
}
const plugin=registerPlugin<NativeVault>('GuestVault');
export function androidGuestVault():GuestVault {
  if(Capacitor.getPlatform()!=='android'||!Capacitor.isPluginAvailable('GuestVault'))throw Error('native_vault_missing');
  return {
    read:()=>plugin.read(),
    async compareAndSwap(expected,value){
      const result=await plugin.compareAndSwap({expected,value});
      if(typeof result.committed!=='boolean')throw Error('native_vault_bad_response');
      return result.committed;
    }
  };
}
