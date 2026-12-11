/** Public campaign tags, never an identity or personal text. No persistence. */
export const SOURCES = Object.freeze(['tiktok','youtube','instagram','x','threads','blog','newsletter','kakao']);
export const MEDIUMS = Object.freeze(['organic_social','paid_social','creator','community','email','referral']);
const SEGMENT=/^[a-z][a-z0-9_-]{0,47}$/;
const allow=(value,values)=>typeof value==='string'&&SEGMENT.test(value)&&values.includes(value)?value:undefined;
const slug=value=>typeof value==='string'&&SEGMENT.test(value)?value:undefined;
/** Parse only explicitly declared UTM fields. Never forward the full URL, search string or other query keys. */
export function readCampaign(query){
  const params=new URLSearchParams(query.startsWith('?')?query:'?'+query);
  const source=allow(params.get('utm_source'),SOURCES);
  const medium=allow(params.get('utm_medium'),MEDIUMS);
  const campaign=slug(params.get('utm_campaign'));
  const content=slug(params.get('utm_content'));
  // Partial/malformed tags are not attributable; avoid false channel credit.
  if(!source||!medium||!campaign)return {};
  return {utm_source:source,utm_medium:medium,utm_campaign:campaign,...(content?{utm_content:content}:{})};
}
/** Conversion to a shareable HTTPS link MUST happen in Toss via getTossShareLink(). */
export function campaignDeepLink({source,medium,campaign,content}){
  if(!allow(source,SOURCES)||!allow(medium,MEDIUMS)||!slug(campaign)||(content&&!slug(content)))
    throw Error('Invalid public campaign tag: use allowlisted source/medium and short lowercase slugs (no PII).');
  const p=new URLSearchParams({utm_source:source,utm_medium:medium,utm_campaign:campaign});
  if(content)p.set('utm_content',content);
  return 'intoss://dajeongrok?'+p.toString();
}


/** Capture only public campaign tags at cold launch. Native deep links take precedence.
 * Toss public and private links may wrap parameters in URL-encoded JSON (queryParams).
 * A foreign/malformed native URL never borrows web query parameters. */
function readTossQuery(search){
  const params=new URLSearchParams(search);
  const keys=['utm_source','utm_medium','utm_campaign','utm_content'];
  if(keys.some(key=>params.has(key))) return readCampaign(params.toString());
  if(!params.has('queryParams'))return {};
  try{
    const raw=JSON.parse(params.get('queryParams'));
    if(!raw||typeof raw!=='object'||Array.isArray(raw))return {};
    const tags=new URLSearchParams();
    for(const key of keys) if(Object.hasOwn(raw,key)&&typeof raw[key]==='string')tags.set(key,raw[key]);
    return readCampaign(tags.toString());
  }catch{return {};}
}
export function readLaunchCampaign(initialURL, webSearch=''){
  if (!initialURL) return readTossQuery(webSearch);
  if (typeof initialURL!=='string'||initialURL.length>4096) return {};
  try {
    const url=new URL(initialURL);
    if (!['intoss:','intoss-private:'].includes(url.protocol)||url.hostname!=='dajeongrok'||url.username||url.password||url.port) return {};
    if(['utm_source','utm_medium','utm_campaign','utm_content','queryParams'].some(key=>url.searchParams.has(key))) return readTossQuery(url.search);
    return readTossQuery(webSearch);
  }catch{return {};}
}

/** Validate the official SDK return without inventing or modifying the URL. */
export function isPublicShareLink(value){
  try {
    if(typeof value!=='string'||value.trim()!==value)return false;
    const url=new URL(value);
    return url.protocol==='https:'&&!!url.hostname&&!url.username&&!url.password;
  }catch{return false;}
}
