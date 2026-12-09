import { Worker } from 'node:worker_threads';
import { performance } from 'node:perf_hooks';
import { brokerRequest, inspectResponseSecrets, inspectSecrets, inspectedURL, inspectedRecord, scrub, sensitive } from './network.mjs';
import { sourceLimit, validateSource } from '../shared/syntax.mjs';
import { deviceProfile } from '../shared/placement.mjs';

const families = new Set(['small','medium','large','extraLarge','accessoryCircular','accessoryRectangular','accessoryInline']);
const asString = value => typeof value === 'string' ? value : '';
const empty = () => ({ widget:null,logs:[],warnings:[],network:[],error:null,duration:0,state:null });
const record = value => Boolean(value && typeof value==='object' && !Array.isArray(value));
function storage(value) {
  if (!record(value) || Object.keys(value).length>256 || JSON.stringify(value).length>1_000_000 ||
      Object.entries(value).some(([key,entry])=>key.length>10000 || typeof entry!=='string' || entry.length>200000)) {
    throw new Error('Invalid virtual storage snapshot');
  }
  return value;
}
function outputOf(value) {
  if (!record(value) || !record(value.state) || !Array.isArray(value.logs) || !Array.isArray(value.warnings)) {
    throw new Error('Invalid sandbox output');
  }
  if (value.widget!==null && (!record(value.widget)||value.widget.type!=='widget')) {
    throw new Error('Script.setWidget requires a ListWidget');
  }
  return {
    widget:value.widget,
    logs:value.logs.slice(0,200).filter(record).map(entry=>({
      level:['log','info','warn','error'].includes(entry.level)?entry.level:'log',
      text:asString(entry.text).slice(0,4000)
    })),
    warnings:value.warnings.slice(0,100).map(warning=>asString(warning).slice(0,2000)).filter(Boolean),
    state:{files:storage(value.state.files),keys:storage(value.state.keys)}
  };
}
function diagnostic(error,secrets) {
  const stack=String(error?.stack ?? '');
  const moduleLocation=stack.match(/project-module:([^\r\n]+?\.js):(\d+)(?::\d+)?/i);
  const prefix=moduleLocation ? moduleLocation[1]+':'+Math.max(1,Number(moduleLocation[2])-1)+' · ' : '';
  const message = scrub(error?.message ?? error,secrets).slice(0,2000);
  if (/interrupted/i.test(message)) return {kind:'timeout',message:'Script execution timed out'};
  const location = stack.match(/(?:^|[ (])widget\.js:(\d+)(?::(\d+))?/m);
  return {kind:'runtime',message:scrub(prefix,secrets)+message,line:location ? Math.max(1,Number(location[1])-1) : undefined,
    column:location?.[2]?Number(location[2]):undefined};
}

function projectModules(modules) {
  if (!Array.isArray(modules)) return [];
  return modules.slice(0,32).flatMap(file => {
    const name=asString(file?.name);
    if (!/^[^\x00-\x1f<>:"/\\|?*]{1,100}\.js$/i.test(name) ||
      typeof file.source!=='string' || file.source.length>sourceLimit) return [];
    return [{key:name.toLowerCase(),name,source:file.source}];
  });
}

export async function runScript({
  source, name = 'Untitled', state = {}, family = 'medium', parameter = '', dark = false,
  demo = false, metrics = null, device, modules = [], timeout = 12000, request = brokerRequest, signal
} = {}) {
  const result = empty();
  const started = performance.now();
  const secrets = new Set(Object.values(state?.keys ?? {}));
  const syntaxError=validateSource(source);
  if(syntaxError) return {...result,error:syntaxError};

  return new Promise(resolve => {
    const maxTime = Math.max(100,Math.min(15000,timeout));
    const controller = new AbortController();
    const worker = new Worker(new URL('./sandbox.mjs',import.meta.url),{
      workerData:{
        source,modules:projectModules(modules),deadline:Date.now()+maxTime,
        environment:{state:state ?? {},name:asString(name),family:families.has(family)?family:'medium',
          parameter:asString(parameter).slice(0,4000),dark:Boolean(dark),demo:Boolean(demo),metrics,device:deviceProfile(device)}
      },execArgv:[],resourceLimits:{maxOldGenerationSizeMb:96,stackSizeMb:4}
    });
    let completed = false;
    const cancel = () => finish({kind:'cancelled',message:'Execution cancelled'});
    const timer = setTimeout(()=>finish({kind:'timeout',message:'Script execution timed out'}),maxTime);
    signal?.addEventListener('abort',cancel,{once:true});
    function finish(error) {
      if (completed) return;
      completed = true;
      controller.abort();
      signal?.removeEventListener('abort',cancel);
      clearTimeout(timer);
      void worker.terminate();
      result.error = error ?? null;
      result.duration = Math.round(performance.now()-started);
      result.logs = result.logs.map(entry=>({level:entry.level,text:scrub(entry.text,secrets)}));
      result.warnings = result.warnings.map(value=>scrub(value,secrets));
      result.network = result.network.map(({input,response,error,time}) => {
        const headers = inspectedRecord(response?.headers,secrets);
        let body = response?.text ?? '';
        if (body) try { body = JSON.stringify(JSON.parse(body), (key,value)=>sensitive.test(key)?'••••••':value,2); } catch { /* Plain text response */ }
        return {
          method:asString(input.method).toUpperCase() || 'GET',url:inspectedURL(input.url,secrets),
          status:response?.statusCode ?? null,requestHeaders:inspectedRecord(input.headers,secrets),
          headers,body:scrub(body,secrets).slice(0,20000),error:error?scrub(error,secrets):null,time,mock:response?.mock===true
        };
      });
      resolve(result);
    }
    if (signal?.aborted) cancel();
    worker.on('error',error=>finish(diagnostic(error,secrets)));
    worker.on('exit',()=>finish({kind:'runtime',message:'The sandbox stopped unexpectedly'}));
    worker.on('message', async message => {
      if (completed) return;
      if (message.kind==='complete') {
        try {
          const output=outputOf(message.result);
          Object.assign(result,output);
          if(Array.isArray(message.result.keyValues)) {
            for(const value of message.result.keyValues.slice(0,512)) if(typeof value==='string') secrets.add(value);
          }
          for (const value of Object.values(output.state.keys)) secrets.add(value);
          finish(message.error ? diagnostic(message.error,secrets):null);
        } catch(error) {finish(diagnostic(error,secrets));}
      }
      if (message.kind==='error') finish(diagnostic(message.error,secrets));
      if (message.kind==='request') {
        const start = performance.now();
        let input = {}, response, error;
        try {
          const parsed = JSON.parse(message.data);
          if (!parsed || typeof parsed.url!=='string') throw new Error('Invalid HTTP request');
          input = parsed;
          inspectSecrets(input,secrets);
          response = await request(input,{signal:controller.signal});
          inspectResponseSecrets(response,secrets);
        } catch (failure) { error = failure.message; }
        if (completed) return;
        result.network.push({input,response,error,time:Math.round(performance.now()-start)});
        worker.postMessage({id:message.id,result:response ?? {error}});
      }
    });
  });
}
