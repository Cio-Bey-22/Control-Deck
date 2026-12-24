'use strict';
// What the tiles remember (notes, to-do lists, counters, running timers): kutucuklar.json in the data folder.
const fs = require('fs');

class Store {
  constructor(file) {
    this.file = file;
    this.timer = null;
    this.data = {};
    try { this.data = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch (e) { /* first run, or an unreadable file */ }
  }

  get(key, fallback) { return this.data[key] === undefined ? fallback : this.data[key]; }

  set(key, value) {
    this.data[key] = value;
    if (!this.timer) this.timer = setTimeout(() => this.save(), 400);
  }

  /** Written beside the file first, so a crash in the middle never leaves half a file. */
  save() {
    clearTimeout(this.timer);
    this.timer = null;
    const tmp = this.file + '.yeni';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 1) + '\n');
    fs.renameSync(tmp, this.file);
  }

  stop() { if (this.timer) this.save(); }
}

module.exports = { Store };
