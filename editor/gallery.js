'use strict';
// Add-ons, the gallery and sharing designs. Loaded after editor.js and uses its helpers (h, edit, api, openModal…).

const REPO = 'https://github.com/Cio-Bey-22/Control-Deck';
DeckWidgets.ui.addonAsk = (w, op, value) => (op === 'get' ? api('POST', '/api/editor/addon-get', { k: w.tk, value }) : Promise.resolve({ ok: true })); // the preview saves nothing

async function loadAddons() {
  const r = await api('GET', '/api/editor/addons');
  S.addons = r.addons || [];
  return S.addons;
}
const addonOf = (id) => (S.addons || []).find((a) => a.id === id) || null;

function saveAs(name, text) {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
const slug = (s) => s.toLocaleLowerCase('tr').replace(/[çğıöşü]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' }[c])).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

/** A page as a small picture. images: the pictures of a package that is not installed yet. */
function miniPage(page, grid, style = {}, images = null) {
  const L = DeckWidgets.layout(page.buttons, grid.columns, grid.rows);
  const src = (f) => (images ? (images[f] ? `data:image/${/\.svg$/i.test(f) ? 'svg+xml' : 'png'};base64,${images[f]}` : '') : iconUrl(f));
  const box = h('div', { class: 'mini-page', style: `background:${style.background || '#0f1115'};grid-template-columns:repeat(${L.cols},1fr);grid-template-rows:repeat(${L.rows},1fr)` });
  if (style.wallpaper && src(style.wallpaper)) box.style.background = `center/cover url("${src(style.wallpaper)}")`;
  for (const it of L.items) {
    if (!it.b) continue;
    const icon = it.b.icon || (it.b.widget && (DeckWidgets.TYPES[it.b.widget] || {}).icon) || '';
    const c = h('i', { title: it.b.label || '', style: `background-color:${DeckWidgets.look.glass(it.b.color || style.keyColor || '#2b3040', style)}` }, IMAGE.test(icon) ? null : icon);
    if (IMAGE.test(icon) && src(icon)) c.style.backgroundImage = `url("${src(icon)}")`;
    DeckWidgets.place(c, it);
    box.append(c);
  }
  return h('div', { class: 'mini-card' }, box, h('b', { text: page.name }));
}

/** The buttons of a page moved to a grid with another number of columns: each stays where it was if it can. */
function regrid(buttons, from, to) {
  if (from === to) return buttons;
  const out = [];
  const taken = new Set();
  const wait = [];
  const room = (r, c, s) => { if (c + s.w > to) return false; for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (taken.has((r + y) * to + c + x)) return false; return true; };
  const put = (b, r, c, s) => { for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) taken.add((r + y) * to + c + x); setAt(out, r * to + c, b); };
  for (const it of DeckWidgets.layout(buttons, from, 1).items) {
    if (!it.b) continue;
    const s = { w: Math.min(it.w, to), h: it.h };
    if (room(it.r, it.c, s)) put(it.b, it.r, it.c, s); else wait.push([it.b, s]);
  }
  for (const [b, s] of wait) for (let i = 0; ; i++) if (room(Math.floor(i / to), i % to, s)) { put(b, Math.floor(i / to), i % to, s); break; }
  return out;
}

// ---------- taking in: a file or something from the gallery ----------

async function openPackageFile(file) {
  if (!file) return;
  if (file.size > 12 * 1024 * 1024) { toast('Dosya çok büyük', true); return; }
  openPackage({ text: await file.text() });
}

/** Shows what is inside and what it would do here; nothing is installed before the button at the bottom. */
async function openPackage(from, back) {
  const { body, close } = openModal('Yükleniyor…', { wide: true });
  body.append(h('p', { class: 'hint', text: 'Dosya inceleniyor…' }));
  const r = await api('POST', '/api/editor/share/read', from);
  if (!body.isConnected) return;
  if (!r.ok) { body.replaceChildren(h('p', { class: 'err', text: r.error || 'Dosya okunamadı' }), back ? h('button', { text: '‹ Geri', onclick: back }) : null); return; }
  const p = r.pkg;
  $('.modal-head h2').textContent = `${p.icon} ${p.name}`;
  const about = [p.author ? 'Yapan: ' + p.author : '', p.version ? 'Sürüm ' + p.version : ''].filter(Boolean).join(' · ');
  const top = [about ? h('p', { class: 'hint', text: about }) : null, p.desc ? h('p', { text: p.desc }) : null];
  const foot = (text, run) => row(back ? h('button', { text: '‹ Geri', onclick: back }) : null, h('span', { class: 'grow' }), h('button', {
    class: 'primary', text,
    onclick: async (e) => { e.target.disabled = true; try { await run(); } finally { e.target.disabled = false; } },
  }));

  if (r.kind === 'eklenti') {
    const old = r.installed[p.id];
    body.replaceChildren(...[...top,
      h('h4', { text: 'Bu eklenti ne yapabilir?' }),
      h('ul', { class: 'facts' },
        h('li', { text: p.hosts.length ? '🌐 İnternette sadece şu adreslere sorar: ' + p.hosts.join(', ') : '🔒 İnternete çıkamaz' }),
        ...addonReads(p).map((t) => h('li', { text: '👁️ ' + t })),
        h('li', { text: '🔒 Butonlarını, PIN\'ini, dosyalarını göremez; bilgisayarda bir şey çalıştıramaz' })),
      old ? h('p', { class: 'warn', text: `Bu eklenti zaten yüklü (sürüm ${old}). Kurarsan yerine geçer.` }) : null,
      h('details', { class: 'more' }, h('summary', { text: 'Kaynak kodunu göster' }), h('pre', { class: 'code-view', text: p.html })),
      foot(old ? 'Üzerine kur' : '🧩 Kur', async () => {
        const res = await api('POST', '/api/editor/share/install', { pkg: p });
        if (!res.ok) { toast(res.error, true); return; }
        await loadAddons();
        close();
        addAddonTile(res.id);
      })].filter(Boolean));
    return;
  }

  const allow = new Set();
  for (const x of r.risks) if (x.id.startsWith('e:') && r.installed[x.id.slice(2)]) x.text += ` (sende sürüm ${r.installed[x.id.slice(2)]} var, onun yerine geçer)`;
  const opt = { look: false, grid: p.grid.columns * p.grid.rows > S.data.grid.columns * S.data.grid.rows };
  const same = p.grid.columns === S.data.grid.columns && p.grid.rows === S.data.grid.rows;
  const riskList = r.risks.map((x) => h('label', { class: 'risk' }, h('input', { type: 'checkbox', onchange: (e) => { if (e.target.checked) allow.add(x.id); else allow.delete(x.id); } }),
    h('span', null, h('b', { text: x.where }), h('span', { class: 'mono', text: x.text }))));
  body.replaceChildren(...[...top,
    h('div', { class: 'mini-list' }, p.pages.map((page) => miniPage(page, p.grid, p.style, p.images))),
    riskList.length ? h('h4', { text: 'Bu bilgisayarda bir şey yapan parçalar' }) : null,
    riskList.length ? hint('Bunlar kapalı gelir. Ne yaptığını okuyup güvendiklerini işaretle; işaretlemediğin buton boş gelir, kutucuk hiç gelmez.') : h('p', { class: 'hint', text: '🔒 İçinde komut çalıştıran, program açan ya da yazı yazan bir şey yok.' }),
    ...riskList,
    riskList.length > 3 ? h('button', { class: 'ghost', text: 'Okudum, hepsini işaretle', onclick: () => riskList.forEach((x) => { const c = $('input', x); if (!c.checked) c.click(); }) }) : null,
    p.style ? check('Görünümü de al (renkler, duvar kâğıdı, yazı tipi) — şimdiki görünümünün yerine geçer', false, (v) => { opt.look = v; }) : null,
    same ? null : check(`Izgarayı ${p.grid.columns}×${p.grid.rows} yap (şu an ${S.data.grid.columns}×${S.data.grid.rows}); bütün sayfaların buna göre dizilir`, opt.grid, (v) => { opt.grid = v; }),
    foot(`Sayfaları ekle (${p.pages.length})`, async () => {
      const res = await api('POST', '/api/editor/share/install', { pkg: p, allow: [...allow], look: opt.look });
      if (!res.ok) { toast(res.error, true); return; }
      await loadAddons();
      addPages(res, !same && opt.grid);
      close();
      toast('Tasarım eklendi ✓ Beğenmezsen Ctrl+Z');
    })].filter(Boolean));
}

const addonReads = (p) => p.reads.map((x) => ({ media: 'Çalan şarkının adını görür', stats: 'İşlemci, bellek, ekran kartı kullanımını görür', push: 'Scriptlerinin gönderdiği değerleri görür' }[x])).filter(Boolean);

/** New pages behind the old ones; page buttons follow the new names. */
function addPages(res, takeGrid) {
  edit(() => {
    const names = {};
    const added = res.pages.map((p) => {
      const name = uniquePageName(p.name);
      if (!(p.name in names)) names[p.name] = name;
      const page = Object.assign({}, p, { name, buttons: p.buttons });
      S.data.pages.push(page);
      return page;
    });
    const fix = (a) => { if (!a) return; if (a.type === 'page' && names[a.page]) a.page = names[a.page]; (a.steps || []).forEach(fix); };
    if (takeGrid) {
      for (const p of S.data.pages) if (!added.includes(p)) p.buttons = regrid(p.buttons, S.data.grid.columns, res.grid.columns);
      S.data.grid = { columns: res.grid.columns, rows: res.grid.rows };
    }
    for (const p of added) {
      p.buttons.forEach((b) => { if (b) { freshId(b); fix(b.action); fix(b.longPress); if (b.toggle) fix(b.toggle.action); } });
      p.buttons = regrid(p.buttons, res.grid.columns, S.data.grid.columns);
    }
    if (res.style) S.data.style = Object.assign({}, DEFAULT_STYLE, res.style);
    const first = S.data.pages.indexOf(added.find((p) => !p.hidden) || added[0]);
    S.page = first;
    S.sel = null;
  });
}

// ---------- giving away ----------

function openShare(back) {
  const { body } = openModal('📤 Tasarımımı paylaş', { wide: true });
  const f = { which: new Set([S.page]), name: curPage().name, author: '', desc: '', icon: '🎨', look: true, keepText: false };
  const text = (label, key, props) => field(label, h('input', Object.assign({ value: f[key], style: 'width: 100%', oninput: (e) => { f[key] = e.target.value; } }, props)));
  const form = () => {
    body.replaceChildren(
      hint('Seçtiğin sayfalar, resimleri ve eklentileriyle tek bir dosya olur. Kişisel bilgiler çıkarılır; dosya kaydedilmeden önce içinde ne kaldığını görürsün.'),
      field('Hangi sayfalar?', h('div', { class: 'mini-list pickable' }, S.data.pages.map((p, i) => {
        const card = miniPage(p, S.data.grid, S.data.style);
        card.classList.toggle('on', f.which.has(i));
        card.onclick = () => { if (f.which.has(i)) f.which.delete(i); else f.which.add(i); card.classList.toggle('on', f.which.has(i)); };
        return card;
      }))),
      row(text('Tasarımın adı', 'name', { maxLength: 40 }), text('Simgesi', 'icon', { maxLength: 8, style: 'width: 70px' })),
      text('Kısa açıklama', 'desc', { maxLength: 300, placeholder: 'Örn. Yayın yaparken kullandığım OBS ve ses butonları' }),
      text('Yapan (isteğe bağlı; takma ad olabilir)', 'author', { maxLength: 40 }),
      check('Görünüm de girsin (renkler, duvar kâğıdı, yazı tipi)', f.look, (v) => { f.look = v; }),
      check('"Yazı yaz" butonlarındaki metinler de kalsın', f.keepText, (v) => { f.keepText = v; }),
      row(back ? h('button', { text: '‹ Geri', onclick: back }) : null, h('span', { class: 'grow' }), h('button', { class: 'primary', text: 'Devam ›', onclick: look })));
  };
  const look = async () => {
    const r = await api('POST', '/api/editor/share/make', { data: clean(S.data), which: [...f.which], name: f.name, author: f.author, desc: f.desc, icon: f.icon, look: f.look, keepText: f.keepText });
    if (!r.ok) { toast(r.error || 'Hazırlanamadı', true); return; }
    const p = r.pkg;
    const file = (slug(p.name) || 'tasarim') + '.deck.json';
    const list = (items) => h('ul', { class: 'facts' }, items.map((t) => h('li', { text: t })));
    const labels = [...new Set(p.pages.flatMap((x) => x.buttons.filter(Boolean).flatMap((b) => [b.label, b.toggle && b.toggle.label, b.opt && b.opt.title])).filter(Boolean))];
    body.replaceChildren(...[
      h('div', { class: 'mini-list' }, p.pages.map((x) => miniPage(x, p.grid, p.style, p.images))),
      h('h4', { text: `Çıkarılan kişisel bilgiler (${r.removed.length})` }),
      r.removed.length ? list(r.removed) : hint('Çıkarılacak bir şey yoktu.'),
      h('h4', { text: 'Dosyada kalan ve herkesin okuyabileceği yazılar' }),
      hint('Bunları oku. Adres, şifre, isim gibi paylaşmak istemediğin bir şey varsa geri dönüp butonu düzelt ya da sayfayı çıkar. Resimleri program okuyamaz; onlara da sen bak.'),
      labels.length ? h('p', { class: 'mono small', text: labels.join(' · ') }) : null,
      r.review.length ? list(r.review) : null,
      row(h('button', { text: '‹ Geri', onclick: form }), h('span', { class: 'grow' }),
        h('button', { text: '🌐 Galeriye gönder', onclick: () => { saveAs(file, JSON.stringify(p, null, 1)); sendToGallery(file); } }),
        h('button', { class: 'primary', text: '💾 Dosyaya kaydet', onclick: () => { saveAs(file, JSON.stringify(p, null, 1)); toast(`${file} indirildi ✓ Arkadaşın Galeri → Dosyadan ekle ile açabilir`); } })),
    ].filter(Boolean));
  };
  form();
}

/** The gallery is a folder on GitHub: a form there, the file dropped into it, and somebody looks at it before it gets in. */
function sendToGallery(file) {
  const { body, close } = openModal('🌐 Galeriye gönder');
  body.append(
    h('ol', { class: 'steps' },
      h('li', { text: `${file} dosyası İndirilenler klasörüne kaydedildi.` }),
      h('li', { text: 'Aşağıdaki düğme GitHub\'da bir form açar (ücretsiz bir GitHub hesabı gerekir).' }),
      h('li', { text: 'Dosyayı formdaki kutuya sürükle ve gönder.' }),
      h('li', { text: 'İncelendikten sonra galeride herkese görünür.' })),
    hint('Form ve dosya herkese açıktır; GitHub kullanıcı adın da görünür.'),
    row(h('span', { class: 'grow' }), h('button', { class: 'primary', text: 'GitHub\'daki formu aç', onclick: () => { window.open(REPO + '/issues/new?template=galeri.yml', '_blank', 'noopener'); close(); } })));
}

// ---------- the gallery window ----------

function openGallery(tab = 'tasarim') {
  const { body } = openModal('🧩 Galeri', { wide: true });
  const again = () => openGallery(tab);
  const list = h('div', { class: 'gal-list' });
  const pickFile = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: (e) => { const f = e.target.files[0]; e.target.value = ''; openPackageFile(f); } });
  const draw = async () => {
    list.replaceChildren(h('p', { class: 'hint', text: 'Yükleniyor…' }));
    if (tab === 'mine') { drawMine(list, again); return; }
    const r = await api('GET', '/api/editor/gallery');
    if (!list.isConnected || tab === 'mine') return;
    if (!r.ok) { list.replaceChildren(h('p', { class: 'err', text: r.error })); return; }
    const items = r.items.filter((x) => x.kind === tab);
    list.replaceChildren(...items.map((x) => h('button', { class: 'gal-card', onclick: () => openPackage({ file: x.file }, again) },
      h('span', { class: 'gal-icon', text: x.icon }), h('span', { class: 'gal-text' }, h('b', { text: x.name }), h('span', { text: x.desc }), x.author ? h('small', { text: x.author }) : null))));
    if (!items.length) list.append(h('p', { class: 'hint', text: 'Henüz bir şey yok. İlk paylaşan sen ol!' }));
  };
  const tabs = h('div');
  const drawTabs = () => tabs.replaceChildren(seg([['tasarim', '🎨 Tasarımlar'], ['eklenti', '🧩 Eklentiler'], ['mine', 'Yüklü eklentilerim']], tab, (v) => { tab = v; drawTabs(); draw(); }));
  drawTabs();
  body.append(row(tabs, h('span', { class: 'grow' }), h('label', { class: 'upload', title: 'Bir arkadaşının gönderdiği .json dosyası' }, '📥 Dosyadan ekle', pickFile), h('button', { text: '📤 Tasarımımı paylaş', onclick: () => openShare(again) })), list);
  draw();
}

