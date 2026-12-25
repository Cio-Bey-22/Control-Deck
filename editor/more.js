'use strict';
/* Settings of the newer tiles and buttons (public/more.js, lib/tiles-more.js): stacks, sound routing, screen and cameras,
 * batteries, time at the PC, Spotify, Steam friends, Home Assistant; and their sections in the settings window.
 * Loaded after editor.js and uses its helpers. */

Object.assign(WIDGET_HINT, {
  stack: 'Birkaç kutucuk tek yerde durur. Panelde yukarı ya da aşağı kaydırınca (ya da noktalara dokununca) sıradaki gelir; elle seçtiğin 45 saniye kalır. Ses çubuğu gibi parmakla kaydırılan kutucuklarda noktaları kullan. "Akıllı": zamanlayıcı çalışırken, müzik çalarken ya da ses kanalındayken ilgili kutucuk kendiliğinden öne gelir.',
  balance: 'Kullanılan hoparlörün ya da kulaklığın sağ-sol dengesi. Bazı aygıtlar desteklemez.',
  routes: 'Her programın sesini ayrı bir aygıta gönderir: oyun kulaklıkta, müzik hoparlörde. Programa dokun, aygıtı seç. Bazı programlar değişikliği ancak yeniden açılınca uygular.',
  listen: 'Bilgisayarın sesi bu tabletten ya da telefondan gelir (hoparlöründen ya da takılı kulaklıktan). Ses yarım saniye kadar geriden gelebilir. Ekran kilitlenirse durur.',
  spectrum: 'Bilgisayarda çalan sese göre oynayan çubuklar. Sadece ekranda göründükçe çalışır.',
  screen: 'Bilgisayarın ekranı ya da tek bir program, saniyede birkaç kare. Dokununca büyür. PIN\'i bilen ve bu kutucuğu gören herkes ekranını görür.',
  camera: 'Evdeki bir IP kamera. Görüntüyü bu bilgisayar alır, kameranın şifresi tablete gönderilmez. Dokununca büyür.',
  battery: 'Pilini Windows\'a bildiren cihazlar: dizüstü, Bluetooth kulaklık ve fare, Xbox kolu; Logitech cihazları için G HUB açık olmalı. Bazı kablosuz cihazlar pilini sadece kendi programına söyler.',
  usage: 'Bilgisayar başında geçen süre ve en çok kullandığın programlar. Sadece bu bilgisayarda tutulur (son 14 gün); 5 dakika dokunmazsan sayılmaz. Bu kutucuk paneldeyken çalışır, kaldırınca sayma durur.',
  spotify: 'Sıradaki şarkılar ya da çalma listelerin; dokununca çalar. Spotify Premium ve ⚙️ Ayarlar → Spotify bağlantısı gerekir. Şarkıya geçmek, aradaki şarkıları atlar.',
  friends: 'Çevrimiçi Steam arkadaşların ve oynadıkları oyun; dokununca bilgisayarda sohbet açılır. Önce ⚙️ Ayarlar → Steam arkadaşları.',
  ha: 'Home Assistant\'taki cihazların: dokununca açılır ya da kapanır, lambaların altındaki çubuk parlaklıktır. Önce ⚙️ Ayarlar → Home Assistant.',
});

const chipInput = (value, text, onRemove) => h('span', { class: 'chip on', title: value }, text + ' ', h('button', { class: 'chip-x', text: '✕', title: 'Çıkar', onclick: onRemove }));
const settingsLink = (text, where) => h('button', { class: 'ghost', text: '⚙️ ' + text, onclick: () => openSettings(where) });

