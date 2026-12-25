'use strict';
/* Control Deck app UI (the editor). Shown in the desktop app's window, or in a browser on the PC that runs
 * Control Deck, so modern JS is fine here (the iPad panel in public/ is the one that has to stay Safari 12-safe).
 * Every change is saved by itself a moment later and goes straight to the iPad. */

// ---------- constants ----------

const ACTION_TYPES = [
  ['open', '🚀 Uygulama / site / dosya aç'],
  ['keys', '⌨️ Tuş kombinasyonu'],
  ['media', '🎵 Medya ve ses'],
  ['text', '✍️ Yazı yaz'],
  ['cmd', '🖥️ Komut çalıştır'],
  ['macro', '🔁 Makro (birkaç eylem sırayla)'],
  ['page', '📄 Panelde sayfa / klasör aç'],
  ['obs', '🎬 OBS'],
  ['soundpad', '🔊 Soundpad'],
  ['steam', '🎮 Steam hesabına geç'],
  ['discord', '💬 Discord'],
  ['audio', '🎚️ Ses aygıtı, mikrofon, program sesi'],
  ['system', '⏻ Güç, kilit, ekran, güç planı'],
  ['wol', '⏰ Ağdaki başka bir bilgisayarı uyandır'],
  ['play', '🎵 Ses dosyası çal'],
  ['panel', '✨ Panelin kendisi (ışık, genel bakış, karart)'],
  ['cycle', '🔂 Sırayla (her basışta sıradaki eylem)'],
  ['spotify', '🟢 Spotify çalma listesi çal'],
  ['ha', '🏠 Home Assistant (lamba, priz, sahne)'],
];
const STEP_TYPES = ACTION_TYPES.filter(([t]) => !['macro', 'page', 'panel', 'cycle'].includes(t)).concat([['wait', '⏱️ Bekle']]);
const TOGGLE_TYPES = ACTION_TYPES.filter(([t]) => t !== 'page' && t !== 'panel');
const TYPE_ICON = { open: '🚀', keys: '⌨️', media: '🎵', text: '✍️', cmd: '🖥️', macro: '🔁', page: '📄', obs: '🎬', soundpad: '🔊', steam: '🎮', discord: '💬', audio: '🎚️', system: '⏻', cycle: '🔂', wol: '⏰', panel: '✨', play: '🎵', spotify: '🟢', ha: '🏠' };
const DEFAULT_ACTION = {
  open: () => ({ type: 'open', target: '' }),
  keys: () => ({ type: 'keys', keys: '' }),
  media: () => ({ type: 'media', key: 'playpause' }),
  text: () => ({ type: 'text', text: '' }),
  cmd: () => ({ type: 'cmd', command: '' }),
  macro: () => ({ type: 'macro', steps: [{ type: 'keys', keys: '' }] }),
  page: () => ({ type: 'page', page: 'next' }),
  obs: () => ({ type: 'obs', scene: '' }),
  wait: () => ({ type: 'wait', ms: 500 }),
  soundpad: () => ({ type: 'soundpad', do: 'play', title: '' }),
  steam: () => ({ type: 'steam', account: '' }),
  discord: () => ({ type: 'discord', do: 'join', channel: '' }),
  audio: () => ({ type: 'audio', do: 'mic', state: 'toggle' }),
  system: () => ({ type: 'system', do: 'lock' }),
  wol: () => ({ type: 'wol', mac: '' }),
  panel: () => ({ type: 'panel', do: 'light' }),
  play: () => ({ type: 'play', file: '' }),
  spotify: () => ({ type: 'spotify', uri: '' }),
  ha: () => ({ type: 'ha', entity: '' }),
  cycle: () => ({ type: 'cycle', steps: [{ type: 'keys', keys: '' }, { type: 'keys', keys: '' }] }),
};
const AUDIO_DO = [
  ['mic', 'Mikrofonu sustur (bütün programlarda)'],
  ['output', 'Ses çıkışını değiştir (hoparlör / kulaklık)'],
  ['input', 'Kullanılan mikrofonu değiştir'],
  ['app', 'Bir programın sesi (Spotify, Discord, oyun…)'],
  ['ptt', 'Bas-konuş (basılı tuttukça mikrofon açık)'],
  ['panic', 'Acil sessiz (bütün hoparlör ve mikrofonlar)'],
  ['unpanic', 'Acil sessizi geri al (sadece önceden açık olanlar)'],
  ['micsoff', 'Bütün mikrofonlar ve OBS sanal kamerası kapalı'],
  ['micson', 'Mikrofonları geri aç (sadece önceden açık olanlar)'],
  ['profile', 'Ses profili uygula (Oyun, Film, Toplantı…)'],
  ['route', 'Bir programı başka bir aygıttan çal'],
  ['duck', 'Otomatik ses kısmayı aç / kapat'],
];
const AUDIO_HINT = {
  ptt: 'Panelde butona basılı tuttuğun sürece mikrofon açık kalır; bırakınca önceki hâline döner (kapalıysa yine kapanır). Bağlantı koparsa 3 saniye, en geç 1 dakika sonra kendiliğinden döner.',
  panic: 'Bilgisayardaki bütün ses çıkışlarını ve mikrofonları bir seferde susturur. İki durumlu buton yapıp 2. durumda "Acil sessizi geri al" seçersen tekrar basınca sadece önceden açık olanlar açılır.',
  micsoff: 'Bütün mikrofonları susturur ve OBS\'in sanal kamerasını durdurur; hoparlörlere dokunmaz. Gerçek kameran başka bir programda açıksa o programdan kapatman gerekir.',
  micson: 'Sadece bu butonun kapattığı mikrofonları geri açar. Sanal kamerayı kendiliğinden başlatmaz.',
  unpanic: 'Acil sessizle kapanan aygıtları geri açar; zaten kapalı olanlara dokunmaz.',
};
const SYSTEM_DO = [
  ['lock', '🔒 Bilgisayarı kilitle'],
  ['screenoff', '🌑 Ekranları kapat'],
  ['sleep', '💤 Uyku'],
  ['hibernate', '🛌 Hazırda beklet'],
  ['restart', '🔄 Yeniden başlat'],
  ['shutdown', '⏻ Kapat (hemen)'],
  ['plan', '🔋 Güç planını değiştir'],
  ['windows', '🪟 Pencere düzenini uygula'],
  ['display', '🖥️ Ekran profilini uygula'],
  ['project', '📺 İkinci ekran: genişlet, yinele…'],
];
const POWER_PLAN = [['high', '🚀 Yüksek performans'], ['balanced', '⚖️ Dengeli'], ['saver', '🍃 Güç tasarrufu']];
const SYSTEM_HINT = {
  lock: 'Windows kilit ekranına geçer (Win+L gibi).',
  screenoff: 'Bütün monitörler kapanır; fareyi oynatınca ya da bir tuşa basınca açılır. Bilgisayar çalışmaya devam eder.',
  sleep: 'Bilgisayar uykuya geçer. Uykudayken panel ona ulaşamaz; uyandırmak için bilgisayarın tuşunu, klavyeyi ya da fareyi kullan.',
  hibernate: 'Açık olan her şey diske yazılır ve bilgisayar kapanır; açınca kaldığın yerden devam eder. Windows\'ta hazırda bekletme açık olmalı.',
  restart: 'Bilgisayar hemen yeniden başlar; kaydedilmemiş işler kaybolabilir.',
  shutdown: 'Bilgisayar hemen kapanır; kaydedilmemiş işler kaybolabilir.',
  plan: 'Windows\'un güç planı değişir. Bazı bilgisayarlarda (çoğu dizüstü) sadece "Dengeli" vardır.',
};
const POWER = ['sleep', 'hibernate', 'restart', 'shutdown'];
const IDLE_HOME = [[0, 'Kapalı'], [30, '30 saniye sonra'], [60, '1 dakika sonra'], [120, '2 dakika sonra'], [300, '5 dakika sonra'], [600, '10 dakika sonra']];
const IDLE_DIM = [[0, 'Kapalı'], [1, '1 dakika sonra'], [2, '2 dakika sonra'], [5, '5 dakika sonra'], [10, '10 dakika sonra'], [30, '30 dakika sonra'], [60, '1 saat sonra']];
const CLOCK_COLORS = [['warm', 'Sıcak'], ['white', 'Beyaz'], ['red', 'Kırmızı']];
const VOLUME_TARGET = [['master', 'Ana ses (kullanılan hoparlör / kulaklık)'], ['app', 'Bir programın sesi'], ['device', 'Belirli bir ses çıkışı']];
const MIC_STATE = [['toggle', 'Her basışta değiştir (sustur / aç)'], ['on', 'Sustur'], ['off', 'Susturmayı kaldır']];
const APP_DO = [['up', 'Sesini aç'], ['down', 'Sesini kıs'], ['mute', 'Sessize al / aç']];
const SOUNDPAD_DO = [['play', 'Bir ses çal'], ['stop', 'Çalan sesi durdur'], ['pause', 'Duraklat / devam ettir'], ['random', 'Rastgele bir ses çal']];
const SOUNDPAD_TO = [['both', 'Hoparlör ve mikrofon (herkes duysun)'], ['speakers', 'Sadece hoparlör (sadece ben duyayım)'], ['mic', 'Sadece mikrofon (sadece karşı taraf duysun)']];
const DISCORD_DO = [['join', 'Ses kanalına gir'], ['leave', 'Ses kanalından çık'], ['mute', 'Mikrofonu sustur'], ['deaf', 'Sağırlaştır (kimseyi duyma)']];
const DISCORD_STATE = {
  mute: [['toggle', 'Her basışta değiştir (sustur / aç)'], ['on', 'Sustur'], ['off', 'Susturmayı kaldır']],
  deaf: [['toggle', 'Her basışta değiştir'], ['on', 'Sağırlaştır'], ['off', 'Sağırlaştırmayı kaldır']],
};
const MEDIA_LABELS = {
  playpause: '⏯️ Oynat / Duraklat', next: '⏭️ Sonraki parça', prev: '⏮️ Önceki parça', stop: '⏹️ Durdur',
  volup: '🔊 Sesi aç', voldown: '🔉 Sesi kıs', mute: '🔇 Sessize al / aç',
};
const OBS_SIMPLE = ['ToggleRecord', 'ToggleStream', 'ToggleReplayBuffer', 'SaveReplayBuffer', 'ToggleVirtualCam'];
const OBS_MODES = [
  ['scene', 'Sahne değiştir'],
  ['ToggleRecord', 'Kaydı başlat / durdur'],
  ['ToggleStream', 'Yayını başlat / durdur'],
  ['ToggleInputMute', 'Bir sesi sustur / aç (mikrofon vb.)'],
  ['ToggleReplayBuffer', 'Replay buffer aç / kapat'],
  ['SaveReplayBuffer', 'Replay kaydet'],
  ['ToggleVirtualCam', 'Sanal kamera aç / kapat'],
  ['custom', 'Diğer istek (gelişmiş)'],
];
const EMOJI = [
  ['Uygulama', '💬 🌐 🎮 🕹️ ▶️ 📺 🎬 📁 📂 📝 📋 📥 📤 🧮 ⚙️ 🔧 🛠️ 💻 🖥️ ⌨️ 🖱️ 📷 📸 🎥 📡 ✉️ 📅 🛒 💰 📈'],
  ['Medya', '⏯️ ⏮️ ⏭️ ⏹️ ⏺️ ⏸️ 🔇 🔈 🔉 🔊 🎵 🎶 🎧 🎙️ 🎤 📻'],
  ['Sistem', '🔒 🔓 ⏻ 💤 🔁 🔄 ✂️ 🗑️ 🔍 📊 🔋 💡 🌙 ☀️ 🔔 🔕 🛑 ✋ ⚠️ ✅ ❌'],
  ['Eğlence', '👾 🏆 🎯 🎲 ♟️ 🔥 💥 ⚡ ⭐ ❤️ 👍 👋 😀 😂 😎 🤖 👻 💀 🎉 🍿 ☕'],
  ['Yön', '🏠 ⬅️ ➡️ ⬆️ ⬇️ ↩️ ↪️ 🔙 🔜'],
];
const COLORS = ['', '#5865F2', '#1a73e8', '#0e7490', '#2a475e', '#1e7a4c', '#2f855a', '#b7791f', '#c4302b',
  '#9b2c2c', '#d53f8c', '#8e4ec6', '#3c3f8f', '#4a5568', '#111318', '#f5d90a', '#e2e8f0'];
const TEXT_COLORS = ['', '#ffffff', '#15171c', '#f5d90a', '#3dd68c', '#7cc4ff', '#ff8589', '#c4b5fd'];
const BG_COLORS = ['', '#000000', '#0b1220', '#1a1033', '#0f1f17', '#2a1215', '#1f2937', '#e5e7eb'];
const KEY_COLORS = ['', '#111318', '#1e2533', '#2d3748', '#312e81', '#14532d', '#7c2d12', '#f1f5f9'];
const PRESETS = [['Mini', 3, 2], ['Standart', 5, 3], ['Geniş', 4, 3], ['Kare', 4, 4], ['XL', 8, 4]];
// whole looks at once: background, button colour and what goes with them (a button's own colour stays)
const THEMES = [
  ['Varsayılan', {}],
  ['AMOLED', { background: '#000000', keyColor: '#141414' }],
  ['Grafit', { background: '#1c1c1e', keyColor: '#3a3a3c' }],
  ['Gece mavisi', { background: '#0b1220', keyColor: '#1a2b47' }],
  ['Neon mor', { background: '#120824', keyColor: '#3d1478', radius: 26 }],
  ['Orman', { background: '#0d1a12', keyColor: '#1f4d33' }],
  ['Gün batımı', { background: '#1f0f14', keyColor: '#8a3342', radius: 24 }],
  ['Okyanus', { background: '#04202b', keyColor: '#0e5a70' }],
  ['Kahve', { background: '#1d1511', keyColor: '#5a3f2e', font: 'serif' }],
  ['Kâğıt', { background: '#e9e2d3', keyColor: '#fffaf0', font: 'serif', radius: 12 }],
  ['Buz', { background: '#dbe7f3', keyColor: '#ffffff', radius: 22 }],
  ['Terminal', { background: '#050805', keyColor: '#0f2413', font: 'mono', radius: 4 }],
];
const THEME_KEYS = ['background', 'keyColor', 'font', 'radius', 'glass'];
const FONTS = [['', 'Normal'], ['round', 'Yuvarlak'], ['serif', 'Tırnaklı'], ['mono', 'Daktilo'], ['narrow', 'Dar']];
const ANIMS = [['zoom', 'Yakınlaş'], ['slide', 'Kay'], ['fade', 'Belir'], ['none', 'Yok']];
const ROTATE = [[0, 'Kapalı'], [15, '15 saniyede bir'], [30, '30 saniyede bir'], [60, '1 dakikada bir'], [300, '5 dakikada bir']];
const DEFAULT_STYLE = { radius: 18, gap: 12, bar: true, tabs: true };
const IMAGE = /\.(png|jpe?g|gif|webp|svg)$/i;
const PLACEHOLDER_ICONS = ['', '📦', '⭐', '🚀'];
const MODIFIERS = ['ctrl', 'shift', 'alt', 'win'];
const CODE_NAMES = {
  Enter: 'enter', NumpadEnter: 'enter', Escape: 'esc', Tab: 'tab', Space: 'space', Backspace: 'backspace',
  Delete: 'delete', Insert: 'insert', Home: 'home', End: 'end', PageUp: 'pageup', PageDown: 'pagedown',
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', PrintScreen: 'printscreen',
  Pause: 'pause', CapsLock: 'capslock', NumLock: 'numlock', ScrollLock: 'scrolllock', ContextMenu: 'menu',
  NumpadAdd: 'numplus', NumpadSubtract: 'numminus', NumpadMultiply: 'nummultiply', NumpadDivide: 'numdivide',
  NumpadDecimal: 'numdecimal', MediaPlayPause: 'playpause', MediaTrackNext: 'next', MediaTrackPrevious: 'prev',
  MediaStop: 'stop', AudioVolumeUp: 'volup', AudioVolumeDown: 'voldown', AudioVolumeMute: 'mute',
};

// ---------- the action library (right panel: drag onto a square) ----------

const btn = (label, icon, action, extra) => Object.assign({ label, icon, action }, extra || {});
const keysBtn = (label, icon, keys, extra) => () => btn(label, icon, { type: 'keys', keys }, extra);
const mediaBtn = (label, icon, key, repeat) => () => btn(label, icon, Object.assign({ type: 'media', key }, repeat ? { repeat } : {}), { color: '#1e7a4c' });

// tiles with something of their own to remember (a running timer, a note): each gets an id
const OWN_TILES = ['timer', 'note', 'todo', 'counter', 'addon'];
const newId = () => Math.random().toString(36).slice(2, 10);
const ownOpt = (type, opt) => {
  if (type === 'stack') return { items: [{ widget: 'clock' }, { widget: 'media' }, { widget: 'cpu' }] };
  const o = Object.assign({}, opt, OWN_TILES.includes(type) ? { id: newId() } : {});
  return Object.keys(o).length ? { opt: o } : {};
};
/** A copied tile starts empty instead of sharing the note or the timer of the first one. */
function freshId(b) {
  if (b && OWN_TILES.includes(b.widget)) b.opt = Object.assign({}, b.opt, { id: newId() });
  if (b && Array.isArray(b.items)) b.items.forEach(freshId); // the tiles of a stack
  return b;
}

/** A tile of tiles.js for the library: its usual size and settings. */
function tile(type, icon, name, desc, w, h, opt, then) {
  return { icon, name, desc, widget: type, then, make: () => Object.assign({ widget: type, span: { w, h } }, ownOpt(type, opt)) };
}

