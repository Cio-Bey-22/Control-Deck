'use strict';
// Control Deck without the desktop app: `node server.js` (or `npm run server`).
// Uses the same data folder as the app (%APPDATA%\Control Deck), so only one of them can run at a time.
const { createDeck } = require('./lib/deck');

let deck;
try {
  deck = createDeck();
} catch (e) {
  console.error(e.message);
  process.exit(1);
}

deck.start().then((info) => {
  const lines = ['', '  Control Deck çalışıyor (uygulamasız)', ''];
  if (info.urls.length) {
    lines.push('  Telefonda ya da tablette tarayıcıyla aç:');
    for (const u of info.urls) lines.push(`    ${u.url}    (${u.name})`);
  } else {
    lines.push(`  Sadece bu bilgisayardan: ${info.local}`);
  }
  lines.push('', `  PIN: ${info.pin}`, '', `  Butonları düzenle:  ${info.local}/editor`, `  Veriler: ${info.dataDir}`, '');
  console.log(lines.join('\n'));
}, (e) => {
  console.error('\n' + e.message + '\n');
  process.exit(1);
});

function shutdown() {
  deck.stop().finally(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
