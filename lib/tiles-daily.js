'use strict';
// Everyday tiles: weather, timers, notes, to-do list, counter, calendar, clocks, prayer times, rates, photos, news.
const fs = require('fs');
const path = require('path');
const { dayTimes } = require('./prayer');
const { text, oneOf, int, bad, ownId, get } = require('./tileutil');

const MIN = 60000;

/** A place picked in the app: { name, lat, lon, tz }. */
function place(o) {
  const lat = Number(o.lat), lon = Number(o.lon);
  if (o.lat === undefined || o.lon === undefined || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) throw new Error('şehir seçilmemiş');
  return { lat, lon };
}
function zone(tz) {
  try { new Intl.DateTimeFormat('tr', { timeZone: tz || 'x' }); return String(tz); } catch (e) { return ''; }
}

/** The calendar day at a place now: { y, m, d, key: '2026-12-23' }. */
function dayAt(tz, ms = Date.now()) {
  const p = {};
  for (const x of new Intl.DateTimeFormat('en-CA', { timeZone: tz || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms))) p[x.type] = x.value;
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), key: `${p.year}-${p.month}-${p.day}` };
}

// ---------- rates ----------

// ECB rates (frankfurter.dev, once a working day) and crypto / gold prices (CoinGecko), all in lira
const FIAT = { USD: 'Dolar', EUR: 'Euro', GBP: 'Sterlin', CHF: 'İsviçre frangı', JPY: '100 Yen', CNY: 'Yuan', CAD: 'Kanada doları', AUD: 'Avustralya doları' };
const COINS = { XAU: ['pax-gold', 'Gram altın'], BTC: ['bitcoin', 'Bitcoin'], ETH: ['ethereum', 'Ethereum'], SOL: ['solana', 'Solana'], BNB: ['binancecoin', 'BNB'], XRP: ['ripple', 'XRP'], DOGE: ['dogecoin', 'Dogecoin'], AVAX: ['avalanche-2', 'Avalanche'] };

class Rates {
  constructor() { this.cache = {}; }

  /** The answer of the last few minutes is used again; when the site is away the old one stays. */
  async cached(name, ms, load) {
    const c = this.cache[name];
    if (c && Date.now() - c.at < ms) return c.data;
    try {
      const data = await load();
      this.cache[name] = { at: Date.now(), data };
      return data;
    } catch (e) {
      if (c && Date.now() - c.at < 24 * 60 * MIN) return c.data;
      throw e;
    }
  }

  async list(codes) {
    const out = {};
    let failed = null;
    if (codes.some((c) => FIAT[c])) {
      try {
        const days = await this.cached('fiat', 30 * MIN, async () => {
          const from = new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10);
          const r = await get(`https://api.frankfurter.dev/v1/${from}..?symbols=TRY,${Object.keys(FIAT).filter((x) => x !== 'EUR').join(',')}`);
          return Object.keys(r.rates).sort().slice(-2).map((d) => Object.assign({ EUR: 1 }, r.rates[d]));
        });
        for (const c of Object.keys(FIAT)) {
          const v = days.map((d) => (d.TRY / d[c]) * (c === 'JPY' ? 100 : 1));
          const last = v[v.length - 1];
          if (Number.isFinite(last)) out[c] = { v: last, ch: v.length > 1 ? (last / v[0] - 1) * 100 : 0 };
        }
      } catch (e) { failed = e; }
    }
    const coins = codes.filter((c) => COINS[c]);
    if (coins.length) {
      try {
        const r = await this.cached('coins', 3 * MIN, () => get('https://api.coingecko.com/api/v3/simple/price?ids=' +
          Object.values(COINS).map((x) => x[0]).join(',') + '&vs_currencies=try&include_24hr_change=true'));
        for (const c of coins) {
          const x = r[COINS[c][0]];
          // gold: the price of a coin that stands for one troy ounce, so about the world price of a gram
          if (x) out[c] = { v: c === 'XAU' ? x.try / 31.1034768 : x.try, ch: x.try_24h_change || 0 };
        }
      } catch (e) { failed = e; }
    }
    const list = codes.filter((c) => out[c]).map((c) => ({ k: c, n: FIAT[c] || COINS[c][1], v: out[c].v, ch: Math.round(out[c].ch * 100) / 100 }));
    if (!list.length && failed) return { error: 'Kurlar alınamadı (internet var mı?)' };
    return { list };
  }
}