const LIBRARY = [
  ['Uygulamalar ve siteler', [
    { icon: '📦', name: 'Uygulama aç', desc: 'Başlat menüsünden seç', make: () => btn('Uygulama', '📦', { type: 'open', target: '' }), then: 'pickApp' },
    { icon: '🌐', name: 'Web sitesi aç', desc: 'Varsayılan tarayıcıda', make: () => btn('Web sitesi', '🌐', { type: 'open', target: 'https://' }, { color: '#1a73e8' }), then: 'target' },
    { icon: '📁', name: 'Dosya ya da klasör aç', make: () => btn('Klasör', '📁', { type: 'open', target: '' }, { color: '#b7791f' }), then: 'target' },
  ]],
  ['Klavye', [
    { icon: '⌨️', name: 'Kısayol tuşu', desc: 'Örn. ctrl+shift+m', make: keysBtn('Kısayol', '⌨️', ''), then: 'record' },
    { icon: '✍️', name: 'Yazı yaz', desc: 'Önde olan pencereye', make: () => btn('Yazı', '✍️', { type: 'text', text: '' }), then: 'text' },
    { icon: '🎮', name: 'Oyun tuşu', desc: 'Tuşa basıldığını görmeyen oyunlar için', make: () => btn('Oyun tuşu', '🎮', { type: 'keys', keys: '', scan: true, hold: 60 }), then: 'record' },
    { icon: '📋', name: 'Kopyala', make: keysBtn('Kopyala', '📋', 'ctrl+c') },
    { icon: '📥', name: 'Yapıştır', make: keysBtn('Yapıştır', '📥', 'ctrl+v') },
    { icon: '↩️', name: 'Geri al', make: keysBtn('Geri Al', '↩️', 'ctrl+z') },
  ]],
  ['Medya ve ses', [
    { icon: '⏯️', name: 'Oynat / Duraklat', make: mediaBtn('Oynat / Duraklat', '⏯️', 'playpause') },
    { icon: '⏭️', name: 'Sonraki parça', make: mediaBtn('Sonraki', '⏭️', 'next') },
    { icon: '⏮️', name: 'Önceki parça', make: mediaBtn('Önceki', '⏮️', 'prev') },
    { icon: '🔊', name: 'Sesi aç', desc: '%10', make: mediaBtn('Ses +10', '🔊', 'volup', 5) },
    { icon: '🔉', name: 'Sesi kıs', desc: '%10', make: mediaBtn('Ses −10', '🔉', 'voldown', 5) },
    { icon: '🔇', name: 'Sessize al', make: mediaBtn('Sessiz', '🔇', 'mute') },
    { icon: '🎵', name: 'Şu an çalan', desc: 'Şarkı, kapak; basınca oynat / duraklat', widget: 'media', make: () => ({ widget: 'media', action: { type: 'media', key: 'playpause' } }) },
    tile('player', '🎛️', 'Medya kumandası', 'Önceki, oynat, sonraki; çubuktan sarma, oynatıcı seçme', 2, 2),
    tile('lyrics', '🎤', 'Şarkı sözleri', 'Çalan şarkının sözleri, söylenen satır parlak', 2, 2),
    tile('radio', '📻', 'İnternet radyosu', 'Bilgisayarda çalar; adıyla aranır', 2, 2, null, 'pickRadio'),
    { icon: '🎵', name: 'Ses dosyası çal', desc: 'mp3, wav… bilgisayarın hoparlöründen', make: () => btn('Ses', '🎵', { type: 'play', file: '' }, { color: '#2b6cb0' }), then: 'f-file' },
    { icon: '🎺', name: 'Ses paneli yap', desc: 'Birkaç ses dosyası seç, her biri bir buton olsun', special: 'sounds' },
    tile('msleep', '🌙', 'Müzik uyku zamanlayıcısı', 'Süre bitince müzik yavaşça susar', 1, 1),
    tile('spectrum', '📊', 'Ses çubukları', 'Çalan sese göre oynar (spektrum)', 2, 1),
    tile('spotify', '🟢', 'Spotify sırası', 'Sıradaki şarkılar; dokununca o şarkıya geçer', 2, 2),
    tile('spotify', '💿', 'Spotify çalma listelerim', 'Dokununca çalar', 2, 2, { show: 'lists' }),
    { icon: '💿', name: 'Çalma listesi butonu', desc: 'Tek bir Spotify listesi', make: () => btn('Çalma listesi', '💿', DEFAULT_ACTION.spotify(), { color: '#1f7a43' }), then: 'pickSpotify' },
  ]],
  ['Günlük', [
    tile('weather', '⛅', 'Hava durumu', 'Şu an, saat saat ve 5 gün', 2, 2, null, 'pickPlace'),
    tile('timer', '⏱️', 'Zamanlayıcı', 'Süre dolunca panelde alarm çalar', 1, 1),
    tile('timer', '⏲️', 'Kronometre', 'Turlarıyla', 1, 1, { mode: 'watch' }),
    tile('timer', '🍅', 'Pomodoro', '25 dakika çalış, 5 dakika mola', 1, 1, { mode: 'pomodoro' }),
    tile('timer', '🎉', 'Geri sayım', 'Bir tarihe kaç gün kaldı', 2, 1, { mode: 'until' }, 'date'),
    tile('note', '📝', 'Not', 'Panelden de yazılır', 2, 1),
    tile('todo', '✅', 'Yapılacaklar', 'Dokununca işaretlenir; istersen her gün sıfırlanır', 2, 2),
    tile('counter', '🔢', 'Sayaç', 'Su bardağı, skor, tekrar…', 1, 1),
    tile('calendar', '📅', 'Takvim', 'Ay görünümü', 2, 2),
    tile('analog', '🕰️', 'Analog saat', null, 1, 1),
    tile('world', '🌍', 'Dünya saatleri', 'Seçtiğin şehirler', 2, 1, null, 'pickCity'),
    tile('prayer', '🕌', 'Namaz vakitleri', 'Sıradaki vakte geri sayım', 2, 2, null, 'pickPlace'),
    tile('rates', '💱', 'Döviz, altın, kripto', 'Türk lirası karşılığı', 2, 1),
    tile('news', '📰', 'Haberler', 'Bir haber sitesinin akışı (RSS); dokununca bilgisayarda açılır', 2, 2, { url: 'https://www.trthaber.com/sondakika.rss' }),
    tile('photos', '🖼️', 'Fotoğraf çerçevesi', 'Bir klasördeki resimler sırayla', 2, 2, null, 'f-dir'),
    tile('usage', '⏳', 'Bilgisayar süresi', 'Bugün ve son 7 gün, program program', 2, 2),
  ]],
  ['Bilgisayarı kullan', [
    tile('trackpad', '🖱️', 'Dokunmatik fare', 'İmleç, tıklama, iki parmakla kaydırma', 2, 2),
    tile('keyboard', '⌨️', 'Klavye', 'Tabletten yaz, bilgisayara gitsin', 2, 2),
    tile('clips', '📋', 'Pano geçmişi', 'Son kopyaladığın 10 metin', 2, 2),
    tile('procs', '📊', 'Çalışan programlar', 'İşlemci ve bellek kullanımı; iki dokunuşla kapat', 2, 2),
    tile('bright', '🔆', 'Ekran parlaklığı', 'Monitörün kendi parlaklığı', 2, 1),
    tile('screen', '🖥️', 'Bilgisayar ekranı', 'Ekranını tablette gör; dokununca büyür', 3, 2),
    tile('screen', '📲', 'Tek program', 'Discord, tarayıcı… tablette de görünsün, dokunarak kullan', 3, 2, { app: '', touch: 'bg', open: true }, 'pick-window'),
    tile('cmd', '📟', 'Komut çıktısı', 'Bir komutu düzenli çalıştırıp sonucunu gösterir', 2, 1, null, 'f-command'),
  ]],
  ['Oyunlar', [
    tile('games', '🎮', 'Oyun kitaplığı', 'Yüklü oyunlar kapaklarıyla; dokununca açılır', 3, 2),
    { icon: '🕹️', name: 'Tek oyun butonu', desc: 'Listeden seç, kapağıyla gelsin', make: () => btn('Oyun', '🕹️', { type: 'open', target: '' }, { color: '#2a475e' }), then: 'pickGame' },
  ]],
  ['Ses aygıtları ve program sesi', [
    {
      icon: '🎧', name: 'Kulaklık ↔ hoparlör', desc: 'Her basışta öbürüne geçer, hangisi açıksa o görünür',
      make: () => btn('Kulaklık', '🎧', { type: 'audio', do: 'output', device: '', device2: '' }, { color: '#1a73e8', toggle: { label: 'Hoparlör', icon: '🔊', color: '#b7791f' } }),
      then: 'pickOutput',
    },
    { icon: '🔈', name: 'Ses çıkışına geç', desc: 'Tek bir aygıta', make: () => btn('Ses çıkışı', '🔈', { type: 'audio', do: 'output', device: '' }, { color: '#1a73e8' }), then: 'pickOutput' },
    {
      icon: '🎙️', name: 'Mikrofonu sustur / aç', desc: 'Bütün programlarda; durumu butonda görünür',
      make: () => btn('Mikrofon açık', '🎙️', { type: 'audio', do: 'mic', state: 'on' }, { color: '#2f855a', toggle: { label: 'Mikrofon kapalı', icon: '🔇', color: '#9b2c2c', action: { type: 'audio', do: 'mic', state: 'off' } } }),
    },
    { icon: '🔊', name: 'Program sesini aç', desc: 'Örn. Spotify +10', make: () => btn('Ses +', '🔊', { type: 'audio', do: 'app', app: '', step: 10 }, { color: '#0e7490' }), then: 'pickAudioApp' },
    { icon: '🔉', name: 'Program sesini kıs', desc: 'Örn. oyun −10', make: () => btn('Ses −', '🔉', { type: 'audio', do: 'app', app: '', step: -10 }, { color: '#0e7490' }), then: 'pickAudioApp' },
    { icon: '🔇', name: 'Programı sessize al', make: () => btn('Sessiz', '🔇', { type: 'audio', do: 'app', app: '', mute: 'toggle' }, { color: '#4a5568' }), then: 'pickAudioApp' },
    { icon: '🎚️', name: 'Ses mikseri', desc: 'Her program için ses çubuğu ve sessiz düğmesi', widget: 'mixer', make: () => ({ widget: 'mixer', span: { w: 2, h: 2 } }) },
    { icon: '🔊', name: 'Ses çubuğu', desc: 'Ana ses, bir program ya da bir aygıt; parmakla kaydır', widget: 'volume', make: () => ({ widget: 'volume', target: 'master', span: { w: 1, h: 2 } }) },
    { icon: '🎙️', name: 'Mikrofon kutucuğu', desc: 'Sustur, seviye; konuşunca ışık yanar', widget: 'mic', make: () => ({ widget: 'mic', span: { w: 2, h: 1 } }) },
    { icon: '🎧', name: 'Ses aygıtları kartı', desc: 'Dokunduğun hoparlör / kulaklık kullanılır', widget: 'devices', make: () => ({ widget: 'devices', show: 'output', span: { w: 2, h: 2 } }) },
    { icon: '🎙️', name: 'Bas-konuş', desc: 'Basılı tuttukça mikrofon açık', make: () => btn('Bas konuş', '🎙️', { type: 'audio', do: 'ptt' }, { color: '#2f855a' }) },
    {
      icon: '🚨', name: 'Acil sessiz', desc: 'Bütün hoparlör ve mikrofonlar; tekrar basınca geri gelir',
      make: () => btn('Acil sessiz', '🚨', { type: 'audio', do: 'panic' }, { color: '#9b2c2c', toggle: { label: 'Sesi geri aç', icon: '🔊', color: '#2f855a', action: { type: 'audio', do: 'unpanic' } } }),
    },
    {
      icon: '🙈', name: 'Mikrofonlar ve kamera kapalı', desc: 'Hoparlörlere dokunmaz; tekrar basınca mikrofonlar geri gelir',
      make: () => btn('Mikrofonlar kapat', '🎙️', { type: 'audio', do: 'micsoff' }, { color: '#2f855a', toggle: { label: 'Mikrofonlar kapalı', icon: '🙈', color: '#9b2c2c', action: { type: 'audio', do: 'micson' } } }),
    },
    { icon: '🎛️', name: 'Ses profili', desc: 'Oyun, Film, Toplantı… tek dokunuşla', make: () => btn('Ses profili', '🎛️', { type: 'audio', do: 'profile', name: '' }, { color: '#8e4ec6' }), then: 'pickProfile' },
    { icon: '📉', name: 'Otomatik ses kısma', desc: 'Konuşunca müzik kısılır; butonla aç / kapat', make: () => btn('Ses kısma kapalı', '📈', { type: 'audio', do: 'duck', state: 'on' }, { color: '#4a5568', toggle: { label: 'Ses kısma açık', icon: '📉', color: '#2f855a', action: { type: 'audio', do: 'duck', state: 'off' } } }) },
    tile('routes', '🔀', 'Program çıkışları', 'Oyun kulaklıkta, müzik hoparlörde: her program ayrı aygıtta', 2, 2),
    { icon: '🔀', name: 'Programı aygıta gönder', desc: 'Bir programı seçtiğin aygıttan çalar', make: () => btn('Program çıkışı', '🔀', { type: 'audio', do: 'route', app: '' }, { color: '#0e7490' }), then: 'pickAudioApp' },
    tile('balance', '⚖️', 'Sağ-sol dengesi', 'Kulaklığın ya da hoparlörün', 2, 1),
    tile('listen', '🎧', 'Bilgisayarı buradan dinle', 'Bilgisayarın sesi tabletten gelir', 2, 1),
  ]],
  ['Sistem', [
    { icon: '🔒', name: 'Bilgisayarı kilitle', make: () => btn('Kilitle', '🔒', { type: 'system', do: 'lock' }, { color: '#4a5568' }) },
    { icon: '🌑', name: 'Ekranları kapat', desc: 'Fare ya da bir tuşla açılır', make: () => btn('Ekranı kapat', '🌑', { type: 'system', do: 'screenoff' }, { color: '#1f2937' }) },
    { icon: '💤', name: 'Uyku', desc: 'Basılı tutarak', make: () => btn('Uyku', '💤', { type: 'system', do: 'sleep' }, { color: '#3c3f8f', confirm: true }) },
    { icon: '🛌', name: 'Hazırda beklet', desc: 'Basılı tutarak', make: () => btn('Hazırda beklet', '🛌', { type: 'system', do: 'hibernate' }, { color: '#3c3f8f', confirm: true }) },
    { icon: '🔄', name: 'Yeniden başlat', desc: 'Basılı tutarak', make: () => btn('Yeniden başlat', '🔄', { type: 'system', do: 'restart' }, { color: '#b7791f', confirm: true }) },
    { icon: '⏻', name: 'Bilgisayarı kapat', desc: 'Hemen, basılı tutarak', make: () => btn('Kapat', '⏻', { type: 'system', do: 'shutdown' }, { color: '#9b2c2c', confirm: true }) },
    { icon: '🔋', name: 'Güç planı', desc: 'Her basışta yüksek performans ↔ dengeli', make: () => btn('Dengeli', '⚖️', { type: 'system', do: 'plan', plan: 'high' }, { color: '#4a5568', toggle: { label: 'Performans', icon: '🚀', color: '#c4302b', action: { type: 'system', do: 'plan', plan: 'balanced' } } }) },
    { icon: '🪟', name: 'Pencere düzeni', desc: 'Kaydettiğin düzene döner: hangi pencere nerede', make: () => btn('Pencere düzeni', '🪟', { type: 'system', do: 'windows', name: '' }, { color: '#3c3f8f' }) },
    { icon: '🖥️', name: 'Ekran profili', desc: 'Çözünürlük ve yenileme hızı', make: () => btn('Ekran profili', '🖥️', { type: 'system', do: 'display', name: '' }, { color: '#3c3f8f' }) },
    { icon: '📺', name: 'İkinci ekranı genişlet / yinele', desc: 'Win+P gibi', make: () => btn('Ekranı genişlet', '📺', { type: 'system', do: 'project', to: 'extend' }, { color: '#3c3f8f' }) },
    tile('battery', '🔋', 'Cihaz pilleri', 'Kulaklık, fare, kol, dizüstü', 2, 1),
    { icon: '🖥️', name: 'Masaüstünü göster', make: keysBtn('Masaüstü', '🖥️', 'win+d') },
    { icon: '➡️', name: 'Sonraki sanal masaüstü', make: keysBtn('Masaüstü →', '➡️', 'ctrl+win+right') },
    { icon: '⬅️', name: 'Önceki sanal masaüstü', make: keysBtn('← Masaüstü', '⬅️', 'ctrl+win+left') },
    { icon: '🪟', name: 'Görev görünümü', desc: 'Bütün pencereler ve sanal masaüstleri', make: keysBtn('Görev görünümü', '🪟', 'win+tab') },
    { icon: '✂️', name: 'Ekran alıntısı', make: keysBtn('Ekran Alıntısı', '✂️', 'win+shift+s') },
    { icon: '📊', name: 'Görev Yöneticisi', make: keysBtn('Görev Yöneticisi', '📊', 'ctrl+shift+esc') },
    { icon: '⏲️', name: '1 dakika sonra kapat', desc: 'Basılı tutarak; iptal edilebilir', make: () => btn('1 dk sonra kapat', '⏻', { type: 'cmd', command: 'shutdown /s /t 60' }, { color: '#9b2c2c', confirm: true }) },
    { icon: '✋', name: 'Kapatmayı iptal et', make: () => btn('Kapatmayı iptal et', '✋', { type: 'cmd', command: 'shutdown /a' }, { color: '#2f855a' }) },
    { icon: '🖥️', name: 'Komut çalıştır', desc: 'cmd komutu', make: () => btn('Komut', '🖥️', { type: 'cmd', command: '' }), then: 'cmd' },
    { icon: '⏰', name: 'Başka bilgisayarı uyandır', desc: 'Ağdan açar (Wake-on-LAN)', make: () => btn('Uyandır', '⏰', { type: 'wol', mac: '' }, { color: '#b7791f' }), then: 'f-mac' },
  ]],
  ['Sistem bilgisi', [
    { icon: '💻', name: 'İşlemci (CPU)', desc: 'Kullanım yüzdesi ve grafik', widget: 'cpu' },
    { icon: '🧠', name: 'Bellek (RAM)', desc: 'Kullanılan / toplam', widget: 'ram' },
    { icon: '🎮', name: 'Ekran kartı (GPU)', desc: 'Kullanım, sıcaklık, VRAM', widget: 'gpu' },
    { icon: '💾', name: 'Disk', desc: 'Doluluk ve boş alan', widget: 'disk' },
    { icon: '🌐', name: 'İnternet hızı', desc: 'İndirme / yükleme', widget: 'net' },
    { icon: '🕒', name: 'Saat ve tarih', widget: 'clock' },
  ].map((it) => Object.assign(it, { make: () => ({ widget: it.widget }) }))],
  ['Ev ve kameralar', [
    tile('ha', '🏠', 'Home Assistant', 'Lambalar, prizler, sensörler, sahneler', 2, 2, null, 'pick-ha'),
    { icon: '💡', name: 'Ev butonu', desc: 'Tek bir lamba, priz ya da sahne', make: () => btn('Ev', '💡', DEFAULT_ACTION.ha(), { color: '#b7791f' }), then: 'pickHa' },
    tile('camera', '📹', 'IP kamera', 'Kapı, bebek, dükkân kamerası', 2, 2, null, 'f-cam'),
  ]],
  ['Panel', [
    tile('stack', '🗂️', 'Akıllı yığın', 'Birkaç kutucuk tek yerde; işe yarayan öne gelir', 2, 2),
    { icon: '📂', name: 'Klasör', desc: 'İçine buton koyduğun alt sayfa', special: 'folder' },
    { icon: '⇄', name: 'Açık / kapalı butonu', desc: 'İki durumlu, ör. mikrofon', make: () => btn('Mikrofon açık', '🎙️', { type: 'keys', keys: '' }, { color: '#2f855a', toggle: { label: 'Mikrofon kapalı', icon: '🔇', color: '#9b2c2c' } }), then: 'record' },
    { icon: '➡️', name: 'Sayfa değiştir', make: () => btn('Sonraki sayfa', '➡️', { type: 'page', page: 'next' }) },
    { icon: '🗂️', name: 'Bütün sayfalar', desc: 'Sayfaları küçük resim olarak gösterir', make: () => btn('Sayfalar', '🗂️', { type: 'panel', do: 'overview' }) },
    { icon: '🔦', name: 'Beyaz ışık', desc: 'Ekran bembeyaz olur: el feneri, görüntülü görüşme ışığı', make: () => btn('Işık', '🔦', { type: 'panel', do: 'light' }) },
    { icon: '🌑', name: 'Paneli karart', desc: 'Dokunana kadar siyah ekran', make: () => btn('Karart', '🌑', { type: 'panel', do: 'dark' }) },
    { icon: '🔁', name: 'Makro', desc: 'Birkaç eylem art arda, tek basışta', make: () => btn('Makro', '🔁', DEFAULT_ACTION.macro()) },
    { icon: '🔂', name: 'Sırayla geçen buton', desc: 'Her basışta listedeki sıradaki eylem', make: () => btn('Sırayla', '🔂', DEFAULT_ACTION.cycle()) },
  ]],
  ['Eklentiler', [
    tile('addon', '🧩', 'Eklenti', 'Galeriden ya da kendi yazdığın kutucuk', 1, 1, null, 'pickAddon'),
  ]],
  ['Script ve otomasyon', [
    tile('push', '📈', 'Dışarıdan gelen değer', 'Kendi scriptin bir sayı ya da yazı gönderir', 1, 1, null, 'f-key'),
    tile('inbox', '🔔', 'Bildirimler', 'Scriptlerin gönderdiği bildirimler', 2, 2),
  ]],
  ['OBS Studio', [
    { icon: '🎬', name: 'Sahne değiştir', make: () => btn('Sahne', '🎬', { type: 'obs', scene: '' }, { color: '#3c3f8f' }), then: 'scene' },
    { icon: '⏺️', name: 'Kayıt başlat / durdur', make: () => btn('Kayıt', '⏺️', { type: 'obs', request: 'ToggleRecord' }, { color: '#9b2c2c' }) },
    { icon: '📡', name: 'Yayın başlat / durdur', make: () => btn('Yayın', '📡', { type: 'obs', request: 'ToggleStream' }, { color: '#8e4ec6' }) },
    tile('obs', '🎬', 'OBS kumandası', 'Yayın, kayıt (süreli), tekrar, sanal kamera', 2, 2),
    tile('obs', '🎞️', 'OBS sahne listesi', 'Bütün sahneler; dokununca geçer', 2, 2, { show: 'scenes' }),
    tile('obs', '🎚️', 'OBS ses mikseri', 'OBS\'teki seslerin seviyesi', 2, 2, { show: 'inputs' }),
    tile('obs', '👁️', 'OBS kaynakları', 'Sahnedeki kaynakları göster / gizle', 2, 2, { show: 'sources' }),
    tile('onair', '🔴', 'Yayında ışığı', 'Yayın, kayıt, mikrofon ya da kamera açıkken yanar', 2, 1),
    { icon: '🎙️', name: 'Mikrofonu sustur / aç', make: () => btn('OBS Mikrofon', '🎙️', { type: 'obs', request: 'ToggleInputMute', data: { inputName: 'Mic/Aux' } }) },
  ]],
  ['Discord', [
    { icon: '🔈', name: 'Ses kanalına gir', desc: 'Seçtiğin kanala tek dokunuşla', make: () => btn('Ses kanalı', '🔈', { type: 'discord', do: 'join', channel: '' }, { color: '#5865F2' }), then: 'pickChannel' },
    { icon: '📴', name: 'Ses kanalından çık', make: () => btn('Kanaldan çık', '📴', { type: 'discord', do: 'leave' }, { color: '#9b2c2c' }) },
    {
      icon: '🎙️', name: 'Mikrofonu sustur / aç', desc: 'Açık mı kapalı mı butonda görünür',
      make: () => btn('Mikrofon açık', '🎙️', { type: 'discord', do: 'mute', state: 'on' }, { color: '#5865F2', toggle: { label: 'Mikrofon kapalı', icon: '🔇', color: '#9b2c2c', action: { type: 'discord', do: 'mute', state: 'off' } } }),
    },
    {
      icon: '🎧', name: 'Sağırlaştır / aç', desc: 'Kimseyi duymazsın, seni de duymazlar',
      make: () => btn('Kulaklık açık', '🎧', { type: 'discord', do: 'deaf', state: 'on' }, { color: '#5865F2', toggle: { label: 'Sağırlaştırıldı', icon: '🔕', color: '#9b2c2c', action: { type: 'discord', do: 'deaf', state: 'off' } } }),
    },
    tile('dclist', '💬', 'Sunucunun ses kanalları', 'Kim nerede; dokununca o kanala girersin', 2, 3, null, 'pickGuild'),
    { icon: '👥', name: 'Ses kanalındakiler', desc: 'Kim var, kim konuşuyor (canlı)', widget: 'voice', make: () => ({ widget: 'voice', color: '#5865F2' }) },
  ]],
  ['Soundpad', [
    { icon: '🔊', name: 'Ses çal', desc: 'Soundpad listesinden seç', make: () => btn('Ses', '🔊', DEFAULT_ACTION.soundpad(), { color: '#c4302b' }), then: 'pickSound' },
    { icon: '⏹️', name: 'Sesi durdur', make: () => btn('Sesi durdur', '⏹️', { type: 'soundpad', do: 'stop' }, { color: '#4a5568' }) },
    { icon: '⏯️', name: 'Duraklat / devam', make: () => btn('Duraklat', '⏯️', { type: 'soundpad', do: 'pause' }, { color: '#4a5568' }) },
    { icon: '🎲', name: 'Rastgele ses', make: () => btn('Rastgele', '🎲', { type: 'soundpad', do: 'random' }, { color: '#c4302b' }) },
  ]],
  ['Steam', [
    tile('friends', '👥', 'Steam arkadaşları', 'Kim çevrimiçi, ne oynuyor', 2, 2),
    { icon: '👤', name: 'Hesaba geç', desc: 'Steam bu hesapla yeniden açılır', make: () => btn('Steam hesabı', '👤', DEFAULT_ACTION.steam(), { color: '#2a475e' }), then: 'pickSteam' },
    { icon: '🎮', name: 'Kütüphane', make: () => btn('Kütüphane', '🎮', { type: 'open', target: 'steam://open/games' }, { color: '#2a475e' }) },
    { icon: '👥', name: 'Arkadaşlar', make: () => btn('Arkadaşlar', '👥', { type: 'open', target: 'steam://open/friends' }, { color: '#2a475e' }) },
    { icon: '🛒', name: 'Mağaza', make: () => btn('Steam Mağaza', '🛒', { type: 'open', target: 'steam://store' }, { color: '#2a475e' }) },
    { icon: '📺', name: 'Big Picture', make: () => btn('Big Picture', '📺', { type: 'open', target: 'steam://open/bigpicture' }, { color: '#2a475e' }) },
  ]],
];

// a sensible thing for an info tile to do when pressed
const WIDGET_ACTION = {
  cpu: () => ({ type: 'keys', keys: 'ctrl+shift+esc' }),
  ram: () => ({ type: 'keys', keys: 'ctrl+shift+esc' }),
  gpu: () => ({ type: 'keys', keys: 'ctrl+shift+esc' }),
  disk: (b) => ({ type: 'open', target: (b.drive || 'C:') + '\\' }),
  net: () => ({ type: 'open', target: 'ms-settings:network' }),
  clock: () => ({ type: 'open', target: 'ms-clock:' }),
  media: () => ({ type: 'media', key: 'playpause' }),
  voice: () => ({ type: 'open', target: 'discord://' }),
};

// ---------- state ----------

const S = {
  data: null,        // butonlar.json as it is being edited
  version: '',       // version of the file on disk this edit builds on
  forceSave: false,  // the file on disk was unreadable: the next save replaces it
  page: 0,
  sel: null,         // index of the selected button on the page
  area: null,        // { i, w, h }: empty squares picked together (drag across empty squares)
  sub: null,         // index of the opened tile of the selected stack
  tab: 'action',     // inspector tab: action | look | toggle
  dirty: false,
  saving: false,
  savePromise: null,
  saveError: '',
  editCount: 0,
  errors: [],        // [{ page, index, error }] from the server
  tileKeys: {},      // "page:index" -> under which key that tile's data comes
  ruleErrors: [],    // one text per rule ('' = fine)
  fatal: '',
  keys: [], media: [], info: {}, log: [], drives: [],
  undo: [], redo: [], lastPush: 0,
  apps: null, icons: null, clip: null,
  app: null,         // the desktop app (window.deckApp), null in a browser
  libQuery: '', actOpen: false, modalClose: null,
  els: {},
};

// ---------- small DOM helpers ----------

const $ = (sel, root = document) => root.querySelector(sel);

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k.startsWith('data-')) el.setAttribute(k, v);
      else el[k] = v;
    }
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

const field = (label, ...content) => h('div', { class: 'field' }, label ? h('label', { class: 'flabel', text: label }) : null, ...content);
const hint = (text) => h('p', { class: 'hint', text });
const row = (...content) => h('div', { class: 'row' }, ...content);

function check(label, checked, onChange, disabled = false) {
  return h('label', { class: 'check', style: disabled ? 'opacity:.5;cursor:default' : '' },
    h('input', { type: 'checkbox', checked: !!checked, disabled, onchange: (e) => onChange(e.target.checked) }),
    h('span', { text: label }));
}

function select(options, value, onChange) {
  const s = h('select', { onchange: (e) => onChange(e.target.value) },
    options.map(([v, label]) => h('option', { value: v, text: label })));
  s.value = value;
  return s;
}

function seg(options, value, onChange) {
  return h('div', { class: 'seg' }, options.map(([v, label]) =>
    h('button', { class: v === value ? 'on' : '', text: label, onclick: () => { if (v !== value) onChange(v); } })));
}

function number(value, min, max, onChange) {
  return h('input', {
    type: 'number', min, max, value, class: 'num',
    oninput: (e) => {
      const n = Math.round(Number(e.target.value));
      if (e.target.value !== '' && Number.isFinite(n) && n >= min && n <= max) onChange(n);
    },
  });
}

let toastTimer = null;
function toast(text, isError = false) {
  const t = $('#toast');
  t.textContent = text;
  t.className = 'toast show' + (isError ? ' err' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = 'toast' + (isError ? ' err' : ''); }, isError ? 4500 : 2600);
}

async function api(method, url, body) {
  try {
    const res = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    data.status = res.status;
    return data;
  } catch (e) {
    return { status: 0, ok: false, error: 'Control Deck\'e ulaşılamadı' };
  }
}

function isLight(color) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color || '');
  if (!m) return false;
  let x = m[1];
  if (x.length === 3) x = x.split('').map((c) => c + c).join('');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(x.substr(i, 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 170;
}

const clamp = (n, min, max, fallback) => (Number.isFinite(Number(n)) ? Math.min(max, Math.max(min, Math.round(Number(n)))) : fallback);
const curPage = () => S.data.pages[S.page];
const selButton = () => (S.sel === null ? null : curPage().buttons[S.sel] || null);
const inField = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName);
const iconUrl = (f) => '/icons/' + f.split('/').map(encodeURIComponent).join('/');
const copy = (o) => JSON.parse(JSON.stringify(o));

function setAt(list, index, value) {
  while (list.length < index) list.push(null);
  list[index] = value;
}

// ---------- editing, undo, saving ----------

function snapshot() { return JSON.stringify({ data: S.data, page: S.page, sel: S.sel }); }

function pushUndo(coalesce) {
  const now = Date.now();
  const merge = coalesce && now - S.lastPush < 1200;
  S.lastPush = now;
  if (merge) return;
  S.undo.push(snapshot());
  if (S.undo.length > 150) S.undo.shift();
  S.redo = [];
}

function restore(snap) {
  const o = JSON.parse(snap);
  S.data = o.data;
  S.page = Math.min(o.page, S.data.pages.length - 1);
  S.sel = o.sel;
  S.lastPush = 0;
  changed();
  renderAll();
}

function undo() { if (S.undo.length) { S.redo.push(snapshot()); restore(S.undo.pop()); } }
function redo() { if (S.redo.length) { S.undo.push(snapshot()); restore(S.redo.pop()); } }

/** Every change goes through here: undo step, re-render, save a moment later. */
function edit(fn, { coalesce = false, after = renderAll } = {}) {
  pushUndo(coalesce);
  fn();
  changed();
  if (after) after();
}

/** A field that sets obj[key] while typing; an empty value removes the key. */
const setter = (obj, key, after = renderGrid) => (value) => edit(() => {
  if (value === '' || value === undefined || value === null) delete obj[key];
  else obj[key] = value;
}, { coalesce: true, after });

function changed() {
  S.dirty = true;
  S.editCount++;
  renderSaveState();
  renderUndo();
  scheduleSave();
}

/** What gets saved: no trailing empty squares, no empty or default fields. */
function clean(data) {
  const out = copy(data);
  const cleanAction = (a) => {
    if (!a || typeof a !== 'object') return;
    for (const k of ['args', 'cwd', 'app']) if (a[k] === '') delete a[k];
    if (a.enter === false) delete a.enter;
    if (a.hidden === false && a.type !== 'cmd') delete a.hidden;
    if (a.repeat === 1) delete a.repeat;
    if (a.scan === false) delete a.scan;
    if (Array.isArray(a.steps)) a.steps.forEach(cleanAction);
  };
  const cleanLook = (b) => { for (const k of ['label', 'icon', 'color', 'textColor']) if (!b[k]) delete b[k]; };
  const panel = out.panel;
  if (panel && typeof panel === 'object') {
    if (!panel.idleHome) delete panel.idleHome;
    if (!panel.idleDim) delete panel.idleDim;
    if (panel.offlineClock !== false) delete panel.offlineClock;
    if (!panel.dcbar) delete panel.dcbar;
    if (!panel.rotate) delete panel.rotate;
    if (panel.night && !panel.night.on && Object.keys(panel.night).length <= 1) delete panel.night;
    if (!Object.keys(panel).length) delete out.panel;
  }
  for (const r of out.rules || []) if (r.action) cleanAction(r.action);
  for (const p of out.pages) {
    if (!p.hidden) delete p.hidden;
    if (!p.stay) delete p.stay;
    if (!p.rotate) delete p.rotate;
    if (!p.on) delete p.on;
    p.buttons = p.buttons.map((b) => b || null);
    while (p.buttons.length && !p.buttons[p.buttons.length - 1]) p.buttons.pop();
    for (const b of p.buttons) {
      if (!b) continue;
      cleanLook(b);
      if (b.labelPos === 'bottom') delete b.labelPos;
      if (b.textSize === 'm') delete b.textSize;
      if (b.iconSize === 'm') delete b.iconSize;
      if (!b.fill) delete b.fill;
      if (!b.confirm) delete b.confirm;
      if (b.span && (b.span.w || 1) <= 1 && (b.span.h || 1) <= 1) delete b.span;
      cleanAction(b.action);
      if (b.longPress) cleanAction(b.longPress);
      if (b.toggle) {
        cleanLook(b.toggle);
        if (b.toggle.action) cleanAction(b.toggle.action);
        else delete b.toggle.action;
      }
    }
  }
  return out;
}

let saveTimer = null;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => save(), 650);
}

async function save(force = false) {
  clearTimeout(saveTimer);
  if (S.saving) return S.savePromise;
  if (!S.dirty && !force) return;
  const editsAt = S.editCount;
  S.saving = true;
  S.saveError = '';
  renderSaveState();
  S.savePromise = api('POST', '/api/editor/save', { data: clean(S.data), base: S.version, force: force || S.forceSave });
  const r = await S.savePromise;
  S.saving = false;
  S.savePromise = null;
  if (r.status === 409) {
    const ok = confirm('Butonlar sen düzenlerken başka bir yerde de değişmiş (örneğin Not Defteri ile).\n\n' +
      'Tamam: benim değişikliklerim kalsın\nİptal: dışarıdaki hâli yükle (benim son değişikliklerim kaybolur)');
    if (ok) return save(true);
    return load();
  }
  if (!r.ok) {
    S.saveError = r.error || 'Kaydedilemedi';
    S.fatal = r.status === 400 ? r.error : S.fatal;
    renderSaveState();
    renderFatal();
    toast(S.saveError, true);
    return;
  }
  S.version = r.version;
  S.forceSave = false;
  S.fatal = '';
  if (S.editCount === editsAt) S.dirty = false;
  takeCheck(r);
  renderSaveState();
  renderGrid();
  renderErrorBox();
  renderFatal();
  if (S.dirty) scheduleSave(); // more changes came in while this save was on its way
}

// the app asks for this before it closes, so the last change is never lost
window.__deckFlush = async () => {
  clearTimeout(saveTimer);
  if (S.savePromise) await S.savePromise;
  if (S.dirty) await save();
  return true;
};

async function runCheck() {
  const r = await api('POST', '/api/editor/check', { data: clean(S.data) });
  takeCheck(r);
  if (r.fatal) S.fatal = r.fatal;
  renderGrid();
  renderErrorBox();
  renderFatal();
}

/** What the server found in the buttons: mistakes, and under which key each tile's data comes. */
function takeCheck(r) {
  S.errors = r.errors || [];
  S.ruleErrors = r.ruleErrors || [];
  if (r.tiles) S.tileKeys = r.tiles;
  const bad = (S.data.rules || []).some((x, i) => x.on !== false && S.ruleErrors[i]);
  const n = (S.data.rules || []).filter((x) => x.on !== false).length;
  $('#btn-rules').textContent = '🧭 Kurallar' + (n ? ` (${n})` : '') + (bad ? ' ⚠' : '');
  if (S.els.rulesDraw) S.els.rulesDraw();
}

const errorsAt = (page, index) => S.errors.filter((e) => e.page === page && e.index === index);

// ---------- load ----------

function normalize(data) {
  const d = data && typeof data === 'object' ? data : {};
  const grid = d.grid || {};
  d.grid = { columns: clamp(grid.columns, 1, 10, 5), rows: clamp(grid.rows, 1, 8, 3) };
  if (d.sound === undefined) d.sound = true;
  d.style = Object.assign({}, DEFAULT_STYLE, d.style && typeof d.style === 'object' ? d.style : {});
  if (!d.panel || typeof d.panel !== 'object' || Array.isArray(d.panel)) delete d.panel;
  else if (d.panel.night && (typeof d.panel.night !== 'object' || Array.isArray(d.panel.night))) delete d.panel.night;
  if (!Array.isArray(d.pages) || !d.pages.length) d.pages = [{ name: 'Ana Sayfa', buttons: [] }];
  d.pages = d.pages.map((p, i) => Object.assign({}, p, {
    name: p && p.name ? String(p.name) : `Sayfa ${i + 1}`,
    buttons: p && Array.isArray(p.buttons) ? p.buttons.map((b) => (b && typeof b === 'object' ? b : null)) : [],
  }));
  return d;
}

async function load(quiet = false) {
  const r = await api('GET', '/api/editor/state');
  if (r.status !== 200) {
    document.body.replaceChildren(h('p', { class: 'pad err', text: r.error || 'Control Deck açılamadı' }));
    return;
  }
  S.keys = r.keys;
  S.media = r.media;
  S.drives = r.drives || [];
  S.info = r.info;
  renderDeviceChoice();
  S.log = r.log || [];
  S.version = r.version;
  S.tileKeys = r.tiles || {};
  S.forceSave = !!r.parseError;
  S.data = normalize(r.parseError ? null : r.data);
  S.page = Math.min(S.page, S.data.pages.length - 1);
  if (S.sel !== null && !selButton()) S.sel = null;
  S.dirty = false;
  S.saveError = '';
  S.undo = [];
  S.redo = [];
  S.fatal = r.parseError ? `butonlar.json okunamadı (${r.parseError}). Boş bir düzenle başladın; bir değişiklik yaptığında dosyanın yerine geçer.` : '';
  renderAll();
  if (!r.parseError) runCheck();
  if (quiet) toast('Butonlar dışarıda değişti, yeniden yüklendi');
  const st = await api('GET', '/api/editor/stats');
  if (st.history) { DeckWidgets.load(st.history); DeckWidgets.refresh($('#grid')); }
  DeckWidgets.setCoverBase('/api/editor/cover?');
  const lv = await api('GET', '/api/editor/live');
  if (lv.status === 200) {
    for (const kind of ['media', 'voice', 'mixer', 'meter']) DeckWidgets.setLive(kind, lv[kind]);
    DeckWidgets.setTiles(lv.tiles);
    DeckWidgets.refresh(document);
  }
}

async function refreshInfo() {
  const r = await api('GET', '/api/editor/state');
  if (r.status === 200) { S.info = r.info; renderDevices(); renderDeviceChoice(); }
}

