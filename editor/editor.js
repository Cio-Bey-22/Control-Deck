'use strict';
/* Control Deck app UI (the editor). Shown in the desktop app's window, or in a browser on the PC that runs
 * Control Deck, so modern JS is fine here (the iPad panel in public/ is the one that has to stay Safari 12-safe).
 * Every change is saved by itself a moment later and goes straight to the iPad. */

// ---------- constants ----------

const ACTION_TYPES = [
  ['open', '🚀 Uygulama / site / dosya aç'],
  ['keys', '⌨️ Tuş kombinasyonu'],
  ['media', '🎵 Medya ve ses'],
  ['text', '✍️ Yazı yaz'],
  ['cmd', '🖥️ Komut çalıştır'],
  ['macro', '🔁 Makro (birkaç eylem sırayla)'],
  ['page', '📄 Panelde sayfa / klasör aç'],
  ['obs', '🎬 OBS'],
];
const STEP_TYPES = ACTION_TYPES.filter(([t]) => t !== 'macro' && t !== 'page').concat([['wait', '⏱️ Bekle']]);
const TOGGLE_TYPES = ACTION_TYPES.filter(([t]) => t !== 'page');
const TYPE_ICON = { open: '🚀', keys: '⌨️', media: '🎵', text: '✍️', cmd: '🖥️', macro: '🔁', page: '📄', obs: '🎬' };
const DEFAULT_ACTION = {
  open: () => ({ type: 'open', target: '' }),
  keys: () => ({ type: 'keys', keys: '' }),
  media: () => ({ type: 'media', key: 'playpause' }),
  text: () => ({ type: 'text', text: '' }),
  cmd: () => ({ type: 'cmd', command: '' }),
  macro: () => ({ type: 'macro', steps: [{ type: 'keys', keys: '' }] }),
  page: () => ({ type: 'page', page: 'next' }),
  obs: () => ({ type: 'obs', scene: '' }),
  wait: () => ({ type: 'wait', ms: 500 }),
};
const MEDIA_LABELS = {
  playpause: '⏯️ Oynat / Duraklat', next: '⏭️ Sonraki parça', prev: '⏮️ Önceki parça', stop: '⏹️ Durdur',
  volup: '🔊 Sesi aç', voldown: '🔉 Sesi kıs', mute: '🔇 Sessize al / aç',
};
const OBS_SIMPLE = ['ToggleRecord', 'ToggleStream', 'ToggleReplayBuffer', 'SaveReplayBuffer', 'ToggleVirtualCam'];
const OBS_MODES = [
  ['scene', 'Sahne değiştir'],
  ['ToggleRecord', 'Kaydı başlat / durdur'],
  ['ToggleStream', 'Yayını başlat / durdur'],
  ['ToggleInputMute', 'Bir sesi sustur / aç (mikrofon vb.)'],
  ['ToggleReplayBuffer', 'Replay buffer aç / kapat'],
  ['SaveReplayBuffer', 'Replay kaydet'],
  ['ToggleVirtualCam', 'Sanal kamera aç / kapat'],
  ['custom', 'Diğer istek (gelişmiş)'],
];
const EMOJI = [
  ['Uygulama', '💬 🌐 🎮 🕹️ ▶️ 📺 🎬 📁 📂 📝 📋 📥 📤 🧮 ⚙️ 🔧 🛠️ 💻 🖥️ ⌨️ 🖱️ 📷 📸 🎥 📡 ✉️ 📅 🛒 💰 📈'],
  ['Medya', '⏯️ ⏮️ ⏭️ ⏹️ ⏺️ ⏸️ 🔇 🔈 🔉 🔊 🎵 🎶 🎧 🎙️ 🎤 📻'],
  ['Sistem', '🔒 🔓 ⏻ 💤 🔁 🔄 ✂️ 🗑️ 🔍 📊 🔋 💡 🌙 ☀️ 🔔 🔕 🛑 ✋ ⚠️ ✅ ❌'],
  ['Eğlence', '👾 🏆 🎯 🎲 ♟️ 🔥 💥 ⚡ ⭐ ❤️ 👍 👋 😀 😂 😎 🤖 👻 💀 🎉 🍿 ☕'],
  ['Yön', '🏠 ⬅️ ➡️ ⬆️ ⬇️ ↩️ ↪️ 🔙 🔜'],
];
const COLORS = ['', '#5865F2', '#1a73e8', '#0e7490', '#2a475e', '#1e7a4c', '#2f855a', '#b7791f', '#c4302b',
  '#9b2c2c', '#d53f8c', '#8e4ec6', '#3c3f8f', '#4a5568', '#111318', '#f5d90a', '#e2e8f0'];
const TEXT_COLORS = ['', '#ffffff', '#15171c', '#f5d90a', '#3dd68c', '#7cc4ff', '#ff8589', '#c4b5fd'];
const BG_COLORS = ['', '#000000', '#0b1220', '#1a1033', '#0f1f17', '#2a1215', '#1f2937', '#e5e7eb'];
const KEY_COLORS = ['', '#111318', '#1e2533', '#2d3748', '#312e81', '#14532d', '#7c2d12', '#f1f5f9'];
const PRESETS = [['Mini', 3, 2], ['Standart', 5, 3], ['Geniş', 4, 3], ['Kare', 4, 4], ['XL', 8, 4]];
const DEFAULT_STYLE = { radius: 18, gap: 12, bar: true, tabs: true };
const IMAGE = /\.(png|jpe?g|gif|webp|svg)$/i;
const PLACEHOLDER_ICONS = ['', '📦', '⭐', '🚀'];
const MODIFIERS = ['ctrl', 'shift', 'alt', 'win'];
const CODE_NAMES = {
  Enter: 'enter', NumpadEnter: 'enter', Escape: 'esc', Tab: 'tab', Space: 'space', Backspace: 'backspace',
  Delete: 'delete', Insert: 'insert', Home: 'home', End: 'end', PageUp: 'pageup', PageDown: 'pagedown',
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', PrintScreen: 'printscreen',
  Pause: 'pause', CapsLock: 'capslock', NumLock: 'numlock', ScrollLock: 'scrolllock', ContextMenu: 'menu',
  NumpadAdd: 'numplus', NumpadSubtract: 'numminus', NumpadMultiply: 'nummultiply', NumpadDivide: 'numdivide',
  NumpadDecimal: 'numdecimal', MediaPlayPause: 'playpause', MediaTrackNext: 'next', MediaTrackPrevious: 'prev',
  MediaStop: 'stop', AudioVolumeUp: 'volup', AudioVolumeDown: 'voldown', AudioVolumeMute: 'mute',
};

// ---------- the action library (right panel: drag onto a square) ----------

const btn = (label, icon, action, extra) => Object.assign({ label, icon, action }, extra || {});
const keysBtn = (label, icon, keys, extra) => () => btn(label, icon, { type: 'keys', keys }, extra);
const mediaBtn = (label, icon, key, repeat) => () => btn(label, icon, Object.assign({ type: 'media', key }, repeat ? { repeat } : {}), { color: '#1e7a4c' });

const LIBRARY = [
  ['Uygulamalar ve siteler', [
    { icon: '📦', name: 'Uygulama aç', desc: 'Başlat menüsünden seç', make: () => btn('Uygulama', '📦', { type: 'open', target: '' }), then: 'pickApp' },
    { icon: '🌐', name: 'Web sitesi aç', desc: 'Varsayılan tarayıcıda', make: () => btn('Web sitesi', '🌐', { type: 'open', target: 'https://' }, { color: '#1a73e8' }), then: 'target' },
    { icon: '📁', name: 'Dosya ya da klasör aç', make: () => btn('Klasör', '📁', { type: 'open', target: '' }, { color: '#b7791f' }), then: 'target' },
  ]],
  ['Klavye', [
    { icon: '⌨️', name: 'Kısayol tuşu', desc: 'Örn. ctrl+shift+m', make: keysBtn('Kısayol', '⌨️', ''), then: 'record' },
    { icon: '✍️', name: 'Yazı yaz', desc: 'Önde olan pencereye', make: () => btn('Yazı', '✍️', { type: 'text', text: '' }), then: 'text' },
    { icon: '📋', name: 'Kopyala', make: keysBtn('Kopyala', '📋', 'ctrl+c') },
    { icon: '📥', name: 'Yapıştır', make: keysBtn('Yapıştır', '📥', 'ctrl+v') },
    { icon: '↩️', name: 'Geri al', make: keysBtn('Geri Al', '↩️', 'ctrl+z') },
  ]],
  ['Medya ve ses', [
    { icon: '⏯️', name: 'Oynat / Duraklat', make: mediaBtn('Oynat / Duraklat', '⏯️', 'playpause') },
    { icon: '⏭️', name: 'Sonraki parça', make: mediaBtn('Sonraki', '⏭️', 'next') },
    { icon: '⏮️', name: 'Önceki parça', make: mediaBtn('Önceki', '⏮️', 'prev') },
    { icon: '🔊', name: 'Sesi aç', desc: '%10', make: mediaBtn('Ses +10', '🔊', 'volup', 5) },
    { icon: '🔉', name: 'Sesi kıs', desc: '%10', make: mediaBtn('Ses −10', '🔉', 'voldown', 5) },
    { icon: '🔇', name: 'Sessize al', make: mediaBtn('Sessiz', '🔇', 'mute') },
  ]],
  ['Sistem', [
    { icon: '🔒', name: 'Bilgisayarı kilitle', make: () => btn('Kilitle', '🔒', { type: 'open', target: 'rundll32.exe', args: 'user32.dll,LockWorkStation' }, { color: '#4a5568' }) },
    { icon: '🖥️', name: 'Masaüstünü göster', make: keysBtn('Masaüstü', '🖥️', 'win+d') },
    { icon: '✂️', name: 'Ekran alıntısı', make: keysBtn('Ekran Alıntısı', '✂️', 'win+shift+s') },
    { icon: '📊', name: 'Görev Yöneticisi', make: keysBtn('Görev Yöneticisi', '📊', 'ctrl+shift+esc') },
    { icon: '⏻', name: 'Bilgisayarı kapat', desc: '1 dk sonra, basılı tutarak', make: () => btn('1 dk sonra kapat', '⏻', { type: 'cmd', command: 'shutdown /s /t 60' }, { color: '#9b2c2c', confirm: true }) },
    { icon: '✋', name: 'Kapatmayı iptal et', make: () => btn('Kapatmayı iptal et', '✋', { type: 'cmd', command: 'shutdown /a' }, { color: '#2f855a' }) },
    { icon: '🖥️', name: 'Komut çalıştır', desc: 'cmd komutu', make: () => btn('Komut', '🖥️', { type: 'cmd', command: '' }), then: 'cmd' },
  ]],
  ['Panel', [
    { icon: '📂', name: 'Klasör', desc: 'İçine buton koyduğun alt sayfa', special: 'folder' },
    { icon: '⇄', name: 'Açık / kapalı butonu', desc: 'İki durumlu, ör. mikrofon', make: () => btn('Mikrofon açık', '🎙️', { type: 'keys', keys: '' }, { color: '#2f855a', toggle: { label: 'Mikrofon kapalı', icon: '🔇', color: '#9b2c2c' } }), then: 'record' },
    { icon: '➡️', name: 'Sayfa değiştir', make: () => btn('Sonraki sayfa', '➡️', { type: 'page', page: 'next' }) },
    { icon: '🔁', name: 'Makro', desc: 'Birkaç eylem sırayla', make: () => btn('Makro', '🔁', DEFAULT_ACTION.macro()) },
  ]],
  ['OBS Studio', [
    { icon: '🎬', name: 'Sahne değiştir', make: () => btn('Sahne', '🎬', { type: 'obs', scene: '' }, { color: '#3c3f8f' }), then: 'scene' },
    { icon: '⏺️', name: 'Kayıt başlat / durdur', make: () => btn('Kayıt', '⏺️', { type: 'obs', request: 'ToggleRecord' }, { color: '#9b2c2c' }) },
    { icon: '📡', name: 'Yayın başlat / durdur', make: () => btn('Yayın', '📡', { type: 'obs', request: 'ToggleStream' }, { color: '#8e4ec6' }) },
    { icon: '🎙️', name: 'Mikrofonu sustur / aç', make: () => btn('OBS Mikrofon', '🎙️', { type: 'obs', request: 'ToggleInputMute', data: { inputName: 'Mic/Aux' } }) },
  ]],
];

// ---------- state ----------

