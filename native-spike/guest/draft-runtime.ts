import {Capacitor,registerPlugin} from '@capacitor/core';
import {platform,visit} from './qa-session';
import {selectQAStorage} from './storage-mode.mjs';
import {createDraftStore,createVolatileDraftDriver,type DraftDriver,type DraftEnvelope,type DraftStore} from './draft.mjs';

const plugin=registerPlugin<{read:DraftDriver['read'];compareAndSwap(options:{expected:string|null;value:DraftEnvelope}):Promise<{committed:boolean}>}>('GuestDraft');
let active:{guest:string;store:DraftStore}|undefined;
export async function draftStore(){
  const guest=(await visit.current()).localGuestId;
  if(active){if(active.guest!==guest)throw Error('draft_guest_changed');return active.store;}
  const driver=selectQAStorage(platform,()=>{
    if(!Capacitor.isPluginAvailable('GuestDraft'))throw Error('native_draft_missing');
    return {
      read:()=>plugin.read(),
      async compareAndSwap(expected:string|null,value:DraftEnvelope){
        const result=await plugin.compareAndSwap({expected,value});
        if(typeof result?.committed!=='boolean')throw Error('draft_bad_response');
        return result.committed;
      }
    };
  },createVolatileDraftDriver);
  active={guest,store:createDraftStore(driver,guest)};
  return active.store;
}