// live news from the server: outside edits, phones and tablets coming and going, presses, the log
function listen() {
  const es = new EventSource('/api/events?from=editor');
  es.addEventListener('config', (ev) => {
    let d = {};
    try { d = JSON.parse(ev.data); } catch (e) { return; }
    // our own save announces itself before its answer arrives: not an outside edit
    if (S.saving || !d.v || d.v === S.version) return;
    if (!S.dirty) load(true);
    else toast('Butonlar dışarıda değişti. Kaydederken hangisinin kalacağı sorulacak.', true);
  });
  es.addEventListener('stats', (ev) => {
    try { DeckWidgets.add(JSON.parse(ev.data)); } catch (e) { return; }
    DeckWidgets.refresh(document);
  });
  for (const kind of ['media', 'voice', 'mixer', 'meter']) {
    es.addEventListener(kind, (ev) => {
      try { DeckWidgets.setLive(kind, JSON.parse(ev.data)); } catch (e) { return; }
      DeckWidgets.refreshKind(document, kind);
    });
  }
  es.addEventListener('tile', (ev) => {
    try { const d = JSON.parse(ev.data); DeckWidgets.setTile(d.k, d.d); DeckWidgets.refreshTile(document, d.k); } catch (e) { /* skip */ }
  });
  es.addEventListener('ping', (ev) => DeckWidgets.setClock(Number(ev.data)));
  es.addEventListener('clients', (ev) => {
    try { S.info.clients = JSON.parse(ev.data).count; } catch (e) { return; }
    renderDevices();
    clearTimeout(S.els.devTimer);
    S.els.devTimer = setTimeout(refreshInfo, 1500); // maybe a new one: it can get pages of its own
  });
  es.addEventListener('pressed', (ev) => {
    let d = {};
    try { d = JSON.parse(ev.data); } catch (e) { return; }
    if (d.page === S.page) flashCell(d.index, d.ok);
  });
  es.addEventListener('log', (ev) => {
    try { S.log.push(JSON.parse(ev.data).line); } catch (e) { return; }
    if (S.log.length > 300) S.log.splice(0, S.log.length - 300);
    renderActivity();
  });
}

// ---------- rendering ----------

function renderAll() {
  renderDevices();
  renderSaveState();
  renderUndo();
  renderUpdate();
  renderPages();
  renderSide();
  renderPageHead();
  renderGrid();
  renderInspector();
  renderFatal();
  renderActivity();
}

function renderDevices() {
  const n = (S.info && S.info.clients) || 0;
  $('#devices').classList.toggle('on', n > 0);
  $('#devices-text').textContent = n ? `${n} cihaz bağlı` : 'Bağlı cihaz yok';
  const box = S.els.connectDevices;
  if (box && box.isConnected) {
    box.className = n ? 'good' : 'hint';
    box.textContent = n ? `✓ Şu an ${n} cihaz bağlı` : 'Henüz bağlı cihaz yok.';
  }
}

function renderSaveState() {
  const el = $('#save-state');
  if (S.saveError) {
    el.textContent = '⚠ Kaydedilemedi';
    el.className = 'save-state err';
    el.title = S.saveError + ' (tekrar denemek için tıkla)';
  } else if (S.saving || S.dirty) {
    el.textContent = 'Kaydediliyor…';
    el.className = 'save-state pending';
    el.title = '';
  } else {
    el.textContent = '✓ Kaydedildi';
    el.className = 'save-state';
    el.title = 'Her değişiklik kendiliğinden kaydedilir ve bağlı cihazlara anında gider';
  }
}

function renderUndo() {
  $('#undo').disabled = !S.undo.length;
  $('#redo').disabled = !S.redo.length;
}

function renderUpdate() {
  const slot = $('#update-slot');
  const u = S.app && S.app.update;
  if (u && u.state === 'ready') {
    slot.replaceChildren(h('button', { class: 'update-btn', text: `⬆ ${u.version} hazır: yeniden başlat`, title: 'Güncellemeyi kur', onclick: () => window.deckApp.installUpdate() }));
  } else if (u && u.state === 'downloading') {
    slot.replaceChildren(h('span', { class: 'update-note', text: `Güncelleme indiriliyor… %${u.percent || 0}` }));
  } else {
    slot.replaceChildren();
  }
}

function renderPages() {
  const ul = $('#pages');
  const pages = S.data.pages;
  ul.replaceChildren(...pages.map((p, i) => h('li', {
    class: (i === S.page ? 'active' : '') + (p.hidden ? ' folder' : ''), 'data-p': String(i), onclick: () => selectPage(i),
    title: p.hidden ? 'Klasör: sekmelerde görünmez, bir butonla açılır' : '',
  },
  h('span', { class: 'pname', text: (p.hidden ? '📂 ' : '') + p.name }),
  h('span', { class: 'pcount', text: String(p.buttons.filter(Boolean).length) }),
  h('span', { class: 'pbtns' },
    h('button', { title: 'Sayfayı çoğalt', text: '⧉', onclick: (e) => { e.stopPropagation(); duplicatePage(i); } }),
    h('button', { title: 'Yukarı taşı', text: '↑', disabled: i === 0, onclick: (e) => { e.stopPropagation(); movePage(i, -1); } }),
    h('button', { title: 'Aşağı taşı', text: '↓', disabled: i === pages.length - 1, onclick: (e) => { e.stopPropagation(); movePage(i, 1); } }),
    h('button', { title: 'Sayfayı sil', text: '✕', disabled: pages.length === 1, onclick: (e) => { e.stopPropagation(); deletePage(i); } })))));
}

function renderSide() {
  const g = S.data.grid;
  const st = S.data.style;
  $('#presets').replaceChildren(...PRESETS.map(([name, c, r]) => h('button', {
    class: 'preset' + (g.columns === c && g.rows === r ? ' on' : ''), title: `${c} sütun × ${r} satır`,
    onclick: () => edit(() => { S.data.grid = { columns: c, rows: r }; }, { after: () => { renderSide(); renderGrid(); } }),
  }, name, h('small', { text: `${c}×${r}` }))));
  $('#cols').value = g.columns;
  $('#rows').value = g.rows;
  styleSwatches($('#bg-colors'), 'background', BG_COLORS, '#0f1115');
  styleSwatches($('#key-colors'), 'keyColor', KEY_COLORS, '#232733');
  $('#radius').value = st.radius;
  $('#radius-val').textContent = st.radius + ' px';
  $('#gap').value = st.gap;
  $('#gap-val').textContent = st.gap + ' px';
  renderLookOpts();
  $('#show-bar').checked = st.bar !== false;
  $('#show-tabs').checked = st.tabs !== false;
  $('#sound').checked = S.data.sound !== false;
  renderPanelOpts();
}

/** Themes, wallpaper, font and the like (saved in butonlar.json under style). */
function renderLookOpts() {
  const st = S.data.style;
  const same = (t) => THEME_KEYS.every((k) => (st[k] || '') === (t[k] || (k === 'radius' ? DEFAULT_STYLE.radius : '')));
  $('#themes').replaceChildren(...THEMES.map(([name, t]) => h('button', {
    class: 'theme' + (same(t) && !st.wallpaper ? ' on' : ''), title: name,
    style: `background:${t.background || '#0f1115'};border-radius:${Math.min(12, (t.radius || 18) / 2)}px`,
    onclick: () => edit(() => {
      for (const k of THEME_KEYS) delete st[k];
      Object.assign(st, { radius: DEFAULT_STYLE.radius }, t);
    }, { after: () => { renderSide(); renderGrid(); } }),
  }, h('i', { style: `background:${t.keyColor || '#232733'}` }), h('i', { style: `background:${t.keyColor || '#232733'}` }), h('span', { text: name, style: isLight(t.background || '#000000') ? 'color:#222' : null }))));

  const redraw = () => { renderLookOpts(); renderGrid(); };
  const set = (k, v, opts) => edit(() => { if (v === '' || v === undefined || v === false) delete st[k]; else st[k] = v; }, Object.assign({ after: redraw }, opts));
  const slide = (label, key, min, max, fallback, unit) => {
    const val = h('span', { class: 'val', text: (st[key] === undefined ? fallback : st[key]) + unit });
    return h('div', { class: 'field' }, h('label', { class: 'flabel' }, label + ' ', val), h('input', {
      type: 'range', class: 'range', min, max, value: st[key] === undefined ? fallback : st[key],
      oninput: (e) => {
        const v = Number(e.target.value);
        set(key, v === fallback ? undefined : v, { coalesce: true, after: () => { val.textContent = v + unit; renderGrid(); } });
      },
    }));
  };
  const file = h('input', {
    type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true,
    onchange: async (e) => {
      const f = e.target.files[0];
      e.target.value = '';
      const name = await uploadImage(f, 2048);
      // see-through buttons show the picture behind them
      if (name) edit(() => { st.wallpaper = name; if (st.glass === undefined) st.glass = 70; }, { after: redraw });
    },
  });
  $('#look-opts').replaceChildren(...[
    field('Duvar kâğıdı', row(
      st.wallpaper ? h('img', { class: 'wall-thumb', src: iconUrl(st.wallpaper), alt: '' }) : null,
      h('label', { class: 'upload', title: 'png, jpg, webp ya da gif' }, st.wallpaper ? 'Değiştir' : '🖼️ Resim seç', file),
      st.wallpaper ? h('button', { class: 'ghost', text: 'Kaldır', onclick: () => edit(() => { delete st.wallpaper; if (st.glass === 70) delete st.glass; }, { after: redraw }) }) : null)),
    st.wallpaper ? slide('Duvar kâğıdını karart', 'wallDim', 0, 90, 45, '%') : null,
    st.wallpaper ? slide('Bulanıklık', 'wallBlur', 0, 30, 0, ' px') : null,
    slide('Butonların doluluğu', 'glass', 10, 100, 100, '%'),
    field('Yazı tipi', select(FONTS, st.font || '', (v) => set('font', v))),
    field('Sayfa geçişi', select(ANIMS, st.anim || 'zoom', (v) => set('anim', v === 'zoom' ? undefined : v))),
    check('Simgeler yuvarlak kare üstünde dursun', !!st.iconBox, (v) => set('iconBox', v)),
    check('🎨 Arka plan, çalan şarkının kapağının rengini alsın', !!st.tint, (v) => set('tint', v)),
  ].filter(Boolean));
}

/** How the phones and tablets behave when nobody touches them (saved in butonlar.json, so every device follows). */
function renderPanelOpts() {
  const box = $('#panel-opts');
  const p = S.data.panel || {};
  const n = p.night || {};
  const set = (fn) => edit(() => { S.data.panel = Object.assign({}, S.data.panel); fn(S.data.panel); }, { after: () => { renderPanelOpts(); renderPageHead(); } });
  const setNight = (fn) => set((q) => { q.night = Object.assign({ on: false, from: '23:00', to: '07:00' }, q.night); fn(q.night); });
  const time = (key, fallback) => h('input', {
    type: 'time', class: 'time', value: n[key] || fallback,
    onchange: (e) => { if (e.target.value) setNight((x) => { x[key] = e.target.value; }); },
  });
  const brightVal = h('span', { class: 'val', text: (n.bright || 60) + '%' });
  const bright = h('input', {
    type: 'range', class: 'range', min: 10, max: 100, step: 5, value: n.bright || 60,
    oninput: (e) => edit(() => {
      S.data.panel = Object.assign({}, S.data.panel);
      S.data.panel.night = Object.assign({}, S.data.panel.night, { bright: Number(e.target.value) });
    }, { coalesce: true, after: () => { brightVal.textContent = e.target.value + '%'; } }),
  });
  box.replaceChildren(...[
    check('🌙 Gece ekranı: belli saatlerde karanlık ve büyük saat', !!n.on, (v) => setNight((x) => { x.on = v; })),
    n.on ? h('div', { class: 'sub-opts' },
      h('div', { class: 'row' }, time('from', '23:00'), h('span', { class: 'times', text: '–' }), time('to', '07:00')),
      field('Saatin rengi', seg(CLOCK_COLORS, n.clock || 'warm', (v) => setNight((x) => { x.clock = v; }))),
      h('div', { class: 'field' }, h('label', { class: 'flabel' }, 'Saatin parlaklığı ', brightVal), bright),
      hint('Bu saatlerde 15 saniye dokunulmazsa butonlar kaybolur, siyah ekranda saat kalır. Dokununca geri gelir.')) : null,
    field('Dokunulmazsa ilk sayfaya dön', select(IDLE_HOME.map(([v, t]) => [String(v), t]), String(p.idleHome || 0), (v) => set((q) => { q.idleHome = Number(v); }))),
    field('Dokunulmazsa ekranı karart', select(IDLE_DIM.map(([v, t]) => [String(v), t]), String(p.idleDim || 0), (v) => set((q) => { q.idleDim = Number(v); }))),
    field('Sayfalar kendiliğinden sırayla dönsün', select(ROTATE.map(([v, t]) => [String(v), t]), String(p.rotate || 0), (v) => set((q) => { q.rotate = Number(v); }))),
    p.rotate ? hint(`Kimse dokunmazken, sayfa adının yanındaki "🔄 Sırayla gösterilsin" işaretli sayfalar döner (en az 2 sayfa). Şu an işaretli: ${S.data.pages.filter((x) => x.rotate).length}.`) : null,
    check('💬 Discord\'da ses kanalındayken altta şerit göster', !!p.dcbar, (v) => set((q) => { q.dcbar = v; })),
    check('🎚️ Ses çubuklarında anlık ses seviyesi görünsün', p.levels !== false, (v) => set((q) => { if (v) delete q.levels; else q.levels = false; })),
    check('☀️ Ekran hep açık kalsın (deneysel)', !!p.awake, (v) => set((q) => { if (v) q.awake = true; else delete q.awake; })),
    p.awake ? hint('Tablet, sessiz ve siyah küçük bir video çalarak uyanık tutulur; panele bir kez dokununca başlar. Tablette müzik çalıyorsa durabilir. Şarjda tut. İşe yaramazsa cihazın "Otomatik Kilit" ayarını kapat.') : null,
    check('Bilgisayar kapalıyken saat göster', p.offlineClock !== false, (v) => set((q) => { q.offlineClock = v; })),
    hint('Bir web sayfası ekran parlaklığını değiştiremez: karartınca ekran siyaha döner. Tablet hiç kilitlenmesin istiyorsan cihazın kendi "Otomatik Kilit" ayarını kapat.'),
  ].filter(Boolean));
}

function styleSwatches(el, key, list, fallback) {
  const st = S.data.style;
  const mark = () => {
    const now = (st[key] || '').toLowerCase();
    for (const s of el.querySelectorAll('.swatch')) s.classList.toggle('on', s.getAttribute('data-c').toLowerCase() === now);
  };
  el.replaceChildren(
    ...list.map((c) => h('button', {
      class: 'swatch' + (c ? '' : ' none'), style: c ? `background:${c}` : '', title: c || 'Varsayılan', text: c ? '' : 'Varsayılan', 'data-c': c,
      onclick: () => edit(() => { if (c) st[key] = c; else delete st[key]; }, { after: () => { mark(); renderGrid(); } }),
    })),
    h('input', {
      type: 'color', title: 'Başka bir renk seç', value: /^#[0-9a-f]{6}$/i.test(st[key] || '') ? st[key] : fallback,
      oninput: (e) => edit(() => { st[key] = e.target.value; }, { coalesce: true, after: () => { mark(); renderGrid(); } }),
    }));
  mark();
}

/** "Bu sayfa hangi cihazlarda görünsün?": kinds of devices and the ones we know by name. */
function renderDeviceChoice() {
  const el = $('#page-on');
  const now = S.data ? curPage().on || '' : '';
  const own = (S.info.devices || []).map((d) => ['d:' + d.id, 'Sadece: ' + d.name]);
  if (now.startsWith('d:') && !own.some(([v]) => v === now)) own.push([now, 'Sadece: silinmiş bir cihaz']);
  el.replaceChildren(...[['', '📱 Her cihazda'], ['tablet', 'Sadece tablette'], ['phone', 'Sadece telefonda'], ...own].map(([value, text]) => h('option', { value, text })));
  el.value = now;
}

function renderPageHead() {
  $('#page-name').value = curPage().name;
  $('#page-hidden').checked = !!curPage().hidden;
  $('#page-stay').checked = !!curPage().stay;
  $('#page-stay-wrap').hidden = !(S.data.panel && S.data.panel.idleHome > 0);
  $('#page-rotate').checked = !!curPage().rotate;
  renderDeviceChoice();
  $('#page-rotate-wrap').hidden = !(S.data.panel && S.data.panel.rotate > 0);
}

// ---------- squares: big buttons cover several (layout math shared with the iPad, in /widgets.js) ----------

const pageLayout = (page) => DeckWidgets.layout(page.buttons, S.data.grid.columns, S.data.grid.rows);
const spanOf = (b) => DeckWidgets.spanOf(b);

function gridSize(page) {
  const L = pageLayout(page);
  return { cols: L.cols, rows: L.rows };
}

/** Squares in use: by a button or under a big one. `except`: leave that button's own squares out. */
function takenSquares(page, except = null) {
  const L = pageLayout(page);
  const set = new Set();
  for (const it of L.items) {
    if (!it.b || it.i === except) continue;
    for (let y = 0; y < it.h; y++) for (let x = 0; x < it.w; x++) set.add((it.r + y) * L.cols + it.c + x);
  }
  return set;
}

function fitsAt(page, index, w, h, except = null) {
  const cols = S.data.grid.columns;
  const r = Math.floor(index / cols);
  const c = index % cols;
  if (c + w > cols) return false;
  const taken = takenSquares(page, except);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (taken.has((r + y) * cols + c + x)) return false;
  return true;
}

/** The first place (from `from` on) where a w x h button fits; past the last row if need be. */
function findSpot(page, w = 1, h = 1, from = 0) {
  const cols = S.data.grid.columns;
  w = Math.min(w, cols);
  const taken = takenSquares(page);
  for (let i = from; ; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    if (c + w > cols) continue;
    let ok = true;
    for (let y = 0; y < h && ok; y++) for (let x = 0; x < w; x++) if (taken.has((r + y) * cols + c + x)) { ok = false; break; }
    if (ok) return i;
  }
}

/** How many squares big buttons lose because something is in the way (0 when every one has its full size). */
function lostSquares(buttons) {
  const L = DeckWidgets.layout(buttons, S.data.grid.columns, S.data.grid.rows);
  let lost = 0;
  for (const it of L.items) if (it.b) { const s = spanOf(it.b); lost += s.w * s.h - it.w * it.h; }
  return lost;
}

function renderGrid() {
  const page = curPage();
  const st = S.data.style;
  const { cols, rows } = gridSize(page);
  const screen = $('#screen');
  screen.style.background = st.background || '';
  screen.style.setProperty('--k', String((screen.clientWidth || 700) / 1024));
  screen.style.setProperty('--radius', String(st.radius));
  screen.style.setProperty('--gap', String(st.gap));
  screen.style.setProperty('--keycolor', DeckWidgets.look.glass(st.keyColor || '#232733', st));
  screen.style.fontFamily = DeckWidgets.look.font(st);
  screen.classList.toggle('lightbg', !st.wallpaper && isLight(st.background));
  $('#grid').classList.toggle('ibox', !!st.iconBox);
  DeckWidgets.look.wall($('#pv-wall'), st);
  screen.classList.toggle('in-folder', !!page.hidden);
  $('#pv-bar').hidden = st.bar === false && !page.hidden; // a folder keeps its bar for the ‹ Geri button
  const grid = $('#grid');
  grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  grid.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
  const k = (screen.clientWidth || 700) / 1024; // the size of the names, as sizeKeys() in the panel's app.js
  const side = Math.min(1024 / cols, 700 / rows) - st.gap;
  screen.style.setProperty('--lbl', (Math.max(11, Math.min(19, side * 0.12)) * k).toFixed(1) + 'px');
  const cells = pageLayout(page).items.map(renderCell);
  if (S.area) cells.push(areaBox(S.area, true));
  grid.replaceChildren(...cells);
  DeckWidgets.fitAll(grid);

  $('#pv-title').textContent = page.name;
  renderClock();
  const visible = S.data.pages.map((p, i) => [p, i]).filter(([p]) => !p.hidden);
  $('#pv-tabs').replaceChildren(...(st.tabs !== false && visible.length > 1 ? visible.map(([p, i]) =>
    h('span', { class: 'tab' + (i === S.page ? ' active' : ''), text: p.name, onclick: () => selectPage(i) })) : []));
  refreshMini();
}

function renderClock() {
  const now = new Date();
  $('#pv-clock').textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function iconNode(icon) {
  if (IMAGE.test(icon)) return h('img', { src: iconUrl(icon), alt: '', draggable: false });
  return icon;
}

/** The look of a button, or of its second state (empty fields of the second state fall back to the first). */
function lookOf(b, alt) {
  const t = alt && b.toggle ? b.toggle : null;
  const pick = (k) => (t && t[k] ? t[k] : b[k] || '');
  return { label: pick('label'), icon: pick('icon'), color: pick('color'), textColor: pick('textColor') };
}

/** at: [page, index], for the tiles inside a stack */
function tileNode(b, key = '', at = null) {
  const bg = b.color || (S.data && S.data.style.keyColor);
  const node = h('div', { class: 'key widget' + (!b.textColor && isLight(bg) ? ' light' : '') });
  if (b.color) node.style.backgroundColor = DeckWidgets.look.glass(b.color, S.data.style);
  if (b.textColor) node.style.color = b.textColor;
  const [page, index] = at || [];
  const w = DeckWidgets.create(b, key, at ? (n) => tileKeyAt(page, index + '.' + n) : undefined);
  if (b.widget === 'stack' && S.sub !== null && b === selButton() && w.kids[S.sub]) DeckWidgets.EXT.stack.hold(w, S.sub); // the one being edited
  node.append(w);
  return node;
}

const tileKeyAt = (page, index) => S.tileKeys[page + ':' + index] || '';

function keyNode(b, { alt = false, tileKey = '', at = null } = {}) {
  if (b.widget) return tileNode(b, tileKey, at);
  const L = lookOf(b, alt);
  const img = IMAGE.test(L.icon);
  const cls = ['key'];
  if (!L.textColor && isLight(L.color || (S.data && S.data.style.keyColor))) cls.push('light');
  if (!L.label) cls.push('nolabel');
  if (!L.icon) cls.push('noicon');
  if (b.fill && img) cls.push('fill');
  if (b.labelPos === 'top') cls.push('lp-top');
  if (b.textSize === 's' || b.textSize === 'l') cls.push('ts-' + b.textSize);
  if (b.iconSize === 's' || b.iconSize === 'l') cls.push('is-' + b.iconSize);
  const key = h('div', { class: cls.join(' ') },
    L.icon ? h('div', { class: 'ico' }, iconNode(L.icon)) : null,
    L.label ? h('div', { class: 'lbl', text: L.label, style: L.textColor ? 'color:' + L.textColor : null }) : null);
  if (L.color) key.style.backgroundColor = DeckWidgets.look.glass(L.color, S.data.style);
  if (L.textColor) key.style.color = L.textColor;
  return key;
}

function renderCell(it) {
  const { b, i } = it;
  const cell = h('div', { class: 'cell' + (b ? '' : ' empty') + (S.sel === i ? ' sel' : ''), 'data-i': String(i) });
  DeckWidgets.place(cell, it);
  if (b && b.widget) {
    const key = tileNode(b, tileKeyAt(S.page, i), [S.page, i]);
    const errs = errorsAt(S.page, i);
    key.title = errs.length ? errs[0].error : (DeckWidgets.TYPES[b.widget] || {}).name || '';
    if (errs.length) key.append(h('div', { class: 'warn', text: '!' }));
    if (b.action) key.append(h('div', { class: 'type', text: TYPE_ICON[b.action.type] || '' }));
    if (b.longPress) key.append(h('div', { class: 'badge long', text: '••• uzun' }));
    cell.append(key);
  } else if (b) {
    const errs = errorsAt(S.page, i);
    const key = keyNode(b, { alt: S.sel === i && S.tab === 'toggle' });
    if (b.confirm) key.append(h('div', { class: 'badge hold', text: '✋' }));
    if (b.toggle) key.append(h('div', { class: 'badge tgl', text: S.sel === i && S.tab === 'toggle' ? '⇄ 2. durum' : '⇄' }));
    if (b.longPress) key.append(h('div', { class: 'badge long', text: '••• uzun' }));
    if (errs.length) key.append(h('div', { class: 'warn', text: '!' }));
    key.append(h('div', { class: 'type', text: TYPE_ICON[b.action && b.action.type] || '' }));
    if (errs.length) key.title = errs[0].error;
    cell.append(key);
  } else {
    cell.append(h('div', { class: 'plus', text: '+' }));
  }
  cell.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    pointer = { kind: 'cell', from: i, x: e.clientX, y: e.clientY, el: cell, started: false, ghost: null, target: null };
  });
  return cell;
}

function refreshMini() {
  const mini = S.els.mini;
  const b = selButton();
  if (!mini || !mini.isConnected || !b) return;
  mini.replaceChildren(keyNode(b, { alt: S.tab === 'toggle', tileKey: tileKeyAt(S.page, S.sel), at: [S.page, S.sel] }));
  DeckWidgets.fitAll(mini);
  const title = $('.insp-title b');
  if (title) title.textContent = b.widget ? DeckWidgets.titleOf(b) : b.label || b.icon || 'Buton';
}

function flashCell(index, ok) {
  const cell = $(`#grid .cell[data-i="${index}"]`);
  if (!cell) return;
  cell.classList.remove('ok', 'bad');
  void cell.offsetWidth;
  cell.classList.add(ok ? 'ok' : 'bad');
  setTimeout(() => cell.classList.remove('ok', 'bad'), 700);
}

function renderFatal() {
  const box = $('#fatal');
  box.hidden = !S.fatal;
  box.textContent = S.fatal ? '⚠ ' + S.fatal : '';
}

function renderErrorBox() {
  const box = S.els.errorBox;
  if (!box || !box.isConnected) return;
  const errs = S.sel === null ? [] : errorsAt(S.page, S.sel);
  box.hidden = !errs.length;
  box.textContent = errs.map((e) => '⚠ ' + e.error).join('\n');
}

function renderActivity() {
  const last = S.log[S.log.length - 1] || 'Henüz bir şey olmadı';
  $('#act-last').textContent = last.replace(/^\[\d\d:\d\d:\d\d\] /, '');
  const list = $('#act-list');
  list.hidden = !S.actOpen;
  $('.act-arrow').textContent = S.actOpen ? '▾' : '▴';
  if (!S.actOpen) return;
  list.replaceChildren(...S.log.slice(-120).map((l) => h('li', { text: l })));
  list.scrollTop = list.scrollHeight;
}

// ---------- dragging: buttons between squares and pages, actions from the library, picking an area ----------

let pointer = null;

/** The outline of picked squares (or of where a dragged big button would land), laid over the grid. */
function areaBox(a, picked, bad = false) {
  const cols = S.data.grid.columns;
  const box = h('div', { class: 'area-box' + (picked ? ' picked' : '') + (bad ? ' bad' : '') },
    picked || a.w * a.h > 1 ? h('span', { text: `${a.w} × ${a.h}` }) : null);
  DeckWidgets.place(box, { r: Math.floor(a.i / cols), c: a.i % cols, w: a.w, h: a.h });
  return box;
}

