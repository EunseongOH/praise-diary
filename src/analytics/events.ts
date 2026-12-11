import { Analytics } from '@apps-in-toss/web-framework';
import { readLaunchCampaign, type CampaignAttribution } from './campaign.mjs';

let tags: Readonly<CampaignAttribution> = Object.freeze({});
/** Call at cold launch, before any events. Keep tags in memory, never persist. */
export function setCampaignAttribution(initialURL: string | undefined, webSearch: string): void {
  tags = Object.freeze(readLaunchCampaign(initialURL, webSearch));
}
export function getCampaignAttribution(): Readonly<CampaignAttribution> { return tags; }
export { shortDurationBucket, currentWriteCountBand } from './metrics.mjs';

/** Analytics remains OFF until policy, SDK and console QA; never send diary content or identifiers. */
const enabled=import.meta.env.VITE_BACKEND==='firebase'&&import.meta.env.VITE_BEHAVIOR_ANALYTICS==='1'
  &&import.meta.env.VITE_LIVE_TEST!=='1';
/** True only in a build that can send usage statistics; the settings toggle is shown only then. */
export const analyticsAvailable=enabled;

/** Device-level refusal (privacy policy: "거부 방법"). No consent popup; stored on this device only. */
const OPT_OUT_KEY='dj_analytics_opt_out';
let optedOut=(()=>{try{return localStorage.getItem(OPT_OUT_KEY)==='1';}catch{return false;}})();
export function isAnalyticsOptedOut():boolean{return optedOut;}
export function setAnalyticsOptOut(value:boolean):void{
  optedOut=value;
  try{if(value)localStorage.setItem(OPT_OUT_KEY,'1');else localStorage.removeItem(OPT_OUT_KEY);}catch{/* memory only */}
}

export type FunnelEvent =
  | 'dj_boot_started' | 'dj_app_ready' | 'dj_app_connection_failed'
  | 'dj_onboarding_stage_viewed' | 'dj_onboarding_stage_finished' | 'dj_onboarding_artwork_prepared' | 'dj_onboarding_finished'
  | 'dj_home_hint_viewed' | 'dj_home_hint_dismissed'
  | 'dj_writer_opened' | 'dj_writer_save_attempted' | 'dj_writer_discarded' | 'dj_draft_restored'
  | 'dj_notice_viewed' | 'dj_notice_confirmed' | 'dj_notice_confirm_failed' | 'dj_diary_saved'
  | 'dj_diary_save_failed' | 'dj_diary_written' | 'dj_diary_deleted' | 'dj_diary_restored' | 'dj_all_diaries_deleted' | 'dj_monthly_goal_reached'
  | 'dj_screen_viewed' | 'dj_artwork_viewed' | 'dj_collection_month_opened'
  | 'dj_search_used' | 'dj_rediscover_started' | 'dj_rediscover_completed'
  | 'dj_app_backgrounded'
  | 'dj_reminder_enabled' | 'dj_reminder_time_changed' | 'dj_reminder_disabled' | 'dj_reminder_failed';

export type OnboardingStage='brand'|'intro'|'reveal'|'gather'|'hold'|'fade';
type FunnelStep='boot'|'connection'|'onboarding'|'home'|'writer'|'notice'|'save'|'saved';
export type FunnelProperties={
  has_entries?:'yes'|'no';
  first_visit?:'yes'|'no';
  mode?:'new'|'edit';
  first_record?:'yes'|'no';
  screen?:'home'|'write'|'rediscover'|'collection'|'list'|'month'|'graphic'|'legal';
  failure?:'unavailable'|'conflict'|'expired'|'other';
  entry_scenario?:'first'|'return'|'empty-return'|'new-month';
  onboarding_stage?:OnboardingStage;
  flow_variant?:'full'|'short';
  motion?:'default'|'reduced';
  completion_method?:'automatic'|'skip'|'escape';
  load_duration?:'lt_2s'|'2_to_5s'|'5_to_10s'|'gte_10s';
  hint_action?:'write'|'dismiss';
  last_step?:FunnelStep;
  last_onboarding_stage?:OnboardingStage;
  duration_bucket?:'lt_1s'|'1_to_3s'|'3_to_6s'|'gte_6s';
  render_status?:'ready'|'fallback'|'timeout';
  entry_day?:'today'|'yesterday'|'older';
  write_count_band?:'first_current'|'2_to_4_current'|'5_to_9_current'|'10_plus_current';
  entry_context?:'home'|'calendar'|'archive'|'rediscover'|'record'|'saved'|'notification'|'other';
  month_relation?:'past'|'current'|'future';
  artwork_surface?:'home'|'detail';
  search_kind?:'text'|'reflection'|'both';
  search_scope?:'all'|'month';
  /** Recommended slot or custom; never the exact minute. */
  reminder_choice?:'recommended_1830'|'recommended_2030'|'custom';
  /** Cached count of active diaries cleared by a successful delete-all; no IDs or content. */
  deleted_count?:number;
};
const allowed:Record<Exclude<keyof FunnelProperties,'deleted_count'>,readonly string[]>={
  has_entries:['yes','no'],first_visit:['yes','no'],mode:['new','edit'],first_record:['yes','no'],
  screen:['home','write','rediscover','collection','list','month','graphic','legal'],
  failure:['unavailable','conflict','expired','other'],
  entry_scenario:['first','return','empty-return','new-month'],
  onboarding_stage:['brand','intro','reveal','gather','hold','fade'],
  flow_variant:['full','short'],motion:['default','reduced'],
  completion_method:['automatic','skip','escape'],
  load_duration:['lt_2s','2_to_5s','5_to_10s','gte_10s'],
  hint_action:['write','dismiss'],
  last_step:['boot','connection','onboarding','home','writer','notice','save','saved'],
  last_onboarding_stage:['brand','intro','reveal','gather','hold','fade'],
  duration_bucket:['lt_1s','1_to_3s','3_to_6s','gte_6s'],
  render_status:['ready','fallback','timeout'],
  entry_day:['today','yesterday','older'],
  write_count_band:['first_current','2_to_4_current','5_to_9_current','10_plus_current'],
  entry_context:['home','calendar','archive','rediscover','record','saved','notification','other'],
  month_relation:['past','current','future'],artwork_surface:['home','detail'],
  search_kind:['text','reflection','both'],search_scope:['all','month'],
  reminder_choice:['recommended_1830','recommended_2030','custom'],
};
const oncePerPage=new Set<string>();
let lastStep:FunnelStep='boot';
let lastOnboardingStage:OnboardingStage|undefined;
let backgroundReported=false;

