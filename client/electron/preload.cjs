const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jengaUpdater', {
  getVersion: () => ipcRenderer.invoke('updater:get-version'),
  checkForUpdate: () => ipcRenderer.invoke('updater:check'),
  findVersionRelease: (targetVersion) => ipcRenderer.invoke('updater:find-version', targetVersion),
  startUpdate: (downloadUrl) => ipcRenderer.invoke('updater:start', downloadUrl),
  requestPointerLock: () => ipcRenderer.invoke('window:lock-pointer'),
  loadAiLearningData: () => ipcRenderer.invoke('ai:load-data'),
  saveAiLearningData: (jsonStr) => ipcRenderer.invoke('ai:save-data', jsonStr),
  listReplays: () => ipcRenderer.invoke('replays:list'),
  saveReplay: (meta, payloadJson) => ipcRenderer.invoke('replays:save', meta, payloadJson),
  loadReplay: (id) => ipcRenderer.invoke('replays:load', id),
  renameReplay: (id, newName) => ipcRenderer.invoke('replays:rename', id, newName),
  deleteReplay: (id) => ipcRenderer.invoke('replays:delete', id),
  onProgress: (callback) => {
    const listener = (_event, percent) => callback(percent);
    ipcRenderer.on('updater:progress', listener);
    return () => ipcRenderer.removeListener('updater:progress', listener);
  },
  onError: (callback) => {
    const listener = (_event, message) => callback(message);
    ipcRenderer.on('updater:error', listener);
    return () => ipcRenderer.removeListener('updater:error', listener);
  },
});
