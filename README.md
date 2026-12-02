# Oyrus dnst — SlowDNS & DNSTT Tunnel (Android 12+ & Web/PWA)

Oyrus dnst adalah aplikasi **SlowDNS & DNSTT Tunnel** ringan dengan antarmuka modern terinspirasi HTTP Custom terbaru, mendukung kustomisasi server DNS (UDP/DoH/DoT + multi-DNS failover otomatis), routing penuh seluruh aplikasi Android (`dnstt-client` + `SSH` + `tun2socks hev-socks5-tunnel`), UDP Forwarder, Autentikasi Token keamanan, Auto-Reconnect hemat baterai di latar belakang, statistik real-time, log aktivitas lokal, serta ekspor/impor konfigurasi terenkripsi AES-256-GCM.

---

## Persyaratan Build

- **Android Minimum**: Android 12 (`minSdk = 31`, `targetSdk = 34`, `compileSdk = 34`)
- **Java / JDK**: JDK 17 (diperlukan untuk Android Gradle Plugin `8.7.3`)
- **Go**: Go `1.23` (untuk kompilasi `libdnstt.so` `arm64-v8a` dan `armeabi-v7a`)
- **Gradle**: Gradle `8.9`
- **Node.js**: Node.js `22+` (untuk mengompilasi antarmuka Web/React ke `dist/` dan server Express opsional)

---

## Build APK Android Otomatis via GitHub Actions

Repository ini sudah dilengkapi workflow **`.github/workflows/android.yml`**:

1. Push kode ke branch `main` (atau jalankan secara manual lewat tab **Actions -> workflow_dispatch**).
2. GitHub Actions otomatis:
   - Menginstal dependensi Node & mengompilasi web (`npm install --legacy-peer-deps && npm run lint && npm run build`).
   - Menyalin hasil build `dist/*` ke `app/src/main/assets/`.
   - Mengompilasi binary native `libdnstt.so` (`arm64-v8a` & `armeabi-v7a`) serta mengunduh `hev-socks5-tunnel.aar`.
   - Menyiapkan JDK 17 & Gradle 8.9, menandatangani APK Release (skema v1/v2/v3), dan memverifikasi manifest + alignment (`zipalign` & `apksigner`).
   - Mengunggah artefak **`Oyrus-dnst-v1.1.0-Android12`** (`Oyrus-dnst-v1.1.0-Android12.apk`).
3. Untuk menginstal di Android 14 (misalnya Samsung One UI 6): ekstrak file `.zip` hasil unduhan terlebih dahulu, pastikan izin **Instal aplikasi tidak dikenal** aktif untuk File Manager Anda, dan matikan sementara **Auto Blocker / Pemblokir Otomatis** di Pengaturan Keamanan jika diminta.

---

## Build Manual di Android Studio / Lokal

1. Bangun aset web terlebih dahulu:
   ```bash
   npm install
   npm run build
   rm -rf app/src/main/assets
   mkdir -p app/src/main/assets
   cp -r dist/* app/src/main/assets/
   rm -rf app/src/main/assets/assets/aistudio
   ```
2. Buka folder root proyek di **Android Studio** (gunakan JDK 17 di Gradle Settings), lalu klik **Build -> Build Bundle(s) / APK(s) -> Build APK(s)**.
   Atau via CLI (jika Gradle terpasang):
   ```bash
   ./gradlew assembleDebug
   ```

---

## Menjalankan Versi Web / Server Node.js

```bash
npm install
npm run lint
npm run build
npm start
```
Server Express akan berjalan pada `http://0.0.0.0:3000` dengan probe DNS nyata (`UDP`, `DoH`, `DoT`) serta dukungan PWA.