async function drawMine(list, again) {
  await loadAddons();
  if (!list.isConnected) return;
  const used = (id) => S.data.pages.reduce((n, p) => n + p.buttons.filter((b) => b && b.widget === 'addon' && b.opt && b.opt.addon === id).length, 0);
  list.replaceChildren(
    h('button', { class: 'gal-card new', onclick: () => editAddon(null, again) }, h('span', { class: 'gal-icon', text: '✏️' }), h('span', { class: 'gal-text' }, h('b', { text: 'Yeni eklenti yaz' }), h('span', { text: 'HTML, CSS ve JavaScript ile kendi kutucuğun' }))),
    ...S.addons.map((a) => h('div', { class: 'gal-card' }, h('span', { class: 'gal-icon', text: a.icon }),
      h('span', { class: 'gal-text' }, h('b', { text: a.name }), h('span', { text: a.desc || a.id }), h('small', { text: `Sürüm ${a.version} · ${used(a.id)} kutucukta` })),
      h('span', { class: 'gal-tools' },
        h('button', { text: '+ Ekle', title: 'Bu sayfaya kutucuk olarak ekle', onclick: () => { S.modalClose(); addAddonTile(a.id); } }),
        h('button', { class: 'ghost icon', text: '✏️', title: 'Düzenle', onclick: () => editAddon(a.id, again) }),
        h('button', { class: 'ghost icon', text: '💾', title: 'Dosyaya kaydet (paylaşmak için)', onclick: async () => { const r = await api('GET', '/api/editor/addon-file?id=' + a.id); if (r.ok) saveAs(a.id + '.eklenti.json', JSON.stringify(r.addon, null, 2)); } }),
        h('button', { class: 'ghost icon', text: '🗑', title: 'Sil', onclick: async () => {
          const n = used(a.id);
          if (!confirm(`"${a.name}" silinsin mi?` + (n ? ` ${n} kutucuk boş kalır.` : ''))) return;
          const r = await api('POST', '/api/editor/addon/delete', { id: a.id });
          if (!r.ok) toast(r.error, true);
          drawMine(list, again);
        } })))));
}

