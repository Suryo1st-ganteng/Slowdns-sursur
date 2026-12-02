package id.veloxdns.tunnel

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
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

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var pendingConfigJson: String? = null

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

    inner class VeloxAndroidBridge {
        @JavascriptInterface
        fun isNativeAndroid(): Boolean = true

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
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }
}
