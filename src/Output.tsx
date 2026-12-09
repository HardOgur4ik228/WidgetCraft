import { AlertCircle, ChevronDown, ChevronUp, CircleAlert, Globe2, RotateCw, Terminal, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { NetworkEvent, RunResult } from './api';
import type {Translate} from './i18n';

export type OutputTab='console'|'problems'|'network';
export function Output({result,running,tab,setTab,clear,jump,retry,runKey,t}:{
  result:RunResult|null;running:boolean;tab:OutputTab;setTab:(tab:OutputTab)=>void;clear:()=>void;jump:(line:number,column?:number)=>void;
  retry:()=>void;runKey:string;t:Translate;
}) {
  const [expanded,setExpanded]=useState(true);
  const error=result?.error;
  const problems=(result?.warnings.length??0)+(error?1:0);
  const [history,setHistory]=useState<{id:number;time:number;key:string;entries:NetworkEvent[]}[]>([]);
  const [selected,setSelected]=useState(0);
  const last=useRef<NetworkEvent[]|undefined>(undefined);
  const current=result?.network;
  useEffect(()=>{
    if(!current?.length||current===last.current)return;
    last.current=current;
    setHistory(old=>[{id:(old[0]?.id??0)+1,time:Date.now(),key:runKey,entries:current},...old].slice(0,20));
    setSelected(0);
  },[current,runKey]);
  const runs=history.filter(run=>run.key===runKey);
  const entries=(selected?runs.find(run=>run.id===selected)?.entries:current)??[];
  const stamp=new Date().toLocaleTimeString('en-GB',{hour12:false});
  return <section className={'output pane '+(expanded?'':'collapsed')} aria-label="Output panel">
    <div className="output-header">
      <div className="output-tabs" role="tablist" aria-label="Output views">
        <button role="tab" aria-selected={tab==='console'} className={tab==='console'?'active':''} onClick={()=>{setTab('console');setExpanded(true);}}><Terminal size={15}/>{t('console')}</button>
        <button role="tab" aria-selected={tab==='problems'} className={tab==='problems'?'active':''} onClick={()=>{setTab('problems');setExpanded(true);}}><CircleAlert size={15}/>{t('problems')}{problems>0&&<span className="counter">{problems}</span>}</button>
        <button role="tab" aria-selected={tab==='network'} className={tab==='network'?'active':''} onClick={()=>{setTab('network');setExpanded(true);}}><Globe2 size={15}/>{t('network')}{entries.length>0&&<span className="counter">{entries.length}</span>}</button>
      </div>
      <div className="flex-row">
        <button title="Clear output" aria-label="Clear output" className="icon-btn" onClick={()=>{clear();setHistory(old=>old.filter(run=>run.key!==runKey));setSelected(0);}}><Trash2 size={15}/></button>
        <button title={expanded?'Collapse output':'Expand output'} aria-label={expanded?'Collapse output':'Expand output'} className="icon-btn" onClick={()=>setExpanded(!expanded)}>{expanded?<ChevronDown size={16}/>:<ChevronUp size={16}/>}</button>
      </div>
    </div>
    {expanded&&<div className="output-body" role="tabpanel">
      {tab==='console'&&<div className="terminal" role="log">
        <div className="log-row"><time>{stamp}</time><span className="log-level info">Studio</span><span>{running?'Running in the Scriptable sandbox…':result? error?'Run failed. See Problems for details.':'Finished in '+result.duration+' ms'+(result.widget?' · Widget rendered':' · No widget set'):'Ready to run'}</span></div>
        {result?.logs.map((entry,i)=><div className="log-row" key={i}><time>{stamp}</time><span className={'log-level '+entry.level}>{entry.level}</span><span>{entry.text}</span></div>)}
      </div>}
      {tab==='problems'&&<div className="problem-list">
        {error&&<button className="problem error" disabled={!error.line} onClick={()=>error.line&&jump(error.line,error.column)}>
          <AlertCircle size={15}/><span>{error.message}</span>{error.line&&<strong>Line {error.line}{error.column?':'+error.column:''}</strong>}
        </button>}
        {result?.warnings.map(warning=><div className="problem warning" key={warning}><CircleAlert size={15}/><span>{warning}</span></div>)}
        {!problems&&<div className="empty-output">No problems reported</div>}
      </div>}
      {tab==='network'&&<div className="network-list">
        <div className="network-tools">
          {runs.length>0&&<select aria-label="Request history" value={runs.some(run=>run.id===selected)?selected:0} onChange={event=>setSelected(Number(event.target.value))}>
            <option value="0">Current run</option>
            {runs.map(run=><option key={run.id} value={run.id}>{new Date(run.time).toLocaleTimeString()} · {run.entries.length} request(s)</option>)}
          </select>}
          <button className="button secondary" disabled={running||!runKey} title="Rerun the active script and all its requests" onClick={retry}><RotateCw size={14}/>Run again</button>
        </div>
        {!entries.length&&<div className="empty-output">No HTTP requests in this run</div>}
        {entries.map((event,i)=><details key={i}>
          <summary><b className={event.status&&event.status<400?'status-ok':'status-error'}>{event.status??'Failed'}</b><strong>{event.method}</strong>{event.mock&&<small>Mock</small>}<span>{event.url}</span><small>{event.time} ms</small></summary>
          {event.error&&<p>{event.error}</p>}
          <div className="network-detail"><strong>Request headers</strong><pre>{JSON.stringify(event.requestHeaders,null,2)}</pre></div>
          <div className="network-detail"><strong>Response headers</strong><pre>{JSON.stringify(event.headers,null,2)}</pre></div>
          <div className="network-detail"><strong>Response body</strong><pre>{event.body||'—'}</pre></div>
        </details>)}
      </div>}
    </div>}
  </section>;
}
