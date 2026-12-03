'use strict';
// Minimal obs-websocket v5 client (OBS 28+: Araçlar → WebSocket Sunucu Ayarları). Connects on the first OBS button.
const crypto = require('crypto');

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('base64');

class Obs {
  constructor(getSettings) {
    this.getSettings = getSettings;
    this.ws = null;
    this.ready = null;
    this.pending = new Map();
    this.nextId = 1;
  }

  connect() {
    if (this.ready) return this.ready;
    if (typeof WebSocket === 'undefined') return Promise.reject(new Error('OBS butonları için Node.js 22 veya üstü gerekli'));
    const cfg = this.getSettings().obs || {};
    const url = cfg.url || 'ws://127.0.0.1:4455';

    let ws;
    try {
      ws = new WebSocket(url, 'obswebsocket.json');
    } catch (e) {
      return Promise.reject(new Error('OBS adresi geçersiz: ' + url));
    }
    this.ws = ws;
    let identified = false;

    this.ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('OBS yanıt vermedi'));
        try { ws.close(); } catch (e) { /* already closed */ }
      }, 3000);

      ws.addEventListener('message', (ev) => {
        let m;
        try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (m.op === 0) { // Hello
          const d = { rpcVersion: 1, eventSubscriptions: 0 };
          const auth = m.d && m.d.authentication;
          if (auth) {
            if (!cfg.password) {
              clearTimeout(timer);
              reject(new Error('OBS şifre istiyor: Control Deck → Ayarlar → OBS bölümüne şifreyi yaz'));
              ws.close();
              return;
            }
            d.authentication = sha256(sha256(cfg.password + auth.salt) + auth.challenge);
          }
          ws.send(JSON.stringify({ op: 1, d }));
        } else if (m.op === 2) { // Identified
          identified = true;
          clearTimeout(timer);
          resolve(ws);
        } else if (m.op === 7) { // RequestResponse
          const p = this.pending.get(m.d.requestId);
          if (!p) return;
          this.pending.delete(m.d.requestId);
          clearTimeout(p.timer);
          const st = m.d.requestStatus || {};
          if (st.result) p.resolve(m.d.responseData);
          else p.reject(new Error('OBS: ' + (st.comment || 'hata kodu ' + st.code)));
        }
      });

      ws.addEventListener('close', (ev) => {
        clearTimeout(timer);
        let err;
        if (ev.code === 4009) err = new Error('OBS şifresi yanlış (Control Deck → Ayarlar → OBS)');
        else if (!identified) err = new Error('OBS\'e bağlanılamadı. OBS açık mı, WebSocket sunucusu etkin mi?');
        else err = new Error('OBS bağlantısı kapandı');
        reject(err); // does nothing if it already connected
        for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(err); }
        this.pending.clear();
        if (this.ws === ws) { this.ws = null; this.ready = null; }
      });
      ws.addEventListener('error', () => { /* "close" follows and reports it */ });
    });
    this.ready.catch(() => {});
    return this.ready;
  }

  /** Drops the connection, so the next request connects with the current address and password. */
  reset() {
    const ws = this.ws;
    this.ws = null;
    this.ready = null;
    if (ws) { try { ws.close(); } catch (e) { /* already closed */ } }
  }

  async request(requestType, requestData) {
    const ws = await this.connect();
    const requestId = String(this.nextId++);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error('OBS yanıt vermedi'));
      }, 4000);
      this.pending.set(requestId, { resolve, reject, timer });
      ws.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
    });
  }
}

module.exports = { Obs };
