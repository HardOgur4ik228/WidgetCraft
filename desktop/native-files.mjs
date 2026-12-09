import { app, dialog, ipcMain } from 'electron';
import { randomUUID } from 'node:crypto';
import { open, rename, unlink } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join } from 'node:path';
import { sourceLimit } from '../shared/syntax.mjs';

const scriptFilters = [{name:'Scriptable JavaScript',extensions:['js']}];
const pngFilters = [{name:'PNG image',extensions:['png']}];
const pngPrefix = 'data:image/png;base64,';
const pngSignature = Buffer.from([137,80,78,71,13,10,26,10]);
const pngSizeLimit = 25 * 1024 * 1024;

async function readScript(path) {
  if (typeof path!=='string' || !isAbsolute(path) || extname(path).toLowerCase()!=='.js') {
    throw new Error('Choose a JavaScript (.js) file');
  }
  const file = await open(path,'r');
  try {
    const stat = await file.stat();
    const byteLimit = sourceLimit * 3 + 3; // A UTF-8 code unit can take three bytes, plus a byte order mark.
    if (!stat.isFile()) throw new Error('Choose a JavaScript (.js) file');
    if (stat.size>byteLimit) throw new Error('JavaScript must be 250,000 characters or fewer');
    const buffer = Buffer.alloc(stat.size+1);
    let length = 0;
    while (length<buffer.length) {
      const {bytesRead} = await file.read(buffer,length,buffer.length-length,length);
      if (bytesRead===0) break;
      length += bytesRead;
    }
    if (length!==stat.size) throw new Error('The JavaScript file changed during import');
    let source;
    try { source = new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,length)); }
    catch { throw new Error('The JavaScript file must use UTF-8 encoding'); }
    if (source.length>sourceLimit) throw new Error('JavaScript must be 250,000 characters or fewer');
    return {name:basename(path),source};
  } finally {
    await file.close();
  }
}

function defaultName(name, extension) {
  const base = (typeof name==='string' ? basename(name,extname(name)) : '')
    .replace(/[\x00-\x1f<>:"/\\|?*]/g,'').trim().replace(/[. ]+$/,'').slice(0,100).toWellFormed();
  const reserved = /^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i;
  return `${base && !reserved.test(base) ? base : 'widget'}${extension}`;
}

async function saveFile(window, {name,extension,filters,data}) {
  const result = await dialog.showSaveDialog(window,{
    title:extension==='.png'?'Export Widget PNG':'Export Script',
    defaultPath:join(app.getPath('downloads'),defaultName(name,extension)),filters,
  });
  if (result.canceled || !result.filePath) return false;
  if (extname(result.filePath).toLowerCase()!==extension) throw new Error(`Use the ${extension} file extension`);
  const temporary = join(dirname(result.filePath),`.widgetcraft-${randomUUID()}.tmp`);
  const file = await open(temporary,'wx');
  try {
    try { await file.writeFile(data); }
    finally { await file.close(); }
    await rename(temporary,result.filePath);
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
  return true;
}

export function registerFileHandlers(window, studioUrl, setTheme) {
  const allowed = (event) => event.sender===window.webContents &&
    event.senderFrame===window.webContents.mainFrame && event.senderFrame.url===studioUrl;
  const handle = (channel, action) => ipcMain.handle(`widgetcraft:${channel}`,(event,payload) => {
    if (!allowed(event)) throw new Error('WidgetCraft blocked an unexpected file request');
    return action(payload);
  });

  handle('set-theme',setTheme);
  handle('open-script',async () => {
    const result = await dialog.showOpenDialog(window,{
      title:'Import Script',properties:['openFile','dontAddToRecent'],filters:scriptFilters,
    });
    return result.canceled || !result.filePaths[0] ? null : readScript(result.filePaths[0]);
  });
  handle('drop-script',readScript);
  handle('save-script',({name,source} = {}) => {
    if (typeof source!=='string' || source.length>sourceLimit) throw new Error('JavaScript must be 250,000 characters or fewer');
    return saveFile(window,{name,extension:'.js',filters:scriptFilters,data:source});
  });
  handle('save-png',({name,dataUrl} = {}) => {
    if (typeof dataUrl!=='string' || !dataUrl.startsWith(pngPrefix) ||
      dataUrl.length>Math.ceil(pngSizeLimit/3)*4+pngPrefix.length) {
      throw new Error('Choose a PNG under 25 MB');
    }
    const data = Buffer.from(dataUrl.slice(pngPrefix.length),'base64');
    if (data.length>pngSizeLimit || !data.subarray(0,8).equals(pngSignature)) throw new Error('Invalid PNG');
    return saveFile(window,{name,extension:'.png',filters:pngFilters,data});
  });
}
