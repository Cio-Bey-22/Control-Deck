'use strict';
// Discord through its local RPC: the "discord-ipc-N" pipe the Discord app opens on this PC.
// Joining a voice channel or muting needs an OAuth token for an application the user created in the Discord
// Developer Portal: Discord lets an app's own owner use these commands without asking Discord first.
// Setup is in the app: Ayarlar → Discord (Client ID + Client Secret, then "Bağlan" and allow it in Discord once).
const net = require('net');
const crypto = require('crypto');
const { EventEmitter } = require('events');

const OP = { HANDSHAKE: 0, FRAME: 1, CLOSE: 2, PING: 3, PONG: 4 };
const NOTIFY_SCOPE = 'rpc.notifications.read'; // only asked for when the user wants Discord's notifications on the panel
const SCOPES = ['rpc', 'identify', 'rpc.voice.read', 'rpc.voice.write'];
const REDIRECT = 'http://localhost';
const TOKEN_URL = 'https://discord.com/api/oauth2/token';
const VOICE_TYPES = [2, 13]; // voice and stage channels
const CHANNEL_EVENTS = ['VOICE_STATE_CREATE', 'VOICE_STATE_UPDATE', 'VOICE_STATE_DELETE', 'SPEAKING_START', 'SPEAKING_STOP'];

function avatarUrl(u) {
  if (u.avatar) return `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=64`;
  let n = 0;
  try { n = Number((BigInt(u.id) >> 22n) % 6n); } catch (e) { /* default picture 0 */ }
  return `https://cdn.discordapp.com/embed/avatars/${n}.png`;
}

/** Events: 'voice' (who is in my voice channel, who talks), 'settings' ({ mute, deaf } of my own mic and sound) and
 *  'note' (a notification Discord shows: { title, text }). */
class Discord extends EventEmitter {
  /** getConfig() / saveConfig(patch): the "discord" part of ayarlar.json. */
  constructor(getConfig, saveConfig, pipeBase = '\\\\.\\pipe\\discord-ipc-') {
    super();
    this.getConfig = getConfig;
    this.saveConfig = saveConfig;
    this.pipeBase = pipeBase;
    this.sock = null;
    this.opening = null;
    this.clientId = '';
    this.authed = false;
    this.pending = new Map();
    this.buf = Buffer.alloc(0);
    // watching my voice channel (for the voice channel tile and the mute / deafen buttons' state)
    this.watching = false;
    this.watchReady = false;
    this.watchTimer = null;
    this.watchRun = null;
    this.subscribed = null;   // channel id whose events come in
    this.channel = null;
    this.members = new Map();
    this.guildNames = new Map();
    this.voice = { state: 'off' };
    this.settings = null;
    this.voiceTimer = null;
    this.refreshing = Promise.resolve();
  }

  // ---------- the pipe ----------

  write(op, data) {
    const json = Buffer.from(JSON.stringify(data), 'utf8');
    const head = Buffer.alloc(8);
    head.writeInt32LE(op, 0);
    head.writeInt32LE(json.length, 4);
    this.sock.write(Buffer.concat([head, json]));
  }