// ---------- news ----------

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
const plain = (s) => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ')
  .replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, k) => {
    if (ENT[k]) return ENT[k];
    const n = /^#x/i.test(k) ? parseInt(k.slice(2), 16) : /^#/.test(k) ? Number(k.slice(1)) : NaN;
    return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : all;
  }).replace(/\s+/g, ' ').trim();

/** RSS or Atom -> [{ t: title, link, at }] */
function parseFeed(xml) {
  const out = [];
  for (const m of xml.matchAll(/<(item|entry)[\s>]([\s\S]*?)<\/\1>/gi)) {
    const pick = (tag) => { const x = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i').exec(m[2]); return x ? plain(x[1]) : ''; };
    const href = /<link[^>]*\shref=["']([^"']+)["']/i.exec(m[2]);
    const link = pick('link') || (href ? plain(href[1]) : '');
    const title = pick('title');
    if (!title) continue;
    out.push({ t: title.slice(0, 220), link: /^https?:\/\//i.test(link) ? link : '', at: Date.parse(pick('pubDate') || pick('published') || pick('updated') || pick('dc:date')) || 0 });
    if (out.length >= 40) break;
  }
  return out;
}

// ---------- photos ----------

const PHOTO = /\.(jpe?g|png|bmp|gif)$/i;

/** Pictures in a folder and up to three folders deep, at most 5000. */
async function listPhotos(dir) {
  const out = [];
  async function walk(d, depth) {
    let list;
    try { list = await fs.promises.readdir(d, { withFileTypes: true }); } catch (e) { if (!depth) throw new Error('Klasör açılamadı'); return; }
    for (const f of list) {
      if (out.length >= 5000) return;
      const p = path.join(d, f.name);
      if (f.isDirectory()) { if (depth < 3 && !f.name.startsWith('.')) await walk(p, depth + 1); } else if (PHOTO.test(f.name)) out.push(p);
    }
  }
  await walk(dir, 0);
  return out;
}

// ---------- timers ----------

/** Starts, pauses and ends a countdown kept as { end } (running), { left } (paused) or { done }. */
const clock = {
  start: (ms) => ({ end: Date.now() + ms, total: ms }),
  left: (s) => (s.end ? Math.max(0, s.end - Date.now()) : s.left || 0),
  toggle: (s) => (s.end ? { left: clock.left(s), total: s.total } : { end: Date.now() + s.left, total: s.total }),
};

const TILES = {
  weather: {
    options: (o) => { place(o); return { name: text(o.name, 60), days: int(o.days, 0, 6, 5) }; },
    secret: (o) => place(o),
    every: (t) => (t.data && t.data.error ? MIN : 15 * MIN),
    async load(t) {
      const { lat, lon } = t.secret;
      let r;
      try {
        r = await get(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
          '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day' +
          '&hourly=temperature_2m,weather_code,precipitation_probability,is_day&forecast_hours=24' +
          '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=7&timezone=auto');
      } catch (e) { return t.data && !t.data.error ? undefined : { error: 'Hava durumu alınamadı (internet var mı?)' }; }
      const c = r.current, h = r.hourly, d = r.daily;
      return {
        t: Math.round(c.temperature_2m), feels: Math.round(c.apparent_temperature), hum: c.relative_humidity_2m, wind: Math.round(c.wind_speed_10m), code: c.weather_code, day: !!c.is_day,
        hours: h.time.map((x, i) => ({ h: Number(x.slice(11, 13)), t: Math.round(h.temperature_2m[i]), code: h.weather_code[i], day: !!h.is_day[i], p: h.precipitation_probability[i] })).filter((x, i) => i % 2 === 1).slice(0, 12),
        days: d.time.map((x, i) => ({ d: x, code: d.weather_code[i], max: Math.round(d.temperature_2m_max[i]), min: Math.round(d.temperature_2m_min[i]), p: d.precipitation_probability_max[i] })),
      };
    },
  },

  timer: {
    options: (o) => {
      const mode = oneOf(o.mode, ['timer', 'watch', 'pomodoro', 'until'], 'timer');
      const out = { mode, title: text(o.title, 60) };
      if (mode === 'timer') {
        out.presets = (Array.isArray(o.presets) ? o.presets : []).map((x) => int(x, 1, 1440, 0)).filter(Boolean).slice(0, 8);
        if (!out.presets.length) out.presets = [5, 10, 15, 30];
      }
      if (mode === 'pomodoro') { out.work = int(o.work, 1, 180, 25); out.rest = int(o.rest, 1, 60, 5); out.long = int(o.long, 1, 120, 15); }
      if (mode === 'until') {
        const at = Date.parse(o.date);
        if (!at) throw new Error('geri sayılacak tarih seçilmemiş');
        out.at = at;
      }
      return out;
    },
    own: (o) => ownId(o),
    // looks again right when the time is up
    every: (t) => (t.data && t.data.end ? Math.max(50, t.data.end - Date.now() + 20) : 0),
    async load(t, ctx) {
      let s = ctx.store.get(t.key, {});
      if (s.mode && s.mode !== t.opt.mode) s = {};
      if (s.end && s.end <= Date.now()) {
        const late = Date.now() - s.end > MIN; // the panel was off: no alarm for something long over
        if (t.opt.mode === 'pomodoro') {
          // work -> break (a long one after four) -> waits for a tap to work again
          const work = s.phase !== 'rest';
          const n = (s.n || 0) + (work ? 1 : 0);
          s = Object.assign({ mode: 'pomodoro', phase: work ? 'rest' : 'work', n }, work && !late
            ? clock.start((n % 4 === 0 ? t.opt.long : t.opt.rest) * MIN) : { left: (work ? t.opt.rest : t.opt.work) * MIN, total: (work ? t.opt.rest : t.opt.work) * MIN });
          if (!late) ctx.alert({ title: work ? 'Mola zamanı' : 'Çalışma zamanı', text: t.opt.title || 'Pomodoro', icon: work ? '☕' : '💪', sound: 'alarm' });
        } else {
          s = { mode: 'timer', done: s.end, total: s.total };
          if (!late) ctx.alert({ title: 'Süre doldu', text: t.opt.title || Math.round(s.total / MIN) + ' dakika', icon: '⏰', sound: 'alarm' });
        }
        ctx.store.set(t.key, s);
      }
      return s;
    },
    async control(t, { key, value }, ctx) {
      const { mode } = t.opt;
      let s = ctx.store.get(t.key, {});
      if (s.mode && s.mode !== mode) s = {};
      if (mode === 'watch') {
        if (key === 'toggle') s = s.from ? { acc: (s.acc || 0) + Date.now() - s.from, laps: s.laps } : { from: Date.now(), acc: s.acc || 0, laps: s.laps };
        else if (key === 'lap') { if (s.from) s = Object.assign({}, s, { laps: [(s.acc || 0) + Date.now() - s.from].concat(s.laps || []).slice(0, 20) }); } else if (key === 'reset') s = {};
        else throw bad('Geçersiz istek');
      } else if (mode === 'pomodoro') {
        if (key === 'toggle') s = s.end || s.left ? Object.assign({ phase: s.phase, n: s.n }, clock.toggle(s)) : Object.assign({ phase: 'work', n: s.n || 0 }, clock.start(t.opt.work * MIN));
        else if (key === 'skip') {
          const phase = s.phase === 'rest' ? 'work' : 'rest';
          s = Object.assign({ phase, n: s.n || 0 }, clock.start((phase === 'rest' ? t.opt.rest : t.opt.work) * MIN));
        } else if (key === 'reset') s = {};
        else throw bad('Geçersiz istek');
      } else if (mode === 'timer') {
        if (key === 'start') s = clock.start(int(value, 1, 1440, 5) * MIN);
        else if (key === 'toggle' && (s.end || s.left)) s = clock.toggle(s);
        else if (key === 'plus' && (s.end || s.left)) s = s.end ? { end: s.end + MIN, total: s.total + MIN } : { left: s.left + MIN, total: s.total + MIN };
        else if (key === 'reset' || key === 'toggle') s = {};
        else throw bad('Geçersiz istek');
      } else throw bad('Geçersiz istek');
      ctx.store.set(t.key, Object.assign({ mode }, s));
    },
  },

  note: {
    options: (o) => ({ title: text(o.title, 60), size: oneOf(o.size, ['s', 'm', 'l'], 'm') }),
    own: (o) => ownId(o),
    async load(t, ctx) { return { text: ctx.store.get(t.key, '') }; },
    async control(t, { key, value }, ctx) {
      if (key !== 'set') throw bad('Geçersiz istek');
      ctx.store.set(t.key, text(value, 4000));
    },
  },

  todo: {
    options: (o) => ({ title: text(o.title, 60), daily: !!o.daily }),
    own: (o) => ownId(o),
    every: (t) => (t.opt.daily ? MIN : 0),
    async load(t, ctx) {
      const s = ctx.store.get(t.key, { items: [] });
      const day = dayAt().key;
      if (t.opt.daily && s.day !== day) { // a new day: the same list, nothing ticked
        ctx.store.set(t.key, { day, items: s.items.map((x) => ({ id: x.id, t: x.t })) });
        return ctx.store.get(t.key);
      }
      return s;
    },
    async control(t, { key, value, op }, ctx) {
      const s = ctx.store.get(t.key, { items: [] });
      let items = s.items.slice();
      if (key === 'add') {
        const lines = text(value, 2000).split('\n').map((x) => x.trim().slice(0, 200)).filter(Boolean);
        if (items.length + lines.length > 100) throw bad('Listede en fazla 100 madde olabilir');
        let n = items.reduce((m, x) => Math.max(m, x.id), 0);
        items = items.concat(lines.map((x) => ({ id: ++n, t: x })));
      } else if (key === 'clear') items = items.filter((x) => !x.done);
      else {
        const x = items.find((y) => String(y.id) === String(key));
        if (!x) throw bad('Bu madde artık yok');
        if (op === 'del') items = items.filter((y) => y !== x);
        else items = items.map((y) => (y === x ? Object.assign({ id: x.id, t: x.t }, x.done ? {} : { done: true }) : y));
      }
      ctx.store.set(t.key, { day: s.day || dayAt().key, items });
    },
  },

  counter: {
    options: (o) => ({ title: text(o.title, 60), step: int(o.step, 1, 1000, 1), daily: !!o.daily, goal: int(o.goal, 0, 1000000, 0) }),
    own: (o) => ownId(o),
    every: (t) => (t.opt.daily ? MIN : 0),
    async load(t, ctx) {
      const s = ctx.store.get(t.key, { n: 0 });
      const day = dayAt().key;
      if (!t.opt.daily || s.day === day) return { n: s.n };
      ctx.store.set(t.key, { n: 0, day });
      return { n: 0 };
    },
    async control(t, { key }, ctx) {
      const n = ctx.store.get(t.key, { n: 0 }).n;
      const next = key === 'plus' ? n + t.opt.step : key === 'minus' ? n - t.opt.step : key === 'reset' ? 0 : null;
      if (next === null) throw bad('Geçersiz istek');
      ctx.store.set(t.key, { n: next, day: dayAt().key });
    },
  },

  calendar: { options: () => ({}) },
  analog: { options: (o) => ({ numbers: o.numbers !== false, seconds: o.seconds !== false }) },
  world: {
    options: (o) => {
      const cities = (Array.isArray(o.cities) ? o.cities : []).map((c) => ({ name: text(c && c.name, 40), tz: zone(c && c.tz) })).filter((c) => c.name && c.tz).slice(0, 8);
      if (!cities.length) throw new Error('şehir eklenmemiş');
      return { cities };
    },
  },

  prayer: {
    options: (o) => { place(o); return { name: text(o.name, 60) }; },
    secret: (o) => Object.assign(place(o), { tz: zone(o.tz) || 'Europe/Istanbul' }),
    every: MIN,
    async load(t) {
      const { lat, lon, tz } = t.secret;
      const now = Date.now();
      const a = dayAt(tz, now), b = dayAt(tz, now + 86400000);
      const hm = new Intl.DateTimeFormat('tr-TR', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
      const show = (x) => ({ key: x.key, name: x.name, at: x.at, hm: hm.format(new Date(x.at)) });
      const today = dayTimes(a.y, a.m, a.d, lat, lon).map(show);
      // after the last one of the day: tomorrow's first
      return { today, next: today.find((x) => x.at > now) || dayTimes(b.y, b.m, b.d, lat, lon).map(show)[0] || null };
    },
  },

  rates: {
    options: (o) => {
      const codes = (Array.isArray(o.codes) ? o.codes : ['USD', 'EUR', 'XAU', 'BTC']).filter((c, i, all) => (FIAT[c] || COINS[c]) && all.indexOf(c) === i).slice(0, 12);
      if (!codes.length) throw new Error('gösterilecek kur seçilmemiş');
      return { codes };
    },
    every: 5 * MIN,
    load: (t, ctx) => ctx.rates.list(t.opt.codes),
  },

  news: {
    options: (o) => {
      if (!/^https?:\/\/\S+$/i.test(String(o.url || '').trim())) throw new Error('haber akışının adresi eksik (RSS)');
      return { title: text(o.title, 60) };
    },
    secret: (o) => ({ url: String(o.url).trim() }),
    every: (t) => (t.data && t.data.error ? MIN : 10 * MIN),
    async load(t) {
      let list;
      try { list = parseFeed(await get(t.secret.url, 'text')); } catch (e) { return t.data && !t.data.error ? undefined : { error: 'Haberler alınamadı' }; }
      if (!list.length) return { error: 'Bu adreste haber akışı (RSS) bulunamadı' };
      t.links = list.map((x) => x.link);
      return { items: list.map((x) => ({ t: x.t, at: x.at, open: !!x.link })) };
    },
    async control(t, { key }, ctx) {
      const link = (t.links || [])[Number(key)];
      if (!link) throw bad('Bu haberin adresi yok');
      await ctx.helper.send({ cmd: 'open', target: link, args: '', cwd: '', hidden: false });
      return { note: 'Bilgisayarda açılıyor…' };
    },
  },

  photos: {
    options: (o) => {
      if (!String(o.dir || '').trim()) throw new Error('fotoğraf klasörü seçilmemiş');
      return { every: int(o.every, 5, 3600, 30), shuffle: o.shuffle !== false, whole: !!o.whole };
    },
    secret: (o) => ({ dir: String(o.dir).trim() }),
    every: (t) => t.opt.every * 1000,
    async load(t) {
      if (!t.files || Date.now() - t.filesAt > 10 * MIN) {
        try { t.files = await listPhotos(t.secret.dir); } catch (e) { return { error: e.message }; }
        t.filesAt = Date.now();
      }
      if (!t.files.length) return { error: 'Klasörde fotoğraf yok (jpg, png)' };
      const n = t.files.length;
      t.at = t.at === undefined ? (t.opt.shuffle ? Math.floor(Math.random() * n) : 0)
        : t.opt.shuffle && n > 2 ? (t.at + 1 + Math.floor(Math.random() * (n - 1))) % n : (t.at + 1) % n;
      return { n: t.at, of: n };
    },
    async control(t, { key }) { if (key !== 'next') throw bad('Geçersiz istek'); }, // every tap already looks again: the next picture
    /** The picture on show, for /api/photo. */
    file: (t) => (t.files && t.data && t.files[t.data.n]) || '',
  },
};

/** Places by name, for the app: [{ name, lat, lon, tz, where }]. */
async function findPlaces(q) {
  const r = await get('https://geocoding-api.open-meteo.com/v1/search?count=10&language=tr&name=' + encodeURIComponent(text(q, 80)));
  return (r.results || []).map((x) => ({
    name: x.name, lat: Math.round(x.latitude * 1000) / 1000, lon: Math.round(x.longitude * 1000) / 1000, tz: x.timezone || '',
    where: [x.admin1 !== x.name && x.admin1, x.country].filter(Boolean).join(', '),
  }));
}

module.exports = { TILES, Rates, FIAT, COINS, findPlaces, parseFeed };
