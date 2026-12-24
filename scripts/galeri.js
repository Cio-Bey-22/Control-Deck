'use strict';
// Checks every file in galeri/ the way the app does and writes galeri/liste.json, the list the app shows.
//   node scripts/galeri.js
// Prints what each design would run on somebody's PC: read it before a contribution is taken in.
const fs = require('fs');
const path = require('path');
const { readPackage, scrub } = require('../lib/share');
const { compileButtons } = require('../lib/actions');

const DIR = path.join(__dirname, '..', 'galeri');
const KINDS = { tasarimlar: 'tasarim', eklentiler: 'eklenti' };
const items = [];
const ids = new Set();
let wrong = 0;
const no = (file, why) => { wrong++; console.log(`✖ ${file}: ${why}`); };

for (const [folder, kind] of Object.entries(KINDS)) {
  for (const name of fs.readdirSync(path.join(DIR, folder)).sort()) {
    const file = `${folder}/${name}`;
    if (!/^[a-z0-9][a-z0-9-]{0,60}\.json$/.test(name)) { no(file, 'dosya adında küçük harf, rakam ve - olmalı'); continue; }
    const raw = fs.readFileSync(path.join(DIR, file), 'utf8');
    if (Buffer.byteLength(raw) > 3 * 1024 * 1024) { no(file, '3 MB üstünde'); continue; }
    let r;
    try { r = readPackage(raw); } catch (e) { no(file, e.message); continue; }
    if (r.kind !== kind) { no(file, 'yanlış klasörde'); continue; }
    const p = r.pkg;
    if (kind === 'eklenti') {
      if (p.id + '.json' !== name) no(file, `dosya adı "${p.id}.json" olmalı`);
      if (ids.has(p.id)) no(file, 'bu kimlik başka bir eklentide var');
      ids.add(p.id);
      if (p.hosts.length) console.log(`  ${file} şu sitelere sorar: ${p.hosts.join(', ')}`);
    } else {
      for (const x of compileButtons({ grid: p.grid, pages: p.pages }).pages) for (const b of x.buttons) if (b && b.error) console.log(`  ${file}: "${b.label || b.widget}" ${b.error}`);
      for (const x of r.risks) console.log(`  ${file}: ${x.where} ${x.text}`);
      // the same add-on in the gallery and inside a design should be the same file
      for (const a of p.addons) {
        const own = path.join(DIR, 'eklentiler', a.id + '.json');
        if (fs.existsSync(own) && JSON.stringify(readPackage(fs.readFileSync(own, 'utf8')).pkg) !== JSON.stringify(a)) no(file, `içindeki "${a.id}" eklentisi galeridekinden farklı`);
      }
    }
    const words = JSON.stringify(Object.assign({}, p, { images: undefined }));
    const mail = /[\w.+-]+@[\w-]+\.[a-z]{2,}/i.exec(words);
    if (mail) no(file, 'içinde e-posta adresi var: ' + mail[0]);
    if (scrub(words) !== words) no(file, 'içinde kullanıcı adı geçen bir dosya yolu var');
    items.push(Object.assign({ file, kind, name: p.name, icon: p.icon, author: p.author, desc: p.desc }, kind === 'eklenti' ? { id: p.id, version: p.version } : {}));
  }
}

if (wrong) { console.log(`\n${wrong} sorun var, liste.json yazılmadı.`); process.exit(1); }
fs.writeFileSync(path.join(DIR, 'liste.json'), JSON.stringify({ items }, null, 2) + '\n');
console.log(`✔ ${items.length} dosya tamam, liste.json yazıldı.`);