Object.assign(TILE_FIELDS, {
  stack(body, o, set, b, rerender) {
    const items = b.items || (b.items = []);
    if (S.sub !== null && !items[S.sub]) S.sub = null;
    const change = (fn) => edit(() => { fn(); }, { after: rerender });
    const move = (i, d) => change(() => { [items[i], items[i + d]] = [items[i + d], items[i]]; if (S.sub === i) S.sub = i + d; });
    body.append(
      field('Ne zaman değişsin?', select([['smart', 'Akıllı: çalan, sayan, konuşulan öne gelsin'], ['rotate', 'Hep sırayla dönsün'], ['hand', 'Sadece ben değiştireyim']], o.mode || 'smart', (v) => set('mode', v === 'smart' ? undefined : v))),
      o.mode === 'hand' ? '' : field('Kaç saniyede bir sıradaki gelsin?', number(o.every || 15, 5, 600, (v) => set('every', v === 15 ? undefined : v, renderGrid))),
      field('Yığındaki kutucuklar', h('div', { class: 'stack-list' }, items.map((it, i) => h('div', { class: 'row stack-item' + (S.sub === i ? ' on' : '') },
        h('button', { class: 'ghost grow stack-name', text: `${(DeckWidgets.TYPES[it.widget] || {}).icon || '❔'} ${DeckWidgets.titleOf(it)}`, title: 'Ayarlarını aç', onclick: () => { S.sub = S.sub === i ? null : i; rerender(); } }),
        h('button', { class: 'ghost icon', text: '↑', disabled: i === 0, onclick: () => move(i, -1) }),
        h('button', { class: 'ghost icon', text: '↓', disabled: i === items.length - 1, onclick: () => move(i, 1) }),
        h('button', { class: 'ghost icon', text: '✕', title: 'Yığından çıkar', onclick: () => change(() => { items.splice(i, 1); S.sub = null; }) })))),
      items.length < 8 ? h('button', { id: 'stack-add', text: '+ Kutucuk ekle', onclick: () => change(() => { items.push({ widget: 'clock' }); S.sub = items.length - 1; }) }) : null));
    if (S.sub === null) return;
    const it = items[S.sub];
    const box = h('div', { class: 'stack-edit' }, h('h2', { text: `${S.sub + 1}. kutucuk` }));
    body.append(box);
    widgetTab(box, it, true);
    box.append(titleField(it, DeckWidgets.titleOf({ widget: it.widget })), colorField(it, 'color', 'Arka plan rengi', COLORS, 'Varsayılan'));
    if (DeckWidgets.CTL[it.widget]) return;
    box.append(check('Dokununca bir eylem çalışsın', !!it.action, (v) => edit(() => { if (v) it.action = (WIDGET_ACTION[it.widget] || DEFAULT_ACTION.open)(it); else delete it.action; }, { after: rerender })));
    if (it.action) {
      const wrap = h('div', { class: 'action' });
      box.append(wrap);
      renderAction(wrap, it.action, {});
    }
  },

  spectrum(body, o, set) {
    body.append(
      field('Nasıl görünsün?', seg([['bars', 'Çubuklar'], ['mirror', 'Ortadan iki yana'], ['wave', 'Dalga']], o.look || 'bars', (v) => set('look', v === 'bars' ? undefined : v))),
      field('Rengi', row(h('input', { type: 'color', value: o.color || '#3dd68c', oninput: (e) => set('color', e.target.value, renderGrid) }), o.color ? h('button', { class: 'ghost', text: 'Varsayılan', onclick: () => set('color', undefined) }) : null)));
  },

  screen(body, o, set, b, rerender, inStack) {
    const one = o.app !== undefined; // '': "one program" was picked, but not yet which
    const change = (patch) => edit(() => {
      b.opt = Object.assign({}, b.opt, patch);
      for (const k of Object.keys(b.opt)) if (b.opt[k] === undefined) delete b.opt[k];
      if (!Object.keys(b.opt).length) delete b.opt;
    }, { after: rerender });
    const pick = () => pickWindow((exe) => change({ app: exe }));
    body.append(field('Ne görünsün?', seg([[false, 'Bütün ekran'], [true, 'Tek program']], one, (v) => change(v ? { app: '', touch: 'bg', away: true, open: inStack ? undefined : true, screen: undefined } : { app: undefined, away: undefined, touch: undefined }))));
    if (one) {
      body.append(field('Hangi program?', row(
        o.app ? h('span', { class: 'app-chip', text: '🪟 ' + o.app }) : h('span', { class: 'hint', text: 'Seçilmedi' }),
        h('button', { id: 'pick-window', text: o.app ? 'Değiştir' : '🪟 Açık programlardan seç', onclick: pick })), hint('Program bilgisayarda açık olmalı; kapanıp açılınca kutucuk onu kendisi bulur. Birkaç penceresi varsa en son kullandığın gösterilir.')),
      check('📲 İkinci ekran gibi: pencere sadece tablette dursun', o.away === true, (v) => set('away', v || undefined)),
      hint('Sayfaya geçince pencere monitörden çekilip tabletin boyuna gelir, monitörün boş kalır. Sayfadan çıktıktan 1 dakika sonra ya da "Bilgisayara geri ver" deyince eski yerine döner. Kapalıyken pencere monitörde kalır; üstünü başka bir pencere kapatırsa görüntü donabilir, dokunuşlar işlemeyebilir.'),
      check('👆 Dokunarak kullan', !!o.touch, (v) => set('touch', v ? 'bg' : undefined)));
      if (o.touch) {
        body.append(h('div', { class: 'sub-opts' },
          seg([['bg', 'Fareye dokunmadan'], ['mouse', 'Gerçek fareyle']], o.touch, (v) => set('touch', v)),
          hint('Dokun: tıkla. Sürükle: kaydır. Uzun bas: sağ tık. Sağ kenardaki düğmeden yazı yazılır. "Fareye dokunmadan" tarayıcı, Discord ve Spotify gibi programlarda çalışır; program tepki vermezse "Gerçek fareyle"yi seç (pencere öne gelir, ikinci ekran kapalıyken çalışır).')));
      }
    }
    const list = select([['0', 'Hepsi (panelde düğmeyle değişir)'], ['1', '1. ekran']], '0', (v) => set('screen', Number(v) || undefined));
    api('GET', '/api/editor/screens').then((r) => {
      const n = Math.max(r.n || 1, o.screen || 1);
      list.replaceChildren(h('option', { value: '0', text: n > 1 ? 'Hepsi (panelde düğmeyle değişir)' : 'Bilgisayarın ekranı' }), ...(n > 1 ? Array.from({ length: n }, (_, i) => h('option', { value: String(i + 1), text: `${i + 1}. ekran` })) : []));
      list.value = String(o.screen || 0);
    });
    if (!one) body.append(field('Hangi ekran?', list), check('👆 Dokunarak kullan', !!o.touch, (v) => set('touch', v ? 'mouse' : undefined)), hint('Tam ekrandayken dokunduğun yere bilgisayarın faresi tıklar; sürüklemek kaydırır.'));
    body.append(field('Görüntü', seg([['s', 'Hafif'], ['m', 'Normal'], ['l', 'Keskin']], o.q || 'm', (v) => set('q', v === 'm' ? undefined : v)), hint('Eski bir tablette takılıyorsa "Hafif" seç.')),
      field('Yerleşim', seg([['contain', 'Tamamı görünsün'], ['cover', 'Kutucuğu doldursun']], o.fit || 'contain', (v) => set('fit', v === 'contain' ? undefined : v)), hint('"Doldursun" siyah boşlukları kapatır ama ekranın kenarlarını keser.')));
    if (!inStack) body.append(check('Sayfa açılınca tam ekran olsun', o.open === true, (v) => set('open', v || undefined)), hint('Bu sayfaya geçince görüntü tabletin bütün ekranını kaplar; dokununca (dokunarak kullanıyorsan sağ kenardaki ✕ ile) butonlara dönersin. Kapalıyken de kutucuğa dokunmak tam ekran yapar.'));
  },

  camera(body, o, set, b) {
    const out = h('div', { class: 'cam-test' });
    const url = h('input', { id: 'f-cam', class: 'mono', value: o.url || '', placeholder: 'http://192.168.1.60/video', style: 'width: 100%', oninput: (e) => set('url', e.target.value.trim() || undefined, renderGrid) });
    const test = h('button', { text: '📹 Dene', onclick: async () => {
      test.disabled = true;
      out.replaceChildren(hint('Kameradan bir kare isteniyor…'));
      const r = await api('POST', '/api/editor/camera/test', { url: url.value.trim() });
      test.disabled = false;
      out.replaceChildren(r.ok ? h('img', { src: `data:${r.type};base64,${r.image}`, alt: 'Kameradan gelen kare' }) : h('p', { class: 'err', text: r.error || 'Görüntü alınamadı' }));
    } });
    body.append(titleField(b, 'Örn. Kapı'),
      field('Kameranın adresi', url, row(test), out,
        hint('Kameranın "snapshot" (resim) ya da "MJPEG" adresi. Şifre gerekiyorsa: http://kullanıcı:şifre@192.168.1.60/… Telefondaki "IP Webcam" uygulaması da olur: http://telefon-adresi:8080/video'),
        hint('rtsp:// adresleri için bu bilgisayarda ffmpeg kurulu olmalı (komut istemi: winget install ffmpeg).')),
      field('Görüntü', seg([['cover', 'Kutucuğu doldursun'], ['contain', 'Tamamı görünsün']], o.fit || 'cover', (v) => set('fit', v === 'cover' ? undefined : v))));
  },

  battery(body, o, set) {
    body.append(field('Kaç yüzdeye inince kırmızı olsun?', number(o.low === undefined ? 15 : o.low, 0, 50, (v) => set('low', v === 15 ? undefined : v, renderGrid))));
  },

  usage(body, o, set) {
    body.append(field('İlk ne görünsün?', seg([['today', 'Bugün'], ['week', 'Son 7 gün']], o.show || 'today', (v) => set('show', v === 'today' ? undefined : v))),
      h('button', { class: 'ghost', text: '🗑 Bütün süreleri sil', onclick: async () => {
        if (!confirm('Kaydedilen bütün bilgisayar süreleri silinsin mi? Geri alınamaz.')) return;
        const r = await api('POST', '/api/editor/usage/clear');
        toast(r.ok ? 'Süreler silindi' : r.error || 'Silinemedi', !r.ok);
      } }));
  },

  spotify(body, o, set, b) {
    body.append(titleField(b, o.show === 'lists' ? 'Çalma listelerim' : 'Sıradakiler'),
      field('Ne gösterilsin?', seg([['queue', 'Sıradaki şarkılar'], ['lists', 'Çalma listelerim']], o.show || 'queue', (v) => set('show', v === 'queue' ? undefined : v))), settingsLink('Spotify bağlantısı', 'spotify'));
  },

  friends(body, o, set, b) { body.append(titleField(b, 'Arkadaşlar'), settingsLink('Steam arkadaşları ayarı', 'steam')); },

  ha(body, o, set, b, rerender) {
    const list = o.list || [];
    const put = (l) => set('list', l.length ? l : undefined);
    const move = (i, d) => { const l = list.slice(); [l[i], l[i + d]] = [l[i + d], l[i]]; put(l); };
    body.append(titleField(b, 'Örn. Salon'),
      field('Cihazlar', h('div', { class: 'city-list' }, list.map((x, i) => h('div', { class: 'row' },
        h('input', { class: 'grow', value: x.name || '', placeholder: x.id, title: x.id, maxLength: 40, oninput: (e) => { x.name = e.target.value; edit(() => {}, { coalesce: true, after: renderGrid }); } }),
        h('button', { class: 'ghost icon', text: '↑', disabled: i === 0, onclick: () => move(i, -1) }),
        h('button', { class: 'ghost icon', text: '✕', title: 'Çıkar', onclick: () => put(list.filter((y) => y !== x)) })))),
      list.length < 12 ? h('button', { id: 'pick-ha', text: '+ Cihaz ekle', onclick: () => pickHa((x) => edit(() => { b.opt = Object.assign({}, b.opt, { list: list.concat({ id: x.id, name: x.name }) }); }, { after: rerender }), list.map((x) => x.id)) }) : null),
      settingsLink('Home Assistant ayarı', 'ha'));
  },
});

