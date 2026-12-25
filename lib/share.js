'use strict';
// Sharing designs: some pages with their pictures, look and add-ons in one file.
//   makeDesign: takes out what is personal (accounts, channels, devices, paths with the user's name, typed texts)
//   readPackage: checks a file from somebody else and keeps only what is known; lists everything that would run something here
//   gate: takes out what the user did not allow
const { cleanAddon, line } = require('./addons');
const { bad, int } = require('./tileutil');
const { WIDGETS } = require('./actions');

const IMAGE = /\.(png|jpe?g|gif|webp|svg)$/i;
const MAX = 12 * 1024 * 1024;
const STYLE = ['background', 'keyColor', 'radius', 'gap', 'bar', 'tabs', 'wallpaper', 'wallDim', 'wallBlur', 'glass', 'font', 'anim', 'tint', 'iconBox'];
const LOOK = ['label', 'icon', 'color', 'textColor'];
const BUTTON = [...LOOK, 'labelPos', 'textSize', 'iconSize', 'fill', 'confirm', 'widget', 'drive', 'target', 'app', 'show'];

// the fields of each kind of action; what is not here does not travel
const ACTION = {
  keys: ['keys', 'hold', 'repeat', 'scan'], media: ['key', 'repeat'], text: ['text', 'enter'], open: ['target', 'args', 'cwd', 'app', 'hidden'],
  cmd: ['command', 'hidden'], obs: ['scene', 'request', 'data'], soundpad: ['do', 'title', 'to'], steam: [], discord: ['do', 'state'],
  audio: ['do', 'state', 'app', 'step', 'mute', 'name'], system: ['do', 'plan', 'name', 'to'], ha: ['do'], spotify: [], wol: [], panel: ['do', 'min'], wait: ['ms'], page: ['page'],
  play: ['do', 'volume', 'again'], macro: [], cycle: [],
};
// settings of the tiles that say something about their owner
const OWN = { weather: ['name', 'lat', 'lon', 'tz'], prayer: ['name', 'lat', 'lon', 'tz'], dclist: ['guild', 'guildName'], photos: ['dir'], games: ['fav', 'hide'], push: [], camera: ['url'], ha: ['list'] };

/** C:\Users\<somebody>\… -> %USERPROFILE%\… (and the two folders below it that programs use). */
function scrub(s) {
  return String(s).replace(/[a-z]:[\\/]+users[\\/]+[^\\/"'<>|]+/gi, '%USERPROFILE%')
    .replace(/%USERPROFILE%[\\/]+AppData[\\/]+Local(?=[\\/]|$)/gi, '%LOCALAPPDATA%').replace(/%USERPROFILE%[\\/]+AppData[\\/]+Roaming(?=[\\/]|$)/gi, '%APPDATA%');
}

const pick = (from, keys) => { const out = {}; for (const k of keys) if (from[k] !== undefined) out[k] = from[k]; return out; };
const plain = (v, depth = 0) => {
  if (typeof v === 'string') return v.slice(0, 4000);
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'boolean' || v === null) return v;
  if (depth > 5) return null;
  if (Array.isArray(v)) return v.slice(0, 200).map((x) => plain(x, depth + 1));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).slice(0, 60).filter(([k]) => k !== '__proto__').map(([k, x]) => [k.slice(0, 60), plain(x, depth + 1)]));
  return null;
};

function cleanAction(a, depth = 0) {
  if (!a || typeof a !== 'object' || !Object.prototype.hasOwnProperty.call(ACTION, a.type) || depth > 4) return undefined;
  const out = Object.assign({ type: a.type }, plain(pick(a, ACTION[a.type])));
  if (a.type === 'macro' || a.type === 'cycle') out.steps = (Array.isArray(a.steps) ? a.steps : []).slice(0, 100).map((s) => cleanAction(s, depth + 1)).filter(Boolean);
  return out;
}

function cleanButton(b, inStack = false) {
  if (!b || typeof b !== 'object') return null;
  const out = plain(pick(b, BUTTON));
  for (const k of ['label', 'icon']) if (out[k] !== undefined) out[k] = line(out[k], 120);
  if (out.widget !== undefined && !WIDGETS.includes(out.widget)) return null;
  if (b.span && typeof b.span === 'object') out.span = { w: int(b.span.w, 1, 10, 1), h: int(b.span.h, 1, 8, 1) };
  if (out.widget && b.opt && typeof b.opt === 'object') out.opt = plain(b.opt);
  if (out.widget === 'stack') {
    if (inStack) return null;
    out.items = (Array.isArray(b.items) ? b.items : []).slice(0, 8).map((x) => cleanButton(x, true)).filter((x) => x && x.widget);
  }
  if (b.action) out.action = cleanAction(b.action);
  if (b.longPress) out.longPress = cleanAction(b.longPress);
  if (b.toggle && typeof b.toggle === 'object') {
    out.toggle = plain(pick(b.toggle, LOOK));
    if (b.toggle.action) out.toggle.action = cleanAction(b.toggle.action);
  }
  for (const k of ['action', 'longPress']) if (out[k] === undefined) delete out[k];
  return out;
}

