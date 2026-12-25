'use strict';
// One program on the tablet, like a second monitor: its window is filmed by app/capture.js, taps go straight to that
// window (the mouse on the desk stays where it is), and while somebody looks the window can live beside the screen,
// on the tablet only (when the tile says so). It comes back as soon as somebody at the PC wants it (a click in the taskbar,
// Alt+Tab), when the tile no longer asks for it, a minute after the last look, when the app closes, and after a crash.
const { bad } = require('./tileutil');

const KEY = 'mirror:once';   // the windows that are away right now: { exe: { h, was } }
const LOOK_EVERY = 1500;     // ms: how long the answer to "where is its window" is good
const BACK_AFTER = 60000;    // nobody looks any more
const OWN_TAP = 4000;       // a window that comes to the front this soon after a tap on the tablet did so by itself
const NEW_VISIT = 10000;     // a window brought back by hand stays until the page was left for this long

class Mirror {
  /** ask: a question to the PowerShell helper; capture: app/capture.js or null; changed: tells the tiles. */
  constructor({ ask, store, capture, changed, log }) {
    Object.assign(this, { ask, store, capture, changed, log });
    this.all = new Map(); // exe in small letters -> { exe, win, at, asking, was, kept, seen, moving, hand, front, tapped }
    this.timer = null;
  }

  of(exe) {
    const k = exe.toLowerCase();
    let s = this.all.get(k);
    if (!s) { s = { exe, win: null, at: 0, asking: null, was: null, kept: false, seen: 0, moving: null, hand: false, front: false, tapped: 0 }; this.all.set(k, s); }
    return s;
  }

  /** The window of a program now: { h, title, min, front, w, hh } or null. */
  find(exe, fresh) {
    const s = this.of(exe);
    if (!fresh && Date.now() - s.at < LOOK_EVERY) return Promise.resolve(s.win);
    if (!s.asking) {
      s.asking = this.ask({ cmd: 'desk', op: 'find', exe: s.exe, h: s.win ? s.win.h : 0 }, 15000).then((w) => {
        if (s.was && (!w || w.h !== s.win.h)) { s.was = null; this.keep(); } // closed while it was away
        s.win = w || null;
        s.at = Date.now();
        this.wanted(s);
        return s.win;
      }).finally(() => { s.asking = null; });
    }
    return s.asking;
  }

  /** Somebody at the PC called a window that is on the tablet: it was not in front and now is, or it was in front and got minimized. */
  wanted(s) {
    const w = s.win;
    const came = !!(w && (w.min || (w.front && !s.front))) && Date.now() - s.tapped > OWN_TAP;
    s.front = !!(w && w.front);
    if (came && s.was && !s.moving) this.give(s.exe, true).catch((e) => this.log('✖ Pencere geri getirilemedi: ' + e.message));
  }

  async need(exe) {
    const w = await this.find(exe);
    if (!w) throw bad('Program açık değil');
    return w;
  }

  state(exe) { const s = this.of(exe); return { app: exe, title: s.win ? s.win.title.slice(0, 120) : '', away: !!s.was, min: !!(s.win && s.win.min) }; }

  /** The next picture. view: { panel, w, h } of the device that looks; away: the window should leave the screen meanwhile. */
  async frame(exe, away, q, after, view) {
    const s = this.of(exe);
    const now = Date.now();
    if (now - s.seen > NEW_VISIT) s.kept = false;
    if (view.panel) s.seen = now; // the app's own preview neither takes the window away nor keeps it there
    const w = await this.need(exe);
    if (view.panel && away && !s.was && !s.kept) await this.take(exe, view);
    else if (w.min) throw bad('Pencere küçültülmüş. Açmak için dokun');
    const f = await this.capture.frame('w' + w.h, q, after);
    if (view.panel) s.seen = Date.now();
    return f;
  }

  /** The window leaves the screen; from now on it is on the tablet only. */
  take(exe, view) {
    const s = this.of(exe);
    if (s.moving) return s.moving;
    if (s.was) return Promise.resolve();
    s.moving = (async () => {
      const w = await this.need(exe);
      const was = await this.ask({ cmd: 'desk', op: 'away', h: w.h, w: view.w, hh: view.h }, 15000);
      s.was = was;
      s.front = !!w.front;
      s.kept = false;
      s.at = 0;
      s.seen = Date.now();
      this.keep();
      this.log(`📲 ${exe} tablete geçti`);
      if (!this.timer) { this.timer = setInterval(() => this.look(), 1500); if (this.timer.unref) this.timer.unref(); }
    })().finally(() => { s.moving = null; this.changed(); });
    return s.moving;
  }

