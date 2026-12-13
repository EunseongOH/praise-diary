#!/usr/bin/env node
/** Print draft intoss:// links only. NEVER present them as verified clickable HTTPS share links. */
import { campaignDeepLink } from '../src/analytics/campaign.mjs';
const campaign=process.argv[2]??'launch_2026_12';
const creative=process.argv[3]??'profile_01';
for(const source of ['tiktok','youtube','instagram','x','threads']){
  try{
    console.log(source+': '+campaignDeepLink({source,medium:'organic_social',campaign,content:creative}));
  }catch(e){console.error(e.message);process.exitCode=1;break;}
}
console.log('\nTo publish: convert EACH intoss:// URL with getTossShareLink() inside Toss; test the resulting HTTPS URL on real devices. Never invent minion.toss.im links.');
