import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  Moon,
  Plus,
  Power,
  RefreshCw,
  Shield,
  Sliders,
  Sun,
  Trash2,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import type {
  AppSettings,
  ConnectionState,
  TrafficPoint,
  TunnelMethod,
  TunnelMode,
  TunnelProfile,
  TunnelStats,
} from '../types/tunnel';
import {
  MENU_USAGE_GUIDES,
  METHOD_DESCRIPTIONS,
  MODE_DESCRIPTIONS,
  SLOWDNS_TYPE_OPTIONS,
} from '../data/presets';
import {
  generateAuthToken,
  generateHexPublicKey,
  isValidHexKey,
} from '../utils/cryptoConfig';
import { formatBytes, formatDuration, formatSpeed } from '../utils/storage';

interface HomeViewProps {
  profile: TunnelProfile;
  profiles: TunnelProfile[];
  activeProfileId: string;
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
  batchProbeResults: Record<
    string,
    { reachable: boolean; latencyMs: number; protocol: string; details: string }
  >;
  isProbing: boolean;
  onSelectProfile: (id: string) => void;
  onAddProfile: (profile: TunnelProfile) => void;
  onDuplicateProfile: (profile: TunnelProfile) => void;
  onDeleteProfile: (id: string) => void;
  onUpdateProfile: (patch: Partial<TunnelProfile>) => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onSimulateDrop: () => void;
  onSimulateDnsFailover: () => void;
  onRunDnsProbe: () => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onOpenLogs: () => void;
}

const MODES: TunnelMode[] = ['Standard', 'HCR'];
const METHODS: TunnelMethod[] = ['Payload', 'Enhanced', 'TLS', 'SlowDNS'];

const FALLBACK_PRESETS = [
  '8.8.8.8',
  '9.9.9.9',
  'https://cloudflare-dns.com/dns-query',
  'https://dns.google/dns-query',
  'tls://1.1.1.1:853',
];

