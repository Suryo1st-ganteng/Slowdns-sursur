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
import com.jcraft.jsch.JSch
import com.jcraft.jsch.Session
import hev.htproxy.TProxyService
import id.veloxdns.tunnel.MainActivity
import id.veloxdns.tunnel.net.LocalSocks5Server
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.net.InetSocketAddress
import java.net.Socket
import java.util.Properties
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.min

class SlowDnsVpnService : VpnService() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var tunInterface: ParcelFileDescriptor? = null
    private var dnsttProcess: Process? = null
    private var sshSession: Session? = null
    private var socks5Server: LocalSocks5Server? = null
    private var connectJob: Job? = null
    private var monitorJob: Job? = null
    private var reconnectJob: Job? = null
    private var retryAttempt = 0

    @Volatile
    private var userStopped = false

    private var profileName = "Oyrus dnst"
    private var method = "SlowDNS"
    private var primaryDns = "1.1.1.1"
    private var fallbackDnsList = listOf("8.8.8.8", "https://cloudflare-dns.com/dns-query")
    private var failoverEnabled = true
    private var nameserver = ""
    private var publicKey = ""
    private var sshHost = "127.0.0.1:22"
    private var sshUsername = ""
    private var sshPassword = ""
    private var udpEnabled = true
    private var dnsType = "RX"

    private val lastDnsttError = AtomicReference("")

    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onLost(network: Network) {
            if (!userStopped) {
                updateSnapshot(
                    state = "reconnecting",
                    detail = "Jaringan seluler/Wi-Fi terputus. Menjadwalkan rekoneksi...",
                    activeDns = snapshot.activeDns
                )
                notifyState(
                    "Koneksi Terputus",
                    "Jaringan terputus. Menjadwalkan rekoneksi otomatis..."
                )
                scheduleAutoReconnect()
            }
        }

        override fun onAvailable(network: Network) {
            if (!userStopped && tunInterface == null && connectJob?.isActive != true) {
                notifyState(
                    "Jaringan Tersedia",
                    "Menghubungkan ulang Oyrus dnst ($dnsType)..."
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
        val initialNotification = buildNotification("Oyrus dnst — Menghubungkan", "Menyiapkan tunnel $dnsType...")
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
            profileName = json.optString("name", "Oyrus dnst").ifBlank { "Oyrus dnst" }
            method = json.optString("method", "SlowDNS").ifBlank { "SlowDNS" }
            primaryDns = json.optString("dnsServer", "").trim()
            dnsType = json.optString("slowDnsType", "RX").ifBlank { "RX" }
            failoverEnabled = json.optBoolean("dnsFailoverEnabled", true)
            nameserver = json.optString("nameserver", "").trim()
            publicKey = json.optString("publicKey", "").trim()
            sshHost = json.optString("sshHost", "").trim()
            sshUsername = json.optString("sshUsername", "").trim()
            sshPassword = json.optString("sshPassword", "")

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
            }
        } catch (_: Exception) {
        }
    }

    private fun teardownPipelineOnly() {
        monitorJob?.cancel()
        monitorJob = null
        try {
            TProxyService.TProxyStopService()
        } catch (_: Exception) {
        }
        try {
            tunInterface?.close()
        } catch (_: Exception) {
        }
        tunInterface = null

        try {
            socks5Server?.stop()
        } catch (_: Exception) {
        }
        socks5Server = null

        try {
            sshSession?.disconnect()
        } catch (_: Exception) {
        }
        sshSession = null

        try {
            dnsttProcess?.destroyForcibly()
        } catch (_: Exception) {
        }
        dnsttProcess = null
    }

    private fun startTunnelSession() {
        connectJob?.cancel()
        connectJob = scope.launch {
            try {
                teardownPipelineOnly()

                val dnsCandidates = buildList {
                    if (primaryDns.isNotEmpty()) add(primaryDns)
                    if (failoverEnabled) {
                        fallbackDnsList.forEach { fb ->
                            if (fb.isNotBlank() && fb != primaryDns) add(fb)
                        }
                    }
                    if (isEmpty()) add("1.1.1.1")
                }

                if (sshUsername.isBlank()) {
                    throw IllegalStateException("Username SSH belum diisi pada profil.")
                }

                val isSlowDns = method.equals("SlowDNS", ignoreCase = true)
                if (isSlowDns) {
                    if (nameserver.isBlank()) {
                        throw IllegalStateException("Nameserver (NS) SlowDNS belum diisi.")
                    }
                    if (!Regex("^[0-9a-fA-F]{32,128}$").matches(publicKey)) {
                        throw IllegalStateException("Public Key SlowDNS harus berupa hex 32-128 karakter.")
                    }
                }

                var connectedSession: Session? = null
                var usedDns = dnsCandidates.first()
                var usedFailover = false
                var lastErr: Exception? = null

                if (isSlowDns) {
                    val dnsttBin = File(applicationInfo.nativeLibraryDir, "libdnstt.so")
                    if (!dnsttBin.exists()) {
                        throw IllegalStateException("Binary libdnstt.so tidak ditemukan di ${applicationInfo.nativeLibraryDir}")
                    }

                    for ((idx, candidateDns) in dnsCandidates.withIndex()) {
                        if (userStopped || !isActive) return@launch
                        updateSnapshot(
                            state = "connecting",
                            detail = "Menghubungkan dnstt + SSH via $candidateDns...",
                            activeDns = candidateDns
                        )
                        notifyState("Oyrus dnst — Menghubungkan", "SlowDNS ($dnsType) via $candidateDns...")

                        try {
                            val proc = launchDnsttProcess(dnsttBin, candidateDns)
                            dnsttProcess = proc
                            waitForLocalPort(DNSTT_LOCAL_PORT, proc)

                            val session = connectSshSession("127.0.0.1", DNSTT_LOCAL_PORT)
                            connectedSession = session
                            usedDns = candidateDns
                            usedFailover = idx > 0
                            break
                        } catch (e: Exception) {
                            lastErr = e
                            try {
                                dnsttProcess?.destroyForcibly()
                            } catch (_: Exception) {
                            }
                            dnsttProcess = null
                        }
                    }
                } else {
                    val (host, port) = parseHostPort(sshHost, 22)
                    if (host.isBlank()) {
                        throw IllegalStateException("SSH Host:Port belum diisi.")
                    }
                    updateSnapshot(
                        state = "connecting",
                        detail = "Menghubungkan SSH ke $host:$port...",
                        activeDns = usedDns
                    )
                    connectedSession = connectSshSession(host, port)
                }

                val activeSession = connectedSession
                    ?: throw (lastErr ?: IllegalStateException("Gagal terhubung ke server SlowDNS/SSH."))

                if (userStopped || !isActive) {
                    activeSession.disconnect()
                    return@launch
                }

                sshSession = activeSession

                val socks5 = LocalSocks5Server(
                    listenPort = SOCKS5_PORT,
                    sshSession = activeSession,
                    udpRelayEnabled = udpEnabled
                )
                socks5.start()
                socks5Server = socks5

                val tproxyYaml = writeTProxyConfig()

                // Kecualikan aplikasi Oyrus dnst sendiri agar libdnstt.so & JSch TIDAK looping masuk tun0!
                val builder = Builder()
                    .setSession("Oyrus dnst ($dnsType)")
                    .setMtu(1500)
                    .addAddress("198.18.0.1", 24)
                    .addDnsServer("1.1.1.1")
                    .addDnsServer("8.8.8.8")
                    .addRoute("0.0.0.0", 0)
                    .addDisallowedApplication(packageName)

                val pfd = builder.establish()
                    ?: throw IllegalStateException("Izin VpnService ditolak atau dibatalkan oleh sistem Android.")
                tunInterface = pfd

                // Jalankan mesin tun2socks hev-socks5-tunnel pada file descriptor tun0
                TProxyService.TProxyStartService(tproxyYaml.absolutePath, pfd.fd)

                retryAttempt = 0
                val statusDetail = if (usedFailover) {
                    "Failover aktif · $usedDns · Semua aplikasi terhubung"
                } else {
                    "DNS aktif: $usedDns · Semua aplikasi terhubung"
                }

                updateSnapshot(
                    state = "connected",
                    detail = statusDetail,
                    activeDns = usedDns,
                    failover = usedFailover
                )
                notifyState(
                    "Oyrus dnst Terhubung ($dnsType)",
                    statusDetail
                )

                startMonitorLoop(socks5, activeSession, usedDns, usedFailover)
            } catch (e: Exception) {
                teardownPipelineOnly()
                val errMsg = e.message ?: "Gagal membangun koneksi VPN tunnel."
                updateSnapshot(
                    state = "error",
                    detail = errMsg,
                    activeDns = primaryDns.ifBlank { "1.1.1.1" }
                )
                notifyState("Oyrus dnst Gagal", errMsg)
                if (!userStopped) {
                    scheduleAutoReconnect()
                }
            }
        }
    }

    private fun startMonitorLoop(
        socks5: LocalSocks5Server,
        session: Session,
        usedDns: String,
        usedFailover: Boolean
    ) {
        monitorJob?.cancel()
        monitorJob = scope.launch {
            while (isActive && !userStopped) {
                if (!session.isConnected) {
                    updateSnapshot(
                        state = "reconnecting",
                        detail = "Sesi SSH terputus. Menghubungkan ulang...",
                        activeDns = usedDns,
                        failover = usedFailover,
                        rxBytes = socks5.rxBytes.get(),
                        txBytes = socks5.txBytes.get()
                    )
                    notifyState("Koneksi Terputus", "Sesi SSH terputus. Rekoneksi otomatis...")
                    scheduleAutoReconnect()
                    break
                }
                updateSnapshot(
                    state = "connected",
                    detail = "Terhubung via $usedDns ($profileName)",
                    activeDns = usedDns,
                    failover = usedFailover,
                    rxBytes = socks5.rxBytes.get(),
                    txBytes = socks5.txBytes.get()
                )
                delay(1_000)
            }
        }
    }

    private fun launchDnsttProcess(dnsttBin: File, dnsCandidate: String): Process {
        lastDnsttError.set("")
        val args = mutableListOf(dnsttBin.absolutePath)
        val trimmed = dnsCandidate.trim()
        when {
            trimmed.startsWith("https://", ignoreCase = true) -> {
                args.add("-doh")
                args.add(trimmed)
            }
            trimmed.startsWith("tls://", ignoreCase = true) ||
                trimmed.startsWith("dot://", ignoreCase = true) ||
                dnsType.equals("DoT", ignoreCase = true) -> {
                val clean = trimmed
                    .removePrefix("tls://")
                    .removePrefix("dot://")
                    .substringBefore("/")
                val hostPort = if (clean.contains(":")) clean else "$clean:853"
                args.add("-dot")
                args.add(hostPort)
            }
            else -> {
                val clean = trimmed
                    .removePrefix("udp://")
                    .substringBefore("/")
                val hostPort = if (clean.contains(":")) clean else "$clean:53"
                args.add("-udp")
                args.add(hostPort)
            }
        }
        args.add("-pubkey")
        args.add(publicKey)
        args.add(nameserver)
        args.add("127.0.0.1:$DNSTT_LOCAL_PORT")

        val proc = ProcessBuilder(args)
            .redirectErrorStream(true)
            .start()

        scope.launch {
            try {
                BufferedReader(InputStreamReader(proc.inputStream)).use { reader ->
                    var line: String?
                    while (reader.readLine().also { line = it } != null) {
                        val l = line?.trim().orEmpty()
                        if (l.isNotEmpty()) {
                            lastDnsttError.set(l)
                        }
                    }
                }
            } catch (_: Exception) {
            }
        }
        return proc
    }

    private suspend fun waitForLocalPort(port: Int, proc: Process) {
        for (attempt in 0 until 25) {
            if (!proc.isAlive) {
                val err = lastDnsttError.get().ifBlank { "dnstt-client berhenti sebelum siap." }
                throw IllegalStateException(err)
            }
            try {
                Socket().use { s ->
                    s.connect(InetSocketAddress("127.0.0.1", port), 200)
                }
                return
            } catch (_: Exception) {
                delay(150)
            }
        }
        throw IllegalStateException("Timeout menunggu dnstt-client pada 127.0.0.1:$port")
    }

    private fun connectSshSession(host: String, port: Int): Session {
        val jsch = JSch()
        val session = jsch.getSession(sshUsername, host, port)
        session.setPassword(sshPassword)
        val cfg = Properties().apply {
            put("StrictHostKeyChecking", "no")
            put("PreferredAuthentications", "password,keyboard-interactive")
            put("Compression", "no")
        }
        session.setConfig(cfg)
        session.serverAliveInterval = 25_000
        session.serverAliveCountMax = 3
        session.connect(15_000)
        return session
    }

    private fun parseHostPort(raw: String, defaultPort: Int): Pair<String, Int> {
        val cleaned = raw.trim().substringBefore("/")
        if (cleaned.isEmpty()) return "" to defaultPort
        val colonIdx = cleaned.lastIndexOf(':')
        if (colonIdx > 0 && colonIdx < cleaned.length - 1) {
            val h = cleaned.substring(0, colonIdx).trim()
            val p = cleaned.substring(colonIdx + 1).trim().toIntOrNull() ?: defaultPort
            return h to p
        }
        return cleaned to defaultPort
    }

    private fun writeTProxyConfig(): File {
        val cfgFile = File(cacheDir, "hev-socks5-tunnel.yml")
        val content = """
            tunnel:
              name: tun0
              mtu: 1500
              multi-queue: false
              ipv4: 198.18.0.1
            socks5:
              port: $SOCKS5_PORT
              address: 127.0.0.1
              udp: 'udp'
            misc:
              task-stack-size: 81920
              connect-timeout: 10000
              read-write-timeout: 60000
        """.trimIndent()
        cfgFile.writeText(content)
        return cfgFile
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
        }
        cm.registerDefaultNetworkCallback(networkCallback)
    }

    private fun stopTunnelCleanly() {
        userStopped = true
        reconnectJob?.cancel()
        connectJob?.cancel()
        teardownPipelineOnly()
        updateSnapshot(state = "disconnected", detail = "Tunnel dihentikan oleh pengguna", activeDns = primaryDns)
        try {
            getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(networkCallback)
        } catch (_: Exception) {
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
            "Status Koneksi Oyrus dnst",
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

    override fun onRevoke() {
        stopTunnelCleanly()
        super.onRevoke()
    }

    override fun onDestroy() {
        userStopped = true
        reconnectJob?.cancel()
        connectJob?.cancel()
        teardownPipelineOnly()
        updateSnapshot(state = "disconnected", detail = "Layanan VPN dihentikan", activeDns = primaryDns)
        scope.cancel()
        super.onDestroy()
    }

    data class StatusSnapshot(
        val state: String = "disconnected",
        val detail: String = "",
        val activeDns: String = "",
        val failover: Boolean = false,
        val rxBytes: Long = 0L,
        val txBytes: Long = 0L
    ) {
        fun toJson(): String {
            return JSONObject().apply {
                put("state", state)
                put("detail", detail)
                put("activeDns", activeDns)
                put("failover", failover)
                put("rxBytes", rxBytes)
                put("txBytes", txBytes)
            }.toString()
        }
    }

    companion object {
        const val ACTION_START = "id.oyrus.dnst.START"
        const val ACTION_STOP = "id.oyrus.dnst.STOP"
        const val EXTRA_CONFIG_JSON = "config_json"
        private const val CHANNEL_ID = "oyrus_dnst_status"
        private const val NOTIFICATION_ID = 101
        private const val DNSTT_LOCAL_PORT = 17000
        private const val SOCKS5_PORT = 10808

        @Volatile
        var snapshot: StatusSnapshot = StatusSnapshot()
            private set

        fun updateSnapshot(
            state: String,
            detail: String,
            activeDns: String,
            failover: Boolean = false,
            rxBytes: Long = snapshot.rxBytes,
            txBytes: Long = snapshot.txBytes
        ) {
            snapshot = StatusSnapshot(
                state = state,
                detail = detail,
                activeDns = activeDns,
                failover = failover,
                rxBytes = rxBytes,
                txBytes = txBytes
            )
        }
    }
}
