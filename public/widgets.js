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
    clock: { icon: '🕒', name: 'Saat' }
  };
  var ORDER = ['cpu', 'ram', 'gpu', 'disk', 'net', 'clock'];
  var HISTORY = 60;
  var DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
  var MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  var IMAGE = /\.(png|jpe?g|gif|webp|svg)$/i;
  var SVG = 'http://www.w3.org/2000/svg';

  var latest = null;
  var hist = { cpu: [], ram: [], gpu: [], down: [] };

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

  /** The inside of an info tile; draw() fills in the numbers. */
  function create(b) {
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
    for (var i = 0; i < 3 && what.scrollWidth > room + 1; i++) {
      var now = parseFloat(el.style.fontSize) || base;
      if (now <= min) break;
      el.style.fontSize = Math.max(min, now * room / what.scrollWidth * 0.98).toFixed(3) + 'em';
      room = what.clientWidth;
    }
  }

  function squeezeTile(w) {
    if (w.titleEl) squeeze(w.titleEl, w.headEl, 1, 0.7);
    if (w.val) squeeze(w.val, w.val, 2.5, 1.2);
    if (w.sub) squeeze(w.sub, w.sub, 0.95, 0.7);
  }

  /** Redraws every info tile under root with the newest numbers. */
  function refresh(root) {
    var list = (root || document).querySelectorAll('.wdg');
    for (var i = 0; i < list.length; i++) if (list[i].deckButton) draw(list[i]);
  }

  /** Text size follows the tile size, so a 1x1 and a 2x2 tile both fill nicely. */
  function fitAll(root) {
    var list = (root || document).querySelectorAll('.wdg');
    for (var i = 0; i < list.length; i++) {
      var w = list[i];
      var box = w.parentNode;
      if (!box || !box.offsetWidth) continue;
      var size = Math.min(box.offsetHeight / 7.4, box.offsetWidth / 8.2);
      w.style.fontSize = Math.max(7, Math.min(46, size)).toFixed(1) + 'px';
      squeezeTile(w);
    }
  }

  // the clock tiles tick on their own; the other tiles follow the PC's samples
  setInterval(function () {
    var list = document.querySelectorAll('.wdg');
    for (var i = 0; i < list.length; i++) if (list[i].deckButton && list[i].deckButton.widget === 'clock') draw(list[i]);
  }, 5000);

  window.DeckWidgets = {
    TYPES: TYPES, ORDER: ORDER,
    spanOf: spanOf, layout: layout, hasBig: hasBig, transpose: transpose, place: place,
    create: create, draw: draw, refresh: refresh, fitAll: fitAll, add: add, load: load,
    titleOf: titleOf
  };
})();
