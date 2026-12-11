import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DiaryRow } from '../components/DiaryRow';
import { SearchField, FilterToggle, ListSectionHeader } from '../components/ArchiveControls';
import { AppBar, Button, EmptyState, IconButton, TextAction } from '../components/ui';
import { ARCHIVE_PAGE_SIZE, MAX_QUERY, groupArchive, selectArchive, searchKey } from '../data/archive.mjs';
import { DraftSyncError, type ArchiveMatch, type ArchiveSearchRequest } from '../data/access/contract';
import type { DiaryEntry } from '../data/types';
import { formatMonth } from '../lib/date';
import { COPY } from '../content/copy';

export type ArchiveSnapshot={query:string;withReflection:boolean;entryId:string;scroll:number;offset:number;searchOpen:boolean;baseLimit:number;baseScroll:number};
/** Search results of the open search, in memory only (never storage, a URL or a log), so a diary opened from them comes
 * back to the same list. Emptied when search opens again (the server is asked again) and after every change made here
 * (`epoch` rises). At most SEARCHES_KEPT searches. */
export type SearchPage={items:{entry:DiaryEntry;reflectionCount:number;match:ArchiveMatch|null}[];nextCursor:string|null};
export type SearchCache={epoch:number;pages:Map<string,SearchPage>};
export const createSearchCache=():SearchCache=>({epoch:0,pages:new Map()});
export function forgetSearches(cache:SearchCache){cache.epoch++;cache.pages.clear()}
const SEARCHES_KEPT=5;
/** Search waits this long after the last letter. */
const SEARCH_DELAY_MS=400;
type Search=(request:ArchiveSearchRequest,wanted:()=>boolean)=>Promise<SearchPage>;
type Result=SearchPage&{key:string;status:'loading'|'done'|'failed'|'limited'|'more'|'more-failed'|'more-limited'};
/** Real server only: total = every diary, complete = all of them are in `entries`. Pages are read with onMore. A loading or
 * failed read is never shown as "nothing". */
type Server={total:number;complete:boolean;status?:'loading'|'failed';onMore:()=>void;onRetry:()=>void};
type Props={entries:DiaryEntry[];reflectionCounts:ReadonlyMap<string,number>;scopeMonth?:string;heading:string;initial?:ArchiveSnapshot|null;
 search:Search;searchCache:SearchCache;onBack:()=>void;onOpen:(entry:DiaryEntry,snapshot:ArchiveSnapshot,reflectionCount:number)=>void;onWrite:()=>void;
 onSearchPerformed?:(kind:'text'|'reflection'|'both',scope:'all'|'month')=>void}&Partial<Server>;
