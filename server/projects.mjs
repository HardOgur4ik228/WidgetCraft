import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { sourceLimit } from '../shared/syntax.mjs';
import { makeVault } from './vault.mjs';

const idPattern = /^[a-f0-9-]{36}$/;
const fail = (status,message) => Object.assign(new Error(message), {status});
const safeName = (value,fallback) => {
  const name = typeof value === 'string' ? value.trim().replace(/[\x00-\x1f<>:"/\\|?*]/g,'').slice(0,100).toWellFormed() : '';
  return name || fallback;
};
const fileName = value => safeName(value,'widget.js').replace(/\.js$/i,'') + '.js';
const now = () => new Date().toISOString();
const sourceOf = value => {
  if (typeof value !== 'string' || value.length > sourceLimit) throw fail(400,'JavaScript must be 250,000 characters or fewer');
  return value;
};
const visible = ({state,sealedKeys,...project}) => project;

export function projectStore(directory,{vault:systemVault}={}) {
  mkdirSync(directory,{recursive:true});
  const vault=makeVault(directory,systemVault);
  const path = id => {
    if (!idPattern.test(id)) throw fail(404,'Project not found');
    return join(directory,id+'.json');
  };
  function get(id,decrypt=true) {
    let project;
    try { project=JSON.parse(readFileSync(path(id),'utf8')); }
    catch (error) { if (error.code==='ENOENT') throw fail(404,'Project not found'); throw error; }
    if(decrypt) project.state.keys=project.sealedKeys?vault.open(id,project.sealedKeys):project.state.keys??{};
    return project;
  }
  function save(project) {
    const target = path(project.id);
    const temporary = target+'.tmp';
    const stored={...project,state:{files:project.state.files}};
    if(Object.keys(project.state.keys).length) stored.sealedKeys=vault.seal(project.id,project.state.keys);
    else delete stored.sealedKeys;
    writeFileSync(temporary,JSON.stringify(stored),{mode:0o600});
    renameSync(temporary,target);
    return visible(project);
  }
  function createFile(name,source) {
    const created = now();
    return {id:randomUUID(),name:fileName(name),source:sourceOf(source),updated:created,history:[]};
  }
  function create(name,template,files) {
    if (!Array.isArray(files) || !files.length || files.length>32) throw fail(400,'A project must contain between 1 and 32 files');
    return save({id:randomUUID(),name:safeName(name,'Untitled Widget'),template,updated:now(),files:files.map(f=>createFile(f.name,f.source)),state:{files:{},keys:{}}});
  }
  function mutate(id,change) {
    const project = get(id);
    change(project);
    project.updated = now();
    return save(project);
  }
  function findFile(project,id) {
    const file = project.files.find(item=>item.id===id);
    if (!file) throw fail(404,'File not found');
    return file;
  }
  return {
    list:() => readdirSync(directory).filter(name=>name.endsWith('.json') && idPattern.test(name.slice(0,-5)))
      .map(name=>visible(get(name.slice(0,-5),false))).sort((a,b)=>b.updated.localeCompare(a.updated)),
    get,create,findFile,
    rename:(id,name)=>mutate(id,p=>{p.name=safeName(name,p.name);}),
    duplicate:id=>{const p=get(id);return create(p.name+' copy',p.template,p.files);},
    remove:id=>{ get(id); unlinkSync(path(id)); },
    addFile:(id,name,source)=>mutate(id,p=>{
      if(p.files.length>=32) throw fail(400,'This project already has 32 files');
      p.files.push(createFile(name,source));
    }),
    removeFile:(id,fileId)=>mutate(id,p=>{
      findFile(p,fileId);
      if (p.files.length===1) throw fail(400,'A project needs at least one JavaScript file');
      p.files = p.files.filter(file=>file.id!==fileId);
    }),
    updateFile:(id,fileId,{source,name})=>mutate(id,p=>{
      const file = findFile(p,fileId);
      if (source !== undefined) {
        sourceOf(source);
        if (source !== file.source) {
          file.history = [{id:randomUUID(),source:file.source,date:file.updated},...file.history].slice(0,30);
          file.source = source;
          file.updated = now();
        }
      }
      if (name !== undefined) file.name = fileName(name);
    }),
    setState:(id,state)=>{const project=get(id);project.state=state;return save(project);},
    setKey:(id,key,value)=>mutate(id,p=>{
      if (typeof key!=='string' || !/^[a-zA-Z0-9_.-]{1,100}$/.test(key) || key==='__proto__') throw fail(400,'Invalid Keychain name');
      if(value===null) delete p.state.keys[key];
      else {
        if(typeof value!=='string' || value.length>4000) throw fail(400,'Invalid Keychain value');
        if(Object.keys(p.state.keys).length>=256 && !Object.hasOwn(p.state.keys,key)) throw fail(400,'Keychain is full');
        Object.defineProperty(p.state.keys,key,{value,enumerable:true,configurable:true,writable:true});
      }
    }),
    visible
  };
}