const S = {
  data: null,        // butonlar.json as it is being edited
  version: '',       // version of the file on disk this edit builds on
  forceSave: false,  // the file on disk was unreadable: the next save replaces it
  page: 0,
  sel: null,         // index of the selected button on the page
  tab: 'action',     // inspector tab: action | look | toggle
  dirty: false,
  saving: false,
  savePromise: null,
  saveError: '',
  editCount: 0,
  errors: [],        // [{ page, index, error }] from the server
  fatal: '',
  keys: [], media: [], info: {}, log: [],
  undo: [], redo: [], lastPush: 0,
  apps: null, icons: null, clip: null,
  app: null,         // the desktop app (window.deckApp), null in a browser
  libQuery: '', actOpen: false, modalClose: null,
  els: {},
};

// ---------- small DOM helpers ----------

const $ = (sel, root = document) => root.querySelector(sel);

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k.startsWith('data-')) el.setAttribute(k, v);
      else el[k] = v;
    }
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

const field = (label, ...content) => h('div', { class: 'field' }, label ? h('label', { class: 'flabel', text: label }) : null, ...content);
const hint = (text) => h('p', { class: 'hint', text });
const row = (...content) => h('div', { class: 'row' }, ...content);

function check(label, checked, onChange, disabled = false) {
  return h('label', { class: 'check', style: disabled ? 'opacity:.5;cursor:default' : '' },
    h('input', { type: 'checkbox', checked: !!checked, disabled, onchange: (e) => onChange(e.target.checked) }),
    h('span', { text: label }));
}

function select(options, value, onChange) {
  const s = h('select', { onchange: (e) => onChange(e.target.value) },
    options.map(([v, label]) => h('option', { value: v, text: label })));
  s.value = value;
  return s;
}

function seg(options, value, onChange) {
  return h('div', { class: 'seg' }, options.map(([v, label]) =>
    h('button', { class: v === value ? 'on' : '', text: label, onclick: () => { if (v !== value) onChange(v); } })));
}

function number(value, min, max, onChange) {
  return h('input', {
    type: 'number', min, max, value, class: 'num',
    oninput: (e) => {
      const n = Math.round(Number(e.target.value));
      if (e.target.value !== '' && Number.isFinite(n) && n >= min && n <= max) onChange(n);
    },
  });
}

let toastTimer = null;
function toast(text, isError = false) {
  const t = $('#toast');
  t.textContent = text;
  t.className = 'toast show' + (isError ? ' err' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = 'toast' + (isError ? ' err' : ''); }, isError ? 4500 : 2600);
}

async function api(method, url, body) {
  try {
    const res = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    data.status = res.status;
    return data;
  } catch (e) {
    return { status: 0, ok: false, error: 'Control Deck\'e ulaşılamadı' };
  }
}

function isLight(color) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color || '');
  if (!m) return false;
  let x = m[1];
  if (x.length === 3) x = x.split('').map((c) => c + c).join('');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(x.substr(i, 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 170;
}

const clamp = (n, min, max, fallback) => (Number.isFinite(Number(n)) ? Math.min(max, Math.max(min, Math.round(Number(n)))) : fallback);
const curPage = () => S.data.pages[S.page];
const selButton = () => (S.sel === null ? null : curPage().buttons[S.sel] || null);
const inField = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName);
const iconUrl = (f) => '/icons/' + f.split('/').map(encodeURIComponent).join('/');
const copy = (o) => JSON.parse(JSON.stringify(o));

function setAt(list, index, value) {
  while (list.length < index) list.push(null);
  list[index] = value;
}

// ---------- editing, undo, saving ----------

function snapshot() { return JSON.stringify({ data: S.data, page: S.page, sel: S.sel }); }

function pushUndo(coalesce) {
  const now = Date.now();
  const merge = coalesce && now - S.lastPush < 1200;
  S.lastPush = now;
  if (merge) return;
  S.undo.push(snapshot());
  if (S.undo.length > 150) S.undo.shift();
  S.redo = [];
}

function restore(snap) {
  const o = JSON.parse(snap);
  S.data = o.data;
  S.page = Math.min(o.page, S.data.pages.length - 1);
  S.sel = o.sel;
  S.lastPush = 0;
  changed();
  renderAll();
}

function undo() { if (S.undo.length) { S.redo.push(snapshot()); restore(S.undo.pop()); } }
function redo() { if (S.redo.length) { S.undo.push(snapshot()); restore(S.redo.pop()); } }

/** Every change goes through here: undo step, re-render, save a moment later. */
function edit(fn, { coalesce = false, after = renderAll } = {}) {
  pushUndo(coalesce);
  fn();
  changed();
  if (after) after();
}

/** A field that sets obj[key] while typing; an empty value removes the key. */
const setter = (obj, key, after = renderGrid) => (value) => edit(() => {
  if (value === '' || value === undefined || value === null) delete obj[key];
  else obj[key] = value;
}, { coalesce: true, after });

function changed() {
  S.dirty = true;
  S.editCount++;
  renderSaveState();
  renderUndo();
  scheduleSave();
}

/** What gets saved: no trailing empty squares, no empty or default fields. */
function clean(data) {
  const out = copy(data);
  const cleanAction = (a) => {
    if (!a || typeof a !== 'object') return;
    for (const k of ['args', 'cwd', 'app']) if (a[k] === '') delete a[k];
    if (a.enter === false) delete a.enter;
    if (a.hidden === false && a.type !== 'cmd') delete a.hidden;
    if (a.repeat === 1) delete a.repeat;
    if (Array.isArray(a.steps)) a.steps.forEach(cleanAction);
  };
  const cleanLook = (b) => { for (const k of ['label', 'icon', 'color', 'textColor']) if (!b[k]) delete b[k]; };
  for (const p of out.pages) {
    if (!p.hidden) delete p.hidden;
    p.buttons = p.buttons.map((b) => b || null);
    while (p.buttons.length && !p.buttons[p.buttons.length - 1]) p.buttons.pop();
    for (const b of p.buttons) {
      if (!b) continue;
      cleanLook(b);
      if (b.labelPos === 'bottom') delete b.labelPos;
      if (b.textSize === 'm') delete b.textSize;
      if (b.iconSize === 'm') delete b.iconSize;
      if (!b.fill) delete b.fill;
      if (!b.confirm) delete b.confirm;
      cleanAction(b.action);
      if (b.toggle) {
        cleanLook(b.toggle);
        if (b.toggle.action) cleanAction(b.toggle.action);
        else delete b.toggle.action;
      }
    }
  }
  return out;
}

let saveTimer = null;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => save(), 650);
}

async function save(force = false) {
  clearTimeout(saveTimer);
  if (S.saving) return S.savePromise;
  if (!S.dirty && !force) return;
  const editsAt = S.editCount;
  S.saving = true;
  S.saveError = '';
  renderSaveState();
  S.savePromise = api('POST', '/api/editor/save', { data: clean(S.data), base: S.version, force: force || S.forceSave });
  const r = await S.savePromise;
  S.saving = false;
  S.savePromise = null;
  if (r.status === 409) {
    const ok = confirm('Butonlar sen düzenlerken başka bir yerde de değişmiş (örneğin Not Defteri ile).\n\n' +
      'Tamam: benim değişikliklerim kalsın\nİptal: dışarıdaki hâli yükle (benim son değişikliklerim kaybolur)');
    if (ok) return save(true);
    return load();
  }
  if (!r.ok) {
    S.saveError = r.error || 'Kaydedilemedi';
    S.fatal = r.status === 400 ? r.error : S.fatal;
    renderSaveState();
    renderFatal();
    toast(S.saveError, true);
    return;
  }
  S.version = r.version;
  S.forceSave = false;
  S.fatal = '';
  if (S.editCount === editsAt) S.dirty = false;
  S.errors = r.errors || [];
  renderSaveState();
  renderGrid();
  renderErrorBox();
  renderFatal();
  if (S.dirty) scheduleSave(); // more changes came in while this save was on its way
}

// the app asks for this before it closes, so the last change is never lost
window.__deckFlush = async () => {
  clearTimeout(saveTimer);
  if (S.savePromise) await S.savePromise;
  if (S.dirty) await save();
  return true;
};

async function runCheck() {
  const r = await api('POST', '/api/editor/check', { data: clean(S.data) });
  S.errors = r.errors || [];
  if (r.fatal) S.fatal = r.fatal;
  renderGrid();
  renderErrorBox();
  renderFatal();
}

const errorsAt = (page, index) => S.errors.filter((e) => e.page === page && e.index === index);

// ---------- load ----------

function normalize(data) {
  const d = data && typeof data === 'object' ? data : {};
  const grid = d.grid || {};
  d.grid = { columns: clamp(grid.columns, 1, 10, 5), rows: clamp(grid.rows, 1, 8, 3) };
  if (d.sound === undefined) d.sound = true;
  d.style = Object.assign({}, DEFAULT_STYLE, d.style && typeof d.style === 'object' ? d.style : {});
  if (!Array.isArray(d.pages) || !d.pages.length) d.pages = [{ name: 'Ana Sayfa', buttons: [] }];
  d.pages = d.pages.map((p, i) => Object.assign({}, p, {
    name: p && p.name ? String(p.name) : `Sayfa ${i + 1}`,
    buttons: p && Array.isArray(p.buttons) ? p.buttons.map((b) => (b && typeof b === 'object' ? b : null)) : [],
  }));
  return d;
}

async function load(quiet = false) {
  const r = await api('GET', '/api/editor/state');
  if (r.status !== 200) {
    document.body.replaceChildren(h('p', { class: 'pad err', text: r.error || 'Control Deck açılamadı' }));
    return;
  }
  S.keys = r.keys;
  S.media = r.media;
  S.info = r.info;
  S.log = r.log || [];
  S.version = r.version;
  S.forceSave = !!r.parseError;
  S.data = normalize(r.parseError ? null : r.data);
  S.page = Math.min(S.page, S.data.pages.length - 1);
  if (S.sel !== null && !selButton()) S.sel = null;
  S.dirty = false;
  S.saveError = '';
  S.undo = [];
  S.redo = [];
  S.fatal = r.parseError ? `butonlar.json okunamadı (${r.parseError}). Boş bir düzenle başladın; bir değişiklik yaptığında dosyanın yerine geçer.` : '';
  renderAll();
  if (!r.parseError) runCheck();
  if (quiet) toast('Butonlar dışarıda değişti, yeniden yüklendi');
}

async function refreshInfo() {
  const r = await api('GET', '/api/editor/state');
  if (r.status === 200) { S.info = r.info; renderDevices(); }
}

// live news from the server: outside edits, iPads coming and going, presses, the log
function listen() {
  const es = new EventSource('/api/events?from=editor');
  es.addEventListener('config', (ev) => {
    let d = {};
    try { d = JSON.parse(ev.data); } catch (e) { return; }
    // our own save announces itself before its answer arrives: not an outside edit
    if (S.saving || !d.v || d.v === S.version) return;
    if (!S.dirty) load(true);
    else toast('Butonlar dışarıda değişti. Kaydederken hangisinin kalacağı sorulacak.', true);
  });
  es.addEventListener('clients', (ev) => {
    try { S.info.clients = JSON.parse(ev.data).count; } catch (e) { return; }
    renderDevices();
  });
  es.addEventListener('pressed', (ev) => {
    let d = {};
    try { d = JSON.parse(ev.data); } catch (e) { return; }
    if (d.page === S.page) flashCell(d.index, d.ok);
  });
  es.addEventListener('log', (ev) => {
    try { S.log.push(JSON.parse(ev.data).line); } catch (e) { return; }
    if (S.log.length > 300) S.log.splice(0, S.log.length - 300);
    renderActivity();
  });
}

// ---------- rendering ----------

function renderAll() {
  renderDevices();
  renderSaveState();
  renderUndo();
  renderUpdate();
  renderPages();
  renderSide();
  renderPageHead();
  renderGrid();
  renderInspector();
  renderFatal();
  renderActivity();
}

function renderDevices() {
  const n = (S.info && S.info.clients) || 0;
  $('#devices').classList.toggle('on', n > 0);
  $('#devices-text').textContent = n ? `${n} cihaz bağlı` : 'Bağlı cihaz yok';
  const box = S.els.connectDevices;
  if (box && box.isConnected) {
    box.className = n ? 'good' : 'hint';
    box.textContent = n ? `✓ Şu an ${n} cihaz bağlı` : 'Henüz bağlı cihaz yok.';
  }
}