/** The square (or big button) under the pointer; in the thin gap between squares, the nearest one. */
function cellAt(x, y) {
  const el = document.elementFromPoint(x, y);
  const cell = el && el.closest('#grid .cell');
  if (cell || !el || !el.closest('#grid')) return cell || null;
  let best = null;
  let bestD = Infinity;
  for (const c of document.querySelectorAll('#grid .cell')) {
    const r = c.getBoundingClientRect();
    const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}

/** Squares from the one the drag started on to the one under the pointer (a big button counts whole). */
function areaFrom(p, x, y) {
  const cell = cellAt(x, y);
  if (!cell) return p.area || null;
  const cols = S.data.grid.columns;
  const r0 = Math.floor(p.from / cols);
  const c0 = p.from % cols;
  const i = Number(cell.getAttribute('data-i'));
  const b = curPage().buttons[i];
  const s = b ? pageLayout(curPage()).items.find((it) => it.i === i) : { w: 1, h: 1 };
  const r1 = Math.floor(i / cols);
  const c1 = i % cols;
  const top = Math.min(r0, r1);
  const left = Math.min(c0, c1);
  const bottom = Math.max(r0, r1 + s.h - 1);
  const right = Math.max(c0, c1 + s.w - 1);
  const a = { i: top * cols + left, w: right - left + 1, h: bottom - top + 1 };
  a.ok = fitsAt(curPage(), a.i, a.w, a.h);
  return a;
}

function showArea(p, a) {
  if (p.box) p.box.remove();
  p.box = a ? areaBox(a, false, !a.ok) : null;
  if (p.box) $('#grid').append(p.box);
}

/** Where a dragged button lands: on another button = swap; on free squares = there, keeping the grip. */
function landingOf(p, t, x, y) {
  const page = curPage();
  const cols = S.data.grid.columns;
  let to = t.cell;
  const own = to === p.from;
  if (own) {
    // still over its old place: which of its squares is under the pointer
    const it = pageLayout(page).items.find((q) => q.i === p.from) || { w: 1, h: 1 };
    const r = t.el.getBoundingClientRect();
    const sx = Math.min(it.w - 1, Math.max(0, Math.floor(((x - r.left) / r.width) * it.w)));
    const sy = Math.min(it.h - 1, Math.max(0, Math.floor(((y - r.top) / r.height) * it.h)));
    to = p.from + sy * cols + sx;
  }
  if ((own || !page.buttons[to]) && (p.gx || p.gy)) {
    const r = Math.max(0, Math.floor(to / cols) - p.gy);
    const c = Math.max(0, to % cols - p.gx);
    to = r * cols + c;
  }
  const trial = page.buttons.slice();
  const a = trial[p.from] || null;
  const b = trial[to] || null;
  setAt(trial, to, a);
  setAt(trial, p.from, b);
  const s = spanOf(a);
  return { to, w: s.w, h: s.h, ok: to !== p.from && lostSquares(trial) <= lostSquares(page.buttons) };
}

function dropTargetAt(x, y) {
  const cell = cellAt(x, y);
  if (cell) return { el: cell, cell: Number(cell.getAttribute('data-i')) };
  const el = document.elementFromPoint(x, y);
  const li = el && el.closest('#pages li');
  if (li) return { el: li, page: Number(li.getAttribute('data-p')) };
  return null;
}

function startDrag(p) {
  p.started = true;
  let size;
  let content;
  if (p.kind === 'cell') {
    S.drag = p.from;
    const r = p.el.getBoundingClientRect();
    size = { w: r.width, h: r.height };
    p.dx = p.x - r.left;
    p.dy = p.y - r.top;
    const it = pageLayout(curPage()).items.find((x) => x.i === p.from) || { w: 1, h: 1 };
    p.gx = Math.min(it.w - 1, Math.floor((p.dx / r.width) * it.w)); // which square of a big button was grabbed
    p.gy = Math.min(it.h - 1, Math.floor((p.dy / r.height) * it.h));
    content = p.el.firstChild.cloneNode(true);
    p.el.classList.add('dragging');
  } else {
    const first = $('#grid .cell');
    const r = first ? first.getBoundingClientRect() : { width: 110, height: 110 };
    size = { w: r.width, h: r.height };
    p.dx = size.w / 2;
    p.dy = size.h / 2;
    content = p.item.special
      ? keyNode(p.item.special === 'folder' ? { icon: '📂', color: '#3c3f8f' } : { icon: p.item.icon, color: '#2b6cb0' })
      : keyNode(clean(p.item.make()));
  }
  p.ghost = h('div', { class: 'cell drag-ghost', style: `width:${size.w}px;height:${size.h}px;border-radius:${S.data.style.radius * 0.7}px` }, content);
  document.body.append(p.ghost);
}

window.addEventListener('pointermove', (e) => {
  const p = pointer;
  if (!p) return;
  if (!p.started) {
    if (Math.abs(e.clientX - p.x) < 6 && Math.abs(e.clientY - p.y) < 6) return;
    if (p.kind === 'cell' && !curPage().buttons[p.from]) {
      // dragging across empty squares picks them together, for a big button or an info tile
      p.kind = 'area';
      p.started = true;
      if (S.area) { S.area = null; renderGrid(); }
    } else {
      startDrag(p);
    }
  }
  if (p.kind === 'area') {
    p.area = areaFrom(p, e.clientX, e.clientY);
    showArea(p, p.area);
    return;
  }
  p.ghost.style.transform = `translate(${e.clientX - p.dx}px, ${e.clientY - p.dy}px)`;
  const t = dropTargetAt(e.clientX, e.clientY);
  if (p.target && (!t || t.el !== p.target.el)) p.target.el.classList.remove('over', 'drop');
  if (t && t.cell !== undefined && p.kind === 'lib') t.el.classList.add('over');
  if (t && t.page !== undefined && p.kind === 'cell' && t.page !== S.page) t.el.classList.add('drop');
  if (p.kind === 'cell') {
    p.land = t && t.cell !== undefined ? landingOf(p, t, e.clientX, e.clientY) : null;
    showArea(p, p.land && p.land.to !== p.from ? { i: p.land.to, w: p.land.w, h: p.land.h, ok: p.land.ok } : null);
  }
  p.target = t;
});

function endDrag(p) {
  if (p.ghost) p.ghost.remove();
  if (p.box) p.box.remove();
  if (p.el) p.el.classList.remove('dragging');
  if (p.target) p.target.el.classList.remove('over', 'drop');
  S.drag = null;
}

window.addEventListener('pointercancel', () => {
  const p = pointer;
  pointer = null;
  if (p && p.started) { endDrag(p); renderGrid(); }
});

window.addEventListener('pointerup', (e) => {
  const p = pointer;
  if (!p) return;
  pointer = null;
  if (!p.started) {
    if (p.kind === 'lib') { addFromLibrary(p.item); return; }
    const t = dropTargetAt(e.clientX, e.clientY);
    if (t && t.cell === p.from) clickCell(p.from);
    return;
  }
  endDrag(p);
  if (p.kind === 'area') { pickArea(p.area); return; }
  const t = dropTargetAt(e.clientX, e.clientY);
  if (p.kind === 'lib') {
    if (t && t.cell !== undefined) placeLibrary(p.item, t.cell);
    return;
  }
  if (t && t.cell !== undefined) {
    const land = landingOf(p, t, e.clientX, e.clientY);
    if (land.to === p.from) renderGrid();
    else if (!land.ok) { toast('Oraya sığmıyor: büyük buton için yeterince boş kare yok', true); renderGrid(); } else moveButton(p.from, land.to);
  } else if (t && t.page !== undefined) moveToPage(p.from, t.page);
  else renderGrid();
});

// ---------- images: upload, drop, paste ----------

const toBase64 = (blob) => new Promise((resolve, reject) => {
  const fr = new FileReader();
  fr.onload = () => resolve(String(fr.result).split(',')[1]);
  fr.onerror = () => reject(new Error('Dosya okunamadı'));
  fr.readAsDataURL(blob);
});

/** Photos are made small (the iPad mini 2 has little memory); GIF and SVG stay as they are. */
async function shrink(file, max) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const ht = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = ht;
  canvas.getContext('2d').drawImage(bmp, 0, 0, w, ht);
  const jpeg = file.type === 'image/jpeg' || max > 1000; // a wallpaper as PNG would be many megabytes
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, jpeg ? 'image/jpeg' : 'image/png', 0.9));
  return { data: await toBase64(blob), ext: jpeg ? '.jpg' : '.png' };
}

