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

function start({ id, url, volume, live, turn }) {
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
  audio.src = url;
  audio.play().catch(() => { /* "error" tells */ });
}

window.deckPlayer.listen((m) => {
  if (m.do === 'play') start(m);
  if (m.do === 'stop') { if (m.id) drop(m.id); else for (const id of [...playing.keys()]) if (id !== 'radio') drop(id); }
  if (m.do === 'volume' && playing.has(m.id)) playing.get(m.id).audio.volume = Math.max(0, Math.min(1, m.volume / 100));
});