const cleanPage = (p, i) => ({
  name: line(p && p.name, 60) || `Sayfa ${i + 1}`,
  ...(p && p.hidden ? { hidden: true } : {}), ...(p && ['tablet', 'phone'].includes(p.on) ? { on: p.on } : {}),
  buttons: (p && Array.isArray(p.buttons) ? p.buttons : []).slice(0, 200).map((b) => cleanButton(b)),
});

/** A button and, when it is a stack, the tiles inside it: fn(button, how to say where, its place in the stack or -1). */
function eachUnit(b, fn) {
  fn(b, '', -1);
  if (b.items) b.items.forEach((x, k) => fn(x, ` › ${titleOf(x, k)}`, k));
}

/** Every action of a button with the place it sits in: fn(action, slot, holder, key). */
function eachAction(b, fn) {
  if (b.action) fn(b.action, 'action', b, 'action');
  if (b.longPress) fn(b.longPress, 'long', b, 'longPress');
  if (b.toggle && b.toggle.action) fn(b.toggle.action, 'toggle', b.toggle, 'action');
}

const titleOf = (b, i) => b.label || (b.opt && b.opt.title) || `${i + 1}. buton`;
const images = (pages, style) => {
  const out = new Set();
  const add = (x) => { if (x && IMAGE.test(x)) out.add(x); };
  add(style && style.wallpaper);
  for (const p of pages) for (const b of p.buttons) if (b) { eachUnit(b, (u) => add(u.icon)); if (b.toggle) add(b.toggle.icon); }
  return [...out];
};

// ---------- giving away ----------

/**
 * data: butonlar.json; which: page numbers; image(name) -> base64 or ''; addon(id) -> its file.
 * Returns { pkg, removed: what was taken out, review: texts that stay in and can be read by everybody }.
 */
function makeDesign({ data, which, name, author, desc, icon, look, keepText }, { image, addon }) {
  const list = [...new Set((which || []).map(Number))].filter((i) => data.pages[i]).sort((a, b) => a - b);
  if (!list.length) throw bad('En az bir sayfa seç');
  if (!line(name, 40)) throw bad('Tasarıma bir ad ver');
  const removed = [];
  const review = [];
  const names = new Set(list.map((i) => String(data.pages[i].name)));
  const pages = list.map((i) => cleanPage(data.pages[i], i));
  const clean = (b, src, where) => {
    const drop = (what) => { if (!removed.includes(`${where}: ${what}`)) removed.push(`${where}: ${what}`); };
    const strip = (a, s) => {
      if (a.type === 'steam') drop('Steam hesap adı');
      if (a.type === 'discord' && s.channel) drop('Discord kanalı');
      if (a.type === 'audio' && (s.device || s.id)) drop('ses aygıtının adı');
      if (a.type === 'wol') drop('bilgisayarın ağ adresi');
      if (a.type === 'play' && s.file) drop('ses dosyasının yeri');
      if (a.type === 'ha' && s.entity) drop('Home Assistant cihazı');
      if (a.type === 'spotify') drop('Spotify listesi');
      if (a.type === 'system' && a.name) drop(a.do === 'display' ? 'ekran profili (adı kalır, ayarı gitmez)' : 'pencere düzeni (adı kalır, yerleri gitmez)');
      if (a.type === 'text' && a.text && !keepText) { a.text = ''; drop('yazılacak metin'); }
      if (a.type === 'text' && a.text) review.push(`${where}: ${a.text}`);
      for (const k of ['target', 'args', 'cwd', 'command']) {
        if (typeof a[k] !== 'string' || !a[k]) continue;
        const clean = scrub(a[k]);
        if (clean !== a[k]) { a[k] = clean; drop('dosya yolundaki kullanıcı adı'); }
        review.push(`${where}: ${a[k]}`);
      }
      if (a.type === 'page' && typeof a.page === 'string' && !names.has(a.page) && !['next', 'prev'].includes(a.page)) drop(`"${a.page}" sayfası bu pakette yok`);
      if (a.steps) a.steps.forEach((x, k) => strip(x, (s.steps || []).filter((y) => y && ACTION[y.type])[k] || {}));
    };
    eachAction(b, (a, slot) => strip(a, (slot === 'action' ? src.action : slot === 'long' ? src.longPress : src.toggle.action) || {}));
    if (b.opt) {
      for (const k of OWN[b.widget] || []) if (b.opt[k] !== undefined) { delete b.opt[k]; drop(k === 'dir' ? 'fotoğraf klasörü' : /guild/.test(k) ? 'Discord sunucusu' : /fav|hide/.test(k) ? 'oyun seçimleri' : k === 'url' ? 'kameranın adresi' : k === 'list' ? 'Home Assistant cihazları' : 'şehir'); }
      if (typeof b.opt.command === 'string') { b.opt.command = scrub(b.opt.command); review.push(`${where}: ${b.opt.command}`); }
      if (typeof b.opt.url === 'string') review.push(`${where}: ${b.opt.url}`);
      if (b.widget === 'radio') for (const s of b.opt.stations || []) review.push(`${where}: ${s && s.url}`);
      delete b.opt.id; // a note or a timer of its own on the other side
      if (b.widget === 'addon' && b.opt.set) {
        for (const [k, v] of Object.entries(b.opt.set)) if (typeof v === 'string' && v) review.push(`${where}: ${k} = ${v}`);
      }
    }
  };
  pages.forEach((p, pi) => p.buttons.forEach((b, bi) => {
    if (!b) return;
    const src = data.pages[list[pi]].buttons[bi];
    // the same tiles are left out on both sides, so the n-th one here is the n-th one there
    const from = b.items ? (src.items || []).slice(0, 8).filter((x) => { const c = cleanButton(x, true); return c && c.widget; }) : [];
    eachUnit(b, (u, more, k) => clean(u, k < 0 ? src : from[k], `${p.name} › ${titleOf(b, bi)}${more}`));
  }));
  const style = look ? plain(pick(data.style || {}, STYLE)) : undefined;
  const pkg = {
    deck: 'tasarim', format: 1, name: line(name, 40), author: line(author, 40), desc: line(desc, 300), icon: line(icon, 16) || '🎨',
    grid: { columns: int(data.grid && data.grid.columns, 1, 10, 5), rows: int(data.grid && data.grid.rows, 1, 8, 3) },
    ...(style ? { style } : {}), pages, images: {}, addons: [],
  };
  for (const f of images(pages, style)) { const data64 = image(f); if (data64) pkg.images[f] = data64; }
  for (const id of new Set(pages.flatMap((p) => p.buttons.filter(Boolean).flatMap((b) => [b, ...(b.items || [])]).filter((b) => b.widget === 'addon' && b.opt).map((b) => b.opt.addon)))) {
    const a = addon(id);
    if (a) pkg.addons.push(a);
  }
  if (Buffer.byteLength(JSON.stringify(pkg)) > MAX) throw bad('Paket çok büyük (en fazla 12 MB). Daha küçük bir duvar kâğıdı seç');
  return { pkg, removed, review: [...new Set(review)] };
}

