'use strict';
// Control Deck server: the panel for phones and tablets (public/), the desktop app's editor (editor/) and the button actions.
// The panel only sends "page X, button Y was pressed"; what each button does stays on this PC.
// Runs inside the desktop app (app/main.js) or on its own (`node server.js`).
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const { EventEmitter } = require('events');
const { execFile } = require('child_process');
const qrcode = require('qrcode-generator');
const { Helper } = require('./helper');
const { compileButtons, compileAction, runAction, expandEnv, sameDevice, eachButton, KEYS, MEDIA, AUDIO_TILES } = require('./actions');
const { Obs } = require('./obs');
const { Soundpad } = require('./soundpad');
const { Steam } = require('./steam');
const { Discord } = require('./discord');
const { Live } = require('./live');
const { Sound } = require('./sound');
const { Stats, drives } = require('./stats');
const { Games } = require('./games');
const { Lyrics } = require('./lyrics');
const { ObsWatch } = require('./obswatch');
const { Rules } = require('./rules');
const { TileHub, isTile, TILES } = require('./tiles');
const { viewOf } = require('./tiles-more');
const { Addons, pageOf } = require('./addons');
const { Radio, findRadios } = require('./tiles-extra');
const { makeDesign, readPackage, gate, images } = require('./share');
const { Gallery } = require('./gallery');
const { Rates, findPlaces } = require('./tiles-daily');
const { Clips, MusicSleep } = require('./tiles-pc');
const { Duck, cleanDuck } = require('./duck');
const { Desk } = require('./desk');
const { Usage } = require('./usage');
const { Mirror } = require('./mirror');
const { batteries } = require('./battery');
const { Cameras } = require('./camera');
const { Spotify, SPOTIFY_PATH } = require('./spotify');
const { SteamFriends } = require('./steamfriends');
const { HomeAssistant } = require('./homeassistant');
const { Store } = require('./store');
const { log, setLogFile, onLog } = require('./log');

const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const EDITOR = path.join(ROOT, 'editor');
const OLD_PANEL = `Bu ekran Control Deck'in eski sürümünden kalmış.

1. Deck'i son uygulamalardan kapatıp yeniden aç.
2. Bu yazı yine çıkarsa ana ekrandaki Deck simgesini sil,
bu adresi tarayıcıda açıp ana ekrana yeniden ekle.

Butonların silinmez. Tarayıcıdaysan sayfayı yenilemen yeterli.`;
const DEFAULT_BUTTONS = path.join(ROOT, 'varsayilan-butonlar.json');
const VERSION = require('../package.json').version;

const readText = (file) => fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
/** "iPhone", "Android telefon"… for the log, so several connected devices can be told apart. */
function deviceName(ua) {
  ua = String(ua || '');
  if (/iPad/.test(ua)) return 'iPad';
  if (/iPhone|iPod/.test(ua)) return 'iPhone';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android telefon' : 'Android tablet';
  if (/Macintosh/.test(ua)) return 'iPad ya da Mac'; // newer iPads say they are a Mac
  if (/Windows/.test(ua)) return 'Windows';
  return 'cihaz';
}

const versionOf = (raw) => crypto.createHash('sha1').update(raw).digest('hex').slice(0, 10);

/** %APPDATA%\Control Deck: survives app updates and reinstalls. */
function defaultDataDir() {
  if (process.env.DECK_DATA) return path.resolve(process.env.DECK_DATA);
  const base = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(base, 'Control Deck');
}

/** First run: take over the files of the older version that kept them next to server.js, or start from the defaults. */
function prepareDataDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const moved = [];
  for (const f of ['ayarlar.json', 'butonlar.json']) {
    const old = path.join(ROOT, f);
    if (!fs.existsSync(path.join(dir, f)) && fs.existsSync(old)) {
      fs.writeFileSync(path.join(dir, f), fs.readFileSync(old));
      moved.push(f);
    }
  }
  const oldIcons = path.join(ROOT, 'icons');
  if (!fs.existsSync(path.join(dir, 'icons')) && fs.existsSync(oldIcons)) {
    fs.mkdirSync(path.join(dir, 'icons'));
    for (const f of fs.readdirSync(oldIcons)) {
      const from = path.join(oldIcons, f);
      if (fs.statSync(from).isFile()) fs.writeFileSync(path.join(dir, 'icons', f), fs.readFileSync(from));
    }
    moved.push('icons');
  }
  if (!fs.existsSync(path.join(dir, 'butonlar.json'))) fs.writeFileSync(path.join(dir, 'butonlar.json'), fs.readFileSync(DEFAULT_BUTTONS));
  return moved;
}

// ---------- network helpers ----------

function normalizeIp(ip) {
  ip = String(ip || '');
  return ip.startsWith('::ffff:') ? ip.slice(7) : ip;
}

const isLoopback = (ip) => ip === '::1' || ip.startsWith('127.');

function isPrivate(ip) {
  if (isLoopback(ip)) return true;
  const m = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(ip);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127); // 100.64/10: Tailscale
  }
  const lower = ip.toLowerCase();
  return lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd');
}

/**
 * The address typed in the browser must be an IP, "localhost" or this computer's name. A web page on some other
 * domain that points its DNS at 127.0.0.1 ("DNS rebinding") is refused, so it cannot use this server as its own.
 */
function hostAllowed(req) {
  const host = String(req.headers.host || '').toLowerCase().replace(/:\d+$/, '');
  const name = os.hostname().toLowerCase();
  return host === 'localhost' || host === name || host === name + '.local' ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith('[');
}

function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) out.push({ name, address: a.address });
    }
  }
  // home networks first: a VPN or virtual adapter is rarely the one the iPad can reach
  const rank = (a) => (a.address.startsWith('192.168.') ? 0 : a.address.startsWith('10.') ? 1 : 2) + (/vethernet|virtual|vmware|vbox|hyper-v|wsl|tailscale|zerotier|hamachi/i.test(a.name) ? 3 : 0);
  return out.sort((x, y) => rank(x) - rank(y));
}

function qrSvg(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

// ---------- PowerShell one-offs (Start menu, network) ----------

function powershell(script, timeout = 30000) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { windowsHide: true, timeout, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
        if (err) return reject(new Error((String(stderr).trim().split(/\r?\n/)[0] || err.message).replace(/^.*?: /, '')));
        resolve(String(stdout).trim());
      });
  });
}

const fromBase64Json = (text) => JSON.parse(Buffer.from(text, 'base64').toString('utf8') || 'null');

// ---------- the server ----------

