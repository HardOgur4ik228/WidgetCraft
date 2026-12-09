import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowDownToLine, Braces, Check, ChevronDown, ChevronRight, CodeXml, Copy, FileCode2, Folder, History,
  KeyRound, Layers3, Menu, Moon, MoreHorizontal, Pencil, Play, Plus, Smartphone, Square, Sun, Trash2, Upload, X } from 'lucide-react';
import { api, exportScript, message, type Adapter, type Diagnostic, type Family, type Project, type RunResult, type ScriptFile, type Template, type Transfer } from './api';
import { sourceLimit, validateSource } from '../shared/syntax.mjs';
import { CodeEditor, type MonacoAPI, type MountedEditor } from './editor';
import { Preview } from './Preview';
import { Output, type OutputTab } from './Output';

type Settings = {appearanceVersion:1;family:Family;theme:'light'|'dark';previewDark:boolean;auto:boolean;demo:boolean;metrics:boolean;parameters:Record<string,string>};
const defaults:Settings={appearanceVersion:1,family:'medium',theme:'dark',previewDark:true,auto:true,demo:false,metrics:false,parameters:{}};
const read = <T,>(key:string,fallback:T):T => {
  try {return JSON.parse(localStorage.getItem('studio-'+key)??'null')??fallback;} catch {return fallback;}
};
const write=(key:string,value:unknown)=>{try {localStorage.setItem('studio-'+key,JSON.stringify(value));} catch { /* Browser storage is optional. */ }};
const patchPath=(project:string,file:string)=>'/projects/'+project+'/files/'+file;
type DialogName='new'|'templates'|'rename-project'|'rename-file'|'new-file'|'delete-project'|'delete-file'|'settings'|'history'|'transfer';
type Draft={project:string;source:string};

function Modal({title,children,close}:{title:string;children:ReactNode;close:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const dialog=ref.current;dialog?.showModal();return ()=>dialog?.close();},[]);
  return <dialog ref={ref} className="dialog" aria-label={title} onCancel={event=>{event.preventDefault();close();}}
    onClick={event=>{if(event.target===event.currentTarget) close();}}>
    <div className="dialog-content">
      <header><h2>{title}</h2><button className="icon-btn" aria-label="Close dialog" onClick={close}><X size={19}/></button></header>
      {children}
    </div>
  </dialog>;
}
function CheckField({label,description,checked,change}:{label:string;description?:string;checked:boolean;change:(v:boolean)=>void}) {
  return <label className="check-field"><span><strong>{label}</strong>{description&&<small>{description}</small>}</span>
    <input type="checkbox" checked={checked} onChange={event=>change(event.target.checked)}/></label>;
}

