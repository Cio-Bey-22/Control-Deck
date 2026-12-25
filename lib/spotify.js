'use strict';
// Spotify's queue and playlists through its Web API, with an app the user makes on developer.spotify.com (Client ID).
// Spotify gives these commands to Premium accounts only. Sign-in is PKCE: no secret, the answer comes back to this PC.
const crypto = require('crypto');

const ACCOUNTS = 'https://accounts.spotify.com';
const API = 'https://api.spotify.com/v1';
const SCOPES = 'user-read-playback-state user-modify-playback-state user-read-currently-playing playlist-read-private playlist-read-collaborative';
const PATH = '/spotify';

const b64 = (buf) => buf.toString('base64url');
const pic = (list, want) => { const l = (list || []).filter((x) => x && x.url); return l.length ? (l.slice().reverse().find((x) => (x.width || 300) >= want) || l[0]).url : ''; };
const track = (t) => ({ id: t.id || '', name: String(t.name || '').slice(0, 120), by: ((t.artists || []).map((a) => a.name).join(', ') || (t.show && t.show.name) || '').slice(0, 120), img: pic((t.album || t.show || {}).images || t.images, 64), ms: t.duration_ms || 0 });

class Spotify {
  /** get / save(patch): the "spotify" part of ayarlar.json; port: () -> this server's port; open: opens Spotify itself. */
  constructor({ get, save, port, openApp, host, urls }) {
    Object.assign(this, { get, save, port, openApp, host });
    this.accounts = (urls && urls.accounts) || ACCOUNTS;
    this.api = (urls && urls.api) || API;
    this.login = null;    // { state, verifier, clientId, at }
    this.fresh = null;    // a running token refresh
    this.waitUntil = 0;   // Spotify said "too many questions"
  }

  info() { const c = this.get() || {}; return { clientId: c.clientId || '', connected: !!c.refresh, user: c.user || '' }; }
  get connected() { return !!(this.get() || {}).refresh; }
  redirect() { return `http://127.0.0.1:${this.port()}${PATH}`; }

  // ---------- signing in ----------

  /** The page to open in the browser. */
  start(clientId) {
    clientId = String(clientId || '').trim();
    if (!/^[0-9a-f]{32}$/i.test(clientId)) throw new Error('Client ID 32 harf ve rakamdan oluşur (Spotify uygulamanın ayarlarında yazar)');
    const verifier = b64(crypto.randomBytes(48));
    this.login = { state: b64(crypto.randomBytes(16)), verifier, clientId, at: Date.now() };
    return `${this.accounts}/authorize?` + new URLSearchParams({
      client_id: clientId, response_type: 'code', redirect_uri: this.redirect(), scope: SCOPES, state: this.login.state,
      code_challenge_method: 'S256', code_challenge: b64(crypto.createHash('sha256').update(verifier).digest()),
    });
  }

  /** The browser came back with Spotify's answer. */
  async finish(query) {
    const l = this.login;
    if (!l || Date.now() - l.at > 600000 || query.get('state') !== l.state) throw new Error('Bu bağlantının süresi geçti. Control Deck → Ayarlar → Spotify → Bağlan');
    this.login = null;
    if (query.get('error')) throw new Error("Spotify'da izin verilmedi");
    const t = await this.token({ grant_type: 'authorization_code', code: query.get('code') || '', redirect_uri: this.redirect(), client_id: l.clientId, code_verifier: l.verifier });
    this.save({ clientId: l.clientId, access: t.access_token, refresh: t.refresh_token, until: Date.now() + (t.expires_in || 3600) * 1000, user: '' });
    const me = await this.call('GET', '/me').catch(() => null);
    this.save({ user: (me && (me.display_name || me.id)) || 'Spotify' });
  }

