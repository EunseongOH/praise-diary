import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { WriterLayout } from '../src/screens/WriterLayout';
import { AppBar, Button } from '../src/components/ui';
import { pickPrompts, type Prompt } from '../src/data/prompts';
import { relativeDay } from '../src/lib/date';
import { android, visit } from './guest/qa-session';
import type { FirstRecord, GuestState } from './guest/first-record.mjs';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import '@fontsource/gowun-batang/400.css';
import '../src/styles/tokens.css';
import '../src/styles/app.css';
import '../src/styles/components.css';
import './product-qa.css';

const SavedScreens=lazy(()=>import('./product-saved'));
const today='2026-12-16', windowRange={earliest:'2026-12-01',latest:today};
function ProductQA(){
  const [record,setRecord]=useState<FirstRecord|null>(null);
  const [body,setBody]=useState(''),[title,setTitle]=useState(''),[date,setDate]=useState(today);
  const [dateOpen,setDateOpen]=useState(false),[titleOpen,setTitleOpen]=useState(false),[promptOpen,setPromptOpen]=useState(false);
  const [prompts,setPrompts]=useState(()=>pickPrompts()),[selected,setSelected]=useState<string>();
  const [saving,setSaving]=useState(false),[error,setError]=useState<string|null>(null);
  const [recoveredDraft,setRecoveredDraft]=useState<string|null>(null);
  const pending=useRef<FirstRecord|null>(null), busy=useRef(false);
  // Do not replace the writer when a recovered record arrives while the user is typing.
  const edited=useRef(false);
  const recovered=useRef<GuestState|null>(null);
  const [hasRecovery,setHasRecovery]=useState(false);
  useEffect(()=>{
    let alive=true,second=0;
    const first=requestAnimationFrame(()=>{second=requestAnimationFrame(()=>{
      void visit.current().then(s=>{
        if(!alive||busy.current||!s.firstRecord)return;
        if(edited.current){recovered.current=s;setHasRecovery(true);}
        else setRecord(s.firstRecord);
      }).catch(()=>{if(alive)setError('저장소를 확인하지 못했어요. 다시 시도해 주세요.');});
    });});
    return()=>{alive=false;cancelAnimationFrame(first);cancelAnimationFrame(second);};
  },[]);
  async function save(){
    if(busy.current||!body.trim())return;
    busy.current=true;setSaving(true);setError(null);
    try{
      const current=await visit.current();
      if(current.firstRecord&&current.firstRecord.id!==pending.current?.id){
        recovered.current=current;setHasRecovery(true);setError('이미 저장된 검수 기록이 있어요. 입력한 문장은 그대로 유지돼요.');return;
      }
      const candidate={entryDate:date,title,body,...(selected===undefined?{}:{referencePrompt:selected})};
      if(pending.current&&JSON.stringify(candidate)!==JSON.stringify({entryDate:pending.current.entryDate,title:pending.current.title,body:pending.current.body,...(pending.current.referencePrompt===undefined?{}:{referencePrompt:pending.current.referencePrompt})})){
        setError('이전 저장 요청의 결과가 확인되지 않았어요. 기존 내용을 복원해 다시 시도해 주세요.');return;
      }
      pending.current??={...candidate,id:crypto.randomUUID(),createdAt:new Date().toISOString()};
      const result=await visit.save(pending.current);
      if(!result.firstRecord)throw Error('missing_commit');
      setRecord(result.firstRecord);
    }catch{setError('저장하지 못했어요. 내용을 유지했으니 다시 시도해 주세요.');}
    finally{busy.current=false;setSaving(false);}
  }
  function showRecovered(){
    if(!recovered.current?.firstRecord)return;
    setRecoveredDraft(body||null);setRecord(recovered.current.firstRecord);
  }
  const markEdited=()=>{edited.current=true;};
  return <div className="app-shell product-qa" data-native-nav="false">
    <div className="product-qa-banner"><a href="./index.html">검수 메뉴</a><span>개발용 · 가상 기록만 · {android?'Android 암호화 저장':'메모리 저장'} · 실제 로그인/운영 연결 없음</span></div>
    {!record?<main className="app-content app-content--no-tabs">
      <AppBar title="칭찬 남기기"/>
      <div data-testid="shared-writer">
        <WriterLayout saving={saving} saveError={error} editing={false} date={date} today={today} window={windowRange} dateOpen={dateOpen} onDateOpen={setDateOpen}
          onDate={v=>{markEdited();setDate(v);}} title={title} titleOpen={titleOpen} onTitle={v=>{markEdited();setTitle(v);}} onTitleOpen={setTitleOpen}
          body={body} onBody={v=>{markEdited();setBody(v);}} prompts={prompts} promptOpen={promptOpen} onPromptOpen={setPromptOpen}
          selectedText={selected} onSelect={(p:Prompt)=>{markEdited();setSelected(p[relativeDay(date,today)]);}} onClearPrompt={()=>{markEdited();setSelected(undefined);}}
          onRefreshPrompts={()=>setPrompts(pickPrompts(prompts))} onSave={()=>void save()}/>
      </div>
      {pending.current&&error&&<Button variant="secondary" onClick={()=>{const p=pending.current;if(p){setBody(p.body);setTitle(p.title);setTitleOpen(!!p.title);setDate(p.entryDate);setSelected(p.referencePrompt);}}}>이전 저장 내용 복원</Button>}
      {hasRecovery&&<Button variant="secondary" onClick={showRecovered}>기존 검수 기록 보기</Button>}
    </main>:<>
      {recoveredDraft&&<p className="product-qa-banner" role="status">아직 저장되지 않은 가상 문장: {recoveredDraft}</p>}
      <Suspense fallback={<main className="app-content app-content--no-tabs"><p role="status">기록을 남겼어요. 작품을 준비하고 있어요.</p></main>}><SavedScreens record={record}/></Suspense>
    </>}
  </div>;
}
createRoot(document.getElementById('root')!).render(<ProductQA/>);
