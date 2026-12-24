'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('deckPlayer', {
  listen: (fn) => ipcRenderer.on('player:do', (e, m) => fn(m)),
  tell: (m) => ipcRenderer.send('player:state', m),
});
