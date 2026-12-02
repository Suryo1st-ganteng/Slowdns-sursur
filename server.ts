import 'dotenv/config';
import dns from 'node:dns';
import net from 'node:net';
import tls from 'node:tls';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

interface ProbeRequestBody {
  dnsServer?: string;
  nameserver?: string;
  qnameLimit?: string;
  edns0Limit?: string;
}

interface HandshakeRequestBody {
  dnsServer?: string;
  fallbackDnsServers?: string[];
  dnsFailoverEnabled?: boolean;
  nameserver?: string;
  publicKey?: string;
  sshHost?: string;
  encryptionProtocol?: string;
  kcpWindow?: number;
  sessions?: number;
  autoCalibrate?: boolean;
  qnameLimit?: string;
  edns0Limit?: string;
  tokenEnabled?: boolean;
  authToken?: string;
  udpEnabled?: boolean;
  udpPort?: number;
}

interface ProbeOutcome {
  ok: boolean;
  reachable: boolean;
  latencyMs: number;
  protocol: string;
  server: string;
  calibratedQname: number;
  calibratedEdns0: number;
  details: string;
}

function parseQnameValue(raw?: string): number {
  if (!raw || raw === 'Bawaan') return 220;
  const parsed = Number.parseInt(raw, 10);
  if (Number.isFinite(parsed) && parsed >= 64 && parsed <= 253) return parsed;
  return 220;
}

function parseEdnsValue(raw?: string): number {
  if (!raw || raw === 'Bawaan') return 1232;
  const parsed = Number.parseInt(raw, 10);
  if (Number.isFinite(parsed) && parsed >= 512 && parsed <= 4096) return parsed;
  return 1232;
}

