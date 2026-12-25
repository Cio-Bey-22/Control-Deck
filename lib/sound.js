'use strict';
// Sound things that need a memory between presses: the emergency mute (and what to turn back on afterwards),
// push-to-talk, sound profiles, and the sliders of the sound tiles (while a slider moves only the newest value is sent).
const { EventEmitter } = require('events');

const PTT_LEASE = 3000;  // the panel says "still held" every second; without it the microphone goes back after 3 s
const PTT_MAX = 60000;   // and after a minute in any case
const NAME_MAX = 40;

class Sound extends EventEmitter {
  /** helper: the PowerShell helper; store: { get() -> profiles, set(profiles) } (kept in ayarlar.json on this PC). */
  constructor(helper, store) {
    super();
    this.helper = helper;
    this.store = store;
    this.micsBefore = null; // [ids] of the microphones that were on before "microphones off"
    this.panicked = null; // { outputs: [ids], inputs: [ids] } that were on before the emergency mute
    this.ptt = null;      // the push-to-talk button being held: { key, prev, lease, max, ready }
    this.sets = new Map(); // slider -> { running, next }
    this.real = (app, volume) => volume; // a program's own volume (deck.js: lib/duck.js knows better while somebody talks)
  }

  get panicOn() { return !!this.panicked; }
  get micsOffOn() { return !!this.micsBefore; }

  // ---------- microphones off (the speakers stay on) ----------

  async micsOff() {
    const r = await this.audio({ op: 'panic', inputs: true });
    const old = this.micsBefore || [];
    this.micsBefore = old.concat(((r && r.inputs) || []).filter((id) => !old.includes(id)));
    this.emit('change');
  }

  async micsOn() {
    // nothing remembered (Control Deck restarted in between): only the default microphone comes back
    if (!this.micsBefore) await this.audio({ op: 'mic', state: 0 });
    else await this.audio({ op: 'unmute', outputs: [], inputs: this.micsBefore });
    this.micsBefore = null;
    this.emit('change');
  }

  audio(cmd, timeout) { return this.helper.send(Object.assign({ cmd: 'audio' }, cmd), timeout); }

  // ---------- emergency mute ----------

  /** Every speaker and microphone muted; remembers which ones were on. */
  async panic() {
    const r = await this.audio({ op: 'panic' });
    const before = this.panicked || { outputs: [], inputs: [] };
    const add = (list, more) => list.concat((more || []).filter((id) => !list.includes(id)));
    this.panicked = { outputs: add(before.outputs, r && r.outputs), inputs: add(before.inputs, r && r.inputs) };
    this.emit('change');
  }

  /** Turns back on only what the emergency mute turned off. */
  async unpanic() {
    const p = this.panicked;
    // nothing remembered (Control Deck restarted in between): the speakers come back, microphones stay as they are
    if (!p) await this.audio({ op: 'endpoint', flow: 'output', id: '', level: -1, mute: 0 });
    else await this.audio({ op: 'unmute', outputs: p.outputs, inputs: p.inputs });
    this.panicked = null;
    this.emit('change');
  }

  // ---------- push-to-talk ----------

  /** The button went down: the microphone is turned on (if it was muted) until it comes up. key: which button. */
  pttDown(key) {
    if (this.ptt && this.ptt.key === key) { this.pttAlive(key); return this.ptt.ready; }
    const before = this.ptt ? this.pttUp(this.ptt.key) : Promise.resolve();
    const p = { key, prev: false, lease: null, max: null, ready: null };
    this.ptt = p;
    p.max = setTimeout(() => this.pttUp(key, 'max').catch(() => {}), PTT_MAX);
    this.pttAlive(key);
    p.ready = before.then(() => this.audio({ op: 'state' })).then((st) => {
      p.prev = !!(st && st.mic === true);
      if (p.prev) return this.audio({ op: 'mic', state: 0 });
    });
    return p.ready;
  }

  /** "Still held" from the panel. False when this button is not held (any more). */
  pttAlive(key) {
    const p = this.ptt;
    if (!p || p.key !== key) return false;
    clearTimeout(p.lease);
    p.lease = setTimeout(() => this.pttUp(key, 'lost').catch(() => {}), PTT_LEASE);
    return true;
  }