function addAddonTile(id) {
  const a = addonOf(id);
  if (!a) return;
  const b = { label: a.name, widget: 'addon', span: { w: Math.min(a.size.w, S.data.grid.columns), h: a.size.h }, opt: { addon: id, id: newId() } };
  edit(() => { const i = findSpot(curPage(), b.span.w, b.span.h); setAt(curPage().buttons, i, b); S.sel = i; S.tab = 'widget'; });
  toast(`${a.icon} ${a.name} bu sayfaya eklendi ✓`);
}

// ---------- writing an add-on ----------

const SAMPLE = `<style>
  body { display: flex; flex-direction: column; align-items: center; justify-content: center; }
  b { font-size: 30vmin; }
  button { font-size: 10vmin; padding: 3vmin 6vmin; border: 0; border-radius: 3vmin; }
</style>

<b id="n"></b>
<button id="add">Bas</button>

<script>
  // deck.settings: kutucuğun ayarları, deck.saved: en son kaydettiğin değer
  let n = deck.saved || 0;
  const draw = () => { document.getElementById('n').textContent = n; };
  document.getElementById('add').onclick = () => { n++; draw(); deck.save(n); };
  deck.on('saved', (v) => { n = v || 0; draw(); }); // başka bir cihazda değişti
  draw();
</script>
`;

