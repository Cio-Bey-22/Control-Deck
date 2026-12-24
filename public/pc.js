/* Tiles for using the PC from the tablet: trackpad, keyboard, clipboard history, programs, a command's output, monitor
 * brightness, the music sleep timer, and what scripts send in. Plain ES5 for Safari 12, like tiles.js. */
(function () {
  'use strict';

  var D = window.DeckWidgets;
  var U = D.ui;
  var K = D.kit;
  var div = U.div, el = K.el, tap = K.tap, setText = U.setText;

  // ---------- trackpad ----------

  var LONG = 450;   // ms: a finger that stays this long takes hold (drag)
  var STILL = 9;    // px: less than this is not a movement
  var SPEEDS = [0.7, 1.1, 1.6, 2.3, 3.2];

  /** Sends the moves of the finger one after another; what comes in meanwhile is added up. */
  function Mover(w) {
    var list = [];
    var busy = false;
    function pump() {
      if (busy || !list.length) return;
      var it = list.shift();
      var x = Math.round(it.x), y = Math.round(it.y);
      // a slow finger moves less than a pixel: what is left over waits for the next move
      if (it.op === 'move' && !x && !y && !it.force) { if (list.length) pump(); else list.push(it); return; }
      busy = true;
      var done = function () { busy = false; pump(); };
      window.DeckPanel.send(w, it.op, 'pad', [x, y]).then(done, done);
      if (it.op === 'move' && (it.x !== x || it.y !== y)) add('move', it.x - x, it.y - y, true);
    }
    function add(op, x, y, quiet) {
      var last = list[list.length - 1];
      if (!last || last.op !== op || (op !== 'move' && op !== 'scroll')) list.push(last = { op: op, x: 0, y: 0 });
      last.x += x || 0;
      last.y += y || 0;
      if (quiet) return;
      if (!x && !y) last.force = true; // "still holding": sent although nothing moves
      pump();
    }
    return add;
  }

  function touchpad(w, area, o) {
    if (!window.DeckPanel) return; // the app's preview
    var add = Mover(w);
    var g = null; // the gesture: { x, y, at, n: most fingers, moved, drag, hold, keep }

    function mid(e) {
      var x = 0, y = 0, n = e.touches.length;
      for (var i = 0; i < n; i++) { x += e.touches[i].clientX / n; y += e.touches[i].clientY / n; }
      return { x: x, y: y };
    }
    function begin(x, y, n) {
      if (!g) g = { t0: Date.now(), n: 0, x0: x, y0: y };
      g.n = Math.max(g.n, n);
      g.now = n;
      g.x = x; g.y = y; g.at = Date.now();
      clearTimeout(g.hold);
      if (n === 1 && g.n === 1) g.hold = setTimeout(function () {
        if (!g || g.moved || g.n > 1) return;
        g.drag = true;
        area.classList.add('drag');
        window.DeckPanel.buzz();
        add('down');
        // "still holding": without news the PC lets the button go after 4 seconds
        g.keep = setInterval(function () { add('move', 0, 0); }, 1500);
      }, LONG);
    }
    function move(x, y) {
      if (!g) return;
      var dx = x - g.x, dy = y - g.y, now = Date.now();
      if (!g.moved && Math.abs(x - g.x0) < STILL && Math.abs(y - g.y0) < STILL) return;
      if (!g.moved) { g.moved = true; clearTimeout(g.hold); }
      if (g.n === 1) {
        // the faster the finger, the further the arrow: small moves stay exact
        var v = Math.sqrt(dx * dx + dy * dy) / Math.max(4, now - g.at);
        var f = SPEEDS[o.speed - 1] * (0.6 + Math.min(2.2, v * 1.3));
        add('move', dx * f, dy * f);
      } else if (g.now === g.n) {
        var s = o.natural ? 1 : -1;
        add('scroll', -dx * 3 * s, dy * 3 * s);
      }
      g.x = x; g.y = y; g.at = now;
    }
    function end(cancelled) {
      var d = g;
      g = null;
      if (!d) return;
      clearTimeout(d.hold);
      clearInterval(d.keep);
      area.classList.remove('drag');
      if (d.drag) add('up');
      else if (!cancelled && !d.moved && Date.now() - d.t0 < 350) {
        window.DeckPanel.tick();
        add(d.n === 1 ? 'click' : d.n === 2 ? 'rclick' : 'mclick');
      }
    }
    function mine(e) { e.stopPropagation(); if (e.cancelable) e.preventDefault(); }

    area.addEventListener('touchstart', function (e) { mine(e); var p = mid(e); begin(p.x, p.y, e.touches.length); }, { passive: false });
    area.addEventListener('touchmove', function (e) { mine(e); var p = mid(e); move(p.x, p.y); }, { passive: false });
    area.addEventListener('touchend', function (e) {
      mine(e);
      if (!e.touches.length) { end(false); return; }
      if (g) { var p = mid(e); g.now = e.touches.length; g.x = p.x; g.y = p.y; } // one of two fingers came up: no jump
    }, { passive: false });
    area.addEventListener('touchcancel', function () { end(true); });
    // with a mouse, for trying it out on the PC
    area.addEventListener('mousedown', function (e) { e.stopPropagation(); if (e.button === 0) begin(e.clientX, e.clientY, 1); });
    area.addEventListener('mousemove', function (e) { if (g) move(e.clientX, e.clientY); });
    area.addEventListener('mouseup', function (e) { e.stopPropagation(); end(false); });
    area.addEventListener('mouseleave', function () { if (g) end(true); });
  }

  D.register('Bilgisayarı kullan', 'trackpad', {
    icon: '🖱️', name: 'Dokunmatik fare', ctl: true, usual: { speed: 3, natural: true },
    size: K.sizes([12, 9], [20, 9], [12, 18], [22, 18]),
    create: function (w, b, o) {
      w.area = div('tp', w);
      el('div', 'tp-hint', w.area, '🖱️ Kaydır: imleç · Dokun: tıkla\nİki parmak: kaydırma / sağ tık · Basılı tut: sürükle');
      touchpad(w, w.area, o);
      var row = div('tp-row', w);
      tap2(row, 'click', 'Sol');
      tap2(row, 'rclick', 'Sağ');
    },
    draw: function () {}
  });
  function tap2(row, op, text) { return U.ctl(el('div', 'tp-b', row, text), op, 'pad'); }

  // ---------- keyboard ----------

  var KEYS = [['enter', '↵ Enter'], ['backspace', '⌫'], ['esc', 'Esc'], ['tab', 'Tab'], ['space', 'Boşluk'], ['delete', 'Delete'],
    ['left', '←'], ['up', '↑'], ['down', '↓'], ['right', '→'], ['copy', 'Kopyala'], ['paste', 'Yapıştır'], ['undo', 'Geri al'], ['all', 'Tümü'], ['win', 'Win'], ['alttab', 'Alt+Tab']];

  D.register('Bilgisayarı kullan', 'keyboard', {
    icon: '⌨️', name: 'Klavye', ctl: true,
    size: K.sizes([9, 8], [22, 8], [9, 18], [22, 15]),
    create: function (w, b) {
      w.box = div('kb', w);
      K.local(w.box, 'kb-k kb-main', 'type', '⌨️ Yaz');
      var s = U.spanOf(b);
      var n = Math.min(KEYS.length, s.w * s.h <= 1 ? 2 : s.w * s.h <= 2 ? 6 : 16);
      for (var i = 0; i < n; i++) U.ctl(el('div', 'kb-k', w.box, KEYS[i][1]), 'key', KEYS[i][0]);
    },
    draw: function () {},
    local: function (w, k, panel) {
      panel.ask({ title: 'Bilgisayara yaz', multi: true, stay: true, placeholder: 'İmlecin olduğu yere yazılır', ok: 'Gönder', alt: 'Gönder + ↵' }, function (v, enter) {
        var p = v ? panel.send('text', 'text', v) : Promise.resolve({ ok: true });
        return p.then(function (r) { return r.ok && enter ? panel.send('key', 'enter', '') : r; });
      });
    }
  });

  // ---------- clipboard history ----------

  D.register('Bilgisayarı kullan', 'clips', {
    icon: '📋', name: 'Pano geçmişi', ctl: true,
    size: K.sizes([13, 8.6], [22, 8.6], [12, 20], [18, 15]),
    create: function (w, b) {
      U.head(w, b);
      w.clear = tap(w.headEl, 'hbtn', 'clear', '🧹');
      w.clear.setAttribute('data-sure', 'Listeyi silmek için tekrar dokun');
      w.box = K.scroller(w, 'td-list');
    },
    draw: function (w, b, d) {
      var list = (d && d.list) || [];
      w.clear.style.display = list.length ? '' : 'none';
      if (K.note(w, !d ? '…' : d.error || (list.length ? '' : 'Bilgisayarda bir şey kopyala'))) { w.box.innerHTML = w.lastJson = ''; return; }
      if (!K.fresh(w, list)) return;
      w.box.innerHTML = '';
      for (var i = 0; i < list.length; i++) tap(w.box, 'cb', String(list[i].id), list[i].t);
    }
  });

  // ---------- programs ----------

  function mem(mb) { return mb >= 1024 ? (mb / 1024).toFixed(1).replace('.', ',') + ' GB' : mb + ' MB'; }

  D.register('Bilgisayar', 'procs', {
    icon: '📊', name: 'Çalışan programlar', ctl: true,
    size: K.sizes([14, 9], [22, 9], [13, 20], [20, 15]),
    create: function (w, b) {
      U.head(w, b);
      w.rows = K.scroller(w, 'td-list');
      w.rowMap = {};
    },
    draw: function (w, b, d) {
      if (K.note(w, !d ? '…' : d.error || '')) return;
      var items = [];
      for (var i = 0; i < d.list.length; i++) items.push({ k: d.list[i].name, p: d.list[i] });
      U.syncRows(w, items, function (it) {
        var r = div('pc');
        if (!it.p.lock) { U.ctl(r, 'kill', it.k); r.setAttribute('data-sure', it.k + ' kapatılsın mı? Tekrar dokun (kaydedilmemiş işler gider)'); }
        r.n = el('span', '', r);
        r.c = el('b', '', r);
        r.m = el('small', '', r);
        return r;
      }, function (r, it) {
        setText(r.n, it.p.name + (it.p.n > 1 ? ' (' + it.p.n + ')' : ''));
        setText(r.c, '%' + (it.p.cpu < 10 ? it.p.cpu.toFixed(1).replace('.', ',') : Math.round(it.p.cpu)));
        setText(r.m, mem(it.p.mem));
        r.c.style.color = it.p.cpu > 40 ? '#ff7a70' : it.p.cpu > 12 ? '#f5c518' : '';
      });
    }
  });

  // ---------- the output of a command ----------

  D.register('Bilgisayar', 'cmd', {
    icon: '📟', name: 'Komut çıktısı', ctl: true,
    size: K.sizes([12, 8.6], [22, 8.6], [12, 18], [20, 15]),
    create: function (w, b, o) {
      U.ctl(w, 'tap', 'now');
      U.head(w, b);
      w.out = el('div', 'cm cm-' + o.size, w);
    },
    draw: function (w, b, d, o) {
      setText(w.titleEl, b.label || o.title || 'Komut');
      if (K.note(w, !d ? '…' : d.error || '')) { setText(w.out, ''); return; }
      setText(w.out, d.out);
      w.out.style.opacity = d.ok ? '' : '.6';
    }
  });

  // ---------- monitor brightness ----------

  D.register('Bilgisayar', 'bright', {
    icon: '🔆', name: 'Ekran parlaklığı', ctl: true,
    size: function (bw, bh) { return Math.min(bw / 9, bh / 7.4, 24); },
    create: function (w, b) { U.head(w, b); w.bars = div('br', w); },
    draw: function (w, b, d) {
      setText(w.titleEl, b.label || 'Parlaklık');
      if (K.note(w, !d ? '…' : d.error || '')) { w.bars.innerHTML = w.have = ''; return; }
      var have = d.list.map(function (m) { return m.id; }).join();
      if (w.have !== have) {
        w.have = have;
        w.bars.innerHTML = '';
        w.sl = [];
        for (var i = 0; i < d.list.length; i++) {
          var r = div('br-r', w.bars);
          if (d.list.length > 1) el('small', '', r, d.list[i].name);
          var s = U.slider(r, d.list[i].id, 'h');
          s.pct = div('sld-txt', s);
          w.sl.push(s);
        }
      }
      for (var k = 0; k < d.list.length; k++) if (d.recv !== w.sl[k].recv) { w.sl[k].recv = d.recv; U.feed(w.sl[k], d.list[k].v); }
    }
  });

  // ---------- music sleep timer ----------

  D.register('Müzik', 'msleep', {
    icon: '🌙', name: 'Müzik uyku zamanlayıcısı', ctl: true, tick: 1000, usual: { presets: [15, 30, 45, 60] },
    size: K.sizes([10.5, 9], [16, 8], [9.5, 12], [13, 10]),
    after: function (w) { w.bigLen = -1; D.draw(w); },
    create: function (w, b, o) {
      U.head(w, b);
      w.mid = div('tm-mid', w);
      w.big = div('tm-big', w.mid);
      w.info = div('tm-info', w.mid);
      w.pick = div('tm-pick', w);
      for (var i = 0; i < o.presets.length; i++) {
        var p = tap(w.pick, 'tm-p', 'start', '');
        p.setAttribute('data-v', String(o.presets[i]));
        el('b', '', p, String(o.presets[i]));
        el('small', '', p, 'dk');
      }
      w.stop = tap(w, 'ob-b tm-stop', 'stop', 'İptal');
    },
    draw: function (w, b, d) {
      setText(w.titleEl, b.label || 'Müziği kapat');
      var on = !!(d && (d.end || d.fading));
      w.mid.style.display = w.stop.style.display = on ? '' : 'none';
      w.pick.style.display = on ? 'none' : '';
      if (!on) return;
      K.big(w, d.fading ? 'Kısılıyor…' : K.hms((d.end - U.pcNow()) / 1000));
      setText(w.info, d.fading ? '' : 'sonra yavaşça susar');
    }
  });

  // ---------- from scripts ----------

  D.register('Bağlantılar', 'push', {
    icon: '📈', name: 'Dışarıdan gelen değer', tick: 30000,
    after: function (w) { w.bigLen = -1; D.draw(w); },
    create: function (w, b) {
      U.head(w, b);
      w.big = div('tm-big pv', w);
      w.info = div('wdg-sub', w);
    },
    draw: function (w, b, d, o) {
      d = d || {};
      setText(w.titleEl, b.label || o.title || d.title || o.key);
      var unit = o.unit || d.unit;
      K.big(w, d.v === undefined ? '—' : d.v + (unit ? ' ' + unit : ''));
      w.big.style.color = d.color || '';
      var t = K.ago(d.at);
      setText(w.info, d.at ? (t === 'şimdi' ? 'az önce' : t + ' önce') : 'Değer bekleniyor');
    }
  });

  D.register('Bağlantılar', 'inbox', {
    icon: '🔔', name: 'Bildirimler', ctl: true, tick: 30000,
    size: K.sizes([14, 8.6], [22, 8.6], [13, 20], [19, 15]),
    create: function (w, b) {
      U.head(w, b);
      w.clear = tap(w.headEl, 'hbtn', 'clear', '🧹');
      w.box = K.scroller(w, 'td-list');
    },
    draw: function (w, b, d, o) {
      var list = (d && d.list) || [];
      setText(w.titleEl, (b.label || o.title || 'Bildirimler') + (list.length ? ' (' + list.length + ')' : ''));
      w.clear.style.display = list.length ? '' : 'none';
      K.note(w, d && !list.length ? 'Yeni bildirim yok' : '');
      if (K.fresh(w, list)) {
        w.box.innerHTML = '';
        for (var i = 0; i < list.length; i++) {
          var r = tap(w.box, 'in', String(list[i].id));
          if (list[i].color) r.style.borderLeftColor = list[i].color;
          el('i', '', r, list[i].icon);
          var t = div('in-t', r);
          el('b', '', t, list[i].title || list[i].text);
          if (list[i].title && list[i].text) el('span', '', t, list[i].text);
          el('small', '', r).at = list[i].at;
        }
      }
      var s = w.box.querySelectorAll('small');
      for (var k = 0; k < s.length; k++) setText(s[k], K.ago(s[k].at));
    }
  });
})();
