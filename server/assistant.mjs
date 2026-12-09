import {StringDecoder} from 'node:string_decoder';
import {brokerRequest} from './network.mjs';

export const assistantError = message => Object.assign(new Error(message),{status:400});
const providers=new Set(['openrouter','compatible','ollama']);
const builtInSecret=/\b(?:sk-[a-zA-Z0-9_-]{20,}|gh[pousr]_[a-zA-Z0-9_]{20,}|github_pat_[a-zA-Z0-9_]{20,}|AKIA[A-Z0-9]{16})\b/;
export function assistantRequest({provider,endpoint,model,prompt,source,key,knownKeys=[]}={}) {
  if(!providers.has(provider)||typeof model!=='string'||!model.trim()||model.length>160) throw assistantError('Choose a provider and model');
  if(typeof prompt!=='string'||!prompt.trim()||prompt.length>12000) throw assistantError('Enter a prompt of up to 12,000 characters');
  if(typeof source!=='undefined'&&(typeof source!=='string'||source.length>60000)) throw assistantError('Attached files must be at most 60,000 characters');
  const sharing=prompt+'\n'+(source??'');
  if(builtInSecret.test(sharing)||[...knownKeys,key].some(value=>typeof value==='string'&&value.length>=8&&sharing.includes(value))) {
    throw assistantError('Remove credentials from the prompt and attached source before sending');
  }
  let url='https://openrouter.ai/api/v1/chat/completions';
  if(provider==='ollama') url='http://127.0.0.1:11434/api/chat';
  if(provider==='compatible') {
    let target;
    try{target=new URL(endpoint);}catch{throw assistantError('Enter a valid HTTPS endpoint');}
    if(target.protocol!=='https:'||target.username||target.password||target.search||target.hash||(target.port&&target.port!=='443')) {
      throw assistantError('Compatible providers require a public HTTPS endpoint without embedded credentials');
    }
    const path=target.pathname.replace(/\/+$/,'');
    target.pathname=path.endsWith('/chat/completions')?path:path+'/chat/completions';
    url=target.href;
  }
  if(provider!=='ollama'&&(typeof key!=='string'||!key||key.length>4000||/[\r\n]/.test(key))) {
    throw assistantError('Set a provider API key');
  }
  const headers={'Content-Type':'application/json','Accept':provider==='ollama'?'application/x-ndjson':'text/event-stream'};
  if(provider!=='ollama') headers.Authorization='Bearer '+key;
  const messages=[
    {role:'system',content:'You are the WidgetCraft assistant for Scriptable JavaScript. Explain any iOS-only API. If asked to create or edit code, put the entire proposed file in one JavaScript fenced block. Do not claim to execute or apply edits.'},
    {role:'user',content:prompt+(source===undefined?'':'\n\nActive JavaScript file:\n'+source)}
  ];
  return {provider,key:provider==='ollama'?undefined:key,request:{url,method:'POST',headers,timeoutInterval:60,
    body:JSON.stringify({model:model.trim(),messages,stream:true})}};
}

export function providerParser(provider,emit,secret) {
  const decoder=new StringDecoder('utf8');
  let wire='',pending='',events=0;
  function text(delta,final=false) {
    pending+=delta;
    if(secret) pending=pending.replaceAll(secret,'••••••');
    let tail=0;
    if(secret&&!final) {
      for(let n=Math.min(secret.length-1,pending.length);n>0;n--) {
        if(pending.endsWith(secret.slice(0,n))) {tail=n;break;}
      }
    }
    const body=tail?pending.slice(0,-tail):pending;
    pending=tail?pending.slice(-tail):'';
    if(body) emit(body);
  }
  function line(raw) {
    const value=provider==='ollama'?raw.trim():raw.startsWith('data:')?raw.slice(5).trim():'';
    if(!value||value==='[DONE]') return;
    let item;
    try{item=JSON.parse(value);}catch{throw new Error('Invalid provider stream');}
    if(item.error) throw new Error('The model provider reported an error');
    const delta=provider==='ollama'?item.message?.content:item.choices?.[0]?.delta?.content;
    if(typeof delta==='string'&&delta) {events++;text(delta);}
  }
  function parse(chunk) {
    wire+=chunk;
    let index;
    while((index=wire.indexOf('\n'))>=0) {
      line(wire.slice(0,index));wire=wire.slice(index+1);
    }
    if(wire.length>250000) throw new Error('The provider stream contained an oversized event');
  }
  return {
    push:bytes=>parse(decoder.write(bytes)),
    end:()=>{
      parse(decoder.end());
      if(wire) line(wire);
      text('',true);
      return events;
    }
  };
}

export async function streamAssistant(options,{signal,emit,broker=brokerRequest}={}) {
  const {provider,request,key}=assistantRequest(options);
  const parser=providerParser(provider,emit,key);
  if(provider==='ollama') {
    const localSignal=signal?AbortSignal.any([signal,AbortSignal.timeout(60000)]):AbortSignal.timeout(60000);
    const response=await fetch(request.url,{method:request.method,headers:request.headers,body:request.body,signal:localSignal,redirect:'error'});
    if(!response.ok) throw new Error('Ollama returned HTTP '+response.status);
    let bytes=0;
    for await(const chunk of response.body) {
      bytes+=chunk.byteLength;
      if(bytes>2*1024*1024) throw new Error('Provider response exceeds 2 MB');
      parser.push(Buffer.from(chunk));
    }
  } else {
    const response=await broker(request,{signal,onChunk:bytes=>parser.push(bytes)});
    if(response.statusCode<200||response.statusCode>=300) throw new Error('Model provider returned HTTP '+response.statusCode);
  }
  if(!parser.end()) throw new Error('The provider returned no streamed text');
}
