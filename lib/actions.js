'use strict';
// Turns the actions in butonlar.json into runnable steps (checked once, when the file is loaded) and runs them.
const fs = require('fs');
const path = require('path');
const dgram = require('dgram');
const { execFile } = require('child_process');
const { pathToFileURL } = require('url');
const { TILES, isTile, compileTileOptions } = require('./tiles');
const { compileRule } = require('./rules');
const { HA_ID } = require('./homeassistant');

// Windows virtual-key codes by name.
const KEYS = {
  ctrl: 0x11, control: 0x11, shift: 0x10, alt: 0x12, altgr: 0xA5,
  win: 0x5B, windows: 0x5B, meta: 0x5B,
  lctrl: 0xA2, rctrl: 0xA3, lshift: 0xA0, rshift: 0xA1, lalt: 0xA4, ralt: 0xA5,
  enter: 0x0D, return: 0x0D, esc: 0x1B, escape: 0x1B, tab: 0x09, space: 0x20, backspace: 0x08,
  delete: 0x2E, del: 0x2E, insert: 0x2D, ins: 0x2D,
  home: 0x24, end: 0x23, pageup: 0x21, pgup: 0x21, pagedown: 0x22, pgdn: 0x22,
  up: 0x26, down: 0x28, left: 0x25, right: 0x27,
  printscreen: 0x2C, prtsc: 0x2C, pause: 0x13, capslock: 0x14, numlock: 0x90, scrolllock: 0x91,
  apps: 0x5D, menu: 0x5D,
  numplus: 0x6B, numminus: 0x6D, nummultiply: 0x6A, numdivide: 0x6F, numdecimal: 0x6E,
};
for (let i = 0; i < 26; i++) KEYS[String.fromCharCode(97 + i)] = 0x41 + i; // a-z
for (let i = 0; i < 10; i++) { KEYS[String(i)] = 0x30 + i; KEYS['num' + i] = 0x60 + i; } // 0-9, num0-num9
for (let i = 1; i <= 24; i++) KEYS['f' + i] = 0x6F + i; // f1-f24

const MEDIA = {
  playpause: 0xB3, next: 0xB0, prev: 0xB1, stop: 0xB2,
  volup: 0xAF, voldown: 0xAE, mute: 0xAD,
};
Object.assign(KEYS, MEDIA);

function parseKeys(text) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('"keys" boş (örnek: "ctrl+shift+m")');
  return text.split('+').map((part) => {
    const name = part.trim().toLowerCase();
    if (!(name in KEYS)) throw new Error(`bilinmeyen tuş "${part.trim()}" (README'deki tuş listesine bak)`);
    return KEYS[name];
  });
}