  /** Back to the screen. kept: by hand, so it stays there although somebody still looks. */
  async give(exe, kept) {
    const s = this.of(exe);
    if (s.moving) await s.moving.catch(() => {});
    s.kept = !!kept;
    s.hand = false;
    if (!s.was) return;
    const was = s.was;
    s.was = null;
    s.at = 0;
    try { await this.back(s.win.h, was); } catch (e) { s.was = was; throw e; }
    this.keep();
    this.log(`🖥️ ${exe} ekrana geri geldi`);
    this.changed();
  }

  back(h, was) { return this.ask(Object.assign({ cmd: 'desk', op: 'back', h }, was), 8000); }

  look() {
    let any = false;
    for (const s of this.all.values()) {
      if (!s.was) continue;
      any = true;
      if (Date.now() - s.seen > BACK_AFTER) this.give(s.exe).catch((e) => this.log('✖ Pencere geri getirilemedi: ' + e.message));
      else this.find(s.exe).catch(() => {}); // does somebody at the PC want it?
    }
    if (!any) { clearInterval(this.timer); this.timer = null; }
  }

  /** The names of the programs that are on the tablet only. */
  gone() { return [...this.all.values()].filter((s) => s.was).map((s) => s.exe); }

  /** All of them back to the screen, now. */
  home() { return Promise.all(this.gone().map((exe) => this.give(exe, true))); }

  /** The buttons changed. list: [{ app, away }] of the tiles that show a program: a window nobody asks for any more comes back at once. */
  only(list) {
    for (const s of this.all.values()) {
      if (!s.was) continue;
      const mine = list.filter((x) => x.app.toLowerCase() === s.exe.toLowerCase());
      if (mine.some((x) => x.away) || (mine.length && s.hand)) continue;
      this.give(s.exe).catch((e) => this.log('✖ Pencere geri getirilemedi: ' + e.message));
    }
  }

  keep() {
    const out = {};
    for (const s of this.all.values()) if (s.was) out[s.exe] = { h: s.win.h, was: s.was };
    this.store.set(KEY, Object.keys(out).length ? out : undefined);
    this.store.save();
  }

  /** The last run ended without bringing them back. */
  async start() {
    const left = this.store.get(KEY, null);
    if (!left || typeof left !== 'object') return;
    for (const [exe, x] of Object.entries(left)) {
      const w = await this.ask({ cmd: 'desk', op: 'find', exe, h: x.h }, 15000).catch(() => null);
      if (w && w.h === x.h) await this.back(x.h, x.was).catch(() => {});
    }
    this.store.set(KEY, undefined);
  }

  // ---------- fingers ----------

  async tap(exe, what, x, y, roll, mouse) {
    const w = await this.need(exe);
    if (w.min) throw bad('Pencere küçültülmüş. Açmak için dokun');
    this.of(exe).tapped = Date.now();
    await this.ask({ cmd: 'desk', op: 'tap', h: w.h, what, x, y, roll, mouse: mouse && !this.of(exe).was }, 6000);
  }

  async type(exe, text, enter) { this.of(exe).tapped = Date.now(); await this.ask({ cmd: 'desk', op: 'type', h: (await this.need(exe)).h, text, enter }, 10000); }

  async wake(exe) {
    const w = await this.find(exe, true);
    if (!w) throw bad('Program açık değil');
    this.of(exe).tapped = Date.now();
    await this.ask({ cmd: 'desk', op: 'wake', h: w.h }, 6000);
    this.of(exe).at = 0;
  }

  /** Closing: every window comes back. A promise only when there is something to wait for. */
  stop() {
    clearInterval(this.timer);
    this.timer = null;
    const out = [...this.all.values()].filter((s) => s.was || s.moving).map((s) => this.give(s.exe).catch(() => {}));
    return out.length ? Promise.all(out) : null;
  }
}

module.exports = { Mirror };
