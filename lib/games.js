'use strict';
// The games installed on this PC with their covers: Steam, Epic, GOG and Riot.
// Read from the launchers' own files; nothing is sent anywhere. Only a Steam cover that is missing on this PC is
// fetched from Steam's public picture server (by the game's number) and kept in the data folder.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { parseVdf } = require('./steam');

const FRESH = 60000; // installed games are looked up again at most once a minute
// things Steam lists next to the games
const NOT_GAMES = /redistributable|steamworks|^proton |steam linux runtime|dedicated server|\bSDK\b|steamvr/i;

const read = (file) => { try { return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''); } catch (e) { return ''; } };
const list = (dir) => { try { return fs.readdirSync(dir); } catch (e) { return []; } };
const exists = (file) => { try { return fs.statSync(file).isFile(); } catch (e) { return false; } };

function reg(args) {
  return new Promise((resolve) => {
    execFile('reg', args, { windowsHide: true, timeout: 5000 }, (err, out) => resolve(err ? '' : String(out || '')));
  });
}

/** A picture with this name in the folder or one of its subfolders (Steam keeps newer covers in folders with random names). */
function findArt(dir, names) {
  for (const name of names) {
    if (exists(path.join(dir, name))) return path.join(dir, name);
    for (const sub of list(dir)) if (exists(path.join(dir, sub, name))) return path.join(dir, sub, name);
  }
  return '';
}

class Games {
  /** getSteamRoot(): Steam's folder; cacheDir: covers fetched or drawn once. */
  constructor(steam, helper, cacheDir) {
    this.steam = steam;
    this.helper = helper;
    this.cacheDir = cacheDir;
    this.games = [];
    this.at = 0;
    this.loading = null;
  }

  /** [{ id, name, src, dir, exe, target, args, art, played }], newest first by when it was last played. */
  all() {
    if (this.loading) return this.loading;
    if (this.at && Date.now() - this.at < FRESH) return Promise.resolve(this.games);
    this.loading = (async () => {
      const parts = await Promise.all([this.fromSteam(), this.fromEpic(), this.fromGog(), this.fromRiot()].map((p) => p.catch(() => [])));
      this.games = [].concat(...parts).sort((a, b) => b.played - a.played || a.name.localeCompare(b.name, 'tr'));
      this.at = Date.now();
      return this.games;
    })().finally(() => { this.loading = null; });
    return this.loading;
  }

  async find(id) { return (await this.all()).find((g) => g.id === id) || null; }

  async fromSteam() {
    let root;
    try { ({ root } = await this.steam.paths()); } catch (e) { return []; }
    const libs = [root];
    try {
      const f = parseVdf(read(path.join(root, 'steamapps', 'libraryfolders.vdf'))).libraryfolders || {};
      for (const k of Object.keys(f)) {
        const p = f[k] && (f[k].path || (typeof f[k] === 'string' && /^\d+$/.test(k) ? f[k] : ''));
        if (p && !libs.some((l) => path.normalize(l).toLowerCase() === path.normalize(p).toLowerCase())) libs.push(path.normalize(p));
      }
    } catch (e) { /* only the main folder then */ }
    const out = new Map();
    for (const lib of libs) {
      const dir = path.join(lib, 'steamapps');
      for (const f of list(dir)) {
        if (!/^appmanifest_\d+\.acf$/.test(f)) continue;
        let a;
        try { a = parseVdf(read(path.join(dir, f))).AppState || {}; } catch (e) { continue; }
        if (!a.appid || !a.name || NOT_GAMES.test(a.name)) continue;
        if (!(Number(a.StateFlags) & 4)) continue; // not fully installed
        const art = path.join(root, 'appcache', 'librarycache');
        out.set(a.appid, {
          id: 'steam-' + a.appid,
          name: a.name,
          src: 'Steam',
          dir: a.installdir ? path.join(dir, 'common', a.installdir) : '',
          exe: '',
          target: 'steam://rungameid/' + a.appid,
          args: '',
          art: findArt(path.join(art, a.appid), ['library_600x900.jpg', 'library_capsule.jpg', 'library_600x900_2x.jpg'])
            || (exists(path.join(art, a.appid + '_library_600x900.jpg')) ? path.join(art, a.appid + '_library_600x900.jpg') : ''),
          web: `https://cdn.cloudflare.steamstatic.com/steam/apps/${a.appid}/library_600x900.jpg`,
          played: Number(a.LastPlayed) || 0,
        });
      }
    }
    return [...out.values()];
  }

