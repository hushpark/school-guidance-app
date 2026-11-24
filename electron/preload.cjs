const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electron', {
  startExternalTunnel: () => ipcRenderer.invoke('start-external-tunnel'),
  setTunnelMode: (mode) => ipcRenderer.invoke('set-tunnel-mode', mode),
  getTunnelStatus: () => ipcRenderer.invoke('get-tunnel-status'),
  getDbConfig: () => ipcRenderer.invoke('get-db-config'),
  saveDbConfig: (config) => ipcRenderer.invoke('save-db-config', config),
  movePhoto: (studentId, toAbsent) => ipcRenderer.invoke('move-photo', { studentId, toAbsent }),
});