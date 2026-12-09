const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('widgetCraftDesktop',{
  platform:process.platform,
  controls:process.platform==='darwin'?'system':'overlay',
  setTheme:theme => ipcRenderer.invoke('widgetcraft:set-theme',theme),
  openScript:() => ipcRenderer.invoke('widgetcraft:open-script'),
  readDroppedScript:async file => {
    const path = webUtils.getPathForFile(file);
    if (!path) throw new Error('Drop a JavaScript file from File Explorer');
    return ipcRenderer.invoke('widgetcraft:drop-script',path);
  },
  saveScript:({name,source}) => ipcRenderer.invoke('widgetcraft:save-script',{name,source}),
  savePng:({name,dataUrl}) => ipcRenderer.invoke('widgetcraft:save-png',{name,dataUrl}),
});