function int(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

const SOUND_FILE = /\.(mp3|wav|ogg|oga|opus|m4a|aac|flac|webm)$/i;

// power, lock and screen: what the "system" action can do
const SYSTEM_DO = ['lock', 'screenoff', 'sleep', 'hibernate', 'restart', 'shutdown', 'plan', 'windows', 'display', 'project'];

function compileAction(a, depth = 0) {
  if (!a || typeof a !== 'object') throw new Error('eylem seçilmemiş');
  switch (a.type) {
    case 'keys':
      // scan: hardware scan codes ("game mode"), for games that do not see ordinary key presses
      return { type: 'keys', vks: parseKeys(a.keys), hold: int(a.hold, 0, 2000, 40), repeat: int(a.repeat, 1, 50, 1), scan: !!a.scan };
    case 'media': {
      const vk = MEDIA[String(a.key || '').toLowerCase()];
      if (!vk) throw new Error(`bilinmeyen medya tuşu "${a.key}" (${Object.keys(MEDIA).join(', ')})`);
      return { type: 'keys', vks: [vk], hold: 20, repeat: int(a.repeat, 1, 50, 1) };
    }
    case 'text':
      if (typeof a.text !== 'string' || !a.text) throw new Error('"text" boş');
      if (a.text.length > 2000) throw new Error('"text" en fazla 2000 karakter olabilir');
      return { type: 'text', text: a.text + (a.enter ? '\n' : '') };
    case 'open':
      if (!a.target) throw new Error('"target" eksik (açılacak program, dosya ya da adres)');
      return {
        type: 'open', target: String(a.target), args: a.args == null ? '' : String(a.args),
        cwd: a.cwd ? String(a.cwd) : '', hidden: !!a.hidden,
      };
    case 'cmd':
      if (!a.command) throw new Error('"command" eksik');
      return { type: 'open', target: 'cmd.exe', args: '/d /c ' + a.command, cwd: '', hidden: a.hidden !== false };
    case 'obs':
      if (a.scene) return { type: 'obs', request: 'SetCurrentProgramScene', data: { sceneName: String(a.scene) } };
      if (!a.request) throw new Error('"request" ya da "scene" eksik');
      return { type: 'obs', request: String(a.request), data: a.data && typeof a.data === 'object' ? a.data : undefined };
    case 'soundpad': {
      const what = a.do === undefined ? 'play' : a.do;
      if (!['play', 'stop', 'pause', 'random'].includes(what)) throw new Error(`bilinmeyen Soundpad işi "${what}"`);
      if (what !== 'play') return { type: 'soundpad', do: what };
      const index = int(a.index, 0, 1000000, 0);
      if (!a.title && !a.file && !index) throw new Error('çalınacak ses seçilmemiş');
      return {
        type: 'soundpad', do: 'play', title: text(a.title), file: text(a.file), index,
        to: oneOf(a.to, ['both', 'speakers', 'mic'], 'both'),
      };
    }
    case 'steam':
      if (!a.account || !String(a.account).trim()) throw new Error('Steam hesabı seçilmemiş');
      return { type: 'steam', account: String(a.account).trim() };
    case 'discord': {
      const what = a.do === undefined ? 'join' : a.do;
      if (!['join', 'leave', 'mute', 'deaf'].includes(what)) throw new Error(`bilinmeyen Discord işi "${what}"`);
      if (what === 'join') {
        if (!/^\d{5,25}$/.test(String(a.channel || ''))) throw new Error('Discord ses kanalı seçilmemiş');
        return { type: 'discord', do: 'join', channel: String(a.channel) };
      }
      if (what === 'leave') return { type: 'discord', do: 'leave' };
      return { type: 'discord', do: what, state: oneOf(a.state, ['toggle', 'on', 'off'], 'toggle') };
    }
    case 'audio':
      switch (a.do) {
        case 'mic':
          return { type: 'audio', do: 'mic', state: oneOf(a.state, ['toggle', 'on', 'off'], 'toggle') };
        case 'output':
        case 'input':
          if (!a.device && !a.id) throw new Error(a.do === 'output' ? 'ses çıkışı (hoparlör / kulaklık) seçilmemiş' : 'mikrofon seçilmemiş');
          // with a second device: every press goes to the other one
          if (a.device2 !== undefined && !a.device2 && !a.id2) throw new Error('ikinci aygıt seçilmemiş');
          return { type: 'audio', do: a.do, device: text(a.device), id: text(a.id), device2: text(a.device2), id2: text(a.id2) };
        case 'app': {
          if (!a.app || !String(a.app).trim()) throw new Error('sesi ayarlanacak program seçilmemiş');
          const step = int(a.step, -100, 100, 0);
          const mute = oneOf(a.mute, ['toggle', 'on', 'off'], '');
          if (!step && !mute) throw new Error('sesi aç, kıs ya da sessize al seçilmemiş');
          return { type: 'audio', do: 'app', app: String(a.app).trim(), step, mute };
        }
        case 'panic':   // every speaker and microphone muted at once
        case 'unpanic': // back: only what was on before
        case 'micsoff': // every microphone muted, OBS's virtual camera stopped; the speakers stay on
        case 'micson':  // the microphones that were on before
          return { type: 'audio', do: a.do };
        case 'ptt':     // push to talk: works while the button is held, so only as a button's own action
          if (depth > 0) throw new Error('bas-konuş makro içinde kullanılamaz');
          return { type: 'audio', do: 'ptt' };
        case 'profile':
          if (!a.name || !String(a.name).trim()) throw new Error('ses profili seçilmemiş');
          return { type: 'audio', do: 'profile', name: String(a.name).trim() };
        case 'duck':    // programs get quieter while somebody talks (lib/duck.js): on, off
          return { type: 'audio', do: 'duck', state: oneOf(a.state, ['toggle', 'on', 'off'], 'toggle') };
        case 'route':   // one program's sound to one speaker; no device: back to the default one
          if (!a.app || !String(a.app).trim()) throw new Error('çıkışı değişecek program seçilmemiş');
          if (a.device2 !== undefined && !a.device2 && !a.id2) throw new Error('ikinci aygıt seçilmemiş');
          return { type: 'audio', do: 'route', app: String(a.app).trim().replace(/\.exe$/i, ''), device: text(a.device), id: text(a.id), device2: text(a.device2), id2: text(a.id2) };
        default:
          throw new Error(a.do ? `bilinmeyen ses işi "${a.do}"` : "ses işi seçilmemiş");
      }
    case 'system': {
      if (!SYSTEM_DO.includes(a.do)) throw new Error(a.do ? `bilinmeyen sistem işi "${a.do}"` : 'ne yapılacağı seçilmemiş (kilitle, uyku, kapat…)');
      if (a.do === 'plan') return { type: 'system', do: 'plan', plan: oneOf(a.plan, Object.keys(POWER_PLANS), 'balanced') };
      if (a.do === 'project') return { type: 'system', do: 'project', to: oneOf(a.to, ['extend', 'clone', 'internal', 'external'], 'extend') };
      if (a.do === 'windows' || a.do === 'display') { // saved under a name in Ayarlar → Pencere ve ekran
        if (!a.name || !String(a.name).trim()) throw new Error(a.do === 'windows' ? 'pencere düzeni seçilmemiş' : 'ekran profili seçilmemiş');
        return { type: 'system', do: a.do, name: String(a.name).trim() };
      }
      return { type: 'system', do: a.do };
    }
    case 'ha': // something in Home Assistant
      if (!HA_ID.test(String(a.entity || ''))) throw new Error('Home Assistant cihazı seçilmemiş');
      return { type: 'ha', entity: String(a.entity), do: oneOf(a.do, ['toggle', 'on', 'off'], 'toggle') };
    case 'spotify': // plays one playlist
      if (!/^spotify:[\w:]{5,100}$/.test(String(a.uri || ''))) throw new Error('Spotify çalma listesi seçilmemiş');
      return { type: 'spotify', uri: String(a.uri), name: text(a.name) };
    case 'cycle': { // every press runs the next action of the list
      if (depth > 0) throw new Error('sırayla geçen eylem makro içinde kullanılamaz');
      if (!Array.isArray(a.steps) || a.steps.length < 2) throw new Error('sırayla geçen buton için en az 2 eylem ekle');
      const steps = a.steps.map((step, i) => {
        try {
          const s = compileAction(step, depth + 1);
          if (s.type === 'page') throw new Error('sayfa değiştirme burada kullanılamaz');
          return s;
        } catch (e) { throw new Error(`${i + 1}. eylem: ${e.message}`); }
      });
      return { type: 'cycle', steps, id: JSON.stringify(steps) };
    }
    case 'wol': { // wakes another PC on the network
      const mac = String(a.mac || '').replace(/[^0-9a-f]/gi, '').toLowerCase();
      if (mac.length !== 12) throw new Error('MAC adresi eksik ya da yanlış (örnek: 1A:2B:3C:4D:5E:6F)');
      const ip = String(a.ip || '').trim();
      if (ip && !/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) throw new Error('yayın adresi yanlış (örnek: 192.168.1.255)');
      return { type: 'wol', mac, ip };
    }
    case 'play': { // a sound file on this PC, through app/player.js
      if (a.do === 'stop') return { type: 'play', do: 'stop' };
      const file = String(a.file || '').trim().replace(/^"|"$/g, '');
      if (!file) throw new Error('ses dosyası seçilmemiş');
      if (!SOUND_FILE.test(file)) throw new Error('ses dosyası mp3, wav, ogg, m4a, aac, flac, opus ya da webm olmalı');
      // again: a second press while it plays starts it over, stops it, or plays it once more on top
      return { type: 'play', do: 'play', file, volume: int(a.volume, 1, 100, 100), again: oneOf(a.again, ['restart', 'stop', 'mix'], 'restart'), device: text(a.device) };
    }
    case 'panel': // something the phone or tablet does by itself: white light, all pages at once, dark screen
      if (depth > 0) throw new Error('panel işi makro içinde kullanılamaz');
      if (!['light', 'overview', 'dark'].includes(a.do)) throw new Error('panelin ne yapacağı seçilmemiş');
      return { type: 'panel', do: a.do, min: int(a.min, 1, 60, 5) };
    case 'wait':
      return { type: 'wait', ms: int(a.ms, 0, 10000, 500) };
    case 'macro':
      if (depth >= 3) throw new Error('iç içe en fazla 3 makro olabilir');
      if (!Array.isArray(a.steps) || !a.steps.length) throw new Error('"steps" listesi boş');
      return {
        type: 'macro',
        steps: a.steps.map((step, i) => {
          try { return compileAction(step, depth + 1); } catch (e) { throw new Error(`${i + 1}. adım: ${e.message}`); }
        }),
      };
    case 'page':
      return { type: 'page', page: a.page == null ? 'next' : a.page };
    default:
      throw new Error(`bilinmeyen eylem türü "${a.type}"`);
  }
}

const color = (c) => (typeof c === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c) ? c : '');
const oneOf = (value, list, fallback) => (list.includes(value) ? value : fallback);
const text = (v) => (v == null ? '' : String(v));

