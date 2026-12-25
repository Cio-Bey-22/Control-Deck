'use strict';
// Plays sound files and radio streams on this PC through a hidden window: Chromium knows all the formats.
// The window opens with the first sound and closes after a minute of silence.
const { BrowserWindow, ipcMain } = require('electron');
const path = require('path');

class Player {
  constructor() {
    this.win = null;
    this.ready = null;
    this.on = new Map(); // id -> { turn, ok, no, timer } of the sounds that play or are about to
    this.turn = 0;
    this.idle = null;
    this.onLost = () => {};
    ipcMain.on('player:state', (e, m) => {
      if (!this.win || e.sender !== this.win.webContents || !m) return;
      const p = this.on.get(m.id);
      if (!p || p.turn !== m.turn) return;
      if (m.state === 'on') { clearTimeout(p.timer); p.ok(); p.started = true; return; }
      this.on.delete(m.id);
      clearTimeout(p.timer);
      if (m.state === 'error') { if (p.started) this.onLost(m.id); else p.no(new Error('Ses çalınamadı')); }
      this.rest();
    });
  }

  window() {
    clearTimeout(this.idle);
    if (this.win && !this.win.isDestroyed()) return this.ready;
    this.win = new BrowserWindow({
      show: false, width: 200, height: 100, skipTaskbar: true,
      webPreferences: { preload: path.join(__dirname, 'player-preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' },
    });
    this.win.webContents.on('will-navigate', (e) => e.preventDefault());
    this.win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    this.ready = this.win.loadFile(path.join(__dirname, 'player.html'));
    return this.ready;
  }

  rest() {
    clearTimeout(this.idle);
    if (!this.on.size) this.idle = setTimeout(() => this.close(), 60000);
  }

  send(m) { if (this.win && !this.win.isDestroyed()) this.win.webContents.send('player:do', m); }

  playing(id) { return this.on.has(id); }

  /** { id, url, volume 0-100, live: a radio stream, device: name of the speaker ('': the default one) }; settles when it is heard, or cannot be. */
  async play(m) {
    this.stop(m.id);
    const turn = ++this.turn;
    const p = { turn };
    this.on.set(m.id, p);
    const heard = new Promise((ok, no) => { p.ok = ok; p.no = no; });
    heard.catch(() => {}); // stopped before anyone waited for it
    p.timer = setTimeout(() => { if (this.on.get(m.id) === p) this.stop(m.id); }, 20000);
    await this.window();
    if (this.on.get(m.id) === p) this.send(Object.assign({ do: 'play', turn }, m));
    return heard;
  }

  /** id: one sound; none: every sound file (not the radio). */
  stop(id) {
    for (const [k, p] of [...this.on]) {
      if (id ? k !== id : k === 'radio') continue;
      this.on.delete(k);
      clearTimeout(p.timer);
      if (!p.started) p.no(new Error('Durduruldu'));
    }
    this.send({ do: 'stop', id: id || '' });
    this.rest();
  }

  volume(id, volume) { this.send({ do: 'volume', id, volume }); }

  close() {
    clearTimeout(this.idle);
    if (this.win && !this.win.isDestroyed()) this.win.destroy();
    this.win = null;
    this.on.clear();
  }
}

module.exports = { Player };