function renderSaveState() {
  const el = $('#save-state');
  if (S.saveError) {
    el.textContent = '⚠ Kaydedilemedi';
    el.className = 'save-state err';
    el.title = S.saveError + ' (tekrar denemek için tıkla)';
  } else if (S.saving || S.dirty) {
    el.textContent = 'Kaydediliyor…';
    el.className = 'save-state pending';
    el.title = '';
  } else {
    el.textContent = '✓ Kaydedildi';
    el.className = 'save-state';
    el.title = 'Her değişiklik kendiliğinden kaydedilir ve iPad\'e anında gider';
  }
}

function renderUndo() {
  $('#undo').disabled = !S.undo.length;
  $('#redo').disabled = !S.redo.length;
}

function renderUpdate() {
  const slot = $('#update-slot');
  const u = S.app && S.app.update;
  if (u && u.state === 'ready') {
    slot.replaceChildren(h('button', { class: 'update-btn', text: `⬆ ${u.version} hazır: yeniden başlat`, title: 'Güncellemeyi kur', onclick: () => window.deckApp.installUpdate() }));
  } else if (u && u.state === 'downloading') {
    slot.replaceChildren(h('span', { class: 'update-note', text: `Güncelleme indiriliyor… %${u.percent || 0}` }));
  } else {
    slot.replaceChildren();
  }
}

function renderPages() {
  const ul = $('#pages');
  const pages = S.data.pages;
  ul.replaceChildren(...pages.map((p, i) => h('li', {
    class: (i === S.page ? 'active' : '') + (p.hidden ? ' folder' : ''), 'data-p': String(i), onclick: () => selectPage(i),
    title: p.hidden ? 'Klasör: sekmelerde görünmez, bir butonla açılır' : '',
  },
  h('span', { class: 'pname', text: (p.hidden ? '📂 ' : '') + p.name }),
  h('span', { class: 'pcount', text: String(p.buttons.filter(Boolean).length) }),
  h('span', { class: 'pbtns' },
    h('button', { title: 'Sayfayı çoğalt', text: '⧉', onclick: (e) => { e.stopPropagation(); duplicatePage(i); } }),
    h('button', { title: 'Yukarı taşı', text: '↑', disabled: i === 0, onclick: (e) => { e.stopPropagation(); movePage(i, -1); } }),
    h('button', { title: 'Aşağı taşı', text: '↓', disabled: i === pages.length - 1, onclick: (e) => { e.stopPropagation(); movePage(i, 1); } }),
    h('button', { title: 'Sayfayı sil', text: '✕', disabled: pages.length === 1, onclick: (e) => { e.stopPropagation(); deletePage(i); } })))));
}

function renderSide() {
  const g = S.data.grid;
  const st = S.data.style;
  $('#presets').replaceChildren(...PRESETS.map(([name, c, r]) => h('button', {
    class: 'preset' + (g.columns === c && g.rows === r ? ' on' : ''), title: `${c} sütun × ${r} satır`,
    onclick: () => edit(() => { S.data.grid = { columns: c, rows: r }; }, { after: () => { renderSide(); renderGrid(); } }),
  }, name, h('small', { text: `${c}×${r}` }))));
  $('#cols').value = g.columns;
  $('#rows').value = g.rows;
  styleSwatches($('#bg-colors'), 'background', BG_COLORS, '#0f1115');
  styleSwatches($('#key-colors'), 'keyColor', KEY_COLORS, '#232733');
  $('#radius').value = st.radius;
  $('#radius-val').textContent = st.radius + ' px';
  $('#gap').value = st.gap;
  $('#gap-val').textContent = st.gap + ' px';
  $('#show-bar').checked = st.bar !== false;
  $('#show-tabs').checked = st.tabs !== false;
  $('#sound').checked = S.data.sound !== false;
}

function styleSwatches(el, key, list, fallback) {
  const st = S.data.style;
  const mark = () => {
    const now = (st[key] || '').toLowerCase();
    for (const s of el.querySelectorAll('.swatch')) s.classList.toggle('on', s.getAttribute('data-c').toLowerCase() === now);
  };
  el.replaceChildren(
    ...list.map((c) => h('button', {
      class: 'swatch' + (c ? '' : ' none'), style: c ? `background:${c}` : '', title: c || 'Varsayılan', text: c ? '' : 'Varsayılan', 'data-c': c,
      onclick: () => edit(() => { if (c) st[key] = c; else delete st[key]; }, { after: () => { mark(); renderGrid(); } }),
    })),
    h('input', {
      type: 'color', title: 'Başka bir renk seç', value: /^#[0-9a-f]{6}$/i.test(st[key] || '') ? st[key] : fallback,
      oninput: (e) => edit(() => { st[key] = e.target.value; }, { coalesce: true, after: () => { mark(); renderGrid(); } }),
    }));
  mark();
}

function renderPageHead() {
  $('#page-name').value = curPage().name;
  $('#page-hidden').checked = !!curPage().hidden;
}

function gridSize(page) {
  const cols = S.data.grid.columns;
  const rows = Math.max(S.data.grid.rows, Math.ceil(page.buttons.length / cols));
  return { cols, rows };
}

function renderGrid() {
  const page = curPage();
  const st = S.data.style;
  const { cols, rows } = gridSize(page);
  const screen = $('#screen');
  screen.style.background = st.background || '';
  screen.style.setProperty('--k', String((screen.clientWidth || 700) / 1024));
  screen.style.setProperty('--radius', String(st.radius));
  screen.style.setProperty('--gap', String(st.gap));
  screen.style.setProperty('--keycolor', st.keyColor || '#232733');
  screen.classList.toggle('in-folder', !!page.hidden);
  $('#pv-bar').hidden = st.bar === false && !page.hidden; // a folder keeps its bar for the ‹ Geri button
  const grid = $('#grid');
  grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  grid.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
  const cells = [];
  for (let i = 0; i < cols * rows; i++) cells.push(renderCell(page.buttons[i] || null, i));
  grid.replaceChildren(...cells);

  $('#pv-title').textContent = page.name;
  renderClock();
  const visible = S.data.pages.map((p, i) => [p, i]).filter(([p]) => !p.hidden);
  $('#pv-tabs').replaceChildren(...(st.tabs !== false && visible.length > 1 ? visible.map(([p, i]) =>
    h('span', { class: 'tab' + (i === S.page ? ' active' : ''), text: p.name, onclick: () => selectPage(i) })) : []));
  refreshMini();
}

function renderClock() {
  const now = new Date();
  $('#pv-clock').textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function iconNode(icon) {
  if (IMAGE.test(icon)) return h('img', { src: iconUrl(icon), alt: '', draggable: false });
  return icon;
}

/** The look of a button, or of its second state (empty fields of the second state fall back to the first). */
function lookOf(b, alt) {
  const t = alt && b.toggle ? b.toggle : null;
  const pick = (k) => (t && t[k] ? t[k] : b[k] || '');
  return { label: pick('label'), icon: pick('icon'), color: pick('color'), textColor: pick('textColor') };
}

function keyNode(b, { alt = false } = {}) {
  const L = lookOf(b, alt);
  const img = IMAGE.test(L.icon);
  const cls = ['key'];
  if (!L.textColor && isLight(L.color || (S.data && S.data.style.keyColor))) cls.push('light');
  if (!L.label) cls.push('nolabel');
  if (!L.icon) cls.push('noicon');
  if (b.fill && img) cls.push('fill');
  if (b.labelPos === 'top') cls.push('lp-top');
  if (b.textSize === 's' || b.textSize === 'l') cls.push('ts-' + b.textSize);
  if (b.iconSize === 's' || b.iconSize === 'l') cls.push('is-' + b.iconSize);
  const key = h('div', { class: cls.join(' ') },
    L.icon ? h('div', { class: 'ico' }, iconNode(L.icon)) : null,
    L.label ? h('div', { class: 'lbl', text: L.label, style: L.textColor ? 'color:' + L.textColor : null }) : null);
  if (L.color) key.style.backgroundColor = L.color;
  if (L.textColor) key.style.color = L.textColor;
  return key;
}

function renderCell(b, i) {
  const cell = h('div', { class: 'cell' + (b ? '' : ' empty') + (S.sel === i ? ' sel' : ''), 'data-i': String(i) });
  if (b) {
    const errs = errorsAt(S.page, i);
    const key = keyNode(b, { alt: S.sel === i && S.tab === 'toggle' });
    if (b.confirm) key.append(h('div', { class: 'badge hold', text: 'BASILI TUT' }));
    if (b.toggle) key.append(h('div', { class: 'badge tgl', text: S.sel === i && S.tab === 'toggle' ? '⇄ 2. durum' : '⇄' }));
    if (errs.length) key.append(h('div', { class: 'warn', text: '!' }));
    key.append(h('div', { class: 'type', text: TYPE_ICON[b.action && b.action.type] || '' }));
    if (errs.length) key.title = errs[0].error;
    cell.append(key);
  } else {
    cell.append(h('div', { class: 'plus', text: '+' }));
  }
  cell.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    pointer = { kind: 'cell', from: i, x: e.clientX, y: e.clientY, el: cell, started: false, ghost: null, target: null };
  });
  return cell;
}

function refreshMini() {
  const mini = S.els.mini;
  const b = selButton();
  if (!mini || !mini.isConnected || !b) return;
  mini.replaceChildren(keyNode(b, { alt: S.tab === 'toggle' }));
  const title = $('.insp-title b');
  if (title) title.textContent = b.label || b.icon || 'Buton';
}

function flashCell(index, ok) {
  const cell = $(`#grid .cell[data-i="${index}"]`);
  if (!cell) return;
  cell.classList.remove('ok', 'bad');
  void cell.offsetWidth;
  cell.classList.add(ok ? 'ok' : 'bad');
  setTimeout(() => cell.classList.remove('ok', 'bad'), 700);
}

function renderFatal() {
  const box = $('#fatal');
  box.hidden = !S.fatal;
  box.textContent = S.fatal ? '⚠ ' + S.fatal : '';
}

function renderErrorBox() {
  const box = S.els.errorBox;
  if (!box || !box.isConnected) return;
  const errs = S.sel === null ? [] : errorsAt(S.page, S.sel);
  box.hidden = !errs.length;
  box.textContent = errs.map((e) => '⚠ ' + e.error).join('\n');
}

function renderActivity() {
  const last = S.log[S.log.length - 1] || 'Henüz bir şey olmadı';
  $('#act-last').textContent = last.replace(/^\[\d\d:\d\d:\d\d\] /, '');
  const list = $('#act-list');
  list.hidden = !S.actOpen;
  $('.act-arrow').textContent = S.actOpen ? '▾' : '▴';
  if (!S.actOpen) return;
  list.replaceChildren(...S.log.slice(-120).map((l) => h('li', { text: l })));
  list.scrollTop = list.scrollHeight;
}

// ---------- dragging: buttons between squares and pages, actions from the library ----------

let pointer = null;

function dropTargetAt(x, y) {
  const el = document.elementFromPoint(x, y);
  const cell = el && el.closest('#grid .cell');
  if (cell) return { el: cell, cell: Number(cell.getAttribute('data-i')) };
  const li = el && el.closest('#pages li');
  if (li) return { el: li, page: Number(li.getAttribute('data-p')) };
  return null;
}

function startDrag(p) {
  p.started = true;
  let size;
  let content;
  if (p.kind === 'cell') {
    S.drag = p.from;
    const r = p.el.getBoundingClientRect();
    size = { w: r.width, h: r.height };
    p.dx = p.x - r.left;
    p.dy = p.y - r.top;
    content = p.el.firstChild.cloneNode(true);
    p.el.classList.add('dragging');
  } else {
    const first = $('#grid .cell');
    const r = first ? first.getBoundingClientRect() : { width: 110, height: 110 };
    size = { w: r.width, h: r.height };
    p.dx = size.w / 2;
    p.dy = size.h / 2;
    content = p.item.special === 'folder'
      ? keyNode({ label: 'Klasör', icon: '📂', color: '#3c3f8f' })
      : keyNode(p.item.make());
  }
  p.ghost = h('div', { class: 'cell drag-ghost', style: `width:${size.w}px;height:${size.h}px;border-radius:${S.data.style.radius * 0.7}px` }, content);
  document.body.append(p.ghost);
}