async function uploadImage(file, size = 384) {
  if (!file || !/^image\//.test(file.type)) { toast('Sadece resim dosyası olur (png, jpg, gif, webp, svg)', true); return null; }
  let name = file.name || 'resim.png';
  let data;
  try {
    if (/gif|svg/.test(file.type)) {
      if (file.size > 3 * 1024 * 1024) throw new Error('GIF ve SVG en fazla 3 MB olabilir');
      data = await toBase64(file);
    } else {
      const r = await shrink(file, size);
      data = r.data;
      name = name.replace(/\.[^.]+$/, '') + r.ext;
    }
  } catch (e) {
    toast(e.message || 'Resim okunamadı', true);
    return null;
  }
  const r = await api('POST', '/api/editor/icon', { name, data });
  if (!r.ok) { toast(r.error || 'Yüklenemedi', true); return null; }
  S.icons = null;
  return r.file;
}

const imageFile = (dt) => [...((dt && dt.files) || [])].find((f) => /^image\//.test(f.type)) || null;
const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');

function iconUses(file) {
  let n = S.data.style.wallpaper === file ? 1 : 0;
  for (const p of S.data.pages) for (const b of p.buttons) {
    if (!b) continue;
    if (b.icon === file) n++;
    if (b.toggle && b.toggle.icon === file) n++;
  }
  return n;
}

async function deleteImage(file) {
  const n = iconUses(file);
  if (n && !confirm(`Bu resim ${n} yerde kullanılıyor. Yine de silinsin mi? (O butonlar simgesiz kalır)`)) return false;
  const r = await api('POST', '/api/editor/icon/delete', { name: file });
  if (!r.ok) { toast(r.error || 'Silinemedi', true); return false; }
  S.icons = null;
  if (n) {
    edit(() => {
      if (S.data.style.wallpaper === file) delete S.data.style.wallpaper;
      for (const p of S.data.pages) for (const b of p.buttons) {
        if (!b) continue;
        if (b.icon === file) delete b.icon;
        if (b.toggle && b.toggle.icon === file) delete b.toggle.icon;
      }
    }, { after: renderGrid });
  }
  return true;
}

function canAppIcon(a) {
  if (!a || a.type !== 'open' || !a.target) return false;
  if (/^shell:AppsFolder\\/i.test(a.args || '')) return true;
  return !/^[a-z][a-z0-9+.-]*:(?!\\)/i.test(a.target); // not a web address or a "ms-settings:" style link
}

async function fetchAppIcon(b, quiet = false) {
  const r = await api('POST', '/api/editor/app-icon', { action: b.action, name: b.action.app || b.label });
  if (!r.ok) { if (!quiet) toast(r.error || 'Simge alınamadı', true); return null; }
  S.icons = null;
  return r.file;
}

// a picture dropped from Explorer onto a square becomes that button's icon
const gridEl = $('#grid');
gridEl.addEventListener('dragover', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  const cell = e.target.closest('.cell');
  for (const c of gridEl.querySelectorAll('.file-over')) if (c !== cell) c.classList.remove('file-over');
  if (cell) cell.classList.add('file-over');
});
gridEl.addEventListener('dragleave', (e) => {
  if (!gridEl.contains(e.relatedTarget)) for (const c of gridEl.querySelectorAll('.file-over')) c.classList.remove('file-over');
});
gridEl.addEventListener('drop', async (e) => {
  e.preventDefault();
  for (const c of gridEl.querySelectorAll('.file-over')) c.classList.remove('file-over');
  const cell = e.target.closest('.cell');
  const file = imageFile(e.dataTransfer);
  if (!cell || !file) return;
  const index = Number(cell.getAttribute('data-i'));
  const page = curPage();
  const name = await uploadImage(file);
  if (!name) return;
  edit(() => {
    const b = page.buttons[index];
    if (b) b.icon = name;
    else setAt(page.buttons, index, { icon: name, action: DEFAULT_ACTION.open() });
  });
  flashNew(index);
  toast('Resim butona eklendi ✓');
});
// a file dropped anywhere else must not open in the window
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

// ---------- pages ----------

function selectPage(i) {
  if (i === S.page) return;
  S.page = i;
  S.sel = null;
  renderAll();
}

function movePage(i, d) {
  const j = i + d;
  edit(() => {
    const pages = S.data.pages;
    [pages[i], pages[j]] = [pages[j], pages[i]];
    if (S.page === i) S.page = j;
    else if (S.page === j) S.page = i;
  });
}

function deletePage(i) {
  const p = S.data.pages[i];
  const count = p.buttons.filter(Boolean).length;
  if (!confirm(`"${p.name}" ${p.hidden ? 'klasörü' : 'sayfası'}${count ? ` ve içindeki ${count} buton` : ''} silinsin mi? (Ctrl+Z ile geri alabilirsin)`)) return;
  edit(() => {
    S.data.pages.splice(i, 1);
    S.page = Math.min(S.page, S.data.pages.length - 1);
    S.sel = null;
  });
}

function uniquePageName(base) {
  const names = new Set(S.data.pages.map((p) => p.name));
  if (!names.has(base)) return base;
  for (let n = 2; ; n++) if (!names.has(`${base} ${n}`)) return `${base} ${n}`;
}

function addPage() {
  edit(() => {
    S.data.pages.push({ name: uniquePageName('Yeni Sayfa'), buttons: [] });
    S.page = S.data.pages.length - 1;
    S.sel = null;
  });
  $('#page-name').focus();
  $('#page-name').select();
}

function duplicatePage(i) {
  edit(() => {
    const p = copy(S.data.pages[i]);
    p.name = uniquePageName(p.name + ' (kopya)');
    p.buttons.forEach(freshId);
    S.data.pages.splice(i + 1, 0, p);
    S.page = i + 1;
    S.sel = null;
  });
}

function firstEmpty(page) {
  return findSpot(page);
}

/** A folder is a page hidden from the tabs, opened by a button; the panel shows ‹ Geri on it. */
function createFolder(index, open) {
  const parent = S.page;
  const name = uniquePageName('Klasör');
  const { cols, rows } = gridSize(S.data.pages[parent]);
  const where = index >= cols * rows ? ' (sayfa dolu olduğu için yeni bir satırda; istersen sürükleyip yerini değiştir)' : '';
  edit(() => {
    S.data.pages.push({ name, hidden: true, buttons: [] });
    setAt(S.data.pages[parent].buttons, index, { icon: '📂', color: '#3c3f8f', action: { type: 'page', page: name } });
    if (open) S.page = S.data.pages.length - 1;
    S.sel = null;
  });
  if (!open) flashNew(index);
  toast(open ? `"${name}" klasörü açıldı: şimdi içine buton ekle. Açan buton "${S.data.pages[parent].name}" sayfasında${where}.` : `"${name}" klasörü oluşturuldu: içine buton eklemek için soldan aç`);
}

// a page button pointing at a page by name follows that page when it is renamed
function renamePageReferences(oldName, newName) {
  if (!oldName || oldName === newName) return;
  for (const p of S.data.pages) {
    for (const b of p.buttons) {
      if (b && b.action && b.action.type === 'page' && b.action.page === oldName) b.action.page = newName;
      if (b && b.longPress && b.longPress.type === 'page' && b.longPress.page === oldName) b.longPress.page = newName;
    }
  }
  for (const r of S.data.rules || []) if (r.page === oldName) r.page = newName;
}

// ---------- buttons ----------

function newButton() {
  return { icon: '⭐', action: DEFAULT_ACTION.open() };
}

function pickArea(a) {
  if (!a) { renderGrid(); return; }
  if (!a.ok) { toast('Sadece boş kareleri seçebilirsin: seçtiğin alanda buton var', true); renderGrid(); return; }
  if (a.w * a.h === 1) { clickCell(a.i); return; }
  S.area = { i: a.i, w: a.w, h: a.h };
  S.sel = null;
  renderGrid();
  renderInspector();
}

/** Puts a new button (or info tile) on the picked squares; it covers all of them. open: it has a choice to make, so its settings open. */
function fillArea(make, open = false) {
  const a = S.area;
  if (!a) return;
  const b = Object.assign(clean(make), { span: { w: a.w, h: a.h } });
  edit(() => { setAt(curPage().buttons, a.i, b); S.sel = open ? a.i : null; S.area = null; S.tab = b.widget ? 'widget' : 'action'; });
  if (!open) flashNew(a.i);
}

/** Shows where something landed, without opening its settings: those open with a click on it. */
function flashNew(index) { requestAnimationFrame(() => flashCell(index, true)); }

function clickCell(i) {
  S.area = null;
  const page = curPage();
  if (!page.buttons[i]) {
    edit(() => { setAt(page.buttons, i, newButton()); S.sel = i; S.tab = 'action'; });
    return;
  }
  S.sel = i;
  renderGrid();
  renderInspector();
}

function deselect() {
  S.sel = null;
  S.area = null;
  renderGrid();
  renderInspector();
}

function addFromLibrary(item) {
  if (S.area && !item.special) {
    fillArea(item.make(), !!item.then);
    if (item.then) requestAnimationFrame(() => runThen(item.then));
    return;
  }
  const page = curPage();
  // an info tile likes two squares side by side (a sound tile its own size), if there is room for it
  const all = gridSize(page).cols * gridSize(page).rows;
  const want = item.widget ? (item.make().span || { w: 2, h: 1 }) : null;
  let at = firstEmpty(page);
  if (want && findSpot(page, want.w, want.h) < all) at = findSpot(page, want.w, want.h);
  else if (want && findSpot(page, 2, 1) < all) at = findSpot(page, 2, 1);
  placeLibrary(item, at);
}

function placeLibrary(item, index) {
  S.area = null;
  if (item.special === 'folder') { createFolder(index, false); return; }
  if (item.special === 'sounds') { makeSoundBoard(); return; } // in gallery.js
  const page = curPage();
  const old = page.buttons[index];
  const b = clean(item.make());
  const want = b.span;
  delete b.span;
  if (old && old.span) b.span = copy(old.span); // takes the place of a big button: just as big
  else if (want && fitsAt(page, index, want.w, want.h, old ? index : null)) b.span = want;
  else if (b.widget && fitsAt(page, index, 2, 1, old ? index : null)) b.span = { w: 2, h: 1 };
  // only what still needs a choice (which program, which city…) opens its settings by itself
  edit(() => { setAt(page.buttons, index, b); S.sel = item.then ? index : null; S.tab = b.widget ? 'widget' : 'action'; });
  if (!item.then) flashNew(index);
  if (old) toast('Buton değiştirildi (geri almak için Ctrl+Z)');
  if (item.then) requestAnimationFrame(() => runThen(item.then));
}

function runThen(then) {
  const focus = (sel) => { const el = $(sel); if (el) { el.focus(); if (el.setSelectionRange) el.setSelectionRange(el.value.length, el.value.length); } };
  if (then === 'pickApp') { const b = $('#pick-app'); if (b) b.click(); } else if (then === 'record') { const b = $('#rec-keys'); if (b) b.click(); } else if (then === 'target') focus('#f-target');
  else if (then === 'text') focus('#f-text');
  else if (then === 'cmd') focus('#f-cmd');
  else if (then === 'scene') focus('#f-scene');
  else if (then === 'pickGame') {
    const b = selButton();
    pickGame((g) => edit(() => { b.action = g.action; suggest(b, g.name); if (g.icon) { b.icon = g.icon; b.fill = true; } }, { after: () => { renderGrid(); renderInspector(); } }));
  } else if (then === 'pickGuild') { const el = $('#pick-guild'); if (el) el.click(); }
  else if (then === 'pickPlace' || then === 'pickCity') { const el = $('#pick-place'); if (el) el.click(); }
  else if (then === 'pickRadio' || then === 'pickAddon') { const el = $(then === 'pickRadio' ? '#pick-radio' : '#pick-addon'); if (el && !(then === 'pickAddon' && (S.addons || []).length)) el.click(); }
  else if (/^f-/.test(then)) focus('#' + then);
  else if (then === 'date') focus('#f-date');
  else if (then === 'pick-window') { const el = $('#pick-window'); if (el) el.click(); }
  else if (['pick-ha', 'pickHa', 'pickSpotify'].includes(then)) { const el = $(then === 'pickSpotify' ? '#pick-spotify' : '#pick-ha'); if (el) el.click(); }
  else if (['pickSound', 'pickSteam', 'pickChannel', 'pickOutput', 'pickAudioApp', 'pickProfile'].includes(then)) {
    const b = $('#' + { pickSound: 'pick-sound', pickSteam: 'pick-steam', pickChannel: 'pick-channel', pickOutput: 'pick-device', pickAudioApp: 'pick-audio-app', pickProfile: 'pick-profile' }[then]);
    if (b) b.click();
  }
}

function moveButton(from, to) {
  if (from === null || from === to) return;
  edit(() => {
    const list = curPage().buttons;
    const a = list[from] || null;
    const b = list[to] || null;
    setAt(list, to, a);
    setAt(list, from, b);
    S.sel = S.sel === from ? to : S.sel === to ? from : S.sel; // open settings follow their button; closed ones stay closed
  });
}

function moveToPage(from, pageIndex) {
  if (from === null || pageIndex === S.page) return;
  const b = curPage().buttons[from];
  if (!b) return;
  const target = S.data.pages[pageIndex];
  const s = spanOf(b);
  const slot = findSpot(target, s.w, s.h);
  edit(() => {
    curPage().buttons[from] = null;
    setAt(target.buttons, slot, b);
    S.sel = null;
  });
  toast(`${b.label ? `"${b.label}"` : 'Buton'} → ${target.name} sayfasına taşındı`);
}

/** A free place after `start` for a w x h button; an earlier gap if the page is full after it. */
function nextEmptyAfter(start, w = 1, h = 1) {
  const page = curPage();
  const { cols, rows } = gridSize(page);
  const after = findSpot(page, w, h, start + 1);
  if (after < cols * rows) return after;
  const any = findSpot(page, w, h, 0);
  return any < cols * rows ? any : after;
}

function duplicateSel() {
  const b = selButton();
  if (!b) return;
  const s = spanOf(b);
  const slot = nextEmptyAfter(S.sel, s.w, s.h);
  edit(() => { setAt(curPage().buttons, slot, freshId(copy(b))); });
  flashNew(slot);
}

function pasteButton() {
  if (!S.clip) return;
  const s = spanOf(S.clip);
  const slot = S.sel === null ? findSpot(curPage(), s.w, s.h) : nextEmptyAfter(S.sel, s.w, s.h);
  edit(() => { setAt(curPage().buttons, slot, freshId(copy(S.clip))); S.area = null; });
  flashNew(slot);
  toast('Buton yapıştırıldı');
}

function removeSel() {
  if (!selButton()) return;
  edit(() => { curPage().buttons[S.sel] = null; S.sel = null; });
}

// ---------- right panel ----------

function renderInspector() {
  const box = $('#inspector');
  const b = selButton();
  if (!b) {
    S.els.errorBox = null;
    S.els.mini = null;
    if (S.area) renderAreaPanel(box);
    else renderLibrary(box);
    return;
  }
  if (!b.widget && (!b.action || typeof b.action !== 'object')) b.action = DEFAULT_ACTION.open();
  const soundTile = !!(b.widget && (DeckWidgets.CTL[b.widget] || b.widget === 'stack')); // (the tiles in a stack have their own press actions)
  if (S.els.subOf !== b) { S.els.subOf = b; S.sub = null; }
  if (b.widget && S.tab === 'toggle') S.tab = 'widget';
  if (S.tab === 'toggle' && isPtt(b.action) && !b.toggle) S.tab = 'action';
  if (soundTile && S.tab === 'action') S.tab = 'widget'; // a sound tile is all sliders and buttons: nothing else to press
  if (!b.widget && S.tab === 'widget') S.tab = 'action';

  const mini = h('div', { class: 'mini-key' });
  S.els.mini = mini;
  const head = h('div', { class: 'insp-head' }, mini,
    h('div', { class: 'insp-title' }, h('b', { text: b.widget ? DeckWidgets.titleOf(b) : b.label || b.icon || 'Buton' }), h('span', { text: `${curPage().name} · ${S.sel + 1}. kare` })),
    h('button', { class: 'ghost icon', text: '✕', title: 'Kapat (Esc)', onclick: deselect }));
  const tabList = soundTile ? [['widget', '⚙️ Ayarlar'], ['look', '🎨 Görünüş']] : b.widget
    ? [['widget', '📊 Bilgi'], ['look', '🎨 Görünüş'], ['action', '⚡ Basınca' + (b.action ? ' ●' : '')]]
    : [['action', '⚡ Eylem'], ['look', '🎨 Görünüş'], ['toggle', '⇄ İki durum' + (b.toggle ? ' ●' : '')]];
  if (isPtt(b.action) && !b.toggle) tabList.pop(); // push-to-talk has no second state
  const tabs = h('div', { class: 'itabs' }, tabList.map(([id, text]) =>
    h('button', { class: 'itab' + (S.tab === id ? ' on' : ''), text, onclick: () => { S.tab = id; renderInspector(); renderGrid(); } })));
  const body = h('div', { class: 'insp-body' }, nameField(b, 'f-label'));
  S.els.errorBox = h('div', { class: 'errbox', hidden: true });
  const actions = h('div', { class: 'insp-actions' },
    b.action ? testButton(b) : h('span', { class: 'grow' }),
    h('button', { text: '⧉ Çoğalt', title: 'Bu butonun bir kopyasını yap (Ctrl+D)', onclick: duplicateSel }),
    h('button', { class: 'danger', text: '🗑 Sil', title: 'Butonu sil (Delete)', onclick: removeSel }));

  if (S.tab === 'look') lookTab(body, b);
  else if (S.tab === 'widget') widgetTab(body, b);
  else if (S.tab === 'toggle') toggleTab(body, b);
  else actionTab(body, b);

  box.replaceChildren(head, tabs, body, S.els.errorBox, actions);
  refreshMini();
  renderErrorBox();
}

function renderLibrary(box, top = null) {
  const list = h('div');
  const draw = () => {
    const q = S.libQuery.trim().toLocaleLowerCase('tr');
    const parts = [];
    for (const [cat, items] of LIBRARY) {
      const shown = items.filter((it) => !q || `${it.name} ${it.desc || ''} ${cat}`.toLocaleLowerCase('tr').includes(q));
      if (!shown.length) continue;
      parts.push(h('div', { class: 'lib-cat', text: cat }), ...shown.map(libItem));
    }
    if (!parts.length) parts.push(hint('Bulunamadı.'));
    list.replaceChildren(...parts);
  };
  const search = h('input', { class: 'search', placeholder: '🔍 Eylem ara…', value: S.libQuery, oninput: (e) => { S.libQuery = e.target.value; draw(); } });
  box.replaceChildren(h('div', { class: 'lib' },
    ...(top || [
      h('h2', { text: 'Eylemler' }),
      hint('Bir eylemi ortadaki bir kareye sürükle ya da tıkla (ilk boş kareye eklenir). Eklenen buton isimsizdir; üstüne tıklarsan ayarları burada açılır, isim de verebilirsin. Boş kareler üzerinde sürükleyerek birkaç kareyi birlikte seçebilirsin.'),
    ]),
    search, list));
  draw();
}

/** Empty squares picked together: put an info tile or a big button on them. */
function renderAreaPanel(box) {
  const a = S.area;
  const head = h('div', { class: 'insp-head' },
    h('div', { class: 'area-badge', text: `${a.w}×${a.h}` }),
    h('div', { class: 'insp-title' }, h('b', { text: `Seçili alan: ${a.w} × ${a.h}` }), h('span', { text: `${a.w * a.h} kare birlikte` })),
    h('button', { class: 'ghost icon', text: '✕', title: 'Vazgeç (Esc)', onclick: deselect }));
  renderLibrary(box, [
    head,
    h('h2', { text: '📊 Buraya sistem bilgisi koy' }),
    widgetPicker(null, (type) => fillArea({ widget: type })),
    h('h2', { text: 'Ya da büyük bir buton' }),
    h('button', { class: 'primary', text: '⭐ Büyük buton yap', onclick: () => fillArea(newButton(), true) }),
    hint('Aşağıdaki eylemlerden birine tıklarsan da bu alanı kaplayan bir buton olur.'),
  ]);
}

/** Every kind of tile in groups; only the group of the chosen one (or the first) is open. */
function widgetPicker(current, onPick, without = '') {
  const groups = DeckWidgets.GROUPS.map(([name, types]) => [name, types.filter((t) => t !== without)]).filter(([, types]) => types.length);
  const open = Math.max(0, groups.findIndex(([, types]) => types.includes(current)));
  return h('div', { class: 'wgroups' }, groups.map(([name, types], i) => {
    const box = h('div', { class: 'wtypes', hidden: i !== open }, types.map((type) => {
      const T = DeckWidgets.TYPES[type];
      return h('button', { class: 'wtype' + (current === type ? ' on' : ''), onclick: () => onPick(type) },
        h('span', { class: 'wi', text: T.icon }), h('span', { text: T.name }));
    }));
    const head = h('button', { class: 'wgroup' + (i === open ? ' open' : ''), text: name, onclick: () => { box.hidden = !box.hidden; head.classList.toggle('open', !box.hidden); } });
    return [head, box];
  }));
}

const WIDGET_HINT = {
  cpu: 'İşlemcinin ne kadar meşgul olduğu. 2 saniyede bir yenilenir; kutu 2 kare ya da daha büyükse son 2 dakikanın grafiği de çizilir.',
  ram: 'Kullanılan ve toplam bellek (RAM).',
  gpu: 'Ekran kartının kullanımı, sıcaklığı ve belleği. NVIDIA ekran kartlarında çalışır.',
  disk: 'Diskin ne kadar dolu olduğu ve kalan boş alan.',
  net: 'Bu bilgisayarın o anki indirme (↓) ve yükleme (↑) hızı.',
  clock: 'Telefonun ya da tabletin kendi saati ve tarihi.',
  media: 'Bilgisayarda şu an çalan şarkı ya da video: adı, sanatçısı, kapağı ve ne kadarının çaldığı. Spotify, tarayıcılar (YouTube) ve Windows\'un medya penceresinde görünen her şey.',
  voice: 'Discord\'da girdiğin ses kanalındakiler; konuşanın resminin etrafı yeşil yanar. Discord bağlantısı gerekir (⚙️ Ayarlar → Discord).',
  volume: 'Parmağınla kaydır: kutucuk ses seviyesi kadar dolar. Sağ üstteki düğme sessize alır. Kare ya da uzun kutucuk aşağıdan yukarı, geniş kutucuk soldan sağa dolar.',
  mixer: 'Ana ses ve o an ses çıkaran her program için bir çubuk ve sessiz düğmesi. En az 2×2 kare önerilir; sığmayan programlar görünmez.',
  mic: 'Bilgisayarın mikrofonu: büyük düğme susturur. Bir program (Discord, oyun) mikrofonu kullanırken konuşunca yeşil ışık yanar. 2 kare ya da daha büyükse mikrofon seviyesi çubuğu da çıkar.',
  player: 'Çalan şarkı ya da videonun kumandası: çubuktan ileri geri sar, önceki / sonraki. Birden fazla oynatıcı açıksa sağ üstteki "2 oynatıcı" düğmesine dokunarak hangisini yöneteceğini seç (📌). Karıştır ve tekrarla, oynatıcı destekliyorsa çıkar.',
  lyrics: 'Çalan şarkının sözleri; söylenen satır parlak görünür, bir satıra dokununca şarkı oradan devam eder. Sözler LRCLIB sitesinden gelir (ücretsiz, hesap gerekmez): bu kutucuk paneldeyken çalan şarkının adı, sanatçısı ve süresi o siteye sorulur.',
  games: 'Steam, Epic, GOG ve Riot\'ta yüklü oyunların. Geniş kutucukta yana, uzun kutucukta aşağı kaydırılır; dokununca oyun açılır. Açık olan Steam oyunu yeşil çerçeveli görünür.',
  dclist: 'Seçtiğin sunucunun ses kanalları ve içindekiler. Dokununca o kanala girersin, "Kanaldan çık" ile ayrılırsın. Discord bağlantısı gerekir (⚙️ Ayarlar → Discord).',
  onair: 'Kapıdaki "yayında" ışığı gibi: OBS yayın ya da kayıt yaparken, bir program kamerayı kullanırken kırmızı, sadece mikrofon kullanılıyorsa turuncu yanar ve hangi program olduğunu yazar.',
  obs: 'OBS açıkken çalışır (⚙️ Ayarlar → OBS Studio). Yayını başlatmak ve bitirmek, kaydı bitirmek iki dokunuş ister, yanlışlıkla olmasın.',
  weather: 'Hava Open-Meteo\'dan gelir (ücretsiz, hesap gerekmez) ve 15 dakikada bir yenilenir. Tek karede şu an, genişte saat saat, uzunda günler, 2×2\'de hepsi görünür.',
  timer: 'Süre dolunca hangi sayfa açık olursa olsun panelde uyarı çıkar ve çalar; kapatmak için dokun. Ses için panele en az bir kez dokunulmuş olmalı ve tablet sessizde olmamalı. Control Deck kapanıp açılsa da süre işlemeye devam eder.',
  note: 'Panelde nota dokununca yazı kutusu açılır. Not bu bilgisayarda durur, bütün cihazlarda aynıdır.',
  todo: 'Maddeye dokununca işaretlenir, × ile silinir, + ile eklenir (birden çok satır yapıştırabilirsin). Sığmayanlar parmakla kaydırılır.',
  counter: 'Dokundukça artar ya da azalır. "Her gün sıfırlansın" ile günlük su, ilaç, tekrar saymak için kullanılabilir.',
  calendar: 'Oklarla ay değişir, ay adına dokununca bugüne döner. En az 2×2 kare önerilir.',
  analog: 'Bilgisayarın saatini gösterir.',
  world: 'Seçtiğin şehirlerin saati; bizden farklı gündeyse "dün" ya da "yarın" yazar.',
  prayer: 'Diyanet\'in kullandığı yöntemle bu bilgisayarda hesaplanır, internet gerekmez. Diyanet takviminden 1 dakika kadar farklı olabilir.',
  rates: 'Döviz kurları Avrupa Merkez Bankası\'ndan (iş günlerinde bir kez), kripto CoinGecko\'dan gelir. Gram altın, dünya altın fiyatından hesaplanan yaklaşık değerdir; kuyumcu fiyatı değildir.',
  news: 'Haber sitelerinin "RSS" adresini yaz. Bir habere dokununca bilgisayarda, varsayılan tarayıcıda açılır.',
  photos: 'Klasördeki (ve içindeki klasörlerdeki) jpg ve png resimler sırayla gösterilir; dokununca sıradaki gelir. Resimler küçültülüp sadece senin ağında gönderilir.',
  trackpad: 'Tek parmak imleci taşır, dokunmak tıklar. İki parmak: kaydırma, dokununca sağ tık. Üç parmakla dokunma orta tuştur. Basılı tutup sürüklersen sol tuş basılı kalır. En az 2×2 kare önerilir.',
  keyboard: '"Yaz"a dokununca tabletin klavyesi açılır; yazdığın, bilgisayarda imlecin olduğu yere gider. Türkçe harfler ve emoji de olur.',
  clips: 'Bilgisayarda kopyaladığın son 10 metin. Sadece panelde bu kutucuk varken ve Control Deck açıkken tutulur, dosyaya yazılmaz. Şifre yöneticilerinin gizli işaretlediği metinler alınmaz.',
  procs: 'En çok işlemci ya da bellek kullanan programlar. Bir programa iki kez dokunmak onu zorla kapatır, kaydedilmemiş işler gider. Windows\'un kendi parçaları kapatılamaz.',
  bright: 'Monitörün kendi parlaklığını değiştirir. Monitörün menüsünde "DDC/CI" açık olmalı; bazı monitörler ve televizyonlar desteklemez.',
  cmd: 'Komut bu bilgisayarda gizli çalışır, çıktısı kutucukta görünür; dokununca hemen yenilenir. En çok 20 saniye bekler.',
  msleep: 'Süre bitince ses yarım dakikada kısılır, müzik durdurulur, sonra ses eski seviyesine döner. Panel kapalı olsa da çalışır.',
  addon: 'Başkalarının yazdığı ya da kendi yazdığın kutucuk. Kilitli bir çerçevede çalışır: butonlarını, PIN\'ini ve dosyalarını göremez, izin verdiğin siteler dışında internete soramaz.',
  radio: 'Radyo bu bilgisayarda çalar. Bütün radyo kutucukları aynı radyoyu yönetir. Tek karede çal / durdur, büyük kutucukta liste ve ses ayarı da görünür. Radyo adları radio-browser.info\'dan aranır.',
  push: 'Kendi scriptin ya da başka bir program buraya bir değer gönderir. Önce ⚙️ Ayarlar → Webhook\'u aç; örnek komut da orada.',
  inbox: 'Scriptlerin gönderdiği son 20 bildirim; dokununca silinir. Bildirim gelince panelde ayrıca uyarı çıkar. Önce ⚙️ Ayarlar → Webhook\'u aç.',
  devices: 'Bilgisayardaki ses çıkışları ya da mikrofonlar; dokunduğun aygıt kullanılmaya başlar (oyunlar, müzik ve Discord için birlikte). Kullanılan yeşil çerçeveli görünür.',
};

/** How many squares a button covers: it takes the empty squares to its right and below. */
function sizeField(b) {
  const page = curPage();
  const index = S.sel;
  const cols = S.data.grid.columns;
  const s = spanOf(b);
  const rows = gridSize(page).rows;
  const maxW = Math.max(s.w, cols - (index % cols));
  const maxH = Math.min(8, Math.max(s.h, 4, rows - Math.floor(index / cols)));
  const setSize = (w, hh) => {
    if (!fitsAt(page, index, w, hh, index)) {
      toast(w > s.w ? 'Sağdaki kareler dolu: önce oradaki butonları taşı' : 'Alttaki kareler dolu: önce oradaki butonları taşı', true);
      return;
    }
    edit(() => { if (w === 1 && hh === 1) delete b.span; else b.span = { w, h: hh }; }, { after: () => { renderGrid(); renderInspector(); } });
  };
  const opts = (n) => Array.from({ length: n }, (_, k) => [k + 1, String(k + 1)]);
  return field('Boyut (kaç kare)',
    h('div', { class: 'size-grid' },
      h('span', { class: 'size-label', text: 'Genişlik' }), seg(opts(maxW), s.w, (v) => setSize(v, s.h)),
      h('span', { class: 'size-label', text: 'Yükseklik' }), seg(opts(maxH), s.h, (v) => setSize(s.w, v))),
    s.w === cols && s.h >= rows ? null : h('button', { class: 'ghost', text: '⛶ Bütün sayfayı kapla', onclick: () => fillPage(page, index) }));
}

/** One button over the whole page; the others have to go first. */
function fillPage(page, index) {
  if (page.buttons.some((b, i) => b && i !== index)) { toast('Bu sayfada başka butonlar var: önce onları başka sayfaya taşı ya da yeni bir sayfa aç', true); return; }
  edit(() => {
    const b = page.buttons[index];
    b.span = { w: S.data.grid.columns, h: S.data.grid.rows };
    page.buttons = [b];
    S.sel = 0;
  }, { after: () => { renderGrid(); renderInspector(); } });
}

/** inStack: b is one of the tiles of a stack (editor/more.js) */
function widgetTab(body, b, inStack = false) {
  const rerender = () => { renderGrid(); renderInspector(); };
  const picker = field('Ne gösterilsin?', widgetPicker(b.widget, (type) => edit(() => {
    // the tile that was here becomes the first one of the new stack
    const first = type === 'stack' && b.widget !== 'stack' ? copy(b) : null;
    if (first) for (const k of ['span', 'longPress', 'confirm']) delete first[k];
    if (type !== 'stack') delete b.items;
    b.widget = type;
    if (type === 'disk') b.drive = b.drive || 'C:';
    else delete b.drive;
    if (type !== 'volume') { delete b.target; delete b.app; delete b.device; delete b.id; }
    else b.target = b.target || 'master';
    if (type === 'devices') b.show = b.show || 'output';
    else delete b.show;
    delete b.opt;
    Object.assign(b, ownOpt(type));
    if (first) { b.items = [first]; for (const k of ['label', 'color', 'textColor', 'icon', 'action', 'longPress', 'confirm']) delete b[k]; }
    // a sound tile is all sliders and buttons: it has no press action of its own
    if (DeckWidgets.CTL[type]) { delete b.action; delete b.longPress; delete b.confirm; }
  }, { after: rerender }), inStack ? 'stack' : ''));
  if (b.widget !== 'stack') body.append(picker);
  if (b.widget === 'disk') {
    const drives = S.drives.length ? S.drives : ['C:'];
    body.append(field('Hangi disk?', select(drives.map((d) => [d, d + ' sürücüsü']), b.drive || 'C:', (v) => edit(() => { b.drive = v; }, { after: rerender }))));
  }
  if (b.widget === 'volume') volumeFields(body, b, rerender);
  if (b.widget === 'devices') {
    body.append(field('Neler listelensin?', seg([['output', '🔈 Ses çıkışları'], ['input', '🎙️ Mikrofonlar'], ['both', 'İkisi de']], b.show || 'output',
      (v) => edit(() => { b.show = v; }, { after: rerender }))));
  }
  if (TILE_FIELDS[b.widget]) {
    // settings of the richer tiles sit in b.opt; set(key, value) saves one (undefined: back to the usual)
    const o = b.opt || {};
    const set = (key, value, after = rerender) => edit(() => {
      b.opt = Object.assign({}, b.opt);
      if (value === undefined) delete b.opt[key];
      else b.opt[key] = value;
      if (!Object.keys(b.opt).length) delete b.opt;
    }, { after, coalesce: after !== rerender });
    TILE_FIELDS[b.widget](body, o, set, b, rerender, inStack);
  }
  if (!inStack) body.append(sizeField(b));
  if (b.widget === 'stack') body.append(picker); // what is inside matters more here
  body.append(hint(WIDGET_HINT[b.widget] || ''));
}

// ---------- settings of the richer tiles ----------

// Names are the user's own: nothing is shown that was not typed (or taken over with a click). What a new button would
// have been called waits here as a proposal.
const nameHint = new WeakMap();

/** A button without an icon needs its text to be seen; every other one starts clean. */
function suggest(b, name) {
  if (!b || !name) return;
  nameHint.set(b, name.slice(0, 40));
  if (!b.icon && !b.label) b.label = name.slice(0, 40);
}

/** A button from the library, without its name. */
function clean(b) {
  if (b.widget || !b.icon) return b;
  if (b.label) nameHint.set(b, b.label);
  delete b.label;
  if (b.toggle) delete b.toggle.label;
  return b;
}

const nameField = (b, id = '') => {
  const tip = nameHint.get(b);
  const input = h('input', { id: id || undefined, value: b.label || '', placeholder: 'Boş bırakırsan yazı görünmez', maxLength: 40, oninput: (e) => setter(b, 'label')(e.target.value) });
  return field('İsim', h('div', { class: 'row name-row' }, input,
    tip && !b.label ? h('button', { class: 'ghost', text: '✎ ' + tip, title: 'Bu ismi kullan', onclick: () => edit(() => { b.label = tip; }, { after: () => { renderGrid(); renderInspector(); } }) }) : null));
};
const placeField = (o, onPick) => field('Hangi şehir?', row(
  o.name ? h('span', { class: 'app-chip', text: '📍 ' + o.name }) : h('span', { class: 'hint', text: 'Seçilmedi' }),
  h('button', { id: 'pick-place', text: o.name ? 'Değiştir' : '📍 Şehir seç', onclick: () => pickPlace(onPick) })));
/** "5, 10, 15" <-> [5, 10, 15] */
const minutesField = (label, o, set, fallback) => field(label, h('input', {
  value: (o.presets || fallback).join(', '), style: 'width: 100%', class: 'mono',
  oninput: (e) => { const l = e.target.value.split(/[^0-9]+/).map(Number).filter((n) => n > 0); set('presets', l.length ? l : undefined, renderGrid); },
}));
const RATES = [['USD', 'Dolar'], ['EUR', 'Euro'], ['GBP', 'Sterlin'], ['XAU', 'Gram altın'], ['CHF', 'İsviçre frangı'], ['JPY', 'Yen'], ['CNY', 'Yuan'], ['CAD', 'Kanada d.'], ['AUD', 'Avustralya d.'],
  ['BTC', 'Bitcoin'], ['ETH', 'Ethereum'], ['SOL', 'Solana'], ['BNB', 'BNB'], ['XRP', 'XRP'], ['DOGE', 'Dogecoin'], ['AVAX', 'Avalanche']];
const FEEDS = [['TRT Haber', 'https://www.trthaber.com/sondakika.rss'], ['NTV', 'https://www.ntv.com.tr/son-dakika.rss'], ['Anadolu Ajansı', 'https://www.aa.com.tr/tr/rss/default?cat=guncel'],
  ['BBC Türkçe', 'https://feeds.bbci.co.uk/turkce/rss.xml'], ['Webtekno', 'https://www.webtekno.com/rss.xml'], ['DonanımHaber', 'https://www.donanimhaber.com/rss/tum/'], ['ShiftDelete', 'https://shiftdelete.net/feed']];
const SIZES = [['s', 'Küçük'], ['m', 'Normal'], ['l', 'Büyük']];

const TILE_FIELDS = {
  weather(body, o, set, b, rerender) {
    body.append(placeField(o, (p) => edit(() => { b.opt = Object.assign({}, b.opt, { name: p.name, lat: p.lat, lon: p.lon }); }, { after: rerender })),
      field('Kaç günlük tahmin?', seg([[0, 'Yok'], [3, '3'], [5, '5'], [6, '6']], o.days === undefined ? 5 : o.days, (v) => set('days', v === 5 ? undefined : v))));
  },
  prayer(body, o, set, b, rerender) {
    body.append(placeField(o, (p) => edit(() => { b.opt = { name: p.name, lat: p.lat, lon: p.lon, tz: p.tz }; }, { after: rerender })));
  },
  timer(body, o, set, b) {
    const mode = o.mode || 'timer';
    body.append(field('Tür', select([['timer', 'Zamanlayıcı (süre seç, bitince çalsın)'], ['watch', 'Kronometre'], ['pomodoro', 'Pomodoro (çalışma ve mola)'], ['until', 'Bir tarihe geri sayım']], mode, (v) => set('mode', v === 'timer' ? undefined : v))));
    if (mode === 'timer') body.append(minutesField('Süre seçenekleri (dakika)', o, set, [5, 10, 15, 30]));
    if (mode === 'pomodoro') {
      const one = (key, label, fallback, max) => field(label, number(o[key] || fallback, 1, max, (v) => set(key, v === fallback ? undefined : v, renderGrid)));
      body.append(row(one('work', 'Çalışma (dk)', 25, 180), one('rest', 'Mola (dk)', 5, 60), one('long', 'Uzun mola (dk)', 15, 120)), hint('Uzun mola her 4 turda bir gelir. Mola kendiliğinden başlar, yeni tur için dokunursun.'));
    }
    if (mode === 'until') body.append(field('Hangi tarih ve saate?', h('input', { id: 'f-date', type: 'datetime-local', value: o.date || '', onchange: (e) => set('date', e.target.value || undefined, renderGrid) })));
  },
  note(body, o, set, b) {
    body.append(field('Yazı boyu', seg(SIZES, o.size || 'm', (v) => set('size', v === 'm' ? undefined : v))));
  },
  todo(body, o, set, b) {
    body.append(check('Her gün işaretler silinsin (günlük rutin)', !!o.daily, (v) => set('daily', v || undefined)));
  },
  counter(body, o, set, b) {
    body.append(row(field('Kaçar kaçar?', number(o.step || 1, 1, 1000, (v) => set('step', v === 1 ? undefined : v, renderGrid))), field('Hedef (0: yok)', number(o.goal || 0, 0, 1000000, (v) => set('goal', v || undefined, renderGrid)))),
      check('Her gün sıfırlansın', !!o.daily, (v) => set('daily', v || undefined)));
  },
  analog(body, o, set) {
    body.append(check('Rakamlar görünsün', o.numbers !== false, (v) => set('numbers', v ? undefined : false)), check('Saniye ibresi', o.seconds !== false, (v) => set('seconds', v ? undefined : false)));
  },
  world(body, o, set) {
    const list = o.cities || [];
    const move = (i, d) => { const l = list.slice(); [l[i], l[i + d]] = [l[i + d], l[i]]; set('cities', l); };
    body.append(field('Şehirler', h('div', { class: 'city-list' }, list.map((c, i) => h('div', { class: 'row' }, h('span', { class: 'grow', text: '🌍 ' + c.name }),
      h('button', { class: 'ghost icon', text: '↑', disabled: i === 0, onclick: () => move(i, -1) }),
      h('button', { class: 'ghost icon', text: '✕', title: 'Çıkar', onclick: () => set('cities', list.length > 1 ? list.filter((x) => x !== c) : undefined) })))),
    list.length < 8 ? h('button', { id: 'pick-place', text: '+ Şehir ekle', onclick: () => pickPlace((p) => set('cities', list.concat({ name: p.name, tz: p.tz }))) }) : null));
  },
  rates(body, o, set) {
    const now = o.codes || ['USD', 'EUR', 'XAU', 'BTC'];
    body.append(field('Neler görünsün? (dokunduğun sıraya göre)', h('div', { class: 'chips' }, RATES.map(([code, name]) => h('button', {
      class: 'chip' + (now.includes(code) ? ' on' : ''), text: name,
      onclick: () => { const l = now.includes(code) ? now.filter((x) => x !== code) : now.concat(code); if (l.length && l.length <= 12) set('codes', l); },
    })))));
  },
  news(body, o, set, b) {
    body.append(field('Haber akışı (RSS) adresi', h('input', { id: 'f-url', class: 'mono', value: o.url || '', placeholder: 'https://…/rss', style: 'width: 100%', oninput: (e) => set('url', e.target.value.trim() || undefined, renderGrid) }),
        h('div', { class: 'chips' }, FEEDS.map(([name, url]) => h('button', { class: 'chip' + (o.url === url ? ' on' : ''), text: name, onclick: () => set('url', url) })))));
  },
  photos(body, o, set) {
    const quick = h('div', { class: 'chips' });
    api('GET', '/api/editor/photo-folders').then((r) => quick.append(...(r.folders || []).map((d) => h('button', { class: 'chip' + (o.dir === d ? ' on' : ''), text: '📁 ' + d.split('\\').slice(-2).join('\\'), title: d, onclick: () => set('dir', d) }))));
    body.append(field('Resim klasörü', h('input', { id: 'f-dir', class: 'mono', value: o.dir || '', placeholder: 'C:\\Kullanıcılar\\…\\Resimler', style: 'width: 100%', oninput: (e) => set('dir', e.target.value.trim().replace(/^"|"$/g, '') || undefined, renderGrid) }), quick),
      field('Ne kadar dursun?', select([[10, '10 saniye'], [30, '30 saniye'], [60, '1 dakika'], [300, '5 dakika'], [1800, '30 dakika']].map(([v, t]) => [String(v), t]), String(o.every || 30), (v) => set('every', v === '30' ? undefined : Number(v)))),
      check('Karışık sırada', o.shuffle !== false, (v) => set('shuffle', v ? undefined : false)),
      check('Resmin tamamı görünsün (kenarlarda boşluk kalabilir)', !!o.whole, (v) => set('whole', v || undefined)));
  },
  trackpad(body, o, set) {
    body.append(field('İmleç hızı', seg([[1, 'Yavaş'], [2, '2'], [3, 'Normal'], [4, '4'], [5, 'Hızlı']], o.speed || 3, (v) => set('speed', v === 3 ? undefined : v))),
      check('Doğal kaydırma (sayfa parmağı izlesin)', o.natural !== false, (v) => set('natural', v ? undefined : false)));
  },
  clips(body, o, set) {
    body.append(check('Dokununca kopyalamakla kalma, imlecin olduğu yere yapıştır (Ctrl+V)', !!o.paste, (v) => set('paste', v || undefined)));
  },
  procs(body, o, set) {
    body.append(field('Neye göre sıralansın?', seg([['cpu', 'İşlemci'], ['mem', 'Bellek']], o.sort || 'cpu', (v) => set('sort', v === 'cpu' ? undefined : v))));
  },
  cmd(body, o, set, b) {
    body.append(field('Komut', h('input', { id: 'f-command', class: 'mono', value: o.command || '', placeholder: 'örn. ping -n 1 google.com | findstr ms', style: 'width: 100%', oninput: (e) => set('command', e.target.value || undefined, renderGrid) }),
        hint('Komut istemi (cmd) komutu. PowerShell için: powershell -NoProfile -Command "…"')),
      field('Ne sıklıkla çalışsın?', select([[5, '5 saniyede bir'], [15, '15 saniyede bir'], [60, 'Dakikada bir'], [300, '5 dakikada bir'], [3600, 'Saatte bir']].map(([v, t]) => [String(v), t]), String(o.every || 60), (v) => set('every', v === '60' ? undefined : Number(v)))),
      field('Yazı boyu', seg(SIZES, o.size || 'm', (v) => set('size', v === 'm' ? undefined : v))));
  },
  msleep(body, o, set) { body.append(minutesField('Süre seçenekleri (dakika)', o, set, [15, 30, 45, 60])); },
  push(body, o, set, b) {
    body.append(field('Değerin adı (scriptte "key")', h('input', { id: 'f-key', class: 'mono', value: o.key || '', placeholder: 'sicaklik', style: 'width: 100%', oninput: (e) => set('key', e.target.value.trim() || undefined, renderGrid) }), hint('Harf, rakam, - ve _ (Türkçe harf olmaz).')),
      field('Birimi', h('input', { value: o.unit || '', placeholder: '°C', maxLength: 12, oninput: (e) => set('unit', e.target.value || undefined, renderGrid) })),
      h('button', { class: 'ghost', text: '⚙️ Webhook ayarları ve örnekler', onclick: () => openSettings('hooks') }));
  },
  inbox(body, o, set, b) {
    body.append(h('button', { class: 'ghost', text: '⚙️ Webhook ayarları ve örnekler', onclick: () => openSettings('hooks') }));
  },
  lyrics(body, o, set) {
    body.append(field('Yazı boyu', seg([['s', 'Küçük'], ['m', 'Normal'], ['l', 'Büyük']], o.size || 'm', (v) => set('size', v === 'm' ? undefined : v))));
  },
  games(body, o, set, b) {
    body.append(field('Sıralama', seg([['played', 'Son oynanan'], ['name', 'Ada göre']], o.order || 'played', (v) => set('order', v === 'played' ? undefined : v))));
    const n = (o.fav || []).length;
    const m = (o.hide || []).length;
    body.append(field('Favoriler ve gizlenenler', row(
      h('span', { class: 'hint', text: `${n ? n + ' favori' : 'Favori yok'}${m ? ' · ' + m + ' gizli' : ''}` }),
      h('button', { text: '★ Oyunları düzenle', onclick: () => editGames(b) }))));
  },
  dclist(body, o, set, b, rerender) {
    body.append(field('Hangi sunucu?', row(
      o.guild ? h('span', { class: 'app-chip', text: '💬 ' + (o.guildName || o.guild) }) : h('span', { class: 'hint', text: 'Seçilmedi' }),
      h('button', { id: 'pick-guild', text: o.guild ? 'Değiştir' : '💬 Sunucu seç', onclick: () => pickGuild((g) => edit(() => { b.opt = { guild: g.id, guildName: g.name }; }, { after: rerender })) }))));
  },
  onair(body, o, set) {
    const one = (key, label) => check(label, o[key] !== false, (v) => set(key, v ? undefined : false));
    body.append(field('Ne açıkken yansın?', one('obs', '🎬 OBS yayında ya da kayıtta'), one('cam', '📷 Bir program kamerayı kullanıyor'), one('mic', '🎙️ Bir program mikrofonu kullanıyor')));
  },
  obs(body, o, set) {
    body.append(field('Ne gösterilsin?', select([['control', 'Yayın, kayıt, tekrar, sanal kamera'], ['scenes', 'Sahneler'], ['inputs', 'Ses mikseri'], ['sources', 'Sahnedeki kaynaklar']],
      o.show || 'control', (v) => set('show', v === 'control' ? undefined : v))));
  },
};

/** A city by name: onPick({ name, lat, lon, tz }). */
function pickPlace(onPick) {
  const { body, close } = openModal('📍 Şehir seç');
  const list = h('div', { class: 'app-list' });
  let timer = null;
  let asked = 0;
  const look = async (q) => {
    const me = ++asked;
    if (q.length < 2) { list.replaceChildren(h('div', { class: 'pad hint', text: 'En az iki harf yaz.' })); return; }
    list.replaceChildren(h('div', { class: 'pad hint', text: 'Aranıyor…' }));
    const r = await api('GET', '/api/editor/places?q=' + encodeURIComponent(q));
    if (me !== asked) return; // typed on meanwhile
    if (!r.ok || !r.places.length) { list.replaceChildren(h('div', { class: 'pad hint', text: r.error || 'Bulunamadı' })); return; }
    list.replaceChildren(...r.places.map((p) => h('button', { class: 'app', onclick: () => { close(); onPick(p); } }, h('span', { class: 'app-name', text: p.name }), h('span', { class: 'app-id', text: p.where }))));
  };
  const search = h('input', { class: 'search', placeholder: 'Şehir ya da ilçe… (örn. İzmir, Kadıköy, Tokyo)', oninput: (e) => { clearTimeout(timer); timer = setTimeout(() => look(e.target.value.trim()), 350); } });
  body.append(search, list);
  look('');
  search.focus();
}

/** Favourites (shown first) and hidden games of a game library tile. */
async function editGames(b) {
  const { body } = openModal('🎮 Oyunlar');
  const list = h('div', { class: 'app-list' }, h('div', { class: 'pad hint', text: 'Yüklü oyunlar okunuyor…' }));
  body.append(hint('★ olanlar başta durur, 🚫 olanlar kutucukta görünmez.'), list);
  const r = await api('GET', '/api/editor/games');
  if (!r.ok) { list.replaceChildren(h('div', { class: 'pad err', text: r.error || 'Okunamadı' })); return; }
  const toggle = (key, id) => edit(() => {
    const o = Object.assign({}, b.opt);
    const now = o[key] || [];
    o[key] = now.includes(id) ? now.filter((x) => x !== id) : now.concat(id);
    const other = key === 'fav' ? 'hide' : 'fav';
    if (o[other]) o[other] = o[other].filter((x) => x !== id);
    for (const k of ['fav', 'hide']) if (o[k] && !o[k].length) delete o[k];
    if (Object.keys(o).length) b.opt = o;
    else delete b.opt;
  }, { after: () => { draw(); renderGrid(); renderInspector(); } });
  const draw = () => {
    const o = b.opt || {};
    const fav = o.fav || [];
    const hide = o.hide || [];
    list.replaceChildren(...r.games.map((g) => h('div', { class: 'app sound' },
      h('button', { class: 'ghost icon' + (fav.includes(g.id) ? ' starred' : ''), text: '★', title: 'Favori', onclick: () => toggle('fav', g.id) }),
      h('span', { class: 'app-name grow', text: g.name, style: hide.includes(g.id) ? 'opacity:.45;text-decoration:line-through' : null }),
      h('span', { class: 'app-id', text: g.src }),
      h('button', { class: 'ghost icon' + (hide.includes(g.id) ? ' hiddenon' : ''), text: '🚫', title: 'Gizle', onclick: () => toggle('hide', g.id) }))));
    if (!r.games.length) list.append(h('div', { class: 'pad hint', text: 'Yüklü oyun bulunamadı (Steam, Epic, GOG ve Riot\'a bakıldı)' }));
  };
  draw();
}

/** One game for a button: opens it, with its cover as the picture. */
async function pickGame(onPick) {
  const { body, close } = openModal('🎮 Oyun seç');
  const list = h('div', { class: 'game-grid' }, h('div', { class: 'pad hint', text: 'Yüklü oyunlar okunuyor…' }));
  body.append(list);
  const r = await api('GET', '/api/editor/games');
  if (!r.ok || !r.games.length) { list.replaceChildren(h('div', { class: 'pad hint', text: r.error || 'Yüklü oyun bulunamadı (Steam, Epic, GOG ve Riot\'a bakıldı)' })); return; }
  list.replaceChildren(...r.games.map((g) => h('button', { class: 'game', title: g.name, onclick: async () => {
    close();
    const res = await api('POST', '/api/editor/games/button', { id: g.id });
    if (!res.ok) { toast(res.error || 'Oyun alınamadı', true); return; }
    onPick(res);
  } }, h('span', { text: g.name }), h('img', { src: '/api/editor/art?k=' + encodeURIComponent(g.id), alt: '', loading: 'lazy', onerror: (e) => e.target.remove() }))));
}

async function pickGuild(onPick) {
  const { body, close } = openModal('💬 Discord sunucusu seç');
  const list = h('div', { class: 'app-list' }, h('div', { class: 'pad hint', text: 'Sunucuların yükleniyor…' }));
  body.append(list);
  const r = await api('GET', '/api/editor/discord/guilds');
  if (!r.ok) {
    list.replaceChildren(h('div', { class: 'pad err', text: r.error || 'Discord\'dan alınamadı' }));
    if (/bağlı değil|Ayarlar/.test(r.error || '')) list.append(h('button', { class: 'primary', text: '⚙️ Discord\'u bağla', onclick: () => { close(); openSettings('discord'); } }));
    return;
  }
  list.replaceChildren(...r.guilds.map((g) => h('button', { class: 'app', onclick: () => { close(); onPick(g); } }, h('span', { class: 'app-name', text: g.name }))));
}

/** A program that has a window open now (for the rules). */
async function pickWindow(onPick) {
  const { body, close } = openModal('🪟 Açık program seç');
  const list = h('div', { class: 'app-list' }, h('div', { class: 'pad hint', text: 'Açık pencereler okunuyor…' }));
  body.append(list, hint('Listede yoksa önce programı aç ya da adını elle yaz (örn. photoshop).'));
  const r = await api('GET', '/api/editor/windows');
  if (!r.ok) { list.replaceChildren(h('div', { class: 'pad err', text: r.error || 'Okunamadı' })); return; }
  list.replaceChildren(...r.windows.map((w) => h('button', { class: 'app', onclick: () => { close(); onPick(w.exe); } },
    h('span', { class: 'app-name', text: w.exe }), h('span', { class: 'app-id', text: w.title }))));
}

// ---------- rules: which page the panel shows while something is so ----------

const RULE_WHEN = [
  ['app', '🪟 Bu program öndeyken'],
  ['game', '🎮 Bir oyun açıkken'],
  ['media', '🎵 Müzik ya da video çalarken'],
  ['voice', '💬 Discord\'da ses kanalındayken'],
  ['obs', '🔴 OBS yayında ya da kayıttayken'],
  ['mic', '🎙️ Bir program mikrofonu kullanırken'],
];

function openRules() {
  const { body } = openModal('🧭 Kurallar', { wide: true });
  const list = h('div', { class: 'rules' });
  const rules = () => S.data.rules || [];
  const change = (fn, opts) => edit(() => {
    S.data.rules = rules().slice();
    fn(S.data.rules);
    if (!S.data.rules.length) delete S.data.rules;
  }, Object.assign({ after: draw }, opts));
  const pages = () => [['', '— sayfa değişmesin —']].concat(S.data.pages.map((p) => [p.name, (p.hidden ? '📂 ' : '📄 ') + p.name]));
  function ruleNode(r, i) {
    const upd = (patch, opts) => change((all) => {
      all[i] = Object.assign({}, all[i], patch);
      for (const k of Object.keys(all[i])) if (all[i][k] === undefined) delete all[i][k];
    }, opts);
    const act = h('div', { class: 'action' });
    if (r.action) renderAction(act, r.action, { rerender: draw });
    const err = r.on === false ? '' : S.ruleErrors[i];
    return h('div', { class: 'rule' + (r.on === false ? ' offrule' : '') },
      h('div', { class: 'row' },
        check('', r.on !== false, (v) => upd({ on: v ? undefined : false })),
        select(RULE_WHEN, r.when, (v) => upd({ when: v, app: undefined })),
        r.when === 'app' ? [
          h('input', { class: 'mono grow', value: r.app || '', placeholder: 'photoshop', title: 'Birkaç program için virgül koy', oninput: (e) => upd({ app: e.target.value }, { coalesce: true, after: null }) }),
          h('button', { text: '🪟 Seç', onclick: () => pickWindow((exe) => { upd({ app: exe }, { after: null }); openRules(); }) })] : h('span', { class: 'grow' }),
        h('button', { class: 'ghost icon', text: '↑', title: 'Öne al', disabled: i === 0, onclick: () => change((all) => { all.splice(i - 1, 0, all.splice(i, 1)[0]); }) }),
        h('button', { class: 'ghost icon', text: '✕', title: 'Kuralı sil', onclick: () => change((all) => { all.splice(i, 1); }) })),
      h('div', { class: 'row' }, h('span', { class: 'hint', text: 'Panelde göster:' }), select(pages(), r.page || '', (v) => upd({ page: v || undefined })),
        check('ayrıca bir eylem çalıştır', !!r.action, (v) => upd({ action: v ? DEFAULT_ACTION.audio() : undefined }))),
      r.action ? act : null,
      err ? h('div', { class: 'err', text: err }) : null);
  }
  function draw() {
    list.replaceChildren(...rules().map(ruleNode));
    if (!rules().length) list.append(h('p', { class: 'hint', text: 'Henüz kural yok.' }));
  }
  S.els.rulesDraw = () => { if (list.isConnected && !$('#modal').hidden && !list.contains(document.activeElement)) draw(); };
  body.append(
    hint('Bir şey olunca panel kendiliğinden o sayfaya geçer, bitince eski sayfaya döner. Örneğin oyun açılınca oyun tuşların, Photoshop öne gelince Photoshop tuşların görünür. Birkaçı aynı anda doğruysa üstteki kazanır.'),
    list,
    row(h('button', { class: 'primary', text: '+ Kural ekle', onclick: () => change((all) => { all.push({ when: all.some((r) => r.when === 'game') ? 'app' : 'game', page: S.data.pages[S.page].name }); }) })),
    hint('Eylem, kural doğru olduğu anda bir kez çalışır (panel bağlı olmasa da). Kaydettiğin anda zaten doğru olan bir kural eylem çalıştırmaz. Control Deck\'in kendi penceresi öndeyken sayfa değişmez.'));
  draw();
}

/** What a volume tile moves: the main volume, one program, or one playback device. */
function volumeFields(body, b, rerender) {
  const target = b.target || 'master';
  body.append(field('Hangi ses?', select(VOLUME_TARGET, target, (v) => edit(() => {
    b.target = v;
    delete b.app; delete b.device; delete b.id;
    if (v === 'app') b.app = '';
    if (v === 'device') b.device = '';
  }, { after: rerender }))));
  if (target === 'app') {
    body.append(field('Hangi program?', row(
      h('input', { class: 'mono', value: b.app || '', placeholder: 'Spotify', style: 'flex:1', oninput: (e) => setter(b, 'app')(e.target.value.trim()) }),
      h('button', { text: '🎚️ Listeden seç', onclick: () => pickAudioApp((p) => edit(() => { b.app = p.app; }, { after: rerender })) }))),
    hint('Program kapalıyken kutucuk soluk görünür; açıp ses çıkarınca kendiliğinden dolar.'));
  }
  if (target === 'device') {
    body.append(field('Hangi aygıt?', row(
      h('input', { value: b.device || '', placeholder: 'Aygıtın adı (bir kısmı yeter)', style: 'flex:1', oninput: (e) => edit(() => { b.device = e.target.value; delete b.id; }, { coalesce: true, after: renderGrid }) }),
      h('button', { text: '🔈 Listeden seç', onclick: () => pickDevice('output', false, (d) => edit(() => { b.device = d.name; b.id = d.id; }, { after: rerender })) }))));
  }
}

function libItem(item) {
  const preview = item.make ? item.make() : { color: '#3c3f8f' };
  const ico = h('div', { class: 'lib-ico', text: item.icon });
  if (preview.color) ico.style.background = preview.color;
  const el = h('div', { class: 'lib-item', title: 'Sürükle ya da tıkla' }, ico,
    h('div', null, h('div', { class: 'lib-name', text: item.name }), item.desc ? h('div', { class: 'lib-desc', text: item.desc }) : null));
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    pointer = { kind: 'lib', item, x: e.clientX, y: e.clientY, el: null, started: false, ghost: null, target: null };
  });
  return el;
}

