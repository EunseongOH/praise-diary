import { Analytics } from '@apps-in-toss/web-framework';
import { readCampaign } from './campaign.mjs';

/** Deliberately off until the published privacy notice, SDK QA and console schema are reviewed.
 * The AIT builder forces VITE_BEHAVIOR_ANALYTICS='' in every production-equivalent package.
 * No raw diary content, search terms, prompt text, UID, draft IDs or arbitrary event names can enter analytics.
 */
const enabled=import.meta.env.VITE_BACKEND==='firebase'&&import.meta.env.VITE_BEHAVIOR_ANALYTICS==='1'
  &&import.meta.env.VITE_LIVE_TEST!=='1';

export type FunnelEvent =
  | 'dj_app_ready' | 'dj_onboarding_finished' | 'dj_writer_opened'
  | 'dj_notice_viewed' | 'dj_notice_confirmed' | 'dj_diary_saved'
  | 'dj_diary_save_failed' | 'dj_screen_viewed' | 'dj_rediscover_completed';

export type FunnelProperties={
  has_entries?:'yes'|'no';
  mode?:'new'|'edit';
  first_record?:'yes'|'no';
  screen?:'home'|'write'|'rediscover'|'collection'|'list'|'month'|'graphic'|'legal';
  failure?:'unavailable'|'conflict'|'expired'|'other';
};
const allowed:Record<keyof FunnelProperties,readonly string[]>={
  has_entries:['yes','no'],mode:['new','edit'],first_record:['yes','no'],
  screen:['home','write','rediscover','collection','list','month','graphic','legal'],
  failure:['unavailable','conflict','expired','other'],
};
const oncePerPage=new Set<string>();

/** A disabled or unsupported analytics SDK must NEVER affect login, writing, saving or navigation. */
export function track(event:FunnelEvent,properties:FunnelProperties={},once=false):void {
  if(!enabled)return;
  if(once){if(oncePerPage.has(event))return;oncePerPage.add(event);}
  const sanitized:Record<string,string>={};
  for(const [key,values] of Object.entries(allowed)){
    const value=properties[key as keyof FunnelProperties];
    if(typeof value==='string'&&values.includes(value))sanitized[key]=value;
  }
  const tags=readCampaign(window.location.search);
  // Typed SDK envelope: custom values MUST be inside params, not flattened on the root.
  try{void Analytics.log({log_name:event,log_type:'event',params:{...tags,...sanitized}}).catch(()=>{});}
  catch{/* Analytics should never break the primary service. */}
}
