'use strict';
// Synced lyrics of the song that is playing, from LRCLIB (lrclib.net: free, no account).
// Only asked while a lyrics tile is on the panel; what is sent: the song's name, artist, album and length.
const BASE = 'https://lrclib.net/api/';
const KEEP = 40; // songs remembered while Control Deck runs

/** "[01:02.34] text" lines -> [{ t: seconds, x: text }] in order. A line can carry several times. */
function parseLrc(text) {
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const times = [];
    let rest = line;
    for (;;) {
      const m = /^\s*\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/.exec(rest);
      if (!m) break;
      times.push(Number(m[1]) * 60 + Number(m[2].replace(':', '.')));
      rest = rest.slice(m[0].length);
    }
    for (const t of times) out.push({ t: Math.round(t * 100) / 100, x: rest.trim() });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** A YouTube title ("Artist - Song (Official Video)") -> { artist, title } as a music site knows them. */
function cleanSong(artist, title) {
  let t = String(title || '')
    .replace(/[([][^)\]]*(official|video|audio|lyric|klip|clip|remaster|visuali[sz]er|sözleri|\bhd\b|\b4k\b|\bmv\b)[^)\]]*[)\]]/gi, '')
    .replace(/\s*[|｜].*$/, '')
    .replace(/\s*(official\s+)?(music\s+)?(video|audio|klip|lyrics?)\s*$/i, '')
    .trim();
  let a = String(artist || '').replace(/\s*-\s*Topic$/i, '').replace(/\s*(VEVO|Official)$/i, '').trim();
  const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(t);
  if (m) { a = m[1].trim(); t = m[2].trim(); }
  return { artist: a, title: t.replace(/\s+(feat|ft)\.?\s.*$/i, '').trim() };
}

class Lyrics {
  constructor(fetchFn) {
    this.fetch = fetchFn || ((url) => fetch(url, { headers: { 'User-Agent': 'ControlDeck' }, signal: AbortSignal.timeout(9000) }));
    this.cache = new Map(); // song -> { lines, plain } or { none: true }
  }

  async ask(pathname, params) {
    const r = await this.fetch(BASE + pathname + '?' + new URLSearchParams(params));
    if (r.status === 404) return null;
    if (!r.ok) throw new Error('Şarkı sözleri alınamadı (HTTP ' + r.status + ')');
    return r.json();
  }

  /** { lines: [{t, x}] } with times, { plain } without, or { none: true }. Throws when the site cannot be reached. */
  async get(song) {
    const key = [song.artist, song.title, Math.round(song.dur)].join('|');
    if (this.cache.has(key)) return this.cache.get(key);
    const c = cleanSong(song.artist, song.title);
    let hit = null;
    if (c.artist && song.dur > 0) {
      const p = { artist_name: c.artist, track_name: c.title, duration: String(Math.round(song.dur)) };
      if (song.album) p.album_name = song.album;
      hit = await this.ask('get', p);
    }
    if (!hit || (!hit.syncedLyrics && !hit.instrumental)) {
      const found = (await this.ask('search', c.artist ? { track_name: c.title, artist_name: c.artist } : { q: c.title })) || [];
      const off = (x) => (song.dur > 0 && x.duration ? Math.abs(x.duration - song.dur) : 0);
      // the same recording: about as long as the one that is playing (the times would not match another version)
      const best = found.filter((x) => x.syncedLyrics && off(x) <= 4).sort((x, y) => off(x) - off(y))[0];
      hit = best || hit || found.find((x) => x.plainLyrics) || null;
    }
    let out;
    if (!hit) out = { none: true };
    else if (hit.instrumental) out = { none: true, instrumental: true };
    else {
      const lines = parseLrc(hit.syncedLyrics);
      out = lines.length > 1 ? { lines } : hit.plainLyrics ? { plain: String(hit.plainLyrics).slice(0, 8000) } : { none: true };
    }
    this.cache.set(key, out);
    if (this.cache.size > KEEP) this.cache.delete(this.cache.keys().next().value);
    return out;
  }
}

module.exports = { Lyrics, parseLrc, cleanSong };