export function App() {
  const [settings,setSettings]=useState<Settings>(()=>{
    const saved=read<Partial<Settings>>('settings',{});
    return {...defaults,...saved,...(saved.appearanceVersion===1?{}:{
      appearanceVersion:defaults.appearanceVersion,theme:defaults.theme,previewDark:defaults.previewDark
    })};
  });
  const [projects,setProjects]=useState<Project[]>([]);
  const [templates,setTemplates]=useState<Template[]>([]);
  const [initializing,setInitializing]=useState(true);
  const [selection,setSelection]=useState(()=>read('selection',{project:'',file:''}));
  const [expanded,setExpanded]=useState<Record<string,boolean>>({});
  const [mobileSidebar,setMobileSidebar]=useState(false);
  const [drafts,setDrafts]=useState<Record<string,Draft>>(()=>read('drafts',{}));
  const pending=useRef(new Map<string,Promise<void>>());
  const liveDrafts=useRef(drafts);
  const [result,setResult]=useState<RunResult|null>(null);
  const [syntaxError,setSyntaxError]=useState<Diagnostic|null>(null);
  const [activeRun,setActiveRun]=useState(false);
  const [position,setPosition]=useState({line:1,column:1});
  const [tab,setTab]=useState<OutputTab>('console');
  const [dialog,setDialog]=useState<DialogName|null>(null);
  const [opProject,setOpProject]=useState<Project|null>(null);
  const [opFile,setOpFile]=useState<ScriptFile|null>(null);
  const [field,setField]=useState('');
  const [busy,setBusy]=useState(false);
  const [toast,setToast]=useState('');
  const [keys,setKeys]=useState<string[]>([]);
  const [keyName,setKeyName]=useState('');
  const [keyValue,setKeyValue]=useState('');
  const [transfer,setTransfer]=useState<Transfer|null>(null);
  const [adapters,setAdapters]=useState<Adapter[]>([]);
  const [address,setAddress]=useState('');
  const [timeLeft,setTimeLeft]=useState(0);
  const [menu,setMenu]=useState('');
  const [previewWidget,setPreviewWidget]=useState<RunResult['widget']>(null);
  const editor=useRef<MountedEditor|null>(null);
  const monaco=useRef<MonacoAPI|null>(null);
  const running=useRef<AbortController|null>(null);
  const upload=useRef<HTMLInputElement>(null);
  const importIntoProject=useRef(false);
  const project=projects.find(item=>item.id===selection.project);
  const file=project?.files.find(item=>item.id===selection.file);
  const source=file?(drafts[file.id]?.source??file.source):'';
  const projectId=project?.id??'';
  const fileId=file?.id??'';
  const parameter=settings.parameters[projectId]??'';
  const notify=useCallback((value:string)=>setToast(value),[]);
  const updateSettings=<K extends keyof Settings>(key:K,value:Settings[K])=>setSettings(old=>({...old,[key]:value}));
  const choose=useCallback((p:Project,f?:ScriptFile)=>{
    const selected=(f??p.files[0]).id;
    setSelection(old=>old.project===p.id&&old.file===selected?old:{project:p.id,file:selected});
    setExpanded(old=>({...old,[p.id]:true}));
    setMenu('');
  },[]);
  const replace=(p:Project)=>setProjects(old=>old.some(item=>item.id===p.id)?old.map(item=>item.id===p.id?p:item):[p,...old]);
  function updateDrafts(value:Record<string,Draft>) {liveDrafts.current=value;setDrafts(value);write('drafts',value);}
  function edit(value:string) {
    if(!file || !project || value===(liveDrafts.current[file.id]?.source??file.source)) return;
    if(value.length>sourceLimit) {
      notify('The script exceeds 250,000 characters. The edit was undone.');
      const instance=editor.current;
      const model=instance?.getModel();
      queueMicrotask(()=>{
        if(instance?.getModel()===model && model && model.getValue().length>sourceLimit) {
          instance?.trigger('studio','undo',null);
        }
      });
      return;
    }
    updateDrafts({...liveDrafts.current,[file.id]:{project:project.id,source:value}});
  }
  const saveDraft=useCallback((id:string)=>{
    const earlier=pending.current.get(id)??Promise.resolve();
    const operation=earlier.catch(()=>{}).then(async()=>{
      const draft=liveDrafts.current[id];
      if(!draft) return;
      const p=await api<Project>(patchPath(draft.project,id),'PATCH',{source:draft.source});
      const saved=p.files.find(item=>item.id===id);
      setProjects(old=>old.map(item=>item.id===p.id?{...item,updated:p.updated,files:item.files.map(f=>f.id===id&&saved?saved:f)}:item));
      if(liveDrafts.current[id]===draft) {
        const next={...liveDrafts.current};delete next[id];updateDrafts(next);
      }
    });
    pending.current.set(id,operation);
    void operation.finally(()=>{if(pending.current.get(id)===operation)pending.current.delete(id);}).catch(()=>{});
    return operation;
  },[]);
  const manualSave=useCallback(async()=>{
    if(!fileId) return;
    try {await saveDraft(fileId);notify('Saved locally');} catch(error){notify(message(error));}
  },[fileId,saveDraft,notify]);

  useEffect(()=>{
    async function start() {
      try {
        const [loaded,catalog]=await Promise.all([api<Project[]>('/projects'),api<Template[]>('/templates')]);
        const saved=read('selection',{project:'',file:''});
        let p=loaded.find(item=>item.id===saved.project)??loaded[0];
        if(!p && !read('welcomed',false)) {p=await api<Project>('/projects','POST',{template:'hello'});loaded.push(p);}
        write('welcomed',true);
        setProjects(loaded);setTemplates(catalog);
        if(p) choose(p,p.files.find(item=>item.id===saved.file));
      } catch(error) {notify(message(error));}
      finally {setInitializing(false);}
    }
    void start();
  },[choose,notify]);
  useEffect(()=>{document.documentElement.dataset.theme=settings.theme;write('settings',settings);},[settings]);
  useEffect(()=>{write('selection',selection);setResult(null);setSyntaxError(null);setPreviewWidget(null);setTab('console');},[selection]);
  useEffect(()=>{
    if(!fileId) return;
    const timer=setTimeout(()=>setSyntaxError(validateSource(source)),160);
    return ()=>clearTimeout(timer);
  },[fileId,source]);
  useEffect(()=>{
    if(initializing||!Object.keys(drafts).length) return;
    const timer=setTimeout(()=>Object.keys(liveDrafts.current).forEach(id=>{
      if(projects.some(p=>p.files.some(f=>f.id===id))) void saveDraft(id).catch(error=>notify(message(error)));
    }),650);
    return ()=>clearTimeout(timer);
  },[drafts,initializing,projects,saveDraft,notify]);
  useEffect(()=>{
    const persist=()=>{
      for(const [id,draft] of Object.entries(liveDrafts.current)) if(draft.source.length<12000)
        void api(patchPath(draft.project,id),'PATCH',{source:draft.source},undefined,true).catch(()=>{});
    };
    window.addEventListener('pagehide',persist);
    return ()=>window.removeEventListener('pagehide',persist);
  },[]);
  const execute=useCallback(async()=>{
    if(!projectId||!fileId) return;
    running.current?.abort();
    const controller=new AbortController();
    running.current=controller;setActiveRun(true);
    try {
      const response=await api<RunResult>('/run','POST',{projectId,fileId,source,family:settings.family,
        parameter,dark:settings.previewDark,demo:settings.demo,allowMetrics:settings.metrics},controller.signal);
      if(controller.signal.aborted) return;
      const approximations=[
        ...(settings.family==='extraLarge'?['Extra Large uses an approximate iPad profile.']:[]),
        ...(settings.family.startsWith('accessory')?['Lock Screen tint, masking and clipping are approximate.']:[])
      ];
      response.warnings=[...new Set([...response.warnings,...approximations])];
      setResult(response);
      if(!response.error) setPreviewWidget(response.widget);
      else setTab('problems');
    } catch(error) {
      if(!controller.signal.aborted) {
        setResult({widget:null,logs:[],warnings:[],network:[],error:{kind:'server',message:message(error)},duration:0});
        setTab('problems');
      }
    } finally {
      if(running.current===controller) {setActiveRun(false);running.current=null;}
    }
  },[projectId,fileId,parameter,source,settings.family,settings.previewDark,settings.demo,settings.metrics]);
  useEffect(()=>{
    running.current?.abort();running.current=null;setActiveRun(false);
    if(!settings.auto||!fileId) return;
    const timer=setTimeout(()=>void execute(),430);
    return ()=>clearTimeout(timer);
  },[execute,settings.auto,fileId]);
  useEffect(()=>{
    const model=editor.current?.getModel();
    const diagnostic=syntaxError??result?.error;
    if(!model || !monaco.current) return;
    const line=diagnostic?.line?Math.min(model.getLineCount(),diagnostic.line):0;
    monaco.current.editor.setModelMarkers(model,'scriptable-runtime',line&&diagnostic?[{
      startLineNumber:line,endLineNumber:line,startColumn:Math.min(diagnostic.column??1,model.getLineMaxColumn(line)),
      endColumn:model.getLineMaxColumn(line),message:diagnostic.message,severity:monaco.current.MarkerSeverity.Error,
    }]:[]);
  },[syntaxError,result,fileId]);
  useEffect(()=>{
    function onKey(event:KeyboardEvent) {
      if(!(event.ctrlKey||event.metaKey)) return;
      if(event.key==='Enter'&&!dialog) {event.preventDefault();void execute();}
      if(event.key.toLowerCase()==='s'&&!dialog) {event.preventDefault();void manualSave();}
    }
    window.addEventListener('keydown',onKey,true);
    return ()=>window.removeEventListener('keydown',onKey,true);
  },[dialog,execute,manualSave]);
  useEffect(()=>{
    if(!toast) return;
    const timer=setTimeout(()=>setToast(''),4400);
    return ()=>clearTimeout(timer);
  },[toast]);
  useEffect(()=>{
    if(!menu) return;
    const handle=(event:PointerEvent)=>{if(!(event.target instanceof Element)||!event.target.closest('[data-menu]'))setMenu('');};
    const esc=(event:KeyboardEvent)=>{if(event.key==='Escape')setMenu('');};
    window.addEventListener('pointerdown',handle);window.addEventListener('keydown',esc);
    return ()=>{window.removeEventListener('pointerdown',handle);window.removeEventListener('keydown',esc);};
  },[menu]);
  useEffect(()=>{
    if(dialog!=='transfer'||!transfer) return;
    const tick=()=>setTimeLeft(Math.max(0,Math.ceil((transfer.expires-Date.now())/1000)));
    tick();const timer=setInterval(tick,1000);return ()=>clearInterval(timer);
  },[dialog,transfer]);

  async function perform(task:()=>Promise<void>,close=true) {
    setBusy(true);
    try{await task();if(close)setDialog(null);}catch(error){notify(message(error));}finally{setBusy(false);}
  }
  function show(type:DialogName,p=project,f=file) {
    setMenu('');setOpProject(p??null);setOpFile(f??null);setDialog(type);
    setField(type==='rename-project'?p?.name??'':type==='rename-file'?f?.name??'':type==='new-file'?'widget.js':'');
    if(type==='settings') {
      setKeys([]);setKeyName('');setKeyValue('');
      if(p) void api<string[]>('/projects/'+p.id+'/keys').then(setKeys).catch(error=>notify(message(error)));
    }
    if(type==='transfer') {
      setTransfer(null);setAddress('');setAdapters([]);
      void api<Adapter[]>('/adapters').then(list=>{setAdapters(list);setAddress(list[0]?.address??'');}).catch(error=>notify(message(error)));
    }
  }
  async function create(template?:string,name?:string,imported?:{name:string;source:string}) {
    const p=await api<Project>('/projects','POST',{template,name,file:imported});
    replace(p);choose(p);notify('Project created');
  }
  async function duplicate(p:Project) {
    setMenu('');
    await perform(async()=>{
      await Promise.all(p.files.map(f=>saveDraft(f.id)));
      const copy=await api<Project>('/projects/'+p.id+'/duplicate','POST');
      replace(copy);choose(copy);notify('Project duplicated');
    },false);
  }
  async function importScript(selected:File) {
    await perform(async()=>{
      if(!/\.js$/i.test(selected.name)||selected.size>1000000) throw new Error('Choose a JavaScript file under 1 MB');
      const imported={name:selected.name,source:await selected.text()};
      if(importIntoProject.current && project) {
        const p=await api<Project>('/projects/'+project.id+'/files','POST',imported);
        replace(p);choose(p,p.files.at(-1));notify('File imported');
      } else await create(undefined,selected.name.replace(/\.js$/i,''),imported);
    },false);
  }
  const openImport=(into=false)=>{importIntoProject.current=into;upload.current?.click();setMenu('');};
  function exportFile() {if(file){exportScript(source,file.name);notify('JavaScript file exported');}setMenu('');}
  function submit(event:FormEvent) {
    event.preventDefault();
    void perform(async()=>{
      if(dialog==='new') await create(undefined,field);
      if(dialog==='rename-project'&&opProject) replace(await api<Project>('/projects/'+opProject.id,'PATCH',{name:field}));
      if(dialog==='rename-file'&&opProject&&opFile) replace(await api<Project>(patchPath(opProject.id,opFile.id),'PATCH',{name:field}));
      if(dialog==='new-file'&&opProject) {
        const p=await api<Project>('/projects/'+opProject.id+'/files','POST',{name:field,source:''});
        replace(p);choose(p,p.files.at(-1));
      }
      if(dialog==='delete-project'&&opProject) {
        await api('/projects/'+opProject.id,'DELETE');
        const next={...liveDrafts.current};
        for(const f of opProject.files) delete next[f.id];
        updateDrafts(next);
        const remaining=projects.filter(item=>item.id!==opProject.id);setProjects(remaining);
        if(selection.project===opProject.id) {
          if(remaining[0]) choose(remaining[0]);else setSelection({project:'',file:''});
        }
      }
      if(dialog==='delete-file'&&opProject&&opFile) {
        const p=await api<Project>(patchPath(opProject.id,opFile.id),'DELETE');
        const next={...liveDrafts.current};delete next[opFile.id];updateDrafts(next);
        replace(p);if(selection.file===opFile.id)choose(p);
      }
    });
  }
  function jump(line:number,column=1) {
    editor.current?.revealLineInCenter(line);
    editor.current?.setPosition({lineNumber:line,column});
    editor.current?.focus();
  }
  const selectedTemplate=templates.find(item=>item.id===project?.template);
  const displayed=result?{...result,widget:previewWidget}:previewWidget?{widget:previewWidget,error:null,warnings:[],network:[],logs:[],duration:0}:null;
  const outputResult=syntaxError?{widget:result?.widget??null,logs:result?.logs??[],warnings:result?.warnings??[],
    network:result?.network??[],duration:result?.duration??0,error:syntaxError}:result;
  const dialogTitles:Record<DialogName,string>={new:'New project',templates:'Template library','rename-project':'Rename project',
    'rename-file':'Rename JavaScript file','new-file':'New JavaScript file','delete-project':'Delete project',
    'delete-file':'Delete JavaScript file',settings:'Run settings',history:'File history',transfer:'Send to iPhone'};
  return <div className="app-shell">
    <header className="topbar">
      <div className="brand-group">
        <button className="icon-btn mobile-menu" aria-label="Toggle projects" onClick={()=>setMobileSidebar(!mobileSidebar)}><Menu size={19}/></button>
        <div className="brand-mark" aria-hidden="true"><Braces size={20}/></div>
        <span className="brand-name">Scriptable Studio</span>
      </div>
      <div className="header-actions">
        <button className="icon-btn theme-button" title="Toggle studio theme" aria-label="Toggle studio theme" onClick={()=>updateSettings('theme',settings.theme==='light'?'dark':'light')}>{settings.theme==='light'?<Moon size={18}/>:<Sun size={18}/>}</button>
        <button className="button secondary send-button" aria-label="Send to iPhone" disabled={!file} onClick={()=>show('transfer')}><Smartphone size={17}/><span>Send to iPhone</span></button>
        <div className="run-group">
          <button className="run-button" disabled={!file} title={activeRun?'Stop script':'Run script (Ctrl+Enter)'} aria-keyshortcuts={activeRun?undefined:'Control+Enter'} onClick={()=>activeRun?running.current?.abort():void execute()}>
            {activeRun?<Square size={16}/>:<Play size={16}/>}<span>{activeRun?'Stop':'Run'}</span>
            {!activeRun&&<kbd className="run-shortcut" aria-hidden="true">Ctrl ↵</kbd>}
          </button>
          <button className="run-options" title="Run settings" aria-label="Run settings" onClick={()=>show('settings')}><ChevronDown size={16}/></button>
        </div>
      </div>
    </header>
    <main className="workspace">
      <aside className={'sidebar pane '+(mobileSidebar?'mobile-open':'')} aria-label="Projects">
        <div className="pane-heading sidebar-heading">
          <div className="section-title"><h2>Projects</h2></div>
          <button className="icon-btn accent-icon" title="New project" aria-label="New project" onClick={()=>show('new')}><Plus size={19}/></button>
        </div>
        <div className="project-list">
          {initializing&&<p className="sidebar-empty">Loading projects…</p>}
          {!initializing&&!projects.length&&<p className="sidebar-empty">Create a project or pick a template.</p>}
          {projects.map(p=><div key={p.id} className="project-item">
            <div className={'project-row '+(p.id===projectId?'current-project':'')}>
              <button onClick={()=>{if(p.id!==projectId)choose(p);else setExpanded(old=>({...old,[p.id]:!old[p.id]}));}} aria-expanded={Boolean(expanded[p.id])}>
                {expanded[p.id]?<ChevronDown size={13}/>:<ChevronRight size={13}/>}<Folder size={16}/><span>{p.name}</span>
              </button>
              <div className="menu-anchor" data-menu>
                <button className="icon-btn" aria-label={'Actions for '+p.name} onClick={()=>setMenu(menu===p.id?'':p.id)}><MoreHorizontal size={17}/></button>
                {menu===p.id&&<div className="popup left">
                  <button onClick={()=>show('new-file',p)}><Plus size={15}/>New file</button>
                  <button onClick={()=>{choose(p);openImport(true);}}><Upload size={15}/>Import into project</button>
                  <button onClick={()=>show('rename-project',p)}><Pencil size={15}/>Rename project</button>
                  <button onClick={()=>void duplicate(p)}><Copy size={15}/>Duplicate project</button>
                  <button className="danger" onClick={()=>show('delete-project',p)}><Trash2 size={15}/>Delete project</button>
                </div>}
              </div>
            </div>
            {expanded[p.id]&&p.files.map(f=><button key={f.id} className={'file-row '+(f.id===fileId?'selected-file':'')} onClick={()=>{choose(p,f);setMobileSidebar(false);}} title={f.name}>
              <FileCode2 size={15}/><span>{f.name}</span>{drafts[f.id]&&<i aria-label="Unsaved"/>}
            </button>)}
          </div>)}
        </div>
        <div className="sidebar-tools">
          <button onClick={()=>show('templates')}><Layers3 size={17}/><span>Template library</span><ChevronRight size={14} className="end"/></button>
          <button onClick={()=>openImport()}><Upload size={17}/><span>Import JavaScript</span></button>
        </div>
      </aside>

      <section className="source pane" aria-label="JavaScript editor">
        <div className="editor-heading">
          <div className="editor-tabs" role="tablist" aria-label="Project files">
            {project?.files.map(f=><button key={f.id} role="tab" aria-selected={fileId===f.id} className={fileId===f.id?'active':''} onClick={()=>choose(project,f)}>
              <FileCode2 size={15}/><span>{f.name}</span>{drafts[f.id]&&<i aria-label="Unsaved"/>}
            </button>)}
            {project&&<button className="tab-add icon-btn" aria-label="Add JavaScript file" onClick={()=>show('new-file')}><Plus size={16}/></button>}
          </div>
          <div className="flex-row editor-tools">
            <button className="icon-btn" disabled={!file} aria-label="File history" title="File history" onClick={()=>show('history')}><History size={17}/></button>
            <div className="menu-anchor" data-menu>
              <button className="icon-btn" disabled={!file} aria-label="File actions" title="File actions" onClick={()=>setMenu(menu==='file'?'':'file')}><MoreHorizontal size={18}/></button>
              {menu==='file'&&<div className="popup">
                <button onClick={exportFile}><ArrowDownToLine size={15}/>Export JavaScript</button>
                <button onClick={()=>openImport(true)}><Upload size={15}/>Import into project</button>
                <button onClick={()=>show('rename-file')}><Pencil size={15}/>Rename file</button>
                <button className="danger" disabled={project?.files.length===1} onClick={()=>show('delete-file')}><Trash2 size={15}/>Delete file</button>
              </div>}
            </div>
          </div>
        </div>
        {file?<><div className="breadcrumbs"><span>{project?.name}</span><ChevronRight size={12}/><FileCode2 size={13}/><span>{file.name}</span></div>
          <div className="monaco-wrap"><CodeEditor id={file.id} value={source} dark={settings.theme==='dark'} onChange={edit} onMount={(instance,m)=>{
            editor.current=instance;monaco.current=m;
            instance.onDidChangeCursorPosition(event=>setPosition({line:event.position.lineNumber,column:event.position.column}));
          }}/></div></>:<div className="editor-empty"><CodeXml size={38}/><h2>{initializing?'Opening workspace…':'Open a JavaScript file'}</h2>
          {!initializing&&<button className="button secondary" onClick={()=>show('templates')}><Layers3 size={16}/>Browse templates</button>}</div>}
      </section>

      <Preview family={settings.family} setFamily={value=>updateSettings('family',value)} dark={settings.previewDark}
        setDark={value=>updateSettings('previewDark',value)} result={displayed} running={activeRun} demo={settings.demo} name={file?.name??'widget.js'} notify={notify}/>
      <Output result={outputResult} running={activeRun} tab={tab} setTab={setTab} clear={()=>setResult(null)} jump={jump}/>
    </main>
    <footer className="statusbar">
      <div><span className={'status-light '+(file&&!drafts[file.id]&&!activeRun?'saved':'')}/><span>{activeRun?'Running':file&&drafts[file.id]?'Saving changes':file?'Saved locally':'Local workspace'}</span></div>
      <div className="status-right">
        {file&&<><span>Ln {position.line}, Col {position.column}</span><span>JavaScript</span><span className="encoding">UTF-8</span></>}
        <button className={'status-auto '+(settings.auto?'on':'')} onClick={()=>updateSettings('auto',!settings.auto)} aria-pressed={settings.auto}>Auto preview {settings.auto?'on':'off'}</button>
      </div>
    </footer>
    <input ref={upload} hidden type="file" accept=".js,text/javascript,application/javascript" onChange={event=>{
      const selected=event.target.files?.[0];if(selected)void importScript(selected);event.target.value='';
    }}/>

    {dialog&&<Modal key={dialog} title={dialogTitles[dialog]} close={()=>setDialog(null)}>
      {['new','rename-project','rename-file','new-file','delete-project','delete-file'].includes(dialog)&&<form onSubmit={submit}>
        {dialog.startsWith('delete')?<p>Delete <strong>{dialog==='delete-project'?opProject?.name:opFile?.name}</strong> and its saved history?</p>:
          <label className="field">{dialog.includes('file')?'File name':'Project name'}<input autoFocus required value={field} onChange={event=>setField(event.target.value)} maxLength={100} placeholder={dialog.includes('file')?'widget.js':'My Widget'}/></label>}
        <div className="dialog-actions"><button type="button" className="button secondary" onClick={()=>setDialog(null)}>Cancel</button>
          <button className={'button '+(dialog.startsWith('delete')?'danger-button':'primary')} disabled={busy}>{dialog.startsWith('delete')?'Delete':dialog.startsWith('new')?'Create':'Save'}</button></div>
      </form>}
      {dialog==='templates'&&<div className="template-list">
        {templates.map(item=><button key={item.id} disabled={busy} onClick={()=>void perform(()=>create(item.id))}>
          <FileCode2 size={16}/>
          <div><strong>{item.name}</strong><small>{item.description}</small></div><ChevronRight size={17}/>
        </button>)}
      </div>}
      {dialog==='settings'&&<div className="settings-content">
        {selectedTemplate&&<p className="setup-note">{selectedTemplate.setup}</p>}
        <CheckField label="Auto preview" description="Runs the script after you stop typing." checked={settings.auto} change={value=>updateSettings('auto',value)}/>
        <CheckField label="Demo Mode" description="Built-in templates use labeled example data." checked={settings.demo} change={value=>updateSettings('demo',value)}/>
        {(project?.template==='pc'||project?.template==='codex')&&<CheckField label="Local metrics" description={project.template==='pc'?'Share aggregate CPU and memory measurements with this template.':'Share aggregate token counts from up to seven days of local Codex sessions.'} checked={settings.metrics} change={value=>updateSettings('metrics',value)}/>}
        {project&&<><label className="field">Widget parameter<textarea rows={2} placeholder="Value exposed through args.widgetParameter" value={settings.parameters[projectId]??''}
          maxLength={4000} onChange={event=>updateSettings('parameters',{...settings.parameters,[projectId]:event.target.value})}/></label>
          <div className="settings-keys"><h3><KeyRound size={15}/> Project Keychain</h3>
            {keys.map(key=><div className="key-entry" key={key}><code>{key}</code><button className="icon-btn" title={'Remove '+key} aria-label={'Remove '+key} onClick={()=>void perform(async()=>setKeys(await api<string[]>('/projects/'+project.id+'/keys','PUT',{key,value:null})),false)}><Trash2 size={15}/></button></div>)}
            <form className="key-form" onSubmit={event=>{event.preventDefault();void perform(async()=>{
              setKeys(await api<string[]>('/projects/'+project.id+'/keys','PUT',{key:keyName,value:keyValue}));
              setKeyName('');setKeyValue('');notify('Keychain entry saved locally');
            },false);}}>
              <input aria-label="Keychain name" placeholder="KEY_NAME" value={keyName} onChange={event=>setKeyName(event.target.value)} required pattern="[A-Za-z0-9_.\-]+" maxLength={100}/>
              <input aria-label="Keychain value" type="password" placeholder="Secret value" value={keyValue} onChange={event=>setKeyValue(event.target.value)} required maxLength={4000}/>
              <button className="button secondary" disabled={busy}>Save key</button>
            </form>
            <small>Entries are virtual and stored locally in the project data file. Downloaded scripts carry only their JavaScript source.</small>
          </div></>}
      </div>}
      {dialog==='history'&&<div className="history-list">
        {!file?.history.length&&<p>Saved revisions appear here after you edit this file.</p>}
        {file?.history.map(revision=><details key={revision.id}><summary><History size={15}/>{new Date(revision.date).toLocaleString()}</summary>
          <pre>{revision.source}</pre><button className="button secondary" disabled={busy} onClick={()=>void perform(async()=>{
            if(!project||!file)return;
            updateDrafts({...liveDrafts.current,[file.id]:{project:project.id,source:revision.source}});
            await saveDraft(file.id);notify('Revision restored');
          })}>Restore this version</button></details>)}
      </div>}
      {dialog==='transfer'&&<div className="transfer-content">
        <p>Connect your iPhone to the same network and scan the QR code. Open the downloaded JavaScript in Scriptable.</p>
        {!transfer&&<><label className="field">Network adapter<select value={address} onChange={event=>setAddress(event.target.value)} disabled={!adapters.length}>
          {!adapters.length&&<option value="">No private network adapter found</option>}
          {adapters.map(adapter=><option key={adapter.address} value={adapter.address}>{adapter.name} · {adapter.address}</option>)}
        </select></label><div className="dialog-actions"><button className="button primary" disabled={!address||busy} onClick={()=>void perform(async()=>{
          await saveDraft(fileId);const link=await api<Transfer>('/transfer','POST',{projectId,fileId,address});setTimeLeft(300);setTransfer(link);
        },false)}><Smartphone size={16}/>Create download link</button></div></>}
        {transfer&&<><div className="qr-box"><img src={transfer.qr} alt="Scan to download the JavaScript file"/></div>
          <div className="transfer-status">{timeLeft?'Single download · expires in '+Math.floor(timeLeft/60)+':'+String(timeLeft%60).padStart(2,'0'):'Link expired'}</div>
          <div className="transfer-link"><code>{transfer.url}</code></div>
          <div className="dialog-actions">
            <button className="button secondary" disabled={!timeLeft} onClick={()=>void navigator.clipboard.writeText(transfer.url).then(()=>notify('Link copied')).catch(()=>notify('Select and copy the link above'))}><Copy size={15}/>Copy link</button>
            <button className="button secondary" onClick={()=>void perform(async()=>{await api('/transfer/'+transfer.token,'DELETE');setTransfer(null);},false)}>Revoke</button>
          </div></>}
      </div>}
    </Modal>}
    {toast&&<div className="toast" role="status"><Check size={16}/>{toast}<button className="icon-btn" aria-label="Dismiss notification" onClick={()=>setToast('')}><X size={15}/></button></div>}
  </div>;
}

