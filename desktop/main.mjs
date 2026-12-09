import { app, BrowserWindow, dialog, Menu, nativeImage, protocol, safeStorage, session, shell, Tray } from 'electron';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStudioServer } from '../server/index.mjs';
import { registerFileHandlers } from './native-files.mjs';

const scheme = 'widgetcraft';
const studioUrl = `${scheme}://studio/`;
const captions = {
  light:{color:'#eeefeb',symbolColor:'#242a25',height:40},
  dark:{color:'#15171c',symbolColor:'#ecedf2',height:40},
  oled:{color:'#000000',symbolColor:'#ecedf2',height:40},
};
const iconPath = fileURLToPath(new URL('./resources/icon.ico', import.meta.url));

app.setName('WidgetCraft');
app.setAppUserModelId('com.lihfolk.widgetcraft');
if (process.env.STUDIO_USER_DATA) {
  const directory = resolve(process.env.STUDIO_USER_DATA);
  mkdirSync(directory,{recursive:true});
  app.setPath('userData',directory);
}
protocol.registerSchemesAsPrivileged([{
  scheme, privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,stream:true},
}]);

let window;
let tray;
let server;
let quitting = false;

function showWindow() {
  if (!window || window.isDestroyed()) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}

// The private session has a stable origin for localStorage. Only the main process
// can reach the project API on its ephemeral loopback port with the startup token.
function configureSession(desktopSession, loopbackUrl, apiToken) {
  desktopSession.setPermissionCheckHandler(() => false);
  desktopSession.setPermissionRequestHandler((_contents,_permission,callback) => callback(false));
  desktopSession.protocol.handle(scheme, async request => {
    const url = new URL(request.url);
    if (url.protocol!==`${scheme}:` || url.host!=='studio' || url.username || url.password) {
      return new Response(null,{status:403});
    }
    const target = new URL(loopbackUrl);
    target.pathname = url.pathname;
    target.search = url.search;
    const headers = new Headers({'X-WidgetCraft-Session':apiToken});
    const contentType = request.headers.get('Content-Type');
    if (contentType) headers.set('Content-Type',contentType);
    try {
      return await fetch(target,{
        method:request.method,headers,body:request.body,duplex:'half',signal:request.signal,redirect:'manual',
      });
    } catch (error) {
      if (!request.signal.aborted) console.error('WidgetCraft local request failed:',error);
      return new Response(null,{status:502});
    }
  });
}

function nativeVault() {
  if (!safeStorage.isEncryptionAvailable()) return undefined;
  if (process.platform==='linux' && safeStorage.getSelectedStorageBackend()==='basic_text') return undefined;
  return {
    encrypt: value => safeStorage.encryptString(value).toString('base64'),
    decrypt: value => safeStorage.decryptString(Buffer.from(value,'base64')),
  };
}

async function startDesktop() {
  const dataDir = process.env.STUDIO_DATA
    ? resolve(process.env.STUDIO_DATA)
    : join(app.getPath('userData'),'projects');
  const apiToken = randomBytes(32).toString('hex');
  const studio = await startStudioServer({port:0,dataDir,apiToken,vault:nativeVault()});
  server = studio.server;
  const desktopSession = session.fromPartition('persist:widgetcraft');
  configureSession(desktopSession,studio.url,apiToken);

  const overlay = process.platform==='win32' || process.platform==='linux';
  Menu.setApplicationMenu(null);
  window = new BrowserWindow({
    title:'WidgetCraft',icon:iconPath,show:false,width:1440,height:940,minWidth:780,minHeight:560,
    backgroundColor:captions.light.color,titleBarStyle:overlay?'hidden':'default',
    titleBarOverlay:overlay?captions.light:false,autoHideMenuBar:true,
    webPreferences:{
      preload:fileURLToPath(new URL('./preload.cjs',import.meta.url)),
      session:desktopSession,sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true,
    },
  });
  window.webContents.setWindowOpenHandler(({url}) => {
    if (/^https:\/\/scriptable\.app\/docs\/reference\/[a-z]+\/$/.test(url)) {
      void shell.openExternal(url).catch(error => console.error('Could not open Scriptable documentation:',error));
    }
    return {action:'deny'};
  });
  window.webContents.on('will-navigate', event => { if (event.url!==studioUrl) event.preventDefault(); });
  window.webContents.on('will-redirect', event => event.preventDefault());
  window.webContents.on('will-attach-webview', event => event.preventDefault());
  registerFileHandlers(window,studioUrl,theme => {
    if (overlay && typeof theme==='string' && Object.hasOwn(captions,theme)) {
      window.setTitleBarOverlay(captions[theme]);
    }
  });

  tray = new Tray(nativeImage.createFromPath(iconPath));
  tray.setToolTip('WidgetCraft');
  tray.setContextMenu(Menu.buildFromTemplate([
    {label:'Show WidgetCraft',click:showWindow},
    {type:'separator'},
    {label:'Quit WidgetCraft',click:() => app.quit()},
  ]));
  tray.on('click',showWindow);
  window.on('close', event => {
    if (quitting) return;
    event.preventDefault();
    window.hide();
  });
  window.on('session-end', () => { quitting = true; });
  await window.loadURL(studioUrl);
  showWindow();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance',showWindow);
  app.on('activate',showWindow);
  app.on('before-quit',() => { quitting = true; });
  app.on('will-quit',() => {
    tray?.destroy();
    server?.close();
  });
  app.whenReady().then(startDesktop).catch(error => {
    console.error(error);
    dialog.showErrorBox('WidgetCraft could not start',error.message);
    app.exit(1);
  });
}