  /** The button came up (or the panel went quiet, or a minute passed): the microphone goes back the way it was. */
  async pttUp(key, why) {
    const p = this.ptt;
    if (!p || p.key !== key) return;
    this.ptt = null;
    clearTimeout(p.lease);
    clearTimeout(p.max);
    try { await p.ready; } catch (e) { return; } // the microphone was never turned on
    if (p.prev) await this.audio({ op: 'mic', state: 1 });
    if (why) this.emit('ptt-end', key, why);
  }

  // ---------- sliders ----------

  /** One slider change. While one is on its way only the newest waiting value is kept, so a fast drag never lags behind. */
  set(key, cmd) {
    let s = this.sets.get(key);
    if (!s) { s = { running: false, next: null }; this.sets.set(key, s); }
    if (s.running) { s.next = cmd; return Promise.resolve(null); }
    s.running = true;
    const run = (c) => this.audio(c).finally(() => {
      const n = s.next;
      s.next = null;
      if (n) run(n).catch(() => {});
      else { s.running = false; this.sets.delete(key); }
    });
    return run(cmd);
  }

  // ---------- profiles ----------

  profiles() {
    const p = this.store.get();
    return p && typeof p === 'object' && !Array.isArray(p) ? p : {};
  }

  static cleanName(name) {
    const n = String(name || '').trim().replace(/\s+/g, ' ');
    if (!n) throw new Error('Profile bir ad ver (örn. Oyun)');
    if (n.length > NAME_MAX) throw new Error(`Profil adı en fazla ${NAME_MAX} karakter olabilir`);
    return n;
  }

  /** Saves how the sound is now: default speaker and microphone with their volume, and every program's volume. */
  async saveProfile(name) {
    const key = Sound.cleanName(name);
    const snap = await this.audio({ op: 'snapshot' }, 15000);
    const def = (list) => {
      const d = (list || []).find((x) => x.default);
      return d ? { id: d.id, name: d.name, volume: d.volume, muted: !!d.muted } : null;
    };
    const profile = { output: def(snap.outputs), input: def(snap.inputs), apps: {}, saved: new Date().toISOString() };
    // a program that is only quiet because somebody talks right now (lib/duck.js) is saved with its own volume
    for (const a of snap.apps || []) profile.apps[a.app] = { title: a.title || a.app, volume: this.real(a.app, a.volume), muted: !!a.muted };
    this.store.set(Object.assign({}, this.profiles(), { [key]: profile }));
    return profile;
  }

  removeProfile(name) {
    const all = Object.assign({}, this.profiles());
    delete all[name];
    this.store.set(all);
  }

  renameProfile(from, to) {
    const all = this.profiles();
    const key = Sound.cleanName(to);
    if (!all[from]) throw new Error('Böyle bir profil yok');
    if (key !== from && all[key]) throw new Error(`"${key}" adlı bir profil zaten var`);
    const out = {};
    for (const k of Object.keys(all)) out[k === from ? key : k] = all[k];
    this.store.set(out);
  }

  /** Brings a saved profile back. Programs that are not running now are skipped; a missing device is reported. */
  async applyProfile(name) {
    const all = this.profiles();
    const p = all[name] || all[Object.keys(all).find((k) => k.toLocaleLowerCase('tr') === String(name).toLocaleLowerCase('tr'))];
    if (!p) throw new Error(`"${name}" adlı ses profili yok (Ayarlar → Ses profilleri)`);
    const missed = [];
    for (const [flow, d] of [['output', p.output], ['input', p.input]]) {
      if (!d) continue;
      try {
        await this.audio({ op: 'default', flow, id: d.id, name: d.name });
        await this.audio({ op: 'endpoint', flow, id: '', level: d.volume, mute: d.muted ? 1 : 0 });
      } catch (e) {
        missed.push(d.name);
      }
    }
    for (const app of Object.keys(p.apps || {})) {
      const v = p.apps[app];
      try { await this.audio({ op: 'appset', app, level: v.volume, mute: v.muted ? 1 : 0 }); } catch (e) { /* not running now */ }
    }
    if (missed.length) throw new Error('Profil uygulandı ama bu aygıt bulunamadı: ' + missed.join(', '));
  }

  /** Closing: a push-to-talk still held gives the microphone back. Returns a promise only when there is something to wait for. */
  stop() {
    return this.ptt ? this.pttUp(this.ptt.key).catch(() => {}) : null;
  }
}

module.exports = { Sound };