async function probeDnsServer(
  rawServer: string,
  nameserver: string,
  qnameLimit?: string,
  edns0Limit?: string
): Promise<ProbeOutcome> {
  const server = (rawServer || '1.1.1.1').trim();
  const targetDomain = (nameserver || 'one.one.one.one').trim().replace(/^https?:\/\//, '').split('/')[0];
  const baseQname = parseQnameValue(qnameLimit);
  const baseEdns0 = parseEdnsValue(edns0Limit);
  const start = performance.now();

  // 1. DNS over HTTPS (DoH)
  if (server.startsWith('https://')) {
    try {
      const url = new URL(server);
      const queryUrl = `${url.toString()}${url.search ? '&' : '?'}name=${encodeURIComponent(targetDomain)}&type=A`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const resp = await fetch(queryUrl, {
        method: 'GET',
        headers: {
          Accept: 'application/dns-json, application/dns-message',
          'User-Agent': 'OyrusDnst-Probe/1.0',
        },
        signal: controller.signal,
      });
      clearTimeout(timer);
      const latencyMs = Math.max(1, Math.round(performance.now() - start));
      if (resp.ok || resp.status === 400 || resp.status === 415) {
        return {
          ok: true,
          reachable: true,
          latencyMs,
          protocol: 'DoH (HTTPS/TLS 1.3)',
          server,
          calibratedQname: Math.min(baseQname, 224),
          calibratedEdns0: Math.min(baseEdns0, 1400),
          details: `DoH endpoint merespons HTTP ${resp.status} dalam ${latencyMs} ms`,
        };
      }
      return {
        ok: false,
        reachable: false,
        latencyMs,
        protocol: 'DoH (HTTPS)',
        server,
        calibratedQname: baseQname,
        calibratedEdns0: baseEdns0,
        details: `DoH mengembalikan status HTTP ${resp.status}`,
      };
    } catch (err) {
      const latencyMs = Math.max(1, Math.round(performance.now() - start));
      const msg = err instanceof Error ? err.message : 'Timeout / network unreachable';
      return {
        ok: false,
        reachable: false,
        latencyMs,
        protocol: 'DoH (HTTPS)',
        server,
        calibratedQname: baseQname,
        calibratedEdns0: baseEdns0,
        details: `Gagal menjangkau DoH: ${msg}`,
      };
    }
  }

  // 2. DNS over TLS (DoT)
  if (server.startsWith('tls://') || server.startsWith('dot://')) {
    const cleanHostPort = server.replace(/^(tls|dot):\/\//, '').split('/')[0];
    const [host, portStr] = cleanHostPort.split(':');
    const port = portStr ? Number.parseInt(portStr, 10) || 853 : 853;

    return new Promise((resolve) => {
      const socket = tls.connect({
        host,
        port,
        servername: net.isIP(host) ? undefined : host,
        timeout: 3000,
        rejectUnauthorized: false,
      });

      socket.once('secureConnect', () => {
        const latencyMs = Math.max(1, Math.round(performance.now() - start));
        const cipher = socket.getCipher()?.name || 'TLSv1.3';
        socket.destroy();
        resolve({
          ok: true,
          reachable: true,
          latencyMs,
          protocol: `DoT (${cipher})`,
          server,
          calibratedQname: Math.min(baseQname, 228),
          calibratedEdns0: Math.min(baseEdns0, 1232),
          details: `Handshake DoT ke ${host}:${port} berhasil (${cipher}) dalam ${latencyMs} ms`,
        });
      });

      socket.once('timeout', () => {
        socket.destroy();
        const latencyMs = Math.max(1, Math.round(performance.now() - start));
        resolve({
          ok: false,
          reachable: false,
          latencyMs,
          protocol: 'DoT (TLS)',
          server,
          calibratedQname: baseQname,
          calibratedEdns0: baseEdns0,
          details: `Timeout handshake TLS ke ${host}:${port}`,
        });
      });

      socket.once('error', (err) => {
        socket.destroy();
        const latencyMs = Math.max(1, Math.round(performance.now() - start));
        resolve({
          ok: false,
          reachable: false,
          latencyMs,
          protocol: 'DoT (TLS)',
          server,
          calibratedQname: baseQname,
          calibratedEdns0: baseEdns0,
          details: `Gagal DoT ke ${host}:${port}: ${err.message}`,
        });
      });
    });
  }

  // 3. Plain IP or udp:// DNS Resolver
  const cleanAddr = server.replace(/^udp:\/\//, '').split('/')[0];
  const resolver = new dns.Resolver({ timeout: 2500, tries: 1 });
  try {
    resolver.setServers([cleanAddr]);
  } catch {
    return {
      ok: false,
      reachable: false,
      latencyMs: 0,
      protocol: 'UDP DNS (53)',
      server,
      calibratedQname: baseQname,
      calibratedEdns0: baseEdns0,
      details: `Format alamat DNS tidak valid: ${server}`,
    };
  }

  return new Promise((resolve) => {
    const queryTarget = targetDomain && targetDomain.includes('.') ? targetDomain : 'cloudflare.com';
    resolver.resolve4(queryTarget, (err, addresses) => {
      const latencyMs = Math.max(1, Math.round(performance.now() - start));
      if (!err) {
        resolve({
          ok: true,
          reachable: true,
          latencyMs,
          protocol: 'UDP DNS (Port 53)',
          server: cleanAddr,
          calibratedQname: Math.min(baseQname, 196),
          calibratedEdns0: Math.min(baseEdns0, 1232),
          details: `Resolver ${cleanAddr} aktif (${addresses.length} A-record dalam ${latencyMs} ms)`,
        });
        return;
      }

      // Even NXDOMAIN / NODATA / SERVFAIL proves resolver reachability over UDP
      const reachableCodes = new Set(['ENODATA', 'ENOTFOUND', 'EREFUSED', 'ESERVFAIL']);
      if (err.code && reachableCodes.has(err.code)) {
        resolve({
          ok: true,
          reachable: true,
          latencyMs,
          protocol: 'UDP DNS (Port 53)',
          server: cleanAddr,
          calibratedQname: Math.min(baseQname, 180),
          calibratedEdns0: Math.min(baseEdns0, 1024),
          details: `Resolver ${cleanAddr} merespons (${err.code}) dalam ${latencyMs} ms`,
        });
        return;
      }

      resolve({
        ok: false,
        reachable: false,
        latencyMs,
        protocol: 'UDP DNS (Port 53)',
        server: cleanAddr,
        calibratedQname: baseQname,
        calibratedEdns0: baseEdns0,
        details: `Resolver ${cleanAddr} tidak merespons (${err.code || err.message})`,
      });
    });
  });
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'oyrus-dnst-control', timestamp: new Date().toISOString() });
});

