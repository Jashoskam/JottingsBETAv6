const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jottingDesktop', {
  isElectron: true,
  labsResolveKit: payload => ipcRenderer.invoke('labs:resolve-kit',payload),
  labsApps: () => ipcRenderer.invoke('labs:apps'),
  labsFolder: files => ipcRenderer.invoke('labs:folder',files),
  labsRefresh: (token, editor) => ipcRenderer.invoke('labs:refresh',token,editor),
  platform: process.platform,
  arch: process.arch,
  getHostedApiOrigin: () => ipcRenderer.invoke('jotting:hosted-api-origin'),
  appVersion: process.env.npm_package_version || '2.0.0',
  pickVaultDirectory: () => ipcRenderer.invoke('jotting:pick-vault'),
  getSavedVaultDirectory: () => ipcRenderer.invoke('jotting:get-saved-vault'),
  clearSavedVaultDirectory: () => ipcRenderer.invoke('jotting:clear-saved-vault'),
  readVaultFiles: (directoryPath) => ipcRenderer.invoke('jotting:read-vault', directoryPath),
  readRelativeFile: (directoryPath, relativePath) =>
    ipcRenderer.invoke('jotting:read-file', directoryPath, relativePath),
  writeRelativeFile: (directoryPath, relativePath, content) =>
    ipcRenderer.invoke('jotting:write-file', directoryPath, relativePath, content),
  deleteRelativeFile: (directoryPath, relativePath) =>
    ipcRenderer.invoke('jotting:delete-file', directoryPath, relativePath),
  moveRelativeFile: (directoryPath, fromRelativePath, toRelativePath) =>
    ipcRenderer.invoke('jotting:move-file', directoryPath, fromRelativePath, toRelativePath),
  revealVaultInOs: (directoryPath) => ipcRenderer.invoke('jotting:reveal-vault', directoryPath),
  getSystemStats: (directoryPath) => ipcRenderer.invoke('jotting:get-system-stats', directoryPath || null),
  watchVaultDirectory: (directoryPath) => ipcRenderer.invoke('jotting:watch-vault', directoryPath),
  unwatchVaultDirectory: () => ipcRenderer.invoke('jotting:unwatch-vault'),
  onVaultExternalChange: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('jotting:vault-fs-change', listener);
    return () => {
      ipcRenderer.removeListener('jotting:vault-fs-change', listener);
    };
  },
});
