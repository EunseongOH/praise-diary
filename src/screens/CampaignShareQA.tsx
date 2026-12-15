import { useState } from 'react';
import { getTossShareLink, share } from '@apps-in-toss/web-framework';
import { Button, CompactSelect } from '../components/ui';
import { campaignDeepLink, isPublicShareLink, type CampaignSource } from '../analytics/campaign.mjs';
import { getCampaignAttribution } from '../analytics/events';

const SHARE_OG_IMAGE_URL = 'https://dajeongrok-legal.vercel.app/og/share-2026-12-15.webp';

const channels = [['instagram','Instagram'],['tiktok','TikTok'],['youtube','YouTube'],['x','X'],['threads','Threads']] as const;

/** Sandbox-only operator utility. No account, diary, or analytics writes. */
export function CampaignShareQA(){
  const [source,setSource]=useState<CampaignSource>('instagram');
  const [result,setResult]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const deepLink=campaignDeepLink({source,medium:'organic_social',campaign:'launch_2026_12',content:'profile_01'});
  const attribution=getCampaignAttribution();
  const issue=async()=>{
    if(busy)return;
    setBusy(true);setResult('');setError('');
    try{
      const url=await getTossShareLink(deepLink, SHARE_OG_IMAGE_URL);
      if(!isPublicShareLink(url))throw Error('Invalid share link');
      setResult(url);
    }catch{setError('링크를 발급하지 못했어요. 실제 토스 앱에서 열었는지와 정식 출시 여부를 확인해 주세요.');}
    finally{setBusy(false);}
  };
  const exportLink=async()=>{
    try{await share({message:result});}catch{setError('공유하지 못했어요. 아래 주소를 길게 눌러 복사해 주세요.');}
  };
  return <div data-campaign-operator-qa="true">
    <p className="small-caption">운영자용 비공개 링크 검수 · 분석 전송 없음</p>
    <CompactSelect<CampaignSource> label="홍보 채널" value={source} disabled={busy}
      options={channels.map(([value,label])=>({value,label}))}
      onChange={value=>{setSource(value);setResult('');setError('');}}/>
    <p style={{overflowWrap:'anywhere'}}>{deepLink}</p>
    <Button disabled={busy} onClick={()=>void issue()}>{busy?'발급 중…':'토스 공유 링크 발급'}</Button>
    {error&&<p role="alert">{error}</p>}
    {result&&<div>
      <p role="status" style={{overflowWrap:'anywhere',userSelect:'text'}}>{result}</p>
      <p className="small-caption">SDK 응답입니다. 실제 인스타그램 등 외부 앱에서 진입 검증을 마친 뒤 게시하세요.</p>
      <Button variant="secondary" onClick={()=>void exportLink()}>주소 공유하기</Button>
    </div>}
    <h3>이번 실행의 UTM</h3>
    <dl>{(['utm_source','utm_medium','utm_campaign','utm_content'] as const).map(key=><div key={key}><dt>{key}</dt><dd>{attribution[key]??'없음'}</dd></div>)}</dl>
  </div>;
}
