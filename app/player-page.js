'use strict';
// Runs in the hidden window: one <audio> per sound. See player.js.
const playing = new Map(); // id -> { audio, live, tries }

function drop(id) {
  const p = playing.get(id);
  if (!p) return;
  playing.delete(id);
  clearTimeout(p.timer);
  p.audio.pause();
  p.audio.removeAttribute('src');
  p.audio.load();
}

/** The speaker with this name as Windows writes it ("Kulaklık (PRO X)"); not there: the default one plays. */
async function speaker(audio, name) {
  const want = name.toLowerCase();
  const all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput' && !['default', 'communications'].includes(d.deviceId));
  const hit = all.find((d) => d.label.toLowerCase() === want) || all.find((d) => d.label.toLowerCase().includes(want) || (d.label && want.includes(d.label.toLowerCase())));
  if (hit) await audio.setSinkId(hit.deviceId);
}

function start({ id, url, volume, live, turn, device }) {
  drop(id);
  const audio = new Audio();
  const p = { audio, live, tries: 0, begun: false };
  playing.set(id, p);
  audio.volume = Math.max(0, Math.min(1, volume / 100));
  const mine = () => playing.get(id) === p;
  const fail = () => {
    if (!mine()) return;
    // a radio that broke off: three more tries
    if (p.begun && p.live && p.tries < 3) {
      p.tries++;
      p.timer = setTimeout(() => { if (mine()) { audio.src = url; audio.play().catch(() => {}); } }, 2000 * p.tries);
      return;
    }
    drop(id);
    window.deckPlayer.tell({ id, turn, state: 'error' });
  };
  audio.addEventListener('playing', () => { p.tries = 0; if (!p.begun && mine()) { p.begun = true; window.deckPlayer.tell({ id, turn, state: 'on' }); } });
  audio.addEventListener('error', fail);
  audio.addEventListener('ended', () => { if (p.live) { fail(); return; } if (mine()) { drop(id); window.deckPlayer.tell({ id, turn, state: 'end' }); } });
  const go = () => { if (!mine()) return; audio.src = url; audio.play().catch(() => { /* "error" tells */ }); };
  if (device) speaker(audio, device).catch(() => {}).then(go); else go();
}

window.deckPlayer.listen((m) => {
  if (m.do === 'play') start(m);
  if (m.do === 'stop') { if (m.id) drop(m.id); else for (const id of [...playing.keys()]) if (id !== 'radio') drop(id); }
  if (m.do === 'volume' && playing.has(m.id)) playing.get(m.id).audio.volume = Math.max(0, Math.min(1, m.volume / 100));
});