/** Actions the panel does itself; the PC has nothing to run for them. */
const onPanel = (a) => !!a && (a.type === 'page' || a.type === 'panel');

/** How a button (or the second state of a two-state button) looks. */
function look(b) {
  return {
    label: text(b.label),
    icon: text(b.icon),
    color: color(b.color),
    textColor: color(b.textColor),
  };
}

/** Checks butonlar.json; a button whose action has a mistake gets an "error" instead of stopping the whole file. */
// info tiles: live system info instead of an icon; pressing one is optional
const WIDGETS = ['cpu', 'ram', 'gpu', 'disk', 'net', 'clock', 'media', 'voice', 'volume', 'mixer', 'mic', 'devices', 'stack', ...Object.keys(TILES)];
// sound tiles: sliders and buttons inside the tile, fed with the sound devices and programs of this PC
const AUDIO_TILES = ['volume', 'mixer', 'mic', 'devices'];

/** A two-state button that shows the real state instead of counting presses:
 *  its 1st state turns the thing on (mute, deafen, the 1st device), its 2nd state turns it off (or the 2nd device). */
/** Is the sound device d ({ id, name }) the one an action means ({ id, device })? */
function sameDevice(d, id, name) {
  if (!d) return false;
  if (id && d.id === id) return true;
  return !!name && String(d.name || '').toLowerCase().includes(String(name).toLowerCase());
}