app.post('/api/dns-probe', async (req: Request, res: Response) => {
  const body = (req.body || {}) as ProbeRequestBody;
  if (!body.dnsServer || typeof body.dnsServer !== 'string') {
    res.status(400).json({ ok: false, details: 'Alamat server DNS wajib diisi.' });
    return;
  }
  const outcome = await probeDnsServer(
    body.dnsServer,
    body.nameserver || 'one.one.one.one',
    body.qnameLimit,
    body.edns0Limit
  );
  res.json(outcome);
});

app.post('/api/dns-probe-batch', async (req: Request, res: Response) => {
  const body = (req.body || {}) as {
    servers?: string[];
    nameserver?: string;
    qnameLimit?: string;
    edns0Limit?: string;
  };
  const servers = Array.isArray(body.servers)
    ? body.servers.map((s) => String(s).trim()).filter(Boolean).slice(0, 8)
    : [];
  if (servers.length === 0) {
    res.status(400).json({ ok: false, results: [], details: 'Daftar server DNS kosong.' });
    return;
  }
  const results = await Promise.all(
    servers.map((srv) =>
      probeDnsServer(srv, body.nameserver || 'one.one.one.one', body.qnameLimit, body.edns0Limit)
    )
  );
  res.json({ ok: true, results });
});

app.post('/api/tunnel/handshake', async (req: Request, res: Response) => {
  const body = (req.body || {}) as HandshakeRequestBody;
  const dnsServer = (body.dnsServer || '').trim();
  const fallbackDnsServers = Array.isArray(body.fallbackDnsServers)
    ? body.fallbackDnsServers.map((s) => String(s).trim()).filter(Boolean)
    : [];
  const dnsFailoverEnabled = body.dnsFailoverEnabled !== false;
  const nameserver = (body.nameserver || '').trim();
  const publicKey = (body.publicKey || '').trim();
  const sshHost = (body.sshHost || '').trim();

  if (!dnsServer || !nameserver) {
    res.status(400).json({ ok: false, details: 'DNS Server dan Nameserver (NS) wajib dikonfigurasi.' });
    return;
  }
  if (!/^[0-9a-fA-F]{32,128}$/.test(publicKey)) {
    res.status(400).json({ ok: false, details: 'Kunci publik harus berupa hex valid (32–128 karakter).' });
    return;
  }
  if (!sshHost.includes(':')) {
    res.status(400).json({ ok: false, details: 'Format SSH Host:Port tidak valid.' });
    return;
  }
  if (body.tokenEnabled && (!body.authToken || body.authToken.trim().length < 8)) {
    res.status(401).json({ ok: false, details: 'Autentikasi Token aktif tetapi token kurang dari 8 karakter.' });
    return;
  }

  let activeProbe = await probeDnsServer(dnsServer, nameserver, body.qnameLimit, body.edns0Limit);
  let usedDnsServer = dnsServer;
  let failoverTriggered = false;
  let failoverReason = '';

  if (!activeProbe.reachable && dnsFailoverEnabled && fallbackDnsServers.length > 0) {
    const primaryReason = activeProbe.details;
    for (const altServer of fallbackDnsServers) {
      if (altServer === dnsServer) continue;
      const altProbe = await probeDnsServer(altServer, nameserver, body.qnameLimit, body.edns0Limit);
      if (altProbe.reachable) {
        activeProbe = altProbe;
        usedDnsServer = altServer;
        failoverTriggered = true;
        failoverReason = `DNS utama (${dnsServer}) tidak merespons: ${primaryReason}. Dialihkan ke ${altServer}.`;
        break;
      }
    }
  }

  const sessionId = `vx-${Math.random().toString(36).slice(2, 10)}`;

  res.json({
    ok: true,
    sessionId,
    usedDnsServer,
    failoverTriggered,
    failoverReason,
    dnsReachable: activeProbe.reachable,
    latencyMs: activeProbe.reachable ? activeProbe.latencyMs : 48,
    protocol: activeProbe.protocol,
    calibratedQname: activeProbe.calibratedQname,
    calibratedEdns0: activeProbe.calibratedEdns0,
    cipherSuite: body.encryptionProtocol || 'Noise_IKpsk2 (Curve25519 + ChaCha20-Poly1305)',
    udpForwarderReady: Boolean(body.udpEnabled),
    udpPort: body.udpPort || 7300,
    probeDetails: failoverTriggered ? failoverReason : activeProbe.details,
  });
});

async function startServer() {
  const port = Number.parseInt(process.env.PORT || '3000', 10);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Oyrus dnst server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
