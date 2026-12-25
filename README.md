# Control Deck

Bir iPad'i, Android tableti ya da iPhone / Android telefonu bilgisayarın için Stream Deck benzeri bir buton paneline çevirir.
Bilgisayarda **Control Deck uygulaması** çalışır. Butonları orada tasarlarsın: renk, resim, kaç satır ve sütun, klasörler, iki durumlu butonlar,
birkaç kareyi kaplayan büyük butonlar ve işlemci / ekran kartı / internet hızı gibi canlı **sistem bilgisi kutucukları**.
Telefona ya da tablete bir şey kurmak gerekmez: panel tarayıcıda (Safari, Chrome) açılan bir sayfadır.
İstediğin kadar cihaz aynı anda bağlanabilir; hepsinde aynı butonlar görünür.

```
Telefon / tablet (tam ekran)  ──Wi-Fi──▶  Bilgisayar: Control Deck uygulaması
"2. sayfa, 4. buton"                      butonlar.json'a bakar → tuş gönderir / uygulama açar
```

Telefon ya da tablet sadece "şu butona basıldı" der. Hangi butonun ne yaptığı (komutlar, dosya yolları) bilgisayarda kalır.

## 1. Kurulum

1. [Releases](https://github.com/Cio-Bey-22/Control-Deck/releases) sayfasından `Control-Deck-Kurulum-x.y.z.exe` dosyasını indir ve çalıştır.
2. Windows "Bilgisayarınız korundu" (SmartScreen) derse: **Ek bilgi → Yine de çalıştır**. Uygulama imzalı olmadığı için bu uyarı çıkar.
3. Kurulum birkaç saniye sürer, sonra uygulama açılır. Masaüstüne ve Başlat menüsüne kısayol eklenir.
4. Windows Güvenlik Duvarı sorarsa **Özel ağlar** işaretliyken **İzin ver**.

Uygulama **Windows açılınca kendiliğinden başlar** ve sağ alttaki simgelerde (tepside) durur. Pencereyi kapatmak uygulamayı kapatmaz.
Tamamen kapatmak için tepsideki simgeye sağ tıkla → **Çıkış**. Otomatik başlatmayı **Ayarlar → Uygulama** bölümünden kapatabilirsin.

### Güncellemeler

Uygulama açılışta ve 6 saatte bir GitHub'da yeni sürüm var mı diye bakar, varsa arka planda indirir.
İndirme bitince üst çubukta **"⬆ x.y.z hazır: yeniden başlat"** düğmesi çıkar (bir de bildirim gelir). Tıklayınca uygulama birkaç saniyeliğine kapanıp yeni sürümle açılır.
Hemen bakmak için: **Ayarlar → Uygulama → Güncellemeleri denetle** ya da tepsi menüsü.

Butonların, PIN'in ve resimlerin güncellemede **silinmez**; uygulama klasöründe değil, veri klasöründe dururlar (aşağıda).

Telefon ve tabletlerdeki panel de kendini günceller: bilgisayardaki uygulama yeni sürüme geçince panel bir sonraki bağlantıda sayfayı kendiliğinden yeniler.
Bunun için ana ekrandaki uygulamayı kapatıp açmak gerekmez (1.3.0 ve sonrası; 1.2.0'dan yükseltirken panel bir kez elle yenilenmeli).

## 2. Telefon ya da tablet bağlama

Uygulamada **📱 Cihaz bağla**'ya tıkla. Adres, PIN ve bir QR kodu görünür.

1. Telefon ya da tablet bilgisayarla **aynı ağda** olsun (aynı modem).
2. Kamerayla QR kodu okut ya da tarayıcıda adresi yaz (`http://192.168.x.x:7700`).
3. PIN'i gir. Her cihazda bir kez girmen yeterli.
4. Tam ekran için ana ekrana ekle:
   - **iPhone / iPad (Safari):** **Paylaş → Ana Ekrana Ekle**. Ana ekrandaki **Deck** simgesinden açınca adres çubuğu olmadan, uygulama gibi açılır.
     (Ana ekrandaki uygulama Safari'den ayrı sayılır; PIN'i orada bir kez daha istemesi normal.)
   - **Android (Chrome):** **⋮ → Ana ekrana ekle**. Panel ilk dokunuşta tam ekrana geçer; geri hareketiyle çıkarsan üst çubuktaki **⛶** düğmesiyle dönersin.

Aynı pencere ağ ayarlarını da denetler. Ağ profili **Genel** ise cihazlar bağlanamaz; **🛡 Ağ iznini ayarla** düğmesi profili Özel yapar ve güvenlik duvarına izin ekler (Windows yönetici onayı ister).

| | iPhone / iPad | Android |
|---|---|---|
| Ekran hep açık kalsın | Ayarlar → Ekran ve Parlaklık → Otomatik Kilit → **Asla** | Ayarlar → Ekran → **Ekran zaman aşımı** en uzun (ya da Geliştirici seçenekleri → **Uyanık kal**, şarjdayken) |
| Panelden çıkılmasın | Ayarlar → Erişilebilirlik → **Rehberli Erişim**; panel açıkken yan / ana tuşa üç kez bas | Ayarlar → Güvenlik → **Uygulama sabitleme** |

Cihazı şarjda tutmak iyi olur. Telefonda üst çubuk, alt sekmeler ve butonlar arası boşluk kendiliğinden incelir.

Panelde: sayfalar arasında **sola/sağa kaydır** ya da alttaki sekmelere dokun. Sol üstteki nokta yeşilse bağlantı var.

Düzenleyicide soldaki **Tablet ve telefon** bölümü, panele dokunulmadığında ne olacağını seçer (bütün cihazlar için geçerli):

- **🌙 Gece ekranı:** seçtiğin saatlerde (örneğin 23:00–07:00) 15 saniye dokunulmazsa butonlar kaybolur, siyah ekranda büyük bir saat kalır.
  Saatin rengi (sıcak, beyaz, kırmızı) ve parlaklığı seçilir. Saat dakikada bir birkaç piksel kayar, ekranda iz bırakmaz.
- **Dokunulmazsa ilk sayfaya dön:** 30 saniye ile 10 dakika arası. Bir sayfada kalınsın istiyorsan o sayfada **📌 Bu sayfada kal**'ı işaretle.
- **Sayfalar kendiliğinden sırayla dönsün:** kimse dokunmazken **🔄 Sırayla gösterilsin** işaretli sayfalar 15 saniye ile 5 dakika arası bir sürede birbirini izler.
- **Dokunulmazsa ekranı karart:** ekran tamamen siyaha döner. Web sayfası cihazın gerçek parlaklığını değiştiremez; ekranın hiç kapanmaması için cihazın kendi ayarı gerekir (aşağıdaki tablo).
- **☀️ Ekran hep açık kalsın (deneysel):** sessiz, siyah küçük bir video çalarak tableti uyanık tutar; panele bir kez dokununca başlar. İşe yaramazsa cihazın kendi ayarını kullan (yukarıdaki tablo).
- **Bilgisayar kapalıyken saat göster:** bilgisayar kapalıysa ya da uykudaysa panel saati gösterir ve bağlantıyı bekler; bilgisayar açılınca butonlar kendiliğinden geri gelir.

Gece, karartma ya da saat ekranındayken ilk dokunuş sadece paneli uyandırır, altındaki butona basmaz.

## 3. Butonları tasarlama

Ortada tabletin ekranı nasıl görünecekse öyle görünür. Yaptığın her değişiklik **kendiliğinden kaydedilir** ve bağlı bütün cihazlarda anında görünür.

- **Eylem ekle:** sağdaki listeden bir eylemi (Uygulama aç, Kısayol tuşu, Ses aç, OBS sahnesi…) bir kareye sürükle ya da listede üstüne tıkla (ilk boş kareye konur). Ayarları açılmaz, buton isimsiz ve temiz gelir.
- **Düzenle:** ayarlar sadece butona tıklayınca açılır; sağda üç sekme vardır:
  - **⚡ Eylem:** ne yapacağı. **📦 Uygulama seç** Başlat menüsündeki bütün uygulamaları listeler (Store uygulamaları dahil); simgesi de otomatik gelir. **⏺ Kaydet** ile tuş kombinasyonunu klavyede yaparak gir.
  - **🎨 Görünüş:** yazı, yazının yeri (altta/üstte) ve boyutu, yazı rengi, emoji ya da resim, simge boyutu, arka plan rengi. **Resim butonun tamamını kaplasın** seçeneği resmi tam ekran yapar, yazı üstünde durur.
  - **⇄ İki durum:** butona her basışta görünüşü değişir (örneğin yeşil "Mikrofon açık" ↔ kırmızı "Mikrofon kapalı"). İstersen 2. durumda başka bir eylem çalışır.
    Mikrofon, Discord sustur / sağırlaştır ve ses çıkışı butonları **gerçek durumu** gösterir: mikrofonu klavyeden ya da Discord'un içinden sustursan da buton değişir.
- **İsim:** ayarların en üstündeki kutu. Boş bırakırsan butonda ve kutucukta hiç yazı görünmez; yazarsan altta, ortada kalın harflerle durur.
- **Resim:** bir resim dosyasını bir butonun üstüne sürükle, kopyaladığın resmi Ctrl+V ile yapıştır ya da **Resim yükle**. png, jpg, gif, svg, webp olur; büyük resimler küçültülür.
- **Sürükle-bırak:** butonların yerini değiştir, ya da soldaki bir sayfanın üstüne bırakıp o sayfaya taşı.
- **Birkaç kare birden:** boş karelerin üstünde fareyi basılı tutup sürükle; 2, 4 ya da daha fazla kare birlikte seçilir.
  Sağda **Buraya sistem bilgisi koy** (aşağıda) ya da **Büyük buton yap** çıkar; listeden bir eyleme tıklarsan o da bu alanı kaplayan bir buton olur.
  Var olan bir butonu büyütmek için: butona tıkla → **Boyut (kaç kare)** → genişlik ve yükseklik. Yanındaki kareler doluysa önce onları taşı. Sayfada tek başınaysa **⛶ Bütün sayfayı kapla** onu tek tuşla büyütür.
- **Sistem bilgisi kutucukları:** **İşlemci** (kullanım %), **Bellek** (RAM), **Ekran kartı** (NVIDIA: kullanım, sıcaklık, VRAM), **Disk** (doluluk, boş yer),
  **İnternet** (indirme / yükleme hızı) ve **Saat**. 2 saniyede bir yenilenir; 2 kare ya da daha büyük kutucuklarda son 2 dakikanın grafiği çizilir.
  Kutucuğa basınca bir şey olmaz; istersen **⚡ Basınca** sekmesinden bir eylem verebilirsin (örneğin işlemci kutucuğu Görev Yöneticisi'ni açsın).
- **Discord, Soundpad, Steam:** sağdaki listede kendi bölümleri var:
  - **Discord:** seçtiğin ses kanalına tek dokunuşla gir, kanaldan çık, mikrofonu sustur, sağırlaştır. Bir kez kurulum ister (aşağıda, Ayarlar → Discord).
  - **Soundpad:** listeden bir ses seç (▶ ile önce dinle), kim duysun: herkes, sadece sen ya da sadece karşı taraf. Durdur, duraklat ve rastgele ses de var. Soundpad açık olmalı.
  - **Steam:** bu bilgisayarda "Beni hatırla" ile girilmiş hesaplar arasında geçiş. Basınca Steam kapanır ve seçtiğin hesapla açılır; şifre okunmaz ve saklanmaz.
    Kütüphane, arkadaşlar, mağaza ve Big Picture butonları da var.
- **Ses aygıtları ve program sesi:**
  - **Kulaklık ↔ hoparlör:** her basışta iki ses çıkışı arasında geçer; müzik, oyun ve Discord birlikte geçer. **Ses çıkışına geç** tek bir aygıta geçer.
  - **Mikrofonu sustur / aç:** Windows'un mikrofonunu susturur, bütün programlarda geçerli.
  - **Program sesini aç / kıs / sessize al:** sadece bir programın sesini değiştirir (Spotify, Discord, oyun…). Listede o an ses çıkaran programlar görünür.
- **Canlı kutucuklar:**
  - **Şu an çalan** (Medya ve ses bölümünde): Spotify, YouTube ya da başka bir oynatıcıda çalan şarkının adı, sanatçısı ve kapağı. Basınca oynatır / duraklatır.
  - **Ses kanalındakiler** (Discord bölümünde): girdiğin ses kanalındakiler. Konuşanın resmi yeşil yanar, susturulanlar 🔇 ile görünür. Discord kurulumu ister.
- **Ses kutucukları** (Ses aygıtları ve program sesi bölümünde). Parmakla kaydırılır, dokunulur:
  - **🎚️ Ses mikseri:** ana ses ve o an ses çıkaran her program için bir ses çubuğu ve sessiz düğmesi. En az 2×2 kare önerilir.
  - **🔊 Ses çubuğu:** tek bir ses. Ana ses, bir program (Spotify, Discord, oyun) ya da belirli bir ses çıkışı seçilir. Kutucuğun tamamı çubuktur: kare ya da uzun kutucuk aşağıdan yukarı, geniş kutucuk soldan sağa dolar.
  - **🎙️ Mikrofon:** büyük düğme susturur. Bir program mikrofonu kullanırken konuşunca yeşil ışık yanar; 2 kare ve daha büyükte mikrofon seviyesi çubuğu da çıkar.
  - **🎧 Ses aygıtları kartı:** hoparlörler / kulaklıklar (istersen mikrofonlar da). Dokunduğun aygıt kullanılmaya başlar; kullanılan yeşil çerçeveli görünür.
- **Müzik kutucukları** (Medya ve ses bölümünde):
  - **🎛️ Medya kumandası:** önceki, oynat / duraklat, sonraki; çubuktan ileri geri sarma. Birden fazla oynatıcı açıksa hangisini yöneteceğini panelden seçersin. Karıştır ve tekrarla, oynatıcı destekliyorsa çıkar.
  - **🎤 Şarkı sözleri:** söylenen satır parlak görünür, bir satıra dokununca şarkı oradan devam eder. Sözler [LRCLIB](https://lrclib.net) sitesinden gelir: bu kutucuk paneldeyken çalan şarkının adı, sanatçısı, albümü ve süresi o siteye sorulur.
- **🎮 Oyun kitaplığı:** Steam, Epic, GOG ve Riot'ta yüklü oyunlar kapaklarıyla; dokununca açılır. Son oynanan ya da ada göre sıralanır, favoriler başa alınır, istemediklerin gizlenir. **Tek oyun butonu** seçtiğin oyunu kapağıyla normal bir buton yapar.
- **Yayın kutucukları** (OBS Studio bölümünde): **OBS kumandası** (yayın ve kayıt süresi, tekrar kaydetme, sanal kamera), **sahne listesi**, **ses mikseri**, **kaynakları göster / gizle**.
  Yayını başlatmak ve bitirmek, kaydı bitirmek iki dokunuş ister. **🔴 Yayında ışığı** OBS yayındayken ya da bir program kamera / mikrofon kullanırken yanar.
- **Discord ses kanalları:** seçtiğin sunucunun kanalları ve içindekiler; dokununca girersin. Soldaki **Tablet ve telefon → 💬 Discord'da ses kanalındayken altta şerit göster** ile her sayfada altta kimlerin olduğu, sustur, sağırlaştır ve çık düğmeleri görünür.
- **Günlük kutucuklar:**
  - **⛅ Hava durumu**, **🕌 Namaz vakitleri**, **🌍 Dünya saatleri:** şehri adıyla ararsın. Vakitler bu bilgisayarda hesaplanır, Diyanet takviminden 1 dakika kadar farklı olabilir.
  - **⏱️ Zamanlayıcı**, **kronometre**, **🍅 pomodoro** ve bir tarihe **geri sayım**. Süre dolunca hangi sayfa açık olursa olsun uyarı çıkar ve çalar. Control Deck kapanıp açılsa da süre işler.
  - **📝 Not**, **✅ Yapılacaklar**, **🔢 Sayaç:** panelden yazılır, bütün cihazlarda aynıdır; bilgisayarda `kutucuklar.json` dosyasında durur.
  - **📅 Takvim**, **🕰️ Analog saat**, **🖼️ Fotoğraf çerçevesi** (bir klasördeki resimler sırayla), **📰 Haberler** (RSS; dokununca bilgisayarda açılır).
  - **💱 Döviz, altın, kripto:** Türk lirası karşılığı. Gram altın dünya fiyatından hesaplanan yaklaşık değerdir, kuyumcu fiyatı değildir. Kurlar bilgi içindir, gecikmeli olabilir.
- **Bilgisayarı kullan:**
  - **🖱️ Dokunmatik fare:** tek parmak imleci taşır, dokunmak tıklar; iki parmak kaydırır, iki parmakla dokunmak sağ tıktır; basılı tutup sürüklersen sol tuş basılı kalır.
  - **⌨️ Klavye:** tabletten yazdığın, bilgisayarda imlecin olduğu yere gider. Enter, oklar, kopyala, yapıştır düğmeleri de var.
  - **📋 Pano geçmişi:** kopyaladığın son 10 metin. Dosyaya yazılmaz; şifre yöneticilerinin gizli işaretlediği metinler alınmaz.
  - **📊 Çalışan programlar** (iki dokunuşla zorla kapatır), **🔆 Ekran parlaklığı** (monitörün menüsünde DDC/CI açık olmalı), **📟 Komut çıktısı**.
- **📻 İnternet radyosu** (Medya ve ses bölümünde): radyoyu adıyla ara ya da yayın adresini yapıştır. Bilgisayarda çalar; bütün radyo kutucukları aynı radyoyu yönetir.
- **🎵 Ses dosyası çal:** mp3, wav, ogg, m4a, flac… Bir daha basınca baştan başlasın, dursun ya da üst üste çalsın. **🎺 Ses paneli yap** ile birkaç dosyayı birden seç, her biri bir buton olur.
  Ses bilgisayarın hoparlöründen çıkar; Discord'dakiler duysun istiyorsan Soundpad butonunu kullan.
- **🌙 Müzik uyku zamanlayıcısı** (Medya ve ses bölümünde): süre bitince ses yavaşça kısılır, müzik durur, ses eski seviyesine döner.
- **⏰ Başka bilgisayarı uyandır** (Sistem bölümünde): ağdaki bir bilgisayarı Wake-on-LAN ile açar.
- **Panelin kendisi** (Panel bölümünde): **🔦 Beyaz ışık** ekranı bembeyaz yapar, **🗂️ Bütün sayfalar** sayfaları küçük resim olarak gösterir (sol üstteki sayfa adına dokunmak da aynısını yapar), **🌑 Paneli karart** dokunana kadar siyah ekran gösterir.
- **📈 Dışarıdan gelen değer** ve **🔔 Bildirimler** (Script ve otomasyon bölümünde): kendi scriptlerin panele değer ve bildirim gönderir (aşağıda, Ayarlar → Webhook).
- **🧭 Kurallar** (üst çubukta): bir şey olunca panel kendiliğinden bir sayfaya geçer, bitince geri döner: bir program öne gelince, oyun açılınca, müzik çalınca, Discord'da ses kanalındayken, OBS yayındayken ya da mikrofon kullanılırken.
  İstersen o anda bir eylem de çalışır (örneğin oyun açılınca "Oyun" ses profili). Birkaç kural birden doğruysa listede üstteki kazanır.
- **🔂 Sırayla geçen buton:** her basışta listedeki sıradaki eylemi çalıştırır, sonuncudan sonra başa döner.
- **🙈 Mikrofonlar ve kamera kapalı:** bütün mikrofonları susturur ve OBS sanal kamerasını durdurur, hoparlörlere dokunmaz. Tekrar basınca mikrofonlar geri açılır.
- **Bas-konuş:** butona basılı tuttuğun sürece mikrofon açık, bırakınca önceki hâline döner. Bağlantı koparsa mikrofon 3 saniye içinde kendiliğinden geri kapanır; en uzun 1 dakika açık kalır.
- **🚨 Acil sessiz:** bütün hoparlörleri ve mikrofonları bir seferde susturur. Tekrar basınca sadece önceden açık olanlar açılır.
- **🎛️ Ses profilleri:** sesi istediğin gibi ayarla (hangi kulaklık, hangi mikrofon, ses seviyeleri, programların sesi), **Ayarlar → Ses profilleri**'nde bir adla kaydet (Oyun, Film, Toplantı…).
  **Ses profili** butonu hepsini tek dokunuşla geri getirir. Kapalı programlar atlanır.
- **Ses yönlendirme** (Ses aygıtları ve program sesi bölümünde):
  - **🔀 Program çıkışları:** her programın sesini ayrı bir aygıta gönderir (oyun kulaklıkta, müzik hoparlörde). Programa dokun, aygıtı seç. **Programı aygıta gönder** aynısını tek butonla yapar. Bazı programlar değişikliği ancak yeniden açılınca uygular.
  - **📉 Otomatik ses kısma:** sen (ya da Discord'da biri) konuşunca seçtiğin programlar kısılır, susunca geri gelir. **Ayarlar → Otomatik ses kısma**'dan kurulur, butonla açılıp kapanır.
  - **⚖️ Sağ-sol dengesi** ve **🎧 Bilgisayarı buradan dinle** (bilgisayarın sesi tabletten ya da telefondan gelir; ses yarım saniye kadar geriden gelebilir).
  - Mikser ve ses çubuklarında anlık ses seviyesi ince bir çizgiyle görünür; soldaki **Tablet ve telefon** bölümünden kapatılır.
- **📊 Ses çubukları** (spektrum): çalan sese göre oynar; çubuk, iki yana ya da dalga.
- **🟢 Spotify:** sıradaki şarkılar, çalma listelerin ve tek bir listeyi çalan buton. Spotify Premium ve bir kez kurulum ister (**Ayarlar → Spotify**).
- **👥 Steam arkadaşları:** kim çevrimiçi, ne oynuyor; dokununca sohbet açılır. Ücretsiz bir Steam anahtarı ister (**Ayarlar → Steam arkadaşları**).
- **🏠 Home Assistant:** lambalar (parlaklık çubuğuyla), prizler, sensörler, sahneler; **Ev butonu** tek bir cihaz için (**Ayarlar → Home Assistant**).
- **📹 IP kamera:** kameranın "snapshot" ya da "MJPEG" adresi; `rtsp://` için bilgisayarda [ffmpeg](https://ffmpeg.org) kurulu olmalı. **🖥️ Bilgisayar ekranı** kendi ekranını canlı gösterir (saniyede en çok 30 resim; cihaz yetişemezse resim kendiliğinden küçülür). **Görüntü → Hafif** en akıcı, **Keskin** en okunaklı olandır. İkisi de dokununca tam ekran olur; ekran kutucuğunda **Sayfa açılınca tam ekran olsun** bunu kendiliğinden yapar.
- **📲 İkinci ekran (tek program):** aynı kutucukta **Tek program** seçilirse yalnız o programın penceresi görünür (Discord, tarayıcı, Spotify…).
  Pencere normalde monitörde, yerinde kalır. **Pencereyi monitörden kaldır, sadece tablette dursun** seçeneğini açarsan sayfaya geçince pencere monitörden çekilir ve tabletin boyuna gelir.
  Geri almak için: görev çubuğundan o programa tıkla, tepsideki Control Deck simgesine sağ tıkla → **Tabletteki pencereyi geri getir**, ya da tablette sağ kenardaki **Bilgisayara geri ver**.
  Sayfadan çıktıktan bir dakika sonra, seçeneği kapatınca ya da Control Deck kapanınca da kendiliğinden eski yerine döner. Dokun: tıkla, sürükle: kaydır, uzun bas: sağ tık, **⌨️ Yaz**: dokunduğun alana yazı.
  Pencere monitördeyken üstünü başka bir pencere kapatınca görüntü donabilir ve dokunuşlar işlemeyebilir.
  Programın ayrı pencere olarak açtığı menüler (tarayıcının sağ tık menüsü, açılır listeler) tablette görünmez. Yönetici olarak çalışan programlar ve oyunlar uygun değil.
  Masaüstünü gerçekten genişleten ikinci bir monitör (sanal ekran sürücüsü ya da HDMI "dummy" fişi) varsa **Bütün ekran → Hangi ekran?** ile o da tablette görünür.
- **🔋 Cihaz pilleri:** dizüstü, Bluetooth cihazlar, Xbox kolu; Logitech cihazları için G HUB açık olmalı. Pilini Windows'a bildirmeyen cihazlar görünmez.
- **⏳ Bilgisayar süresi:** bugün ve son 7 gün hangi programda ne kadar kaldığın. Kutucuğu ekleyene kadar hiçbir şey kaydedilmez; kayıt sadece bu bilgisayardadır (son 14 gün).
- **🗂️ Akıllı yığın** (Panel bölümünde): birkaç kutucuk tek yerde. Yukarı ya da aşağı kaydırınca sıradaki gelir; müzik çalarken, zamanlayıcı sayarken ya da ses kanalındayken ilgili kutucuk kendiliğinden öne geçer.
- **🪟 Pencere düzeni** ve **🖥️ Ekran profili** (Sistem bölümünde): açık pencereleri kaydettiğin yerlere dizer; çözünürlüğü ve yenileme hızını değiştirir. Düzenler **Ayarlar → Pencere düzenleri ve ekran**'da kaydedilir. **📺 İkinci ekranı genişlet / yinele** de burada.
- **💬 Discord mesajları:** **Ayarlar → Discord**'dan açılırsa mesaj gelince panelde uyarı çıkar (sadece kimden geldiği ya da mesajla birlikte).
- **Güç ve kilit** (Sistem bölümünde): **Kilitle**, **Ekranları kapat** (fare ya da bir tuşla açılır), **Uyku**, **Hazırda beklet**, **Yeniden başlat**, **Kapat**.
  **Güç planı** butonu yüksek performans ile dengeli arasında geçer; **sanal masaüstü** ve **görev görünümü** butonları da burada.
  Uyku, hazırda bekletme, yeniden başlatma ve kapatma kütüphaneden **basılı tutarak** çalışır şekilde gelir. **▶ Dene** bunlarda önce onay sorar.
- **Uzun basma:** bir butona **⚡ Eylem → Uzun basınca** bölümünden ikinci bir eylem verilir. Dokununca asıl eylem, yarım saniye basılı tutunca öteki çalışır (örneğin dokununca müzik duraklat, basılı tutunca sonraki şarkı).
  Panelde butonun köşesinde **•••** görünür. "Basılı tutulsun" seçeneğiyle birlikte kullanılamaz.
- **Oyun modu:** bazı oyunlar (çoğunlukla DirectInput kullananlar) normal gönderilen tuşları görmez. **Kısayol tuşu** eyleminde **🎮 Oyun modu**'nu işaretle; tuşlar donanım koduyla gider. Kütüphanedeki **Oyun tuşu** bu ayarla gelir.
- **▶ Dene:** butonu çalıştırır. Tuş ve yazı eylemlerinde 3 sn bekler; o sürede hedef pencereye geç.
- **Sayfalar:** **+ Sayfa** alttaki sekmelere yeni sayfa ekler. **+ Klasör** sekmelerde görünmeyen, bir butonla açılan alt sayfa yapar; panelde sol üstte **‹ Geri** çıkar.
- **Izgara:** Mini 3×2, Standart 5×3, Geniş 4×3, Kare 4×4, XL 8×4 ya da istediğin sütun × satır. Telefon ya da tablet dikey tutulunca satır ve sütun yer değiştirir
  (büyük buton ya da kutucuk olan sayfa olduğu gibi yan çevrilir, böylece kutucuklar bozulmaz).
- **Görünüm:** 12 hazır tema, arka plan, varsayılan buton rengi, köşe yuvarlaklığı, butonlar arası boşluk, üst çubuk, alt sekmeler, tık sesi.
  **Duvar kâğıdı** (karartma ve bulanıklıkla), yarı saydam butonlar, yazı tipi, sayfa geçişi ve yuvarlak kare simgeler de burada. **🎨** seçeneğiyle arka plan çalan şarkının kapağının rengini alır.
- **Kısayollar:** Ctrl+Z / Ctrl+Y geri al / yinele, Ctrl+C / Ctrl+V butonu kopyala / yapıştır, Ctrl+D çoğalt, Delete sil, Esc seçimi kaldır.

Altta **Etkinlik** şeridi basılan butonları ve hataları gösterir.

### Sadece tablette, sadece telefonda, sadece bir cihazda

Sayfa adının yanındaki **📱 Her cihazda** listesinden sayfanın nerede görüneceğini seç. Kısa kenarı 600 pikselden küçük ekranlar telefon sayılır.
Tek bir cihaza özel sayfa için: cihaz bir kez bağlanınca **Ayarlar → Cihazlar**'da görünür. Ona bir ad ver; listede **Sadece: iPad** gibi çıkar.
Ana ekrandaki simge ile Safari ayrı cihaz sayılır.

### 🧩 Galeri: eklentiler ve hazır tasarımlar

Üst çubuktaki **🧩 Galeri** üç bölümdür:

- **🎨 Tasarımlar:** hazır sayfalar. Birini seçince nasıl göründüğü ve bilgisayarında **ne çalıştıracağı** tek tek yazar. Komut çalıştıran, program açan, yazı yazan parçalar kapalı gelir;
  okuyup güvendiklerini işaretlersin. İstersen görünümü ve ızgarası da gelir. Senin sayfaların silinmez, yenileri sona eklenir; **Ctrl+Z** geri alır.
- **🧩 Eklentiler:** başkalarının yazdığı kutucuklar (zar, karar çarkı, skor tablosu, su takibi, nefes egzersizi, son depremler…). Kurmadan önce neleri görebildiği ve hangi sitelere sorduğu yazar, kodu da okunabilir.
- **Yüklü eklentilerim:** kendi eklentini yaz, düzenle, dosyaya kaydet, sil. Nasıl yazılacağı: [EKLENTI.md](EKLENTI.md).

**📤 Tasarımımı paylaş** seçtiğin sayfaları tek dosya yapar. Steam hesapları, Discord kanalları, aygıt adları, şehirler, ağ adresleri, yazılacak metinler ve dosya yollarındaki kullanıcı adın çıkarılır;
kaydetmeden önce neyin çıkarıldığını ve neyin kaldığını görürsün. Dosyayı arkadaşına gönderebilirsin (**📥 Dosyadan ekle** ile açar) ya da GitHub'daki formla galeriye önerebilirsin.
Galeridekiler incelendikten sonra eklenir: [galeri/README.md](galeri/README.md).

## 4. Ayarlar

| Bölüm | Ne var |
|---|---|
| Uygulama | Sürüm, Windows ile başlat, güncellemeler |
| Telefon ve tablet bağlantısı | PIN (4–8 rakam; değişince bağlı cihazlar yeni PIN'i sorar), port (değişince uygulama yeniden başlar) |
| Cihazlar | Bağlanan telefon ve tabletlere ad ver; sonra bir sayfayı sadece o cihazda gösterebilirsin |
| Ses profilleri | Şu anki ses ayarlarını bir adla kaydet; uygula, güncelle, sil |
| Otomatik ses kısma | Konuşunca hangi programlar ne kadar kısılsın |
| Pencere düzenleri ve ekran | Pencerelerin yerlerini, çözünürlüğü ve yenileme hızını bir adla kaydet; uygula, güncelle, sil |
| OBS Studio | WebSocket adresi ve şifresi, **Bağlantıyı dene** |
| Discord | Discord butonları için Client ID ve Client Secret, **Bağlan**; mesaj uyarıları |
| Spotify, Steam arkadaşları, Home Assistant | Bu kutucukların bağlantıları (aşağıda) |
| Webhook | Scriptlerin panele veri göndermesi: aç / kapat, anahtar, örnek komutlar |
| Yedekler ve dosyalar | Günlük yedekler (son 14 gün) ve geri yükleme, butonları dışa / içe aktarma, veri klasörünü açma |

### OBS

1. OBS → **Araçlar → WebSocket Sunucu Ayarları** → "WebSocket sunucusunu etkinleştir". **Bağlantı bilgilerini göster**'den şifreyi kopyala.
2. Control Deck → **Ayarlar → OBS Studio**'ya yapıştır, **Bağlantıyı dene**.
3. Sağdaki listenin **OBS Studio** bölümünden sahne, kayıt, yayın, mikrofon butonlarını ekle.

### Discord

Discord, ses kanalına sokma ve mikrofon komutlarını sadece kullanıcının kendi oluşturduğu bir uygulamaya izin veriyor. Bir kez yapılır:

1. [discord.com/developers/applications](https://discord.com/developers/applications) → **New Application**. Adı "Control Deck" olabilir. Team seçme, kişisel olsun.
2. Soldan **OAuth2**: **Client ID**'yi kopyala; **Reset Secret** ile **Client Secret**'ı al.
3. Aynı sayfada **Redirects → Add Redirect** → `http://localhost` yaz, **Save Changes**.
4. Control Deck → **Ayarlar → Discord**'a ikisini yapıştır, **Bağlan**'a bas. Discord'da açılan pencerede **Yetkilendir**'e bas.

Secret ve izin sadece bu bilgisayarda, `ayarlar.json`'da durur. Butonların çalışması için Discord masaüstü uygulaması açık olmalı.
Discord'un yayını (Go Live) başlatan bir komutu yok. Yayın için **OBS → Yayın başlat / durdur** butonunu kullan.
Discord'un **Ayarlar → Tuş Atamaları**'nda bir tuş atadığın her şey (ör. ekran paylaşımı) için de **Kısayol tuşu** butonu kullanılabilir.

**Mesaj gelince panelde uyarı** seçeneği Discord'dan bir izin daha ister; seçince **İzin ver**'e bas.

### Spotify, Steam arkadaşları, Home Assistant

- **Spotify:** [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) → **Create app**. Redirect URI olarak Ayarlar'da yazan adresi ekle (`http://127.0.0.1:7700/spotify`), **Web API**'yi işaretle. **Client ID**'yi yapıştır, **Bağlan**'a bas ve açılan sayfada izin ver. Spotify bunu sadece Premium hesaplara açıyor. Şu an çalan, sözler ve ses için bu kurulum gerekmez.
- **Steam arkadaşları:** [steamcommunity.com/dev/apikey](https://steamcommunity.com/dev/apikey) sayfasından aldığın anahtarı yapıştır. Profilinde arkadaş listesi herkese açık olmalı.
- **Home Assistant:** adresini (`http://192.168.1.50:8123`) ve profilinde **Güvenlik → Uzun ömürlü erişim anahtarları**'ndan oluşturduğun anahtarı yapıştır.

Hepsi sadece bu bilgisayarda, `ayarlar.json`'da durur; telefona ya da tablete gönderilmez.

### Webhook (scriptler için)

**Ayarlar → Webhook**'u açınca bir anahtar oluşur. Bu bilgisayardaki ya da ev ağındaki bir script, bu anahtarla panele üç şey gönderebilir. Kapalıyken bütün istekler geri çevrilir.
Komut istemi ve PowerShell için hazır örnekler aynı yerde; **Kopyala**'ya bas.

| Adres (`POST`, JSON) | Gövde | Ne yapar |
|---|---|---|
| `/api/notify` | `{ "title": "Yedekleme", "text": "Bitti", "icon": "💾", "color": "#2f855a", "sound": "alarm" }` | Panelde uyarı çıkar, **Bildirimler** kutucuğuna eklenir. `sound`: `false` sessiz, `"alarm"` dokunulana kadar çalar |
| `/api/push` | `{ "key": "sicaklik", "value": "21.5", "unit": "°C", "color": "#e53e3e" }` | Aynı adlı **Dışarıdan gelen değer** kutucuğunu günceller |
| `/api/goto` | `{ "page": "Oyun" }` | Panelde sayfa açar |

Anahtar `X-Deck-Key` başlığında gider. İstek `Content-Type: application/json` olmalı. Webhook ile buton çalıştırılamaz.

## Veri klasörü

Her şey `%APPDATA%\Control Deck` klasöründe durur (Ayarlar → Veri klasörü düğmesi açar):

| Dosya | Ne işe yarar |
|---|---|
| `butonlar.json` | Sayfalar ve butonlar |
| `ayarlar.json` | PIN, port, OBS şifresi, Discord Client Secret ve izni, Spotify izni, Steam ve Home Assistant anahtarları, ses profilleri, pencere düzenleri. **Kimseyle paylaşma** |
| `kutucuklar.json` | Notlar, yapılacaklar, sayaçlar ve çalışan zamanlayıcılar |
| `sureler.json` | Bilgisayar süresi kutucuğunun kaydı (son 14 gün) |
| `eklentiler/` | Yüklü eklentiler, her biri bir dosya |
| `icons/` | Yüklediğin resimler ve uygulama simgeleri |
| `yedekler/` | Her günün ilk değişikliğinden önceki hâli |
| `deck.log` | Kayıtlar |
| `uygulama/` | Uygulamanın kendi tarayıcı dosyaları |

Uygulamayı kaldırmak bu klasörü silmez; yeniden kurunca butonların yerinde olur.

### butonlar.json'u elle düzenlemek

Not Defteri ya da VS Code ile açıp kaydedebilirsin; uygulama ve bağlı cihazlar kendiliğinden yenilenir.
Dosyada hata varsa (eksik virgül gibi) uygulamada ve panelde hata mesajı çıkar, eski butonlar çalışmaya devam eder.

```json
{
  "grid": { "columns": 5, "rows": 3 },
  "sound": true,
  "style": { "background": "#0b1020", "keyColor": "#232733", "radius": 18, "gap": 12, "bar": true, "tabs": true },
  "pages": [
    { "name": "Ana Sayfa", "buttons": [
      { "label": "Discord", "icon": "💬", "color": "#5865F2",
        "action": { "type": "open", "target": "%LOCALAPPDATA%\\Discord\\Update.exe", "args": "--processStart Discord.exe" } },
      null,
      { "label": "Mikrofon açık", "icon": "🎙️", "color": "#2f855a",
        "action": { "type": "keys", "keys": "ctrl+shift+m" },
        "toggle": { "label": "Mikrofon kapalı", "icon": "🔇", "color": "#9b2c2c" } },
      { "label": "Oyunlar", "icon": "📂", "action": { "type": "page", "page": "Oyunlar" } }
    ]},
    { "name": "Oyunlar", "hidden": true, "buttons": [] }
  ]
}
```

- `grid`: yatay ekranda kaç sütun × kaç satır. Dikey tutunca otomatik çevrilir (5×3 → 3×5).
- `style`: hepsi isteğe bağlı. `radius` köşe (0–50), `gap` boşluk (0–40), `bar` üst çubuk, `tabs` alt sekmeler.
  `wallpaper` `icons` klasöründeki bir resim, `wallDim` karartma (0–90), `wallBlur` bulanıklık (0–30), `glass` butonların doluluğu (10–100),
  `font` (`serif`, `round`, `mono`, `narrow`), `anim` (`zoom`, `slide`, `fade`, `none`), `iconBox` ve `tint` (`true`).
- `panel`: isteğe bağlı, dokunulmayan panel için. `"night": { "on": true, "from": "23:00", "to": "07:00", "clock": "warm", "bright": 60 }` gece ekranı
  (`clock`: `warm`, `white`, `red`; `bright`: 10–100), `"idleHome": 60` saniye sonra ilk sayfaya dön, `"idleDim": 5` dakika sonra karart, `"offlineClock": false` bilgisayar kapalıyken saati gösterme,
  `"dcbar": true` Discord şeridi, `"rotate": 30` saniyede bir `"rotate": true` olan sayfalar arasında dön.
- `rules`: isteğe bağlı kurallar, üstteki önce: `[{ "when": "app", "app": "photoshop, illustrator", "page": "Tasarım" }, { "when": "game", "page": "Oyun", "action": { "type": "audio", "do": "profile", "name": "Oyun" } }]`.
  `when`: `app`, `game`, `media`, `voice`, `obs`, `mic`. `"on": false` kuralı kapatır.
- Butonlar soldan sağa, yukarıdan aşağı sıralanır. `null` boş bir kare bırakır.
- `"hidden": true` olan sayfa bir klasördür: sekmelerde görünmez, `page` eylemiyle açılır.
- `"stay": true` olan sayfada dokunulmasa da ilk sayfaya dönülmez.
- **JSON'da `\` iki kez yazılır:** `"C:\\Program Files\\..."`.

#### Buton alanları

| Alan | Ne işe yarar |
|---|---|
| `label` | Butonun yazısı |
| `icon` | Emoji (`"🎮"`) ya da `icons` klasöründeki bir resim (`"discord.png"`) |
| `color` | Arka plan rengi, `"#5865F2"` gibi. Açık renkte yazı otomatik koyulaşır |
| `textColor` | Yazı rengi |
| `labelPos` | `"top"` yazıyı üste alır (varsayılan altta) |
| `textSize`, `iconSize` | `"s"` küçük, `"l"` büyük |
| `fill` | `true` ise resim butonun tamamını kaplar |
| `confirm` | `true` ise butona **basılı tutmak** gerekir (kapatma gibi tehlikeli işler için) |
| `span` | Kaç kare kaplasın: `{ "w": 2, "h": 2 }` (genişlik, yükseklik). Kapladığı kareler `null` kalmalı; dolu kareye denk gelirse sığdığı kadar küçülür |
| `widget` | Kutucuk: `"cpu"`, `"ram"`, `"gpu"`, `"disk"`, `"net"`, `"clock"`, `"media"` (şu an çalan), `"voice"` (Discord ses kanalındakiler). `action` isteğe bağlıdır. Diskte `"drive": "D:"` hangi sürücü olduğunu seçer.<br>Ses kutucukları (`action` almaz): `"mixer"`, `"mic"`, `"devices"` (`"show"`: `output`, `input`, `both`), `"volume"` (`"target"`: `master`, `app` + `"app": "spotify"`, `device` + `"device": "Realtek"`).<br>Diğer kutucuklar (`action` almaz, ayarları `opt` içinde): `"player"`, `"lyrics"` (`size`: `s`, `m`, `l`), `"games"` (`order`: `played`, `name`; `fav`, `hide`), `"dclist"` (`guild`), `"onair"` (`obs`, `cam`, `mic`: `false` ise bakmaz), `"obs"` (`show`: `control`, `scenes`, `inputs`, `sources`) |
| `longPress` | Yarım saniye basılı tutunca çalışan ikinci eylem (`action` ile aynı biçim). `confirm` ile birlikte olamaz |
| `toggle` | İki durumlu buton: 2. durumun `label`, `icon`, `color`, `textColor` alanları ve isteğe bağlı `action`. Boş bırakılan alan 1. durumdakini kullanır |
| `action` | Ne yapacağı (aşağıda) |

#### Eylem türleri

| `type` | Örnek | Açıklama |
|---|---|---|
| `open` | `{ "type": "open", "target": "C:\\...\\program.exe", "args": "--x" }` | Program, dosya, klasör, kısayol (.lnk), web adresi ya da `steam://`, `ms-settings:` gibi adresler açar. `%LOCALAPPDATA%` gibi değişkenler çalışır. `"hidden": true` pencereyi gizler |
| `keys` | `{ "type": "keys", "keys": "ctrl+shift+m" }` | Tuş kombinasyonu. `"repeat": 3` üç kez basar, `"hold": 100` tuşları 100 ms basılı tutar, `"scan": true` tuşları donanım koduyla gönderir (oyun modu; bazı oyunlar için) |
| `media` | `{ "type": "media", "key": "playpause" }` | `playpause`, `next`, `prev`, `stop`, `volup`, `voldown`, `mute`. Ses tuşları her basışta %2 değiştirir; `"repeat": 5` = %10 |
| `text` | `{ "type": "text", "text": "gg wp", "enter": true }` | Yazı yazar (Türkçe karakter ve emoji olur). `enter: true` sonunda Enter'a basar |
| `cmd` | `{ "type": "cmd", "command": "shutdown /a" }` | Komut istemi komutu çalıştırır (pencere gizli) |
| `macro` | `{ "type": "macro", "steps": [ {...}, { "type": "wait", "ms": 500 }, {...} ] }` | Birden fazla eylemi sırayla yapar |
| `cycle` | `{ "type": "cycle", "steps": [ {...}, {...} ] }` | Her basışta sıradaki eylemi yapar, sonuncudan sonra başa döner |
| `wait` | `{ "type": "wait", "ms": 500 }` | Makro içinde bekleme (en fazla 10 sn) |
| `page` | `{ "type": "page", "page": "Oyun" }` | Panelde başka sayfaya ya da klasöre geçer. Sayfa adı, numarası (`1`), `"next"` ya da `"prev"` |
| `obs` | `{ "type": "obs", "scene": "Oyun" }` ya da `{ "type": "obs", "request": "ToggleRecord" }` | OBS sahnesi ya da obs-websocket isteği (`ToggleStream`, `ToggleInputMute`, `SaveReplayBuffer` …) |
| `discord` | `{ "type": "discord", "do": "join", "channel": "123456789012345678" }` | `do`: `join` (ses kanalına gir, `channel` = kanal kimliği), `leave`, `mute`, `deaf`. `mute` ve `deaf` için `"state"`: `toggle` (varsayılan), `on`, `off` |
| `soundpad` | `{ "type": "soundpad", "title": "Alkış", "to": "mic" }` | `do`: `play` (varsayılan), `stop`, `pause`, `random`. Ses `title` (Soundpad'deki adı), `file` ya da `index` ile bulunur. `to`: `both` (varsayılan), `speakers`, `mic` |
| `steam` | `{ "type": "steam", "account": "giris_adi" }` | Steam'i kapatıp bu hesapla (Steam giriş adı) yeniden açar |
| `audio` | `{ "type": "audio", "do": "app", "app": "spotify", "step": -10 }` | `do`: `mic` (`"state"`: `toggle`, `on` = sustur, `off`), `output` / `input` (`"device"`: aygıtın adı ya da bir kısmı; `"device2"` de verilirse her basışta ikisi arasında geçer), `app` (`"app"`: programın dosya adı; `"step"`: -100…100 ya da `"mute"`: `toggle`, `on`, `off`), `ptt` (bas-konuş; sadece butonun kendi eylemi olabilir, iki durumlu ya da makro içinde olamaz), `panic` / `unpanic` (acil sessiz / geri al), `micsoff` / `micson` (bütün mikrofonlar ve OBS sanal kamerası / mikrofonları geri aç), `profile` (`"name"`: ses profilinin adı) |
| `play` | `{ "type": "play", "file": "C:\\Sesler\\alkis.mp3", "volume": 80 }` | Ses dosyası çalar. `"again"`: çalarken bir daha basınca `restart` (varsayılan), `stop` ya da `mix`. `"do": "stop"` çalan bütün sesleri durdurur (radyoyu değil) |
| `ha` | `{ "type": "ha", "entity": "light.salon" }` | Home Assistant'taki bir cihaz. `"do"`: `toggle` (varsayılan), `on`, `off` |
| `spotify` | `{ "type": "spotify", "uri": "spotify:playlist:…" }` | Bir çalma listesini çalar (Premium) |
| `wol` | `{ "type": "wol", "mac": "1A:2B:3C:4D:5E:6F" }` | Ağdaki bilgisayarı uyandırır. `"ip"`: isteğe bağlı yayın adresi |
| `panel` | `{ "type": "panel", "do": "light" }` | `do`: `light` (beyaz ışık, `"min"`: en fazla kaç dakika), `overview` (bütün sayfalar), `dark` (karart) |
| `system` | `{ "type": "system", "do": "lock" }` | `do`: `lock` (kilitle), `screenoff` (ekranları kapat), `sleep` (uyku), `hibernate` (hazırda beklet), `restart` (yeniden başlat), `shutdown` (kapat); bu dördüne `"confirm": true` vermek iyi olur. `plan` güç planını değiştirir (`"plan"`: `high`, `balanced`, `saver`). `windows` / `display` + `"name"`: kayıtlı pencere düzeni / ekran profili. `project` + `"to"`: `extend`, `clone`, `internal`, `external` |

#### Yeni kutucukların ayarları

Ayarlar butonun `opt` alanında durur; hepsini düzenleyiciden seçmek daha kolaydır. `id` her zamanlayıcı, not, liste ve sayaç için ayrı olmalı.

| `widget` | `opt` |
|---|---|
| `weather`, `prayer` | `{ "name": "İzmir", "lat": 38.41, "lon": 27.14 }`; hava için `"days"` (0–6), vakitler için `"tz": "Europe/Istanbul"` |
| `timer` | `{ "id": "cay", "presets": [3, 5, 10] }`; `"mode"`: `watch`, `pomodoro` (`work`, `rest`, `long`), `until` (`"date": "2027-01-01T00:00"`) |
| `note`, `todo`, `counter` | `{ "id": "su" }`; not `size`, liste `daily`, sayaç `step`, `goal`, `daily` |
| `calendar`, `analog`, `world` | analog: `numbers`, `seconds`; dünya: `"cities": [{ "name": "Tokyo", "tz": "Asia/Tokyo" }]` |
| `rates`, `news`, `photos` | `"codes": ["USD", "XAU", "BTC"]`; `"url"`; `"dir"`, `every`, `shuffle`, `whole` |
| `trackpad`, `keyboard`, `clips`, `procs`, `bright` | fare: `speed` (1–5), `natural`; pano: `paste`; programlar: `"sort": "mem"` |
| `radio`, `addon` | `"stations": [{ "name": "Joy", "url": "https://…" }]`; `"addon": "zar"`, `"id"`, `"set"` (eklentinin ayarları) |
| `cmd`, `msleep`, `push`, `inbox` | `"command", `every`, `size`; `presets`; `"key"`, `unit` |
| `stack` | `"mode"`: `smart`, `rotate`, `hand`; `every`. Kutucuklar `opt`'ta değil, butonun `items` listesinde: `[{ "widget": "clock" }, { "widget": "media" }]` (en çok 8) |
| `screen`, `camera` | `"screen": 1` (0: hepsi) ya da `"app": "discord"`, `"away": true` (pencere sadece tablette), `"touch": "bg"` ya da `"mouse"`, `"q": "s"`, `"open": true` (sayfa açılınca tam ekran); `"url"`, `"fit": "contain"`, `title` |
| `spectrum`, `battery`, `usage` | `"look"`: `mirror`, `wave`, `color`; `low`; `"show": "week"` |
| `spotify`, `ha` | `"show": "lists"`; `"list": [{ "id": "light.salon", "name": "Salon" }]` |
| `routes`, `balance`, `listen`, `friends` | ayarı yok |

#### Tuş adları (`keys` için)

- Değiştiriciler: `ctrl`, `shift`, `alt`, `altgr`, `win`
- Harf ve rakamlar: `a`–`z`, `0`–`9`; F tuşları: `f1`–`f24`
- `enter`, `esc`, `tab`, `space`, `backspace`, `delete`, `insert`, `home`, `end`, `pageup`, `pagedown`
- Ok tuşları: `up`, `down`, `left`, `right`
- `printscreen`, `pause`, `capslock`, `numlock`, `scrolllock`, `menu`
- Sayısal klavye: `num0`–`num9`, `numplus`, `numminus`, `nummultiply`, `numdivide`, `numdecimal`
- Medya: `playpause`, `next`, `prev`, `stop`, `volup`, `voldown`, `mute`

**İpucu:** Bir programa (Discord, OBS, oyun) hiç kullanılmayan bir kısayol ata, örneğin `ctrl+alt+f13`.
Sonra butona aynı tuşları ver. `f13`–`f24` klavyede olmadığı için hiçbir şeyle çakışmaz.

## Güvenlik

- Sunucu sadece ev ağından (192.168.x.x, 10.x.x.x vb.) gelen bağlantıları kabul eder, internetten gelenleri reddeder.
- İnternete sadece şunlar için çıkılır: güncelleme denetimi (GitHub), kapağı bilgisayarda olmayan oyunların kapağı, Discord profil resimleri ve eklediğin kutucuklar:
  **Galeri** penceresi (GitHub), **İnternet radyosu** (radio-browser.info'da arama, radyonun kendi yayını), eklentilerin izinli siteleri,
  **Şarkı sözleri** (LRCLIB), **Hava durumu** ve şehir arama (Open-Meteo; seçtiğin şehrin yeri gönderilir), **Döviz** (Frankfurter, CoinGecko), **Haberler** (yazdığın adres), kurduysan **Spotify** ve **Steam arkadaşları**.
- PIN 5 kez yanlış girilirse o cihaz 1 dakika bekletilir.
- Telefon ya da tablet komut göndermez; sadece "şu butona basıldı" der. Yeni bir eylem ancak bu bilgisayarda eklenebilir.
- **Dokunmatik fare** ve **Klavye** kutucuklarını eklersen durum değişir: PIN'i bilen bir cihaz bilgisayarı fare ve klavyeyle kullanabilir. **Pano geçmişi** de kopyaladığın metinleri panelde gösterir.
  **Bilgisayar ekranı**, **Bilgisayarı buradan dinle** ve **IP kamera** kutucukları da öyle: PIN'i bilen bir cihaz ekranını görür, sesini duyar; **Dokunarak kullan** açıksa o pencereyi kullanır. Kameranın şifresi cihaza gönderilmez.
  Bu kutucuklar hiçbir sayfada yoksa sunucu bu istekleri kabul etmez.
- Wi-Fi'daki trafik şifreli değildir (`http`): bu kutucukları güvenmediğin bir ağda kullanma.
- **Eklentiler** kilitli bir çerçevede çalışır: paneli, butonlarını, PIN'ini ve dosyalarını göremez, bilgisayarda bir şey çalıştıramaz. İnternete kendisi çıkamaz; sadece dosyasında yazan
  ve kurarken gördüğün `https` adreslerine, bilgisayar üzerinden sorabilir.
- Galeriden ya da dosyadan gelen bir **tasarım**, sen işaretlemeden komut çalıştıran, program açan ya da yazı yazan bir buton getiremez.
- Webhook kapalı gelir. Açıkken sadece anahtarı bilen programlar değer, bildirim ve sayfa değişikliği gönderebilir; buton çalıştıramaz.
- Düzenleyici sadece bu bilgisayardan açılır. Tarayıcında açık başka bir web sitesi Control Deck'e istek gönderemez.
- Modeminde 7700 portunu dışarıya **açma** (port yönlendirme yapma).

## Sorun giderme

| Sorun | Çözüm |
|---|---|
| Panel "Bilgisayara ulaşılamıyor" diyor | **📱 Cihaz bağla** penceresindeki ağ denetimine bak (Genel profil ya da güvenlik duvarı). İkisi aynı modemde mi? |
| Tuş butonları bir programda çalışmıyor | O program **yönetici olarak** çalışıyorsa (bazı oyunlar, Görev Yöneticisi) Windows normal programların ona tuş göndermesine izin vermez. Control Deck'i de yönetici olarak çalıştır |
| Bir oyun tuşları algılamıyor | Butonda **🎮 Oyun modu**'nu aç, **Gelişmiş** bölümündeki basılı tutma süresini 60–80 ms yap. Oyun yönetici olarak çalışıyorsa bir üst satıra bak |
| Uyku butonu sadece ekranı kapatıyor | Bu bilgisayar klasik uykuyu desteklemiyor (Modern Bekleme). Control Deck o zaman ekranları kapatır; Windows, güç ayarlarındaki süre dolunca uykuya geçer |
| "Hazırda bekletme bu bilgisayarda kapalı" | Komut İstemi'ni yönetici olarak aç: `powercfg /hibernate on` |
| Bas-konuş bıraktıktan sonra mikrofon açık kaldı | Olmaması gerekir: bağlantı koparsa 3 saniyede kendiliğinden kapanır. Kalırsa butona bir kez daha basılı tutup bırak |
| Ses profili "aygıt bulunamadı" diyor | Profili kaydederken takılı olan kulaklık ya da mikrofon şu an takılı değil. Takıp yeniden uygula ya da profili **⟳ Güncelle** |
| Yeni sürümün özellikleri iPad'de ya da telefonda görünmüyor | Panel kendini yeniler, Safari'den bir şey güncellemek gerekmez. Yeni kutucukları önce bilgisayardaki düzenleyiciden bir kareye eklemelisin. Yine de eski görünürse ya da kutucuklar boş kalırsa (1.3'ten eski, hiç kapatılmamış bir sayfa kendini yenileyemez) ana ekrandaki **Deck** uygulamasını tamamen kapatıp aç (iPad'de ana ekran düğmesine iki kez bas, Deck'i yukarı kaydır). Yine eskiyse simgeyi sil, adresi Safari'de açıp ana ekrana yeniden ekle: iPad eski sayfayı saklamış olabilir. Butonların silinmez |
| Zamanlayıcı bitince ses çıkmıyor | Tarayıcılar, sayfaya en az bir kez dokunulmadan ses çalmaz. iPhone / iPad sessizdeyse de ses çıkmaz |
| Radyo "Yayın açılamadı" diyor | O radyonun adresi değişmiş ya da kapalı olabilir; kutucuğun ayarlarından yeniden ara. `.m3u8` yayınları çalmaz |
| Panel bir eklentiden sonra dondu | Eklentinin kodunda hata var. Kutucuğu bilgisayardaki düzenleyiciden sil, sonra paneli kapatıp aç |
| Parlaklık kutucuğu "ayarlanamıyor" diyor | Monitörün kendi menüsünden **DDC/CI**'yı aç. Bazı monitörler ve televizyonlar desteklemez |
| Dokunmatik fare bir pencerede çalışmıyor | O pencere yönetici olarak çalışıyordur (Görev Yöneticisi gibi). Control Deck'i de yönetici olarak çalıştır |
| Panel gece saatini göstermiyor | Gece ekranı sadece seçilen saatlerde ve 15 saniye dokunulmayınca gelir. Panelin 1.3.0 sürümü olmalı: sayfayı bir kez yenile |
| Discord butonu "Discord bağlı değil" diyor | **Ayarlar → Discord**'daki kurulumu yap. "Client ID geçersiz": ID'yi yanlış kopyalamışsın. "Redirects": 3. adımdaki `http://localhost`'u ekle |
| Soundpad butonu "Soundpad açık değil" diyor | Soundpad'i aç. Ses adını Soundpad'de değiştirdiysen butondaki sesi yeniden seç |
| Steam hesabı şifre soruyor | O hesapla Steam'e bir kez "Beni hatırla" işaretli giriş yap; sonraki geçişler şifresiz olur |
| Program sesi butonu "Bu program şu an açık değil" diyor | Program açık olmalı ve en az bir kez ses çıkarmış olmalı. Ad, Görev Yöneticisi'ndeki dosya adıdır (`Spotify`, `Discord`, `chrome`) |
| Program sessize alınınca Windows'un ses karıştırıcısında sessiz simgesi çıkmıyor | Bazı Windows sürümleri programların sessiz düğmesini dışarıya açmıyor. O zaman Control Deck programın sesini 0'a indirir, geri açınca eski seviyesine döndürür |
| "Ses aygıtı bulunamadı" | Aygıt takılı değil ya da Windows'ta adı değişmiş. Butona tıkla, **🔈 Listeden seç** ile yeniden seç |
| "Şu an çalan" kutucuğu boş | Oynatıcı Windows'un medya denetimini desteklemeli (Spotify, tarayıcılar, Medya Oynatıcı destekler). Klavyedeki ses tuşuna basınca çıkan Windows kutusunda görünüyorsa kutucukta da görünür |
| Şarkı sözleri "bulunamadı" diyor | Sözler LRCLIB'deki kayıtlardan gelir; her şarkı yok. YouTube'da kanal adı sanatçı sayıldığı için bazı şarkılar bulunamaz |
| OBS kutucuğu "OBS kapalı" diyor | OBS açık mı, WebSocket sunucusu etkin mi bak: **Ayarlar → OBS Studio → Bağlantıyı dene** |
| Bir oyun kitaplıkta yok | Sadece Steam, Epic, GOG ve Riot'ta yüklü oyunlar bulunur. Diğerleri için **Uygulama aç** butonu kullan |
| Butonda kırmızı ❗ var | O butonun ayarında eksik var; butona tıkla, sağda ne olduğu yazar |
| PIN'i unuttum | Uygulamada **📱 Cihaz bağla** ya da tepsi menüsü |
| "Port 7700 kullanımda" | Control Deck zaten açık (eski `node server.js` penceresi gibi) ya da başka bir program o portu kullanıyor: `%APPDATA%\Control Deck\ayarlar.json`'da `port` değiştir |

## Geliştirme

Gerekenler: Node.js 22+ ve (yayımlamak için) GitHub CLI (`gh auth login`).

```powershell
npm install
npm start            # uygulamayı geliştirme modunda açar
npm run server       # sadece sunucu, pencere yok (http://127.0.0.1:7700/editor)
npm run dist         # dist\ klasörüne kurulum dosyası yapar, yayımlamaz
```

Test için ayrı bir veri klasörü: `DECK_DATA` (uygulama o zaman Windows ile başlamaz), `DECK_PORT`, `DECK_HOST`.

### Yeni sürüm yayımlamak

```powershell
npm version patch    # 1.0.0 -> 1.0.1 (büyük değişiklikte: minor)
git push --follow-tags
npm run release      # kurulum dosyasını derler ve GitHub Releases'e yükler
```

Kurulu uygulamalar yeni sürümü birkaç saat içinde kendiliğinden bulur. Otomatik güncelleme için depo **herkese açık** olmalı
(özel depodan indirmek için uygulamanın içine bir GitHub anahtarı koymak gerekirdi).

### Klasörler

| Klasör | Ne işe yarar |
|---|---|
| `app/` | Masaüstü uygulaması (Electron): pencere, tepsi, otomatik başlatma, güncellemeler; `player.js`: ses dosyaları ve radyo |
| `lib/deck.js` | Sunucu: PIN, butonlar, canlı güncelleme, düzenleyici API'si |
| `lib/actions.js` | Eylem türleri, tuş adları, butonların denetimi |
| `lib/helper.js` + `helper/deck-helper.ps1` | Tuş gönderen, program açan, uygulama simgelerini çıkaran, ses aygıtlarını ve şu an çalanı okuyan PowerShell yardımcısı |
| `lib/live.js` | Canlı kutucuklar ve butonlar için: şu an çalan şarkı ve kapağı, mikrofon ve ses aygıtı durumu |
| `lib/tiles.js` + `public/tiles.js` | Zengin kutucuklar: verisi, ayarları ve dokunuşları (sunucu) + çizimi (panel) |
| `lib/tiles-daily.js` + `public/daily.js` | Günlük kutucuklar: hava, zamanlayıcı, not, takvim, vakitler (`lib/prayer.js`), döviz, haber, fotoğraf |
| `lib/tiles-pc.js` + `public/pc.js` | Fare, klavye, pano, programlar, parlaklık, komut çıktısı, script kutucukları |
| `lib/tiles-extra.js` + `public/extra.js` | Eklenti ve radyo kutucukları |
| `lib/tiles-more.js` + `public/more.js` | Yığın, program çıkışları, denge, dinleme, spektrum, ekran, kamera, piller, bilgisayar süresi, Spotify, Steam arkadaşları, Home Assistant |
| `app/capture.js` | Bilgisayarın ekranını ve sesini gizli bir pencereden okur (sadece istenince) |
| `lib/mirror.js` | Tek programı tablette gösterme: penceresini bulma, monitörden çekip geri getirme, dokunma ve yazı |
| `lib/duck.js`, `lib/desk.js`, `lib/usage.js`, `lib/battery.js` | Otomatik ses kısma; pencere düzenleri ve ekran profilleri; bilgisayar süresi; piller |
| `lib/camera.js`, `lib/spotify.js`, `lib/steamfriends.js`, `lib/homeassistant.js` | O bağlantıların kendisi |
| `lib/addons.js` | Eklenti dosyaları: denetim, kilitli çerçevenin sayfası, izinli sitelere sorma |
| `lib/share.js`, `lib/gallery.js` | Tasarım paylaşma (kişisel bilgileri çıkarma, gelen dosyayı denetleme); galeri listesi |
| `lib/store.js` | Not, liste, sayaç ve zamanlayıcıların `kutucuklar.json` dosyası |
| `lib/rules.js` | Kurallar: hangi durumda hangi sayfa |
| `lib/games.js`, `lib/lyrics.js` | Yüklü oyunlar ve kapakları; şarkı sözleri |
| `lib/obs.js`, `lib/obswatch.js` | OBS WebSocket bağlantısı; yayın, sahne ve ses durumunu izleme |
| `lib/discord.js` | Discord'un yerel RPC bağlantısı (ses kanalı, mikrofon, kanaldakiler) ve OAuth izni |
| `lib/soundpad.js` | Soundpad'in uzaktan kontrolü (named pipe) |
| `lib/steam.js` | Steam hesap geçişi (`loginusers.vdf` ve kayıt defteri) |
| `editor/` | Uygulamanın arayüzü (butonları tasarlama) |
| `public/` | Telefonda ve tablette açılan panel (iPad mini 2'deki Safari 12 ile de çalışsın diye düz JavaScript) |
| `varsayilan-butonlar.json` | İlk kurulumda gelen örnek butonlar |
| `galeri/` | Uygulamadaki galeride görünen tasarımlar ve eklentiler |
| `scripts/` | Simge ve `public/awake.js` üretme, sürüm yayımlama ve galeri denetimi (`node scripts/galeri.js`) |
