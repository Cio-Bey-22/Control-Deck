'use strict';
// Info tiles that are more than a number: game library, Discord channels, OBS, lyrics and so on.
// Each kind says how its settings are checked, where its data comes from, and what a tap inside it does.
// The panel gets one "tile" message per change; tiles with the same settings share their data.
//
//   needs:   live news it uses besides its own data ('media', 'voice', 'discord'; 'obs:<part>')
//   options: (opt from butonlar.json) -> checked settings, sent to the panel. Throws for a mistake.
//   secret:  (opt) -> settings that never leave this PC (addresses, keys)
//   every:   ms between looks (a number, or (tile) -> number); load(tile, ctx) -> data
//   on:      events of ctx.bus that mean "look again now"
//   control: (tile, { op, key, value }, ctx) -> what a tap or slider inside the tile does
const crypto = require('crypto');
const { pctToDb } = require('./obswatch');

const { text, oneOf, ids, bad } = require('./tileutil');

const TILES = {
  // ---------- music ----------

  player: {
    needs: ['media'],
    options: () => ({}),
    async control(t, { op, key, value }, ctx) {
      if (op === 'pos') { await ctx.live.mediaDo('seek', Math.max(0, Math.min(1000, Number(value) || 0)) / 1000 * ((ctx.live.media && ctx.live.media.dur) || 0)); return; }
      if (!['toggle', 'next', 'prev', 'shuffle', 'repeat', 'source'].includes(key)) throw bad('Geçersiz istek');
      await ctx.live.mediaDo(key);
    },
  },

  lyrics: {
    needs: ['media'],
    options: (o) => ({ size: oneOf(o.size, ['s', 'm', 'l'], 'm') }),
    on: ['media'],
    every: 60000, // only for another try after the internet was away
    async load(t, ctx) {
      const m = ctx.live.media;
      if (!m || m.none || !m.title) return { song: '' };
      const song = `${m.artist}|${m.title}`;
      try {
        return Object.assign({ song }, await ctx.lyrics.get(m));
      } catch (e) { return { song, error: 'Şarkı sözleri sitesine ulaşılamadı' }; }
    },
    async control(t, { key, value }, ctx) {
      if (key !== 'line') throw bad('Geçersiz istek');
      await ctx.live.mediaDo('seek', Math.max(0, Number(value) || 0));
    },
  },

  // ---------- games ----------

  games: {
    options: (o) => ({ order: oneOf(o.order, ['played', 'name'], 'played'), fav: ids(o.fav), hide: ids(o.hide), names: o.names !== false }),
    on: ['front'],
    every: 60000,
    async load(t, ctx) {
      const all = (await ctx.games.all()).filter((g) => !t.opt.hide.includes(g.id));
      const list = t.opt.order === 'name' ? all.slice().sort((a, b) => a.name.localeCompare(b.name, 'tr')) : all;
      const rank = (g) => { const i = t.opt.fav.indexOf(g.id); return i < 0 ? 999 : i; };
      const front = ctx.rules.front && ctx.rules.front.steam ? 'steam-' + ctx.rules.front.steam : '';
      return {
        games: list.map((g, i) => [rank(g), i, g]).sort((a, b) => a[0] - b[0] || a[1] - b[1])
          .map(([r, , g]) => ({ id: g.id, name: g.name, src: g.src, fav: r < 999, on: g.id === front })),
      };
    },
    async control(t, { key }, ctx) {
      const g = await ctx.games.launch(String(key || ''));
      ctx.log(`🎮 Oyun açılıyor: ${g.name}`);
      return { note: `${g.name} açılıyor…` };
    },
  },

  // ---------- Discord ----------

  dclist: {
    needs: ['voice'],
    options: (o) => {
      if (!/^\d{5,25}$/.test(String(o.guild || ''))) throw new Error('Discord sunucusu seçilmemiş');
      return { guild: String(o.guild), guildName: text(o.guildName, 100), hide: ids(o.hide) };
    },
    on: ['vchannel'],
    every: 6000,
    async load(t, ctx) {
      if (!ctx.discord.ready) return { state: ctx.discord.voice.state === 'setup' ? 'setup' : 'closed' };
      const channels = (await ctx.discord.tree(t.opt.guild)).filter((c) => !t.opt.hide.includes(c.id));
      return { state: 'ok', here: ctx.discord.channel ? ctx.discord.channel.id : '', channels };
    },
    async control(t, { key }, ctx) {
      if (key === 'leave') { await ctx.discord.run({ do: 'leave' }); return; }
      const c = (await ctx.discord.channels(t.opt.guild)).find((x) => x.id === String(key));
      if (!c) throw bad('Bu ses kanalı artık yok');
      await ctx.discord.run({ do: 'join', channel: c.id });
      ctx.log(`💬 Ses kanalı: ${c.name}`);
    },
  },

  // ---------- on air ----------

  onair: {
    options: (o) => {
      const out = { mic: o.mic !== false, cam: o.cam !== false, obs: o.obs !== false };
      if (!out.mic && !out.cam && !out.obs) throw new Error('Işığın neyi izleyeceği seçilmemiş');
      return out;
    },
    needs: (t) => (t.opt.obs ? ['obs:status'] : []),
    on: ['obs'],
    every: 2000,
    async load(t, ctx) {
      const use = t.opt.mic || t.opt.cam ? await ctx.ask({ cmd: 'watch', op: 'inuse' }) : { mic: [], cam: [] };
      const o = ctx.obsWatch.state;
      return {
        mic: t.opt.mic ? use.mic : [],
        cam: t.opt.cam ? use.cam : [],
        live: !!(t.opt.obs && o && o.open && o.stream.on),
        rec: !!(t.opt.obs && o && o.open && o.record.on),
      };
    },
  },

  // ---------- OBS ----------

  obs: {
    options: (o) => ({ show: oneOf(o.show, ['control', 'scenes', 'inputs', 'sources'], 'control') }),
    needs: (t) => ['obs:' + t.opt.show],
    on: ['obs'],
    async load(t, ctx) { return ctx.obsWatch.state; },
    async control(t, { op, key, value }, ctx) {
      const ask = (type, data) => ctx.obs.request(type, data);
      const s = ctx.obsWatch.state || {};
      try {
        if (t.opt.show === 'control') {
          const what = { stream: 'ToggleStream', record: 'ToggleRecord', pause: 'ToggleRecordPause', replay: 'ToggleReplayBuffer', save: 'SaveReplayBuffer', vcam: 'ToggleVirtualCam' }[key];
          if (!what) throw bad('Geçersiz istek');
          await ask(what);
          return key === 'save' ? { note: 'Tekrar kaydedildi ✓' } : undefined;
        }
        if (t.opt.show === 'scenes') {
          if (!(s.scenes || []).includes(key)) throw bad('Bu sahne artık yok');
          await ask('SetCurrentProgramScene', { sceneName: key });
        } else if (t.opt.show === 'inputs') {
          if (!(s.inputs || []).some((x) => x.name === key)) throw bad('Bu ses artık yok');
          if (op === 'mute') await ask('ToggleInputMute', { inputName: key });
          else await ask('SetInputVolume', { inputName: key, inputVolumeDb: pctToDb(Math.max(0, Math.min(100, Number(value) || 0))) });
        } else {
          const x = (s.sources || []).find((y) => String(y.id) === String(key));
          if (!x) throw bad('Bu kaynak artık yok');
          await ask('SetSceneItemEnabled', { sceneName: s.scene, sceneItemId: x.id, sceneItemEnabled: !x.on });
        }
      } finally { ctx.obsWatch.poke(); }
      return undefined;
    },
  },
};

