'use strict';
// Automatic volume: while I talk (or somebody talks in my Discord channel) the chosen programs get quieter, and a moment
// after the talking stops they come back. What they were at is written down, so it also comes back after a crash.
const { EventEmitter } = require('events');
const { int, oneOf, ids } = require('./tileutil');

const LOOK = 120;                    // ms between looks at the microphone
const SENSE = { low: 20, mid: 10, high: 5 }; // how loud counts as talking (0-100)
const KEY = 'duck:once';

const clean = (d) => {
  const o = d && typeof d === 'object' ? d : {};
  return {
    on: !!o.on,
    who: oneOf(o.who, ['mic', 'discord', 'both'], 'mic'),
    apps: ids(o.apps, 12).map((a) => a.trim().replace(/\.exe$/i, '')).filter(Boolean),
    to: int(o.to, 0, 90, 30),          // percent of the volume each program had
    sense: oneOf(o.sense, Object.keys(SENSE), 'mid'),
    wait: int(o.wait, 300, 10000, 1500), // ms of silence before the sound comes back
  };
};

class Duck extends EventEmitter {
  /** get / set: the "duck" part of ayarlar.json; makeHelper: a PowerShell of its own, only while this is on;
   *  voice: () -> my Discord channel; store: remembers volumes over a restart. */
  constructor({ get, set, makeHelper, voice, store, log }) {
    super();
    Object.assign(this, { get, set, makeHelper, voice, store, log });
    this.helper = null;
    this.timer = null;
    this.busy = false;
    this.loud = 0;       // looks in a row that heard something
    this.talkedAt = 0;
    this.down = null;    // { app: { was, set } } while the programs are quiet
    this.work = Promise.resolve();
    this.stopped = false;
    this.failed = 0;
  }

  get settings() { return clean(this.get()); }

  audio(cmd) {
    if (!this.helper) this.helper = this.makeHelper();
    return this.helper.send(Object.assign({ cmd: 'audio' }, cmd), 6000);
  }

  /** After start and after every change of the settings. */
  async sync() {
    if (this.stopped) return;
    const left = this.store.get(KEY, null);
    if (left && !this.down) { // Control Deck ended while the programs were quiet
      this.down = left;
      await this.up(true);
    }
    const s = this.settings;
    const run = s.on && s.apps.length > 0;
    if (run && !this.timer) this.timer = setInterval(() => this.look(), LOOK);
    if (!run) {
      clearInterval(this.timer);
      this.timer = null;
      if (this.down) await this.up(true);
      if (this.helper && !this.timer) { this.helper.stop(); this.helper = null; }
    }
    this.emit('change');
  }

  change(patch) {
    this.set(clean(Object.assign({}, this.get(), patch)));
    return this.sync();
  }

  /** The button: 'on', 'off' or 'toggle'. */
  turn(state) {
    const s = this.settings;
    const on = state === 'toggle' ? !s.on : state === 'on';
    if (on && !s.apps.length) throw new Error('Hangi programların kısılacağı seçilmemiş (Ayarlar → Otomatik ses kısma)');
    return this.change({ on });
  }

  async look() {
    if (this.busy) return;
    this.busy = true;
    try {
      const s = this.settings;
      let talking = false;
      if (s.who !== 'mic') {
        const v = this.voice();
        talking = !!(v && v.state === 'in' && (v.members || []).some((m) => m.speaking));
      }
      if (!talking && s.who !== 'discord') {
        // twice in a row: a key or a cough is over sooner
        this.loud = Number(await this.audio({ op: 'talk' })) >= SENSE[s.sense] ? this.loud + 1 : 0;
        talking = this.loud >= (this.down ? 1 : 2);
      }
      this.failed = 0;
      if (talking) {
        this.talkedAt = Date.now();
        if (!this.down) await this.quiet(s);
      } else if (this.down && Date.now() - this.talkedAt > s.wait) await this.up();
    } catch (e) {
      if (++this.failed === 20) this.log('✖ Otomatik ses kısma: ' + e.message);
    } finally { this.busy = false; }
  }

  async quiet(s) {
    const want = s.apps.map((a) => a.toLowerCase());
    const now = (await this.audio({ op: 'apps' })) || [];
    const hit = now.filter((a) => want.includes(a.app.toLowerCase()) && !a.muted && a.volume > 0);
    this.down = {};
    for (const a of hit) this.down[a.app] = { was: a.volume, set: Math.round(a.volume * s.to / 100) };
    if (hit.length) { this.store.set(KEY, this.down); this.store.save(); }
    await this.fade(this.down, (d, f) => d.was + (d.set - d.was) * f, 3);
    this.emit('change');
  }

  /** Back to how it was; a program whose volume the user moved meanwhile stays where it is. */
  async up(fast) {
    const down = this.down;
    if (!down) return;
    const now = Object.keys(down).length ? (await this.audio({ op: 'apps' }).catch(() => null)) || [] : [];
    for (const app of Object.keys(down)) {
      const a = now.find((x) => x.app === app);
      if (a && !a.muted && Math.abs(a.volume - down[app].set) > 2) delete down[app];
    }
    await this.fade(down, (d, f) => d.set + (d.was - d.set) * f, fast ? 1 : 6);
    this.down = null;
    this.loud = 0;
    this.store.set(KEY, undefined);
    this.emit('change');
  }

  async fade(down, level, steps) {
    for (let i = 1; i <= steps; i++) {
      for (const [app, d] of Object.entries(down)) {
        await this.audio({ op: 'appset', app, level: Math.round(level(d, i / steps)), mute: -2 }).catch(() => {}); // closed meanwhile
      }
      if (i < steps) await new Promise((r) => setTimeout(r, 40));
    }
  }

  /** What a program's volume really is while it is held down (for saving a sound profile). */
  real(app, volume) { const d = this.down && this.down[app]; return d ? d.was : volume; }

  /** Closing: the programs get their volume back. A promise only when there is something to wait for. */
  stop() {
    this.stopped = true;
    clearInterval(this.timer);
    this.timer = null;
    const h = this.helper;
    const end = () => { if (h) h.stop(); };
    if (!this.down || !h) { end(); return null; }
    return this.up(true).catch(() => {}).then(end);
  }
}

module.exports = { Duck, cleanDuck: clean };
