import {join} from 'node:path';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {makeVault} from './vault.mjs';
import {assistantError,assistantRequest,streamAssistant} from './assistant.mjs';

export function mountProductTools(app,{dataDir,vault,store}) {
  const protection=makeVault(dataDir,vault);
  const file=join(dataDir,'.assistant');
  const read=()=>{
    try{return protection.open('assistant',readFileSync(file,'utf8'));}
    catch(error){if(error.code==='ENOENT') return {};throw error;}
  };
  const names=new Set(['openrouter','compatible']);
  const credentialScope=(provider,endpoint)=>{
    if(!names.has(provider)) throw assistantError('Choose a valid remote provider');
    if(provider==='openrouter') return provider;
    let url;
    try{url=new URL(endpoint);}catch{throw assistantError('Enter a valid HTTPS endpoint');}
    if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||(url.port&&url.port!=='443')) {
      throw assistantError('Enter a public HTTPS endpoint without embedded credentials');
    }
    return provider+':'+url.origin;
  };
  let active=0;
  app.get('/api/tools/project/export/:id',(req,res)=>{
    const project=store.get(req.params.id);
    const files=project.files.map(({name,source})=>({name,source}));
    const known=Object.values(project.state.keys).filter(value=>value.length>=8);
    const secret=/\b(?:sk-[a-zA-Z0-9_-]{20,}|gh[pousr]_[a-zA-Z0-9_]{20,}|github_pat_[a-zA-Z0-9_]{20,}|AKIA[A-Z0-9]{16})\b/;
    const material=[project.name,...files.flatMap(({name,source})=>[name,source])];
    if(material.some(value=>secret.test(value)||known.some(key=>value.includes(key)))) {
      throw assistantError('Move credentials out of the source before exporting');
    }
    const archive={format:'widgetcraft-project',version:1,name:project.name,template:project.template,files};
    if(Buffer.byteLength(JSON.stringify(archive,null,2))>10*1024*1024) throw assistantError('Project archives must be under 10 MB');
    res.json(archive);
  });
  app.post('/api/tools/project/import',(req,res)=>{
    const item=req.body;
    if(item?.format!=='widgetcraft-project'||item.version!==1||!Array.isArray(item.files)||
      !item.files.every(file=>file&&typeof file.name==='string'&&typeof file.source==='string')) {
      throw assistantError('This is not a WidgetCraft project archive');
    }
    res.status(201).json(store.create(item.name,item.template,item.files));
  });
  app.get('/api/tools/assistant/keys',(_req,res)=>res.json(Object.keys(read())));
  app.put('/api/tools/assistant/keys',(req,res)=>{
    const {provider,endpoint,key}=req.body??{};
    const scope=credentialScope(provider,endpoint);
    if(key!==null&&(typeof key!=='string'||!key.trim()||key.length>4000||/[\r\n]/.test(key))) throw assistantError('Invalid API key');
    const saved=read();
    if(key===null) delete saved[scope];
    else {
      if(!Object.hasOwn(saved,scope)&&Object.keys(saved).length>=32) throw assistantError('The provider credential list is full');
      saved[scope]=key.trim();
    }
    const temporary=file+'.tmp';
    writeFileSync(temporary,protection.seal('assistant',saved),{mode:0o600});
    renameSync(temporary,file);
    res.json(Object.keys(saved));
  });
  app.post('/api/tools/assistant/chat',async(req,res)=>{
    if(active>=2) return res.status(429).json({message:'Assistant requests are already running'});
    const {provider,endpoint,model,prompt,source,projectId}=req.body??{};
    const key=provider==='ollama'?undefined:read()[credentialScope(provider,endpoint)];
    const knownKeys=projectId?Object.values(store.get(projectId).state.keys):[];
    const options={provider,endpoint,model,prompt,source,key,knownKeys};
    assistantRequest(options);
    const controller=new AbortController();
    const onClose=()=>{if(!res.writableEnded)controller.abort();};
    res.on('close',onClose);
    res.set('Content-Type','application/x-ndjson; charset=utf-8');
    res.flushHeaders();
    active++;
    try {
      await streamAssistant(options,{signal:controller.signal,emit:text=>res.write(JSON.stringify({text})+'\n')});
      if(!res.destroyed) res.end();
    } catch(error) {
      if(!res.destroyed) {
        const description=/^(The (?:model provider|provider)|Ollama returned|Model provider returned|Provider response)/.test(error.message)
          ?error.message:'Provider connection failed. Check the endpoint, model, credentials and network.';
        res.end(JSON.stringify({error:description})+'\n');
      }
    } finally {active--;res.off('close',onClose);}
  });
}
