// Pure archive selection: no mutation of the original diary or reflection data.
// Matching is the server's own (POST /archive/search), so the demo and the real app find the same diaries.
import {matchEntry,newestFirst,normalizeText,searchKey as keyOf} from '../../backend/drafts/archive-search.mjs';
export {MAX_QUERY} from '../../backend/drafts/archive-search.mjs';
export const ARCHIVE_PAGE_SIZE=30;
export const normalizeSearch=normalizeText;
export const searchKey=keyOf;
export function selectArchive(entries,{day,scopeMonth,year='all',month='all',query='',withReflection=false,counts=new Map()}={}){
 const q=searchKey(query);
 return entries.filter(e=>(!day||e.entryDate===day)&&(!scopeMonth||e.entryDate.startsWith(scopeMonth+'-'))&&
  (year==='all'||e.entryDate.startsWith(year+'-'))&&(month==='all'||e.entryDate.startsWith(month+'-'))&&
  (!withReflection||(counts.get(e.id)??0)>0)&&(!q||searchKey(e.title).includes(q)||searchKey(e.body).includes(q)))
  .sort(newestFirst);
}
/** The device-only demo's search: the server's rules on the diaries and reflections in memory. */
export function searchEntries(entries,reflections,{query='',withReflection=false,scopeMonth}={}){
 const q=searchKey(query),notes=new Map();
 for(const note of reflections){if(!notes.has(note.entryId))notes.set(note.entryId,[]);notes.get(note.entryId).push(note)}
 return selectArchive(entries,{scopeMonth}).flatMap(entry=>{
  const mine=notes.get(entry.id)??[],match=withReflection&&!mine.length?undefined:matchEntry(entry,mine,q);
  return match===undefined?[]:[{entry,reflectionCount:mine.length,match}];
 });
}
export function groupArchive(entries){
 const groups=new Map();
 for(const entry of entries){const month=entry.entryDate.slice(0,7);if(!groups.has(month))groups.set(month,[]);groups.get(month).push(entry)}
 return [...groups].map(([month,entries])=>({month,entries}));
}
export function archivePeriods(entries){
 const months=[...new Set(entries.map(e=>e.entryDate.slice(0,7)))].sort().reverse();
 return {months,years:[...new Set(months.map(m=>m.slice(0,4)))]};
}
export function searchPreview(value,query,max=120){
 const text=normalizeSearch(value), q=searchKey(query), lower=text.toLowerCase(), index=lower.indexOf(q);
 // A letter whose lower case is longer would move every position after it: show the start instead.
 if(!q||index<0||index<32||lower.length!==text.length)return text;
 const start=Math.max(0,index-24),end=Math.max(start+max,index+q.length+24);
 return '…'+text.slice(start,end)+(end<text.length?'…':'');
}
