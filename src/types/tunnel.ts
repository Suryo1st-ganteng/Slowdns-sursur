export type TunnelMode = 'Standard' | 'HCR';
export type TunnelMethod = 'Payload' | 'Enhanced' | 'TLS' | 'SlowDNS';
export type SlowDnsType =
  | 'Otomatis'
  | 'TXT'
  | 'NULL'
  | 'ST'
  | 'FT'
  | 'RX'
  | 'VX'
  | 'DNSTT'
  | 'DoH'
  | 'DoT';

export type EncryptionProtocol =
  | 'Noise_IKpsk2 (ChaCha20-Poly1305)'
  | 'Noise_NK (Curve25519 + Blake2s)'
  | 'TLS 1.3 + ChaCha20';

export type ConnectionState =
  | 'disconnected'
  | 'calibrating'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export type NavTab = 'beranda' | 'profil' | 'pengaturan' | 'aktivitas';

export interface UdpForwarderConfig {
  enabled: boolean;
  listenPort: number;
  targetAddress: string;
  bufferKb: 4 | 8 | 16;
  badVpnCompat: boolean;
}

export interface TokenAuthConfig {
  enabled: boolean;
  token: string;
  headerMode: 'DNS-TXT-HMAC' | 'X-Tunnel-Auth' | 'Noise-PSK';
  rotationMinutes: number;
}

export interface TunnelProfile {
  id: string;
  name: string;
  mode: TunnelMode;
  method: TunnelMethod;
  slowDnsType: SlowDnsType;
  dnsServer: string;
  fallbackDnsServers: string[];
  dnsFailoverEnabled: boolean;
  nameserver: string;
  publicKey: string;
  sshHost: string;
  sshUsername: string;
  sshPassword: string;
  encryptionProtocol: EncryptionProtocol;
  multiLogin: boolean;
  sessions: number;
  kcpWindow: number;
  autoCalibrate: boolean;
  qnameLimit: string;
  edns0Limit: string;
  udpForwarder: UdpForwarderConfig;
  tokenAuth: TokenAuthConfig;
  updatedAt: string;
}

export interface AutoReconnectSettings {
  enabled: boolean;
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs: number;
  keepAliveSec: number;
}

export interface NotificationSettings {
  browserEnabled: boolean;
  onDisconnect: boolean;
  onReconnect: boolean;
  onNetworkChange: boolean;
  soundEnabled: boolean;
}

export interface LowMemorySettings {
  enabled: boolean;
  memoryCapMb: 16 | 24 | 32;
  batterySaver: boolean;
}

export interface AppSettings {
  theme: 'dark' | 'light';
  autoReconnect: AutoReconnectSettings;
  notifications: NotificationSettings;
  lowMemory: LowMemorySettings;
}

export type LogLevel = 'info' | 'success' | 'warning' | 'error';
export type LogCategory =
  | 'Koneksi'
  | 'DNS'
  | 'Auto-Reconnect'
  | 'UDP'
  | 'Token'
  | 'Sistem'
  | 'Konfigurasi';

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  category: LogCategory;
  message: string;
  detail?: string;
}

export interface TrafficPoint {
  time: string;
  rxKbps: number;
  txKbps: number;
  latencyMs: number;
}

export interface TunnelStats {
  rxKbps: number;
  txKbps: number;
  totalRxBytes: number;
  totalTxBytes: number;
  latencyMs: number;
  jitterMs: number;
  packetLossPct: number;
  ramUsageMb: number;
  activeSessions: number;
  uptimeSec: number;
  reconnectAttempts: number;
  calibratedQname: number;
  calibratedEdns0: number;
  activeCipher: string;
  activeDnsServer: string;
  failoverActive: boolean;
}

export interface HeadsUpNotification {
  id: string;
  title: string;
  body: string;
  level: LogLevel;
  timestamp: string;
}
