import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Moon,
  Power,
  RefreshCw,
  Shield,
  Sliders,
  Sun,
  Wifi,
  Zap,
} from 'lucide-react';
import type {
  AppSettings,
  ConnectionState,
  SlowDnsType,
  TrafficPoint,
  TunnelMethod,
  TunnelMode,
  TunnelProfile,
  TunnelStats,
} from '../types/tunnel';
import { generateHexPublicKey, isValidHexKey } from '../utils/cryptoConfig';
import { formatBytes, formatDuration, formatSpeed } from '../utils/storage';

interface HomeViewProps {
  profile: TunnelProfile;
  settings: AppSettings;
  connectionState: ConnectionState;
  stats: TunnelStats;
  trafficHistory: TrafficPoint[];
  probeResult: {
    reachable: boolean;
    latencyMs: number;
    protocol: string;
    details: string;
  } | null;
  isProbing: boolean;
  onUpdateProfile: (patch: Partial<TunnelProfile>) => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onSimulateDrop: () => void;
  onRunDnsProbe: () => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onOpenLogs: () => void;
}

const MODES: TunnelMode[] = ['Standard', 'HCR'];
const METHODS: TunnelMethod[] = ['Payload', 'Enhanced', 'TLS', 'SlowDNS'];
const SLOWDNS_TYPES: { value: SlowDnsType; label: string }[] = [
  { value: 'RX', label: 'RX (HTTP Custom Stable)' },
  { value: 'DNSTT', label: 'DNSTT (Noise + KCP)' },
  { value: 'DoH', label: 'DoH (DNS over HTTPS)' },
  { value: 'DoT', label: 'DoT (DNS over TLS)' },
];

