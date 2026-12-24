/* The richer tiles: media remote, lyrics, game library, Discord channels, OBS, on-air light…
 * Shared by the panel and the desktop app's editor, like widgets.js. Plain ES5 for Safari 12 (iPad mini 2).
 * A tap goes to the PC as { op, key, value } (data-ctl / data-k / data-v); lib/tiles.js decides what it does. */
(function () {
  'use strict';

  var D = window.DeckWidgets;
  var U = D.ui;
  var div = U.div, ctl = U.ctl, setText = U.setText;
  var SVG = 'http://www.w3.org/2000/svg';

  // ---------- small helpers ----------

  // drawn icons: the same look on every device (emoji arrows are coloured boxes on some)
  var PATHS = {
    play: 'M7 4.5v15l12.5-7.5z',
    pause: 'M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z',
    next: 'M5 5v14l10-7zM16 5h3v14h-3z',
    prev: 'M19 5v14L9 12zM5 5h3v14H5z',
    stop: 'M6 6h12v12H6z'
  };
  var LINES = {
    flag: 'M6 21V4h11.500l-2.500 4 2.500 4H6',
    shuffle: 'M3 7h3.5c4 0 6 10 10 10H21M3 17h3.5c1.6 0 2.8-1.5 3.9-3.4M13.4 10.2C14.4 8.4 15.5 7 16.8 7H21M18.5 4.5L21 7l-2.5 2.5M18.5 14.5L21 17l-2.5 2.5',
    repeat: 'M4 11V9.5A3.5 3.5 0 0 1 7.500 6H20M17.500 3.500L20 6l-2.500 2.500M20 13v1.500a3.500 3.500 0 0 1-3.500 3.500H4M6.500 20.500L4 18l2.500-2.500'
  };
  function icon(name, cls) {
    var s = document.createElementNS(SVG, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('class', 'tic' + (cls ? ' ' + cls : ''));
    var p = document.createElementNS(SVG, 'path');
    p.setAttribute('d', PATHS[name] || LINES[name]);
    if (PATHS[name]) p.setAttribute('fill', 'currentColor');
    else {
      p.setAttribute('fill', 'none');
      p.setAttribute('stroke', 'currentColor');
      p.setAttribute('stroke-width', '2');
      p.setAttribute('stroke-linecap', 'round');
      p.setAttribute('stroke-linejoin', 'round');
    }
    s.appendChild(p);
    return s;
  }
  function setIcon(el, name) {
    if (el.iconName === name) return;
    el.iconName = name;
    el.innerHTML = '';
    el.appendChild(icon(name));
  }

  function el(tag, cls, parent, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function cls(e, c) { if (e.className !== c) e.className = c; }

  /** A button inside a tile: a tap sends key k (and value v). */
  function tap(parent, c, k, text) { return ctl(el('div', c, parent, text), 'tap', k); }

  /** A list the finger scrolls ("y" down, "x" sideways). */
  function scroller(parent, c, dir) {
    var s = div('scr ' + c, parent);
    s.setAttribute('data-scroll', dir || 'y');
    return s;
  }

  /** One line of text in the middle of the tile ("OBS kapalı"); '' hides it. */
  function note(w, text) {
    if (!w.noteEl) w.noteEl = div('tnote', w);
    setText(w.noteEl, text || '');
    w.noteEl.style.display = text ? '' : 'none';
    return !!text;
  }

  /** 3725 -> "1:02:05" */
  function hms(sec) {
    sec = Math.max(0, Math.floor(sec));
    var h = Math.floor(sec / 3600);
    var m = Math.floor(sec / 60) % 60;
    return (h ? h + ':' + U.two(m) : m) + ':' + U.two(sec % 60);
  }

  function has(e, c) { return (' ' + e.className + ' ').indexOf(' ' + c + ' ') >= 0; }

  // helpers for the other tile files
  D.kit = { icon: icon, setIcon: setIcon, el: el, cls: cls, tap: tap, scroller: scroller, note: note, hms: hms, has: has };

  // ---------- media remote ----------

  /** How far the song is now, in seconds. */
  function songPos(m) {
    var pos = m.pos + (m.playing ? (new Date().getTime() - m.recv) / 1000 : 0);
    return m.dur > 0 ? Math.min(pos, m.dur) : pos;
  }

  D.register('Müzik', 'player', {
    icon: '🎛️', name: 'Medya kumandası', ctl: true, live: ['media'], tick: 1000,
    create: function (w, b) {
      w.cover = div('wdg-cover', w);
      div('wdg-shade', w);
      U.head(w, b);
      w.srcEl = tap(w.headEl, 'pl-src', 'source');
      w.mt = div('wdg-mtitle', w);
      w.sb = div('wdg-sub', w);
      var row = div('pl-seek', w);
      w.t0 = el('span', '', row);
      w.sk = U.slider(row, 'pos', 'h');
      w.sk.setAttribute('data-op', 'pos');
      w.t1 = el('span', '', row);
      var c = div('pl-row', w);
      w.bs = tap(c, 'pb small', 'shuffle');
      w.bp = tap(c, 'pb', 'prev');
      w.bt = tap(c, 'pb big', 'toggle');
      w.bn = tap(c, 'pb', 'next');
      w.br = tap(c, 'pb small', 'repeat');
      setIcon(w.bs, 'shuffle');
      setIcon(w.bp, 'prev');
      setIcon(w.bn, 'next');
      setIcon(w.br, 'repeat');
      w.one = el('i', 'one', w.br, '1');
    },
    draw: function (w, b) {
      var m = U.live.media;
      var none = !m || m.none;
      cls(w, 'wdg ext ctl wdg-player' + (none ? ' off' : (m.cover ? ' has-cover' : '') + (m.playing ? '' : ' paused')));
      setText(w.titleEl, b.label || (none ? 'Medya kumandası' : m.app || 'Şu an çalan'));
      setText(w.mt, none ? (m ? 'Bir şey çalmıyor' : '…') : m.title || m.artist);
      setText(w.sb, none ? '' : m.title ? m.artist : '');
      setText(w.srcEl, none || m.players < 2 ? '' : (m.chosen ? '📌 ' : '') + m.players + ' oynatıcı');
      w.srcEl.style.display = none || m.players < 2 ? 'none' : '';
      setIcon(w.bt, !none && m.playing ? 'pause' : 'play');
      cls(w.bs, 'pb small' + (none || m.shuffle === null ? ' gone' : m.shuffle ? ' lit' : ''));
      cls(w.br, 'pb small' + (none || !m.repeat ? ' gone' : m.repeat !== 'off' ? ' lit' : ''));
      w.one.style.display = !none && m.repeat === 'one' ? '' : 'none';
      var dur = none ? 0 : m.dur;
      var pos = none ? 0 : songPos(m);
      if (dur > 0) U.feed(w.sk, 100 * pos / dur);
      else U.feed(w.sk, 0);
      // while a finger moves the bar the time under it shows
      var shown = w.sk.dragging && dur > 0 ? w.sk.value / 100 * dur : pos;
      setText(w.t0, dur > 0 ? hms(shown) : '');
      setText(w.t1, dur > 0 ? hms(dur) : '');
      w.sk.parentNode.style.visibility = dur > 0 && (none || m.seek !== false) ? '' : 'hidden';
      var id = none ? 0 : m.cover;
      if (w.coverId !== id) {
        w.coverId = id;
        w.cover.style.backgroundImage = id ? 'url("' + U.coverUrl(id) + '")' : '';
      }
    },
    size: function (bw, bh) {
      var m = U.live.media;
      return Math.min(bh / 11.8, bw / (m && (m.repeat || typeof m.shuffle === 'boolean') ? 15 : 11.5), 24);
    }
  });

  // ---------- synced lyrics ----------

  D.register('Müzik', 'lyrics', {
    icon: '🎤', name: 'Şarkı sözleri', ctl: true, live: ['media'], tick: 250,
    create: function (w, b, o) {
      w.box = div('ly-box ly-' + (o.size || 'm'), w);
      w.inner = div('ly-in', w.box);
      w.song = null;
      w.at = -2;
    },
    draw: function (w, b, d) {
      var m = U.live.media;
      var none = !m || m.none;
      var lines = d && !none ? d.lines : null;
      var song = !d || none ? '' : d.song;
      var mine = !none && song === (m.artist + '|' + m.title);
      var text = none ? 'Bir şey çalmıyor' : !mine ? 'Sözler aranıyor…'
        : d.error ? d.error : d.instrumental ? '🎵 Enstrümantal' : d.none ? 'Bu şarkının sözleri bulunamadı' : '';
      note(w, text);
      w.box.style.display = text ? 'none' : '';
      if (text) { w.song = null; w.inner.innerHTML = ''; return; }
      if (w.song !== song + (lines ? lines.length : 'p')) {
        w.song = song + (lines ? lines.length : 'p');
        w.at = -2;
        w.inner.innerHTML = '';
        if (lines) {
          for (var i = 0; i < lines.length; i++) {
            var p = tap(w.inner, 'ly', 'line', lines[i].x || '♪');
            p.setAttribute('data-v', String(lines[i].t));
          }
          w.box.removeAttribute('data-scroll');
        } else {
          // no times: plain text the finger scrolls
          el('div', 'ly plain', w.inner, d.plain);
          w.box.setAttribute('data-scroll', 'y');
          w.inner.style.webkitTransform = '';
          w.inner.style.transform = '';
        }
      }
      follow(w, d);
    },
    beat: function (w) {
      var m = U.live.media;
      if (m && !m.none && m.playing && w.song) D.draw(w);
    },
    size: function (bw, bh) { return Math.max(12, Math.min(bw / 20, bh / 9, 26)); },
    after: function (w) { w.at = -2; D.draw(w); }
  });

  /** Puts the line that is being sung in the middle. */
  function follow(w, d) {
    if (!d || !d.lines || !w.box.offsetHeight) return;
    var pos = songPos(U.live.media) + 0.25; // a little early reads better
    var at = -1;
    for (var i = 0; i < d.lines.length && d.lines[i].t <= pos; i++) at = i;
    if (at === w.at) return;
    var kids = w.inner.childNodes;
    if (w.at >= 0 && kids[w.at]) kids[w.at].className = 'ly';
    w.at = at;
    if (at >= 0) kids[at].className = 'ly now';
    var k = kids[Math.max(0, at)];
    var y = w.box.offsetHeight / 2 - (k.offsetTop + k.offsetHeight / 2);
    var t = 'translateY(' + Math.round(y) + 'px)';
    w.inner.style.webkitTransform = t;
    w.inner.style.transform = t;
  }

  // ---------- game library ----------

  /** Only the covers that can be seen are loaded (an old iPad has little memory). */
  function loadSeen(s) {
    var list = s.querySelectorAll('img[data-src]');
    var far = 1.5;
    for (var i = 0; i < list.length; i++) {
      var p = list[i].parentNode;
      if (p.offsetTop < s.scrollTop + s.clientHeight * far && p.offsetLeft < s.scrollLeft + s.clientWidth * far) {
        list[i].src = list[i].getAttribute('data-src');
        list[i].removeAttribute('data-src');
      }
    }
  }

  D.register('Oyun ve yayın', 'games', {
    icon: '🎮', name: 'Oyun kitaplığı', ctl: true,
    create: function (w) {
      w.g = scroller(w, 'gm-list', 'y');
      w.g.onscrolled = function () { loadSeen(w.g); };
      w.sig = '';
    },
    draw: function (w, b, d, o) {
      var list = d && d.games ? d.games : [];
      note(w, !d ? 'Oyunlar aranıyor…' : d.error ? d.error : list.length ? '' : 'Yüklü oyun bulunamadı');
      var sig = '';
      for (var i = 0; i < list.length; i++) sig += list[i].id + (list[i].on ? '*' : '') + ',';
      if (sig === w.sig) return;
      w.sig = sig;
      w.g.innerHTML = '';
      for (var k = 0; k < list.length; k++) {
        var g = list[k];
        var c = tap(w.g, 'gm' + (g.on ? ' on' : ''), g.id);
        el('div', 'gm-name', c, g.name);
        var img = el('img', '', c);
        img.alt = '';
        img.setAttribute('data-src', U.artUrl(g.id));
        img.onload = function () { this.parentNode.className += ' art'; };
        if (g.fav) el('i', 'gm-fav', c, '★');
        if (g.on) el('b', 'gm-on', c, 'AÇIK');
      }
      if (w.offsetWidth) layGames(w, w.offsetWidth, w.offsetHeight);
    },
    size: function () { return 13; },
    after: function (w, bw, bh) { layGames(w, bw, bh); }
  });

  /** A wide tile is a strip to swipe sideways; a tall one a grid that scrolls down. Covers are 2:3. */
  function layGames(w, bw, bh) {
    var wide = bw > bh * 1.5;
    var gap = 8;
    w.g.setAttribute('data-scroll', wide ? 'x' : 'y');
    cls(w.g, 'scr gm-list' + (wide ? ' wide' : ''));
    var cw, ch;
    if (wide) { ch = bh - 2 * gap; cw = Math.round(ch * 2 / 3); } else {
      var n = Math.max(2, Math.round((bw - gap) / 118));
      cw = Math.floor((bw - gap) / n) - gap;
      ch = Math.round(cw * 1.5);
    }
    var kids = w.g.childNodes;
    for (var i = 0; i < kids.length; i++) {
      kids[i].style.width = cw + 'px';
      kids[i].style.height = ch + 'px';
      kids[i].style.margin = gap + 'px 0 0 ' + gap + 'px';
    }
    loadSeen(w.g);
  }

  // ---------- Discord: the voice channels of a server ----------

  D.register('Oyun ve yayın', 'dclist', {
    icon: '💬', name: 'Discord kanalları', ctl: true,
    create: function (w, b) {
      U.head(w, b);
      w.leave = tap(w.headEl, 'hbtn red', 'leave', 'Çık');
      w.l = scroller(w, 'dc-list');
      w.sig = '';
    },
    draw: function (w, b, d, o) {
      setText(w.titleEl, b.label || o.guildName || 'Discord kanalları');
      var ok = d && d.state === 'ok';
      note(w, ok ? (d.channels.length ? '' : 'Ses kanalı yok') : !d ? 'Discord bekleniyor…' : d.error ? d.error
        : d.state === 'setup' ? 'Discord bağlı değil (Ayarlar → Discord)' : 'Discord kapalı');
      w.leave.style.display = ok && d.here ? '' : 'none';
      var sig = ok ? JSON.stringify([d.here, d.channels]) : '';
      if (sig === w.sig) return;
      w.sig = sig;
      w.l.innerHTML = '';
      for (var i = 0; ok && i < d.channels.length; i++) {
        var c = d.channels[i];
        var row = tap(w.l, 'dc-ch' + (c.id === d.here ? ' on' : '') + (c.members.length ? '' : ' empty'), c.id);
        el('div', 'dc-n', row, '🔈 ' + c.name);
        if (!c.members.length) continue;
        var who = div('dc-who', row);
        for (var k = 0; k < c.members.length; k++) {
          var img = el('img', '', who);
          img.src = c.members[k].avatar;
          img.alt = '';
        }
        el('span', '', who, c.members.length < 4 ? names(c.members) : c.members.length + ' kişi');
      }
    },
    size: function (bw, bh) { return Math.max(10, Math.min(bw / 15, bh / 9, 17)); }
  });
  function names(list) {
    var out = [];
    for (var i = 0; i < list.length; i++) out.push(list[i].name);
    return out.join(', ');
  }

  // ---------- on air ----------

  D.register('Oyun ve yayın', 'onair', {
    icon: '🔴', name: 'Yayında ışığı',
    create: function (w) {
      w.lamp = div('oa-lamp', w);
      w.big = div('oa-big', w);
      w.sb = div('oa-sub', w);
    },
    draw: function (w, b, d) {
      var big = '', sub = [], c = '';
      if (d && !d.error) {
        if (d.live) { big = 'YAYINDA'; c = ' live'; } else if (d.rec) { big = 'KAYITTA'; c = ' live'; }
        if (d.live && d.rec) sub.push('kayıt da açık');
        if (d.cam.length) { if (!big) { big = 'KAMERA AÇIK'; c = ' live'; } sub.push('📷 ' + pretty(d.cam)); }
        if (d.mic.length) { if (!big) { big = 'MİKROFON AÇIK'; c = ' mic'; } sub.push('🎙️ ' + pretty(d.mic)); }
      }
      cls(w, 'wdg ext wdg-onair' + (c || ' idle'));
      setText(w.big, big || b.label || (d ? 'Yayında değil' : '…'));
      setText(w.sb, sub.join('  ·  '));
      if (w.offsetWidth) U.squeeze(w.big, w.big, 1.7, 0.8);
    },
    after: function (w) { U.squeeze(w.big, w.big, 1.7, 0.8); },
    size: function (bw, bh) { return Math.min(bh / 5.5, bw / 9, 30); }
  });
  function pretty(list) {
    var out = [];
    for (var i = 0; i < list.length; i++) out.push(String(list[i]).replace(/\.exe$/i, ''));
    return out.join(', ');
  }

  // ---------- OBS ----------

  var OBS_NAME = { control: 'OBS', scenes: 'Sahneler', inputs: 'OBS sesleri', sources: 'Kaynaklar' };

  D.register('Oyun ve yayın', 'obs', {
    icon: '🎬', name: 'OBS', ctl: true, tick: 1000,
    create: function (w, b, o) {
      U.head(w, b);
      w.show = o.show || 'control';
      if (w.show === 'control') {
        w.c = div('ob-ctl', w);
        w.b = {};
        var list = [['stream', 'Yayın'], ['record', 'Kayıt'], ['replay', 'Tekrar'], ['vcam', 'Sanal kamera']];
        for (var i = 0; i < list.length; i++) {
          var x = tap(w.c, 'ob-b', list[i][0]);
          x.nameEl = el('span', '', x, list[i][1]);
          x.timeEl = el('small', '', x);
          w.b[list[i][0]] = x;
        }
      } else if (w.show === 'inputs') {
        w.rows = scroller(w, 'mix');
        w.rowMap = {};
      } else w.l = scroller(w, w.show === 'scenes' ? 'ob-sc' : 'ob-src');
      w.sig = '';
    },
    draw: function (w, b, d) {
      setText(w.titleEl, b.label || OBS_NAME[w.show]);
      var open = !!(d && d.open);
      var err = d && d.error ? d.error : '';
      note(w, open ? '' : !d ? 'OBS bekleniyor…' : /şifre/i.test(err) ? err : 'OBS kapalı');
      if (w.c) { w.c.style.display = open ? '' : 'none'; if (open) drawObsControl(w, d); return; }
      if (w.rows) {
        w.rows.style.display = open ? '' : 'none';
        if (open) drawObsInputs(w, d.inputs || []);
        return;
      }
      w.l.style.display = open ? '' : 'none';
      if (!open) return;
      var sig = JSON.stringify(w.show === 'scenes' ? [d.scene, d.scenes, d.stream.on] : d.sources);
      if (sig === w.sig) return;
      w.sig = sig;
      w.l.innerHTML = '';
      var k;
      if (w.show === 'scenes') {
        for (k = 0; k < (d.scenes || []).length; k++) {
          tap(w.l, 'ob-s' + (d.scenes[k] === d.scene ? ' on' + (d.stream.on ? ' air' : '') : ''), d.scenes[k], d.scenes[k]);
        }
      } else {
        for (k = 0; k < (d.sources || []).length; k++) {
          var s = d.sources[k];
          var row = tap(w.l, 'ob-r' + (s.on ? ' on' : ''), String(s.id));
          el('i', '', row, s.on ? '👁' : '🚫');
          el('span', '', row, s.name);
        }
      }
    },
    size: function (bw, bh, w) {
      if (w.show === 'control') return Math.min(bw / 13, bh / 8.5, 22);
      return Math.max(10, Math.min(bw / 14, bh / 7, 18));
    }
  });

  function drawObsControl(w, d) {
    var time = function (o) { return o && o.on && o.since ? hms((U.pcNow() - o.since) / 1000) : ''; };
    var st = w.b.stream, rec = w.b.record, rp = w.b.replay, vc = w.b.vcam;
    look(st, d.stream.on ? 'red' : '', d.stream.on ? 'Yayında' : 'Yayın', d.stream.on ? time(d.stream) + (d.stream.re ? ' · yeniden bağlanıyor' : d.stream.drop >= 1 ? ' · %' + d.stream.drop + ' kayıp' : '') : 'başlat', d.stream.on ? 'Yayını bitirmek için tekrar dokun' : 'Yayını başlatmak için tekrar dokun');
    look(rec, d.record.on ? 'red' : '', d.record.paused ? 'Duraklatıldı' : 'Kayıt', d.record.on ? time(d.record) : 'başlat', d.record.on ? 'Kaydı bitirmek için tekrar dokun' : '');
    rp.style.display = d.replay ? '' : 'none';
    if (d.replay) {
      look(rp, d.replay.on ? 'blue' : '', d.replay.on ? 'Tekrarı kaydet' : 'Tekrar arabelleği', d.replay.on ? 'açık' : 'başlat', '');
      rp.setAttribute('data-k', d.replay.on ? 'save' : 'replay');
    }
    vc.style.display = d.vcam ? '' : 'none';
    if (d.vcam) look(vc, d.vcam.on ? 'green' : '', 'Sanal kamera', d.vcam.on ? 'açık' : 'kapalı', '');
  }
  function look(e, color, name, small, sure) {
    var keep = has(e, 'sure') ? ' sure' : '';
    var down = has(e, 'down') ? ' down' : '';
    cls(e, 'ob-b ' + color + keep + down);
    setText(e.nameEl, name);
    setText(e.timeEl, small);
    if (sure) e.setAttribute('data-sure', sure);
    else e.removeAttribute('data-sure');
  }

  function drawObsInputs(w, list) {
    var items = [];
    for (var i = 0; i < list.length; i++) items.push({ k: list[i].name, d: list[i] });
    U.syncRows(w, items, function (it) {
      var row = div('mix-row');
      row.sld = U.slider(row, it.k, 'h');
      var t = div('sld-txt', row.sld);
      row.name = el('span', '', t);
      row.sld.pct = el('b', '', t);
      row.mute = ctl(div('mbtn', row), 'mute', it.k);
      return row;
    }, function (row, it) {
      setText(row.name, it.d.name);
      cls(row, 'mix-row' + (it.d.muted ? ' muted' : ''));
      U.feed(row.sld, it.d.volume);
      U.muteGlyph(row.mute, it.d.muted, false);
    });
  }
})();
