import { AlertCircle, ChevronDown, ChevronUp, CircleAlert, Globe2, Terminal, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { RunResult } from './api';

export type OutputTab='console'|'problems'|'network';
export function Output({result,running,tab,setTab,clear,jump}:{
  result:RunResult|null;running:boolean;tab:OutputTab;setTab:(tab:OutputTab)=>void;clear:()=>void;jump:(line:number,column?:number)=>void;
}) {
  const [expanded,setExpanded]=useState(true);
  const error=result?.error;
  const problems=(result?.warnings.length??0)+(error?1:0);
  const entries=result?.network??[];
  const stamp=new Date().toLocaleTimeString('en-GB',{hour12:false});
  return <section className={'output pane '+(expanded?'':'collapsed')} aria-label="Output panel">
    <div className="output-header">
      <div className="output-tabs" role="tablist" aria-label="Output views">
        <button role="tab" aria-selected={tab==='console'} className={tab==='console'?'active':''} onClick={()=>{setTab('console');setExpanded(true);}}><Terminal size={15}/>Console</button>
        <button role="tab" aria-selected={tab==='problems'} className={tab==='problems'?'active':''} onClick={()=>{setTab('problems');setExpanded(true);}}><CircleAlert size={15}/>Problems{problems>0&&<span className="counter">{problems}</span>}</button>
        <button role="tab" aria-selected={tab==='network'} className={tab==='network'?'active':''} onClick={()=>{setTab('network');setExpanded(true);}}><Globe2 size={15}/>Network{entries.length>0&&<span className="counter">{entries.length}</span>}</button>
      </div>
      <div className="flex-row">
        <button title="Clear output" aria-label="Clear output" className="icon-btn" onClick={clear}><Trash2 size={15}/></button>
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
        {!entries.length&&<div className="empty-output">No HTTP requests in this run</div>}
        {entries.map((event,i)=><details key={i}>
          <summary><b className={event.status&&event.status<400?'status-ok':'status-error'}>{event.status??'Failed'}</b><strong>{event.method}</strong><span>{event.url}</span><small>{event.time} ms</small></summary>
          {event.error&&<p>{event.error}</p>}
          <div className="network-detail"><strong>Request headers</strong><pre>{JSON.stringify(event.requestHeaders,null,2)}</pre></div>
          <div className="network-detail"><strong>Response headers</strong><pre>{JSON.stringify(event.headers,null,2)}</pre></div>
          <div className="network-detail"><strong>Response body</strong><pre>{event.body||'—'}</pre></div>
        </details>)}
      </div>}
    </div>}
  </section>;
}
