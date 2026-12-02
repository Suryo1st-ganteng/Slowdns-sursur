package id.veloxdns.tunnel.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.IpPrefix
import android.net.Network
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
import androidx.core.app.NotificationCompat
import com.jcraft.jsch.JSch
import com.jcraft.jsch.Logger
import com.jcraft.jsch.Session
import com.jcraft.jsch.UIKeyboardInteractive
import com.jcraft.jsch.UserInfo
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
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.util.Properties
import java.util.concurrent.atomic.AtomicLong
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
    private var sessions = 6

    private val lastDnsttError = AtomicReference("")

    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onLost(network: Network) {
            if (!userStopped) {
                appendNativeLog("warning", "Auto-Reconnect", "Jaringan seluler/Wi-Fi terputus. Menjadwalkan rekoneksi...")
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
                appendNativeLog("info", "Auto-Reconnect", "Jaringan tersedia kembali. Menghubungkan ulang Oyrus dnst ($dnsType)...")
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
            profileName = json.optString("name", "Oyrus dnst").trim().ifBlank { "Oyrus dnst" }
            method = json.optString("method", "SlowDNS").trim().ifBlank { "SlowDNS" }
            primaryDns = json.optString("dnsServer", "").replace("\\s+".toRegex(), "")
            dnsType = json.optString("slowDnsType", "RX").trim().ifBlank { "RX" }
            failoverEnabled = json.optBoolean("dnsFailoverEnabled", true)
            nameserver = json.optString("nameserver", "").replace("\\s+".toRegex(), "")
            publicKey = json.optString("publicKey", "").replace("\\s+".toRegex(), "")
            sshHost = json.optString("sshHost", "").trim()
            sshUsername = json.optString("sshUsername", "").trim()
            sshPassword = json.optString("sshPassword", "")
            sessions = json.optInt("sessions", 6).coerceIn(1, 32)

            val fallbacks = json.optJSONArray("fallbackDnsServers")
            if (fallbacks != null) {
                val parsed = mutableListOf<String>()
                for (i in 0 until fallbacks.length()) {
                    val item = fallbacks.optString(i).replace("\\s+".toRegex(), "")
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

                val abi = Build.SUPPORTED_ABIS.firstOrNull() ?: "arm64-v8a"
                appendNativeLog("info", "Sistem", "Berjalan di ${Build.MANUFACTURER} (${Build.DEVICE})")
                appendNativeLog("info", "Sistem", "Android ${Build.VERSION.RELEASE} API-${Build.VERSION.SDK_INT} ($abi)")
                appendNativeLog("info", "Koneksi", "Memulai $profileName...")
                appendNativeLog("info", "Koneksi", "[$profileName] Menginisialisasi SSH...")
                appendNativeLog("info", "Koneksi", "[$profileName] Memulai core SSH-2")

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
                var remoteExcludedIp: String? = null
                var lastErr: Exception? = null

                if (isSlowDns) {
                    val dnsttBin = File(applicationInfo.nativeLibraryDir, "libdnstt.so")
                    if (!dnsttBin.exists()) {
                        throw IllegalStateException("Binary libdnstt.so tidak ditemukan di ${applicationInfo.nativeLibraryDir}")
                    }
                    if (!dnsttBin.canExecute()) {
                        dnsttBin.setExecutable(true, false)
                    }

                    for ((idx, candidateDns) in dnsCandidates.withIndex()) {
                        if (userStopped || !isActive) return@launch
                        val targetLabel = formatDnsTarget(candidateDns)
                        appendNativeLog("info", "DNS", "[$profileName] SlowDNS: Memulai...")
                        appendNativeLog("info", "DNS", "[$profileName] SlowDNS: Mengkalibrasi QNAME dan EDNS0")
                        appendNativeLog(
                            "info",
                            "DNS",
                            "[$profileName] using ${if (candidateDns.startsWith("https://")) "DoH" else if (candidateDns.startsWith("tls://") || candidateDns.startsWith("dot://")) "DoT" else "UDP"} resolver=$targetLabel network=udp4 session=$sessions"
                        )
                        appendNativeLog("info", "DNS", "[$profileName] Tujuan koneksi: $targetLabel")

                        updateSnapshot(
                            state = "connecting",
                            detail = "SlowDNS ($dnsType) menghubungkan via $targetLabel...",
                            activeDns = candidateDns
                        )
                        notifyState("Oyrus dnst — Menghubungkan", "SlowDNS ($dnsType) via $targetLabel...")

                        try {
                            val proc = launchDnsttProcess(dnsttBin, candidateDns)
                            dnsttProcess = proc
                            waitForLocalPort(DNSTT_LOCAL_PORT, proc)

                            appendNativeLog("info", "DNS", "[$profileName] SlowDNS: $dnsType aktif")
                            appendNativeLog("info", "Koneksi", "[$profileName] SlowDNS: Menghubungkan ke server")
                            appendNativeLog("info", "Koneksi", "[$profileName] Metode SSH: SlowDNS")
                            appendNativeLog("info", "Koneksi", "[$profileName] Menggunakan proxy: Tidak ada")

                            val session = connectSshSession("127.0.0.1", DNSTT_LOCAL_PORT)
                            connectedSession = session
                            usedDns = candidateDns
                            usedFailover = idx > 0
                            break
                        } catch (e: Exception) {
                            lastErr = e
                            appendNativeLog(
                                "warning",
                                "DNS",
                                "[$profileName] Gagal via $targetLabel: ${e.message ?: "Timeout"}"
                            )
                            try {
                                dnsttProcess?.destroyForcibly()
                            } catch (_: Exception) {
                            }
                            dnsttProcess = null
                        }
                    }
                } else {
                    val (host, port) = parseHostPort(sshHost, if (method.equals("TLS", true)) 443 else 22)
                    if (host.isBlank()) {
                        throw IllegalStateException("SSH Host:Port belum diisi.")
                    }
                    remoteExcludedIp = try {
                        InetAddress.getByName(host).hostAddress
                    } catch (_: Exception) {
                        null
                    }
                    appendNativeLog("info", "Koneksi", "[$profileName] Metode SSH: $method -> $host:$port")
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
                    udpRelayEnabled = udpEnabled,
                    onFirstDnsQuery = {
                        appendNativeLog("success", "DNS", "DNS terowongan menerima kueri pertama")
                    }
                )
                socks5.start()
                socks5Server = socks5

                val tproxyYaml = writeTProxyConfig()

                // Kecualikan aplikasi Oyrus dnst sendiri agar libdnstt.so & JSch TIDAK looping masuk tun0!
                val builder = Builder()
                    .setSession("Oyrus dnst ($dnsType)")
                    .setMtu(1500)
                    .addAddress("198.18.0.1", 24)
                    .addDnsServer("198.18.0.2")
                    .addDnsServer("8.8.8.8")
                    .addRoute("0.0.0.0", 0)
                    .addDisallowedApplication(packageName)

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    val excludeCidrs = mutableListOf(
                        "127.0.0.0" to 8,
                        "10.0.0.0" to 8,
                        "172.16.0.0" to 12,
                        "192.168.0.0" to 16,
                        "169.254.0.0" to 16
                    )
                    if (!remoteExcludedIp.isNullOrBlank() && remoteExcludedIp != "127.0.0.1") {
                        excludeCidrs.add(remoteExcludedIp to 32)
                    }
                    excludeCidrs.forEach { (addr, prefix) ->
                        try {
                            builder.excludeRoute(IpPrefix(InetAddress.getByName(addr), prefix))
                        } catch (_: Exception) {
                        }
                    }
                }

                appendNativeLog("info", "Sistem", "Rute IPv4 (include): 0.0.0.0/0")
                appendNativeLog(
                    "info",
                    "Sistem",
                    "Rute IPv4 (exclude): 127.0.0.0/8, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 169.254.0.0/16"
                )

                val pfd = builder.establish()
                    ?: throw IllegalStateException("Izin VpnService ditolak atau dibatalkan oleh sistem Android.")
                tunInterface = pfd

                // Jalankan mesin tun2socks hev-socks5-tunnel pada file descriptor tun0
                TProxyService.TProxyStartService(tproxyYaml.absolutePath, pfd.fd)

                appendNativeLog("success", "DNS", "DNS lewat terowongan aktif")
                appendNativeLog("success", "UDP", "Mesin SOCKS aktif: tun2socks (hev-socks5-tunnel)")
                appendNativeLog("success", "Koneksi", "$profileName: Berhasil terhubung")
                appendNativeLog("success", "Koneksi", "Selamat berselancar")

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
                appendNativeLog("error", "Koneksi", "Koneksi gagal: $errMsg")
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

    private fun formatDnsTarget(raw: String): String {
        val trimmed = raw.trim()
        return when {
            trimmed.startsWith("https://", true) -> trimmed
            trimmed.startsWith("tls://", true) || trimmed.startsWith("dot://", true) || dnsType.equals("DoT", true) -> {
                val clean = trimmed.removePrefix("tls://").removePrefix("dot://").substringBefore("/")
                if (clean.contains(":")) clean else "$clean:853"
            }
            else -> {
                val clean = trimmed.removePrefix("udp://").substringBefore("/")
                if (clean.contains(":")) clean else "$clean:53"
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
                    appendNativeLog("warning", "Auto-Reconnect", "Sesi SSH terputus. Menghubungkan ulang...")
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
                            appendNativeLog("info", "DNS", "[$profileName] dnstt: $l")
                        }
                    }
                }
            } catch (_: Exception) {
            }
        }
        return proc
    }

    private suspend fun waitForLocalPort(port: Int, proc: Process) {
        for (attempt in 0 until 30) {
            if (!proc.isAlive) {
                val err = lastDnsttError.get().ifBlank { "dnstt-client berhenti sebelum siap." }
                throw IllegalStateException(err)
            }
            try {
                Socket().use { s ->
                    s.connect(InetSocketAddress("127.0.0.1", port), 250)
                }
                delay(150)
                return
            } catch (_: Exception) {
                delay(150)
            }
        }
        throw IllegalStateException("Timeout menunggu dnstt-client pada 127.0.0.1:$port")
    }

    private fun connectSshSession(host: String, port: Int): Session {
        val jsch = JSch()
        JSch.setLogger(object : Logger {
            override fun isEnabled(level: Int): Boolean = level >= Logger.INFO

            override fun log(level: Int, message: String?) {
                val msg = message?.trim().orEmpty()
                if (msg.isEmpty()) return
                when {
                    msg.startsWith("Remote version string:", true) -> {
                        appendNativeLog(
                            "info",
                            "Koneksi",
                            "[$profileName] ${msg.substringAfter(':').trim()}"
                        )
                    }
                    msg.startsWith("kex: algorithm:", true) -> {
                        appendNativeLog(
                            "info",
                            "Koneksi",
                            "[$profileName] Algoritma pertukaran kunci: ${msg.substringAfter("algorithm:").trim()}"
                        )
                    }
                    msg.startsWith("kex: server->client cipher:", true) -> {
                        appendNativeLog(
                            "info",
                            "Koneksi",
                            "[$profileName] Menggunakan algoritma: ${msg.substringAfter("cipher:").trim()}"
                        )
                    }
                    msg.contains("Authentication succeeded", true) -> {
                        appendNativeLog("success", "Koneksi", "[$profileName] Autentikasi SSH berhasil")
                    }
                }
            }
        })

        val session = jsch.getSession(sshUsername, host, port)
        session.setPassword(sshPassword)
        session.userInfo = object : UserInfo, UIKeyboardInteractive {
            override fun getPassphrase(): String? = null
            override fun getPassword(): String = sshPassword
            override fun promptPassword(message: String?): Boolean = true
            override fun promptPassphrase(message: String?): Boolean = false
            override fun promptYesNo(message: String?): Boolean = true
            override fun showMessage(message: String?) {}
            override fun promptKeyboardInteractive(
                destination: String?,
                name: String?,
                instruction: String?,
                prompt: Array<out String>?,
                echo: BooleanArray?
            ): Array<String> {
                val count = prompt?.size ?: 1
                return Array(count) { sshPassword }
            }
        }

        // Aktifkan algoritma Dropbear & OpenSSH (termasuk diffie-hellman-group14-sha1, ssh-rsa, aes256-ctr)
        val defaultKex = JSch.getConfig("kex").orEmpty()
        val defaultHostKey = JSch.getConfig("server_host_key").orEmpty()
        val defaultPubkey = JSch.getConfig("PubkeyAcceptedAlgorithms").orEmpty()
        val defaultCiphers = JSch.getConfig("cipher.s2c").orEmpty()
        val defaultMacs = JSch.getConfig("mac.s2c").orEmpty()

        val cfg = Properties().apply {
            put("StrictHostKeyChecking", "no")
            put("PreferredAuthentications", "password,keyboard-interactive,publickey")
            put("Compression", "no")
            put("enable_strict_kex", "no")
            put(
                "kex",
                mergeAlgorithms(
                    defaultKex,
                    "curve25519-sha256,ecdh-sha2-nistp256,diffie-hellman-group14-sha256,diffie-hellman-group14-sha1,diffie-hellman-group1-sha1"
                )
            )
            put(
                "server_host_key",
                mergeAlgorithms(
                    defaultHostKey,
                    "ssh-ed25519,ecdsa-sha2-nistp256,rsa-sha2-512,rsa-sha2-256,ssh-rsa"
                )
            )
            put(
                "PubkeyAcceptedAlgorithms",
                mergeAlgorithms(
                    defaultPubkey,
                    "ssh-ed25519,ecdsa-sha2-nistp256,rsa-sha2-512,rsa-sha2-256,ssh-rsa"
                )
            )
            val ciphers = mergeAlgorithms(
                defaultCiphers,
                "aes128-ctr,aes192-ctr,aes256-ctr,aes128-gcm@openssh.com,aes256-gcm@openssh.com,aes128-cbc,aes256-cbc"
            )
            put("cipher.s2c", ciphers)
            put("cipher.c2s", ciphers)
            val macs = mergeAlgorithms(defaultMacs, "hmac-sha2-256,hmac-sha2-512,hmac-sha1")
            put("mac.s2c", macs)
            put("mac.c2s", macs)
        }
        session.setConfig(cfg)
        session.timeout = 45_000
        session.serverAliveInterval = 25_000
        session.serverAliveCountMax = 3
        session.connect(40_000)

        val fp = session.hostKey?.getFingerPrint(jsch)
        if (!fp.isNullOrBlank()) {
            appendNativeLog("info", "Koneksi", "[$profileName] Sidik jari $fp")
        }
        return session
    }

    private fun mergeAlgorithms(base: String, extras: String): String {
        val set = linkedSetOf<String>()
        base.split(',').map { it.trim() }.filter { it.isNotEmpty() }.forEach { set.add(it) }
        extras.split(',').map { it.trim() }.filter { it.isNotEmpty() }.forEach { set.add(it) }
        return set.joinToString(",")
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
              connect-timeout: 15000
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
        appendNativeLog("info", "Koneksi", "$profileName: Terputus oleh pengguna")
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

    data class NativeLogItem(
        val seq: Long,
        val level: String,
        val category: String,
        val message: String
    )

    data class StatusSnapshot(
        val state: String = "disconnected",
        val detail: String = "",
        val activeDns: String = "",
        val failover: Boolean = false,
        val rxBytes: Long = 0L,
        val txBytes: Long = 0L
    ) {
        fun toJson(): String {
            val logArr = JSONArray()
            synchronized(logLock) {
                for (item in logBuffer) {
                    logArr.put(
                        JSONObject().apply {
                            put("seq", item.seq)
                            put("level", item.level)
                            put("category", item.category)
                            put("message", item.message)
                        }
                    )
                }
            }
            return JSONObject().apply {
                put("state", state)
                put("detail", detail)
                put("activeDns", activeDns)
                put("failover", failover)
                put("rxBytes", rxBytes)
                put("txBytes", txBytes)
                put("logs", logArr)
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
        private const val MAX_NATIVE_LOGS = 120

        private val logSeq = AtomicLong(0L)
        private val logLock = Any()
        private val logBuffer = ArrayDeque<NativeLogItem>()

        @Volatile
        var snapshot: StatusSnapshot = StatusSnapshot()
            private set

        fun appendNativeLog(level: String, category: String, message: String) {
            val item = NativeLogItem(
                seq = logSeq.incrementAndGet(),
                level = level,
                category = category,
                message = message
            )
            synchronized(logLock) {
                logBuffer.addLast(item)
                while (logBuffer.size > MAX_NATIVE_LOGS) {
                    logBuffer.removeFirst()
                }
            }
        }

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
