/* Big buttons (covering several squares) and info tiles (live system info), shared by the iPad panel
 * and the desktop app's editor, so both show exactly the same thing.
 * Plain ES5 for Safari 12 (iPad mini 2): no let/const, no arrow functions, no ?. / ??. */
(function () {
  'use strict';

  var TYPES = {
    cpu: { icon: '💻', name: 'İşlemci' },
    ram: { icon: '🧠', name: 'Bellek' },
    gpu: { icon: '🎮', name: 'Ekran kartı' },
    disk: { icon: '💾', name: 'Disk' },
    net: { icon: '🌐', name: 'İnternet' },
    clock: { icon: '🕒', name: 'Saat' },
    media: { icon: '🎵', name: 'Şu an çalan' },
    voice: { icon: '🔈', name: 'Ses kanalı' },
    volume: { icon: '🔊', name: 'Ses çubuğu' },
    mixer: { icon: '🎚️', name: 'Ses mikseri' },
    mic: { icon: '🎙️', name: 'Mikrofon' },
    devices: { icon: '🎧', name: 'Ses aygıtları' }
  };
  // the kinds in groups, for the app's picker; tiles.js adds its own with register()
  var GROUPS = [
    ['Bilgisayar', ['cpu', 'ram', 'gpu', 'disk', 'net', 'clock']],
    ['Ses', ['volume', 'mixer', 'mic', 'devices']],
    ['Müzik', ['media']],
    ['Oyun ve yayın', ['voice']]
  ];
  var CTL = { volume: true, mixer: true, mic: true, devices: true }; // tiles whose inside is touched (no press action of their own)
  var EXT = {};      // kinds drawn by tiles.js: type -> { icon, name, ctl, live, tick, create, draw, size, after }
  var tileData = {}; // their data, by the key the PC gave each tile
  var clockOff = 0;  // the PC's clock minus this device's
  var ORDER = ['cpu', 'ram', 'gpu', 'disk', 'net', 'clock', 'media', 'voice', 'volume', 'mixer', 'mic', 'devices'];
  // sound tiles: sliders and buttons inside, so the finger reaches them (the other tiles let touches through)
  var AUDIO = { volume: true, mixer: true, mic: true, devices: true };
  var VOICE_TEXT = {
    off: 'Bekleniyor…', setup: 'Discord bağlı değil (Ayarlar → Discord)', closed: 'Discord kapalı',
    none: 'Bir ses kanalında değilsin'
  };
  var HISTORY = 60;
  var DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
  var MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  var IMAGE = /\.(png|jpe?g|gif|webp|svg)$/i;
  var SVG = 'http://www.w3.org/2000/svg';

  var latest = null;
  var hist = { cpu: [], ram: [], gpu: [], down: [] };
  var live = { media: null, voice: null, mixer: null, meter: null, levels: null }; // what's playing, my Discord voice channel, sound
  var coverBase = '/api/cover?';

  // ---------- layout: which squares each button covers ----------

  function spanOf(b) {
    var s = b && b.span ? b.span : {};
    return { w: Math.max(1, Math.floor(s.w) || 1), h: Math.max(1, Math.floor(s.h) || 1) };
  }

  /* The biggest part of the wanted size whose squares are all empty: a big button never hides another one
   * (that can happen after the number of columns changes). */
  function fit(buttons, cols, taken, r, c, wantW, wantH) {
    var best = { w: 1, h: 1, area: 1 };
    for (var w = wantW; w >= 1; w--) {
      for (var h = wantH; h >= 1; h--) {
        if (w * h <= best.area) continue;
        var ok = true;
        for (var y = 0; y < h && ok; y++) {
          for (var x = 0; x < w; x++) {
            if (!x && !y) continue;
            var idx = (r + y) * cols + c + x;
            if (buttons[idx] || taken[idx]) { ok = false; break; }
          }
        }
        if (ok) best = { w: w, h: h, area: w * h };
      }
    }
    return best;
  }

  /* Squares in reading order. Returns { cols, rows, items: [{ i, b, r, c, w, h }] }: one item per button
   * (covering w x h squares) and per free square; squares under a big button are left out. */
  function layout(buttons, cols, minRows) {
    var taken = {};
    var anchors = {};
    var lastRow = 0;
    for (var i = 0; i < buttons.length; i++) {
      var b = buttons[i];
      if (!b || taken[i]) continue;
      var r = Math.floor(i / cols), c = i % cols;
      var s = spanOf(b);
      var f = fit(buttons, cols, taken, r, c, Math.min(s.w, cols - c), s.h);
      for (var y = 0; y < f.h; y++) for (var x = 0; x < f.w; x++) taken[(r + y) * cols + c + x] = true;
      anchors[i] = f;
      if (r + f.h > lastRow) lastRow = r + f.h;
    }
    var rows = Math.max(minRows || 1, Math.ceil(buttons.length / cols), lastRow);
    var items = [];
    for (var k = 0; k < cols * rows; k++) {
      var a = anchors[k];
      if (a) items.push({ i: k, b: buttons[k], r: Math.floor(k / cols), c: k % cols, w: a.w, h: a.h });
      else if (!taken[k]) items.push({ i: k, b: null, r: Math.floor(k / cols), c: k % cols, w: 1, h: 1 });
    }
    return { cols: cols, rows: rows, items: items };
  }

  function hasBig(L) {
    for (var i = 0; i < L.items.length; i++) if (L.items[i].w > 1 || L.items[i].h > 1) return true;
    return false;
  }

  /** The same layout turned on its side (iPad held upright): rows become columns. */
  function transpose(L) {
    var items = [];
    for (var i = 0; i < L.items.length; i++) {
      var it = L.items[i];
      items.push({ i: it.i, b: it.b, r: it.c, c: it.r, w: it.h, h: it.w });
    }
    items.sort(function (a, b) { return a.r - b.r || a.c - b.c; });
    return { cols: L.rows, rows: L.cols, items: items };
  }

  function place(el, it) {
    el.style.gridColumn = (it.c + 1) + ' / span ' + it.w;
    el.style.gridRow = (it.r + 1) + ' / span ' + it.h;
  }

  // ---------- numbers ----------

  function gb(bytes) {
    var g = bytes / 1073741824;
    if (g >= 1000) return (g / 1024).toFixed(g >= 10240 ? 0 : 1) + ' TB';
    return (g >= 100 ? g.toFixed(0) : g.toFixed(1)) + ' GB';
  }

  /** bytes per second -> "12.4" + "Mb/s" */
  function speed(bps) {
    var bits = (bps || 0) * 8;
    if (bits >= 1e9) return [(bits / 1e9).toFixed(1), 'Gb/s'];
    if (bits >= 1e6) return [(bits / 1e6).toFixed(bits >= 1e8 ? 0 : 1), 'Mb/s'];
    return [String(Math.round(bits / 1e3)), 'kb/s'];
  }

  function level(p) { return p >= 85 ? '#ff5c61' : p >= 60 ? '#f5c518' : '#3dd68c'; }
  function two(n) { return ('0' + n).slice(-2); }

  // ---------- live data ----------

  function remember(s) {
    latest = s;
    push(hist.cpu, s.cpu);
    push(hist.ram, s.ram ? 100 * s.ram.used / s.ram.total : null);
    push(hist.gpu, s.gpu ? s.gpu.util : null);
    push(hist.down, s.net ? s.net.down : null);
  }
  function push(list, v) {
    list.push(typeof v === 'number' ? v : null);
    if (list.length > HISTORY) list.shift();
  }

  /** A new sample from the PC (every 2 seconds). */
  function add(s) { if (s && typeof s === 'object') remember(s); }

  /** Samples from the last two minutes, so the graphs are not empty after (re)connecting. */
  function load(list) {
    if (!list || !list.length) return;
    hist = { cpu: [], ram: [], gpu: [], down: [] };
    for (var i = 0; i < list.length; i++) remember(list[i]);
  }

  // ---------- drawing ----------

  function div(cls, parent) {
    var d = document.createElement('div');
    d.className = cls;
    if (parent) parent.appendChild(d);
    return d;
  }

  function titleOf(b) {
    var t = TYPES[b.widget] || { name: '' };
    if (b.label) return b.label;
    return b.widget === 'disk' ? 'Disk ' + (b.drive || 'C:') : t.name;
  }

  // ---------- what's playing and the voice channel ----------

  /** New news from the PC: kind 'media' or 'voice'. */
  function setLive(kind, data) {
    if (data && typeof data === 'object') data.recv = new Date().getTime(); // this device's clock, for the song position
    live[kind] = data || null;
  }

  /** News for the tiles of tiles.js: one tile's data, or all of them ({ key: data }). */
  function setTile(k, d) {
    if (d && typeof d === 'object') d.recv = new Date().getTime();
    tileData[k] = d;
  }
  function setTiles(all) {
    tileData = {};
    for (var k in all || {}) setTile(k, all[k]);
  }

  /** The PC's clock (ms) as this device knows it: times that started on the PC are counted from it. */
  function setClock(pcNow) { if (pcNow > 0) clockOff = pcNow - new Date().getTime(); }
  function pcNow() { return new Date().getTime() + clockOff; }

  /** The settings of a rich tile. The server fills in what was left out; in the editor's preview the tile's "usual" does. */
  function optOf(b) {
    var out = {}, k, usual = EXT[b.widget].usual || {}, o = b.opt || {};
    for (k in usual) out[k] = usual[k];
    for (k in o) if (o[k] !== undefined) out[k] = o[k];
    return out;
  }

  /** Adds a kind of tile: see tiles.js. */
  function register(group, type, def) {
    EXT[type] = def;
    TYPES[type] = { icon: def.icon, name: def.name };
    ORDER.push(type);
    if (def.ctl) CTL[type] = true;
    for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i][0] === group) { GROUPS[i][1].push(type); return; }
    GROUPS.push([group, [type]]);
  }

  function artUrl(id) { return coverBase.replace('/cover?', '/art?') + 'k=' + encodeURIComponent(id); }

  /** Where cover pictures come from (the panel adds its PIN token). */
  function setCoverBase(base) { coverBase = base; }

  function mmss(sec) {
    sec = Math.max(0, Math.floor(sec));
    return Math.floor(sec / 60) + ':' + two(sec % 60);
  }

  function head(w, b) {
    var hd = div('wdg-head', w);
    var icon = b.icon || (TYPES[b.widget] || {}).icon || '';
    if (IMAGE.test(icon)) {
      var img = document.createElement('img');
      img.src = '/icons/' + icon.split('/').map(encodeURIComponent).join('/');
      img.alt = '';
      hd.appendChild(img);
    } else if (icon) {
      var ic = document.createElement('span');
      ic.className = 'wi';
      ic.textContent = icon;
      hd.appendChild(ic);
    }
    var t = document.createElement('span');
    t.className = 'wt';
    t.textContent = titleOf(b);
    hd.appendChild(t);
    w.headEl = hd;
    w.titleEl = t;
  }

  function createLive(b) {
    var w = div('wdg wdg-' + b.widget);
    w.deckButton = b;
    if (b.widget === 'media') {
      w.cover = div('wdg-cover', w);
      div('wdg-shade', w);
      head(w, b);
      w.mtitle = div('wdg-mtitle', w);
      w.sub = div('wdg-sub', w);
      var bar = div('wdg-bar', w);
      w.bar = document.createElement('i');
      bar.appendChild(w.bar);
    } else {
      head(w, b);
      w.list = div('wdg-members', w);
      w.sub = div('wdg-sub', w);
    }
    draw(w);
    return w;
  }

  function drawMedia(w, b) {
    var m = live.media;
    if (!m || m.none) {
      w.titleEl.textContent = b.label || 'Şu an çalan';
      w.mtitle.textContent = m ? 'Bir şey çalmıyor' : '…';
      w.sub.textContent = '';
      w.bar.style.width = '0';
      if (w.coverId) { w.cover.style.backgroundImage = ''; w.coverId = 0; }
      w.className = 'wdg wdg-media';
      return;
    }
    w.className = 'wdg wdg-media' + (m.cover ? ' has-cover' : '') + (m.playing ? '' : ' paused');
    w.titleEl.textContent = (m.playing ? '' : '⏸ ') + (b.label || m.app || 'Şu an çalan');
    w.mtitle.textContent = m.title || m.artist;
    var pos = m.pos + (m.playing ? (new Date().getTime() - m.recv) / 1000 : 0);
    if (m.dur > 0) pos = Math.min(pos, m.dur);
    var big = (w.offsetWidth || 0) > (w.offsetHeight || 0) * 1.6; // a wide tile has room for the time
    w.sub.textContent = (m.title ? m.artist : '') + (big && m.dur > 0 ? (m.title && m.artist ? '  ·  ' : '') + mmss(pos) + ' / ' + mmss(m.dur) : '');
    w.bar.style.width = (m.dur > 0 ? Math.max(0, Math.min(100, 100 * pos / m.dur)) : 0) + '%';
    if (w.coverId !== m.cover) {
      w.coverId = m.cover;
      w.cover.style.backgroundImage = m.cover ? 'url("' + coverBase + 'k=' + m.cover + '")' : '';
    }
  }

  function drawVoice(w, b) {
    var v = live.voice;
    var state = v ? v.state : 'off';
    w.list.innerHTML = '';
    if (state !== 'in') {
      w.titleEl.textContent = b.label || 'Ses kanalı';
      w.sub.textContent = '';
      var note = div('wdg-note', w.list);
      note.textContent = VOICE_TEXT[state] || '';
      return;
    }
    w.titleEl.textContent = b.label || v.channel || 'Ses kanalı';
    var list = v.members || [];
    for (var i = 0; i < list.length; i++) {
      var u = list[i];
      var row = div('wdg-mem' + (u.speaking ? ' talk' : ''), w.list);
      var img = document.createElement('img');
      img.src = u.avatar;
      img.alt = '';
      row.appendChild(img);
      var name = document.createElement('span');
      name.textContent = u.name;
      row.appendChild(name);
      if (u.deaf || u.muted) {
        var st = document.createElement('i');
        st.textContent = u.deaf ? '🔕' : '🔇';
        row.appendChild(st);
      }
    }
    w.sub.textContent = (v.guild ? v.guild + ' · ' : '') + list.length + ' kişi';
  }

  // ---------- sound tiles: sliders, mute buttons, devices ----------

  /** "Hoparlör (Logitech PRO X Gaming Headset)" -> main "Logitech PRO X Gaming Headset", sub "Hoparlör". */
  function shortDev(name) {
    var m = /^(.+?) \((.+)\)$/.exec(name || '');
    if (!m) return { main: name || '', sub: '' };
    if (/^(hoparl|speaker|kulakl|headphone|headset|mikrofon|microphone|hat |line|dijital|digital|realtek|ses|audio)/i.test(m[1])) return { main: m[2], sub: m[1] };
    return { main: m[1], sub: m[2] };
  }

  function devIcon(name, input) {
    var n = String(name || '').toLowerCase();
    if (/headset|headphone|kulakl|airpods|buds|earphone/.test(n)) return '🎧';
    if (input) return /cam/.test(n) ? '📷' : '🎙️';
    if (/hdmi|display|monitor|high definition audio|\btv\b/.test(n)) return '🖥️';
    return '🔊';
  }

  function findDefault(list) {
    for (var i = 0; i < (list || []).length; i++) if (list[i]['default']) return list[i];
    return null;
  }

  function findDev(list, id, name) {
    var i;
    for (i = 0; i < (list || []).length; i++) if (id && list[i].id === id) return list[i];
    var want = String(name || '').toLowerCase();
    for (i = 0; want && i < (list || []).length; i++) if (String(list[i].name).toLowerCase().indexOf(want) >= 0) return list[i];
    return null;
  }

  function findApp(m, app) {
    var want = String(app || '').toLowerCase();
    for (var i = 0; i < m.apps.length; i++) if (m.apps[i].app.toLowerCase() === want) return m.apps[i];
    return null;
  }

  function setText(el, t) { if (el.textContent !== t) el.textContent = t; }

  function ctl(el, kind, k) {
    el.setAttribute('data-ctl', kind);
    el.setAttribute('data-k', k);
    return el;
  }

  function slider(parent, k, cls) {
    var s = ctl(div('sld' + (cls ? ' ' + cls : ''), parent), 'vol', k);
    s.fill = div('sld-fill', s);
    return s;
  }

  /** A thin line at the edge of a slider: how loud it is right now. */
  function levelLine(s) { s.lvl = div('lvl', s); s.lvl.now = 0; return s; }

  function showLevel(s, v) {
    if (!s.lvl || s.lvl.now === v) return;
    s.lvl.now = v;
    var vertical = (' ' + s.className + ' ').indexOf(' v ') >= 0;
    var t = vertical ? 'scaleY(' + v / 100 + ')' : 'scaleX(' + v / 100 + ')';
    s.lvl.style.webkitTransform = t;
    s.lvl.style.transform = t;
  }

  /** The lines of every volume and mixer tile (five times a second while something is heard). */
  function refreshLevels(root) {
    var L = live.levels || { out: {}, app: {} }, m = live.mixer;
    if (!m) return;
    var main = findDefault(m.outputs), i, k;
    var master = main ? L.out[main.id] || 0 : 0;
    var list = (root || document).querySelectorAll('.wdg-volume');
    for (i = 0; i < list.length; i++) {
      var w = list[i], b = w.deckButton, d = b.target === 'device' ? findDev(m.outputs, b.devId || b.id, b.device) : null;
      showLevel(w.sld, b.target === 'app' ? L.app[String(b.app || '').toLowerCase()] || 0 : b.target === 'device' ? (d ? L.out[d.id] || 0 : 0) : master);
    }
    list = (root || document).querySelectorAll('.wdg-mixer');
    for (i = 0; i < list.length; i++) for (k in list[i].rowMap) showLevel(list[i].rowMap[k].sld, k === 'master' ? master : L.app[k.slice(4)] || 0);
  }

  /** Shows a slider at v percent. */
  function showSlider(s, v) {
    s.value = v;
    var vertical = (' ' + s.className + ' ').indexOf(' v ') >= 0;
    s.fill.style.width = vertical ? '' : v + '%';
    s.fill.style.height = vertical ? v + '%' : '';
    if (s.pct) setText(s.pct, String(v));
  }

  /** While a finger moves a slider (and a moment after), the panel's own value wins over the PC's older news. */
  function holdSlider(s, on) {
    s.dragging = on;
    if (!on) s.holdUntil = new Date().getTime() + 1600;
  }

  function feed(s, v) {
    if (s.dragging || s.holdUntil > new Date().getTime()) return;
    showSlider(s, v);
  }

  function muteGlyph(el, muted, input) {
    setText(el, muted ? '🔇' : input ? '🎙️' : '🔊');
    el.className = 'mbtn' + (muted ? ' muted' : '');
  }

  function createAudio(b) {
    var w = div('wdg ctl wdg-' + b.widget);
    w.deckButton = b;
    if (b.widget === 'volume') {
      w.sld = levelLine(slider(w, 'vol', 'whole v'));
      head(w, b);
      w.mute = ctl(div('mbtn', w), 'mute', 'vol');
      w.val = div('wdg-val', w);
      w.sub = div('wdg-sub', w);
    } else if (b.widget === 'mic') {
      head(w, b);
      w.dot = div('mic-dot', w.headEl);
      var meter = div('mic-meter', w);
      w.meter = document.createElement('i');
      meter.appendChild(w.meter);
      if (spanOf(b).w * spanOf(b).h >= 2) {
        w.sld = slider(w, 'mic', 'h');
        var t = div('sld-txt', w.sld);
        var n = document.createElement('span');
        n.textContent = 'Seviye';
        t.appendChild(n);
        w.sld.pct = document.createElement('b');
        t.appendChild(w.sld.pct);
      }
      w.mute = ctl(div('mbtn wide', w), 'mute', 'mic');
    } else {
      head(w, b);
      w.rows = div(b.widget === 'mixer' ? 'mix' : 'devs', w);
      w.rowMap = {};
    }
    draw(w);
    return w;
  }

  /** Rows of the mixer and the device card are kept and updated in place, so a finger on one is never lost. */
  /** A row that only half fits is hidden: no half-cut programs or devices at the bottom of the tile. */
  function clipRows(w) {
    if (!w.rows) return;
    var room = w.rows.clientHeight;
    for (var c = w.rows.firstChild; c; c = c.nextSibling) {
      var show = !room || c.offsetTop + c.offsetHeight <= room + 1;
      var v = show ? '' : 'hidden';
      if (c.style.visibility !== v) c.style.visibility = v;
    }
  }

  function syncRows(w, items, make, update) {
    var keep = {};
    var order = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var row = w.rowMap[it.k];
      if (!row) { row = make(it); w.rowMap[it.k] = row; }
      update(row, it);
      keep[it.k] = true;
      order.push(row);
    }
    for (var k in w.rowMap) {
      if (!keep[k]) { var old = w.rowMap[k]; if (old.parentNode) old.parentNode.removeChild(old); delete w.rowMap[k]; }
    }
    var same = w.rows.childNodes.length === order.length;
    for (var j = 0; same && j < order.length; j++) if (w.rows.childNodes[j] !== order[j]) same = false;
    if (!same) for (var o = 0; o < order.length; o++) w.rows.appendChild(order[o]);
  }

  function drawVolume(w, b) {
    var m = live.mixer;
    var title = b.label || '', sub = '', row = null;
    if (m && b.target === 'app') {
      row = findApp(m, b.app);
      title = title || (row ? row.title : b.app);
      if (!row) sub = 'şu an ses çıkarmıyor';
    } else if (m && b.target === 'device') {
      row = findDev(m.outputs, b.devId, b.device);
      title = title || shortDev(row ? row.name : b.device).main;
      if (!row) sub = 'bağlı değil';
    } else if (m) {
      row = findDefault(m.outputs);
      title = title || 'Ana ses';
      if (row) sub = shortDev(row.name).main;
    }
    if (!m) { title = title || titleOf(b); sub = 'Bilgisayardan bekleniyor'; }
    setText(w.titleEl, title);
    setText(w.sub, sub);
    w.className = 'wdg ctl wdg-volume' + (row ? '' : ' off') + (row && row.muted ? ' muted' : '');
    muteGlyph(w.mute, !!(row && row.muted), false);
    var v = row ? row.volume : 0;
    feed(w.sld, v);
    var shown = w.sld.dragging || w.sld.holdUntil > new Date().getTime() ? w.sld.value : v;
    if (!row) setVal(w, '—');
    else if (row.muted) setVal(w, 'Sessiz');
    else setVal(w, String(shown), '%');
  }

  function drawMixer(w, b) {
    var m = live.mixer;
    setText(w.titleEl, b.label || TYPES.mixer.name);
    if (!m) { syncRows(w, [], null, null); return; }
    var main = findDefault(m.outputs);
    var items = [{ k: 'master', name: 'Ana ses', volume: main ? main.volume : 0, muted: !!(main && main.muted) }];
    for (var i = 0; i < m.apps.length; i++) {
      var a = m.apps[i];
      items.push({ k: 'app:' + a.app.toLowerCase(), name: a.title || a.app, volume: a.volume, muted: a.muted });
    }
    syncRows(w, items, function (it) {
      var row = div('mix-row');
      row.sld = levelLine(slider(row, it.k, 'h'));
      var t = div('sld-txt', row.sld);
      row.name = document.createElement('span');
      t.appendChild(row.name);
      row.sld.pct = document.createElement('b');
      t.appendChild(row.sld.pct);
      row.mute = ctl(div('mbtn', row), 'mute', it.k);
      return row;
    }, function (row, it) {
      setText(row.name, it.name);
      row.className = 'mix-row' + (it.k === 'master' ? ' master' : '') + (it.muted ? ' muted' : '');
      feed(row.sld, it.volume);
      muteGlyph(row.mute, it.muted, false);
    });
  }

  function drawMic(w, b) {
    var m = live.mixer;
    var d = m ? findDefault(m.inputs) : null;
    setText(w.titleEl, b.label || (d ? shortDev(d.name).main : m ? 'Mikrofon yok' : TYPES.mic.name));
    var muted = !!(d && d.muted);
    w.className = 'wdg ctl wdg-mic' + (d ? '' : ' off') + (muted ? ' muted' : '');
    setText(w.mute, !d ? '—' : muted ? '🔇 Kapalı' : '🎙️ Açık');
    w.mute.className = 'mbtn wide' + (muted ? ' muted' : '');
    if (w.sld) feed(w.sld, d ? d.volume : 0);
    drawMeter(w);
  }

  function drawMeter(w) {
    var p = live.meter && live.meter.peak > 0 ? live.meter.peak : 0;
    var muted = w.className.indexOf(' muted') >= 0;
    w.meter.style.width = (muted ? 0 : Math.min(100, p * 1.6)) + '%'; // speech peaks low: spread it out a little
    w.dot.className = 'mic-dot' + (!muted && p >= 8 ? ' talk' : '');
  }

  function drawDevices(w, b) {
    var m = live.mixer;
    var show = b.show || 'output';
    setText(w.titleEl, b.label || (show === 'input' ? 'Mikrofonlar' : show === 'both' ? TYPES.devices.name : 'Ses çıkışı'));
    var items = [];
    if (m) {
      var lists = show === 'both' ? [['outputs', false], ['inputs', true]] : [[show + 's', show === 'input']];
      for (var l = 0; l < lists.length; l++) {
        var list = m[lists[l][0]] || [];
        for (var i = 0; i < list.length; i++) items.push({ k: list[i].id, d: list[i], input: lists[l][1] });
      }
    }
    syncRows(w, items, function (it) {
      var row = ctl(div('dev-row'), 'dev', it.k);
      row.icon = div('di', row);
      var t = div('dt', row);
      row.main = document.createElement('span');
      t.appendChild(row.main);
      row.sub = document.createElement('small');
      t.appendChild(row.sub);
      return row;
    }, function (row, it) {
      var n = shortDev(it.d.name);
      setText(row.icon, devIcon(it.d.name, it.input));
      setText(row.main, n.main);
      setText(row.sub, n.sub);
      row.className = 'dev-row' + (it.d['default'] ? ' on' : '') + (it.input ? ' in' : '');
    });
    if (!items.length) {
      if (!w.note) w.note = div('wdg-note', w.rows);
      setText(w.note, m ? 'Aygıt yok' : 'Bilgisayardan bekleniyor');
    } else if (w.note) { if (w.note.parentNode) w.note.parentNode.removeChild(w.note); w.note = null; }
  }

  function drawAudio(w, b) {
    if (b.widget === 'volume') drawVolume(w, b);
    else if (b.widget === 'mixer') drawMixer(w, b);
    else if (b.widget === 'mic') drawMic(w, b);
    else drawDevices(w, b);
  }

  /** Only the microphone tiles' level (four times a second while someone talks). */
  function refreshMeter(root) {
    var list = (root || document).querySelectorAll('.wdg-mic');
    for (var i = 0; i < list.length; i++) if (list[i].meter) drawMeter(list[i]);
  }

  /** The inside of an info tile; draw() fills in the numbers. tk: under which key its data comes (the app's editor);
   *  subKey: (n) -> the same for the n-th tile of a stack. */
  function create(b, tk, subKey) {
    var def = EXT[b.widget];
    if (def) {
      var x = div('wdg ext wdg-' + b.widget + (def.ctl ? ' ctl' : ''));
      x.deckButton = b;
      x.tk = tk || b.tk || '';
      x.subKey = subKey;
      def.create(x, b, optOf(b));
      draw(x);
      return x;
    }
    if (b.widget === 'media' || b.widget === 'voice') return createLive(b);
    if (AUDIO[b.widget]) return createAudio(b);
    var w = div('wdg');
    w.deckButton = b;
    var s = spanOf(b);
    var head = div('wdg-head', w);
    var icon = b.icon || (TYPES[b.widget] || {}).icon || '';
    if (IMAGE.test(icon)) {
      var img = document.createElement('img');
      img.src = '/icons/' + icon.split('/').map(encodeURIComponent).join('/');
      img.alt = '';
      head.appendChild(img);
    } else if (icon) {
      var ic = document.createElement('span');
      ic.className = 'wi';
      ic.textContent = icon;
      head.appendChild(ic);
    }
    var t = document.createElement('span');
    t.className = 'wt';
    t.textContent = titleOf(b);
    head.appendChild(t);
    w.headEl = head;
    w.titleEl = t;
    var graphed = b.widget !== 'clock' && b.widget !== 'disk' && s.w * s.h >= 2;
    if (graphed) w.graph = div('wdg-graph', w);
    w.val = div('wdg-val', w);
    w.sub = div('wdg-sub', w);
    if (b.widget !== 'clock' && b.widget !== 'net') {
      var bar = div('wdg-bar', w);
      w.bar = document.createElement('i');
      bar.appendChild(w.bar);
    }
    draw(w);
    return w;
  }

  function setVal(w, text, unit) {
    w.val.textContent = text;
    if (unit) {
      var u = document.createElement('small');
      u.textContent = unit;
      w.val.appendChild(u);
    }
  }

  function setBar(w, pct) {
    if (!w.bar) return;
    var p = typeof pct === 'number' ? Math.max(0, Math.min(100, pct)) : 0;
    w.bar.style.width = p + '%';
    w.bar.style.backgroundColor = level(p);
  }

  function graph(w, list, max) {
    if (!w.graph) return;
    var pts = [];
    var top = max || 1;
    if (!max) for (var k = 0; k < list.length; k++) if (list[k] > top) top = list[k];
    var n = list.length;
    for (var i = 0; i < n; i++) {
      if (list[i] === null) continue;
      var x = n < 2 ? 100 : (100 * i) / (n - 1);
      var y = 40 - (38 * Math.min(list[i], top)) / top;
      pts.push(x.toFixed(1) + ',' + y.toFixed(1));
    }
    var svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 100 40');
    svg.setAttribute('preserveAspectRatio', 'none');
    if (pts.length > 1) {
      var first = pts[0].split(',')[0], last = pts[pts.length - 1].split(',')[0];
      var area = document.createElementNS(SVG, 'polygon');
      area.setAttribute('points', first + ',40 ' + pts.join(' ') + ' ' + last + ',40');
      area.setAttribute('class', 'area');
      svg.appendChild(area);
      var line = document.createElementNS(SVG, 'polyline');
      line.setAttribute('points', pts.join(' '));
      line.setAttribute('class', 'line');
      svg.appendChild(line);
    }
    w.graph.innerHTML = '';
    w.graph.appendChild(svg);
  }

  function draw(w) {
    var b = w.deckButton;
    var s = latest;
    var type = b.widget;
    if (EXT[type]) {
      var d0 = tileData[w.tk];
      EXT[type].draw(w, b, d0 === undefined ? null : d0, optOf(b));
      return;
    }
    if (type === 'media') { drawMedia(w, b); return; }
    if (type === 'voice') { drawVoice(w, b); return; }
    if (AUDIO[type]) { drawAudio(w, b); clipRows(w); return; }
    if (type === 'clock') {
      var d = new Date();
      var day = DAYS[d.getDay()], date = d.getDate() + ' ' + MONTHS[d.getMonth()];
      setVal(w, two(d.getHours()) + ':' + two(d.getMinutes()));
      // without a label of its own the tile's title is the day, so the date line stays short
      if (!b.label && w.titleEl.textContent !== day) { w.titleEl.textContent = day; squeeze(w.titleEl, w.headEl, 1, 0.7); }
      w.sub.textContent = b.label ? day + ', ' + date : date;
      squeeze(w.val, w.val, 2.5, 1.2);
      squeeze(w.sub, w.sub, 0.95, 0.7);
      return;
    }
    if (!s) { setVal(w, '…'); w.sub.textContent = 'Bilgisayardan bekleniyor'; setBar(w, 0); return; }
    if (type === 'cpu') {
      setVal(w, String(Math.round(s.cpu)), '%');
      w.sub.textContent = s.cpuName || (s.cores ? s.cores + ' çekirdek' : '');
      setBar(w, s.cpu);
      graph(w, hist.cpu, 100);
    } else if (type === 'ram') {
      var rp = 100 * s.ram.used / s.ram.total;
      setVal(w, String(Math.round(rp)), '%');
      w.sub.textContent = gb(s.ram.used).replace(' GB', '') + ' / ' + gb(s.ram.total);
      setBar(w, rp);
      graph(w, hist.ram, 100);
    } else if (type === 'gpu') {
      if (s.gpu === undefined) { setVal(w, '…'); w.sub.textContent = ''; return; }
      if (!s.gpu) { setVal(w, '—'); w.sub.textContent = 'NVIDIA ekran kartı bulunamadı'; setBar(w, 0); return; }
      setVal(w, String(Math.round(s.gpu.util || 0)), '%');
      var bits = [];
      if (s.gpu.temp !== null) bits.push(s.gpu.temp + '°C');
      if (s.gpu.memTotal) bits.push(gb(s.gpu.memUsed).replace(' GB', '') + ' / ' + gb(s.gpu.memTotal));
      w.sub.textContent = bits.join(' · ');
      setBar(w, s.gpu.util);
      graph(w, hist.gpu, 100);
    } else if (type === 'disk') {
      var dk = s.disks && s.disks[b.drive || 'C:'];
      if (!dk) { setVal(w, '…'); w.sub.textContent = ''; return; }
      var dp = 100 * dk.used / dk.total;
      setVal(w, String(Math.round(dp)), '%');
      w.sub.textContent = gb(dk.total - dk.used) + ' boş';
      setBar(w, dp);
    } else if (type === 'net') {
      if (!s.net) { setVal(w, '…'); w.sub.textContent = ''; return; }
      var dn = speed(s.net.down), up = speed(s.net.up);
      setVal(w, '↓ ' + dn[0], dn[1]);
      w.sub.textContent = '↑ ' + up[0] + ' ' + up[1];
      graph(w, hist.down, 0);
    }
    squeeze(w.val, w.val, 2.5, 1.2);
    squeeze(w.sub, w.sub, 0.95, 0.7);
  }

  /* Makes text that does not fit smaller (down to min em), so "Ekran kartı" or "23:56" are not cut off
   * on a narrow tile. what is measured, el gets the smaller size; base is its normal size in em. */
  function squeeze(what, el, base, min) {
    el.style.fontSize = '';
    var room = what.clientWidth;
    if (!room) return; // not on the page yet
    for (var i = 0; i < 3 && what.scrollWidth > room; i++) {
      var now = parseFloat(el.style.fontSize) || base;
      if (now <= min) break;
      el.style.fontSize = Math.max(min, now * room / what.scrollWidth * 0.98).toFixed(3) + 'em';
      room = what.clientWidth;
    }
  }

  function squeezeTile(w) {
    if (w.list || w.mtitle || w.rows || w.mute || EXT[w.deckButton && w.deckButton.widget]) return; // long names get "…" instead
    if (w.titleEl) squeeze(w.titleEl, w.headEl, 1, 0.7);
    if (w.val) squeeze(w.val, w.val, 2.5, 1.2);
    if (w.sub) squeeze(w.sub, w.sub, 0.95, 0.7);
  }

  /** Redraws every info tile under root with the newest numbers. onlyStats: not the ones with news of their own. */
  function refresh(root, onlyStats) {
    var list = (root || document).querySelectorAll('.wdg');
    for (var i = 0; i < list.length; i++) {
      var b = list[i].deckButton;
      var live = b && EXT[b.widget] && EXT[b.widget].live;
      if (b && !(onlyStats && ((EXT[b.widget] && !(live && live.indexOf('stats') >= 0)) || AUDIO[b.widget]))) draw(list[i]);
    }
  }

  /** Redraws the tiles whose data comes under this key. */
  function refreshTile(root, k) {
    var list = (root || document).querySelectorAll('.wdg.ext');
    for (var i = 0; i < list.length; i++) if (list[i].tk === k) draw(list[i]);
  }

  /** Text size follows the tile size, so a 1x1 and a 2x2 tile both fill nicely. */
  function fitAll(root) {
    var list = (root || document).querySelectorAll('.wdg');
    for (var i = 0; i < list.length; i++) {
      var w = list[i];
      var box = w.parentNode;
      if (!box || !box.offsetWidth) continue;
      var def = EXT[w.deckButton && w.deckButton.widget];
      if (def) {
        var em = def.size ? def.size(box.offsetWidth, box.offsetHeight, w) : Math.min(box.offsetHeight / 7.4, box.offsetWidth / 9);
        w.style.fontSize = Math.max(7, Math.min(46, em)).toFixed(1) + 'px';
        if (def.after) def.after(w, box.offsetWidth, box.offsetHeight);
        continue;
      }
      var size = Math.min(box.offsetHeight / 7.4, box.offsetWidth / 8.2);
      if (w.list || w.mtitle) size *= 0.75; // song names and people: smaller text, more of it fits
      if (w.rows) size = Math.min(box.offsetWidth / 13, box.offsetHeight / 6, 21); // rows of programs or devices
      // the microphone: name, level light, (level slider), big mute button stacked
      if (w.deckButton && w.deckButton.widget === 'mic') size = Math.min(box.offsetHeight / (w.sld ? 9.6 : 7), box.offsetWidth / 9);
      if (w.sld && !w.rows) {
        // a wide volume tile fills from the left, a tall or square one from the bottom
        var wide = box.offsetWidth > box.offsetHeight * 1.35;
        if (w.sld.className.indexOf('whole') >= 0) w.sld.className = 'sld whole ' + (wide ? 'h' : 'v');
        if (w.sld.value !== undefined) showSlider(w.sld, w.sld.value);
      }
      w.style.fontSize = Math.max(7, Math.min(46, size)).toFixed(1) + 'px';
      squeezeTile(w);
      clipRows(w);
    }
  }

  // the clock tiles tick on their own; the other tiles follow the PC's samples
  setInterval(function () {
    var list = document.querySelectorAll('.wdg');
    for (var i = 0; i < list.length; i++) if (list[i].deckButton && list[i].deckButton.widget === 'clock') draw(list[i]);
  }, 5000);
  // the song's position moves on between the PC's messages
  setInterval(function () {
    if (!live.media || !live.media.playing) return;
    var list = document.querySelectorAll('.wdg-media');
    for (var i = 0; i < list.length; i++) if (list[i].deckButton) draw(list[i]);
  }, 1000);

  // running times, countdowns, the line of the song: tiles that move on by themselves
  var beat = 0;
  setInterval(function () {
    beat += 250;
    var list = document.querySelectorAll('.wdg.ext');
    for (var i = 0; i < list.length; i++) {
      var def = EXT[list[i].deckButton.widget];
      if (def.tick && beat % def.tick === 0) (def.beat || draw)(list[i]);
    }
  }, 250);

  /** Redraws only the tiles of one kind ('media', 'voice', or 'mixer' for every sound tile, 'meter' for the microphone's level). */
  function refreshKind(root, kind) {
    if (kind === 'meter') { refreshMeter(root); return; }
    if (kind === 'levels') { refreshLevels(root); return; }
    var list = (root || document).querySelectorAll(kind === 'mixer' ? '.wdg.ctl' : '.wdg-' + kind);
    for (var i = 0; i < list.length; i++) {
      var b = list[i].deckButton;
      if (b && !EXT[b.widget]) draw(list[i]);
    }
    var ext = (root || document).querySelectorAll('.wdg.ext');
    for (var j = 0; j < ext.length; j++) {
      var uses = EXT[ext[j].deckButton.widget].live;
      if (uses && uses.indexOf(kind) >= 0) draw(ext[j]);
    }
  }

  /** "Pazartesi, 21 Aralık" */
  function dateText(d) { return DAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()]; }

  // ---------- the look of the whole panel: the same on the tablet and in the app's preview ----------

  var FONTS = {
    serif: 'ui-serif, Palatino, Cambria, "Noto Serif", "Times New Roman", serif', // not Georgia: its numbers jump up and down
    round: '"SF Pro Rounded", ui-rounded, "Varela Round", Nunito, "Arial Rounded MT Bold", "Trebuchet MS", sans-serif',
    mono: 'Menlo, Consolas, "Roboto Mono", monospace',
    narrow: '"Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", "Segoe UI Semibold", sans-serif'
  };

  var look = {
    font: function (st) { return FONTS[st.font] || ''; },

    /** '#232733' at 60 % -> 'rgba(35, 39, 51, .6)'; other ways to write a colour stay as they are. */
    glass: function (color, st) {
      var g = typeof st.glass === 'number' ? st.glass : 100;
      var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color || '#232733');
      if (g >= 100 || !m) return color || '';
      var h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
      return 'rgba(' + parseInt(h.substr(0, 2), 16) + ', ' + parseInt(h.substr(2, 2), 16) + ', ' + parseInt(h.substr(4, 2), 16) + ', ' + g / 100 + ')';
    },

    /** Fills el (behind the buttons) with the wallpaper; empties it when there is none. */
    wall: function (el, st) {
      var key = [st.wallpaper, st.wallDim, st.wallBlur].join('|');
      if (el.wallKey === key) return;
      el.wallKey = key;
      el.innerHTML = '';
      el.style.display = st.wallpaper ? '' : 'none';
      if (!st.wallpaper) return;
      var pic = div('wall-pic', el);
      pic.style.backgroundImage = 'url("/icons/' + st.wallpaper.split('/').map(encodeURIComponent).join('/') + '")';
      if (st.wallBlur) {
        // a blurred picture is see-through at its edges: let them stick out of the screen
        var out = -2 * st.wallBlur + 'px';
        pic.style.top = pic.style.left = pic.style.right = pic.style.bottom = out;
        pic.style.webkitFilter = pic.style.filter = 'blur(' + st.wallBlur + 'px)';
      }
      div('wall-dim', el).style.opacity = String((typeof st.wallDim === 'number' ? st.wallDim : 45) / 100);
    }
  };

  window.DeckWidgets = {
    TYPES: TYPES, ORDER: ORDER, AUDIO: AUDIO,
    spanOf: spanOf, layout: layout, hasBig: hasBig, transpose: transpose, place: place,
    create: create, draw: draw, refresh: refresh, fitAll: fitAll, add: add, load: load,
    titleOf: titleOf, setLive: setLive, setCoverBase: setCoverBase, refreshKind: refreshKind,
    showSlider: showSlider, holdSlider: holdSlider, dateText: dateText,
    CTL: CTL, EXT: EXT, GROUPS: GROUPS, register: register, setTile: setTile, setTiles: setTiles, refreshTile: refreshTile,
    setClock: setClock, optOf: optOf,
    dataOf: function (w) { return tileData[w.tk]; },
    look: look,
    // for tiles.js
    ui: {
      live: live, div: div, head: head, ctl: ctl, slider: slider, feed: feed, setText: setText, syncRows: syncRows, muteGlyph: muteGlyph,
      two: two, mmss: mmss, pcNow: pcNow, artUrl: artUrl, spanOf: spanOf, titleOf: titleOf, squeeze: squeeze,
      coverUrl: function (k) { return coverBase + 'k=' + k; },
      addonUrl: function (tk) { return coverBase.replace('/cover?', '/addon?') + 'k=' + encodeURIComponent(tk); },
      stats: function () { return latest; },
      route: function (name) { return coverBase.replace('/cover?', '/' + name + '?'); }, // /api/<name>? with the PIN token
      photoUrl: function (tk, n) { return coverBase.replace('/cover?', '/photo?') + 'k=' + encodeURIComponent(tk) + '&n=' + n; }, DAYS: DAYS, MONTHS: MONTHS
    }
  };
})();
