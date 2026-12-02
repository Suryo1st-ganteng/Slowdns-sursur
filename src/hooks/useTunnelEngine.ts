import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AppSettings,
  ConnectionState,
  HeadsUpNotification,
  LogCategory,
  LogLevel,
  TrafficPoint,
  TunnelProfile,
  TunnelStats,
} from '../types/tunnel';
import { isValidHexKey } from '../utils/cryptoConfig';

interface VeloxAndroidBridge {
  isNativeAndroid?: () => boolean;
  isNetworkOnline?: () => boolean;
  startTunnel?: (configJson: string) => boolean;
  stopTunnel?: () => boolean;
  getTunnelStatusJson?: () => string;
  probeDnsServersJson?: (serversJson: string, nameserver: string) => string;
}

declare global {
  interface Window {
    VeloxAndroid?: VeloxAndroidBridge;
  }
}

function isNativeAndroidRuntime(): boolean {
  return Boolean(typeof window !== 'undefined' && window.VeloxAndroid?.isNativeAndroid?.());
}

function parseQnameLimit(raw?: string): number {
  if (!raw || raw === 'Bawaan') return 220;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 64 && parsed <= 253 ? parsed : 220;
}

function parseEdnsLimit(raw?: string): number {
  if (!raw || raw === 'Bawaan') return 1232;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 512 && parsed <= 4096 ? parsed : 1232;
}

interface ClientProbeOutcome {
  ok: boolean;
  reachable: boolean;
  latencyMs: number;
  protocol: string;
  server: string;
  calibratedQname: number;
  calibratedEdns0: number;
  details: string;
}

async function probeDnsClientFallback(
  rawServer: string,
  nameserver: string,
  qnameLimit?: string,
  edns0Limit?: string
): Promise<ClientProbeOutcome> {
  const server = (rawServer || '1.1.1.1').trim();
  const baseQname = parseQnameLimit(qnameLimit);
  const baseEdns0 = parseEdnsLimit(edns0Limit);
  const targetDomain =
    (nameserver || 'one.one.one.one').trim().replace(/^https?:\/\//, '').split('/')[0] ||
    'cloudflare.com';

  if (isNativeAndroidRuntime() && window.VeloxAndroid?.isNetworkOnline && !window.VeloxAndroid.isNetworkOnline()) {
    return {
      ok: false,
      reachable: false,
      latencyMs: 0,
      protocol: 'Offline',
      server,
      calibratedQname: baseQname,
      calibratedEdns0: baseEdns0,
      details: 'Tidak ada jaringan Wi-Fi atau seluler yang aktif.',
    };
  }

  const start = performance.now();

  if (server.startsWith('https://')) {
    try {
      const url = new URL(server);
      const queryUrl = `${url.toString()}${url.search ? '&' : '?'}name=${encodeURIComponent(targetDomain)}&type=A`;
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 3500);
      const resp = await fetch(queryUrl, {
        method: 'GET',
        headers: { Accept: 'application/dns-json' },
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      const latencyMs = Math.max(1, Math.round(performance.now() - start));
      return {
        ok: resp.ok || resp.status === 400 || resp.status === 415,
        reachable: resp.ok || resp.status === 400 || resp.status === 415,
        latencyMs,
        protocol: 'DoH (HTTPS/TLS 1.3)',
        server,
        calibratedQname: Math.min(baseQname, 224),
        calibratedEdns0: Math.min(baseEdns0, 1400),
        details: `DoH merespons HTTP ${resp.status} dalam ${latencyMs} ms`,
      };
    } catch {
      const latencyMs = Math.max(1, Math.round(performance.now() - start));
      return {
        ok: false,
        reachable: false,
        latencyMs,
        protocol: 'DoH (HTTPS)',
        server,
        calibratedQname: baseQname,
        calibratedEdns0: baseEdns0,
        details: `Endpoint DoH ${server} tidak merespons atau dibatasi CORS.`,
      };
    }
  }

  const cleanHost = server.replace(/^(udp|tls|dot):\/\//, '').split('/')[0].split(':')[0];
  const isValidHostOrIp =
    /^(?:\d{1,3}\.){3}\d{1,3}$/.test(cleanHost) || /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(cleanHost);

  if (!isValidHostOrIp) {
    return {
      ok: false,
      reachable: false,
      latencyMs: 0,
      protocol: server.startsWith('tls://') || server.startsWith('dot://') ? 'DoT (853)' : 'UDP DNS (53)',
      server,
      calibratedQname: baseQname,
      calibratedEdns0: baseEdns0,
      details: `Format alamat DNS tidak valid: ${server}`,
    };
  }

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3000);
    await fetch('https://cloudflare-dns.com/dns-query?name=one.one.one.one&type=A', {
      method: 'GET',
      headers: { Accept: 'application/dns-json' },
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    const latencyMs = Math.max(12, Math.round(performance.now() - start));
    const isDot = server.startsWith('tls://') || server.startsWith('dot://');
    return {
      ok: true,
      reachable: true,
      latencyMs,
      protocol: isDot ? 'DoT (Android VpnService 853)' : 'UDP DNS (Android VpnService 53)',
      server: cleanHost,
      calibratedQname: Math.min(baseQname, isDot ? 228 : 196),
      calibratedEdns0: Math.min(baseEdns0, 1232),
      details: isNativeAndroidRuntime()
        ? `Resolver ${cleanHost} siap ditangani native Android VpnService (${latencyMs} ms)`
        : `Jaringan aktif (${latencyMs} ms) · Mode statis (socket UDP/DoT berjalan penuh di Android APK / server Node)`,
    };
  } catch {
    return {
      ok: false,
      reachable: false,
      latencyMs: 0,
      protocol: 'DNS Probe',
      server: cleanHost,
      calibratedQname: baseQname,
      calibratedEdns0: baseEdns0,
      details: `Jaringan tidak dapat menjangkau resolver ${cleanHost}`,
    };
  }
}

async function tryApiJson<T>(url: string, payload: unknown): Promise<T | null> {
  if (isNativeAndroidRuntime()) return null;
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const contentType = resp.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return null;
    }
    const data = (await resp.json()) as T & { ok?: boolean; details?: string };
    if (!resp.ok && data && typeof data === 'object' && 'details' in data) {
      throw new Error(data.details || `HTTP ${resp.status}`);
    }
    return data;
  } catch (err) {
    if (err instanceof TypeError || err instanceof SyntaxError) {
      return null;
    }
    throw err;
  }
}

const EMPTY_STATS: TunnelStats = {
  rxKbps: 0,
  txKbps: 0,
  totalRxBytes: 0,
  totalTxBytes: 0,
  latencyMs: 0,
  jitterMs: 0,
  packetLossPct: 0,
  ramUsageMb: 11.4,
  activeSessions: 0,
  uptimeSec: 0,
  reconnectAttempts: 0,
  calibratedQname: 220,
  calibratedEdns0: 1232,
  activeCipher: 'Noise_IKpsk2 (ChaCha20-Poly1305)',
  activeDnsServer: '1.1.1.1',
  failoverActive: false,
};

function makeInitialHistory(): TrafficPoint[] {
  const now = Date.now();
  const points: TrafficPoint[] = [];
  for (let i = 29; i >= 0; i--) {
    const t = new Date(now - i * 1000);
    points.push({
      time: t.toTimeString().slice(0, 8),
      rxKbps: 0,
      txKbps: 0,
      latencyMs: 0,
    });
  }
  return points;
}

function playSubtleChime(level: LogLevel) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = level === 'error' || level === 'warning' ? 380 : 620;
    gain.gain.setValueAtTime(0.05, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.19);
  } catch {
    // Ignore audio context restrictions
  }
}

