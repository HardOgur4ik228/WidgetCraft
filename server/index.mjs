import express from 'express';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { runScript } from './run.mjs';
import { projectStore } from './projects.mjs';
import { adapters,makeTransfer,revokeTransfer } from './transfer.mjs';
import { codexMetrics,pcMetrics } from './metrics.mjs';
import { templates } from '../shared/templates.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dist = join(root,'dist');
const store = projectStore(resolve(process.env.STUDIO_DATA ?? join(root,'.studio','projects')));
const app = express();
const port = Number(process.env.STUDIO_PORT ?? 4317);
let running = 0;
const projectRuns = new Map();
app.disable('x-powered-by');
app.use((req,res,next)=>{
  const allowedHosts = ['127.0.0.1:'+port,'localhost:'+port,'127.0.0.1:5173','localhost:5173'];
  if (!allowedHosts.includes(req.get('Host'))) return res.sendStatus(403);
  const origin = req.get('Origin');
  if (origin && !allowedHosts.some(host=>origin==='http://'+host)) return res.sendStatus(403);
  if (req.get('Sec-Fetch-Site')==='cross-site') return res.sendStatus(403);
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  next();
});
app.use('/api',express.json({limit:'2mb'}),(req,res,next)=>{res.set('Cache-Control','no-store');next();});
app.get('/api/health',(_req,res)=>res.json({ok:true}));
app.get('/api/templates',(_req,res)=>res.json(templates));
app.get('/api/projects',(_req,res)=>res.json(store.list()));
app.post('/api/projects',(req,res)=>{
  const template = templates.find(item=>item.id===req.body.template);
  const file = req.body.file ?? {name:template?.file ?? 'widget.js',source:template?.source ?? ''};
  res.status(201).json(store.create(req.body.name ?? template?.name,template?.id,[file]));
});
app.patch('/api/projects/:id',(req,res)=>res.json(store.rename(req.params.id,req.body.name)));
app.delete('/api/projects/:id',(req,res)=>{
  projectRuns.get(req.params.id)?.abort();
  store.remove(req.params.id);
  res.sendStatus(204);
});
app.post('/api/projects/:id/duplicate',(req,res)=>res.status(201).json(store.duplicate(req.params.id)));
app.post('/api/projects/:id/files',(req,res)=>res.status(201).json(store.addFile(req.params.id,req.body.name,req.body.source ?? '')));
app.patch('/api/projects/:id/files/:file',(req,res)=>res.json(store.updateFile(req.params.id,req.params.file,req.body)));
app.delete('/api/projects/:id/files/:file',(req,res)=>res.json(store.removeFile(req.params.id,req.params.file)));
app.get('/api/projects/:id/keys',(req,res)=>res.json(Object.keys(store.get(req.params.id).state.keys)));
app.put('/api/projects/:id/keys',(req,res)=>{
  projectRuns.get(req.params.id)?.abort();
  store.setKey(req.params.id,req.body.key,req.body.value);
  res.json(Object.keys(store.get(req.params.id).state.keys));
});
app.post('/api/run',async(req,res)=>{
  const {projectId,fileId,source,family,parameter,dark,demo,allowMetrics} = req.body;
  const project = store.get(projectId);
  const file = store.findFile(project,fileId);
  projectRuns.get(projectId)?.abort();
  if (running>=8) return res.status(429).json({message:'Too many running scripts'});
  const controller = new AbortController();
  const onClose = () => { if (!res.writableEnded) controller.abort(); };
  res.on('close',onClose);
  projectRuns.set(projectId,controller);
  running++;
  try {
    let metrics = null;
    if (allowMetrics && !demo && project.template==='pc') metrics = await pcMetrics();
    if (allowMetrics && !demo && project.template==='codex') metrics = await codexMetrics();
    const result = await runScript({source,name:file.name.replace(/\.js$/i,''),state:project.state,
      family,parameter,dark,demo,metrics,signal:controller.signal});
    if (result.state && !result.error && !controller.signal.aborted) {
      const previous = JSON.stringify(project.state);
      if (JSON.stringify(result.state)!==previous) store.setState(projectId,result.state);
    }
    const {state:_,...safe} = result;
    if (!res.destroyed) res.json(safe);
  } finally {
    if(projectRuns.get(projectId)===controller) projectRuns.delete(projectId);
    running--;
    res.off('close',onClose);
  }
});
app.get('/api/adapters',(_req,res)=>res.json(adapters()));
app.post('/api/transfer',async(req,res)=>{
  const {projectId,fileId,address} = req.body;
  const file = store.findFile(store.get(projectId),fileId);
  res.status(201).json(await makeTransfer({name:file.name,source:file.source,address}));
});
app.delete('/api/transfer/:token',(req,res)=>{revokeTransfer(req.params.token);res.sendStatus(204);});
app.use('/api',(_req,res)=>res.status(404).json({message:'Endpoint not found'}));
if(existsSync(dist)) app.use(express.static(dist));
else app.get('/',(_req,res)=>res.status(503).send('Build Scriptable Studio first using npm run build.'));
app.use((error,_req,res,_next)=>{
  const status = error.status ?? (error.code === 'ENOENT' ? 404 : 500);
  if(status>=500) console.error(error);
  if(!res.headersSent) res.status(status).json({message:status>=500?'The local server could not complete this operation':error.message});
});
app.listen(port,'127.0.0.1',()=>console.log('Scriptable Studio is running at http://127.0.0.1:'+port));