export function reminderChoice(minuteOfDay:number):NonNullable<FunnelProperties['reminder_choice']>{
  return minuteOfDay===1110?'recommended_1830':minuteOfDay===1230?'recommended_2030':'custom';
}
export function loadDurationBucket(ms:number):NonNullable<FunnelProperties['load_duration']>{
  return ms<2000?'lt_2s':ms<5000?'2_to_5s':ms<10000?'5_to_10s':'gte_10s';
}
function observe(event:FunnelEvent,properties:FunnelProperties):void{
  if(event==='dj_boot_started')lastStep='boot';
  else if(event==='dj_app_ready'||event==='dj_app_connection_failed')lastStep='connection';
  else if(event==='dj_onboarding_stage_viewed'){lastStep='onboarding';lastOnboardingStage=properties.onboarding_stage;}
  else if(event==='dj_onboarding_finished')lastStep='home';
  else if(event==='dj_screen_viewed'&&properties.screen==='home')lastStep='home';
  else if(event==='dj_writer_opened')lastStep='writer';
  else if(event==='dj_notice_viewed')lastStep='notice';
  else if(event==='dj_writer_save_attempted'||event==='dj_diary_save_failed')lastStep='save';
  else if(event==='dj_diary_saved')lastStep='saved';
}

/** Per-property deduplication prevents React remounts duplicating an onboarding phase. */
export function track(event:FunnelEvent,properties:FunnelProperties={},once=false):void {
  if(!enabled||optedOut)return;
  const sanitized:Record<string,string>={};
  for(const [key,values] of Object.entries(allowed)){
    const value=properties[key as keyof FunnelProperties];
    if(typeof value==='string'&&values.includes(value))sanitized[key]=value;
  }
  // Boot/ready/notice are one-time milestones. Stage events dedupe by phase and visit subtype.
  if(typeof properties.deleted_count==='number' && Number.isSafeInteger(properties.deleted_count)
    && properties.deleted_count>=0 && properties.deleted_count<=100000)
    sanitized.deleted_count=String(properties.deleted_count);
  const onceKey=['dj_boot_started','dj_app_ready','dj_notice_viewed','dj_home_hint_viewed'].includes(event)
    ?event:event+':'+JSON.stringify(sanitized);
  if(once){if(oncePerPage.has(onceKey))return;oncePerPage.add(onceKey);}
  observe(event,properties);
  // Typed SDK envelope: custom values MUST be inside params, not flattened on the root.
  try{void Analytics.log({log_name:event,log_type:'event',params:{...tags,...sanitized}}).catch(()=>{});}
  catch{/* SDK failures never block the diary app. */}
}

/** Visibility does not prove abandonment; WebView may drop this best-effort event. */
export function installAnalyticsLifecycle():void {
  if(!enabled)return;
  const background=()=>{
    if(backgroundReported)return;
    backgroundReported=true;
    track('dj_app_backgrounded',{last_step:lastStep,
      ...(lastStep==='onboarding'&&lastOnboardingStage?{last_onboarding_stage:lastOnboardingStage}:{})});
  };
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='hidden')background();
    else if(document.visibilityState==='visible')backgroundReported=false;
  });
  window.addEventListener('pagehide',background);
}
