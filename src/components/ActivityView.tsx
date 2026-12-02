import React, { useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  ActivityLogEntry,
  ConnectionState,
  LogLevel,
  TrafficPoint,
  TunnelProfile,
  TunnelStats,
} from '../types/tunnel';
import { ANDROID_KOTLIN_BUNDLE } from '../data/presets';
import { formatBytes, formatDuration, formatSpeed } from '../utils/storage';

interface ActivityViewProps {
  profile: TunnelProfile;
  connectionState: ConnectionState;
  stats: TunnelStats;
  trafficHistory: TrafficPoint[];
  logs: ActivityLogEntry[];
  onClearLogs: () => void;
}

export const ActivityView: React.FC<ActivityViewProps> = ({
  profile,
  connectionState,
  stats,
  trafficHistory,
  logs,
  onClearLogs,
}) => {
  const [subView, setSubView] = useState<'telemetry' | 'android'>('telemetry');
  const [levelFilter, setLevelFilter] = useState<'all' | LogLevel>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [selectedKotlinIdx, setSelectedKotlinIdx] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);

  const filteredLogs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return logs.filter((entry) => {
      if (levelFilter !== 'all' && entry.level !== levelFilter) return false;
      if (!q) return true;
      return (
        entry.message.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q) ||
        (entry.detail && entry.detail.toLowerCase().includes(q))
      );
    });
  }, [levelFilter, logs, searchTerm]);

  const handleExportLogs = () => {
    const lines = logs
      .map(
        (l) =>
          `[${l.timestamp}] [${l.level.toUpperCase()}] [${l.category}] ${l.message}${
            l.detail ? ` — ${l.detail}` : ''
          }`
      )
      .join('\n');
    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `oyrus-dnst-logs-${new Date().toISOString().slice(0, 10)}.log`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // SVG chart dimensions
  const chartW = 720;
  const chartH = 210;
  const maxVal = Math.max(
    120,
    ...trafficHistory.map((p) => Math.max(p.rxKbps, p.txKbps))
  );

  const rxPoints = trafficHistory
    .map((p, idx) => {
      const x = (idx / Math.max(1, trafficHistory.length - 1)) * chartW;
      const y = chartH - 18 - (p.rxKbps / maxVal) * (chartH - 34);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const txPoints = trafficHistory
    .map((p, idx) => {
      const x = (idx / Math.max(1, trafficHistory.length - 1)) * chartW;
      const y = chartH - 18 - (p.txKbps / maxVal) * (chartH - 34);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const rxAreaPoints = `0,${chartH - 18} ${rxPoints} ${chartW},${chartH - 18}`;
  const hoveredPoint = hoverIdx !== null ? trafficHistory[hoverIdx] : trafficHistory[trafficHistory.length - 1];

  const activeKotlinFile = ANDROID_KOTLIN_BUNDLE[selectedKotlinIdx];

  const handleCopyKotlin = async () => {
    await navigator.clipboard.writeText(activeKotlinFile.code);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleDownloadKotlinFile = () => {
    const blob = new Blob([activeKotlinFile.code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeKotlinFile.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const levelStyles: Record<LogLevel, string> = {
    info: 'text-[#5C4D54] dark:text-[#B8A8B0]',
    success: 'text-emerald-600 dark:text-emerald-400',
    warning: 'text-amber-600 dark:text-amber-400',
    error: 'text-rose-600 dark:text-rose-400',
  };

  const levelLabels: Record<LogLevel, string> = {
    info: 'INFO',
    success: 'OK',
    warning: 'PERINGATAN',
    error: 'ERROR',
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation switch */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-lg font-bold text-[#1E161A] dark:text-[#F4ECEF]">
            Statistik Real-Time & Log Lokal
          </h1>
          <p className="text-xs text-[#6D5D65] dark:text-[#9F8D96]">
            Pantau penggunaan data, jejak memori ringan, histori koneksi lokal, dan kode sumber Android
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EFE6EA] dark:bg-[#231B20]">
          <button
            type="button"
            onClick={() => setSubView('telemetry')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              subView === 'telemetry'
                ? 'bg-white dark:bg-[#3A2C34] text-[#1E161A] dark:text-[#F4ECEF] shadow-sm'
                : 'text-[#5C4D54] dark:text-[#B8A8B0]'
            }`}
          >
            Dashboard & Log
          </button>
          <button
            type="button"
            onClick={() => setSubView('android')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              subView === 'android'
                ? 'bg-white dark:bg-[#3A2C34] text-[#1E161A] dark:text-[#F4ECEF] shadow-sm'
                : 'text-[#5C4D54] dark:text-[#B8A8B0]'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Proyek Android (Kotlin)</span>
          </button>
        </div>
      </div>

      {subView === 'telemetry' ? (
        <>
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-white dark:bg-[#1D171B] border border-[#E6DCE1] dark:border-[#32272E] p-4">
              <p className="text-xs text-[#6D5D65] dark:text-[#9F8D96]">Unduh / Unggah</p>
              <p className="mt-1.5 text-lg font-mono font-bold tabular-nums text-[#1E161A] dark:text-[#F4ECEF]">
                {formatSpeed(stats.rxKbps)}
              </p>
              <p className="mt-0.5 text-xs font-mono tabular-nums text-[#7D6D75] dark:text-[#B8A8B0]">
                TX: {formatSpeed(stats.txKbps)}
              </p>
            </div>

            <div className="rounded-2xl bg-white dark:bg-[#1D171B] border border-[#E6DCE1] dark:border-[#32272E] p-4">
              <p className="text-xs text-[#6D5D65] dark:text-[#9F8D96]">Total Penggunaan Data</p>
              <p className="mt-1.5 text-lg font-mono font-bold tabular-nums text-[#1E161A] dark:text-[#F4ECEF]">
                {formatBytes(stats.totalRxBytes + stats.totalTxBytes)}
              </p>
              <p className="mt-0.5 text-xs font-mono tabular-nums text-[#7D6D75] dark:text-[#B8A8B0]">
                RX {formatBytes(stats.totalRxBytes)} · TX {formatBytes(stats.totalTxBytes)}
              </p>
            </div>

            <div className="rounded-2xl bg-white dark:bg-[#1D171B] border border-[#E6DCE1] dark:border-[#32272E] p-4">
              <p className="text-xs text-[#6D5D65] dark:text-[#9F8D96]">Latensi & Durasi</p>
              <p className="mt-1.5 text-lg font-mono font-bold tabular-nums text-[#1E161A] dark:text-[#F4ECEF]">
                {stats.latencyMs > 0 ? `${stats.latencyMs} ms` : '—'}
              </p>
              <p className="mt-0.5 text-xs font-mono tabular-nums text-[#7D6D75] dark:text-[#B8A8B0]">
                Uptime {formatDuration(stats.uptimeSec)} · Loss {stats.packetLossPct.toFixed(1)}%
              </p>
            </div>

            <div className="rounded-2xl bg-white dark:bg-[#1D171B] border border-[#E6DCE1] dark:border-[#32272E] p-4">
              <p className="text-xs text-[#6D5D65] dark:text-[#9F8D96]">Memori & Kalibrasi</p>
              <p className="mt-1.5 text-lg font-mono font-bold tabular-nums text-[#1E161A] dark:text-[#F4ECEF]">
                {stats.ramUsageMb.toFixed(1)} MB
              </p>
              <p className="mt-0.5 text-xs font-mono tabular-nums text-[#7D6D75] dark:text-[#B8A8B0]">
                QNAME {stats.calibratedQname}B · EDNS0 {stats.calibratedEdns0}B
              </p>
            </div>
          </div>

          {/* Live Dual Throughput Chart */}
          <section className="rounded-2xl bg-white dark:bg-[#1D171B] border border-[#E6DCE1] dark:border-[#32272E] p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="font-display text-base font-semibold text-[#1E161A] dark:text-[#F4ECEF]">
                  Grafik Trafik Real-Time (30 Detik Terakhir)
                </h2>
                <p className="text-xs text-[#6D5D65] dark:text-[#9F8D96]">
                  {connectionState === 'connected'
                    ? `Aliran terenkripsi ${profile.encryptionProtocol}`
                    : 'Hubungkan tunnel untuk melihat aliran data langsung'}
                </p>
              </div>
              {hoveredPoint && (
                <div className="text-xs font-mono tabular-nums text-[#5C4D54] dark:text-[#C9B9C1]">
                  {hoveredPoint.time} · Unduh {formatSpeed(hoveredPoint.rxKbps)} · Unggah{' '}
                  {formatSpeed(hoveredPoint.txKbps)}
                </div>
              )}
            </div>

            <div className="w-full overflow-hidden">
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full h-48 select-none"
                onMouseLeave={() => setHoverIdx(null)}
              >
                <defs>
                  <linearGradient id="rxGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#E8A0B8" stopOpacity="0.32" />
                    <stop offset="100%" stopColor="#E8A0B8" stopOpacity="0.02" />
                  </linearGradient>
                </defs>

                {[0.25, 0.5, 0.75].map((ratio) => {
                  const y = (chartH - 18) * ratio;
                  return (
                    <line
                      key={ratio}
                      x1="0"
                      y1={y}
                      x2={chartW}
                      y2={y}
                      stroke="currentColor"
                      strokeOpacity="0.1"
                      className="text-[#85737C]"
                    />
                  );
                })}

                <polygon points={rxAreaPoints} fill="url(#rxGrad)" />
                <polyline
                  fill="none"
                  stroke="#E8A0B8"
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                  points={rxPoints}
                />
                <polyline
                  fill="none"
                  stroke="#34D399"
                  strokeWidth="2"
                  strokeDasharray="4 3"
                  strokeLinejoin="round"
                  points={txPoints}
                />

                {trafficHistory.map((pt, idx) => {
                  const x = (idx / Math.max(1, trafficHistory.length - 1)) * chartW;
                  return (
                    <rect
                      key={`${pt.time}-${idx}`}
                      x={x - chartW / 60}
                      y={0}
                      width={chartW / 30}
                      height={chartH}
                      fill="transparent"
                      onMouseEnter={() => setHoverIdx(idx)}
                    />
                  );
                })}
              </svg>
            </div>

            <div className="mt-2 flex items-center gap-5 text-xs text-[#6D5D65] dark:text-[#9F8D96]">
              <span className="flex items-center gap-2">
                <span className="w-3 h-0.5 bg-[#E8A0B8] inline-block" />
                Unduh (RX)
              </span>
              <span className="flex items-center gap-2">
                <span className="w-3 h-0.5 bg-[#34D399] inline-block" />
                Unggah (TX)
              </span>
            </div>
          </section>

          {/* Local Persistent Activity Logs */}
          <section className="rounded-2xl bg-white dark:bg-[#1D171B] border border-[#E6DCE1] dark:border-[#32272E] p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[#1E161A] dark:text-[#F4ECEF]">
                  Log Aktivitas Lokal ({filteredLogs.length})
                </h2>
                <p className="text-xs text-[#6D5D65] dark:text-[#9F8D96]">
                  Tersimpan otomatis di penyimpanan lokal perangkat untuk pelacakan histori koneksi
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportLogs}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium border border-[#E6DCE1] dark:border-[#3B2E36] text-[#1E161A] dark:text-[#F4ECEF] hover:bg-[#F4EEF1] dark:hover:bg-[#261E23] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Ekspor .log</span>
                </button>
                <button
                  type="button"
                  onClick={onClearLogs}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Bersihkan Log</span>
                </button>
              </div>
            </div>

            {/* Filter Controls */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F4EEF1] dark:bg-[#141013] overflow-x-auto">
                {(['all', 'info', 'success', 'warning', 'error'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setLevelFilter(lvl)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                      levelFilter === lvl
                        ? 'bg-white dark:bg-[#2B2127] text-[#1E161A] dark:text-[#F4ECEF] shadow-sm'
                        : 'text-[#6D5D65] dark:text-[#9F8D96]'
                    }`}
                  >
                    {lvl === 'all' ? 'Semua' : levelLabels[lvl]}
                  </button>
                ))}
              </div>

              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#7D6D75] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Cari histori DNS, token, atau rekoneksi..."
                  className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-xs text-[#1E161A] dark:text-[#F4ECEF] focus:outline-none focus:border-[#8E3B5B] dark:focus:border-[#E8A0B8]"
                />
              </div>
            </div>

            {/* Log Table */}
            {filteredLogs.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#7D6D75] dark:text-[#9F8D96]">
                Tidak ada log aktivitas yang cocok dengan filter saat ini.
              </div>
            ) : (
              <div className="max-h-96 overflow-y-auto divide-y divide-[#E6DCE1] dark:divide-[#2A2026] border border-[#E6DCE1] dark:border-[#2E242A] rounded-xl bg-[#FBF9FA] dark:bg-[#141013]">
                {filteredLogs.map((entry) => {
                  const timeStr = new Date(entry.timestamp).toLocaleTimeString('id-ID', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  });
                  return (
                    <div key={entry.id} className="px-3.5 py-2.5 text-xs">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-mono tabular-nums text-[#7D6D75] dark:text-[#8E7C86]">
                          {timeStr}
                        </span>
                        <span className={`font-mono font-semibold ${levelStyles[entry.level]}`}>
                          [{levelLabels[entry.level]}]
                        </span>
                        <span className="font-medium text-[#8E3B5B] dark:text-[#E8A0B8]">
                          {entry.category}
                        </span>
                        <span className="text-[#1E161A] dark:text-[#F4ECEF]">{entry.message}</span>
                      </div>
                      {entry.detail && (
                        <p className="mt-0.5 font-mono text-[11px] text-[#6D5D65] dark:text-[#9F8D96]">
                          {entry.detail}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      ) : (
        /* Native Android Kotlin Project Export */
        <section className="rounded-2xl bg-white dark:bg-[#1D171B] border border-[#E6DCE1] dark:border-[#32272E] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[#1E161A] dark:text-[#F4ECEF]">
                Kode Sumber Android Native (Kotlin + VpnService)
              </h2>
              <p className="text-xs text-[#6D5D65] dark:text-[#9F8D96]">
                Arsitektur ringan untuk Android Studio (R8 minify, target RAM &lt; 18 MB, Foreground VpnService)
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyKotlin}
                className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium border border-[#E6DCE1] dark:border-[#3B2E36] text-[#1E161A] dark:text-[#F4ECEF] hover:bg-[#F4EEF1] dark:hover:bg-[#261E23] flex items-center gap-1.5 cursor-pointer"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCode ? 'Tersalin' : 'Salin Kode'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadKotlinFile}
                className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#8E3B5B] dark:bg-[#E8A0B8] text-white dark:text-[#1E1117] flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh {activeKotlinFile.filename}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-[#F4EEF1] dark:bg-[#141013]">
            {ANDROID_KOTLIN_BUNDLE.map((file, idx) => (
              <button
                key={file.filename}
                type="button"
                onClick={() => setSelectedKotlinIdx(idx)}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono whitespace-nowrap cursor-pointer ${
                  selectedKotlinIdx === idx
                    ? 'bg-white dark:bg-[#2B2127] text-[#1E161A] dark:text-[#F4ECEF] shadow-sm font-semibold'
                    : 'text-[#6D5D65] dark:text-[#9F8D96]'
                }`}
              >
                {file.filename}
              </button>
            ))}
          </div>

          <div className="text-xs text-[#5C4D54] dark:text-[#B8A8B0]">
            <span className="font-mono text-[#8E3B5B] dark:text-[#E8A0B8]">{activeKotlinFile.path}</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>{activeKotlinFile.description}</span>
          </div>

          <pre className="p-4 rounded-xl bg-[#141013] text-[#F4ECEF] border border-[#32272E] text-xs font-mono overflow-x-auto leading-relaxed">
            <code>{activeKotlinFile.code}</code>
          </pre>
        </section>
      )}
    </div>
  );
};
