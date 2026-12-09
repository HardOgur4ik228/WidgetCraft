import os from 'node:os';
import { join } from 'node:path';
import { readdir, open } from 'node:fs/promises';

const time = () => os.cpus().reduce((sum,cpu)=>[sum[0]+cpu.times.idle,sum[1]+Object.values(cpu.times).reduce((a,b)=>a+b,0)],[0,0]);
export async function pcMetrics() {
  const before = time();
  await new Promise(resolve=>setTimeout(resolve,200));
  const after = time();
  const total = after[1]-before[1];
  return {cpu:total>0?Math.round((1-(after[0]-before[0])/total)*100):0,
    memory:Math.round((1-os.freemem()/os.totalmem())*100),ramGB:Math.round(os.totalmem()/1024**3),cores:os.availableParallelism()};
}

export async function codexMetrics() {
  const sessions = join(os.homedir(),'.codex','sessions');
  const result = {sessions:0,input:0,output:0,cached:0,total:0,windowDays:7,available:false};
  for(let offset=0;offset<7;offset++) {
    const date = new Date();
    date.setDate(date.getDate()-offset);
    const folder = join(sessions,String(date.getFullYear()),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0'));
    const entries = await readdir(folder,{withFileTypes:true}).catch(()=>[]);
    for (const entry of entries.filter(item=>item.isFile() && item.name.endsWith('.jsonl')).slice(-100)) {
      const file = await open(join(folder,entry.name),'r').catch(()=>null);
      if(!file) continue;
      try {
        const {size} = await file.stat();
        const buffer = Buffer.alloc(Math.min(size,512*1024));
        const {bytesRead} = await file.read(buffer,0,buffer.length,Math.max(0,size-buffer.length));
        const lines = buffer.subarray(0,bytesRead).toString('utf8').trimEnd().split(/\r?\n/);
        for(let i=lines.length-1;i>=0;i--) {
          if(!lines[i].includes('"token_count"')) continue;
          let event;
          try { event = JSON.parse(lines[i]); } catch { continue; }
          const usage = event.payload?.type==='token_count' && event.payload.info?.total_token_usage;
          if (!usage) continue;
          result.available = true;
          result.sessions++;
          result.input += Number(usage.input_tokens)||0;
          result.cached += Number(usage.cached_input_tokens)||0;
          result.output += Number(usage.output_tokens)||0;
          result.total += Number(usage.total_tokens)||0;
          break;
        }
      } finally { await file.close(); }
    }
  }
  return result;
}
