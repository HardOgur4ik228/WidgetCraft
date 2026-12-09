import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import ipaddr from 'ipaddr.js';

export const sensitive = /authorization|cookie|secret|password|api[-_]?key|credential|token|signature|^key$|^sig$|^auth$/i;
const hidden = '••••••';
const imageTypes = new Set(['image/png','image/jpeg','image/webp','image/gif','image/avif']);
const methods = new Set(['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS']);
const forbiddenHeaders = /^(?:host|content-length|connection|transfer-encoding|upgrade|expect|accept-encoding|proxy-.*|te|trailer)$/i;
const maxBody = 2 * 1024 * 1024;

function publicAddress(address) {
  return ipaddr.isValid(address) && ipaddr.process(address).range() === 'unicast';
}

export function inspectSecrets(request, secrets) {
  try {
    const url = new URL(request.url);
    for(const [key,value] of url.searchParams) if (sensitive.test(key) && value) secrets.add(value);
    if (url.password) secrets.add(decodeURIComponent(url.password));
  } catch { /* Invalid URLs are handled by the request broker. */ }
  for(const [key,value] of Object.entries(request.headers ?? {})) {
    if (sensitive.test(key) && typeof value === 'string' && value) {
      rememberHeader(key,value,secrets);
    }
  }
  if (typeof request.body === 'string') {
    try {
      rememberJSON(JSON.parse(request.body),secrets);
    } catch {
      for(const [key,value] of new URLSearchParams(request.body)) if (sensitive.test(key) && value) secrets.add(value);
    }
  }
}
function rememberHeader(name, value, secrets) {
  for (const piece of Array.isArray(value)?value:[value]) {
    if(typeof piece!=='string'||!piece) continue;
    secrets.add(piece);
    if(/cookie/i.test(name)) {
      for (const pair of piece.split(';')) {
        const index=pair.indexOf('=');
        if(index!==-1) secrets.add(pair.slice(index+1).trim());
      }
    } else secrets.add(piece.replace(/^(Bearer|Basic|Token)\s+/i,''));
  }
}
function rememberJSON(root,secrets) {
  const queue=[root];
  for(let i=0;i<queue.length && i<25000 && secrets.size<1000;i++) {
    const value=queue[i];
    if(value && typeof value==='object') for(const [key,entry] of Object.entries(value)) {
      if (sensitive.test(key) && typeof entry === 'string' && entry) secrets.add(entry);
      else if (entry && typeof entry==='object') queue.push(entry);
    }
  }
}
export function inspectResponseSecrets(response,secrets) {
  for(const [key,value] of Object.entries(response.headers??{})) {
    if(sensitive.test(key)) rememberHeader(key,value,secrets);
  }
  if(response.text) try {rememberJSON(JSON.parse(response.text),secrets);} catch { /* Non-JSON response. */ }
}

export function scrub(text, secrets) {
  let value = String(text ?? '');
  for (const secret of [...secrets].filter(secret=>typeof secret==='string' && secret).sort((a,b)=>b.length-a.length)) {
    value = value.replaceAll(secret,hidden).replaceAll(encodeURIComponent(secret.toWellFormed()),hidden);
  }
  return value
    .replace(/\b(?:Bearer|Basic)\s+[a-z0-9._~+\/=-]+/gi, match => match.split(' ')[0] + ' ' + hidden)
    .replace(/\b(?:sk-[a-z0-9_-]{10,}|gh[pousr]_[a-z0-9_]{10,}|AKIA[A-Z0-9]{16})\b/gi,hidden)
    .replace(/((?:["']?(?:[\w-]*(?:token|secret|password|api[_-]?key|authorization|cookie)[\w-]*|key|auth|sig)["']?)\s*[:=]\s*["']?)[^\s"'&,;}<>]+/gi,'$1'+hidden);
}
export function inspectedURL(input, secrets) {
  try {
    const url = new URL(input);
    url.username = '';
    url.password = '';
    for (const key of url.searchParams.keys()) if (sensitive.test(key)) url.searchParams.set(key,hidden);
    url.hash = '';
    return scrub(url.href,secrets);
  } catch { return scrub(input,secrets); }
}
export function inspectedRecord(record,secrets) {
  return Object.fromEntries(Object.entries(record ?? {}).map(([k,v])=>[scrub(k,secrets),sensitive.test(k)?hidden:scrub(v,secrets)]));
}

export async function brokerRequest(input,{signal,onChunk} = {}) {
  const url = new URL(input.url);
  if (!['http:','https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Request requires a public HTTP(S) URL without embedded credentials');
  }
  if (url.port && url.port !== '80' && url.port !== '443') throw new Error('Only standard HTTP(S) ports are available');
  const host = url.hostname.replace(/^\[|\]$/g,'');
  const addresses = ipaddr.isValid(host) ? [{address:host,family:ipaddr.parse(host).kind()==='ipv6'?6:4}]
    : await dns.lookup(host,{all:true});
  if (!addresses.length || addresses.some(entry => !publicAddress(entry.address))) {
    throw new Error('Private, local and reserved network destinations are blocked');
  }
  const pinned = addresses.find(entry=>entry.family===4) ?? addresses[0];
  const method = String(input.method ?? 'GET').toUpperCase();
  if (!methods.has(method)) throw new Error('Unsupported HTTP method');
  const headers = Object.fromEntries(Object.entries(input.headers ?? {}).filter(([key,value]) =>
    typeof value === 'string' && !forbiddenHeaders.test(key)));
  headers['accept-encoding'] = 'identity';
  const body = typeof input.body === 'string' && !['GET','HEAD'].includes(method) ? input.body : null;
  if (body !== null) headers['content-length'] = Buffer.byteLength(body);
  const deadline = AbortSignal.timeout(Math.max(100,Math.min(onChunk?60000:10000,(Number(input.timeoutInterval)||10)*1000)));
  const requestSignal = signal ? AbortSignal.any([signal,deadline]) : deadline;
  return new Promise((resolve,reject) => {
    const handler = url.protocol === 'https:' ? https : http;
    const outgoing = handler.request(url,{
      method,headers,signal:requestSignal,agent:false,
      lookup:(_hostname, options, callback) => {
        if (options.all) callback(null,[pinned]); else callback(null,pinned.address,pinned.family);
      }
    }, (response) => {
      const chunks = [];
      let received = 0;
      response.on('data', chunk => {
        received += chunk.length;
        if (received > maxBody) outgoing.destroy(new Error('HTTP response exceeds 2 MB'));
        else if(onChunk&&response.statusCode>=200&&response.statusCode<300) {
          try{onChunk(chunk);}catch(error){outgoing.destroy(error);}
        } else chunks.push(chunk);
      });
      response.on('error',reject);
      response.on('end', () => {
        const bytes = Buffer.concat(chunks);
        const headers = response.headers;
        const mime = String(headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
        if (response.statusCode >= 300 && response.statusCode < 400 && headers.location) {
          reject(new Error('HTTP redirects are disabled; use the destination URL directly'));
          return;
        }
        const base64 = input.binary ? bytes.toString('base64') : undefined;
        resolve({
          statusCode:response.statusCode,headers,url:url.href,
          text:input.binary && imageTypes.has(mime) ? '' : bytes.toString('utf8'),
          base64,image:base64 && imageTypes.has(mime) ? {kind:'data',src:'data:'+mime+';base64,'+base64} : undefined
        });
      });
    });
    outgoing.on('error',reject);
    outgoing.end(body ?? undefined);
  });
}
