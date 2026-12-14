# OmniPlay Mobil (Android) — v0.1.0

OmniPlay masaüstü emülatörünün Android sürümü. Oyun içermez; kullanıcı kendi oyun dosyalarını ekler.
Her şey cihazda kalır, uygulama internete veri göndermez.

## Desteklenen sistemler
| Sistem | Uzantılar | Çekirdek (libretro) |
|---|---|---|
| NES / Famicom | .nes .fds .unf .unif | FCEUmm |
| SNES | .sfc .smc | Snes9x |
| Game Boy / Color | .gb .gbc | Gambatte |
| Game Boy Advance | .gba | mGBA |
| Mega Drive, Master System, Game Gear | .md .gen .smd .sms .sg .gg | Genesis Plus GX |
| PC Engine | .pce | Mednafen PCE |
| PlayStation | .chd .pbp .cue .m3u | PCSX ReARMed (BIOS isteğe bağlı) |
| Arşiv | .zip .7z | eklerken sistem sorulur |

PS2 yalnızca masaüstünde (telefonda bu yolla çalışmaz).

## Özellikler
- Kütüphane: Kütüphane / Son oynananlar / Favoriler sekmeleri, arama, sistem filtresi, oynama süresi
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
npx cap sync android
cd android && gradlew.bat assembleDebug
```
Ortam: `JAVA_HOME=C:\Program Files\Android\openjdk\jdk-21.0.8`, `ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk`.
Yol "ö" içerdiği için `android/gradle.properties`'de `android.overridePathCheck=true` var.
Test APK'sı: `cikti\OmniPlay-Mobil-test.apk` (debug imzalı).

## Tasarım
Renkler `src/style.css` başındaki değişkenlerde, logo `src/logo.svg` (şimdilik geçici). Tasarımcının logosu ve
tasarımı gelince bu iki yer + Android simgesi (`android/app/src/main/res/mipmap-*`) güncellenecek.

## Yayın öncesi yapılacaklar
- Gerçek bir Android telefonda deneme (henüz yapılmadı)
- Tasarım + uygulama simgesi
- Sürüm imzası (release keystore) ve Play Store / GitHub Release
- Lisans kontrolü: Snes9x çekirdeğinin lisansı ticari kullanımı yasaklar. Uygulama ücretsiz ve reklamsız
  dağıtılırsa sorun yok; ücretli/reklamlı olacaksa SNES için başka çekirdek gerekir.

## Lisans
GPL-3.0-or-later (masaüstü OmniPlay ile aynı). EmulatorJS GPL-3.0; her libretro çekirdeği kendi lisansıyla.
