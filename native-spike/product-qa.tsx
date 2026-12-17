import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { WriterLayout } from '../src/screens/WriterLayout';
import { AppBar, Button } from '../src/components/ui';
import { findPrompt, pickPrompts, type Prompt } from '../src/data/prompts';
import { isWritable, relativeDay } from '../src/lib/date';
import { nativeDevice, android } from './guest/qa-session';
import { productSession } from './guest/product-runtime';
import { draftStore } from './guest/draft-runtime';
import { sameDraftRecord, type Draft, type DraftStore } from './guest/draft.mjs';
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
type Screen='writer'|'saved'|'journal-recovery'|'loading';
type Form={body:string;title:string;date:string;selected?:string};
const empty=(date=today):Form=>({body:'',title:'',date});
const hasText=(f:Form)=>Boolean(f.body.trim()||f.title.trim()||f.selected);
function ProductQA(){
  const [screen,setScreen]=useState<Screen>('loading');
  const [entries,setEntries]=useState<FirstRecord[]|null>(null);
  const [form,setForm]=useState<Form>(empty()),formRef=useRef<Form>(empty());
  const {body,title,date,selected}=form;
  const [dateOpen,setDateOpen]=useState(false),[titleOpen,setTitleOpen]=useState(false),[promptOpen,setPromptOpen]=useState(false);
  const [prompts,setPrompts]=useState(()=>pickPrompts());
  const [saving,setSaving]=useState(false),[error,setError]=useState<string|null>(null);
  const [discard,setDiscard]=useState<'home'|'menu'|null>(null),[waiting,setWaiting]=useState(false);
  const [firstConfirmed,setFirstConfirmed]=useState(false),[draftReady,setDraftReady]=useState(false);
  const [draftStatus,setDraftStatus]=useState(''),[bootError,setBootError]=useState(false);
  const pending=useRef<FirstRecord|null>(null), busy=useRef(false);
  const store=useRef<DraftStore|null>(null), draftId=useRef<string|null>(null);
  const created=useRef(''),queued=useRef<{draft:Draft|null;id:string}|null>(null);
  const pump=useRef<Promise<void>|null>(null),alive=useRef(true);
  function updateForm(next:Form){formRef.current=next;setForm(next);}
  function applyRead(result:ProductRead,keepWriter:boolean){
    if(result.kind==='empty'){if(!keepWriter)setScreen('writer');return;}
    if(result.kind==='first-saved'){
      setEntries(null);setFirstConfirmed(true);
      if(keepWriter)setError('첫 기록은 저장되어 있어요. 전체 기록을 확인하지 못했어요. 내용은 그대로 유지돼요.');
      else setScreen('journal-recovery');
      return;
    }
    setEntries(result.entries);setFirstConfirmed(false);
    if(!keepWriter)setScreen('saved');
  }
  function restore(d:Draft){
    const r=d.record;draftId.current=r.id;created.current=r.createdAt;
    updateForm({body:r.body,title:r.title,date:r.entryDate,selected:r.referencePrompt});
    setTitleOpen(Boolean(r.title));setDraftStatus('임시 저장된 내용을 불러왔어요.');
    if(d.phase==='pending'){pending.current=r;setWaiting(true);}
    setScreen('writer');
  }
  async function boot(){
    if(busy.current)return;
    busy.current=true;setBootError(false);setError(null);setDraftReady(false);
    setScreen('loading');
    let result:ProductRead|undefined;
    try{
      result=await productSession.open();
      const local=await draftStore();store.current=local;
      const d=await local.open();
      if(!alive.current)return;
      setDraftReady(true);
      if(d){
        const records=result.kind==='ready'?result.entries:result.kind==='first-saved'?[result.record]:[];
        const match=records.find(r=>r.id===d.record.id);
        if(d.phase==='pending'&&match&&sameDraftRecord(match,d.record)){
          // A lost response after the record actually committed is not a second save.
          try{await local.clear(d.record.id,true);applyRead(result,false);return;}
          catch{applyRead(result,true);restore(d);setError('기록은 저장됐어요. 임시 저장을 정리하려면 다시 시도해 주세요.');return;}
        }
        if(match)throw Error('draft_record_conflict');
        applyRead(result,true);restore(d);
      }else applyRead(result,false);
    }catch{
      if(!alive.current)return;
      setDraftReady(false);setBootError(true);
      if(result&&result.kind!=='empty')applyRead(result,false);
      else setScreen('loading');
    }finally{busy.current=false;}
  }
  useEffect(()=>{
    alive.current=true;
    // The app paints a neutral loading screen; never allow a blank form to overwrite a late restore.
    let second=0;const first=requestAnimationFrame(()=>{second=requestAnimationFrame(()=>{void boot();});});
    return()=>{alive.current=false;cancelAnimationFrame(first);cancelAnimationFrame(second);};
  },[]);
  function resetWriter(nextDate=today){
    pending.current=null;draftId.current=null;created.current='';queued.current=null;
    updateForm(empty(nextDate));setTitleOpen(false);setDateOpen(false);setPromptOpen(false);setPrompts(pickPrompts());
    setError(null);setDiscard(null);setWaiting(false);setDraftStatus('');
  }
  function makeRecord(f:Form):FirstRecord{
    if(!draftId.current){draftId.current=crypto.randomUUID();created.current=new Date().toISOString();}
    return {id:draftId.current,entryDate:f.date,title:f.title,body:f.body,createdAt:created.current,...(f.selected===undefined?{}:{referencePrompt:f.selected})};
  }
  function runPump(){
    if(pump.current||!store.current)return;
    // At most one native write in flight and one latest edit waiting. No per-keystroke backlog.
    const work=(async()=>{
      while(queued.current){
        const item=queued.current;queued.current=null;
        try{
          if(item.draft)await store.current!.checkpoint(item.draft);
          else await store.current!.clear(item.id);
          if(!queued.current&&alive.current)setDraftStatus(item.draft?'임시 저장됨':'');
        }catch{
          if(!queued.current&&alive.current)setDraftStatus('임시 저장하지 못했어요. 다시 시도하거나 기록을 저장해 주세요.');
        }
      }
    })();
    pump.current=work;
    void work.finally(()=>{pump.current=null;if(queued.current)runPump();});
  }
  function change(next:Form){
    if(busy.current||pending.current||!draftReady)return;
    updateForm(next);setDiscard(null);setError(null);
    if(!hasText(next)&&!draftId.current)return;
    const record=makeRecord(next);
    queued.current={id:record.id,draft:hasText(next)?{phase:'editing',updatedAt:Date.now(),record}:null};
    setDraftStatus('임시 저장 중…');runPump();
  }
  async function drain(){while(pump.current||queued.current){runPump();if(pump.current)await pump.current;}}
  function startWrite(nextDate:string){
    if(!entries||busy.current||!draftReady||!isWritable(nextDate,windowRange))return;
    resetWriter(nextDate);setScreen('writer');
  }
  async function retryRead(){
    if(busy.current||pending.current)return;
    if(!draftReady){await boot();return;}
    busy.current=true;setSaving(true);setError(null);
    try{applyRead(await productSession.open(),screen==='writer'&&hasText(formRef.current));}
    catch{setError('기록을 불러오지 못했어요. 기존 기록을 초기화하지 않아요.');}
    finally{busy.current=false;setSaving(false);}
  }
  async function save(){
    const f=formRef.current;
    if(busy.current||!draftReady||!f.body.trim()||!store.current)return;
    if(!pending.current){
      if(!isWritable(f.date,windowRange)||f.title.length>200||f.body.length>12000){
        setError('날짜를 확인하고 제목은 200자, 칭찬은 12,000자 이내로 작성해 주세요. 입력한 내용은 유지돼요.');return;
      }
      pending.current={...makeRecord(f),createdAt:new Date().toISOString()};
    }
    busy.current=true;setSaving(true);setError(null);setDiscard(null);
    let acknowledged=false;
    try{
      await drain();
      const record=pending.current;
      // No diary commit until the exact immutable pending payload is durably acknowledged.
      await store.current.checkpoint({phase:'pending',updatedAt:Date.now(),record});
      const result=await productSession.save(record);
      acknowledged=true;
      await store.current.clear(record.id,true);
      resetWriter();applyRead(result,false);
    }catch{
      setWaiting(true);
      setError(acknowledged?'기록은 저장됐어요. 임시 저장을 정리하려면 다시 시도해 주세요.':'저장 결과를 확인하지 못했어요. 같은 내용으로 다시 시도해 주세요.');
    }finally{busy.current=false;setSaving(false);}
  }
  async function leave(target:'home'|'menu'){
    if(busy.current||pending.current||!draftReady)return;
    busy.current=true;setSaving(true);setError(null);
    try{
      await drain();
      if(draftId.current)await store.current!.clear(draftId.current);
      resetWriter();
      if(target==='menu')location.assign('./index.html');else setScreen('saved');
    }catch{setError('임시 저장을 정리하지 못했어요. 내용은 유지돼요. 다시 시도해 주세요.');}
    finally{busy.current=false;setSaving(false);}
  }
  function back(){
    if(busy.current||pending.current)return;
    if(hasText(formRef.current)){setDiscard('home');return;}
    void leave('home');
  }
  return <div className="app-shell product-qa" data-native-nav="false">
    <div className="product-qa-banner"><a href="./index.html" onClick={event=>{
      if(busy.current||pending.current){event.preventDefault();return;}
      if(screen==='writer'){event.preventDefault();if(hasText(formRef.current))setDiscard('menu');else void leave('menu');}
    }}>검수 메뉴</a><span>개발용 · 가상 기록만 · {nativeDevice?(android?'Android 암호화 DB':'iOS 암호화 파일'):'메모리 저장(새로고침 시 삭제)'} · 최대 100편 · 운영 연결 없음</span></div>
    {bootError&&<div className="product-qa-confirm" role="alert"><p>임시 저장을 확인하지 못했어요. 기존 기록은 초기화하지 않아요.</p><Button variant="secondary" onClick={()=>void boot()}>다시 확인</Button></div>}
    {screen==='loading'?<main className="app-content app-content--no-tabs"><AppBar title="칭찬 남기기"/>{!bootError&&<p role="status">임시 저장된 내용을 확인하고 있어요.</p>}</main>
    :screen==='journal-recovery'?<main className="app-content app-content--no-tabs">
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
          onDate={v=>{const f=formRef.current,found=findPrompt(f.selected);change({...f,date:v,selected:found?found.prompt[relativeDay(v,today)]:f.selected});}}
          title={title} titleOpen={titleOpen} onTitle={v=>change({...formRef.current,title:v})} onTitleOpen={v=>{if(!pending.current)setTitleOpen(v);}}
          body={body} onBody={v=>change({...formRef.current,body:v})} prompts={prompts} promptOpen={promptOpen} onPromptOpen={v=>{if(!pending.current)setPromptOpen(v);}}
          selectedText={selected} onSelect={(p:Prompt)=>change({...formRef.current,selected:p[relativeDay(formRef.current.date,today)]})} onClearPrompt={()=>change({...formRef.current,selected:undefined})}
          onRefreshPrompts={()=>{if(!pending.current)setPrompts(pickPrompts(prompts));}} onSave={()=>void save()}/>
      </div>
      {draftStatus&&<p className="small-caption" role="status" data-testid="qa-draft-status">{draftStatus}</p>}
      {draftStatus.startsWith('임시 저장하지 못했어요')&&!waiting&&<Button variant="secondary" disabled={saving} onClick={()=>change(formRef.current)}>임시 저장 다시 시도</Button>}
      {waiting&&<p className="small-caption" role="status">같은 기록의 저장 여부가 확인될 때까지 내용은 변경하지 않아요.</p>}
      {firstConfirmed&&!waiting&&<Button variant="secondary" onClick={()=>void retryRead()} disabled={saving}>기존 기록 다시 확인</Button>}
      {discard&&<div className="product-qa-confirm" role="group" aria-label="작성 취소 확인"><p>아직 저장되지 않은 내용을 지울까요?</p>
        <Button variant="secondary" onClick={()=>setDiscard(null)} disabled={saving}>계속 작성</Button><Button onClick={()=>void leave(discard)} disabled={saving}>작성 취소</Button></div>}
    </main>:entries&&<Suspense fallback={<main className="app-content app-content--no-tabs"><p role="status">기록을 확인했어요. 작품을 준비하고 있어요.</p></main>}><SavedScreens entries={entries} onWrite={startWrite}/></Suspense>}
  </div>;
}
createRoot(document.getElementById('root')!).render(<ProductQA/>);
