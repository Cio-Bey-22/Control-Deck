'use strict';
// The gallery: designs and add-ons people shared, kept in the "galeri" folder of the project on GitHub.
// Everything in it was looked at before it got in; the app still checks each file and asks before it installs anything.
const { get, bad } = require('./tileutil');
const { line } = require('./addons');

const BASE = process.env.DECK_GALLERY || 'https://raw.githubusercontent.com/Cio-Bey-22/Control-Deck/main/galeri/'; // DECK_GALLERY: another address, for tests
const FILE = /^(tasarimlar|eklentiler)\/[a-z0-9][a-z0-9-]{0,60}\.json$/;

class Gallery {
  constructor() { this.cache = null; }

  async list() {
    if (this.cache && Date.now() - this.cache.at < 10 * 60000) return this.cache.items;
    let raw;
    try { raw = await get(BASE + 'liste.json'); } catch (e) { throw new Error('Galeriye ulaşılamadı (internet var mı?)'); }
    const items = (Array.isArray(raw && raw.items) ? raw.items : []).filter((x) => x && FILE.test(String(x.file))).slice(0, 500).map((x) => ({
      file: String(x.file), kind: x.kind === 'eklenti' ? 'eklenti' : 'tasarim', name: line(x.name, 40), author: line(x.author, 40), desc: line(x.desc, 300),
      icon: line(x.icon, 16) || '🎨', version: line(x.version, 20), id: line(x.id, 40),
    }));
    this.cache = { at: Date.now(), items };
    return items;
  }

  /** One file of the list, as text. */
  async item(file) {
    if (!FILE.test(file)) throw bad('Geçersiz dosya');
    try { return await get(BASE + file, 'text', 30000); } catch (e) { throw bad('İndirilemedi'); }
  }
}

module.exports = { Gallery };
