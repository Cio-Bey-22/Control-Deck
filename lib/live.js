'use strict';
// Live things the panel shows besides system info: what is playing now (with its cover), and the sound state the
// two-state buttons follow (microphone muted, default playback / recording device).
// Asked from a second PowerShell helper every 1.5 seconds, only while someone looks at a tile or button that needs it.
const { EventEmitter } = require('events');

const INTERVAL = 1500;

// "Spotify.exe", "MSEdge", "Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic" -> a name people know
const APP_NAMES = {
  spotify: 'Spotify', chrome: 'Chrome', msedge: 'Edge', brave: 'Brave', opera: 'Opera', firefox: 'Firefox',
  '308046b0af4a39cb': 'Firefox', vlc: 'VLC', zunemusic: 'Medya Oynatıcı', 'microsoft.media.player': 'Medya Oynatıcı',
  applemusic: 'Apple Music', itunes: 'iTunes', deezer: 'Deezer', tidal: 'TIDAL', youtubemusic: 'YouTube Music',
  discord: 'Discord', foobar2000: 'foobar2000', aimp: 'AIMP',
};
function appName(id) {
  let s = String(id || '');
  s = s.split('!').pop().split('\\').pop().replace(/\.exe$/i, '');
  const key = s.toLowerCase().replace(/^microsoft\./, '');
  for (const k of Object.keys(APP_NAMES)) if (key === k || key.startsWith(k)) return APP_NAMES[k];
  return s.replace(/_[a-z0-9]{13}$/i, '').replace(/^Microsoft\./, '');
}

class Live extends EventEmitter {
  /** helper: a Helper of its own, so asking does not hold up key presses. */
  constructor(helper) {
    super();
    this.helper = helper;
    this.needs = { media: false, audio: false };
    this.active = false;
    this.timer = null;
    this.busy = false;
    this.media = null;     // what the media tiles show
    this.cover = null;     // { id, buf, type }
    this.mediaKey = '';
    this.coverTries = 0;
    this.audio = null;     // { mic, output: {id, name}, input: {id, name} }
    this.coverCount = 0;
    this.failures = 0;
  }

  setNeeds(needs) {
    this.needs = { media: !!needs.media, audio: !!needs.audio };
    this.sync();
  }

  setActive(on) {
    this.active = !!on;
    this.sync();
  }

  sync() {
    const run = this.active && (this.needs.media || this.needs.audio);
    if (run && !this.timer) {
      this.timer = setInterval(() => this.tick(), INTERVAL);
      this.tick();
    } else if (!run && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Ask again right away (after a button changed the sound). */
  poke() {
    if (this.timer) setTimeout(() => this.tick(), 150);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }

  async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      if (this.needs.media) await this.pollMedia();
      if (this.needs.audio) await this.pollAudio();
      this.failures = 0;
    } catch (e) {
      // the helper restarts by itself; a few misses in a row clear the tile instead of showing old news
      if (++this.failures === 3 && this.needs.media) this.setMedia({ none: true });
    } finally {
      this.busy = false;
    }
  }

  async pollMedia() {
    // the cover is fetched for the first polls of a new song: some players hand out the new picture a moment late
    const known = this.coverTries > 0 ? '' : this.mediaKey;
    const r = await this.helper.send({ cmd: 'nowplaying', known }, 6000);
    if (!r || r.none || (!r.title && !r.artist)) { this.mediaKey = ''; this.setMedia({ none: true }); return; }
    if (r.key !== this.mediaKey) {
      this.mediaKey = r.key;
      this.coverTries = 3;
      this.cover = null;
    } else if (this.coverTries > 0) this.coverTries--;
    if (r.cover) {
      const buf = Buffer.from(r.cover, 'base64');
      if (!this.cover || !buf.equals(this.cover.buf)) this.cover = { id: ++this.coverCount, buf, type: imageType(buf) };
    }
    this.setMedia({
      app: appName(r.app),
      title: r.title || '',
      artist: r.artist || '',
      album: r.album || '',
      playing: !!r.playing,
      pos: Number(r.pos) || 0,
      dur: Number(r.dur) || 0,
      cover: this.cover ? this.cover.id : 0,
    });
  }

  setMedia(m) {
    const old = this.media;
    m.at = Date.now();
    // a new message when something visible changed, or the position jumped (not just moved on by itself)
    let same = !!old && ['none', 'app', 'title', 'artist', 'playing', 'dur', 'cover'].every((k) => old[k] === m[k]);
    if (same && !m.none) {
      const expected = old.pos + (old.playing ? (m.at - old.at) / 1000 : 0);
      if (Math.abs(expected - m.pos) > 2.5) same = false;
    }
    if (same) return;
    this.media = m;
    this.emit('media', m);
  }

  async pollAudio() {
    const st = await this.helper.send({ cmd: 'audio', op: 'state' }, 6000);
    if (JSON.stringify(st) === JSON.stringify(this.audio)) return;
    this.audio = st;
    this.emit('audio', st);
  }
}

function imageType(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf[0] === 0x47 && buf[1] === 0x49) return 'image/gif';
  if (buf[8] === 0x57 && buf[9] === 0x45) return 'image/webp';
  return 'application/octet-stream';
}

module.exports = { Live, appName };