/** A device, lamp, scene… of Home Assistant. */
async function pickHa(onPick, without = []) {
  const { body, close } = openModal('🏠 Home Assistant\'tan seç');
  const list = h('div', { class: 'app-list' }, h('div', { class: 'pad hint', text: 'Cihazlar okunuyor…' }));
  const search = h('input', { class: 'search', placeholder: 'Ara… (örn. salon, light, sıcaklık)' });
  body.append(search, list);
  const r = await api('GET', '/api/editor/ha/all');
  if (!r.ok) {
    list.replaceChildren(h('div', { class: 'pad err', text: r.error || 'Okunamadı' }), h('button', { class: 'primary', text: '⚙️ Home Assistant\'ı ayarla', onclick: () => { close(); openSettings('ha'); } }));
    return;
  }
  const draw = () => {
    const q = search.value.trim().toLocaleLowerCase('tr');
    const found = r.list.filter((x) => !without.includes(x.id) && (!q || `${x.name} ${x.id}`.toLocaleLowerCase('tr').includes(q)));
    list.replaceChildren(...found.slice(0, 200).map((x) => h('button', { class: 'app', onclick: () => { close(); onPick(x); } }, h('span', { class: 'app-name', text: x.name }), h('span', { class: 'app-id', text: `${x.id} · ${x.state}` }))));
    if (!found.length) list.append(h('div', { class: 'pad hint', text: 'Bulunamadı' }));
  };
  search.oninput = draw;
  draw();
  search.focus();
}

