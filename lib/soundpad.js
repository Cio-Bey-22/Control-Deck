'use strict';
// Soundpad (leppsoft.com/soundpad) through its remote control: a named pipe Soundpad opens while it runs.
// Commands are text like "DoPlaySound(5)"; answers are "R-200" (done) or an XML list. Works on the "All sounds" list.
const net = require('net');

const PIPE = '\\\\.\\pipe\\sp_remote_control';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function unxml(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : all;
    }
    return ENTITIES[e.toLowerCase()] || all;
  });
}

/** The sounds in an answer of GetSoundlist(): [{ index, title, artist, file, duration }]. */
function parseSoundlist(xml) {
  const out = [];
  const re = /<Sound\s([^>]*?)\/?>/g;
  let m;
  while ((m = re.exec(xml))) {
    const a = {};
    const attr = /([\w:-]+)="([^"]*)"/g;
    let p;
    while ((p = attr.exec(m[1]))) a[p[1]] = unxml(p[2]);
    const index = parseInt(a.index, 10);
    if (!index) continue;
    out.push({ index, title: a.title || '', artist: a.artist || '', file: a.url || '', duration: a.duration || '' });
  }
  return out;
}

class Soundpad {
  constructor(pipe = PIPE) {
    this.pipe = pipe;
    this.queue = Promise.resolve(); // one command at a time: Soundpad answers one client at a time
  }

  send(command, isList = false) {
    const run = () => new Promise((resolve, reject) => {
      const chunks = [];
      let idle = null;
      let done = false;
      const sock = net.connect(this.pipe);
      const finish = (err) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        clearTimeout(idle);
        sock.destroy();
        if (err) reject(err);
        else resolve(Buffer.concat(chunks).toString('utf8').replace(/\0+$/, '').trim());
      };
      const timer = setTimeout(() => finish(new Error('Soundpad yanıt vermedi')), 4000);
      sock.on('connect', () => sock.write(command));
      sock.on('data', (c) => {
        chunks.push(c);
        clearTimeout(idle);
        const text = Buffer.concat(chunks).toString('utf8').trim();
        if (isList ? /<\/Soundlist>\s*$/i.test(text) || /^R-\d+/.test(text) : true) {
          // the answer is one message; a short wait in case it came in pieces
          idle = setTimeout(() => finish(), isList ? 20 : 60);
        }
      });
      sock.on('end', () => finish());
      sock.on('error', (e) => {
        finish(e.code === 'ENOENT'
          ? new Error('Soundpad açık değil (ya da bu sürümde uzaktan kontrol yok)')
          : new Error('Soundpad: ' + e.message));
      });
    });
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => {});
    return p;
  }

  async command(command) {
    const answer = await this.send(command);
    if (!/^R-2\d\d/.test(answer)) throw new Error('Soundpad bunu yapamadı (' + (answer || 'yanıt yok') + ')');
    return answer;
  }

  async list() {
    const answer = await this.send('GetSoundlist()', true);
    if (/^R-\d+/.test(answer) && !/<Soundlist/i.test(answer)) throw new Error('Soundpad ses listesini vermedi (' + answer + ')');
    return parseSoundlist(answer);
  }

  /** Plays a sound found by its file, then its name, then its place in the list (the place changes when sounds are added). */
  async play(a) {
    let index = a.index || 0;
    if (a.file || a.title) {
      const sounds = await this.list();
      const low = (s) => String(s || '').toLowerCase();
      const hit = (a.file && sounds.find((s) => low(s.file) === low(a.file)))
        || (a.title && sounds.find((s) => s.title === a.title))
        || (a.title && sounds.find((s) => low(s.title) === low(a.title)));
      if (hit) index = hit.index;
      else if (!index) throw new Error(`Soundpad'de "${a.title || a.file}" bulunamadı`);
    }
    if (!index) throw new Error('Hangi sesin çalınacağı seçilmemiş');
    const cmd = a.to === 'speakers' ? `DoPlaySound(${index},true,false)`
      : a.to === 'mic' ? `DoPlaySound(${index},false,true)`
        : `DoPlaySound(${index})`;
    return this.command(cmd);
  }

  run(a) {
    switch (a.do) {
      case 'play': return this.play(a);
      case 'stop': return this.command('DoStopSound()');
      case 'pause': return this.command('DoTogglePause()');
      case 'random': return this.command('DoPlayRandomSound()');
      default: throw new Error('bilinmeyen Soundpad işi');
    }
  }
}

module.exports = { Soundpad, parseSoundlist, PIPE };
