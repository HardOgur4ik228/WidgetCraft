import {useEffect,useMemo,useRef,useState,type PointerEvent, type KeyboardEvent} from 'react';
import {Search, ChevronRight} from 'lucide-react';
import type {Translate} from './i18n';

export interface Command {id:string;label:string;keys?:string;invoke:()=>void;disabled?:boolean}
export function Commands({entries,t,close}:{entries:Command[];t:Translate;close:()=>void}) {
  const [query,setQuery]=useState('');
  const [chosen,setChosen]=useState(0);
  const items=entries.filter(item=>!item.disabled && query.trim().toLowerCase().split(/\s+/).every(word=>item.label.toLowerCase().includes(word)));
  const current=Math.min(chosen,Math.max(0,items.length-1));
  const selected=useRef<HTMLButtonElement>(null);
  useEffect(()=>{selected.current?.scrollIntoView({block:'nearest'});},[current]);
  function invoke(item?:Command){if(item){close();item.invoke();}}
  return <div onKeyDown={event=>{
    if(event.key==='ArrowDown'){event.preventDefault();setChosen(Math.min(current+1,items.length-1));}
    if(event.key==='ArrowUp'){event.preventDefault();setChosen(Math.max(0,current-1));}
    if(event.key==='Enter'&&event.target instanceof HTMLInputElement){event.preventDefault();invoke(items[current]);}
  }}>
    <label className="search-field"><Search size={16}/><input autoFocus aria-label={t('enterCommand')} placeholder={t('enterCommand')} value={query} onChange={event=>{setQuery(event.target.value);setChosen(0);}}/></label>
    <div className="command-list">{items.map((item,index)=><button key={item.id} ref={index===current?selected:undefined} className={index===current?'chosen':''}
      onMouseEnter={()=>setChosen(index)} onClick={()=>invoke(item)}>{item.label}{item.keys&&<kbd>{item.keys}</kbd>}</button>)}
      {!items.length&&<p>{t('noResults')}</p>}
    </div>
  </div>;
}

export function ProjectSearch({files,t,select}:{files:{id:string;name:string;source:string}[];t:Translate;select:(id:string,line:number,column:number)=>void}) {
  const [term,setTerm]=useState('');
  const hits=useMemo(()=>{
    const query=term.trim().toLocaleLowerCase();
    if(!query) return [];
    const result:{id:string;name:string;line:number;column:number;sample:string}[]=[];
    for(const file of files) {
      const lines=file.source.split(/\r?\n/);
      for(let index=0;index<lines.length;index++){
        const line=lines[index];
        const at=line.toLocaleLowerCase().indexOf(query);
        if(at>=0) result.push({id:file.id,name:file.name,line:index+1,column:at+1,sample:line.slice(Math.max(0,at-20),at+100).trim()});
        if(result.length>=150)return result;
      }
    }
    return result;
  },[files,term]);
  return <><label className="search-field"><Search size={16}/><input autoFocus aria-label={t('enterSearch')} placeholder={t('enterSearch')} maxLength={200} value={term} onChange={event=>setTerm(event.target.value)}/></label>
    <div className="command-list search-results">{hits.map(hit=><button key={hit.id+':'+hit.line} onClick={()=>select(hit.id,hit.line,hit.column)}>
      <span><strong>{hit.name}:{hit.line}</strong><code>{hit.sample}</code></span><ChevronRight size={16}/>
    </button>)}{term.trim()&&!hits.length&&<p>{t('noResults')}</p>}</div></>;
}

export function PanelGrip({label,value,min,max,direction,onResize}:{label:string;value:number;min:number;max:number;direction:1|-1;onResize:(value:number)=>void}) {
  const start=useRef<{x:number;width:number}|null>(null);
  const resize=(width:number)=>onResize(Math.round(Math.min(max,Math.max(min,width))));
  function down(event:PointerEvent<HTMLButtonElement>) {
    if(event.button!==0)return;
    start.current={x:event.clientX,width:value};
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event:PointerEvent<HTMLButtonElement>) {
    if(start.current) resize(start.current.width+(event.clientX-start.current.x)*direction);
  }
  function keys(event:KeyboardEvent<HTMLButtonElement>) {
    if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
      event.preventDefault();
      resize(value+(event.key==='ArrowLeft'?-16:16)*direction);
    }
  }
  return <button type="button" className={'panel-grip '+(direction===1?'grip-projects':'grip-preview')} role="separator" aria-label={label}
    aria-valuenow={value} aria-valuemin={min} aria-valuemax={max} aria-orientation="vertical"
    onPointerDown={down} onPointerMove={move} onLostPointerCapture={()=>{start.current=null;}} onKeyDown={keys}/>;
}