// ---------- actions ----------

function haFields(body, a, opts) {
  const pick = () => pickHa((x) => edit(() => { a.entity = x.id; a.name = x.name; if (isNewLabel(opts.button, 'Ev')) opts.button.label = x.name; }, { after: afterPick(opts) }));
  body.append(
    field('Hangi cihaz?', row(a.entity ? h('span', { class: 'app-chip', text: '🏠 ' + (a.name || a.entity) }) : h('span', { class: 'hint', text: 'Seçilmedi' }),
      h('button', { id: rootId(opts, 'pick-ha'), text: a.entity ? 'Değiştir' : '🏠 Listeden seç', onclick: pick }))),
    field('Ne yapılsın?', seg([['toggle', 'Aç / kapat'], ['on', 'Aç'], ['off', 'Kapat']], a.do || 'toggle', (v) => edit(() => { if (v === 'toggle') delete a.do; else a.do = v; }, { after: opts.rerender }))),
    hint('Sahne, script ve düğmelerde her seçenek onu çalıştırır.'), settingsLink('Home Assistant ayarı', 'ha'));
}

function spotifyFields(body, a, opts) {
  const pick = async () => {
    const { body: box, close } = openModal('🟢 Çalma listesi seç');
    const list = h('div', { class: 'app-list' }, h('div', { class: 'pad hint', text: 'Listelerin okunuyor…' }));
    box.append(list);
    const r = await api('GET', '/api/editor/spotify/lists');
    if (!r.ok) {
      list.replaceChildren(h('div', { class: 'pad err', text: r.error || 'Okunamadı' }), h('button', { class: 'primary', text: '⚙️ Spotify\'ı bağla', onclick: () => { close(); openSettings('spotify'); } }));
      return;
    }
    list.replaceChildren(...r.lists.map((x) => h('button', { class: 'app', onclick: () => {
      close();
      edit(() => { a.uri = x.uri; a.name = x.name; if (isNewLabel(opts.button, 'Çalma listesi')) opts.button.label = x.name.slice(0, 40); }, { after: afterPick(opts) });
    } }, h('span', { class: 'app-name', text: x.name }), h('span', { class: 'app-id', text: x.n ? x.n + ' şarkı' : '' }))));
    if (!r.lists.length) list.append(h('div', { class: 'pad hint', text: 'Çalma listen yok' }));
  };
  body.append(field('Hangi çalma listesi?', row(a.uri ? h('span', { class: 'app-chip', text: '🟢 ' + (a.name || a.uri) }) : h('span', { class: 'hint', text: 'Seçilmedi' }),
    h('button', { id: rootId(opts, 'pick-spotify'), text: a.uri ? 'Değiştir' : '🟢 Listeden seç', onclick: pick }))),
  hint('Spotify\'da en son kullandığın cihazda çalar; Spotify açık olmalı. Premium hesap gerekir.'), settingsLink('Spotify bağlantısı', 'spotify'));
}

