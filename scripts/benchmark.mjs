import {performance} from 'node:perf_hooks';
import {runScript} from '../server/run.mjs';

const source='const w=new ListWidget(); const s=w.addStack(); for(let i=0;i<42;i++) s.addText(String(i)); Script.setWidget(w);';
const count=process.argv.includes('--long')?200:32;
const timings=[];
const footprint=()=>{global.gc?.();return Math.round(process.memoryUsage().rss/1024/1024);};
for(let i=0;i<4;i++) await runScript({source});
const startMemory=footprint();
for(let i=0;i<count;i++){
  const started=performance.now();
  const result=await runScript({source});
  if(result.error||result.widget.children[0].children.length!==42) throw new Error('Benchmark widget failed');
  timings.push(Math.round(performance.now()-started));
}
await new Promise(resolve=>setTimeout(resolve,200));
const endMemory=footprint();
const sorted=timings.toSorted((a,b)=>a-b);
console.log(JSON.stringify({runs:count,p50ms:sorted[Math.floor(count*.5)],p95ms:sorted[Math.floor(count*.95)],rssBeforeMiB:startMemory,rssAfterMiB:endMemory},null,2));