function createDeck(opts = {}) {
  const DATA = opts.dataDir || defaultDataDir();
  const moved = prepareDataDir(DATA);
  setLogFile(path.join(DATA, 'deck.log'));
  if (moved.length) log(`Eski klasördeki dosyalar ${DATA} klasörüne kopyalandı: ${moved.join(', ')}`);

  const ICONS = path.join(DATA, 'icons');
  const BACKUPS = path.join(DATA, 'yedekler');
  const SETTINGS_FILE = path.join(DATA, 'ayarlar.json');
  const BUTTONS_FILE = path.join(DATA, 'butonlar.json');
  const events = new EventEmitter();

  // ---------- settings (ayarlar.json is created on the first run with a random PIN) ----------

  const randomPin = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

  function loadSettings() {
    let s = {};
    const exists = fs.existsSync(SETTINGS_FILE);
    if (exists) {
      try { s = JSON.parse(readText(SETTINGS_FILE)); } catch (e) { throw new Error('ayarlar.json okunamadı: ' + e.message); }
    }
    const defaults = {
      port: 7700,
      host: '0.0.0.0',
      pin: randomPin(),
      localNeedsPin: false,
      obs: { url: 'ws://127.0.0.1:4455', password: '' },
      secret: crypto.randomBytes(32).toString('hex'),
    };
    let changed = !exists;
    for (const key of Object.keys(defaults)) {
      if (s[key] === undefined || s[key] === '') { s[key] = defaults[key]; changed = true; }
    }
    s.pin = String(s.pin);
    if (changed) fs.writeFileSync(SETTINGS_FILE, JSON.stringify(s, null, 2) + '\n');
    return s;
  }

  const stored = loadSettings();
  // what this run uses: the file, plus overrides for testing that are never written back
  const settings = Object.assign({}, stored);
  if (process.env.DECK_PORT) settings.port = Number(process.env.DECK_PORT);
  if (process.env.DECK_HOST) settings.host = process.env.DECK_HOST;
  if (process.env.DECK_LOCAL_PIN === '1') settings.localNeedsPin = true;

  const hmac = (text) => crypto.createHmac('sha256', settings.secret).update(text).digest();
  let TOKEN = hmac('deck-token:' + settings.pin).toString('hex');

  function writeSettings() {
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(stored, null, 2) + '\n');
  }

  // ---------- buttons (butonlar.json, reloaded on every save) ----------

  let deck = null;
  let deckError = '';
  let lastRaw = '';
  const toggles = new Map(); // "page name \u0001 index" -> true while a two-state button is in its second state
  const toggleKey = (pageName, index) => pageName + '\u0001' + index;

  // live system info for the info tiles, sampled only while someone is looking at a tile that needs it
  const stats = new Stats();
  let statsWanted = false;
  const addons = new Addons(path.join(DATA, 'eklentiler'));

  function updateStatsNeeds() {
    const needs = { gpu: false, net: false, disks: [] };
    let any = false;
    for (const p of deck ? deck.pages : []) {
      eachButton(p, (b) => {
        const addon = b.widget === 'addon' && b.opt ? addons.get(b.opt.addon) : null;
        if (addon && addon.reads.includes('stats')) { any = needs.gpu = needs.net = true; return; }
        // the clock runs on the iPad itself; what's playing, the voice channel and sound come from elsewhere (lib/live.js)
        if (!['cpu', 'ram', 'gpu', 'disk', 'net'].includes(b.widget)) return;
        any = true;
        if (b.widget === 'gpu') needs.gpu = true;
        if (b.widget === 'net') needs.net = true;
        if (b.widget === 'disk' && !needs.disks.includes(b.drive)) needs.disks.push(b.drive);
      });
    }
    stats.setNeeds(needs);
    statsWanted = any;
    syncStats();
    updateLiveNeeds();
  }

  let stopped = false; // closing: a panel that disconnects now must not start the asking again

  function syncStats() {
    if (stopped) return;
    if (statsWanted && streams.size) stats.start();
    else stats.stop();
    syncLive();
  }

  // ---------- now playing, voice channel, and two-state buttons that follow the real state ----------

  let liveNeeds = { media: false, voice: false, audio: false, discord: false, mixer: false, meter: false, levels: false };
  let syncButtons = []; // [{ page, name, index, kind, a, t }]

  function updateLiveNeeds() {
    const needs = { media: false, voice: false, audio: false, discord: false, mixer: false, meter: false, levels: false };
    const list = [];
    const obsNeeds = {};
    const tiles = [];
    for (const p of deck ? deck.pages : []) eachButton(p, (b) => tiles.push(b));
    hub.setButtons(tiles);
    mirror.only(tiles.filter((b) => b.widget === 'screen' && b.opt && b.opt.app).map((b) => b.opt));
    usage.setOn(tiles.some((b) => b.widget === 'usage' && !b.error)); // time is only counted while such a tile exists
    for (const n of hub.needs()) {
      if (n.startsWith('obs:')) obsNeeds[n.slice(4)] = true;
      else needs[n] = true;
    }
    if (deck && deck.panel.dcbar) needs.voice = true;
    if (deck && deck.style.tint) needs.media = true; // the background follows the song's cover
    rules.setRules(deck ? deck.rules : []);
    if (rules.uses('media')) needs.media = true;
    if (rules.uses('voice')) needs.voice = true;
    if (rules.uses('obs')) obsNeeds.status = true;
    obsWatch.setNeeds(obsNeeds);
    (deck ? deck.pages : []).forEach((p, page) => eachButton(p, (b, index) => {
      if (b.widget === 'media') needs.media = true;
      if (b.widget === 'voice') needs.voice = true;
      if (AUDIO_TILES.includes(b.widget) && !b.error) needs.mixer = true;
      if ((b.widget === 'volume' || b.widget === 'mixer') && !b.error && deck.panel.levels) needs.levels = true;
      if (b.widget === 'mic' && !b.error) needs.meter = true;
      if (!b.sync || b.error) return;
      if (b.sync.startsWith('discord')) needs.discord = true;
      else if (!['panic', 'micsoff', 'duck'].includes(b.sync)) needs.audio = true; // these are remembered here, nothing to ask
      list.push({ page, name: p.name, index, kind: b.sync, a: b.action });
    }));
    liveNeeds = needs;
    syncButtons = list;
    live.setNeeds(needs);
    syncLive();
    applySync();
  }

  function syncLive() {
    if (stopped) return;
    const watched = streams.size > 0;
    const always = rules.rules.some((r) => r.action); // a rule that does something works without a panel too
    live.setActive(watched || always);
    const dc = stored.discord || {};
    const ears = duck.settings;
    discord.setWatch(((watched || always) && (liveNeeds.voice || liveNeeds.discord)) || (!!dc.notify && !!dc.notifyOk) || (ears.on && ears.who !== 'mic'));
    obsWatch.setActive(watched || always);
    hub.setActive(watched);
    rules.setWatched(panelCount() > 0);
  }

  /** Sets the two-state buttons that follow something real (microphone, Discord, sound device) to its state. */
  function applySync() {
    if (!deck) return;
    const audio = live.audio;
    const dc = discord.settings;
    for (const s of syncButtons) {
      let on;
      if (s.kind === 'mic' && audio && typeof audio.mic === 'boolean') on = audio.mic;
      else if (s.kind === 'discord-mute' && dc) on = dc.mute;
      else if (s.kind === 'discord-deaf' && dc) on = dc.deaf;
      else if (s.kind === 'panic') on = sound.panicOn;
      else if (s.kind === 'micsoff') on = sound.micsOffOn;
      else if (s.kind === 'duck') on = duck.settings.on;
      else if ((s.kind === 'output' || s.kind === 'input') && audio) {
        // a button that goes back and forth between two devices shows the one in use: 2nd state = 2nd device
        const now = audio[s.kind];
        if (sameDevice(now, s.a.id2, s.a.device2)) on = true;
        else if (sameDevice(now, s.a.id, s.a.device)) on = false;
      }
      if (on === undefined) continue;
      const key = toggleKey(s.name, s.index);
      if (!!toggles.get(key) === on) continue;
      toggles.set(key, on);
      broadcast('state', { v: deck.version, page: s.page, index: s.index, on });
    }
  }

  function loadButtons() {
    let raw;
    try { raw = readText(BUTTONS_FILE); } catch (e) {
      deckError = 'butonlar.json bulunamadı';
      log(deckError);
      return false;
    }
    if (raw === lastRaw) return false;
    try {
      const compiled = compileButtons(JSON.parse(raw));
      compiled.version = versionOf(raw);
      deck = compiled;
      deckError = '';
      lastRaw = raw;
      const count = deck.pages.reduce((n, p) => n + p.buttons.filter(Boolean).length, 0);
      log(`Butonlar yüklendi: ${deck.pages.length} sayfa, ${count} buton`);
      for (const w of deck.warnings) log('  ⚠ ' + w);
      updateStatsNeeds();
      return true;
    } catch (e) {
      deckError = 'butonlar.json hatalı: ' + e.message;
      log(deckError + (deck ? ' (eski butonlar kullanılıyor)' : ''));
      return true;
    }
  }

  function publicButton(b, pageName, index) {
    if (!b) return null;
    const out = { label: b.label, icon: b.icon, color: b.color };
    if (b.textColor) out.textColor = b.textColor;
    if (b.labelPos !== 'bottom') out.labelPos = b.labelPos;
    if (b.textSize !== 'm') out.textSize = b.textSize;
    if (b.iconSize !== 'm') out.iconSize = b.iconSize;
    if (b.fill) out.fill = true;
    if (b.confirm) out.confirm = true;
    if (b.error) out.error = b.error;
    if (b.toggle) {
      out.alt = { label: b.toggle.label, icon: b.toggle.icon, color: b.toggle.color, textColor: b.toggle.textColor };
      if (toggles.get(toggleKey(pageName, index))) out.on = true;
    }
    if (b.action && b.action.type === 'page') out.page = b.action.page;
    if (b.action && b.action.type === 'panel') out.does = { do: b.action.do, min: b.action.min };
    if (b.action && b.action.type === 'audio' && b.action.do === 'ptt') out.ptt = true; // works while held
    if (b.longPress) {
      out.long = true; // a half-second hold does something else
      if (b.longPress.type === 'page') out.longPage = b.longPress.page;
      if (b.longPress.type === 'panel') out.longDoes = { do: b.longPress.do, min: b.longPress.min };
    }
    if (b.span.w > 1 || b.span.h > 1) out.span = b.span;
    if (b.widget) {
      out.widget = b.widget;
      if (b.drive) out.drive = b.drive;
      if (!b.action) out.idle = true; // an info tile that does nothing when pressed
      // sound tiles: what they show (what a slider moves is looked up here again, never taken from the panel)
      if (b.target) out.target = b.target;
      if (b.app) out.app = b.app;
      if (b.target === 'device') { out.device = b.device; out.devId = b.id; }
      if (b.show) out.show = b.show;
      if (b.tileKey) { out.opt = b.opt; out.tk = b.tileKey; } // its data comes under this key
      if (b.items) { out.opt = b.opt; out.items = b.items.map((t) => publicButton(t, '', -1)); } // a stack
    }
    return out;
  }

  function publicConfig() {
    return {
      v: deck.version,
      now: Date.now(), // the PC's clock: running times on the tiles count from it
      rule: rules.page, // the page a rule wants now ('': none)
      app: VERSION, // the panel reloads itself when this changes (the app was updated)
      grid: deck.grid,
      sound: deck.sound,
      style: deck.style,
      panel: deck.panel,
      host: os.hostname(),
      error: deckError || undefined,
      pages: deck.pages.map((p) => ({
        name: p.name,
        hidden: p.hidden || undefined,
        on: p.on || undefined,
        stay: p.stay || undefined,
        rotate: p.rotate || undefined,
        buttons: p.buttons.map((b, i) => publicButton(b, p.name, i)),
      })),
    };
  }

  // ---------- live updates (server-sent events) ----------

  const oldPanels = new Set(); // devices already named in the log for showing a page from before 1.3
  const streams = new Map(); // response -> { panel: true for an iPad/phone, false for the app's editor; ip, dev: the device's own id }

  function broadcast(event, data, onlyEditors = false) {
    const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const [res, s] of streams) if (!onlyEditors || !s.panel) res.write(msg);
  }

  /** Remembers a phone or tablet under the id it made for itself, so a page can be meant for that one device. */
  function knownDevice(id, kind) {
    id = String(id || '');
    if (!/^[\w-]{6,40}$/.test(id)) return '';
    if (!stored.devices || typeof stored.devices !== 'object') stored.devices = {};
    const all = stored.devices;
    const old = Object.prototype.hasOwnProperty.call(all, id) ? all[id] : null;
    const day = new Date().toISOString().slice(0, 10);
    if (old && old.last === day && old.kind === kind) return id;
    if (old) Object.assign(old, { kind, last: day });
    else {
      const names = new Set(Object.values(all).map((d) => d.name));
      let name = kind;
      for (let i = 2; names.has(name); i++) name = `${kind} ${i}`;
      all[id] = { name, kind, last: day };
      // 40 are enough: the ones not seen for the longest time go first (never one a page is meant for)
      const used = new Set((deck ? deck.pages : []).map((p) => p.on));
      const extra = Object.keys(all).filter((k) => k !== id && !used.has('d:' + k)).sort((a, b) => (all[a].last < all[b].last ? -1 : 1));
      while (Object.keys(all).length > 40 && extra.length) delete all[extra.shift()];
    }
    writeSettings();
    return id;
  }

  const panelCount = () => { let n = 0; for (const s of streams.values()) if (s.panel) n++; return n; };

  function clientsChanged() {
    const count = panelCount();
    broadcast('clients', { count }, true);
    events.emit('clients', count);
  }

  function announceButtons() {
    broadcast('config', { v: deck ? deck.version : '', error: deckError || undefined });
  }

  stats.on('sample', (s) => broadcast('stats', s));

  const recent = []; // the last log lines, for the app's activity list
  onLog((line) => {
    recent.push(line);
    if (recent.length > 150) recent.shift();
    broadcast('log', { line }, true);
  });

  // a named event (not a comment), so the panel notices a connection that went quiet and shows the PC's clock
  const pingTimer = setInterval(() => { for (const res of streams.keys()) res.write(`event: ping\ndata: ${Date.now()}\n\n`); }, 20000);
  pingTimer.unref();

  let watchTimer = null;
  let watcher = null;

  // ---------- PIN ----------

  const attempts = new Map(); // ip -> { count, until }

  function checkPin(ip, pin) {
    const now = Date.now();
    const a = attempts.get(ip) || { count: 0, until: 0 };
    if (a.until > now) return { status: 429, error: `Çok fazla yanlış deneme. ${Math.ceil((a.until - now) / 1000)} sn bekle.` };
    if (crypto.timingSafeEqual(hmac('pin:' + String(pin)), hmac('pin:' + settings.pin))) {
      attempts.delete(ip);
      return { status: 200, token: TOKEN };
    }
    a.count++;
    if (a.count >= 5) { a.count = 0; a.until = now + 60000; }
    attempts.set(ip, a);
    log(`Yanlış PIN denemesi (${ip})`);
    return { status: 401, error: 'PIN yanlış' };
  }

  function authorized(req, url, ip) {
    if (isLoopback(ip) && !settings.localNeedsPin) return true;
    const given = String(req.headers['x-deck-token'] || url.searchParams.get('t') || '');
    if (given.length !== TOKEN.length) return false;
    return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(TOKEN));
  }

  // ---------- HTTP helpers ----------

  const TYPES = {
    '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
    '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
  };
  const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg)$/i;

  function sendJson(res, status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  }

  function serveFrom(res, base, rel) {
    let file;
    try { file = path.resolve(base, decodeURIComponent(rel)); } catch (e) { return sendJson(res, 400, { error: 'Geçersiz adres' }); }
    if (!file.startsWith(base + path.sep)) return sendJson(res, 404, { error: 'Bulunamadı' });
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) return sendJson(res, 404, { error: 'Bulunamadı' });
      const headers = {
        'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Content-Length': st.size,
        // The panel itself is never kept: an iPad starting a home screen app shows a kept page without asking whether it
        // is still the newest ("no-cache" only counts for a normal visit), so it would stay on an old version for good.
        'Cache-Control': /\.(html|js|css)$/i.test(file) ? 'no-store' : 'no-cache',
        'Last-Modified': st.mtime.toUTCString(),
        'X-Content-Type-Options': 'nosniff',
      };
      // an uploaded SVG is shown as a picture only, never run as a page
      // an add-on's frame may not go anywhere: its page is written into it (about:srcdoc)
      if (path.extname(file).toLowerCase() === '.html') headers['Content-Security-Policy'] = 'frame-src about:';
      if (path.extname(file).toLowerCase() === '.svg') headers['Content-Security-Policy'] = "default-src 'none'; style-src 'unsafe-inline'";
      res.writeHead(200, headers);
      fs.createReadStream(file).pipe(res);
    });
  }

  function readBody(req, limit = 8192) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (c) => {
        size += c.length;
        if (size > limit) { reject(new Error('İstek çok büyük')); req.destroy(); return; }
        chunks.push(c);
      });
      req.on('end', () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { reject(new Error('Geçersiz istek')); }
      });
      req.on('error', reject);
    });
  }

  const helper = new Helper();
  const obs = new Obs(() => settings);
  const soundpad = new Soundpad();
  /** One named part of ayarlar.json: get() and save(patch). */
  const part = (key) => ({
    get: () => stored[key] || {},
    save: (patch) => { stored[key] = Object.assign({}, stored[key], patch); writeSettings(); },
  });
  const steam = new Steam(BACKUPS);
  // the "discord" part of ayarlar.json: app id + secret and the sign-in it gives; the secret never leaves this PC
  const discord = new Discord(() => stored.discord || {}, (patch) => {
    stored.discord = Object.assign({}, stored.discord, patch);
    writeSettings();
  });
  // emergency mute, push-to-talk, sound profiles (kept in ayarlar.json), sliders
  const sound = new Sound(helper, {
    get: () => stored.audioProfiles,
    set: (profiles) => { stored.audioProfiles = profiles; writeSettings(); },
  });
  sound.on('ptt-end', (key, why) => log(why === 'max' ? '🎙 Bas-konuş 1 dakikayı geçti, mikrofon eski hâline döndü' : '🎙 Bas-konuş: panelden ses gelmedi, mikrofon eski hâline döndü'));
  const player = opts.player || null; // app/player.js: sound files and the radio (not in server.js)
    // a second PowerShell for asking (what's playing, sound state) so asking never holds up a button press
  const watchHelper = new Helper();
  const live = new Live(watchHelper);
  // listening to the PC's own sound makes Windows count this app as a program with sound
  const ownApp = path.basename(process.execPath).replace(/\.exe$/i, '').toLowerCase();
  const hiddenApp = () => (opts.player && opts.player.on && opts.player.on.size ? '' : ownApp);
  live.hideApp = hiddenApp;
  const ask = (cmd, ms) => watchHelper.send(cmd, ms);
  const store = new Store(path.join(DATA, 'kutucuklar.json')); // notes, lists, running timers
  const duck = new Duck({
    get: () => stored.duck, set: (d) => { stored.duck = d; writeSettings(); },
    makeHelper: () => new Helper(), voice: () => discord.voice, store, log,
  });
  duck.on('change', () => { applySync(); syncLive(); });
  sound.real = (app, volume) => duck.real(app, volume);
  const desk = new Desk({ ask, stored: () => stored, save: writeSettings, log });
  const usage = new Usage({ file: path.join(DATA, 'sureler.json'), ask, playing: () => !!(live.media && live.media.playing) });
  const cameras = new Cameras();
  const spotify = new Spotify(Object.assign(part('spotify'), {
    port: () => settings.port, host: os.hostname(),
    openApp: () => helper.send({ cmd: 'open', target: 'spotify:', args: '', cwd: '', hidden: false }),
  }));
  const friends = new SteamFriends({
    get: part('steamApi').get,
    me: async () => { const list = await steam.accounts(); return (list.find((a) => a.current) || list[0] || {}).id; },
  });
  const ha = new HomeAssistant(part('ha'));
  const capture = opts.capture || null; // app/capture.js: this PC's screen and sound (not in server.js)
  if (capture) capture.onSpectrum = (s) => broadcast('spec', s);
  const mirror = new Mirror({ ask: (cmd, ms) => helper.send(cmd, ms), store, capture, changed: () => { say('mirror'); events.emit('clients'); }, log });
  const actionCtx = { helper, obs, soundpad, steam, discord, sound, player, duck, desk, ha, spotify };
  live.on('media', (m) => { broadcast('media', m); say('media'); });
  live.on('audio', () => applySync());
  live.on('mixer', (m) => broadcast('mixer', m));
  live.on('meter', (m) => broadcast('meter', m));
  live.on('levels', (m) => broadcast('levels', m));
  let lastChannel = '';
  discord.on('voice', (v) => {
    broadcast('voice', v);
    // who is where changed (not just who talks): the channel list looks again
    const now = v.state + (discord.channel ? discord.channel.id : '') + (v.members || []).map((m) => m.id).join();
    if (now !== lastChannel) { lastChannel = now; say('vchannel'); rules.evaluate(); }
  });
  discord.on('settings', (s) => { applySync(); broadcast('dcset', s); });
  discord.on('note', (n) => note({ title: n.title.slice(0, 80), text: (stored.discord || {}).notify === 'full' ? n.text.slice(0, 400) : 'Yeni mesaj', icon: '💬', color: '#5865f2' }, ''));
  sound.on('change', () => applySync());

  // everything the richer tiles (lib/tiles.js) and the rules work with
  const bus = new EventEmitter();
  const say = (ev) => bus.emit('any', ev);
  const games = new Games(steam, helper, path.join(DATA, 'kapaklar'));
  const obsWatch = new ObsWatch(obs);
  obsWatch.on('change', () => { say('obs'); rules.evaluate(); });
  const rules = new Rules({
    helper: watchHelper, games, media: () => live.media, voice: () => discord.voice, obs: () => obsWatch.state,
  });
  rules.on('front', () => say('front'));
  rules.on('page', () => broadcast('goto', { page: rules.page }));
  rules.on('action', (r) => {
    log('⚙ Kural çalıştı' + (r.when === 'app' ? ': ' + r.apps.join(', ') : ''));
    runAction(r.action, actionCtx).then(() => { if (r.action.type === 'audio') live.poke(); }, (e) => log('✖ Kural: ' + e.message));
  });
  const inbox = [];         // what scripts sent with /api/notify, newest first
  const pushed = new Map(); // values from /api/push: key -> { v, title, unit, color, at }
  const NOTES_A_MINUTE = 30;
  let lastNotes = []; // when the last notifications came, so a runaway script (or a busy channel) cannot flood the panel
  /** Puts a notification in the list and on every panel. False when there were too many in the last minute. */
  function note(n, ring) {
    const now = Date.now();
    lastNotes = lastNotes.filter((t) => now - t < 60000);
    if (lastNotes.length >= NOTES_A_MINUTE) return false;
    lastNotes.push(now);
    inbox.unshift(Object.assign({ id: crypto.randomBytes(4).toString('hex'), at: now }, n));
    inbox.length = Math.min(inbox.length, 50);
    say('inbox');
    broadcast('alert', Object.assign({ sound: ring }, n));
    return true;
  }
  const tileCtx = {
    bus, live, discord, obs, obsWatch, games, rules, helper, log, lyrics: new Lyrics(), data: DATA, sound,
    store, inbox, pushed, rates: new Rates(), clips: new Clips(), addons, player,
    capture, mirror, hiddenApp, cameras, usage, spotify, friends, ha, batteries: () => batteries(ask), ask,
    alert: (a) => broadcast('alert', a), // a banner (and a sound) on every panel
  };
  tileCtx.musicSleep = new MusicSleep(tileCtx);
  tileCtx.radio = new Radio(tileCtx);
  if (player) player.onLost = (id) => { if (id === 'radio') tileCtx.radio.lost(); };
  const hub = new TileHub(tileCtx, (key, data) => broadcast('tile', { k: key, d: data }));
  updateLiveNeeds();

  const gallery = new Gallery();

  /** Is this line of a design's risk list ('e:<id>') an add-on that is installed here, letter for letter? */
  function haveIt(risk, pkg) {
    const a = risk.startsWith('e:') && pkg.addons.find((x) => x.id === risk.slice(2));
    return !!a && JSON.stringify(addons.get(a.id)) === JSON.stringify(a);
  }

  /** An add-on came, went or was edited: its tiles look again, and some may want the system info now. */
  function addonsChanged() {
    updateStatsNeeds();
    say('addons');
  }

  /** What the live tiles show right now (for a panel that just connected). */
  const liveNow = () => ({
    media: live.media, voice: discord.voice, mixer: live.mixer, meter: live.meter, dcset: discord.settings, tiles: hub.all(),
  });

  /** A game's cover (?k=<game id>), found by this PC's own list. */
  async function sendArt(res, url) {
    let file = '';
    try { file = await games.cover(String(url.searchParams.get('k') || '')); } catch (e) { /* no picture then */ }
    if (!file) { res.writeHead(404, { 'Cache-Control': 'max-age=600' }); res.end(); return; }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'image/jpeg', 'Content-Length': buf.length, 'Cache-Control': 'private, max-age=86400' });
      res.end(buf);
    });
  }

  /** The page of an add-on tile. As plain text: opened by itself it is no web page, only the panel puts it in its locked frame. */
  function sendAddon(res, url) {
    const t = hub.tiles.get(String(url.searchParams.get('k') || ''));
    const a = t && t.type === 'addon' ? addons.get(t.opt.addon) : null;
    if (!a) return sendJson(res, 404, { error: 'Eklenti yüklü değil' });
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'no-store' });
    res.end(pageOf(a));
  }

  let photo = { file: '', buf: null, busy: null }; // the last picture of a photo tile, made small

  async function sendPhoto(res, url) {
    const file = hub.file(String(url.searchParams.get('k') || ''));
    if (!file) { res.writeHead(404, { 'Cache-Control': 'no-store' }); res.end(); return; }
    if (photo.file !== file) {
      const out = path.join(os.tmpdir(), `control-deck-foto-${process.pid}-${Date.now()}.jpg`);
      const job = { file, buf: null, busy: null };
      job.busy = watchHelper.send({ cmd: 'photo', from: file, to: out, max: 1280 }, 20000).then(() => { job.buf = fs.readFileSync(out); })
        .finally(() => { try { fs.unlinkSync(out); } catch (e) { /* never made */ } });
      photo = job;
    }
    const job = photo;
    try { await job.busy; } catch (e) { if (photo === job) photo = { file: '', buf: null, busy: null }; res.writeHead(404, { 'Cache-Control': 'no-store' }); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': job.buf.length, 'Cache-Control': 'private, max-age=600' });
    res.end(job.buf);
  }

  const seen = new Map(); // "device picture|tile" -> number of the last picture it got

  /** The next picture of a screen or camera tile (?k=tile, c=the page's own number, s=which screen, v=how big the device is). Waits for a new one. */
  async function sendFrame(res, url, panel) {
    const k = String(url.searchParams.get('k') || '');
    const who = String(url.searchParams.get('c') || '').slice(0, 40) + '|' + k + '|' + String(url.searchParams.get('s') || '').slice(0, 2);
    try {
      const size = /^(\d{2,5})x(\d{2,5})$/.exec(url.searchParams.get('v') || '') || [];
      const f = await hub.frame(k, seen.get(who) || 0, url.searchParams.get('s'), Object.assign({ panel, who: who.slice(0, who.lastIndexOf('|')), took: Number(url.searchParams.get('t')) || 0, px: Number(url.searchParams.get('p')) || 0 }, viewOf(size[1], size[2])));
      seen.delete(who); // to the end of the line
      seen.set(who, f.n);
      if (seen.size > 200) seen.delete(seen.keys().next().value);
      if (res.destroyed) return;
      res.writeHead(200, { 'Content-Type': f.buf[0] === 0x89 ? 'image/png' : 'image/jpeg', 'Content-Length': f.buf.length, 'Cache-Control': 'no-store', 'X-Waited': String(Math.round(f.waited || 0)) });
      res.end(f.buf);
    } catch (e) { if (!res.destroyed) sendJson(res, e.status || 502, { ok: false, error: e.message }); }
  }

  /** This PC's sound as it plays: 16-bit stereo, 48000 a second, until the device goes away. Only while a "listen" tile exists. */
  function sendSound(req, res) {
    if (!capture || ![...hub.tiles.values()].some((t) => t.type === 'listen')) return sendJson(res, 404, { ok: false, error: capture ? 'Bilgisayar sesi kutucuğu yok' : 'Bu kutucuk sadece Control Deck uygulamasında çalışır' });
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    if (res.flushHeaders) res.flushHeaders();
    req.socket.setNoDelay(true);
    // a device that cannot keep up misses a piece instead of falling behind more and more
    const off = capture.listen((buf) => { if (!stopped && res.writableLength < 96000) res.write(buf); });
    log(`🎧 Bilgisayar sesi dinleniyor (${deviceName(req.headers['user-agent'])}, ${normalizeIp(req.socket.remoteAddress)})`);
    listeners.add(res);
    res.on('close', () => { listeners.delete(res); off(); });
    return undefined;
  }
  const listeners = new Set();

  // ---------- webhooks: scripts and other programs send values, notifications and page changes ----------

  const hooks = () => stored.hooks || {};

  /** POST /api/push, /api/notify, /api/goto with the key from Ayarlar → Webhook (X-Deck-Key header or ?key=). */
  function webhook(what, body) {
    const str = (v, max) => (v == null ? '' : String(v).slice(0, max));
    const color = /^#[0-9a-f]{6}$/i.test(String(body.color || '')) ? body.color : '';
    if (what === 'push') {
      const key = str(body.key, 60).trim();
      if (!/^[\w.-]+$/.test(key)) return [400, { ok: false, error: '"key" eksik (harf, rakam, - ve _)' }];
      if (body.value === undefined) return [400, { ok: false, error: '"value" eksik' }];
      if (!pushed.has(key) && pushed.size >= 200) return [429, { ok: false, error: 'En fazla 200 değer tutulur' }];
      pushed.set(key, { v: str(body.value, 60), title: str(body.title, 60), unit: str(body.unit, 12), color, at: Date.now() });
      say('push');
      return [200, { ok: true }];
    }
    if (what === 'notify') {
      const n = { title: str(body.title, 80), text: str(body.text, 400), icon: str(body.icon, 8) || '🔔', color };
      if (!n.title && !n.text) return [400, { ok: false, error: '"title" ya da "text" eksik' }];
      if (!note(n, body.sound === false ? '' : body.sound === 'alarm' ? 'alarm' : 'ding')) return [429, { ok: false, error: `Dakikada en fazla ${NOTES_A_MINUTE} bildirim` }];
      return [200, { ok: true }];
    }
    const page = str(body.page, 100);
    if (!deck || !deck.pages.some((p) => p.name === page)) return [404, { ok: false, error: `"${page}" adlı sayfa yok` }];
    broadcast('show', { page });
    return [200, { ok: true }];
  }

  function hookAllowed(req, url) {
    const given = String(req.headers['x-deck-key'] || url.searchParams.get('key') || '');
    const key = String(hooks().key || '');
    return !!hooks().on && key.length >= 16 && given.length === key.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(key));
  }

  function sendCover(res, url) {
    const c = live.cover;
    if (!c || String(c.id) !== url.searchParams.get('k')) { res.writeHead(404, { 'Cache-Control': 'no-store' }); res.end(); return; }
    res.writeHead(200, { 'Content-Type': c.type, 'Content-Length': c.buf.length, 'Cache-Control': 'private, max-age=3600' });
    res.end(c.buf);
  }

  // ---------- pressing a button ----------

  async function press(body) {
    if (!deck) return [503, { ok: false, error: deckError || 'Butonlar yüklenmedi' }];
    if (body.v !== deck.version) return [409, { ok: false, error: 'Butonlar değişti', reload: true }];
    const page = deck.pages[body.page];
    let button = page && page.buttons[body.index];
    if (button && button.items && body.sub !== undefined) button = button.items[body.sub]; // a tile inside a stack
    if (!button) return [404, { ok: false, error: 'Buton bulunamadı' }];
    const where = { page: body.page, index: body.index };
    const name = `${page.name} › ${button.label || button.icon || (body.index + 1) + '. buton'}`;
    if (button.error) return [400, { ok: false, error: button.error }];
    const key = toggleKey(page.name, body.index);
    const long = body.long === true; // held for half a second: the button's other action, the state stays
    if (long && !button.longPress) return [404, { ok: false, error: 'Bu butonda uzun basma yok' }];
    const on = !long && !!(button.toggle && toggles.get(key));
    const action = long ? button.longPress : on && button.toggle.action ? button.toggle.action : button.action;
    if (!action) return [200, { ok: true }]; // an info tile without a press action
    const started = Date.now();
    try {
      await runAction(action, actionCtx);
      if (action.type === 'audio') live.poke();
    } catch (e) {
      log(`✖ ${name}${long ? ' (uzun)' : ''}: ${e.message}`);
      broadcast('pressed', Object.assign({ ok: false }, where), true);
      return [500, { ok: false, error: e.message }];
    }
    log(`▶ ${name}${long ? ' (uzun)' : ''} (${Date.now() - started} ms)`);
    const result = { ok: true };
    if (button.toggle && !long) {
      toggles.set(key, !on);
      result.on = !on;
      broadcast('state', Object.assign({ v: deck.version, on: !on }, where));
    }
    broadcast('pressed', Object.assign({ ok: true }, where), true);
    return [200, result];
  }

  // ---------- sound tiles and push-to-talk ----------

  /** The tile or button the panel means, checked against the current butonlar.json. */
  function buttonAt(body) {
    if (!deck) return [503, { ok: false, error: deckError || 'Butonlar yüklenmedi' }];
    if (body.v !== deck.version) return [409, { ok: false, error: 'Butonlar değişti', reload: true }];
    const page = deck.pages[body.page];
    let b = page && page.buttons[body.index];
    if (b && b.items && body.sub !== undefined) b = b.items[body.sub]; // a tile inside a stack
    if (!b) return [404, { ok: false, error: 'Buton bulunamadı' }];
    if (b.error) return [400, { ok: false, error: b.error }];
    return [0, b, page];
  }

  const sameName = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();

  /** A slider, mute button or device row inside a sound tile. What it changes comes from butonlar.json and from this
   *  PC's own device and program lists; the panel only says which row and the new value. */
  async function control(body) {
    if (body.strip) return discordStrip(String(body.strip));
    const [status, b] = buttonAt(body);
    if (status) return [status, b];
    if (b.tileKey) {
      try {
        const r = await hub.control(b, body);
        return [200, Object.assign({ ok: true }, r)];
      } catch (e) {
        if (e.status !== 400) log(`✖ ${b.label || b.widget}: ${e.message}`);
        return [e.status || 500, { ok: false, error: e.message }];
      }
    }
    if (!AUDIO_TILES.includes(b.widget)) return [400, { ok: false, error: 'Bu bir ses kutucuğu değil' }];
    const op = body.op;
    if (!['vol', 'mute', 'dev'].includes(op)) return [400, { ok: false, error: 'Geçersiz istek' }];
    const value = Number(body.value);
    if (op === 'vol' && !Number.isFinite(value)) return [400, { ok: false, error: 'Geçersiz değer' }];
    const level = op === 'vol' ? Math.max(0, Math.min(100, Math.round(value))) : -1;
    const mute = op === 'mute' ? -1 : -2;
    const snap = live.mixer;
    const key = String(body.key || '');
    const notYet = [503, { ok: false, error: 'Ses bilgisi henüz gelmedi, birazdan tekrar dene' }];
    let cmd = null;
    if (b.widget === 'devices') {
      if (op !== 'dev') return [400, { ok: false, error: 'Geçersiz istek' }];
      if (!snap) return notYet;
      for (const flow of ['output', 'input']) {
        if (b.show !== 'both' && b.show !== flow) continue;
        const d = snap[flow + 's'].find((x) => x.id === key);
        if (d) cmd = { op: 'default', flow, id: d.id, name: d.name };
      }
      if (!cmd) return [404, { ok: false, error: 'Bu aygıt artık yok' }];
    } else if (op === 'dev') {
      return [400, { ok: false, error: 'Geçersiz istek' }];
    } else if (b.widget === 'mic') {
      cmd = op === 'mute' ? { op: 'mic', state: -1 } : { op: 'endpoint', flow: 'input', id: '', level, mute };
    } else {
      // the volume tile has one target; the mixer has the main volume and one row per program
      let target = b.widget === 'volume' ? b.target : key === 'master' ? 'master' : 'app';
      let app = b.app;
      if (b.widget === 'mixer' && target === 'app') {
        if (!snap) return notYet;
        const hit = snap.apps.find((a) => 'app:' + a.app.toLowerCase() === key.toLowerCase());
        if (!hit) return [404, { ok: false, error: 'Bu program artık ses çıkarmıyor' }];
        app = hit.app;
      }
      if (target === 'master') cmd = { op: 'endpoint', flow: 'output', id: '', level, mute };
      else if (target === 'app') cmd = { op: 'appset', app, level, mute };
      else {
        if (!snap) return notYet;
        const d = snap.outputs.find((x) => sameDevice(x, b.id, b.device));
        if (!d) return [404, { ok: false, error: 'Ses aygıtı bulunamadı (bağlı değil ya da adı değişmiş)' }];
        cmd = { op: 'endpoint', flow: 'output', id: d.id, level, mute };
        target = 'device:' + d.id;
      }
      if (op === 'vol') {
        try { await sound.set(target + ':' + (app || ''), cmd); } catch (e) { return [500, { ok: false, error: e.message }]; }
        live.poke();
        return [200, { ok: true }];
      }
    }
    try {
      await sound.audio(cmd);
    } catch (e) {
      log(`✖ ${b.label || b.widget}: ${e.message}`);
      return [500, { ok: false, error: e.message }];
    }
    if (op === 'dev') log(`🔈 ${cmd.flow === 'input' ? 'Mikrofon' : 'Ses çıkışı'}: ${cmd.name}`);
    live.poke();
    return [200, { ok: true }];
  }

  /** The Discord strip at the bottom of the panel (only when it is turned on in the settings). */
  async function discordStrip(what) {
    if (!deck || !deck.panel.dcbar) return [400, { ok: false, error: 'Discord şeridi kapalı' }];
    if (!['mute', 'deaf', 'leave'].includes(what)) return [400, { ok: false, error: 'Geçersiz istek' }];
    try { await discord.run({ do: what, state: 'toggle' }); return [200, { ok: true }]; } catch (e) { return [500, { ok: false, error: e.message }]; }
  }

  /** Push-to-talk: down, "still held" every second, up. */
  async function hold(body) {
    const [status, b, page] = buttonAt(body);
    if (status) return [status, b];
    if (!b.action || b.action.type !== 'audio' || b.action.do !== 'ptt') return [400, { ok: false, error: 'Bu bir bas-konuş butonu değil' }];
    const key = toggleKey(page.name, body.index);
    try {
      if (body.state === 'down') {
        await sound.pttDown(key);
        log(`🎙 ${page.name} › ${b.label || 'Bas-konuş'}`);
        live.poke();
        return [200, { ok: true }];
      }
      if (body.state === 'alive') return [200, { ok: sound.pttAlive(key) }];
      await sound.pttUp(key);
      live.poke();
      return [200, { ok: true }];
    } catch (e) {
      log(`✖ Bas-konuş: ${e.message}`);
      return [500, { ok: false, error: e.message }];
    }
  }

  async function handleApi(req, res, url, ip) {
    const route = `${req.method} ${url.pathname}`;

    if (route === 'POST /api/login') {
      let body;
      try { body = await readBody(req); } catch (e) { return sendJson(res, 400, { error: e.message }); }
      const r = checkPin(ip, body.pin);
      if (r.status === 200) log(`Yeni cihaz giriş yaptı (${ip})`);
      return sendJson(res, r.status, r.token ? { ok: true, token: r.token } : { ok: false, error: r.error });
    }

    if (route === 'POST /api/push' || route === 'POST /api/notify' || route === 'POST /api/goto') {
      if (!hooks().on) return sendJson(res, 403, { ok: false, error: 'Webhook kapalı (Control Deck → Ayarlar → Webhook)' });
      if (!hookAllowed(req, url)) return sendJson(res, 401, { ok: false, error: 'Anahtar yanlış' });
      let body;
      try { body = await readBody(req); } catch (e) { return sendJson(res, 400, { ok: false, error: e.message }); }
      const [status, result] = webhook(url.pathname.slice(5), body && typeof body === 'object' ? body : {});
      return sendJson(res, status, result);
    }

    if (!authorized(req, url, ip)) {
      return sendJson(res, 401, { ok: false, needPin: true, pinLength: settings.pin.length });
    }

    if (route === 'GET /api/config') {
      // A panel page left open since before 1.3 cannot reload itself and draws new tiles as empty boxes: it shows this
      // text instead. (1.3 and later reload on "hello" anyway; scripts that read the buttons are left alone.)
      if (!url.searchParams.has('panel') && /Mozilla/.test(req.headers['user-agent'] || '')) {
        if (!oldPanels.has(ip)) { oldPanels.add(ip); log(`Eski panel sayfası açık (${deviceName(req.headers['user-agent'])}, ${ip}): Deck'i kapatıp aç, olmazsa ana ekran simgesini silip yeniden ekle`); }
        return sendJson(res, 409, { ok: false, app: VERSION, error: OLD_PANEL });
      }
      if (!deck) return sendJson(res, 503, { ok: false, error: deckError || 'Butonlar yüklenmedi' });
      return sendJson(res, 200, publicConfig());
    }

    if (route === 'GET /api/stats') return sendJson(res, 200, { history: stats.history });

    if (route === 'GET /api/live') return sendJson(res, 200, liveNow());

    if (route === 'GET /api/cover') return sendCover(res, url);

    if (route === 'GET /api/art') return sendArt(res, url);

    if (route === 'GET /api/photo') return sendPhoto(res, url);

    if (route === 'GET /api/addon') return sendAddon(res, url);

    if (route === 'GET /api/frame') return sendFrame(res, url, true);

    if (route === 'GET /api/listen') return sendSound(req, res);

    if (route === 'POST /api/press' || route === 'POST /api/control' || route === 'POST /api/hold') {
      let body;
      try { body = await readBody(req, 32768); } catch (e) { return sendJson(res, 400, { error: e.message }); }
      const run = route === 'POST /api/press' ? press : route === 'POST /api/control' ? control : hold;
      const [status, result] = await run(body);
      return sendJson(res, status, result);
    }

    if (route === 'GET /api/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        Connection: 'keep-alive',
      });
      res.write('retry: 2000\n\n');
      res.write(`event: hello\ndata: ${JSON.stringify({ v: deck ? deck.version : '', app: VERSION })}\n\n`);
      const panel = !(url.searchParams.get('from') === 'editor' && isLoopback(ip)); // the app listens too, but is not a panel
      const dev = panel ? knownDevice(url.searchParams.get('dev'), deviceName(req.headers['user-agent'])) : '';
      streams.set(res, { panel, ip, dev });
      syncStats();
      const who = `${dev ? stored.devices[dev].name : deviceName(req.headers['user-agent'])}, ${ip}`;
      if (panel) { log(`Panel bağlandı (${who})`); clientsChanged(); }
      req.on('close', () => {
        if (stopped) return;
        streams.delete(res);
        syncStats();
        if (panel) { log(`Panel ayrıldı (${who})`); clientsChanged(); }
      });
      return;
    }

    return sendJson(res, 404, { error: 'Bulunamadı' });
  }

  // ---------- editor (this PC only) ----------

  /** Per-button mistakes of an edited file, for the editor's red marks. Throws for a file that cannot be used at all. */
  function buttonErrors(data) {
    const compiled = compileButtons(data);
    const errors = [];
    compiled.pages.forEach((p, page) => eachButton(p, (b, index) => { if (b.error) errors.push({ page, index, error: b.error }); }));
    return { errors, tiles: tileKeys(compiled), ruleErrors: compiled.rules.map((r) => r.error) };
  }

  /** Under which key each tile's data comes: { "page:index": key } (the editor draws the tiles too). */
  function tileKeys(compiled) {
    const out = {};
    for (const [pi, p] of compiled ? compiled.pages.entries() : []) eachButton(p, (b, i, k) => { if (b.tileKey) out[pi + ':' + i + (k < 0 ? '' : '.' + k)] = b.tileKey; });
    return out;
  }

  const today = () => new Date().toISOString().slice(0, 10);

  /** One copy of butonlar.json per day (the last 14 days), taken before the first save of the day. */
  function backupBeforeSave(current) {
    if (!current) return;
    fs.mkdirSync(BACKUPS, { recursive: true });
    const file = path.join(BACKUPS, `butonlar-${today()}.json`);
    if (fs.existsSync(file)) return;
    fs.writeFileSync(file, current);
    const old = listBackups().slice(14);
    for (const b of old) { try { fs.unlinkSync(path.join(BACKUPS, b.name)); } catch (e) { /* in use */ } }
  }

  function listBackups() {
    try {
      return fs.readdirSync(BACKUPS).filter((f) => /^butonlar-[\d-]+\.json$/.test(f)).sort().reverse()
        .map((name) => ({ name, date: name.slice(9, 19), size: fs.statSync(path.join(BACKUPS, name)).size }));
    } catch (e) { return []; }
  }

  let appsCache = null;

  /** The Start menu's apps (desktop and Store apps), opened through shell:AppsFolder like the Start menu does. */
  async function listApps() {
    if (appsCache && Date.now() - appsCache.at < 5 * 60000) return appsCache.list;
    const out = await powershell('$a = @(Get-StartApps | Sort-Object Name | ForEach-Object { [pscustomobject]@{ name = $_.Name; id = $_.AppID } }); ' +
      '[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((ConvertTo-Json -InputObject $a -Compress)))').catch((e) => {
      throw new Error('Uygulama listesi alınamadı: ' + e.message);
    });
    let list;
    try { list = fromBase64Json(out) || []; } catch (e) { throw new Error('Uygulama listesi okunamadı'); }
    list = list.filter((a) => a && a.name && a.id && !/uninstall|kaldır/i.test(a.name) && !/^https?:/i.test(a.id));
    appsCache = { at: Date.now(), list };
    return list;
  }

  async function networkStatus() {
    const out = await powershell(
      '$p = @(Get-NetConnectionProfile -ErrorAction SilentlyContinue | ForEach-Object { [pscustomobject]@{ alias = [string]$_.InterfaceAlias; name = [string]$_.Name; category = [string]$_.NetworkCategory } }); ' +
      "$r = [bool](Get-NetFirewallRule -DisplayName 'Control Deck' -ErrorAction SilentlyContinue); " +
      '[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((ConvertTo-Json -InputObject ([pscustomobject]@{ profiles = $p; rule = $r }) -Compress -Depth 4)))');
    return fromBase64Json(out);
  }

  /** Makes the home network "Private" and lets the iPad in through the firewall. Windows asks for permission first. */
  async function fixNetwork() {
    const port = Number(settings.port);
    const inner = "$ErrorActionPreference = 'Stop'; " +
      "Get-NetConnectionProfile | Where-Object { $_.NetworkCategory -eq 'Public' } | ForEach-Object { Set-NetConnectionProfile -InterfaceIndex $_.InterfaceIndex -NetworkCategory Private }; " +
      "Get-NetFirewallRule -DisplayName 'Control Deck' -ErrorAction SilentlyContinue | Remove-NetFirewallRule; " +
      `New-NetFirewallRule -DisplayName 'Control Deck' -Description 'Control Deck iPad paneli' -Direction Inbound -Action Allow -Protocol TCP -LocalPort ${port} -Profile Private,Domain | Out-Null`;
    const innerEncoded = Buffer.from(inner, 'utf16le').toString('base64');
    await powershell("$p = Start-Process powershell.exe -Verb RunAs -Wait -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile','-NonInteractive','-EncodedCommand','" +
      innerEncoded + "'; exit $p.ExitCode", 120000).catch((e) => {
      throw new Error(/cancel|iptal/i.test(e.message) ? 'Windows izni verilmedi' : 'Ayarlanamadı: ' + e.message);
    });
    log('Ağ izni ayarlandı (Özel ağ + güvenlik duvarı kuralı)');
  }

  function listIcons() {
    try { return fs.readdirSync(ICONS).filter((f) => IMAGE_EXT.test(f)).sort(); } catch (e) { return []; }
  }

  const safeName = (name, fallback) => String(name || '').replace(/[^\p{L}\p{N}_.-]+/gu, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 40) || fallback;

  function saveIcon(name, base64) {
    const ext = path.extname(String(name || '')).toLowerCase();
    if (!IMAGE_EXT.test(ext)) throw new Error('Sadece png, jpg, gif, webp ya da svg yüklenebilir');
    const data = Buffer.from(String(base64 || ''), 'base64');
    if (!data.length) throw new Error('Dosya boş');
    if (data.length > 3 * 1024 * 1024) throw new Error('Resim en fazla 3 MB olabilir');
    const base = safeName(path.basename(String(name), path.extname(String(name))), 'resim');
    fs.mkdirSync(ICONS, { recursive: true });
    let file = base + ext;
    for (let i = 2; fs.existsSync(path.join(ICONS, file)); i++) file = `${base}-${i}${ext}`;
    fs.writeFileSync(path.join(ICONS, file), data);
    return file;
  }

  function deleteIcon(name) {
    const file = path.basename(String(name || ''));
    if (!IMAGE_EXT.test(file)) throw new Error('Geçersiz dosya');
    fs.unlinkSync(path.join(ICONS, file));
  }

  /** What the shell can draw an icon for: a Start menu app, or a program / shortcut file on disk. */
  function iconSource(a) {
    if (!a || a.type !== 'open' || !a.target) return '';
    const args = String(a.args || '').trim();
    const appId = /^shell:AppsFolder\\(.+)$/i.exec(args);
    if (appId && /^explorer(\.exe)?$/i.test(a.target)) return 'shell:AppsFolder\\' + appId[1];
    const target = expandEnv(a.target).replace(/^"|"$/g, '');
    if (/^[a-z]:\\/i.test(target) && fs.existsSync(target)) return target;
    if (/^[\w .-]+\.(exe|lnk)$/i.test(target)) {
      const windir = process.env.SystemRoot || 'C:\\Windows';
      for (const dir of [path.join(windir, 'System32'), windir]) {
        if (fs.existsSync(path.join(dir, target))) return path.join(dir, target);
      }
    }
    return '';
  }

  async function appIcon(action, name) {
    const source = iconSource(action);
    if (!source) throw new Error('Bu eylem için simge alınamıyor. Sadece programlarda ve Başlat menüsü uygulamalarında olur.');
    fs.mkdirSync(ICONS, { recursive: true });
    const base = 'uygulama-' + safeName(name || path.basename(source, path.extname(source)).split('!')[0].split('_')[0], 'simge');
    const file = base + '.png';
    await helper.send({ cmd: 'icon', name: source, size: 256, out: path.join(ICONS, file) }, 20000);
    return file;
  }

  function info() {
    const addresses = settings.host === '0.0.0.0' ? lanAddresses() : [];
    const urls = addresses.map((a) => ({ name: a.name, url: `http://${a.address}:${settings.port}` }));
    return {
      version: VERSION,
      port: settings.port,
      pin: settings.pin,
      urls,
      clients: panelCount(),
      gone: mirror.gone(), // programs whose window is on a tablet only
      dataDir: DATA,
      local: `http://127.0.0.1:${settings.port}`,
    };
  }

  function editorSettings() {
    return {
      pin: stored.pin,
      port: stored.port,
      portInUse: settings.port,
      obs: { url: (stored.obs && stored.obs.url) || 'ws://127.0.0.1:4455', password: (stored.obs && stored.obs.password) || '' },
      discord: discordInfo(),
      hooks: { on: !!hooks().on, key: hooks().key || '' },
      duck: cleanDuck(stored.duck),
      spotify: Object.assign(spotify.info(), { redirect: spotify.redirect() }),
      // keys never go back to the window: only whether there is one
      steamApi: { hasKey: !!(stored.steamApi || {}).key, id: (stored.steamApi || {}).id || '' },
      ha: { url: (stored.ha || {}).url || '', hasToken: !!(stored.ha || {}).token },
      devices: deviceList(),
    };
  }

  function discordInfo() {
    const d = stored.discord || {};
    return { clientId: d.clientId || '', hasSecret: !!d.clientSecret, connected: !!d.refreshToken, user: d.user || null, notify: d.notify || '', notifyOk: !!d.notifyOk, notifyError: discord.noteError || '' };
  }

  function deviceList() {
    const here = new Set([...streams.values()].map((s) => s.dev).filter(Boolean));
    return Object.entries(stored.devices || {}).map(([id, d]) => ({ id, name: d.name, kind: d.kind, last: d.last, on: here.has(id) }))
      .sort((a, b) => b.on - a.on || (a.last < b.last ? 1 : -1));
  }

  function updateSettings(body) {
    const notes = [];
    if (body.randomPin) body.pin = randomPin();
    if (body.pin !== undefined && String(body.pin) !== stored.pin) {
      const pin = String(body.pin).trim();
      if (!/^\d{4,8}$/.test(pin)) throw new Error('PIN 4 ile 8 rakam arasında olmalı');
      stored.pin = pin;
      settings.pin = pin;
      TOKEN = hmac('deck-token:' + pin).toString('hex');
      attempts.clear();
      // connected panels drop their stream, find their token no longer works and show the PIN screen
      for (const [res, s] of streams) if (s.panel) res.end();
      log('PIN değiştirildi; bağlı cihazlar yeni PIN\'i girmeli');
      notes.push('pin');
    }
    if (body.port !== undefined && Number(body.port) !== Number(stored.port)) {
      const port = Number(body.port);
      if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Port 1024 ile 65535 arasında olmalı');
      stored.port = port;
      notes.push('restart');
      log(`Port ${port} olarak ayarlandı (yeniden başlatınca geçerli olur)`);
    }
    if (body.obs && typeof body.obs === 'object') {
      const url = String(body.obs.url || '').trim() || 'ws://127.0.0.1:4455';
      if (!/^wss?:\/\/./i.test(url)) throw new Error('OBS adresi ws:// ile başlamalı (örnek: ws://127.0.0.1:4455)');
      stored.obs = { url, password: String(body.obs.password || '') };
      settings.obs = stored.obs;
      obs.reset();
    }
    if (body.hooks && typeof body.hooks === 'object') {
      const h = Object.assign({}, stored.hooks);
      if (body.hooks.on !== undefined) h.on = !!body.hooks.on;
      if (!h.key || body.hooks.newKey) h.key = crypto.randomBytes(18).toString('hex');
      stored.hooks = h;
    }
    if (body.duck && typeof body.duck === 'object') {
      const d = cleanDuck(Object.assign({}, stored.duck, body.duck));
      if (d.on && !d.apps.length) throw new Error('Önce hangi programların kısılacağını seç');
      stored.duck = d;
      duck.sync().catch(() => {});
    }
    if (body.discordNotify !== undefined) {
      stored.discord = Object.assign({}, stored.discord, { notify: ['name', 'full'].includes(body.discordNotify) ? body.discordNotify : '' });
      syncLive();
      if (stored.discord.notify && stored.discord.notifyOk) discord.retryWatch(0);
    }
    if (body.steamApi && typeof body.steamApi === 'object') {
      const key = String(body.steamApi.key || '').trim();
      const id = String(body.steamApi.id || '').trim();
      if (key && !/^[0-9a-f]{32}$/i.test(key)) throw new Error('Steam Web API anahtarı 32 harf ve rakamdan oluşur');
      if (id && !/^\d{17}$/.test(id)) throw new Error('SteamID64 17 rakamdır (boş bırakırsan bu bilgisayardaki hesap kullanılır)');
      stored.steamApi = body.steamApi.remove ? {} : { key: key || (stored.steamApi || {}).key || '', id };
      friends.ids = null;
      say('friends');
    }
    if (body.ha && typeof body.ha === 'object') {
      const url = String(body.ha.url || '').trim().replace(/\/+$/, '');
      if (url && !/^https?:\/\/[^\s/]+/i.test(url)) throw new Error('Home Assistant adresi http:// ile başlamalı (örnek: http://192.168.1.50:8123)');
      const old = stored.ha || {};
      // a new address never gets the old token by itself
      const same = url && old.url && new URL(url).host === new URL(old.url).host;
      stored.ha = body.ha.remove ? {} : { url, token: String(body.ha.token || '').trim() || (same ? old.token : '') || '' };
      say('ha');
    }
    if (body.device && typeof body.device === 'object') {
      const id = String(body.device.id || '');
      if (!stored.devices || !Object.prototype.hasOwnProperty.call(stored.devices, id)) throw new Error('Bu cihaz artık listede yok');
      if (body.device.remove) delete stored.devices[id];
      else {
        const name = String(body.device.name || '').trim().replace(/\s+/g, ' ').slice(0, 40);
        if (!name) throw new Error('Cihaza bir ad ver');
        stored.devices[id].name = name;
      }
    }
    writeSettings();
    events.emit('settings', info());
    return notes;
  }

  async function handleEditor(req, res, url) {
    const route = `${req.method} ${url.pathname}`;
    const body = req.method === 'POST' ? await readBody(req, url.pathname.startsWith('/api/editor/share/') ? 16 * 1024 * 1024 : 4 * 1024 * 1024) : null;

    switch (route) {
      case 'GET /api/editor/state': {
        let raw = '';
        try { raw = readText(BUTTONS_FILE); } catch (e) { /* new file */ }
        let data = null;
        let parseError = '';
        if (raw) { try { data = JSON.parse(raw); } catch (e) { parseError = e.message; } }
        const i = Object.assign(info(), { devices: deviceList() });
        i.urls.forEach((u) => { u.qr = qrSvg(u.url); });
        return sendJson(res, 200, {
          version: raw ? versionOf(raw) : '', data, parseError, tiles: tileKeys(deck),
          info: i, keys: Object.keys(KEYS), media: Object.keys(MEDIA), log: recent.slice(-80), drives: drives(),
        });
      }

      case 'GET /api/editor/stats':
        return sendJson(res, 200, { history: stats.history });

      case 'GET /api/editor/live':
        return sendJson(res, 200, liveNow());

      case 'GET /api/editor/cover':
        return sendCover(res, url);

      case 'GET /api/editor/art':
        return sendArt(res, url);

      case 'GET /api/editor/photo':
        return sendPhoto(res, url);

      case 'GET /api/editor/addon':
        return sendAddon(res, url);

      case 'GET /api/editor/frame':
        return sendFrame(res, url, false);

      case 'POST /api/editor/home': // the windows that are on a tablet only
        await mirror.home();
        return sendJson(res, 200, { ok: true });

      case 'GET /api/editor/screens':
        try { return sendJson(res, 200, { ok: true, n: capture ? await capture.screens() : 0 }); } catch (e) { return sendJson(res, 200, { ok: false, error: e.message }); }

      case 'GET /api/editor/desk':
        return sendJson(res, 200, { ok: true, windows: desk.list('windows'), display: desk.list('display') });

      case 'POST /api/editor/desk': {
        // kind: 'windows' or 'display'; { save: name } how it is now, { remove: name }, { apply: name }
        const kind = body.kind === 'display' ? 'display' : 'windows';
        let note = '';
        let error = '';
        try {
          if (body.save !== undefined) { await desk.keep(kind, body.save); log(`🪟 ${kind === 'display' ? 'Ekran profili' : 'Pencere düzeni'} kaydedildi: ${String(body.save).trim()}`); }
          else if (body.remove !== undefined) desk.remove(kind, String(body.remove));
          else if (body.apply !== undefined) note = await desk.apply(kind, String(body.apply));
        } catch (e) { error = e.message; }
        return sendJson(res, 200, { ok: !error, error: error || undefined, note, windows: desk.list('windows'), display: desk.list('display') });
      }

      case 'POST /api/editor/usage/clear':
        usage.clear();
        say('usage');
        return sendJson(res, 200, { ok: true });

      case 'POST /api/editor/spotify/connect':
        try { return sendJson(res, 200, { ok: true, url: spotify.start(body.clientId) }); } catch (e) { return sendJson(res, 200, { ok: false, error: e.message }); }

      case 'POST /api/editor/spotify/disconnect':
        spotify.forget();
        say('spotify');
        log('Spotify bağlantısı kaldırıldı');
        return sendJson(res, 200, { ok: true, spotify: spotify.info() });

      case 'GET /api/editor/spotify/lists':
        try { return sendJson(res, 200, { ok: true, lists: await spotify.playlists() }); } catch (e) { return sendJson(res, 200, { ok: false, error: e.message }); }

      case 'POST /api/editor/friends/test':
        try { const r = await friends.list(); return sendJson(res, 200, { ok: true, total: r.total, on: r.list.length }); } catch (e) { return sendJson(res, 200, { ok: false, error: e.message }); }

      case 'POST /api/editor/ha/test':
        try { return sendJson(res, 200, { ok: true, version: await ha.test() }); } catch (e) { return sendJson(res, 200, { ok: false, error: e.message }); }

      case 'GET /api/editor/ha/all':
        try { return sendJson(res, 200, { ok: true, list: await ha.all() }); } catch (e) { return sendJson(res, 200, { ok: false, error: e.message }); }

      case 'POST /api/editor/camera/test':
        try {
          const url = String(body.url || '').trim();
          if (!/^(https?|rtsps?):\/\/\S+$/i.test(url)) throw new Error('Kamera adresi http://, https:// ya da rtsp:// ile başlamalı');
          const f = await cameras.frame(url, 0);
          return sendJson(res, 200, { ok: true, size: f.buf.length, image: f.buf.toString('base64'), type: f.buf[0] === 0x89 ? 'image/png' : 'image/jpeg' });
        } catch (e) { return sendJson(res, 200, { ok: false, error: e.message }); }

      case 'GET /api/editor/addons':
        return sendJson(res, 200, { ok: true, addons: addons.list() });

      case 'GET /api/editor/addon-file': {
        const a = addons.get(url.searchParams.get('id') || '');
        return a ? sendJson(res, 200, { ok: true, addon: a }) : sendJson(res, 404, { ok: false, error: 'Eklenti bulunamadı' });
      }

      case 'POST /api/editor/addon-get': { // the preview's add-ons ask through here
        const t = hub.tiles.get(String(body.k || ''));
        try { return sendJson(res, 200, Object.assign({ ok: true }, await TILES.addon.control(t && t.type === 'addon' ? t : { opt: {} }, { op: 'get', value: body.value }, tileCtx))); } catch (e) {
          return sendJson(res, 200, { ok: false, error: e.message });
        }
      }

      case 'POST /api/editor/addon/save':
        try {
          const a = addons.install(body.addon);
          log(`🧩 Eklenti kaydedildi: ${a.name}`);
          addonsChanged();
          return sendJson(res, 200, { ok: true, id: a.id });
        } catch (e) { return sendJson(res, 400, { ok: false, error: e.message }); }

      case 'POST /api/editor/addon/delete':
        try { addons.remove(String(body.id || '')); addonsChanged(); return sendJson(res, 200, { ok: true }); } catch (e) {
          return sendJson(res, 400, { ok: false, error: e.message });
        }

      case 'POST /api/editor/share/make':
        try {
          const r = makeDesign(body, {
            image: (f) => { try { return fs.readFileSync(path.join(ICONS, path.basename(f))).toString('base64'); } catch (e) { return ''; } },
            addon: (id) => addons.get(id),
          });
          return sendJson(res, 200, Object.assign({ ok: true }, r));
        } catch (e) { return sendJson(res, 200, { ok: false, error: e.message }); }

      case 'POST /api/editor/share/read':
        try {
          const r = readPackage(body.file ? await gallery.item(String(body.file)) : body.text);
          const old = r.kind === 'eklenti' ? [r.pkg] : r.pkg.addons;
          r.installed = Object.fromEntries(old.filter((a) => addons.get(a.id)).map((a) => [a.id, addons.get(a.id).version]));
          r.risks = r.risks.filter((x) => !haveIt(x.id, r.pkg)); // the very same add-on is here already: nothing to ask
          return sendJson(res, 200, Object.assign({ ok: true }, r));
        } catch (e) { return sendJson(res, 200, { ok: false, error: e.message }); }

      // the package comes back with what the user allowed; it is checked again from the start
      case 'POST /api/editor/share/install':
        try {
          const r = readPackage(body.pkg);
          if (r.kind === 'eklenti') { const a = addons.install(r.pkg); addonsChanged(); return sendJson(res, 200, { ok: true, id: a.id }); }
          r.risks = r.risks.filter((x) => !haveIt(x.id, r.pkg));
          const pkg = gate(r, body.allow);
          const names = {};
          for (const f of images(pkg.pages, body.look ? pkg.style : null)) if (pkg.images[f]) names[f] = saveIcon(f, pkg.images[f]);
          const real = (x) => (x && Object.prototype.hasOwnProperty.call(names, x) ? names[x] : x);
          for (const p of pkg.pages) for (const b of p.buttons) if (b) { b.icon = real(b.icon); if (b.toggle) b.toggle.icon = real(b.toggle.icon); }
          if (pkg.style) pkg.style.wallpaper = body.look ? real(pkg.style.wallpaper) : '';
          for (const a of pkg.addons) addons.install(a);
          if (pkg.addons.length) addonsChanged();
          log(`🎨 Tasarım eklendi: ${pkg.name}`);
          return sendJson(res, 200, { ok: true, pages: pkg.pages, grid: pkg.grid, style: body.look ? pkg.style : undefined });
        } catch (e) { return sendJson(res, 200, { ok: false, error: e.message }); }

      case 'GET /api/editor/gallery':
        try { return sendJson(res, 200, { ok: true, items: await gallery.list() }); } catch (e) { return sendJson(res, 200, { ok: false, error: e.message }); }

      case 'GET /api/editor/radios':
        try { return sendJson(res, 200, { ok: true, radios: await findRadios(url.searchParams.get('q') || '') }); } catch (e) { return sendJson(res, 200, { ok: false, error: e.message }); }

      case 'GET /api/editor/places':
        try { return sendJson(res, 200, { ok: true, places: await findPlaces(url.searchParams.get('q') || '') }); } catch (e) {
          return sendJson(res, 200, { ok: false, error: 'Şehir aranamadı (internet var mı?)' });
        }

      case 'GET /api/editor/photo-folders': {
        // where pictures usually are, for picking one with a click
        const roots = [process.env.OneDrive, os.homedir()].filter(Boolean);
        const found = [...new Set(roots.flatMap((r) => ['Pictures', 'Resimler', 'Pictures\\Camera Roll', 'Resimler\\Film Rulosu'].map((d) => path.join(r, d))))].filter((d) => fs.existsSync(d));
        return sendJson(res, 200, { ok: true, folders: found });
      }

      case 'GET /api/editor/games':
        try {
          return sendJson(res, 200, { ok: true, games: (await games.all()).map((g) => ({ id: g.id, name: g.name, src: g.src })) });
        } catch (e) { return sendJson(res, 200, { ok: false, error: e.message }); }

      case 'POST /api/editor/games/button':
        // a button for one game: how it opens, and its cover copied to the pictures
        try {
          const g = await games.find(String(body.id || ''));
          if (!g) throw new Error('Bu oyun artık yüklü değil');
          const from = await games.cover(g.id).catch(() => '');
          let icon = '';
          if (from) {
            icon = 'oyun-' + safeName(g.name, g.id) + path.extname(from).toLowerCase();
            fs.mkdirSync(ICONS, { recursive: true });
            fs.copyFileSync(from, path.join(ICONS, icon));
          }
          const action = { type: 'open', target: g.target };
          if (g.args) action.args = g.args;
          return sendJson(res, 200, { ok: true, name: g.name, icon, action });
        } catch (e) { return sendJson(res, 200, { ok: false, error: e.message }); }

      case 'GET /api/editor/windows':
        try { return sendJson(res, 200, { ok: true, windows: await watchHelper.send({ cmd: 'watch', op: 'windows' }) }); } catch (e) {
          return sendJson(res, 200, { ok: false, error: e.message });
        }

      case 'GET /api/editor/audio/devices':
        try {
          const flow = url.searchParams.get('flow') === 'input' ? 'input' : 'output';
          return sendJson(res, 200, { ok: true, devices: await watchHelper.send({ cmd: 'audio', op: 'devices', flow }) });
        } catch (e) { return sendJson(res, 200, { ok: false, error: e.message }); }

      case 'GET /api/editor/audio/apps':
        try { return sendJson(res, 200, { ok: true, apps: await watchHelper.send({ cmd: 'audio', op: 'apps' }) }); } catch (e) {
          return sendJson(res, 200, { ok: false, error: e.message });
        }

      case 'GET /api/editor/audio/profiles':
        return sendJson(res, 200, { ok: true, profiles: sound.profiles() });

      case 'POST /api/editor/audio/profiles':
        // { save: name } how the sound is now, { remove: name }, { rename: name, to }, { apply: name }
        try {
          if (body.save !== undefined) {
            await sound.saveProfile(body.save);
            log(`🎛 Ses profili kaydedildi: ${Sound.cleanName(body.save)}`);
          } else if (body.remove !== undefined) sound.removeProfile(String(body.remove));
          else if (body.rename !== undefined) sound.renameProfile(String(body.rename), body.to);
          else if (body.apply !== undefined) {
            await sound.applyProfile(String(body.apply));
            live.poke();
            log(`🎛 Ses profili uygulandı: ${body.apply}`);
          }
          return sendJson(res, 200, { ok: true, profiles: sound.profiles() });
        } catch (e) { return sendJson(res, 200, { ok: false, error: e.message, profiles: sound.profiles() }); }

      case 'POST /api/editor/check':
        try { return sendJson(res, 200, buttonErrors(body.data)); } catch (e) {
          return sendJson(res, 200, { errors: [], fatal: e.message });
        }

      case 'POST /api/editor/save': {
        let checked;
        try { checked = buttonErrors(body.data); } catch (e) { return sendJson(res, 400, { error: e.message }); }
        let current = '';
        try { current = readText(BUTTONS_FILE); } catch (e) { /* new file */ }
        if (current && !body.force && body.base !== versionOf(current)) {
          return sendJson(res, 409, { error: 'butonlar.json bu arada başka bir yerde değişmiş' });
        }
        const text = JSON.stringify(body.data, null, 2) + '\n';
        if (text === current) return sendJson(res, 200, Object.assign({ ok: true, version: versionOf(text) }, checked));
        backupBeforeSave(current);
        fs.writeFileSync(BUTTONS_FILE, text);
        if (loadButtons()) announceButtons();
        return sendJson(res, 200, Object.assign({ ok: true, version: versionOf(text) }, checked));
      }

      case 'POST /api/editor/test': {
        let action;
        try { action = compileAction(body.action); } catch (e) { return sendJson(res, 400, { ok: false, error: e.message }); }
        if (action.type === 'panel') return sendJson(res, 200, { ok: true, note: 'Bu eylem sadece telefondaki ya da tabletteki panelde çalışır' });
        if (action.type === 'page') return sendJson(res, 200, { ok: true, note: 'Sayfa değiştirme sadece telefondaki ya da tabletteki panelde çalışır' });
        try {
          await runAction(action, actionCtx);
          if (action.type === 'audio') live.poke();
          log('▶ Uygulamada denendi: ' + action.type);
          return sendJson(res, 200, { ok: true });
        } catch (e) {
          return sendJson(res, 200, { ok: false, error: e.message });
        }
      }

      case 'GET /api/editor/apps':
        try { return sendJson(res, 200, { apps: await listApps() }); } catch (e) { return sendJson(res, 500, { error: e.message }); }

      case 'GET /api/editor/icons':
        return sendJson(res, 200, { icons: listIcons() });

      case 'POST /api/editor/icon':
        try { return sendJson(res, 200, { ok: true, file: saveIcon(body.name, body.data) }); } catch (e) {
          return sendJson(res, 400, { ok: false, error: e.message });
        }

      case 'POST /api/editor/icon/delete':
        try { deleteIcon(body.name); return sendJson(res, 200, { ok: true }); } catch (e) {
          return sendJson(res, 400, { ok: false, error: e.code === 'ENOENT' ? 'Dosya zaten yok' : e.message });
        }

      case 'POST /api/editor/app-icon':
        try { return sendJson(res, 200, { ok: true, file: await appIcon(body.action, body.name) }); } catch (e) {
          return sendJson(res, 400, { ok: false, error: e.message });
        }

      case 'GET /api/editor/settings':
        return sendJson(res, 200, editorSettings());

      case 'POST /api/editor/settings':
        try {
          const notes = updateSettings(body);
          return sendJson(res, 200, { ok: true, notes, settings: editorSettings(), info: info() });
        } catch (e) { return sendJson(res, 400, { ok: false, error: e.message }); }

      case 'GET /api/editor/soundpad/sounds':
        try { return sendJson(res, 200, { ok: true, sounds: await soundpad.list() }); } catch (e) {
          return sendJson(res, 200, { ok: false, error: e.message });
        }

      case 'GET /api/editor/steam/accounts':
        try { return sendJson(res, 200, { ok: true, accounts: await steam.accounts() }); } catch (e) {
          return sendJson(res, 200, { ok: false, error: e.message });
        }

      case 'GET /api/editor/discord/guilds':
        try { return sendJson(res, 200, { ok: true, guilds: await discord.guilds() }); } catch (e) {
          return sendJson(res, 200, { ok: false, error: e.message });
        }

      case 'GET /api/editor/discord/channels':
        try { return sendJson(res, 200, { ok: true, channels: await discord.channels(String(url.searchParams.get('guild') || '')) }); } catch (e) {
          return sendJson(res, 200, { ok: false, error: e.message });
        }

      case 'POST /api/editor/discord/connect': {
        // a blank secret keeps the saved one (the editor never gets it back)
        const old = stored.discord || {};
        const clientId = String(body.clientId || '').trim();
        const secret = String(body.clientSecret || '').trim() || (clientId === old.clientId ? old.clientSecret : '');
        try {
          if (body.notify !== undefined) { stored.discord = Object.assign({}, stored.discord, { notify: ['name', 'full'].includes(body.notify) ? body.notify : '' }); }
          const user = await discord.authorize(clientId, secret, !!(stored.discord || {}).notify);
          log('Discord bağlandı' + (user.name ? ': ' + user.name : ''));
          return sendJson(res, 200, { ok: true, discord: discordInfo() });
        } catch (e) { return sendJson(res, 200, { ok: false, error: e.message, discord: discordInfo() }); }
      }

      case 'POST /api/editor/discord/disconnect':
        discord.forget();
        log('Discord bağlantısı kaldırıldı');
        return sendJson(res, 200, { ok: true, discord: discordInfo() });

      case 'POST /api/editor/obs-test':
        obs.reset();
        try {
          const v = await obs.request('GetVersion');
          return sendJson(res, 200, { ok: true, version: v && v.obsVersion });
        } catch (e) { return sendJson(res, 200, { ok: false, error: e.message }); }

      case 'GET /api/editor/network':
        try { return sendJson(res, 200, Object.assign({ ok: true }, await networkStatus())); } catch (e) {
          return sendJson(res, 200, { ok: false, error: e.message });
        }

      case 'POST /api/editor/network/fix':
        try { await fixNetwork(); return sendJson(res, 200, { ok: true }); } catch (e) {
          return sendJson(res, 200, { ok: false, error: e.message });
        }

      case 'GET /api/editor/backups':
        return sendJson(res, 200, { backups: listBackups() });

      case 'GET /api/editor/backup': {
        const name = path.basename(String(url.searchParams.get('name') || ''));
        if (!/^butonlar-[\d-]+\.json$/.test(name)) return sendJson(res, 400, { error: 'Geçersiz yedek' });
        try { return sendJson(res, 200, { data: JSON.parse(readText(path.join(BACKUPS, name))) }); } catch (e) {
          return sendJson(res, 404, { error: 'Yedek okunamadı' });
        }
      }

      case 'POST /api/editor/open-folder':
        try {
          await helper.send({ cmd: 'open', target: 'explorer.exe', args: `"${DATA}"`, cwd: '', hidden: false });
          return sendJson(res, 200, { ok: true });
        } catch (e) { return sendJson(res, 200, { ok: false, error: e.message }); }

      default:
        return sendJson(res, 404, { error: 'Bulunamadı' });
    }
  }

  // ---------- server ----------

  const server = http.createServer(async (req, res) => {
    const ip = normalizeIp(req.socket.remoteAddress);
    if (!isPrivate(ip) || !hostAllowed(req)) { res.writeHead(403); res.end(); return; }
    let url;
    try { url = new URL(req.url, 'http://deck'); } catch (e) { return sendJson(res, 400, { error: 'Geçersiz adres' }); }
    const p = url.pathname;
    const isEditor = p === '/editor' || p.startsWith('/editor/') || p.startsWith('/api/editor/');
    try {
      if (req.method === 'POST') {
        // A web page on another site can send a "simple" form or text POST to this PC without asking; a JSON POST
        // from another site needs the browser to ask first (CORS), which this server never allows.
        if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) {
          return sendJson(res, 415, { error: 'JSON bekleniyor (Content-Type: application/json)' });
        }
        const origin = req.headers.origin;
        if (origin && origin !== 'http://' + req.headers.host) return sendJson(res, 403, { error: 'İzin verilmiyor' });
      }
      if (p === SPOTIFY_PATH && req.method === 'GET') { // the browser of this PC comes back from Spotify's page
        if (!isLoopback(ip)) return sendJson(res, 403, { error: 'İzin verilmiyor' });
        let words = 'Spotify bağlandı. Bu sekmeyi kapatabilirsin.';
        try { await spotify.finish(url.searchParams); log('Spotify bağlandı'); say('spotify'); } catch (e) { words = e.message; log('✖ Spotify: ' + e.message); }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'", 'Referrer-Policy': 'no-referrer' });
        res.end(`<!DOCTYPE html><meta charset="utf-8"><title>Control Deck</title><body style="font:20px system-ui;background:#0f1115;color:#e8ecf4;display:grid;place-items:center;height:90vh;text-align:center"><p>${words.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)}</p>`);
        return;
      }
      if (isEditor && !isLoopback(ip)) return sendJson(res, 403, { error: 'Düzenleyici sadece Control Deck\'in çalıştığı bilgisayardan açılabilir' });
      if (p.startsWith('/api/editor/')) return await handleEditor(req, res, url);
      if (p.startsWith('/api/')) return await handleApi(req, res, url, ip);
      if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'İzin verilmiyor' });
      if (p === '/editor') { res.writeHead(302, { Location: '/editor/' }); res.end(); return; }
      if (p === '/editor/') return serveFrom(res, EDITOR, 'index.html');
      if (p.startsWith('/editor/')) return serveFrom(res, EDITOR, p.slice('/editor/'.length));
      if (p === '/') return serveFrom(res, PUBLIC, 'index.html');
      if (p.startsWith('/icons/')) return serveFrom(res, ICONS, p.slice('/icons/'.length));
      return serveFrom(res, PUBLIC, p.slice(1));
    } catch (e) {
      log('Sunucu hatası: ' + (e.stack || e.message));
      if (!res.headersSent) sendJson(res, e.message === 'Geçersiz istek' || e.message === 'İstek çok büyük' ? 400 : 500, { error: e.message || 'Sunucu hatası' });
      else res.end();
    }
  });
  server.keepAliveTimeout = 30000;

  function start() {
    loadButtons();
    watcher = fs.watch(DATA, (type, file) => {
      if (file !== 'butonlar.json') return;
      clearTimeout(watchTimer);
      watchTimer = setTimeout(() => { if (loadButtons()) announceButtons(); }, 250);
    });
    helper.start();
    duck.sync().catch(() => {});
    mirror.start().catch(() => {});
    helper.ready.then(() => log('Klavye yardımcısı hazır'), (e) => log('Klavye yardımcısı başlamadı: ' + e.message));
    return new Promise((resolve, reject) => {
      const fail = (e) => {
        if (e.code === 'EADDRINUSE') e.message = `Port ${settings.port} kullanımda. Control Deck zaten açık olabilir (eski Baslat.bat penceresi ya da "node server.js" gibi); onu kapat. Başka bir program kullanıyorsa ${path.join(DATA, 'ayarlar.json')} dosyasında "port" değerini değiştir.`;
        reject(e);
      };
      server.once('error', fail);
      server.listen(settings.port, settings.host, () => {
        server.removeListener('error', fail);
        const i = info();
        log(`Control Deck ${VERSION} çalışıyor: ${i.urls.length ? i.urls.map((u) => u.url).join(', ') : i.local} · PIN ${i.pin}`);
        resolve(i);
      });
    });
  }

  async function stop() {
    // the music is just being turned down: put the volume back before the helper goes
    const fading = tileCtx.musicSleep.fading;
    tileCtx.musicSleep.cancel();
    for (let i = 0; fading && tileCtx.musicSleep.fading && i < 25; i++) await new Promise((r) => setTimeout(r, 100));
    stopped = true;
    const louder = duck.stop(); // programs that are quiet because somebody talks: their volume comes back
    const home = mirror.stop(); // windows that are on the tablet only
    usage.stop();
    cameras.stop();
    for (const res of listeners) res.end();
    if (capture) capture.close();
    stats.stop();
    rules.stop();
    hub.stop();
    obsWatch.stop();
    live.stop();
    watchHelper.stop();
    discord.setWatch(false);
    discord.close();
    if (watcher) watcher.close();
    const open = [...streams.keys()];
    streams.clear(); // nothing is written to them any more
    for (const res of open) res.end();
    const closed = new Promise((resolve) => server.close(() => resolve()));
    const release = sound.stop();
    if (release || louder || home) await Promise.race([Promise.all([release, louder, home]), new Promise((r) => setTimeout(r, 1200))]);
    store.stop();
    helper.stop();
    return closed;
  }

  return { start, stop, info, events, bringHome: () => mirror.home(), dataDir: DATA };
}

module.exports = { createDeck, defaultDataDir };