// ---------- taking in ----------

const SYSTEM = { lock: 'bilgisayarı kilitler', screenoff: 'ekranları kapatır', sleep: 'bilgisayarı uyutur', hibernate: 'hazırda bekletir', restart: 'bilgisayarı yeniden başlatır', shutdown: 'bilgisayarı kapatır', plan: 'güç planını değiştirir', windows: 'pencerelerin yerini değiştirir', display: 'ekran ayarını değiştirir', project: 'görüntünün hangi monitörlere gideceğini değiştirir' };

/** What an action from somebody else would do to this PC, in words; [] for one that cannot do harm. */
function risksOf(a, inList = false) {
  switch (a.type) {
    case 'cmd': return ['komut çalıştırır: ' + a.command];
    case 'open': return ['açar: ' + [a.target, a.args].filter(Boolean).join(' ')];
    case 'text': return a.text ? ['yazar' + (a.enter ? " ve Enter'a basar" : '') + ': ' + a.text] : [];
    // one shortcut is harmless; several in a row (or the Windows key) can start anything
    case 'keys': return inList || /\b(win|windows|meta)\b/i.test(a.keys || '') ? ['tuşlara basar: ' + a.keys] : [];
    case 'system': return [SYSTEM[a.do] || 'sistem: ' + a.do];
    case 'macro': case 'cycle': return a.steps.flatMap((s) => risksOf(s, true));
    default: return [];
  }
}