function syncKind(b) {
  const a = b.action;
  const t = b.toggle && b.toggle.action;
  if (!b.toggle || !a) return '';
  if (a.type === 'audio' && a.do === 'mic' && a.state !== 'off') return 'mic';
  if (a.type === 'discord' && (a.do === 'mute' || a.do === 'deaf') && a.state !== 'off') return 'discord-' + a.do;
  if (a.type === 'audio' && (a.do === 'output' || a.do === 'input') && (a.device2 || a.id2) && !t) return a.do;
  if (a.type === 'audio' && (a.do === 'panic' || a.do === 'micsoff')) return a.do;
  if (a.type === 'audio' && a.do === 'duck' && a.state !== 'off') return 'duck';
  return '';
}

const hhmm = (v, fallback) => {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(v || '').trim());
  return m ? m[1].padStart(2, '0') + ':' + m[2] : fallback;
};

/** How the phone or tablet behaves when nobody touches it: night screen, going back home, dimming. */
function compilePanel(p) {
  const s = p && typeof p === 'object' ? p : {};
  const n = s.night && typeof s.night === 'object' ? s.night : {};
  return {
    night: {
      on: !!n.on,
      from: hhmm(n.from, '23:00'),
      to: hhmm(n.to, '07:00'),
      clock: oneOf(n.clock, ['warm', 'white', 'red'], 'warm'),
      bright: int(n.bright, 10, 100, 60), // how bright the clock is, in percent
    },
    idleHome: int(s.idleHome, 0, 3600, 0), // seconds without a touch before going back to the first page (0: never)
    idleDim: int(s.idleDim, 0, 240, 0),    // minutes without a touch before the screen goes dark (0: never)
    offlineClock: s.offlineClock !== false, // a big clock instead of an error while the PC cannot be reached
    rotate: int(s.rotate, 0, 3600, 0), // seconds each page marked "takes turns" is shown (0: off)
    levels: s.levels !== false, // small moving bars in the sound tiles: who is loud right now
    awake: !!s.awake, // an experiment for old iPads: a silent video keeps the screen from going off
    dcbar: !!s.dcbar, // a strip with mute / deafen / leave while I am in a Discord voice channel
  };
}

