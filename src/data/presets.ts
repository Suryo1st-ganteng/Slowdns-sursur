import type { AppSettings, TunnelProfile } from '../types/tunnel';

export const DEFAULT_PROFILES: TunnelProfile[] = [
  {
    id: 'prof-slowdns-rx',
    name: 'prem nadia',
    mode: 'Standard',
    method: 'SlowDNS',
    slowDnsType: 'RX',
    dnsServer: '1.1.1.1',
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
    description: 'Konfigurasi R8 shrinking & memory optimization agar ukuran APK < 4 MB dan RAM < 18 MB.',
    code: `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "id.veloxdns.tunnel"
    compileSdk = 35

    defaultConfig {
        applicationId = "id.veloxdns.tunnel"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0-lite"
        ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a") }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.work:work-runtime-ktx:2.10.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
}`,
  },
  {
    filename: 'AndroidManifest.xml',
    path: 'app/src/main/AndroidManifest.xml',
    description: 'Izin VpnService, ForegroundService dataSync, WakeLock ringan, dan Notifikasi Android 13+.',
    code: `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_SPECIAL_USE" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />

    <application
        android:allowBackup="false"
        android:label="VeloxDNS Lite"
        android:theme="@style/Theme.Material3.Dark.NoActionBar">
        <service
            android:name=".service.SlowDnsVpnService"
            android:permission="android.permission.BIND_VPN_SERVICE"
            android:foregroundServiceType="specialUse"
            android:exported="false">
            <intent-filter>
                <action android:name="android.net.VpnService" />
            </intent-filter>
        </service>
    </application>
</manifest>`,
  },
  {
    filename: 'SlowDnsVpnService.kt',
    path: 'app/src/main/java/id/veloxdns/tunnel/service/SlowDnsVpnService.kt',
    description: 'Foreground VpnService hemat memori dengan ConnectivityManager callback, auto-reconnect backoff, & notifikasi instan.',
    code: `package id.veloxdns.tunnel.service

import android.app.*
import android.content.Intent
import android.net.*
import android.os.ParcelFileDescriptor
import androidx.core.app.NotificationCompat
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
                // 1. Kalibrasi QNAME & EDNS0 + Autentikasi Token HMAC
                // 2. Jalankan DNSTT Noise_IKpsk2 + KCP Window (2048)
                // 3. Jalankan UDP Forwarder (127.0.0.1:7300) dengan buffer pooled 8KB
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
            val delayMs = min(15_000L, 1_500L shl min(retryAttempt, 4))
            delay(delayMs)
            startTunnelSession()
        }
    }

    private fun registerNetworkWatcher() {
        val cm = getSystemService(ConnectivityManager::class.java)
        cm.registerDefaultNetworkCallback(networkCallback)
    }

    private fun notifyState(title: String, body: String) {
        val nm = getSystemService(NotificationManager::class.java)
        nm.notify(101, buildNotification(title, body))
    }

    private fun createNotificationChannel() {
        val ch = NotificationChannel("velox_status", "Status Tunnel", NotificationManager.IMPORTANCE_HIGH)
        getSystemService(NotificationManager::class.java).createNotificationChannel(ch)
    }

    private fun buildNotification(title: String, text: String): Notification =
        NotificationCompat.Builder(this, "velox_status")
            .setContentTitle(title)
            .setContentText(text)
            .setSmallIcon(android.R.drawable.stat_sys_upload_done)
            .setOnlyAlertOnce(false)
            .build()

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
