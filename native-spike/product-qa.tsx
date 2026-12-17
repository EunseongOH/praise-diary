import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { WriterLayout } from '../src/screens/WriterLayout';
import { AppBar, Button } from '../src/components/ui';
import { findPrompt, pickPrompts, type Prompt } from '../src/data/prompts';
import { isWritable, relativeDay } from '../src/lib/date';
import { nativeDevice, android } from './guest/qa-session';
import { productSession } from './guest/product-runtime';
import type { FirstRecord } from './guest/first-record.mjs';
import type { ProductRead } from './guest/product-session.mjs';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import '@fontsource/gowun-batang/400.css';
import '../src/styles/tokens.css';
import '../src/styles/app.css';
import '../src/styles/components.css';
import './product-qa.css';

const SavedScreens=lazy(()=>import('./product-saved'));
const today='2026-12-16', windowRange={earliest:'2026-12-01',latest:today};
type Screen='writer'|'saved'|'journal-recovery';
function ProductQA(){
  const [screen,setScreen]=useState<Screen>('writer');
  const [entries,setEntries]=useState<FirstRecord[]|null>(null);
  const [body,setBody]=useState(''),[title,setTitle]=useState(''),[date,setDate]=useState(today);
  const [dateOpen,setDateOpen]=useState(false),[titleOpen,setTitleOpen]=useState(false),[promptOpen,setPromptOpen]=useState(false);
  const [prompts,setPrompts]=useState(()=>pickPrompts()),[selected,setSelected]=useState<string>();
  const [saving,setSaving]=useState(false),[error,setError]=useState<string|null>(null);
  const [discard,setDiscard]=useState<'home'|'menu'|null>(null),[waiting,setWaiting]=useState(false);
  const [firstConfirmed,setFirstConfirmed]=useState(false);
  const pending=useRef<FirstRecord|null>(null), busy=useRef(false), edited=useRef(false);
  const generation=useRef(0);
  function applyRead(result:ProductRead,keepWriter:boolean){
    if(result.kind==='empty')return;
    if(result.kind==='first-saved'){
      setEntries(null);setFirstConfirmed(true);
      if(keepWriter)setError('첫 기록은 저장되어 있어요. 전체 기록을 확인하지 못했어요. 내용은 그대로 유지돼요.');
      else setScreen('journal-recovery');
      return;
    }
    setEntries(result.entries);setFirstConfirmed(false);
    if(!keepWriter)setScreen('saved');
  }
  useEffect(()=>{
    let alive=true,second=0;const ticket=++generation.current;
    // Initial input is painted before native storage or artwork is loaded.
    const first=requestAnimationFrame(()=>{second=requestAnimationFrame(()=>{
      void productSession.open().then(result=>{
        if(alive&&ticket===generation.current&&!busy.current)applyRead(result,edited.current);
      }).catch(()=>{if(alive&&ticket===generation.current&&!busy.current)setError('저장소를 확인하지 못했어요. 다시 시도해 주세요.');});
    });});
    return()=>{alive=false;cancelAnimationFrame(first);cancelAnimationFrame(second);};
  },[]);
  function resetWriter(nextDate=today){
    edited.current=false;pending.current=null;setBody('');setTitle('');setTitleOpen(false);setDate(nextDate);
    setDateOpen(false);setPromptOpen(false);setSelected(undefined);setPrompts(pickPrompts());
    setError(null);setDiscard(null);setWaiting(false);
  }
  function change(fn:()=>void){
    // A request with an uncertain outcome must not change identity or payload.
    if(busy.current||pending.current)return;
    edited.current=true;setDiscard(null);setError(null);fn();
  }
  function startWrite(nextDate:string){
    if(!entries||busy.current)return;
    if(!isWritable(nextDate,windowRange))return;
    resetWriter(nextDate);setScreen('writer');
  }
  async function retryRead(){
    if(busy.current||pending.current)return;
    busy.current=true;generation.current++;setSaving(true);setError(null);
    try{applyRead(await productSession.open(),screen==='writer'&&edited.current);}
    catch{setError('기록을 불러오지 못했어요. 기존 기록을 초기화하지 않아요.');}
    finally{busy.current=false;setSaving(false);}
  }
  async function save(){
    if(busy.current||!body.trim())return;
    if(!pending.current){
      if(!isWritable(date,windowRange)||title.length>200||body.length>12000){
        setError('날짜를 확인하고 제목은 200자, 칭찬은 12,000자 이내로 작성해 주세요. 입력한 내용은 유지돼요.');return;
      }
      pending.current={id:crypto.randomUUID(),entryDate:date,title,body,createdAt:new Date().toISOString(),...(selected===undefined?{}:{referencePrompt:selected})};
    }
    busy.current=true;generation.current++;setSaving(true);setError(null);setDiscard(null);
    try{
      const result=await productSession.save(pending.current);
      // In both results, the submitted record itself is acknowledged. A failed journal read
      // does not erase a confirmed first record, nor masquerade as a full list of one record.
      resetWriter();applyRead(result,false);
    }catch{setWaiting(true);setError('저장 결과를 확인하지 못했어요. 같은 내용으로 다시 시도해 주세요.');}
    finally{busy.current=false;setSaving(false);}
  }
  function back(){
    if(busy.current||pending.current)return;
    if(edited.current&&(body.trim()||title.trim()||selected)){setDiscard('home');return;}
    resetWriter();setScreen('saved');
  }
  return <div className="app-shell product-qa" data-native-nav="false">
    <div className="product-qa-banner"><a href="./index.html" onClick={event=>{
      if(busy.current||pending.current){event.preventDefault();return;}
      if(screen==='writer'&&edited.current&&(body.trim()||title.trim()||selected)){event.preventDefault();setDiscard('menu');}
    }}>검수 메뉴</a><span>개발용 · 가상 기록만 · {nativeDevice?(android?'Android 암호화 DB':'iOS 암호화 파일'):'메모리 저장(새로고침 시 삭제)'} · 최대 100편 · 운영 연결 없음</span></div>
    {screen==='journal-recovery'?<main className="app-content app-content--no-tabs">
      <AppBar title="기록 확인"/>
      <p role="status" data-testid="journal-recovery">첫 기록은 저장되어 있어요. 전체 기록을 불러오지 못했어요.</p>
      <p>기존 기록은 초기화하지 않아요. 저장소가 확인되면 이어서 이용할 수 있어요.</p>
      {error&&<p role="alert">{error}</p>}
      <Button onClick={()=>void retryRead()} disabled={saving}>{saving?'기록 확인 중…':'기록 다시 확인'}</Button>
    </main>:screen==='writer'?<main className="app-content app-content--no-tabs">
      <AppBar title="칭찬 남기기" onBack={entries&&!waiting&&!saving?back:undefined}/>
      <div data-testid="shared-writer">
        <WriterLayout saving={saving} saveError={error} editing={false} date={date} today={today} window={windowRange}
          dateOpen={dateOpen} onDateOpen={v=>{if(!pending.current)setDateOpen(v);}}
          onDate={v=>change(()=>{setDate(v);const found=findPrompt(selected);if(found)setSelected(found.prompt[relativeDay(v,today)]);})}
          title={title} titleOpen={titleOpen} onTitle={v=>change(()=>setTitle(v))} onTitleOpen={v=>{if(!pending.current)setTitleOpen(v);}}
          body={body} onBody={v=>change(()=>setBody(v))} prompts={prompts} promptOpen={promptOpen} onPromptOpen={v=>{if(!pending.current)setPromptOpen(v);}}
          selectedText={selected} onSelect={(p:Prompt)=>change(()=>setSelected(p[relativeDay(date,today)]))} onClearPrompt={()=>change(()=>setSelected(undefined))}
          onRefreshPrompts={()=>{if(!pending.current)setPrompts(pickPrompts(prompts));}} onSave={()=>void save()}/>
      </div>
      {waiting&&<p className="small-caption" role="status">같은 기록의 저장 여부가 확인될 때까지 내용은 변경하지 않아요.</p>}
      {firstConfirmed&&!waiting&&<Button variant="secondary" onClick={()=>void retryRead()} disabled={saving}>기존 기록 다시 확인</Button>}
      {discard&&<div className="product-qa-confirm" role="group" aria-label="작성 취소 확인"><p>아직 저장되지 않은 내용을 지울까요?</p>
        <Button variant="secondary" onClick={()=>setDiscard(null)}>계속 작성</Button><Button onClick={()=>{const target=discard;resetWriter();if(target==='menu')location.assign('./index.html');else setScreen('saved');}}>작성 취소</Button></div>}
    </main>:entries&&<Suspense fallback={<main className="app-content app-content--no-tabs"><p role="status">기록을 확인했어요. 작품을 준비하고 있어요.</p></main>}><SavedScreens entries={entries} onWrite={startWrite}/></Suspense>}
  </div>;
}
createRoot(document.getElementById('root')!).render(<ProductQA/>);
