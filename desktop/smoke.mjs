import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';

const executable = resolve(process.argv[2] ?? 'release/win-unpacked/WidgetCraft.exe');
const screenshot = process.argv[3] && resolve(process.argv[3]);
const profile = await mkdtemp(join(tmpdir(),'widgetcraft-smoke-'));
const env = {...process.env,STUDIO_USER_DATA:profile,STUDIO_DATA:join(profile,'projects')};
const app = spawn(executable,['--remote-debugging-port=0','--enable-logging=stderr'],{
  env,stdio:['ignore','ignore','pipe'],windowsHide:true,
});

let spawnError;
let logs = '';
let browser;
app.on('error',error => { spawnError = error; });
app.stderr.setEncoding('utf8');
app.stderr.on('data',data => { logs = (logs+data).slice(-6000); });

async function debuggerPort() {
  const deadline = Date.now()+20_000;
  while (Date.now()<deadline) {
    if (spawnError) throw spawnError;
    if (app.exitCode!==null) throw new Error(`WidgetCraft exited with code ${app.exitCode}`);
    const portFile = await readFile(join(profile,'DevToolsActivePort'),'utf8').catch(() => '');
    const port = Number(portFile.split('\n')[0]);
    if (port>0) return port;
    await delay(200);
  }
  throw new Error('The desktop renderer did not start');
}

try {
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${await debuggerPort()}`);
  const page = browser.contexts()[0].pages()[0];
  assert.ok(page,'A native window should contain the workbench');
  await page.waitForFunction(() => document.readyState==='complete' && document.querySelector('.monaco-editor'));
  assert.equal(new URL(page.url()).protocol,'widgetcraft:');
  assert.equal(await page.title(),'WidgetCraft');

  const renderer = await page.evaluate(async () => {
    const bridge = window.widgetCraftDesktop;
    const rect = navigator.windowControlsOverlay?.getTitlebarAreaRect();
    const api = async (path, method, data) => {
      const request = data ? {method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)} : {method};
      const response = await fetch('/api'+path,request);
      if (!response.ok) throw new Error(`${path} failed with status ${response.status}`);
      if (response.status!==204) return response.json();
    };
    const fixture = {
      name:'Packaging smoke',
      file:{name:'packaging-smoke.js',source:"const widget = new ListWidget(); widget.addText('Packaged runtime'); Script.setWidget(widget);"},
    };
    const project = await api('/projects','POST',fixture);
    const file = project.files[0];
    await api(`/projects/${project.id}/keys`,'PUT',{key:'PACKAGING_TEST',value:'synthetic packaging smoke value'});
    const run = await api('/run','POST',{projectId:project.id,fileId:file.id,source:file.source,demo:true});
    await bridge.setTheme('dark');
    await bridge.setTheme('light');
    return {
      bridge:typeof bridge.openScript,platform:bridge.platform,overlay:rect?.height,
      nodeVisible:typeof window.require!=='undefined' || typeof window.process!=='undefined',
      text:run.widget?.children?.[0]?.text,error:run.error,projectId:project.id,
    };
  });
  assert.equal(renderer.bridge,'function');
  assert.equal(renderer.platform,'win32');
  assert.equal(renderer.overlay,40);
  assert.equal(renderer.nodeVisible,false);
  assert.equal(renderer.error,null);
  assert.equal(renderer.text,'Packaged runtime');
  const disk = await readFile(join(profile,'projects',`${renderer.projectId}.json`),'utf8');
  assert.ok(!disk.includes('synthetic packaging smoke value'),'The Keychain value must be encrypted at rest');
  assert.match(JSON.parse(disk).sealedKeys,/^system:/);

  if (screenshot) {
    await mkdir(dirname(screenshot),{recursive:true});
    await page.screenshot({path:screenshot});
  }
  const dropName = 'packaging-drop.js';
  const dropSource = "const widget = new ListWidget(); widget.addText('Dropped from disk'); Script.setWidget(widget);";
  const dropFile = join(profile,dropName);
  await writeFile(dropFile,dropSource);
  await page.evaluate(() => {
    const input = document.createElement('input');
    input.id = 'desktop-smoke-file';
    input.type = 'file';
    input.hidden = true;
    document.body.append(input);
  });
  await page.locator('#desktop-smoke-file').setInputFiles(dropFile);
  await page.evaluate(() => {
    const input = document.getElementById('desktop-smoke-file');
    const transfer = new DataTransfer();
    transfer.items.add(input.files[0]);
    document.querySelector('.app-shell').dispatchEvent(new DragEvent('drop',{
      dataTransfer:transfer,bubbles:true,cancelable:true,
    }));
    input.remove();
  });
  await page.waitForFunction(async ({dropName,dropSource}) => {
    const response = await fetch('/api/projects');
    return (await response.json()).some(project => project.files.some(file => file.name===dropName && file.source===dropSource));
  },{dropName,dropSource});

  console.log('Verified Windows renderer, native controls, packaged runtime, encrypted Keychain, and JavaScript drop import.');
} catch (error) {
  if (logs) console.error(logs);
  throw error;
} finally {
  await browser?.close().catch(() => {});
  if (!spawnError && app.exitCode===null) {
    const exited = once(app,'exit');
    app.kill();
    await Promise.race([exited,delay(2500)]);
  }
  await rm(profile,{recursive:true,force:true,maxRetries:8,retryDelay:150});
}