/** Checks a file from the gallery or from a friend: { kind, pkg, risks: [{ id, where, text }] }. */
function readPackage(raw) {
  let p = raw;
  if (typeof raw === 'string') {
    if (Buffer.byteLength(raw) > MAX) throw bad('Dosya çok büyük');
    try { p = JSON.parse(raw.replace(/^\ufeff/, '')); } catch (e) { throw bad('Dosya okunamadı (bozuk ya da başka bir dosya)'); }
  }
  if (p && p.deck === 'eklenti') {
    const pkg = cleanAddon(p);
    return { kind: 'eklenti', pkg, risks: [] };
  }
  if (!p || p.deck !== 'tasarim' || !Array.isArray(p.pages) || !p.pages.length) throw bad('Bu bir Control Deck tasarımı ya da eklentisi değil');
  if (Number(p.format) > 1) throw bad("Bu tasarım daha yeni bir Control Deck için. Önce uygulamayı güncelle");
  const pages = p.pages.slice(0, 30).map(cleanPage);
  const style = p.style && typeof p.style === 'object' ? plain(pick(p.style, STYLE)) : undefined;
  const pictures = {};
  for (const f of images(pages, style)) {
    const v = p.images && Object.prototype.hasOwnProperty.call(p.images, f) ? p.images[f] : '';
    if (typeof v === 'string' && /^[a-z0-9+/]+=*$/i.test(v)) pictures[f] = v;
  }
  // a picture that is not in the package would point at a file of the same name on this PC
  const known = (x) => (x && IMAGE.test(x) && !pictures[x] ? '' : x);
  if (style && style.wallpaper) style.wallpaper = known(style.wallpaper);
  const addons = (Array.isArray(p.addons) ? p.addons : []).slice(0, 20).map(cleanAddon);
  const risks = addons.map((a) => ({ id: 'e:' + a.id, where: 'Eklenti', text: `${a.icon} ${a.name} kurulur` + (a.hosts.length ? '; internette: ' + a.hosts.join(', ') : '') }));
  pages.forEach((page, pi) => page.buttons.forEach((top, bi) => { if (top) eachUnit(top, (b, more, k) => {
    const id = `${pi}:${bi}${k < 0 ? '' : '.' + k}`;
    b.icon = known(b.icon);
    if (b.toggle) b.toggle.icon = known(b.toggle.icon);
    if (b.opt) { delete b.opt.id; for (const x of OWN[b.widget] || []) delete b.opt[x]; }
    const where = `${page.name} › ${titleOf(top, bi)}${more}`;
    const tile = {
      cmd: () => 'komut çalıştırır: ' + (b.opt || {}).command, news: () => 'şu adresi okur: ' + (b.opt || {}).url,
      radio: () => 'şu yayınları çalar: ' + ((b.opt || {}).stations || []).map((s) => s && s.url).join(', '),
      trackpad: () => 'panele dokunmatik fare koyar', keyboard: () => 'panelden bu bilgisayara yazı yazılabilir', clips: () => 'kopyaladığın metinleri panelde gösterir',
      screen: () => { const o = b.opt || {}; return (o.app ? `"${o.app}" programının penceresini panelde gösterir` : 'bilgisayarın ekranını panelde gösterir') + (o.touch ? ' ve dokunarak kullandırır' : ''); }, listen: () => 'bilgisayarın sesini panelden dinletir', usage: () => 'hangi programı ne kadar kullandığını sayar ve gösterir',
    }[b.widget];
    if (tile) risks.push({ id: `${id}:tile`, where, text: tile() });
    eachAction(b, (a, slot) => { const r = risksOf(a); if (r.length) risks.push({ id: `${id}:${slot}`, where, text: r.join(' → ') }); });
  }); }));
  return {
    kind: 'tasarim', risks,
    pkg: {
      deck: 'tasarim', format: 1, name: line(p.name, 40) || 'Adsız tasarım', author: line(p.author, 40), desc: line(p.desc, 300), icon: line(p.icon, 16) || '🎨',
      grid: { columns: int(p.grid && p.grid.columns, 1, 10, 5), rows: int(p.grid && p.grid.rows, 1, 8, 3) },
      ...(style ? { style } : {}), pages, images: pictures, addons,
    },
  };
}

/** Takes out everything on the list the user did not tick: the action (the button stays), or the whole tile. */
function gate({ pkg, risks }, allowed) {
  const yes = new Set((allowed || []).map(String));
  const no = new Set(risks.map((r) => r.id).filter((id) => !yes.has(id)));
  pkg.addons = pkg.addons.filter((a) => !no.has('e:' + a.id));
  const have = new Set(pkg.addons.map((a) => a.id));
  pkg.pages.forEach((page, pi) => page.buttons.forEach((b, bi) => {
    if (!b) return;
    const refused = (u, id) => no.has(id + ':tile') || (u.widget === 'addon' && !have.has((u.opt || {}).addon));
    const strip = (u, id) => eachAction(u, (a, slot, holder, key) => { if (no.has(`${id}:${slot}`)) delete holder[key]; });
    if (refused(b, `${pi}:${bi}`)) { page.buttons[bi] = null; return; }
    strip(b, `${pi}:${bi}`);
    if (b.items) {
      b.items.forEach((u, k) => strip(u, `${pi}:${bi}.${k}`));
      b.items = b.items.filter((u, k) => !refused(u, `${pi}:${bi}.${k}`));
      if (!b.items.length) page.buttons[bi] = null;
    }
  }));
  return pkg;
}

module.exports = { makeDesign, readPackage, gate, scrub, images };
