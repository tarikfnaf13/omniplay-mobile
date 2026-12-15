# OmniPlay Mobil (Android) — v1.0.0

> **1.0.0'dan itibaren** OmniPlay Mobil, OmniPlay masaüstüyle aynı **C++ koduyla** yapılıyor (SDL3, OpenGL ES 3.0,
> Kotlin, NDK). Kaynak kod: [tarikfnaf13/omniplay](https://github.com/tarikfnaf13/omniplay) → `android/` ve `src/`.
> Bu depodaki Capacitor/EmulatorJS kodu 0.x sürümlerine aittir ve arşiv olarak duruyor.
>
> 0.x'ten güncelleyince oyun listesi boş görünür: yeni sürüm oyunları kendi klasöründe tutar, sağ üstteki
> **+ Oyun ekle** ile oyunlarını bir kez daha seçmen yeterli.

![OmniPlay Mobil 1.0](https://raw.githubusercontent.com/tarikfnaf13/omniplay/main/docs/android-1-menu.png)

## 1.0.0'da neler var
- Konsol tarzı ana ekran: sistem kartları, oyun listesi, kapak ve OYNA düğmesi.
- Ekranda dokunmatik kol (8 yönlü D-pad, A/B/X/Y, L/R, Select/Start, duraklat); Bluetooth/USB kol takılınca gizlenir.
- Çekirdekler uygulamanın içinde (FCEUmm, Snes9x, Gambatte, mGBA, Genesis Plus GX, Beetle PCE Fast, PCSX ReARMed): internet gerekmez.
- Keskin piksel / yumuşak / CRT görüntü filtreleri, hızlı kayıt, hileler, tuş atama, titreşim.

---

## 0.x (arşiv)

[OmniPlay](https://github.com/tarikfnaf13/omniplay) masaüstü emülatörünün Android sürümü. Oyun içermez; kullanıcı kendi
oyun dosyalarını ekler. Her şey cihazda kalır, uygulama internete veri göndermez.

## Kurulum (Android 7+)
1. [Releases](https://github.com/tarikfnaf13/omniplay-mobile/releases/latest) sayfasından `OmniPlay-Mobil-<sürüm>.apk` dosyasını indir.
2. Telefonda aç; "bilinmeyen kaynaklardan yükleme" izni istenirse bu kez izin ver.
3. OmniPlay'i aç → sağ üstteki **+** → telefonundaki oyun dosyalarını seç.

## Desteklenen sistemler
| Sistem | Uzantılar | Çekirdek (libretro) |
|---|---|---|
| NES / Famicom | .nes .fds .unf .unif | FCEUmm |
| SNES | .sfc .smc | Snes9x |
| Game Boy / Color | .gb .gbc | Gambatte |
| Game Boy Advance | .gba | mGBA |
| Mega Drive, Master System, Game Gear | .md .gen .smd .sms .sg .gg | Genesis Plus GX |
| PC Engine | .pce | Mednafen PCE |
| PlayStation | .chd .pbp .bin .cue+.bin .m3u | PCSX ReARMed (BIOS isteğe bağlı) |
| Arşiv | .zip .7z .rar | eklerken sistem sorulur |

PS1 `.cue` oyunlarında `.cue` dosyasını **yanındaki `.bin` dosyalarıyla birlikte** seç; OmniPlay hepsini tek bir
kütüphane kaydında birleştirir. Tek başına `.bin`: 16 MB'tan büyükse PS1, küçükse Mega Drive sayılır.
Telefonda en az yer kaplayan ve en hızlı açılan PS1 biçimi `.chd`'dir.

PS2 yalnızca masaüstünde (telefonda bu yolla çalışmaz).

## Özellikler
- Konsol tarzı kütüphane: üstte kayan sistem kartları (Tümü, Son oynananlar, Favoriler ve her sistem), altta oyun listesi
  ve seçili oyunun detay paneli; bir dokunuş seçer, ikincisi açar. Arama, oynama süresi, Bluetooth kol ile gezinme
- Oyun menüsü: oyna, favori, yeniden adlandır, sil
- Oyun ekranı (EmulatorJS): dokunmatik oyun kolu, Bluetooth/USB kol desteği, durum kaydetme/yükleme,
  hileler, ses, ekran filtreleri; oyun içi kayıtlar (SRAM) cihazda saklanır
- Android geri tuşu ve "‹ Kütüphane" düğmesi kayıtları yazıp kütüphaneye döner
- Tamamen çevrimdışı: çekirdekler uygulamanın içinde (CDN yok), çevrimiçi oyun kapalı

## Yapı
- `src/` — uygulama (index.html kütüphane, play.html oyun ekranı, db.js IndexedDB, systems.js sistem tablosu)
- `tools/build.mjs` — `www/`'yi üretir: src + EmulatorJS + yalnızca kullanılan 7 çekirdek (~14 MB)
- `android/` — Capacitor 7 Android projesi (`com.tarikfnaf13.omniplay`)

## Komutlar
```
npm install
npm run build        # www/ üret
npm test             # headless Chrome uçtan uca test (kendi yaptığımız küçük NES test programıyla)
npm run test:all     # birim testleri (359) + uçtan uca + her çekirdeğin açılışı
PROFILE=zayif node tests/systems.mjs   # çekirdekleri belirli bir cihaz profiliyle açar
node tests/showcase.mjs  # tanıtım ekran görüntüleri (uydurma oyun adlarıyla)
node tests/systems.mjs   # her çekirdeği kendi test programıyla açar (NES…PCE, PS1 cue+bin), konsol hatalarını listeler
npx cap sync android
cd android && gradlew.bat assembleDebug
```
Ortam: `JAVA_HOME=C:\Program Files\Android\openjdk\jdk-21.0.8`, `ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk`.
Yol "ö" içerdiği için `android/gradle.properties`'de `android.overridePathCheck=true` var.
Sürüm APK'sı: `gradlew.bat assembleRelease` → `android/app/build/outputs/apk/release/app-release.apk`.
İmza: `android/keystore.properties` (git'e girmez) anahtarı repo dışında tutar; dosya yoksa APK imzasız çıkar.
Simgeler: `python tools/make_icons.py` (logo değişince yeniden çalıştır).

## Tasarım
Logo ve dalgalı lacivert duvar kağıdı tasarımcımızdan (`src/logo.png`, `src/wallpaper.png`); renkler `src/style.css`
başındaki değişkenlerde. Yazı tipleri Russo One ve Chakra Petch (SIL OFL, `src/fonts/`, lisansları yanında).
Android simgesi ve açılış ekranı `python tools/make_icons.py` ile logodan üretilir.

**0.3.0:** EmulationStation tarzı yeni arayüz: sistem kartları şeridi, liste + detay paneli, seçili sistemin rengine
bürünen ekran, kolla gezinme (←→/LB RB sistem, ↑↓ oyun, A oyna, Y favori), yeni yazı tipleri.

**0.2.0:** yeni logo ve tasarım, kapak kartları, devam et kartı, konsol filtrelerinde renkli noktalar, 359 birim testi.

**Otomatik optimizasyon (`src/device.js`):** ilk açılışta telefon ölçülür (çekirdek, RAM, WebGL2, kısa hız testi) ve
Güçlü / Orta / Zayıf profili seçilir. Güçlü: PS1 için daha net görüntü, geri sarma. Zayıf: kare atlama, WebGL1, sade arayüz
(bulanıklık ve hareketli ışık kapalı). Ayarlar'dan profil sabitlenebilir ya da telefon yeniden ölçülebilir.

## Bilinen sınırlar
- İlk sürüm: geniş bir telefon yelpazesinde henüz denenmedi — sorunları Issues'a yazabilirsin.
- PS1 oyunları büyük olduğu için uygulama depolamasında yer kaplar.
- Snes9x çekirdeğinin lisansı ticari kullanımı yasaklar; OmniPlay ücretsiz ve reklamsızdır.

## Lisans
GPL-3.0-or-later (masaüstü OmniPlay ile aynı). EmulatorJS GPL-3.0; her libretro çekirdeği kendi lisansıyla.