window.addEventListener('pointermove', (e) => {
  const p = pointer;
  if (!p) return;
  if (!p.started) {
    if (Math.abs(e.clientX - p.x) < 6 && Math.abs(e.clientY - p.y) < 6) return;
    if (p.kind === 'cell' && !curPage().buttons[p.from]) return; // an empty square cannot be dragged
    startDrag(p);
  }
  p.ghost.style.transform = `translate(${e.clientX - p.dx}px, ${e.clientY - p.dy}px)`;
  const t = dropTargetAt(e.clientX, e.clientY);
  if (p.target && (!t || t.el !== p.target.el)) p.target.el.classList.remove('over', 'drop');
  if (t && t.cell !== undefined && (p.kind === 'lib' || t.cell !== p.from)) t.el.classList.add('over');
  if (t && t.page !== undefined && p.kind === 'cell' && t.page !== S.page) t.el.classList.add('drop');
  p.target = t;
});

function endDrag(p) {
  if (p.ghost) p.ghost.remove();
  if (p.el) p.el.classList.remove('dragging');
  if (p.target) p.target.el.classList.remove('over', 'drop');
  S.drag = null;
}

window.addEventListener('pointercancel', () => {
  const p = pointer;
  pointer = null;
  if (p && p.started) { endDrag(p); renderGrid(); }
});

window.addEventListener('pointerup', (e) => {
  const p = pointer;
  if (!p) return;
  pointer = null;
  if (!p.started) {
    if (p.kind === 'lib') { addFromLibrary(p.item); return; }
    const t = dropTargetAt(e.clientX, e.clientY);
    if (t && t.cell === p.from) clickCell(p.from);
    return;
  }
  endDrag(p);
  const t = dropTargetAt(e.clientX, e.clientY);
  if (p.kind === 'lib') {
    if (t && t.cell !== undefined) placeLibrary(p.item, t.cell);
    return;
  }
  if (t && t.cell !== undefined) moveButton(p.from, t.cell);
  else if (t && t.page !== undefined) moveToPage(p.from, t.page);
  else renderGrid();
});

// ---------- images: upload, drop, paste ----------

const toBase64 = (blob) => new Promise((resolve, reject) => {
  const fr = new FileReader();
  fr.onload = () => resolve(String(fr.result).split(',')[1]);
  fr.onerror = () => reject(new Error('Dosya okunamadı'));
  fr.readAsDataURL(blob);
});

/** Photos are made small (the iPad mini 2 has little memory); GIF and SVG stay as they are. */
async function shrink(file, max) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const ht = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = ht;
  canvas.getContext('2d').drawImage(bmp, 0, 0, w, ht);
  const jpeg = file.type === 'image/jpeg';
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, jpeg ? 'image/jpeg' : 'image/png', 0.9));
  return { data: await toBase64(blob), ext: jpeg ? '.jpg' : '.png' };
}

async function uploadImage(file) {
  if (!file || !/^image\//.test(file.type)) { toast('Sadece resim dosyası olur (png, jpg, gif, webp, svg)', true); return null; }
  let name = file.name || 'resim.png';
  let data;
  try {
    if (/gif|svg/.test(file.type)) {
      if (file.size > 3 * 1024 * 1024) throw new Error('GIF ve SVG en fazla 3 MB olabilir');
      data = await toBase64(file);
    } else {
      const r = await shrink(file, 384);
      data = r.data;
      name = name.replace(/\.[^.]+$/, '') + r.ext;
    }
  } catch (e) {
    toast(e.message || 'Resim okunamadı', true);
    return null;
  }
  const r = await api('POST', '/api/editor/icon', { name, data });
  if (!r.ok) { toast(r.error || 'Yüklenemedi', true); return null; }
  S.icons = null;
  return r.file;
}

const imageFile = (dt) => [...((dt && dt.files) || [])].find((f) => /^image\//.test(f.type)) || null;
const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');

function iconUses(file) {
  let n = 0;
  for (const p of S.data.pages) for (const b of p.buttons) {
    if (!b) continue;
    if (b.icon === file) n++;
    if (b.toggle && b.toggle.icon === file) n++;
  }
  return n;
}

async function deleteImage(file) {
  const n = iconUses(file);
  if (n && !confirm(`Bu resim ${n} butonda kullanılıyor. Yine de silinsin mi? (O butonlar simgesiz kalır)`)) return false;
  const r = await api('POST', '/api/editor/icon/delete', { name: file });
  if (!r.ok) { toast(r.error || 'Silinemedi', true); return false; }
  S.icons = null;
  if (n) {
    edit(() => {
      for (const p of S.data.pages) for (const b of p.buttons) {
        if (!b) continue;
        if (b.icon === file) delete b.icon;
        if (b.toggle && b.toggle.icon === file) delete b.toggle.icon;
      }
    }, { after: renderGrid });
  }
  return true;
}

function canAppIcon(a) {
  if (!a || a.type !== 'open' || !a.target) return false;
  if (/^shell:AppsFolder\\/i.test(a.args || '')) return true;
  return !/^[a-z][a-z0-9+.-]*:(?!\\)/i.test(a.target); // not a web address or a "ms-settings:" style link
}

async function fetchAppIcon(b, quiet = false) {
  const r = await api('POST', '/api/editor/app-icon', { action: b.action, name: b.action.app || b.label });
  if (!r.ok) { if (!quiet) toast(r.error || 'Simge alınamadı', true); return null; }
  S.icons = null;
  return r.file;
}

// a picture dropped from Explorer onto a square becomes that button's icon
const gridEl = $('#grid');
gridEl.addEventListener('dragover', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  const cell = e.target.closest('.cell');
  for (const c of gridEl.querySelectorAll('.file-over')) if (c !== cell) c.classList.remove('file-over');
  if (cell) cell.classList.add('file-over');
});
gridEl.addEventListener('dragleave', (e) => {
  if (!gridEl.contains(e.relatedTarget)) for (const c of gridEl.querySelectorAll('.file-over')) c.classList.remove('file-over');
});
gridEl.addEventListener('drop', async (e) => {
  e.preventDefault();
  for (const c of gridEl.querySelectorAll('.file-over')) c.classList.remove('file-over');
  const cell = e.target.closest('.cell');
  const file = imageFile(e.dataTransfer);
  if (!cell || !file) return;
  const index = Number(cell.getAttribute('data-i'));
  const page = curPage();
  const name = await uploadImage(file);
  if (!name) return;
  edit(() => {
    const b = page.buttons[index];
    if (b) b.icon = name;
    else setAt(page.buttons, index, { label: file.name.replace(/\.[^.]+$/, '').slice(0, 30), icon: name, action: DEFAULT_ACTION.open() });
    S.sel = index;
    S.tab = 'look';
  });
  toast('Resim butona eklendi ✓');
});
// a file dropped anywhere else must not open in the window
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

// ---------- pages ----------

function selectPage(i) {
  if (i === S.page) return;
  S.page = i;
  S.sel = null;
  renderAll();
}

function movePage(i, d) {
  const j = i + d;
  edit(() => {
    const pages = S.data.pages;
    [pages[i], pages[j]] = [pages[j], pages[i]];
    if (S.page === i) S.page = j;
    else if (S.page === j) S.page = i;
  });
}

function deletePage(i) {
  const p = S.data.pages[i];
  const count = p.buttons.filter(Boolean).length;
  if (!confirm(`"${p.name}" ${p.hidden ? 'klasörü' : 'sayfası'}${count ? ` ve içindeki ${count} buton` : ''} silinsin mi? (Ctrl+Z ile geri alabilirsin)`)) return;
  edit(() => {
    S.data.pages.splice(i, 1);
    S.page = Math.min(S.page, S.data.pages.length - 1);
    S.sel = null;
  });
}

function uniquePageName(base) {
  const names = new Set(S.data.pages.map((p) => p.name));
  if (!names.has(base)) return base;
  for (let n = 2; ; n++) if (!names.has(`${base} ${n}`)) return `${base} ${n}`;
}

function addPage() {
  edit(() => {
    S.data.pages.push({ name: uniquePageName('Yeni Sayfa'), buttons: [] });
    S.page = S.data.pages.length - 1;
    S.sel = null;
  });
  $('#page-name').focus();
  $('#page-name').select();
}

function duplicatePage(i) {
  edit(() => {
    const p = copy(S.data.pages[i]);
    p.name = uniquePageName(p.name + ' (kopya)');
    S.data.pages.splice(i + 1, 0, p);
    S.page = i + 1;
    S.sel = null;
  });
}

function firstEmpty(page) {
  const { cols, rows } = gridSize(page);
  for (let i = 0; i < cols * rows; i++) if (!page.buttons[i]) return i;
  return page.buttons.length;
}

/** A folder is a page hidden from the tabs, opened by a button; the panel shows ‹ Geri on it. */
function createFolder(index, open) {
  const parent = S.page;
  const name = uniquePageName('Klasör');
  const { cols, rows } = gridSize(S.data.pages[parent]);
  const where = index >= cols * rows ? ' (sayfa dolu olduğu için yeni bir satırda; istersen sürükleyip yerini değiştir)' : '';
  edit(() => {
    S.data.pages.push({ name, hidden: true, buttons: [] });
    setAt(S.data.pages[parent].buttons, index, { label: name, icon: '📂', color: '#3c3f8f', action: { type: 'page', page: name } });
    if (open) { S.page = S.data.pages.length - 1; S.sel = null; } else { S.sel = index; S.tab = 'action'; }
  });
  toast(open ? `"${name}" klasörü açıldı: şimdi içine buton ekle. Açan buton "${S.data.pages[parent].name}" sayfasında${where}.` : `"${name}" klasörü oluşturuldu: içine buton eklemek için soldan aç`);
}

// a page button pointing at a page by name follows that page when it is renamed
function renamePageReferences(oldName, newName) {
  if (!oldName || oldName === newName) return;
  for (const p of S.data.pages) {
    for (const b of p.buttons) {
      if (b && b.action && b.action.type === 'page' && b.action.page === oldName) b.action.page = newName;
    }
  }
}

// ---------- buttons ----------

function newButton() {
  return { label: 'Yeni buton', icon: '⭐', action: DEFAULT_ACTION.open() };
}

function clickCell(i) {
  const page = curPage();
  if (!page.buttons[i]) {
    edit(() => { setAt(page.buttons, i, newButton()); S.sel = i; S.tab = 'action'; });
    return;
  }
  S.sel = i;
  renderGrid();
  renderInspector();
}

function deselect() {
  S.sel = null;
  renderGrid();
  renderInspector();
}

function addFromLibrary(item) {
  placeLibrary(item, firstEmpty(curPage()));
}

function placeLibrary(item, index) {
  if (item.special === 'folder') { createFolder(index, false); return; }
  const page = curPage();
  const replaced = !!page.buttons[index];
  edit(() => { setAt(page.buttons, index, item.make()); S.sel = index; S.tab = 'action'; });
  if (replaced) toast('Buton değiştirildi (geri almak için Ctrl+Z)');
  if (item.then) requestAnimationFrame(() => runThen(item.then));
}

function runThen(then) {
  const focus = (sel) => { const el = $(sel); if (el) { el.focus(); if (el.setSelectionRange) el.setSelectionRange(el.value.length, el.value.length); } };
  if (then === 'pickApp') { const b = $('#pick-app'); if (b) b.click(); } else if (then === 'record') { const b = $('#rec-keys'); if (b) b.click(); } else if (then === 'target') focus('#f-target');
  else if (then === 'text') focus('#f-text');
  else if (then === 'cmd') focus('#f-cmd');
  else if (then === 'scene') focus('#f-scene');
}

function moveButton(from, to) {
  if (from === null || from === to) return;
  edit(() => {
    const list = curPage().buttons;
    const a = list[from] || null;
    const b = list[to] || null;
    setAt(list, to, a);
    setAt(list, from, b);
    S.sel = to;
  });
}

function moveToPage(from, pageIndex) {
  if (from === null || pageIndex === S.page) return;
  const b = curPage().buttons[from];
  if (!b) return;
  const target = S.data.pages[pageIndex];
  edit(() => {
    curPage().buttons[from] = null;
    let slot = target.buttons.findIndex((x) => !x);
    if (slot < 0) slot = target.buttons.length;
    setAt(target.buttons, slot, b);
    S.sel = null;
  });
  toast(`"${b.label || 'Buton'}" → ${target.name} sayfasına taşındı`);
}

function nextEmptyAfter(start) {
  const list = curPage().buttons;
  const { cols, rows } = gridSize(curPage());
  for (let i = start + 1; i < Math.max(cols * rows, list.length + 1); i++) if (!list[i]) return i;
  const any = list.findIndex((x) => !x);
  return any < 0 ? list.length : any;
}

function duplicateSel() {
  const b = selButton();
  if (!b) return;
  const slot = nextEmptyAfter(S.sel);
  edit(() => { setAt(curPage().buttons, slot, copy(b)); S.sel = slot; });
}

function pasteButton() {
  if (!S.clip) return;
  const slot = S.sel === null ? firstEmpty(curPage()) : nextEmptyAfter(S.sel);
  edit(() => { setAt(curPage().buttons, slot, copy(S.clip)); S.sel = slot; });
  toast('Buton yapıştırıldı');
}

function removeSel() {
  if (!selButton()) return;
  edit(() => { curPage().buttons[S.sel] = null; S.sel = null; });
}

// ---------- right panel ----------

function renderInspector() {
  const box = $('#inspector');
  const b = selButton();
  if (!b) {
    S.els.errorBox = null;
    S.els.mini = null;
    renderLibrary(box);
    return;
  }
  if (!b.action || typeof b.action !== 'object') b.action = DEFAULT_ACTION.open();

  const mini = h('div', { class: 'mini-key' });
  S.els.mini = mini;
  const head = h('div', { class: 'insp-head' }, mini,
    h('div', { class: 'insp-title' }, h('b', { text: b.label || b.icon || 'Buton' }), h('span', { text: `${curPage().name} · ${S.sel + 1}. kare` })),
    h('button', { class: 'ghost icon', text: '✕', title: 'Kapat (Esc)', onclick: deselect }));
  const tabs = h('div', { class: 'itabs' }, [['action', '⚡ Eylem'], ['look', '🎨 Görünüş'], ['toggle', '⇄ İki durum' + (b.toggle ? ' ●' : '')]].map(([id, text]) =>
    h('button', { class: 'itab' + (S.tab === id ? ' on' : ''), text, onclick: () => { S.tab = id; renderInspector(); renderGrid(); } })));
  const body = h('div', { class: 'insp-body' });
  S.els.errorBox = h('div', { class: 'errbox', hidden: true });
  const actions = h('div', { class: 'insp-actions' },
    testButton(b),
    h('button', { text: '⧉ Çoğalt', title: 'Bu butonun bir kopyasını yap (Ctrl+D)', onclick: duplicateSel }),
    h('button', { class: 'danger', text: '🗑 Sil', title: 'Butonu sil (Delete)', onclick: removeSel }));

  if (S.tab === 'look') lookTab(body, b);
  else if (S.tab === 'toggle') toggleTab(body, b);
  else actionTab(body, b);

  box.replaceChildren(head, tabs, body, S.els.errorBox, actions);
  refreshMini();
  renderErrorBox();
}

function renderLibrary(box) {
  const list = h('div');
  const draw = () => {
    const q = S.libQuery.trim().toLocaleLowerCase('tr');
    const parts = [];
    for (const [cat, items] of LIBRARY) {
      const shown = items.filter((it) => !q || `${it.name} ${it.desc || ''} ${cat}`.toLocaleLowerCase('tr').includes(q));
      if (!shown.length) continue;
      parts.push(h('div', { class: 'lib-cat', text: cat }), ...shown.map(libItem));
    }
    if (!parts.length) parts.push(hint('Bulunamadı.'));
    list.replaceChildren(...parts);
  };
  const search = h('input', { class: 'search', placeholder: '🔍 Eylem ara…', value: S.libQuery, oninput: (e) => { S.libQuery = e.target.value; draw(); } });
  box.replaceChildren(h('div', { class: 'lib' },
    h('h2', { text: 'Eylemler' }),
    hint('Bir eylemi ortadaki bir kareye sürükle ya da tıkla (ilk boş kareye eklenir). Bir butona tıklarsan ayarları burada açılır.'),
    search, list));
  draw();
}

function libItem(item) {
  const preview = item.make ? item.make() : { color: '#3c3f8f' };
  const ico = h('div', { class: 'lib-ico', text: item.icon });
  if (preview.color) ico.style.background = preview.color;
  const el = h('div', { class: 'lib-item', title: 'Sürükle ya da tıkla' }, ico,
    h('div', null, h('div', { class: 'lib-name', text: item.name }), item.desc ? h('div', { class: 'lib-desc', text: item.desc }) : null));
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    pointer = { kind: 'lib', item, x: e.clientX, y: e.clientY, el: null, started: false, ghost: null, target: null };
  });
  return el;
}

