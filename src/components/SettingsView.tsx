import React, { useState } from 'react';
import {
  Bell,
  Cpu,
  Download,
  Eye,
  EyeOff,
  Key,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import type {
  AppSettings,
  EncryptionProtocol,
  TunnelProfile,
} from '../types/tunnel';
import { generateAuthToken } from '../utils/cryptoConfig';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface SettingsViewProps {
  profile: TunnelProfile;
  settings: AppSettings;
  onUpdateProfile: (patch: Partial<TunnelProfile>) => void;
  onUpdateSettings: (updater: (prev: AppSettings) => AppSettings) => void;
  onTestNotification: () => void;
}

const SwitchToggle: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8A0B8] ${
      checked
        ? 'bg-[#8E3B5B] dark:bg-[#E8A0B8] border-[#8E3B5B] dark:border-[#E8A0B8]'
        : 'bg-[#DFD2D8] dark:bg-[#3A2E35] border-[#C9B9C1] dark:border-[#5C4B54]'
    }`}
  >
    <span
      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full shadow-sm transition-transform duration-150 mt-0.5 ${
        checked
          ? 'translate-x-5 bg-white dark:bg-[#3A1927]'
          : 'translate-x-0.5 bg-white dark:bg-[#9F8D96]'
      }`}
    />
  </button>
);