export const HomeView: React.FC<HomeViewProps> = ({
  profile,
  settings,
  connectionState,
  stats,
  trafficHistory,
  probeResult,
  isProbing,
  onUpdateProfile,
  onConnect,
  onDisconnect,
  onSimulateDrop,
  onRunDnsProbe,
  onToggleTheme,
  onOpenSettings,
  onOpenLogs,
}) => {
  const [showPassword, setShowPassword] = useState(false);

  const isConnected = connectionState === 'connected';
  const isConnecting = connectionState === 'connecting' || connectionState === 'calibrating';
  const isReconnecting = connectionState === 'reconnecting';
  const isBusy = isConnected || isConnecting || isReconnecting;
  const keyValid = isValidHexKey(profile.publicKey);

  const statusMeta: Record<
    ConnectionState,
    { label: string; sub: string; accent: string; icon: React.ReactNode }
  > = {
    disconnected: {
      label: 'Terputus',
      sub: 'Siap menghubungkan SlowDNS / DNSTT tunnel',
      accent: 'text-[#5C4D54] dark:text-[#B8A8B0]',
      icon: <Shield className="w-5 h-5 text-[#7D6D75] dark:text-[#9F8D96]" />,
    },
    calibrating: {
      label: 'Kalibrasi QNAME & EDNS0',
      sub: `Menguji batas DNS resolver ${profile.dnsServer}...`,
      accent: 'text-amber-600 dark:text-amber-400',
      icon: <RefreshCw className="w-5 h-5 text-amber-500 animate-spin" />,
    },
    connecting: {
      label: 'Menghubungkan Tunnel',
      sub: `Handshake ${profile.encryptionProtocol}...`,
      accent: 'text-amber-600 dark:text-amber-400',
      icon: <RefreshCw className="w-5 h-5 text-amber-500 animate-spin" />,
    },
    connected: {
      label: 'Terhubung',
      sub: `${profile.slowDnsType} aktif · Uptime ${formatDuration(stats.uptimeSec)}`,
      accent: 'text-emerald-600 dark:text-emerald-400',
      icon: <CheckCircle2 className="w-5 h-5 text-emerald-500" />,
    },
    reconnecting: {
      label: 'Menghubungkan Ulang Otomatis',
      sub: `Auto-reconnect percobaan #${stats.reconnectAttempts} · Menjaga sesi latar belakang`,
      accent: 'text-amber-600 dark:text-amber-400',
      icon: <RefreshCw className="w-5 h-5 text-amber-500 animate-spin" />,
    },
    error: {
      label: 'Koneksi Gagal',
      sub: 'Periksa konfigurasi DNS, NS, kunci publik, atau token',
      accent: 'text-rose-600 dark:text-rose-400',
      icon: <AlertCircle className="w-5 h-5 text-rose-500" />,
    },
  };

  const currentStatus = statusMeta[connectionState];

  // Mini SVG sparkline for live throughput
  const maxKbps = Math.max(100, ...trafficHistory.map((p) => p.rxKbps));
  const sparkPoints = trafficHistory
    .map((pt, idx) => {
      const x = (idx / Math.max(1, trafficHistory.length - 1)) * 280;
      const y = 44 - (pt.rxKbps / maxKbps) * 38;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column (5 cols on desktop): Connection Control & Real-Time Telemetry */}
      <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-24">
        {/* Main Connection Card */}
        <section className="rounded-2xl bg-white dark:bg-[#1D171B] border border-[#E6DCE1] dark:border-[#32272E] p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-[#F4EEF1] dark:bg-[#2A2026] flex items-center justify-center shrink-0">
                {currentStatus.icon}
              </div>
              <div className="min-w-0">
                <h1 className={`font-display text-lg font-bold truncate ${currentStatus.accent}`}>
                  {currentStatus.label}
                </h1>
                <p className="text-xs text-[#5C4D54] dark:text-[#B8A8B0] truncate">
                  {currentStatus.sub}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleTheme}
              title={settings.theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}
              className="hidden lg:flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#E6DCE1] dark:border-[#352A31] text-[#5C4D54] dark:text-[#C9B9C1] hover:bg-[#F4EEF1] dark:hover:bg-[#261E23]"
            >
              {settings.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          {/* Unboxed metadata strip */}
          <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#6D5D65] dark:text-[#9F8D96]">
            <span className="font-medium text-[#1E161A] dark:text-[#E7DCE1]">{profile.name}</span>
            <span aria-hidden="true">·</span>
            <span>{profile.mode}</span>
            <span aria-hidden="true">·</span>
            <span>{profile.slowDnsType}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{stats.ramUsageMb.toFixed(1)} MB RAM</span>
          </div>

          {/* Primary Connect / Disconnect CTA */}
          <div className="mt-5 flex items-center gap-2.5">
            <button
              type="button"
              onClick={isBusy ? onDisconnect : onConnect}
              className={`flex-1 min-h-[48px] px-5 py-3 rounded-xl font-display font-semibold text-sm flex items-center justify-center gap-2 transition-transform active:scale-[0.99] cursor-pointer whitespace-nowrap ${
                isBusy
                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                  : 'bg-[#8E3B5B] hover:bg-[#7A304D] dark:bg-[#E8A0B8] dark:hover:bg-[#DFA0B5] text-white dark:text-[#1E1117]'
              }`}
            >
              <Power className="w-4 h-4" />
              <span>
                {isConnected
                  ? 'Putuskan Koneksi'
                  : isReconnecting
                  ? 'Hentikan Auto-Reconnect'
                  : isConnecting
                  ? 'Menghubungkan...'
                  : 'Hubungkan Tunnel'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              title="Pengaturan SlowDNS & Keamanan"
              className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl border border-[#E6DCE1] dark:border-[#352A31] text-[#5C4D54] dark:text-[#C9B9C1] hover:bg-[#F4EEF1] dark:hover:bg-[#261E23]"
            >
              <Sliders className="w-4 h-4" />
            </button>
          </div>

          {/* Live Speed & Latency Metrics (2x2 clean grid) */}
          <div className="mt-5 pt-4 border-t border-[#E6DCE1] dark:border-[#2E242A] grid grid-cols-2 gap-4">
            <div>
              <p className="text-[11px] text-[#7D6D75] dark:text-[#9F8D96]">Unduh / Unggah</p>
              <p className="mt-0.5 text-sm font-mono font-semibold tabular-nums text-[#1E161A] dark:text-[#F4ECEF]">
                {formatSpeed(stats.rxKbps)} / {formatSpeed(stats.txKbps)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#7D6D75] dark:text-[#9F8D96]">Latensi DNS & Jitter</p>
              <p className="mt-0.5 text-sm font-mono font-semibold tabular-nums text-[#1E161A] dark:text-[#F4ECEF]">
                {stats.latencyMs > 0 ? `${stats.latencyMs} ms (±${stats.jitterMs})` : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#7D6D75] dark:text-[#9F8D96]">Total Penggunaan</p>
              <p className="mt-0.5 text-sm font-mono font-semibold tabular-nums text-[#1E161A] dark:text-[#F4ECEF]">
                {formatBytes(stats.totalRxBytes + stats.totalTxBytes)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[#7D6D75] dark:text-[#9F8D96]">Sesi KCP & QNAME</p>
              <p className="mt-0.5 text-sm font-mono font-semibold tabular-nums text-[#1E161A] dark:text-[#F4ECEF]">
                {isConnected ? `${stats.activeSessions} sesi · ${stats.calibratedQname}B` : `${profile.sessions} siap`}
              </p>
            </div>
          </div>

          {/* Mini Real-Time Sparkline */}
          <div className="mt-4 pt-3 border-t border-[#E6DCE1] dark:border-[#2E242A]">
            <div className="flex items-center justify-between text-[11px] text-[#7D6D75] dark:text-[#9F8D96] mb-1.5">
              <span>Grafik Trafik 30 Detik</span>
              <button
                type="button"
                onClick={onOpenLogs}
                className="font-medium text-[#8E3B5B] dark:text-[#E8A0B8] hover:underline whitespace-nowrap"
              >
                Dashboard Lengkap
              </button>
            </div>
            <svg viewBox="0 0 280 48" className="w-full h-12 overflow-visible" aria-label="Grafik trafik real-time">
              <polyline
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-[#8E3B5B] dark:text-[#E8A0B8]"
                points={sparkPoints}
              />
            </svg>
          </div>

          {/* Interactive Auto-Reconnect & Notification Test */}
          {isConnected && (
            <div className="mt-4 pt-3 border-t border-[#E6DCE1] dark:border-[#2E242A] flex items-center justify-between gap-3">
              <span className="text-xs text-[#5C4D54] dark:text-[#B8A8B0]">
                Auto-reconnect: {settings.autoReconnect.enabled ? 'Aktif' : 'Nonaktif'}
              </span>
              <button
                type="button"
                onClick={onSimulateDrop}
                className="px-3 py-1.5 rounded-lg text-xs font-medium border border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Uji Putus & Rekoneksi
              </button>
            </div>
          )}
        </section>

        {/* Security & Forwarding Summary */}
        <section className="rounded-2xl bg-white dark:bg-[#1D171B] border border-[#E6DCE1] dark:border-[#32272E] p-4 space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[#6D5D65] dark:text-[#9F8D96]">Enkripsi Protokol</span>
            <span className="font-mono font-medium text-[#1E161A] dark:text-[#F4ECEF] truncate max-w-[60%]">
              {profile.encryptionProtocol}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#6D5D65] dark:text-[#9F8D96]">UDP Forwarder</span>
            <span className="font-mono font-medium text-[#1E161A] dark:text-[#F4ECEF]">
              {profile.udpForwarder.enabled
                ? `Aktif (127.0.0.1:${profile.udpForwarder.listenPort})`
                : 'Nonaktif'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#6D5D65] dark:text-[#9F8D96]">Autentikasi Token</span>
            <span className="font-mono font-medium text-[#1E161A] dark:text-[#F4ECEF]">
              {profile.tokenAuth.enabled ? `Aktif (${profile.tokenAuth.headerMode})` : 'Nonaktif'}
            </span>
          </div>
        </section>
      </div>

      {/* Right Column (7 cols on desktop): HTTP Custom-Model Tunnel Configuration */}
      <div className="lg:col-span-7 space-y-5">
        {/* Mode & Metode Selection */}
        <section className="rounded-2xl bg-white dark:bg-[#1D171B] border border-[#E6DCE1] dark:border-[#32272E] p-5 space-y-5">
          <div>
            <label className="block text-xs font-semibold text-[#5C4D54] dark:text-[#C9B9C1] mb-2.5">
              Mode Tunnel
            </label>
            <div className="flex flex-wrap gap-2">
              {MODES.map((m) => {
                const active = profile.mode === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onUpdateProfile({ mode: m })}
                    className={`min-h-[40px] px-4 py-2 rounded-xl text-sm font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#8E3B5B]/12 dark:bg-[#603846] border-[#8E3B5B] dark:border-[#E8A0B8]/50 text-[#8E3B5B] dark:text-[#F9D8E3]'
                        : 'bg-transparent border-[#E6DCE1] dark:border-[#352A31] text-[#5C4D54] dark:text-[#B8A8B0] hover:bg-[#F4EEF1] dark:hover:bg-[#261E23]'
                    }`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-4 border-t border-[#E6DCE1] dark:border-[#2E242A]">
            <label className="block text-xs font-semibold text-[#5C4D54] dark:text-[#C9B9C1] mb-2.5">
              Metode
            </label>
            <div className="flex flex-wrap gap-2">
              {METHODS.map((mtd) => {
                const active = profile.method === mtd;
                return (
                  <button
                    key={mtd}
                    type="button"
                    onClick={() => onUpdateProfile({ method: mtd })}
                    className={`min-h-[40px] px-4 py-2 rounded-xl text-sm font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#8E3B5B]/12 dark:bg-[#603846] border-[#8E3B5B] dark:border-[#E8A0B8]/50 text-[#8E3B5B] dark:text-[#F9D8E3]'
                        : 'bg-transparent border-[#E6DCE1] dark:border-[#352A31] text-[#5C4D54] dark:text-[#B8A8B0] hover:bg-[#F4EEF1] dark:hover:bg-[#261E23]'
                    }`}
                  >
                    {mtd}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* SlowDNS / DNSTT Parameters */}
        <section className="rounded-2xl bg-white dark:bg-[#1D171B] border border-[#E6DCE1] dark:border-[#32272E] p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-[#1E161A] dark:text-[#F4ECEF]">
              Konfigurasi SlowDNS / DNSTT
            </h2>
            <button
              type="button"
              onClick={onRunDnsProbe}
              disabled={isProbing}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium border border-[#E6DCE1] dark:border-[#3B2E36] text-[#8E3B5B] dark:text-[#E8A0B8] hover:bg-[#F4EEF1] dark:hover:bg-[#261E23] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {isProbing ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Wifi className="w-3.5 h-3.5" />
              )}
              <span>{isProbing ? 'Menguji...' : 'Uji DNS'}</span>
            </button>
          </div>

          {probeResult && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs border ${
                probeResult.reachable
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-300'
              }`}
            >
              <span className="font-semibold">{probeResult.protocol}: </span>
              <span>{probeResult.details}</span>
            </div>
          )}

          {/* Type */}
          <div>
            <label
              htmlFor="slowdns-type"
              className="block text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0] mb-1.5"
            >
              Type
            </label>
            <select
              id="slowdns-type"
              value={profile.slowDnsType}
              onChange={(e) => onUpdateProfile({ slowDnsType: e.target.value as SlowDnsType })}
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm text-[#1E161A] dark:text-[#F4ECEF] focus:outline-none focus:border-[#8E3B5B] dark:focus:border-[#E8A0B8]"
            >
              {SLOWDNS_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          {/* DNS Server */}
          <div>
            <label
              htmlFor="dns-server"
              className="block text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0] mb-1.5"
            >
              DNS (Domain Name System)
            </label>
            <input
              id="dns-server"
              type="text"
              value={profile.dnsServer}
              onChange={(e) => onUpdateProfile({ dnsServer: e.target.value })}
              placeholder="1.1.1.1 atau https://dns.google/dns-query"
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm font-mono text-[#1E161A] dark:text-[#F4ECEF] focus:outline-none focus:border-[#8E3B5B] dark:focus:border-[#E8A0B8]"
            />
            <p className="mt-1.5 text-[11px] leading-relaxed text-[#7D6D75] dark:text-[#9F8D96]">
              Alamat polos atau <span className="font-mono">udp://</span> untuk DNS biasa,{' '}
              <span className="font-mono">https://</span> untuk DoH,{' '}
              <span className="font-mono">tls://</span> atau{' '}
              <span className="font-mono">dot://</span> untuk DoT. Contoh: 8.8.8.8,
              https://dns.google/dns-query, atau tls://1.1.1.1
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {['1.1.1.1', '8.8.8.8', 'https://cloudflare-dns.com/dns-query', 'tls://9.9.9.9:853'].map(
                (preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onUpdateProfile({ dnsServer: preset })}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-mono bg-[#F4EEF1] dark:bg-[#261E23] text-[#5C4D54] dark:text-[#C9B9C1] hover:text-[#8E3B5B] dark:hover:text-[#E8A0B8] cursor-pointer"
                  >
                    {preset}
                  </button>
                )
              )}
            </div>
          </div>

          {/* Nameserver (NS) */}
          <div>
            <label
              htmlFor="ns-domain"
              className="block text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0] mb-1.5"
            >
              NS (Nameserver)
            </label>
            <input
              id="ns-domain"
              type="text"
              value={profile.nameserver}
              onChange={(e) => onUpdateProfile({ nameserver: e.target.value })}
              placeholder="dns10.example.web.id"
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm font-mono text-[#1E161A] dark:text-[#F4ECEF] focus:outline-none focus:border-[#8E3B5B] dark:focus:border-[#E8A0B8]"
            />
          </div>

          {/* Public Key */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="public-key"
                className="text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0]"
              >
                Kunci publik
              </label>
              <button
                type="button"
                onClick={() => onUpdateProfile({ publicKey: generateHexPublicKey() })}
                className="text-[11px] font-medium text-[#8E3B5B] dark:text-[#E8A0B8] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <KeyRound className="w-3 h-3" />
                <span>Buat Kunci Baru</span>
              </button>
            </div>
            <input
              id="public-key"
              type="text"
              value={profile.publicKey}
              onChange={(e) => onUpdateProfile({ publicKey: e.target.value })}
              placeholder="5249f47e639a404f..."
              className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border text-sm font-mono text-[#1E161A] dark:text-[#F4ECEF] focus:outline-none ${
                keyValid
                  ? 'border-[#DFD2D8] dark:border-[#41333B] focus:border-[#8E3B5B] dark:focus:border-[#E8A0B8]'
                  : 'border-rose-500'
              }`}
            />
            {!keyValid && (
              <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">
                Kunci publik harus berupa heksadesimal 32–128 karakter.
              </p>
            )}
          </div>
        </section>

        {/* Akun SSH / Tunnel Endpoint */}
        <section className="rounded-2xl bg-white dark:bg-[#1D171B] border border-[#E6DCE1] dark:border-[#32272E] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-[#1E161A] dark:text-[#F4ECEF]">
              Akun SSH & Endpoint
            </h2>
            <span className="text-xs text-[#7D6D75] dark:text-[#9F8D96] flex items-center gap-1">
              <Zap className="w-3.5 h-3.5 text-[#8E3B5B] dark:text-[#E8A0B8]" />
              <span>{profile.sessions} sesi</span>
            </span>
          </div>

          <div>
            <label
              htmlFor="ssh-host"
              className="block text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0] mb-1.5"
            >
              SSH Host:Port
            </label>
            <input
              id="ssh-host"
              type="text"
              value={profile.sshHost}
              onChange={(e) => onUpdateProfile({ sshHost: e.target.value })}
              placeholder="vpn10.example.web.id:53"
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm font-mono text-[#1E161A] dark:text-[#F4ECEF] focus:outline-none focus:border-[#8E3B5B] dark:focus:border-[#E8A0B8]"
            />
            <p className="mt-1 text-[11px] text-[#7D6D75] dark:text-[#9F8D96]">
              Gunakan host:port, contoh ssh.example.com:22 atau [2001:db8::1]:22
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="ssh-user"
                className="block text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0] mb-1.5"
              >
                Nama pengguna SSH
              </label>
              <input
                id="ssh-user"
                type="text"
                value={profile.sshUsername}
                onChange={(e) => onUpdateProfile({ sshUsername: e.target.value })}
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm text-[#1E161A] dark:text-[#F4ECEF] focus:outline-none focus:border-[#8E3B5B] dark:focus:border-[#E8A0B8]"
              />
            </div>

            <div>
              <label
                htmlFor="ssh-pass"
                className="block text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0] mb-1.5"
              >
                Kata sandi SSH
              </label>
              <div className="relative">
                <input
                  id="ssh-pass"
                  type={showPassword ? 'text' : 'password'}
                  value={profile.sshPassword}
                  onChange={(e) => onUpdateProfile({ sshPassword: e.target.value })}
                  className="w-full min-h-[46px] pl-3.5 pr-11 py-2.5 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm text-[#1E161A] dark:text-[#F4ECEF] focus:outline-none focus:border-[#8E3B5B] dark:focus:border-[#E8A0B8]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#7D6D75] dark:text-[#9F8D96] hover:text-[#1E161A] dark:hover:text-[#F4ECEF]"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
