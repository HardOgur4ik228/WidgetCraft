import { parentPort, workerData } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { getQuickJS } from 'quickjs-emscripten';
import { formatRelativeDate, formatWidgetDate } from '../shared/widget-date.mjs';
import { rasterInfo } from './raster.mjs';

const bootstrap = readFileSync(new URL('./guest.js', import.meta.url), 'utf8');
const machine = await getQuickJS();
const runtime = machine.newRuntime();
runtime.setMemoryLimit(32 * 1024 * 1024);
runtime.setMaxStackSize(512 * 1024);
runtime.setInterruptHandler(() => Date.now() >= workerData.deadline);
const vm = runtime.newContext();
const deferredRequests = new Map();
const timers = new Map();
const drained = Promise.withResolvers();
const callbackFailure = Promise.withResolvers();
const moduleSources = new Map();
for (const {key,name,source} of workerData.modules) {
  moduleSources.set(key,moduleSources.has(key) ? null : {name,source});
}
let next = 0;
let complete = false;
let topLevelDone = false;
let activeCallbacks = 0;
let dispatch;
const setGlobal = (name, handle) => { vm.setProp(vm.global, name, handle); handle.dispose(); };
const sendFailure = (error) => parentPort.postMessage({kind:'error',error});
function evaluate(code, filename) {
  const result = vm.evalCode(code, filename, {type:'global'});
  if (result.error) {
    const error = result.error.consume(h => vm.dump(h));
    throw error;
  }
  return result.value;
}
function jobs() {
  const result = runtime.executePendingJobs();
  if (result.error) throw result.error.consume(h => vm.dump(h));
}
function checkDrained() {
  if (topLevelDone && (complete || (!activeCallbacks && !timers.size && !deferredRequests.size))) drained.resolve();
}
function stopTimer(id) {
  clearTimeout(timers.get(id));
  timers.delete(id);
}
async function fireTimer(id, delay, repeats) {
  if (!timers.has(id)) return;
  if (repeats) timers.set(id,setTimeout(fireTimer,delay,id,delay,repeats));
  else timers.delete(id);
  activeCallbacks++;
  try {
    const result = vm.newNumber(id).consume(handle => vm.callFunction(dispatch,vm.undefined,handle));
    if (result.error) throw result.error.consume(handle => vm.dump(handle));
    const pending = result.value.consume(handle => vm.resolvePromise(handle));
    jobs();
    const outcome = await pending;
    if (outcome.error) throw outcome.error.consume(handle => vm.dump(handle));
    outcome.value.dispose();
  } catch (error) {
    callbackFailure.resolve({error});
  } finally {
    activeCallbacks--;
    checkDrained();
  }
}

const maxBinary = 2*1024*1024;
function utility(operation, value, option, extra, numeric) {
  if (operation==='widgetDate') return formatWidgetDate(value,option);
  if (operation==='relativeDate') return formatRelativeDate(value,option,extra,numeric);
  if (operation==='encodeText') {
    if (typeof value!=='string' || Buffer.byteLength(value)>maxBinary) throw new Error('Data exceeds the 2 MB limit');
    return Buffer.from(value,'utf8').toString('base64');
  }
  if (operation==='encodeBytes') {
    if (!Array.isArray(value) || value.length>maxBinary) throw new Error('Expected an array of up to 2 MB of bytes');
    if (value.some(byte => !Number.isInteger(byte) || byte<0 || byte>255)) throw new Error('Expected bytes from 0 to 255');
    return Buffer.from(value).toString('base64');
  }
  if (typeof value!=='string' || value.length>4*Math.ceil(maxBinary/3)) return null;
  const bytes=Buffer.from(value,'base64');
  if (bytes.length>maxBinary) return null;
  if (operation==='validateBase64') return bytes.toString('base64')===value;
  if (operation==='decodeBytes') return [...bytes];
  if (operation==='rasterInfo') return rasterInfo(bytes);
  if (operation==='decodeText') {
    const encoding=typeof option==='string' ? option.toLowerCase() : undefined;
    if (encoding==='ascii' || encoding==='us-ascii') {
      return bytes.some(byte=>byte>127) ? null : bytes.toString('ascii');
    }
    if (encoding==='iso-8859-1' || encoding==='latin1') return bytes.toString('latin1');
    const bom=bytes.length>=2 ? bytes.readUInt16BE(0) : 0;
    try {
      return new TextDecoder(encoding ?? (bom===0xfeff?'utf-16be':bom===0xfffe?'utf-16le':'utf-8'),{fatal:true}).decode(bytes);
    } catch { return null; }
  }
  return null;
}

