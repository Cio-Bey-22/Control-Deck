// Builds the Windows installer and publishes it as a GitHub release (tag v<version from package.json>).
// Installed copies of Control Deck see the new release within a few hours and update themselves.
//
//   npm version patch     (1.0.0 -> 1.0.1; or "minor" for bigger changes)
//   npm run release
//
// Needs a GitHub login: "gh auth login" once, or a GH_TOKEN environment variable.
'use strict';

const { execFileSync, spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const pkg = require('../package.json');

function gh(args) {
  return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

let token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
if (!token) {
  try { token = gh(['auth', 'token']); } catch { /* gh missing or logged out */ }
}
if (!token) {
  console.error('GitHub girişi bulunamadı. Bir kez "gh auth login" çalıştır ya da GH_TOKEN ortam değişkenini ver.');
  process.exit(1);
}

const tag = 'v' + pkg.version;
const SLUG = 'Cio-Bey-22/Control-Deck';
let started = false; // a release that an earlier run left half done: this run finishes it
try {
  const names = JSON.parse(gh(['release', 'view', tag, '--repo', SLUG, '--json', 'assets'])).assets.map((a) => a.name);
  if (names.includes('latest.yml')) {
    console.error(`${tag} zaten yayımlanmış. Önce sürümü artır: npm version patch`);
    process.exit(1);
  }
  started = true;
} catch { /* no release with this tag yet: good */ }

// GitHub only publishes a release whose tag already exists, so the tag goes up first
function git(args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}
if (git(['status', '--porcelain'])) {
  console.error('Kaydedilmemiş değişiklikler var. Önce commit et ki yayımlanan sürüm depodakiyle aynı olsun.');
  process.exit(1);
}
let tagged = true;
try { git(['rev-parse', '-q', '--verify', 'refs/tags/' + tag]); } catch { tagged = false; }
if (!tagged) git(['tag', tag]);
git(['push', 'origin', 'HEAD', 'refs/tags/' + tag]);

console.log(`Control Deck ${tag} derleniyor...`);
const cli = require.resolve('electron-builder/cli.js');
const r = spawnSync(process.execPath, [cli, '--win', '--publish', 'never'], { stdio: 'inherit' });
if (r.status !== 0) process.exit(r.status === null ? 1 : r.status);

// electron-builder's own upload sends its files side by side and each one may try to create the release: v1.1.0 ended
// up as two releases, v1.4.0 without its installer. So the files go up here one after the other, into a draft that
// nobody sees, and the release is published only when everything is in it (latest.yml is what the updater reads).
const dist = path.join(__dirname, '..', 'dist');
const exe = `Control-Deck-Kurulum-${pkg.version}.exe`;
const info = fs.readFileSync(path.join(dist, 'latest.yml'), 'utf8');
const hash = crypto.createHash('sha512').update(fs.readFileSync(path.join(dist, exe))).digest('base64');
if (!info.includes(`version: ${pkg.version}\n`) || !info.includes(hash)) {
  console.error('dist/latest.yml bu kurulum dosyasına ait değil; yayımlanmadı.');
  process.exit(1);
}
const env = Object.assign({}, process.env, { GH_TOKEN: token });
const show = (args) => execFileSync('gh', args, { env, stdio: 'inherit' });
if (!started) show(['release', 'create', tag, '--repo', SLUG, '--draft', '--verify-tag', '--title', pkg.version, '--notes', '']);
for (const name of [exe, exe + '.blockmap', 'latest.yml']) {
  console.log('Yükleniyor: ' + name);
  show(['release', 'upload', tag, path.join(dist, name), '--repo', SLUG, '--clobber']);
}
show(['release', 'edit', tag, '--repo', SLUG, '--draft=false', '--latest']);
console.log(`\n${tag} yayımlandı: https://github.com/${SLUG}/releases/tag/${tag}`);
