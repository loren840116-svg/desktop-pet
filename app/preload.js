const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('petBridge', {
  setCapture: (on) => ipcRenderer.send('capture', on),
  quit: () => ipcRenderer.send('quit'),
  onCommand: (fn) => ipcRenderer.on('cmd', (_e, c) => fn(c)),
  // auto-update: main says a new version is downloaded; the game calls applyUpdate() at a calm moment
  onUpdateReady: (fn) => ipcRenderer.on('update-ready', (_e, v) => fn(v)),
  applyUpdate: () => ipcRenderer.send('apply-update'),
  version: () => ipcRenderer.invoke('version'),
});