// a stack: several info tiles on one square, one at a time
const STACK_MAX = 8;
function compileStack(btn, b) {
  const o = b.opt && typeof b.opt === 'object' ? b.opt : {};
  btn.opt = { mode: oneOf(o.mode, ['smart', 'rotate', 'hand'], 'smart'), every: int(o.every, 5, 600, 15) };
  btn.items = (Array.isArray(b.items) ? b.items : []).filter((x) => x && typeof x === 'object' && x.widget && x.widget !== 'stack').slice(0, STACK_MAX).map((x, i) => {
    const t = Object.assign(look(x), {
      span: { w: 1, h: 1 }, widget: oneOf(x.widget, WIDGETS, ''), labelPos: 'bottom', textSize: btn.textSize, iconSize: btn.iconSize,
      fill: false, confirm: false, action: null, longPress: null, toggle: null, sync: '', error: '',
    });
    try {
      if (!t.widget) throw new Error('bilinmeyen bilgi türü: ' + x.widget);
      if (t.widget === 'disk') t.drive = driveOf(x.drive);
      compileTile(t, x);
      if (x.action) {
        t.action = compileAction(x.action);
        if (t.action.type === 'audio' && t.action.do === 'ptt') throw new Error('bas-konuş yığında kullanılamaz');
      }
    } catch (e) { t.error = `${i + 1}. kutucuk: ${e.message}`; }
    return t;
  });
  if (!btn.items.length) throw new Error('yığında kutucuk yok');
  const wrong = btn.items.find((t) => t.error);
  if (wrong && btn.items.every((t) => t.error)) throw new Error(wrong.error);
}

const driveOf = (d) => (/^[a-z]:?$/i.test(String(d || '')) ? String(d)[0].toUpperCase() + ':' : 'C:');

/** Every tile and button of a page, the ones inside a stack too: fn(button, index, sub: -1 or the place in the stack). */
function eachButton(page, fn) {
  page.buttons.forEach((b, i) => {
    if (!b) return;
    fn(b, i, -1);
    if (b.items && !b.error) b.items.forEach((t, k) => fn(t, i, k));
  });
}

/** Settings of a sound tile: which volume a slider moves, which devices a card lists. */
function compileTile(btn, b) {
  if (btn.widget === 'stack') { compileStack(btn, b); return; }
  if (isTile(btn.widget)) {
    const t = compileTileOptions(btn.widget, b.opt, b.label);
    btn.opt = t.opt;
    btn.secret = t.secret;
    btn.tileKey = t.key;
    return;
  }
  if (btn.widget === 'volume') {
    btn.target = oneOf(b.target, ['master', 'app', 'device'], 'master');
    if (btn.target === 'app') {
      btn.app = text(b.app).trim().replace(/\.exe$/i, '');
      if (!btn.app) throw new Error('ses çubuğu için program seçilmemiş');
    }
    if (btn.target === 'device') {
      btn.device = text(b.device);
      btn.id = text(b.id);
      if (!btn.device && !btn.id) throw new Error('ses çubuğu için aygıt seçilmemiş');
    }
  }
  if (btn.widget === 'devices') btn.show = oneOf(b.show, ['output', 'input', 'both'], 'output');
}

