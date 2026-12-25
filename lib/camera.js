'use strict';
// Pictures of an IP camera for the tablet: an address that gives one JPEG at a time, an MJPEG stream, or RTSP when the
// ffmpeg program is on this PC. A camera is only asked while somebody looks at its tile.
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');

const REST = 10000;       // nobody asked for this long: the camera is left alone
const FRAME_WAIT = 8000;
const MAX = 4 * 1024 * 1024;

const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const home = (host) => /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[?f[cde])/i.test(host) || !host.includes('.') || /\.(local|lan|home)$/i.test(host);

/** The Authorization header for a camera that asked with `ask` (Basic or Digest). */
function answer(ask, user, pass, method, path) {
  if (!/^digest/i.test(ask)) return 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64');
  const get = (k) => { const m = new RegExp(`\\b${k}="?([^",]+)"?`, 'i').exec(ask); return m ? m[1] : ''; };
  const realm = get('realm'), nonce = get('nonce'), opaque = get('opaque');
  const qop = /\bqop="?[^"]*\bauth\b/i.test(ask) ? 'auth' : '';
  const cnonce = crypto.randomBytes(8).toString('hex');
  const ha1 = md5(`${user}:${realm}:${pass}`), ha2 = md5(`${method}:${path}`);
  const response = qop ? md5(`${ha1}:${nonce}:00000001:${cnonce}:auth:${ha2}`) : md5(`${ha1}:${nonce}:${ha2}`);
  return `Digest username="${user}", realm="${realm}", nonce="${nonce}", uri="${path}", response="${response}"` +
    (opaque ? `, opaque="${opaque}"` : '') + (qop ? `, qop=auth, nc=00000001, cnonce="${cnonce}"` : '');
}

/** Opens an address, answering the camera's question for a name and password. Gives the response (status 200). */
function open(address, onReq, header, hops = 0) {
  const u = new URL(address);
  const user = decodeURIComponent(u.username), pass = decodeURIComponent(u.password);
  const path = u.pathname + u.search;
  return new Promise((resolve, reject) => {
    const req = (u.protocol === 'https:' ? https : http).get({
      hostname: u.hostname.replace(/^\[|\]$/g, ''), port: u.port || undefined, path, timeout: 8000,
      headers: Object.assign({ 'User-Agent': 'Control-Deck', Accept: 'image/jpeg, multipart/x-mixed-replace, */*' }, header ? { Authorization: header } : {}),
      rejectUnauthorized: !home(u.hostname), // cameras at home sign their own certificate
    }, (res) => {
      const ask = res.headers['www-authenticate'];
      if (res.statusCode === 401 && ask && user && !header) {
        res.resume();
        resolve(open(address, onReq, answer(ask, user, pass, 'GET', path), hops));
      } else if ([301, 302, 307, 308].includes(res.statusCode) && res.headers.location && hops < 3) {
        res.resume();
        const to = new URL(res.headers.location, u);
        if (to.host === u.host) { to.username = u.username; to.password = u.password; }
        resolve(open(to.href, onReq, '', hops + 1));
      } else if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(res.statusCode === 401 || res.statusCode === 403 ? 'Kamera adı ya da şifresi yanlış' : `Kamera ${res.statusCode} yanıtı verdi`));
      } else resolve(res);
    });
    onReq(req);
    req.on('timeout', () => req.destroy(new Error('Kamera yanıt vermiyor')));
    req.on('error', (e) => reject(e.code ? new Error('Kameraya ulaşılamadı (' + e.code + ')') : e));
  });
}

/** Cuts a multipart stream (or bare JPEGs one after another) into pictures. */
class Cutter {
  constructor(onPicture) { this.onPicture = onPicture; this.buf = Buffer.alloc(0); }

  push(chunk) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
    for (;;) {
      const start = this.buf.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
      if (start < 0) { if (this.buf.length > 65536) this.buf = this.buf.subarray(-2048); return; }
      // the length the camera wrote above the picture; without one: up to the end mark followed by a new part
      const head = this.buf.subarray(Math.max(0, start - 1024), start).toString('latin1');
      const len = /content-length:\s*(\d+)[^\n]*\r?\n(?:[\w-]+:[^\n]*\n)*\r?\n$/i.exec(head);
      let end;
      if (len) end = start + Number(len[1]);
      else {
        end = this.buf.indexOf(Buffer.from([0xff, 0xd9]), start + 2);
        if (end >= 0) end += 2;
      }
      if (end < 0 || end > this.buf.length) {
        if (this.buf.length > MAX) this.buf = Buffer.alloc(0);
        return;
      }
      this.onPicture(Buffer.from(this.buf.subarray(start, end)));
      this.buf = this.buf.subarray(end);
    }
  }
}

