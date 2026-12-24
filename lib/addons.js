'use strict';
// Add-ons: small HTML tiles that people write themselves or get from the gallery. Each one is a single JSON file in the
// data folder (eklentiler/<id>.json). The panel runs it in a locked frame (public/extra.js): no access to the panel, its
// PIN or the buttons, and no internet of its own. What it may see and which sites it may ask is written in its file and
// shown to the user before it is installed; the asking is done here, so the list is kept to.
const fs = require('fs');
const net = require('net');
const path = require('path');
const crypto = require('crypto');
const { text, oneOf, int, bad } = require('./tileutil');

const MAX_HTML = 300 * 1024;
const READS = ['media', 'stats', 'push'];
const ID = /^[a-z0-9][a-z0-9-]{1,39}$/;
const HOST = /^(?=.{4,100}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24}$/;

const line = (v, max) => text(v, max).replace(/[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]+/g, ' ').trim();

function cleanSetting(s) {
  const key = String((s && s.key) || '');
  if (!/^[a-zA-Z]\w{0,29}$/.test(key)) throw bad('Eklentinin bir ayarının adı geçersiz: ' + line(key, 40));
  const type = oneOf(s.type, ['text', 'number', 'check', 'color', 'select'], 'text');
  const out = { key, type, label: line(s.label, 60) || key };
  if (type === 'check') out.default = !!s.default;
  else if (type === 'number') out.default = Number.isFinite(Number(s.default)) ? Number(s.default) : 0;
  else out.default = line(s.default, 300);
  if (type === 'select') out.options = (Array.isArray(s.options) ? s.options : []).map((x) => line(x, 60)).filter(Boolean).slice(0, 30);
  return out;
}

/** Checks an add-on file and keeps only what belongs in it. Throws with a message for the user. */
function cleanAddon(raw) {
  if (!raw || typeof raw !== 'object' || raw.deck !== 'eklenti') throw bad('Bu bir Control Deck eklentisi değil');
  const id = String(raw.id || '');
  if (!ID.test(id)) throw bad('Eklentinin kimliği geçersiz (küçük harf, rakam ve - olur)');
  const html = typeof raw.html === 'string' ? raw.html : '';
  if (!html.trim()) throw bad('Eklentinin içi boş');
  if (Buffer.byteLength(html) > MAX_HTML) throw bad('Eklenti en fazla 300 KB olabilir');
  const hosts = [...new Set((Array.isArray(raw.hosts) ? raw.hosts : []).map((x) => String(x).trim().toLowerCase()).filter(Boolean))];
  const wrong = hosts.find((x) => !HOST.test(x) || /\.(local|localhost|lan|home|internal|arpa)$/.test(x));
  if (wrong) throw bad('Eklentinin istediği adres geçersiz: ' + line(wrong, 60));
  if (hosts.length > 8) throw bad('Bir eklenti en fazla 8 siteye bağlanabilir');
  const size = raw.size && typeof raw.size === 'object' ? raw.size : {};
  return {
    deck: 'eklenti', id,
    name: line(raw.name, 40) || id,
    icon: line(raw.icon, 16) || '🧩',
    author: line(raw.author, 40), version: line(raw.version, 20) || '1.0', desc: line(raw.desc, 300),
    size: { w: int(size.w, 1, 10, 1), h: int(size.h, 1, 8, 1) },
    reads: (Array.isArray(raw.reads) ? raw.reads : []).filter((x, i, l) => READS.includes(x) && l.indexOf(x) === i),
    hosts,
    settings: (Array.isArray(raw.settings) ? raw.settings : []).slice(0, 12).map(cleanSetting),
    html,
  };
}

// The frame has an address of its own ("opaque origin"), so it cannot read the panel's storage; this also keeps it from
// loading anything from the internet. window.deck is all it has to talk with.
const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; form-action 'none'; base-uri 'none'";
const BRIDGE = `(function () {
  var init = /*DECK*/null || {}, asks = {}, n = 0, on = {};
  function send(m) { m.deck = 1; parent.postMessage(m, '*'); }
  function fire(ev, v) { (on[ev] || []).forEach(function (f) { f(v); }); }
  var deck = window.deck = {
    settings: init.settings || {}, saved: init.saved === undefined ? null : init.saved, data: init.data || {}, light: !!init.light,
    on: function (ev, f) { (on[ev] = on[ev] || []).push(f); },
    save: function (v) { deck.saved = v; send({ act: 'save', value: JSON.stringify(v === undefined ? null : v) }); },
    get: function (url) {
      return new Promise(function (ok, no) { var i = ++n; asks[i] = { ok: ok, no: no }; send({ act: 'get', id: i, url: String(url) }); });
    }
  };
  window.addEventListener('message', function (e) {
    var m = e.data;
    if (e.source !== parent || !m || m.deck !== 1) return;
    if (m.act === 'data') { deck.data = m.data; fire('data', m.data); }
    if (m.act === 'saved') { deck.saved = m.saved; fire('saved', m.saved); }
    if (m.act === 'got' && asks[m.id]) { var a = asks[m.id]; delete asks[m.id]; if (m.ok) a.ok(m.text); else a.no(new Error(m.error)); }
  });
  document.documentElement.style.color = init.color || '#fff';
  // the panel dims itself when nobody touches it, and cannot see touches in here
  var last = 0;
  function touch() { var t = Date.now(); if (t - last > 3000) { last = t; send({ act: 'touch' }); } }
  document.addEventListener('touchstart', touch, true);
  document.addEventListener('mousedown', touch, true);
  send({ act: 'hello' });
})();`;

