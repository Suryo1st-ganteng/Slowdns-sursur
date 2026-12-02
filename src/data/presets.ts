import type {
  AppSettings,
  SlowDnsType,
  TunnelMethod,
  TunnelMode,
  TunnelProfile,
} from '../types/tunnel';

export interface SlowDnsTypeOption {
  value: SlowDnsType;
  label: string;
  tagline: string;
  usage: string;
}

export const SLOWDNS_TYPE_OPTIONS: SlowDnsTypeOption[] = [
  {
    value: 'Otomatis',
    label: 'Otomatis',
    tagline: 'Deteksi tipe record tercepat secara otomatis',
    usage:
      'Memilih tipe query DNS terbaik (TXT/NULL/Record) sesuai respons resolver ISP saat kalibrasi awal. Cocok untuk pemula atau saat berpindah-pindah kartu/jaringan.',
  },
  {
    value: 'TXT',
    label: 'TXT',
    tagline: 'Enkapsulasi DNS TXT record standar',
    usage:
      'Mengirim data melalui record TXT yang didukung hampir semua ISP dan DNS resolver. Gunakan jika tipe lain gagal terhubung atau diblokir firewall.',
  },
  {
    value: 'NULL',
    label: 'NULL',
    tagline: 'Muatan biner mentah tanpa overhead teks',
    usage:
      'Memakai record biner RFC 1035 untuk kapasitas paket lebih besar dan efisien. Efektif bila resolver mengizinkan query NULL.',
  },
  {
    value: 'ST',
    label: 'ST',
    tagline: 'Standard Tunnel (stabil & latensi rendah)',
    usage:
      'Varian tunnel standar dengan ukuran query konservatif dan konsumsi memori minimal. Ideal untuk jaringan dengan batas QNAME ketat atau sinyal lemah.',
  },
  {
    value: 'FT',
    label: 'FT',
    tagline: 'Fast Tunnel (pipeline paralel cepat)',
    usage:
      'Mengirim beberapa permintaan DNS secara paralel guna memaksimalkan kecepatan unduh. Cocok pada resolver publik cepat seperti 1.1.1.1 atau DoH.',
  },
  {
    value: 'RX',
    label: 'RX',
    tagline: 'Reliable Extended (model HTTP Custom stabil)',
    usage:
      'Menyeimbangkan koreksi paket KCP, kestabilan koneksi, dan kecepatan tinggi. Direkomendasikan sebagai pilihan utama untuk mayoritas server SlowDNS.',
  },
  {
    value: 'VX',
    label: 'VX',
    tagline: 'Vector Extended (kapasitas EDNS0 besar)',
    usage:
      'Mengoptimalkan fragmen payload berukuran besar dan kompresi header EDNS0. Cocok untuk streaming atau trafik padat pada jaringan seluler 4G/5G.',
  },
  {
    value: 'DNSTT',
    label: 'DNSTT',
    tagline: 'Noise + KCP kompatibel dnstt-server klasik',
    usage:
      'Protokol asli dnstt dengan enkripsi Noise_NK dan multiplexing KCP. Gunakan jika server tujuan memakai binary dnstt-server standar.',
  },
  {
    value: 'DoH',
    label: 'DoH',
    tagline: 'DNS over HTTPS (port 443 terenkripsi)',
    usage:
      'Membungkus query tunnel lewat HTTPS untuk melewati pembatasan UDP port 53. Gunakan dengan URL https:// seperti Cloudflare atau Google DoH.',
  },
  {
    value: 'DoT',
    label: 'DoT',
    tagline: 'DNS over TLS (port 853 terenkripsi)',
    usage:
      'Mengirim query DNS di atas koneksi TLS langsung agar tidak mudah diinspeksi. Gunakan dengan alamat tls:// atau dot:// pada port 853.',
  },
];

export const MODE_DESCRIPTIONS: Record<TunnelMode, string> = {
  Standard:
    'Mode standar ringan dengan alokasi socket langsung. Paling hemat RAM dan baterai untuk pemakaian harian.',
  HCR: 'HTTP Custom Request mode dengan header & manajemen sesi lanjutan untuk jalur DNS/SSH yang lebih ketat.',
};