Object.assign(TILES, require('./tiles-daily').TILES, require('./tiles-pc').TILES, require('./tiles-extra').TILES, require('./tiles-more').TILES);

const isTile = (type) => Object.prototype.hasOwnProperty.call(TILES, type);

/** Checks a tile's settings: { opt } for the panel and { secret } that stays here. */
function compileTileOptions(type, opt, label) {
  const def = TILES[type];
  const o = Object.assign({ title: label }, opt && typeof opt === 'object' ? opt : {}); // the tile's own name, for its alerts
  const out = { opt: def.options ? def.options(o) : {}, secret: def.secret ? def.secret(o) : null };
  const id = crypto.createHash('sha1').update(JSON.stringify([out.opt, out.secret])).digest('hex').slice(0, 8);
  out.key = type + ':' + (def.own ? def.own(o) : id);
  return out;
}

/** Keeps the data of every tile on the panel: asks for it while someone watches, sends what changed. */
class TileHub {
  /** send(key, data): to the panels; ctx: what the tiles work with (ctx.bus: an EventEmitter for "look again"). */
  constructor(ctx, send) {
    this.ctx = ctx;
    this.send = send;
    this.tiles = new Map(); // key -> { key, type, def, opt, secret, data, timer, busy, again, stale }
    this.active = false;
    this.onBus = (ev) => { for (const t of this.tiles.values()) if (t.def.on && t.def.on.includes(ev)) this.look(t); };
    ctx.bus.on('any', this.onBus);
  }

