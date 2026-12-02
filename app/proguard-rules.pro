# Pertahankan JavascriptInterface, TProxyService JNI, JSch, dan layanan VPN pada build release (R8)
-keepattributes JavascriptInterface,*Annotation*
-keep class id.veloxdns.tunnel.MainActivity { *; }
-keepclassmembers class id.veloxdns.tunnel.MainActivity$VeloxAndroidBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class id.veloxdns.tunnel.service.** { *; }
-keep class id.veloxdns.tunnel.net.** { *; }
-keep class hev.htproxy.** { *; }
-keep class com.jcraft.jsch.** { *; }
-dontwarn com.jcraft.jsch.**
-dontwarn org.ietf.jgss.**
-keep class androidx.webkit.** { *; }
-dontwarn androidx.webkit.**
