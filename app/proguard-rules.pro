# Pertahankan JavascriptInterface agar WebView bridge tetap berfungsi di build release (R8)
-keepattributes JavascriptInterface
-keepclassmembers class id.veloxdns.tunnel.MainActivity$VeloxAndroidBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class id.veloxdns.tunnel.service.** { *; }
-keep class id.veloxdns.tunnel.net.** { *; }
