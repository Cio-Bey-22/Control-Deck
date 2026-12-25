'use strict';
// Makes public/awake.js: a ten second black film with a silent sound track, as a data: address. iOS keeps the screen on
// while a film with sound plays; the panel plays this one when "Ekran hep açık kalsın" is on (public/app.js).
// Run it with: npx electron scripts/make-awake.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

/** Runs in the page: encodes the pictures and the silence with the browser's own encoders. */
async function encode() {
  const out = { video: [], audio: [], avcC: null, asc: null };
  const bytes = (c) => { const b = new Uint8Array(c.byteLength); c.copyTo(b); return Array.from(b); };
  const fail = (e) => { out.error = String(e); };
  const v = new VideoEncoder({ output: (c, m) => { if (m && m.decoderConfig) out.avcC = Array.from(new Uint8Array(m.decoderConfig.description)); out.video.push({ key: c.type === 'key', data: bytes(c) }); }, error: fail });
  v.configure({ codec: 'avc1.42001f', width: 160, height: 160, framerate: 2, bitrate: 20000, avc: { format: 'avc' }, latencyMode: 'realtime' });
  const canvas = new OffscreenCanvas(160, 160);
  const g = canvas.getContext('2d');
  for (let i = 0; i < 20; i++) {
    g.fillStyle = i % 2 ? '#000' : '#010101';
    g.fillRect(0, 0, 160, 160);
    const f = new VideoFrame(canvas, { timestamp: i * 500000, duration: 500000 });
    v.encode(f, { keyFrame: i === 0 });
    f.close();
  }
  await v.flush();
  const a = new AudioEncoder({ output: (c, m) => { if (m && m.decoderConfig) out.asc = Array.from(new Uint8Array(m.decoderConfig.description)); out.audio.push({ data: bytes(c) }); }, error: fail });
  a.configure({ codec: 'mp4a.40.2', sampleRate: 44100, numberOfChannels: 1, bitrate: 96000 });
  for (let i = 0; i < 430; i++) {
    const d = new AudioData({ format: 'f32', sampleRate: 44100, numberOfFrames: 1024, numberOfChannels: 1, timestamp: Math.round(i * 1024 / 44100 * 1e6), data: new Float32Array(1024) });
    a.encode(d);
    d.close();
  }
  await a.flush();
  return out;
}

// ---------- the smallest MP4 file that holds them ----------

const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const box = (type, ...parts) => { const body = Buffer.concat(parts.map((p) => (Array.isArray(p) ? Buffer.from(p) : p))); return Buffer.concat([u32(body.length + 8), Buffer.from(type), body]); };
const full = (type, flags, ...parts) => box(type, u32(flags), ...parts);
const MATRIX = Buffer.concat([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32));

function mp4(m) {
  const ftyp = box('ftyp', Buffer.from('mp42'), u32(0), Buffer.from('mp42isom'));
  const v = Buffer.concat(m.video.map((s) => Buffer.from(s.data)));
  const a = Buffer.concat(m.audio.map((s) => Buffer.from(s.data)));
  const ms = 10000;
  const track = (id, video, samples, scale, step, entry, at) => box('trak',
    full('tkhd', 3, u32(0), u32(0), u32(id), u32(0), u32(ms), Buffer.alloc(8), u16(0), u16(0), u16(video ? 0 : 0x100), u16(0), MATRIX, u32(video ? 160 << 16 : 0), u32(video ? 160 << 16 : 0)),
    box('mdia',
      full('mdhd', 0, u32(0), u32(0), u32(scale), u32(samples.length * step), u16(0x55c4), u16(0)),
      full('hdlr', 0, u32(0), Buffer.from(video ? 'vide' : 'soun'), Buffer.alloc(12), Buffer.from('deck\0')),
      box('minf',
        video ? full('vmhd', 1, Buffer.alloc(8)) : full('smhd', 0, u32(0)),
        box('dinf', full('dref', 0, u32(1), full('url ', 1))),
        box('stbl',
          full('stsd', 0, u32(1), entry),
          full('stts', 0, u32(1), u32(samples.length), u32(step)),
          ...(video ? [full('stss', 0, u32(samples.filter((s) => s.key).length), ...samples.flatMap((s, i) => (s.key ? [u32(i + 1)] : [])))] : []),
          full('stsc', 0, u32(1), u32(1), u32(samples.length), u32(1)),
          full('stsz', 0, u32(0), u32(samples.length), ...samples.map((s) => u32(s.data.length))),
          full('stco', 0, u32(1), u32(at))))));
  const avc1 = box('avc1', Buffer.alloc(6), u16(1), Buffer.alloc(16), u16(160), u16(160), u32(0x480000), u32(0x480000), u32(0), u16(1), Buffer.alloc(32), u16(24), u16(0xffff), box('avcC', m.avcC));
  const tag = (t, body) => Buffer.concat([Buffer.from([t, body.length]), body]);
  const es = tag(3, Buffer.concat([u16(2), Buffer.from([0]), tag(4, Buffer.concat([Buffer.from([0x40, 0x15, 0, 0, 0]), u32(96000), u32(96000), tag(5, Buffer.from(m.asc))])), tag(6, Buffer.from([2]))]));
  const mp4a = box('mp4a', Buffer.alloc(6), u16(1), Buffer.alloc(8), u16(1), u16(16), u32(0), u32(44100 * 65536), full('esds', 0, es));
  const moov = (at) => box('moov',
    full('mvhd', 0, u32(0), u32(0), u32(1000), u32(ms), u32(0x10000), u16(0x100), Buffer.alloc(10), MATRIX, Buffer.alloc(24), u32(3)),
    track(1, true, m.video, 1000, 500, avc1, at), track(2, false, m.audio, 44100, 1024, mp4a, at + v.length));
  const at = ftyp.length + moov(0).length + 8;
  return Buffer.concat([ftyp, moov(at), box('mdat', v, a)]);
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'build', 'icon.png')); // any local page: the encoders need a secure one
  try {
    const m = await win.webContents.executeJavaScript(`(${encode})()`);
    if (m.error || !m.avcC || !m.asc) throw new Error(m.error || 'no encoder');
    const file = mp4(m);
    const url = 'data:video/mp4;base64,' + file.toString('base64');
    const seen = await win.webContents.executeJavaScript(`new Promise((ok) => { const v = document.createElement('video'); v.muted = false; v.volume = 1; v.onerror = () => ok('error ' + v.error.message); v.onloadeddata = () => ok(v.duration + ' s, ' + v.videoWidth + 'x' + v.videoHeight + ', sound: ' + (v.captureStream().getAudioTracks().length > 0)); v.src = ${JSON.stringify(url)}; })`);
    fs.writeFileSync(path.join(__dirname, '..', 'public', 'awake.js'), `/* Made by scripts/make-awake.js: ten seconds of black with silence. */\nwindow.DECK_AWAKE = '${url}';\n`);
    console.log(`public/awake.js: ${file.length} bytes; plays as ${seen}`);
  } catch (e) { console.log('FAILED', e); }
  app.quit();
});
