'use strict';
// Control Deck desktop app: runs the deck server, shows the editor in its own window and lives in the tray.
const { app, BrowserWindow, Tray, Menu, nativeImage, shell, dialog, ipcMain, Notification, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const ICON = path.join(ROOT, 'build', 'icon.png');
const TRAY_ICON = path.join(ROOT, 'build', 'tray.png');
const startHidden = process.argv.includes('--hidden');

// DECK_DATA runs a separate copy (tests): its own data, no Windows autostart, no clash with the real app
const SEPARATE_DATA = process.env.DECK_DATA || '';

// Chromium's own files go to a subfolder, so %APPDATA%\Control Deck shows only the deck's files
app.setPath('userData', path.join(SEPARATE_DATA || path.join(app.getPath('appData'), 'Control Deck'), 'uygulama'));
app.setAppUserModelId('com.control.deck');

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let deck = null;
  let player = null;
  let win = null;
  let tray = null;
  let quitting = false;
  let flushed = false;
  let hiddenNoticeShown = false;
  let update = { state: app.isPackaged ? 'idle' : 'dev' };
  let updater = null;

  const prefsFile = () => path.join(app.getPath('userData'), 'tercihler.json');
  function readPrefs() { try { return JSON.parse(fs.readFileSync(prefsFile(), 'utf8')); } catch (e) { return {}; } }
  function writePrefs(p) { try { fs.writeFileSync(prefsFile(), JSON.stringify(p, null, 2)); } catch (e) { /* not important */ } }

  // ---------- start with Windows ----------

  function loginOptions() {
    return app.isPackaged
      ? { path: process.execPath, args: ['--hidden'] }
      : { path: process.execPath, args: [ROOT, '--hidden'] };
  }
  const getAutostart = () => app.getLoginItemSettings(loginOptions()).openAtLogin;
  function setAutostart(on) {
    app.setLoginItemSettings(Object.assign({ openAtLogin: !!on }, loginOptions()));
    refreshTray();
    return getAutostart();
  }

  // ---------- window ----------

  function createWindow() {
    win = new BrowserWindow({
      width: 1360,
      height: 880,
      minWidth: 1000,
      minHeight: 660,
      show: false,
      title: 'Control Deck',
      icon: ICON,
      backgroundColor: '#0f1115',
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: '#14171d', symbolColor: '#c9d1e0', height: 52 },
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        spellcheck: false,
      },
    });
    const base = deck.info().local;
    win.loadURL(base + '/editor/');
    win.once('ready-to-show', () => { if (!startHidden || win.__wanted) win.show(); });

    // links to other sites open in the normal browser; this window only shows the editor
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
      return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (e, url) => {
      if (!url.startsWith(base + '/editor')) {
        e.preventDefault();
        if (/^https?:\/\//i.test(url)) shell.openExternal(url);
      }
    });
    win.webContents.on('will-prevent-unload', (e) => e.preventDefault()); // the editor saves by itself
    win.webContents.on('before-input-event', (e, input) => {
      if (input.type === 'keyDown' && input.key === 'F12' && !app.isPackaged) win.webContents.toggleDevTools();
    });

    win.on('close', (e) => {
      if (quitting) return;
      e.preventDefault();
      win.hide();
      if (!hiddenNoticeShown && Notification.isSupported()) {
        hiddenNoticeShown = true;
        new Notification({ title: 'Control Deck arka planda çalışıyor', body: 'Telefondaki ve tabletteki butonlar çalışmaya devam eder. Kapatmak için sağ alttaki simgeye sağ tıkla → Çıkış.', icon: ICON }).show();
      }
    });

    if (process.env.DECK_SHOT) selfShot(process.env.DECK_SHOT);
  }

  /** Test aid: DECK_SHOT=<file.png> saves a picture of the window once it has drawn, then quits. */
  function selfShot(file) {
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      const img = await win.webContents.capturePage();
      fs.writeFileSync(file, img.toPNG());
      quitting = true;
      app.quit();
    }, Number(process.env.DECK_SHOT_DELAY || 2500)));
  }

  function showWindow() {
    if (!win) return;
    win.__wanted = true;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }

  // ---------- tray ----------

  function refreshTray() {
    if (!tray) return;
    const i = deck.info();
    const first = i.urls[0];
    const items = [
      { label: 'Control Deck\'i aç', click: showWindow },
      { type: 'separator' },
      { label: first ? `Panel adresi: ${first.url.replace('http://', '')}` : 'Sadece bu bilgisayardan erişilebilir', enabled: !!first, click: () => first && clipboard.writeText(first.url) },
      { label: `PIN: ${i.pin}`, enabled: false },
      { label: i.clients ? `${i.clients} cihaz bağlı` : 'Bağlı cihaz yok', enabled: false },
      ...(i.gone.length ? [{ label: `🖥️ Tabletteki pencereyi geri getir (${i.gone.join(', ')})`, click: () => deck.bringHome().catch(() => {}) }] : []),
      { type: 'separator' },
      { label: 'Windows açılınca başlat', type: 'checkbox', checked: getAutostart(), click: (item) => setAutostart(item.checked) },
    ];
    if (update.state === 'ready') items.push({ label: `Güncellemeyi kur (${update.version}) ve yeniden başlat`, click: installUpdate });
    else if (app.isPackaged) items.push({ label: 'Güncellemeleri denetle', click: () => checkUpdate(true) });
    items.push({ type: 'separator' }, { label: 'Çıkış', click: quit });
    tray.setContextMenu(Menu.buildFromTemplate(items));
    tray.setToolTip(`Control Deck · ${i.clients ? i.clients + ' cihaz bağlı' : 'bağlı cihaz yok'}`);
  }

  function createTray() {
    let img = nativeImage.createFromPath(fs.existsSync(TRAY_ICON) ? TRAY_ICON : ICON);
    if (!img.isEmpty()) img = img.resize({ width: 16, height: 16, quality: 'best' });
    tray = new Tray(img);
    tray.on('click', showWindow);
    tray.on('double-click', showWindow);
    refreshTray();
  }

  // ---------- updates (GitHub Releases) ----------

  function setUpdate(next) {
    update = Object.assign({}, next);
    refreshTray();
    if (win && !win.isDestroyed()) win.webContents.send('deck:update', update);
  }

  function setupUpdater() {
    if (!app.isPackaged) return;
    try { updater = require('electron-updater').autoUpdater; } catch (e) { setUpdate({ state: 'error', message: e.message }); return; }
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = true;
    updater.on('checking-for-update', () => setUpdate({ state: 'checking' }));
    updater.on('update-not-available', () => setUpdate({ state: 'latest', checkedAt: Date.now() }));
    updater.on('update-available', (info) => setUpdate({ state: 'downloading', version: info.version, percent: 0 }));
    updater.on('download-progress', (p) => setUpdate({ state: 'downloading', version: update.version, percent: Math.round(p.percent || 0) }));
    updater.on('update-downloaded', (info) => {
      setUpdate({ state: 'ready', version: info.version });
      if (Notification.isSupported()) {
        const n = new Notification({ title: `Control Deck ${info.version} hazır`, body: 'Kurmak için tıkla (uygulama birkaç saniyeliğine kapanıp açılır).', icon: ICON });
        n.on('click', installUpdate);
        n.show();
      }
    });
    updater.on('error', (e) => setUpdate({ state: 'error', message: String((e && e.message) || e).split('\n')[0] }));
    setTimeout(() => checkUpdate(false), 8000);
    setInterval(() => checkUpdate(false), 6 * 60 * 60 * 1000).unref();
  }

  function checkUpdate(manual) {
    if (!updater) { if (manual) setUpdate({ state: 'dev' }); return; }
    if (update.state === 'downloading' || update.state === 'ready') return;
    updater.checkForUpdates().catch((e) => setUpdate({ state: 'error', message: String(e.message || e).split('\n')[0] }));
  }

  async function installUpdate() {
    if (!updater || update.state !== 'ready') return;
    await flushEditor();
    quitting = true;
    updater.quitAndInstall(true, true);
  }

  // ---------- quitting ----------

  /** Lets the editor save a change it is still holding before the app closes. */
  async function flushEditor() {
    if (flushed) return;
    flushed = true;
    if (!win || win.isDestroyed()) return;
    try {
      await Promise.race([
        win.webContents.executeJavaScript('window.__deckFlush ? window.__deckFlush() : null'),
        new Promise((r) => setTimeout(r, 3000)),
      ]);
    } catch (e) { /* page not ready */ }
  }

  async function quit() {
    await flushEditor();
    quitting = true;
    app.quit();
  }

  app.on('before-quit', (e) => {
    if (flushed) { quitting = true; return; }
    e.preventDefault();
    quit();
  });

  // closes the keyboard helper and the server; the updater may still run its installer on "quit"
  app.on('will-quit', () => { if (player) player.close(); if (deck) deck.stop(); });

  app.on('second-instance', showWindow);
  app.on('window-all-closed', () => { /* keep running in the tray */ });

  // ---------- messages from the editor page ----------

  function fromEditor(e) {
    const url = (e.senderFrame && e.senderFrame.url) || '';
    return deck && url.startsWith(deck.info().local + '/editor');
  }

  function handle(name, fn) {
    ipcMain.handle(name, (e, ...args) => {
      if (!fromEditor(e)) throw new Error('İzin verilmiyor');
      return fn(...args);
    });
  }

  handle('deck:info', () => ({ version: app.getVersion(), packaged: app.isPackaged, autostart: getAutostart(), update }));
  handle('deck:autostart', (on) => setAutostart(on));
  handle('deck:check-update', () => { checkUpdate(true); return update; });
  handle('deck:install-update', () => installUpdate());
  handle('deck:relaunch', async () => {
    await flushEditor();
    app.relaunch({ args: process.argv.slice(1).filter((a) => a !== '--hidden') });
    quitting = true;
    app.quit();
  });
  handle('deck:open-data', () => shell.openPath(deck.dataDir));

  // ---------- start ----------

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    try {
      const { createDeck } = require('../lib/deck');
      const { Player } = require('./player');
      const { Capture } = require('./capture');
      player = new Player();
      deck = createDeck({ dataDir: SEPARATE_DATA || undefined, player, capture: new Capture() });
      await deck.start();
    } catch (e) {
      dialog.showErrorBox('Control Deck başlatılamadı', e.message);
      app.exit(1);
      return;
    }
    deck.events.on('clients', refreshTray);
    deck.events.on('settings', refreshTray);

    // the installed app starts with Windows unless the user turned that off
    const prefs = readPrefs();
    if (app.isPackaged && !SEPARATE_DATA && !prefs.autostartAsked) {
      setAutostart(true);
      prefs.autostartAsked = true;
      writePrefs(prefs);
    }

    createTray();
    createWindow();
    if (!startHidden) showWindow();
    setupUpdater();
  });
}
