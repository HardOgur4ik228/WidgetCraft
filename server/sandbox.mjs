import { parentPort, workerData } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { getQuickJS } from 'quickjs-emscripten';

const bootstrap = readFileSync(new URL('./guest.js', import.meta.url), 'utf8');
const machine = await getQuickJS();
const runtime = machine.newRuntime();
runtime.setMemoryLimit(32 * 1024 * 1024);
runtime.setMaxStackSize(512 * 1024);
runtime.setInterruptHandler(() => Date.now() >= workerData.deadline);
const vm = runtime.newContext();
const deferredRequests = new Map();
let next = 0;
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

try {
  setGlobal('__environment',vm.newString(JSON.stringify(workerData.environment)));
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
  evaluate('delete globalThis.__environment; delete globalThis.__request; delete globalThis.__result;', 'studio-api.js').dispose();
  parentPort.on('message', ({id,result}) => {
    const pending = deferredRequests.get(id);
    if (!pending) return;
    deferredRequests.delete(id);
    try {
      vm.newString(JSON.stringify(result)).consume(handle => pending.resolve(handle));
      jobs();
    } catch (error) { sendFailure(error); }
  });
  const operation = evaluate('(async () => {\n' + workerData.source + '\n})()', 'widget.js');
  const promise = vm.resolvePromise(operation);
  operation.dispose();
  jobs();
  const outcome = await promise;
  let error;
  if (outcome.error) error = outcome.error.consume(h => vm.dump(h));
  else outcome.value.dispose();
  const serialized = vm.callFunction(snapshot,vm.undefined);
  snapshot.dispose();
  if (serialized.error) throw serialized.error.consume(h => vm.dump(h));
  const raw = serialized.value.consume(h => vm.getString(h));
  if (raw.length > 8_000_000) throw new Error('Widget output exceeds the size limit');
  parentPort.postMessage({kind:'complete',result:JSON.parse(raw),error});
} catch (error) {
  sendFailure(error instanceof Error ? {message:error.message,stack:error.stack} : error);
}