export const SettingsView: React.FC<SettingsViewProps> = ({
  profile,
  settings,
  onUpdateProfile,
  onUpdateSettings,
  onTestNotification,
}) => {
  const [showToken, setShowToken] = useState(false);
  const [notifPermission, setNotifPermission] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const requestBrowserNotifications = async () => {
    if (typeof Notification === 'undefined') return;
    const perm = await Notification.requestPermission();
    setNotifPermission(perm);
    if (perm === 'granted') {
      onUpdateSettings((prev) => ({
        ...prev,
        notifications: { ...prev.notifications, browserEnabled: true },
      }));
      onTestNotification();
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 6 cols: HTTP Custom SlowDNS Model Parameters + Encryption */}
      <div className="lg:col-span-6 space-y-5">
        <section className="rounded-2xl bg-white dark:bg-[#1D171B] border border-[#E6DCE1] dark:border-[#32272E] p-5 space-y-5">
          <div>
            <h1 className="font-display text-lg font-bold text-[#1E161A] dark:text-[#F4ECEF]">
              Pengaturan SlowDNS
            </h1>
            <p className="text-xs text-[#6D5D65] dark:text-[#9F8D96]">
              Parameter kalibrasi KCP, QNAME, EDNS0 & enkripsi stabil model terbaru
            </p>
          </div>

          {/* Multi login */}
          <div className="flex items-start justify-between gap-4 pt-2">
            <div>
              <p className="text-sm font-medium text-[#1E161A] dark:text-[#F4ECEF]">Multi login</p>
              <p className="mt-0.5 text-xs text-[#6D5D65] dark:text-[#9F8D96] leading-relaxed">
                Gunakan login terpisah per sesi pada tunnel yang mendukungnya. Saat nonaktif, sesi berbagi satu login.
              </p>
            </div>
            <SwitchToggle
              checked={profile.multiLogin}
              onChange={(val) => onUpdateProfile({ multiLogin: val })}
              label="Multi login"
            />
          </div>

          {/* Session & KCP Window */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#E6DCE1] dark:border-[#2E242A]">
            <div>
              <label
                htmlFor="session-count"
                className="block text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0] mb-1.5"
              >
                Session
              </label>
              <select
                id="session-count"
                value={profile.sessions}
                onChange={(e) => onUpdateProfile({ sessions: Number(e.target.value) })}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm font-mono text-[#1E161A] dark:text-[#F4ECEF]"
              >
                {[1, 2, 4, 6, 8, 12, 16].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-[#7D6D75] dark:text-[#9F8D96]">
                Jumlah kanal paralel aktif (6 optimal; nilai besar menambah beban RAM).
              </p>
            </div>

            <div>
              <label
                htmlFor="kcp-window"
                className="block text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0] mb-1.5"
              >
                KCP Window
              </label>
              <select
                id="kcp-window"
                value={profile.kcpWindow}
                onChange={(e) => onUpdateProfile({ kcpWindow: Number(e.target.value) })}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm font-mono text-[#1E161A] dark:text-[#F4ECEF]"
              >
                {[512, 1024, 2048, 4096, 8192].map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-[#7D6D75] dark:text-[#9F8D96]">
                Ukuran antrean paket sebelum ACK (2048 seimbang; 4096+ untuk jaringan cepat).
              </p>
            </div>
          </div>

          {/* Kalibrasi otomatis */}
          <div className="flex items-start justify-between gap-4 pt-3 border-t border-[#E6DCE1] dark:border-[#2E242A]">
            <div>
              <p className="text-sm font-medium text-[#1E161A] dark:text-[#F4ECEF]">
                Kalibrasi otomatis
              </p>
              <p className="mt-0.5 text-xs text-[#6D5D65] dark:text-[#9F8D96] leading-relaxed">
                Uji batas QNAME dan EDNS0 sebelum terhubung. Menambah trafik dan waktu awal; nilai manual tetap tersimpan.
              </p>
            </div>
            <SwitchToggle
              checked={profile.autoCalibrate}
              onChange={(val) => onUpdateProfile({ autoCalibrate: val })}
              label="Kalibrasi otomatis"
            />
          </div>

          {/* Batas QNAME & Batas EDNS0 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#E6DCE1] dark:border-[#2E242A]">
            <div>
              <label
                htmlFor="qname-limit"
                className="block text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0] mb-1.5"
              >
                Batas QNAME
              </label>
              <select
                id="qname-limit"
                value={profile.qnameLimit}
                onChange={(e) => onUpdateProfile({ qnameLimit: e.target.value })}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm font-mono text-[#1E161A] dark:text-[#F4ECEF]"
              >
                <option value="Bawaan">Bawaan</option>
                <option value="128">128 byte</option>
                <option value="180">180 byte</option>
                <option value="220">220 byte</option>
                <option value="253">253 byte (Maks)</option>
              </select>
              <p className="mt-1 text-[11px] text-[#7D6D75] dark:text-[#9F8D96]">
                Panjang maksimal subdomain query unggah ke resolver DNS.
              </p>
            </div>

            <div>
              <label
                htmlFor="edns0-limit"
                className="block text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0] mb-1.5"
              >
                Batas EDNS0
              </label>
              <select
                id="edns0-limit"
                value={profile.edns0Limit}
                onChange={(e) => onUpdateProfile({ edns0Limit: e.target.value })}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm font-mono text-[#1E161A] dark:text-[#F4ECEF]"
              >
                <option value="Bawaan">Bawaan</option>
                <option value="512">512 byte</option>
                <option value="1024">1024 byte</option>
                <option value="1232">1232 byte (Optimal)</option>
                <option value="1400">1400 byte</option>
              </select>
              <p className="mt-1 text-[11px] text-[#7D6D75] dark:text-[#9F8D96]">
                Batas ukuran respons UDP DNS dari server (1232 byte aman dari fragmentasi).
              </p>
            </div>
          </div>

          {/* Protokol Enkripsi */}
          <div className="pt-3 border-t border-[#E6DCE1] dark:border-[#2E242A]">
            <label
              htmlFor="cipher-proto"
              className="block text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0] mb-1.5"
            >
              Protokol Enkripsi Stabil
            </label>
            <select
              id="cipher-proto"
              value={profile.encryptionProtocol}
              onChange={(e) =>
                onUpdateProfile({ encryptionProtocol: e.target.value as EncryptionProtocol })
              }
              className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm text-[#1E161A] dark:text-[#F4ECEF]"
            >
              <option value="Noise_IKpsk2 (ChaCha20-Poly1305)">
                Noise_IKpsk2 (ChaCha20-Poly1305)
              </option>
              <option value="Noise_NK (Curve25519 + Blake2s)">
                Noise_NK (Curve25519 + Blake2s)
              </option>
              <option value="TLS 1.3 + ChaCha20">TLS 1.3 + ChaCha20</option>
            </select>
            <p className="mt-1 text-[11px] text-[#7D6D75] dark:text-[#9F8D96]">
              Pilih Noise_IKpsk2 untuk kunci publik + token PSK, atau Noise_NK untuk dnstt standar.
            </p>
          </div>
        </section>

        {/* UDP Forwarder */}
        <section className="rounded-2xl bg-white dark:bg-[#1D171B] border border-[#E6DCE1] dark:border-[#32272E] p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-[#1E161A] dark:text-[#F4ECEF]">
                UDP Forwarder
              </h2>
              <p className="mt-0.5 text-xs text-[#6D5D65] dark:text-[#9F8D96]">
                Teruskan paket UDP game, VoIP, dan DNS lokal melalui udpgw dengan alokasi memori minimal
              </p>
            </div>
            <SwitchToggle
              checked={profile.udpForwarder.enabled}
              onChange={(val) =>
                onUpdateProfile({
                  udpForwarder: { ...profile.udpForwarder, enabled: val },
                })
              }
              label="Aktifkan UDP Forwarder"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="udp-port"
                className="block text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0] mb-1.5"
              >
                Port Listen Lokal
              </label>
              <input
                id="udp-port"
                type="number"
                value={profile.udpForwarder.listenPort}
                onChange={(e) =>
                  onUpdateProfile({
                    udpForwarder: {
                      ...profile.udpForwarder,
                      listenPort: Number(e.target.value) || 7300,
                    },
                  })
                }
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm font-mono text-[#1E161A] dark:text-[#F4ECEF]"
              />
            </div>

            <div>
              <label
                htmlFor="udp-target"
                className="block text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0] mb-1.5"
              >
                Target UDPGW
              </label>
              <input
                id="udp-target"
                type="text"
                value={profile.udpForwarder.targetAddress}
                onChange={(e) =>
                  onUpdateProfile({
                    udpForwarder: { ...profile.udpForwarder, targetAddress: e.target.value },
                  })
                }
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm font-mono text-[#1E161A] dark:text-[#F4ECEF]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div>
              <label
                htmlFor="udp-buffer"
                className="block text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0] mb-1.5"
              >
                Buffer Memori Ringan
              </label>
              <select
                id="udp-buffer"
                value={profile.udpForwarder.bufferKb}
                onChange={(e) =>
                  onUpdateProfile({
                    udpForwarder: {
                      ...profile.udpForwarder,
                      bufferKb: Number(e.target.value) as 4 | 8 | 16,
                    },
                  })
                }
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm font-mono text-[#1E161A] dark:text-[#F4ECEF]"
              >
                <option value={4}>4 KB (Ultra Ringan)</option>
                <option value={8}>8 KB (Seimbang)</option>
                <option value={16}>16 KB (Throughput Tinggi)</option>
              </select>
            </div>

            <div className="flex items-center justify-between pt-4 sm:pt-5">
              <span className="text-xs font-medium text-[#1E161A] dark:text-[#F4ECEF]">
                Kompatibel BadVPN-udpgw
              </span>
              <SwitchToggle
                checked={profile.udpForwarder.badVpnCompat}
                onChange={(val) =>
                  onUpdateProfile({
                    udpForwarder: { ...profile.udpForwarder, badVpnCompat: val },
                  })
                }
                label="BadVPN-udpgw"
              />
            </div>
          </div>
        </section>
      </div>

      {/* Right 6 cols: Token Auth + Auto-Reconnect & Notifications + Theme & Memory */}
      <div className="lg:col-span-6 space-y-5">
        {/* Autentikasi Token */}
        <section className="rounded-2xl bg-white dark:bg-[#1D171B] border border-[#E6DCE1] dark:border-[#32272E] p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-5 h-5 text-[#8E3B5B] dark:text-[#E8A0B8] mt-0.5 shrink-0" />
              <div>
                <h2 className="font-display text-base font-semibold text-[#1E161A] dark:text-[#F4ECEF]">
                  Autentikasi Token Tambahan
                </h2>
                <p className="mt-0.5 text-xs text-[#6D5D65] dark:text-[#9F8D96]">
                  Validasi sesi dengan token HMAC/PSK untuk mencegah akses tunnel tidak sah
                </p>
              </div>
            </div>
            <SwitchToggle
              checked={profile.tokenAuth.enabled}
              onChange={(val) =>
                onUpdateProfile({
                  tokenAuth: { ...profile.tokenAuth, enabled: val },
                })
              }
              label="Autentikasi Token"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="auth-token"
                className="text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0]"
              >
                Token Keamanan
              </label>
              <button
                type="button"
                onClick={() =>
                  onUpdateProfile({
                    tokenAuth: { ...profile.tokenAuth, token: generateAuthToken() },
                  })
                }
                className="text-[11px] font-medium text-[#8E3B5B] dark:text-[#E8A0B8] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Key className="w-3 h-3" />
                <span>Generate Token</span>
              </button>
            </div>
            <div className="relative">
              <input
                id="auth-token"
                type={showToken ? 'text' : 'password'}
                value={profile.tokenAuth.token}
                onChange={(e) =>
                  onUpdateProfile({
                    tokenAuth: { ...profile.tokenAuth, token: e.target.value },
                  })
                }
                placeholder="vx_tok_..."
                className="w-full min-h-[44px] pl-3.5 pr-11 py-2 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm font-mono text-[#1E161A] dark:text-[#F4ECEF]"
              />
              <button
                type="button"
                onClick={() => setShowToken((v) => !v)}
                aria-label={showToken ? 'Sembunyikan token' : 'Lihat token'}
                className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#7D6D75]"
              >
                {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="token-mode"
                className="block text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0] mb-1.5"
              >
                Metode Injeksi Token
              </label>
              <select
                id="token-mode"
                value={profile.tokenAuth.headerMode}
                onChange={(e) =>
                  onUpdateProfile({
                    tokenAuth: {
                      ...profile.tokenAuth,
                      headerMode: e.target.value as TunnelProfile['tokenAuth']['headerMode'],
                    },
                  })
                }
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm font-mono text-[#1E161A] dark:text-[#F4ECEF]"
              >
                <option value="DNS-TXT-HMAC">DNS-TXT-HMAC</option>
                <option value="Noise-PSK">Noise-PSK</option>
                <option value="X-Tunnel-Auth">X-Tunnel-Auth</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="token-rot"
                className="block text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0] mb-1.5"
              >
                Rotasi Token (Menit)
              </label>
              <select
                id="token-rot"
                value={profile.tokenAuth.rotationMinutes}
                onChange={(e) =>
                  onUpdateProfile({
                    tokenAuth: {
                      ...profile.tokenAuth,
                      rotationMinutes: Number(e.target.value),
                    },
                  })
                }
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm font-mono text-[#1E161A] dark:text-[#F4ECEF]"
              >
                <option value={15}>15 menit</option>
                <option value={30}>30 menit</option>
                <option value={60}>60 menit</option>
                <option value={180}>180 menit</option>
              </select>
            </div>
          </div>
        </section>

        {/* Auto-Reconnect & Instant Notifications */}
        <section className="rounded-2xl bg-white dark:bg-[#1D171B] border border-[#E6DCE1] dark:border-[#32272E] p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-2.5">
              <RefreshCw className="w-5 h-5 text-[#8E3B5B] dark:text-[#E8A0B8] mt-0.5 shrink-0" />
              <div>
                <h2 className="font-display text-base font-semibold text-[#1E161A] dark:text-[#F4ECEF]">
                  Auto-Reconnect & Notifikasi Jaringan
                </h2>
                <p className="mt-0.5 text-xs text-[#6D5D65] dark:text-[#9F8D96]">
                  Rekoneksi otomatis dengan exponential backoff hemat baterai saat koneksi terputus
                </p>
              </div>
            </div>
            <SwitchToggle
              checked={settings.autoReconnect.enabled}
              onChange={(val) =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  autoReconnect: { ...prev.autoReconnect, enabled: val },
                }))
              }
              label="Auto-reconnect latar belakang"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="max-retries"
                className="block text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0] mb-1.5"
              >
                Maks. Percobaan
              </label>
              <select
                id="max-retries"
                value={settings.autoReconnect.maxRetries}
                onChange={(e) =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    autoReconnect: {
                      ...prev.autoReconnect,
                      maxRetries: Number(e.target.value),
                    },
                  }))
                }
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm font-mono text-[#1E161A] dark:text-[#F4ECEF]"
              >
                <option value={5}>5x</option>
                <option value={10}>10x</option>
                <option value={25}>25x</option>
                <option value={999}>Tanpa Batas</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="keepalive"
                className="block text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0] mb-1.5"
              >
                Interval Keep-Alive
              </label>
              <select
                id="keepalive"
                value={settings.autoReconnect.keepAliveSec}
                onChange={(e) =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    autoReconnect: {
                      ...prev.autoReconnect,
                      keepAliveSec: Number(e.target.value),
                    },
                  }))
                }
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm font-mono text-[#1E161A] dark:text-[#F4ECEF]"
              >
                <option value={15}>15 detik</option>
                <option value={25}>25 detik (Hemat)</option>
                <option value={45}>45 detik</option>
              </select>
            </div>
          </div>

          <div className="pt-3 border-t border-[#E6DCE1] dark:border-[#2E242A] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#1E161A] dark:text-[#F4ECEF]">
                Notifikasi saat koneksi terputus
              </span>
              <SwitchToggle
                checked={settings.notifications.onDisconnect}
                onChange={(val) =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    notifications: { ...prev.notifications, onDisconnect: val },
                  }))
                }
                label="Notifikasi saat terputus"
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#1E161A] dark:text-[#F4ECEF]">
                Notifikasi saat tersambung ulang
              </span>
              <SwitchToggle
                checked={settings.notifications.onReconnect}
                onChange={(val) =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    notifications: { ...prev.notifications, onReconnect: val },
                  }))
                }
                label="Notifikasi saat rekoneksi"
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#1E161A] dark:text-[#F4ECEF]">
                Notifikasi perubahan jaringan (Wi-Fi/Seluler)
              </span>
              <SwitchToggle
                checked={settings.notifications.onNetworkChange}
                onChange={(val) =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    notifications: { ...prev.notifications, onNetworkChange: val },
                  }))
                }
                label="Notifikasi perubahan jaringan"
              />
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#1E161A] dark:text-[#F4ECEF]">
                Nada peringatan halus
              </span>
              <SwitchToggle
                checked={settings.notifications.soundEnabled}
                onChange={(val) =>
                  onUpdateSettings((prev) => ({
                    ...prev,
                    notifications: { ...prev.notifications, soundEnabled: val },
                  }))
                }
                label="Nada peringatan"
              />
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-2.5">
              {notifPermission !== 'granted' && notifPermission !== 'unsupported' && (
                <button
                  type="button"
                  onClick={requestBrowserNotifications}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#8E3B5B] dark:bg-[#E8A0B8] text-white dark:text-[#1E1117] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>Aktifkan Notifikasi Sistem</span>
                </button>
              )}
              <button
                type="button"
                onClick={onTestNotification}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#E6DCE1] dark:border-[#3B2E36] text-xs font-medium text-[#1E161A] dark:text-[#F4ECEF] hover:bg-[#F4EEF1] dark:hover:bg-[#261E23] whitespace-nowrap cursor-pointer"
              >
                Uji Notifikasi Instan
              </button>
            </div>
          </div>
        </section>

        {/* Tampilan, Memori Ringan & Instal Aplikasi Android (PWA) */}
        <section className="rounded-2xl bg-white dark:bg-[#1D171B] border border-[#E6DCE1] dark:border-[#32272E] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              {settings.theme === 'dark' ? (
                <Moon className="w-5 h-5 text-[#E8A0B8]" />
              ) : (
                <Sun className="w-5 h-5 text-[#8E3B5B]" />
              )}
              <div>
                <h2 className="font-display text-base font-semibold text-[#1E161A] dark:text-[#F4ECEF]">
                  Dark Mode & Optimasi Ringan
                </h2>
                <p className="text-xs text-[#6D5D65] dark:text-[#9F8D96]">
                  Atur tema visual, batas RAM, dan instalasi layar utama Android
                </p>
              </div>
            </div>
            <SwitchToggle
              checked={settings.theme === 'dark'}
              onChange={(isDark) =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  theme: isDark ? 'dark' : 'light',
                }))
              }
              label="Dark Mode"
            />
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-[#E6DCE1] dark:border-[#2E242A]">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#7D6D75]" />
              <span className="text-xs font-medium text-[#1E161A] dark:text-[#F4ECEF]">
                Batas Memori Latar Belakang
              </span>
            </div>
            <select
              aria-label="Batas memori"
              value={settings.lowMemory.memoryCapMb}
              onChange={(e) =>
                onUpdateSettings((prev) => ({
                  ...prev,
                  lowMemory: {
                    ...prev.lowMemory,
                    memoryCapMb: Number(e.target.value) as 16 | 24 | 32,
                  },
                }))
              }
              className="min-h-[38px] px-3 py-1 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-xs font-mono text-[#1E161A] dark:text-[#F4ECEF]"
            >
              <option value={16}>16 MB (Ultra Ringan)</option>
              <option value={24}>24 MB (Standar)</option>
              <option value={32}>32 MB (Buffer Besar)</option>
            </select>
          </div>

          {!isInstalled && (isInstallable || isIOS) && (
            <div className="pt-3 border-t border-[#E6DCE1] dark:border-[#2E242A] flex items-center justify-between gap-3">
              <p className="text-xs text-[#5C4D54] dark:text-[#B8A8B0]">
                Pasang Oyrus dnst sebagai aplikasi mandiri di perangkat Anda
              </p>
              {isInstallable ? (
                <button
                  type="button"
                  onClick={install}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#8E3B5B] dark:bg-[#E8A0B8] text-white dark:text-[#1E1117] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Pasang Aplikasi</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowIOSGuide((v) => !v)}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#E6DCE1] dark:border-[#3B2E36] text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Cara Pasang iOS
                </button>
              )}
            </div>
          )}

          {showIOSGuide && (
            <p className="text-xs text-[#5C4D54] dark:text-[#C9B9C1] bg-[#F4EEF1] dark:bg-[#261E23] p-3 rounded-xl">
              Ketuk tombol <strong>Bagikan (Share)</strong> di Safari lalu pilih{' '}
              <strong>Tambahkan ke Layar Utama</strong>.
            </p>
          )}
        </section>
      </div>
    </div>
  );
};
