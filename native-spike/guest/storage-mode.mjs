// One explicit platform decision. Native failures are forwarded, never retried using volatile storage.
export function selectQAStorage(platform,native,web){
  if(platform==='ios'||platform==='android')return native();
  if(platform==='web')return web();
  throw Error('unsupported_qa_platform');
}
