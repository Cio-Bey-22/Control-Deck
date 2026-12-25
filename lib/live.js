'use strict';
// Live things the panel shows besides system info: what is playing now (with its cover), the sound state the
// two-state buttons follow (microphone muted, default playback / recording device), and for the sound tiles every
// sound device and program with its volume, and how loud the microphone is.
// Asked from a second PowerShell helper every 1.5 seconds, only while someone looks at a tile or button that needs it.
const { EventEmitter } = require('events');

const INTERVAL = 1500;
const METER_INTERVAL = 250; // the microphone's "speaking" light has to follow the voice
const LEVEL_INTERVAL = 200; // the moving bars in the sound tiles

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
    this.needs = { media: false, audio: false, mixer: false, meter: false, levels: false };
    this.active = false;
    this.timer = null;
    this.meterTimer = null;
    this.levelTimer = null;
    this.busy = false;
    this.meterBusy = false;
    this.levelBusy = false;
    this.media = null;     // what the media tiles show
    this.cover = null;     // { id, buf, type }
    this.mediaKey = '';
    this.coverTries = 0;
    this.source = '';      // the player chosen on the panel (its app id); '' = whatever is playing
    this.sources = [];     // app ids of every open player
    this.audio = null;     // { mic, output: {id, name}, input: {id, name} }
    this.hideApp = () => ''; // a program that stays out of the mixer: Control Deck itself while it plays nothing
    this.mixer = null;     // { outputs: [{id, name, default, volume, muted}], inputs: [...], apps: [{app, title, volume, muted}] }
    this.meter = null;     // { peak: 0-100 } of the default microphone
    this.levels = null;    // { out: { device id: 0-100 }, app: { program: 0-100 } }
    this.coverCount = 0;
    this.failures = 0;
  }

  setNeeds(needs) {
    this.needs = { media: !!needs.media, audio: !!needs.audio, mixer: !!needs.mixer, meter: !!needs.meter, levels: !!needs.levels };
    this.sync();
  }

  setActive(on) {
    this.active = !!on;
    this.sync();
  }

  sync() {
    const n = this.needs;
    const run = this.active && (n.media || n.audio || n.mixer);
    if (run && !this.timer) {
      this.timer = setInterval(() => this.tick(), INTERVAL);
      this.tick();
    } else if (!run && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    const meter = this.active && n.meter;
    if (meter && !this.meterTimer) this.meterTimer = setInterval(() => this.pollMeter(), METER_INTERVAL);
    else if (!meter && this.meterTimer) {
      clearInterval(this.meterTimer);
      this.meterTimer = null;
    }
    const levels = this.active && n.levels;
    if (levels && !this.levelTimer) this.levelTimer = setInterval(() => this.pollLevels(), LEVEL_INTERVAL);
    else if (!levels && this.levelTimer) {
      clearInterval(this.levelTimer);
      this.levelTimer = null;
    }
  }

  /** Ask again right away (after a button changed the sound). */
  poke() {
    if (this.timer) setTimeout(() => this.tick(), 150);
  }

  stop() {
    this.active = false;
    this.again = false;
    clearInterval(this.timer);
    clearInterval(this.meterTimer);
    clearInterval(this.levelTimer);
    this.timer = null;
    this.meterTimer = null;
    this.levelTimer = null;
  }

  async tick() {
    if (this.busy) { this.again = true; return; }
    this.busy = true;
    try {
      if (this.needs.media) await this.pollMedia();
      // the sound tiles' list tells the two-state buttons everything they need too
      if (this.needs.mixer) await this.pollMixer();
      else if (this.needs.audio) await this.pollAudio();
      this.failures = 0;
    } catch (e) {
      // the helper restarts by itself; a few misses in a row clear the tile instead of showing old news
      if (++this.failures === 3 && this.needs.media) this.setMedia({ none: true });
    } finally {
      this.busy = false;
    }
    // a poke while asking: ask once more, so a change made just now is not missed
    if (this.again) { this.again = false; setTimeout(() => this.tick(), 50); }
  }

  async pollMedia() {
    // the cover is fetched for the first polls of a new song: some players hand out the new picture a moment late
    const known = this.coverTries > 0 ? '' : this.mediaKey;
    const r = await this.helper.send({ cmd: 'nowplaying', known, want: this.source }, 6000);
    this.sources = (r && r.sources) || [];
    if (this.source && !this.sources.includes(this.source)) this.source = ''; // the chosen player was closed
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
      seek: !!r.seek,
      shuffle: typeof r.shuffle === 'boolean' ? r.shuffle : null, // null: this player has no shuffle
      repeat: { None: 'off', List: 'all', Track: 'one' }[r.repeat] || null,
      players: this.sources.length,
      chosen: !!this.source,
    });
  }

  /** What the buttons of the media remote do: toggle, next, prev, seek (seconds), shuffle, repeat, source (the next player). */
  async mediaDo(op, value) {
    if (op === 'source') {
      // auto -> 1st player -> 2nd ... -> auto
      const at = this.sources.indexOf(this.source);
      this.source = this.sources[at + 1] || '';
      this.mediaKey = '';
      this.coverTries = 0;
    } else {
      await this.helper.send({ cmd: 'mediactl', op, want: this.source, value: Number(value) || 0 }, 8000);
    }
    this.poke();
    setTimeout(() => { if (this.timer) this.tick(); }, 700); // some players tell their new song a moment later
  }

  setMedia(m) {
    const old = this.media;
    m.at = Date.now();
    // a new message when something visible changed, or the position jumped (not just moved on by itself)
    let same = !!old && ['none', 'app', 'title', 'artist', 'playing', 'dur', 'cover', 'seek', 'shuffle', 'repeat', 'players', 'chosen'].every((k) => old[k] === m[k]);
    if (same && !m.none) {
      const expected = old.pos + (old.playing ? (m.at - old.at) / 1000 : 0);
      if (Math.abs(expected - m.pos) > 2.5) same = false;
    }
    if (same) return;
    this.media = m;
    this.emit('media', m);
  }

  async pollAudio() {
    this.setAudio(await this.helper.send({ cmd: 'audio', op: 'state' }, 6000));
  }

  setAudio(st) {
    if (JSON.stringify(st) === JSON.stringify(this.audio)) return;
    this.audio = st;
    this.emit('audio', st);
  }

  async pollMixer() {
    const r = await this.helper.send({ cmd: 'audio', op: 'snapshot' }, 8000);
    if (!r || !Array.isArray(r.outputs)) return;
    const mixer = {
      outputs: r.outputs || [],
      inputs: r.inputs || [],
      // a name people know: "Spotify" rather than "Spotify.exe"'s description, and sorted the same way every time
      apps: (r.apps || []).filter((a) => String(a.app).toLowerCase() !== this.hideApp()).map((a) => ({ app: a.app, title: a.title || appName(a.app), volume: a.volume, muted: !!a.muted }))
        .sort((a, b) => a.title.localeCompare(b.title, 'tr')),
    };
    const pick = (list) => { const d = list.find((x) => x.default); return d ? { id: d.id, name: d.name } : null; };
    const input = mixer.inputs.find((x) => x.default);
    this.setAudio({ mic: input ? !!input.muted : null, output: pick(mixer.outputs), input: pick(mixer.inputs) });
    if (JSON.stringify(mixer) === JSON.stringify(this.mixer)) return;
    this.mixer = mixer;
    this.emit('mixer', mixer);
  }

  async pollMeter() {
    if (this.meterBusy) return;
    this.meterBusy = true;
    try {
      const peak = Number(await this.helper.send({ cmd: 'audio', op: 'meter' }, 3000));
      // in steps of 5, so a quiet room does not send a message four times a second
      const step = peak < 0 ? -1 : Math.min(100, Math.round(peak / 5) * 5);
      if (!this.meter || this.meter.peak !== step) {
        this.meter = { peak: step };
        this.emit('meter', this.meter);
      }
    } catch (e) {
      // the next one in a quarter of a second
    } finally {
      this.meterBusy = false;
    }
  }

  async pollLevels() {
    if (this.levelBusy) return;
    this.levelBusy = true;
    try {
      const r = await this.helper.send({ cmd: 'audio', op: 'levels' }, 3000);
      // as the ear hears it (48 dB from nothing to full), in steps of 4; silence is left out, so a quiet PC sends nothing at all
      const heard = (v) => Math.round(Math.max(0, 1 + 20 * Math.log10(Math.max(v, 0.1) / 100) / 48) * 25) * 4;
      const few = (o) => { const out = {}; for (const k of Object.keys(o || {})) { const v = heard(o[k]); if (v) out[k] = v; } return out; };
      const next = { out: few(r && r.out), app: few(r && r.app) };
      if (JSON.stringify(next) !== JSON.stringify(this.levels)) { this.levels = next; this.emit('levels', next); }
    } catch (e) {
      // the next one in a moment
    } finally {
      this.levelBusy = false;
    }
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
