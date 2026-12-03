'use strict';
// Logs to the console and to deck.log in the data folder (useful when the app runs in the tray).
const fs = require('fs');

let file = '';
const listeners = new Set();

function setLogFile(path) {
  file = path;
  try {
    if (fs.statSync(file).size > 1024 * 1024) fs.truncateSync(file, 0);
  } catch (e) { /* no log yet */ }
}

function log(msg) {
  const line = `[${new Date().toTimeString().slice(0, 8)}] ${msg}`;
  console.log(line);
  if (file) fs.appendFile(file, line + '\n', () => {});
  for (const fn of listeners) fn(line);
}

const onLog = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

module.exports = { log, setLogFile, onLog };
