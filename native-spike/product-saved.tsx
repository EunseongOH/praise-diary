import { useRef, useState } from 'react';
import { HomeShell, type HomeMode } from '../src/screens/HomeShell';
import { CollectionScreen, MonthlyGraphicDetail, LockedMonthDetail } from '../src/screens/CollectionScreen';
import { DiaryList, MemorySlip } from '../src/components/content';
import { AppBar, BottomNavigation, Button, TextAction, type MainTab } from '../src/components/ui';
import { JarArtwork } from '../src/components/JarArtwork';
import { themeFor } from '../src/data/themes';
import { artworkEntries, chooseDifferentEntry } from '../src/data/store';
import { stackCount } from '../src/graphics/rediscover-motion.mjs';
import { COPY } from '../src/content/copy';
import { formatDay, formatMonth, monthOf, isWritable } from '../src/lib/date';
import type { DiaryEntry, MonthId } from '../src/data/types';
import type { FirstRecord } from './guest/first-record.mjs';

const today='2026-12-16', current='2026-12', range={earliest:'2026-12-01',latest:today};
const months:MonthId[]=['2026-12','2027-01','2027-02','2027-03'];
type Page='home'|'collection'|'detail'|'list'|'reader'|'rediscover'|'memory'|'settings';
type Scope={kind:'all'}|{kind:'month';month:MonthId}|{kind:'day';date:string};
export default function SavedScreens({entries,onWrite}:{entries:FirstRecord[];onWrite:(date:string)=>void}){
  const [page,setPage]=useState<Page>('home'),[month,setMonth]=useState<MonthId>(current);
  const [mode,setMode]=useState<HomeMode>('art'),[selected,setSelected]=useState<string|null>(null);
  const [scope,setScope]=useState<Scope>({kind:'all'}),[listBack,setListBack]=useState<Page>('home');
  const [recordId,setRecordId]=useState<string|null>(null),[readerBack,setReaderBack]=useState<Page>('list');
  const [detailBack,setDetailBack]=useState<Page>('collection');
  const [draw,setDraw]=useState<{id:string;pick:number}|null>(null);
  const drawRef=useRef<{id:string;pick:number}|null>(null),lastDrawn=useRef<string|null>(null);
  const filtered=entries.filter(e=>monthOf(e.entryDate)===month);
  const visible=entries.filter(e=>scope.kind==='all'||(scope.kind==='month'?monthOf(e.entryDate)===scope.month:e.entryDate===scope.date));
  const record=entries.find(e=>e.id===recordId);
  const listTitle=scope.kind==='day'?formatDay(scope.date):scope.kind==='month'?formatMonth(scope.month):'내가 남긴 칭찬';
  const navigate=(p:Page)=>{drawRef.current=null;setDraw(null);setPage(p);};
  function list(s:Scope,back:Page){setScope(s);setListBack(back);navigate('list');}
  function openEntry(e:DiaryEntry,back:Page){setRecordId(e.id);setReaderBack(back);navigate('reader');}
  function detail(m:MonthId,back:Page){setMonth(m);setSelected(null);setDetailBack(back);navigate('detail');}
  function write(){const day=mode==='calendar'&&selected&&isWritable(selected,range)?selected:today;onWrite(day);}
  function choose(){
    if(entries.length<10||drawRef.current)return;
    const entry=chooseDifferentEntry(entries,lastDrawn.current);
    if(!entry)return;
    // Real diary selection is independent of the decorative roll count.
    const next={id:entry.id,pick:Math.floor(Math.random()*stackCount(entries.length))};drawRef.current=next;setDraw(next);
  }
  function completeDraw(id:string|undefined){
    const pending=drawRef.current;if(!pending||pending.id!==id)return;
    lastDrawn.current=pending.id;setRecordId(pending.id);navigate('memory');
  }
  const listContext=page==='list'||page==='reader'&&readerBack==='list';
  const tab:MainTab=page==='collection'||page==='detail'&&detailBack==='collection'||listContext&&listBack==='detail'&&detailBack==='collection'?'collection':page==='rediscover'||page==='memory'||page==='reader'&&readerBack==='memory'||listContext&&listBack==='rediscover'?'rediscover':'home';
  return <>
    <main className="app-content" data-testid="shared-saved">
      {page==='home'&&<HomeShell month={month} months={months} mode={mode} today={today} window={range}
        selectedDay={mode==='calendar'?selected??undefined:undefined} onSelectDay={setSelected} theme={themeFor(month)} recordedDays={new Set(filtered.map(e=>e.entryDate))}
        artwork={artworkEntries(entries,month)} reducedMotion={false} onMonth={m=>{setMonth(m);setSelected(null);}} onMode={m=>{setMode(m);setSelected(null);}} onWrite={write}
        onSettings={()=>navigate('settings')} onDay={day=>list({kind:'day',date:day},'home')} onMonthEntries={()=>list({kind:'month',month},'home')}
        onAllEntries={()=>list({kind:'all'},'home')} onArt={()=>detail(month,'home')}/>}
      {page==='collection'&&<><AppBar title="도감"/><CollectionScreen months={months} current={current} entries={entries} reducedMotion={false} onOpen={m=>detail(m,'collection')}/></>}
      {page==='detail'&&<><AppBar title="월별 작품" onBack={()=>navigate(detailBack)}/>{month>current?<LockedMonthDetail month={month}/>:<MonthlyGraphicDetail month={month} entries={entries} reducedMotion={false} onList={()=>list({kind:'month',month},'detail')}/>}</>}
      {page==='list'&&<><AppBar title={listTitle} onBack={()=>navigate(listBack)}/><DiaryList entries={visible} onOpen={e=>openEntry(e,'list')} emptyContent={<p>아직 남긴 칭찬이 없어요.</p>}/></>}
      {page==='reader'&&<><AppBar title="칭찬일기" onBack={()=>navigate(readerBack)}/>{record?<article className="diary-paper" data-testid="qa-diary-reader"><section className="diary-paper-text diary-original"><time className="diary-paper-date">{formatDay(record.entryDate)}</time>{record.title&&<h2>{record.title}</h2>}<p>{record.body}</p>{record.referencePrompt&&<p className="small-caption">{record.referencePrompt}</p>}</section></article>:<p role="alert">기록을 찾지 못했어요.</p>}<p className="small-caption">읽기 전용 검수 · 수정과 덧붙인 마음은 미연결</p></>}
      {page==='rediscover'&&<section className="rediscover-screen" data-locked={entries.length<10} aria-busy={!!draw}>
        {entries.length<10&&<p className="rediscover-top-copy">{COPY.rediscover.locked.split('\n')[0]}</p>}
        <JarArtwork entryCount={entries.length} pick={draw?.pick??-1} reducedMotion={false} onComplete={()=>completeDraw(draw?.id)}/>
        <div className="rediscover-copy">{entries.length<10?<><p className="rediscover-lead">{COPY.rediscover.locked.split('\n').slice(1).join('\n')}</p><p className="description">10개의 칭찬이 모이면, 하나씩 꺼내볼 수 있어요.</p><p className="small-caption" data-testid="qa-rediscover-locked">지금까지 {entries.length}개의 칭찬이 쌓였어요.</p></>:<p className="rediscover-lead">{COPY.rediscover.prompt}</p>}</div>
        <div className="rediscover-actions">{entries.length<10?<Button className="ui-button--full" onClick={()=>onWrite(today)}>{COPY.rediscover.lockedCta}</Button>:<><Button className="ui-button--full" disabled={!!draw} onClick={choose}>{COPY.rediscover.draw}</Button><TextAction disabled={!!draw} onClick={()=>list({kind:'all'},'rediscover')}>모든 칭찬 보기</TextAction></>}</div>
      </section>}
      {page==='memory'&&<><AppBar title="꺼내보기" onBack={()=>navigate('rediscover')}/>{record&&<><div data-testid="qa-drawn-record"><MemorySlip entry={record}/></div><Button onClick={()=>openEntry(record,'memory')}>원문 보기</Button><Button variant="secondary" onClick={()=>navigate('rediscover')}>돌아가기</Button></>}</>}
      {page==='settings'&&<><AppBar title="설정" onBack={()=>navigate('home')}/><p>실제 계정, 삭제, 알림, 문의 및 약관 기능은 연결하지 않았어요.</p><Button onClick={()=>navigate('home')}>돌아가기</Button></>}
    </main>
    <BottomNavigation active={tab} onChange={v=>navigate(v)}/>
  </>;
}