/** What the frame shows. The panel puts the settings in place of the DECK mark. */
function pageOf(addon) {
  return '<!DOCTYPE html>\n<html lang="tr"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + CSP + '">' +
    '<style>html, body { margin: 0; height: 100%; overflow: hidden; background: transparent; font-family: -apple-system, "Segoe UI", Roboto, sans-serif; } ' +
    '* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; } body { -webkit-user-select: none; user-select: none; touch-action: manipulation; }</style>' +
    '<script>' + BRIDGE + '</script></head><body>\n' + addon.html + '\n</body></html>';
}

class Addons {
  constructor(dir) {
    this.dir = dir;
    this.map = new Map(); // id -> { addon, rev }
    this.asked = new Map(); // id -> when it asked a site, for the limit
    let files = [];
    try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')); } catch (e) { /* none yet */ }
    for (const f of files) {
      try { this.keep(cleanAddon(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))); } catch (e) { /* a broken file is left alone */ }
    }
  }

  keep(addon) { this.map.set(addon.id, { addon, rev: crypto.createHash('sha1').update(JSON.stringify(addon)).digest('hex').slice(0, 10) }); }

  get(id) { const x = this.map.get(id); return x ? x.addon : null; }
  rev(id) { const x = this.map.get(id); return x ? x.rev : ''; }

  /** For the editor's lists: everything but the page itself. */
  list() {
    return [...this.map.values()].map(({ addon }) => { const { html, ...rest } = addon; return Object.assign(rest, { bytes: Buffer.byteLength(html) }); })
      .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  }

  install(raw) {
    const addon = cleanAddon(raw);
    fs.mkdirSync(this.dir, { recursive: true });
    const file = path.join(this.dir, addon.id + '.json');
    fs.writeFileSync(file + '.yeni', JSON.stringify(addon, null, 2) + '\n');
    fs.renameSync(file + '.yeni', file);
    this.keep(addon);
    return addon;
  }

  remove(id) {
    if (!this.map.has(id)) throw bad('Eklenti bulunamadı');
    fs.unlinkSync(path.join(this.dir, id + '.json'));
    this.map.delete(id);
  }

  /** Asks a site for an add-on: only the sites in its file, only https, small text answers, at most 30 a minute. */
  async fetch(id, address) {
    const addon = this.get(id);
    if (!addon) throw bad('Eklenti yüklü değil');
    const now = Date.now();
    const recent = (this.asked.get(id) || []).filter((t) => now - t < 60000);
    if (recent.length >= 30) throw bad('Eklenti çok sık istek gönderiyor');
    recent.push(now);
    this.asked.set(id, recent);
    let url = String(address).slice(0, 2000);
    for (let hop = 0; hop < 4; hop++) {
      let u;
      try { u = new URL(url); } catch (e) { throw bad('Adres geçersiz'); }
      if (u.protocol !== 'https:' || u.username || (u.port && u.port !== '443') || net.isIP(u.hostname) || !addon.hosts.includes(u.hostname)) {
        throw bad('Bu eklentinin ' + line(u.hostname, 60) + ' adresine izni yok');
      }
      const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(10000), headers: { 'User-Agent': 'Control-Deck' } })
        .catch(() => { throw bad('Siteye ulaşılamadı'); });
      if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { url = new URL(r.headers.get('location'), u).href; continue; }
      if (!r.ok) throw bad('Site hata verdi (' + r.status + ')');
      const parts = [];
      let size = 0;
      for await (const part of r.body) {
        size += part.length;
        if (size > 512 * 1024) throw bad('Yanıt çok büyük');
        parts.push(part);
      }
      return Buffer.concat(parts).toString('utf8');
    }
    throw bad('Çok fazla yönlendirme');
  }
}

/** The settings of one add-on tile: short texts, numbers and yes/no only. */
function cleanSet(set) {
  const out = {};
  for (const [k, v] of Object.entries(set && typeof set === 'object' ? set : {}).slice(0, 20)) {
    if (!/^[a-zA-Z]\w{0,29}$/.test(k)) continue;
    if (typeof v === 'string') out[k] = v.slice(0, 500);
    else if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) out[k] = v;
  }
  return out;
}

module.exports = { Addons, cleanAddon, cleanSet, pageOf, line, ID };
