# Control Deck galerisi

Uygulamadaki **🧩 Galeri** penceresi buradaki dosyaları gösterir.

| Klasör | İçinde ne var |
|---|---|
| `tasarimlar/` | Hazır sayfalar: butonlar, görünüm, resimler ve gereken eklentiler tek dosyada |
| `eklentiler/` | Tek kutucukluk küçük HTML eklentileri |
| `liste.json` | Uygulamanın okuduğu liste; elle yazılmaz, `node scripts/galeri.js` üretir |

## Kendi yaptığını göndermek

1. Control Deck'te **🧩 Galeri → 📤 Tasarımımı paylaş**. Eklenti için: **Yüklü eklentilerim → 💾**.
2. [Formu aç](https://github.com/Cio-Bey-22/Control-Deck/issues/new?template=galeri.yml) ve dosyayı içine sürükle.
3. İncelenip buraya eklendiğinde herkesin galerisinde görünür.

Git biliyorsan dosyayı doğru klasöre koyup `node scripts/galeri.js` çalıştırarak pull request de açabilirsin.

## Neye bakılıyor?

- Dosya `scripts/galeri.js` kontrolünden geçmeli: tanınmayan alan, kişisel yol, e-posta adresi olmamalı; en fazla 3 MB.
- `scripts/galeri.js` tasarımın bilgisayarda ne çalıştıracağını tek tek yazar. Komut çalıştıran bir buton varsa ne yaptığı açık olmalı.
- Eklentinin kodu okunur; internete soruyorsa neden sorduğu belli olmalı.
- Resimler ve sesler başkasına ait olmamalı.

Burada olması dosyanın kusursuz olduğu anlamına gelmez. Uygulama her dosyayı kurarken yeniden kontrol eder ve bilgisayarda bir şey yapan
parçaları sana tek tek sorar.
