'use strict';
// Tiles for using the PC from the tablet: trackpad, keyboard, clipboard history, programs, a command's output, monitor
// brightness, the music sleep timer, and what scripts send in (values and notifications).
const { execFile } = require('child_process');
const { text, oneOf, int, bad, ownId } = require('./tileutil');

// what the keyboard tile may press (the names of lib/actions.js KEYS)
const KEY_COMBOS = {
  enter: [0x0D], esc: [0x1B], tab: [0x09], backspace: [0x08], delete: [0x2E], space: [0x20],
  up: [0x26], down: [0x28], left: [0x25], right: [0x27], home: [0x24], end: [0x23],
  copy: [0x11, 0x43], paste: [0x11, 0x56], cut: [0x11, 0x58], all: [0x11, 0x41], undo: [0x11, 0x5A],
  win: [0x5B], alttab: [0x12, 0x09], altf4: [0x12, 0x73],
};

// programs Windows cannot do without; the list shows them, a tap never closes them
const PROTECTED = new Set(['system', 'idle', 'registry', 'smss', 'csrss', 'wininit', 'winlogon', 'services', 'lsass', 'svchost', 'dwm', 'explorer',
  'fontdrvhost', 'sihost', 'memory compression', 'secure system', 'conhost', 'audiodg', 'control deck', 'powershell', 'lsaiso', 'ctfmon', 'taskhostw']);

const num = (v) => Math.max(-3000, Math.min(3000, Math.round(Number(v) || 0)));

/** A held mouse button is let go by itself when the panel goes quiet (the connection broke in the middle of a drag). */
let dragTimer = null;
function dragLease(ctx, t) {
  clearTimeout(dragTimer);
  dragTimer = t.drag ? setTimeout(() => { t.drag = false; ctx.helper.send({ cmd: 'mouse', op: 'up' }).catch(() => {}); }, 4000) : null;
  if (dragTimer && dragTimer.unref) dragTimer.unref();
}

/** The last ten texts copied on this PC. Only in memory, only while a clipboard tile is on a connected panel. */
class Clips {
  constructor() { this.seq = 0; this.list = []; this.next = 1; }

  async look(ask) {
    const r = await ask({ cmd: 'watch', op: 'clip', known: this.seq }, 5000);
    if (!r || r.seq === this.seq) return;
    this.seq = r.seq;
    if (r.text) this.add(r.text);
  }

  add(t) {
    this.list = [{ id: this.next++, text: t }].concat(this.list.filter((x) => x.text !== t)).slice(0, 10);
  }
}

/** Turns the music down over half a minute, pauses it and puts the volume back. */
class MusicSleep {
  constructor(ctx) { this.ctx = ctx; this.end = 0; this.total = 0; this.timer = null; this.fading = null; }

  start(min) {
    this.cancel();
    this.total = min * 60000;
    this.end = Date.now() + this.total;
    this.timer = setTimeout(() => this.fade().catch((e) => this.ctx.log('✖ Müzik uyku zamanlayıcısı: ' + e.message)), this.total);
  }

  cancel() {
    clearTimeout(this.timer);
    this.timer = null;
    this.end = 0;
    if (this.fading) this.fading.stop = true;
  }

  async fade() {
    const f = { stop: false };
    this.fading = f;
    const vol = (level) => this.ctx.sound.audio({ op: 'endpoint', flow: 'output', id: '', level, mute: -2 });
    const snap = await this.ctx.sound.audio({ op: 'snapshot' }, 15000);
    const out = (snap.outputs || []).find((d) => d.default);
    const was = out ? out.volume : -1;
    try {
      for (let i = 29; i >= 0 && !f.stop && was > 0; i--) {
        await vol(Math.round(was * i / 30));
        await new Promise((r) => setTimeout(r, 1000));
      }
      if (!f.stop) {
        await this.ctx.live.mediaDo('pause').catch(() => {}); // nothing plays any more: fine
        await new Promise((r) => setTimeout(r, 1200));
        this.ctx.log('🌙 Müzik uyku zamanlayıcısı: müzik durduruldu');
      }
    } finally {
      if (was >= 0) await vol(was).catch(() => {});
      this.fading = null;
      this.end = 0;
      this.ctx.bus.emit('any', 'msleep');
    }
  }
}

