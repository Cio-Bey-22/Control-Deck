'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('deckCapture', {
  tell: (type, a, b) => ipcRenderer.send('capture:data', type, a, b),
});