async function editAddon(id, back) {
  let a = { id: '', name: '', icon: '🧩', author: '', version: '1.0', desc: '', size: { w: 1, h: 1 }, reads: [], hosts: [], settings: [], html: SAMPLE };
  if (id) {
    const r = await api('GET', '/api/editor/addon-file?id=' + id);
    if (!r.ok) { toast(r.error, true); return; }
    a = r.addon;
  }
  const { body, close } = openModal(id ? `✏️ ${a.name}` : '✏️ Yeni eklenti', { wide: true });
  const input = (label, key, props) => field(label, h('input', Object.assign({ value: a[key], oninput: (e) => { a[key] = e.target.value; } }, props)));
  const code = h('textarea', { class: 'code', spellcheck: false, value: a.html, oninput: (e) => { a.html = e.target.value; }, onkeydown: (e) => {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    code.setRangeText('  ', code.selectionStart, code.selectionEnd, 'end');
    a.html = code.value;
  } });
  const settings = h('textarea', { class: 'code short', spellcheck: false, value: a.settings.length ? JSON.stringify(a.settings, null, 2) : '', placeholder: '[ { "key": "takim", "label": "Takım adı", "type": "text", "default": "Ev" } ]' });
  const read = (key, label) => check(label, a.reads.includes(key), (v) => { a.reads = a.reads.filter((x) => x !== key).concat(v ? key : []); });
  const save = async () => {
    if (settings.value.trim()) { try { a.settings = JSON.parse(settings.value); } catch (e) { toast('Ayarlar JSON olarak okunamadı: ' + e.message, true); return false; } } else a.settings = [];
    if (!a.name.trim()) { toast('Eklentiye bir ad ver', true); return false; }
    const wanted = id || slug(a.name);
    if (!id && addonOf(wanted) && !confirm('Bu adla bir eklenti var. Yerine geçsin mi?')) return false;
    const r = await api('POST', '/api/editor/addon/save', { addon: Object.assign({}, a, { deck: 'eklenti', id: wanted }) });
    if (!r.ok) { toast(r.error, true); return false; }
    id = r.id;
    await loadAddons();
    toast('Kaydedildi ✓');
    return true;
  };
  body.append(
    row(input('Ad', 'name', { maxLength: 40 }), input('Simge', 'icon', { maxLength: 8, style: 'width: 70px' }), input('Sürüm', 'version', { maxLength: 20, style: 'width: 80px' }), input('Yapan', 'author', { maxLength: 40 })),
    input('Kısa açıklama', 'desc', { maxLength: 300, style: 'width: 100%' }),
    field('HTML, CSS, JavaScript', code),
    h('details', { class: 'more' }, h('summary', { text: 'İzinler ve ayarlar' }),
      field('İnternetten veri alacağı siteler (virgülle ayır)', h('input', { class: 'mono', style: 'width: 100%', value: a.hosts.join(', '), placeholder: 'api.ornek.com', oninput: (e) => { a.hosts = e.target.value.split(/[\s,]+/).filter(Boolean); } }), hint('Koddan deck.get("https://api.ornek.com/…").then(yazi => …) ile alınır.')),
      read('media', 'Çalan şarkıyı görsün (deck.data.media)'), read('stats', 'Sistem bilgisini görsün (deck.data.stats)'), read('push', 'Scriptlerin gönderdiği değerleri görsün (deck.data.push)'),
      field('Kullanıcının değiştirebileceği ayarlar (JSON)', settings, hint('type: text, number, check, color ya da select ("options": ["a", "b"]). Koddan deck.settings.takim gibi okunur.'))),
    row(back ? h('button', { text: '‹ Geri', onclick: back }) : null, h('button', { class: 'ghost', text: '📖 Nasıl yazılır?', onclick: () => window.open(REPO + '/blob/main/EKLENTI.md', '_blank', 'noopener') }), h('span', { class: 'grow' }),
      h('button', { text: 'Kaydet', onclick: save }), h('button', { class: 'primary', text: 'Kaydet ve sayfaya ekle', onclick: async () => { if (await save()) { close(); addAddonTile(id); } } })));
}

