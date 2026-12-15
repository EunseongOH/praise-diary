import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { androidGuestVault } from './guest/android-vault';
import { firstRecordFlow, type FirstRecord, type GuestState } from './guest/first-record.mjs';
import { encryptedVault } from './guest/vault.mjs';
import { createFirstVisit } from './guest/startup.mjs';
import './first-visit.css';

// QA-only ephemeral storage: synthetic text only; never use this adapter in production.
// No IndexedDB/localStorage, persistent keys, server or sign-in SDK.
const android=Capacitor.getPlatform()==='android';
const visit=createFirstVisit(async()=>{
  if(android)return firstRecordFlow(androidGuestVault()); // no plaintext/memory fallback on Android
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  let token:string|null=null;
  return firstRecordFlow(encryptedVault({
    async read(){return token;},
    async compareAndSwap(expected,next){if(token!==expected)return false;token=next;return true;}
  },key));
});
const Artwork=lazy(()=>import('./first-artwork'));
class ArtworkBoundary extends Component<{children:ReactNode},{failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed?<p role="status">작품을 준비하지 못했어요. 테스트 기록은 유지돼요.</p>:this.props.children;}
}
function FirstVisit(){
  const [body,setBody]=useState('');
  const [record,setRecord]=useState<FirstRecord|null>(null);
  const pendingRecord=useRef<FirstRecord|null>(null);
  const busy=useRef(false);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState(false);
  const [paint,setPaint]=useState(false);
  const [offered,setOffered]=useState(false);
  const [dismissed,setDismissed]=useState(false);
  const [slow,setSlow]=useState(false);
  const [inputMs,setInputMs]=useState<number|null>(null);
  const [saveMs,setSaveMs]=useState<number|null>(null);
  const [artMs,setArtMs]=useState<number|null>(null);
  const confirmedAt=useRef(0);
  const restore=useCallback((state:GuestState)=>{
    if(!state.firstRecord)return;
    confirmedAt.current=performance.now();setRecord(state.firstRecord);
    setOffered(state.artworkSeen&&state.linkStatus==='pending');
    setDismissed(state.linkStatus==='dismissed');
  },[]);
  useEffect(()=>{
    let second=0, active=true;
    // Give the input a paint opportunity before local crypto setup. Do not await network/artwork.
    const first=requestAnimationFrame(()=>{second=requestAnimationFrame(()=>{
      setInputMs(performance.now());void visit.current().then(state=>{if(active&&!busy.current)restore(state);}).catch(()=>{if(active)setError(true);});
    });});
    return()=>{active=false;cancelAnimationFrame(first);cancelAnimationFrame(second);};
  },[restore]);
  useEffect(()=>{
    if(!record||paint)return;
    const timer=window.setTimeout(()=>setSlow(true),2000);
    return()=>window.clearTimeout(timer);
  },[record,paint]);
  const onPaint=useCallback(()=>{
    setPaint(true);setArtMs(performance.now()-confirmedAt.current);
  },[]);
  async function save(){
    if(busy.current||!body.trim())return;
    busy.current=true;setSaving(true);setError(false);
    // Same record id and immutable payload on retry. No fake calendar date in the production adapter.
    pendingRecord.current??={id:crypto.randomUUID(),entryDate:'2026-12-16',title:'',body,createdAt:new Date().toISOString()};
    const t=performance.now();
    try{
      const existing=await visit.current();
      if(existing.firstRecord && existing.firstRecord.id!==pendingRecord.current.id){
        restore(existing);setError(true);return; // never replace a recovered record
      }
      const state=await visit.save(pendingRecord.current);
      if(!state.firstRecord)throw Error('missing_record');
      confirmedAt.current=performance.now();setSaveMs(confirmedAt.current-t);setRecord(state.firstRecord);
    }catch{setError(true);}
    finally{busy.current=false;setSaving(false);}
  }
  async function confirmArtwork(){
    if(!paint||busy.current||offered||dismissed)return;
    busy.current=true;
    try{await visit.artworkConfirmed();setOffered(true);}catch{setError(true);}
    finally{busy.current=false;}
  }
  async function later(){
    if(busy.current)return;
    busy.current=true;
    try{await visit.dismissLink();setDismissed(true);setOffered(false);}catch{setError(true);}
    finally{busy.current=false;}
  }
  return <main className="first-qa">
    <header><a href="./index.html">그래픽 검수로 돌아가기</a><p>개발용 · 가상 문장만 입력 · {android?'Android 암호화 파일 저장 실험':'메모리 저장 실험(앱 종료 시 삭제)'} · 실제 로그인 없음</p></header>
    {!record?<section>
      <h1>오늘도 나에게 다정한 한 줄</h1>
      <label>가상 칭찬 문장<textarea data-testid="first-input" maxLength={12000} value={body} readOnly={saving||!!pendingRecord.current} onChange={e=>setBody(e.target.value)}/></label>
      <button type="button" disabled={saving||!!pendingRecord.current} onClick={()=>setBody('오늘은 나에게 다정한 말을 건넸다.')}>가상 문장 넣기</button>
      <button type="button" data-testid="first-save" disabled={!body.trim()||saving} onClick={()=>void save()}>{saving?'저장 중':error?'같은 기록 다시 저장':'기록 남기기'}</button>
      {saving&&<p role="status">저장 확인 중이에요.</p>}
    </section>:<section>
      <h1 data-testid="first-saved">기록을 남겼어요</h1>
      <p>{record.body}</p>
      <ArtworkBoundary><Suspense fallback={<p role="status">작품을 준비하고 있어요.</p>}><Artwork record={record} onPaint={onPaint}/></Suspense></ArtworkBoundary>
      {slow&&!paint&&<p role="status">작품 준비가 늦어지고 있어요. 기록은 유지돼요.</p>}
      {paint&&!offered&&!dismissed&&<button data-testid="artwork-confirm" onClick={()=>void confirmArtwork()}>작품 확인 완료</button>}
      {offered&&<div data-testid="link-offer"><h2>소중한 마음을 오래 간직해요.</h2><p>계정 연결 제안 시점 검수용. 실제 로그인은 연결하지 않았어요.</p><button onClick={()=>void later()}>나중에 하기</button></div>}
      {dismissed&&<p data-testid="guest-continue">비회원으로 계속 이용하는 상태</p>}
    </section>}
    {error&&<p role="alert">저장 또는 상태 확인에 실패했어요. 기존 기록은 덮어쓰지 않아요. {record&&body&&body!==record.body?'새로 입력한 가상 문장: '+body:'같은 기록을 다시 시도할 수 있어요.'}</p>}
    <dl><dt>입력 화면 paint 기회</dt><dd data-testid="input-ms">{inputMs===null?'측정 중':Math.round(inputMs)+' ms'}</dd>
    <dt>저장 클릭 → 로컬 확인</dt><dd data-testid="save-ms">{saveMs===null?'—':Math.round(saveMs)+' ms'}</dd>
    <dt>저장 확인 → 눈꽃 픽셀</dt><dd>{artMs===null?'—':Math.round(artMs)+' ms'}</dd></dl>
    <p>화면 시간은 WebView Navigation Timing 기준 참고값이에요. {android?'저장 시간에는 네이티브 브리지와 암호화 파일 확인이 포함돼요.':'메모리 저장 시간이며 실제 디스크 성능이 아니에요.'}</p>
  </main>;
}
createRoot(document.getElementById('root')!).render(<FirstVisit/>);
