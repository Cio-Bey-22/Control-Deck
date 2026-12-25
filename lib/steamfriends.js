'use strict';
// Who of my Steam friends is online and what they play: Steam's Web API with the user's own key (steamcommunity.com/dev/apikey).
const API = 'https://api.steampowered.com';
const STATE = ['Çevrimdışı', 'Çevrimiçi', 'Meşgul', 'Uzakta', 'Uykuda', 'Takas arıyor', 'Oynamak istiyor'];

class SteamFriends {
  /** get: the "steamApi" part of ayarlar.json ({ key, id }); me: () -> the id of the account Steam uses on this PC. */
  constructor({ get, me, url }) { Object.assign(this, { get, me, url: url || API }); this.ids = null; this.idsAt = 0; this.idsOf = ''; }

  get key() { return String((this.get() || {}).key || ''); }

  async ask(path, params) {
    let r;
    try { r = await fetch(`${this.url}${path}?` + new URLSearchParams(Object.assign({ key: this.key }, params)), { signal: AbortSignal.timeout(12000) }); } catch (e) { throw new Error("Steam'e ulaşılamadı (internet var mı?)"); }
    if (r.status === 401 && path.includes('GetFriendList')) throw new Error('Steam arkadaş listen gizli. Steam → Profil → Gizlilik ayarları → Arkadaş listesi: Herkese açık');
    if (r.status === 401 || r.status === 403) throw new Error('Steam Web API anahtarı yanlış (Ayarlar → Steam arkadaşları)');
    if (r.status === 429) throw new Error('Steam çok sık soruldu, biraz bekle');
    if (!r.ok) throw new Error('Steam ' + r.status + ' yanıtı verdi');
    return r.json();
  }

  async list() {
    if (!this.key) throw new Error('Steam Web API anahtarı girilmemiş (Ayarlar → Steam arkadaşları)');
    const me = String((this.get() || {}).id || (await this.me()) || '');
    if (!/^\d{17}$/.test(me)) throw new Error('Bu bilgisayarda Steam hesabı bulunamadı');
    // who my friends are changes rarely, what they do all the time
    if (!this.ids || this.idsOf !== me || Date.now() - this.idsAt > 600000) {
      const f = await this.ask('/ISteamUser/GetFriendList/v0001/', { steamid: me, relationship: 'friend' });
      this.ids = ((f.friendslist || {}).friends || []).map((x) => String(x.steamid)).filter((x) => /^\d{17}$/.test(x));
      this.idsOf = me;
      this.idsAt = Date.now();
    }
    const parts = [];
    for (let i = 0; i < this.ids.length; i += 100) parts.push(this.ids.slice(i, i + 100));
    const got = await Promise.all(parts.map((p) => this.ask('/ISteamUser/GetPlayerSummaries/v0002/', { steamids: p.join(',') })));
    const all = got.flatMap((g) => ((g.response || {}).players || []));
    const on = all.filter((p) => p.personastate > 0 || p.gameextrainfo || p.gameid).map((p) => ({
      id: String(p.steamid), name: String(p.personaname || '').slice(0, 60), img: /^https:\/\//.test(p.avatarmedium || '') ? p.avatarmedium : '',
      game: String(p.gameextrainfo || (p.gameid ? 'Oyunda' : '')).slice(0, 80), state: STATE[p.personastate] || '', s: p.personastate || 0,
    }));
    on.sort((a, b) => !!b.game - !!a.game || (a.s === 1 ? 0 : 1) - (b.s === 1 ? 0 : 1) || a.name.localeCompare(b.name, 'tr'));
    return { list: on.slice(0, 60), total: this.ids.length };
  }
}

module.exports = { SteamFriends };
