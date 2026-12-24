'use strict';
// The few things the editor page may ask of the desktop app. The page itself has no Node.js access.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('deckApp', {
  info: () => ipcRenderer.invoke('deck:info'),
  setAutostart: (on) => ipcRenderer.invoke('deck:autostart', !!on),
  checkUpdate: () => ipcRenderer.invoke('deck:check-update'),
  installUpdate: () => ipcRenderer.invoke('deck:install-update'),
  relaunch: () => ipcRenderer.invoke('deck:relaunch'),
  pathOf: (file) => { try { return webUtils.getPathForFile(file); } catch (e) { return ''; } }, // where a file the user picked is on the disk
  openDataFolder: () => ipcRenderer.invoke('deck:open-data'),
  onUpdate: (fn) => {
    const listener = (e, state) => fn(state);
    ipcRenderer.on('deck:update', listener);
    return () => ipcRenderer.removeListener('deck:update', listener);
  },
});
