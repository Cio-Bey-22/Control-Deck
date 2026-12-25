'use strict';
// Saved under a name and brought back with a button: where the windows are, and how the monitors are set
// (resolution, refresh rate, place). Both stay in ayarlar.json on this PC: window titles are nobody else's business.
const NAME_MAX = 40;

const cleanName = (name) => {
  const n = String(name || '').trim().replace(/\s+/g, ' ');
  if (!n) throw new Error('Bir ad ver (örn. Oyun)');
  if (n.length > NAME_MAX) throw new Error(`Ad en fazla ${NAME_MAX} karakter olabilir`);
  return n;
};
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

const KINDS = {
  windows: { what: 'pencere düzeni', key: 'windowLayouts' },
  display: { what: 'ekran profili', key: 'displayProfiles' },
};

class Desk {
  /** ask: a question to the PowerShell helper; stored: ayarlar.json as an object; save: writes it. */
  constructor({ ask, stored, save, log }) { Object.assign(this, { ask, stored, save, log }); }

  all(kind) {
    const v = this.stored()[KINDS[kind].key];
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  }

  put(kind, all) { this.stored()[KINDS[kind].key] = all; this.save(); }

  find(kind, name) {
    const all = this.all(kind);
    const key = own(all, name) ? name : Object.keys(all).find((k) => k.toLocaleLowerCase('tr') === String(name).toLocaleLowerCase('tr'));
    if (key === undefined) throw new Error(`"${name}" adlı ${KINDS[kind].what} yok (Ayarlar → Pencere düzenleri ve ekran)`);
    return all[key];
  }

  /** For the app's list: { name: ["what is in it"] }. */
  list(kind) {
    return Object.fromEntries(Object.entries(this.all(kind)).map(([k, v]) => [k, (v.list || []).map((x) => (kind === 'windows' ? x.exe : `${x.w}×${x.h} · ${x.hz} Hz`))]));
  }

  async keep(kind, name) {
    const key = cleanName(name);
    let list = await this.ask({ cmd: 'desk', op: kind === 'windows' ? 'save' : 'displays' }, 15000);
    if (kind === 'windows') list = list.filter((w) => !/^(control deck|electron)$/i.test(w.exe)).slice(0, 60).map((w) => Object.assign(w, { title: w.title.slice(0, 200) }));
    if (!list.length) throw new Error(kind === 'windows' ? 'Açık pencere yok' : 'Ekran bilgisi alınamadı');
    this.put(kind, Object.assign({}, this.all(kind), { [key]: { list, saved: new Date().toISOString() } }));
    return list.length;
  }

  remove(kind, name) {
    const all = Object.assign({}, this.all(kind));
    delete all[name];
    this.put(kind, all);
  }

  /** Brings one back. Returns a line about what happened. */
  async apply(kind, name) {
    const { list } = this.find(kind, name);
    if (kind === 'windows') {
      const r = await this.ask({ cmd: 'desk', op: 'place', list }, 20000);
      return r.missing ? `${r.moved} pencere yerleşti, ${r.missing} tanesi açık değil` : `${r.moved} pencere yerleşti`;
    }
    const n = await this.ask({ cmd: 'desk', op: 'setdisplays', list }, 20000);
    return Number(n) ? 'Ekran ayarı değişti' : 'Ekran zaten böyle';
  }
}

module.exports = { Desk };