const pageOn = (v) => (/^d:[\w-]{6,40}$/.test(String(v || '')) ? String(v) : oneOf(v, ['tablet', 'phone'], ''));

function compileButtons(data) {
  if (!data || !Array.isArray(data.pages) || !data.pages.length) throw new Error('"pages" listesi eksik ya da boş');
  const grid = data.grid || {};
  const style = data.style || {};
  const out = {
    grid: { columns: int(grid.columns, 1, 10, 5), rows: int(grid.rows, 1, 8, 3) },
    sound: data.sound !== false,
    style: {
      background: color(style.background),
      keyColor: color(style.keyColor),
      radius: int(style.radius, 0, 50, 18),
      gap: int(style.gap, 0, 40, 12),
      bar: style.bar !== false,
      tabs: style.tabs !== false,
      wallpaper: /\.(png|jpe?g|gif|webp|svg)$/i.test(text(style.wallpaper)) ? text(style.wallpaper) : '',
      wallDim: int(style.wallDim, 0, 90, 45),   // how much darker the wallpaper is, in percent
      wallBlur: int(style.wallBlur, 0, 30, 0),  // px
      glass: int(style.glass, 10, 100, 100),    // how solid the buttons are, in percent
      font: oneOf(style.font, ['serif', 'round', 'mono', 'narrow'], ''),
      anim: oneOf(style.anim, ['fade', 'slide', 'zoom', 'none'], 'zoom'), // changing pages
      tint: !!style.tint,                       // the background takes the colour of the cover of the song
      iconBox: !!style.iconBox,                 // emoji and pictures on a rounded square
    },
    panel: compilePanel(data.panel),
    pages: [],
    warnings: [],
  };
  data.pages.forEach((page, pi) => {
    const name = page && page.name ? String(page.name) : `Sayfa ${pi + 1}`;
    const list = page && Array.isArray(page.buttons) ? page.buttons : [];
    const buttons = list.map((b, bi) => {
      if (!b || typeof b !== 'object') return null;
      const span = b.span && typeof b.span === 'object' ? b.span : {};
      const btn = Object.assign(look(b), {
        span: { w: int(span.w, 1, 10, 1), h: int(span.h, 1, 8, 1) }, // how many squares it covers, to the right and down
        widget: '',
        labelPos: oneOf(b.labelPos, ['top', 'bottom'], 'bottom'),
        textSize: oneOf(b.textSize, ['s', 'm', 'l'], 'm'),
        iconSize: oneOf(b.iconSize, ['s', 'm', 'l'], 'm'),
        fill: !!b.fill,
        confirm: !!b.confirm,
        action: null,
        longPress: null, // what a half-second hold does instead
        toggle: null,
        sync: '',
        error: '',
      });
      const isPtt = (a) => !!a && a.type === 'audio' && a.do === 'ptt';
      try {
        if (b.widget !== undefined) {
          btn.widget = oneOf(b.widget, WIDGETS, '');
          if (!btn.widget) throw new Error('bilinmeyen bilgi türü: ' + b.widget);
          if (btn.widget === 'disk') btn.drive = driveOf(b.drive);
          compileTile(btn, b);
        }
        btn.action = btn.widget && !b.action ? null : compileAction(b.action);
        if (b.toggle && typeof b.toggle === 'object' && !btn.widget) {
          if (onPanel(btn.action)) throw new Error('sayfa değiştiren buton iki durumlu olamaz');
          if (isPtt(btn.action)) throw new Error('bas-konuş butonu iki durumlu olamaz');
          btn.toggle = look(b.toggle);
          btn.toggle.action = null;
          if (b.toggle.action) {
            try { btn.toggle.action = compileAction(b.toggle.action); } catch (e) { throw new Error('2. durum: ' + e.message); }
            if (onPanel(btn.toggle.action)) throw new Error('2. durum sayfa değiştiremez');
            if (isPtt(btn.toggle.action)) throw new Error('2. durum bas-konuş olamaz');
          }
          btn.sync = syncKind(btn);
        }
        if (b.longPress) {
          if (btn.confirm) throw new Error('"basılı tutarak çalışsın" ile "uzun basınca" birlikte olamaz');
          if (isPtt(btn.action)) throw new Error('bas-konuş butonunda uzun basma olamaz');
          try { btn.longPress = compileAction(b.longPress); } catch (e) { throw new Error('uzun basınca: ' + e.message); }
          if (isPtt(btn.longPress)) throw new Error('uzun basınca: bas-konuş olamaz');
        }
        if (isPtt(btn.action) && btn.confirm) throw new Error('bas-konuş butonu "basılı tutarak çalışsın" olamaz');
      } catch (e) {
        btn.error = e.message;
        out.warnings.push(`${name} › ${btn.label || (bi + 1) + '. buton'}: ${e.message}`);
      }
      for (const t of (!btn.error && btn.items) || []) if (t.error) out.warnings.push(`${name} › ${btn.label || (bi + 1) + '. buton'}: ${t.error}`);
      return btn;
    });
    // stay: the page does not go back to the first page when nobody touches the panel for a while
    // on: only on tablets, only on phones, or on one device ("d:<its id>", see Ayarlar → Cihazlar); '': everywhere
    out.pages.push({ name, hidden: !!(page && page.hidden), on: pageOn(page && page.on), stay: !!(page && page.stay), rotate: !!(page && page.rotate), buttons });
  });
  out.rules = (Array.isArray(data.rules) ? data.rules : []).slice(0, 50).map((r, i) => compileRule(r, i, out.pages, compileAction));
  for (const r of out.rules) if (r.on && r.error) out.warnings.push('Kurallar › ' + r.error);
  return out;
}

