'use strict';
// Draws the app icons from SVG: `npm run icon`
//   build/icon.png (512, app + installer), build/tray.png + tray@2x.png (tray), public/icon-180.png (iPhone/iPad home
//   screen), public/icon-192.png + icon-512.png + icon-maskable.png (Android home screen, see public/manifest.webmanifest)
const path = require('path');
const fs = require('fs');
const { app, BrowserWindow } = require('electron');

const ROOT = path.join(__dirname, '..');
const COLORS = ['#5865F2', '#2fa36b', '#e5484d', '#f5a524', '#1a73e8', '#8e4ec6', '#14a38b', '#e0457b', '#3a4150'];

/** 3x3 coloured keys on a dark plate. full: square plate for iOS and Android, which round the corners themselves
 * (Android may cut it to a circle, so its "maskable" icon keeps the keys further in). */
function deckSvg(size, { full = false, keys = 3, pad = full ? 0.17 : 0.2 } = {}) {
  const plate = full
    ? `<rect width="100" height="100" fill="#151821"/>`
    : `<rect x="3" y="3" width="94" height="94" rx="22" fill="#151821"/><rect x="3" y="3" width="94" height="94" rx="22" fill="none" stroke="#2a2f3a" stroke-width="1.2"/>`;
  const area = 100 - pad * 200;
  const gap = keys === 3 ? 5 : 7;
  const k = (area - gap * (keys - 1)) / keys;
  let cells = '';
  for (let r = 0; r < keys; r++) {
    for (let c = 0; c < keys; c++) {
      const color = keys === 3 ? COLORS[r * 3 + c] : [COLORS[0], COLORS[2], COLORS[1], COLORS[3]][r * 2 + c];
      const x = pad * 100 + c * (k + gap);
      const y = pad * 100 + r * (k + gap);
      cells += `<rect x="${x}" y="${y}" width="${k}" height="${k}" rx="${k * 0.24}" fill="${color}"/>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}">${plate}${cells}</svg>`;
}

async function render(svg, size, out) {
  const draw = Math.max(size, 256); // very small windows do not draw; draw big and scale down
  svg = svg.replace(/width="\d+" height="\d+"/, `width="${draw}" height="${draw}"`);
  const win = new BrowserWindow({
    width: draw, height: draw, show: false, frame: false, transparent: true, useContentSize: true,
    webPreferences: { offscreen: true },
  });
  const html = `<html><body style="margin:0;background:transparent;overflow:hidden">${svg}</body></html>`;
  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  await new Promise((r) => setTimeout(r, 300));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: draw, height: draw });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, img.resize({ width: size, height: size, quality: 'best' }).toPNG());
  win.destroy();
  console.log('yazıldı:', path.relative(ROOT, out), size + 'px');
}

app.disableHardwareAcceleration();
app.on('window-all-closed', () => { /* one window per icon: closing one must not end the script */ });
app.whenReady().then(async () => {
  await render(deckSvg(512), 512, path.join(ROOT, 'build', 'icon.png'));
  await render(deckSvg(16, { keys: 2 }), 16, path.join(ROOT, 'build', 'tray.png'));
  await render(deckSvg(32, { keys: 2 }), 32, path.join(ROOT, 'build', 'tray@2x.png'));
  await render(deckSvg(180, { full: true }), 180, path.join(ROOT, 'public', 'icon-180.png'));
  await render(deckSvg(192), 192, path.join(ROOT, 'public', 'icon-192.png'));
  await render(deckSvg(512), 512, path.join(ROOT, 'public', 'icon-512.png'));
  await render(deckSvg(512, { full: true, pad: 0.26 }), 512, path.join(ROOT, 'public', 'icon-maskable.png'));
  app.quit();
});