function actionTab(body, b) {
  const wrap = h('div', { class: 'action' });
  body.append(wrap);
  renderAction(wrap, b.action, { button: b, root: true });
  body.append(
    h('h2', { text: 'Güvenlik' }),
    check('Yanlışlıkla basılmasın: çalışması için basılı tutulsun', b.confirm, (v) => edit(() => { b.confirm = v; }, { after: renderGrid })));
}

function lookTab(body, b) {
  const rerender = () => { renderGrid(); renderInspector(); };
  const isImage = IMAGE.test(b.icon || '');
  body.append(
    field('Yazı', h('input', {
      id: 'f-label', value: b.label || '', placeholder: 'Boş bırakırsan sadece simge görünür', maxLength: 40, style: 'width: 100%',
      oninput: (e) => setter(b, 'label')(e.target.value),
    })),
    field('Yazının yeri ve boyutu', row(
      seg([['bottom', 'Altta'], ['top', 'Üstte']], b.labelPos || 'bottom', (v) => edit(() => { b.labelPos = v; }, { after: rerender })),
      seg([['s', 'Küçük'], ['m', 'Orta'], ['l', 'Büyük']], b.textSize || 'm', (v) => edit(() => { b.textSize = v; }, { after: rerender })))),
    colorField(b, 'textColor', 'Yazı rengi', TEXT_COLORS, 'Otomatik'),
    iconField(b, { button: b }),
    field('Simge boyutu', seg([['s', 'Küçük'], ['m', 'Orta'], ['l', 'Büyük']], b.iconSize || 'm', (v) => edit(() => { b.iconSize = v; }, { after: rerender }))),
    check('Resim butonun tamamını kaplasın (yazı üstüne biner)', b.fill && isImage, (v) => edit(() => { b.fill = v; }, { after: renderGrid }), !isImage),
    colorField(b, 'color', 'Arka plan rengi', COLORS, 'Varsayılan'));
}

function toggleTab(body, b) {
  if (!b.toggle) {
    body.append(
      h('div', { class: 'callout' },
        h('p', { text: 'İki durumlu buton her basışta görünüşünü değiştirir. Örneğin yeşil 🎙️ "Mikrofon açık" ⇄ kırmızı 🔇 "Mikrofon kapalı".' }),
        h('p', { class: 'hint', text: 'İki durumda da aynı eylem çalışabilir (çoğu aç/kapa kısayolu böyledir) ya da 2. durum için ayrı bir eylem seçebilirsin.' })),
      h('button', { class: 'primary', text: '⇄ İki durumlu yap', onclick: () => edit(() => { b.toggle = { color: '#9b2c2c' }; }, { after: () => { renderInspector(); renderGrid(); } }) }));
    if (b.action && b.action.type === 'page') body.append(hint('Sayfa açan butonlar iki durumlu olamaz.'));
    return;
  }
  const t = b.toggle;
  body.append(
    check('İki durumlu buton', true, () => edit(() => { delete b.toggle; }, { after: () => { renderInspector(); renderGrid(); } })),
    hint('Önizlemede şu an 2. durum görünüyor. Boş bıraktığın alanlar 1. durumdaki gibi kalır.'),
    h('h2', { text: '2. durumun görünüşü' }),
    field('Yazı', h('input', { value: t.label || '', placeholder: b.label || '', maxLength: 40, style: 'width: 100%', oninput: (e) => setter(t, 'label')(e.target.value) })),
    iconField(t, { empty: 'aynı' }),
    colorField(t, 'color', 'Arka plan rengi', COLORS, 'Aynı'),
    colorField(t, 'textColor', 'Yazı rengi', TEXT_COLORS, 'Aynı'),
    h('h2', { text: '2. durumda basınca ne yapsın?' }),
    check('2. durumda başka bir eylem çalışsın', !!t.action, (v) => edit(() => {
      if (v) t.action = b.action && b.action.type !== 'page' ? copy(b.action) : DEFAULT_ACTION.keys();
      else delete t.action;
    }, { after: () => { renderInspector(); renderGrid(); } })));
  if (t.action) {
    const wrap = h('div', { class: 'action' });
    body.append(wrap);
    renderAction(wrap, t.action, { toggle: true });
  } else {
    body.append(hint('Her basışta "Eylem" sekmesindeki eylem çalışır; sadece görünüş değişir.'));
  }
}

function iconField(obj, { button = null, empty = '⭐' } = {}) {
  const inp = h('input', {
    class: 'icon-input', value: IMAGE.test(obj.icon || '') ? '' : obj.icon || '', placeholder: IMAGE.test(obj.icon || '') ? '🖼️' : empty,
    title: 'Emoji yaz ya da aşağıdan seç (Windows + . emoji panelini açar)',
    oninput: (e) => setIcon(e.target.value.trim(), true),
  });
  function setIcon(value, typing = false) {
    if (!typing) inp.value = IMAGE.test(value) ? '' : value;
    inp.placeholder = IMAGE.test(value) ? '🖼️' : empty;
    edit(() => { if (value) obj.icon = value; else delete obj.icon; }, {
      coalesce: typing,
      after: () => { renderGrid(); drawImages(); if (!typing && S.tab === 'look') renderInspector(); },
    });
  }

  const emojiGrid = h('div', { class: 'emoji-grid' }, EMOJI.map(([cat, list]) => [
    h('div', { class: 'cat', text: cat }),
    list.split(' ').map((em) => h('button', { text: em, title: em, onclick: () => setIcon(em) })),
  ]));

  const images = h('div', { class: 'img-row' });
  async function drawImages() {
    if (!S.icons) S.icons = (await api('GET', '/api/editor/icons')).icons || [];
    images.replaceChildren(...S.icons.map((f) => h('div', { class: 'img-tile' + (obj.icon === f ? ' on' : '') },
      h('button', { title: f, onclick: () => setIcon(f) }, h('img', { src: iconUrl(f), alt: f, draggable: false })),
      h('button', { class: 'img-del', text: '✕', title: 'Resmi sil', onclick: async (e) => { e.stopPropagation(); if (await deleteImage(f)) drawImages(); } }))));
    if (!S.icons.length) images.append(hint('Yüklediğin resimler burada durur.'));
  }
  drawImages();

  const fileInput = h('input', {
    type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml', hidden: true,
    onchange: async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      const name = await uploadImage(file);
      if (name) setIcon(name);
    },
  });
  const upload = h('label', { class: 'upload', title: 'png, jpg, gif, webp ya da svg' }, '🖼️ Resim yükle', fileInput);
  const appBtn = button && canAppIcon(button.action) ? h('button', {
    text: '🎯 Uygulamanın kendi simgesi', title: 'Açılan programın simgesini kullan',
    onclick: async () => { const f = await fetchAppIcon(button); if (f) setIcon(f); },
  }) : null;

  const zone = h('div', { class: 'drop-zone' },
    row(inp, upload, h('button', { class: 'ghost', text: 'Kaldır', onclick: () => setIcon('') })),
    appBtn ? h('div', { style: 'margin-top:8px' }, appBtn) : null,
    emojiGrid, images,
    hint('Resim dosyasını buraya ya da ortadaki butonun üstüne sürükleyip bırakabilir, kopyalayıp Ctrl+V ile de yapıştırabilirsin.'));
  zone.addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); zone.classList.add('over'); } });
  zone.addEventListener('dragleave', (e) => { if (!zone.contains(e.relatedTarget)) zone.classList.remove('over'); });
  zone.addEventListener('drop', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    zone.classList.remove('over');
    const name = await uploadImage(imageFile(e.dataTransfer));
    if (name) setIcon(name);
  });
  return field('Simge ya da resim', zone);
}

function colorField(obj, key, label, list, noneLabel) {
  const wrap = h('div', { class: 'swatches' });
  const mark = () => {
    const now = (obj[key] || '').toLowerCase();
    for (const s of wrap.querySelectorAll('.swatch')) s.classList.toggle('on', s.getAttribute('data-c').toLowerCase() === now);
  };
  const after = () => { renderGrid(); mark(); };
  wrap.append(
    ...list.map((c) => h('button', {
      class: 'swatch' + (c ? '' : ' none'), style: c ? `background:${c}` : '', title: c || noneLabel, text: c ? '' : noneLabel, 'data-c': c,
      onclick: () => edit(() => { if (c) obj[key] = c; else delete obj[key]; }, { after }),
    })),
    h('input', {
      type: 'color', title: 'Başka bir renk seç', value: /^#[0-9a-f]{6}$/i.test(obj[key] || '') ? obj[key] : '#232733',
      oninput: (e) => edit(() => { obj[key] = e.target.value; }, { coalesce: true, after }),
    }));
  mark();
  return field(label, wrap);
}