  async token(params) {
    let r;
    try { r = await fetch(this.accounts + '/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params), signal: AbortSignal.timeout(12000) }); } catch (e) { throw new Error("Spotify'a ulaşılamadı (internet var mı?)"); }
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.access_token) return j;
    const e = new Error(j.error === 'invalid_client' ? 'Spotify Client ID yanlış' : /redirect/i.test(j.error_description || '') ? `Spotify uygulamanda Redirect URI ${this.redirect()} olmalı` : 'Spotify izni alınamadı' + (j.error_description ? ': ' + j.error_description : ''));
    e.gone = j.error === 'invalid_grant';
    throw e;
  }

  forget() { this.save({ access: '', refresh: '', until: 0, user: '' }); }

  async access(force) {
    const c = this.get() || {};
    if (!c.refresh) throw new Error('Spotify bağlı değil (Ayarlar → Spotify)');
    if (!force && c.access && c.until > Date.now() + 30000) return c.access;
    if (!this.fresh) {
      this.fresh = this.token({ grant_type: 'refresh_token', refresh_token: c.refresh, client_id: c.clientId }).then((t) => {
        this.save({ access: t.access_token, refresh: t.refresh_token || c.refresh, until: Date.now() + (t.expires_in || 3600) * 1000 });
        return t.access_token;
      }, (e) => {
        if (e.gone) { this.forget(); throw new Error('Spotify izni bitmiş: Ayarlar → Spotify → Bağlan'); }
        throw e;
      }).finally(() => { this.fresh = null; });
    }
    return this.fresh;
  }

  async call(method, path, body, again) {
    if (Date.now() < this.waitUntil) throw new Error('Spotify çok sık soruldu, biraz bekle');
    const access = await this.access(again);
    let r;
    try {
      r = await fetch(this.api + path, { method, headers: Object.assign({ Authorization: 'Bearer ' + access }, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(12000) });
    } catch (e) { throw new Error("Spotify'a ulaşılamadı (internet var mı?)"); }
    if (r.status === 401 && !again) return this.call(method, path, body, true);
    if (r.status === 429) this.waitUntil = Date.now() + Math.min(600, Number(r.headers.get('retry-after')) || 5) * 1000;
    const text = await r.text();
    let j = null;
    try { j = text ? JSON.parse(text) : null; } catch (e) { /* "next" answers with nothing useful */ }
    if (r.ok) return j;
    const err = (j && j.error) || {};
    const e = new Error(r.status === 429 ? 'Spotify çok sık soruldu, biraz bekle' : err.reason === 'PREMIUM_REQUIRED' || (r.status === 403 && /premium/i.test(err.message || '')) ? 'Spotify bunu sadece Premium hesaplarda yapıyor'
      : r.status === 403 ? 'Spotify izin vermedi (uygulamanın User Management listesinde hesabın var mı?)' : r.status === 404 ? "Spotify hiçbir cihazda açık değil" : 'Spotify: ' + (err.message || r.status));
    e.http = r.status;
    throw e;
  }

  // ---------- what the tiles show and do ----------

  async queue() {
    const q = (await this.call('GET', '/me/player/queue')) || {};
    return { now: q.currently_playing ? track(q.currently_playing) : null, list: (q.queue || []).filter(Boolean).slice(0, 20).map(track) };
  }

  async playlists() {
    const r = (await this.call('GET', '/me/playlists?limit=50')) || {};
    return (r.items || []).filter(Boolean).map((p) => ({ uri: p.uri, name: String(p.name || '').slice(0, 100), n: ((p.items || p.tracks) || {}).total || 0, img: pic(p.images, 200) }));
  }

  /** Goes on to the n-th song of the queue (1: the next one). */
  async skip(n) {
    for (let i = 0; i < Math.max(1, Math.min(20, n)); i++) await this.call('POST', '/me/player/next');
  }

  /** Where to play: the device in use, otherwise this PC, otherwise any other one. */
  async device() {
    const list = (((await this.call('GET', '/me/player/devices')) || {}).devices || []).filter((d) => d && d.id && !d.is_restricted);
    const me = String(this.host || '').toLowerCase();
    return list.find((d) => d.is_active) || list.find((d) => String(d.name).toLowerCase() === me) || list.find((d) => /computer/i.test(d.type)) || list[0] || null;
  }

  async playList(uri) {
    if (!/^spotify:[\w:]{5,100}$/.test(uri)) throw new Error('Çalma listesi seçilmemiş');
    let d = await this.device();
    if (!d) {
      // Spotify is closed: opened here, then it takes a few seconds until it can be told what to play
      await this.openApp();
      for (let i = 0; i < 12 && !d; i++) { await new Promise((ok) => setTimeout(ok, 1500)); d = await this.device(); }
      if (!d) throw new Error("Spotify açılamadı. Bilgisayarda Spotify'ı açıp tekrar dene");
    }
    await this.call('PUT', '/me/player/play?device_id=' + encodeURIComponent(d.id), { context_uri: uri });
  }
}

module.exports = { Spotify, SPOTIFY_PATH: PATH };