/** "Otomatik ses kısma" and "programı aygıta gönder" of the sound action. */
function audioMore(body, a, opts, what) {
  if (what === 'duck') {
    body.append(field('Nasıl?', select([['toggle', 'Her basışta değiştir (aç / kapat)'], ['on', 'Aç'], ['off', 'Kapat']], a.state || 'toggle', (v) => setter(a, 'state')(v))),
      hint('Sen (ya da Discord\'da biri) konuşunca seçtiğin programlar kısılır, susunca geri gelir. Hangi programların ne kadar kısılacağı Ayarlar\'da.'), settingsLink('Otomatik ses kısma ayarı', 'duck'));
    return;
  }
  const b = opts.button;
  const dev = (key, id, label, second) => field(label, row(
    a[id] || a[key] ? h('span', { class: 'app-chip', text: '🔈 ' + (a[key] || a[id]) }) : h('span', { class: 'hint', text: 'Varsayılan çıkış' }),
    h('button', { text: '🔈 Seç', onclick: () => pickDevice('output', second, (d) => edit(() => { a[key] = d.name; a[id] = d.id; }, { after: afterPick(opts) })) }),
    a[id] || a[key] ? h('button', { class: 'ghost', text: '✕', title: 'Varsayılan çıkış', onclick: () => edit(() => { delete a[key]; delete a[id]; }, { after: opts.rerender }) }) : null));
  body.append(
    field('Hangi program?', row(h('input', { class: 'mono', value: a.app || '', placeholder: 'Spotify', style: 'flex:1', oninput: (e) => setter(a, 'app')(e.target.value.trim()) }),
      h('button', { id: rootId(opts, 'pick-audio-app'), text: '🎚️ Listeden seç', onclick: () => pickAudioApp((p) => edit(() => { a.app = p.app; if (isNewLabel(b, 'Program çıkışı')) b.label = p.title; }, { after: afterPick(opts) })) }))),
    dev('device', 'id', 'Hangi aygıttan çalsın?', false),
    dev('device2', 'id2', 'İkinci basışta', true),
    hint('Her basışta ikisi arasında geçer. İki aygıt da aynıysa hep oraya gider. Bazı programlar değişikliği ancak yeniden açılınca uygular.'));
}

/** Window layouts, screen profiles and "which screen" of the system action. */
function systemMore(body, a, opts, what) {
  if (what === 'project') {
    body.append(field('Nasıl?', select([['extend', 'Genişlet (iki ekran ayrı ayrı)'], ['clone', 'Yinele (ikisinde aynı görüntü)'], ['internal', 'Sadece 1. ekran'], ['external', 'Sadece 2. ekran']], a.to || 'extend', (v) => setter(a, 'to')(v))), hint('Windows\'un Win+P menüsü gibi. İkinci bir ekran ya da televizyon bağlı olmalı.'));
    return;
  }
  const where = field(what === 'windows' ? 'Hangi pencere düzeni?' : 'Hangi ekran profili?', h('p', { class: 'hint', text: 'Yükleniyor…' }));
  body.append(where, settingsLink('Düzenleri kaydet ve düzenle', 'desk'));
  api('GET', '/api/editor/desk').then((r) => {
    const names = Object.keys((r && r[what]) || {});
    const now = a.name && !names.includes(a.name) ? [[a.name, a.name + ' (silinmiş)']] : [];
    where.lastChild.replaceWith(names.length || now.length
      ? select([['', 'Seç…'], ...now, ...names.map((n) => [n, n])], a.name || '', (v) => edit(() => { a.name = v; if (isNewLabel(opts.button, 'Pencere düzeni', 'Ekran profili') && v) opts.button.label = v; }, { after: afterPick(opts) }))
      : hint('Henüz kayıtlı yok: önce Ayarlar\'da şimdiki hâli bir adla kaydet.'));
  });
}

// ---------- sections of the settings window ----------

