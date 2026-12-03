'use strict';
// The few things the editor page may ask of the desktop app. The page itself has no Node.js access.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('deckApp', {
  info: () => ipcRenderer.invoke('deck:info'),
  setAutostart: (on) => ipcRenderer.invoke('deck:autostart', !!on),
  checkUpdate: () => ipcRenderer.invoke('deck:check-update'),
  installUpdate: () => ipcRenderer.invoke('deck:install-update'),
  relaunch: () => ipcRenderer.invoke('deck:relaunch'),
  openDataFolder: () => ipcRenderer.invoke('deck:open-data'),
  onUpdate: (fn) => {
    const listener = (e, state) => fn(state);
    ipcRenderer.on('deck:update', listener);
    return () => ipcRenderer.removeListener('deck:update', listener);
  },
});