function resetAction(a, type) {
  for (const k of Object.keys(a)) delete a[k];
  Object.assign(a, DEFAULT_ACTION[type]());
}

/** Draws the fields of one action (a button's, a second state's, or one macro step's) into wrap. */
function renderAction(wrap, a, opts = {}) {
  const rerender = () => { renderAction(wrap, a, opts); renderGrid(); };
  const types = opts.step ? STEP_TYPES : opts.toggle ? TOGGLE_TYPES : ACTION_TYPES;
  const typeSelect = select(types, a.type, (v) => edit(() => resetAction(a, v), { after: rerender }));
  const body = h('div', { class: 'fields' });
  wrap.replaceChildren(opts.step ? typeSelect : field('Basınca ne yapsın?', typeSelect), body);
  if (opts.step) typeSelect.style.cssText = 'width: 100%; margin-bottom: 8px';
  const builders = { open: openFields, keys: keysFields, media: mediaFields, text: textFields, cmd: cmdFields, macro: macroFields, page: pageFields, obs: obsFields, wait: waitFields };
  const build = builders[a.type];
  if (build) build(body, a, Object.assign({}, opts, { rerender }));
  else body.append(hint(`Tanınmayan bir eylem türü: "${a.type}". Türü yukarıdan değiştirebilirsin.`));
}

const rootId = (opts, id) => (opts.root ? id : undefined); // ids only for the button's own action, for focusing

function openFields(body, a, opts) {
  const b = opts.button;
  const pick = () => pickApp((app) => {
    edit(() => {
      resetAction(a, 'open');
      a.target = 'explorer.exe';
      a.args = 'shell:AppsFolder\\' + app.id;
      a.app = app.name;
      if (b && (!b.label || b.label === 'Yeni buton' || b.label === 'Uygulama')) b.label = app.name;
    }, { after: () => { if (b) renderInspector(); else opts.rerender(); renderGrid(); } });
    // a new button gets the app's own icon instead of the placeholder
    if (b && PLACEHOLDER_ICONS.includes(b.icon || '')) {
      fetchAppIcon(b, true).then((file) => {
        if (file && PLACEHOLDER_ICONS.includes(b.icon || '')) edit(() => { b.icon = file; }, { after: () => { renderGrid(); renderInspector(); } });
      });
    }
  });

  if (a.app) {
    body.append(field('Uygulama',
      row(h('span', { class: 'app-chip', text: '📦 ' + a.app, title: a.args || '' }),
        h('button', { id: rootId(opts, 'pick-app'), text: 'Değiştir', onclick: pick }),
        h('button', { class: 'ghost', text: 'Elle yaz', onclick: () => edit(() => resetAction(a, 'open'), { after: opts.rerender }) }))),
    hint('Başlat menüsündeki uygulamayı, Başlat menüsünün açtığı şekilde açar.'));
    return;
  }
  body.append(
    field('Ne açılsın?',
      row(h('input', { id: rootId(opts, 'f-target'), class: 'mono', value: a.target || '', placeholder: 'https://…  ya da  C:\\…\\program.exe', oninput: (e) => setter(a, 'target')(e.target.value.trim()) }),
        h('button', { id: rootId(opts, 'pick-app'), text: '📦 Uygulama seç', onclick: pick })),
      hint('Başlat menüsünden bir uygulama seç, ya da bir web adresi, program / dosya / klasör yolu veya steam:// gibi bir adres yaz. %LOCALAPPDATA% gibi değişkenler çalışır.')),
    field('Parametreler (isteğe bağlı)',
      h('input', { class: 'mono', value: a.args || '', placeholder: 'Örn. --processStart Discord.exe', style: 'width: 100%', oninput: (e) => setter(a, 'args')(e.target.value) })),
    check('Pencere gizli açılsın', a.hidden, (v) => setter(a, 'hidden')(v || undefined)));
}

function unknownKeys(text) {
  return String(text || '').split('+').map((k) => k.trim().toLowerCase()).filter((k) => k && !S.keys.includes(k));
}

function toggleModifier(text, mod) {
  let parts = String(text || '').split('+').map((k) => k.trim().toLowerCase()).filter(Boolean);
  if (parts.includes(mod)) parts = parts.filter((k) => k !== mod);
  else parts.push(mod);
  const mods = MODIFIERS.filter((m) => parts.includes(m));
  return mods.concat(parts.filter((k) => !MODIFIERS.includes(k))).join('+');
}

function keysFields(body, a, opts) {
  const status = hint('');
  const validate = () => {
    const bad = unknownKeys(inp.value);
    status.className = 'hint' + (bad.length ? ' bad' : '');
    status.textContent = bad.length
      ? 'Bilinmeyen tuş: ' + bad.join(', ') + '. Tuş adları için README\'ye bak.'
      : 'Tuşları + ile birleştir (ctrl+shift+m) ya da "Kaydet"e basıp kombinasyonu klavyede yap. Win tuşlu kısayollar kaydedilemez; "win" çipini kullan.';
  };
  const inp = h('input', {
    class: 'mono', value: a.keys || '', placeholder: 'ctrl+shift+m',
    oninput: (e) => { setter(a, 'keys')(e.target.value.replace(/\s+/g, '').toLowerCase()); validate(); },
  });
  const recordBtn = h('button', { id: rootId(opts, 'rec-keys'), text: '⏺ Kaydet', onclick: () => recordKeys(inp, recordBtn) });
  const chips = h('div', { class: 'chips' }, MODIFIERS.map((m) => h('button', {
    class: 'chip', text: m,
    onclick: () => { inp.value = toggleModifier(inp.value, m); inp.dispatchEvent(new Event('input')); },
  })));
  body.append(
    field('Tuşlar', row(inp, recordBtn), chips, status),
    h('details', { class: 'more' }, h('summary', { text: 'Gelişmiş' }),
      field('Kaç kez basılsın', number(a.repeat || 1, 1, 50, (v) => setter(a, 'repeat')(v === 1 ? undefined : v))),
      field('Tuşlar ne kadar basılı tutulsun (ms)', number(a.hold === undefined ? 40 : a.hold, 0, 2000, (v) => setter(a, 'hold')(v === 40 ? undefined : v)),
        hint('Bazı oyunlar çok kısa basışları kaçırır; o zaman 80–100 dene.'))));
  validate();
}

let recording = null;
function recordKeys(inp, button) {
  if (recording) { recording.stop(); return; }
  const original = button.textContent;
  button.textContent = 'Tuşlara bas… (Esc: vazgeç)';
  button.classList.add('recording');
  const onKey = (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    if (/^(Control|Shift|Alt|Meta)(Left|Right)$/.test(e.code)) return; // wait for the main key
    if (e.code === 'Escape' && !e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey) { stop(); return; }
    let name = CODE_NAMES[e.code];
    if (!name && /^Key[A-Z]$/.test(e.code)) name = e.code.slice(3).toLowerCase();
    if (!name && /^Digit\d$/.test(e.code)) name = e.code.slice(5);
    if (!name && /^Numpad\d$/.test(e.code)) name = 'num' + e.code.slice(6);
    if (!name && /^F\d{1,2}$/.test(e.code)) name = e.code.toLowerCase();
    if (!name) { toast('Bu tuş tanınmadı (' + e.code + '); elle yazabilirsin', true); return; }
    const parts = [];
    if (e.ctrlKey) parts.push('ctrl');
    if (e.shiftKey) parts.push('shift');
    if (e.altKey) parts.push('alt');
    if (e.metaKey) parts.push('win');
    parts.push(name);
    inp.value = parts.join('+');
    inp.dispatchEvent(new Event('input'));
    stop();
  };
  const stop = () => {
    window.removeEventListener('keydown', onKey, true);
    button.textContent = original;
    button.classList.remove('recording');
    recording = null;
  };
  window.addEventListener('keydown', onKey, true);
  recording = { stop };
}

function mediaFields(body, a) {
  const options = (S.media.length ? S.media : Object.keys(MEDIA_LABELS)).map((k) => [k, MEDIA_LABELS[k] || k]);
  body.append(
    field('Tuş', select(options, a.key || 'playpause', (v) => edit(() => { a.key = v; }, { after: renderGrid }))),
    field('Kaç kez basılsın', number(a.repeat || 1, 1, 50, (v) => setter(a, 'repeat')(v === 1 ? undefined : v)),
      hint('Ses tuşları her basışta sesi %2 değiştirir: 5 kez = %10.')));
}

function textFields(body, a, opts) {
  body.append(
    field('Yazılacak metin', h('textarea', { id: rootId(opts, 'f-text'), value: a.text || '', rows: 3, placeholder: 'gg wp', oninput: (e) => setter(a, 'text')(e.target.value) }),
      hint('Türkçe karakter ve emoji olur. O an önde olan pencereye yazar.')),
    check('Sonunda Enter\'a bas (sohbete göndermek için)', a.enter, (v) => setter(a, 'enter')(v || undefined)));
}

function cmdFields(body, a, opts) {
  body.append(
    field('Komut', h('input', { id: rootId(opts, 'f-cmd'), class: 'mono', value: a.command || '', placeholder: 'shutdown /a', style: 'width: 100%', oninput: (e) => setter(a, 'command')(e.target.value) }),
      hint('Komut istemi (cmd) komutu. Örnekler: "shutdown /s /t 60", "start https://twitch.tv", "taskkill /im chrome.exe".')),
    check('Komut penceresi görünmesin', a.hidden !== false, (v) => setter(a, 'hidden')(v ? undefined : false)));
}

function pageFields(body, a) {
  const options = [['next', '➡️ Sonraki sayfa'], ['prev', '⬅️ Önceki sayfa']]
    .concat(S.data.pages.map((p) => [p.name, (p.hidden ? '📂 ' : '📄 ') + p.name]));
  let value = a.page;
  if (typeof value === 'number') value = S.data.pages[value - 1] ? S.data.pages[value - 1].name : 'next';
  if (!options.some(([v]) => v === value)) options.push([String(value), `❓ ${value} (böyle bir sayfa yok)`]);
  const target = S.data.pages.findIndex((p) => p.name === value);
  body.append(
    field('Hangi sayfaya?', select(options, String(value), (v) => edit(() => { a.page = v; }, { after: renderGrid }))),
    target >= 0 ? h('button', { class: 'ghost', text: `${S.data.pages[target].hidden ? '📂 Klasörü' : '📄 Sayfayı'} aç ve düzenle →`, onclick: () => selectPage(target) }) : null,
    hint('Bu buton sadece iPad\'deki panelde sayfa değiştirir; bilgisayarda bir şey yapmaz.'));
}

function obsMode(a) {
  if (a.scene !== undefined) return 'scene';
  if (OBS_SIMPLE.includes(a.request)) return a.request;
  if (a.request === 'ToggleInputMute') return 'ToggleInputMute';
  return a.request ? 'custom' : 'scene';
}