function actionTab(body, b) {
  if (b.widget && !b.action) {
    body.append(
      h('div', { class: 'callout' },
        h('p', { text: 'Bu bilgi kutusuna basınca şu an bir şey olmuyor.' }),
        h('p', { class: 'hint', text: 'İstersen basınca bir eylem çalışsın; örneğin işlemci kutusuna basınca Görev Yöneticisi açılsın.' })),
      h('button', { class: 'primary', text: '⚡ Basınca bir şey yapsın', onclick: () => edit(() => { b.action = (WIDGET_ACTION[b.widget] || DEFAULT_ACTION.open)(b); }, { after: () => { renderInspector(); renderGrid(); } }) }));
    return;
  }
  if (b.widget) {
    body.append(h('button', { class: 'ghost', style: 'margin-bottom:12px', text: '✕ Eylemi kaldır (basınca bir şey olmasın)', onclick: () => edit(() => { delete b.action; }, { after: () => { renderInspector(); renderGrid(); } }) }));
  }
  const wrap = h('div', { class: 'action' });
  body.append(wrap);
  renderAction(wrap, b.action, { button: b, root: true });
  const ptt = isPtt(b.action);
  body.append(
    h('h2', { text: 'Güvenlik' }),
    check('Yanlışlıkla basılmasın: çalışması için basılı tutulsun', b.confirm && !ptt,
      (v) => edit(() => { if (v) b.confirm = true; else delete b.confirm; }, { after: () => { renderGrid(); renderInspector(); } }), !!b.longPress || ptt));
  if (b.longPress) body.append(hint('Uzun basma açıkken "basılı tutulsun" kullanılamaz.'));
  if (!ptt) longPressSection(body, b);
}

const isPtt = (a) => !!a && a.type === 'audio' && a.do === 'ptt';

/** A half-second hold runs another action (tap: the button's action). */
function longPressSection(body, b) {
  const rerender = () => { renderInspector(); renderGrid(); };
  body.append(
    h('h2', { text: 'Uzun basınca' }),
    check('Yarım saniye basılı tutunca başka bir eylem çalışsın', !!b.longPress, (v) => edit(() => {
      if (v) b.longPress = DEFAULT_ACTION.keys();
      else delete b.longPress;
    }, { after: rerender }), !!b.confirm));
  if (b.confirm) { body.append(hint('"Basılı tutulsun" açıkken uzun basma kullanılamaz.')); return; }
  if (!b.longPress) return;
  const wrap = h('div', { class: 'action' });
  body.append(wrap, hint('Dokununca yukarıdaki eylem, basılı tutunca bu çalışır. Panelde butonun köşesinde ••• görünür.'));
  renderAction(wrap, b.longPress, { long: true });
}

function lookTab(body, b) {
  const rerender = () => { renderGrid(); renderInspector(); };
  if (b.widget) {
    body.append(
      sizeField(b),
      colorField(b, 'textColor', 'Yazı rengi', TEXT_COLORS, 'Otomatik'),
      iconField(b, { empty: '', name: 'İsmin yanındaki simge' }),
      colorField(b, 'color', 'Arka plan rengi', COLORS, 'Varsayılan'));
    return;
  }
  const isImage = IMAGE.test(b.icon || '');
  body.append(
    sizeField(b),
    field('İsmin yeri ve boyutu', row(
      seg([['bottom', 'Altta'], ['top', 'Üstte']], b.labelPos || 'bottom', (v) => edit(() => { b.labelPos = v; }, { after: rerender })),
      seg([['s', 'Küçük'], ['m', 'Orta'], ['l', 'Büyük']], b.textSize || 'm', (v) => edit(() => { b.textSize = v; }, { after: rerender })))),
    colorField(b, 'textColor', 'Yazı rengi', TEXT_COLORS, 'Otomatik'),
    iconField(b, { button: b }),
    field('Simge boyutu', seg([['s', 'Küçük'], ['m', 'Orta'], ['l', 'Büyük']], b.iconSize || 'm', (v) => edit(() => { b.iconSize = v; }, { after: rerender }))),
    check('Resim butonun tamamını kaplasın (yazı üstüne biner)', b.fill && isImage, (v) => edit(() => { b.fill = v; }, { after: renderGrid }), !isImage),
    colorField(b, 'color', 'Arka plan rengi', COLORS, 'Varsayılan'));
}

function toggleTab(body, b) {
  if (!b.toggle) {
    body.append(
      h('div', { class: 'callout' },
        h('p', { text: 'İki durumlu buton her basışta görünüşünü değiştirir. Örneğin yeşil 🎙️ "Mikrofon açık" ⇄ kırmızı 🔇 "Mikrofon kapalı".' }),
        h('p', { class: 'hint', text: 'İki durumda da aynı eylem çalışabilir (çoğu aç/kapa kısayolu böyledir) ya da 2. durum için ayrı bir eylem seçebilirsin.' })),
      h('button', { class: 'primary', text: '⇄ İki durumlu yap', onclick: () => edit(() => { b.toggle = { color: '#9b2c2c' }; }, { after: () => { renderInspector(); renderGrid(); } }) }));
    if (b.action && b.action.type === 'page') body.append(hint('Sayfa açan butonlar iki durumlu olamaz.'));
    return;
  }
  const t = b.toggle;
  body.append(
    check('İki durumlu buton', true, () => edit(() => { delete b.toggle; }, { after: () => { renderInspector(); renderGrid(); } })),
    hint('Önizlemede şu an 2. durum görünüyor. Boş bıraktığın alanlar 1. durumdaki gibi kalır.'),
    h('h2', { text: '2. durumun görünüşü' }),
    field('2. durumdaki isim', h('input', { value: t.label || '', placeholder: b.label || '', maxLength: 40, style: 'width: 100%', oninput: (e) => setter(t, 'label')(e.target.value) })),
    iconField(t, { empty: 'aynı' }),
    colorField(t, 'color', 'Arka plan rengi', COLORS, 'Aynı'),
    colorField(t, 'textColor', 'Yazı rengi', TEXT_COLORS, 'Aynı'),
    h('h2', { text: '2. durumda basınca ne yapsın?' }),
    check('2. durumda başka bir eylem çalışsın', !!t.action, (v) => edit(() => {
      if (v) t.action = b.action && b.action.type !== 'page' ? copy(b.action) : DEFAULT_ACTION.keys();
      else delete t.action;
    }, { after: () => { renderInspector(); renderGrid(); } })));
  if (t.action) {
    const wrap = h('div', { class: 'action' });
    body.append(wrap);
    renderAction(wrap, t.action, { toggle: true });
  } else {
    body.append(hint('Her basışta "Eylem" sekmesindeki eylem çalışır; sadece görünüş değişir.'));
  }
}

function iconField(obj, { button = null, empty = '⭐', name: title = 'Simge ya da resim' } = {}) {
  const inp = h('input', {
    class: 'icon-input', value: IMAGE.test(obj.icon || '') ? '' : obj.icon || '', placeholder: IMAGE.test(obj.icon || '') ? '🖼️' : empty,
    title: 'Emoji yaz ya da aşağıdan seç (Windows + . emoji panelini açar)',
    oninput: (e) => setIcon(e.target.value.trim(), true),
  });
  function setIcon(value, typing = false) {
    if (!typing) inp.value = IMAGE.test(value) ? '' : value;
    inp.placeholder = IMAGE.test(value) ? '🖼️' : empty;
    edit(() => { if (value) obj.icon = value; else delete obj.icon; }, {
      coalesce: typing,
      after: () => { renderGrid(); drawImages(); if (!typing && S.tab === 'look') renderInspector(); },
    });
  }

  const emojiGrid = h('div', { class: 'emoji-grid' }, EMOJI.map(([cat, list]) => [
    h('div', { class: 'cat', text: cat }),
    list.split(' ').map((em) => h('button', { text: em, title: em, onclick: () => setIcon(em) })),
  ]));

  const images = h('div', { class: 'img-row' });
  async function drawImages() {
    if (!S.icons) S.icons = (await api('GET', '/api/editor/icons')).icons || [];
    images.replaceChildren(...S.icons.map((f) => h('div', { class: 'img-tile' + (obj.icon === f ? ' on' : '') },
      h('button', { title: f, onclick: () => setIcon(f) }, h('img', { src: iconUrl(f), alt: f, draggable: false })),
      h('button', { class: 'img-del', text: '✕', title: 'Resmi sil', onclick: async (e) => { e.stopPropagation(); if (await deleteImage(f)) drawImages(); } }))));
    if (!S.icons.length) images.append(hint('Yüklediğin resimler burada durur.'));
  }
  drawImages();

  const fileInput = h('input', {
    type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml', hidden: true,
    onchange: async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      const name = await uploadImage(file);
      if (name) setIcon(name);
    },
  });
  const upload = h('label', { class: 'upload', title: 'png, jpg, gif, webp ya da svg' }, '🖼️ Resim yükle', fileInput);
  const appBtn = button && canAppIcon(button.action) ? h('button', {
    text: '🎯 Uygulamanın kendi simgesi', title: 'Açılan programın simgesini kullan',
    onclick: async () => { const f = await fetchAppIcon(button); if (f) setIcon(f); },
  }) : null;

  const zone = h('div', { class: 'drop-zone' },
    row(inp, upload, h('button', { class: 'ghost', text: 'Kaldır', onclick: () => setIcon('') })),
    appBtn ? h('div', { style: 'margin-top:8px' }, appBtn) : null,
    emojiGrid, images,
    hint('Resim dosyasını buraya ya da ortadaki butonun üstüne sürükleyip bırakabilir, kopyalayıp Ctrl+V ile de yapıştırabilirsin.'));
  zone.addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); zone.classList.add('over'); } });
  zone.addEventListener('dragleave', (e) => { if (!zone.contains(e.relatedTarget)) zone.classList.remove('over'); });
  zone.addEventListener('drop', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    zone.classList.remove('over');
    const name = await uploadImage(imageFile(e.dataTransfer));
    if (name) setIcon(name);
  });
  return field(title, zone);
}

function colorField(obj, key, label, list, noneLabel) {
  const wrap = h('div', { class: 'swatches' });
  const mark = () => {
    const now = (obj[key] || '').toLowerCase();
    for (const s of wrap.querySelectorAll('.swatch')) s.classList.toggle('on', s.getAttribute('data-c').toLowerCase() === now);
  };
  const after = () => { renderGrid(); mark(); };
  wrap.append(
    ...list.map((c) => h('button', {
      class: 'swatch' + (c ? '' : ' none'), style: c ? `background:${c}` : '', title: c || noneLabel, text: c ? '' : noneLabel, 'data-c': c,
      onclick: () => edit(() => { if (c) obj[key] = c; else delete obj[key]; }, { after }),
    })),
    h('input', {
      type: 'color', title: 'Başka bir renk seç', value: /^#[0-9a-f]{6}$/i.test(obj[key] || '') ? obj[key] : '#232733',
      oninput: (e) => edit(() => { obj[key] = e.target.value; }, { coalesce: true, after }),
    }));
  mark();
  return field(label, wrap);
}

function resetAction(a, type) {
  for (const k of Object.keys(a)) delete a[k];
  Object.assign(a, DEFAULT_ACTION[type]());
}

/** Draws the fields of one action (a button's, a second state's, or one macro step's) into wrap. */
function renderAction(wrap, a, opts = {}) {
  const rerender = () => { renderAction(wrap, a, opts); renderGrid(); };
  const types = opts.step ? STEP_TYPES : opts.toggle ? TOGGLE_TYPES : ACTION_TYPES;
  const typeSelect = select(types, a.type, (v) => edit(() => resetAction(a, v), { after: rerender }));
  const body = h('div', { class: 'fields' });
  wrap.replaceChildren(opts.step ? typeSelect : field(opts.long ? 'Basılı tutunca ne yapsın?' : 'Basınca ne yapsın?', typeSelect), body);
  if (opts.step) typeSelect.style.cssText = 'width: 100%; margin-bottom: 8px';
  const builders = {
    open: openFields, keys: keysFields, media: mediaFields, text: textFields, cmd: cmdFields, macro: macroFields, page: pageFields,
    obs: obsFields, wait: waitFields, soundpad: soundpadFields, steam: steamFields, discord: discordFields, audio: audioFields,
    system: systemFields, cycle: macroFields, wol: wolFields, panel: panelFields, play: (...args) => playFields(...args), // in gallery.js
    spotify: (...args) => spotifyFields(...args), ha: (...args) => haFields(...args), // in more.js
  };
  const build = builders[a.type];
  if (build) build(body, a, Object.assign({}, opts, { rerender }));
  else body.append(hint(`Tanınmayan bir eylem türü: "${a.type}". Türü yukarıdan değiştirebilirsin.`));
}

const rootId = (opts, id) => (opts.root ? id : undefined); // ids only for the button's own action, for focusing

function openFields(body, a, opts) {
  const b = opts.button;
  const pick = () => pickApp((app) => {
    edit(() => {
      resetAction(a, 'open');
      a.target = 'explorer.exe';
      a.args = 'shell:AppsFolder\\' + app.id;
      a.app = app.name;
      suggest(b, app.name);
    }, { after: () => { if (b) renderInspector(); else opts.rerender(); renderGrid(); } });
    // a new button gets the app's own icon instead of the placeholder
    if (b && PLACEHOLDER_ICONS.includes(b.icon || '')) {
      fetchAppIcon(b, true).then((file) => {
        if (file && PLACEHOLDER_ICONS.includes(b.icon || '')) edit(() => { b.icon = file; }, { after: () => { renderGrid(); renderInspector(); } });
      });
    }
  });

  if (a.app) {
    body.append(field('Uygulama',
      row(h('span', { class: 'app-chip', text: '📦 ' + a.app, title: a.args || '' }),
        h('button', { id: rootId(opts, 'pick-app'), text: 'Değiştir', onclick: pick }),
        h('button', { class: 'ghost', text: 'Elle yaz', onclick: () => edit(() => resetAction(a, 'open'), { after: opts.rerender }) }))),
    hint('Başlat menüsündeki uygulamayı, Başlat menüsünün açtığı şekilde açar.'));
    return;
  }
  body.append(
    field('Ne açılsın?',
      row(h('input', { id: rootId(opts, 'f-target'), class: 'mono', value: a.target || '', placeholder: 'https://…  ya da  C:\\…\\program.exe', oninput: (e) => setter(a, 'target')(e.target.value.trim()) }),
        h('button', { id: rootId(opts, 'pick-app'), text: '📦 Uygulama seç', onclick: pick })),
      hint('Başlat menüsünden bir uygulama seç, ya da bir web adresi, program / dosya / klasör yolu veya steam:// gibi bir adres yaz. %LOCALAPPDATA% gibi değişkenler çalışır.')),
    field('Parametreler (isteğe bağlı)',
      h('input', { class: 'mono', value: a.args || '', placeholder: 'Örn. --processStart Discord.exe', style: 'width: 100%', oninput: (e) => setter(a, 'args')(e.target.value) })),
    check('Pencere gizli açılsın', a.hidden, (v) => setter(a, 'hidden')(v || undefined)));
}

function unknownKeys(text) {
  return String(text || '').split('+').map((k) => k.trim().toLowerCase()).filter((k) => k && !S.keys.includes(k));
}

function toggleModifier(text, mod) {
  let parts = String(text || '').split('+').map((k) => k.trim().toLowerCase()).filter(Boolean);
  if (parts.includes(mod)) parts = parts.filter((k) => k !== mod);
  else parts.push(mod);
  const mods = MODIFIERS.filter((m) => parts.includes(m));
  return mods.concat(parts.filter((k) => !MODIFIERS.includes(k))).join('+');
}

function keysFields(body, a, opts) {
  const status = hint('');
  const validate = () => {
    const bad = unknownKeys(inp.value);
    status.className = 'hint' + (bad.length ? ' bad' : '');
    status.textContent = bad.length
      ? 'Bilinmeyen tuş: ' + bad.join(', ') + '. Tuş adları için README\'ye bak.'
      : 'Tuşları + ile birleştir (ctrl+shift+m) ya da "Kaydet"e basıp kombinasyonu klavyede yap. Win tuşlu kısayollar kaydedilemez; "win" çipini kullan.';
  };
  const inp = h('input', {
    class: 'mono', value: a.keys || '', placeholder: 'ctrl+shift+m',
    oninput: (e) => { setter(a, 'keys')(e.target.value.replace(/\s+/g, '').toLowerCase()); validate(); },
  });
  const recordBtn = h('button', { id: rootId(opts, 'rec-keys'), text: '⏺ Kaydet', onclick: () => recordKeys(inp, recordBtn) });
  const chips = h('div', { class: 'chips' }, MODIFIERS.map((m) => h('button', {
    class: 'chip', text: m,
    onclick: () => { inp.value = toggleModifier(inp.value, m); inp.dispatchEvent(new Event('input')); },
  })));
  body.append(
    field('Tuşlar', row(inp, recordBtn), chips, status),
    check('🎮 Oyun modu: tuşları donanım koduyla gönder (oyun tuşa basıldığını görmüyorsa)', !!a.scan, (v) => setter(a, 'scan')(v || undefined)),
    h('details', { class: 'more' }, h('summary', { text: 'Gelişmiş' }),
      field('Kaç kez basılsın', number(a.repeat || 1, 1, 50, (v) => setter(a, 'repeat')(v === 1 ? undefined : v))),
      field('Tuşlar ne kadar basılı tutulsun (ms)', number(a.hold === undefined ? 40 : a.hold, 0, 2000, (v) => setter(a, 'hold')(v === 40 ? undefined : v)),
        hint('Bazı oyunlar çok kısa basışları kaçırır; o zaman 80–100 dene.'))));
  validate();
}

let recording = null;
function recordKeys(inp, button) {
  if (recording) { recording.stop(); return; }
  const original = button.textContent;
  button.textContent = 'Tuşlara bas… (Esc: vazgeç)';
  button.classList.add('recording');
  const onKey = (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    if (/^(Control|Shift|Alt|Meta)(Left|Right)$/.test(e.code)) return; // wait for the main key
    if (e.code === 'Escape' && !e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey) { stop(); return; }
    let name = CODE_NAMES[e.code];
    if (!name && /^Key[A-Z]$/.test(e.code)) name = e.code.slice(3).toLowerCase();
    if (!name && /^Digit\d$/.test(e.code)) name = e.code.slice(5);
    if (!name && /^Numpad\d$/.test(e.code)) name = 'num' + e.code.slice(6);
    if (!name && /^F\d{1,2}$/.test(e.code)) name = e.code.toLowerCase();
    if (!name) { toast('Bu tuş tanınmadı (' + e.code + '); elle yazabilirsin', true); return; }
    const parts = [];
    if (e.ctrlKey) parts.push('ctrl');
    if (e.shiftKey) parts.push('shift');
    if (e.altKey) parts.push('alt');
    if (e.metaKey) parts.push('win');
    parts.push(name);
    inp.value = parts.join('+');
    inp.dispatchEvent(new Event('input'));
    stop();
  };
  const stop = () => {
    window.removeEventListener('keydown', onKey, true);
    button.textContent = original;
    button.classList.remove('recording');
    recording = null;
  };
  window.addEventListener('keydown', onKey, true);
  recording = { stop };
}

function mediaFields(body, a) {
  const options = (S.media.length ? S.media : Object.keys(MEDIA_LABELS)).map((k) => [k, MEDIA_LABELS[k] || k]);
  body.append(
    field('Tuş', select(options, a.key || 'playpause', (v) => edit(() => { a.key = v; }, { after: renderGrid }))),
    field('Kaç kez basılsın', number(a.repeat || 1, 1, 50, (v) => setter(a, 'repeat')(v === 1 ? undefined : v)),
      hint('Ses tuşları her basışta sesi %2 değiştirir: 5 kez = %10.')));
}

function textFields(body, a, opts) {
  body.append(
    field('Yazılacak metin', h('textarea', { id: rootId(opts, 'f-text'), value: a.text || '', rows: 3, placeholder: 'gg wp', oninput: (e) => setter(a, 'text')(e.target.value) }),
      hint('Türkçe karakter ve emoji olur. O an önde olan pencereye yazar.')),
    check('Sonunda Enter\'a bas (sohbete göndermek için)', a.enter, (v) => setter(a, 'enter')(v || undefined)));
}

function cmdFields(body, a, opts) {
  body.append(
    field('Komut', h('input', { id: rootId(opts, 'f-cmd'), class: 'mono', value: a.command || '', placeholder: 'shutdown /a', style: 'width: 100%', oninput: (e) => setter(a, 'command')(e.target.value) }),
      hint('Komut istemi (cmd) komutu. Örnekler: "shutdown /s /t 60", "start https://twitch.tv", "taskkill /im chrome.exe".')),
    check('Komut penceresi görünmesin', a.hidden !== false, (v) => setter(a, 'hidden')(v ? undefined : false)));
}

function pageFields(body, a) {
  const options = [['next', '➡️ Sonraki sayfa'], ['prev', '⬅️ Önceki sayfa']]
    .concat(S.data.pages.map((p) => [p.name, (p.hidden ? '📂 ' : '📄 ') + p.name]));
  let value = a.page;
  if (typeof value === 'number') value = S.data.pages[value - 1] ? S.data.pages[value - 1].name : 'next';
  if (!options.some(([v]) => v === value)) options.push([String(value), `❓ ${value} (böyle bir sayfa yok)`]);
  const target = S.data.pages.findIndex((p) => p.name === value);
  body.append(
    field('Hangi sayfaya?', select(options, String(value), (v) => edit(() => { a.page = v; }, { after: renderGrid }))),
    target >= 0 ? h('button', { class: 'ghost', text: `${S.data.pages[target].hidden ? '📂 Klasörü' : '📄 Sayfayı'} aç ve düzenle →`, onclick: () => selectPage(target) }) : null,
    hint('Bu buton sadece telefondaki ya da tabletteki panelde sayfa değiştirir; bilgisayarda bir şey yapmaz.'));
}

function obsMode(a) {
  if (a.scene !== undefined) return 'scene';
  if (OBS_SIMPLE.includes(a.request)) return a.request;
  if (a.request === 'ToggleInputMute') return 'ToggleInputMute';
  return a.request ? 'custom' : 'scene';
}

function obsFields(body, a, opts) {
  const mode = obsMode(a);
  const setMode = (m) => edit(() => {
    resetAction(a, 'obs');
    delete a.scene;
    if (m === 'scene') a.scene = '';
    else if (m === 'ToggleInputMute') { a.request = 'ToggleInputMute'; a.data = { inputName: 'Mic/Aux' }; }
    else if (m === 'custom') a.request = '';
    else a.request = m;
  }, { after: opts.rerender });
  body.append(field('OBS\'te ne yapılsın?', select(OBS_MODES, mode, setMode)));
  if (mode === 'scene') {
    body.append(field('Sahne adı', h('input', { id: rootId(opts, 'f-scene'), value: a.scene || '', placeholder: 'Oyun', style: 'width: 100%', oninput: (e) => edit(() => { a.scene = e.target.value; }, { coalesce: true, after: renderGrid }) }),
      hint('OBS\'teki sahnenin adını aynen yaz.')));
  } else if (mode === 'ToggleInputMute') {
    body.append(field('Ses kaynağının adı', h('input', {
      value: (a.data && a.data.inputName) || '', placeholder: 'Mic/Aux', style: 'width: 100%',
      oninput: (e) => edit(() => { a.data = { inputName: e.target.value }; }, { coalesce: true, after: renderGrid }),
    }), hint('OBS\'in Ses Mikseri\'nde görünen ad.')));
  } else if (mode === 'custom') {
    const status = hint('');
    body.append(
      field('İstek', h('input', { class: 'mono', value: a.request || '', placeholder: 'SetInputVolume', style: 'width: 100%', oninput: (e) => setter(a, 'request')(e.target.value.trim()) })),
      field('Veri (JSON, isteğe bağlı)', h('textarea', {
        class: 'mono', rows: 3, value: a.data ? JSON.stringify(a.data) : '', placeholder: '{"inputName": "Mic/Aux", "inputVolumeDb": -10}',
        oninput: (e) => {
          const text = e.target.value.trim();
          if (!text) { setter(a, 'data')(undefined); status.textContent = ''; return; }
          try {
            const v = JSON.parse(text);
            setter(a, 'data')(v);
            status.className = 'hint';
            status.textContent = '';
          } catch (err) {
            status.className = 'hint bad';
            status.textContent = 'JSON hatalı: ' + err.message;
          }
        },
      }), status),
      hint('obs-websocket 5 isteklerinin listesi: github.com/obsproject/obs-websocket → docs → protocol.md'));
  }
  body.append(hint('OBS bağlantısı (adres ve şifre) için sağ üstteki ⚙️ Ayarlar → OBS Studio.'));
}

