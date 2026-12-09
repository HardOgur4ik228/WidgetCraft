import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowDownToLine, Bell, Braces, Check, ChevronDown, ChevronRight, CodeXml, Command as CommandIcon, Copy, FileCode2, Folder, History,
  KeyRound, Layers3, Menu, Moon, MoreHorizontal, PanelLeft, Pencil, Play, Plus, Settings2, Smartphone, Square, Sun, Trash2, Upload, X } from 'lucide-react';
import { api, download, exportScript, message, type Adapter, type Diagnostic, type Family, type Project, type RunResult, type ScriptFile, type Template, type Transfer } from './api';
import { sourceLimit, validateSource } from '../shared/syntax.mjs';
import { CodeEditor, type MonacoAPI, type MountedEditor } from './editor';
import { Preview } from './Preview';
import { Output, type OutputTab } from './Output';
import { Assistant } from './Assistant';
import { Compatibility } from './Compatibility';
import { TemplateLibrary } from './TemplateLibrary';
import { Commands, PanelGrip, ProjectSearch, type Command } from './WorkspaceTools';
import { desktop, type DesktopScript } from './desktop-bridge';
import { translate, type Language } from './i18n';
import { deviceProfile, widgetSizeFor, type DeviceId } from '../shared/placement.mjs';

type Settings = {appearanceVersion:1;family:Family;device:DeviceId;theme:'light'|'dark'|'oled';previewDark:boolean;auto:boolean;demo:boolean;metricsProjects:Record<string,boolean>;
  parameters:Record<string,string>;language:Language;accent:'blue'|'teal'|'amber';minimap:boolean;leftWidth:number;rightWidth:number;
  hideProjects:boolean;hidePreview:boolean;mock:{enabled:boolean;url:string;status:number;body:string}};
const defaultMock={enabled:false,url:'',status:200,body:'{}'};
const defaults:Settings={appearanceVersion:1,family:'medium',device:'iphone-15',theme:'dark',previewDark:true,auto:true,demo:false,metricsProjects:{},
  parameters:{},language:'en',accent:'blue',minimap:false,leftWidth:240,rightWidth:440,hideProjects:false,hidePreview:false,mock:defaultMock};
const read = <T,>(key:string,fallback:T):T => {
  try {return JSON.parse(localStorage.getItem('studio-'+key)??'null')??fallback;} catch {return fallback;}
};
const write=(key:string,value:unknown)=>{try {localStorage.setItem('studio-'+key,JSON.stringify(value));} catch { /* Browser storage is optional. */ }};
const patchPath=(project:string,file:string)=>'/projects/'+project+'/files/'+file;
type DialogName='new'|'templates'|'rename-project'|'rename-file'|'new-file'|'delete-project'|'delete-file'|'settings'|'history'|'transfer'|
  'commands'|'search'|'notifications'|'appearance'|'compatibility'|'assistant';
type Draft={project:string;source:string};

