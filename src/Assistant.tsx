import {useEffect,useMemo,useRef,useState,type FormEvent} from 'react';
import {DiffEditor} from '@monaco-editor/react';
import {api,message} from './api';
import {validateSource} from '../shared/syntax.mjs';

type Provider='ollama'|'openrouter'|'compatible';
interface Preferences {provider:Provider;model:string;endpoint:string}
const base:Preferences={provider:'ollama',model:'',endpoint:'https://'};
function preferences():Preferences {
  try{return {...base,...JSON.parse(localStorage.getItem('widgetcraft-assistant')??'{}')};}
  catch{return base;}
}
export function Assistant({source,projectId,apply,dark}:{source?:string;projectId?:string;apply:(value:string)=>void;dark:boolean}) {
  const [prefs,setPrefs]=useState(preferences);
  const [key,setKey]=useState('');
  const [keys,setKeys]=useState<string[]>([]);
  const [prompt,setPrompt]=useState('');
  const [attach,setAttach]=useState(false);
  const [response,setResponse]=useState('');
  const [original,setOriginal]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [review,setReview]=useState(false);
  const controller=useRef<AbortController|null>(null);
  const scope=useMemo(()=>{
    if(prefs.provider!=='compatible')return prefs.provider;
    try{return 'compatible:'+new URL(prefs.endpoint).origin;}catch{return '';}
  },[prefs.provider,prefs.endpoint]);
  const hasKey=keys.includes(scope);
  const proposed=response.match(/```(?:javascript|js)\s*\n([\s\S]*?)```/i)?.[1];
  const diagnostic=proposed===undefined?null:validateSource(proposed);
  useEffect(()=>{
    void api<string[]>('/tools/assistant/keys').then(setKeys).catch(error=>setError(message(error)));
    return ()=>controller.current?.abort();
  },[]);
  useEffect(()=>{try{localStorage.setItem('widgetcraft-assistant',JSON.stringify(prefs));}catch{/* optional */}},[prefs]);
  async function setCredential(value:string|null) {
    setError('');
    try{
      setKeys(await api<string[]>('/tools/assistant/keys','PUT',{provider:prefs.provider,endpoint:prefs.endpoint,key:value}));
      setKey('');
    }catch(error){setError(message(error));}
  }
  async function submit(event:FormEvent) {
    event.preventDefault();
    if(busy)return;
    const run=new AbortController();controller.current=run;
    setBusy(true);setResponse('');setError('');setReview(false);setOriginal(source??'');
    try{
      const answer=await fetch('/api/tools/assistant/chat',{method:'POST',headers:{'Content-Type':'application/json'},signal:run.signal,body:JSON.stringify({
        ...prefs,prompt,projectId,source:attach?source:undefined
      })});
      if(!answer.ok) throw new Error((await answer.json()).message??'Assistant request failed');
      if(!answer.body)throw new Error('Empty response stream');
      const reader=answer.body.getReader();
      const decode=new TextDecoder();
      let pending='';
      for(;;) {
        const {value,done}=await reader.read();
        if(done)break;
        pending+=decode.decode(value,{stream:true});
        let end;
        while((end=pending.indexOf('\n'))!==-1) {
          const line=pending.slice(0,end);pending=pending.slice(end+1);
          if(!line)continue;
          const part=JSON.parse(line);
          if(part.error)throw new Error(part.error);
          if(typeof part.text==='string')setResponse(old=>old+part.text);
        }
      }
    }catch(error){if(!run.signal.aborted)setError(message(error));}
    finally{if(controller.current===run){setBusy(false);controller.current=null;}}
  }
  return <div className="assistant">
    <form onSubmit={submit}>
      <div className="assistant-provider">
        <label className="field">Provider<select aria-label="Provider" value={prefs.provider} onChange={event=>{setPrefs(old=>({...old,provider:event.target.value as Provider}));setKey('');}}>
          <option value="ollama">Ollama on this PC</option><option value="openrouter">OpenRouter</option><option value="compatible">OpenAI-compatible</option>
        </select></label>
        <label className="field">Model<input placeholder={prefs.provider==='ollama'?'Installed Ollama model':'Provider model identifier'} required maxLength={160} value={prefs.model}
          onChange={event=>setPrefs(old=>({...old,model:event.target.value}))}/></label>
      </div>
      {prefs.provider==='compatible'&&<label className="field">HTTPS API base URL<input type="url" required value={prefs.endpoint} onChange={event=>setPrefs(old=>({...old,endpoint:event.target.value}))}/></label>}
      {prefs.provider!=='ollama'&&<div className="assistant-key">
        <input aria-label="Provider API key" placeholder={hasKey?'Stored in local vault':'Provider API key'} type="password" autoComplete="off" maxLength={4000} value={key} onChange={event=>setKey(event.target.value)}/>
        <button type="button" className="button secondary" disabled={!key||busy} onClick={()=>void setCredential(key)}>Save key</button>
        {hasKey&&<button type="button" className="button secondary" disabled={busy} onClick={()=>void setCredential(null)}>Remove</button>}
      </div>}
      <label className="field">Prompt<textarea required rows={3} value={prompt} maxLength={12000} onChange={event=>setPrompt(event.target.value)}
        placeholder="Create a widget, explain this code, or review its Scriptable compatibility"/></label>
      {source!==undefined&&<label className="assistant-attach"><input type="checkbox" checked={attach} onChange={event=>setAttach(event.target.checked)}/>Include the active JavaScript file</label>}
      <p className="assistant-disclosure">{prefs.provider==='ollama'?'The prompt goes to Ollama on this PC.':'The prompt and any attached file are sent to the selected provider.'}</p>
      <div className="dialog-actions">{busy?<button type="button" className="button secondary" onClick={()=>controller.current?.abort()}>Stop</button>:
        <button className="button primary" disabled={!prompt.trim()||(prefs.provider!=='ollama'&&!hasKey)}>Send prompt</button>}</div>
    </form>
    {error&&<p role="alert" className="tool-error">{error}</p>}
    {(response||busy)&&<pre className="assistant-response" aria-label="Assistant response">{response||'Waiting for model…'}</pre>}
    {proposed&&source!==undefined&&!busy&&<div className="assistant-review">
      {review?<><div className="assistant-diff"><DiffEditor original={original} modified={proposed} language="javascript" theme={dark?'vs-dark':'vs'}
        options={{readOnly:true,renderSideBySide:true,minimap:{enabled:false},scrollBeyondLastLine:false,automaticLayout:true}}/></div>
        {diagnostic&&<p role="alert" className="tool-error">{diagnostic.message}</p>}
        {source!==original&&<p role="alert">This file changed after the request. Generate a new proposal before applying it.</p>}
        <button type="button" className="button primary" disabled={!!diagnostic||source!==original} onClick={()=>{apply(proposed);setReview(false);}}>Apply to active file</button></>:
        <button type="button" className="button secondary" onClick={()=>setReview(true)}>Review JavaScript diff</button>}
    </div>}
  </div>;
}