// ---------- settings of the tiles ----------

TILE_FIELDS.addon = (body, o, set, b, rerender) => {
  const a = addonOf(o.addon);
  if (!S.addons) { loadAddons().then(rerender); }
  body.append(field('Hangi eklenti?', S.addons && S.addons.length
    ? select([['', 'Seç…'], ...S.addons.map((x) => [x.id, `${x.icon} ${x.name}`])], a ? a.id : '', (v) => edit(() => { b.opt = { addon: v || undefined, id: newId() }; b.label = v ? addonOf(v).name : ''; }, { after: () => { renderGrid(); renderInspector(); } }))
    : hint('Henüz yüklü eklenti yok.'),
  row(h('button', { id: 'pick-addon', text: '🧩 Galeriden ekle', onclick: () => openGallery('eklenti') }), h('button', { class: 'ghost', text: '✏️ Kendin yaz', onclick: () => editAddon(null) }))));
  if (!a) return;
  if (a.desc) body.append(hint(a.desc));
  const now = Object.assign({}, o.set);
  const put = (k, v) => set('set', Object.assign({}, (b.opt || {}).set, { [k]: v }), renderGrid);
  for (const s of a.settings) {
    const v = now[s.key] === undefined ? s.default : now[s.key];
    if (s.type === 'check') body.append(check(s.label, !!v, (x) => put(s.key, x)));
    else if (s.type === 'select') body.append(field(s.label, select(s.options.map((x) => [x, x]), String(v), (x) => put(s.key, x))));
    else if (s.type === 'number') body.append(field(s.label, h('input', { type: 'number', class: 'num', value: v, oninput: (e) => { if (e.target.value !== '') put(s.key, Number(e.target.value)); } })));
    else if (s.type === 'color') body.append(field(s.label, h('input', { type: 'color', value: v || '#5b8def', oninput: (e) => put(s.key, e.target.value) })));
    else body.append(field(s.label, h('input', { value: v, maxLength: 300, style: 'width: 100%', oninput: (e) => put(s.key, e.target.value) })));
  }
  body.append(h('button', { class: 'ghost', text: '✏️ Kodunu düzenle', onclick: () => editAddon(a.id) }));
};

