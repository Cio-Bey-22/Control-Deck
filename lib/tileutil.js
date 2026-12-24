'use strict';
// Small checks shared by the tile files (lib/tiles*.js).
const text = (v, max = 200) => (v == null ? '' : String(v).slice(0, max));
const oneOf = (v, list, fallback) => (list.includes(v) ? v : fallback);
const ids = (v, max = 200) => (Array.isArray(v) ? v.map((x) => text(x, 120)).filter(Boolean).slice(0, max) : []);
const int = (v, min, max, fallback) => { const n = Number(v); return v === '' || v == null || !Number.isFinite(n) ? fallback : Math.min(max, Math.max(min, Math.round(n))); };
const bad = (message) => { const e = new Error(message); e.status = 400; return e; };
/** The id the app gave a tile that keeps something (a note, a running timer): the same id = the same content. */
const ownId = (o) => (/^[\w-]{1,40}$/.test(String(o.id || '')) ? String(o.id) : 'ortak');

/** GET with a time limit. as: 'json' or 'text' (at most 3 MB). */
async function get(url, as = 'json', ms = 12000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'User-Agent': 'Control-Deck' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  if (as === 'json') return r.json();
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > 3 * 1024 * 1024) throw new Error('çok büyük');
  const type = /charset=([\w-]+)/i.exec(r.headers.get('content-type') || '') || /<\?xml[^>]*encoding=["']([\w-]+)/i.exec(buf.subarray(0, 200).toString('latin1'));
  try { return new TextDecoder(type ? type[1] : 'utf-8').decode(buf); } catch (e) { return buf.toString('utf8'); }
}

module.exports = { text, oneOf, ids, int, bad, ownId, get };
