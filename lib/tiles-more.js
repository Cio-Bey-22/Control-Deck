'use strict';
// More tiles: left-right balance, an output for every program, batteries, time at the PC, moving bars, the PC's sound
// and screen on the tablet, IP cameras, Spotify, Steam friends, Home Assistant. See tiles.js for how a tile is described.
const { text, oneOf, int, bad } = require('./tileutil');
const { HA_ID } = require('./homeassistant');

const NO_APP = 'Bu kutucuk sadece Control Deck uygulamasında çalışır';
// w: how wide the picture is, jq: how fine the JPEG, steps: how much smaller it may get for a device that cannot keep up
const QUALITY = {
  s: { w: 800, fps: 30, jq: 0.5, steps: [1, 0.8, 0.64] },
  m: { w: 1280, fps: 30, jq: 0.58, steps: [1, 0.8, 0.64, 0.5] },
  l: { w: 1920, fps: 20, jq: 0.68, steps: [1] }, // somebody who wants it sharp gets it sharp
};
const SMOOTH = 55; // ms a picture may take on the device: above 18 a second it looks like moving
const paces = new Map(); // device and tile -> { step, at, wait }

/** The quality for one device. view: { who, took: ms its last pictures took (loading or drawing), px: how many pixels wide it shows them }. */
function pace(q, view, now = Date.now()) {
  const who = String(view.who || '');
  let p = paces.get(who);
  if (!p) {
    if (paces.size > 100) paces.delete(paces.keys().next().value);
    paces.set(who, p = { step: 0, at: now, wait: 8000 });
  }
  const since = now - p.at;
  if (view.took > SMOOTH * 1.25 && p.step < q.steps.length - 1 && since > 1500) {
    if (since < p.wait) p.wait = Math.min(300000, p.wait * 2); // went up too early: next time later
    p.step++; p.at = now;
  } else if (view.took > 0 && view.took < SMOOTH * 0.55 && p.step > 0 && since > p.wait) { p.step--; p.at = now; }
  const wide = q.w * q.steps[Math.min(p.step, q.steps.length - 1)];
  return { w: Math.round(Math.min(wide, view.px ? Math.max(320, Math.ceil(view.px / 64) * 64) : wide)), fps: q.fps, jq: q.jq };
}
const isCamera = (u) => /^(https?|rtsps?):\/\/[^\s"'<>]{3,500}$/i.test(String(u || ''));
/** How big a window should be on that device: its shape, but not too small for a PC program. */
function viewOf(w, h) {
  let a = int(w, 200, 4000, 1024), b = int(h, 200, 4000, 768);
  const k = Math.max(1, 1000 / Math.max(a, b), 600 / Math.min(a, b));
  a = Math.round(a * k); b = Math.round(b * k);
  return { w: Math.min(a, 2200), h: Math.min(b, 1600) };
}
const colorOf = (c) => (/^#[0-9a-f]{6}$/i.test(String(c || '')) ? c : '');

const TILES = {
  // ---------- sound ----------

  balance: {
    options: () => ({}),
    every: 5000,
    load: (t, ctx) => ctx.ask({ cmd: 'audio', op: 'balance' }), // { name, v: -100 (left) .. 100 (right) }
    async control(t, { op, value }, ctx) {
      if (op !== 'vol' && op !== 'mid') throw bad('Geçersiz istek');
      let v = op === 'mid' ? 0 : int(value, 0, 100, 50) * 2 - 100; // the slider goes from 0 (left) to 100 (right)
      if (Math.abs(v) < 5) v = 0; // the middle is easy to hit
      await ctx.sound.set('balance', { op: 'balance', value: v });
    },
  },

  routes: {
    options: () => ({}),
    every: 4000,
    async load(t, ctx) {
      const [apps, devs] = await Promise.all([ctx.ask({ cmd: 'audio', op: 'routes' }), ctx.ask({ cmd: 'audio', op: 'devices', flow: 'output' })]);
      return { apps: (apps || []).filter((a) => a.app.toLowerCase() !== ctx.hiddenApp()), devs: (devs || []).map((d) => ({ id: d.id, name: d.name })) };
    },
    async control(t, { op, key, value }, ctx) {
      if (op !== 'route') throw bad('Geçersiz istek');
      const a = ((t.data && t.data.apps) || []).find((x) => x.app === key);
      if (!a) throw bad('Bu program artık açık değil');
      const d = value ? t.data.devs.find((x) => x.id === value) : { id: '', name: '' };
      if (!d) throw bad('Bu aygıt artık yok');
      await ctx.helper.send({ cmd: 'audio', op: 'route', app: a.app, id: d.id, name: d.name });
      ctx.log(`🔈 ${a.title}: ${d.name || 'varsayılan çıkış'}`);
    },
  },

  spectrum: {
    options: (o) => ({ look: oneOf(o.look, ['bars', 'mirror', 'wave'], 'bars'), color: colorOf(o.color) }),
    load: (t, ctx) => (ctx.capture ? { ok: true } : { error: NO_APP }),
    // the panel says every few seconds that the tile is on the screen; the bars move only that long
    control(t, { op }, ctx) {
      if (op !== 'watch' || !ctx.capture) throw bad('Geçersiz istek');
      ctx.capture.spectrum(9000);
    },
  },

  listen: {
    options: () => ({}),
    load: (t, ctx) => (ctx.capture ? { ok: true } : { error: NO_APP }),
  },

  // ---------- pictures ----------

  screen: {
    options: (o) => {
      if (o.app === '') throw new Error('hangi programın görüneceği seçilmemiş');
      return { screen: int(o.screen, 0, 8, 0), q: oneOf(o.q, Object.keys(QUALITY), 'm'), fit: oneOf(o.fit, ['cover', 'contain'], 'contain'), open: o.open === true, // screen 0: a tap goes to the next monitor
      app: text(o.app, 60).replace(/\.exe$/i, ''), touch: oneOf(o.touch, ['bg', 'mouse'], ''), away: !!o.app && o.away === true };
    },
    on: ['mirror'],
    every: 60000,
    load: async (t, ctx) => (!ctx.capture ? { error: NO_APP } : t.opt.app ? ctx.mirror.state(t.opt.app) : { n: await ctx.capture.screens() }),
    async frame(t, ctx, after, which, view) {
      if (!ctx.capture) throw bad(NO_APP);
      if (t.opt.app) return ctx.mirror.frame(t.opt.app, t.opt.away, pace(QUALITY[t.opt.q], view), after, view);
      const n = Math.max(1, (t.data && t.data.n) || 1);
      return ctx.capture.frame(t.opt.screen ? t.opt.screen - 1 : int(which, 0, n - 1, 0), pace(QUALITY[t.opt.q], view), after);
    },
    /** Fingers on the big picture. value: [x, y, roll, screen], x and y from 0 to 1. */
    async control(t, { op, key, value }, ctx) {
      if (!ctx.capture) throw bad(NO_APP);
      const { app, touch } = t.opt;
      if (app && op === 'wake') { await ctx.mirror.wake(app); return undefined; }
      if (app && op === 'away') {
        const v = Array.isArray(value) ? value : [];
        if (v[0]) { ctx.mirror.of(app).hand = true; await ctx.mirror.take(app, viewOf(v[1], v[2])); }
        else await ctx.mirror.give(app, true);
        return undefined;
      }
      if (!touch) throw bad('Bu kutucukta dokunma kapalı');
      if (op === 'type') {
        const words = text(value, 4000);
        if (app) await ctx.mirror.type(app, words, key === 'enter');
        else {
          if (words) await ctx.helper.send({ cmd: 'text', text: words }, 30000);
          if (key === 'enter') await ctx.helper.send({ cmd: 'keys', vks: [13], hold: 20, scan: false });
        }
        return undefined;
      }
      if (!['tap', 'rtap', 'wheel'].includes(op) || !Array.isArray(value)) throw bad('Geçersiz istek');
      const part = (x, lo, hi) => Math.max(lo, Math.min(hi, Number(x) || 0));
      const x = part(value[0], 0, 1), y = part(value[1], 0, 1), roll = part(value[2], -5, 5);
      if (app) { await ctx.mirror.tap(app, op, x, y, roll, touch === 'mouse'); return undefined; }
      const p = await ctx.capture.place(t.opt.screen ? t.opt.screen - 1 : int(value[3], 0, 8, 0));
      await ctx.helper.send({ cmd: 'desk', op: 'point', what: op, x: Math.round(p.x + x * (p.w - 1)), y: Math.round(p.y + y * (p.h - 1)), delta: Math.round(roll * p.h * 1.2) }, 6000);
      return undefined;
    },
  },

  camera: {
    options: (o) => {
      if (!isCamera(o.url)) throw new Error(o.url ? 'kamera adresi http://, https:// ya da rtsp:// ile başlamalı' : 'kamera adresi yazılmamış');
      return { title: text(o.title, 60), fit: oneOf(o.fit, ['cover', 'contain'], 'cover') };
    },
    secret: (o) => ({ url: String(o.url).trim() }),
    frame: (t, ctx, after) => ctx.cameras.frame(t.secret.url, after),
  },

  // ---------- this PC ----------

  battery: {
    options: (o) => ({ low: int(o.low, 0, 50, 15) }), // percent for the warning (0: none)
    every: 60000,
    async load(t, ctx) {
      const list = await ctx.batteries();
      const told = t.told || (t.told = new Set());
      for (const b of list) {
        if (b.on || b.v > t.opt.low + 5) told.delete(b.name);
        else if (t.opt.low && b.v <= t.opt.low && !told.has(b.name)) {
          told.add(b.name);
          ctx.alert({ title: 'Pil azaldı', text: `${b.name}: %${b.v}`, icon: '🪫', color: '#c0392b', sound: 'ding' });
        }
      }
      return { list };
    },
  },

  usage: {
    options: (o) => ({ show: oneOf(o.show, ['today', 'week'], 'today') }),
    on: ['usage'],
    every: 20000,
    load: (t, ctx) => ctx.usage.summary(),
  },

  // ---------- accounts ----------

  spotify: {
    needs: ['media'],
    options: (o) => ({ show: oneOf(o.show, ['queue', 'lists'], 'queue') }),
    on: ['media', 'spotify'],
    every: 15000,
    async load(t, ctx) {
      if (!ctx.spotify.connected) return { setup: true };
      const lists = t.opt.show === 'lists';
      const m = ctx.live.media;
      const song = m && m.title ? m.title : '';
      // every play and pause wakes this tile; Spotify is asked only for a new song, or when some time has passed
      const fresh = t.kept && !t.kept.error && t.keptSong === (lists ? '' : song) && Date.now() - t.keptAt < (lists ? 300000 : 14000);
      if (fresh && !t.redo) return t.kept;
      t.redo = false;
      t.keptSong = lists ? '' : song;
      t.keptAt = Date.now();
      t.kept = lists ? { lists: await ctx.spotify.playlists() } : await ctx.spotify.queue();
      return t.kept;
    },
    async control(t, { op, key, value }, ctx) {
      const d = t.data || {};
      if (op === 'skip') {
        const n = int(value, 1, 20, 1);
        if (!d.list || !d.list[n - 1] || d.list[n - 1].id !== key) throw bad('Sıra değişti, tekrar dokun');
        await ctx.spotify.skip(n);
        t.redo = true;
        await new Promise((r) => setTimeout(r, 600)); // Spotify needs a moment before it tells the new queue
      } else if (op === 'play') {
        const l = (d.lists || []).find((x) => x.uri === key);
        if (!l) throw bad('Bu liste artık yok');
        await ctx.spotify.playList(l.uri);
        ctx.log('▶ Spotify: ' + l.name);
      } else throw bad('Geçersiz istek');
    },
  },

  friends: {
    options: () => ({}),
    on: ['friends'],
    every: 60000,
    load: (t, ctx) => (ctx.friends.key ? ctx.friends.list() : { setup: true }),
    async control(t, { op, key }, ctx) {
      if (op !== 'chat' || !t.data || !(t.data.list || []).some((f) => f.id === key)) throw bad('Geçersiz istek');
      await ctx.helper.send({ cmd: 'open', target: 'steam://friends/message/' + key, args: '', cwd: '', hidden: false });
    },
  },

  ha: {
    options: (o) => {
      const list = (Array.isArray(o.list) ? o.list : []).filter((x) => x && HA_ID.test(String(x.id || ''))).slice(0, 12).map((x) => ({ id: String(x.id), name: text(x.name, 40) }));
      if (!list.length) throw new Error('Home Assistant cihazı seçilmemiş');
      return { list };
    },
    on: ['ha'],
    every: 4000,
    async load(t, ctx) {
      if (!ctx.ha.ready) return { setup: true };
      return { list: await ctx.ha.look(t.opt.list.map((x) => x.id)) };
    },
    async control(t, { op, key, value }, ctx) {
      if (!t.opt.list.some((x) => x.id === key)) throw bad('Geçersiz istek');
      if (op === 'tap') await ctx.ha.set(key, 'toggle');
      else if (op === 'vol') await ctx.ha.dim(key, int(value, 0, 100, 0));
      else throw bad('Geçersiz istek');
      await new Promise((r) => setTimeout(r, 250)); // the lamp answers a moment later
    },
  },
};

module.exports = { viewOf, TILES };
