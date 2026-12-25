/* More tiles: a stack of tiles on one square, left-right balance, an output for every program, batteries, time at the PC,
 * moving bars, the PC's sound and screen on this device, IP cameras, Spotify, Steam friends, Home Assistant.
 * Plain ES5 for Safari 12, like tiles.js. */
(function () {
  'use strict';

  var D = window.DeckWidgets;
  var U = D.ui;
  var K = D.kit;
  var div = U.div, el = K.el, tap = K.tap, setText = U.setText, local = K.local;

  /** Is anybody looking: not the night screen, not another app. In the app's preview always. */
  function seen() { return !document.hidden && (!window.DeckPanel || window.DeckPanel.seen()); }
  function shown(w) { return document.body.contains(w) && w.offsetWidth > 0; }

  // ---------- several tiles on one square ----------

  /** How much a tile inside a stack has to say right now: 0 nothing special, more = more urgent. */
  function hot(w) {
    var d = D.dataOf(w), m = U.live.media;
    switch (w.deckButton.widget) {
      case 'timer': return d && (d.end || d.from) ? 5 : 0;
      case 'obs': case 'onair': return d && (d.streaming || d.recording || d.on) ? 4 : 0;
      case 'voice': return U.live.voice && U.live.voice.state === 'in' ? 3 : 0;
      case 'radio': return d && d.state === 'on' ? 2 : 0;
      case 'media': case 'player': case 'lyrics': case 'spotify': case 'spectrum': return m && m.playing ? 2 : 0;
      default: return 0;
    }
  }

  function showItem(w, n) {
    n = (n + w.kids.length) % w.kids.length;
    w.turned = Date.now();
    if (w.cur === n) return;
    w.cur = n;
    for (var i = 0; i < w.kids.length; i++) {
      w.kids[i].box.style.display = i === n ? '' : 'none';
      w.dots[i].className = i === n ? 'on' : '';
    }
    var kid = w.kids[n];
    D.draw(kid);
    D.fitAll(kid.box);
  }

  function turnStack(w, o) {
    var now = Date.now(), n = w.kids.length;
    if (n < 2 || o.mode === 'hand' || now < (w.handUntil || 0)) return;
    if (o.mode === 'smart') {
      var best = -1, most = 0;
      for (var i = 0; i < n; i++) { var h = hot(w.kids[i]); if (h > most) { most = h; best = i; } }
      // two that are equally busy (the song and its lyrics) take turns; the busier one wins at once
      if (best >= 0) {
        if (hot(w.kids[w.cur]) < most) { showItem(w, best); return; }
        if (now - w.turned < o.every * 1000) return;
        for (var k = 1; k <= n; k++) if (hot(w.kids[(w.cur + k) % n]) === most) { showItem(w, w.cur + k); return; }
        return;
      }
    }
    if (now - w.turned >= o.every * 1000) showItem(w, w.cur + 1);
  }

  D.register('Günlük', 'stack', {
    icon: '🗂️', name: 'Yığın', usual: { mode: 'smart', every: 15 }, tick: 1000,
    create: function (w, b) {
      var items = b.items || [];
      w.kids = [];
      w.dots = [];
      w.cur = -1;
      if (!items.length) { K.note(w, 'Yığın boş'); return; }
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        var box = div('st-p', w);
        if (it.color) box.style.backgroundColor = it.color;
        if (it.textColor) box.style.color = it.textColor;
        var kid = D.create(it, w.subKey ? w.subKey(i) : it.tk);
        kid.subNo = i; // (many tiles keep an element of theirs in .sub)
        kid.box = box;
        if (!it.label) D.named(kid, b);
        box.appendChild(kid);
        box.style.display = 'none';
        w.kids.push(kid);
      }
      w.row = local(w, 'st-dots', 'next');
      for (var k = 0; k < items.length; k++) w.dots.push(el('i', '', w.row));
      if (items.length < 2) w.row.style.display = 'none';
      showItem(w, 0);
    },
    draw: function () {},
    beat: function (w) { if (w.kids.length) turnStack(w, D.optOf(w.deckButton)); },
    local: function (w) { this.step(w, 1); },
    hold: function (w, n) { w.handUntil = Infinity; showItem(w, n); }, // the app: the one being edited stays
    step: function (w, by) {
      if (w.kids.length < 2) return;
      w.handUntil = Date.now() + 45000; // chosen by hand: it stays a while
      showItem(w, w.cur + by);
    }
  });

  // ---------- sound ----------

  D.register('Ses', 'balance', {
    icon: '⚖️', name: 'Sağ-sol dengesi', ctl: true,
    size: K.sizes([9, 8], [17, 8.2], [9, 11.6], [15, 9.6]),
    create: function (w, b) {
      w.val = div('ba-val', w);
      w.sld = U.slider(w, 'balance', 'h ba');
      div('ba-mid', w.sld);
      w.row = div('ba-row', w);
      el('span', '', w.row, 'Sol');
      U.ctl(el('b', '', w.row, 'Ortala'), 'mid', 'mid');
      el('span', '', w.row, 'Sağ');
    },
    draw: function (w, b, d) {
      var bad = K.note(w, !d ? '…' : d.error || '');
      w.sld.style.display = w.row.style.display = w.val.style.display = bad ? 'none' : '';
      if (bad) return;
      if (d.recv !== w.recv) { w.recv = d.recv; U.feed(w.sld, Math.round((d.v + 100) / 2)); }
      var v = (w.sld.value === undefined ? 50 : w.sld.value) * 2 - 100;
      if (Math.abs(v) < 3) v = 0;
      setText(w.val, v ? (v < 0 ? 'Sol' : 'Sağ') + ' %' + Math.abs(v) : 'Ortada');
    }
  });

  D.register('Ses', 'routes', {
    icon: '🔀', name: 'Program çıkışları', ctl: true,
    size: K.sizes([10, 8.6], [19, 8.6], [11, 17], [17, 15]),
    create: function (w) { w.box = K.scroller(w, 'ls'); },
    draw: function (w, b, d) {
      if (K.note(w, !d ? '…' : d.error || (d.apps.length ? '' : 'Ses çıkaran program yok'))) { w.box.innerHTML = ''; w.lastJson = ''; return; }
      var i, a = null;
      for (i = 0; i < d.apps.length; i++) if (d.apps[i].app === w.pick) a = d.apps[i];
      if (!K.fresh(w, [d.apps, d.devs, a && a.app])) return;
      w.box.innerHTML = '';
      if (a) {
        local(w.box, 'li dim', '', '‹ ' + a.title + ' nereden çalsın?');
        var devs = [{ id: '', name: 'Varsayılan çıkış' }].concat(d.devs);
        for (i = 0; i < devs.length; i++) {
          var r = U.ctl(el('div', 'li' + (a.id === devs[i].id ? ' on' : ''), w.box), 'route', a.app);
          r.setAttribute('data-v', devs[i].id);
          el('span', '', r, devs[i].name);
        }
        return;
      }
      for (i = 0; i < d.apps.length; i++) {
        var now = 'Varsayılan';
        for (var k = 0; k < d.devs.length; k++) if (d.devs[k].id === d.apps[i].id) now = d.devs[k].name.replace(/^.*?\((.+)\)$/, '$1');
        var row = local(w.box, 'li two', d.apps[i].app);
        el('span', '', row, d.apps[i].title);
        el('small', '', row, now);
      }
    },
    local: function (w, k) {
      w.pick = k;
      clearTimeout(w.pickTimer);
      if (k) w.pickTimer = setTimeout(function () { w.pick = ''; D.draw(w); }, 20000);
      w.box.scrollTop = 0;
      D.draw(w);
    },
    sent: function (w) { w.pick = ''; } // a device was chosen: back to the list
  });

  // ---------- moving bars: the panel gets 24 numbers sixteen times a second while a tile like this is on show ----------

  var BARS = 24;
  var SAMPLE = '304c6e8aa2b6c0b49c8a94a89e7c645a6e7c684e3a2c1e12'; // for the app's preview
  var lastSpec = '';

  function drawSpec(w, s) {
    var o = D.optOf(w.deckButton), c = w.cv, g = c.getContext('2d');
    var W = w.offsetWidth, H = w.offsetHeight;
    if (!W || !H) return;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    g.clearRect(0, 0, W, H);
    var v = [], i;
    for (i = 0; i < BARS; i++) v.push((parseInt(s.substr(i * 2, 2), 16) || 0) / 255);
    var col = o.color || '#3dd68c', step = W / BARS, h, top = w.top;
    g.fillStyle = col;
    if (o.look === 'wave') {
      g.globalAlpha = 0.35;
      g.beginPath();
      g.moveTo(0, H);
      for (i = 0; i < BARS; i++) {
        var x = i * W / (BARS - 1), y = H - Math.max(0.01, v[i]) * H * 0.95;
        if (!i) { g.lineTo(0, y); continue; }
        var px = (i - 1) * W / (BARS - 1), py = H - Math.max(0.01, v[i - 1]) * H * 0.95;
        g.bezierCurveTo((px + x) / 2, py, (px + x) / 2, y, x, y);
      }
      g.lineTo(W, H);
      g.closePath();
      g.fill();
      g.globalAlpha = 1;
      return;
    }
    for (i = 0; i < BARS; i++) {
      if (o.look === 'mirror') {
        h = Math.max(2, v[i] * H * 0.9);
        g.fillRect(i * step + step * 0.15, (H - h) / 2, step * 0.7, h);
        continue;
      }
      h = Math.max(2, v[i] * H * 0.95);
      g.fillRect(i * step + step * 0.12, H - h, step * 0.76, h);
      top[i] = Math.max(h, (top[i] || 0) - H * 0.014); // the little caps fall slowly
      g.globalAlpha = 0.6;
      g.fillRect(i * step + step * 0.12, H - top[i] - 3, step * 0.76, 2);
      g.globalAlpha = 1;
    }
  }

  D.register('Müzik', 'spectrum', {
    icon: '📊', name: 'Ses çubukları (spektrum)', usual: { look: 'bars', color: '' },
    create: function (w) { w.top = []; w.cv = el('canvas', 'sp', w); },
    draw: function (w, b, d) {
      w.cv.style.display = K.note(w, d && d.error ? d.error : '') ? 'none' : '';
      if (!window.DeckPanel) drawSpec(w, SAMPLE);
    },
    after: function (w) { drawSpec(w, window.DeckPanel ? lastSpec : SAMPLE); }
  });

  D.spec = function (root, s) {
    lastSpec = s;
    var list = root.querySelectorAll('.wdg-spectrum');
    for (var i = 0; i < list.length; i++) if (list[i].cv) drawSpec(list[i], s);
  };

  // "somebody is looking": the PC listens to its own sound only as long as this comes in
  function askSpec() {
    if (!window.DeckPanel || !seen()) return;
    var list = document.querySelectorAll('.wdg-spectrum');
    for (var i = 0; i < list.length; i++) if (shown(list[i])) { window.DeckPanel.ask(list[i], 'watch'); return; }
  }
  setInterval(askSpec, 4000);

  // ---------- the PC's sound on this device ----------

  var ear = null; // { ctx, gain, reader, next, state: 'wait' | 'on' }
  var earVol = 80;
  var earError = '';

  function earDraw() {
    var list = document.querySelectorAll('.wdg-listen');
    for (var i = 0; i < list.length; i++) if (list[i].deckButton) D.draw(list[i]);
  }

  function earStop(why) {
    var e = ear;
    ear = null;
    earError = why || '';
    if (e) {
      if (e.reader) e.reader.cancel()['catch'](function () {});
      if (e.ctx.close) e.ctx.close();
    }
    earDraw();
  }

  /** Must run inside the tap itself: only then does iOS let a page make sound. */
  function earStart() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || !window.fetch || !window.ReadableStream) { earStop('Bu tarayıcı desteklemiyor'); return; }
    var ctx = new AC();
    var e = ear = { ctx: ctx, gain: ctx.createGain(), reader: null, next: 0, state: 'wait' };
    earError = '';
    e.gain.connect(ctx.destination);
    e.gain.gain.value = earVol / 100;
    var first = ctx.createBufferSource();
    first.buffer = ctx.createBuffer(1, 1, 22050);
    first.connect(ctx.destination);
    first.start(0);
    if (ctx.resume) ctx.resume();
    earDraw();
    var left = null;     // bytes of a piece that was cut in the middle
    var pos = 0, l0 = 0, r0 = 0; // where the resampling is between two samples
    var step = 48000 / ctx.sampleRate;
    var outL = [], outR = [];

    function schedule() {
      var n = outL.length;
      var buf = ctx.createBuffer(2, n, ctx.sampleRate);
      buf.getChannelData(0).set(outL);
      buf.getChannelData(1).set(outR);
      outL = [];
      outR = [];
      var now = ctx.currentTime;
      if (e.next < now + 0.02) e.next = now + 0.18;   // the first piece, or the Wi-Fi was late: a little reserve again
      else if (e.next > now + 0.7) return;            // too far behind the PC: leave this piece out
      var src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(e.gain);
      src.start(e.next);
      e.next += n / ctx.sampleRate;
    }

    function take(bytes) {
      if (left) { var j = new Uint8Array(left.length + bytes.length); j.set(left); j.set(bytes, left.length); bytes = j; left = null; }
      var whole = bytes.length - bytes.length % 4;
      if (whole < bytes.length) left = bytes.slice(whole);
      var v = new DataView(bytes.buffer, bytes.byteOffset, whole);
      for (var i = 0; i < whole; i += 4) {
        var l = v.getInt16(i, true) / 32768, r = v.getInt16(i + 2, true) / 32768;
        while (pos < 1) { outL.push(l0 + (l - l0) * pos); outR.push(r0 + (r - r0) * pos); pos += step; }
        pos -= 1;
        l0 = l; r0 = r;
      }
      if (outL.length >= ctx.sampleRate * 0.08) schedule();
    }

    fetch(U.route('listen')).then(function (res) {
      if (ear !== e) { if (res.body) res.body.cancel(); return undefined; }
      if (!res.ok || !res.body) return res.json().then(function (j) { throw new Error(j.error || ''); });
      e.reader = res.body.getReader();
      e.state = 'on';
      earDraw();
      var pump = function () {
        return e.reader.read().then(function (r) {
          if (ear !== e) return undefined;
          if (r.done) throw new Error('Bağlantı kesildi');
          take(r.value);
          return pump();
        });
      };
      return pump();
    })['catch'](function (err) { if (ear === e) earStop(/[ığüşöçİ ]/.test(err.message) ? err.message : 'Bilgisayara ulaşılamadı'); });
  }

  D.register('Ses', 'listen', {
    icon: '🎧', name: 'Bilgisayarı buradan dinle', ctl: true,
    size: K.sizes([9, 6.4], [17, 6.8], [9, 11.6], [15, 9.6]),
    create: function (w, b) {
      w.go = local(w, 'big-b', 'go');
      w.sld = U.slider(w, 'here', 'h');
      w.sld.setAttribute('data-op', 'here');
      w.sld.pct = el('b', '', div('sld-txt', w.sld));
      w.sub = div('wdg-sub', w);
    },
    draw: function (w, b, d) {
      var bad = K.note(w, d && d.error ? d.error : '');
      w.go.style.display = w.sld.style.display = w.sub.style.display = bad ? 'none' : '';
      K.cls(w.sub, 'wdg-sub' + (earError ? ' err' : ''));
      K.cls(w.go, 'big-b' + (ear ? ' on' : ''));
      setText(w.go, !ear ? '▶ Dinle' : ear.state === 'wait' ? 'Bağlanıyor…' : '■ Durdur');
      setText(w.sub, earError || (ear ? 'Bu cihazdan çalıyor' : 'Ses bu cihazdan gelir'));
      if (!w.sld.dragging) D.showSlider(w.sld, earVol);
    },
    local: function (w, k, how, v) {
      if (k === 'here') { earVol = v; if (ear) ear.gain.gain.value = v / 100; return; }
      if (!window.DeckPanel) return;
      if (ear) earStop(); else earStart();
    }
  });

  // ---------- moving pictures: the PC's screen and IP cameras ----------

  var me = Math.random().toString(36).slice(2, 10); // so the PC knows which picture this page got last
  var big = null; // { box, img, w, home }: one of them over the whole screen; home: its button that brings the window back
  var opened = ''; // the tile that opened itself: once per visit to its page, so closing it by hand keeps it closed

  function picStop(w) {
    if (w.xhr) { w.xhr.onload = w.xhr.onerror = w.xhr.ontimeout = null; w.xhr.abort(); w.xhr = null; }
    w.live = false;
    w.held = null;
  }

  /** Asks for the next picture. The one after it is asked for while this one is still being drawn, so an old tablet never waits for both. */
  function picNext(w) {
    if (!shown(w) || !seen()) { picStop(w); return; }
    if (w.xhr) return;
    w.live = true;
    var at = big && big.w === w ? big.img : w.img;
    var wide = Math.round((at.offsetWidth || w.offsetWidth || 0) * Math.min(2, window.devicePixelRatio || 1));
    var x = w.xhr = new XMLHttpRequest();
    var born = Date.now();
    x.open('GET', U.route('frame') + 'k=' + encodeURIComponent(w.tk) + '&c=' + me + '&s=' + (w.scr || 0) + '&v=' + window.innerWidth + 'x' + window.innerHeight + '&p=' + wide + '&t=' + Math.round(Math.max(w.tNet || 0, w.tDraw || 0)));
    x.responseType = 'blob';
    x.timeout = 15000;
    var again = function (ms) { w.xhr = null; w.rest = Date.now() + ms + 1000; setTimeout(function () { if (w.live) picNext(w); }, ms); };
    x.onerror = x.ontimeout = function () { K.note(w, w.has ? '' : 'Görüntü gelmiyor'); again(3000); };
    x.onload = function () {
      if (x.status !== 200) {
        w.has = false;
        w.img.style.display = 'none';
        var rd = new FileReader();
        rd.onload = function () { var t = 'Görüntü alınamadı'; try { t = JSON.parse(rd.result).error || t; } catch (e) { /* keep it */ } K.note(w, t); };
        rd.readAsText(x.response);
        again(4000);
        return;
      }
      w.xhr = null;
      w.tNet = mean(w.tNet, Date.now() - born - (Number(x.getResponseHeader('X-Waited')) || 0));
      if (w.drawing && Date.now() - w.drawing < 3000) { w.held = x.response; return; }
      picShow(w, x.response);
      if (window.DeckPanel) picNext(w);
    };
    x.send();
  }
  /** After the tablet has really put it on the screen: one that is busy gets the next picture later. (A page in the background never paints.) */
  function painted(fn) {
    var t = setTimeout(go, 120);
    function go() { clearTimeout(t); if (fn) fn(); fn = null; }
    window.requestAnimationFrame(go);
  }
  function mean(old, now) { return old ? old * 0.85 + now * 0.15 : now; }

  /** Draws a picture: only where it is looked at, in the tile or over the whole screen. */
  function picShow(w, blob) {
    var img = big && big.w === w ? big.img : w.img;
    var url = URL.createObjectURL(blob), old = w.url;
    var born = w.drawing = Date.now();
    w.url = url;
    var done = function (ok) {
      if (w.url !== url) return;
      w.drawing = 0;
      if (old) URL.revokeObjectURL(old);
      old = '';
      if (!window.DeckPanel) { setTimeout(function () { if (w.live) picNext(w); }, w.deckButton.widget === 'screen' ? 10000 : 3000); return; } // the app's preview
      if (ok) w.tDraw = mean(w.tDraw, Date.now() - born);
      var next = w.held;
      w.held = null;
      if (next && w.live) picShow(w, next);
      if (w.live) picNext(w);
    };
    img.onload = function () { painted(function () { done(true); }); };
    img.onerror = function () { done(false); };
    w.has = true;
    w.img.style.display = '';
    img.src = url;
    if (w.auto && !big && !opened && window.DeckPanel && w.subNo === undefined) { opened = w.tk; openBig(w); }
    K.note(w, '');
  }

  setInterval(function () {
    var list = document.querySelectorAll('.wdg-screen, .wdg-camera');
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      var stuck = window.DeckPanel && !p.xhr && Date.now() > Math.max(p.rest || 0, (p.drawing || 0) + 3000); // a picture that never came to its end
      if (p.img && (!p.live || stuck) && seen() && shown(p) && p.tk) picNext(p);
    }
    var here = '', heir = null;
    for (i = 0; i < list.length; i++) {
      if (list[i].tk === opened) here = opened;
      if (big && list[i].tk === big.w.tk) heir = list[i];
    }
    opened = here;
    // the page was drawn again (the tablet was turned, a button changed): the same tile goes on in the big picture
    if (big && !document.body.contains(big.w)) { if (heir) big.w = heir; else closeBig(); }
    if (big && big.w.touch && window.DeckPanel) window.DeckPanel.awake(); // looked at without being touched, like a monitor
  }, 700);

  function closeBig() {
    if (!big) return;
    document.body.removeChild(big.box);
    if (big.w.url) { big.w.drawing = 0; big.w.img.src = big.w.url; } // the tile stood still meanwhile
    big = null;
  }
  D.closeBig = function () { opened = ''; closeBig(); }; // the clock comes over it

  function openBig(w) {
    closeBig();
    if (!w.has) return;
    var box = div('view');
    var img = el('img', '', box);
    img.alt = '';
    img.src = w.url;
    box.setAttribute('data-free', '1');
    big = { box: box, img: img, w: w };
    document.body.appendChild(box);
    if (w.touch && window.DeckPanel) { fingers(box, img); side(box, w); return; }
    var x = el('span', 'view-x', box, '✕');
    x.setAttribute('aria-label', 'Kapat');
    // a "click" a moment after the tap that opened it does not count
    var born = Date.now();
    box.addEventListener('click', function () { if (Date.now() - born > 400) closeBig(); });
  }

  /** The buttons at the right edge while touches go to the PC: they fold away after a moment. */
  function side(box, w) {
    var s = div('view-side open', box);
    var timer;
    function fold(on) {
      clearTimeout(timer);
      s.className = 'view-side' + (on ? ' open' : '');
      if (on) timer = setTimeout(function () { fold(false); }, 5000);
    }
    function item(icon, name, fn) {
      var b = div('view-b', s);
      el('i', '', b, icon);
      b.name = el('span', '', b, name);
      b.addEventListener('click', function () { fold(false); fn(); });
      return b;
    }
    item('✕', 'Kapat', closeBig);
    item('⌨️', 'Yaz', function () {
      window.DeckPanel.write({ title: w.app ? 'Programa yaz' : 'Bilgisayara yaz', stay: true, placeholder: 'Önce yazılacak yere dokun, sonra buraya yaz', ok: 'Gönder', alt: 'Gönder + ↵' }, function (v, enter) {
        return big ? window.DeckPanel.send(big.w, 'type', enter ? 'enter' : '', v) : { ok: true };
      });
    });
    if (w.app) {
      big.home = item('🖥️', '', function () { window.DeckPanel.send(big.w, 'away', '', big.w.away ? [0] : [1, window.innerWidth, window.innerHeight]); });
      homeText(w);
    }
    var grip = div('view-grip', s);
    grip.addEventListener('click', function () { fold(s.className === 'view-side'); });
    fold(true);
  }

  function homeText(w) {
    if (!big || !big.home || big.w !== w) return;
    setText(big.home.firstChild, w.away ? '🖥️' : '📲');
    setText(big.home.name, w.away ? 'Bilgisayara geri ver' : 'Sadece tablette göster');
  }

  /** Touches on the big picture: a tap clicks, a long one is the right button, a drag scrolls. */
  function fingers(box, img) {
    var g = null, list = [], busy = false;
    function pic() { // where the picture really is inside the box
      var r = box.getBoundingClientRect(), iw = img.naturalWidth || 16, ih = img.naturalHeight || 9;
      var k = Math.min(r.width / iw, r.height / ih);
      return { x: r.left + (r.width - iw * k) / 2, y: r.top + (r.height - ih * k) / 2, w: iw * k, h: ih * k };
    }
    function pump() {
      if (busy || !list.length || !big) return;
      busy = true;
      var it = list.shift();
      var done = function () { busy = false; pump(); };
      window.DeckPanel.send(big.w, it.op, '', it.v).then(done, done);
    }
    function add(op, p, roll) {
      var last = list[list.length - 1];
      if (op === 'wheel' && last && last.op === op) last.v[2] += roll;
      else list.push({ op: op, v: [p[0], p[1], roll || 0, (big && big.w.scr) || 0] });
      pump();
    }
    function dot(x, y, c) {
      var d = div('view-dot ' + (c || ''), box);
      d.style.left = x + 'px';
      d.style.top = y + 'px';
      setTimeout(function () { if (d.parentNode) box.removeChild(d); }, 450);
    }
    function drop() { if (g) clearTimeout(g.hold); g = null; }
    function begin(x, y) {
      drop();
      var r = pic(), p = [(x - r.x) / r.w, (y - r.y) / r.h];
      if (p[0] < 0 || p[1] < 0 || p[0] > 1 || p[1] > 1) return;
      g = { p: p, x: x, y: y, h: r.h, moved: false };
      g.hold = setTimeout(function () { if (!g || g.moved) return; add('rtap', g.p); dot(g.x, g.y, 'r'); window.DeckPanel.buzz(); g = null; }, 600);
    }
    function move(x, y) {
      if (!g || (!g.moved && Math.abs(x - g.x) < 10 && Math.abs(y - g.y) < 10)) return;
      if (!g.moved) { g.moved = true; clearTimeout(g.hold); }
      if (y !== g.y) add('wheel', g.p, (y - g.y) / g.h);
      g.x = x; g.y = y;
    }
    function end() { if (g && !g.moved) { add('tap', g.p); dot(g.x, g.y); } drop(); }
    function own(e) { var n = e.target; while (n && n !== box) { if (/view-side/.test(n.className)) return true; n = n.parentNode; } return false; }

    box.addEventListener('touchstart', function (e) {
      if (own(e)) return;
      e.preventDefault(); // no "mouse" events afterwards
      if (e.touches.length > 1) { drop(); return; }
      begin(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: false });
    box.addEventListener('touchmove', function (e) { if (e.touches.length === 1) move(e.touches[0].clientX, e.touches[0].clientY); });
    box.addEventListener('touchend', function (e) { if (g) { e.preventDefault(); end(); } });
    box.addEventListener('touchcancel', drop);
    // a panel opened on another PC
    box.addEventListener('mousedown', function (e) { if (e.button === 0 && !own(e)) begin(e.clientX, e.clientY); });
    box.addEventListener('mousemove', function (e) { if (g) { if (e.buttons) move(e.clientX, e.clientY); else drop(); } });
    box.addEventListener('mouseup', end);
    box.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    box.addEventListener('wheel', function (e) { e.preventDefault(); var r = pic(); add('wheel', [(e.clientX - r.x) / r.w, (e.clientY - r.y) / r.h], -(e.deltaMode ? e.deltaY * 33 : e.deltaY) / r.h); }, { passive: false });
  }

  var PIC_SIZE = K.sizes([9, 8], [15, 8], [9, 14], [15, 13]);
  function picTile(more) {
    var def = {
      ctl: true,
      size: function (bw, bh, w) { return Math.min(15, PIC_SIZE(bw, bh, w)); },
      create: function (w, b) {
        w.img = el('img', 'pc-img', w);
        w.img.alt = '';
        w.img.style.display = 'none';
        local(w, 'pc-hit', 'big');
        w.nx = local(w, 'pc-nx', 'next', '');
        w.nx.style.display = 'none';
      },
      local: function (w, k, panel) {
        if (k === 'big') { if (w.has || !w.app || !panel) openBig(w); else panel.send('wake', '', ''); return; }
        w.scr = ((w.scr || 0) + 1) % (w.screens || 1);
        w.has = false;
        D.draw(w);
      }
    };
    for (var k in more) def[k] = more[k];
    return def;
  }

  D.register('Bilgisayarı kullan', 'screen', picTile({
    icon: '🖥️', name: 'Bilgisayar ekranı', usual: { screen: 0, q: 'm' },
    draw: function (w, b, d, o) {
      w.auto = o.open === true;
      w.img.className = 'pc-img' + (o.fit === 'cover' ? ' crop' : '');
      w.app = o.app || '';
      w.touch = !!o.touch;
      w.away = !!(d && d.away);
      homeText(w);
      w.screens = d && d.n && !o.screen ? d.n : 1;
      w.nx.style.display = w.screens > 1 ? '' : 'none';
      setText(w.nx, ((w.scr || 0) + 1) + ' / ' + w.screens + ' ›');
      if (d && d.error) K.note(w, d.error);
      else if (!w.has) K.note(w, 'Bekleniyor…');
    }
  }));

  D.register('Bağlantılar', 'camera', picTile({
    icon: '📹', name: 'IP kamera', usual: { fit: 'cover' },
    draw: function (w, b, d, o) {
      w.img.className = 'pc-img' + (o.fit === 'cover' ? ' crop' : '');
      if (!w.has && !w.noteEl) K.note(w, 'Bekleniyor…');
    }
  }));

  // ---------- batteries ----------

  var KIND = { pc: '💻', pad: '🎮', headset: '🎧', mouse: '🖱️', keyboard: '⌨️', bt: '🔵' };
  function kindIcon(x) {
    var n = String(x.name).toLowerCase();
    if (KIND[x.kind] && x.kind !== 'bt') return KIND[x.kind];
    if (/headset|headphone|kulakl|buds|airpods/.test(n)) return '🎧';
    if (/mouse|fare/.test(n)) return '🖱️';
    if (/keyboard|klavye/.test(n)) return '⌨️';
    if (/xbox|controller|dualsense|dualshock|gamepad/.test(n)) return '🎮';
    return '🔋';
  }

  D.register('Bilgisayar', 'battery', {
    icon: '🔋', name: 'Cihaz pilleri', usual: { low: 15 },
    size: K.sizes([10, 8.4], [19, 8.4], [11, 17], [17, 15]),
    create: function (w) { w.box = div('ls', w); },
    draw: function (w, b, d, o) {
      if (K.note(w, !d ? '…' : d.error || (d.list.length ? '' : 'Pilini bildiren cihaz yok'))) { w.box.innerHTML = ''; w.lastJson = ''; return; }
      if (!K.fresh(w, d.list)) return;
      w.box.innerHTML = '';
      for (var i = 0; i < d.list.length; i++) {
        var x = d.list[i], r = div('bt', w.box);
        el('i', '', r, kindIcon(x));
        var t = div('bt-t', r);
        el('span', '', t, x.name);
        var bar = div('bt-bar', t), f = el('i', '', bar);
        f.style.width = Math.max(3, x.v) + '%';
        f.style.backgroundColor = x.v <= Math.max(10, o.low) ? '#ff5c61' : x.v <= 35 ? '#f5c518' : '#3dd68c';
        el('b', '', r, (x.on ? '⚡' : '') + (x.about ? '~' : '') + '%' + x.v);
      }
    }
  });

  // ---------- time at the PC ----------

  function dur(s) {
    var m = Math.round(s / 60), h = Math.floor(m / 60);
    return h ? h + ' sa' + (m % 60 ? ' ' + m % 60 + ' dk' : '') : m + ' dk';
  }

  D.register('Bilgisayar', 'usage', {
    icon: '⏳', name: 'Bilgisayar süresi', ctl: true, usual: { show: 'today' },
    size: K.sizes([9.6, 6.6], [19, 7.2], [10.6, 16.6], [17, 15.6]),
    create: function (w, b) {
      local(w, 'pc-hit', 'flip');
      w.sum = div('us-sum', w);
      w.what = div('wdg-sub us-what', w);
      w.week = div('us-week', w);
      w.box = div('us-list', w);
    },
    draw: function (w, b, d, o) {
      var bad = K.note(w, !d ? '…' : d.error || '');
      w.sum.style.display = w.what.style.display = w.week.style.display = w.box.style.display = bad ? 'none' : '';
      if (bad) return;
      var week = (w.flip || o.show) === 'week', i, all = 0, max = 60;
      for (i = 0; i < d.days.length; i++) { all += d.days[i].s; max = Math.max(max, d.days[i].s); }
      if (!K.fresh(w, [d.days, d.today, d.week, week])) return;
      setText(w.sum, dur(week ? all : d.days[d.days.length - 1].s));
      setText(w.what, week ? 'son 7 gün' : 'bugün');
      w.week.innerHTML = '';
      for (i = 0; i < d.days.length; i++) {
        var c = div('us-d' + (i === d.days.length - 1 ? ' on' : ''), w.week);
        div('us-bar', c).style.height = Math.round(100 * d.days[i].s / max) + '%';
        el('small', '', c, ['Pz', 'Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct'][d.days[i].d]);
      }
      w.box.innerHTML = '';
      var list = week ? d.week : d.today;
      for (i = 0; i < list.length; i++) {
        var r = div('us-r', w.box);
        el('span', '', r, list[i].n);
        el('b', '', r, dur(list[i].s));
      }
    },
    local: function (w) {
      var o = D.optOf(w.deckButton);
      w.flip = (w.flip || o.show) === 'week' ? 'today' : 'week';
      D.draw(w);
    }
  });

  // ---------- Spotify ----------

  function pic(parent, c, src) {
    var i = el('i', c, parent);
    if (src) i.style.backgroundImage = 'url("' + String(src).replace(/["\\\n]/g, '') + '")';
    return i;
  }

  D.register('Müzik', 'spotify', {
    icon: '🟢', name: 'Spotify sırası ve listeleri', ctl: true, live: ['media'], usual: { show: 'queue' },
    size: K.sizes([10, 8.6], [19, 8.6], [11, 17], [17, 16]),
    create: function (w) { w.box = K.scroller(w, 'ls'); },
    draw: function (w, b, d, o) {
      var lists = o.show === 'lists';
      var none = !d ? '…' : d.setup ? 'Spotify bağlı değil (Ayarlar → Spotify)' : d.error || (lists ? (d.lists.length ? '' : 'Çalma listen yok') : d.list.length ? '' : 'Sırada şarkı yok');
      if (K.note(w, none)) { w.box.innerHTML = ''; w.lastJson = ''; return; }
      if (!K.fresh(w, lists ? d.lists : d.list)) return;
      w.box.innerHTML = '';
      var list = lists ? d.lists : d.list;
      for (var i = 0; i < list.length; i++) {
        var x = list[i];
        var r = U.ctl(el('div', 'sg', w.box), lists ? 'play' : 'skip', lists ? x.uri : x.id);
        r.setAttribute('data-v', String(i + 1));
        pic(r, 'sg-p', x.img);
        var t = div('sg-t', r);
        el('b', '', t, x.name);
        el('span', '', t, lists ? (x.n ? x.n + ' şarkı' : '') : x.by);
      }
    }
  });

  // ---------- Steam friends ----------

  D.register('Oyun ve yayın', 'friends', {
    icon: '👥', name: 'Steam arkadaşları', ctl: true,
    size: K.sizes([10, 8.6], [19, 8.6], [11, 17], [17, 16]),
    create: function (w) { w.box = K.scroller(w, 'ls'); },
    draw: function (w, b, d) {
      if (K.note(w, !d ? '…' : d.setup ? 'Steam anahtarı girilmemiş (Ayarlar → Steam arkadaşları)' : d.error || (d.list.length ? '' : 'Çevrimiçi arkadaş yok'))) { w.box.innerHTML = ''; w.lastJson = ''; return; }
      if (!K.fresh(w, d.list)) return;
      w.box.innerHTML = '';
      for (var i = 0; i < d.list.length; i++) {
        var f = d.list[i];
        var r = U.ctl(el('div', 'sg fr' + (f.game ? ' play' : f.s === 1 ? ' on' : ''), w.box), 'chat', f.id);
        pic(r, 'sg-p', f.img);
        var t = div('sg-t', r);
        el('b', '', t, f.name);
        el('span', '', t, f.game || f.state);
      }
    }
  });

  // ---------- Home Assistant ----------

  var HA = { light: '💡', 'switch': '🔌', fan: '🌀', cover: '🪟', climate: '🌡️', lock: '🔒', sensor: '📈', binary_sensor: '👁️', scene: '🎬', script: '📜', media_player: '📺', button: '🔘', input_button: '🔘', automation: '⚙️', person: '👤', vacuum: '🧹', weather: '⛅' };

  D.register('Bağlantılar', 'ha', {
    icon: '🏠', name: 'Home Assistant', ctl: true, usual: { list: [] },
    size: K.sizes([10, 8.6], [21, 8.6], [11, 17], [21, 17]),
    create: function (w) { w.rows = K.scroller(w, 'ha'); w.rowMap = {}; },
    draw: function (w, b, d, o) {
      var names = {}, list = [], i;
      for (i = 0; i < o.list.length; i++) names[o.list[i].id] = o.list[i].name;
      if (!window.DeckPanel && !(d && d.list)) for (i = 0; i < o.list.length; i++) list.push({ id: o.list[i].id, name: o.list[i].name, kind: o.list[i].id.split('.')[0], text: '…' });
      else if (d && d.list) list = d.list;
      var bad = K.note(w, list.length ? '' : !d ? '…' : d.setup ? 'Home Assistant ayarlanmamış (Ayarlar → Home Assistant)' : d.error || 'Cihaz seçilmemiş');
      if (bad) list = [];
      for (i = 0; i < list.length; i++) list[i].k = list[i].id;
      U.syncRows(w, list, function (x) {
        var r = div('hc');
        if (x.v !== undefined) r.sld = U.slider(r, x.id, 'h');
        r.hit = U.ctl(div('hc-in', r), 'tap', x.id);
        r.ic = el('i', '', r.hit, HA[x.kind] || '🔹');
        var t = div('hc-t', r.hit);
        r.nm = el('b', '', t);
        r.st = el('span', '', t);
        return r;
      }, function (r, x) {
        K.cls(r, 'hc' + (x.on ? ' on' : '') + (x.gone ? ' off' : '') + (x.tap ? '' : ' flat') + (r.sld ? ' dim' : ''));
        if (x.tap) r.hit.setAttribute('data-ctl', 'tap'); else r.hit.removeAttribute('data-ctl');
        setText(r.nm, names[x.id] || x.name);
        setText(r.st, x.text + (x.on && x.v ? ' · %' + x.v : ''));
        if (r.sld && d && d.recv !== r.recv) { r.recv = d.recv; U.feed(r.sld, x.v || 0); }
      });
    }
  });
})();
