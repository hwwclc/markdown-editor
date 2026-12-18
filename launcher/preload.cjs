const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('launcher', {
  probe: () => ipcRenderer.invoke('launcher:status'),
  start: () => ipcRenderer.invoke('launcher:start'),
  stop: () => ipcRenderer.invoke('launcher:stop'),
  open: (url) => ipcRenderer.invoke('launcher:open', url),
  onStatus: (callback) => ipcRenderer.on('launcher:status', (_event, status) => callback(status)),
});
