'use strict';
// What OBS is doing right now, for the OBS tiles, the "on air" light and the rules: scenes, recording, streaming,
// sound inputs, the sources of the current scene. Asked over the same connection the OBS buttons use, only while needed.
const { EventEmitter } = require('events');

const EVERY = 1500;
const EVERY_CLOSED = 8000;
// inputs that make a sound (OBS lists every source)
const SILENT = /^(image_source|color_source|slideshow|text_|browser_source$|monitor_capture$|window_capture$|game_capture$|scene$|group$)/;

const dbToPct = (db) => { // the same curve OBS's own sliders roughly follow: -60 dB is silent, 0 dB is full
  if (!(db > -60)) return 0;
  return Math.max(0, Math.min(100, Math.round(100 * Math.pow((db + 60) / 60, 1.6))));
};
const pctToDb = (p) => (p <= 0 ? -100 : Math.round((60 * Math.pow(p / 100, 1 / 1.6) - 60) * 10) / 10);

class ObsWatch extends EventEmitter {
  constructor(obs) {
    super();
    this.obs = obs;
    this.needs = {};
    this.active = false;
    this.timer = null;
    this.state = null; // { open, error, stream, record, replay, vcam, scene, scenes, inputs, sources }
    this.busy = false;
  }

  setNeeds(needs) { this.needs = needs || {}; this.sync(); }
  setActive(on) { this.active = !!on; this.sync(); }

  sync() {
    const run = this.active && Object.values(this.needs).some(Boolean);
    if (run && !this.timer) this.schedule(0);
    if (!run && this.timer) { clearTimeout(this.timer); this.timer = null; }
  }

  schedule(ms) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.tick(), ms);
  }

  poke() { if (this.timer) this.schedule(120); }
  stop() { this.active = false; clearTimeout(this.timer); this.timer = null; }

  async tick() {
    if (this.busy) { this.schedule(300); return; }
    this.busy = true;
    let next;
    try { next = await this.read(); } catch (e) { next = { open: false, error: e.message }; }
    this.busy = false;
    if (JSON.stringify(next) !== JSON.stringify(this.state)) {
      this.state = next;
      this.emit('change', next);
    }
    if (this.active && this.timer) this.schedule(next.open ? EVERY : EVERY_CLOSED);
  }

  async read() {
    const ask = (type, data) => this.obs.request(type, data);
    const maybe = (type, data) => ask(type, data).catch(() => null); // e.g. no replay buffer set up
    const n = this.needs;
    const out = { open: true };
    const [st, rec] = [await ask('GetStreamStatus'), await ask('GetRecordStatus')];
    // the start time rather than the running time: the panel counts on by itself and only real changes are sent
    const since = (o) => (o && o.outputActive ? Math.round((Date.now() - (o.outputDuration || 0)) / 2000) * 2000 : 0);
    out.stream = { on: !!st.outputActive, since: since(st), re: !!st.outputReconnecting,
      drop: st.outputTotalFrames ? Math.round(1000 * (st.outputSkippedFrames || 0) / st.outputTotalFrames) / 10 : 0 };
    out.record = { on: !!rec.outputActive, paused: !!rec.outputPaused, since: since(rec) };
    if (n.control) {
      const [rb, vc] = [await maybe('GetReplayBufferStatus'), await maybe('GetVirtualCamStatus')];
      out.replay = rb ? { on: !!rb.outputActive } : null;
      out.vcam = vc ? { on: !!vc.outputActive } : null;
    }
    if (n.scenes || n.sources) {
      const s = await ask('GetSceneList');
      out.scene = s.currentProgramSceneName || '';
      out.scenes = (s.scenes || []).slice().sort((a, b) => b.sceneIndex - a.sceneIndex).map((x) => x.sceneName);
    }
    if (n.sources && out.scene) {
      const r = await maybe('GetSceneItemList', { sceneName: out.scene });
      out.sources = ((r && r.sceneItems) || []).slice().sort((a, b) => b.sceneItemIndex - a.sceneItemIndex)
        .map((x) => ({ id: x.sceneItemId, name: x.sourceName, on: !!x.sceneItemEnabled }));
    }
    if (n.inputs) {
      const r = await maybe('GetInputList');
      out.inputs = [];
      for (const x of ((r && r.inputs) || []).slice(0, 24)) {
        if (SILENT.test(x.unversionedInputKind || x.inputKind || '')) continue;
        const v = await maybe('GetInputVolume', { inputName: x.inputName });
        if (!v) continue; // this input has no sound
        const m = await maybe('GetInputMute', { inputName: x.inputName });
        out.inputs.push({ name: x.inputName, volume: dbToPct(v.inputVolumeDb), muted: !!(m && m.inputMuted) });
      }
    }
    return out;
  }
}

module.exports = { ObsWatch, dbToPct, pctToDb };