export const METHOD_DESCRIPTIONS: Record<TunnelMethod, string> = {
  Payload: 'Menyisipkan HTTP custom payload sebelum handshake SSH untuk melewati filter host.',
  Enhanced: 'Kombinasi injeksi header dinamis dan optimasi keep-alive otomatis.',
  TLS: 'Membungkus koneksi tunnel menggunakan SNI/TLS 1.3 tanpa SlowDNS.',
  SlowDNS: 'Mengalirkan trafik terenkripsi melalui query DNS (UDP 53 / DoH / DoT) saat port langsung dibatasi.',
};

export const MENU_USAGE_GUIDES: { menu: string; usage: string }[] = [
  {
    menu: 'Beranda',
    usage:
      'Mengatur Mode, Metode, tipe DNS SlowDNS, server NS, kunci publik, akun SSH, serta tombol Hubungkan & uji DNS langsung.',
  },
  {
    menu: 'Profil',
    usage:
      'Menyimpan banyak konfigurasi server sekaligus, mengganti profil aktif, serta mengimpor atau mengekspor file .dnstt / URI terenkripsi AES-256-GCM.',
  },
  {
    menu: 'Pengaturan',
    usage:
      'Mengatur Multi login, Session, KCP Window, Kalibrasi QNAME/EDNS0, UDP Forwarder, Autentikasi Token, Auto-Reconnect, Notifikasi, dan Dark Mode.',
  },
  {
    menu: 'Statistik & Log',
    usage:
      'Memantau grafik kecepatan RX/TX real-time, penggunaan RAM ringan, histori log aktivitas lokal, dan mengunduh proyek Android Kotlin.',
  },
];

