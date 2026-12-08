'use strict';
// Quick switching between Steam accounts that were signed in on this PC with "Remember me":
// close Steam, tell it which account to sign in with next (registry + config/loginusers.vdf), start it again.
// The same thing account switchers like TcNo do; no password is ever read or stored.
const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');

const REG_KEY = 'HKCU\\Software\\Valve\\Steam';
const STEAM64_BASE = 76561197960265728n;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function run(file, args, timeout = 8000) {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout }, (err, stdout) => resolve({ err, out: String(stdout || '') }));
  });
}

// ---------- the VDF text format Steam uses ("key" "value" and "key" { ... }) ----------

function parseVdf(text) {
  let i = 0;
  const n = text.length;
  function token() {
    for (;;) {
      while (i < n && /\s/.test(text[i])) i++;
      if (text[i] === '/' && text[i + 1] === '/') { while (i < n && text[i] !== '\n') i++; continue; }
      break;
    }
    if (i >= n) return null;
    const c = text[i];
    if (c === '{' || c === '}') { i++; return c; }
    if (c === '"') {
      i++;
      let s = '';
      while (i < n && text[i] !== '"') {
        if (text[i] === '\\' && i + 1 < n) { const e = text[i + 1]; s += e === 'n' ? '\n' : e === 't' ? '\t' : e; i += 2; } else s += text[i++];
      }
      i++;
      return { s };
    }
    let s = '';
    while (i < n && !/[\s{}"]/.test(text[i])) s += text[i++];
    return { s };
  }
  function block() {
    const obj = {};
    for (;;) {
      const k = token();
      if (k === null || k === '}') return obj;
      if (k === '{') throw new Error('loginusers.vdf okunamadı');
      const v = token();
      if (v === '{') obj[k.s] = block();
      else if (v && v.s !== undefined) obj[k.s] = v.s;
      else throw new Error('loginusers.vdf okunamadı');
    }
  }
  return block();
}

function writeVdf(obj, depth = 0) {
  const tab = '\t'.repeat(depth);
  const q = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  let out = '';
  for (const [k, v] of Object.entries(obj)) {
    if (v && typeof v === 'object') out += `${tab}${q(k)}\n${tab}{\n${writeVdf(v, depth + 1)}${tab}}\n`;
    else out += `${tab}${q(k)}\t\t${q(v)}\n`;
  }
  return out;
}

// ---------- Steam ----------

class Steam {
  constructor(backupDir) {
    this.backupDir = backupDir;
    this.busy = false;
  }

  async regValue(name) {
    const r = await run('reg', ['query', REG_KEY, '/v', name]);
    const m = new RegExp('^\\s*' + name + '\\s+REG_\\w+\\s+(.*)$', 'mi').exec(r.out);
    return m ? m[1].trim() : '';
  }

  async paths() {
    const dir = await this.regValue('SteamPath');
    if (!dir) throw new Error('Steam bu bilgisayarda bulunamadı');
    const root = path.normalize(dir);
    const exe = path.normalize((await this.regValue('SteamExe')) || path.join(root, 'steam.exe'));
    return { root, exe, users: path.join(root, 'config', 'loginusers.vdf') };
  }

  /** Accounts Steam remembers: [{ account, name, id, remember, current }]. */
  async accounts() {
    const p = await this.paths();
    let text;
    try { text = fs.readFileSync(p.users, 'utf8'); } catch (e) { throw new Error('Steam\'de henüz giriş yapılmış hesap yok'); }
    const users = parseVdf(text).users || {};
    const active = await this.activeAccountId();
    return Object.entries(users).map(([id, u]) => ({
      id,
      account: u.AccountName || '',
      name: u.PersonaName || u.AccountName || '',
      remember: u.RememberPassword === '1',
      current: active !== null && accountIdOf(id) === active,
    })).filter((u) => u.account);
  }

  /** The account Steam is signed in with right now (Steam's own 32-bit id), or null. */
  async activeAccountId() {
    const r = await run('reg', ['query', REG_KEY + '\\ActiveProcess', '/v', 'ActiveUser']);
    const m = /ActiveUser\s+REG_DWORD\s+0x([0-9a-f]+)/i.exec(r.out);
    const v = m ? parseInt(m[1], 16) : 0;
    return v ? v : null;
  }

  async running() {
    const r = await run('tasklist', ['/FI', 'IMAGENAME eq steam.exe', '/NH', '/FO', 'CSV']);
    return /"steam\.exe"/i.test(r.out);
  }

  async close(exe) {
    if (!(await this.running())) return;
    try { spawn(exe, ['-shutdown'], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); } catch (e) { /* forced below */ }
    for (let t = 0; t < 30; t++) { // Steam needs a few seconds to save and close
      await sleep(500);
      if (!(await this.running())) { await sleep(800); return; }
    }
    await run('taskkill', ['/F', '/IM', 'steam.exe']);
    await sleep(1500);
  }

  /** Switches to the account and starts Steam with it. helper starts Steam the same way a button does. */
  async switchTo(account, helper) {
    if (this.busy) throw new Error('Steam hesabı zaten değiştiriliyor');
    this.busy = true;
    try {
      const p = await this.paths();
      const list = await this.accounts();
      const target = list.find((u) => u.account.toLowerCase() === String(account).toLowerCase());
      if (!target) throw new Error(`"${account}" bu bilgisayarda Steam'e daha önce giriş yapmamış`);
      if (target.current && (await this.running())) {
        await helper.send({ cmd: 'open', target: 'steam://open/main', args: '', cwd: '' });
        return 'zaten açık';
      }
      await this.close(p.exe);

      // Steam reads these when it starts: which account to sign in with
      const text = fs.readFileSync(p.users, 'utf8');
      const data = parseVdf(text);
      if (this.backupDir) {
        try { fs.mkdirSync(this.backupDir, { recursive: true }); fs.writeFileSync(path.join(this.backupDir, 'steam-loginusers.vdf'), text); } catch (e) { /* backup is best effort */ }
      }
      for (const [id, u] of Object.entries(data.users || {})) {
        if (id === target.id) {
          u.MostRecent = '1';
          u.RememberPassword = '1';
          if (u.AllowAutoLogin !== undefined) u.AllowAutoLogin = '1';
        } else if (u.MostRecent !== undefined) {
          u.MostRecent = '0';
        }
      }
      fs.writeFileSync(p.users, writeVdf(data));
      await run('reg', ['add', REG_KEY, '/v', 'AutoLoginUser', '/t', 'REG_SZ', '/d', target.account, '/f']);
      await run('reg', ['add', REG_KEY, '/v', 'RememberPassword', '/t', 'REG_DWORD', '/d', '1', '/f']);

      await helper.send({ cmd: 'open', target: p.exe, args: '', cwd: p.root });
      return target.remember ? 'geçildi' : 'şifre sorabilir';
    } finally {
      this.busy = false;
    }
  }
}

function accountIdOf(steamId64) {
  try { return Number(BigInt(steamId64) - STEAM64_BASE); } catch (e) { return -1; }
}

module.exports = { Steam, parseVdf, writeVdf };
