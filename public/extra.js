/* Add-on tiles and the internet radio. Plain ES5 for Safari 12, like tiles.js.
 *
 * An add-on (lib/addons.js) is somebody else's page, so it runs in a frame with an address of its own: it cannot see the
 * panel, its PIN or the buttons, and gets nothing from the internet. All it can do is send messages, answered here. */
(function () {
  'use strict';

  var D = window.DeckWidgets;
  var U = D.ui;
  var K = D.kit;
  var div = U.div, el = K.el, tap = K.tap, setText = U.setText;
  var frames = []; // the add-on tiles that are on show

  /** What the add-on asked to see (and nothing else). */
  function dataFor(d) {
    var out = {}, reads = d.reads || [], m = U.live.media;
    if (reads.indexOf('media') >= 0) out.media = m && !m.none ? { title: m.title || '', artist: m.artist || '', playing: !!m.playing } : null;
    if (reads.indexOf('stats') >= 0) out.stats = U.stats() || null;
    if (reads.indexOf('push') >= 0) out.push = d.push || {};
    return out;
  }

  function post(w, m) {
    m.deck = 1;
    if (w.frame && w.frame.contentWindow) w.frame.contentWindow.postMessage(m, '*');
  }

  function close(w) {
    if (w.frame) w.removeChild(w.frame);
    w.frame = null;
    w.rev = '';
    var i = frames.indexOf(w);
    if (i >= 0) frames.splice(i, 1);
  }

  function open(w, b, d, o) {
    close(w);
    w.rev = d.rev;
    var x = new XMLHttpRequest();
    x.open('GET', U.addonUrl(w.tk));
    x.onload = function () {
      if (w.rev !== d.rev || w.frame) return;
      if (x.status !== 200) { w.rev = ''; K.note(w, 'Eklenti açılamadı'); return; }
      var c = window.getComputedStyle(w).color || '#fff';
      var rgb = /(\d+)\D+(\d+)\D+(\d+)/.exec(c) || [0, 255, 255, 255];
      w.lastData = JSON.stringify(dataFor(d));
      w.lastSaved = JSON.stringify(d.saved === undefined ? null : d.saved);
      var init = { settings: settingsOf(d, o), saved: d.saved, data: JSON.parse(w.lastData), color: c, light: +rgb[1] + +rgb[2] + +rgb[3] < 380 };
      var json = JSON.stringify(init).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, ' ');
      var f = document.createElement('iframe');
      f.setAttribute('sandbox', 'allow-scripts');
      f.setAttribute('scrolling', 'no');
      f.className = 'ad-frame';
      f.srcdoc = x.responseText.replace('/*DECK*/null', function () { return json; });
      w.hello = false;
      w.loads = 0;
      f.onload = function () {
        // a second page in the frame: the add-on tried to leave for another site
        if (w.frame === f && w.hello && ++w.loads > 1) { close(w); w.rev = d.rev; w.gone = true; K.note(w, 'Eklenti başka bir siteye gitmeye çalıştı, durduruldu'); }
      };
      w.frame = f;
      frames.push(w);
      w.appendChild(f);
    };
    x.onerror = function () { w.rev = ''; };
    x.send();
  }

  /** What the user set; the rest as the add-on's file says. */
  function settingsOf(d, o) {
    var out = {}, k, set = o.set || {}, first = d.defaults || {};
    for (k in first) out[k] = first[k];
    for (k in set) out[k] = set[k];
    return out;
  }

  window.addEventListener('message', function (e) {
    var m = e.data;
    if (!m || m.deck !== 1) return;
    for (var i = frames.length - 1; i >= 0; i--) {
      var w = frames[i];
      if (!document.body.contains(w)) { frames.splice(i, 1); continue; }
      if (w.frame && e.source === w.frame.contentWindow) { heard(w, m); return; }
    }
  });

  function heard(w, m) {
    if (m.act === 'hello') { w.hello = true; return; }
    if (m.act === 'touch') { if (window.DeckPanel) window.DeckPanel.awake(); return; }
    if (m.act === 'get') {
      var id = m.id;
      U.addonAsk(w, 'get', String(m.url).slice(0, 2000)).then(function (r) {
        post(w, { act: 'got', id: id, ok: !!r.ok, text: r.text, error: r.error || 'Olmadı' });
      }, function () { post(w, { act: 'got', id: id, ok: false, error: 'Bilgisayara ulaşılamadı' }); });
    }
    if (m.act === 'save' && typeof m.value === 'string') {
      // a busy add-on may save all the time: twice a second is enough, the last one counts
      w.toSave = m.value;
      if (w.saving) return;
      w.saving = setTimeout(function () {
        w.saving = null;
        w.lastSaved = w.toSave;
        U.addonAsk(w, 'save', w.toSave);
      }, 500);
    }
  }

  D.register('Eklentiler', 'addon', {
    icon: '🧩', name: 'Eklenti', ctl: true, live: ['media', 'stats'],
    create: function () {},
    draw: function (w, b, d, o) {
      if (K.note(w, !d ? '…' : d.error || '')) { close(w); return; }
      if (w.rev !== d.rev) { w.gone = false; open(w, b, d, o); return; }
      if (!w.frame || !w.hello) return;
      var data = JSON.stringify(dataFor(d));
      if (data !== w.lastData) { w.lastData = data; post(w, { act: 'data', data: JSON.parse(data) }); }
      // changed on another tablet
      var saved = JSON.stringify(d.saved === undefined ? null : d.saved);
      if (saved !== w.lastSaved && !w.saving) { w.lastSaved = saved; post(w, { act: 'saved', saved: d.saved }); }
    }
  });

  // ---------- internet radio ----------

  D.register('Müzik', 'radio', {
    icon: '📻', name: 'İnternet radyosu', ctl: true, usual: { names: [] },
    size: K.sizes([9.5, 9], [18, 8.6], [10, 18], [16, 14]),
    create: function (w, b) {
      U.head(w, b);
      w.what = div('rd-what', w);
      w.row = div('pl-row rd-row', w);
      K.setIcon(tap(w.row, 'pb small on', 'prev'), 'prev');
      w.main = tap(w.row, 'pb big', 'toggle');
      K.setIcon(tap(w.row, 'pb small on', 'next'), 'next');
      w.vol = U.slider(w, 'vol', 'h');
      w.vol.pct = div('sld-txt', w.vol);
      w.box = K.scroller(w, 'rd-list');
    },
    draw: function (w, b, d, o) {
      var names = o.names.length ? o.names : (o.stations || []).map(function (s) { return s.name; });
      setText(w.titleEl, b.label || o.title || 'Radyo');
      var state = d ? d.state : 'off';
      setText(w.what, !d || state === 'off' ? (names.length ? names[0] : '…') : d.name + (state === 'loading' ? ' · bağlanıyor…' : state === 'error' ? ' · ' + d.error : ''));
      K.setIcon(w.main, state === 'on' || state === 'loading' ? 'pause' : 'play');
      if (d && d.recv !== w.vol.recv) { w.vol.recv = d.recv; U.feed(w.vol, d.vol); }
      var key = JSON.stringify([names, d ? d.i : -1, state]);
      if (key !== w.lastJson) {
        w.lastJson = key;
        w.box.innerHTML = '';
        for (var i = 0; i < names.length; i++) {
          var r = tap(w.box, 'rd' + (d && d.i === i ? ' on' : ''), 'play', (d && d.i === i ? '▸ ' : '') + names[i]);
          r.setAttribute('data-v', String(i));
        }
      }
    }
  });
})();