function wolFields(body, a, opts) {
  body.append(
    field('Uyandırılacak bilgisayarın MAC adresi', h('input', { id: rootId(opts, 'f-mac'), class: 'mono', value: a.mac || '', placeholder: '1A:2B:3C:4D:5E:6F', style: 'width: 100%', oninput: (e) => setter(a, 'mac')(e.target.value.trim()) }),
      hint('O bilgisayarda komut istemine "getmac" yaz; ağ kartının adresi görünür.')),
    h('details', { class: 'more' }, h('summary', { text: 'Gelişmiş' }), field('Yayın adresi (isteğe bağlı)',
      h('input', { class: 'mono', value: a.ip || '', placeholder: '192.168.1.255', oninput: (e) => setter(a, 'ip')(e.target.value.trim()) }), hint('Birden çok ağ kartı varsa ve uyanmıyorsa kendi ağının yayın adresini yaz.'))),
    hint('O bilgisayarın BIOS\'unda ve ağ kartı ayarında "Wake-on-LAN" açık olmalı; genelde kabloyla bağlı olması gerekir. Sinyal gönderilir, uyanıp uyanmadığı bilinemez.'));
}

function panelFields(body, a, opts) {
  body.append(field('Panel ne yapsın?', select([['light', '🔦 Beyaz ışık'], ['overview', '🗂️ Bütün sayfaları göster'], ['dark', '🌑 Dokunana kadar karart']], a.do || 'light', (v) => edit(() => { a.do = v; delete a.min; }, { after: opts.rerender }))));
  if (a.do === 'light') body.append(field('En fazla kaç dakika yansın?', number(a.min || 5, 1, 60, (v) => setter(a, 'min')(v === 5 ? undefined : v))));
  body.append(hint('Sadece bastığın telefon ya da tablette olur. Kapatmak için ekrana dokun.' + (a.do === 'light' ? ' Işığın gücü cihazın kendi ekran parlaklığı kadardır.' : '')));
}

function waitFields(body, a) {
  body.append(field('Kaç milisaniye beklensin', number(a.ms === undefined ? 500 : a.ms, 0, 10000, (v) => setter(a, 'ms')(v)),
    hint('1000 ms = 1 saniye. Bir uygulama açıldıktan sonra yazı yazmadan önce 1000–1500 ms bekle.')));
}

function macroFields(body, a, opts) {
  if (!Array.isArray(a.steps)) a.steps = [];
  const steps = a.steps;
  const list = h('ol', { class: 'steps' });
  steps.forEach((step, i) => {
    const stepWrap = h('div');
    list.append(h('li', { class: 'step' },
      h('div', { class: 'step-head' },
        h('span', { class: 'step-no', text: String(i + 1) }),
        h('span', { class: 'grow' }),
        h('button', { text: '↑', title: 'Yukarı', disabled: i === 0, onclick: () => edit(() => { [steps[i - 1], steps[i]] = [steps[i], steps[i - 1]]; }, { after: opts.rerender }) }),
        h('button', { text: '↓', title: 'Aşağı', disabled: i === steps.length - 1, onclick: () => edit(() => { [steps[i + 1], steps[i]] = [steps[i], steps[i + 1]]; }, { after: opts.rerender }) }),
        h('button', { text: '✕', title: 'Adımı sil', onclick: () => edit(() => { steps.splice(i, 1); }, { after: opts.rerender }) })),
      stepWrap));
    renderAction(stepWrap, step, { step: true });
  });
  const cycle = a.type === 'cycle';
  if (cycle) {
    body.append(list, row(h('button', { class: 'ghost', text: '+ Eylem ekle', onclick: () => edit(() => { steps.push(DEFAULT_ACTION.keys()); }, { after: opts.rerender }) })),
      hint('Her basışta sıradaki eylem çalışır, sonuncudan sonra başa döner. En az 2 eylem gerekir.'));
    return;
  }
  body.append(list,
    row(h('button', { class: 'ghost', text: '+ Adım ekle', onclick: () => edit(() => { steps.push(DEFAULT_ACTION.keys()); }, { after: opts.rerender }) }),
      h('button', { class: 'ghost', text: '+ Bekleme ekle', onclick: () => edit(() => { steps.push(DEFAULT_ACTION.wait()); }, { after: opts.rerender }) })),
    hint('Adımlar yukarıdan aşağı sırayla çalışır.'));
}

// ---------- Soundpad, Steam, Discord ----------

const fileName = (p) => String(p || '').split(/[\\/]/).pop();
// after a pick: the button's own action redraws the whole inspector (label may change), a macro step only itself
const afterPick = (opts) => () => { if (opts.button) renderInspector(); else opts.rerender(); renderGrid(); };

function soundpadFields(body, a, opts) {
  const what = a.do || 'play';
  body.append(field('Soundpad\'de ne yapılsın?', select(SOUNDPAD_DO, what, (v) => edit(() => {
    resetAction(a, 'soundpad');
    a.do = v;
    if (v !== 'play') delete a.title;
  }, { after: opts.rerender }))));
  if (what === 'play') {
    const b = opts.button;
    const pick = () => pickSound((s) => edit(() => {
      a.title = s.title;
      a.file = s.file;
      delete a.index;
      suggest(b, s.title || fileName(s.file));
    }, { after: afterPick(opts) }));
    body.append(
      field('Hangi ses?', row(
        h('input', {
          id: rootId(opts, 'f-sound'), value: a.title || '', placeholder: 'Soundpad\'deki adı', style: 'flex:1',
          // a typed name: the file of an earlier pick would win over it, so it goes
          oninput: (e) => edit(() => { a.title = e.target.value; delete a.file; delete a.index; }, { coalesce: true, after: renderGrid }),
        }),
        h('button', { id: rootId(opts, 'pick-sound'), text: '🔊 Listeden seç', onclick: pick })),
      a.file ? hint('Dosya: ' + fileName(a.file)) : null,
      hint('Ses adıyla bulunur; Soundpad\'deki listede yeri değişse de doğru ses çalar.')),
      field('Kim duysun?', select(SOUNDPAD_TO, a.to || 'both', (v) => setter(a, 'to')(v === 'both' ? undefined : v))));
  }
  body.append(hint('Soundpad bilgisayarda açık olmalı.'));
}

async function pickSound(onPick) {
  const { body, close } = openModal('🔊 Soundpad sesi seç');
  const search = h('input', { class: 'search', placeholder: 'Ara…' });
  const list = h('div', { class: 'app-list' }, h('div', { class: 'pad hint', text: 'Soundpad\'deki sesler yükleniyor…' }));
  body.append(search, list);
  search.focus();
  const r = await api('GET', '/api/editor/soundpad/sounds');
  if (!r.ok) { list.replaceChildren(h('div', { class: 'pad err', text: r.error || 'Liste alınamadı' })); return; }
  const sounds = r.sounds || [];
  let shown = [];
  const choose = (s) => { close(); onPick(s); };
  const listen = async (s, el) => {
    el.disabled = true;
    const t = await api('POST', '/api/editor/test', { action: { type: 'soundpad', do: 'play', index: s.index, to: 'speakers' } });
    el.disabled = false;
    if (!t.ok) toast(t.error || 'Çalınamadı', true);
  };
  const draw = () => {
    const q = search.value.trim().toLocaleLowerCase('tr');
    shown = sounds.filter((s) => (s.title + ' ' + s.artist + ' ' + fileName(s.file)).toLocaleLowerCase('tr').includes(q)).slice(0, 400);
    list.replaceChildren(...shown.map((s) => {
      const play = h('button', { class: 'ghost icon', text: '▶', title: 'Sadece sen duy (hoparlörden dinle)', onclick: (e) => { e.stopPropagation(); listen(s, play); } });
      return h('div', { class: 'app sound', onclick: () => choose(s) },
        play,
        h('span', { class: 'app-name grow', text: s.title || fileName(s.file) }),
        h('span', { class: 'app-id', text: s.duration || '' }));
    }));
    if (!shown.length) list.append(h('div', { class: 'pad hint', text: sounds.length ? 'Bulunamadı' : 'Soundpad\'de hiç ses yok' }));
  };
  search.addEventListener('input', draw);
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter' && shown[0]) choose(shown[0]); });
  draw();
}

function steamFields(body, a, opts) {
  const b = opts.button;
  const pick = () => pickSteam((acc) => edit(() => {
    a.account = acc.account;
    a.name = acc.name;
    suggest(b, acc.name || acc.account);
  }, { after: afterPick(opts) }));
  const shown = a.account ? (a.name && a.name !== a.account ? `${a.name} (${a.account})` : a.account) : '';
  body.append(
    field('Hangi hesaba geçilsin?', row(
      shown ? h('span', { class: 'app-chip', text: '👤 ' + shown }) : h('span', { class: 'hint', text: 'Seçilmedi' }),
      h('button', { id: rootId(opts, 'pick-steam'), text: a.account ? 'Değiştir' : '👤 Hesap seç', onclick: pick }))),
    hint('Basınca Steam kapanır ve bu hesapla yeniden açılır (birkaç saniye sürer, açık oyun varsa o da kapanır).'),
    hint('Hesap bu bilgisayarda Steam\'e daha önce "Beni hatırla" ile girmiş olmalı. Şifren okunmaz ve saklanmaz: Steam\'in kendi hatırladığı hesaplar kullanılır.'));
}

async function pickSteam(onPick) {
  const { body, close } = openModal('👤 Steam hesabı seç');
  const list = h('div', { class: 'app-list' }, h('div', { class: 'pad hint', text: 'Steam hesapları okunuyor…' }));
  body.append(list);
  const r = await api('GET', '/api/editor/steam/accounts');
  if (!r.ok) { list.replaceChildren(h('div', { class: 'pad err', text: r.error || 'Hesaplar okunamadı' })); return; }
  const accounts = r.accounts || [];
  list.replaceChildren(...accounts.map((acc) => h('button', { class: 'app', onclick: () => { close(); onPick(acc); } },
    h('span', { class: 'app-name', text: acc.name + (acc.current ? '  · şu an açık' : '') }),
    h('span', { class: 'app-id', text: acc.account + (acc.remember ? '' : ' · şifre sorabilir') }))));
  if (!accounts.length) list.append(h('div', { class: 'pad hint', text: 'Steam\'de hatırlanan hesap yok. Steam\'e "Beni hatırla" ile bir kez giriş yap.' }));
  body.append(hint('Listede olmayan bir hesap için Steam\'de "Hesap değiştir" → "Hesap ekle" ile bir kez "Beni hatırla" işaretli giriş yap.'));
}

function discordFields(body, a, opts) {
  const what = a.do || 'join';
  body.append(field('Discord\'da ne yapılsın?', select(DISCORD_DO, what, (v) => edit(() => {
    resetAction(a, 'discord');
    a.do = v;
    if (v !== 'join') delete a.channel;
  }, { after: opts.rerender }))));
  if (what === 'join') {
    const b = opts.button;
    const pick = () => pickChannel((c) => edit(() => {
      Object.assign(a, { channel: c.channel, guild: c.guild, guildName: c.guildName, channelName: c.channelName });
      suggest(b, c.channelName);
    }, { after: afterPick(opts) }));
    const name = a.channelName ? (a.guildName ? a.guildName + ' › ' : '') + a.channelName : '';
    body.append(field('Hangi ses kanalı?', row(
      name ? h('span', { class: 'app-chip', text: '🔈 ' + name }) : h('span', { class: 'hint', text: a.channel ? 'Kanal ID: ' + a.channel : 'Seçilmedi' }),
      h('button', { id: rootId(opts, 'pick-channel'), text: a.channel ? 'Değiştir' : '🔈 Kanal seç', onclick: pick }))),
    hint('Başka bir ses kanalındaysan oradan çıkıp buna geçer.'));
  } else if (what === 'mute' || what === 'deaf') {
    body.append(field('Nasıl?', select(DISCORD_STATE[what], a.state || 'toggle', (v) => setter(a, 'state')(v === 'toggle' ? undefined : v))),
      hint('Açık / kapalı (iki durumlu) bir butonda 1. durumu "Sustur", 2. durumu "Susturmayı kaldır" yaparsan buton her zaman doğru durumu gösterir.'));
  }
  const status = h('p', { class: 'hint', text: 'Discord bağlantısı kontrol ediliyor…' });
  body.append(status);
  api('GET', '/api/editor/settings').then((r) => {
    const d = r.discord || {};
    if (d.connected) {
      status.className = 'hint';
      status.textContent = `Discord bağlı${d.user && d.user.name ? ': ' + d.user.name : ''} ✓ (Discord uygulaması açık olmalı)`;
      return;
    }
    status.replaceWith(h('div', { class: 'callout' },
      h('p', { text: 'Discord butonları için Control Deck\'i bir kez Discord\'a bağlaman gerekiyor (2 dakikalık kurulum).' }),
      h('button', { class: 'primary', text: '⚙️ Discord\'u bağla', onclick: () => openSettings('discord') })));
  });
}

async function pickChannel(onPick) {
  const { body, close } = openModal('🔈 Discord ses kanalı seç');
  const list = h('div', { class: 'app-list' });
  const head = h('div', { class: 'row', style: 'margin-bottom:8px' });
  body.append(head, list);
  const fail = (r) => {
    list.replaceChildren(h('div', { class: 'pad err', text: r.error || 'Discord\'dan alınamadı' }));
    if (/bağlı değil|Ayarlar/.test(r.error || '')) list.append(h('button', { class: 'primary', text: '⚙️ Discord\'u bağla', onclick: () => { close(); openSettings('discord'); } }));
  };
  const showGuilds = async () => {
    head.replaceChildren(h('span', { class: 'hint', text: 'Sunucu seç' }));
    list.replaceChildren(h('div', { class: 'pad hint', text: 'Sunucuların yükleniyor…' }));
    const r = await api('GET', '/api/editor/discord/guilds');
    if (!r.ok) { fail(r); return; }
    list.replaceChildren(...r.guilds.map((g) => h('button', { class: 'app', onclick: () => showChannels(g) }, h('span', { class: 'app-name', text: g.name }), h('span', { class: 'app-id', text: '›' }))));
    if (!r.guilds.length) list.append(h('div', { class: 'pad hint', text: 'Hiç sunucu yok' }));
  };
  const showChannels = async (g) => {
    head.replaceChildren(h('button', { class: 'ghost', text: '‹ Sunucular', onclick: showGuilds }), h('b', { text: g.name }));
    list.replaceChildren(h('div', { class: 'pad hint', text: 'Ses kanalları yükleniyor…' }));
    const r = await api('GET', '/api/editor/discord/channels?guild=' + encodeURIComponent(g.id));
    if (!r.ok) { fail(r); return; }
    list.replaceChildren(...r.channels.map((c) => h('button', {
      class: 'app', onclick: () => { close(); onPick({ channel: c.id, channelName: c.name, guild: g.id, guildName: g.name }); },
    }, h('span', { class: 'app-name', text: '🔈 ' + c.name }))));
    if (!r.channels.length) list.append(h('div', { class: 'pad hint', text: 'Bu sunucuda ses kanalı yok' }));
  };
  showGuilds();
}

function audioFields(body, a, opts) {
  const what = a.do || 'mic';
  // push-to-talk works while the button is held: only as a button's own action
  const list = opts.root ? AUDIO_DO : AUDIO_DO.filter(([d]) => d !== 'ptt' || d === what);
  body.append(field('Ne yapılsın?', select(list, what, (v) => edit(() => {
    resetAction(a, 'audio');
    a.do = v;
    if (v === 'mic') a.state = 'toggle';
    else delete a.state;
    if (v === 'output' || v === 'input') a.device = '';
    if (v === 'app') { a.app = ''; a.step = 10; }
    if (v === 'profile') a.name = '';
    if (v === 'route') a.app = '';
    if (v === 'duck') a.state = 'toggle';
    if (v === 'ptt' && opts.button) { delete opts.button.confirm; delete opts.button.longPress; delete opts.button.toggle; }
  }, { after: () => { opts.rerender(); if (opts.button) renderInspector(); } }))));

  if (AUDIO_HINT[what]) { body.append(hint(AUDIO_HINT[what])); return; }
  if (what === 'route' || what === 'duck') { audioMore(body, a, opts, what); return; }

  if (what === 'profile') {
    const b = opts.button;
    const pick = () => pickProfile((name) => edit(() => {
      a.name = name;
      suggest(b, name);
    }, { after: afterPick(opts) }));
    body.append(
      field('Hangi profil?', row(
        h('input', { value: a.name || '', placeholder: 'Oyun', style: 'flex:1', oninput: (e) => setter(a, 'name')(e.target.value) }),
        h('button', { id: rootId(opts, 'pick-profile'), text: '🎛️ Listeden seç', onclick: pick }))),
      hint('Profil, kaydettiğin andaki hoparlörü / kulaklığı, mikrofonu, ses seviyelerini ve programların sesini geri getirir. Profiller ⚙️ Ayarlar → Ses profilleri bölümünde kaydedilir.'),
      h('button', { class: 'ghost', text: '⚙️ Profilleri düzenle', onclick: () => openSettings('profiles') }));
    return;
  }

  if (what === 'mic') {
    body.append(field('Nasıl?', select(MIC_STATE, a.state || 'toggle', (v) => setter(a, 'state')(v))),
      hint('Windows\'un varsayılan mikrofonunu susturur: Discord, oyunlar, her şey için geçerli.'),
      hint('Açık / kapalı (iki durumlu) buton yaparsan (1. durum "Sustur", 2. durum "Susturmayı kaldır") buton mikrofonun gerçek durumunu gösterir.'));
    return;
  }

  if (what === 'output' || what === 'input') {
    const flow = what;
    const devField = (key, idKey, label, pickId) => {
      const pick = () => pickDevice(flow, key === 'device2', (d) => {
        edit(() => { a[key] = d.name; a[idKey] = d.id; }, { after: afterPick(opts) });
        // the two-device button: after the first device, ask for the second right away
        if (key === 'device' && a.device2 === '') requestAnimationFrame(() => { const n = $('#pick-device2'); if (n) n.click(); });
      });
      return field(label, row(
        h('input', {
          value: a[key] || '', placeholder: 'Aygıtın adı (bir kısmı yeter)', style: 'flex:1',
          oninput: (e) => edit(() => { a[key] = e.target.value; delete a[idKey]; }, { coalesce: true, after: renderGrid }),
        }),
        h('button', { id: rootId(opts, pickId), text: '🔈 Listeden seç', onclick: pick })));
    };
    body.append(devField('device', 'id', flow === 'output' ? 'Hangi ses çıkışı?' : 'Hangi mikrofon?', 'pick-device'));
    if (a.device2 !== undefined) {
      body.append(devField('device2', 'id2', 'İkinci aygıt', 'pick-device2'),
        hint('Her basışta öbür aygıta geçer. Açık / kapalı butonu olarak 1. durum 1. aygıtı, 2. durum 2. aygıtı gösterir; buton hangisi kullanılıyorsa onu gösterir.'),
        h('button', { class: 'ghost', text: '✕ İkinci aygıtı kaldır (sadece bu aygıta geçsin)', onclick: () => edit(() => { delete a.device2; delete a.id2; }, { after: opts.rerender }) }));
    } else {
      body.append(h('button', { class: 'ghost', text: '+ İkinci aygıt (her basışta ikisi arasında geçsin)', onclick: () => edit(() => { a.device2 = ''; }, { after: opts.rerender }) }));
    }
    body.append(hint('Oyunlar, müzik ve aramalar (Discord) için birlikte değişir.'));
    return;
  }

  // a program's volume
  const b = opts.button;
  const mode = a.mute ? 'mute' : (a.step || 0) < 0 ? 'down' : 'up';
  const pick = () => pickAudioApp((p) => edit(() => {
    a.app = p.app;
    suggest(b, p.title + (mode === 'mute' ? ' sessiz' : mode === 'down' ? ' −' : ' +'));
  }, { after: afterPick(opts) }));
  body.append(
    field('Hangi program?', row(
      h('input', { class: 'mono', value: a.app || '', placeholder: 'Spotify', style: 'flex:1', oninput: (e) => setter(a, 'app')(e.target.value.trim()) }),
      h('button', { id: rootId(opts, 'pick-audio-app'), text: '🎚️ Listeden seç', onclick: pick })),
    hint('Programın dosya adı (Spotify, Discord, chrome…). Listede o an ses çıkaran programlar görünür.')),
    field('Ne yapılsın?', select(APP_DO, mode, (v) => edit(() => {
      delete a.mute;
      delete a.step;
      if (v === 'mute') a.mute = 'toggle';
      else a.step = v === 'down' ? -10 : 10;
    }, { after: opts.rerender }))));
  if (mode !== 'mute') {
    body.append(field('Her basışta ne kadar? (%)', number(Math.abs(a.step || 10), 1, 100, (v) => setter(a, 'step')(mode === 'down' ? -v : v))));
  }
}

function systemFields(body, a, opts) {
  const what = a.do || 'lock';
  body.append(field('Ne yapılsın?', select(SYSTEM_DO, what, (v) => edit(() => {
    a.do = v;
    if (v === 'plan') a.plan = a.plan || 'high';
    else delete a.plan;
    if (v === 'windows' || v === 'display') a.name = '';
    else delete a.name;
    if (v === 'project') a.to = 'extend';
    else delete a.to;
    // power: hold to confirm, so a stray tap never turns the PC off
    if (opts.button && POWER.includes(v) && !opts.button.longPress) opts.button.confirm = true;
  }, { after: () => { opts.rerender(); if (opts.button) renderInspector(); } }))),
  what === 'plan' ? field('Hangi güç planı?', select(POWER_PLAN, a.plan || 'balanced', (v) => setter(a, 'plan')(v))) : null,
  hint(SYSTEM_HINT[what] || ''));
  if (['windows', 'display', 'project'].includes(what)) systemMore(body, a, opts, what);
  if (POWER.includes(what) && opts.button && !opts.button.confirm) body.append(h('p', { class: 'hint bad', text: '⚠ Yanlışlıkla basılmasın diye aşağıdan "basılı tutulsun"u aç.' }));
}

async function pickProfile(onPick) {
  const { body, close } = openModal('🎛️ Ses profili seç');
  const list = h('div', { class: 'app-list' }, h('div', { class: 'pad hint', text: 'Yükleniyor…' }));
  body.append(list);
  const r = await api('GET', '/api/editor/audio/profiles');
  const names = Object.keys(r.profiles || {});
  list.replaceChildren(...names.map((n) => h('button', { class: 'app', onclick: () => { close(); onPick(n); } }, h('span', { class: 'app-name', text: '🎛️ ' + n }))));
  if (!names.length) list.append(h('div', { class: 'pad hint', text: 'Henüz kayıtlı ses profili yok' }));
  body.append(h('button', { class: 'primary', style: 'margin-top:10px', text: '⚙️ Ayarlar → Ses profilleri', onclick: () => { close(); openSettings('profiles'); } }));
}

async function pickDevice(flow, second, onPick) {
  const what = flow === 'output' ? (second ? '🔈 İkinci ses çıkışını seç' : '🔈 Ses çıkışı seç') : (second ? '🎙️ İkinci mikrofonu seç' : '🎙️ Mikrofon seç');
  const { body, close } = openModal(what);
  const list = h('div', { class: 'app-list' }, h('div', { class: 'pad hint', text: 'Ses aygıtları okunuyor…' }));
  body.append(list);
  const r = await api('GET', '/api/editor/audio/devices?flow=' + flow);
  if (!r.ok) { list.replaceChildren(h('div', { class: 'pad err', text: r.error || 'Okunamadı' })); return; }
  list.replaceChildren(...r.devices.map((d) => h('button', { class: 'app', onclick: () => { close(); onPick(d); } },
    h('span', { class: 'app-name', text: d.name }),
    h('span', { class: 'app-id', text: d.default ? 'şu an kullanılan' : '' }))));
  if (!r.devices.length) list.append(h('div', { class: 'pad hint', text: 'Bağlı aygıt yok' }));
  body.append(hint('Listede olmayan bir aygıt (ör. şu an takılı olmayan kulaklık) için adını elle yazabilirsin.'));
}

async function pickAudioApp(onPick) {
  const { body, close } = openModal('🎚️ Program seç');
  const list = h('div', { class: 'app-list' }, h('div', { class: 'pad hint', text: 'Ses çıkaran programlar okunuyor…' }));
  body.append(list);
  const r = await api('GET', '/api/editor/audio/apps');
  if (!r.ok) { list.replaceChildren(h('div', { class: 'pad err', text: r.error || 'Okunamadı' })); return; }
  list.replaceChildren(...r.apps.map((p) => h('button', { class: 'app', onclick: () => { close(); onPick(p); } },
    h('span', { class: 'app-name', text: p.title }),
    h('span', { class: 'app-id', text: `${p.app} · %${p.volume}${p.muted ? ' · sessiz' : ''}` }))));
  if (!r.apps.length) list.append(h('div', { class: 'pad hint', text: 'Şu an ses çıkaran program yok' }));
  body.append(hint('Program listede yoksa önce onda bir şey çal (ya da adını elle yaz).'));
}

// keys and text go to whichever window is in front, so testing them waits a moment for you to switch windows
function needsFocus(a) {
  if (!a) return false;
  if (a.type === 'keys' || a.type === 'text') return true;
  return (a.type === 'macro' || a.type === 'cycle') && Array.isArray(a.steps) && a.steps.some(needsFocus);
}

function testButton(b) {
  const el = h('button', {
    class: 'test ok', text: '▶ Dene',
    title: 'Bu butonu şimdi bilgisayarda çalıştır',
    onclick: async () => {
      const a = S.tab === 'toggle' && b.toggle && b.toggle.action ? b.toggle.action : b.action;
      if (a && a.type === 'system') {
        const what = (SYSTEM_DO.find(([d]) => d === a.do) || ['', a.do])[1];
        if (!confirm(`Bu bilgisayarda şimdi gerçekten çalışacak: ${what}\n\nDevam edilsin mi?`)) return;
      }
      el.disabled = true;
      if (needsFocus(a)) {
        for (let s = 3; s > 0; s--) {
          el.textContent = `${s} sn içinde hedef pencereye geç…`;
          await new Promise((r) => setTimeout(r, 1000));
        }
      }
      el.textContent = 'Çalışıyor…';
      const r = await api('POST', '/api/editor/test', { action: clean({ pages: [{ buttons: [{ action: a }] }] }).pages[0].buttons[0].action });
      el.disabled = false;
      el.textContent = '▶ Dene';
      if (r.ok) toast(r.note || 'Çalıştı ✓');
      else toast(r.error || 'Çalışmadı', true);
    },
  });
  return el;
}

// ---------- modals ----------

function openModal(title, { wide = false } = {}) {
  const modal = $('#modal');
  const box = $('.modal-box', modal);
  box.className = 'modal-box' + (wide ? ' wide' : '');
  const body = h('div', { class: 'modal-body' });
  const close = () => { modal.hidden = true; S.modalClose = null; };
  box.replaceChildren(h('div', { class: 'modal-head' }, h('h2', { text: title }), h('button', { class: 'ghost icon', text: '✕', title: 'Kapat (Esc)', onclick: close })), body);
  modal.hidden = false;
  modal.onclick = (e) => { if (e.target === modal) close(); };
  S.modalClose = close;
  return { body, close };
}

async function pickApp(onPick) {
  const { body, close } = openModal('📦 Uygulama seç');
  const search = h('input', { class: 'search', placeholder: 'Ara… (örn. Spotify, Discord, Hesap)' });
  const list = h('div', { class: 'app-list' }, h('div', { class: 'pad hint', text: 'Başlat menüsündeki uygulamalar yükleniyor…' }));
  body.append(search, list);
  search.focus();

  if (!S.apps) {
    const r = await api('GET', '/api/editor/apps');
    if (r.status !== 200) { list.replaceChildren(h('div', { class: 'pad err', text: r.error || 'Liste alınamadı' })); return; }
    S.apps = r.apps;
  }
  let shown = [];
  const choose = (app) => { close(); onPick(app); };
  const draw = () => {
    const q = search.value.trim().toLocaleLowerCase('tr');
    shown = S.apps.filter((app) => app.name.toLocaleLowerCase('tr').includes(q)).slice(0, 300);
    list.replaceChildren(...shown.map((app) => h('button', { class: 'app', onclick: () => choose(app) },
      h('span', { class: 'app-name', text: app.name }),
      h('span', { class: 'app-id', text: app.id.split('\\').pop().split('!')[0] }))));
    if (!shown.length) list.append(h('div', { class: 'pad hint', text: 'Bulunamadı' }));
  };
  search.addEventListener('input', draw);
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter' && shown[0]) choose(shown[0]); });
  draw();
}