  /** The tiles of the current butonlar.json: known ones keep their data. */
  setButtons(buttons) {
    const next = new Map();
    for (const b of buttons) {
      if (!b || b.error || !b.tileKey || next.has(b.tileKey)) continue;
      const old = this.tiles.get(b.tileKey);
      // a note keeps its key when its title is edited: the newest settings count
      if (old && (JSON.stringify(old.opt) !== JSON.stringify(b.opt))) { old.opt = b.opt; old.secret = b.secret; this.look(old); }
      next.set(b.tileKey, old || {
        key: b.tileKey, type: b.widget, def: TILES[b.widget], opt: b.opt, secret: b.secret, data: null, timer: null, busy: false, again: false,
      });
    }
    for (const [k, t] of this.tiles) if (!next.has(k)) { clearTimeout(t.timer); t.gone = true; }
    this.tiles = next;
    if (this.active) for (const t of next.values()) if (!t.timer && !t.busy) this.look(t);
  }

  setActive(on) {
    if (this.active === !!on) return;
    this.active = !!on;
    for (const t of this.tiles.values()) {
      clearTimeout(t.timer);
      t.timer = null;
      if (this.active) this.look(t);
    }
  }

  /** What the tiles need besides their own data, e.g. ['media', 'obs:scenes']. */
  needs() {
    const out = new Set();
    for (const t of this.tiles.values()) for (const n of (typeof t.def.needs === 'function' ? t.def.needs(t) : t.def.needs) || []) out.add(n);
    return out;
  }

  all() {
    const out = {};
    for (const t of this.tiles.values()) if (t.data !== null) out[t.key] = t.data;
    return out;
  }

  /** The next picture of a screen or camera tile, for /api/frame. after: the number of the last one that device got; view: { panel, w, h, who, took, px } of the device. */
  async frame(key, after, which, view) {
    const t = this.tiles.get(key);
    if (!t || !t.def.frame) throw bad('Bu kutucukta görüntü yok');
    return t.def.frame(t, this.ctx, after, which, view);
  }

  /** The picture on show in a photo tile (its file), for /api/photo. */
  file(key) { const t = this.tiles.get(key); return t && t.def.file ? t.def.file(t) : ''; }

  look(t) {
    if (!this.active || !t.def.load || t.gone) return;
    if (t.busy) { t.again = true; return; }
    clearTimeout(t.timer);
    t.timer = null;
    t.busy = true;
    Promise.resolve().then(() => t.def.load(t, this.ctx)).catch((e) => ({ error: e.message })).then((data) => {
      t.busy = false;
      if (t.gone) return;
      if (data !== undefined) this.set(t, data);
      if (!this.active) return;
      if (t.again) { t.again = false; this.look(t); return; }
      const every = typeof t.def.every === 'function' ? t.def.every(t) : t.def.every;
      if (every) { t.timer = setTimeout(() => this.look(t), every); if (t.timer.unref) t.timer.unref(); }
    });
  }

  set(t, data) {
    const json = JSON.stringify(data);
    if (json === t.json) return;
    t.json = json;
    t.data = data;
    this.send(t.key, data);
  }

  /** Looks again now at every tile of these kinds. */
  poke(...types) { for (const t of this.tiles.values()) if (types.includes(t.type)) this.look(t); }

  async control(button, body) {
    const t = this.tiles.get(button.tileKey);
    if (!t || !t.def.control) throw bad('Bu kutucukta dokunulacak bir şey yok');
    const r = await t.def.control(t, { op: String(body.op || ''), key: body.key == null ? '' : body.key, value: body.value }, this.ctx);
    this.look(t);
    return r;
  }

  stop() {
    this.setActive(false);
    this.ctx.bus.removeListener('any', this.onBus);
  }
}

module.exports = { TILES, TileHub, isTile, compileTileOptions };