TILE_FIELDS.radio = (body, o, set, b) => {
  const list = o.stations || [];
  const move = (i, d) => { const l = list.slice(); [l[i], l[i + d]] = [l[i + d], l[i]]; set('stations', l); };
  body.append(titleField(b, 'Radyo'), field('Radyolar', h('div', { class: 'city-list' }, list.map((s, i) => h('div', { class: 'row' }, h('span', { class: 'grow', text: '📻 ' + s.name, title: s.url }),
    h('button', { class: 'ghost icon', text: '↑', disabled: i === 0, onclick: () => move(i, -1) }),
    h('button', { class: 'ghost icon', text: '✕', title: 'Çıkar', onclick: () => set('stations', list.length > 1 ? list.filter((x) => x !== s) : undefined) })))),
  list.length < 30 ? h('button', { id: 'pick-radio', text: '+ Radyo ekle', onclick: () => pickRadio((s) => set('stations', list.concat({ name: s.name, url: s.url }))) }) : null));
};

function pickRadio(onPick) {
  const { body, close } = openModal('📻 Radyo ekle');
  const list = h('div', { class: 'app-list' });
  let timer = null;
  let asked = 0;
  const look = async (q) => {
    const me = ++asked;
    if (/^https?:\/\/\S+$/i.test(q)) { list.replaceChildren(h('button', { class: 'app', onclick: () => { close(); onPick({ name: new URL(q).hostname, url: q }); } }, h('span', { class: 'app-name', text: 'Bu yayın adresini ekle' }), h('span', { class: 'app-id', text: q }))); return; }
    list.replaceChildren(h('div', { class: 'pad hint', text: 'Aranıyor…' }));
    const r = await api('GET', '/api/editor/radios?q=' + encodeURIComponent(q));
    if (me !== asked) return;
    if (!r.ok || !r.radios.length) { list.replaceChildren(h('div', { class: 'pad hint', text: r.error || 'Bulunamadı' })); return; }
    list.replaceChildren(...r.radios.map((s) => h('button', { class: 'app', onclick: () => { close(); onPick(s); } }, h('span', { class: 'app-name', text: s.name }), h('span', { class: 'app-id', text: s.where }))));
  };
  const search = h('input', { class: 'search', placeholder: 'Radyo adı ya da yayın adresi (https://…)', oninput: (e) => { clearTimeout(timer); timer = setTimeout(() => look(e.target.value.trim()), 400); } });
  body.append(search, list);
  look('');
  search.focus();
}

