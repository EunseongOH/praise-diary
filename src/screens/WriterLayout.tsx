import {useLayoutEffect, useRef} from 'react';
import {DatePicker, windowText} from '../components/Calendar';
import {Stack, TextAction, RemovableField, TextInput, Textarea, IconButton, Collapsible, Button} from '../components/ui';
import type {Prompt} from '../data/prompts';
import {formatDay, isWritable, relativeDay, type EntryWindow} from '../lib/date';
import {COPY} from '../content/copy';
type Props={saving:boolean;saveError?:string|null;editing:boolean;date:string;today:string;window:EntryWindow;dateOpen:boolean;onDateOpen:(v:boolean)=>void;onDate:(v:string)=>void;
 title:string;titleOpen:boolean;onTitle:(v:string)=>void;onTitleOpen:(v:boolean)=>void;body:string;onBody:(v:string)=>void;
 prompts:Prompt[];promptOpen:boolean;onPromptOpen:(v:boolean)=>void;selectedText:string|undefined;onSelect:(v:Prompt)=>void;onClearPrompt:()=>void;onRefreshPrompts:()=>void;onSave:()=>void;
};
export function WriterLayout(p:Props){
 // While the server confirms a save, nothing can be changed. React 18 has no inert attribute, so it is set here.
 const section=useRef<HTMLElement>(null);
 useLayoutEffect(()=>{if(section.current)section.current.inert=p.saving},[p.saving]);
 const dateControl=<DatePicker date={p.date} today={p.today} window={p.window} open={p.dateOpen} onOpenChange={p.onDateOpen} onChange={p.onDate}/>;
 // An edited diary keeps its own date, so the window is only for new diaries.
 const dateBlocked=!p.editing&&!isWritable(p.date,p.window);
 const titleAction=!p.titleOpen&&<TextAction density="toolbar" icon="plus" onClick={()=>p.onTitleOpen(true)}>제목 추가</TextAction>;
 const showTop=!p.editing;
 return <section ref={section} className="writer-layout" data-variant="A" aria-busy={p.saving}>
  <Stack>
    {(showTop||titleAction||p.editing)&&<div className="writer-meta-row">
      {showTop&&dateControl}
      {p.editing&&<time className="writer-date-static" dateTime={p.date}>{formatDay(p.date)}</time>}
      {titleAction}
    </div>}
    {dateBlocked&&<p role="alert" className="reflection-error">{windowText(p.window)}</p>}
    {p.titleOpen&&<RemovableField label="제목 제거" onRemove={()=>{p.onTitle('');p.onTitleOpen(false)}}><TextInput aria-label="제목 (선택)" value={p.title} onChange={e=>p.onTitle(e.target.value)} placeholder="제목 (선택)"/></RemovableField>}
    {p.selectedText&&<div className="writer-selected-prompt"><span className="small-caption">{p.selectedText}</span><IconButton icon="close" label="선택한 질문 제거" onClick={p.onClearPrompt}/></div>}
    <Textarea aria-label="나에게 남길 칭찬" placeholder={p.date<p.today?COPY.write.bodyHintPast:COPY.write.bodyHint} value={p.body} onChange={e=>p.onBody(e.target.value)}/>
    {!p.editing&&<Collapsible label="어떤 칭찬을 남길지 고민되나요?" open={p.promptOpen} onOpenChange={p.onPromptOpen}>
      <Stack gap="controls">{p.prompts.map(x=><Button className="ui-prompt-option" key={x.category} variant="secondary" size="compact" onClick={()=>{p.onSelect(x);p.onPromptOpen(false)}}>{x[relativeDay(p.date,p.today)]}</Button>)}<div className="ui-trailing-action"><TextAction icon="refresh" onClick={p.onRefreshPrompts}>다른 질문 보기</TextAction></div></Stack>
    </Collapsible>}
    <div className="writer-save-feedback">
      {p.saveError && <p className="writer-save-error" role="alert">{p.saveError}</p>}
      {p.saving && <p className="writer-save-status" role="status">칭찬을 저장하고 있어요.</p>}
      <Button className="ui-button--full" onClick={p.onSave} disabled={!p.body.trim()||p.saving||dateBlocked}>{p.saving?'저장하고 있어요…':p.editing?COPY.write.edit:COPY.write.save}</Button>
    </div>
  </Stack>
 </section>;
}
