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
if (r.status === 0) console.log(`\n${tag} yayımlandı: https://github.com/Cio-Bey-22/Control-Deck/releases/tag/${tag}`);
process.exit(r.status === null ? 1 : r.status);
