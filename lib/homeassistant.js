'use strict';
// Home Assistant on the home network: what lamps, plugs and sensors say, and switching them. Uses a long-lived token
// the user makes in Home Assistant (Profil → Güvenlik); it stays in ayarlar.json on this PC.
const ID = /^[a-z_]+\.[a-z0-9_]+$/;
// kinds that can be switched, and what "toggle" means for the ones without an on / off
const TOGGLE = { light: 1, switch: 1, fan: 1, input_boolean: 1, cover: 1, automation: 1, media_player: 1, humidifier: 1, siren: 1, group: 1, climate: 1, valve: 1 };
const PRESS = { scene: ['scene', 'turn_on'], script: ['script', 'turn_on'], button: ['button', 'press'], input_button: ['input_button', 'press'] };
const WORDS = { on: 'Açık', off: 'Kapalı', open: 'Açık', closed: 'Kapalı', opening: 'Açılıyor', closing: 'Kapanıyor', locked: 'Kilitli', unlocked: 'Kilit açık', home: 'Evde', not_home: 'Dışarıda', unavailable: 'Ulaşılamıyor', unknown: '—', playing: 'Çalıyor', paused: 'Durdu', idle: 'Boşta', heat: 'Isıtıyor', cool: 'Soğutuyor', auto: 'Otomatik', standby: 'Beklemede' };
const DOORS = { door: ['Açık', 'Kapalı'], window: ['Açık', 'Kapalı'], garage_door: ['Açık', 'Kapalı'], opening: ['Açık', 'Kapalı'], motion: ['Hareket var', 'Hareket yok'], occupancy: ['Dolu', 'Boş'], presence: ['Evde', 'Yok'], smoke: ['Duman var', 'Temiz'], moisture: ['Su var', 'Kuru'], gas: ['Gaz var', 'Temiz'], battery: ['Zayıf', 'İyi'], connectivity: ['Bağlı', 'Kopuk'] };

const kindOf = (id) => String(id).split('.')[0];

class HomeAssistant {
  constructor({ get }) { this.get = get; }

  get config() { const c = this.get() || {}; return { url: String(c.url || '').replace(/\/+$/, ''), token: String(c.token || '') }; }
  get ready() { const c = this.config; return !!(c.url && c.token); }

  async call(method, path, body, config) {
    const c = config || this.config;
    if (!c.url || !c.token) throw new Error('Home Assistant ayarlanmamış (Ayarlar → Home Assistant)');
    let r;
    try {
      r = await fetch(c.url + '/api' + path, { method, headers: { Authorization: 'Bearer ' + c.token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(8000) });
    } catch (e) { throw new Error("Home Assistant'a ulaşılamadı (adres doğru mu, açık mı?)"); }
    if (r.status === 401 || r.status === 403) throw new Error('Home Assistant anahtarı (token) geçersiz');
    if (r.status === 404) { const e = new Error('bulunamadı'); e.http = 404; throw e; }
    if (!r.ok) throw new Error('Home Assistant ' + r.status + ' yanıtı verdi');
    return r.json().catch(() => null);
  }

  /** For the test button: the version. */
  async test(config) {
    const r = await this.call('GET', '/config', null, config).catch((e) => { throw e.http === 404 ? new Error('Bu adreste Home Assistant yok') : e; });
    if (!r || !r.version) throw new Error('Bu adreste Home Assistant yok');
    return r.version;
  }

  /** Everything there is, for picking: [{ id, name, state }]. */
  async all() {
    const list = (await this.call('GET', '/states')) || [];
    return list.filter((s) => s && ID.test(s.entity_id)).map((s) => ({ id: s.entity_id, name: String((s.attributes || {}).friendly_name || s.entity_id).slice(0, 80), state: this.words(s) }))
      .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  }

  words(s) {
    const a = s.attributes || {};
    if (kindOf(s.entity_id) === 'binary_sensor' && DOORS[a.device_class]) { if (s.state === 'on') return DOORS[a.device_class][0]; if (s.state === 'off') return DOORS[a.device_class][1]; }
    if (PRESS[kindOf(s.entity_id)]) return '';
    if (kindOf(s.entity_id) === 'climate' && a.current_temperature != null) return `${a.current_temperature}°` + (a.temperature != null ? ` → ${a.temperature}°` : '');
    if (Object.prototype.hasOwnProperty.call(WORDS, s.state)) return WORDS[s.state];
    const n = Number(s.state);
    const t = s.state !== '' && Number.isFinite(n) ? String(Math.round(n * 100) / 100).replace('.', ',') : String(s.state).slice(0, 40);
    return t + (a.unit_of_measurement ? ' ' + a.unit_of_measurement : '');
  }

  /** How these are now: [{ id, name, text, on, tap, v: brightness or nothing, gone }]. */
  async look(ids) {
    return Promise.all(ids.map(async (id) => {
      let s;
      try { s = await this.call('GET', '/states/' + id); } catch (e) { if (e.http !== 404) throw e; }
      if (!s) return { id, name: id, text: 'Yok', gone: true };
      const kind = kindOf(id), a = s.attributes || {};
      const out = { id, kind, name: String(a.friendly_name || id).slice(0, 80), text: this.words(s), on: ['on', 'open', 'opening', 'playing', 'unlocked', 'heat', 'cool', 'home'].includes(s.state), tap: !!(TOGGLE[kind] || PRESS[kind] || kind === 'lock') && s.state !== 'unavailable' };
      const modes = Array.isArray(a.supported_color_modes) ? a.supported_color_modes : [];
      if (kind === 'light' && modes.some((m) => m !== 'onoff')) out.v = s.state === 'on' ? Math.max(1, Math.round((a.brightness || 255) / 2.55)) : 0;
      return out;
    }));
  }

  /** what: 'toggle', 'on', 'off'. */
  async set(id, what) {
    if (!ID.test(id)) throw new Error('Home Assistant cihazı seçilmemiş');
    const kind = kindOf(id);
    if (PRESS[kind]) return this.call('POST', `/services/${PRESS[kind][0]}/${PRESS[kind][1]}`, { entity_id: id });
    if (kind === 'lock') {
      const lock = what === 'on' ? true : what === 'off' ? false : (await this.call('GET', '/states/' + id)).state !== 'locked';
      return this.call('POST', '/services/lock/' + (lock ? 'lock' : 'unlock'), { entity_id: id });
    }
    if (!TOGGLE[kind]) throw new Error('Bu Home Assistant cihazı açılıp kapatılamaz');
    if (kind === 'cover' || kind === 'valve') return this.call('POST', `/services/${kind}/${what === 'on' ? 'open_' + kind : what === 'off' ? 'close_' + kind : 'toggle'}`, { entity_id: id });
    return this.call('POST', '/services/homeassistant/' + (what === 'on' ? 'turn_on' : what === 'off' ? 'turn_off' : 'toggle'), { entity_id: id });
  }

  dim(id, v) {
    if (kindOf(id) !== 'light') throw new Error('Bu bir lamba değil');
    return this.call('POST', '/services/light/' + (v > 0 ? 'turn_on' : 'turn_off'), Object.assign({ entity_id: id }, v > 0 ? { brightness_pct: v } : {}));
  }
}

module.exports = { HomeAssistant, HA_ID: ID };
