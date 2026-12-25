/* Control Deck panel.
 * Written in plain ES5 + Promise + fetch so it runs on Safari 12 (iPad mini 2, iOS 12):
 * no ?. / ??, no class fields, no Pointer Events (touch + mouse instead), no AbortController. */
(function () {
  'use strict';

  var TOKEN_KEY = 'control-deck-token';
  var PANEL_KEY = 'control-deck-panel'; // night screen and idle settings, for the clock while the PC is away
  var DEV_KEY = 'control-deck-device';
  var STACK_PX = 45;   // up or down on a stack: its next tile
  var HOLD_MS = 800;   // hold time for buttons with "confirm": true
  var LONG_MS = 500;   // a hold this long runs a button's "long press" action
  var MOVE_PX = 14;    // a touch that moves further is a swipe, not a press
  var SWIPE_PX = 70;
  var NIGHT_AFTER = 15;   // seconds without a touch before the night screen comes (back)
  var OFFLINE_AFTER = 12; // seconds without the PC before its clock shows
  var SEND_EVERY = 90;    // ms between values while a slider moves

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
    ctl: null,      // a finger on a slider or button inside a sound tile
    ptt: null,      // a push-to-talk button being held
    trail: [],      // names of the pages we came from into folders, for ‹ Geri
    lastActivity: Date.now(),
    lastEvent: 0,   // the last news from the PC (it says hello every 20 seconds)
    offlineSince: Date.now(),
    wakeUntil: 0,   // the PC's clock was tapped away: show the buttons for a while
    rest: '',       // '', 'night', 'dim' or 'offline': what covers the buttons now
    rule: '',       // the page a rule on the PC wants now ('': none)
    ruleBack: '',   // the page to go back to when no rule is true any more
    appVersion: ''  // the Control Deck version this panel came from; a new one reloads the panel
  };

  function $(id) { return document.getElementById(id); }
  var grid = $('grid');
  var tabs = $('tabs');

  function storeGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function storeSet(k, v) {
    try { if (v) window.localStorage.setItem(k, v); else window.localStorage.removeItem(k); } catch (e) { /* private mode */ }
  }

  // this device's own number, so that a page can be meant for it alone (Ayarlar → Cihazlar gives it a name)
  var DEV = storeGet(DEV_KEY) || '';
  if (!/^[a-z0-9]{12}$/.test(DEV)) {
    DEV = '';
    while (DEV.length < 12) DEV += Math.floor(Math.random() * 36).toString(36);
    storeSet(DEV_KEY, DEV);
    if (storeGet(DEV_KEY) !== DEV) DEV = ''; // nothing can be kept here (private mode): no number then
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
    return api('GET', '/api/config?panel=2').then(function (r) {
      if (r.status === 401) { showLogin(r.pinLength); return; }
      if (r.status !== 200 || !r.pages) {
        showNotice(r.error || 'Butonlar yüklenemedi');
        state.retryTimer = setTimeout(loadConfig, 5000);
        return;
      }
      // Control Deck was updated on the PC: load its new panel (no need to close and reopen the app)
      if (state.appVersion && r.app && r.app !== state.appVersion) { location.reload(); return; }
      if (r.app) state.appVersion = r.app;
      DeckWidgets.setClock(r.now);
      if (r.panel) { savedPanel = r.panel; storeSet(PANEL_KEY, JSON.stringify(r.panel)); }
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
      if (hasWidgets(r, true) || (r.panel && r.panel.dcbar) || (r.style && r.style.tint)) loadLive();
      drawStrip();
      followRule(r.rule || '');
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
    var es = new EventSource('/api/events?dev=' + DEV + (state.token ? '&t=' + encodeURIComponent(state.token) : ''));
    state.es = es;
    es.onopen = function () {
      state.lastEvent = Date.now();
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
    es.addEventListener('hello', function (ev) {
      var d = {};
      try { d = JSON.parse(ev.data); } catch (e) { return; }
      if (d.app && state.appVersion && d.app !== state.appVersion) location.reload();
    });
    es.addEventListener('ping', function (ev) { state.lastEvent = Date.now(); DeckWidgets.setClock(Number(ev.data)); });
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
      DeckWidgets.refresh(grid, true);
    });
    // news for one of the richer tiles (games, OBS, lyrics…)
    es.addEventListener('tile', function (ev) {
      var d = null;
      try { d = JSON.parse(ev.data); } catch (e) { return; }
      DeckWidgets.setTile(d.k, d.d);
      DeckWidgets.refreshTile(grid, d.k);
    });
    // a rule on the PC wants another page (a game opened, music plays…)
    es.addEventListener('goto', function (ev) {
      try { followRule(JSON.parse(ev.data).page || ''); } catch (e) { /* ignore */ }
    });
    // my own microphone and sound in Discord, for the strip at the bottom
    es.addEventListener('dcset', function (ev) {
      try { state.dcset = JSON.parse(ev.data); } catch (e) { return; }
      drawStrip();
    });
    // what's playing and who is in my Discord voice channel
    es.addEventListener('media', function (ev) {
      try { DeckWidgets.setLive('media', JSON.parse(ev.data)); } catch (e) { return; }
      DeckWidgets.refreshKind(grid, 'media');
      tint();
    });
    // a timer is up, or a script sent a notification
    es.addEventListener('alert', function (ev) {
      try { showAlert(JSON.parse(ev.data)); } catch (e) { /* ignore */ }
    });
    // a script asked for a page
    es.addEventListener('show', function (ev) {
      var name = '';
      try { name = JSON.parse(ev.data).page; } catch (e) { return; }
      var i = state.config ? indexOfPage(name) : -1;
      if (i < 0 || state.press || state.ctl || state.ptt) return;
      state.lastActivity = Date.now(); // stays a while before the panel rests or goes home
      showPage(i);
    });
    es.addEventListener('voice', function (ev) {
      try { DeckWidgets.setLive('voice', JSON.parse(ev.data)); } catch (e) { return; }
      DeckWidgets.refreshKind(grid, 'voice');
      drawStrip();
    });
    // sound devices and programs with their volume; how loud the microphone is
    es.addEventListener('mixer', function (ev) {
      try { DeckWidgets.setLive('mixer', JSON.parse(ev.data)); } catch (e) { return; }
      DeckWidgets.refreshKind(grid, 'mixer');
    });
    es.addEventListener('meter', function (ev) {
      try { DeckWidgets.setLive('meter', JSON.parse(ev.data)); } catch (e) { return; }
      DeckWidgets.refreshKind(grid, 'meter');
    });
    // how loud every program and speaker is right now, and the bars of the spectrum tile
    es.addEventListener('levels', function (ev) {
      try { DeckWidgets.setLive('levels', JSON.parse(ev.data)); } catch (e) { return; }
      DeckWidgets.refreshKind(grid, 'levels');
    });
    es.addEventListener('spec', function (ev) {
      try { DeckWidgets.spec(grid, JSON.parse(ev.data)); } catch (e) { /* the next one comes at once */ }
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
    if (on) state.offlineSince = 0;
    else if (state.connected || !state.offlineSince) state.offlineSince = Date.now();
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
      tabs: st.tabs !== false,
      wallpaper: st.wallpaper || '',
      wallDim: st.wallDim,
      wallBlur: st.wallBlur || 0,
      glass: typeof st.glass === 'number' ? st.glass : 100,
      font: st.font || '',
      anim: st.anim || 'zoom',
      tint: !!st.tint,
      iconBox: !!st.iconBox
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
    document.body.style.fontFamily = DeckWidgets.look.font(st);
    document.body.className = !st.wallpaper && isLight(st.background) ? 'lightbg' : ''; // dark writing on a light background
    DeckWidgets.look.wall($('wall'), st);
    tint();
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
    var base = st.iconBox ? 'ibox' : '';
    grid.className = base;
    if (animate && st.anim !== 'none') {
      void grid.offsetWidth; // starts the animation again
      grid.className = base + ' swap an-' + st.anim + (state.dir < 0 ? ' left' : '');
    }
    state.dir = 1;
    state.turned = Date.now();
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
    if (bg || st.glass < 100) el.style.backgroundColor = DeckWidgets.look.glass(bg, st);
    if (L.textColor) el.style.color = L.textColor;
    else if (bg && isLight(bg)) cls.push('light');
    if (!L.label) cls.push('nolabel');
    if (!L.icon) cls.push('noicon');
    if (b.fill && isImage) cls.push('cover');
    if (b.labelPos === 'top') cls.push('lp-top');
    if (b.textSize === 's' || b.textSize === 'l') cls.push('ts-' + b.textSize);
    if (b.iconSize === 's' || b.iconSize === 'l') cls.push('is-' + b.iconSize);
    if (b.on) cls.push('on2');
    if (b.ptt) cls.push('ptt');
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
      hold.textContent = '✋'; // a short tap says what it means
      el.appendChild(hold);
    }
    longMark(el, b);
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
    if (bg || st.glass < 100) el.style.backgroundColor = DeckWidgets.look.glass(bg, st);
    if (b.textColor) el.style.color = b.textColor;
    else if (bg && isLight(bg)) cls.push('light');
    if (b.idle) cls.push('idle');
    if (b.error) cls.push('broken');
    el.className = cls.join(' ');
    el.appendChild(DeckWidgets.create(b));
    longMark(el, b);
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

  // three dots in the corner: holding this button does something else
  function longMark(el, b) {
    if (!b.long) return;
    var m = document.createElement('div');
    m.className = 'lmark';
    m.textContent = '•••';
    el.appendChild(m);
  }

  var LIVE_TILES = { media: true, voice: true, volume: true, mixer: true, mic: true, devices: true };

  /** Info tiles that need system info (or, with live, the ones for what's playing and the voice channel). */
  function hasWidgets(cfg, live) {
    function isLive(w) { return !!LIVE_TILES[w] || !!DeckWidgets.EXT[w]; }
    function any(list) {
      for (var i = 0; i < list.length; i++) {
        var w = list[i] && list[i].widget;
        if (w && w !== 'clock' && isLive(w) === !!live) return true;
        if (list[i] && list[i].items && any(list[i].items)) return true; // inside a stack
      }
      return false;
    }
    for (var p = 0; p < cfg.pages.length; p++) if (any(cfg.pages[p].buttons)) return true;
    return false;
  }

  function loadLive() {
    DeckWidgets.setCoverBase('/api/cover?' + (state.token ? 't=' + encodeURIComponent(state.token) + '&' : ''));
    api('GET', '/api/live').then(function (r) {
      if (r.status !== 200) return;
      DeckWidgets.setLive('media', r.media);
      DeckWidgets.setLive('voice', r.voice);
      DeckWidgets.setLive('mixer', r.mixer);
      DeckWidgets.setLive('meter', r.meter);
      DeckWidgets.setTiles(r.tiles);
      state.dcset = r.dcset;
      DeckWidgets.refresh(grid);
      drawStrip();
      tint();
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
    for (var i = 0; i < pages.length; i++) if (!pages[i].hidden && forMe(pages[i])) out.push(i);
    // nothing for this device: better every page than none
    if (!out.length) for (var k = 0; k < pages.length; k++) if (!pages[k].hidden) out.push(k);
    return out;
  }

  /** Is this page for every device, for this kind of device, or for this very one? */
  function forMe(page) { return !page.on || page.on === deviceKind() || (!!DEV && page.on === 'd:' + DEV); }

  /** 'phone' or 'tablet' (anything bigger too), by the short side of the screen. */
  function deviceKind() { return Math.min(screen.width, screen.height) < 600 ? 'phone' : 'tablet'; }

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
      if (target === 'prev') state.dir = -1;
    } else if (typeof target === 'number') {
      next = target >= 1 && target <= pages.length ? target - 1 : -1;
    } else {
      var want = String(target).toLocaleLowerCase('tr').trim();
      for (var i = 0; i < pages.length; i++) if (pages[i].name.toLocaleLowerCase('tr').trim() === want) next = i;
    }
    if (next < 0) { toast('Sayfa bulunamadı: ' + target, true); return; }
    showPage(next);
  }

  function showPage(next) {
    var pages = state.config.pages;
    if (next === state.page) return;
    if (pages[next].hidden) state.trail.push(pages[state.page].name); // into a folder: remember the way back
    else state.trail = [];
    state.page = next;
    render(true);
  }

  /** A rule became true (name: its page) or none is any more (''): show that page, afterwards the one from before. */
  function followRule(name) {
    if (name === state.rule || !state.config) return;
    if (state.press || state.ctl || state.ptt) { setTimeout(function () { followRule(name); }, 400); return; } // not under a finger
    var pages = state.config.pages;
    var was = state.rule;
    state.rule = name;
    if (name) {
      var i = indexOfPage(name);
      if (i < 0 || i === state.page) return;
      if (!state.ruleBack) state.ruleBack = pages[state.page].name;
      showPage(i);
    } else {
      var back = indexOfPage(state.ruleBack);
      state.ruleBack = '';
      // moved on by hand in the meantime: stay there
      if (back >= 0 && pages[state.page].name === was) { state.trail = []; state.page = back; render(true); }
    }
  }

  function goBack() {
    var name = state.trail.pop();
    var i = indexOfPage(name);
    if (i < 0) { var list = visiblePages(); i = list.length ? list[0] : 0; state.trail = []; }
    state.page = i;
    state.dir = -1;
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

  /** A slider, mute button or device row inside a tile; with attr 'data-scroll' the list around it that scrolls. */
  function ctlFrom(node, attr) {
    while (node && node !== grid) {
      if (node.getAttribute && node.getAttribute(attr || 'data-ctl')) return node;
      node = node.parentNode;
    }
    return null;
  }

  function buttonOf(el) {
    var page = currentPage();
    var b = el && page ? page.buttons[Number(el.getAttribute('data-i'))] : null;
    var st = b && b.items ? stackIn(el) : null;
    return st && st.cur >= 0 ? b.items[st.cur] : b; // a stack: the tile that is on top
  }

  /** The stack in this square, if it is one. */
  function stackIn(el) { return el ? el.querySelector('.wdg-stack') : null; }

  /** The tile (.wdg) a slider or button belongs to: in a stack the one inside, not the stack. */
  function wdgOf(node) {
    while (node && node !== grid) {
      if (node.deckButton) return node;
      node = node.parentNode;
    }
    return null;
  }

  // touch and mouse both come here
  function touchStart(target, x, y) {
    var c = ctlFrom(target);
    var s = ctlFrom(target, 'data-scroll');
    stopGlide();
    if (c || s) beginCtl(c, x, y, s);
    else beginPress(keyFrom(target), x, y);
  }
  function touchMove(x, y) {
    if (state.ctl) moveCtl(x, y);
    else movePress(x, y);
  }
  function touchEnd(x, y) {
    if (state.ctl) endCtl(x, y);
    else endPress(x, y);
  }
  function touchCancel() {
    var c = state.ctl;
    state.ctl = null;
    if (c) {
      clearTimeout(c.timer);
      if (c.kind === 'vol') DeckWidgets.holdSlider(c.el, false);
      if (c.el) c.el.classList.remove('down');
    }
    cancelPress();
  }

  function beginPress(el, x, y) {
    cancelPress();
    var stack = stackIn(el);
    var b = buttonOf(el);
    if (b && b.idle && !b.long) b = null; // an info tile without a press action
    var p = { stack: stack, el: b ? el : null, x: x, y: y, moved: false, held: false, long: false, timer: null };
    state.press = p;
    if (!b) return;
    el.classList.add('down');
    if (b.ptt) { pttStart(el); return; }
    if (b.confirm) {
      el.classList.add('holding');
      p.timer = setTimeout(function () {
        p.held = true;
        el.classList.add('armed');
      }, HOLD_MS);
    } else if (b.long) {
      // held for half a second: the other action runs right away, without waiting for the finger to come up
      p.timer = setTimeout(function () {
        p.long = true;
        el.classList.remove('down');
        if (navigator.vibrate) navigator.vibrate(20);
        trigger(el, b, Number(el.getAttribute('data-i')), true);
      }, LONG_MS);
    }
  }

  function movePress(x, y) {
    var p = state.press;
    if (!p || p.moved || state.ptt) return; // a finger on push-to-talk may wander a little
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
    if (state.ptt) pttEnd();
    if (state.press) release(state.press);
    state.press = null;
  }

  function endPress(x, y) {
    var p = state.press;
    if (!p) return;
    state.press = null;
    release(p);
    if (state.ptt) { pttEnd(); return; }
    if (p.long) return; // the long-press action already ran
    if (swiped(x - p.x, y - p.y, p.stack)) return;
    if (p.moved || !p.el) return;
    var b = buttonOf(p.el);
    if (!b || b.idle) return;
    if (b.confirm && !p.held) { toast('Bu buton için basılı tut'); return; }
    trigger(p.el, b, Number(p.el.getAttribute('data-i')), false);
  }

  /** A finger that went sideways far enough turns the page; up or down on a stack shows its next tile. */
  function swiped(dx, dy, stack) {
    if (stack && Math.abs(dy) > STACK_PX && Math.abs(dy) > Math.abs(dx) * 1.5) {
      DeckWidgets.EXT.stack.step(stack, dy < 0 ? 1 : -1);
      return true;
    }
    if (!state.config || Math.abs(dx) <= SWIPE_PX || Math.abs(dx) <= Math.abs(dy) * 1.5) return false;
    var page = currentPage();
    if (page && page.hidden) { if (dx > 0) goBack(); } // in a folder a swipe to the right goes back
    else if (visiblePages().length > 1) goToPage(dx < 0 ? 'next' : 'prev');
    return true;
  }

  function trigger(el, b, index, long) {
    var target = long ? b.longPage : b.page;
    if (target !== undefined) { tick(); goToPage(target); return; }
    var does = long ? b.longDoes : b.does;
    if (does) { tick(); panelDo(does); return; }
    if (b.error) { flash(el, false); toast(b.error, true); return; }
    tick();
    el.classList.add('busy');
    var cfg = state.config;
    var pageIndex = state.page;
    var body = { v: cfg.v, page: pageIndex, index: index };
    if (long) body.long = true;
    var stack = stackIn(el);
    if (stack) body.sub = stack.cur;
    // a press may take a while (a Steam account switch restarts Steam): wait longer than for other requests
    api('POST', '/api/press', body, 45000).then(function (r) {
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

  // ---------- push-to-talk: the microphone is on while the finger stays on the button ----------

  function holdSend(p, what) {
    return api('POST', '/api/hold', { v: p.v, page: p.page, index: p.index, state: what }, 8000)
      .then(null, function () { return { ok: false, net: true }; });
  }

  function pttStart(el) {
    var p = { v: state.config.v, page: state.page, index: Number(el.getAttribute('data-i')), el: el, timer: null };
    state.ptt = p;
    el.classList.add('talking');
    tick();
    if (navigator.vibrate) navigator.vibrate(15);
    holdSend(p, 'down').then(function (r) {
      if (r.status === 409) { pttEnd(); loadConfig(); return; }
      if (r.ok) return;
      if (state.ptt === p) pttEnd();
      flash(el, false);
      toast(r.net ? 'Bilgisayara ulaşılamadı' : r.error || 'Bas-konuş çalışmadı', true);
    });
    // "still held": without it the PC turns the microphone back by itself after 3 seconds
    p.timer = setInterval(function () {
      holdSend(p, 'alive').then(function (r) {
        if (state.ptt !== p || r.ok) return;
        pttEnd();
        toast(r.net ? 'Bilgisayara ulaşılamadı' : 'Bas-konuş kapandı (en fazla 1 dakika)', true);
      });
    }, 1000);
  }

  function pttEnd() {
    var p = state.ptt;
    if (!p) return;
    state.ptt = null;
    clearInterval(p.timer);
    p.el.classList.remove('talking');
    p.el.classList.remove('down');
    holdSend(p, 'up');
  }

  // ---------- sound tiles: sliders, mute buttons, device rows ----------
  // The panel only says which tile, which row and the new value; what that changes is decided on the PC.

  /** el: what is touched inside the tile (or null), scroll: the list around it that a finger moves (or null). */
  function beginCtl(el, x, y, scroll) {
    cancelPress();
    var tile = keyFrom(el || scroll);
    if (!tile) return;
    var c = { el: el, tile: tile, w: wdgOf(el || scroll), kind: el ? el.getAttribute('data-ctl') : '', k: (el && el.getAttribute('data-k')) || '', x: x, y: y,
      moved: false, last: 0, sent: null, value: null, timer: null,
      scroll: scroll, sideways: !!scroll && scroll.getAttribute('data-scroll') === 'x', from: 0, scrolling: false, speed: 0, at: 0, pos: 0 };
    state.ctl = c;
    if (c.kind === 'vol') {
      DeckWidgets.holdSlider(el, true);
      slideTo(c, x, y, false);
    } else if (el) el.classList.add('down');
  }

  function moveCtl(x, y) {
    var c = state.ctl;
    if (c.kind === 'vol') { slideTo(c, x, y, false); return; }
    var dx = x - c.x, dy = y - c.y;
    if (!c.moved && (Math.abs(dx) > MOVE_PX || Math.abs(dy) > MOVE_PX)) {
      c.moved = true;
      if (c.el) c.el.classList.remove('down');
      if (c.scroll && Math.abs(dx) > Math.abs(dy) === c.sideways) {
        c.scrolling = true;
        c.from = (c.sideways ? c.scroll.scrollLeft : c.scroll.scrollTop) + (c.sideways ? dx : dy);
      }
    }
    if (!c.scrolling) return;
    var d = c.sideways ? dx : dy;
    var now = Date.now();
    if (c.at && now > c.at) c.speed = 0.6 * c.speed + 0.4 * (c.pos - d) / (now - c.at); // px per ms
    c.at = now;
    c.pos = d;
    scrollBy(c.scroll, c.sideways, c.from - d);
  }

  function scrollBy(el, sideways, to) {
    if (sideways) el.scrollLeft = to;
    else el.scrollTop = to;
    if (el.onscrolled) el.onscrolled();
  }

  // a list keeps gliding for a moment after a quick flick, like everything else on a phone
  var glide = null;
  function stopGlide() { if (glide) { window.cancelAnimationFrame(glide); glide = null; } }
  function startGlide(c) {
    if (Date.now() - c.at > 80 || Math.abs(c.speed) < 0.15) return;
    var v = c.speed, last = Date.now();
    var step = function () {
      var now = Date.now(), dt = Math.min(40, now - last);
      last = now;
      v *= Math.pow(0.996, dt);
      scrollBy(c.scroll, c.sideways, (c.sideways ? c.scroll.scrollLeft : c.scroll.scrollTop) + v * dt);
      glide = Math.abs(v) > 0.03 ? window.requestAnimationFrame(step) : null;
    };
    glide = window.requestAnimationFrame(step);
  }

  function endCtl(x, y) {
    var c = state.ctl;
    state.ctl = null;
    if (c.kind === 'vol') {
      slideTo(c, x, y, true);
      DeckWidgets.holdSlider(c.el, false);
      return;
    }
    if (c.el) c.el.classList.remove('down');
    if (c.scrolling) { startGlide(c); return; }
    if (c.moved) { swiped(x - c.x, y - c.y, stackIn(c.tile)); return; }
    if (!c.el) return;
    tick();
    // stopping a stream or a recording: only with a second tap
    var sure = c.el.getAttribute('data-sure');
    if (sure && !c.el.classList.contains('sure')) {
      c.el.classList.add('sure');
      setTimeout(function () { c.el.classList.remove('sure'); }, 3000);
      toast(sure);
      return;
    }
    c.el.classList.remove('sure');
    sendCtl(c, c.kind, c.el.getAttribute('data-v'));
  }

  /** The finger at (x, y) on a slider: the value right under it (from the bottom or from the left). */
  function slideTo(c, x, y, final) {
    var r = c.el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    var vertical = (' ' + c.el.className + ' ').indexOf(' v ') >= 0;
    var f = vertical ? (r.bottom - y) / r.height : (x - r.left) / r.width;
    var p = Math.max(0, Math.min(1, f)) * 100;
    // most sliders send whole percents all along; the song's position is finer and only sent when the finger comes up
    var op = c.el.getAttribute('data-op') || 'vol';
    var v = op === 'pos' ? Math.round(p * 10) : Math.round(p);
    c.value = v;
    DeckWidgets.showSlider(c.el, op === 'pos' ? p : v);
    var w = c.w;
    if (op === 'here') { DeckWidgets.EXT[w.deckButton.widget].local(w, 'here', null, v); return; } // only on this device
    if (w) DeckWidgets.draw(w); // the number on the tile follows the finger
    clearTimeout(c.timer);
    if (op === 'pos') { if (final) sendCtl(c, op, v); return; }
    if (v === c.sent) return;
    var now = Date.now();
    if (final || now - c.last >= SEND_EVERY) {
      c.last = now;
      c.sent = v;
      sendCtl(c, 'vol', v);
    } else {
      c.timer = setTimeout(function () {
        if (c.value === c.sent) return;
        c.last = Date.now();
        c.sent = c.value;
        sendCtl(c, 'vol', c.value);
      }, SEND_EVERY - (now - c.last));
    }
  }

  function sendCtl(c, op, value) {
    var w = c.w;
    var def = w && DeckWidgets.EXT[w.deckButton.widget];
    if (op === 'local') { // something the panel does itself: a text box, another month
      var to = whereIs(w);
      if (def && def.local) def.local(w, c.k, { ask: ask, send: function (o, k, v) { return sendTo(to, o, k, v); } });
      return;
    }
    sendTo(whereIs(w), op, c.k, value).then(function (r) { if (r.ok && def && def.sent) def.sent(w); });
  }

  /** Which tile this is, so a message to it still finds it after the buttons were edited or the page was left. */
  function whereIs(w) {
    return { v: state.config.v, page: state.page, index: Number(keyFrom(w).getAttribute('data-i')), sub: w.subNo, tk: w.tk };
  }

  function sendTo(to, op, key, value, again) {
    return api('POST', '/api/control', { v: to.v, page: to.page, index: to.index, sub: to.sub, op: op, key: key, value: value }, 15000).then(function (r) {
      if (r.status === 401) { showLogin(); return r; }
      if (r.status === 409) { // the buttons changed meanwhile: get them, then once more if the tile is still there
        return loadConfig().then(function () {
          var page = state.config.pages[to.page];
          var b = page && page.buttons[to.index];
          if (b && b.items && to.sub !== undefined) b = b.items[to.sub];
          if (again || !to.tk || !b || b.tk !== to.tk) return r;
          to.v = state.config.v;
          return sendTo(to, op, key, value, true);
        });
      }
      if (!r.ok) toast(r.error || 'Bir hata oluştu', true);
      else if (r.note) toast(r.note);
      return r;
    }, function () {
      toast('Bilgisayara ulaşılamadı', true);
      setConnected(false);
      return { ok: false };
    });
  }

  // for tiles that follow the finger themselves (the trackpad in pc.js)
  window.DeckPanel = {
    send: function (w, op, key, value) {
      if (!state.config || !keyFrom(w)) return Promise.resolve({ ok: false });
      return sendTo(whereIs(w), op, key, value);
    },
    // an add-on's questions: a refusal is the add-on's business, no red message for it
    ask: function (w, op, value) {
      if (!state.config || !keyFrom(w)) return Promise.resolve({ ok: false });
      var to = whereIs(w);
      return api('POST', '/api/control', { v: to.v, page: to.page, index: to.index, sub: to.sub, op: op, key: '', value: value }, 20000);
    },
    write: function (o, done) { ask(o, done); }, // the text box
    seen: function () { return !state.rest && $('login').hidden; }, // the buttons are on the screen
    awake: function () { state.lastTouch = Date.now(); },
    tick: function () { state.lastTouch = Date.now(); unlockAudio(); tick(); },
    buzz: function () { if (navigator.vibrate) navigator.vibrate(20); }
  };

  DeckWidgets.ui.addonAsk = window.DeckPanel.ask;

  // ---------- typing: a box at the top of the screen, above the on-screen keyboard ----------

  var asking = null;

  /** o: { title, value, placeholder, ok, alt: text of a second button, stay: keep open after sending }; done(text, second). */
  function ask(o, done) {
    asking = { o: o, done: done, busy: false };
    setText($('ask-title'), o.title || '');
    var t = $('ask-text');
    t.value = o.value || '';
    t.placeholder = o.placeholder || '';
    setText($('ask-ok'), o.ok || 'Tamam');
    setText($('ask-no'), o.stay ? 'Kapat' : 'Vazgeç');
    $('ask-alt').hidden = !o.alt;
    setText($('ask-alt'), o.alt || '');
    $('ask').hidden = false;
    t.focus(); // right away: iOS opens its keyboard only while the tap is being handled
  }

  function askClose() {
    asking = null;
    $('ask').hidden = true;
    $('ask-text').blur();
    window.scrollTo(0, 0); // iOS may leave the page pushed up by its keyboard
  }

  $('ask').addEventListener('click', function (e) {
    var id = e.target.id;
    var a = asking;
    if (!a) return;
    if (id === 'ask' || id === 'ask-no') { if (id === 'ask-no' || !$('ask-text').value) askClose(); return; } // a tap beside the box never throws text away
    if ((id !== 'ask-ok' && id !== 'ask-alt') || a.busy) return;
    var t = $('ask-text');
    a.busy = true;
    if (a.o.stay) t.focus();
    Promise.resolve(a.done(t.value, id === 'ask-alt')).then(function (r) {
      a.busy = false;
      if (asking !== a || (r && !r.ok)) return; // not sent: the text stays
      if (a.o.stay) t.value = '';
      else askClose();
    });
  });
  $('ask-text').addEventListener('input', activity);

  // ---------- things the panel does itself: light, all pages at once, dark ----------

  var lightTimer = null;
  function panelDo(what) {
    if (what.do === 'light') {
      $('light').hidden = false;
      clearTimeout(lightTimer);
      lightTimer = setTimeout(function () { $('light').hidden = true; }, (what.min || 5) * 60000);
    } else if (what.do === 'dark') {
      state.dark = true;
      restTick();
    } else overview();
  }
  $('light').addEventListener('click', function () { $('light').hidden = true; });

  /** Every page as a small picture; a tap opens it. */
  function overview() {
    var cfg = state.config;
    var box = $('over-list');
    var list = visiblePages();
    var st = styleOf(cfg);
    box.innerHTML = '';
    for (var i = 0; i < list.length; i++) {
      var page = cfg.pages[list[i]];
      var card = document.createElement('div');
      card.className = 'ov' + (list[i] === state.page ? ' on' : '');
      card.setAttribute('data-p', String(list[i]));
      var mini = document.createElement('div');
      mini.className = 'ov-grid';
      var L = DeckWidgets.layout(page.buttons, cfg.grid.columns, cfg.grid.rows);
      mini.style.gridTemplateColumns = 'repeat(' + L.cols + ', minmax(0, 1fr))';
      mini.style.gridTemplateRows = 'repeat(' + L.rows + ', minmax(0, 1fr))';
      for (var k = 0; k < L.items.length; k++) {
        var b = L.items[k].b;
        if (!b) continue;
        var c = document.createElement('i');
        var look = lookOf(b);
        var icon = look.icon || (b.widget && (DeckWidgets.TYPES[b.widget] || {}).icon) || '';
        c.style.backgroundColor = look.color || st.keyColor || '#2b3040';
        if (IMAGE.test(icon)) c.style.backgroundImage = 'url("/icons/' + icon.split('/').map(encodeURIComponent).join('/') + '")';
        else c.textContent = icon;
        DeckWidgets.place(c, L.items[k]);
        mini.appendChild(c);
      }
      card.appendChild(mini);
      var name = document.createElement('b');
      name.textContent = page.name;
      card.appendChild(name);
      box.appendChild(card);
    }
    $('over').hidden = false;
  }
  $('over').addEventListener('click', function (e) {
    var n = e.target;
    while (n && n !== this && !n.getAttribute('data-p')) n = n.parentNode;
    $('over').hidden = true;
    if (n && n !== this) goToPage(Number(n.getAttribute('data-p')) + 1);
  });
  $('title').addEventListener('click', function () { if (state.config && visiblePages().length > 1) overview(); });

  // ---------- the colour of the song's cover behind the buttons ----------

  function tint() {
    var el = $('tint');
    var m = DeckWidgets.ui.live.media;
    var id = state.config && styleOf(state.config).tint && m && !m.none ? m.cover || 0 : 0;
    if (id === (state.tintId || 0)) return;
    state.tintId = id;
    if (!id) { el.style.opacity = '0'; return; }
    var img = new Image();
    img.onload = function () {
      if (state.tintId !== id) return;
      try {
        var c = document.createElement('canvas');
        c.width = c.height = 24;
        var x = c.getContext('2d');
        x.drawImage(img, 0, 0, 24, 24);
        var p = x.getImageData(0, 0, 24, 24).data;
        var r = 0, g = 0, b = 0, all = 0;
        for (var i = 0; i < p.length; i += 4) {
          // lively colours count more than grey, black and white
          var k = Math.max(p[i], p[i + 1], p[i + 2]) - Math.min(p[i], p[i + 1], p[i + 2]) + 8;
          r += p[i] * k; g += p[i + 1] * k; b += p[i + 2] * k; all += k;
        }
        var rgb = Math.round(r / all) + ',' + Math.round(g / all) + ',' + Math.round(b / all);
        el.style.background = 'linear-gradient(160deg, rgba(' + rgb + ',.75), rgba(' + rgb + ',.18))';
        el.style.opacity = '1';
      } catch (e) { el.style.opacity = '0'; }
    };
    img.src = DeckWidgets.ui.coverUrl(id);
  }

  // ---------- alerts: a timer is up, a script sent something ----------

  var ringing = null;

  function showAlert(a) {
    var box = $('alerts');
    while (box.childNodes.length > 2) closeAlert(box.firstChild);
    var c = document.createElement('div');
    c.className = 'al' + (a.sound === 'alarm' ? ' ring' : '');
    if (a.color) c.style.borderLeftColor = a.color;
    var i = document.createElement('i');
    i.textContent = a.icon || '🔔';
    c.appendChild(i);
    var t = document.createElement('div');
    if (a.title) { var h = document.createElement('b'); h.textContent = a.title; t.appendChild(h); }
    if (a.text) { var s = document.createElement('span'); s.textContent = a.text; t.appendChild(s); }
    c.appendChild(t);
    box.appendChild(c);
    // an alarm rings until it is tapped away, at most a minute
    setTimeout(function () { closeAlert(c); }, a.sound === 'alarm' ? 60000 : 9000);
    if (a.sound === 'alarm') {
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
      beeps(true);
      if (!ringing) ringing = setInterval(function () { beeps(true); }, 1600);
    } else if (a.sound) beeps(false);
  }

  function closeAlert(c) {
    if (c.parentNode) c.parentNode.removeChild(c);
    if (ringing && !$('alerts').querySelector('.ring')) { clearInterval(ringing); ringing = null; }
  }
  $('alerts').addEventListener('click', function (e) {
    var n = e.target;
    while (n && n.parentNode !== this) n = n.parentNode;
    if (n) closeAlert(n);
  });

  function beeps(alarm) {
    var ac = state.audio;
    if (!ac) return; // the panel was not touched yet: the browser allows no sound
    try {
      if (ac.state === 'suspended' && ac.resume) ac.resume();
      var notes = alarm ? [[880, 0], [880, 0.2], [1175, 0.4], [1175, 0.6]] : [[880, 0], [1320, 0.14]];
      for (var i = 0; i < notes.length; i++) {
        var t = ac.currentTime + 0.02 + notes[i][1];
        var o = ac.createOscillator();
        var g = ac.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(notes[i][0], t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(alarm ? 0.5 : 0.3, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + (alarm ? 0.16 : 0.4));
        o.connect(g);
        g.connect(ac.destination);
        o.start(t);
        o.stop(t + 0.45);
      }
    } catch (e) { /* no sound then */ }
  }

  // ---------- the Discord strip: who is in my voice channel, mute, deafen, leave ----------

  var strip = $('strip');
  function drawStrip() {
    var on = !!(state.config && state.config.panel && state.config.panel.dcbar);
    var v = DeckWidgets.ui.live.voice;
    var show = on && !!v && v.state === 'in';
    if (strip.hidden === show) { strip.hidden = !show; sizeKeys(); }
    if (!show) return;
    var set = state.dcset || {};
    setText($('strip-name'), v.channel || 'Ses kanalı');
    var who = $('strip-who');
    var list = v.members || [];
    who.innerHTML = '';
    for (var i = 0; i < list.length && i < 12; i++) {
      var img = document.createElement('img');
      img.src = list[i].avatar;
      img.alt = '';
      if (list[i].speaking) img.className = 'talk';
      who.appendChild(img);
    }
    if (list.length > 12) {
      var more = document.createElement('span');
      more.textContent = '+' + (list.length - 12);
      who.appendChild(more);
    }
    $('strip-mute').className = 'sb' + (set.mute || set.deaf ? ' red' : '');
    setText($('strip-mute'), set.mute || set.deaf ? '🔇' : '🎙️');
    $('strip-deaf').className = 'sb' + (set.deaf ? ' red' : '');
    setText($('strip-deaf'), set.deaf ? '🔕' : '🎧');
  }
  function stripTap(e) {
    var what = e.target.getAttribute && e.target.getAttribute('data-s');
    if (!what || !state.config) return;
    tick();
    api('POST', '/api/control', { v: state.config.v, strip: what }, 15000).then(function (r) {
      if (!r.ok) toast(r.error || 'Bir hata oluştu', true);
    }, function () { toast('Bilgisayara ulaşılamadı', true); });
  }
  strip.addEventListener('touchend', function (e) {
    state.lastTouch = Date.now();
    stripTap(e);
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  strip.addEventListener('click', function (e) { if (fromMouse()) stripTap(e); });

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
    if (e.touches.length > 1) { touchCancel(); return; }
    var t = e.changedTouches[0];
    touchStart(e.target, t.clientX, t.clientY);
  }, { passive: true });
  grid.addEventListener('touchmove', function (e) {
    var t = e.changedTouches[0];
    touchMove(t.clientX, t.clientY);
  }, { passive: true });
  grid.addEventListener('touchend', function (e) {
    state.lastTouch = Date.now();
    unlockAudio();
    autoFullscreen();
    var t = e.changedTouches[0];
    touchEnd(t.clientX, t.clientY);
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  grid.addEventListener('touchcancel', touchCancel);

  function fromMouse() { return Date.now() - state.lastTouch > 800; }
  grid.addEventListener('mousedown', function (e) {
    if (fromMouse() && e.button === 0) touchStart(e.target, e.clientX, e.clientY);
  });
  window.addEventListener('mousemove', function (e) { if (fromMouse() && (state.press || state.ctl)) touchMove(e.clientX, e.clientY); });
  window.addEventListener('mouseup', function (e) { if (fromMouse()) touchEnd(e.clientX, e.clientY); });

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
  // (except inside the text box and the list of pages, which scroll by themselves)
  document.addEventListener('touchmove', function (e) {
    var n = e.target;
    while (n && n !== document) {
      if (n.getAttribute && n.getAttribute('data-free') && n.scrollHeight > n.clientHeight) return;
      n = n.parentNode;
    }
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });

  // ---------- sound ----------

  // iOS lets a page play sound only after a touch ends; the first touch unlocks it
  function unlockAudio() {
    if (state.audio) return;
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

  // ---------- resting: night screen, dimming, back to the first page, a clock while the PC is away ----------

  var savedPanel = readPanel();
  function readPanel() {
    try { return JSON.parse(storeGet(PANEL_KEY) || 'null'); } catch (e) { return null; }
  }
  function panelOpts() { return (state.config && state.config.panel) || savedPanel; }

  function minutesOf(t) { var p = String(t || '0:0').split(':'); return Number(p[0]) * 60 + Number(p[1]); }

  /** Is it night by the settings (from 23:00 to 07:00 goes over midnight)? */
  function inNight(n, d) {
    if (!n || !n.on) return false;
    var now = d.getHours() * 60 + d.getMinutes(), from = minutesOf(n.from), to = minutesOf(n.to);
    if (from === to) return true;
    return from < to ? now >= from && now < to : now >= from || now < to;
  }

  var CLOCK_COLORS = { warm: '#ffb066', white: '#f4f6fa', red: '#ff5c50' };

  function two(n) { return ('0' + n).slice(-2); }
  function setText(el, t) { if (el.textContent !== t) el.textContent = t; }

  function restTick() {
    var o = panelOpts();
    var now = Date.now();
    var d = new Date();
    var idle = (now - state.lastActivity) / 1000;
    // a connection that went quiet (the Wi-Fi went away): the PC says hello every 20 seconds
    if (state.es && state.connected && state.lastEvent && now - state.lastEvent > 50000) {
      state.es.close();
      state.es = null;
      setConnected(false);
      loadConfig();
    }
    var mode = '';
    if (o) {
      var away = !state.connected && state.offlineSince && now - state.offlineSince > OFFLINE_AFTER * 1000;
      if (away && o.offlineClock !== false && $('login').hidden && now > state.wakeUntil) mode = 'offline';
      else if (state.config && inNight(o.night, d) && idle > NIGHT_AFTER) mode = 'night';
      else if (state.config && o.idleDim > 0 && idle > o.idleDim * 60) mode = 'dim';
      if (state.config && !asking && $('over').hidden && !(!mode && takeTurns(o, idle, now)) && o.idleHome > 0 && idle > o.idleHome) goHome();
    }
    if (state.dark && !mode) mode = 'dim';
    showRest(mode, o || {}, d);
  }

  /** Pages marked "takes turns" follow each other while nobody touches the panel; true when that is going on. */
  function takeTurns(o, idle, now) {
    if (!(o.rotate > 0) || state.rule || idle < Math.max(10, o.rotate)) return false;
    var pages = state.config.pages;
    var list = [];
    for (var i = 0; i < pages.length; i++) if (pages[i].rotate && forMe(pages[i])) list.push(i);
    if (list.length < 2) return false;
    if (now - state.turned < o.rotate * 1000 || state.press || state.ctl || state.ptt) return true;
    state.trail = [];
    state.page = list[(list.indexOf(state.page) + 1) % list.length];
    render(true);
    return true;
  }

  /** Nobody touched the panel for a while: back to the first page (unless this page should stay). */
  function goHome() {
    var list = visiblePages();
    var page = currentPage();
    if (!list.length || (page && page.stay)) return;
    if (state.press || state.ctl || state.ptt) return;
    var home = state.rule ? indexOfPage(state.rule) : -1; // while a rule is true its page is the home
    if (home < 0) home = list[0];
    if (state.page === home) return;
    state.trail = [];
    state.page = home;
    render(true);
  }

  function showRest(mode, o, d) {
    var el = $('rest');
    if (mode !== state.rest) {
      state.rest = mode;
      el.className = mode;
      el.hidden = !mode;
      if (mode) DeckWidgets.closeBig();
    }
    if (!mode || mode === 'dim') return;
    var n = o.night || {};
    var night = mode === 'night' || inNight(n, d);
    var face = $('rest-face');
    face.style.color = night ? CLOCK_COLORS[n.clock] || CLOCK_COLORS.warm : CLOCK_COLORS.white;
    face.style.opacity = String(night ? Math.max(0.1, (n.bright || 60) / 100) : 0.85);
    // moves a few pixels every minute, so a phone's OLED screen does not keep the clock burnt in
    var m = d.getMinutes();
    var shift = 'translate(' + ((m % 7) - 3) * 5 + 'px,' + ((m % 5) - 2) * 5 + 'px)';
    face.style.webkitTransform = shift;
    face.style.transform = shift;
    setText($('rest-clock'), two(d.getHours()) + ':' + two(m));
    setText($('rest-date'), DeckWidgets.dateText(d));
    setText($('rest-note'), mode === 'offline' ? 'Bilgisayara ulaşılamıyor · yeniden bağlanılıyor…' : '');
  }

  // a tap wakes the panel up; it never presses the button under the finger
  var restEl = $('rest');
  function wake(e) {
    state.lastActivity = Date.now();
    state.dark = false;
    if (state.rest === 'offline') { state.wakeUntil = Date.now() + 15000; loadConfig(); }
    showRest('', {}, new Date());
    if (e && e.cancelable) e.preventDefault();
  }
  restEl.addEventListener('touchstart', function (e) {
    state.lastTouch = Date.now();
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  restEl.addEventListener('touchend', function (e) { state.lastTouch = Date.now(); wake(e); }, { passive: false });
  restEl.addEventListener('mousedown', function (e) { if (fromMouse()) wake(e); });

  function activity() { state.lastActivity = Date.now(); }
  document.addEventListener('touchstart', activity, { capture: true, passive: true });
  document.addEventListener('mousedown', activity, true);
  document.addEventListener('keydown', activity, true);
  setInterval(restTick, 1000);

  // ---------- an experiment: the screen stays on ----------
  // Old iPads know no other way: while a film with sound plays the screen does not go off. This one is black and silent,
  // one pixel big. iOS lets it start only from a touch; "loop" would make iOS ignore it, so it jumps back by itself.

  var film = null;
  function keepAwake() {
    var o = panelOpts();
    var want = !!(o && o.awake) && !document.hidden && $('login').hidden;
    if (!want) { if (film) { film.pause(); film = null; } return; }
    if (film && !film.paused) return;
    if (!window.DECK_AWAKE) {
      if (!document.getElementById('awake-js')) {
        var s = document.createElement('script');
        s.id = 'awake-js';
        s.src = 'awake.js';
        document.body.appendChild(s);
      }
      return; // the next touch starts it
    }
    if (!film) {
      film = document.createElement('video');
      film.setAttribute('playsinline', '');
      film.setAttribute('webkit-playsinline', '');
      film.title = 'Control Deck';
      film.src = window.DECK_AWAKE;
      film.addEventListener('timeupdate', function () { if (this.currentTime > 7) this.currentTime = Math.random(); });
    }
    var p = film.play();
    if (p && p['catch']) p['catch'](function () { /* not from a touch: the next one */ });
  }
  document.addEventListener('touchend', keepAwake, { capture: true, passive: true });
  document.addEventListener('click', keepAwake, true);
  setInterval(function () { if (film || (panelOpts() || {}).awake) keepAwake(); }, 20000);

  // ---------- clock, resize, wake-up ----------

  function drawClock() {
    var d = new Date();
    $('clock').textContent = two(d.getHours()) + ':' + two(d.getMinutes());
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
    if (document.hidden) { if (state.ptt) pttEnd(); return; }
    if (state.es) { state.es.close(); state.es = null; }
    setConnected(false);
    if ($('login').hidden) loadConfig();
  });

  showNotice('Bağlanılıyor…');
  loadConfig();
})();
