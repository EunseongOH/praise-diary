import { useEffect, useRef } from 'react';
import { MonthTile, MonthVisual, type MonthVisualState } from '../components/content';
import { Button, Stack, TextAction, Textarea } from '../components/ui';
import { ArtworkSlot, artworkActive } from '../graphics/ArtworkSlot';
import { activeArtworkFor, choosableThemes } from '../graphics/artworkRegistry';
import { GestureArtwork } from '../components/GestureArtwork';
import { collectionGroups, themeFor, themesFor } from '../data/themes';
import { artworkEntries, writtenDays } from '../data/store';
import type { ArtworkChoices, DiaryEntry, MonthId } from '../data/types';
import { formatMonth, monthOf } from '../lib/date';
import { COPY } from '../content/copy';
import { NotChosenYet } from './ArtworkChoice';

export function CollectionScreen({months,current,entries,reducedMotion,choices,onOpen}:{
 months:MonthId[];current:MonthId;entries:DiaryEntry[];reducedMotion:boolean;choices?:ArtworkChoices;onOpen:(m:MonthId)=>void;
}){
 const recorded=new Set(entries.map(e=>monthOf(e.entryDate)));
 const {archived,upcoming}=collectionGroups(months,current,recorded,'B');
 const tile=(month:MonthId)=>{const records=artworkEntries(entries,month);const theme=themeFor(month,choices);return <MonthTile key={month} month={month} theme={theme} planned={themesFor(month).length>0} toChoose={!theme&&choosableThemes(month).length>0} hasRecords={recorded.has(month)} writtenDays={writtenDays(entries,month)} entries={records.length} entriesData={records} letterSource={records.map(e=>e.body).join(' ')} reducedMotion={reducedMotion} locked={month>current} onClick={()=>onOpen(month)}/>};
 return <section className="collection-screen" data-layout="B">
  <div className="month-tiles" aria-label="나의 월별 작품">{archived.map(tile)}{upcoming.map(tile)}</div>
 </section>;
}
/** Shared C-02 / graphic route. The real renderer and gesture viewer are connected later. */
export function MonthlyGraphicDetail({month,entries,reducedMotion,choices,onChoose,onList,onViewed}:{
 month:MonthId;entries:DiaryEntry[];reducedMotion:boolean;choices?:ArtworkChoices;onChoose?:()=>void;onList:()=>void;onViewed?:()=>void;
}){
 const theme=themeFor(month,choices),toChoose=theme?[]:choosableThemes(month),records=artworkEntries(entries,month),days=writtenDays(entries,month);
 const hasRecords=entries.some(e=>monthOf(e.entryDate)===month);
 const state:MonthVisualState=!theme?'preparing':days===0?'empty':'recorded';
 const viewed=useRef(onViewed);
 viewed.current=onViewed;
 useEffect(()=>{
  // Ready renderer only: do not count "artwork viewed" for a planned placeholder or an empty month.
  if(state==='recorded' && activeArtworkFor(theme)) viewed.current?.();
 },[month,days,state]);
 return <section className="collection-detail">
  <div className="collection-detail-heading">
   {theme&&<h2 className="collection-artwork-title">{theme.title}</h2>}
   <p className="collection-meta">{days>0?days+'일의 칭찬':hasRecords?COPY.collection.recordsOnly:'아직 남긴 칭찬이 없어요'}</p>
  </div>
  {toChoose.length>0?<NotChosenYet month={month} themes={toChoose} onChoose={()=>onChoose?.()}/>:<div className="collection-detail-stage"><MonthVisual state={state}>
   {artworkActive(theme)&&days>0
    ? <GestureArtwork><ArtworkSlot theme={theme} writtenDays={days} letterCount={records.length} entries={records} reducedMotion={reducedMotion} variant="detail"/></GestureArtwork>
    : <ArtworkSlot theme={theme} writtenDays={days} letterCount={records.length} entries={records} letterSource={records.map(e=>e.body).join(' ')} reducedMotion={reducedMotion}/>}
  </MonthVisual></div>}
  <Button className="ui-button--full" onClick={onList}>{COPY.collection.monthEntries}</Button>
 </section>;
}
export function LockedMonthDetail({month,onIdea}:{month:MonthId;onIdea?:()=>void}){
 const hasTheme = themesFor(month).length > 0;
 return <section className="collection-locked"><MonthVisual state="locked"/><Stack gap="component"><h2>{hasTheme?'아직 공개되지 않은 작품이에요':'아직 정해지지 않은 작품이에요'}</h2><p>{hasTheme?'이달이 찾아오면 작품을 만나볼 수 있어요.':'어떤 그래픽이 등장하면 좋을지 들려주세요.'}</p></Stack>{!hasTheme && onIdea && <TextAction onClick={onIdea}>{COPY.collection.suggest}</TextAction>}</section>;
}
export function GraphicIdeaForm({month,value,onChange,onSave,saving=false,error=false,live=false}:{month:MonthId;value:string;onChange:(s:string)=>void;onSave:()=>void;saving?:boolean;error?:boolean;live?:boolean}){
 return <section className="collection-idea"><Stack gap="section"><Stack gap="controls"><h2>어떤 그래픽을 보고 싶나요?</h2><p>{formatMonth(month)}에 만나고 싶은 모양이나 장면을 남겨 주세요.</p></Stack><Stack gap="field-actions"><Textarea id="graphic-idea" aria-label="그래픽 아이디어" variant="outline" placeholder="예: 글자로 자라는 벚꽃나무" value={value} onChange={e=>onChange(e.target.value.slice(0,1000))}/><Button className="ui-button--full" disabled={saving||value.trim().length<10} onClick={onSave}>{saving?'전송 중…':'의견 남기기'}</Button><p className="collection-idea-note">{live?'제안은 다정록에 안전하게 전달돼요. 개인정보는 적지 말아 주세요.':'테스트판에서는 의견이 실제로 전송되지 않아요.'}</p>{error&&<p className="settings-feedback settings-feedback--error" role="alert">의견을 전송하지 못했어요. 내용을 유지했으니 다시 시도해 주세요.</p>}</Stack></Stack></section>;
}
