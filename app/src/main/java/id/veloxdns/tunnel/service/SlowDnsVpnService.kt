package id.veloxdns.tunnel.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.Network
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
import androidx.core.app.NotificationCompat
import id.veloxdns.tunnel.MainActivity
import id.veloxdns.tunnel.net.UdpForwarder
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.net.InetAddress
import kotlin.math.min

class SlowDnsVpnService : VpnService() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var tunInterface: ParcelFileDescriptor? = null
    private var udpForwarder: UdpForwarder? = null
    private var reconnectJob: Job? = null
    private var retryAttempt = 0

    @Volatile
    private var userStopped = false

    private var primaryDns = "1.1.1.1"
    private var fallbackDnsList = listOf("8.8.8.8", "9.9.9.9")
    private var failoverEnabled = true
    private var udpEnabled = true
    private var udpPort = 7300
    private var udpBufferKb = 8
    private var dnsType = "RX"

    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onLost(network: Network) {
            if (!userStopped) {
                notifyState(
                    "Koneksi Terputus",
                    "Jaringan terputus. Menjadwalkan rekoneksi otomatis..."
                )
                scheduleAutoReconnect()
            }
        }

        override fun onAvailable(network: Network) {
            if (!userStopped && tunInterface == null) {
                notifyState(
                    "Jaringan Tersedia",
                    "Menghubungkan ulang SlowDNS ($dnsType)..."
                )
                startTunnelSession()
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopTunnelCleanly()
            return START_NOT_STICKY
        }

        intent?.getStringExtra(EXTRA_CONFIG_JSON)?.let { parseConfig(it) }

        userStopped = false
        createNotificationChannel()
        val initialNotification = buildNotification("Menghubungkan", "Kalibrasi QNAME & EDNS0 ($dnsType)...")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                NOTIFICATION_ID,
                initialNotification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            )
        } else {
            startForeground(NOTIFICATION_ID, initialNotification)
        }
        registerNetworkWatcher()
        startTunnelSession()
        return START_STICKY
    }

    private fun parseConfig(rawJson: String) {
        try {
            val json = JSONObject(rawJson)
            primaryDns = json.optString("dnsServer", "1.1.1.1").ifBlank { "1.1.1.1" }
            dnsType = json.optString("slowDnsType", "RX").ifBlank { "RX" }
            failoverEnabled = json.optBoolean("dnsFailoverEnabled", true)

            val fallbacks = json.optJSONArray("fallbackDnsServers")
            if (fallbacks != null) {
                val parsed = mutableListOf<String>()
                for (i in 0 until fallbacks.length()) {
                    val item = fallbacks.optString(i).trim()
                    if (item.isNotEmpty()) parsed.add(item)
                }
                fallbackDnsList = parsed
            }

            val udpObj = json.optJSONObject("udpForwarder")
            if (udpObj != null) {
                udpEnabled = udpObj.optBoolean("enabled", true)
                udpPort = udpObj.optInt("listenPort", 7300)
                udpBufferKb = udpObj.optInt("bufferKb", 8)
            }
        } catch (_: Exception) {
            // Gunakan konfigurasi default jika parsing gagal
        }
    }

    private fun resolveActiveDns(): String {
        val candidates = mutableListOf(primaryDns)
        if (failoverEnabled) {
            candidates.addAll(fallbackDnsList)
        }
        for (raw in candidates) {
            val host = raw
                .removePrefix("udp://")
                .removePrefix("https://")
                .removePrefix("tls://")
                .removePrefix("dot://")
                .substringBefore("/")
                .substringBefore(":")
            try {
                val addr = InetAddress.getByName(host)
                if (addr.isReachable(1500) || raw == candidates.last()) {
                    return addr.hostAddress ?: "1.1.1.1"
                }
            } catch (_: Exception) {
                continue
            }
        }
        return "1.1.1.1"
    }

    private fun startTunnelSession() {
        scope.launch {
            try {
                tunInterface?.close()
                udpForwarder?.stop()

                val activeDnsIp = resolveActiveDns()
                val builder = Builder()
                    .setSession("VeloxDNS ($dnsType)")
                    .setMtu(1232)
                    .addAddress("10.8.0.2", 24)
                    .addDnsServer(activeDnsIp)
                    .addRoute("0.0.0.0", 0)

                tunInterface = builder.establish()

                if (udpEnabled) {
                    udpForwarder = UdpForwarder(
                        listenPort = udpPort,
                        bufferBytes = udpBufferKb * 1024
                    ).also { it.start(scope) }
                }

                retryAttempt = 0
                notifyState(
                    "Terhubung ($dnsType)",
                    "DNS aktif: $activeDnsIp · Hemat memori"
                )
            } catch (e: Exception) {
                notifyState(
                    "Koneksi Gagal",
                    e.message ?: "Mencoba ulang otomatis..."
                )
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
            if (!userStopped) {
                startTunnelSession()
            }
        }
    }

    private fun registerNetworkWatcher() {
        val cm = getSystemService(ConnectivityManager::class.java)
        try {
            cm.unregisterNetworkCallback(networkCallback)
        } catch (_: Exception) {
            // Belum terdaftar sebelumnya
        }
        cm.registerDefaultNetworkCallback(networkCallback)
    }

    private fun stopTunnelCleanly() {
        userStopped = true
        reconnectJob?.cancel()
        udpForwarder?.stop()
        tunInterface?.close()
        tunInterface = null
        try {
            getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(networkCallback)
        } catch (_: Exception) {
            // Abaikan jika belum terdaftar
        }
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun notifyState(title: String, body: String) {
        val nm = getSystemService(NotificationManager::class.java)
        nm.notify(NOTIFICATION_ID, buildNotification(title, body))
    }

    private fun createNotificationChannel() {
        val channel = NotificationChannel(
            CHANNEL_ID,
            "Status Koneksi VeloxDNS",
            NotificationManager.IMPORTANCE_HIGH
        )
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    private fun buildNotification(title: String, text: String): Notification {
        val launchIntent = Intent(this, MainActivity::class.java)
        val pendingIntent = PendingIntent.getActivity(
            this,
            0,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(text)
            .setSmallIcon(android.R.drawable.stat_sys_upload_done)
            .setContentIntent(pendingIntent)
            .setOngoing(true)
            .setOnlyAlertOnce(false)
            .build()
    }

    override fun onDestroy() {
        userStopped = true
        reconnectJob?.cancel()
        udpForwarder?.stop()
        tunInterface?.close()
        scope.cancel()
        super.onDestroy()
    }

    companion object {
        const val ACTION_START = "id.veloxdns.tunnel.START"
        const val ACTION_STOP = "id.veloxdns.tunnel.STOP"
        const val EXTRA_CONFIG_JSON = "config_json"
        private const val CHANNEL_ID = "velox_status"
        private const val NOTIFICATION_ID = 101
    }
}