// ---------- sound files ----------

const canPick = () => !!(window.deckApp && window.deckApp.pathOf);
const soundPicker = (multiple, onPick) => h('input', { type: 'file', accept: 'audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.opus', multiple, hidden: true, onchange: (e) => {
  const files = [...e.target.files].map((f) => ({ name: f.name.replace(/\.[^.]+$/, ''), path: window.deckApp.pathOf(f) })).filter((f) => f.path);
  e.target.value = '';
  if (files.length) onPick(files);
} });

function playFields(body, a, opts) {
  body.append(field('Ne yapsın?', seg([['play', '▶ Ses çal'], ['stop', '⏹ Çalan sesleri durdur']], a.do || 'play', (v) => edit(() => { a.do = v; if (v === 'play') delete a.do; }, { after: opts.rerender }))));
  if (a.do === 'stop') return;
  const b = opts.button;
  body.append(
    field('Ses dosyası', h('input', { id: rootId(opts, 'f-file'), class: 'mono', value: a.file || '', placeholder: 'C:\\…\\alkis.mp3', style: 'width: 100%', oninput: (e) => setter(a, 'file')(e.target.value.trim().replace(/^"|"$/g, '')) }),
      canPick() ? h('label', { class: 'upload' }, '📂 Dosya seç', soundPicker(false, ([f]) => edit(() => { a.file = f.path; if (b && (!b.label || b.label === 'Ses')) b.label = f.name.slice(0, 40); }, { after: () => { renderGrid(); if (b) renderInspector(); else opts.rerender(); } }))) : null),
    field('Ses düzeyi (%)', number(a.volume || 100, 1, 100, (v) => setter(a, 'volume')(v === 100 ? undefined : v))),
    field('Hangi aygıttan çalsın?', row(a.device ? h('span', { class: 'app-chip', text: '🔈 ' + a.device }) : h('span', { class: 'hint', text: 'Varsayılan çıkış' }),
      h('button', { text: '🔈 Seç', onclick: () => pickDevice('output', false, (d) => edit(() => { a.device = d.name; }, { after: opts.rerender })) }),
      a.device ? h('button', { class: 'ghost', text: '✕', title: 'Varsayılan çıkış', onclick: () => edit(() => { delete a.device; }, { after: opts.rerender }) }) : null)),
    field('Çalarken bir daha basınca', select([['restart', 'Baştan başlasın'], ['stop', 'Dursun'], ['mix', 'Üst üste çalsın']], a.again || 'restart', (v) => edit(() => { if (v === 'restart') delete a.again; else a.again = v; }))),
    hint('Ses bu bilgisayarın hoparlöründen çıkar. Discord\'dakiler duysun istiyorsan Soundpad butonunu kullan.'));
}

/** Several sound files at once: a page with a button for each. */
function makeSoundBoard() {
  if (!canPick()) { toast('Bu, sadece Control Deck uygulamasında çalışır', true); return; }
  const input = soundPicker(true, (files) => {
    const colors = ['#2f855a', '#2b6cb0', '#b7791f', '#9b2c2c', '#6b46c1', '#0e7490'];
    edit(() => {
      S.data.pages.push({ name: uniquePageName('Sesler'), buttons: [{ label: 'Durdur', icon: '⏹️', color: '#4a5568', action: { type: 'play', do: 'stop' } },
        ...files.slice(0, 60).map((f, i) => ({ label: f.name.slice(0, 40), icon: '🔊', color: colors[i % colors.length], action: { type: 'play', file: f.path } }))] });
      S.page = S.data.pages.length - 1;
      S.sel = null;
    });
    toast(`${Math.min(60, files.length)} ses eklendi ✓`);
  });
  document.body.append(input);
  input.click();
  setTimeout(() => input.remove(), 120000);
}

$('#btn-gallery').addEventListener('click', () => openGallery());
loadAddons();