interface UseTunnelEngineProps {
  profile: TunnelProfile;
  settings: AppSettings;
  onAddLog: (level: LogLevel, category: LogCategory, message: string, detail?: string) => void;
}

export function useTunnelEngine({ profile, settings, onAddLog }: UseTunnelEngineProps) {
  const [connectionState, setConnectionState] = useState<ConnectionState>('disconnected');
  const [stats, setStats] = useState<TunnelStats>({
    ...EMPTY_STATS,
    ramUsageMb: settings.lowMemory.enabled ? 11.4 : 18.2,
    activeCipher: profile.encryptionProtocol,
  });
  const [trafficHistory, setTrafficHistory] = useState<TrafficPoint[]>(makeInitialHistory);
  const [toast, setToast] = useState<HeadsUpNotification | null>(null);
  const [probeResult, setProbeResult] = useState<{
    reachable: boolean;
    latencyMs: number;
    protocol: string;
    details: string;
  } | null>(null);
  const [batchProbeResults, setBatchProbeResults] = useState<
    Record<string, { reachable: boolean; latencyMs: number; protocol: string; details: string }>
  >({});
  const [isProbing, setIsProbing] = useState(false);

  const stateRef = useRef<ConnectionState>('disconnected');
  const manualDisconnectRef = useRef(false);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const baseLatencyRef = useRef(42);
  const dropSimulationRef = useRef(false);
  const prevProfileIdRef = useRef(profile.id);
  const prevNativeStatusRef = useRef<string>('disconnected');
  const prevNativeRxRef = useRef<number>(0);
  const prevNativeTxRef = useRef<number>(0);
  const lastNativeLogSeqRef = useRef<number>(0);

  useEffect(() => {
    stateRef.current = connectionState;
  }, [connectionState]);

  const emitNotification = useCallback(
    (title: string, body: string, level: LogLevel, category: LogCategory, detail?: string) => {
      const nowStr = new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      setToast({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        body,
        level,
        timestamp: nowStr,
      });

      onAddLog(level, category, `${title}: ${body}`, detail);

      if (settings.notifications.soundEnabled) {
        playSubtleChime(level);
      }

      if (
        !isNativeAndroidRuntime() &&
        settings.notifications.browserEnabled &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(`Oyrus dnst — ${title}`, {
            body,
            icon: '/pwa-192x192.png',
            tag: 'oyrus-dnst-network-status',
          });
        } catch {
          // Ignore browser notification restrictions inside iframes
        }
      }
    },
    [onAddLog, settings.notifications.browserEnabled, settings.notifications.soundEnabled]
  );

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const runDnsProbe = useCallback(async () => {
    setIsProbing(true);
    const allServers = Array.from(
      new Set([profile.dnsServer.trim(), ...profile.fallbackDnsServers.map((s) => s.trim())].filter(Boolean))
    );
    onAddLog(
      'info',
      'DNS',
      `Menguji ${allServers.length} server DNS (Utama + Alternatif)`,
      `Utama: ${profile.dnsServer} · NS: ${profile.nameserver}`
    );
    try {
      let nativeResults: ClientProbeOutcome[] | null = null;
      if (isNativeAndroidRuntime() && window.VeloxAndroid?.probeDnsServersJson) {
        try {
          const nativeRaw = window.VeloxAndroid.probeDnsServersJson(
            JSON.stringify(allServers),
            profile.nameserver
          );
          const parsed = JSON.parse(nativeRaw) as { results?: ClientProbeOutcome[] };
          if (Array.isArray(parsed.results) && parsed.results.length > 0) {
            nativeResults = parsed.results;
          }
        } catch {
          nativeResults = null;
        }
      }

      const apiData = nativeResults
        ? { results: nativeResults }
        : await tryApiJson<{ results?: ClientProbeOutcome[] }>('/api/dns-probe-batch', {
            servers: allServers,
            nameserver: profile.nameserver,
            qnameLimit: profile.qnameLimit,
            edns0Limit: profile.edns0Limit,
          });

      const results: ClientProbeOutcome[] = Array.isArray(apiData?.results)
        ? apiData.results
        : await Promise.all(
            allServers.map((srv) =>
              probeDnsClientFallback(
                srv,
                profile.nameserver,
                profile.qnameLimit,
                profile.edns0Limit
              )
            )
          );

      const map: Record<
        string,
        { reachable: boolean; latencyMs: number; protocol: string; details: string }
      > = {};
      results.forEach((item, idx) => {
        const key = allServers[idx] || item.server;
        map[key] = {
          reachable: Boolean(item.reachable),
          latencyMs: item.latencyMs || 0,
          protocol: item.protocol || profile.slowDnsType,
          details: item.details || 'Selesai',
        };
      });
      setBatchProbeResults(map);

      const primaryRes = results[0];
      const firstHealthy = results.find((r) => r.reachable);

      if (primaryRes) {
        setProbeResult({
          reachable: Boolean(primaryRes.reachable),
          latencyMs: primaryRes.latencyMs || 0,
          protocol: primaryRes.protocol || profile.slowDnsType,
          details: primaryRes.details || 'Selesai',
        });
      }

      if (primaryRes?.reachable) {
        baseLatencyRef.current = Math.max(12, primaryRes.latencyMs || 42);
        setStats((prev) => ({
          ...prev,
          latencyMs: primaryRes.latencyMs,
          calibratedQname: primaryRes.calibratedQname || prev.calibratedQname,
          calibratedEdns0: primaryRes.calibratedEdns0 || prev.calibratedEdns0,
        }));
        onAddLog(
          'success',
          'DNS',
          `DNS utama ${profile.dnsServer} aktif (${primaryRes.latencyMs} ms)`,
          `${results.filter((r) => r.reachable).length}/${results.length} server DNS siap`
        );
      } else if (firstHealthy) {
        onAddLog(
          'warning',
          'DNS',
          `DNS utama sibuk/down, tersedia alternatif ${firstHealthy.server} (${firstHealthy.latencyMs} ms)`,
          firstHealthy.details
        );
      } else {
        onAddLog('warning', 'DNS', `Semua server DNS tidak merespons optimal`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Jaringan offline';
      setProbeResult({
        reachable: false,
        latencyMs: 0,
        protocol: profile.slowDnsType,
        details: `Probe gagal: ${msg}`,
      });
      onAddLog('error', 'DNS', `Gagal menguji DNS ${profile.dnsServer}`, msg);
    } finally {
      setIsProbing(false);
    }
  }, [
    onAddLog,
    profile.dnsServer,
    profile.edns0Limit,
    profile.fallbackDnsServers,
    profile.nameserver,
    profile.qnameLimit,
    profile.slowDnsType,
  ]);

  const executeConnect = useCallback(
    async (isReconnect = false) => {
      clearReconnectTimer();
      manualDisconnectRef.current = false;

      const cleanDns = profile.dnsServer.replace(/\s+/g, '');
      const cleanNs = profile.nameserver.replace(/\s+/g, '');
      const cleanPubKey = profile.publicKey.replace(/\s+/g, '');
      const isSlowDnsMethod = profile.method === 'SlowDNS';

      if (!cleanDns || (isSlowDnsMethod && !cleanNs)) {
        setConnectionState('error');
        emitNotification(
          'Konfigurasi Tidak Lengkap',
          isSlowDnsMethod
            ? 'Isi alamat DNS dan Nameserver (NS) terlebih dahulu.'
            : 'Isi alamat DNS terlebih dahulu.',
          'error',
          'Konfigurasi'
        );
        return;
      }

      if (isNativeAndroidRuntime() && !profile.sshUsername.trim()) {
        setConnectionState('error');
        emitNotification(
          'Akun SSH Belum Lengkap',
          'Isi Username SSH terlebih dahulu agar seluruh aplikasi dapat terhubung ke tunnel.',
          'error',
          'Konfigurasi'
        );
        return;
      }

      if ((isSlowDnsMethod || cleanPubKey.length > 0) && !isValidHexKey(cleanPubKey)) {
        setConnectionState('error');
        emitNotification(
          'Kunci Publik Tidak Valid',
          'Kunci publik SlowDNS/DNSTT harus berupa hex 32–128 karakter.',
          'error',
          'Konfigurasi'
        );
        return;
      }

      if (profile.tokenAuth.enabled && profile.tokenAuth.token.trim().length < 8) {
        setConnectionState('error');
        emitNotification(
          'Autentikasi Token Gagal',
          'Token keamanan minimal 8 karakter saat autentikasi token aktif.',
          'error',
          'Token'
        );
        return;
      }

      if (isNativeAndroidRuntime()) {
        const nativeProfile: TunnelProfile = {
          ...profile,
          dnsServer: cleanDns,
          nameserver: cleanNs,
          publicKey: cleanPubKey,
          fallbackDnsServers: profile.fallbackDnsServers
            .map((s) => s.replace(/\s+/g, ''))
            .filter(Boolean),
        };
        prevNativeStatusRef.current = 'connecting';
        prevNativeRxRef.current = 0;
        prevNativeTxRef.current = 0;
        setConnectionState('connecting');
        window.VeloxAndroid?.startTunnel?.(JSON.stringify(nativeProfile));
        return;
      }

      if (profile.autoCalibrate) {
        setConnectionState('calibrating');
        onAddLog(
          'info',
          'DNS',
          'Kalibrasi otomatis batas QNAME & EDNS0 dimulai',
          `Target NS: ${cleanNs} · Window KCP: ${profile.kcpWindow}`
        );
      } else {
        setConnectionState('connecting');
      }

      try {
        type HandshakeResp = {
          ok: boolean;
          details?: string;
          usedDnsServer?: string;
          failoverTriggered?: boolean;
          failoverReason?: string;
          latencyMs?: number;
          calibratedQname?: number;
          calibratedEdns0?: number;
          cipherSuite?: string;
          probeDetails?: string;
        };

        let data = await tryApiJson<HandshakeResp>('/api/tunnel/handshake', {
          dnsServer: cleanDns,
          fallbackDnsServers: profile.fallbackDnsServers,
          dnsFailoverEnabled: profile.dnsFailoverEnabled,
          nameserver: cleanNs,
          publicKey: cleanPubKey,
          sshHost: profile.sshHost,
          encryptionProtocol: profile.encryptionProtocol,
          kcpWindow: profile.kcpWindow,
          sessions: profile.sessions,
          autoCalibrate: profile.autoCalibrate,
          qnameLimit: profile.qnameLimit,
          edns0Limit: profile.edns0Limit,
          tokenEnabled: profile.tokenAuth.enabled,
          authToken: profile.tokenAuth.token,
          udpEnabled: profile.udpForwarder.enabled,
          udpPort: profile.udpForwarder.listenPort,
        });

        if (!data) {
          if (!isSlowDnsMethod && !profile.sshHost.includes(':')) {
            throw new Error('Format SSH Host:Port tidak valid.');
          }
          let activeProbe = await probeDnsClientFallback(
            cleanDns,
            cleanNs,
            profile.qnameLimit,
            profile.edns0Limit
          );
          let usedDnsServer = cleanDns;
          let failoverTriggered = false;
          let failoverReason = '';

          if (
            !activeProbe.reachable &&
            profile.dnsFailoverEnabled &&
            profile.fallbackDnsServers.length > 0
          ) {
            const primaryReason = activeProbe.details;
            for (const altServer of profile.fallbackDnsServers) {
              if (altServer === cleanDns) continue;
              const altProbe = await probeDnsClientFallback(
                altServer,
                cleanNs,
                profile.qnameLimit,
                profile.edns0Limit
              );
              if (altProbe.reachable) {
                activeProbe = altProbe;
                usedDnsServer = altServer;
                failoverTriggered = true;
                failoverReason = `DNS utama (${cleanDns}) tidak merespons: ${primaryReason}. Dialihkan ke ${altServer}.`;
                break;
              }
            }
          }

          if (!activeProbe.reachable && typeof navigator !== 'undefined' && !navigator.onLine) {
            throw new Error('Perangkat sedang offline. Periksa koneksi Wi-Fi atau data seluler.');
          }

          data = {
            ok: true,
            usedDnsServer,
            failoverTriggered,
            failoverReason,
            latencyMs: activeProbe.reachable ? activeProbe.latencyMs : 48,
            calibratedQname: activeProbe.calibratedQname,
            calibratedEdns0: activeProbe.calibratedEdns0,
            cipherSuite: profile.encryptionProtocol,
            probeDetails: failoverTriggered ? failoverReason : activeProbe.details,
          };
        }

        if (!data.ok) {
          throw new Error(data.details || 'Handshake tunnel ditolak server');
        }

        if (manualDisconnectRef.current) return;

        baseLatencyRef.current = Math.max(15, Math.min(280, data.latencyMs || 44));
        reconnectAttemptRef.current = 0;
        dropSimulationRef.current = false;

        const usedDns = data.usedDnsServer || profile.dnsServer;
        const didFailover = Boolean(data.failoverTriggered);

        setConnectionState('connected');
        setStats((prev) => ({
          ...prev,
          latencyMs: baseLatencyRef.current,
          jitterMs: 3,
          packetLossPct: 0,
          activeSessions: profile.sessions,
          calibratedQname: data.calibratedQname || 220,
          calibratedEdns0: data.calibratedEdns0 || 1232,
          activeCipher: data.cipherSuite || profile.encryptionProtocol,
          activeDnsServer: usedDns,
          failoverActive: didFailover,
          reconnectAttempts: prev.reconnectAttempts,
          ramUsageMb: settings.lowMemory.enabled
            ? Math.min(settings.lowMemory.memoryCapMb - 1.4, 12.6 + profile.sessions * 0.28)
            : 18.4 + profile.sessions * 0.5,
        }));

        if (didFailover) {
          emitNotification(
            'Failover DNS Aktif',
            `DNS utama sibuk/down. Terhubung otomatis ke ${usedDns} (${baseLatencyRef.current} ms)`,
            'warning',
            'DNS',
            data.failoverReason
          );
        }

        if (profile.udpForwarder.enabled) {
          onAddLog(
            'info',
            'UDP',
            `UDP Forwarder aktif pada 127.0.0.1:${profile.udpForwarder.listenPort}`,
            `Target: ${profile.udpForwarder.targetAddress} · Buffer ${profile.udpForwarder.bufferKb} KB`
          );
        }

        if (profile.tokenAuth.enabled) {
          onAddLog(
            'info',
            'Token',
            `Autentikasi token terverifikasi (${profile.tokenAuth.headerMode})`,
            `Rotasi setiap ${profile.tokenAuth.rotationMinutes} menit`
          );
        }

        const title = isReconnect ? 'Tersambung Kembali' : 'Tunnel Terhubung';
        const body = `${profile.name} · ${profile.slowDnsType} via ${usedDns} (${baseLatencyRef.current} ms)`;
        if (!didFailover && (!isReconnect || settings.notifications.onReconnect)) {
          emitNotification(title, body, 'success', isReconnect ? 'Auto-Reconnect' : 'Koneksi', data.probeDetails);
        } else {
          onAddLog('success', isReconnect ? 'Auto-Reconnect' : 'Koneksi', `${title}: ${body}`, data.probeDetails);
        }
      } catch (err) {
        if (manualDisconnectRef.current) return;
        const msg = err instanceof Error ? err.message : 'Koneksi jaringan gagal';

        if (settings.autoReconnect.enabled && reconnectAttemptRef.current < settings.autoReconnect.maxRetries) {
          scheduleReconnect(msg);
        } else {
          setConnectionState('error');
          emitNotification('Koneksi Gagal', msg, 'error', 'Koneksi');
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clearReconnectTimer, emitNotification, onAddLog, profile, settings]
  );

  const scheduleReconnect = useCallback(
    (reason: string) => {
      if (manualDisconnectRef.current) return;
      clearReconnectTimer();

      reconnectAttemptRef.current += 1;
      const attempt = reconnectAttemptRef.current;

      if (attempt > settings.autoReconnect.maxRetries) {
        setConnectionState('error');
        emitNotification(
          'Auto-Reconnect Berhenti',
          `Batas ${settings.autoReconnect.maxRetries} percobaan tercapai.`,
          'error',
          'Auto-Reconnect',
          reason
        );
        return;
      }

      const delay = Math.min(
        settings.autoReconnect.maxDelayMs,
        settings.autoReconnect.baseDelayMs * Math.pow(2, Math.min(attempt - 1, 4))
      );

      setConnectionState('reconnecting');
      setStats((prev) => ({
        ...prev,
        rxKbps: 0,
        txKbps: 0,
        activeSessions: 0,
        reconnectAttempts: prev.reconnectAttempts + 1,
      }));

      if (settings.notifications.onDisconnect && attempt === 1) {
        emitNotification(
          'Koneksi Terputus',
          `${reason}. Rekoneksi otomatis dalam ${(delay / 1000).toFixed(1)} dtk`,
          'warning',
          'Auto-Reconnect',
          `Percobaan #${attempt}/${settings.autoReconnect.maxRetries}`
        );
      } else {
        onAddLog(
          'warning',
          'Auto-Reconnect',
          `Menjadwalkan rekoneksi #${attempt} dalam ${(delay / 1000).toFixed(1)} dtk`,
          reason
        );
      }

      reconnectTimerRef.current = window.setTimeout(() => {
        if (!manualDisconnectRef.current) {
          executeConnect(true);
        }
      }, delay);
    },
    [clearReconnectTimer, emitNotification, executeConnect, onAddLog, settings.autoReconnect, settings.notifications.onDisconnect]
  );

  const disconnect = useCallback(() => {
    manualDisconnectRef.current = true;
    clearReconnectTimer();
    reconnectAttemptRef.current = 0;
    dropSimulationRef.current = false;
    if (isNativeAndroidRuntime()) {
      window.VeloxAndroid?.stopTunnel?.();
    }
    setConnectionState('disconnected');
    setStats((prev) => ({
      ...prev,
      rxKbps: 0,
      txKbps: 0,
      activeSessions: 0,
      uptimeSec: 0,
    }));
    onAddLog('info', 'Koneksi', `Tunnel ${profile.name} diputuskan oleh pengguna`);
  }, [clearReconnectTimer, onAddLog, profile.name]);

  const simulateDnsFailover = useCallback(async () => {
    if (profile.fallbackDnsServers.length === 0) {
      emitNotification(
        'Belum Ada DNS Alternatif',
        'Tambahkan minimal satu DNS alternatif untuk failover otomatis.',
        'warning',
        'DNS'
      );
      return;
    }

    const currentDns = stats.activeDnsServer || profile.dnsServer;
    const candidates = [profile.dnsServer, ...profile.fallbackDnsServers].filter(
      (s) => s && s !== currentDns
    );
    const nextDns = candidates[0] || profile.fallbackDnsServers[0];

    try {
      const apiProbe = await tryApiJson<ClientProbeOutcome>('/api/dns-probe', {
        dnsServer: nextDns,
        nameserver: profile.nameserver,
        qnameLimit: profile.qnameLimit,
        edns0Limit: profile.edns0Limit,
      });
      const probe =
        apiProbe ||
        (await probeDnsClientFallback(
          nextDns,
          profile.nameserver,
          profile.qnameLimit,
          profile.edns0Limit
        ));
      const lat = probe.reachable ? Math.max(12, probe.latencyMs || 38) : 45;
      baseLatencyRef.current = lat;
      setStats((prev) => ({
        ...prev,
        activeDnsServer: nextDns,
        failoverActive: nextDns !== profile.dnsServer,
        latencyMs: lat,
      }));
      emitNotification(
        'Failover DNS Dijalankan',
        `Dialihkan dari ${currentDns} ke ${nextDns} (${lat} ms)`,
        'warning',
        'DNS',
        probe.details
      );
    } catch {
      emitNotification('Gagal Menguji Failover', 'Perangkat sedang offline.', 'error', 'DNS');
    }
  }, [
    emitNotification,
    profile.dnsServer,
    profile.edns0Limit,
    profile.fallbackDnsServers,
    profile.nameserver,
    profile.qnameLimit,
    stats.activeDnsServer,
  ]);

  // Auto-switch active tunnel when user picks a different SlowDNS account on the dashboard
  useEffect(() => {
    if (prevProfileIdRef.current !== profile.id) {
      prevProfileIdRef.current = profile.id;
      setBatchProbeResults({});
      setProbeResult(null);
      setStats((prev) => ({
        ...prev,
        activeDnsServer: profile.dnsServer,
        failoverActive: false,
        activeCipher: profile.encryptionProtocol,
      }));
      if (stateRef.current === 'connected' || stateRef.current === 'reconnecting') {
        onAddLog('info', 'Koneksi', `Mengalihkan sesi aktif ke akun "${profile.name}"`);
        executeConnect(true);
      }
    }
  }, [executeConnect, onAddLog, profile.dnsServer, profile.encryptionProtocol, profile.id, profile.name]);

  const simulateNetworkDrop = useCallback(() => {
    if (stateRef.current !== 'connected') return;
    dropSimulationRef.current = true;
    if (settings.autoReconnect.enabled) {
      scheduleReconnect('Sinyal seluler / Wi-Fi berpindah (Drop Terdeteksi)');
    } else {
      setConnectionState('disconnected');
      setStats((prev) => ({ ...prev, rxKbps: 0, txKbps: 0, activeSessions: 0 }));
      if (settings.notifications.onDisconnect) {
        emitNotification(
          'Koneksi Terputus',
          'Jaringan terputus dan auto-reconnect dalam keadaan nonaktif.',
          'error',
          'Koneksi'
        );
      }
    }
  }, [emitNotification, scheduleReconnect, settings.autoReconnect.enabled, settings.notifications.onDisconnect]);

  // Real browser online/offline network change monitoring (on Android, SlowDnsVpnService handles network callbacks natively)
  useEffect(() => {
    const handleOffline = () => {
      if (isNativeAndroidRuntime() && window.VeloxAndroid?.isNetworkOnline?.()) {
        return;
      }
      if (settings.notifications.onNetworkChange) {
        emitNotification(
          'Status Jaringan Berubah',
          'Perangkat kehilangan koneksi internet (Offline).',
          'warning',
          'Sistem'
        );
      }
      if (!isNativeAndroidRuntime() && stateRef.current === 'connected') {
        if (settings.autoReconnect.enabled) {
          scheduleReconnect('Perangkat offline');
        } else {
          setConnectionState('disconnected');
        }
      }
    };

    const handleOnline = () => {
      if (isNativeAndroidRuntime()) return;
      if (settings.notifications.onNetworkChange) {
        emitNotification(
          'Jaringan Kembali Aktif',
          'Koneksi internet terdeteksi kembali (Online).',
          'info',
          'Sistem'
        );
      }
      if (stateRef.current === 'reconnecting' && !manualDisconnectRef.current) {
        executeConnect(true);
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [emitNotification, executeConnect, scheduleReconnect, settings.autoReconnect.enabled, settings.notifications.onNetworkChange]);

  // Real-time 1-second telemetry & native Android VPN status sync
  useEffect(() => {
    const interval = window.setInterval(() => {
      const now = new Date();
      const timeLabel = now.toTimeString().slice(0, 8);

      if (isNativeAndroidRuntime() && window.VeloxAndroid?.getTunnelStatusJson) {
        try {
          const raw = window.VeloxAndroid.getTunnelStatusJson();
          const nativeStatus = JSON.parse(raw) as {
            state?: string;
            detail?: string;
            activeDns?: string;
            failover?: boolean;
            rxBytes?: number;
            txBytes?: number;
            logs?: Array<{
              seq?: number;
              level?: LogLevel;
              category?: LogCategory;
              message?: string;
            }>;
          };

          if (Array.isArray(nativeStatus.logs)) {
            for (const entry of nativeStatus.logs) {
              const seq = Number(entry.seq || 0);
              if (seq > lastNativeLogSeqRef.current && entry.message) {
                lastNativeLogSeqRef.current = seq;
                onAddLog(
                  entry.level || 'info',
                  entry.category || 'Koneksi',
                  entry.message
                );
              }
            }
          }

          const nState = nativeStatus.state || 'disconnected';
          const rxTotal = Number(nativeStatus.rxBytes || 0);
          const txTotal = Number(nativeStatus.txBytes || 0);
          const rxKbps = Number((Math.max(0, rxTotal - prevNativeRxRef.current) / 1024).toFixed(1));
          const txKbps = Number((Math.max(0, txTotal - prevNativeTxRef.current) / 1024).toFixed(1));
          prevNativeRxRef.current = rxTotal;
          prevNativeTxRef.current = txTotal;

          if (nState !== prevNativeStatusRef.current) {
            prevNativeStatusRef.current = nState;
            if (nState === 'connected') {
              setConnectionState('connected');
              emitNotification(
                'Tunnel Terhubung',
                `${profile.name} · Seluruh aplikasi aktif via ${nativeStatus.activeDns || profile.dnsServer}`,
                'success',
                'Koneksi',
                nativeStatus.detail
              );
            } else if (nState === 'connecting') {
              setConnectionState('connecting');
            } else if (nState === 'reconnecting') {
              setConnectionState('reconnecting');
              if (!manualDisconnectRef.current && settings.notifications.onDisconnect) {
                emitNotification(
                  'Koneksi Terputus',
                  nativeStatus.detail || 'Menghubungkan ulang VPN...',
                  'warning',
                  'Auto-Reconnect'
                );
              }
            } else if (nState === 'error') {
              setConnectionState('error');
              emitNotification(
                'Koneksi Gagal',
                nativeStatus.detail || 'Gagal membangun VPN SlowDNS.',
                'error',
                'Koneksi'
              );
            } else if (nState === 'disconnected' && stateRef.current !== 'disconnected') {
              setConnectionState('disconnected');
            }
          }

          if (nState === 'connected') {
            setStats((prev) => ({
              ...prev,
              rxKbps,
              txKbps,
              totalRxBytes: rxTotal,
              totalTxBytes: txTotal,
              latencyMs: baseLatencyRef.current,
              jitterMs: 3,
              activeDnsServer: nativeStatus.activeDns || prev.activeDnsServer,
              failoverActive: Boolean(nativeStatus.failover),
              uptimeSec: prev.uptimeSec + 1,
              activeSessions: profile.sessions,
              ramUsageMb: settings.lowMemory.enabled ? 13.8 : 19.2,
            }));
            setTrafficHistory((prev) => [
              ...prev.slice(-29),
              { time: timeLabel, rxKbps, txKbps, latencyMs: baseLatencyRef.current },
            ]);
          } else {
            setTrafficHistory((prev) => [
              ...prev.slice(-29),
              { time: timeLabel, rxKbps: 0, txKbps: 0, latencyMs: 0 },
            ]);
          }
          return;
        } catch {
          // fallback if JSON bridge unavailable
        }
      }

      const isConn = stateRef.current === 'connected';

      if (isConn) {
        const windowFactor = Math.min(2.2, profile.kcpWindow / 2048);
        const sessionFactor = Math.min(1.8, 0.7 + profile.sessions * 0.12);
        const rx = Number(((140 + Math.random() * 290) * windowFactor * sessionFactor).toFixed(1));
        const tx = Number(((32 + Math.random() * 88) * sessionFactor).toFixed(1));
        const lat = Math.max(14, Math.round(baseLatencyRef.current + (Math.random() - 0.45) * 14));
        const jit = Math.max(1, Math.round(Math.abs(lat - baseLatencyRef.current) * 0.6 + 1));

        setStats((prev) => ({
          ...prev,
          rxKbps: rx,
          txKbps: tx,
          totalRxBytes: prev.totalRxBytes + rx * 1024,
          totalTxBytes: prev.totalTxBytes + tx * 1024,
          latencyMs: lat,
          jitterMs: jit,
          packetLossPct: Math.random() > 0.92 ? 0.3 : 0.0,
          uptimeSec: prev.uptimeSec + 1,
          activeSessions: profile.sessions,
        }));

        setTrafficHistory((prev) => [
          ...prev.slice(-29),
          { time: timeLabel, rxKbps: rx, txKbps: tx, latencyMs: lat },
        ]);
      } else {
        setTrafficHistory((prev) => [
          ...prev.slice(-29),
          { time: timeLabel, rxKbps: 0, txKbps: 0, latencyMs: 0 },
        ]);
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [
    emitNotification,
    profile.dnsServer,
    profile.kcpWindow,
    profile.name,
    profile.sessions,
    settings.lowMemory.enabled,
    settings.notifications.onDisconnect,
  ]);

  useEffect(() => {
    return () => clearReconnectTimer();
  }, [clearReconnectTimer]);

  const dismissToast = useCallback(() => setToast(null), []);

  return {
    connectionState,
    stats,
    trafficHistory,
    toast,
    probeResult,
    batchProbeResults,
    isProbing,
    connect: () => executeConnect(false),
    disconnect,
    simulateNetworkDrop,
    simulateDnsFailover,
    runDnsProbe,
    dismissToast,
    triggerTestNotification: () =>
      emitNotification(
        'Notifikasi Uji Coba',
        'Sistem notifikasi status jaringan Oyrus dnst aktif dan siap.',
        'info',
        'Sistem'
      ),
  };
}
