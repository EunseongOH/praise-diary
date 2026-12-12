// Isolated recording build: no production services, no real user data.
import { spawnSync } from 'node:child_process';
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('VITE_')));
Object.assign(env, { VITE_FILM_BUILD:'1', VITE_JOURNEY_REVIEW:'1', VITE_DEMO_DATE:'2026-12-15T20:00:00+09:00', VITE_SNOWFLAKE_ARTWORK:'1', VITE_GLASS_3D:'1', VITE_ENTRY_ONBOARDING:'', VITE_BACKEND:'', VITE_DRAFT_SYNC_EMULATOR:'', VITE_SNOWFLAKE_COMPLETION_REPLAY:'', VITE_BEHAVIOR_ANALYTICS:'', VITE_REMINDER_FEATURE_ENABLED:'', VITE_REMINDER_UI_PREVIEW:'', VITE_REMINDER_SENDING_ENABLED:'', VITE_AIT_NATIVE_NAV:'', VITE_AIT_REVIEW_BUILD:'', VITE_FULL_FLOW_DEMO:'' });
for(const args of [['./node_modules/typescript/bin/tsc','--noEmit'],['./node_modules/vite/bin/vite.js','build','--outDir','dist-film','--emptyOutDir']]) {
 const run = spawnSync(process.execPath,args,{env,stdio:'inherit'}); if(run.status!==0)process.exit(run.status??1);
}