try {
  setGlobal('__environment',vm.newString(JSON.stringify(workerData.environment)));
  setGlobal('__utility',vm.newFunction('__utility',input => {
    try {
      const string=vm.getString(input);
      if (string.length>9_000_000) throw new Error('Data exceeds the 2 MB limit');
      return vm.newString(JSON.stringify({value:utility(...JSON.parse(string))}));
    } catch (error) {
      return vm.newString(JSON.stringify({error:error.message}));
    }
  }));
  setGlobal('__compileModule',vm.newFunction('__compileModule',input => {
    const key=vm.getString(input);
    const file=moduleSources.get(key);
    if (!file) {
      const error=vm.newError('Project module "'+key+'" is '+(file===null?'ambiguous':'not found'));
      return {error};
    }
    return vm.evalCode('(function(module, exports) {\n'+file.source+'\n})','project-module:'+file.name,{type:'global'});
  }));
  setGlobal('__scheduleTimer',vm.newFunction('__scheduleTimer',(idValue,delayValue,repeatsValue) => {
    if (complete || timers.size>=64) return vm.false;
    const id=vm.getNumber(idValue);
    const delay=Math.max(1,Math.min(vm.getNumber(delayValue),2_147_483_647));
    const repeats=vm.getNumber(repeatsValue)===1;
    stopTimer(id);
    timers.set(id,setTimeout(fireTimer,delay,id,delay,repeats));
    return vm.true;
  }));
  setGlobal('__cancelTimer',vm.newFunction('__cancelTimer',id => {
    stopTimer(vm.getNumber(id));
    checkDrained();
  }));
  setGlobal('__complete',vm.newFunction('__complete',() => {
    complete=true;
    for (const id of timers.keys()) stopTimer(id);
    checkDrained();
  }));
  setGlobal('__request', vm.newFunction('__request', input => {
    const data = vm.getString(input);
    if (data.length > 200000 || next >= 20) {
      return vm.newString(JSON.stringify({error:'Network request limit reached'}));
    }
    const pending = vm.newPromise();
    const id = ++next;
    deferredRequests.set(id,pending);
    parentPort.postMessage({kind:'request',id,data});
    return pending.handle;
  }));
  evaluate(bootstrap,'studio-api.js').dispose();
  const snapshot = vm.getProp(vm.global, '__result');
  dispatch = vm.getProp(vm.global, '__timerFired');
  for (const key of ['__environment','__request','__result','__timerFired','__utility','__compileModule','__scheduleTimer','__cancelTimer','__complete']) {
    evaluate('delete globalThis.'+key, 'studio-api.js').dispose();
  }
  parentPort.on('message', ({id,result}) => {
    const pending = deferredRequests.get(id);
    if (!pending) return;
    deferredRequests.delete(id);
    try {
      vm.newString(JSON.stringify(result)).consume(handle => pending.resolve(handle));
      jobs();
      checkDrained();
    } catch (error) { callbackFailure.resolve({error}); }
  });
  const operation = evaluate('(async () => {\n' + workerData.source + '\n})()', 'widget.js');
  const promise = vm.resolvePromise(operation);
  operation.dispose();
  jobs();
  const execution = promise.then(async outcome => {
    if (outcome.error) return {error:outcome.error.consume(h => vm.dump(h))};
    outcome.value.dispose();
    topLevelDone=true;
    checkDrained();
    await drained.promise;
    return {};
  });
  const {error} = await Promise.race([execution,callbackFailure.promise]);
  const serialized = vm.callFunction(snapshot,vm.undefined);
  snapshot.dispose();
  if (serialized.error) throw serialized.error.consume(h => vm.dump(h));
  const raw = serialized.value.consume(h => vm.getString(h));
  if (raw.length > 8_000_000) throw new Error('Widget output exceeds the size limit');
  parentPort.postMessage({kind:'complete',result:JSON.parse(raw),error});
} catch (error) {
  sendFailure(error instanceof Error ? {message:error.message,stack:error.stack} : error);
}
