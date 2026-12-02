import type { ActivityLogEntry, AppSettings, TunnelProfile } from '../types/tunnel';
import { DEFAULT_PROFILES, DEFAULT_SETTINGS } from '../data/presets';

const KEYS = {
  PROFILES: 'veloxdns_profiles_v1',
  ACTIVE_ID: 'veloxdns_active_profile_v1',
  SETTINGS: 'veloxdns_settings_v1',
  LOGS: 'veloxdns_activity_logs_v1',
};

const MAX_LOG_ENTRIES = 500;

export function loadProfiles(): TunnelProfile[] {
  try {
    const raw = localStorage.getItem(KEYS.PROFILES);
    if (!raw) return DEFAULT_PROFILES;
    const parsed = JSON.parse(raw) as TunnelProfile[];
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_PROFILES;
    return parsed.map((p) => {
      if (p.id === 'prof-slowdns-rx') {
        return DEFAULT_PROFILES[0];
      }
      return {
        ...p,
        fallbackDnsServers: Array.isArray(p.fallbackDnsServers)
          ? p.fallbackDnsServers
          : ['8.8.8.8', 'https://cloudflare-dns.com/dns-query'],
        dnsFailoverEnabled: p.dnsFailoverEnabled ?? true,
      };
    });
  } catch {
    return DEFAULT_PROFILES;
  }
}

export function saveProfiles(profiles: TunnelProfile[]): void {
  try {
    localStorage.setItem(KEYS.PROFILES, JSON.stringify(profiles));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadActiveProfileId(profiles: TunnelProfile[]): string {
  try {
    const saved = localStorage.getItem(KEYS.ACTIVE_ID);
    if (saved && profiles.some((p) => p.id === saved)) return saved;
  } catch {
    // fallback
  }
  return profiles[0]?.id ?? DEFAULT_PROFILES[0].id;
}

export function saveActiveProfileId(id: string): void {
  try {
    localStorage.setItem(KEYS.ACTIVE_ID, id);
  } catch {
    // ignore
  }
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(KEYS.SETTINGS);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      autoReconnect: { ...DEFAULT_SETTINGS.autoReconnect, ...parsed.autoReconnect },
      notifications: { ...DEFAULT_SETTINGS.notifications, ...parsed.notifications },
      lowMemory: { ...DEFAULT_SETTINGS.lowMemory, ...parsed.lowMemory },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function loadLogs(): ActivityLogEntry[] {
  try {
    const raw = localStorage.getItem(KEYS.LOGS);
    if (!raw) {
      return [
        {
          id: 'init-1',
          timestamp: new Date().toISOString(),
          level: 'info',
          category: 'Sistem',
          message: 'Oyrus dnst engine siap (mode hemat memori 16 MB aktif)',
          detail: 'Penyimpanan log lokal diaktifkan · Auto-reconnect siap memantau perubahan jaringan',
        },
      ];
    }
    const parsed = JSON.parse(raw) as ActivityLogEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLogs(logs: ActivityLogEntry[]): void {
  try {
    const trimmed = logs.slice(0, MAX_LOG_ENTRIES);
    localStorage.setItem(KEYS.LOGS, JSON.stringify(trimmed));
  } catch {
    // ignore
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes.toFixed(0)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export function formatSpeed(kbps: number): string {
  if (kbps < 1024) return `${kbps.toFixed(1)} KB/s`;
  return `${(kbps / 1024).toFixed(2)} MB/s`;
}

export function formatDuration(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
}
