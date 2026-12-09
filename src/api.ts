export interface Revision {id: string; source: string; date: string}
export interface ScriptFile {id: string; name: string; source: string; updated: string; history: Revision[]}
export interface Project {id: string; name: string; files: ScriptFile[]; template?: string; updated: string}
export interface Template {id: string; name: string; description: string; setup: string}
export interface Transfer {token: string; url: string; qr: string; expires: number}
export interface Adapter {name: string; address: string}
export type Family = 'small'|'medium'|'large'|'extraLarge'|'accessoryCircular'|'accessoryRectangular'|'accessoryInline';
export const sizes: Record<Family, {label: string; width: number; height: number}> = {
  small:{label:'Small',width:158,height:158},
  medium:{label:'Medium',width:338,height:158},
  large:{label:'Large',width:338,height:354},
  extraLarge:{label:'Extra Large',width:715,height:342},
  accessoryCircular:{label:'Circular',width:72,height:72},
  accessoryRectangular:{label:'Rectangular',width:160,height:72},
  accessoryInline:{label:'Inline',width:234,height:26},
};
export interface Diagnostic {kind: string; message: string; line?: number; column?: number}
export interface NetworkEvent {method: string; url: string; status: number|null; requestHeaders: Record<string,string>; headers: Record<string,string>; body: string; error: string|null; time: number;mock?:boolean}
export interface RunResult {
  widget: import('./widget').WidgetNode|null;
  logs:{level:string;text:string}[]; warnings:string[]; network:NetworkEvent[];
  error:Diagnostic|null; duration:number;
}
export async function api<T>(path:string,method='GET',body?:unknown,signal?:AbortSignal,keepalive=false):Promise<T> {
  const response = await fetch('/api'+path,{
    method,signal,keepalive,headers:body===undefined?undefined:{'Content-Type':'application/json'},
    body:body===undefined?undefined:JSON.stringify(body)
  });
  if(!response.ok) {
    const data = await response.json().catch(()=>({}));
    throw new Error(data.message ?? 'Request failed ('+response.status+')');
  }
  return response.status===204? undefined as T : response.json();
}
export function download(url:string,name:string) {
  const link = document.createElement('a');
  link.href = url; link.download = name;
  document.body.append(link); link.click(); link.remove();
}
export function exportScript(source:string,name:string) {
  const url = URL.createObjectURL(new Blob([source],{type:'text/javascript;charset=utf-8'}));
  download(url,name);
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
export const message = (error:unknown) => error instanceof Error ? error.message : String(error);
