'use strict';
// Runs in the hidden window: turns the screen into small JPEG pictures and the sound into numbers. See capture.js.
const tell = window.deckCapture.tell;

// ---------- the screen ----------

const screens = new Map(); // screen number, or 'w' + window handle -> { track, w, fps, jq }

/* exported startScreen, stopScreen, sound */
async function startScreen(i, w, fps, jq) {
  const old = screens.get(i);
  if (old) {
    if (old.track && old.fps !== fps) old.track.applyConstraints({ frameRate: { max: fps } }).catch(() => {});
    Object.assign(old, { w, fps, jq });
    return true;
  }
  const me = { w, fps, jq, track: null };
  screens.set(i, me);
  let stream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { max: fps } }, audio: false });
  } catch (e) { screens.delete(i); return false; }
  if (screens.get(i) !== me) { stream.getTracks().forEach((t) => t.stop()); return true; } // stopped meanwhile
  me.track = stream.getVideoTracks()[0];
  read(i, me).catch(() => {}).finally(() => {
    me.track.stop();
    if (screens.get(i) === me) { screens.delete(i); tell('end', i); }
  });
  return true;
}

async function read(i, me) {
  const reader = new MediaStreamTrackProcessor({ track: me.track, maxBufferSize: 1 }).readable.getReader();
  const canvas = new OffscreenCanvas(16, 16);
  const g = canvas.getContext('2d', { alpha: false });
  let last = 0;
  let later = null; // the newest picture that came too early: a screen that then stands still must not show an old one
  const draw = async (frame) => {
    const k = Math.min(1, me.w / frame.displayWidth);
    const w = Math.max(16, Math.round(frame.displayWidth * k)), h = Math.max(16, Math.round(frame.displayHeight * k));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    g.imageSmoothingQuality = 'medium';
    g.drawImage(frame, 0, 0, w, h);
    frame.close();
    last = performance.now();
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: me.jq });
    tell('frame', i, await blob.arrayBuffer());
  };
  let next = reader.read();
  while (screens.get(i) === me) {
    const wait = later ? Math.max(0, last + 1000 / me.fps - performance.now()) : 0;
    const r = later ? await Promise.race([next, new Promise((ok) => setTimeout(ok, wait, null))]) : await next;
    if (r === null) { const f = later; later = null; await draw(f); continue; }
    if (r.done) break;
    next = reader.read();
    if (later) later.close();
    later = null;
    // the pictures already come at that speed, a little unevenly: only the ones that come far too early have to wait
    if (performance.now() - last >= 700 / me.fps) await draw(r.value);
    else later = r.value;
  }
  if (later) later.close();
  next.then((r) => { if (r.value) r.value.close(); }, () => {});
  reader.cancel().catch(() => {});
}

function stopScreen(i) {
  const s = screens.get(i);
  screens.delete(i);
  if (s && s.track) s.track.stop();
}

// ---------- the sound ----------

const BARS = 24;
let audio = null; // { stream, track, ctx, timer, want }
let wish = '';

/** want: 'pcm', 'spec', 'pcm+spec' or ''. Returns '' or what went wrong. */
async function sound(want) {
  wish = want;
  if (!want) { endSound(); return ''; }
  if (!audio) {
    let stream;
    try {
      // sound alone cannot be asked for: the picture that comes along is thrown away
      stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { max: 1 } }, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) { tell('sound-end'); return e.message || 'ses alınamadı'; }
    stream.getVideoTracks().forEach((t) => t.stop());
    const track = stream.getAudioTracks()[0];
    if (!track) { tell('sound-end'); return 'ses alınamadı'; }
    audio = { stream, track, ctx: null, timer: null, pcm: false };
    track.onended = () => { endSound(); tell('sound-end'); };
  }
  if (!wish) { endSound(); return ''; }
  if (wish.includes('pcm') && !audio.pcm) { audio.pcm = true; pcm(audio).catch(() => {}); }
  if (wish.includes('spec')) startBars(audio);
  else stopBars(audio);
  return '';
}

function endSound() {
  if (!audio) return;
  stopBars(audio);
  audio.track.onended = null;
  audio.track.stop();
  audio = null;
}

/** The sound as it is, 40 ms at a time: 16-bit, left and right one after the other. */
async function pcm(a) {
  const track = a.track.clone();
  const reader = new MediaStreamTrackProcessor({ track }).readable.getReader();
  let out = new Int16Array(1920 * 2);
  let at = 0;
  try {
    while (audio === a && wish.includes('pcm')) {
      const r = await Promise.race([reader.read(), new Promise((ok) => setTimeout(ok, 1000, null))]);
      if (!r) continue;
      if (r.done) break;
      const d = r.value;
      const n = d.numberOfFrames;
      const left = new Float32Array(n), right = new Float32Array(n);
      d.copyTo(left, { planeIndex: 0, format: 'f32-planar' });
      if (d.numberOfChannels > 1) d.copyTo(right, { planeIndex: 1, format: 'f32-planar' });
      else right.set(left);
      const step = d.sampleRate / 48000; // 1 on nearly every PC
      d.close();
      for (let x = 0; x < n; x += step) {
        const k = Math.floor(x);
        out[at++] = Math.max(-1, Math.min(1, left[k])) * 32767;
        out[at++] = Math.max(-1, Math.min(1, right[k])) * 32767;
        if (at === out.length) { tell('pcm', out.buffer); out = new Int16Array(1920 * 2); at = 0; }
      }
    }
  } finally {
    a.pcm = false;
    track.stop();
    reader.cancel().catch(() => {});
  }
}

/** Sixteen times a second how loud each of the 24 bands is, as text: two hex digits a band. */
function startBars(a) {
  if (a.timer) return;
  a.ctx = new AudioContext({ sinkId: { type: 'none' } });
  const an = a.ctx.createAnalyser();
  an.fftSize = 2048;
  an.smoothingTimeConstant = 0.55;
  an.minDecibels = -82;
  an.maxDecibels = -18;
  a.ctx.createMediaStreamSource(a.stream).connect(an);
  const data = new Uint8Array(an.frequencyBinCount);
  const hz = a.ctx.sampleRate / 2 / data.length;
  const edge = [];
  for (let i = 0; i <= BARS; i++) edge.push(45 * Math.pow(15000 / 45, i / BARS) / hz);
  let quiet = false;
  a.timer = setInterval(() => {
    an.getByteFrequencyData(data);
    let s = '', any = false;
    for (let i = 0; i < BARS; i++) {
      const from = Math.floor(edge[i]), to = Math.max(from + 1, Math.floor(edge[i + 1]));
      let top = 0;
      for (let k = from; k < to; k++) if (data[k] > top) top = data[k];
      if (top > 3) any = true;
      s += (256 + top).toString(16).slice(1);
    }
    if (!any && quiet) return;
    quiet = !any;
    tell('spec', s);
  }, 62);
}

function stopBars(a) {
  clearInterval(a.timer);
  a.timer = null;
  if (a.ctx) a.ctx.close().catch(() => {});
  a.ctx = null;
}