/** Runs a command line hidden and gives its output. A second cmd inside the first starts with the UTF-8 code page, so
 *  Turkish letters come out right; the command goes through a variable, so the first one does not read its & | > signs. */
function runCommand(command, ms) {
  return new Promise((resolve) => {
    execFile('cmd.exe', ['/d', '/v:on', '/s', '/c', '"chcp 65001>nul & cmd /d /s /c "!DECK_KOMUT!""'],
      { windowsHide: true, timeout: ms, maxBuffer: 1024 * 1024, windowsVerbatimArguments: true, encoding: 'utf8', env: Object.assign({}, process.env, { DECK_KOMUT: command }) }, (err, stdout, stderr) => {
        const out = String(stdout || '').replace(/\r/g, '').trim() || String(stderr || '').replace(/\r/g, '').trim();
        resolve({ out: out.slice(0, 3000), ok: !err, slow: !!(err && err.killed) });
      });
  });
}

const TILES = {
  trackpad: {
    options: (o) => ({ speed: int(o.speed, 1, 5, 3), natural: o.natural !== false }),
    async control(t, { op, value }, ctx) {
      const v = Array.isArray(value) ? value : [0, 0];
      const what = oneOf(op, ['move', 'scroll', 'click', 'rclick', 'mclick', 'down', 'up'], '');
      if (!what) throw bad('Geçersiz istek');
      await ctx.helper.send({ cmd: 'mouse', op: what, x: num(v[0]), y: num(v[1]) }, 4000);
      if (what === 'down') t.drag = true;
      if (what === 'up') t.drag = false;
      dragLease(ctx, t);
    },
  },

  keyboard: {
    options: () => ({}),
    async control(t, { op, key, value }, ctx) {
      if (op === 'text') {
        if (value) await ctx.helper.send({ cmd: 'text', text: text(value, 4000) }, 30000);
        return;
      }
      if (!Object.prototype.hasOwnProperty.call(KEY_COMBOS, key)) throw bad('Geçersiz istek');
      await ctx.helper.send({ cmd: 'keys', vks: KEY_COMBOS[key], hold: 20, scan: false });
    },
  },

  clips: {
    options: (o) => ({ paste: !!o.paste }),
    every: 1200,
    async load(t, ctx) {
      await ctx.clips.look(ctx.ask);
      return { list: ctx.clips.list.map((x) => ({ id: x.id, t: x.text.slice(0, 160).replace(/\s+/g, ' ').trim() })) };
    },
    async control(t, { op, key }, ctx) {
      if (key === 'clear') { ctx.clips.list = []; return undefined; }
      const x = ctx.clips.list.find((y) => String(y.id) === String(key));
      if (!x) throw bad('Bu metin artık listede yok');
      if (op === 'del') { ctx.clips.list = ctx.clips.list.filter((y) => y !== x); return undefined; }
      const r = await ctx.ask({ cmd: 'setclip', text: x.text });
      ctx.clips.seq = r.seq;
      ctx.clips.add(x.text);
      if (t.opt.paste) await ctx.helper.send({ cmd: 'keys', vks: KEY_COMBOS.paste, hold: 20, scan: false });
      return { note: t.opt.paste ? 'Yapıştırıldı ✓' : 'Kopyalandı ✓ (Ctrl+V ile yapıştır)' };
    },
  },

  procs: {
    options: (o) => ({ sort: oneOf(o.sort, ['cpu', 'mem'], 'cpu') }),
    every: 3000,
    async load(t, ctx) {
      const all = await ctx.ask({ cmd: 'watch', op: 'procs' }, 8000);
      const list = all.sort((a, b) => (t.opt.sort === 'mem' ? b.mem - a.mem : b.cpu - a.cpu || b.mem - a.mem)).slice(0, 12);
      t.names = list.map((x) => x.name);
      return { list: list.map((x) => ({ name: x.name, n: x.n, cpu: x.cpu, mem: x.mem, lock: PROTECTED.has(x.name.toLowerCase()) })) };
    },
    async control(t, { key }, ctx) {
      const name = (t.names || []).find((x) => x === key);
      if (!name) throw bad('Bu program artık listede yok');
      if (PROTECTED.has(name.toLowerCase())) throw bad('Bu, Windows\'un kendi parçası; buradan kapatılmaz');
      const n = await ctx.ask({ cmd: 'watch', op: 'kill', name }, 8000);
      if (!n) throw new Error(`${name} kapatılamadı (yönetici olarak çalışıyor olabilir)`);
      ctx.log(`✕ Program kapatıldı: ${name}`);
      return { note: name + ' kapatıldı' };
    },
  },

  cmd: {
    options: (o) => {
      if (!String(o.command || '').trim()) throw new Error('çalıştırılacak komut eksik');
      return { title: text(o.title, 60), every: int(o.every, 2, 86400, 60), size: oneOf(o.size, ['s', 'm', 'l'], 'm') };
    },
    secret: (o) => ({ command: String(o.command).trim().replace(/\s*\r?\n\s*/g, ' & ').slice(0, 2000) }),
    every: (t) => t.opt.every * 1000,
    async load(t) {
      const r = await runCommand(t.secret.command, 20000);
      return r.slow ? { error: 'Komut 20 saniyede bitmedi' } : { out: r.out || (r.ok ? '(çıktı yok)' : 'Komut hata verdi'), ok: r.ok };
    },
    async control(t, { key }) { if (key !== 'now') throw bad('Geçersiz istek'); }, // a tap looks again now
  },

  bright: {
    options: () => ({}),
    every: 30000,
    async load(t, ctx) {
      const list = await ctx.ask({ cmd: 'bright', op: 'get' }, 15000);
      return { list: list.map((m, i) => ({ id: m.id, name: m.name || (list.length > 1 ? `Monitör ${i + 1}` : 'Monitör'), v: m.v })) };
    },
    async control(t, { key, value }, ctx) {
      const m = t.data && t.data.list && t.data.list.find((x) => x.id === key);
      if (!m) throw bad('Bu monitör artık yok');
      // while one change is on its way only the newest value waits: monitors answer slowly
      const v = int(value, 0, 100, 50);
      t.want = Object.assign({}, t.want, { [key]: v });
      if (t.setting) return;
      t.setting = true;
      try {
        while (Object.keys(t.want).length) {
          const id = Object.keys(t.want)[0];
          const level = t.want[id];
          delete t.want[id];
          await ctx.ask({ cmd: 'bright', op: 'set', id, value: level }, 8000);
        }
      } finally { t.setting = false; }
    },
  },

  msleep: {
    options: (o) => {
      const presets = (Array.isArray(o.presets) ? o.presets : []).map((x) => int(x, 1, 600, 0)).filter(Boolean).slice(0, 6);
      return { presets: presets.length ? presets : [15, 30, 45, 60] };
    },
    on: ['msleep'],
    async load(t, ctx) { const m = ctx.musicSleep; return { end: m.end, total: m.total, fading: !!m.fading }; },
    async control(t, { key, value }, ctx) {
      if (key === 'start') ctx.musicSleep.start(int(value, 1, 600, 30));
      else if (key === 'stop') ctx.musicSleep.cancel();
      else throw bad('Geçersiz istek');
      ctx.bus.emit('any', 'msleep');
    },
  },

  // ---------- from scripts (POST /api/push and /api/notify) ----------

  push: {
    options: (o) => {
      const key = text(o.key, 60).trim();
      if (!/^[\w.-]+$/.test(key)) throw new Error('değerin adı eksik (harf, rakam, - ve _ olur)');
      return { key, title: text(o.title, 60), unit: text(o.unit, 12) };
    },
    on: ['push'],
    async load(t, ctx) { return ctx.pushed.get(t.opt.key) || {}; },
  },

  inbox: {
    options: (o) => ({ title: text(o.title, 60) }),
    on: ['inbox'],
    async load(t, ctx) { return { list: ctx.inbox.slice(0, 20) }; },
    async control(t, { key }, ctx) {
      const at = ctx.inbox.findIndex((x) => String(x.id) === String(key));
      if (key === 'clear') ctx.inbox.length = 0;
      else if (at >= 0) ctx.inbox.splice(at, 1);
      ctx.bus.emit('any', 'inbox');
    },
  },
};

module.exports = { TILES, Clips, MusicSleep, runCommand, ownId };
