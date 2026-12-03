// Builds the Windows installer and publishes it as a GitHub release (tag v<version from package.json>).
// Installed copies of Control Deck see the new release within a few hours and update themselves.
//
//   npm version patch     (1.0.0 -> 1.0.1; or "minor" for bigger changes)
//   npm run release
//
// Needs a GitHub login: "gh auth login" once, or a GH_TOKEN environment variable.
'use strict';

const { execFileSync, spawnSync } = require('child_process');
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
try {
  gh(['release', 'view', tag, '--repo', 'Cio-Bey-22/Control-Deck', '--json', 'tagName']);
  console.error(`${tag} zaten yayımlanmış. Önce sürümü artır: npm version patch`);
  process.exit(1);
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

console.log(`Control Deck ${tag} derleniyor ve GitHub'a yükleniyor...`);
const cli = require.resolve('electron-builder/cli.js');
const r = spawnSync(process.execPath, [cli, '--win', '--publish', 'always'], {
  stdio: 'inherit',
  env: Object.assign({}, process.env, { GH_TOKEN: token }),
});
if (r.status !== 0) process.exit(r.status === null ? 1 : r.status);

// electron-builder uploads its files side by side, and sometimes each upload creates its own release for the
// same tag (v1.1.0 ended up as two). The updater reads the newest release only, so everything is moved into the
// one that has latest.yml and the others are removed (the tag stays).
const REPO = 'repos/Cio-Bey-22/Control-Deck';
const path = require('path');
const ghEnv = Object.assign({}, process.env, { GH_TOKEN: token });
function api(args) {
  return execFileSync('gh', ['api', ...args], { encoding: 'utf8', env: ghEnv, stdio: ['ignore', 'pipe', 'pipe'] });
}
const mine = JSON.parse(api([REPO + '/releases?per_page=20'])).filter((x) => x.tag_name === tag);
const main = mine.find((x) => x.assets.some((a) => a.name === 'latest.yml'));
if (!main) {
  console.error(`\n${tag} için latest.yml yüklenmemiş; GitHub'daki release'i elle kontrol et.`);
  process.exit(1);
}
for (const extra of mine.filter((x) => x.id !== main.id)) {
  for (const a of extra.assets) {
    if (main.assets.some((m) => m.name === a.name)) continue;
    const file = path.join(__dirname, '..', 'dist', a.name);
    api(['--method', 'POST', '-H', 'Content-Type: application/octet-stream', '--input', file,
      `https://uploads.github.com/${REPO}/releases/${main.id}/assets?name=${encodeURIComponent(a.name)}`]);
  }
  api(['--method', 'DELETE', `${REPO}/releases/${extra.id}`]);
  console.log(`Aynı etiketle açılan fazladan release birleştirildi (${extra.id})`);
}
api(['--method', 'PATCH', `${REPO}/releases/${main.id}`, '-f', 'make_latest=true']);
console.log(`\n${tag} yayımlandı: https://github.com/Cio-Bey-22/Control-Deck/releases/tag/${tag}`);
