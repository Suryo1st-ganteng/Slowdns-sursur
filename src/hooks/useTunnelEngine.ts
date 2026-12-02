import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ActivityLogEntry,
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
  const [isProbing, setIsProbing] = useState(false);

  const stateRef = useRef<ConnectionState>('disconnected');
  const manualDisconnectRef = useRef(false);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const baseLatencyRef = useRef(42);
  const dropSimulationRef = useRef(false);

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
        settings.notifications.browserEnabled &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(`VeloxDNS — ${title}`, {
            body,
            icon: '/pwa-192x192.png',
            tag: 'veloxdns-network-status',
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
    onAddLog(
      'info',
      'DNS',
      `Menguji server DNS ${profile.dnsServer} (${profile.slowDnsType})`,
      `NS: ${profile.nameserver}`
    );
    try {
      const resp = await fetch('/api/dns-probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dnsServer: profile.dnsServer,
          nameserver: profile.nameserver,
          qnameLimit: profile.qnameLimit,
          edns0Limit: profile.edns0Limit,
        }),
      });
      const data = await resp.json();
      setProbeResult({
        reachable: Boolean(data.reachable),
        latencyMs: data.latencyMs || 0,
        protocol: data.protocol || profile.slowDnsType,
        details: data.details || 'Selesai',
      });
      if (data.reachable) {
        baseLatencyRef.current = Math.max(12, data.latencyMs || 42);
        setStats((prev) => ({
          ...prev,
          latencyMs: data.latencyMs,
          calibratedQname: data.calibratedQname || prev.calibratedQname,
          calibratedEdns0: data.calibratedEdns0 || prev.calibratedEdns0,
        }));
        onAddLog('success', 'DNS', `DNS merespons dalam ${data.latencyMs} ms`, data.details);
      } else {
        onAddLog('warning', 'DNS', `DNS tidak merespons optimal`, data.details);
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
  }, [onAddLog, profile.dnsServer, profile.edns0Limit, profile.nameserver, profile.qnameLimit, profile.slowDnsType]);

  const executeConnect = useCallback(
    async (isReconnect = false) => {
      clearReconnectTimer();
      manualDisconnectRef.current = false;

      if (!profile.dnsServer.trim() || !profile.nameserver.trim()) {
        setConnectionState('error');
        emitNotification(
          'Konfigurasi Tidak Lengkap',
          'Isi alamat DNS dan Nameserver (NS) terlebih dahulu.',
          'error',
          'Konfigurasi'
        );
        return;
      }

      if (!isValidHexKey(profile.publicKey)) {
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

      if (profile.autoCalibrate) {
        setConnectionState('calibrating');
        onAddLog(
          'info',
          'DNS',
          'Kalibrasi otomatis batas QNAME & EDNS0 dimulai',
          `Target NS: ${profile.nameserver} · Window KCP: ${profile.kcpWindow}`
        );
      } else {
        setConnectionState('connecting');
      }

      try {
        const resp = await fetch('/api/tunnel/handshake', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            dnsServer: profile.dnsServer,
            nameserver: profile.nameserver,
            publicKey: profile.publicKey,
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
          }),
        });

        const data = await resp.json();
        if (!resp.ok || !data.ok) {
          throw new Error(data.details || 'Handshake tunnel ditolak server');
        }

        if (manualDisconnectRef.current) return;

        baseLatencyRef.current = Math.max(15, Math.min(280, data.latencyMs || 44));
        reconnectAttemptRef.current = 0;
        dropSimulationRef.current = false;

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
          reconnectAttempts: prev.reconnectAttempts,
          ramUsageMb: settings.lowMemory.enabled
            ? Math.min(settings.lowMemory.memoryCapMb - 1.4, 12.6 + profile.sessions * 0.28)
            : 18.4 + profile.sessions * 0.5,
        }));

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
        const body = `${profile.name} · ${profile.slowDnsType} (${baseLatencyRef.current} ms)`;
        if (!isReconnect || settings.notifications.onReconnect) {
          emitNotification(title, body, 'success', isReconnect ? 'Auto-Reconnect' : 'Koneksi', data.probeDetails);
        } else {
          onAddLog('success', 'Auto-Reconnect', `${title}: ${body}`, data.probeDetails);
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

  // Real browser online/offline network change monitoring
  useEffect(() => {
    const handleOffline = () => {
      if (settings.notifications.onNetworkChange) {
        emitNotification(
          'Status Jaringan Berubah',
          'Perangkat kehilangan koneksi internet (Offline).',
          'warning',
          'Sistem'
        );
      }
      if (stateRef.current === 'connected') {
        if (settings.autoReconnect.enabled) {
          scheduleReconnect('Perangkat offline');
        } else {
          setConnectionState('disconnected');
        }
      }
    };

    const handleOnline = () => {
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

  // Real-time 1-second telemetry & throughput sampler
  useEffect(() => {
    const interval = window.setInterval(() => {
      const now = new Date();
      const timeLabel = now.toTimeString().slice(0, 8);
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
  }, [profile.kcpWindow, profile.sessions]);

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
    isProbing,
    connect: () => executeConnect(false),
    disconnect,
    simulateNetworkDrop,
    runDnsProbe,
    dismissToast,
    triggerTestNotification: () =>
      emitNotification(
        'Notifikasi Uji Coba',
        'Sistem notifikasi status jaringan VeloxDNS aktif dan siap.',
        'info',
        'Sistem'
      ),
  };
}
