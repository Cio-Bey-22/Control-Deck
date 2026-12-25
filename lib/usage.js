'use strict';
// How long each program was used today and in the last days. Only counts while there is a "Bilgisayar süresi" tile on
// some page (putting it there is the yes), only keeps the program's name and seconds, and only on this PC.
const fs = require('fs');

const LOOK = 5000;
const DAYS = 14;
const IDLE = 300; // seconds without mouse and keyboard after which nobody is there (a film counts for five minutes)
const NOT = new Set(['', 'lockapp', 'logonui', 'screenclippinghost', 'searchhost', 'shellexperiencehost', 'startmenuexperiencehost']);

const two = (n) => String(n).padStart(2, '0');
const dayOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

class Usage {
  /** file: where the counts are kept; playing: () -> does music or a film play (then an untouched PC still counts). */
  constructor({ file, ask, playing, now }) {
    Object.assign(this, { file, ask, playing: playing || (() => false), now: now || (() => new Date()) });
    this.timer = null;
    this.busy = false;
    this.at = 0;
    this.dirty = 0;
    this.data = null; // { days: { "2026-12-25": { exe: seconds } }, names: { exe: name } }
  }

  read() {
    if (this.data) return this.data;
    let d = null;
    try { d = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch (e) { /* nothing counted so far */ }
    this.data = { days: (d && d.days) || {}, names: (d && d.names) || {} };
    return this.data;
  }

  setOn(on) {
    if (on && !this.timer) {
      this.at = Date.now();
      this.timer = setInterval(() => this.look(), LOOK);
      if (this.timer.unref) this.timer.unref();
    } else if (!on && this.timer) { clearInterval(this.timer); this.timer = null; this.write(); }
  }

  async look() {
    if (this.busy) return;
    this.busy = true;
    try {
      const r = await this.ask({ cmd: 'desk', op: 'use' }, 5000);
      const t = Date.now();
      // the PC slept, or the look took long: at most two steps are counted
      const sec = Math.min(2 * LOOK, t - this.at) / 1000;
      this.at = t;
      this.count(r, sec);
    } catch (e) { this.at = Date.now(); } finally { this.busy = false; }
  }

  count(r, sec) {
    const exe = String((r && r.exe) || '').toLowerCase();
    if (!r || NOT.has(exe) || (r.idle > IDLE && !this.playing())) return;
    const d = this.read();
    const key = dayOf(this.now());
    const day = d.days[key] || (d.days[key] = {});
    day[exe] = (day[exe] || 0) + sec;
    const name = String(r.name || '').slice(0, 60);
    d.names[exe] = name && name.length <= 40 ? name : r.exe;
    for (const k of Object.keys(d.days).sort().slice(0, -DAYS)) delete d.days[k];
    if (++this.dirty >= 12) this.write(); // about once a minute
  }

  write() {
    if (!this.dirty) return;
    this.dirty = 0;
    try {
      fs.writeFileSync(this.file + '.yeni', JSON.stringify(this.data));
      fs.renameSync(this.file + '.yeni', this.file);
    } catch (e) { /* the next minute */ }
  }

  clear() {
    this.data = { days: {}, names: {} };
    this.dirty = 0;
    try { fs.unlinkSync(this.file); } catch (e) { /* there was none */ }
  }

  /** For the tile: today and the last seven days, with the programs used most. */
  summary() {
    const d = this.read();
    const now = this.now();
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const v = d.days[dayOf(at)] || {};
      days.push({ d: at.getDay(), s: Math.round(Object.values(v).reduce((a, b) => a + b, 0)), v });
    }
    const top = (list) => {
      const sum = {};
      for (const x of list) for (const [k, s] of Object.entries(x.v)) sum[k] = (sum[k] || 0) + s;
      return Object.entries(sum).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, s]) => ({ n: d.names[k] || k, s: Math.round(s) }));
    };
    return { days: days.map(({ d: day, s }) => ({ d: day, s })), today: top(days.slice(-1)), week: top(days) };
  }

  stop() { this.setOn(false); }
}

module.exports = { Usage };