function Modal({title,children,close,wide=false,closeLabel='Close'}:{title:string;children:ReactNode;close:()=>void;wide?:boolean;closeLabel?:string}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const dialog=ref.current;dialog?.showModal();return ()=>dialog?.close();},[]);
  return <dialog ref={ref} className={'dialog '+(wide?'wide-dialog':'')} aria-label={title} onCancel={event=>{event.preventDefault();close();}}
    onClick={event=>{if(event.target===event.currentTarget) close();}}>
    <div className="dialog-content">
      <header><h2>{title}</h2><button className="icon-btn" aria-label={closeLabel} onClick={close}><X size={19}/></button></header>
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
    const restored={...defaults,...saved,...(saved.appearanceVersion===1?{}:{
      appearanceVersion:defaults.appearanceVersion,theme:defaults.theme,previewDark:defaults.previewDark
    })};
    restored.device=deviceProfile(restored.device).id;
    if(restored.family==='extraLarge'&&!widgetSizeFor(restored.family,restored.device))restored.device='ipad-pro-11';
    return restored;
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
  const [notifications,setNotifications]=useState<{id:number;time:number;text:string}[]>([]);
  const [openProjects,setOpenProjects]=useState<string[]>(()=>read('open-projects',[]));
  const [dragging,setDragging]=useState(false);
  const [renderContext,setRenderContext]=useState<{widgetKey:string;family:Family;device:DeviceId;dark:boolean;demo:boolean}>();
  const [pendingJump,setPendingJump]=useState<{id:string;line:number;column:number}|null>(null);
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
  const bundleInput=useRef<HTMLInputElement>(null);
  const importIntoProject=useRef(false);
  const project=projects.find(item=>item.id===selection.project);
  const file=project?.files.find(item=>item.id===selection.file);
  const source=file?(drafts[file.id]?.source??file.source):'';
  const projectId=project?.id??'';
  const fileId=file?.id??'';
  const parameter=settings.parameters[projectId]??'';
  const allowMetrics=settings.metricsProjects[projectId]===true;
  const t=translate(settings.language);
  const notify=useCallback((value:string)=>{
    setToast(value);
    const time=Date.now();
    setNotifications(old=>[{id:(old[0]?.id??0)+1,time,text:value},...old].slice(0,30));
  },[]);
  const updateSettings=<K extends keyof Settings>(key:K,value:Settings[K])=>setSettings(old=>({...old,[key]:value}));
  const choose=useCallback((p:Project,f?:ScriptFile)=>{
    const selected=(f??p.files[0]).id;
    setSelection(old=>old.project===p.id&&old.file===selected?old:{project:p.id,file:selected});
    setOpenProjects(old=>old.includes(p.id)?old:[...old,p.id]);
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
  useEffect(()=>{
    document.documentElement.dataset.theme=settings.theme;document.documentElement.dataset.accent=settings.accent;
    document.documentElement.lang=settings.language;write('settings',settings);
  },[settings]);
  useEffect(()=>{void desktop?.setTheme?.(settings.theme).catch(()=>{});},[settings.theme]);
  useEffect(()=>{write('open-projects',openProjects);},[openProjects]);
  useEffect(()=>{
    write('selection',selection);
    if(selection.file)write('project-files',{...read<Record<string,string>>('project-files',{}),[selection.project]:selection.file});
    setResult(null);setSyntaxError(null);setPreviewWidget(null);setRenderContext(undefined);setTab('console');
  },[selection]);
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
      const response=await api<RunResult>('/run','POST',{projectId,fileId,source,family:settings.family,device:settings.device,
        parameter,dark:settings.previewDark,demo:settings.demo,allowMetrics,mock:settings.mock},controller.signal);
      if(controller.signal.aborted) return;
      const approximations=[
        ...(settings.family==='extraLarge'?['Extra Large uses an approximate iPad profile.']:[]),
        ...(settings.family.startsWith('accessory')?['Lock Screen tint, masking and clipping are approximate.']:[])
      ];
      response.warnings=[...new Set([...response.warnings,...approximations])];
      setResult(response);
      if(!response.error) {
        setPreviewWidget(response.widget);
        setRenderContext({widgetKey:fileId,family:settings.family,device:settings.device,dark:settings.previewDark,demo:settings.demo});
      }
      else setTab('problems');
    } catch(error) {
      if(!controller.signal.aborted) {
        setResult({widget:null,logs:[],warnings:[],network:[],error:{kind:'server',message:message(error)},duration:0});
        setTab('problems');
      }
    } finally {
      if(running.current===controller) {setActiveRun(false);running.current=null;}
    }
  },[projectId,fileId,parameter,source,settings.family,settings.device,settings.previewDark,settings.demo,allowMetrics,settings.mock]);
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
      if((event.key.toLowerCase()==='p'&&event.shiftKey)||event.key.toLowerCase()==='k') {
        event.preventDefault();setDialog(current=>current==='commands'?null:'commands');return;
      }
      if(event.key.toLowerCase()==='f'&&event.shiftKey&&!dialog) {event.preventDefault();setDialog('search');return;}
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
  async function addImported(imported:DesktopScript,into:boolean) {
      if(into && project) {
        const p=await api<Project>('/projects/'+project.id+'/files','POST',imported);
        replace(p);choose(p,p.files.at(-1));notify('File imported');
      } else await create(undefined,imported.name.replace(/\.js$/i,''),imported);
  }
  async function importScript(selected:File,into=importIntoProject.current) {
    await perform(async()=>{
      if(!/\.js$/i.test(selected.name)||selected.size>1000000) throw new Error('Choose a JavaScript file under 1 MB');
      await addImported(desktop?await desktop.readDroppedScript(selected):{name:selected.name,source:await selected.text()},into);
    },false);
  }
  const openImport=(into=false)=>{
    importIntoProject.current=into;setMenu('');
    const bridge=desktop;
    if(bridge) void perform(async()=>{const script=await bridge.openScript();if(script)await addImported(script,into);},false);
    else upload.current?.click();
  };
  function exportFile() {
    setMenu('');
    if(!file)return;
    void perform(async()=>{
      if(desktop){
        if(!await desktop.saveScript({source,name:file.name}))return;
      } else exportScript(source,file.name);
      notify('JavaScript file exported');
    },false);
  }
  function exportProject() {
    if(!project)return;
    setMenu('');
    void perform(async()=>{
      await Promise.all(project.files.map(file=>saveDraft(file.id)));
      const bundle=await api<unknown>('/tools/project/export/'+project.id);
      const url=URL.createObjectURL(new Blob([JSON.stringify(bundle,null,2)],{type:'application/json'}));
      download(url,project.name+'.widgetcraft.json');
      setTimeout(()=>URL.revokeObjectURL(url),2000);
      notify('Project archive exported');
    },false);
  }
  async function importBundle(bundle:File) {
    await perform(async()=>{
      if(bundle.size>10*1024*1024)throw new Error('Project archives must be under 10 MB');
      const loaded=await api<Project>('/tools/project/import','POST',JSON.parse(await bundle.text()));
      replace(loaded);choose(loaded);notify('Project archive imported');
    },false);
  }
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
        setOpenProjects(old=>old.filter(id=>id!==opProject.id));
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
  useEffect(()=>{
    if(!pendingJump||pendingJump.id!==fileId)return;
    const handle=requestAnimationFrame(()=>{
      if(!editor.current?.getModel()?.uri.toString().endsWith('/'+fileId+'.js'))return;
      jump(pendingJump.line,pendingJump.column);setPendingJump(null);
    });
    return ()=>cancelAnimationFrame(handle);
  },[pendingJump,fileId]);
  function closeProject(id:string) {
    const remaining=openProjects.filter(item=>item!==id);
    setOpenProjects(remaining);
    if(id===projectId) {
      const next=projects.find(item=>item.id===remaining.at(-1));
      if(next)choose(next);
      else setSelection({project:'',file:''});
    }
  }
  function editorAction(id:string) {requestAnimationFrame(()=>{
    editor.current?.focus();void editor.current?.getAction(id)?.run();
  });}
  const commands:Command[]=[
    {id:'run',label:t('run'),keys:'Ctrl+Enter',invoke:()=>void execute(),disabled:!file},
    {id:'save',label:t('save'),keys:'Ctrl+S',invoke:()=>void manualSave(),disabled:!file},
    {id:'new',label:t('newProject'),invoke:()=>show('new')},
    {id:'templates',label:t('templates'),invoke:()=>show('templates')},
    {id:'search',label:t('search'),keys:'Ctrl+Shift+F',invoke:()=>show('search'),disabled:!project},
    {id:'format',label:t('format'),keys:'Shift+Alt+F',invoke:()=>editorAction('editor.action.formatDocument'),disabled:!file},
    {id:'find',label:t('find'),keys:'Ctrl+F',invoke:()=>editorAction('actions.find'),disabled:!file},
    {id:'replace',label:t('replace'),keys:'Ctrl+H',invoke:()=>editorAction('editor.action.startFindReplaceAction'),disabled:!file},
    {id:'export',label:t('exportScript'),invoke:exportFile,disabled:!file},
    {id:'exportProject',label:t('exportProject'),invoke:exportProject,disabled:!project},
    {id:'importProject',label:t('importProject'),invoke:()=>bundleInput.current?.click()},
    {id:'import',label:t('importScript'),invoke:()=>openImport()},
    {id:'settings',label:t('settings'),invoke:()=>show('appearance')},
    {id:'runSettings',label:t('runSettings'),invoke:()=>show('settings')},
    {id:'compat',label:t('compatibility'),invoke:()=>show('compatibility')},
    {id:'assistant',label:t('assistant'),invoke:()=>show('assistant')},
    {id:'notifications',label:t('notifications'),invoke:()=>show('notifications')},
    {id:'projects',label:t('toggleProjects'),invoke:()=>updateSettings('hideProjects',!settings.hideProjects)},
    {id:'preview',label:t('togglePreview'),invoke:()=>updateSettings('hidePreview',!settings.hidePreview)}
  ];
  const selectedTemplate=templates.find(item=>item.id===project?.template);
  const displayed=result?{...result,widget:previewWidget}:previewWidget?{widget:previewWidget,error:null,warnings:[],network:[],logs:[],duration:0}:null;
  const outputResult=syntaxError?{widget:result?.widget??null,logs:result?.logs??[],warnings:result?.warnings??[],
    network:result?.network??[],duration:result?.duration??0,error:syntaxError}:result;
  const dialogTitles:Record<DialogName,string>={new:t('newProject'),templates:t('templates'),'rename-project':'Rename project',
    'rename-file':'Rename JavaScript file','new-file':'New JavaScript file','delete-project':'Delete project',
    'delete-file':'Delete JavaScript file',settings:t('runSettings'),history:t('history'),transfer:t('send'),
    commands:t('commands'),search:t('search'),notifications:t('notifications'),appearance:t('settings'),compatibility:t('compatibility'),assistant:t('assistant')};
  return <div className={'app-shell'+(desktop?' desktop-shell':'')} onDragOver={event=>{
    if(event.dataTransfer.types.includes('Files')){event.preventDefault();event.dataTransfer.dropEffect='copy';setDragging(true);}
  }} onDragLeave={event=>{if(!event.relatedTarget||!event.currentTarget.contains(event.relatedTarget as Node))setDragging(false);}}
    onDrop={event=>{
      if(!event.dataTransfer.files.length)return;
      event.preventDefault();setDragging(false);
      const dropped=Array.from(event.dataTransfer.files).slice(0,16);
      void (async()=>{for(const entry of dropped){if(entry.name.endsWith('.widgetcraft.json'))await importBundle(entry);else await importScript(entry,false);}})();
    }}>
    <header className="topbar">
      <div className="brand-group">
        <button className="icon-btn mobile-menu" aria-label="Toggle projects" onClick={()=>setMobileSidebar(!mobileSidebar)}><Menu size={19}/></button>
        <div className="brand-mark" aria-hidden="true"><Braces size={20}/></div>
        <span className="brand-name">WidgetCraft</span>
        <button className="icon-btn desktop-project-toggle" title={t('toggleProjects')} aria-label={t('toggleProjects')} onClick={()=>updateSettings('hideProjects',!settings.hideProjects)}><PanelLeft size={16}/></button>
      </div>
      <div className="header-actions">
        <button className="button secondary command-trigger" title={t('commands')} aria-label={t('commands')} onClick={()=>show('commands')}><CommandIcon size={16}/><span>{t('commands')}</span><kbd>Ctrl K</kbd></button>
        <button className="icon-btn notices-button" aria-label={t('notifications')} title={t('notifications')} onClick={()=>show('notifications')}><Bell size={16}/></button>
        <button className="icon-btn" aria-label={t('settings')} title={t('settings')} onClick={()=>show('appearance')}><Settings2 size={16}/></button>
        <button className="icon-btn theme-button" title="Toggle studio theme" aria-label="Toggle studio theme" onClick={()=>updateSettings('theme',settings.theme==='light'?'dark':'light')}>{settings.theme==='light'?<Moon size={18}/>:<Sun size={18}/>}</button>
        <button className="button secondary send-button" aria-label={t('send')} disabled={!file} onClick={()=>show('transfer')}><Smartphone size={17}/><span>{t('send')}</span></button>
        <div className="run-group">
          <button className="run-button" disabled={!file} title={activeRun?'Stop script':'Run script (Ctrl+Enter)'} aria-keyshortcuts={activeRun?undefined:'Control+Enter'} onClick={()=>activeRun?running.current?.abort():void execute()}>
            {activeRun?<Square size={16}/>:<Play size={16}/>}<span>{activeRun?t('stop'):t('run')}</span>
            {!activeRun&&<kbd className="run-shortcut" aria-hidden="true">Ctrl ↵</kbd>}
          </button>
          <button className="run-options" title="Run settings" aria-label="Run settings" onClick={()=>show('settings')}><ChevronDown size={16}/></button>
        </div>
      </div>
    </header>
    <main className={'workspace '+(settings.hideProjects?'projects-closed ':'')+(settings.hidePreview?'preview-closed':'')}
      style={{'--project-pane':settings.leftWidth+'px','--preview-pane':settings.rightWidth+'px'} as React.CSSProperties}>
      <aside className={'sidebar pane '+(mobileSidebar?'mobile-open':'')} aria-label="Projects">
        <div className="pane-heading sidebar-heading">
          <div className="section-title"><h2>{t('projects')}</h2></div>
          <button className="icon-btn accent-icon" title={t('newProject')} aria-label={t('newProject')} onClick={()=>show('new')}><Plus size={19}/></button>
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
                  {p.id===projectId&&<button onClick={exportProject}><ArrowDownToLine size={15}/>{t('exportProject')}</button>}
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
          <button onClick={()=>show('templates')}><Layers3 size={17}/><span>{t('templates')}</span><ChevronRight size={14} className="end"/></button>
          <button onClick={()=>openImport()}><Upload size={17}/><span>{t('importScript')}</span></button>
        </div>
      </aside>

      <section className="source pane" aria-label="JavaScript editor">
        {openProjects.filter(id=>projects.some(p=>p.id===id)).length>1&&<div className="open-projects" aria-label={t('openViews')}>
          {openProjects.map(id=>{
            const p=projects.find(item=>item.id===id);if(!p)return null;
            return <span key={id} className={id===projectId?'active':''}><button onClick={()=>choose(p,p.files.find(f=>f.id===read<Record<string,string>>('project-files',{})[id]))}>{p.name}</button>
              <button onClick={()=>closeProject(id)} aria-label={t('close')+' '+p.name}><X size={12}/></button></span>;
          })}
        </div>}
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
          <div className="monaco-wrap"><CodeEditor id={file.id} value={source} dark={settings.theme!=='light'} oled={settings.theme==='oled'} minimap={settings.minimap} onChange={edit} onMount={(instance,m)=>{
            editor.current=instance;monaco.current=m;
            instance.onDidChangeCursorPosition(event=>setPosition({line:event.position.lineNumber,column:event.position.column}));
          }}/></div></>:<div className="editor-empty"><CodeXml size={38}/><h2>{initializing?'Opening workspace…':'Open a JavaScript file'}</h2>
          {!initializing&&<button className="button secondary" onClick={()=>show('templates')}><Layers3 size={16}/>Browse templates</button>}</div>}
      </section>

      <Preview family={settings.family} setFamily={value=>updateSettings('family',value)} dark={settings.previewDark}
        device={settings.device} setDevice={value=>updateSettings('device',value)} widgetKey={fileId} renderContext={renderContext}
        setDark={value=>updateSettings('previewDark',value)} result={displayed} running={activeRun} demo={settings.demo} name={file?.name??'widget.js'} notify={notify}/>
      <Output result={outputResult} running={activeRun} tab={tab} setTab={setTab} clear={()=>setResult(null)} jump={jump} retry={()=>void execute()} runKey={fileId} t={t}/>
      {!settings.hideProjects&&<PanelGrip label="Resize project panel" value={settings.leftWidth} min={184} max={320} direction={1} onResize={v=>updateSettings('leftWidth',v)}/>}
      {!settings.hidePreview&&<PanelGrip label="Resize preview panel" value={settings.rightWidth} min={320} max={600} direction={-1} onResize={v=>updateSettings('rightWidth',v)}/>}
    </main>
    <footer className="statusbar">
      <div><span className={'status-light '+(file&&!drafts[file.id]&&!activeRun?'saved':'')}/><span>{activeRun?t('run'):file&&drafts[file.id]?t('saving'):file?t('saved'):t('workspace')}</span></div>
      <div className="status-right">
        {file&&<><span>Ln {position.line}, Col {position.column}</span><span>JavaScript</span><span className="encoding">UTF-8</span></>}
        <button className={'status-auto '+(settings.auto?'on':'')} onClick={()=>updateSettings('auto',!settings.auto)} aria-pressed={settings.auto}>{t(settings.auto?'autoOn':'autoOff')}</button>
      </div>
    </footer>
    <input ref={upload} hidden type="file" accept=".js,text/javascript,application/javascript" onChange={event=>{
      const selected=event.target.files?.[0];if(selected)void importScript(selected);event.target.value='';
    }}/>
    <input ref={bundleInput} hidden type="file" accept=".json,application/json" onChange={event=>{
      const selected=event.target.files?.[0];if(selected)void importBundle(selected);event.target.value='';
    }}/>
    {dragging&&<div className="drop-indicator" aria-hidden="true"><Upload size={24}/>{t('importScript')}</div>}

    {dialog&&<Modal key={dialog} title={dialogTitles[dialog]} close={()=>setDialog(null)} closeLabel={t('close')}
      wide={['assistant','compatibility'].includes(dialog)}>
      {dialog==='commands'&&<Commands entries={commands} t={t} close={()=>setDialog(null)}/>}
      {dialog==='search'&&project&&<ProjectSearch t={t} files={project.files.map(f=>({...f,source:drafts[f.id]?.source??f.source}))} select={(id,line,column)=>{
        choose(project,project.files.find(f=>f.id===id));setPendingJump({id,line,column});setDialog(null);
      }}/>}
      {dialog==='compatibility'&&<Compatibility/>}
      {dialog==='assistant'&&<Assistant source={file?source:undefined} projectId={projectId||undefined} dark={settings.theme!=='light'}
        apply={value=>{edit(value);notify('Assistant proposal applied to the active editor');}}/>}
      {dialog==='notifications'&&<div className="notice-list">{notifications.length?notifications.map(item=><div key={item.id}>
        <time>{new Date(item.time).toLocaleTimeString(settings.language)}</time><span>{item.text}</span></div>):<p>{t('noNotifications')}</p>}</div>}
      {dialog==='appearance'&&<div className="workspace-settings">
        <label className="field">{t('appearance')}<select aria-label={t('appearance')} value={settings.theme} onChange={event=>updateSettings('theme',event.target.value as Settings['theme'])}>
          <option value="light">{t('light')}</option><option value="dark">{t('dark')}</option><option value="oled">{t('oled')}</option>
        </select></label>
        <label className="field">{t('language')}<select aria-label={t('language')} value={settings.language} onChange={event=>updateSettings('language',event.target.value as Language)}>
          <option value="en">English</option><option value="ru">Русский</option><option value="uk">Українська</option>
        </select></label>
        <label className="field">{t('accent')}<select aria-label={t('accent')} value={settings.accent} onChange={event=>updateSettings('accent',event.target.value as Settings['accent'])}>
          <option value="blue">Blue</option><option value="teal">Teal</option><option value="amber">Amber</option>
        </select></label>
        <CheckField label={t('minimap')} checked={settings.minimap} change={value=>updateSettings('minimap',value)}/>
        <CheckField label={t('toggleProjects')} checked={!settings.hideProjects} change={value=>updateSettings('hideProjects',!value)}/>
        <CheckField label={t('togglePreview')} checked={!settings.hidePreview} change={value=>updateSettings('hidePreview',!value)}/>
        <div className="dialog-actions"><button className="button secondary" onClick={()=>setSettings(old=>({...old,leftWidth:defaults.leftWidth,rightWidth:defaults.rightWidth}))}>{t('reset')}</button></div>
      </div>}
      {['new','rename-project','rename-file','new-file','delete-project','delete-file'].includes(dialog)&&<form onSubmit={submit}>
        {dialog.startsWith('delete')?<p>Delete <strong>{dialog==='delete-project'?opProject?.name:opFile?.name}</strong> and its saved history?</p>:
          <label className="field">{dialog.includes('file')?'File name':'Project name'}<input autoFocus required value={field} onChange={event=>setField(event.target.value)} maxLength={100} placeholder={dialog.includes('file')?'widget.js':'My Widget'}/></label>}
        <div className="dialog-actions"><button type="button" className="button secondary" onClick={()=>setDialog(null)}>Cancel</button>
          <button className={'button '+(dialog.startsWith('delete')?'danger-button':'primary')} disabled={busy}>{dialog.startsWith('delete')?'Delete':dialog.startsWith('new')?'Create':'Save'}</button></div>
      </form>}
      {dialog==='templates'&&<TemplateLibrary templates={templates} busy={busy} onCreate={id=>void perform(()=>create(id))}/>}
      {dialog==='settings'&&<div className="settings-content">
        {selectedTemplate&&<p className="setup-note">{selectedTemplate.setup}</p>}
        <CheckField label="Auto preview" description="Runs the script after you stop typing." checked={settings.auto} change={value=>updateSettings('auto',value)}/>
        <CheckField label="Demo Mode" description="Built-in templates use labeled example data." checked={settings.demo} change={value=>updateSettings('demo',value)}/>
        <CheckField label="Mock HTTP response" description="Intercept matching GET requests for this run." checked={settings.mock.enabled} change={enabled=>updateSettings('mock',{...settings.mock,enabled})}/>
        {settings.mock.enabled&&<div className="mock-fields">
          <label className="field">Request URL<input type="url" value={settings.mock.url} onChange={event=>updateSettings('mock',{...settings.mock,url:event.target.value})}/></label>
          <label className="field">Status<input type="number" min={200} max={599} value={settings.mock.status||''} onChange={event=>updateSettings('mock',{...settings.mock,status:Number(event.target.value)})}/></label>
          <label className="field">Response JSON<textarea rows={3} value={settings.mock.body} onChange={event=>updateSettings('mock',{...settings.mock,body:event.target.value})}/></label>
        </div>}
        {(project?.template==='pc'||project?.template==='codex')&&<CheckField label="Local metrics" description={project.template==='pc'?'Share aggregate CPU and memory measurements with this project.':'Share aggregate token counts from up to seven days of local Codex sessions with this project.'} checked={allowMetrics} change={value=>updateSettings('metricsProjects',{...settings.metricsProjects,[project.id]:value})}/>}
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
