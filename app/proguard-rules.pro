# Pertahankan JavascriptInterface & kelas inti agar WebView + VPN Service berjalan normal pada build release (R8)
-keepattributes JavascriptInterface,*Annotation*
-keep class id.veloxdns.tunnel.MainActivity { *; }
-keepclassmembers class id.veloxdns.tunnel.MainActivity$VeloxAndroidBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class id.veloxdns.tunnel.service.** { *; }
-keep class id.veloxdns.tunnel.net.** { *; }
-keep class androidx.webkit.** { *; }
-dontwarn androidx.webkit.**