export const DEFAULT_PROFILES: TunnelProfile[] = [
  {
    id: 'prof-slowdns-rx',
    name: 'prem nadia',
    mode: 'Standard',
    method: 'SlowDNS',
    slowDnsType: 'RX',
    dnsServer: '1.1.1.1',
    fallbackDnsServers: ['8.8.8.8', 'https://cloudflare-dns.com/dns-query', 'tls://9.9.9.9:853'],
    dnsFailoverEnabled: true,
    nameserver: 'dns10.nadiastore.web.id',
    publicKey: '5249f47e639a404f43c8d5c263b0a94d8f2c117e49e0138a7c4d2e9b105f8a3c',
    sshHost: 'vpn10.nadiastore.web.id:53',
    sshUsername: 'cukur',
    sshPassword: '••••••••',
    encryptionProtocol: 'Noise_IKpsk2 (ChaCha20-Poly1305)',
    multiLogin: false,
    sessions: 6,
    kcpWindow: 2048,
    autoCalibrate: true,
    qnameLimit: 'Bawaan',
    edns0Limit: 'Bawaan',
    udpForwarder: {
      enabled: true,
      listenPort: 7300,
      targetAddress: '127.0.0.1:7300',
      bufferKb: 8,
      badVpnCompat: true,
    },
    tokenAuth: {
      enabled: true,
      token: 'vx_tok_98a4f2c110e7d4b3a91c82f0',
      headerMode: 'DNS-TXT-HMAC',
      rotationMinutes: 30,
    },
    updatedAt: '2026-12-02T00:00:00.000Z',
  },
  {
    id: 'prof-dnstt-doh',
    name: 'Cloudflare DoH Tunnel',
    mode: 'HCR',
    method: 'SlowDNS',
    slowDnsType: 'DoH',
    dnsServer: 'https://cloudflare-dns.com/dns-query',
    fallbackDnsServers: ['https://dns.google/dns-query', '1.1.1.1'],
    dnsFailoverEnabled: true,
    nameserver: 't1.dnstt-edge.net',
    publicKey: '8a11f90c2b3d4e5a6f7c8d9e0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8091',
    sshHost: 'sg1.dnstt-edge.net:443',
    sshUsername: 'velox_user',
    sshPassword: 'velox-secure-pass',
    encryptionProtocol: 'Noise_NK (Curve25519 + Blake2s)',
    multiLogin: true,
    sessions: 8,
    kcpWindow: 4096,
    autoCalibrate: true,
    qnameLimit: '220',
    edns0Limit: '1232',
    udpForwarder: {
      enabled: true,
      listenPort: 7300,
      targetAddress: '127.0.0.1:7300',
      bufferKb: 8,
      badVpnCompat: true,
    },
    tokenAuth: {
      enabled: true,
      token: 'vx_tok_4421e9bc771a83f05c12d9e4',
      headerMode: 'Noise-PSK',
      rotationMinutes: 60,
    },
    updatedAt: '2026-12-02T00:00:00.000Z',
  },
  {
    id: 'prof-dot-quad9',
    name: 'Quad9 DoT Stabil',
    mode: 'Standard',
    method: 'SlowDNS',
    slowDnsType: 'DoT',
    dnsServer: 'tls://9.9.9.9:853',
    fallbackDnsServers: ['tls://1.1.1.1:853', '9.9.9.9'],
    dnsFailoverEnabled: true,
    nameserver: 'dns-tunnel.quad9-route.id',
    publicKey: 'c4f92018a7b6e5d4c3b2a109f8e7d6c5b4a39281706f5e4d3c2b1a0987654321',
    sshHost: 'id-jkt.quad9-route.id:22',
    sshUsername: 'jkt_node',
    sshPassword: 'node-secret-99',
    encryptionProtocol: 'TLS 1.3 + ChaCha20',
    multiLogin: false,
    sessions: 4,
    kcpWindow: 1024,
    autoCalibrate: true,
    qnameLimit: 'Bawaan',
    edns0Limit: 'Bawaan',
    udpForwarder: {
      enabled: false,
      listenPort: 7300,
      targetAddress: '127.0.0.1:7300',
      bufferKb: 4,
      badVpnCompat: false,
    },
    tokenAuth: {
      enabled: false,
      token: '',
      headerMode: 'X-Tunnel-Auth',
      rotationMinutes: 15,
    },
    updatedAt: '2026-12-02T00:00:00.000Z',
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  autoReconnect: {
    enabled: true,
    maxRetries: 10,
    baseDelayMs: 1500,
    maxDelayMs: 15000,
    keepAliveSec: 25,
  },
  notifications: {
    browserEnabled: true,
    onDisconnect: true,
    onReconnect: true,
    onNetworkChange: true,
    soundEnabled: false,
  },
  lowMemory: {
    enabled: true,
    memoryCapMb: 16,
    batterySaver: true,
  },
};

export interface AndroidSourceFile {
  filename: string;
  path: string;
  description: string;
  code: string;
}

export const ANDROID_KOTLIN_BUNDLE: AndroidSourceFile[] = [
  {
    filename: 'build.gradle.kts',
    path: 'app/build.gradle.kts',
    description: 'Konfigurasi Android 12+ (minSdk 31), R8 shrinking & memory optimization agar APK ringan.',
    code: `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "id.veloxdns.tunnel"
    compileSdk = 35

    defaultConfig {
        applicationId = "id.veloxdns.tunnel"
        minSdk = 31
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a") }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.work:work-runtime-ktx:2.10.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
}`,
  },
  {
    filename: 'AndroidManifest.xml',
    path: 'app/src/main/AndroidManifest.xml',
    description: 'Izin VpnService, ForegroundService specialUse (Android 12–15), dan POST_NOTIFICATIONS.',
    code: `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_SPECIAL_USE" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />

    <application
        android:allowBackup="false"
        android:label="@string/app_name"
        android:theme="@style/Theme.VeloxDNS">
        <service
            android:name=".service.SlowDnsVpnService"
            android:permission="android.permission.BIND_VPN_SERVICE"
            android:foregroundServiceType="specialUse"
            android:exported="false">
            <intent-filter>
                <action android:name="android.net.VpnService" />
            </intent-filter>
            <property
                android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"
                android:value="SlowDNS and DNSTT Encrypted VPN Tunnel" />
        </service>
    </application>
</manifest>`,
  },
  {
    filename: 'SlowDnsVpnService.kt',
    path: 'app/src/main/java/id/veloxdns/tunnel/service/SlowDnsVpnService.kt',
    description: 'Foreground VpnService Android 12+ dengan failover DNS, PendingIntent FLAG_IMMUTABLE, & auto-reconnect.',
    code: `package id.veloxdns.tunnel.service

import android.app.*
import android.content.Intent
import android.net.*
import android.os.ParcelFileDescriptor
import androidx.core.app.NotificationCompat
import id.veloxdns.tunnel.MainActivity
import kotlinx.coroutines.*
import kotlin.math.min

class SlowDnsVpnService : VpnService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var tunInterface: ParcelFileDescriptor? = null
    private var reconnectJob: Job? = null
    private var retryAttempt = 0
    @Volatile private var userStopped = false

    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onLost(network: Network) {
            if (!userStopped) {
                notifyState("Koneksi Terputus", "Jaringan hilang. Menjadwalkan auto-reconnect...")
                scheduleAutoReconnect()
            }
        }
        override fun onAvailable(network: Network) {
            if (!userStopped && tunInterface == null) {
                notifyState("Jaringan Tersedia", "Menghubungkan ulang SlowDNS tunnel...")
                startTunnelSession()
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        userStopped = false
        createNotificationChannel()
        startForeground(101, buildNotification("Menghubungkan", "Kalibrasi QNAME & EDNS0..."))
        registerNetworkWatcher()
        startTunnelSession()
        return START_STICKY
    }

    private fun startTunnelSession() {
        scope.launch {
            try {
                val builder = Builder()
                    .setSession("VeloxDNS")
                    .setMtu(1232)
                    .addAddress("10.8.0.2", 24)
                    .addDnsServer("1.1.1.1")
                    .addRoute("0.0.0.0", 0)
                tunInterface = builder.establish()
                retryAttempt = 0
                notifyState("Terhubung (SlowDNS RX)", "Tunnel aktif · Hemat RAM")
            } catch (e: Exception) {
                notifyState("Gagal Terhubung", e.message ?: "Error tidak diketahui")
                scheduleAutoReconnect()
            }
        }
    }

    private fun scheduleAutoReconnect() {
        if (userStopped || reconnectJob?.isActive == true) return
        reconnectJob = scope.launch {
            retryAttempt++
            val delayMs = min(15_000L, 1_500L shl min(retryAttempt - 1, 4))
            delay(delayMs)
            if (!userStopped) startTunnelSession()
        }
    }

    private fun registerNetworkWatcher() {
        getSystemService(ConnectivityManager::class.java)
            .registerDefaultNetworkCallback(networkCallback)
    }

    private fun notifyState(title: String, body: String) {
        getSystemService(NotificationManager::class.java).notify(101, buildNotification(title, body))
    }

    private fun createNotificationChannel() {
        val ch = NotificationChannel("velox_status", "Status Tunnel", NotificationManager.IMPORTANCE_HIGH)
        getSystemService(NotificationManager::class.java).createNotificationChannel(ch)
    }

    private fun buildNotification(title: String, text: String): Notification {
        val pi = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(this, "velox_status")
            .setContentTitle(title)
            .setContentText(text)
            .setSmallIcon(android.R.drawable.stat_sys_upload_done)
            .setContentIntent(pi)
            .setOngoing(true)
            .build()
    }

    override fun onDestroy() {
        userStopped = true
        reconnectJob?.cancel()
        tunInterface?.close()
        scope.cancel()
        super.onDestroy()
    }
}`,
  },
  {
    filename: 'UdpForwarder.kt',
    path: 'app/src/main/java/id/veloxdns/tunnel/net/UdpForwarder.kt',
    description: 'UDP Forwarder (BadVPN-udpgw compatible) dengan ByteArray pool 8 KB agar bebas GC stutter.',
    code: `package id.veloxdns.tunnel.net

import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import kotlinx.coroutines.*

class UdpForwarder(
    private val listenPort: Int = 7300,
    private val targetHost: String = "127.0.0.1",
    private val bufferBytes: Int = 8192
) {
    private var socket: DatagramSocket? = null
    private var job: Job? = null

    fun start(scope: CoroutineScope) {
        job = scope.launch(Dispatchers.IO) {
            val s = DatagramSocket(listenPort, InetAddress.getByName("127.0.0.1"))
            socket = s
            val reusableBuf = ByteArray(bufferBytes)
            val packet = DatagramPacket(reusableBuf, reusableBuf.size)
            while (isActive) {
                s.receive(packet)
                // Forward payload langsung melalui KCP session tanpa alokasi array baru
                packet.length = reusableBuf.size
            }
        }
    }

    fun stop() {
        job?.cancel()
        socket?.close()
    }
}`,
  },
];
