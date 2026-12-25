'use strict';
// Bridge to helper/deck-helper.ps1: one long-running PowerShell that sends keys, starts apps and handles sound.
const { spawn } = require('child_process');
const readline = require('readline');
const path = require('path');
const { log } = require('./log');

// In the installed app the script sits next to app.asar (PowerShell cannot read inside the archive).
const SCRIPT = path.join(__dirname, '..', 'helper', 'deck-helper.ps1')
  .replace(/([\\/])app\.asar([\\/])/, '$1app.asar.unpacked$2');

const CLOSING = 'Control Deck kapanıyor';

class Helper {
  constructor() {
    this.proc = null;
    this.ready = null;
    this.pending = new Map();
    this.nextId = 1;
    this.crashes = [];
    this.stopping = false;
  }

  start() {
    if (this.stopping) { // the app is closing: no new PowerShell for a late question
      this.ready = Promise.reject(new Error(CLOSING));
      this.ready.catch(() => {});
      return;
    }
    if (process.platform !== 'win32') {
      this.ready = Promise.reject(new Error('Klavye ve uygulama eylemleri şimdilik sadece Windows\'ta çalışıyor'));
      this.ready.catch(() => {});
      return;
    }
    const proc = spawn('powershell.exe',
      ['-NoProfile', '-NoLogo', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    this.proc = proc;

    let markReady, markFailed;
    this.ready = new Promise((resolve, reject) => { markReady = resolve; markFailed = reject; });
    this.ready.catch(() => {});

    let stderr = '';
    proc.stderr.on('data', (d) => { stderr = (stderr + d).slice(-4000); });

    readline.createInterface({ input: proc.stdout }).on('line', (raw) => {
      const line = raw.trim();
      if (line === 'ready') { markReady(); return; }
      const [id, status, msg] = line.split(' ');
      const p = this.pending.get(id);
      if (!p) return;
      this.pending.delete(id);
      clearTimeout(p.timer);
      const text = msg ? Buffer.from(msg, 'base64').toString('utf8') : '';
      if (status !== 'ok') { p.reject(new Error(explain(text))); return; }
      let data;
      try { data = text ? JSON.parse(text) : undefined; } catch (e) { p.reject(new Error('Yardımcı süreçten bozuk yanıt')); return; }
      p.resolve(data);
    });

    // the process went away while a command was on its way: 'exit' below tells everyone who waits
    proc.stdin.on('error', () => {});
    proc.on('error', (e) => markFailed(new Error('PowerShell başlatılamadı: ' + e.message)));
    proc.on('exit', (code) => {
      const detail = stderr.trim().split(/\r?\n/).slice(-3).join(' ');
      const err = new Error('Yardımcı süreç kapandı' + (detail ? ': ' + detail : ''));
      markFailed(err);
      for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(err); }
      this.pending.clear();
      if (this.proc === proc) this.proc = null;
      if (this.stopping) return;
      log(`${err.message} (çıkış kodu ${code})`);
      const now = Date.now();
      this.crashes = this.crashes.filter((t) => now - t < 60000);
      this.crashes.push(now);
      if (this.crashes.length > 5) {
        log('Yardımcı süreç üst üste kapandı; bir sonraki butona basılınca yeniden denenecek.');
        return;
      }
      setTimeout(() => { if (!this.proc && !this.stopping) this.start(); }, 1000);
    });
  }

  async send(cmd, timeoutMs = 10000) {
    if (this.stopping) throw new Error(CLOSING);
    if (!this.proc) this.start();
    await this.ready;
    const proc = this.proc;
    if (!proc || !proc.stdin.writable) throw new Error(this.stopping ? CLOSING : 'Yardımcı süreç çalışmıyor');
    const id = String(this.nextId++);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('Yardımcı süreç yanıt vermedi'));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      proc.stdin.write(id + ' ' + Buffer.from(JSON.stringify(cmd), 'utf8').toString('base64') + '\n');
    });
  }

  stop() {
    this.stopping = true;
    if (this.proc) this.proc.stdin.end(); // what was written before still gets through
  }
}

function explain(msg) {
  if (/^SendInput 0\//.test(msg)) return 'Tuşlar gönderilemedi (bilgisayar kilitli olabilir)';
  // the helper file is ASCII-only, so it answers in short codes
  if (msg === 'no-device') return 'Ses aygıtı bulunamadı (bağlı değil ya da adı değişmiş)';
  if (msg === 'no-mic') return 'Bilgisayarda mikrofon bulunamadı';
  if (msg === 'no-app') return 'Bu program şu an açık değil ya da hiç ses çıkarmadı';
  if (msg === 'no-balance') return 'Bu ses çıkışı tek kanallı, sağ-sol dengesi yok';
  if (msg === 'no-route') return 'Bu Windows sürümü programlara ayrı ses çıkışı seçtirmiyor';
  if (msg === 'no-window') return 'Pencere kapanmış';
  if (msg === 'no-move') return 'Bu program penceresinin taşınmasına izin vermiyor (yönetici olarak çalışıyor olabilir)';
  if (msg === 'minimized') return 'Pencere küçültülmüş. Açmak için dokun';
  if (msg === 'covered') return 'Bu nokta başka bir pencerenin altında';
  if (msg === 'no-layout') return 'Bu düzendeki programların hiçbiri açık değil';
  if (msg === 'no-display') return 'Bu ekran ayarı şu an uygulanamıyor (monitör bağlı olmayabilir)';
  if (msg === 'no-hibernate') return 'Hazırda bekletme bu bilgisayarda kapalı (yönetici olarak "powercfg /hibernate on" ile açılır)';
  if (msg === 'no-media') return 'Şu an çalan bir şey yok';
  if (msg === 'media-refused') return 'Oynatıcı bunu yapmaya izin vermiyor';
  if (msg === 'no-bright') return 'Bu monitörün parlaklığı bilgisayardan ayarlanamıyor (monitörün menüsünde DDC/CI kapalı olabilir)';
  if (msg === 'clip-busy') return 'Pano şu an başka bir program tarafından kullanılıyor, tekrar dene';
  if (msg === 'lock-failed') return 'Bilgisayar kilitlenemedi';
  const startFailed = /^This command cannot be run due to the error: (.*)$/.exec(msg);
  if (startFailed) return 'Açılamadı: ' + startFailed[1];
  return msg || 'Bilinmeyen hata';
}

module.exports = { Helper };