  async fromEpic() {
    const dir = path.join(process.env.ProgramData || 'C:\\ProgramData', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
    const out = [];
    for (const f of list(dir)) {
      if (!/\.item$/i.test(f)) continue;
      let m;
      try { m = JSON.parse(read(path.join(dir, f))); } catch (e) { continue; }
      if (!m.DisplayName || !m.AppName || m.bIsIncompleteInstall) continue;
      if (Array.isArray(m.AppCategories) && !m.AppCategories.includes('games')) continue;
      if (m.MainGameAppName && m.MainGameAppName !== m.AppName) continue; // an add-on
      const id = [m.CatalogNamespace, m.CatalogItemId, m.AppName].filter(Boolean).map(encodeURIComponent).join('%3A');
      out.push({
        id: 'epic-' + String(m.AppName).replace(/[^\w-]/g, ''),
        name: m.DisplayName, src: 'Epic', dir: m.InstallLocation || '',
        exe: m.InstallLocation && m.LaunchExecutable ? path.join(m.InstallLocation, m.LaunchExecutable) : '',
        target: `com.epicgames.launcher://apps/${id}?action=launch&silent=true`, args: '', art: '', played: 0,
      });
    }
    return out;
  }

  async fromGog() {
    const text = await reg(['query', 'HKLM\\SOFTWARE\\WOW6432Node\\GOG.com\\Games', '/s']);
    const out = [];
    for (const block of text.split(/\r?\n\r?\n/)) {
      const v = (name) => { const m = new RegExp('^\\s*' + name + '\\s+REG_\\w+\\s+(.*)$', 'mi').exec(block); return m ? m[1].trim() : ''; };
      const exe = v('exe');
      if (!v('gameName') || !exe || v('dependsOn')) continue;
      out.push({ id: 'gog-' + v('gameID'), name: v('gameName'), src: 'GOG', dir: v('path'), exe, target: exe, args: v('launchParam'), art: '', played: 0 });
    }
    return out;
  }

  async fromRiot() {
    const base = path.join(process.env.ProgramData || 'C:\\ProgramData', 'Riot Games');
    let client = '';
    try { const j = JSON.parse(read(path.join(base, 'RiotClientInstalls.json'))); client = path.normalize(j.rc_live || j.rc_default || ''); } catch (e) { return []; }
    if (!client || !exists(client)) return [];
    const known = [['valorant', 'VALORANT'], ['league_of_legends', 'League of Legends'], ['bacon', 'Legends of Runeterra'], ['lion', '2XKO']];
    const out = [];
    for (const [product, name] of known) {
      const meta = path.join(base, 'Metadata', product + '.live');
      const m = /product_install_full_path:\s*"?([^"\r\n]+)"?/.exec(read(path.join(meta, product + '.live.product_settings.yaml')));
      if (!m) continue;
      const dir = path.normalize(m[1].trim());
      if (!list(dir).length) continue;
      const ico = path.join(meta, product + '.live.ico');
      out.push({ id: 'riot-' + product, name, src: 'Riot', dir, exe: exists(ico) ? ico : client, target: client, args: `--launch-product=${product} --launch-patchline=live`, art: '', played: 0 });
    }
    return out;
  }

  /** The cover's file on this PC: Steam's own, one fetched before, or the program's icon. '' when there is none. */
  async cover(id) {
    const g = await this.find(id);
    if (!g) return '';
    if (g.art && exists(g.art)) return g.art;
    if (g.artMissing) return '';
    fs.mkdirSync(this.cacheDir, { recursive: true });
    const jpg = path.join(this.cacheDir, g.id + '.jpg');
    const png = path.join(this.cacheDir, g.id + '.png');
    for (const f of [jpg, png]) if (exists(f)) { g.art = f; return f; }
    if (g.web) {
      try {
        const r = await fetch(g.web, { signal: AbortSignal.timeout(8000) });
        if (r.ok) {
          const buf = Buffer.from(await r.arrayBuffer());
          if (buf[0] === 0xff && buf[1] === 0xd8 && buf.length < 4 * 1024 * 1024) { fs.writeFileSync(jpg, buf); g.art = jpg; return jpg; }
        }
      } catch (e) { return ''; } // offline: another try next time
    } else if (g.exe && exists(g.exe)) {
      try { await this.helper.send({ cmd: 'icon', name: g.exe, size: 256, out: png }, 20000); g.art = png; return png; } catch (e) { /* no picture then */ }
    }
    g.artMissing = true;
    return '';
  }

  /** Is this program one of the installed games (it runs from a game's folder)? */
  gameOf(exePath) {
    const p = String(exePath || '').toLowerCase();
    if (!p) return null;
    return this.games.find((g) => g.dir && p.startsWith(path.normalize(g.dir).toLowerCase().replace(/\\+$/, '') + '\\')) || null;
  }

  async launch(id) {
    const g = await this.find(id);
    if (!g) throw new Error('Bu oyun artık yüklü değil');
    await this.helper.send({ cmd: 'open', target: g.target, args: g.args, cwd: g.exe && g.target === g.exe ? path.dirname(g.exe) : '', hidden: false });
    g.played = Math.floor(Date.now() / 1000);
    return g;
  }
}

module.exports = { Games };