export const HomeView: React.FC<HomeViewProps> = ({
  profile,
  profiles,
  activeProfileId,
  settings,
  connectionState,
  stats,
  trafficHistory,
  probeResult,
  batchProbeResults,
  isProbing,
  onSelectProfile,
  onAddProfile,
  onDuplicateProfile,
  onDeleteProfile,
  onUpdateProfile,
  onConnect,
  onDisconnect,
  onSimulateDrop,
  onSimulateDnsFailover,
  onRunDnsProbe,
  onToggleTheme,
  onOpenSettings,
  onOpenLogs,
}) => {
  const [showPassword, setShowPassword] = useState(false);
  const [typeMenuOpen, setTypeMenuOpen] = useState(false);
  const [showAllTypeGuide, setShowAllTypeGuide] = useState(false);
  const typeMenuRef = useRef<HTMLDivElement>(null);

  // Quick add account inline form state
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [qaName, setQaName] = useState('');
  const [qaDns, setQaDns] = useState('');
  const [qaNs, setQaNs] = useState('');
  const [qaPubKey, setQaPubKey] = useState('');
  const [qaSshHost, setQaSshHost] = useState('');
  const [qaSshUser, setQaSshUser] = useState('');
  const [qaSshPass, setQaSshPass] = useState('');

  // Fallback DNS add state
  const [newFallbackDns, setNewFallbackDns] = useState('');

  // Focus tracker so instruction text on SlowDNS account columns disappears immediately when clicked
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const hint = (field: string, text: string) => (focusedField === field ? '' : text);
  const bindFocus = (field: string) => ({
    onFocus: () => setFocusedField(field),
    onBlur: () => setFocusedField((prev) => (prev === field ? null : prev)),
  });

  useEffect(() => {
    if (!typeMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (typeMenuRef.current && !typeMenuRef.current.contains(e.target as Node)) {
        setTypeMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTypeMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [typeMenuOpen]);

  const activeTypeInfo =
    SLOWDNS_TYPE_OPTIONS.find((opt) => opt.value === profile.slowDnsType) ??
    SLOWDNS_TYPE_OPTIONS[5];

  const isConnected = connectionState === 'connected';
  const isConnecting = connectionState === 'connecting' || connectionState === 'calibrating';
  const isReconnecting = connectionState === 'reconnecting';
  const isBusy = isConnected || isConnecting || isReconnecting;
  const keyValid = isValidHexKey(profile.publicKey);

  const handleQuickAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const created: TunnelProfile = {
      ...profile,
      id: `prof-${Date.now()}`,
      name: qaName.trim() || `Akun SlowDNS #${profiles.length + 1}`,
      dnsServer: qaDns.trim() || profile.dnsServer,
      nameserver: qaNs.trim() || profile.nameserver,
      publicKey: qaPubKey.trim() || generateHexPublicKey(),
      sshHost: qaSshHost.trim() || profile.sshHost,
      sshUsername: qaSshUser.trim() || profile.sshUsername,
      sshPassword: qaSshPass.trim() || profile.sshPassword,
      tokenAuth: {
        ...profile.tokenAuth,
        token: generateAuthToken(),
      },
      updatedAt: new Date().toISOString(),
    };
    onAddProfile(created);
    setQaName('');
    setQaDns('');
    setQaNs('');
    setQaPubKey('');
    setQaSshHost('');
    setQaSshUser('');
    setQaSshPass('');
    setShowQuickAdd(false);
  };

  const handleAddFallbackDns = (valueToAdd?: string) => {
    const candidate = (valueToAdd ?? newFallbackDns).trim();
    if (!candidate) return;
    if (
      candidate === profile.dnsServer.trim() ||
      profile.fallbackDnsServers.includes(candidate)
    ) {
      setNewFallbackDns('');
      return;
    }
    onUpdateProfile({
      fallbackDnsServers: [...profile.fallbackDnsServers, candidate],
    });
    if (!valueToAdd) setNewFallbackDns('');
  };

  const handleRemoveFallbackDns = (target: string) => {
    onUpdateProfile({
      fallbackDnsServers: profile.fallbackDnsServers.filter((s) => s !== target),
    });
  };

  const handleMoveFallback = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= profile.fallbackDnsServers.length) return;
    const copy = [...profile.fallbackDnsServers];
    const temp = copy[idx];
    copy[idx] = copy[nextIdx];
    copy[nextIdx] = temp;
    onUpdateProfile({ fallbackDnsServers: copy });
  };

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

  const maxKbps = Math.max(100, ...trafficHistory.map((p) => p.rxKbps));
  const sparkPoints = trafficHistory
    .map((pt, idx) => {
      const x = (idx / Math.max(1, trafficHistory.length - 1)) * 280;
      const y = 44 - (pt.rxKbps / maxKbps) * 38;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const primaryProbe = batchProbeResults[profile.dnsServer.trim()];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Column 1 (3 cols on desktop): Quick Multi-Account Switcher & Adder */}
      <div className="lg:col-span-3 space-y-4 lg:sticky lg:top-24">
        <section className="rounded-2xl bg-white dark:bg-[#1D171B] border border-[#E6DCE1] dark:border-[#32272E] p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-[#1E161A] dark:text-[#F4ECEF] truncate">
                Akun SlowDNS ({profiles.length})
              </h2>
              <p className="text-[11px] text-[#6D5D65] dark:text-[#9F8D96]">
                Ketuk akun untuk ganti cepat
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowQuickAdd((v) => !v)}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#8E3B5B] hover:bg-[#7A304D] dark:bg-[#E8A0B8] dark:hover:bg-[#DFA0B5] text-white dark:text-[#1E1117] text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showQuickAdd ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{showQuickAdd ? 'Batal' : 'Tambah'}</span>
            </button>
          </div>

          {showQuickAdd && (
            <form
              onSubmit={handleQuickAddSubmit}
              className="rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#E6DCE1] dark:border-[#352A31] p-3 space-y-2.5"
            >
              <p className="text-xs font-semibold text-[#1E161A] dark:text-[#F4ECEF]">
                Tambah Akun SlowDNS Baru
              </p>
              <input
                type="text"
                value={qaName}
                onChange={(e) => setQaName(e.target.value)}
                {...bindFocus('qaName')}
                placeholder={hint('qaName', 'Petunjuk: Isi nama bebas akun SlowDNS (mis. Server SG)')}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-white dark:bg-[#1D171B] border border-[#DFD2D8] dark:border-[#41333B] text-xs text-[#1E161A] dark:text-[#F4ECEF]"
              />
              <input
                type="text"
                value={qaDns}
                onChange={(e) => setQaDns(e.target.value)}
                {...bindFocus('qaDns')}
                placeholder={hint('qaDns', 'Petunjuk: Isi DNS Utama (mis. 1.1.1.1 atau https://...)')}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-white dark:bg-[#1D171B] border border-[#DFD2D8] dark:border-[#41333B] text-xs font-mono text-[#1E161A] dark:text-[#F4ECEF]"
              />
              <input
                type="text"
                value={qaNs}
                onChange={(e) => setQaNs(e.target.value)}
                {...bindFocus('qaNs')}
                placeholder={hint('qaNs', 'Petunjuk: Isi domain Nameserver / NS dari server')}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-white dark:bg-[#1D171B] border border-[#DFD2D8] dark:border-[#41333B] text-xs font-mono text-[#1E161A] dark:text-[#F4ECEF]"
              />
              <input
                type="text"
                value={qaPubKey}
                onChange={(e) => setQaPubKey(e.target.value)}
                {...bindFocus('qaPubKey')}
                placeholder={hint('qaPubKey', 'Petunjuk: Tempel Public Key hex (kosong = buat otomatis)')}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-white dark:bg-[#1D171B] border border-[#DFD2D8] dark:border-[#41333B] text-xs font-mono text-[#1E161A] dark:text-[#F4ECEF]"
              />
              <input
                type="text"
                value={qaSshHost}
                onChange={(e) => setQaSshHost(e.target.value)}
                {...bindFocus('qaSshHost')}
                placeholder={hint('qaSshHost', 'Petunjuk: Isi Host:Port SSH (mis. server.anda:53)')}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-white dark:bg-[#1D171B] border border-[#DFD2D8] dark:border-[#41333B] text-xs font-mono text-[#1E161A] dark:text-[#F4ECEF]"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={qaSshUser}
                  onChange={(e) => setQaSshUser(e.target.value)}
                  {...bindFocus('qaSshUser')}
                  placeholder={hint('qaSshUser', 'Petunjuk: Username SSH')}
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1D171B] border border-[#DFD2D8] dark:border-[#41333B] text-xs text-[#1E161A] dark:text-[#F4ECEF]"
                />
                <input
                  type="password"
                  value={qaSshPass}
                  onChange={(e) => setQaSshPass(e.target.value)}
                  {...bindFocus('qaSshPass')}
                  placeholder={hint('qaSshPass', 'Petunjuk: Password SSH')}
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1D171B] border border-[#DFD2D8] dark:border-[#41333B] text-xs text-[#1E161A] dark:text-[#F4ECEF]"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[38px] rounded-lg bg-[#8E3B5B] hover:bg-[#7A304D] dark:bg-[#E8A0B8] dark:hover:bg-[#DFA0B5] text-white dark:text-[#1E1117] text-xs font-semibold cursor-pointer"
              >
                Simpan & Gunakan Akun
              </button>
            </form>
          )}

          {/* Account List (HTTP Custom Profil aesthetic) */}
          <div className="space-y-2 max-h-[360px] lg:max-h-[540px] overflow-y-auto pr-0.5">
            {profiles.map((item) => {
              const isSelected = item.id === activeProfileId;
              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-2.5 transition-colors flex items-center justify-between gap-2 ${
                    isSelected
                      ? 'bg-[#8E3B5B]/12 dark:bg-[#533442]/65 border-[#8E3B5B]/50 dark:border-[#E8A0B8]/40'
                      : 'bg-[#FBF9FA] dark:bg-[#231B20] border-[#E6DCE1] dark:border-[#32272E] hover:border-[#C9B9C1] dark:hover:border-[#4E3D47]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectProfile(item.id)}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <span
                      className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-display font-bold shrink-0 border ${
                        isSelected
                          ? 'bg-[#8E3B5B] dark:bg-[#F5DCE4] text-white dark:text-[#2A1720] border-transparent'
                          : 'bg-transparent border-[#C9B9C1] dark:border-[#5C4B54] text-[#5C4D54] dark:text-[#C9B9C1]'
                      }`}
                    >
                      S
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#1E161A] dark:text-[#F4ECEF] truncate">
                        {item.name}
                      </p>
                      <p className="text-[11px] font-mono text-[#8E3B5B] dark:text-[#E8A0B8] truncate">
                        {item.method} · {item.slowDnsType}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onDuplicateProfile(item)}
                      title={`Duplikat ${item.name}`}
                      aria-label={`Duplikat ${item.name}`}
                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-[#6D5D65] dark:text-[#B8A8B0] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {profiles.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteProfile(item.id)}
                        title={`Hapus ${item.name}`}
                        aria-label={`Hapus ${item.name}`}
                        className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Column 2 (4 cols on desktop): Connection Control, Real-Time Telemetry & Menu Guides */}
      <div className="lg:col-span-4 space-y-5 lg:sticky lg:top-24">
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

          <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#6D5D65] dark:text-[#9F8D96]">
            <span className="font-medium text-[#1E161A] dark:text-[#E7DCE1]">{profile.name}</span>
            <span aria-hidden="true">·</span>
            <span>{profile.mode}</span>
            <span aria-hidden="true">·</span>
            <span>{profile.slowDnsType}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{stats.ramUsageMb.toFixed(1)} MB RAM</span>
          </div>

          {isConnected && (
            <div className="mt-2 text-xs font-mono text-[#5C4D54] dark:text-[#C9B9C1]">
              DNS Aktif:{' '}
              <span className={stats.failoverActive ? 'text-amber-600 dark:text-amber-400 font-semibold' : 'text-emerald-600 dark:text-emerald-400 font-semibold'}>
                {stats.activeDnsServer}
              </span>
              {stats.failoverActive ? ' (Failover)' : ' (Utama)'}
            </div>
          )}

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

          {isConnected && (
            <div className="mt-4 pt-3 border-t border-[#E6DCE1] dark:border-[#2E242A] flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={onSimulateDnsFailover}
                className="px-3 py-1.5 rounded-lg text-xs font-medium border border-[#E6DCE1] dark:border-[#3B2E36] text-[#8E3B5B] dark:text-[#E8A0B8] hover:bg-[#F4EEF1] dark:hover:bg-[#261E23] whitespace-nowrap cursor-pointer"
              >
                Uji Failover DNS
              </button>
              <button
                type="button"
                onClick={onSimulateDrop}
                className="px-3 py-1.5 rounded-lg text-xs font-medium border border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 whitespace-nowrap cursor-pointer"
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

        {/* Keterangan Penggunaan Setiap Menu */}
        <section className="rounded-2xl bg-white dark:bg-[#1D171B] border border-[#E6DCE1] dark:border-[#32272E] p-4 space-y-3">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-[#8E3B5B] dark:text-[#E8A0B8] shrink-0" />
            <h2 className="font-display text-sm font-semibold text-[#1E161A] dark:text-[#F4ECEF]">
              Keterangan Penggunaan Menu
            </h2>
          </div>
          <div className="divide-y divide-[#E6DCE1] dark:divide-[#2E242A]">
            {MENU_USAGE_GUIDES.map((item) => (
              <div key={item.menu} className="py-2 first:pt-0 last:pb-0">
                <p className="text-xs font-semibold text-[#8E3B5B] dark:text-[#E8A0B8]">
                  {item.menu}
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#5C4D54] dark:text-[#B8A8B0]">
                  {item.usage}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Column 3 (5 cols on desktop): SlowDNS Configuration + Multi-DNS Failover + SSH Account */}
      <div className="lg:col-span-5 space-y-5">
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
            <p className="mt-2 text-[11px] leading-relaxed text-[#6D5D65] dark:text-[#9F8D96]">
              <span className="font-semibold text-[#1E161A] dark:text-[#E7DCE1]">{profile.mode}:</span>{' '}
              {MODE_DESCRIPTIONS[profile.mode]}
            </p>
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
            <p className="mt-2 text-[11px] leading-relaxed text-[#6D5D65] dark:text-[#9F8D96]">
              <span className="font-semibold text-[#1E161A] dark:text-[#E7DCE1]">{profile.method}:</span>{' '}
              {METHOD_DESCRIPTIONS[profile.method]}
            </p>
          </div>
        </section>

        {/* SlowDNS / DNSTT Parameters + Multi-DNS Failover */}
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
              <span>{isProbing ? 'Menguji DNS...' : 'Uji Semua DNS'}</span>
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

          {/* Type DNS Menu */}
          <div ref={typeMenuRef} className="relative">
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="slowdns-type-btn"
                className="text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0]"
              >
                Type
              </label>
              <button
                type="button"
                onClick={() => setShowAllTypeGuide((v) => !v)}
                className="text-[11px] font-medium text-[#8E3B5B] dark:text-[#E8A0B8] hover:underline cursor-pointer"
              >
                {showAllTypeGuide ? 'Tutup Panduan Tipe' : 'Lihat Semua Keterangan Tipe'}
              </button>
            </div>

            <button
              id="slowdns-type-btn"
              type="button"
              aria-haspopup="listbox"
              aria-expanded={typeMenuOpen}
              onClick={() => setTypeMenuOpen((o) => !o)}
              className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                typeMenuOpen
                  ? 'border-[#8E3B5B] dark:border-[#E8A0B8]'
                  : 'border-[#DFD2D8] dark:border-[#41333B]'
              }`}
            >
              <div className="min-w-0 flex items-center gap-2.5">
                <span className="text-sm font-semibold text-[#1E161A] dark:text-[#F4ECEF] shrink-0">
                  {activeTypeInfo.label}
                </span>
                <span className="text-xs text-[#6D5D65] dark:text-[#9F8D96] truncate">
                  — {activeTypeInfo.tagline}
                </span>
              </div>
              {typeMenuOpen ? (
                <ChevronUp className="w-4 h-4 text-[#8E3B5B] dark:text-[#E8A0B8] shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#7D6D75] dark:text-[#9F8D96] shrink-0" />
              )}
            </button>

            {typeMenuOpen && (
              <div
                role="listbox"
                aria-label="Pilih Tipe Query DNS"
                className="mt-1.5 rounded-2xl bg-white dark:bg-[#231B20] border border-[#E6DCE1] dark:border-[#3D2F37] shadow-xl overflow-hidden divide-y divide-[#EFE6EA] dark:divide-[#2F242B] max-h-80 overflow-y-auto"
              >
                {SLOWDNS_TYPE_OPTIONS.map((opt) => {
                  const selected = profile.slowDnsType === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        onUpdateProfile({ slowDnsType: opt.value });
                        setTypeMenuOpen(false);
                      }}
                      className={`w-full px-4 py-3 text-left flex items-start justify-between gap-3 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#8E3B5B]/10 dark:bg-[#603846]/55'
                          : 'hover:bg-[#F4EEF1] dark:hover:bg-[#2C2228]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[#1E161A] dark:text-[#F4ECEF]">
                            {opt.label}
                          </span>
                          <span className="text-[11px] text-[#6D5D65] dark:text-[#B8A8B0]">
                            · {opt.tagline}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-[#5C4D54] dark:text-[#A998A0]">
                          {opt.usage}
                        </p>
                      </div>
                      {selected && (
                        <Check className="w-4 h-4 text-[#8E3B5B] dark:text-[#E8A0B8] shrink-0 mt-0.5" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            <p className="mt-1.5 text-[11px] leading-relaxed text-[#6D5D65] dark:text-[#9F8D96]">
              <span className="font-semibold text-[#1E161A] dark:text-[#E7DCE1]">
                Kegunaan {activeTypeInfo.label}:
              </span>{' '}
              {activeTypeInfo.usage}
            </p>

            {showAllTypeGuide && (
              <div className="mt-2.5 rounded-xl bg-[#F4EEF1] dark:bg-[#141013] border border-[#E6DCE1] dark:border-[#2E242A] p-3.5 space-y-2.5">
                <p className="text-xs font-semibold text-[#1E161A] dark:text-[#F4ECEF]">
                  Panduan Penggunaan Semua Tipe DNS
                </p>
                <div className="divide-y divide-[#E6DCE1] dark:divide-[#2A2026]">
                  {SLOWDNS_TYPE_OPTIONS.map((opt) => (
                    <div key={opt.value} className="py-2 first:pt-0 last:pb-0 text-[11px]">
                      <span className="font-mono font-semibold text-[#8E3B5B] dark:text-[#E8A0B8]">
                        {opt.label}
                      </span>{' '}
                      <span className="text-[#5C4D54] dark:text-[#B8A8B0]">— {opt.usage}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* DNS Utama */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="dns-server"
                className="text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0]"
              >
                DNS Utama (Domain Name System)
              </label>
              {primaryProbe && (
                <span
                  className={`text-[11px] font-mono tabular-nums ${
                    primaryProbe.reachable
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {primaryProbe.reachable ? `Aktif · ${primaryProbe.latencyMs} ms` : 'Sibuk / Down'}
                </span>
              )}
            </div>
            <input
              id="dns-server"
              type="text"
              value={profile.dnsServer}
              onChange={(e) => onUpdateProfile({ dnsServer: e.target.value })}
              {...bindFocus('dns-server')}
              placeholder={hint(
                'dns-server',
                'Petunjuk: Isi IP/URL DNS utama (mis. 1.1.1.1 atau https://...)'
              )}
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm font-mono text-[#1E161A] dark:text-[#F4ECEF] focus:outline-none focus:border-[#8E3B5B] dark:focus:border-[#E8A0B8]"
            />
            <p className="mt-1.5 text-[11px] leading-relaxed text-[#7D6D75] dark:text-[#9F8D96]">
              Alamat polos atau <span className="font-mono">udp://</span> untuk DNS biasa,{' '}
              <span className="font-mono">https://</span> untuk DoH,{' '}
              <span className="font-mono">tls://</span> atau{' '}
              <span className="font-mono">dot://</span> untuk DoT.
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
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

          {/* DNS Alternatif / Cadangan (Failover Otomatis) */}
          <div className="pt-3 border-t border-[#E6DCE1] dark:border-[#2E242A] space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#1E161A] dark:text-[#F4ECEF]">
                  DNS Alternatif (Failover Otomatis)
                </p>
                <p className="mt-0.5 text-[11px] text-[#6D5D65] dark:text-[#9F8D96]">
                  Otomatis beralih ke DNS cadangan secara berurutan bila DNS utama sibuk, timeout, atau down.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={profile.dnsFailoverEnabled}
                aria-label="Aktifkan Failover DNS Otomatis"
                onClick={() =>
                  onUpdateProfile({ dnsFailoverEnabled: !profile.dnsFailoverEnabled })
                }
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 transition-colors ${
                  profile.dnsFailoverEnabled
                    ? 'bg-[#8E3B5B] dark:bg-[#E8A0B8] border-[#8E3B5B] dark:border-[#E8A0B8]'
                    : 'bg-[#DFD2D8] dark:bg-[#3A2E35] border-[#C9B9C1] dark:border-[#5C4B54]'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full shadow-sm transition-transform mt-0.5 ${
                    profile.dnsFailoverEnabled
                      ? 'translate-x-5 bg-white dark:bg-[#3A1927]'
                      : 'translate-x-0.5 bg-white dark:bg-[#9F8D96]'
                  }`}
                />
              </button>
            </div>

            {/* Daftar DNS Alternatif */}
            {profile.fallbackDnsServers.length > 0 ? (
              <div className="divide-y divide-[#E6DCE1] dark:divide-[#2E242A] rounded-xl border border-[#E6DCE1] dark:border-[#32272E] bg-[#FBF9FA] dark:bg-[#141013]">
                {profile.fallbackDnsServers.map((srv, idx) => {
                  const probeInfo = batchProbeResults[srv];
                  const isCurrentlyUsed = isConnected && stats.activeDnsServer === srv;
                  return (
                    <div
                      key={`${srv}-${idx}`}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] text-[#7D6D75] dark:text-[#8E7C86]">
                            #{idx + 1}
                          </span>
                          <span className="font-mono text-[#1E161A] dark:text-[#F4ECEF] truncate">
                            {srv}
                          </span>
                          {isCurrentlyUsed && (
                            <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                              · Sedang Dipakai
                            </span>
                          )}
                        </div>
                        {probeInfo && (
                          <p
                            className={`mt-0.5 text-[10px] font-mono tabular-nums ${
                              probeInfo.reachable
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {probeInfo.reachable
                              ? `Siap · ${probeInfo.latencyMs} ms (${probeInfo.protocol})`
                              : 'Tidak merespons'}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleMoveFallback(idx, -1)}
                          disabled={idx === 0}
                          aria-label="Naikkan prioritas"
                          className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg text-[#6D5D65] dark:text-[#B8A8B0] hover:bg-[#EFE6EA] dark:hover:bg-[#261E23] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveFallback(idx, 1)}
                          disabled={idx === profile.fallbackDnsServers.length - 1}
                          aria-label="Turunkan prioritas"
                          className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg text-[#6D5D65] dark:text-[#B8A8B0] hover:bg-[#EFE6EA] dark:hover:bg-[#261E23] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveFallbackDns(srv)}
                          aria-label={`Hapus DNS alternatif ${srv}`}
                          className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-[11px] text-[#7D6D75] dark:text-[#9F8D96]">
                Belum ada DNS alternatif. Tambahkan di bawah agar failover otomatis aktif.
              </p>
            )}

            {/* Input tambah DNS alternatif */}
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newFallbackDns}
                onChange={(e) => setNewFallbackDns(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddFallbackDns();
                  }
                }}
                {...bindFocus('newFallbackDns')}
                placeholder={hint(
                  'newFallbackDns',
                  'Petunjuk: Isi DNS alternatif bila DNS utama sibuk (mis. 8.8.8.8)'
                )}
                className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-xs font-mono text-[#1E161A] dark:text-[#F4ECEF] focus:outline-none focus:border-[#8E3B5B] dark:focus:border-[#E8A0B8]"
              />
              <button
                type="button"
                onClick={() => handleAddFallbackDns()}
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E6DCE1] dark:border-[#3B2E36] text-xs font-medium text-[#8E3B5B] dark:text-[#E8A0B8] hover:bg-[#F4EEF1] dark:hover:bg-[#261E23] whitespace-nowrap shrink-0 cursor-pointer"
              >
                + Tambah
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {FALLBACK_PRESETS.filter(
                (p) => p !== profile.dnsServer && !profile.fallbackDnsServers.includes(p)
              ).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleAddFallbackDns(preset)}
                  className="px-2 py-1 rounded-lg text-[11px] font-mono bg-[#F4EEF1] dark:bg-[#261E23] text-[#5C4D54] dark:text-[#C9B9C1] hover:text-[#8E3B5B] dark:hover:text-[#E8A0B8] cursor-pointer"
                >
                  + {preset}
                </button>
              ))}
            </div>
          </div>

          {/* Nameserver (NS) */}
          <div className="pt-2">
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
              {...bindFocus('ns-domain')}
              placeholder={hint(
                'ns-domain',
                'Petunjuk: Isi domain Nameserver (NS) dari server SlowDNS Anda'
              )}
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
              {...bindFocus('public-key')}
              placeholder={hint(
                'public-key',
                'Petunjuk: Tempel Public Key hex (32–128 karakter) dari server'
              )}
              className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border text-sm font-mono text-[#1E161A] dark:text-[#F4ECEF] focus:outline-none ${
                profile.publicKey.trim() === '' || keyValid
                  ? 'border-[#DFD2D8] dark:border-[#41333B] focus:border-[#8E3B5B] dark:focus:border-[#E8A0B8]'
                  : 'border-rose-500'
              }`}
            />
            {profile.publicKey.trim() !== '' && !keyValid && (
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
              {...bindFocus('ssh-host')}
              placeholder={hint(
                'ssh-host',
                'Petunjuk: Isi Host dan Port SSH tujuan (mis. server-anda.com:53)'
              )}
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
                {...bindFocus('ssh-user')}
                placeholder={hint('ssh-user', 'Petunjuk: Isi username SSH akun Anda')}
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
                  {...bindFocus('ssh-pass')}
                  placeholder={hint('ssh-pass', 'Petunjuk: Isi kata sandi SSH akun Anda')}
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
