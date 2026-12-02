package id.veloxdns.tunnel

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.VpnService
import android.os.Build
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.webkit.WebViewAssetLoader
import id.veloxdns.tunnel.service.SlowDnsVpnService
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URL
import java.util.concurrent.Callable
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var pendingConfigJson: String? = null
    private var connectivityCallback: ConnectivityManager.NetworkCallback? = null

    private val vpnConsentLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == RESULT_OK) {
            pendingConfigJson?.let { startVpnService(it) }
        } else {
            SlowDnsVpnService.updateSnapshot(
                state = "error",
                detail = "Izin koneksi VPN ditolak oleh pengguna.",
                activeDns = ""
            )
        }
        pendingConfigJson = null
    }

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { _ -> }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        requestNotificationPermissionIfNeeded()

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            settings.mediaPlaybackRequiresUserGesture = false

            addJavascriptInterface(VeloxAndroidBridge(), "VeloxAndroid")

            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest
                ): WebResourceResponse? {
                    return assetLoader.shouldInterceptRequest(request.url)
                }
            }
        }

        // Sinkronkan status jaringan Android ke WebView agar navigator.onLine tidak selalu false
        webView.setNetworkAvailable(isAndroidNetworkAvailable())
        registerNetworkAvailabilitySync()

        setContentView(webView)
        webView.loadUrl("https://appassets.androidplatform.net/index.html")

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })
    }

    private fun isAndroidNetworkAvailable(): Boolean {
        return try {
            val cm = getSystemService(ConnectivityManager::class.java) ?: return true
            val network = cm.activeNetwork ?: return false
            val caps = cm.getNetworkCapabilities(network) ?: return false
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) ||
                caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ||
                caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) ||
                caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) ||
                caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)
        } catch (_: Exception) {
            true
        }
    }

    private fun registerNetworkAvailabilitySync() {
        val cm = getSystemService(ConnectivityManager::class.java) ?: return
        val cb = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                runOnUiThread {
                    if (::webView.isInitialized) webView.setNetworkAvailable(true)
                }
            }

            override fun onLost(network: Network) {
                runOnUiThread {
                    if (::webView.isInitialized) {
                        webView.setNetworkAvailable(isAndroidNetworkAvailable())
                    }
                }
            }
        }
        connectivityCallback = cb
        try {
            cm.registerDefaultNetworkCallback(cb)
        } catch (_: Exception) {
        }
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }

    private fun startVpnService(configJson: String) {
        SlowDnsVpnService.updateSnapshot(
            state = "connecting",
            detail = "Memulai layanan Oyrus dnst VPN...",
            activeDns = ""
        )
        val intent = Intent(this, SlowDnsVpnService::class.java).apply {
            action = SlowDnsVpnService.ACTION_START
            putExtra(SlowDnsVpnService.EXTRA_CONFIG_JSON, configJson)
        }
        ContextCompat.startForegroundService(this, intent)
    }

    private fun probeSingleDnsNative(rawServer: String, nameserver: String): JSONObject {
        val server = rawServer.trim().ifBlank { "1.1.1.1" }
        val startNs = System.nanoTime()

        if (server.startsWith("https://", ignoreCase = true)) {
            return try {
                val targetDomain = nameserver.trim().ifBlank { "one.one.one.one" }
                val sep = if (server.contains("?")) "&" else "?"
                val url = URL("${server}${sep}name=$targetDomain&type=A")
                val conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    setRequestProperty("Accept", "application/dns-json")
                    connectTimeout = 3000
                    readTimeout = 3000
                }
                val code = conn.responseCode
                conn.disconnect()
                val latency = ((System.nanoTime() - startNs) / 1_000_000L).coerceAtLeast(1L)
                val ok = code in 200..499
                JSONObject().apply {
                    put("ok", ok)
                    put("reachable", ok)
                    put("latencyMs", latency)
                    put("protocol", "DoH (HTTPS)")
                    put("server", server)
                    put("calibratedQname", 224)
                    put("calibratedEdns0", 1400)
                    put("details", "DoH merespons HTTP $code dalam ${latency} ms")
                }
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("reachable", false)
                    put("latencyMs", 0)
                    put("protocol", "DoH (HTTPS)")
                    put("server", server)
                    put("calibratedQname", 220)
                    put("calibratedEdns0", 1232)
                    put("details", "DoH gagal: ${e.message ?: "Timeout"}")
                }
            }
        }

        val isDot = server.startsWith("tls://", true) || server.startsWith("dot://", true)
        val clean = server
            .removePrefix("udp://")
            .removePrefix("tls://")
            .removePrefix("dot://")
            .substringBefore("/")
        val host = clean.substringBefore(":")
        val defaultPort = if (isDot) 853 else 53
        val port = clean.substringAfter(":", "").toIntOrNull() ?: defaultPort

        if (isDot) {
            return try {
                Socket().use { sock ->
                    sock.connect(InetSocketAddress(host, port), 2800)
                }
                val latency = ((System.nanoTime() - startNs) / 1_000_000L).coerceAtLeast(1L)
                JSONObject().apply {
                    put("ok", true)
                    put("reachable", true)
                    put("latencyMs", latency)
                    put("protocol", "DoT (TLS $port)")
                    put("server", server)
                    put("calibratedQname", 228)
                    put("calibratedEdns0", 1232)
                    put("details", "Resolver DoT $host:$port aktif (${latency} ms)")
                }
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("reachable", false)
                    put("latencyMs", 0)
                    put("protocol", "DoT (TLS $port)")
                    put("server", server)
                    put("calibratedQname", 220)
                    put("calibratedEdns0", 1232)
                    put("details", "DoT $host:$port tidak merespons: ${e.message ?: "Timeout"}")
                }
            }
        }

        // Uji paket DNS UDP port 53 nyata
        return try {
            val query = buildMinimalDnsQuery("one.one.one.one")
            DatagramSocket().use { ds ->
                ds.soTimeout = 2800
                val addr = InetAddress.getByName(host)
                ds.send(DatagramPacket(query, query.size, addr, port))
                val respBuf = ByteArray(512)
                val respPkt = DatagramPacket(respBuf, respBuf.size)
                ds.receive(respPkt)
            }
            val latency = ((System.nanoTime() - startNs) / 1_000_000L).coerceAtLeast(1L)
            JSONObject().apply {
                put("ok", true)
                put("reachable", true)
                put("latencyMs", latency)
                put("protocol", "UDP DNS ($port)")
                put("server", server)
                put("calibratedQname", 220)
                put("calibratedEdns0", 1232)
                put("details", "Resolver UDP $host:$port merespons dalam ${latency} ms")
            }
        } catch (e: Exception) {
            JSONObject().apply {
                put("ok", false)
                put("reachable", false)
                put("latencyMs", 0)
                put("protocol", "UDP DNS ($port)")
                put("server", server)
                put("calibratedQname", 220)
                put("calibratedEdns0", 1232)
                put("details", "UDP $host:$port tidak merespons: ${e.message ?: "Timeout"}")
            }
        }
    }

    private fun buildMinimalDnsQuery(domain: String): ByteArray {
        val out = ByteArrayOutputStream()
        // Transaction ID + flags (standard query, RD=1) + QDCOUNT=1
        out.write(byteArrayOf(0x12, 0x34, 0x01, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00))
        domain.split('.').filter { it.isNotEmpty() }.forEach { label ->
            val bytes = label.toByteArray(Charsets.UTF_8)
            out.write(bytes.size)
            out.write(bytes)
        }
        out.write(0x00) // root label
        out.write(byteArrayOf(0x00, 0x01, 0x00, 0x01)) // QTYPE=A, QCLASS=IN
        return out.toByteArray()
    }

    inner class VeloxAndroidBridge {
        @JavascriptInterface
        fun isNativeAndroid(): Boolean = true

        @JavascriptInterface
        fun isNetworkOnline(): Boolean = isAndroidNetworkAvailable()

        @JavascriptInterface
        fun startTunnel(configJson: String): Boolean {
            runOnUiThread {
                val prepareIntent = VpnService.prepare(this@MainActivity)
                if (prepareIntent != null) {
                    pendingConfigJson = configJson
                    vpnConsentLauncher.launch(prepareIntent)
                } else {
                    startVpnService(configJson)
                }
            }
            return true
        }

        @JavascriptInterface
        fun stopTunnel(): Boolean {
            runOnUiThread {
                val intent = Intent(this@MainActivity, SlowDnsVpnService::class.java).apply {
                    action = SlowDnsVpnService.ACTION_STOP
                }
                startService(intent)
            }
            return true
        }

        @JavascriptInterface
        fun getTunnelStatusJson(): String {
            return SlowDnsVpnService.snapshot.toJson()
        }

        @JavascriptInterface
        fun probeDnsServersJson(serversJson: String, nameserver: String): String {
            return try {
                val arr = JSONArray(serversJson)
                val servers = (0 until arr.length()).map { arr.optString(it) }
                val pool = Executors.newFixedThreadPool(servers.size.coerceIn(1, 6))
                val futures = servers.map { srv ->
                    pool.submit(Callable { probeSingleDnsNative(srv, nameserver) })
                }
                val results = JSONArray()
                for (f in futures) {
                    results.put(f.get())
                }
                pool.shutdownNow()
                JSONObject().apply { put("results", results) }.toString()
            } catch (e: Exception) {
                JSONObject().apply {
                    put("results", JSONArray())
                    put("error", e.message ?: "Probe gagal")
                }.toString()
            }
        }
    }

    override fun onDestroy() {
        connectivityCallback?.let { cb ->
            try {
                getSystemService(ConnectivityManager::class.java)?.unregisterNetworkCallback(cb)
            } catch (_: Exception) {
            }
        }
        webView.destroy()
        super.onDestroy()
    }
}