let ffmpegAt; // undefined: not looked for yet
function findFfmpeg() {
  if (ffmpegAt !== undefined) return Promise.resolve(ffmpegAt);
  return new Promise((ok) => execFile('where.exe', ['ffmpeg'], { windowsHide: true, timeout: 5000 }, (err, out) => {
    const p = err ? '' : String(out).split(/\r?\n/)[0].trim();
    if (p) ffmpegAt = p; // not there: looked for again next time, it may be installed meanwhile
    ok(p);
  }));
}

class Cameras {
  constructor() { this.cams = new Map(); } // address -> { n, buf, error, at, wait, end }

  /** The picture after number `after`: { n, buf }. */
  async frame(url, after) {
    let c = this.cams.get(url);
    if (!c) {
      c = { n: 0, buf: null, error: '', at: 0, wait: [], end: () => {}, over: false };
      this.cams.set(url, c);
      this.run(url, c);
    }
    c.at = Date.now();
    if (c.error && !c.buf) throw new Error(c.error);
    if (c.n <= after || !c.buf) await new Promise((ok) => { const t = setTimeout(ok, FRAME_WAIT); c.wait.push(() => { clearTimeout(t); ok(); }); });
    c.at = Date.now();
    if (c.error) throw new Error(c.error);
    if (!c.buf) throw new Error('Kameradan görüntü gelmedi');
    return { n: c.n, buf: c.buf };
  }

  got(c, buf) {
    c.n++;
    c.buf = buf;
    c.error = '';
    this.wake(c);
  }

  wake(c) { const w = c.wait; c.wait = []; for (const fn of w) fn(); }

  /** Keeps the pictures coming until nobody asks any more; after a break it tries again. */
  async run(url, c) {
    const watch = setInterval(() => { if (Date.now() - c.at > REST) { c.over = true; c.end(); } }, 1000);
    if (watch.unref) watch.unref();
    while (!c.over) {
      try {
        if (/^rtsps?:/i.test(url)) await this.rtsp(url, c);
        else await this.http(url, c);
      } catch (e) {
        c.error = e.message;
        c.buf = null;
        this.wake(c);
      }
      if (!c.over) await new Promise((ok) => setTimeout(ok, c.error ? 3000 : 0));
    }
    clearInterval(watch);
    this.wake(c);
    if (this.cams.get(url) === c) this.cams.delete(url);
  }

  async http(url, c) {
    const res = await open(url, (req) => { c.end = () => req.destroy(); });
    const type = String(res.headers['content-type'] || '');
    if (/^(text|application\/(json|xml|xhtml))/i.test(type)) { res.destroy(); throw new Error('Bu adres resim değil, web sayfası veriyor (kameranın "snapshot" ya da "mjpeg" adresi gerekli)'); }
    if (/multipart/i.test(type)) {
      const cut = new Cutter((b) => this.got(c, b));
      res.setTimeout(15000, () => res.destroy(new Error('Kamera sustu')));
      for await (const chunk of res) cut.push(chunk);
      if (!c.over) throw new Error('Kamera bağlantısı kapandı');
      return;
    }
    const parts = [];
    let size = 0;
    for await (const chunk of res) { size += chunk.length; if (size > MAX) throw new Error('Kameranın resmi çok büyük'); parts.push(chunk); }
    const buf = Buffer.concat(parts);
    if (!(buf[0] === 0xff && buf[1] === 0xd8) && !(buf[0] === 0x89 && buf[1] === 0x50)) throw new Error('Kameranın verdiği şey bir resim değil');
    this.got(c, buf);
    await new Promise((ok) => setTimeout(ok, 400)); // one picture at a time: about twice a second
  }

  async rtsp(url, c) {
    const exe = await findFfmpeg();
    if (!exe) throw new Error('rtsp:// adresi için bu bilgisayarda ffmpeg kurulu olmalı (winget install ffmpeg). Kameranın http:// resim adresi varsa onu yaz');
    if (c.over) return;
    await new Promise((ok, no) => {
      const p = spawn(exe, ['-hide_banner', '-loglevel', 'error', '-rtsp_transport', 'tcp', '-i', url, '-an', '-vf', "fps=6,scale='min(1280,iw)':-2", '-q:v', '6', '-f', 'mpjpeg', 'pipe:1'],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      let err = '';
      const cut = new Cutter((b) => this.got(c, b));
      c.end = () => p.kill();
      p.stdout.on('data', (d) => cut.push(d));
      p.stderr.on('data', (d) => { err = (err + d).slice(-500); });
      p.on('error', no);
      p.on('exit', () => { if (c.over) ok(); else no(new Error(/401|unauthor/i.test(err) ? 'Kamera adı ya da şifresi yanlış' : 'Kamera yayını açılamadı')); });
    });
  }

  stop() { for (const c of this.cams.values()) { c.over = true; c.end(); this.wake(c); } this.cams.clear(); }
}

module.exports = { Cameras, Cutter, answer };
