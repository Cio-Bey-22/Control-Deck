'use strict';
// Sees the screen and hears the sound of this PC through a hidden window, for the tiles that show it on the tablet.
// Nothing runs until a tile on an open page asks, and everything stops a few seconds after the last question.
const { BrowserWindow, desktopCapturer, ipcMain, screen, session } = require('electron');
const path = require('path');

const CLOSE_AFTER = 30000; // the empty window
const FRAME_WAIT = 4000;   // a screen where nothing moves sends its last picture again after this long

class Capture {
  constructor() {
    this.win = null;
    this.ready = null;
    this.idle = null;
    this.pick = null;        // which screen the page's next question is about
    this.queue = Promise.resolve();
    this.screensNow = new Map(); // screen number, or 'w' + window handle -> { n, buf, at, wait: [fn], w, fps, jq, asks, on }
    this.count = 0;          // every picture has a number of its own, also after a screen was stopped and started again
    this.listeners = new Set();  // fn(Buffer): 16-bit stereo sound, 48000 a second
    this.specUntil = 0;
    this.onSpectrum = () => {};
    this.sound = '';         // what the page was told: '', 'on'
    this.timer = null;
    this.error = '';
    ipcMain.on('capture:data', (e, type, a, b) => {
      if (!this.win || this.win.isDestroyed() || e.sender !== this.win.webContents) return;
      if (type === 'frame') this.gotFrame(a, Buffer.from(b));
      else if (type === 'pcm') { const buf = Buffer.from(a); for (const fn of this.listeners) fn(buf); }
      else if (type === 'spec') { if (Date.now() < this.specUntil) this.onSpectrum(String(a)); }
      else if (type === 'end') { const s = this.screensNow.get(a); if (s) s.on = false; }
      else if (type === 'sound-end') this.sound = '';
    });
  }

  window() {
    clearTimeout(this.idle);
    this.idle = null;
    if (this.win && !this.win.isDestroyed()) return this.ready;
    const ses = session.fromPartition('deck-capture'); // only this window may see the screen
    ses.setPermissionRequestHandler((wc, what, ok) => ok(what === 'media' || what === 'display-capture'));
    ses.setDisplayMediaRequestHandler((req, answer) => {
      const one = /^w(\d+)$/.exec(String((this.pick || {}).screen));
      if (one) { answer({ video: { id: `window:${one[1]}:0`, name: 'pencere' } }); return; }
      desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }).then((list) => {
        const p = this.pick || {};
        const source = list[p.screen || 0] || list[0];
        if (!source) { answer({}); return; }
        answer(p.sound ? { video: source, audio: 'loopback' } : { video: source });
      }, () => answer({}));
    });
    this.win = new BrowserWindow({
      show: false, width: 200, height: 100, skipTaskbar: true,
      webPreferences: { preload: path.join(__dirname, 'capture-preload.js'), session: ses, contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' },
    });
    this.win.webContents.on('will-navigate', (e) => e.preventDefault());
    this.win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    this.win.webContents.on('render-process-gone', () => this.close());
    this.ready = this.win.loadFile(path.join(__dirname, 'capture.html'));
    return this.ready;
  }

  /** Runs one of the page's functions as if the user had clicked (asking for the screen needs that). One after another. */
  run(code, pick) {
    const job = this.queue.then(async () => {
      await this.window();
      this.pick = pick || null;
      return this.win.webContents.executeJavaScript(code, true);
    });
    this.queue = job.catch(() => {});
    return job;
  }

  tick() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      const now = Date.now();
      for (const [i, s] of this.screensNow) {
        if (now - s.at < 6000) continue;
        this.screensNow.delete(i);
        this.run(`stopScreen(${JSON.stringify(i)})`).catch(() => {});
      }
      this.syncSound();
      if (this.screensNow.size || this.sound) return;
      clearInterval(this.timer);
      this.timer = null;
      if (this.win && !this.idle) this.idle = setTimeout(() => this.close(), CLOSE_AFTER);
    }, 1000);
    if (this.timer.unref) this.timer.unref();
  }

  // ---------- the screen ----------

  async screens() {
    const list = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
    return list.length;
  }

  /** Where a monitor is, in real pixels: { x, y, w, h }. */
  async place(i) {
    const list = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
    const id = String((list[i] || list[0] || {}).display_id || '');
    const d = screen.getAllDisplays().find((x) => String(x.id) === id) || screen.getPrimaryDisplay();
    const r = screen.dipToScreenRect(null, d.bounds);
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  }

  gotFrame(i, buf) {
    const s = this.screensNow.get(i);
    if (!s) return;
    s.n = ++this.count;
    s.buf = buf;
    const wait = s.wait;
    s.wait = [];
    for (const fn of wait) fn();
  }

  /** The picture after number `after` of a screen (0: the first one): { n, buf, waited }. q: { w, fps, jq } how wide, how many a second, how fine. */
  async frame(i, q, after) {
    let s = this.screensNow.get(i);
    if (!s) { s = { n: 0, buf: null, at: 0, wait: [], w: 0, fps: 0, jq: 0, asks: new Map(), on: false }; this.screensNow.set(i, s); }
    const now = s.at = Date.now();
    this.tick();
    // two devices may look at the same screen: the picture is as good as the better one needs
    s.asks.set(q.w, { q, at: now });
    let best = q;
    for (const [k, a] of s.asks) { if (now - a.at > 3000) s.asks.delete(k); else if (a.q.w > best.w) best = a.q; }
    if (!s.on || best.w !== s.w || best.fps !== s.fps || best.jq !== s.jq) {
      s.on = true;
      s.w = best.w;
      s.fps = best.fps;
      s.jq = best.jq;
      this.run(`startScreen(${JSON.stringify(i)}, ${s.w}, ${s.fps}, ${s.jq})`, { screen: i }).then((ok) => { if (!ok) { s.on = false; s.failed = true; } }, () => { s.on = false; s.failed = true; });
    }
    if (s.n <= after || !s.buf) {
      await new Promise((ok) => { const t = setTimeout(ok, FRAME_WAIT); s.wait.push(() => { clearTimeout(t); ok(); }); });
    }
    s.at = Date.now();
    if (!s.buf) throw new Error('Ekran görüntüsü alınamadı');
    return { n: s.n, buf: s.buf, waited: s.at - now };
  }

  // ---------- the sound ----------

  syncSound() {
    const want = [this.listeners.size ? 'pcm' : '', Date.now() < this.specUntil ? 'spec' : ''].filter(Boolean).join('+');
    if (want === this.sound) return;
    this.sound = want;
    this.run(`sound(${JSON.stringify(want)})`, { sound: true }).then((r) => { this.error = r || ''; }, (e) => { this.error = e.message; });
  }

  /** The moving bars, for the next few seconds. */
  spectrum(ms) { this.specUntil = Date.now() + ms; this.tick(); this.syncSound(); }

  /** fn gets the sound from now on; returns the function that ends it. */
  listen(fn) {
    this.listeners.add(fn);
    this.tick();
    this.syncSound();
    return () => { this.listeners.delete(fn); this.syncSound(); };
  }

  close() {
    clearInterval(this.timer);
    clearTimeout(this.idle);
    this.timer = null;
    this.idle = null;
    this.sound = '';
    this.queue = Promise.resolve();
    for (const s of this.screensNow.values()) for (const fn of s.wait) fn();
    this.screensNow.clear();
    if (this.win && !this.win.isDestroyed()) this.win.destroy();
    this.win = null;
  }
}

module.exports = { Capture };