const isActive=(query:string,withReflection:boolean)=>Boolean(searchKey(query)||withReflection);
const tooLong=(query:string)=>Array.from(searchKey(query)).length>MAX_QUERY;
export function ArchiveScreen({entries,reflectionCounts,scopeMonth,heading,initial,search,searchCache,onBack,onOpen,onWrite,onSearchPerformed,total,status,onMore,onRetry}:Props){
 const keyOf=(query:string,withReflection:boolean)=>JSON.stringify([searchKey(query),withReflection,scopeMonth??null]);
 const [searchOpen,setSearchOpen]=useState(initial?.searchOpen??false);
 const [query,setQuery]=useState(initial?.query??'');
 const [committed,setCommitted]=useState(initial?.query??'');
 const [withReflection,setWithReflection]=useState(initial?.withReflection??false);
 const [result,setResult]=useState<Result|null>(()=>{
  if(!initial?.searchOpen){searchCache.pages.clear();return null}
  const key=keyOf(initial.query,initial.withReflection),page=searchCache.pages.get(key);
  return page?{...page,key,status:'done'}:null;
 });
 const [baseLimit,setBaseLimit]=useState(initial?.baseLimit??ARCHIVE_PAGE_SIZE);
 const base=useRef<HTMLDivElement>(null),modal=useRef<HTMLDivElement>(null),results=useRef<HTMLDivElement>(null);
 const input=useRef<HTMLInputElement|null>(null),baseScroll=useRef(initial?.baseScroll??0),restored=useRef(false),focusNew=useRef(false);
 const timer=useRef<number>(undefined);
 /** The newest request: an older answer, or one after the search closed, is never shown. */
 const latest=useRef(''),pending=useRef(new Map<string,Promise<SearchPage>>()),resultRef=useRef(result);
 resultRef.current=result;
 const [viewport,setViewport]=useState<{height:number;top:number}>();
 const scoped=useMemo(()=>selectArchive(entries,{scopeMonth}),[entries,scopeMonth]);
 const groups=useMemo(()=>groupArchive(scoped.slice(0,baseLimit)),[scoped,baseLimit]);
 const committedKey=keyOf(committed,withReflection);
 const commit=(value:string)=>{window.clearTimeout(timer.current);if(!tooLong(value))setCommitted(value)};
 /** Empty commits at once (back to the dim list, or the reflection filter alone); text waits SEARCH_DELAY_MS. */
 const settle=(value:string)=>{window.clearTimeout(timer.current);if(!searchKey(value))commit(value);else if(!tooLong(value))timer.current=window.setTimeout(()=>setCommitted(value),SEARCH_DELAY_MS)};
 async function load(more:boolean){
  const key=committedKey,before=more&&resultRef.current?.key===key?resultRef.current:null;
  if(!isActive(committed,withReflection)||(more&&!before?.nextCursor)){latest.current='';setResult(null);return}
  const cached=!more&&searchCache.pages.get(key);
  if(cached){latest.current=key;setResult({...cached,key,status:'done'});return}
  const cursor=before?.nextCursor??null,token=key+'\n'+cursor,epoch=searchCache.epoch;
  latest.current=token;
  setResult({key,items:before?.items??[],nextCursor:cursor,status:more?'more':'loading'});
  // One request per search: the same one again (a repeated Enter, a second render) waits for the first.
  let request=pending.current.get(token);
  if(!request){
   request=search({query:committed,withReflection,...(scopeMonth?{scopeMonth}:{}),cursor,limit:ARCHIVE_PAGE_SIZE},()=>latest.current===token);
   pending.current.set(token,request);
   void request.catch(()=>{}).finally(()=>pending.current.delete(token));
  }
  try{
   const page=await request;
   if(latest.current!==token)return;
   const seen=new Set(before?.items.map(item=>item.entry.id));
   const next={items:[...(before?.items??[]),...page.items.filter(item=>!seen.has(item.entry.id))],nextCursor:page.nextCursor};
   if(searchCache.epoch===epoch){searchCache.pages.delete(key);searchCache.pages.set(key,next);for(const old of searchCache.pages.keys()){if(searchCache.pages.size<=SEARCHES_KEPT)break;searchCache.pages.delete(old)}}
   setResult({...next,key,status:'done'});
   // Executed search only: no raw query, snippets, IDs or cache hits in analytics.
   if(!more)onSearchPerformed?.(searchKey(committed)?withReflection?'both':'text':'reflection',scopeMonth?'month':'all');
  }catch(error){
   if(latest.current!==token)return;
   const code=error instanceof DraftSyncError?error.code:null;
   // The cursor belongs to an older search (30 minutes, or every diary deleted): this search starts again.
   if(more&&code==='search_expired'){searchCache.pages.delete(key);setResult(null);latest.current='';void load(false);return}
   const limited=code==='search_limit';
   setResult({key,items:before?.items??[],nextCursor:cursor,status:more?(limited?'more-limited':'more-failed'):(limited?'limited':'failed')});
  }
 }
 useEffect(()=>{if(searchOpen)void load(false)},[searchOpen,committedKey]);
 useEffect(()=>()=>{window.clearTimeout(timer.current);latest.current=''},[]);
 const clear=()=>{window.clearTimeout(timer.current);setQuery('');setCommitted('');setWithReflection(false);if(results.current)results.current.scrollTop=0};
 const resetSearch=()=>{clear();input.current?.focus({preventScroll:true})};
 const rowFor=(id:string,search:boolean)=>Array.from((search?results.current:base.current)?.querySelectorAll<HTMLButtonElement>('.diary-row')??[]).find(el=>el.dataset.entryId===id);
 const searchButton=()=>base.current?.querySelector<HTMLButtonElement>('button[aria-label="칭찬 검색하기"]');
 // Opening search again always asks the server again: what is kept is only for coming back from a diary.
 function startSearch(){baseScroll.current=window.scrollY;focusNew.current=true;searchCache.pages.clear();clear();setResult(null);setSearchOpen(true)}
 function closeSearch(){latest.current='';searchCache.pages.clear();setSearchOpen(false);clear();setResult(null);requestAnimationFrame(()=>{window.scrollTo(0,baseScroll.current);searchButton()?.focus({preventScroll:true})})}
 useLayoutEffect(()=>{
  if(restored.current)return;restored.current=true;
  if(!initial)return;
  if(initial.searchOpen){
   window.scrollTo(0,initial.baseScroll);
   const r=rowFor(initial.entryId,true),list=results.current;
   if(r&&list){list.scrollTop=initial.scroll;r.focus({preventScroll:true});list.scrollTop+=r.getBoundingClientRect().top-initial.offset}
   else modal.current?.querySelector<HTMLButtonElement>('[aria-label="검색 닫기"]')?.focus({preventScroll:true});
  }else{
   const row=rowFor(initial.entryId,false);window.scrollTo(0,initial.scroll);
   if(row){row.focus({preventScroll:true});window.scrollTo(0,Math.max(0,window.scrollY+row.getBoundingClientRect().top-initial.offset))}else searchButton()?.focus({preventScroll:true});
  }
 },[initial]);
 useLayoutEffect(()=>{
  if(!searchOpen)return;
  const previous=document.body.style.overflow;document.body.style.overflow='hidden';
  if(base.current)base.current.inert=true;
  if(focusNew.current){focusNew.current=false;input.current?.focus({preventScroll:true})}
  return()=>{document.body.style.overflow=previous;if(base.current)base.current.inert=false};
 },[searchOpen]);
 useEffect(()=>{
  if(!searchOpen)return;
  const fit=()=>{const v=window.visualViewport;setViewport({height:v?.height??window.innerHeight,top:v?.offsetTop??0})};
  fit();window.addEventListener('resize',fit);window.visualViewport?.addEventListener('resize',fit);window.visualViewport?.addEventListener('scroll',fit);
  return()=>{window.removeEventListener('resize',fit);window.visualViewport?.removeEventListener('resize',fit);window.visualViewport?.removeEventListener('scroll',fit)};
 },[searchOpen]);
 function open(entry:DiaryEntry,search:boolean,reflectionCount:number){
  const row=rowFor(entry.id,search);
  onOpen(entry,{query:committed,withReflection,entryId:entry.id,scroll:search?(results.current?.scrollTop??0):window.scrollY,offset:row?.getBoundingClientRect().top??0,searchOpen:search,baseLimit,baseScroll:search?baseScroll.current:window.scrollY},reflectionCount);
 }
 const active=isActive(query,withReflection);
 // Until the newest letters are searched, older results are never shown as theirs.
 const shown=result&&result.key===committedKey&&keyOf(query,withReflection)===committedKey&&result.status!=='loading'?result:null;
 const failed=shown?.status==='failed'||shown?.status==='limited';
 const statusView=(title:string,description?:string,action?:ReactNode,alert=false)=><div role={alert?'alert':'status'}><EmptyState title={title} description={description} action={action}/></div>;
 const retry=(more:boolean)=><Button variant="secondary" onClick={()=>void load(more)}>{COPY.search.retry}</Button>;
 return <section className="archive-screen archive-f" aria-label="칭찬 기록">
  <div ref={base} className="archive-base">
   <AppBar title={heading} onBack={onBack} trailing={(total??scoped.length)>0?<IconButton icon="search" label="칭찬 검색하기" onClick={startSearch}/>:undefined}/>
   {status==='failed'&&!searchOpen?<EmptyState title={COPY.loading.failed} action={<Button variant="secondary" onClick={onRetry}>{COPY.loading.retry}</Button>}/>
   :!scoped.length&&status==='loading'?<div role="status"><EmptyState title={COPY.loading.busy}/></div>
   :!scoped.length?<EmptyState title="아직 남긴 칭찬이 없어요." description="오늘의 작은 칭찬부터 시작해 볼까요?" action={<Button onClick={onWrite}>칭찬일기 남기러 가기</Button>}/>:<>
    <div className="archive-groups">
     {groups.map(group=><section key={group.month} className="archive-month-group" aria-labelledby={'archive-'+group.month}>
      <ListSectionHeader id={'archive-'+group.month} label={formatMonth(group.month)}/>
      <div className="diary-list" data-variant="A">{group.entries.map((entry,i)=><DiaryRow key={entry.id} entry={entry} reflectionCount={reflectionCounts.get(entry.id)??0} divider={i<group.entries.length-1} onOpen={e=>open(e,false,reflectionCounts.get(e.id)??0)}/>)}</div>
     </section>)}
    </div>
    {Math.min(baseLimit,scoped.length)<(total??scoped.length)&&<div className="archive-more"><Button variant="secondary" onClick={()=>{setBaseLimit(v=>v+ARCHIVE_PAGE_SIZE);if(baseLimit+ARCHIVE_PAGE_SIZE>scoped.length)onMore?.()}}>더 보기</Button></div>}
   </>}
  </div>
  {searchOpen&&<div ref={modal} role="dialog" aria-modal="true" aria-label="칭찬 검색" className="archive-search-overlay" data-results={active} style={viewport?{height:viewport.height,top:viewport.top}:undefined}
   onKeyDown={e=>{
    if(e.key==='Escape'&&!e.nativeEvent.isComposing){e.preventDefault();closeSearch();return}
    if(e.key!=='Tab')return;
    const nodes=Array.from(modal.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),[tabindex="0"]')??[]).filter(el=>el.getClientRects().length);
    const first=nodes[0],last=nodes.at(-1);
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}
   }}>
   <header className="archive-search-header">
    <div className="archive-search-input-row">
     <SearchField variant="plain" value={query} placeholder="칭찬 검색하기" onChange={setQuery} onCommit={settle} onEnter={commit} onFocusInput={el=>{input.current=el}}/>
     <IconButton icon="close" label="검색 닫기" onClick={closeSearch}/>
    </div>
    <div className="archive-search-filters">
     <FilterToggle variant="text" label="마음이 담긴 칭찬" pressed={withReflection} onChange={v=>{commit(query);setWithReflection(v);if(results.current)results.current.scrollTop=0}}/>
    </div>
   </header>
   {!active?<div className="archive-search-dim" onClick={closeSearch} aria-hidden="true"/>
   :<div ref={results} className="archive-search-results" aria-busy={!shown||shown.status==='more'}>
    {tooLong(query)?statusView(COPY.search.tooLong,undefined,undefined,true)
    :!shown?statusView(COPY.search.busy)
    :failed?statusView(COPY.search.failed,shown.status==='limited'?COPY.search.limitHelp:COPY.search.failedHelp,retry(false),true)
    :!shown.items.length?statusView(COPY.search.empty,COPY.search.emptyHelp,<Button variant="secondary" onClick={resetSearch}>검색 조건 초기화</Button>):<>
     <p className="sr-only" role="status">{COPY.search.found}</p>
     <div className="archive-results"><TextAction onClick={resetSearch} density="toolbar">초기화</TextAction></div>
     <div className="diary-list" data-variant="A">{shown.items.map((item,i)=><DiaryRow key={item.entry.id} entry={item.entry} reflectionCount={item.reflectionCount} query={committed}
      reflectionMatch={item.match?.field==='reflection'?item.match.snippet:undefined} divider={i<shown.items.length-1} onOpen={e=>open(e,true,item.reflectionCount)}/>)}</div>
     {shown.nextCursor!==null&&<div className="archive-more">
      {shown.status==='more-failed'||shown.status==='more-limited'
       ?<><p className="small-caption" role="alert">{COPY.search.failed} {shown.status==='more-limited'?COPY.search.limitHelp:COPY.search.failedHelp}</p>{retry(true)}</>
       :<Button variant="secondary" disabled={shown.status==='more'} onClick={()=>void load(true)}>{shown.status==='more'?COPY.search.busy:'더 보기'}</Button>}
     </div>}
    </>}
   </div>}
  </div>}
 </section>;
}