async function openConnect() {
  await refreshInfo();
  const { body } = openModal('📱 Telefon ya da tablet bağla', { wide: true });
  const info = S.info;
  const urls = info.urls || [];
  if (!urls.length) {
    body.append(h('p', { text: 'Bu bilgisayar şu an bir ağa bağlı görünmüyor (ya da Control Deck sadece bu bilgisayara açık). Wi-Fi ya da kablolu ağa bağlanınca burada telefonun ya da tabletin açacağı adres çıkar.' }));
    return;
  }
  let chosen = 0;
  const qrBox = h('div', { class: 'qr' });
  const urlBox = h('div', { class: 'big-url' });
  const tabsBox = h('div', { class: 'addr-tabs' });
  const draw = () => {
    qrBox.innerHTML = urls[chosen].qr;
    urlBox.textContent = urls[chosen].url;
    tabsBox.replaceChildren(...(urls.length > 1 ? urls.map((u, i) => h('button', { class: 'chip' + (i === chosen ? ' primary' : ''), text: u.name, onclick: () => { chosen = i; draw(); } })) : []));
  };
  draw();
  const devices = h('div', { style: 'margin-top:12px' });
  S.els.connectDevices = devices;
  const net = h('div', { class: 'net', text: 'Ağ ayarları kontrol ediliyor…' });
  body.append(h('div', { class: 'connect' },
    h('div', null, qrBox, h('p', { class: 'hint', style: 'text-align:center', text: 'Telefonun ya da tabletin kamerasıyla okut' })),
    h('div', null,
      tabsBox,
      h('label', { class: 'flabel', text: 'Tarayıcıda bu adresi aç' }), urlBox,
      h('div', { style: 'margin-top:14px' }, h('label', { class: 'flabel', text: 'PIN' }), h('div', { class: 'big-pin', text: info.pin })),
      h('ol', { class: 'steps-list', style: 'margin-top:14px' },
        h('li', { text: 'Telefon ya da tablet bu bilgisayarla aynı Wi-Fi ağında olsun (aynı modem).' }),
        h('li', { text: 'Kamerayla QR kodu okut ya da tarayıcıda adresi yaz, sonra PIN\'i gir.' }),
        h('li', null, h('b', { text: 'iPhone / iPad: ' }), 'Safari\'de Paylaş düğmesi → "Ana Ekrana Ekle". Ana ekrandaki simgeden açınca tam ekran olur.'),
        h('li', null, h('b', { text: 'Android: ' }), 'Chrome\'da ⋮ menüsü → "Ana ekrana ekle". Panel ilk dokunuşta tam ekrana geçer; çıkarsan üstteki ⛶ düğmesiyle geri dönersin.')),
      h('p', { class: 'hint', text: 'İstediğin kadar telefon ve tablet aynı anda bağlanabilir; hepsinde aynı butonlar görünür.' }),
      devices, net)));
  renderDevices();
  checkNetwork(net);
}

async function checkNetwork(box) {
  const r = await api('GET', '/api/editor/network');
  if (!box.isConnected) return;
  if (!r.ok) { box.textContent = 'Ağ ayarları okunamadı: ' + (r.error || ''); return; }
  const pub = (r.profiles || []).filter((p) => p.category === 'Public');
  const parts = [];
  if (pub.length) parts.push(h('div', { class: 'err', text: `⚠ "${pub.map((p) => p.alias).join(', ')}" ağı Genel (Public) olarak ayarlı. Windows bu ağda telefonun ve tabletin bağlanmasını engeller.` }));
  else parts.push(h('div', { class: 'good', text: '✓ Ağ profili Özel (Private)' }));
  parts.push(r.rule
    ? h('div', { class: 'good', text: '✓ Güvenlik duvarında Control Deck izni var' })
    : h('div', { class: 'hint', text: 'Güvenlik duvarı: Windows ilk açılışta "erişime izin ver" diye sorduysa ve izin verdiysen sorun yok. Cihaz bağlanamıyorsa aşağıdaki düğmeye bas.' }));
  if (pub.length || !r.rule) {
    const label = '🛡 Ağ iznini ayarla (Windows izin ister)';
    const fix = h('button', {
      class: pub.length ? 'primary' : '', style: 'margin-top:10px', text: label,
      onclick: async () => {
        fix.disabled = true;
        fix.textContent = 'Windows\'un izin penceresini onayla…';
        const res = await api('POST', '/api/editor/network/fix');
        if (res.ok) { toast('Ağ izni ayarlandı ✓'); checkNetwork(box); return; }
        toast(res.error || 'Ayarlanamadı', true);
        fix.disabled = false;
        fix.textContent = label;
      },
    });
    parts.push(fix, hint(`Sadece evdeki ya da işteki kendi ağındayken bas: genel ağları "Özel" yapar ve Control Deck'in portuna (${S.info.port}) bu ağlarda izin verir.`));
  }
  box.replaceChildren(...parts);
}

const section = (title, ...content) => h('div', { class: 'set-sec' }, h('h3', { text: title }), ...content);

async function openSettings(focusOn) {
  const { body, close } = openModal('⚙️ Ayarlar');
  body.append(hint('Yükleniyor…'));
  if (window.deckApp) S.app = await window.deckApp.info().catch(() => S.app);
  const r = await api('GET', '/api/editor/settings');
  if (r.status !== 200) { body.replaceChildren(h('p', { class: 'err', text: r.error || 'Ayarlar okunamadı' })); return; }

  const saveSettings = async (patch, quiet = false) => {
    const res = await api('POST', '/api/editor/settings', patch);
    if (!res.ok) { toast(res.error || 'Kaydedilemedi', true); return null; }
    S.info = Object.assign({}, S.info, res.info);
    await refreshInfo();
    if (res.notes.includes('restart')) {
      if (window.deckApp && confirm('Port değişti. Control Deck şimdi yeniden başlasın mı?')) { window.deckApp.relaunch(); return res; }
      toast('Yeni port, Control Deck yeniden başlayınca geçerli olur');
    } else if (!quiet) {
      toast(res.notes.includes('pin') ? `PIN değişti: ${res.settings.pin} ✓ (bağlı cihazlar yeni PIN'i girecek)` : 'Kaydedildi ✓');
    }
    return res;
  };

  // app
  let appSec;
  if (S.app) {
    const updateRow = h('div', { class: 'row', style: 'margin-top:8px' });
    const drawUpdate = () => {
      const a = S.app;
      const u = a.update || {};
      const texts = {
        dev: 'geliştirme sürümü: güncellemeler kurulu uygulamada çalışır', idle: '', checking: 'denetleniyor…',
        latest: 'en yeni sürüm ✓', downloading: `${u.version} indiriliyor… %${u.percent || 0}`, ready: `${u.version} indirildi, kurulmaya hazır`,
        error: 'denetlenemedi: ' + (u.message || ''),
      };
      const action = u.state === 'ready'
        ? h('button', { class: 'ok', text: 'Yeniden başlat ve kur', onclick: () => window.deckApp.installUpdate() })
        : h('button', {
          text: 'Güncellemeleri denetle', disabled: !a.packaged || u.state === 'checking' || u.state === 'downloading',
          onclick: async () => { S.app.update = await window.deckApp.checkUpdate(); drawUpdate(); },
        });
      updateRow.replaceChildren(h('span', { class: 'grow' }, h('b', { text: `Sürüm ${a.version}` }), ' ', h('span', { class: 'hint', text: texts[u.state] || '' })), action);
    };
    drawUpdate();
    S.els.updateDraw = drawUpdate;
    appSec = section('Uygulama',
      check('Windows açılınca başlat (arka planda, saatin yanındaki simgede)', S.app.autostart, async (v) => {
        S.app.autostart = await window.deckApp.setAutostart(v);
        toast(S.app.autostart ? 'Windows açılınca başlayacak ✓' : 'Otomatik başlama kapatıldı');
      }),
      updateRow,
      hint('Güncellemeler GitHub\'dan kendiliğinden iner; hazır olunca burada ve sağ üstte "yeniden başlat" çıkar.'));
  } else {
    appSec = section('Uygulama', hint('Bu sayfa tarayıcıda açık. Control Deck masaüstü uygulamasıyla açınca başlangıç ve güncelleme ayarları da burada görünür.'));
  }

  // phone / tablet connection
  const pinInput = h('input', { class: 'mono', value: r.pin, maxLength: 8, inputMode: 'numeric', style: 'width:130px;font-size:18px;letter-spacing:3px' });
  const portInput = h('input', { class: 'mono num', type: 'number', value: r.port, min: 1024, max: 65535, style: 'width:110px' });
  const pinSec = section('Telefon ve tablet bağlantısı',
    field('PIN', row(pinInput,
      h('button', { text: 'Kaydet', onclick: async () => { const res = await saveSettings({ pin: pinInput.value }); if (res) pinInput.value = res.settings.pin; } }),
      h('button', { class: 'ghost', text: '🎲 Rastgele', onclick: async () => { const res = await saveSettings({ randomPin: true }); if (res) pinInput.value = res.settings.pin; } })),
    hint('4–8 rakam. Değiştirince bağlı telefon ve tabletler yeni PIN\'i girmek zorunda kalır.')),
    field('Port', row(portInput, h('button', { text: 'Kaydet', onclick: () => saveSettings({ port: Number(portInput.value) }) })),
      hint(`Şu an ${r.portInUse}. Değişince Control Deck yeniden başlar ve cihazlarda açtığın adres de değişir.`)));

  // OBS
  const obsUrl = h('input', { class: 'mono', value: r.obs.url, style: 'width:100%' });
  const obsPass = h('input', { type: 'password', value: r.obs.password, placeholder: 'şifre yoksa boş bırak', style: 'width:100%' });
  const obsPatch = () => ({ obs: { url: obsUrl.value, password: obsPass.value } });
  const obsSec = section('OBS Studio',
    field('Adres', obsUrl),
    field('Şifre', obsPass),
    row(h('button', { text: 'Kaydet', onclick: () => saveSettings(obsPatch()) }),
      h('button', {
        class: 'ghost', text: '🔌 Bağlantıyı dene',
        onclick: async (e) => {
          const button = e.currentTarget;
          if (!(await saveSettings(obsPatch(), true))) return;
          button.disabled = true;
          const t = await api('POST', '/api/editor/obs-test');
          button.disabled = false;
          toast(t.ok ? `OBS'e bağlanıldı ✓ (OBS ${t.version || ''})` : t.error, !t.ok);
        },
      })),
    hint('OBS\'te Araçlar → WebSocket Sunucu Ayarları → "WebSocket sunucusunu etkinleştir". Şifreyi "Bağlantı bilgilerini göster"den kopyala.'));

  // Discord (joining voice channels, mute): the user's own Discord application
  const dc = r.discord || {};
  const dcId = h('input', { class: 'mono', value: dc.clientId, placeholder: '123456789012345678', inputMode: 'numeric', style: 'width:100%' });
  const secretHint = 'kayıtlı (değiştirmek için yenisini yapıştır)';
  const dcSecret = h('input', { type: 'password', placeholder: dc.hasSecret ? secretHint : 'Client Secret', style: 'width:100%', autocomplete: 'off' });
  const dcStatus = h('div', { style: 'margin-top:8px' });
  const dcConnect = h('button', { class: 'primary' });
  const dcForget = h('button', { class: 'ghost', text: 'Bağlantıyı kaldır' });
  const drawDiscord = (d) => {
    dcConnect.textContent = d.connected ? '🔌 Yeniden bağlan' : '🔌 Bağlan';
    dcForget.hidden = !d.connected;
    dcStatus.replaceChildren(d.connected
      ? h('div', { class: 'good', text: `✓ Bağlı${d.user && d.user.name ? ': ' + d.user.name : ''}` })
      : h('div', { class: 'hint', text: 'Bağlı değil' }));
  };
  dcConnect.onclick = async () => {
    dcConnect.disabled = true;
    dcConnect.textContent = `Discord'da açılan pencerede "Yetkilendir"e bas…`;
    const res = await api('POST', '/api/editor/discord/connect', { clientId: dcId.value.trim(), clientSecret: dcSecret.value.trim() });
    dcConnect.disabled = false;
    drawDiscord(res.discord || dc);
    if (res.discord) dcNote.draw(res.discord);
    if (res.ok) {
      dcSecret.value = '';
      dcSecret.placeholder = secretHint;
      toast('Discord bağlandı ✓');
    } else toast(res.error || 'Bağlanılamadı', true);
  };
  dcForget.onclick = async () => {
    const res = await api('POST', '/api/editor/discord/disconnect');
    drawDiscord(res.discord || {});
    toast('Discord bağlantısı kaldırıldı');
  };
  drawDiscord(dc);
  const dcNote = discordNotify(dc, saveSettings, () => dcConnect.click());
  const dcSec = section('Discord',
    hint('Ses kanalına girme, mikrofonu susturma ve sağırlaştırma butonları için bir kez kurulur. Discord bu komutlara sadece senin oluşturduğun bir uygulama üzerinden izin veriyor:'),
    h('ol', { class: 'steps-list' },
      h('li', null, h('a', { href: 'https://discord.com/developers/applications', target: '_blank', text: 'discord.com/developers/applications' }),
        ' → "New Application". Adı "Control Deck" olabilir; Team seçme, kişisel olsun.'),
      h('li', { text: `Soldan "OAuth2": Client ID'yi kopyala; "Reset Secret" ile Client Secret'ı al.` }),
      h('li', { text: 'Aynı sayfada Redirects → "Add Redirect" → http://localhost yaz, "Save Changes".' }),
      h('li', { text: `İkisini aşağıya yapıştır, Bağlan'a bas ve Discord'da açılan pencerede "Yetkilendir"e bas.` })),
    // lang=en: an uppercase "Client" in Turkish would turn into "CLİENT"
    field(null, h('label', { class: 'flabel', lang: 'en', text: 'Client ID' }), dcId),
    field(null, h('label', { class: 'flabel', lang: 'en', text: 'Client Secret' }), dcSecret),
    row(dcConnect, dcForget),
    dcStatus,
    dcNote.box,
    hint('Secret ve Discord izni sadece bu bilgisayarda (ayarlar.json) durur; telefona gönderilmez. Butonların çalışması için Discord uygulaması açık olmalı.'));

  // webhook: scripts send values, notifications and page changes to the panel
  const hookBox = h('div');
  let shell = 'cmd';
  const drawHooks = (k) => {
    const base = `http://127.0.0.1:${r.portInUse}`;
    // only plain letters: neither cmd nor PowerShell passes "ü" on unharmed everywhere
    const json = (data) => JSON.stringify(data).replace(/[^\x20-\x7e]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
    const example = (what, data) => (shell === 'cmd'
      ? `curl.exe -s -X POST ${base}/api/${what} -H "X-Deck-Key: ${k.key}" -H "Content-Type: application/json" -d "${json(data).replace(/"/g, '\\"')}"`
      : `Invoke-RestMethod ${base}/api/${what} -Method Post -ContentType application/json -Headers @{'X-Deck-Key'='${k.key}'} -Body '${json(data).replace(/'/g, "''")}'`);
    const code = (title, text) => field(title, h('div', { class: 'row' }, h('input', { class: 'mono', readOnly: true, value: text, style: 'flex:1', onclick: (e) => e.target.select() }),
      h('button', { text: 'Kopyala', onclick: async () => { await navigator.clipboard.writeText(text); toast('Kopyalandı ✓'); } })));
    hookBox.replaceChildren(check('Scriptler ve başka programlar panele veri gönderebilsin', k.on, async (v) => { const res = await saveSettings({ hooks: { on: v } }, true); if (res) drawHooks(res.settings.hooks); }),
      ...(k.on ? [
        code('Anahtar (başkasına verme)', k.key),
        h('button', { class: 'ghost', text: '🎲 Yeni anahtar', onclick: async () => {
          if (!confirm('Anahtar değişsin mi? Eski anahtarı kullanan scriptler çalışmaz olur.')) return;
          const res = await saveSettings({ hooks: { newKey: true } }, true);
          if (res) drawHooks(res.settings.hooks);
        } }),
        field('Örnek komutlar', seg([['cmd', 'Komut istemi (.bat)'], ['ps', 'PowerShell']], shell, (v) => { shell = v; drawHooks(k); })),
        code('Bildirim gönder', example('notify', { title: 'Yedekleme', text: 'Bitti' })),
        code('"Dışarıdan gelen değer" kutucuğuna değer gönder', example('push', { key: 'sicaklik', value: '21.5' })),
        code('Panelde sayfa aç', example('goto', { page: S.data.pages[0].name })),
        hint('Aynı ağdaki başka bir cihazdan göndermek için 127.0.0.1 yerine bu bilgisayarın adresini yaz. "sound": "alarm" eklersen dokunulana kadar çalar.'),
      ] : [hint('Örneğin yedekleme scriptin bitince panelde bildirim çıkarabilir ya da bir kutucukta kendi sayını gösterebilirsin. Kapalıyken bütün istekler geri çevrilir.')]));
  };
  drawHooks(r.hooks || { on: false, key: '' });
  const hookSec = section('Webhook (scriptler için)', hookBox);

  // sound profiles: how the sound is now, under a name; a button brings it back
  const profList = h('div', { class: 'prof-list' }, h('p', { class: 'hint', text: 'Yükleniyor…' }));
  const profName = h('input', { placeholder: 'Profil adı (örn. Oyun)', maxLength: 40, style: 'flex:1' });
  const profileCall = async (req, okText) => {
    const res = await api('POST', '/api/editor/audio/profiles', req);
    drawProfiles(res.profiles || {});
    if (res.ok) toast(okText);
    else toast(res.error || 'Olmadı', true);
    return res.ok;
  };
  const drawProfiles = (profiles) => {
    const names = Object.keys(profiles);
    profList.replaceChildren(...(names.length ? names.map((name) => {
      const pr = profiles[name];
      const bits = [];
      if (pr.output) bits.push(`🔈 ${pr.output.name} %${pr.output.volume}${pr.output.muted ? ' (sessiz)' : ''}`);
      if (pr.input) bits.push(`🎙️ ${pr.input.name}${pr.input.muted ? ' (kapalı)' : ''}`);
      const apps = Object.keys(pr.apps || {}).length;
      if (apps) bits.push(`${apps} programın sesi`);
      return h('div', { class: 'prof' },
        h('div', { class: 'grow' }, h('b', { text: '🎛️ ' + name }), h('div', { class: 'hint', text: bits.join(' · ') || 'boş' })),
        h('button', { text: '▶ Uygula', title: 'Bu profili şimdi bu bilgisayarda uygula', onclick: () => profileCall({ apply: name }, `"${name}" uygulandı ✓`) }),
        h('button', {
          class: 'ghost', text: '⟳ Güncelle', title: 'Şu anki ses ayarlarını bu profile kaydet',
          onclick: () => { if (confirm(`"${name}" profili şu anki ses ayarlarıyla değişsin mi?`)) profileCall({ save: name }, `"${name}" güncellendi ✓`); },
        }),
        h('button', { class: 'ghost', text: '✕', title: 'Sil', onclick: () => { if (confirm(`"${name}" profili silinsin mi?`)) profileCall({ remove: name }, 'Profil silindi'); } }));
    }) : [h('p', { class: 'hint', text: 'Henüz profil yok.' })]));
  };
  api('GET', '/api/editor/audio/profiles').then((res) => drawProfiles(res.profiles || {}));
  const saveProfile = async () => {
    const name = profName.value.trim();
    if (await profileCall({ save: name }, `"${name}" kaydedildi ✓ Şimdi bir butona "Ses profili" eylemi olarak ekleyebilirsin.`)) profName.value = '';
  };
  profName.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveProfile(); });
  const profSec = section('Ses profilleri',
    hint('Sesi istediğin gibi ayarla (hoparlör ya da kulaklık, mikrofon, ses seviyeleri, programların sesi), sonra bir ad verip kaydet. "Ses profili" butonu hepsini tek dokunuşla geri getirir.'),
    profList,
    row(profName, h('button', { class: 'primary', text: '💾 Şimdiki hâli kaydet', onclick: saveProfile })),
    hint('Profiller sadece bu bilgisayarda (ayarlar.json) durur.'));

  // backups and files
  const backupList = h('ul', { class: 'backup-list' }, h('li', { class: 'hint', text: 'Yükleniyor…' }));
  api('GET', '/api/editor/backups').then((res) => {
    const list = res.backups || [];
    backupList.replaceChildren(...(list.length ? list.map((b) => h('li', null,
      h('span', { text: new Date(b.date + 'T12:00:00').toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' }) }),
      h('button', {
        class: 'ghost', text: 'Geri yükle',
        onclick: async () => {
          const d = await api('GET', '/api/editor/backup?name=' + encodeURIComponent(b.name));
          if (!d.data) { toast(d.error || 'Yedek okunamadı', true); return; }
          if (!confirm(`Butonlar ${b.date} tarihli yedekteki hâline dönsün mü? (Ctrl+Z ile geri alabilirsin)`)) return;
          edit(() => { S.data = normalize(d.data); S.page = 0; S.sel = null; });
          close();
          toast('Yedek geri yüklendi ✓');
        },
      }))) : [h('li', { class: 'hint', text: 'Henüz yedek yok (ilk değişiklikte oluşur).' })]));
  });
  const importInput = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: (e) => importFile(e, close) });
  const filesSec = section('Yedekler ve dosyalar',
    hint('Butonlar her gün ilk değişiklikten önce kendiliğinden yedeklenir (son 14 gün).'),
    backupList,
    row(h('button', { text: '⬇ Dışa aktar', title: 'Butonları bir dosyaya kaydet', onclick: exportFile }),
      h('label', { class: 'upload', title: 'Dışa aktarılmış bir dosyayı yükle' }, '⬆ İçe aktar', importInput),
      h('button', { class: 'ghost', text: '📂 Veri klasörü', title: S.info.dataDir || '', onclick: openDataFolder })));

  const more = moreSettings(r, saveSettings);
  const all = [appSec, pinSec, more.devices, profSec, more.duck, more.desk, obsSec, dcSec, more.spotify, more.steam, more.ha, hookSec, filesSec];
  // it is a long list: a tap on a name goes there
  body.replaceChildren(h('div', { class: 'chips set-nav' }, all.map((sec) => h('button', { class: 'chip', text: $('h3', sec).textContent.replace(/ \(.*\)$/, ''), onclick: () => sec.scrollIntoView({ block: 'start', behavior: 'smooth' }) }))), ...all);
  const sec = typeof focusOn === 'string' && (focusOn === 'hooks' ? hookSec : more[focusOn]);
  if (sec) sec.scrollIntoView({ block: 'start' });
  if (focusOn === 'profiles') {
    profSec.scrollIntoView({ block: 'start' });
    profName.focus();
  }
  if (focusOn === 'discord') {
    dcSec.scrollIntoView({ block: 'start' });
    (dc.clientId ? dcConnect : dcId).focus();
  }
}

function exportFile() {
  const blob = new Blob([JSON.stringify(clean(S.data), null, 2) + '\n'], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `control-deck-butonlar-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

async function importFile(e, closeModal) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let data;
  try { data = JSON.parse(await file.text()); } catch (err) { toast('Dosya okunamadı: ' + err.message, true); return; }
  if (data && data.deck) { if (closeModal) closeModal(); openPackage({ text: JSON.stringify(data) }); return; } // a design or an add-on: see gallery.js
  if (!data || !Array.isArray(data.pages)) { toast('Bu bir Control Deck buton dosyası değil', true); return; }
  if (!confirm('Bütün butonlar bu dosyadakilerle değişsin mi? (Ctrl+Z ile geri alabilirsin)')) return;
  edit(() => { S.data = normalize(data); S.page = 0; S.sel = null; });
  if (closeModal) closeModal();
  toast('İçe aktarıldı ✓');
}

async function openDataFolder() {
  if (window.deckApp) { window.deckApp.openDataFolder(); return; }
  const r = await api('POST', '/api/editor/open-folder');
  if (!r.ok) toast(r.error || 'Açılamadı', true);
}

// ---------- global wiring ----------

$('#undo').addEventListener('click', undo);
$('#redo').addEventListener('click', redo);
$('#save-state').addEventListener('click', () => { if (S.saveError) save(true); });
$('#add-page').addEventListener('click', addPage);
$('#add-folder').addEventListener('click', () => createFolder(firstEmpty(curPage()), true));
$('#btn-connect').addEventListener('click', openConnect);
$('#devices').addEventListener('click', openConnect);
$('#btn-settings').addEventListener('click', openSettings);
$('#btn-rules').addEventListener('click', openRules);
$('#act-toggle').addEventListener('click', () => { S.actOpen = !S.actOpen; renderActivity(); });
$('#pv-back').addEventListener('click', () => {
  const home = S.data.pages.findIndex((p) => !p.hidden);
  if (home >= 0) selectPage(home);
});

$('#cols').addEventListener('input', (e) => {
  const n = clamp(e.target.value, 1, 10, null);
  if (n !== null && e.target.value !== '') edit(() => { S.data.grid.columns = n; }, { coalesce: true, after: () => { renderGrid(); renderPresetMarks(); } });
});
$('#rows').addEventListener('input', (e) => {
  const n = clamp(e.target.value, 1, 8, null);
  if (n !== null && e.target.value !== '') edit(() => { S.data.grid.rows = n; }, { coalesce: true, after: () => { renderGrid(); renderPresetMarks(); } });
});
function renderPresetMarks() {
  const g = S.data.grid;
  [...$('#presets').children].forEach((el, i) => el.classList.toggle('on', PRESETS[i][1] === g.columns && PRESETS[i][2] === g.rows));
}
$('#radius').addEventListener('input', (e) => edit(() => { S.data.style.radius = Number(e.target.value); }, {
  coalesce: true, after: () => { $('#radius-val').textContent = e.target.value + ' px'; renderGrid(); },
}));
$('#gap').addEventListener('input', (e) => edit(() => { S.data.style.gap = Number(e.target.value); }, {
  coalesce: true, after: () => { $('#gap-val').textContent = e.target.value + ' px'; renderGrid(); },
}));
$('#show-bar').addEventListener('change', (e) => edit(() => { S.data.style.bar = e.target.checked; }, { after: renderGrid }));
$('#show-tabs').addEventListener('change', (e) => edit(() => { S.data.style.tabs = e.target.checked; }, { after: renderGrid }));
$('#sound').addEventListener('change', (e) => edit(() => { S.data.sound = e.target.checked; }, { after: null }));
$('#page-stay').addEventListener('change', (e) => edit(() => {
  if (e.target.checked) curPage().stay = true;
  else delete curPage().stay;
}, { after: null }));
$('#page-on').addEventListener('change', (e) => edit(() => {
  if (e.target.value) curPage().on = e.target.value;
  else delete curPage().on;
}, { after: renderSide }));
$('#page-rotate').addEventListener('change', (e) => edit(() => {
  if (e.target.checked) curPage().rotate = true;
  else delete curPage().rotate;
}, { after: renderPanelOpts }));
$('#page-hidden').addEventListener('change', (e) => edit(() => {
  if (e.target.checked) curPage().hidden = true;
  else delete curPage().hidden;
}, { after: () => { renderPages(); renderGrid(); } }));

let nameBeforeEdit = null;
$('#page-name').addEventListener('focus', () => { nameBeforeEdit = curPage().name; });
$('#page-name').addEventListener('input', (e) => {
  const name = e.target.value;
  if (!name.trim()) return;
  edit(() => { curPage().name = name; }, { coalesce: true, after: () => { renderPages(); renderGrid(); } });
});
$('#page-name').addEventListener('change', (e) => {
  const page = curPage();
  const name = e.target.value.trim();
  if (!name) { e.target.value = page.name; return; }
  edit(() => {
    page.name = name;
    renamePageReferences(nameBeforeEdit, name);
  }, { coalesce: true });
  nameBeforeEdit = name;
});

window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && key === 's') { e.preventDefault(); save(); return; }
  if (!$('#modal').hidden) { if (e.key === 'Escape' && S.modalClose) S.modalClose(); return; }
  if (inField()) return;
  if (e.ctrlKey && key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); } else if (e.ctrlKey && key === 'y') { e.preventDefault(); redo(); } else if (e.ctrlKey && key === 'd') { e.preventDefault(); duplicateSel(); } else if (e.key === 'Delete' && selButton()) { e.preventDefault(); removeSel(); } else if (e.key === 'Escape' && (S.sel !== null || S.area)) deselect();
});

// Ctrl+C / Ctrl+V copy a whole button; a copied picture pasted onto a selected button becomes its icon
document.addEventListener('copy', (e) => {
  if (inField() || !selButton()) return;
  S.clip = copy(selButton());
  e.preventDefault();
  toast('Buton kopyalandı: istediğin sayfada Ctrl+V');
});
document.addEventListener('paste', async (e) => {
  const file = imageFile(e.clipboardData);
  const b = selButton();
  if (file && b) {
    e.preventDefault();
    const target = S.tab === 'toggle' && b.toggle ? b.toggle : b;
    const name = await uploadImage(file);
    if (name) edit(() => { target.icon = name; }, { after: () => { renderGrid(); renderInspector(); } });
    return;
  }
  if (inField() || !$('#modal').hidden) return;
  if (S.clip) { e.preventDefault(); pasteButton(); }
});

window.addEventListener('beforeunload', (e) => {
  if (!window.deckApp && (S.dirty || S.saving)) { e.preventDefault(); e.returnValue = ''; }
});

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (S.data) renderGrid(); }, 80);
});
setInterval(() => { if (S.data) renderClock(); }, 20000);

if (window.deckApp) {
  document.body.classList.add('in-app');
  window.deckApp.info().then((a) => { S.app = a; renderUpdate(); }, () => {});
  window.deckApp.onUpdate((u) => {
    if (!S.app) return;
    S.app.update = u;
    renderUpdate();
    if (S.els.updateDraw && !$('#modal').hidden) S.els.updateDraw();
  });
}

load().then(listen);