function obsFields(body, a, opts) {
  const mode = obsMode(a);
  const setMode = (m) => edit(() => {
    resetAction(a, 'obs');
    delete a.scene;
    if (m === 'scene') a.scene = '';
    else if (m === 'ToggleInputMute') { a.request = 'ToggleInputMute'; a.data = { inputName: 'Mic/Aux' }; }
    else if (m === 'custom') a.request = '';
    else a.request = m;
  }, { after: opts.rerender });
  body.append(field('OBS\'te ne yapılsın?', select(OBS_MODES, mode, setMode)));
  if (mode === 'scene') {
    body.append(field('Sahne adı', h('input', { id: rootId(opts, 'f-scene'), value: a.scene || '', placeholder: 'Oyun', style: 'width: 100%', oninput: (e) => edit(() => { a.scene = e.target.value; }, { coalesce: true, after: renderGrid }) }),
      hint('OBS\'teki sahnenin adını aynen yaz.')));
  } else if (mode === 'ToggleInputMute') {
    body.append(field('Ses kaynağının adı', h('input', {
      value: (a.data && a.data.inputName) || '', placeholder: 'Mic/Aux', style: 'width: 100%',
      oninput: (e) => edit(() => { a.data = { inputName: e.target.value }; }, { coalesce: true, after: renderGrid }),
    }), hint('OBS\'in Ses Mikseri\'nde görünen ad.')));
  } else if (mode === 'custom') {
    const status = hint('');
    body.append(
      field('İstek', h('input', { class: 'mono', value: a.request || '', placeholder: 'SetInputVolume', style: 'width: 100%', oninput: (e) => setter(a, 'request')(e.target.value.trim()) })),
      field('Veri (JSON, isteğe bağlı)', h('textarea', {
        class: 'mono', rows: 3, value: a.data ? JSON.stringify(a.data) : '', placeholder: '{"inputName": "Mic/Aux", "inputVolumeDb": -10}',
        oninput: (e) => {
          const text = e.target.value.trim();
          if (!text) { setter(a, 'data')(undefined); status.textContent = ''; return; }
          try {
            const v = JSON.parse(text);
            setter(a, 'data')(v);
            status.className = 'hint';
            status.textContent = '';
          } catch (err) {
            status.className = 'hint bad';
            status.textContent = 'JSON hatalı: ' + err.message;
          }
        },
      }), status),
      hint('obs-websocket 5 isteklerinin listesi: github.com/obsproject/obs-websocket → docs → protocol.md'));
  }
  body.append(hint('OBS bağlantısı (adres ve şifre) için sağ üstteki ⚙️ Ayarlar → OBS Studio.'));
}

function waitFields(body, a) {
  body.append(field('Kaç milisaniye beklensin', number(a.ms === undefined ? 500 : a.ms, 0, 10000, (v) => setter(a, 'ms')(v)),
    hint('1000 ms = 1 saniye. Bir uygulama açıldıktan sonra yazı yazmadan önce 1000–1500 ms bekle.')));
}

function macroFields(body, a, opts) {
  if (!Array.isArray(a.steps)) a.steps = [];
  const steps = a.steps;
  const list = h('ol', { class: 'steps' });
  steps.forEach((step, i) => {
    const stepWrap = h('div');
    list.append(h('li', { class: 'step' },
      h('div', { class: 'step-head' },
        h('span', { class: 'step-no', text: String(i + 1) }),
        h('span', { class: 'grow' }),
        h('button', { text: '↑', title: 'Yukarı', disabled: i === 0, onclick: () => edit(() => { [steps[i - 1], steps[i]] = [steps[i], steps[i - 1]]; }, { after: opts.rerender }) }),
        h('button', { text: '↓', title: 'Aşağı', disabled: i === steps.length - 1, onclick: () => edit(() => { [steps[i + 1], steps[i]] = [steps[i], steps[i + 1]]; }, { after: opts.rerender }) }),
        h('button', { text: '✕', title: 'Adımı sil', onclick: () => edit(() => { steps.splice(i, 1); }, { after: opts.rerender }) })),
      stepWrap));
    renderAction(stepWrap, step, { step: true });
  });
  body.append(list,
    row(h('button', { class: 'ghost', text: '+ Adım ekle', onclick: () => edit(() => { steps.push(DEFAULT_ACTION.keys()); }, { after: opts.rerender }) }),
      h('button', { class: 'ghost', text: '+ Bekleme ekle', onclick: () => edit(() => { steps.push(DEFAULT_ACTION.wait()); }, { after: opts.rerender }) })),
    hint('Adımlar yukarıdan aşağı sırayla çalışır.'));
}

// keys and text go to whichever window is in front, so testing them waits a moment for you to switch windows
function needsFocus(a) {
  if (!a) return false;
  if (a.type === 'keys' || a.type === 'text') return true;
  return a.type === 'macro' && Array.isArray(a.steps) && a.steps.some(needsFocus);
}

function testButton(b) {
  const el = h('button', {
    class: 'test ok', text: '▶ Dene',
    title: 'Bu butonu şimdi bilgisayarda çalıştır',
    onclick: async () => {
      const a = S.tab === 'toggle' && b.toggle && b.toggle.action ? b.toggle.action : b.action;
      el.disabled = true;
      if (needsFocus(a)) {
        for (let s = 3; s > 0; s--) {
          el.textContent = `${s} sn içinde hedef pencereye geç…`;
          await new Promise((r) => setTimeout(r, 1000));
        }
      }
      el.textContent = 'Çalışıyor…';
      const r = await api('POST', '/api/editor/test', { action: clean({ pages: [{ buttons: [{ action: a }] }] }).pages[0].buttons[0].action });
      el.disabled = false;
      el.textContent = '▶ Dene';
      if (r.ok) toast(r.note || 'Çalıştı ✓');
      else toast(r.error || 'Çalışmadı', true);
    },
  });
  return el;
}

// ---------- modals ----------

function openModal(title, { wide = false } = {}) {
  const modal = $('#modal');
  const box = $('.modal-box', modal);
  box.className = 'modal-box' + (wide ? ' wide' : '');
  const body = h('div', { class: 'modal-body' });
  const close = () => { modal.hidden = true; S.modalClose = null; };
  box.replaceChildren(h('div', { class: 'modal-head' }, h('h2', { text: title }), h('button', { class: 'ghost icon', text: '✕', title: 'Kapat (Esc)', onclick: close })), body);
  modal.hidden = false;
  modal.onclick = (e) => { if (e.target === modal) close(); };
  S.modalClose = close;
  return { body, close };
}

async function pickApp(onPick) {
  const { body, close } = openModal('📦 Uygulama seç');
  const search = h('input', { class: 'search', placeholder: 'Ara… (örn. Spotify, Discord, Hesap)' });
  const list = h('div', { class: 'app-list' }, h('div', { class: 'pad hint', text: 'Başlat menüsündeki uygulamalar yükleniyor…' }));
  body.append(search, list);
  search.focus();

  if (!S.apps) {
    const r = await api('GET', '/api/editor/apps');
    if (r.status !== 200) { list.replaceChildren(h('div', { class: 'pad err', text: r.error || 'Liste alınamadı' })); return; }
    S.apps = r.apps;
  }
  let shown = [];
  const choose = (app) => { close(); onPick(app); };
  const draw = () => {
    const q = search.value.trim().toLocaleLowerCase('tr');
    shown = S.apps.filter((app) => app.name.toLocaleLowerCase('tr').includes(q)).slice(0, 300);
    list.replaceChildren(...shown.map((app) => h('button', { class: 'app', onclick: () => choose(app) },
      h('span', { class: 'app-name', text: app.name }),
      h('span', { class: 'app-id', text: app.id.split('\\').pop().split('!')[0] }))));
    if (!shown.length) list.append(h('div', { class: 'pad hint', text: 'Bulunamadı' }));
  };
  search.addEventListener('input', draw);
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter' && shown[0]) choose(shown[0]); });
  draw();
}

async function openConnect() {
  await refreshInfo();
  const { body } = openModal('📱 iPad\'i bağla', { wide: true });
  const info = S.info;
  const urls = info.urls || [];
  if (!urls.length) {
    body.append(h('p', { text: 'Bu bilgisayar şu an bir ağa bağlı görünmüyor (ya da Control Deck sadece bu bilgisayara açık). Wi-Fi ya da kablolu ağa bağlanınca burada iPad\'in açacağı adres çıkar.' }));
    return;
  }
  let chosen = 0;
  const qrBox = h('div', { class: 'qr' });
  const urlBox = h('div', { class: 'big-url' });
  const tabsBox = h('div', { class: 'addr-tabs' });
  const draw = () => {
    qrBox.innerHTML = urls[chosen].qr;
    urlBox.textContent = urls[chosen].url;
    tabsBox.replaceChildren(...(urls.length > 1 ? urls.map((u, i) => h('button', { class: 'chip' + (i === chosen ? ' primary' : ''), text: u.name, onclick: () => { chosen = i; draw(); } })) : []));
  };
  draw();
  const devices = h('div', { style: 'margin-top:12px' });
  S.els.connectDevices = devices;
  const net = h('div', { class: 'net', text: 'Ağ ayarları kontrol ediliyor…' });
  body.append(h('div', { class: 'connect' },
    h('div', null, qrBox, h('p', { class: 'hint', style: 'text-align:center', text: 'iPad\'in kamerasıyla okut' })),
    h('div', null,
      tabsBox,
      h('label', { class: 'flabel', text: 'Safari\'de bu adresi aç' }), urlBox,
      h('div', { style: 'margin-top:14px' }, h('label', { class: 'flabel', text: 'PIN' }), h('div', { class: 'big-pin', text: info.pin })),
      h('ol', { class: 'steps-list', style: 'margin-top:14px' },
        h('li', { text: 'iPad bu bilgisayarla aynı Wi-Fi ağında olsun.' }),
        h('li', { text: 'Kamerayla QR kodu okut ya da Safari\'de adresi yaz, sonra PIN\'i gir.' }),
        h('li', { text: 'Paylaş düğmesi → "Ana Ekrana Ekle": uygulama gibi tam ekran açılır.' })),
      devices, net)));
  renderDevices();
  checkNetwork(net);
}

async function checkNetwork(box) {
  const r = await api('GET', '/api/editor/network');
  if (!box.isConnected) return;
  if (!r.ok) { box.textContent = 'Ağ ayarları okunamadı: ' + (r.error || ''); return; }
  const pub = (r.profiles || []).filter((p) => p.category === 'Public');
  const parts = [];
  if (pub.length) parts.push(h('div', { class: 'err', text: `⚠ "${pub.map((p) => p.alias).join(', ')}" ağı Genel (Public) olarak ayarlı. Windows bu ağda iPad'in bağlanmasını engeller.` }));
  else parts.push(h('div', { class: 'good', text: '✓ Ağ profili Özel (Private)' }));
  parts.push(r.rule
    ? h('div', { class: 'good', text: '✓ Güvenlik duvarında Control Deck izni var' })
    : h('div', { class: 'hint', text: 'Güvenlik duvarı: Windows ilk açılışta "erişime izin ver" diye sorduysa ve izin verdiysen sorun yok. iPad bağlanamıyorsa aşağıdaki düğmeye bas.' }));
  if (pub.length || !r.rule) {
    const label = '🛡 Ağ iznini ayarla (Windows izin ister)';
    const fix = h('button', {
      class: pub.length ? 'primary' : '', style: 'margin-top:10px', text: label,
      onclick: async () => {
        fix.disabled = true;
        fix.textContent = 'Windows\'un izin penceresini onayla…';
        const res = await api('POST', '/api/editor/network/fix');
        if (res.ok) { toast('Ağ izni ayarlandı ✓'); checkNetwork(box); return; }
        toast(res.error || 'Ayarlanamadı', true);
        fix.disabled = false;
        fix.textContent = label;
      },
    });
    parts.push(fix, hint(`Sadece evdeki ya da işteki kendi ağındayken bas: genel ağları "Özel" yapar ve Control Deck'in portuna (${S.info.port}) bu ağlarda izin verir.`));
  }
  box.replaceChildren(...parts);
}

const section = (title, ...content) => h('div', { class: 'set-sec' }, h('h3', { text: title }), ...content);

