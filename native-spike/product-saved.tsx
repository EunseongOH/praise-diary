import { useState } from 'react';
import { HomeShell, type HomeMode } from '../src/screens/HomeShell';
import { CollectionScreen, MonthlyGraphicDetail, LockedMonthDetail } from '../src/screens/CollectionScreen';
import { DiaryList } from '../src/components/content';
import { AppBar, BottomNavigation, Button, type MainTab } from '../src/components/ui';
import { JarArtwork } from '../src/components/JarArtwork';
import { themeFor } from '../src/data/themes';
import { formatDay, monthOf } from '../src/lib/date';
import type { MonthId } from '../src/data/types';
import type { FirstRecord } from './guest/first-record.mjs';

const today='2026-12-16', current='2026-12', range={earliest:'2026-12-01',latest:today};
const months:MonthId[]=['2026-12','2027-01','2027-02','2027-03'];
type Page='home'|'collection'|'detail'|'list'|'reader'|'rediscover'|'settings';
export default function SavedScreens({record}:{record:FirstRecord}){
  const [page,setPage]=useState<Page>('home'),[month,setMonth]=useState<MonthId>(current);
  const [mode,setMode]=useState<HomeMode>('art'),[selected,setSelected]=useState<string|null>(null);
  const [message,setMessage]=useState('');
  const entries=[record], filtered=entries.filter(e=>monthOf(e.entryDate)===month);
  const unavailable=()=>setMessage('이번 검수는 첫 기록 한 편까지만 지원해요. 추가 작성 및 실제 설정은 아직 연결하지 않았어요.');
  const navigate=(p:Page)=>{setMessage('');setPage(p);};
  const tab:MainTab=page==='collection'||page==='detail'?'collection':page==='rediscover'?'rediscover':'home';
  return <>
    <main className="app-content" data-testid="shared-saved">
      {page==='home'&&<HomeShell month={month} months={months} mode={mode} today={today} window={range}
        selectedDay={selected??undefined} onSelectDay={setSelected} theme={themeFor(month)} recordedDays={new Set(filtered.map(e=>e.entryDate))}
        artwork={filtered} reducedMotion={false} onMonth={m=>{setMonth(m);setSelected(null);}} onMode={setMode} onWrite={unavailable}
        onSettings={()=>navigate('settings')} onDay={()=>navigate('list')} onMonthEntries={()=>navigate('list')} onAllEntries={()=>navigate('list')} onArt={()=>navigate('detail')}/>}
      {page==='collection'&&<><AppBar title="도감"/><CollectionScreen months={months} current={current} entries={entries} reducedMotion={false} onOpen={m=>{setMonth(m);navigate('detail');}}/></>}
      {page==='detail'&&<><AppBar title="월별 작품" onBack={()=>navigate('collection')}/>{month>current?<LockedMonthDetail month={month}/>:<MonthlyGraphicDetail month={month} entries={entries} reducedMotion={false} onList={()=>navigate('list')}/>}</>}
      {page==='list'&&<><AppBar title="내가 남긴 칭찬" onBack={()=>navigate('home')}/><DiaryList entries={entries} onOpen={()=>navigate('reader')}/></>}
      {page==='reader'&&<><AppBar title="칭찬일기" onBack={()=>navigate('list')}/><article className="diary-paper"><section className="diary-paper-text diary-original"><time className="diary-paper-date">{formatDay(record.entryDate)}</time>{record.title&&<h2>{record.title}</h2>}<p>{record.body}</p></section></article><p className="small-caption">읽기 전용 검수 · 수정과 덧붙인 마음은 미연결</p></>}
      {page==='rediscover'&&<><AppBar title="꺼내보기"/><div className="product-qa-jar"><JarArtwork entryCount={1} reducedMotion={false}/></div><p>기존 서비스의 꺼내보기 해제 조건은 그대로 유지해요. 여기서는 유리병 렌더링만 검수해요.</p></>}
      {page==='settings'&&<><AppBar title="설정" onBack={()=>navigate('home')}/><p>실제 계정, 삭제, 알림, 문의 및 약관 기능은 연결하지 않았어요.</p><Button onClick={()=>navigate('home')}>돌아가기</Button></>}
      {message&&<p role="status">{message}</p>}
    </main>
    <BottomNavigation active={tab} onChange={v=>navigate(v)}/>
  </>;
}
