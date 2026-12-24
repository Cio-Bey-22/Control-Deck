'use strict';
// Rules: "while this is so, show that page" (a game is open, Photoshop is in front, music plays, I am in a Discord
// voice channel, OBS records or streams), and optionally run an action once when it begins.
// The first rule in the list that is true wins; when none is true any more the panel goes back to where it was.
const { EventEmitter } = require('events');

const WHEN = ['app', 'game', 'media', 'voice', 'obs', 'mic'];
const EVERY = 1200;

const norm = (s) => String(s || '').trim().toLowerCase().replace(/\.exe$/, '');

/** Checks one rule of butonlar.json. compileAction comes in as a parameter (actions.js uses this file). */
function compileRule(r, i, pages, compileAction) {
  const out = { on: r && r.on !== false, when: '', apps: [], game: '', page: '', action: null, error: '' };
  try {
    if (!r || typeof r !== 'object') throw new Error('kural boş');
    if (!WHEN.includes(r.when)) throw new Error('ne zaman çalışacağı seçilmemiş');
    out.when = r.when;
    if (r.when === 'app') {
      out.apps = String(r.app || '').split(',').map(norm).filter(Boolean);
      if (!out.apps.length) throw new Error('program seçilmemiş');
    }
    if (r.when === 'game') out.game = r.game ? String(r.game) : '';
    out.page = r.page ? String(r.page) : '';
    if (out.page && !pages.some((p) => p.name === out.page)) throw new Error(`"${out.page}" adlı sayfa yok`);
    if (r.action) {
      out.action = compileAction(r.action);
      if (out.action.type === 'page' || out.action.type === 'panel') throw new Error('sayfa için eylem yerine "hangi sayfa" seç');
      if (out.action.type === 'audio' && out.action.do === 'ptt') throw new Error('bas-konuş kuralda kullanılamaz');
    }
    if (!out.page && !out.action) throw new Error('ne yapılacağı seçilmemiş');
  } catch (e) { out.error = `${i + 1}. kural: ${e.message}`; }
  return out;
}

class Rules extends EventEmitter {
  /** world: { helper, games, media(), voice(), obs() } */
  constructor(world) {
    super();
    this.world = world;
    this.rules = [];
    this.page = '';       // the page the rules want now ('': none)
    this.quiet = 0;       // until then what is already so is only noted: saving or starting never runs an action
    this.truth = [];      // which rules were true last time (an action runs when its rule becomes true)
    this.front = null;    // { exe, path, title, steam, game: { id, name } | null }
    this.watched = false; // a panel is connected
    this.wantFront = false;
    this.timer = null;
    this.busy = false;
  }

  setRules(rules) {
    this.rules = (rules || []).filter((r) => r.on && !r.error);
    this.truth = [];
    this.quiet = Date.now() + 5000;
    this.sync();
  }
  setWatched(on) { this.watched = !!on; this.sync(); }
  setWantFront(on) { this.wantFront = !!on; this.sync(); }

  uses(when) { return this.rules.some((r) => r.when === when); }
  get asking() { return this.rules.some((r) => r.action) || (this.watched && (this.rules.length > 0 || this.wantFront)); }

  sync() {
    if (this.asking && !this.timer) { this.timer = setInterval(() => this.tick(), EVERY); this.tick(); }
    if (!this.asking && this.timer) { clearInterval(this.timer); this.timer = null; }
    if (this.timer) this.evaluate();
  }

  stop() { clearInterval(this.timer); this.timer = null; this.rules = []; }

  async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      if (this.wantFront || this.uses('app') || this.uses('game')) {
        const f = await this.world.helper.send({ cmd: 'watch', op: 'front' }, 6000);
        if (f && !this.world.games.at) await this.world.games.all().catch(() => {});
        if (f) {
          const g = this.world.games.gameOf(f.path) || (f.steam ? this.world.games.games.find((x) => x.id === 'steam-' + f.steam) : null);
          f.game = g ? { id: g.id, name: g.name } : f.steam ? { id: 'steam-' + f.steam, name: '' } : null;
          const changed = !this.front || ['exe', 'title'].some((k) => this.front[k] !== f[k]) || JSON.stringify(this.front.game) !== JSON.stringify(f.game);
          this.front = f;
          if (changed) this.emit('front', f);
        }
      }
      if (this.uses('mic')) this.inUse = await this.world.helper.send({ cmd: 'watch', op: 'inuse' }, 6000);
    } catch (e) { /* the helper restarts by itself */ } finally { this.busy = false; }
    this.evaluate();
  }

  isTrue(r) {
    const f = this.front;
    switch (r.when) {
      case 'app': return !!f && r.apps.includes(norm(f.exe));
      case 'game': return !!(f && f.game && (!r.game || r.game === f.game.id));
      case 'media': { const m = this.world.media(); return !!(m && !m.none && m.playing); }
      case 'voice': { const v = this.world.voice(); return !!v && v.state === 'in'; }
      case 'obs': { const o = this.world.obs(); return !!(o && o.open && ((o.stream && o.stream.on) || (o.record && o.record.on))); }
      case 'mic': return !!(this.inUse && this.inUse.mic && this.inUse.mic.length);
      default: return false;
    }
  }

  evaluate() {
    // Control Deck itself in front (its editor): keep what was, so arranging a page does not move the panel around
    if (this.front && norm(this.front.exe) === 'control deck') return;
    const truth = this.rules.map((r) => this.isTrue(r));
    truth.forEach((t, i) => { if (t && !this.truth[i] && Date.now() > this.quiet && this.rules[i].action) this.emit('action', this.rules[i]); });
    this.truth = truth;
    const now = truth.findIndex((t, i) => t && this.rules[i].page);
    const page = now >= 0 ? this.rules[now].page : '';
    if (page !== this.page) { this.page = page; this.emit('page', page); }
  }
}
module.exports = { Rules, compileRule, WHEN };