async function openSettings() {
  const { body, close } = openModal('⚙️ Ayarlar');
  body.append(hint('Yükleniyor…'));
  if (window.deckApp) S.app = await window.deckApp.info().catch(() => S.app);
  const r = await api('GET', '/api/editor/settings');
  if (r.status !== 200) { body.replaceChildren(h('p', { class: 'err', text: r.error || 'Ayarlar okunamadı' })); return; }

  const saveSettings = async (patch, quiet = false) => {
    const res = await api('POST', '/api/editor/settings', patch);
    if (!res.ok) { toast(res.error || 'Kaydedilemedi', true); return null; }
    S.info = Object.assign({}, S.info, res.info);
    await refreshInfo();
    if (res.notes.includes('restart')) {
      if (window.deckApp && confirm('Port değişti. Control Deck şimdi yeniden başlasın mı?')) { window.deckApp.relaunch(); return res; }
      toast('Yeni port, Control Deck yeniden başlayınca geçerli olur');
    } else if (!quiet) {
      toast(res.notes.includes('pin') ? `PIN değişti: ${res.settings.pin} ✓ (iPad'ler yeni PIN'i girecek)` : 'Kaydedildi ✓');
    }
    return res;
  };

  // app
  let appSec;
  if (S.app) {
    const updateRow = h('div', { class: 'row', style: 'margin-top:8px' });
    const drawUpdate = () => {
      const a = S.app;
      const u = a.update || {};
      const texts = {
        dev: 'geliştirme sürümü: güncellemeler kurulu uygulamada çalışır', idle: '', checking: 'denetleniyor…',
        latest: 'en yeni sürüm ✓', downloading: `${u.version} indiriliyor… %${u.percent || 0}`, ready: `${u.version} indirildi, kurulmaya hazır`,
        error: 'denetlenemedi: ' + (u.message || ''),
      };
      const action = u.state === 'ready'
        ? h('button', { class: 'ok', text: 'Yeniden başlat ve kur', onclick: () => window.deckApp.installUpdate() })
        : h('button', {
          text: 'Güncellemeleri denetle', disabled: !a.packaged || u.state === 'checking' || u.state === 'downloading',
          onclick: async () => { S.app.update = await window.deckApp.checkUpdate(); drawUpdate(); },
        });
      updateRow.replaceChildren(h('span', { class: 'grow' }, h('b', { text: `Sürüm ${a.version}` }), ' ', h('span', { class: 'hint', text: texts[u.state] || '' })), action);
    };
    drawUpdate();
    S.els.updateDraw = drawUpdate;
    appSec = section('Uygulama',
      check('Windows açılınca başlat (arka planda, saatin yanındaki simgede)', S.app.autostart, async (v) => {
        S.app.autostart = await window.deckApp.setAutostart(v);
        toast(S.app.autostart ? 'Windows açılınca başlayacak ✓' : 'Otomatik başlama kapatıldı');
      }),
      updateRow,
      hint('Güncellemeler GitHub\'dan kendiliğinden iner; hazır olunca burada ve sağ üstte "yeniden başlat" çıkar.'));
  } else {
    appSec = section('Uygulama', hint('Bu sayfa tarayıcıda açık. Control Deck masaüstü uygulamasıyla açınca başlangıç ve güncelleme ayarları da burada görünür.'));
  }

  // iPad connection
  const pinInput = h('input', { class: 'mono', value: r.pin, maxLength: 8, inputMode: 'numeric', style: 'width:130px;font-size:18px;letter-spacing:3px' });
  const portInput = h('input', { class: 'mono num', type: 'number', value: r.port, min: 1024, max: 65535, style: 'width:110px' });
  const pinSec = section('iPad bağlantısı',
    field('PIN', row(pinInput,
      h('button', { text: 'Kaydet', onclick: async () => { const res = await saveSettings({ pin: pinInput.value }); if (res) pinInput.value = res.settings.pin; } }),
      h('button', { class: 'ghost', text: '🎲 Rastgele', onclick: async () => { const res = await saveSettings({ randomPin: true }); if (res) pinInput.value = res.settings.pin; } })),
    hint('4–8 rakam. Değiştirince bağlı iPad\'ler yeni PIN\'i girmek zorunda kalır.')),
    field('Port', row(portInput, h('button', { text: 'Kaydet', onclick: () => saveSettings({ port: Number(portInput.value) }) })),
      hint(`Şu an ${r.portInUse}. Değişince Control Deck yeniden başlar ve iPad'deki adres de değişir.`)));

  // OBS
  const obsUrl = h('input', { class: 'mono', value: r.obs.url, style: 'width:100%' });
  const obsPass = h('input', { type: 'password', value: r.obs.password, placeholder: 'şifre yoksa boş bırak', style: 'width:100%' });
  const obsPatch = () => ({ obs: { url: obsUrl.value, password: obsPass.value } });
  const obsSec = section('OBS Studio',
    field('Adres', obsUrl),
    field('Şifre', obsPass),
    row(h('button', { text: 'Kaydet', onclick: () => saveSettings(obsPatch()) }),
      h('button', {
        class: 'ghost', text: '🔌 Bağlantıyı dene',
        onclick: async (e) => {
          const button = e.currentTarget;
          if (!(await saveSettings(obsPatch(), true))) return;
          button.disabled = true;
          const t = await api('POST', '/api/editor/obs-test');
          button.disabled = false;
          toast(t.ok ? `OBS'e bağlanıldı ✓ (OBS ${t.version || ''})` : t.error, !t.ok);
        },
      })),
    hint('OBS\'te Araçlar → WebSocket Sunucu Ayarları → "WebSocket sunucusunu etkinleştir". Şifreyi "Bağlantı bilgilerini göster"den kopyala.'));

  // backups and files
  const backupList = h('ul', { class: 'backup-list' }, h('li', { class: 'hint', text: 'Yükleniyor…' }));
  api('GET', '/api/editor/backups').then((res) => {
    const list = res.backups || [];
    backupList.replaceChildren(...(list.length ? list.map((b) => h('li', null,
      h('span', { text: new Date(b.date + 'T12:00:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' }) }),
      h('button', {
        class: 'ghost', text: 'Geri yükle',
        onclick: async () => {
          const d = await api('GET', '/api/editor/backup?name=' + encodeURIComponent(b.name));
          if (!d.data) { toast(d.error || 'Yedek okunamadı', true); return; }
          if (!confirm(`Butonlar ${b.date} tarihli yedekteki hâline dönsün mü? (Ctrl+Z ile geri alabilirsin)`)) return;
          edit(() => { S.data = normalize(d.data); S.page = 0; S.sel = null; });
          close();
          toast('Yedek geri yüklendi ✓');
        },
      }))) : [h('li', { class: 'hint', text: 'Henüz yedek yok (ilk değişiklikte oluşur).' })]));
  });
  const importInput = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: (e) => importFile(e, close) });
  const filesSec = section('Yedekler ve dosyalar',
    hint('Butonlar her gün ilk değişiklikten önce kendiliğinden yedeklenir (son 14 gün).'),
    backupList,
    row(h('button', { text: '⬇ Dışa aktar', title: 'Butonları bir dosyaya kaydet', onclick: exportFile }),
      h('label', { class: 'upload', title: 'Dışa aktarılmış bir dosyayı yükle' }, '⬆ İçe aktar', importInput),
      h('button', { class: 'ghost', text: '📂 Veri klasörü', title: S.info.dataDir || '', onclick: openDataFolder })));

  body.replaceChildren(appSec, pinSec, obsSec, filesSec);
}

function exportFile() {
  const blob = new Blob([JSON.stringify(clean(S.data), null, 2) + '\n'], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `control-deck-butonlar-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

async function importFile(e, closeModal) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let data;
  try { data = JSON.parse(await file.text()); } catch (err) { toast('Dosya okunamadı: ' + err.message, true); return; }
  if (!data || !Array.isArray(data.pages)) { toast('Bu bir Control Deck buton dosyası değil', true); return; }
  if (!confirm('Bütün butonlar bu dosyadakilerle değişsin mi? (Ctrl+Z ile geri alabilirsin)')) return;
  edit(() => { S.data = normalize(data); S.page = 0; S.sel = null; });
  if (closeModal) closeModal();
  toast('İçe aktarıldı ✓');
}

async function openDataFolder() {
  if (window.deckApp) { window.deckApp.openDataFolder(); return; }
  const r = await api('POST', '/api/editor/open-folder');
  if (!r.ok) toast(r.error || 'Açılamadı', true);
}

// ---------- global wiring ----------

$('#undo').addEventListener('click', undo);
$('#redo').addEventListener('click', redo);
$('#save-state').addEventListener('click', () => { if (S.saveError) save(true); });
$('#add-page').addEventListener('click', addPage);
$('#add-folder').addEventListener('click', () => createFolder(firstEmpty(curPage()), true));
$('#btn-connect').addEventListener('click', openConnect);
$('#devices').addEventListener('click', openConnect);
$('#btn-settings').addEventListener('click', openSettings);
$('#act-toggle').addEventListener('click', () => { S.actOpen = !S.actOpen; renderActivity(); });
$('#pv-back').addEventListener('click', () => {
  const home = S.data.pages.findIndex((p) => !p.hidden);
  if (home >= 0) selectPage(home);
});

$('#cols').addEventListener('input', (e) => {
  const n = clamp(e.target.value, 1, 10, null);
  if (n !== null && e.target.value !== '') edit(() => { S.data.grid.columns = n; }, { coalesce: true, after: () => { renderGrid(); renderPresetMarks(); } });
});
$('#rows').addEventListener('input', (e) => {
  const n = clamp(e.target.value, 1, 8, null);
  if (n !== null && e.target.value !== '') edit(() => { S.data.grid.rows = n; }, { coalesce: true, after: () => { renderGrid(); renderPresetMarks(); } });
});
function renderPresetMarks() {
  const g = S.data.grid;
  [...$('#presets').children].forEach((el, i) => el.classList.toggle('on', PRESETS[i][1] === g.columns && PRESETS[i][2] === g.rows));
}
$('#radius').addEventListener('input', (e) => edit(() => { S.data.style.radius = Number(e.target.value); }, {
  coalesce: true, after: () => { $('#radius-val').textContent = e.target.value + ' px'; renderGrid(); },
}));
$('#gap').addEventListener('input', (e) => edit(() => { S.data.style.gap = Number(e.target.value); }, {
  coalesce: true, after: () => { $('#gap-val').textContent = e.target.value + ' px'; renderGrid(); },
}));
$('#show-bar').addEventListener('change', (e) => edit(() => { S.data.style.bar = e.target.checked; }, { after: renderGrid }));
$('#show-tabs').addEventListener('change', (e) => edit(() => { S.data.style.tabs = e.target.checked; }, { after: renderGrid }));
$('#sound').addEventListener('change', (e) => edit(() => { S.data.sound = e.target.checked; }, { after: null }));
$('#page-hidden').addEventListener('change', (e) => edit(() => {
  if (e.target.checked) curPage().hidden = true;
  else delete curPage().hidden;
}, { after: () => { renderPages(); renderGrid(); } }));

let nameBeforeEdit = null;
$('#page-name').addEventListener('focus', () => { nameBeforeEdit = curPage().name; });
$('#page-name').addEventListener('input', (e) => {
  const name = e.target.value;
  if (!name.trim()) return;
  edit(() => { curPage().name = name; }, { coalesce: true, after: () => { renderPages(); renderGrid(); } });
});
$('#page-name').addEventListener('change', (e) => {
  const page = curPage();
  const name = e.target.value.trim();
  if (!name) { e.target.value = page.name; return; }
  edit(() => {
    page.name = name;
    renamePageReferences(nameBeforeEdit, name);
  }, { coalesce: true });
  nameBeforeEdit = name;
});

window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && key === 's') { e.preventDefault(); save(); return; }
  if (!$('#modal').hidden) { if (e.key === 'Escape' && S.modalClose) S.modalClose(); return; }
  if (inField()) return;
  if (e.ctrlKey && key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); } else if (e.ctrlKey && key === 'y') { e.preventDefault(); redo(); } else if (e.ctrlKey && key === 'd') { e.preventDefault(); duplicateSel(); } else if (e.key === 'Delete' && selButton()) { e.preventDefault(); removeSel(); } else if (e.key === 'Escape' && S.sel !== null) deselect();
});

// Ctrl+C / Ctrl+V copy a whole button; a copied picture pasted onto a selected button becomes its icon
document.addEventListener('copy', (e) => {
  if (inField() || !selButton()) return;
  S.clip = copy(selButton());
  e.preventDefault();
  toast('Buton kopyalandı: istediğin sayfada Ctrl+V');
});
document.addEventListener('paste', async (e) => {
  const file = imageFile(e.clipboardData);
  const b = selButton();
  if (file && b) {
    e.preventDefault();
    const target = S.tab === 'toggle' && b.toggle ? b.toggle : b;
    const name = await uploadImage(file);
    if (name) edit(() => { target.icon = name; }, { after: () => { renderGrid(); renderInspector(); } });
    return;
  }
  if (inField() || !$('#modal').hidden) return;
  if (S.clip) { e.preventDefault(); pasteButton(); }
});

window.addEventListener('beforeunload', (e) => {
  if (!window.deckApp && (S.dirty || S.saving)) { e.preventDefault(); e.returnValue = ''; }
});

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (S.data) renderGrid(); }, 80);
});
setInterval(() => { if (S.data) renderClock(); }, 20000);

if (window.deckApp) {
  document.body.classList.add('in-app');
  window.deckApp.info().then((a) => { S.app = a; renderUpdate(); }, () => {});
  window.deckApp.onUpdate((u) => {
    if (!S.app) return;
    S.app.update = u;
    renderUpdate();
    if (S.els.updateDraw && !$('#modal').hidden) S.els.updateDraw();
  });
}

load().then(listen);
