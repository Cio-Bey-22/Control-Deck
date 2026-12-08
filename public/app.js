/* Control Deck panel.
 * Written in plain ES5 + Promise + fetch so it runs on Safari 12 (iPad mini 2, iOS 12):
 * no ?. / ??, no class fields, no Pointer Events (touch + mouse instead), no AbortController. */
(function () {
  'use strict';

  var TOKEN_KEY = 'control-deck-token';
  var HOLD_MS = 800;   // hold time for buttons with "confirm": true
  var MOVE_PX = 14;    // a touch that moves further is a swipe, not a press
  var SWIPE_PX = 70;

  var state = {
    token: storeGet(TOKEN_KEY) || '',
    config: null,
    page: 0,
    es: null,
    connected: false,
    reconnectTimer: null,
    retryTimer: null,
    pin: '',
    pinLength: 6,
    lastTouch: 0,
    audio: null,
    press: null,
    trail: []   // names of the pages we came from into folders, for ‹ Geri
  };

  function $(id) { return document.getElementById(id); }
  var grid = $('grid');
  var tabs = $('tabs');

  function storeGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function storeSet(k, v) {
    try { if (v) window.localStorage.setItem(k, v); else window.localStorage.removeItem(k); } catch (e) { /* private mode */ }
  }

  // ---------- server ----------

  function api(method, url, body, ms) {
    var headers = { 'Accept': 'application/json' };
    if (state.token) headers['X-Deck-Token'] = state.token;
    if (body) headers['Content-Type'] = 'application/json';
    var request = fetch(url, {
      method: method,
      headers: headers,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin'
    });
    var timeout = new Promise(function (resolve, reject) {
      setTimeout(function () { reject(new Error('timeout')); }, ms || 8000);
    });
    return Promise.race([request, timeout]).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        data.status = res.status;
        return data;
      });
    });
  }

  function loadConfig() {
    clearTimeout(state.retryTimer);
    return api('GET', '/api/config').then(function (r) {
      if (r.status === 401) { showLogin(r.pinLength); return; }
      if (r.status !== 200 || !r.pages) {
        showNotice(r.error || 'Butonlar yüklenemedi');
        state.retryTimer = setTimeout(loadConfig, 5000);
        return;
      }
      var oldName = state.config && state.config.pages[state.page] ? state.config.pages[state.page].name : null;
      state.config = r;
      state.page = -1;
      for (var i = 0; i < r.pages.length; i++) if (r.pages[i].name === oldName) state.page = i;
      if (state.page < 0) { // the page is gone (or first load): start on the first page that has a tab
        state.trail = [];
        state.page = 0;
        for (var k = r.pages.length - 1; k >= 0; k--) if (!r.pages[k].hidden) state.page = k;
      }
      hideNotice();
      $('login').hidden = true;
      render(false);
      fullscreenHint();
      if (hasWidgets(r)) loadStats();
      if (hasWidgets(r, true)) loadLive();
      if (r.error) toast(r.error, true);
      connectEvents();
    }, function () {
      if (!state.config) showNotice('Bilgisayara ulaşılamıyor…\nControl Deck çalışıyor mu, aynı Wi-Fi ağında mısın?');
      setConnected(false);
      state.retryTimer = setTimeout(loadConfig, 3000);
    });
  }

  function connectEvents() {
    if (state.es && state.es.readyState !== 2) return; // already open or connecting
    if (state.es) state.es.close();
    var es = new EventSource('/api/events' + (state.token ? '?t=' + encodeURIComponent(state.token) : ''));
    state.es = es;
    es.onopen = function () {
      var wasDown = !state.connected;
      setConnected(true);
      if (wasDown && state.config) loadConfig(); // catch up on edits made while we were away
    };
    es.onerror = function () {
      setConnected(false);
      if (es.readyState === 2) { // closed for good (e.g. PIN changed): check again through loadConfig
        clearTimeout(state.reconnectTimer);
        state.reconnectTimer = setTimeout(loadConfig, 3000);
      }
    };
    es.addEventListener('config', function (ev) {
      var d = {};
      try { d = JSON.parse(ev.data); } catch (e) { /* ignore */ }
      if (d.error) toast(d.error, true);
      // the app saves every change by itself, so the panel follows along quietly
      if (!state.config || d.v !== state.config.v) loadConfig();
    });
    // fresh system info for the info tiles (every 2 seconds while a tile needs it)
    es.addEventListener('stats', function (ev) {
      var d = null;
      try { d = JSON.parse(ev.data); } catch (e) { return; }
      DeckWidgets.add(d);
      DeckWidgets.refresh(grid);
    });
    // what's playing and who is in my Discord voice channel
    es.addEventListener('media', function (ev) {
      try { DeckWidgets.setLive('media', JSON.parse(ev.data)); } catch (e) { return; }
      DeckWidgets.refreshKind(grid, 'media');
    });
    es.addEventListener('voice', function (ev) {
      try { DeckWidgets.setLive('voice', JSON.parse(ev.data)); } catch (e) { return; }
      DeckWidgets.refreshKind(grid, 'voice');
    });
    // a two-state button changed state (pressed here or on another device)
    es.addEventListener('state', function (ev) {
      var d = {};
      try { d = JSON.parse(ev.data); } catch (e) { return; }
      setToggle(d.v, d.page, d.index, d.on);
    });
  }

  function setToggle(v, pageIndex, index, on) {
    var cfg = state.config;
    if (!cfg || v !== cfg.v) return;
    var page = cfg.pages[pageIndex];
    var b = page && page.buttons[index];
    if (!b || !b.alt || !!b.on === !!on) return;
    if (on) b.on = true; else delete b.on;
    if (pageIndex === state.page) replaceKey(index);
  }

  function replaceKey(index) {
    var old = grid.querySelector('[data-i="' + index + '"]');
    var page = currentPage();
    if (!old || !page) return null;
    var el = makeKey(page.buttons[index], index);
    el.style.gridColumn = old.style.gridColumn;
    el.style.gridRow = old.style.gridRow;
    grid.replaceChild(el, old);
    DeckWidgets.fitAll(el);
    return el;
  }

  function setConnected(on) {
    state.connected = on;
    $('dot').className = on ? 'dot on' : 'dot';
  }

  // ---------- rendering ----------

  function currentPage() {
    return state.config ? state.config.pages[state.page] : null;
  }

  function styleOf(cfg) {
    var st = cfg.style || {};
    return {
      background: st.background || '',
      keyColor: st.keyColor || '',
      radius: typeof st.radius === 'number' ? st.radius : 18,
      gap: typeof st.gap === 'number' ? st.gap : 12,
      bar: st.bar !== false,
      tabs: st.tabs !== false
    };
  }

  function render(animate) {
    var cfg = state.config;
    if (!cfg) return;
    if (state.page >= cfg.pages.length) state.page = 0;
    var page = cfg.pages[state.page];
    var st = styleOf(cfg);
    $('title').textContent = page.name;
    document.body.style.backgroundColor = st.background;
    $('bar').style.display = st.bar || page.hidden ? '' : 'none'; // a folder keeps its bar for ‹ Geri
    $('back').hidden = !page.hidden;
    // a phone gets narrower gaps than the tablet the look was made for
    var gap = Math.min(window.innerWidth, window.innerHeight) < 500 ? Math.round(st.gap * 0.6) : st.gap;
    grid.style.gridGap = gap + 'px';
    grid.style.gap = gap + 'px';
    grid.style.paddingTop = st.bar || page.hidden ? '2px' : '16px';

    // squares in reading order; big buttons cover several. Held upright, the iPad turns the layout on its side
    // (with big buttons) or simply wraps the buttons into fewer columns (without).
    var landscape = window.innerWidth >= window.innerHeight;
    var L = DeckWidgets.layout(page.buttons, cfg.grid.columns, cfg.grid.rows);
    var placed = landscape || DeckWidgets.hasBig(L);
    if (!landscape && placed) L = DeckWidgets.transpose(L);
    var cols = L.cols, rows = L.rows;
    if (!placed) {
      cols = cfg.grid.rows;
      rows = Math.max(cfg.grid.columns, Math.ceil(page.buttons.length / cols));
    }
    state.cols = cols;
    state.rows = rows;

    grid.style.gridTemplateColumns = 'repeat(' + cols + ', minmax(0, 1fr))';
    grid.style.gridTemplateRows = 'repeat(' + rows + ', minmax(0, 1fr))';
    grid.innerHTML = '';
    if (placed) {
      for (var k = 0; k < L.items.length; k++) {
        var it = L.items[k];
        var el = makeKey(it.b, it.i);
        DeckWidgets.place(el, it);
        grid.appendChild(el);
      }
    } else {
      for (var i = 0; i < cols * rows; i++) grid.appendChild(makeKey(page.buttons[i], i));
    }

    renderTabs(st);
    sizeKeys();
    if (animate) {
      grid.className = '';
      void grid.offsetWidth;
      grid.className = 'swap';
    }
  }

  // the look of a button; a two-state button in its second state uses its "alt" look (empty fields fall back)
  function lookOf(b) {
    var alt = b.on && b.alt ? b.alt : null;
    function pick(k) { return alt && alt[k] ? alt[k] : (b[k] || ''); }
    return { label: pick('label'), icon: pick('icon'), color: pick('color'), textColor: pick('textColor') };
  }

  var IMAGE = /\.(png|jpe?g|gif|webp|svg)$/i;

  function makeKey(b, i) {
    var el = document.createElement('div');
    el.setAttribute('data-i', String(i));
    var st = styleOf(state.config);
    el.style.borderRadius = st.radius + 'px';
    if (!b) { el.className = 'key empty'; return el; }

    if (b.widget) return makeTile(el, b, st);

    var L = lookOf(b);
    var isImage = IMAGE.test(L.icon);
    var bg = L.color || st.keyColor;
    var cls = ['key'];
    if (bg) el.style.backgroundColor = bg;
    if (L.textColor) el.style.color = L.textColor;
    else if (bg && isLight(bg)) cls.push('light');
    if (!L.label) cls.push('nolabel');
    if (!L.icon) cls.push('noicon');
    if (b.fill && isImage) cls.push('cover');
    if (b.labelPos === 'top') cls.push('lp-top');
    if (b.textSize === 's' || b.textSize === 'l') cls.push('ts-' + b.textSize);
    if (b.iconSize === 's' || b.iconSize === 'l') cls.push('is-' + b.iconSize);
    if (b.on) cls.push('on2');
    if (b.error) cls.push('broken');
    el.className = cls.join(' ');

    if (L.icon) {
      var ico = document.createElement('div');
      ico.className = 'ico';
      if (isImage) {
        var img = document.createElement('img');
        img.src = '/icons/' + L.icon.split('/').map(encodeURIComponent).join('/');
        img.alt = '';
        ico.appendChild(img);
      } else {
        ico.textContent = L.icon;
      }
      el.appendChild(ico);
    }
    if (L.label) {
      var lbl = document.createElement('div');
      lbl.className = 'lbl';
      if (L.textColor) lbl.style.color = L.textColor; // also over a full-size picture
      lbl.textContent = L.label;
      el.appendChild(lbl);
    }
    if (b.confirm) {
      var fill = document.createElement('div');
      fill.className = 'fill';
      el.insertBefore(fill, el.firstChild);
      var hold = document.createElement('div');
      hold.className = 'hold';
      hold.textContent = 'BASILI TUT';
      el.appendChild(hold);
    }
    if (b.error) {
      var warn = document.createElement('div');
      warn.className = 'warn';
      warn.textContent = '!';
      el.appendChild(warn);
    }
    var ring = document.createElement('div');
    ring.className = 'ring';
    el.appendChild(ring);
    return el;
  }

  /** An info tile: live system info instead of an icon (widgets.js draws the inside). */
  function makeTile(el, b, st) {
    var bg = b.color || st.keyColor;
    var cls = ['key', 'widget'];
    if (bg) el.style.backgroundColor = bg;
    if (b.textColor) el.style.color = b.textColor;
    else if (bg && isLight(bg)) cls.push('light');
    if (b.idle) cls.push('idle');
    if (b.error) cls.push('broken');
    el.className = cls.join(' ');
    el.appendChild(DeckWidgets.create(b));
    if (b.error) {
      var warn = document.createElement('div');
      warn.className = 'warn';
      warn.textContent = '!';
      el.appendChild(warn);
    }
    var ring = document.createElement('div');
    ring.className = 'ring';
    el.appendChild(ring);
    return el;
  }

  var LIVE_TILES = { media: true, voice: true };

  /** Info tiles that need system info (or, with live, the ones for what's playing and the voice channel). */
  function hasWidgets(cfg, live) {
    for (var p = 0; p < cfg.pages.length; p++) {
      var list = cfg.pages[p].buttons;
      for (var i = 0; i < list.length; i++) {
        var w = list[i] && list[i].widget;
        if (w && w !== 'clock' && !!LIVE_TILES[w] === !!live) return true;
      }
    }
    return false;
  }

  function loadLive() {
    DeckWidgets.setCoverBase('/api/cover?' + (state.token ? 't=' + encodeURIComponent(state.token) + '&' : ''));
    api('GET', '/api/live').then(function (r) {
      if (r.status !== 200) return;
      DeckWidgets.setLive('media', r.media);
      DeckWidgets.setLive('voice', r.voice);
      DeckWidgets.refresh(grid);
    }, function () { /* news comes with the next change anyway */ });
  }

  function loadStats() {
    api('GET', '/api/stats').then(function (r) {
      if (r.status !== 200 || !r.history) return;
      DeckWidgets.load(r.history);
      DeckWidgets.refresh(grid);
    }, function () { /* the next sample comes in 2 seconds anyway */ });
  }

  function isLight(color) {
    var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color);
    if (!m) return false;
    var h = m[1];
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    var r = parseInt(h.substr(0, 2), 16), g = parseInt(h.substr(2, 2), 16), bl = parseInt(h.substr(4, 2), 16);
    return (0.299 * r + 0.587 * g + 0.114 * bl) > 170;
  }

  // icon and label sizes follow the button size, so 3x2 and 8x4 grids both look right
  function sizeKeys() {
    // the size of one square (the first child may be a big button)
    var cs = window.getComputedStyle(grid);
    var gap = parseFloat(cs.columnGap || cs.gridColumnGap) || 0;
    var w = grid.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var h = grid.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    var cols = state.cols || 1, rows = state.rows || 1;
    var s = Math.min((w - gap * (cols - 1)) / cols, (h - gap * (rows - 1)) / rows);
    DeckWidgets.fitAll(grid);
    if (!s || s < 0) return;
    grid.style.setProperty('--ico', Math.round(s * 0.36) + 'px');
    grid.style.setProperty('--img', Math.round(s * 0.46) + 'px');
    grid.style.setProperty('--lbl', Math.max(11, Math.min(19, Math.round(s * 0.12))) + 'px');
  }

  function visiblePages() {
    var out = [];
    var pages = state.config.pages;
    for (var i = 0; i < pages.length; i++) if (!pages[i].hidden) out.push(i);
    return out;
  }

  function renderTabs(st) {
    tabs.innerHTML = '';
    var list = visiblePages();
    if (!st.tabs || list.length < 2) return;
    var pages = state.config.pages;
    // inside a folder, the tab of the page the folder was opened from stays lit
    var active = state.page;
    if (pages[active] && pages[active].hidden) active = indexOfPage(state.trail[0]);
    for (var k = 0; k < list.length; k++) {
      var i = list[k];
      var t = document.createElement('div');
      t.className = 'tab' + (i === active ? ' active' : '');
      t.setAttribute('data-p', String(i));
      t.textContent = pages[i].name;
      tabs.appendChild(t);
    }
  }

  function indexOfPage(name) {
    var pages = state.config.pages;
    for (var i = 0; i < pages.length; i++) if (pages[i].name === name) return i;
    return -1;
  }

  function goToPage(target) {
    var pages = state.config.pages;
    var list = visiblePages();
    var next = -1;
    if (target === 'next' || target === 'prev') {
      if (!list.length) return;
      var from = state.page;
      if (pages[from].hidden) from = indexOfPage(state.trail[0]);
      var pos = list.indexOf(from);
      if (pos < 0) pos = 0;
      next = list[(pos + (target === 'next' ? 1 : list.length - 1)) % list.length];
    } else if (typeof target === 'number') {
      next = target >= 1 && target <= pages.length ? target - 1 : -1;
    } else {
      var want = String(target).toLocaleLowerCase('tr').trim();
      for (var i = 0; i < pages.length; i++) if (pages[i].name.toLocaleLowerCase('tr').trim() === want) next = i;
    }
    if (next < 0) { toast('Sayfa bulunamadı: ' + target, true); return; }
    if (next === state.page) return;
    if (pages[next].hidden) state.trail.push(pages[state.page].name); // into a folder: remember the way back
    else state.trail = [];
    state.page = next;
    render(true);
  }

  function goBack() {
    var name = state.trail.pop();
    var i = indexOfPage(name);
    if (i < 0) { var list = visiblePages(); i = list.length ? list[0] : 0; state.trail = []; }
    state.page = i;
    render(true);
  }

  // ---------- pressing ----------

  function keyFrom(node) {
    while (node && node !== grid) {
      if (node.className && String(node.className).indexOf('key') === 0) return node;
      node = node.parentNode;
    }
    return null;
  }

  function buttonOf(el) {
    var page = currentPage();
    return el && page ? page.buttons[Number(el.getAttribute('data-i'))] : null;
  }

  function beginPress(el, x, y) {
    cancelPress();
    var b = buttonOf(el);
    if (b && b.idle) b = null; // an info tile without a press action
    var p = { el: b ? el : null, x: x, y: y, moved: false, held: false, timer: null };
    state.press = p;
    if (!b) return;
    el.classList.add('down');
    if (b.confirm) {
      el.classList.add('holding');
      p.timer = setTimeout(function () {
        p.held = true;
        el.classList.add('armed');
      }, HOLD_MS);
    }
  }

  function movePress(x, y) {
    var p = state.press;
    if (!p || p.moved) return;
    if (Math.abs(x - p.x) > MOVE_PX || Math.abs(y - p.y) > MOVE_PX) {
      p.moved = true;
      release(p);
    }
  }

  function release(p) {
    clearTimeout(p.timer);
    if (p.el) {
      p.el.classList.remove('down');
      p.el.classList.remove('holding');
      p.el.classList.remove('armed');
    }
  }

  function cancelPress() {
    if (state.press) release(state.press);
    state.press = null;
  }

  function endPress(x, y) {
    var p = state.press;
    if (!p) return;
    state.press = null;
    release(p);
    var dx = x - p.x, dy = y - p.y;
    if (state.config && Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.5) {
      var page = currentPage();
      if (page && page.hidden) { if (dx > 0) goBack(); } // in a folder a swipe to the right goes back
      else if (visiblePages().length > 1) goToPage(dx < 0 ? 'next' : 'prev');
      return;
    }
    if (p.moved || !p.el) return;
    var b = buttonOf(p.el);
    if (!b) return;
    if (b.confirm && !p.held) { toast('Bu buton için basılı tut'); return; }
    trigger(p.el, b, Number(p.el.getAttribute('data-i')));
  }

  function trigger(el, b, index) {
    if (b.page !== undefined) { tick(); goToPage(b.page); return; }
    if (b.error) { flash(el, false); toast(b.error, true); return; }
    tick();
    el.classList.add('busy');
    var cfg = state.config;
    var pageIndex = state.page;
    // a press may take a while (a Steam account switch restarts Steam): wait longer than for other requests
    api('POST', '/api/press', { v: cfg.v, page: pageIndex, index: index }, 45000).then(function (r) {
      el.classList.remove('busy');
      if (r.status === 401) { showLogin(); return; }
      if (r.status === 409) { toast('Butonlar değişmiş, tekrar bas'); loadConfig(); return; }
      if (r.ok) {
        if (r.on !== undefined && cfg === state.config) {
          setToggle(cfg.v, pageIndex, index, r.on);
          el = grid.querySelector('[data-i="' + index + '"]') || el; // the button was redrawn in its new state
        }
        flash(el, true);
      } else { flash(el, false); toast(r.error || 'Bir hata oluştu', true); }
    }, function () {
      el.classList.remove('busy');
      flash(el, false);
      toast('Bilgisayara ulaşılamadı', true);
      setConnected(false);
    });
  }

  function flash(el, ok) {
    el.classList.remove('ok');
    el.classList.remove('err');
    void el.offsetWidth; // restart the animation
    el.classList.add(ok ? 'ok' : 'err');
    setTimeout(function () { el.classList.remove('ok'); el.classList.remove('err'); }, 1300);
  }

  // touch (iPad) and mouse (testing on the PC); emulated mouse events after a touch are ignored
  grid.addEventListener('touchstart', function (e) {
    state.lastTouch = Date.now();
    if (e.touches.length > 1) { cancelPress(); return; }
    var t = e.changedTouches[0];
    beginPress(keyFrom(e.target), t.clientX, t.clientY);
  }, { passive: true });
  grid.addEventListener('touchmove', function (e) {
    var t = e.changedTouches[0];
    movePress(t.clientX, t.clientY);
  }, { passive: true });
  grid.addEventListener('touchend', function (e) {
    state.lastTouch = Date.now();
    unlockAudio();
    autoFullscreen();
    var t = e.changedTouches[0];
    endPress(t.clientX, t.clientY);
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  grid.addEventListener('touchcancel', cancelPress);

  function fromMouse() { return Date.now() - state.lastTouch > 800; }
  grid.addEventListener('mousedown', function (e) {
    if (fromMouse() && e.button === 0) beginPress(keyFrom(e.target), e.clientX, e.clientY);
  });
  window.addEventListener('mousemove', function (e) { if (fromMouse()) movePress(e.clientX, e.clientY); });
  window.addEventListener('mouseup', function (e) { if (fromMouse()) endPress(e.clientX, e.clientY); });

  tabs.addEventListener('click', function (e) {
    var p = e.target.getAttribute && e.target.getAttribute('data-p');
    if (p !== null && p !== undefined) goToPage(Number(p) + 1);
  });

  var back = $('back');
  back.addEventListener('touchend', function (e) {
    state.lastTouch = Date.now();
    tick();
    goBack();
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  back.addEventListener('click', function () { if (fromMouse()) goBack(); });

  // ---------- full screen ----------
  // iPhone / iPad: only "Ana Ekrana Ekle" opens the panel without Safari's bars, a page cannot do it itself.
  // Android (and desktop browsers): the browser's full screen mode, on the first tap and with the button in the bar.

  var docEl = document.documentElement;
  var UA = navigator.userAgent;
  var IOS = /iPad|iPhone|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var ANDROID = /Android/i.test(UA);

  function standalone() {
    if (window.navigator.standalone === true) return true;
    return !!(window.matchMedia && (window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches));
  }
  function inFullscreen() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
  function canFullscreen() { return !IOS && !!(docEl.requestFullscreen || docEl.webkitRequestFullscreen); }

  function enterFullscreen() {
    if (!canFullscreen() || inFullscreen()) return;
    try {
      var p = docEl.requestFullscreen ? docEl.requestFullscreen({ navigationUI: 'hide' }) : docEl.webkitRequestFullscreen();
      if (p && p.then) p.then(null, function () { /* the browser said no */ });
    } catch (e) { /* not allowed here */ }
  }

  // on Android the first tap on a button also takes the panel to full screen (once: leaving it with "back" sticks)
  var autoFull = ANDROID && !standalone();
  function autoFullscreen() {
    if (!autoFull) return;
    autoFull = false;
    enterFullscreen();
  }

  var fullBtn = $('full');
  function showFullBtn() { fullBtn.hidden = !canFullscreen() || standalone() || inFullscreen(); }
  fullBtn.addEventListener('touchend', function (e) {
    state.lastTouch = Date.now();
    autoFull = false;
    enterFullscreen();
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  fullBtn.addEventListener('click', function () { if (fromMouse()) { autoFull = false; enterFullscreen(); } });
  document.addEventListener('fullscreenchange', showFullBtn);
  document.addEventListener('webkitfullscreenchange', showFullBtn);
  showFullBtn();

  var hinted = false;
  function fullscreenHint() {
    if (hinted || !IOS || standalone()) return;
    hinted = true;
    toast('Tam ekran için: Paylaş düğmesi → Ana Ekrana Ekle', false, 5000);
  }

  // no page scrolling, rubber-banding or pinch zoom
  document.addEventListener('touchmove', function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false });
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });

  // ---------- sound ----------

  // iOS lets a page play sound only after a touch ends; the first touch unlocks it
  function unlockAudio() {
    if (state.audio || !state.config || !state.config.sound) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      var ac = new AC();
      var src = ac.createBufferSource();
      src.buffer = ac.createBuffer(1, 1, 22050);
      src.connect(ac.destination);
      src.start(0);
      state.audio = ac;
    } catch (e) { state.audio = null; }
  }

  function tick() {
    var ac = state.audio;
    if (!ac || !state.config || !state.config.sound) return;
    try {
      if (ac.state === 'suspended' && ac.resume) ac.resume();
      var t = ac.currentTime;
      var o = ac.createOscillator();
      var g = ac.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(1150, t);
      o.frequency.exponentialRampToValueAtTime(620, t + 0.05);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.22, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      o.connect(g);
      g.connect(ac.destination);
      o.start(t);
      o.stop(t + 0.08);
    } catch (e) { /* no sound then */ }
  }

  // ---------- toast / notice ----------

  var toastTimer = null;
  function toast(text, isError, ms) {
    var el = $('toast');
    el.textContent = text;
    el.className = 'show' + (isError ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = isError ? 'err' : ''; }, ms || (isError ? 3500 : 2200));
  }

  function showNotice(text) {
    $('notice-text').textContent = text;
    $('notice').hidden = false;
  }
  function hideNotice() { $('notice').hidden = true; }

  // ---------- PIN screen ----------

  function showLogin(pinLength) {
    if (pinLength) state.pinLength = pinLength;
    hideNotice();
    if (state.es) { state.es.close(); state.es = null; }
    setConnected(false);
    state.pin = '';
    drawDots();
    setHint("Bilgisayardaki PIN'i gir", false);
    $('login').hidden = false;
  }

  function setHint(text, isError) {
    var h = $('login-hint');
    h.textContent = text;
    h.className = isError ? 'hint err' : 'hint';
  }

  function drawDots() {
    var box = $('pin-dots');
    box.innerHTML = '';
    var n = Math.max(state.pinLength, state.pin.length);
    for (var i = 0; i < n; i++) {
      var s = document.createElement('span');
      if (i < state.pin.length) s.className = 'on';
      box.appendChild(s);
    }
  }

  function submitPin() {
    var pin = state.pin;
    if (!pin) return;
    setHint('Kontrol ediliyor…', false);
    api('POST', '/api/login', { pin: pin }).then(function (r) {
      if (r.token) {
        state.token = r.token;
        storeSet(TOKEN_KEY, r.token);
        $('login').hidden = true;
        loadConfig();
        return;
      }
      state.pin = '';
      drawDots();
      var dots = $('pin-dots');
      dots.className = 'pin-dots';
      void dots.offsetWidth;
      dots.className = 'pin-dots shake';
      setHint(r.error || 'PIN yanlış', true);
    }, function () {
      setHint('Bilgisayara ulaşılamadı', true);
    });
  }

  function padKey(k) {
    if (k === 'del') state.pin = state.pin.slice(0, -1);
    else if (k === 'ok') { submitPin(); return; }
    else if (state.pin.length < 12) state.pin += k;
    drawDots();
    if (k !== 'del' && state.pin.length === state.pinLength) submitPin();
  }

  var pad = $('pad');
  pad.addEventListener('touchstart', function (e) {
    state.lastTouch = Date.now();
    var k = e.target.getAttribute('data-k');
    if (k) e.target.classList.add('down');
  }, { passive: true });
  pad.addEventListener('touchend', function (e) {
    state.lastTouch = Date.now();
    var k = e.target.getAttribute('data-k');
    e.target.classList.remove('down');
    if (k) padKey(k);
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  pad.addEventListener('click', function (e) {
    var k = e.target.getAttribute('data-k');
    if (k && fromMouse()) padKey(k);
  });
  document.addEventListener('keydown', function (e) {
    if ($('login').hidden) return;
    if (/^[0-9]$/.test(e.key)) padKey(e.key);
    else if (e.key === 'Backspace') padKey('del');
    else if (e.key === 'Enter') padKey('ok');
  });

  // ---------- clock, resize, wake-up ----------

  function drawClock() {
    var d = new Date();
    $('clock').textContent = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  drawClock();
  setInterval(drawClock, 10000);

  // turning the phone or tablet redraws the page (upright, a page with big buttons is laid out on its side);
  // older iOS versions can report the new size a moment after "orientationchange", hence the short wait
  var resizeTimer = null;
  function relayout() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { render(false); }, 120);
  }
  window.addEventListener('resize', relayout);
  window.addEventListener('orientationchange', relayout);

  // iOS drops the connection while the screen is off; reconnect when the panel is visible again
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) return;
    if (state.es) { state.es.close(); state.es = null; }
    setConnected(false);
    if ($('login').hidden) loadConfig();
  });

  showNotice('Bağlanılıyor…');
  loadConfig();
})();
