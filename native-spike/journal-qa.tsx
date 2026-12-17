import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { nativeDevice, android, visit } from './guest/qa-session';
import { createJournal, type JournalDriver } from './guest/journal.mjs';
import type { FirstRecord } from './guest/first-record.mjs';
import './first-visit.css';

const driver=registerPlugin<JournalDriver>('GuestJournal');
function JournalQA(){
  const [rows,setRows]=useState<FirstRecord[]|null>(null);
  const [body,setBody]=useState(''),[date,setDate]=useState('2026-12-16');
  const [error,setError]=useState<string|null>(null),[saving,setSaving]=useState(false);
  const [needsFirst,setNeedsFirst]=useState(false);
  const journal=useRef<ReturnType<typeof createJournal>|null>(null);
  const pending=useRef<FirstRecord|null>(null), busy=useRef(false);
  const available=nativeDevice&&Capacitor.isPluginAvailable('GuestJournal');
  async function load(){
    if(!available||busy.current)return;
    busy.current=true;setSaving(true);setError(null);
    try{
      const source=await visit.current();
      if(!source.firstRecord){setNeedsFirst(true);return;}
      setNeedsFirst(false);
      journal.current??=createJournal(driver,source.localGuestId,source.firstRecord);
      setRows(await journal.current.open());
    }catch{setError('저장소를 확인하지 못했어요. 기존 기록은 초기화하지 않아요.');}
    finally{busy.current=false;setSaving(false);}
  }
  useEffect(()=>{void load();},[]);
  async function add(){
    if(!journal.current||busy.current||!body.trim())return;
    pending.current??={id:crypto.randomUUID(),entryDate:date,title:'',body,createdAt:new Date().toISOString()};
    busy.current=true;setSaving(true);setError(null);
    try{const saved=await journal.current.append(pending.current);setRows(saved);pending.current=null;setBody('');}
    catch{setError('저장 결과를 확인하지 못했어요. 같은 기록으로 다시 시도해 주세요.');}
    finally{busy.current=false;setSaving(false);}
  }
  return <main className="first-qa">
    <header><a href="./index.html">검수 메뉴</a><p>개발용 · 가상 기록만 · {nativeDevice?(android?'Android 암호화 DB':'iOS 암호화 파일'):'기기 전용 저장 검수'} · 운영 연결 없음</p></header>
    <h1>여러 기록 저장 검수</h1>
    {!available?<p role="status" data-testid="journal-unavailable">{nativeDevice?'네이티브 저장소를 사용할 수 없어요. 기존 기록을 초기화하지 않아요.':'기기 검수 앱에서만 사용할 수 있어요.'}</p>:<>
      {needsFirst&&<p><a href="./first-visit.html">첫 가상 기록을 먼저 남기기</a></p>}
      {rows===null&&!needsFirst&&<button disabled={saving} onClick={()=>void load()}>저장소 다시 확인</button>}
      {rows!==null&&<>
        <p data-testid="journal-count">{rows.length}개 기록</p>
        <ol data-testid="journal-records">{rows.map(r=><li key={r.id}><time>{r.entryDate}</time><p>{r.body}</p></li>)}</ol>
        <label>가상 기록 날짜<input data-testid="journal-date" type="date" min="2026-12-01" max="2026-12-16" value={date} disabled={saving||!!pending.current} onChange={e=>setDate(e.target.value)}/></label>
        <label>가상 문장<textarea data-testid="journal-input" value={body} maxLength={12000} readOnly={saving||!!pending.current} onChange={e=>setBody(e.target.value)}/></label>
        <button data-testid="journal-save" disabled={saving||!body.trim()||!date} onClick={()=>void add()}>{saving?'저장 중':pending.current?'같은 기록 다시 저장':'기록 남기기'}</button>
      </>}
      {error&&<p role="alert">{error}</p>}
    </>}
  </main>;
}
createRoot(document.getElementById('root')!).render(<JournalQA/>);
