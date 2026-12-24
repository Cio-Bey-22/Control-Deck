'use strict';
// Add-on tiles (lib/addons.js) and the internet radio. See tiles.js for how a tile is described.
const { text, int, bad, ownId, get } = require('./tileutil');
const { cleanSet, ID } = require('./addons');

const isUrl = (u) => /^https?:\/\/[^\s"'<>]{4,500}$/i.test(String(u || ''));

/** The one radio of this PC: every radio tile shows and moves the same one. player: app/player.js (only in the desktop app). */
class Radio {
  constructor(ctx) {
    this.ctx = ctx;
    this.now = { name: '', url: '', state: 'off', error: '' };
    this.vol = int(ctx.store.get('radio:ses', 60), 0, 100, 60); // as it was left
    this.turn = 0;
  }

  set(more) { Object.assign(this.now, more); this.ctx.bus.emit('any', 'radio'); }

  async play(station, vol) {
    if (!this.ctx.player) throw bad('Radyo sadece Control Deck uygulamasında çalışır');
    const turn = ++this.turn;
    if (vol !== undefined) this.vol = vol;
    this.set({ name: station.name, url: station.url, state: 'loading', error: '' });
    try {
      await this.ctx.player.play({ id: 'radio', url: station.url, volume: this.vol, live: true });
      if (turn === this.turn) this.set({ state: 'on' });
    } catch (e) {
      if (turn === this.turn) this.set({ state: 'error', error: 'Yayın açılamadı' });
    }
  }

  /** The stream broke off by itself (the player tries again a few times first). */
  lost() { if (this.now.state === 'on') this.set({ state: 'error', error: 'Yayın kesildi' }); }

  stop() {
    this.turn++;
    if (this.ctx.player) this.ctx.player.stop('radio');
    this.set({ state: 'off', error: '' });
  }

  volume(v) {
    this.vol = v;
    this.ctx.store.set('radio:ses', v);
    if (this.ctx.player) this.ctx.player.volume('radio', v);
    this.ctx.bus.emit('any', 'radio');
  }
}

const TILES = {
  addon: {
    options: (o) => {
      if (!ID.test(String(o.addon || ''))) throw new Error('eklenti seçilmemiş');
      return { addon: String(o.addon), set: cleanSet(o.set) };
    },
    own: (o) => text(o.addon, 40) + ':' + ownId(o),
    needs: ['media'],
    on: ['addons', 'push', 'saved'],
    async load(t, ctx) {
      const a = ctx.addons.get(t.opt.addon);
      if (!a) return { error: 'Eklenti yüklü değil: ' + t.opt.addon };
      const out = { rev: ctx.addons.rev(a.id), name: a.name, icon: a.icon, reads: a.reads, defaults: Object.fromEntries(a.settings.map((s) => [s.key, s.default])), saved: ctx.store.get(t.key, null) };
      if (a.reads.includes('push')) out.push = Object.fromEntries([...ctx.pushed].slice(0, 50).map(([k, p]) => [k, { value: p.v, unit: p.unit, at: p.at }]));
      return out;
    },
    async control(t, { op, value }, ctx) {
      if (op === 'save') {
        if (typeof value !== 'string' || value.length > 8192) throw bad('Eklenti en fazla 8 KB saklayabilir');
        let v;
        try { v = JSON.parse(value); } catch (e) { throw bad('Geçersiz istek'); }
        ctx.store.set(t.key, v);
        return undefined;
      }
      if (op === 'get') return { text: await ctx.addons.fetch(t.opt.addon, value) };
      throw bad('Geçersiz istek');
    },
  },

  radio: {
    options: (o) => {
      const list = (Array.isArray(o.stations) ? o.stations : []).filter((s) => s && isUrl(s.url)).slice(0, 30);
      if (!list.length) throw new Error('radyo seçilmemiş');
      return { title: text(o.title, 60), names: list.map((s) => text(s.name, 60) || 'Radyo') };
    },
    secret: (o) => ({ urls: o.stations.filter((s) => s && isUrl(s.url)).slice(0, 30).map((s) => String(s.url)) }),
    on: ['radio'],
    async load(t, ctx) {
      const r = ctx.radio;
      return { i: r.now.state === 'off' ? -1 : t.secret.urls.indexOf(r.now.url), name: r.now.state === 'off' ? '' : r.now.name, state: r.now.state, error: r.now.error, vol: r.vol };
    },
    async control(t, { op, key, value }, ctx) {
      const r = ctx.radio;
      if (op === 'vol') { r.volume(int(value, 0, 100, 60)); return; }
      const n = t.secret.urls.length;
      const now = t.secret.urls.indexOf(r.now.url);
      const start = (i) => { r.play({ name: t.opt.names[i], url: t.secret.urls[i] }); }; // the tile shows how it goes
      if (key === 'play') start(int(value, 0, n - 1, 0));
      else if (key === 'toggle') { if (r.now.state === 'on' || r.now.state === 'loading') r.stop(); else start(Math.max(0, now)); }
      else if (key === 'next') start((now + 1) % n);
      else if (key === 'prev') start((Math.max(0, now) - 1 + n) % n);
      else throw bad('Geçersiz istek');
      if (!ctx.player) throw bad('Radyo sadece Control Deck uygulamasında çalışır');
    },
  },
};

/** Stations by name from radio-browser.info (free, no account); without a name: the ones most listened to in Turkey. */
async function findRadios(q) {
  const ask = '/json/stations/search?limit=30&hidebroken=true&order=clickcount&reverse=true' + (q ? '&name=' + encodeURIComponent(text(q, 60)) : '&countrycode=TR');
  let list = null;
  for (const host of ['de1', 'fi1', 'nl1', 'all']) {
    try { list = await get(`https://${host}.api.radio-browser.info${ask}`, 'json', 6000); break; } catch (e) { /* the next server */ }
  }
  if (!Array.isArray(list)) throw new Error('Radyo listesine ulaşılamadı');
  const seen = new Set();
  return list.map((s) => ({ name: text(s.name, 60).trim(), url: String(s.url_resolved || s.url || ''), where: [s.country, s.codec, s.bitrate ? s.bitrate + ' kbps' : ''].filter(Boolean).join(' · '), hls: s.hls }))
    .filter((s) => s.name && !s.hls && !/\.m3u8|\.pls|\.m3u(\?|$)/i.test(s.url) && isUrl(s.url) && !seen.has(s.url) && seen.add(s.url))
    .map(({ hls, ...s }) => s);
}

module.exports = { TILES, Radio, findRadios };
