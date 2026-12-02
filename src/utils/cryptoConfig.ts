import type { TunnelProfile } from '../types/tunnel';

export function generateHexPublicKey(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateAuthToken(prefix = 'vx_tok'): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  const tokenBody = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${tokenBody}`;
}

export function isValidHexKey(key: string): boolean {
  return /^[0-9a-fA-F]{32,128}$/.test(key.trim());
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: 60000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function exportProfileString(
  profile: TunnelProfile,
  lockPassphrase?: string
): Promise<string> {
  const payload = JSON.stringify({
    v: 2,
    app: 'Oyrus dnst',
    profile,
  });

  if (!lockPassphrase || !lockPassphrase.trim()) {
    const encoded = toBase64(new TextEncoder().encode(payload));
    return `dnstt://plain/${encoded}`;
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aesKey = await deriveAesKey(lockPassphrase.trim(), salt);
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    new TextEncoder().encode(payload)
  );

  const envelope = JSON.stringify({
    v: 2,
    enc: 'AES-256-GCM',
    s: toBase64(salt),
    i: toBase64(iv),
    c: toBase64(new Uint8Array(cipherBuffer)),
  });
  return `dnstt://locked/${toBase64(new TextEncoder().encode(envelope))}`;
}

export async function importProfileString(
  rawInput: string,
  unlockPassphrase?: string
): Promise<{ profiles: TunnelProfile[]; encrypted: boolean }> {
  const text = rawInput.trim();

  if (text.startsWith('dnstt://plain/')) {
    const b64 = text.slice('dnstt://plain/'.length);
    const json = new TextDecoder().decode(fromBase64(b64));
    const parsed = JSON.parse(json) as { profile?: TunnelProfile; profiles?: TunnelProfile[] };
    const list = parsed.profiles ?? (parsed.profile ? [parsed.profile] : []);
    if (list.length === 0) throw new Error('Data profil di dalam URI kosong.');
    return { profiles: list, encrypted: false };
  }

  if (text.startsWith('dnstt://locked/')) {
    if (!unlockPassphrase || !unlockPassphrase.trim()) {
      throw new Error('Konfigurasi terenkripsi. Masukkan kata sandi pembuka.');
    }
    const b64 = text.slice('dnstt://locked/'.length);
    const envelopeJson = new TextDecoder().decode(fromBase64(b64));
    const envelope = JSON.parse(envelopeJson) as { s: string; i: string; c: string };
    const salt = fromBase64(envelope.s);
    const iv = fromBase64(envelope.i);
    const ciphertext = fromBase64(envelope.c);
    const aesKey = await deriveAesKey(unlockPassphrase.trim(), salt);
    const plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      aesKey,
      ciphertext as BufferSource
    );
    const decoded = JSON.parse(new TextDecoder().decode(plainBuffer)) as {
      profile?: TunnelProfile;
      profiles?: TunnelProfile[];
    };
    const list = decoded.profiles ?? (decoded.profile ? [decoded.profile] : []);
    if (list.length === 0) throw new Error('Data profil terdekripsi kosong.');
    return { profiles: list, encrypted: true };
  }

  // Raw JSON file (.json or .dnstt)
  const parsed = JSON.parse(text) as
    | TunnelProfile
    | { profile?: TunnelProfile; profiles?: TunnelProfile[] };
  if ('profiles' in parsed && Array.isArray(parsed.profiles)) {
    return { profiles: parsed.profiles, encrypted: false };
  }
  if ('profile' in parsed && parsed.profile) {
    return { profiles: [parsed.profile], encrypted: false };
  }
  if ('dnsServer' in parsed && 'nameserver' in parsed) {
    return { profiles: [parsed], encrypted: false };
  }
  throw new Error('Format konfigurasi tidak dikenali.');
}