  close() {
    const s = this.sock;
    this.sock = null;
    this.opening = null;
    this.authed = false;
    this.clientId = '';
    this.buf = Buffer.alloc(0);
    if (s) { try { s.destroy(); } catch (e) { /* already closed */ } }
    const err = new Error('Discord bağlantısı kapandı');
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(err); }
    this.pending.clear();
    this.subscribed = null;
    if (this.watchReady) {
      // Discord was closed or restarted: show it, and look again in a moment
      this.watchReady = false;
      this.settings = null;
      this.setVoice({ state: 'closed' });
      this.retryWatch(5000);
    }
  }

  /** Connects to the Discord app (pipes 0-9) and says hello as the given application. */
  open(clientId) {
    // already connected or connecting as this app (two quick presses share one connection)
    if (this.opening && this.clientId === clientId) return this.opening;
    this.close();
    this.clientId = clientId;
    const attempt = (n) => new Promise((resolve, reject) => {
      const sock = net.connect(this.pipeBase + n);
      let ready = false;
      const fail = (err) => { if (!ready) { clearTimeout(timer); sock.destroy(); reject(err); } };
      const timer = setTimeout(() => fail(new Error('Discord yanıt vermedi')), 5000);
      sock.on('connect', () => {
        this.sock = sock;
        this.write(OP.HANDSHAKE, { v: 1, client_id: clientId });
      });
      sock.on('data', (chunk) => {
        if (this.sock !== sock) return;
        this.buf = Buffer.concat([this.buf, chunk]);
        while (this.buf.length >= 8) {
          const op = this.buf.readInt32LE(0);
          const len = this.buf.readInt32LE(4);
          if (this.buf.length < 8 + len) break;
          let msg = null;
          try { msg = JSON.parse(this.buf.subarray(8, 8 + len).toString('utf8')); } catch (e) { /* skip a broken frame */ }
          this.buf = this.buf.subarray(8 + len);
          if (op === OP.PING) { this.write(OP.PONG, msg); continue; }
          if (op === OP.CLOSE) {
            const code = msg && msg.code;
            fail(new Error(code === 4000 ? 'Discord uygulama kimliği (Client ID) geçersiz' : 'Discord bağlantıyı reddetti: ' + ((msg && msg.message) || code)));
            this.close();
            return;
          }
          if (op !== OP.FRAME || !msg) continue;
          if (msg.cmd === 'DISPATCH' && msg.evt === 'READY') {
            ready = true;
            clearTimeout(timer);
            resolve();
            continue;
          }
          if (msg.cmd === 'DISPATCH') { this.onEvent(msg.evt, msg.data || {}); continue; }
          const p = msg.nonce && this.pending.get(msg.nonce);
          if (!p) continue;
          this.pending.delete(msg.nonce);
          clearTimeout(p.timer);
          if (msg.evt === 'ERROR') {
            const err = new Error((msg.data && msg.data.message) || 'Discord hatası');
            err.code = msg.data && msg.data.code;
            p.reject(err);
          } else p.resolve(msg.data);
        }
      });
      sock.on('error', (e) => fail(e.code === 'ENOENT' ? Object.assign(new Error('no pipe'), { noPipe: true }) : e));
      sock.on('close', () => {
        fail(new Error('Discord bağlantıyı kapattı'));
        if (this.sock === sock) this.close();
      });
    });
    this.opening = (async () => {
      for (let n = 0; n < 10; n++) {
        try { await attempt(n); return; } catch (e) {
          if (!e.noPipe) { this.close(); throw e; }
        }
      }
      this.close();
      throw new Error('Discord açık değil');
    })();
    this.opening.catch(() => {});
    return this.opening;
  }

  request(cmd, args, timeout = 6000, evt = undefined) {
    if (!this.sock) return Promise.reject(new Error('Discord bağlı değil'));
    const nonce = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(nonce); reject(new Error('Discord yanıt vermedi')); }, timeout);
      this.pending.set(nonce, { resolve, reject, timer });
      const frame = { cmd, args: args || {}, nonce };
      if (evt) frame.evt = evt;
      this.write(OP.FRAME, frame);
    });
  }

  // ---------- signing in ----------

  async token(cfg, params) {
    const body = new URLSearchParams(Object.assign({ client_id: cfg.clientId, client_secret: cfg.clientSecret }, params));
    let r;
    try {
      r = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
    } catch (e) {
      throw new Error('Discord\'a ulaşılamadı (internet bağlantısı?)');
    }
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) {
      const why = j.error_description || j.error || ('HTTP ' + r.status);
      if (j.error === 'invalid_client') throw new Error('Client Secret ya da Client ID yanlış');
      if (/redirect/i.test(why)) throw new Error(`Discord uygulamasında OAuth2 → Redirects kısmına ${REDIRECT} ekle`);
      throw new Error('Discord izni alınamadı: ' + why);
    }
    const saved = {
      accessToken: j.access_token,
      refreshToken: j.refresh_token || cfg.refreshToken || '',
      expiresAt: Date.now() + (Number(j.expires_in) || 604800) * 1000,
    };
    this.saveConfig(saved);
    return saved.accessToken;
  }

  /** First setup: Discord shows "allow this app" once; afterwards the saved token is used. */
  async authorize(clientId, clientSecret, notify) {
    if (!/^\d{15,22}$/.test(String(clientId || ''))) throw new Error('Client ID 17-20 haneli bir sayı olmalı');
    if (!clientSecret) throw new Error('Client Secret boş');
    this.saveConfig({ clientId: String(clientId), clientSecret: String(clientSecret), accessToken: '', refreshToken: '', expiresAt: 0, user: null, notifyOk: false });
    await this.open(String(clientId));
    let code;
    try {
      ({ code } = await this.request('AUTHORIZE', { client_id: String(clientId), scopes: notify ? [...SCOPES, NOTIFY_SCOPE] : SCOPES }, 120000));
    } catch (e) {
      throw new Error(/cancel|denied|reddet/i.test(e.message) || e.code === 5000 ? 'Discord\'da izin verilmedi' : e.message);
    }
    const access = await this.token(this.getConfig(), { grant_type: 'authorization_code', code, redirect_uri: REDIRECT });
    const auth = await this.request('AUTHENTICATE', { access_token: access });
    this.authed = true;
    const u = (auth && auth.user) || {};
    const user = { name: u.global_name || u.username || '', username: u.username || '' };
    this.saveConfig({ user, notifyOk: !!notify });
    this.watchReady = false;
    if (this.watching) this.retryWatch(100);
    return user;
  }

  forget() {
    this.close();
    this.saveConfig({ accessToken: '', refreshToken: '', expiresAt: 0, user: null });
    if (this.watching) { this.setVoice({ state: 'setup' }); this.retryWatch(60000); }
  }

  /** Connected and signed in, refreshing the token when it is old. */
  async ensure() {
    const cfg = this.getConfig();
    if (!cfg.clientId || !cfg.clientSecret || !cfg.refreshToken) {
      throw new Error('Discord bağlı değil: Control Deck → Ayarlar → Discord');
    }
    await this.open(cfg.clientId);
    if (this.authed) return;
    let access = cfg.accessToken;
    if (!access || cfg.expiresAt < Date.now() + 60000) access = await this.token(cfg, { grant_type: 'refresh_token', refresh_token: cfg.refreshToken });
    try {
      await this.request('AUTHENTICATE', { access_token: access });
    } catch (e) {
      // the token was taken back (or the secret changed): one fresh try, then ask for a new setup
      try {
        access = await this.token(this.getConfig(), { grant_type: 'refresh_token', refresh_token: this.getConfig().refreshToken });
        await this.request('AUTHENTICATE', { access_token: access });
      } catch (e2) {
        throw new Error('Discord izni geçersiz: Ayarlar → Discord → yeniden bağlan');
      }
    }
    this.authed = true;
  }

  // ---------- what the buttons do ----------

  async guilds() {
    await this.ensure();
    const d = await this.request('GET_GUILDS');
    return ((d && d.guilds) || []).map((g) => ({ id: g.id, name: g.name }));
  }

  async channels(guildId) {
    await this.ensure();
    const d = await this.request('GET_CHANNELS', { guild_id: String(guildId) });
    return ((d && d.channels) || []).filter((c) => VOICE_TYPES.includes(c.type)).map((c) => ({ id: c.id, name: c.name }));
  }

  /** Connected and following along (so asking does not start a new connection). */
  get ready() { return this.watchReady; }

  /** The voice channels of a server with who is in them: [{ id, name, members: [{ name, avatar }] }]. */
  async tree(guildId) {
    const list = (await this.channels(guildId)).slice(0, 40);
    const full = await Promise.all(list.map((c) => this.request('GET_CHANNEL', { channel_id: c.id }).catch(() => null)));
    return list.map((c, i) => {
      const ch = full[i] || {};
      return {
        id: c.id, name: c.name, pos: Number(ch.position) || 0,
        members: (ch.voice_states || []).filter((v) => v.user).slice(0, 25).map((v) => ({
          name: v.nick || v.user.global_name || v.user.username || '', avatar: avatarUrl(v.user),
        })),
      };
    }).sort((a, b) => a.pos - b.pos);
  }

  async join(channelId) {
    try {
      await this.request('SELECT_VOICE_CHANNEL', { channel_id: channelId, timeout: 10 }, 12000);
    } catch (e) {
      // already in another voice channel: pressing the button is the yes to moving
      if (e.code !== 5003 && !/already/i.test(e.message)) throw e;
      await this.request('SELECT_VOICE_CHANNEL', { channel_id: channelId, timeout: 10, force: true }, 12000);
    }
  }

  async setVoice(key, state) {
    let value = state === 'on';
    if (state !== 'on' && state !== 'off') {
      const now = await this.request('GET_VOICE_SETTINGS');
      value = !(now && now[key]);
    }
    await this.request('SET_VOICE_SETTINGS', { [key]: value });
  }

  // ---------- my voice channel, live ----------

  /** Starts or stops following my voice channel and my mute / deafen state. */
  setWatch(on) {
    on = !!on;
    if (on === this.watching) return;
    this.watching = on;
    clearTimeout(this.watchTimer);
    if (on) this.retryWatch(0);
    else {
      this.watchReady = false;
      if (this.subscribed && this.sock) {
        for (const evt of CHANNEL_EVENTS) this.request('UNSUBSCRIBE', { channel_id: this.subscribed }, 6000, evt).catch(() => {});
      }
      this.subscribed = null;
      this.voice = { state: 'off' };
    }
  }

  retryWatch(ms) {
    clearTimeout(this.watchTimer);
    this.watchTimer = setTimeout(() => { this.startWatch(); }, ms);
  }

  startWatch() {
    if (!this.watching) return Promise.resolve();
    if (this.watchRun) return this.watchRun;
    this.watchRun = (async () => {
      try {
        await this.ensure();
        await this.request('SUBSCRIBE', {}, 6000, 'VOICE_CHANNEL_SELECT');
        await this.request('SUBSCRIBE', {}, 6000, 'VOICE_SETTINGS_UPDATE');
        const cfg = this.getConfig();
        this.noteError = '';
        if (cfg.notify && cfg.notifyOk) await this.request('SUBSCRIBE', {}, 6000, 'NOTIFICATION_CREATE').catch((e) => { this.noteError = e.message; });
        this.setSettings(await this.request('GET_VOICE_SETTINGS'));
        await this.refreshChannel();
        this.watchReady = true;
        clearTimeout(this.watchTimer);
      } catch (e) {
        const setup = /bağlı değil:|izni/.test(e.message); // not set up yet: no use asking often
        this.setVoice({ state: setup ? 'setup' : 'closed' });
        if (this.watching) this.retryWatch(setup ? 60000 : 10000);
      } finally {
        this.watchRun = null;
      }
    })();
    return this.watchRun;
  }

  queueRefresh() {
    this.refreshing = this.refreshing.then(() => this.refreshChannel()).catch(() => {});
  }

  async refreshChannel() {
    const ch = await this.request('GET_SELECTED_VOICE_CHANNEL');
    const id = (ch && ch.id) || null;
    if (this.subscribed && this.subscribed !== id) {
      const old = this.subscribed;
      this.subscribed = null;
      for (const evt of CHANNEL_EVENTS) this.request('UNSUBSCRIBE', { channel_id: old }, 6000, evt).catch(() => {});
    }
    this.members = new Map();
    if (!id) { this.channel = null; this.setVoice({ state: 'none' }); return; }
    if (this.subscribed !== id) {
      for (const evt of CHANNEL_EVENTS) await this.request('SUBSCRIBE', { channel_id: id }, 6000, evt);
      this.subscribed = id;
    }
    let guild = '';
    if (ch.guild_id) {
      guild = this.guildNames.get(ch.guild_id) || '';
      if (!guild) {
        try { guild = ((await this.request('GET_GUILD', { guild_id: ch.guild_id })) || {}).name || ''; } catch (e) { /* the channel name is enough */ }
        if (guild) this.guildNames.set(ch.guild_id, guild);
      }
    }
    this.channel = { id, name: ch.name || (ch.guild_id ? '' : 'Özel arama'), guild };
    for (const vs of ch.voice_states || []) this.upsert(vs);
    this.emitVoice();
  }

  upsert(vs) {
    const u = (vs && vs.user) || {};
    if (!u.id) return;
    const old = this.members.get(u.id);
    const st = vs.voice_state || {};
    this.members.set(u.id, {
      id: u.id,
      name: vs.nick || u.global_name || u.username || '',
      avatar: avatarUrl(u),
      muted: !!(st.self_mute || st.mute || st.suppress),
      deaf: !!(st.self_deaf || st.deaf),
      speaking: old ? old.speaking : false,
    });
  }

  onEvent(evt, data) {
    switch (evt) {
      case 'NOTIFICATION_CREATE':
        if (this.getConfig().notify) this.emit('note', { title: String(data.title || 'Discord'), text: String(data.body || '') });
        break;
      case 'VOICE_CHANNEL_SELECT': this.queueRefresh(); break;
      case 'VOICE_SETTINGS_UPDATE': this.setSettings(data); break;
      case 'VOICE_STATE_CREATE':
      case 'VOICE_STATE_UPDATE': this.upsert(data); this.emitVoice(); break;
      case 'VOICE_STATE_DELETE': if (data.user) this.members.delete(data.user.id); this.emitVoice(); break;
      case 'SPEAKING_START':
      case 'SPEAKING_STOP': {
        const m = this.members.get(data.user_id);
        if (m) { m.speaking = evt === 'SPEAKING_START'; this.emitVoice(); }
        break;
      }
      default: break;
    }
  }

  setSettings(d) {
    if (!d) return;
    const s = { mute: !!d.mute, deaf: !!d.deaf };
    if (this.settings && this.settings.mute === s.mute && this.settings.deaf === s.deaf) return;
    this.settings = s;
    this.emit('settings', s);
  }

  // talking starts and stops many times a second: one message for the panel at most every 120 ms
  emitVoice() {
    if (this.voiceTimer) return;
    this.voiceTimer = setTimeout(() => {
      this.voiceTimer = null;
      if (!this.channel) return;
      const members = [...this.members.values()].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
      this.setVoice({ state: 'in', guild: this.channel.guild, channel: this.channel.name, members });
    }, 120);
  }

  setVoice(v) {
    this.voice = v;
    this.emit('voice', v);
  }

  async run(a) {
    try {
      await this.ensure();
      switch (a.do) {
        case 'join': return await this.join(a.channel);
        case 'leave': return await this.request('SELECT_VOICE_CHANNEL', { channel_id: null });
        case 'mute': return await this.setVoice('mute', a.state);
        case 'deaf': return await this.setVoice('deaf', a.state);
        default: throw new Error('bilinmeyen Discord işi');
      }
    } catch (e) {
      if (/kapandı|kapattı/.test(e.message)) this.close(); // Discord restarted: the next press connects again
      throw e;
    }
  }
}

module.exports = { Discord, REDIRECT, SCOPES };
