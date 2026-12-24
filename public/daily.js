/* Everyday tiles: weather, timers, notes, to-do list, counter, calendar, clocks, prayer times, rates, photos, news.
 * Plain ES5 for Safari 12, like tiles.js. */
(function () {
  'use strict';

  var D = window.DeckWidgets;
  var U = D.ui;
  var K = D.kit;
  var div = U.div, el = K.el, tap = K.tap, setText = U.setText, two = U.two;

  /** A part of a tile that opens something on the panel itself (a text box) instead of telling the PC. */
  function local(parent, c, k, text) { return U.ctl(el('div', c, parent, text), 'local', k); }
  K.local = local;

  /** The squares the tile really has: a tight grid gives it fewer than it asked for. */
  function squares(w) {
    for (var e = w.parentNode; e && e.style; e = e.parentNode) {
      var c = /span (\d+)/.exec(e.style.gridColumn), r = /span (\d+)/.exec(e.style.gridRow);
      if (c && r) return { w: +c[1], h: +r[1] };
    }
    return U.spanOf(w.deckButton);
  }

  /** Is the tile one square, wide, tall, or big (2×2 and up)? Sets it as a class too. */
  function shape(w, bw, bh) {
    var s = squares(w);
    var f = s.w > 1 && s.h > 1 ? 'big' : bw > bh * 1.5 ? 'wide' : bh > bw * 1.5 ? 'tall' : 'one';
    if (w.shape !== f) { w.shape = f; K.cls(w, w.className.replace(/ ?sh-\w+/, '') + ' sh-' + f); }
    return f;
  }
  K.shape = shape;
  function sizes(one, wide, tall, big) {
    var by = { one: one, wide: wide, tall: tall, big: big };
    return function (bw, bh, w) { var s = by[shape(w, bw, bh)]; return Math.min(bw / s[0], bh / s[1]); };
  }
  K.sizes = sizes;

  /** Rebuilds a list only when its data changed, so a finger scrolling it is not disturbed. */
  function fresh(w, data) {
    var j = JSON.stringify(data);
    if (w.lastJson === j) return false;
    w.lastJson = j;
    return true;
  }
  K.fresh = fresh;

  function tr(n, digits) {
    var s = Math.abs(n).toFixed(digits).split('.');
    s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (n < 0 ? '-' : '') + s[0] + (s[1] ? ',' + s[1] : '');
  }

  // ---------- weather ----------

  // WMO weather codes -> [by day, by night, words]
  var SKY = {
    0: ['☀️', '🌙', 'Açık'], 1: ['🌤️', '🌙', 'Az bulutlu'], 2: ['⛅', '☁️', 'Parçalı bulutlu'], 3: ['☁️', '☁️', 'Bulutlu'],
    45: ['🌫️', '🌫️', 'Sisli'], 48: ['🌫️', '🌫️', 'Kırağılı sis'],
    51: ['🌦️', '🌧️', 'Çiseleme'], 53: ['🌦️', '🌧️', 'Çiseleme'], 55: ['🌧️', '🌧️', 'Yoğun çiseleme'], 56: ['🌧️', '🌧️', 'Donan çiseleme'], 57: ['🌧️', '🌧️', 'Donan çiseleme'],
    61: ['🌦️', '🌧️', 'Hafif yağmur'], 63: ['🌧️', '🌧️', 'Yağmurlu'], 65: ['🌧️', '🌧️', 'Kuvvetli yağmur'], 66: ['🌧️', '🌧️', 'Donan yağmur'], 67: ['🌧️', '🌧️', 'Donan yağmur'],
    71: ['🌨️', '🌨️', 'Hafif kar'], 73: ['🌨️', '🌨️', 'Karlı'], 75: ['❄️', '❄️', 'Yoğun kar'], 77: ['🌨️', '🌨️', 'Kar taneleri'],
    80: ['🌦️', '🌧️', 'Sağanak'], 81: ['🌧️', '🌧️', 'Sağanak'], 82: ['⛈️', '⛈️', 'Şiddetli sağanak'], 85: ['🌨️', '🌨️', 'Kar sağanağı'], 86: ['❄️', '❄️', 'Kar sağanağı'],
    95: ['⛈️', '⛈️', 'Gök gürültülü'], 96: ['⛈️', '⛈️', 'Dolu'], 99: ['⛈️', '⛈️', 'Dolu']
  };
  var SHORT = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
  function sky(code, day) { var s = SKY[code] || SKY[3]; return s[day === false ? 1 : 0]; }

  D.register('Günlük', 'weather', {
    icon: '⛅', name: 'Hava durumu', usual: { days: 5 },
    size: sizes([8.4, 8.5], [18, 9.4], [10.6, 17.8], [17, 18.4]),
    create: function (w, b) {
      U.head(w, b);
      var top = div('wt-top', w);
      var now = div('wt-now', top);
      w.sky = el('span', 'wt-sky', now);
      w.deg = el('b', '', now);
      w.txt = div('wt-txt', top);
      w.hours = div('wt-hours', w);
      w.days = div('wt-days', w);
    },
    draw: function (w, b, d, o) {
      setText(w.titleEl, b.label || o.name || 'Hava');
      if (K.note(w, !d ? '…' : d.error || '')) { w.lastJson = ''; setText(w.deg, ''); setText(w.sky, ''); setText(w.txt, ''); w.hours.innerHTML = w.days.innerHTML = ''; return; }
      if (!fresh(w, d)) return;
      setText(w.sky, sky(d.code, d.day));
      setText(w.deg, d.t + '°');
      setText(w.txt, (SKY[d.code] || SKY[3])[2] + '\nHissedilen ' + d.feels + '°\nNem %' + d.hum + ' · Rüzgâr ' + d.wind + ' km/sa');
      w.hours.innerHTML = '';
      for (var i = 0; i < d.hours.length && i < 7; i++) {
        var h = d.hours[i];
        var c = div('wt-h', w.hours);
        el('small', '', c, two(h.h));
        el('span', '', c, sky(h.code, h.day));
        el('b', '', c, h.t + '°');
      }
      w.days.innerHTML = '';
      for (var k = 1; k <= o.days && k < d.days.length; k++) {
        var x = d.days[k];
        var p = x.d.split('-');
        var r = div('wt-d', w.days);
        el('span', 'wt-dn', r, SHORT[new Date(p[0], p[1] - 1, p[2]).getDay()]);
        el('span', '', r, sky(x.code));
        el('small', '', r, x.p >= 20 ? '%' + x.p : '');
        el('b', '', r, x.max + '°');
        el('i', '', r, x.min + '°');
      }
    }
  });

  // ---------- timers ----------

  /** The big number; made smaller only when it got longer or shorter, not every second. */
  function big(w, text) {
    setText(w.big, text);
    if (w.bigLen !== text.length) { w.bigLen = text.length; U.squeeze(w.big, w.big, 2.9, 0.85); }
  }
  K.big = big;

  /** "12 gün 05:33:10" */
  function untilText(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    var days = Math.floor(s / 86400);
    s -= days * 86400;
    return (days ? days + ' gün ' : '') + two(Math.floor(s / 3600)) + ':' + two(Math.floor(s / 60) % 60) + ':' + two(s % 60);
  }

  var CLOCK = sizes([9, 10.7], [15, 9.6], [9, 13], [13, 12]);
  var UNTIL = sizes([8.6, 7.4], [13, 7], [8.6, 9], [13, 9]);

  D.register('Günlük', 'timer', {
    icon: '⏱️', name: 'Zamanlayıcı', ctl: true, tick: 250, usual: { mode: 'timer', presets: [5, 10, 15, 30], work: 25 },
    size: function (bw, bh, w) { return ((w.deckButton.opt || {}).mode === 'until' ? UNTIL : CLOCK)(bw, bh, w); },
    after: function (w) { w.bigLen = -1; D.draw(w); },
    create: function (w, b, o) {
      U.head(w, b);
      w.mid = div('tm-mid', w);
      w.big = div('tm-big', w.mid);
      w.info = div('tm-info', w.mid);
      w.line = div('wdg-bar', w.mid);
      w.fillEl = el('i', '', w.line);
      w.pick = div('tm-pick', w);
      if (o.mode === 'timer') for (var i = 0; i < o.presets.length; i++) {
        var p = tap(w.pick, 'tm-p', 'start', '');
        p.setAttribute('data-v', String(o.presets[i]));
        el('b', '', p, String(o.presets[i]));
        el('small', '', p, 'dk');
      }
      w.btns = div('pl-row tm-btns', w);
      w.b1 = tap(w.btns, 'pb small on', 'x');
      w.b2 = tap(w.btns, 'pb big', 'toggle');
      w.b3 = tap(w.btns, 'pb small on', 'reset');
      K.setIcon(w.b3, 'stop');
      w.laps = K.scroller(w, 'tm-laps');
    },
    draw: function (w, b, d, o) {
      d = d || {};
      var now = U.pcNow();
      setText(w.titleEl, b.label || o.title || { timer: 'Zamanlayıcı', watch: 'Kronometre', pomodoro: 'Pomodoro', until: 'Geri sayım' }[o.mode]);
      var left = d.end ? Math.max(0, d.end - now) : d.left || 0;
      var busy = !!(d.end || d.left);
      var c = '', info = '', text = '', pct = -1, buttons = true, run = !!d.end;
      if (o.mode === 'until') {
        buttons = false;
        var at = o.at || (o.date ? Date.parse(o.date) : 0); // date: the editor's preview
        text = !at ? '…' : at > now ? untilText(at - now) : 'Geldi! 🎉';
        var t = new Date(at);
        info = at ? t.getDate() + ' ' + U.MONTHS[t.getMonth()] + ' ' + t.getFullYear() : 'Tarih seçilmedi';
      } else if (o.mode === 'watch') {
        run = !!d.from;
        var ms = (d.acc || 0) + (d.from ? now - d.from : 0);
        text = K.hms(ms / 1000);
        busy = ms > 0;
        K.setIcon(w.b1, 'flag');
        w.b1.setAttribute('data-k', 'lap');
        if (fresh(w, d.laps || [])) {
          w.laps.innerHTML = '';
          for (var i = 0; i < (d.laps || []).length; i++) el('div', '', w.laps, (d.laps.length - i) + '. tur   ' + K.hms(d.laps[i] / 1000));
        }
      } else if (o.mode === 'pomodoro') {
        var rest = d.phase === 'rest';
        c = rest ? ' rest' : '';
        text = K.hms(Math.ceil((busy ? left : o.work * 60000) / 1000));
        info = (rest ? '☕ Mola' : '💪 Çalışma') + (d.n ? ' · ' + d.n + '. tur bitti' : '');
        pct = busy && d.total ? 100 * (1 - left / d.total) : 0;
        K.setIcon(w.b1, 'next');
        w.b1.setAttribute('data-k', 'skip');
      } else {
        if (d.done) { c = ' done'; text = 'Süre doldu'; info = 'Kapatmak için dokun'; buttons = false; } else {
          text = K.hms(Math.ceil(left / 1000));
          pct = d.total ? 100 * (1 - left / d.total) : 0;
        }
        if (!w.plus) { w.plus = true; el('span', 'tm-plus', w.b1, '+1'); w.b1.setAttribute('data-k', 'plus'); }
      }
      var idle = o.mode === 'timer' && !busy && !d.done;
      w.pick.style.display = idle ? '' : 'none';
      w.mid.style.display = idle ? 'none' : '';
      w.btns.style.display = idle || !buttons ? 'none' : '';
      w.laps.style.display = o.mode === 'watch' && d.laps && d.laps.length ? '' : 'none';
      // a finished timer: the whole tile is the "close" button
      if (d.done) U.ctl(w.mid, 'tap', 'reset'); else w.mid.removeAttribute('data-ctl');
      if (!idle) big(w, text);
      setText(w.info, info);
      w.line.style.display = pct >= 0 ? '' : 'none';
      if (pct >= 0) w.fillEl.style.width = Math.min(100, pct).toFixed(1) + '%';
      K.setIcon(w.b2, run ? 'pause' : 'play');
      w.b1.style.visibility = w.b3.style.visibility = busy ? '' : 'hidden';
      var full = 'wdg ext ctl wdg-timer' + c + (w.shape ? ' sh-' + w.shape : '');
      K.cls(w, full);
    }
  });

  // ---------- note, to-do, counter ----------

  D.register('Günlük', 'note', {
    icon: '📝', name: 'Not', ctl: true,
    size: sizes([11, 8.6], [20, 8.6], [11, 17], [19, 14]),
    create: function (w, b, o) {
      U.ctl(w, 'local', 'edit');
      U.head(w, b);
      w.txt = div('nt nt-' + o.size, w);
    },
    draw: function (w, b, d, o) {
      setText(w.titleEl, b.label || o.title || 'Not');
      var t = (d && d.text) || '';
      setText(w.txt, t || 'Yazmak için dokun');
      w.txt.style.opacity = t ? '' : '.5';
    },
    local: function (w, k, panel) {
      var d = D.dataOf(w) || {};
      panel.ask({ title: w.titleEl.textContent, value: d.text || '', multi: true, ok: 'Kaydet' }, function (v) { panel.send('set', 'set', v); });
    }
  });

  D.register('Günlük', 'todo', {
    icon: '✅', name: 'Yapılacaklar', ctl: true,
    size: sizes([12, 8.6], [22, 8.6], [12, 20], [17, 15]),
    create: function (w, b) {
      U.head(w, b);
      w.clear = tap(w.headEl, 'hbtn', 'clear', '🧹');
      w.add = local(w.headEl, 'hbtn', 'add', '+');
      w.box = K.scroller(w, 'td-list');
    },
    draw: function (w, b, d, o) {
      var items = (d && d.items) || [];
      var left = 0;
      for (var i = 0; i < items.length; i++) if (!items[i].done) left++;
      setText(w.titleEl, (b.label || o.title || 'Yapılacaklar') + (items.length ? ' ' + (items.length - left) + '/' + items.length : ''));
      var sweep = items.length > left && !o.daily; // ticked ones to clear away
      w.clear.style.display = sweep ? '' : 'none';
      w.add.style.marginLeft = sweep ? '.4em' : '';
      K.note(w, d && !items.length ? '+ ile ekle' : '');
      if (!fresh(w, items)) return;
      w.box.innerHTML = '';
      for (var k = 0; k < items.length; k++) {
        var r = tap(w.box, 'td' + (items[k].done ? ' done' : ''), String(items[k].id));
        el('i', '', r, items[k].done ? '✓' : '');
        el('span', '', r, items[k].t);
        var x = U.ctl(el('em', '', r, '×'), 'del', String(items[k].id));
        x.setAttribute('data-sure', 'Silmek için tekrar dokun');
      }
    },
    local: function (w, k, panel) {
      panel.ask({ title: 'Yapılacak ekle', multi: true, placeholder: 'Her satır bir madde', ok: 'Ekle' }, function (v) { if (v.trim()) panel.send('add', 'add', v); });
    }
  });

  D.register('Günlük', 'counter', {
    icon: '🔢', name: 'Sayaç', ctl: true,
    size: sizes([8.4, 8.6], [13, 8], [8.4, 9], [11, 9]),
    after: function (w) { U.squeeze(w.num, w.num, 3, 1.2); },
    create: function (w, b) {
      U.head(w, b);
      var r = tap(w.headEl, 'hbtn', 'reset', '↺');
      r.setAttribute('data-sure', 'Sıfırlamak için tekrar dokun');
      w.num = div('ct-num', w);
      var row = div('ct-row', w);
      tap(row, 'ob-b', 'minus', '−');
      tap(row, 'ob-b', 'plus', '+');
    },
    draw: function (w, b, d, o) {
      setText(w.titleEl, b.label || o.title || 'Sayaç');
      var n = (d && d.n) || 0;
      var t = tr(n, 0) + (o.goal ? ' / ' + tr(o.goal, 0) : '');
      if (w.num.textContent !== t) { setText(w.num, t); U.squeeze(w.num, w.num, 3, 1.2); }
      w.num.style.color = o.goal && n >= o.goal ? '#3dd68c' : '';
    }
  });

  // ---------- calendar and clocks ----------

  D.register('Günlük', 'calendar', {
    icon: '📅', name: 'Takvim', ctl: true, tick: 30000,
    size: function (bw, bh) { return Math.min(bw / 15.5, bh / 14.5); },
    create: function (w) {
      w.off = 0;
      var h = div('cl-head', w);
      local(h, 'cl-nav', 'prev', '‹');
      w.name = local(h, 'cl-name', 'now', '');
      local(h, 'cl-nav', 'next', '›');
      w.tab = div('cl-grid', w);
    },
    draw: function (w) {
      var t = new Date(U.pcNow());
      var m = new Date(t.getFullYear(), t.getMonth() + w.off, 1);
      var key = m.getFullYear() + '-' + m.getMonth() + '-' + t.getDate() + '-' + t.getMonth();
      if (w.key === key) return;
      w.key = key;
      setText(w.name, U.MONTHS[m.getMonth()] + ' ' + m.getFullYear());
      w.tab.innerHTML = '';
      var names = ['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'];
      for (var i = 0; i < 7; i++) el('small', i > 4 ? 'we' : '', w.tab, names[i]);
      var first = (m.getDay() + 6) % 7;
      var days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
      for (var k = 0; k < 42; k++) {
        var d = k - first + 1;
        var on = d >= 1 && d <= days;
        el('span', (on && !w.off && d === t.getDate() ? 'today' : '') + (k % 7 > 4 ? ' we' : ''), w.tab, on ? String(d) : '');
      }
    },
    local: function (w, k) { w.off = k === 'now' ? 0 : w.off + (k === 'next' ? 1 : -1); D.draw(w); }
  });

  var SVG = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs, parent) {
    var e = document.createElementNS(SVG, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  D.register('Günlük', 'analog', {
    icon: '🕰️', name: 'Analog saat', tick: 1000, usual: { numbers: true, seconds: true },
    create: function (w, b, o) {
      var s = svg('svg', { viewBox: '-50 -50 100 100', 'class': 'an' }, w);
      svg('circle', { r: 47, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, opacity: 0.35 }, s);
      for (var i = 0; i < 60; i++) {
        var five = i % 5 === 0;
        if (five && o.numbers) continue;
        svg('line', { x1: 0, x2: 0, y1: five ? -39 : -43, y2: -45, stroke: 'currentColor', 'stroke-width': five ? 2 : 0.8, opacity: five ? 0.9 : 0.35, transform: 'rotate(' + i * 6 + ')' }, s);
      }
      if (o.numbers) for (var n = 1; n <= 12; n++) {
        var a = n * Math.PI / 6;
        var t = svg('text', { x: (38 * Math.sin(a)).toFixed(1), y: (-38 * Math.cos(a) + 3.6).toFixed(1), 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 600, fill: 'currentColor' }, s);
        t.textContent = String(n);
      }
      w.hh = svg('line', { x1: 0, x2: 0, y1: 5, y2: -23, stroke: 'currentColor', 'stroke-width': 4, 'stroke-linecap': 'round' }, s);
      w.mm = svg('line', { x1: 0, x2: 0, y1: 6, y2: -34, stroke: 'currentColor', 'stroke-width': 2.6, 'stroke-linecap': 'round' }, s);
      if (o.seconds) w.ss = svg('line', { x1: 0, x2: 0, y1: 9, y2: -38, stroke: '#ff5c50', 'stroke-width': 1.1, 'stroke-linecap': 'round' }, s);
      svg('circle', { r: 2.6, fill: o.seconds ? '#ff5c50' : 'currentColor' }, s);
    },
    draw: function (w) {
      var t = new Date(U.pcNow());
      var m = t.getMinutes() + t.getSeconds() / 60;
      w.hh.setAttribute('transform', 'rotate(' + ((t.getHours() % 12) * 30 + m / 2).toFixed(1) + ')');
      w.mm.setAttribute('transform', 'rotate(' + (m * 6).toFixed(1) + ')');
      if (w.ss) w.ss.setAttribute('transform', 'rotate(' + t.getSeconds() * 6 + ')');
    }
  });

  /** The wall clock at a time zone: { hm, day (a number that grows by one each day) }. */
  function clockAt(tz, ms) {
    try {
      var s = new Date(ms).toLocaleString('en-GB', tz ? { timeZone: tz, hour12: false } : { hour12: false });
      var p = /(\d+)\/(\d+)\/(\d+),? (\d+):(\d+)/.exec(s);
      return { hm: two(Number(p[4]) % 24) + ':' + p[5], day: Date.UTC(p[3], p[2] - 1, p[1]) / 86400000 };
    } catch (e) { return { hm: '--:--', day: 0 }; }
  }

  D.register('Günlük', 'world', {
    icon: '🌍', name: 'Dünya saatleri', tick: 5000, usual: { cities: [] },
    size: sizes([12.5, 8], [18, 7], [11, 14], [15, 12]),
    create: function (w, b, o) {
      w.rowsEl = [];
      for (var i = 0; i < o.cities.length; i++) {
        var r = div('wc', w);
        el('span', '', r, o.cities[i].name);
        r.sub = el('small', '', r);
        r.t = el('b', '', r);
        w.rowsEl.push(r);
      }
    },
    draw: function (w, b, d, o) {
      if (K.note(w, o.cities.length ? '' : 'Şehir seçilmedi')) return;
      var now = U.pcNow();
      var here = clockAt('', now);
      for (var i = 0; i < w.rowsEl.length; i++) {
        var c = clockAt(o.cities[i].tz, now);
        setText(w.rowsEl[i].t, c.hm);
        setText(w.rowsEl[i].sub, c.day > here.day ? 'yarın' : c.day < here.day ? 'dün' : '');
      }
    }
  });

  // ---------- prayer times ----------

  D.register('Günlük', 'prayer', {
    icon: '🕌', name: 'Namaz vakitleri', tick: 1000,
    size: sizes([9, 7], [19.6, 10.4], [9.5, 18.6], [14, 18.6]),
    after: function (w) { w.bigLen = -1; D.draw(w); },
    create: function (w, b) {
      U.head(w, b);
      var top = div('pr-top', w);
      w.what = div('pr-what', top);
      w.big = div('tm-big', top);
      w.list = div('pr-list', w);
    },
    draw: function (w, b, d, o) {
      setText(w.titleEl, b.label || o.name || 'Namaz');
      if (K.note(w, !d ? '…' : d.error || '')) return;
      var n = d.next;
      if (n) {
        setText(w.what, n.name + ' · ' + n.hm);
        big(w, K.hms(Math.max(0, (n.at - U.pcNow()) / 1000)));
      }
      if (!fresh(w, d)) return;
      w.list.innerHTML = '';
      for (var i = 0; i < d.today.length; i++) {
        var r = div('pr' + (n && d.today[i].at === n.at ? ' on' : ''), w.list);
        el('span', '', r, d.today[i].name);
        el('b', '', r, d.today[i].hm);
      }
    }
  });

  // ---------- rates, photos, news ----------

  D.register('Günlük', 'rates', {
    icon: '💱', name: 'Döviz ve kripto', ctl: true,
    size: sizes([12.5, 8], [18, 7.8], [12.5, 16], [16, 14]),
    create: function (w, b) { w.box = K.scroller(w, 'rt-list'); },
    draw: function (w, b, d, o) {
      if (K.note(w, !d ? '…' : d.error || '')) { w.box.innerHTML = w.lastJson = ''; return; }
      if (!fresh(w, d.list)) return;
      w.box.innerHTML = '';
      for (var i = 0; i < d.list.length; i++) {
        var x = d.list[i];
        var r = div('rt', w.box);
        el('span', '', r, x.n);
        el('b', '', r, tr(x.v, x.v >= 10000 ? 0 : x.v < 10 ? 3 : 2) + ' ₺');
        el('small', x.ch > 0 ? 'up' : x.ch < 0 ? 'dn' : '', r, (x.ch > 0 ? '▲' : x.ch < 0 ? '▼' : '') + ' %' + tr(Math.abs(x.ch), 2));
      }
    }
  });

  D.register('Günlük', 'photos', {
    icon: '🖼️', name: 'Fotoğraf çerçevesi', ctl: true,
    create: function (w, b, o) {
      U.ctl(w, 'tap', 'next');
      w.a = el('div', 'ph' + (o.whole ? ' whole' : ''), w);
      w.b = el('div', 'ph' + (o.whole ? ' whole' : ''), w);
    },
    draw: function (w, b, d, o) {
      if (K.note(w, !d ? '…' : d.error || '') || w.n === d.n) return;
      w.n = d.n;
      // loaded first, then faded in over the old one
      var url = U.photoUrl(w.tk, d.n);
      var img = new Image();
      img.onload = function () {
        if (w.n !== d.n) return;
        var next = w.a.className.indexOf(' on') >= 0 ? w.b : w.a;
        var old = next === w.a ? w.b : w.a;
        next.style.backgroundImage = 'url("' + url + '")';
        next.className += ' on';
        old.className = old.className.replace(' on', '');
      };
      img.src = url;
    }
  });

  function ago(at) {
    var m = Math.floor((U.pcNow() - at) / 60000);
    return !at ? '' : m < 1 ? 'şimdi' : m < 60 ? m + ' dk' : m < 1440 ? Math.floor(m / 60) + ' sa' : Math.floor(m / 1440) + ' gün';
  }
  K.ago = ago;

  D.register('Günlük', 'news', {
    icon: '📰', name: 'Haberler (RSS)', ctl: true, tick: 60000,
    size: sizes([15, 9], [26, 9], [14, 24], [22, 17]),
    create: function (w, b) {
      U.head(w, b);
      w.box = K.scroller(w, 'td-list');
    },
    draw: function (w, b, d, o) {
      setText(w.titleEl, b.label || o.title || 'Haberler');
      if (K.note(w, !d ? '…' : d.error || '')) { w.box.innerHTML = w.lastJson = ''; return; }
      if (fresh(w, d.items)) {
        w.box.innerHTML = '';
        for (var i = 0; i < d.items.length; i++) {
          var r = d.items[i].open ? tap(w.box, 'nw', String(i)) : div('nw', w.box);
          el('span', '', r, d.items[i].t);
          el('small', '', r).at = d.items[i].at;
        }
      }
      var s = w.box.querySelectorAll('small');
      for (var k = 0; k < s.length; k++) setText(s[k], ago(s[k].at));
    }
  });
})();