function expandEnv(text) {
  return String(text || '').replace(/%([^%]+)%/g, (all, name) => (process.env[name] !== undefined ? process.env[name] : all));
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const cycles = new Map(); // where each "one after another" button is in its list

// Windows' own names for its three power plans
const POWER_PLANS = { high: 'SCHEME_MIN', balanced: 'SCHEME_BALANCED', saver: 'SCHEME_MAX' };
function setPowerPlan(plan) {
  return new Promise((resolve, reject) => {
    execFile('powercfg', ['/setactive', POWER_PLANS[plan]], { windowsHide: true, timeout: 8000 }, (err) => (err
      ? reject(new Error('Bu güç planı bu bilgisayarda yok (bazı dizüstülerde sadece "Dengeli" vardır)')) : resolve()));
  });
}

/** The "magic packet" a sleeping PC's network card listens for: 6 × FF, then its address 16 times. */
function wakePacket(mac) {
  const m = Buffer.from(mac, 'hex');
  return Buffer.concat([Buffer.alloc(6, 0xff), ...Array(16).fill(m)]);
}
function wake(mac, ip) {
  return new Promise((resolve, reject) => {
    const s = dgram.createSocket('udp4');
    const fail = (e) => { s.close(); reject(new Error('Uyandırma sinyali gönderilemedi: ' + e.message)); };
    s.once('error', fail);
    s.bind(() => {
      s.setBroadcast(true);
      // three times: the network drops such packets now and then
      let left = 3;
      const send = () => s.send(wakePacket(mac), 9, ip || '255.255.255.255', (e) => {
        if (e) { fail(e); return; }
        if (--left) setTimeout(send, 80); else { s.close(); resolve(); }
      });
      send();
    });
  });
}

async function runAction(a, ctx) {
  switch (a.type) {
    case 'keys':
      for (let i = 0; i < a.repeat; i++) await ctx.helper.send({ cmd: 'keys', vks: a.vks, hold: a.hold, scan: a.scan });
      return;
    case 'system':
      if (a.do === 'plan') return setPowerPlan(a.plan);
      if (a.do === 'windows' || a.do === 'display') return ctx.desk.apply(a.do, a.name);
      if (a.do === 'project') return ctx.desk.ask({ cmd: 'desk', op: 'project', to: a.to }, 15000);
      return ctx.helper.send({ cmd: 'power', op: a.do });
    case 'cycle': {
      const n = (cycles.get(a.id) || 0) % a.steps.length;
      cycles.set(a.id, n + 1);
      return runAction(a.steps[n], ctx);
    }
    case 'text':
      return ctx.helper.send({ cmd: 'text', text: a.text }, 30000);
    case 'open': {
      const target = expandEnv(a.target);
      let cwd = a.cwd ? expandEnv(a.cwd) : '';
      // a program usually expects to start in its own folder
      if (!cwd && /^[a-z]:\\/i.test(target) && fs.existsSync(path.dirname(target))) cwd = path.dirname(target);
      return ctx.helper.send({ cmd: 'open', target, args: expandEnv(a.args), cwd, hidden: a.hidden });
    }
    case 'obs':
      return ctx.obs.request(a.request, a.data);
    case 'soundpad':
      return ctx.soundpad.run(a);
    case 'steam':
      return ctx.steam.switchTo(a.account, ctx.helper);
    case 'discord':
      return ctx.discord.run(a);
    case 'audio': {
      const level = (v) => (v === 'on' ? 1 : v === 'off' ? 0 : v === 'toggle' ? -1 : -2);
      if (a.do === 'mic') return ctx.helper.send({ cmd: 'audio', op: 'mic', state: level(a.state) });
      if (a.do === 'app') return ctx.helper.send({ cmd: 'audio', op: 'appvol', app: a.app, step: a.step, mute: level(a.mute) });
      if (a.do === 'panic') return ctx.sound.panic();
      if (a.do === 'unpanic') return ctx.sound.unpanic();
      if (a.do === 'micsoff') {
        await ctx.sound.micsOff();
        // the camera other programs see through OBS; OBS closed or its camera off: nothing to stop
        await ctx.obs.request('StopVirtualCam').catch(() => {});
        return undefined;
      }
      if (a.do === 'micson') return ctx.sound.micsOn();
      if (a.do === 'profile') return ctx.sound.applyProfile(a.name);
      if (a.do === 'duck') return ctx.duck.turn(a.state);
      if (a.do === 'route') {
        let to = { id: a.id, name: a.device };
        if (a.device2 || a.id2) { // back and forth: the other one than now
          const list = (await ctx.helper.send({ cmd: 'audio', op: 'routes' })) || [];
          const now = list.find((x) => x.app.toLowerCase() === a.app.toLowerCase());
          if (now && (a.id ? now.id === a.id : !a.device && !now.id)) to = { id: a.id2, name: a.device2 };
        }
        return ctx.helper.send({ cmd: 'audio', op: 'route', app: a.app, id: to.id, name: to.name });
      }
      if (a.do === 'ptt') throw new Error('Bas-konuş panelde basılı tutularak çalışır');
      let id = a.id, name = a.device;
      if (a.device2 || a.id2) {
        const now = await ctx.helper.send({ cmd: 'audio', op: 'state' });
        if (sameDevice(now && now[a.do], a.id, a.device)) { id = a.id2; name = a.device2; }
      }
      return ctx.helper.send({ cmd: 'audio', op: 'default', flow: a.do, id, name });
    }
    case 'wait':
      return sleep(a.ms);
    case 'macro':
      for (const step of a.steps) await runAction(step, ctx);
      return;
    case 'wol':
      return wake(a.mac, a.ip);
    case 'play': {
      if (!ctx.player) throw new Error('Ses dosyaları sadece Control Deck uygulamasında çalınır');
      if (a.do === 'stop') return ctx.player.stop();
      const file = expandEnv(a.file);
      const id = 'ses:' + file;
      if (a.again === 'stop' && ctx.player.playing(id)) return ctx.player.stop(id);
      if (!fs.existsSync(file)) throw new Error('Ses dosyası bulunamadı: ' + path.basename(file));
      return ctx.player.play({ id: a.again === 'mix' ? id + ':' + Date.now() : id, url: pathToFileURL(file).href, volume: a.volume, device: a.device });
    }
    case 'ha':
      return ctx.ha.set(a.entity, a.do);
    case 'spotify':
      return ctx.spotify.playList(a.uri);
    case 'page':
    case 'panel':
      return; // handled on the panel itself
    default:
      throw new Error('bilinmeyen eylem');
  }
}

module.exports = { eachButton, onPanel, compileButtons, compileAction, runAction, expandEnv, sameDevice, KEYS, MEDIA, WIDGETS, AUDIO_TILES, SYSTEM_DO };