/** r: what the server sent; save(patch, quiet): changes settings. Gives { name: element }. */
function moreSettings(r, save) {
  const out = {};

  // automatic volume
  let duck = r.duck;
  const duckBox = h('div');
  const setDuck = async (patch) => { const res = await save({ duck: patch }, true); if (res) duck = res.settings.duck; drawDuck(); };
  const drawDuck = () => duckBox.replaceChildren(
    check('Konuşulunca seçtiğim programların sesi kısılsın', duck.on, (v) => setDuck({ on: v }), !duck.on && !duck.apps.length),
    field('Hangi programlar?', h('div', { class: 'chips' }, duck.apps.map((x) => chipInput(x, x, () => setDuck({ apps: duck.apps.filter((y) => y !== x), on: duck.on && duck.apps.length > 1 }))),
      h('button', { class: 'chip', text: '+ Program ekle', onclick: () => pickAudioApp((p) => { if (!duck.apps.includes(p.app)) setDuck({ apps: duck.apps.concat(p.app) }); }) }))),
    field('Kim konuşunca?', select([['mic', 'Ben (mikrofonum)'], ['discord', 'Discord kanalında biri'], ['both', 'İkisi de']], duck.who, (v) => setDuck({ who: v }))),
    row(field('Ne kadara insin? (%)', number(duck.to, 0, 90, (v) => { clearTimeout(drawDuck.t); drawDuck.t = setTimeout(() => setDuck({ to: v }), 700); })),
      field('Sessizlikten kaç saniye sonra geri gelsin?', select([['500', '0,5'], ['1000', '1'], ['1500', '1,5'], ['3000', '3'], ['5000', '5']], String(duck.wait), (v) => setDuck({ wait: Number(v) })))),
    duck.who === 'discord' ? '' : field('Mikrofon ne kadar hassas dinlensin?', seg([['low', 'Yüksek ses'], ['mid', 'Normal'], ['high', 'Fısıltı']], duck.sense, (v) => setDuck({ sense: v }))),
    hint('Mikrofonun sadece ses seviyesine bakılır, ses kaydedilmez. Hoparlör kullanıyorsan mikrofon müziği de duyabilir: kulaklıkla daha iyi çalışır. "Ses" eylemindeki "Otomatik ses kısma" ile butondan da açılıp kapanır.'));
  drawDuck();
  out.duck = section('Otomatik ses kısma', duckBox);

  // window layouts and screen profiles
  const desk = (kind, title, what, text) => {
    const list = h('div', { class: 'prof-list' });
    const name = h('input', { placeholder: what, maxLength: 40, style: 'flex:1' });
    const call = async (req, ok) => {
      const res = await api('POST', '/api/editor/desk', Object.assign({ kind }, req));
      if (res[kind]) draw(res[kind]);
      toast(res.ok ? res.note || ok : res.error || 'Olmadı', !res.ok);
      return res.ok;
    };
    const draw = (all) => list.replaceChildren(...(Object.keys(all).length ? Object.keys(all).map((n) => h('div', { class: 'prof' },
      h('div', { class: 'grow' }, h('b', { text: (kind === 'windows' ? '🪟 ' : '🖥️ ') + n }), h('div', { class: 'hint', text: [...new Set(all[n])].join(' · ') })),
      h('button', { text: '▶ Uygula', onclick: () => call({ apply: n }, `"${n}" uygulandı ✓`) }),
      h('button', { class: 'ghost', text: '⟳ Güncelle', title: 'Şimdiki hâli bu adla kaydet', onclick: () => { if (confirm(`"${n}" şimdiki hâliyle değişsin mi?`)) call({ save: n }, 'Güncellendi ✓'); } }),
      h('button', { class: 'ghost', text: '✕', title: 'Sil', onclick: () => { if (confirm(`"${n}" silinsin mi?`)) call({ remove: n }, 'Silindi'); } }))) : [hint('Henüz kayıtlı yok.')]));
    const keep = async () => { const n = name.value.trim(); if (n && await call({ save: n }, `"${n}" kaydedildi ✓`)) name.value = ''; };
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') keep(); });
    return { draw, el: h('div', { class: 'field' }, h('label', { class: 'flabel', text: title }), hint(text), list, row(name, h('button', { class: 'primary', text: '💾 Şimdiki hâli kaydet', onclick: keep }))) };
  };
  const wins = desk('windows', 'Pencere düzenleri', 'Düzen adı (örn. Yayın)', 'Programların pencerelerini istediğin gibi yerleştir ve kaydet. Buton, açık olan pencereleri o yerlere geri koyar; kapalı programları açmaz.');
  const disp = desk('display', 'Ekran profilleri', 'Profil adı (örn. Film)', 'Çözünürlük, yenileme hızı ve ekranların yeri. Örneğin oyunda 240 Hz, filmde 60 Hz.');
  api('GET', '/api/editor/desk').then((d) => { wins.draw(d.windows || {}); disp.draw(d.display || {}); });
  out.desk = section('Pencere düzenleri ve ekran', wins.el, disp.el);

  // phones and tablets with a name
  const devBox = h('div', { class: 'prof-list' });
  const drawDevices = (list) => {
    S.info.devices = list;
    renderPageHead();
    devBox.replaceChildren(...(list.length ? list.map((d) => {
      const name = h('input', { value: d.name, maxLength: 40, style: 'flex:1', onchange: async () => { const res = await save({ device: { id: d.id, name: name.value } }, true); if (res) { drawDevices(res.settings.devices); toast('Adı değişti ✓'); } } });
      return h('div', { class: 'prof' }, h('span', { text: /iPad|iPhone|Android/.test(d.kind) ? '📱' : '🖥️' }), name,
        h('span', { class: d.on ? 'good' : 'hint', text: d.on ? '● bağlı' : d.last ? new Date(d.last).toLocaleDateString('tr-TR') : '' }),
        h('button', { class: 'ghost', text: '✕', title: 'Listeden çıkar', onclick: async () => { const res = await save({ device: { id: d.id, remove: true } }, true); if (res) drawDevices(res.settings.devices); } }));
    }) : [hint('Henüz bağlanan cihaz yok.')]));
  };
  drawDevices(r.devices || []);
  out.devices = section('Cihazlar', devBox, hint('Cihaza ad ver, sonra bir sayfayı sadece ona göster: sayfa adının yanındaki "📱 Her cihazda" listesinden seç. Ana ekrandaki simge ile Safari ayrı cihaz sayılır.'));

  // Spotify
  const sp = r.spotify || {};
  const spId = h('input', { class: 'mono', value: sp.clientId || '', placeholder: '32 harf ve rakam', style: 'width:100%' });
  const spState = h('div', { style: 'margin-top:8px' });
  const spGo = h('button', { class: 'primary' });
  const spForget = h('button', { class: 'ghost', text: 'Bağlantıyı kaldır', onclick: async () => { const res = await api('POST', '/api/editor/spotify/disconnect'); drawSpotify(res.spotify || {}); toast('Spotify bağlantısı kaldırıldı'); } });
  const drawSpotify = (d) => {
    spGo.disabled = false;
    spGo.textContent = d.connected ? '🔌 Yeniden bağlan' : '🔌 Bağlan';
    spForget.hidden = !d.connected;
    spState.replaceChildren(d.connected ? h('div', { class: 'good', text: '✓ Bağlı' + (d.user ? ': ' + d.user : '') }) : hint('Bağlı değil'));
  };
  spGo.onclick = async () => {
    const res = await api('POST', '/api/editor/spotify/connect', { clientId: spId.value.trim() });
    if (!res.ok) { toast(res.error || 'Olmadı', true); return; }
    window.open(res.url, '_blank');
    spGo.disabled = true;
    spGo.textContent = 'Tarayıcıda açılan sayfada izin ver…';
    const until = Date.now() + 180000;
    const was = sp.connected ? Date.now() : 0; // connected before: the page only has to be answered once more
    const look = async () => {
      if (!spGo.isConnected) return;
      const now = (await api('GET', '/api/editor/settings')).spotify || {};
      if (now.connected && (!was || Date.now() - was > 15000)) { drawSpotify(now); toast('Spotify bağlandı ✓'); return; }
      if (Date.now() > until) { drawSpotify(now); return; }
      setTimeout(look, 2000);
    };
    setTimeout(look, 2000);
  };
  drawSpotify(sp);
  const copyRow = (text) => row(h('input', { class: 'mono', readOnly: true, value: text, style: 'flex:1', onclick: (e) => e.target.select() }), h('button', { text: 'Kopyala', onclick: async () => { await navigator.clipboard.writeText(text); toast('Kopyalandı ✓'); } }));
  out.spotify = section('Spotify (sıra ve çalma listeleri)',
    hint('Çalan şarkı, sözler ve ses için gerekmez. Sıradaki şarkılar ve çalma listeleri için Spotify, kendi oluşturduğun ücretsiz bir uygulama istiyor; hesabın Premium olmalı.'),
    h('ol', { class: 'steps-list' },
      h('li', null, h('a', { href: 'https://developer.spotify.com/dashboard', target: '_blank', text: 'developer.spotify.com/dashboard' }), ' → "Create app". Ad ve açıklama serbest.'),
      h('li', null, 'Redirect URI olarak şunu ekle:', copyRow(sp.redirect || '')),
      h('li', { text: '"Web API"yi işaretle ve kaydet. Uygulamanın Client ID\'sini aşağıya yapıştır, Bağlan\'a bas, açılan sayfada izin ver.' })),
    field(null, h('label', { class: 'flabel', lang: 'en', text: 'Client ID' }), spId), row(spGo, spForget), spState,
    hint('İzin sadece bu bilgisayarda (ayarlar.json) durur; tablete gönderilmez.'));

  // Steam friends
  const st = r.steamApi || {};
  const stKey = h('input', { type: 'password', autocomplete: 'off', placeholder: st.hasKey ? 'kayıtlı (değiştirmek için yenisini yapıştır)' : '32 harf ve rakam', style: 'width:100%' });
  const stId = h('input', { class: 'mono', value: st.id || '', placeholder: 'boş: bu bilgisayardaki Steam hesabı', inputMode: 'numeric', style: 'width:100%' });
  out.steam = section('Steam arkadaşları',
    hint('Kimin çevrimiçi olduğunu Steam sadece kendi ücretsiz anahtarınla veriyor.'),
    h('ol', { class: 'steps-list' }, h('li', null, h('a', { href: 'https://steamcommunity.com/dev/apikey', target: '_blank', text: 'steamcommunity.com/dev/apikey' }), ' sayfasını aç; alan adı sorarsa "localhost" yaz.'), h('li', { text: 'Çıkan anahtarı aşağıya yapıştır.' })),
    field('Web API anahtarı', stKey), field('SteamID64 (gerekmez)', stId),
    row(h('button', { text: 'Kaydet ve dene', onclick: async () => {
      if (!(await save({ steamApi: { key: stKey.value.trim(), id: stId.value.trim() } }, true))) return;
      stKey.value = '';
      const t = await api('POST', '/api/editor/friends/test');
      toast(t.ok ? `Çalışıyor ✓ ${t.total} arkadaş, ${t.on} çevrimiçi` : t.error, !t.ok);
    } }), h('button', { class: 'ghost', text: 'Anahtarı sil', onclick: async () => { if (await save({ steamApi: { remove: true } }, true)) { stKey.placeholder = '32 harf ve rakam'; toast('Anahtar silindi'); } } })),
    hint('Steam profilinde arkadaş listesi "Herkese açık" olmalı. Anahtar sadece bu bilgisayarda durur.'));

  // Home Assistant
  const haUrl = h('input', { class: 'mono', value: (r.ha || {}).url || '', placeholder: 'http://192.168.1.50:8123', style: 'width:100%' });
  const haToken = h('input', { type: 'password', autocomplete: 'off', placeholder: (r.ha || {}).hasToken ? 'kayıtlı (değiştirmek için yenisini yapıştır)' : 'uzun ömürlü erişim anahtarı', style: 'width:100%' });
  out.ha = section('Home Assistant',
    hint('Evinde Home Assistant varsa lambaları, prizleri, sahneleri panelden yönetebilirsin.'),
    field('Adres', haUrl),
    field('Erişim anahtarı', haToken, hint('Home Assistant\'ta profil adına tıkla → Güvenlik → "Uzun ömürlü erişim anahtarları" → Anahtar oluştur.')),
    row(h('button', { text: 'Kaydet ve dene', onclick: async () => {
      if (!(await save({ ha: { url: haUrl.value.trim(), token: haToken.value.trim() } }, true))) return;
      haToken.value = '';
      const t = await api('POST', '/api/editor/ha/test');
      toast(t.ok ? `Bağlanıldı ✓ (Home Assistant ${t.version || ''})` : t.error, !t.ok);
    } }), h('button', { class: 'ghost', text: 'Sil', onclick: async () => { if (await save({ ha: { remove: true } }, true)) { haUrl.value = ''; haToken.placeholder = 'uzun ömürlü erişim anahtarı'; toast('Silindi'); } } })),
    hint('Anahtar sadece bu bilgisayarda durur; tablete gönderilmez.'));

  return out;
}

/** Discord messages on the panel: part of the Discord section. */
function discordNotify(dc, save, reconnect) {
  const box = h('div');
  const draw = (d) => box.replaceChildren(
    field('Mesaj gelince panelde uyarı', select([['', 'Kapalı'], ['name', 'Sadece kimden geldiği'], ['full', 'Kimden geldiği ve mesaj']], d.notify || '', async (v) => {
      const res = await save({ discordNotify: v }, true);
      if (res) draw(res.settings.discord);
    })),
    d.notify && !d.notifyOk ? h('div', { class: 'callout' }, h('p', { text: d.connected ? 'Bunun için Discord\'dan bir izin daha gerekiyor.' : 'Önce Discord\'u aşağıdan bağla.' }),
      d.connected ? h('button', { class: 'primary', text: '🔌 İzin ver (yeniden bağlan)', onclick: reconnect }) : null) : '',
    d.notifyError ? h('p', { class: 'hint bad', text: '⚠ ' + d.notifyError }) : '',
    hint('Discord\'un bilgisayarda bildirim gösterdiği mesajlar. "Bildirimler" kutucuğu varsa orada da birikir. Tableti başkaları da görüyorsa "Sadece kimden geldiği"ni seç.'));
  draw(dc);
  return { box, draw };
}
