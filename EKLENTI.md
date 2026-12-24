# Eklenti yazmak

Eklenti, paneldeki bir kutucuğun içinde çalışan küçük bir HTML sayfasıdır. Uygulamada **🧩 Galeri → Yüklü eklentilerim → Yeni eklenti yaz**
ile başla: hazır bir sayaç örneği gelir, değiştirip **Kaydet ve sayfaya ekle** de.

```html
<style>
  body { display: flex; align-items: center; justify-content: center; font-size: 30vmin; }
</style>
<div id="n"></div>
<script>
  let n = deck.saved || 0;
  const ciz = () => { document.getElementById('n').textContent = n; };
  document.addEventListener('click', () => { n++; ciz(); deck.save(n); });
  deck.on('saved', (v) => { n = v || 0; ciz(); });
  ciz();
</script>
```

## Elindekiler

| | |
|---|---|
| `deck.settings` | Kutucuğun ayarları, ör. `deck.settings.takim` |
| `deck.saved` | En son kaydettiğin değer (yoksa `null`) |
| `deck.save(deger)` | Değeri bilgisayarda saklar (en fazla 8 KB). Bütün cihazlarda aynıdır |
| `deck.on('saved', f)` | Değer başka bir cihazda değişince çağrılır |
| `deck.data.media` | `{ title, artist, playing }` ya da `null`. İzin: **Çalan şarkı** |
| `deck.data.stats` | İşlemci, bellek, ekran kartı, internet hızı. İzin: **Sistem bilgisi** |
| `deck.data.push` | Scriptlerin gönderdiği değerler: `{ anahtar: { value, unit, at } }`. İzin: **Gönderilen değerler** |
| `deck.on('data', f)` | `deck.data` değişince çağrılır |
| `deck.get(adres)` | Yazdığın sitelerden birine sorar, yazıyı bir Promise olarak verir |
| `deck.light` | Kutucuğun rengi açık mı? Yazı rengi zaten ona göre gelir |

## Sınırlar

Eklenti kilitli bir çerçevede çalışır:

- Paneli, butonları, PIN'i, dosyaları göremez; bilgisayarda bir şey çalıştıramaz, tuşa basamaz.
- İnternetten bir şey yükleyemez: resimleri ve yazı tiplerini `data:` olarak içine koy, kütüphaneyi kopyala.
- `deck.get` sadece eklentinin **İnternetten veri alacağı siteler** listesindeki `https` adreslerine gider; dakikada en fazla 30 istek, 512 KB yanıt.
  İstek bilgisayardan çıkar, tabletten değil.
- `localStorage` ve çerez yoktur; onun yerine `deck.save` kullan.
- Dosya en fazla 300 KB olabilir.
- Sonsuz döngüye giren bir eklenti paneli dondurabilir. Öyle olursa kutucuğu bilgisayardaki editörden sil, paneli yeniden aç.

## İyi görünmesi için

- Boyutları `vmin` ile ver; kutucuk her boyda olabilir.
- `innerWidth` / `innerHeight` açılışta 0 olabilir. Koddan boyut hesaplıyorsan `resize` olayında yeniden hesapla.
- Arka plan saydamdır, kutucuğun rengi arkadan görünür.
- Eski iPad'ler (iOS 12) için `?.` ve `??` kullanma, flex kutularda `gap` yerine `margin` ver. `const`, `=>` ve `` `metin` `` çalışır.

## Dosya biçimi

Eklenti tek bir `.json` dosyasıdır; **💾** ile kaydedilir, **📥 Dosyadan ekle** ile kurulur.

```json
{
  "deck": "eklenti",
  "id": "skor-tablosu",
  "name": "Skor tablosu",
  "icon": "🏆",
  "author": "Takma adın",
  "version": "1.0",
  "desc": "İki takım; dokununca sayı artar.",
  "size": { "w": 2, "h": 1 },
  "reads": [],
  "hosts": [],
  "settings": [{ "key": "ev", "type": "text", "label": "1. takım", "default": "Ev" }],
  "html": "<style>…"
}
```

`reads`: `media`, `stats`, `push`. Ayar türleri: `text`, `number`, `check`, `color`, `select` (`options` listesiyle).
Paylaşmak için: [galeri/README.md](galeri/README.md).
