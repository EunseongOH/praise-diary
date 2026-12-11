export type CampaignSource='tiktok'|'youtube'|'instagram'|'x'|'threads'|'blog'|'newsletter'|'kakao';
export type CampaignMedium='organic_social'|'paid_social'|'creator'|'community'|'email'|'referral';
export interface CampaignAttribution{utm_source?:CampaignSource;utm_medium?:CampaignMedium;utm_campaign?:string;utm_content?:string}
export declare const SOURCES:readonly CampaignSource[];
export declare const MEDIUMS:readonly CampaignMedium[];
export declare function readCampaign(query:string):CampaignAttribution;
export declare function campaignDeepLink(input:{source:CampaignSource;medium:CampaignMedium;campaign:string;content?:string}):string;

export declare function readLaunchCampaign(initialURL:string|undefined,webSearch?:string):CampaignAttribution;
export declare function isPublicShareLink(value:unknown):boolean;
