import React, { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileUp,
  Lock,
  Plus,
  Trash2,
  Unlock,
} from 'lucide-react';
import type { TunnelProfile } from '../types/tunnel';
import {
  exportProfileString,
  generateAuthToken,
  generateHexPublicKey,
  importProfileString,
} from '../utils/cryptoConfig';

interface ProfilesViewProps {
  profiles: TunnelProfile[];
  activeProfileId: string;
  onSelectProfile: (id: string) => void;
  onAddProfile: (profile: TunnelProfile) => void;
  onDuplicateProfile: (profile: TunnelProfile) => void;
  onDeleteProfile: (id: string) => void;
  onRenameProfile: (id: string, name: string) => void;
  onImportProfiles: (imported: TunnelProfile[], encrypted: boolean) => void;
}

export const ProfilesView: React.FC<ProfilesViewProps> = ({
  profiles,
  activeProfileId,
  onSelectProfile,
  onAddProfile,
  onDuplicateProfile,
  onDeleteProfile,
  onRenameProfile,
  onImportProfiles,
}) => {
  const [newName, setNewName] = useState('');
  const [lockPassword, setLockPassword] = useState('');
  const [exportedUri, setExportedUri] = useState('');
  const [copied, setCopied] = useState(false);

  const [importText, setImportText] = useState('');
  const [unlockPassword, setUnlockPassword] = useState('');
  const [importFeedback, setImportFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0];

  const handleCreateProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim() || `SlowDNS-${profiles.length + 1}`;
    const created: TunnelProfile = {
      ...activeProfile,
      id: `prof-${Date.now()}`,
      name: clean,
      publicKey: generateHexPublicKey(),
      tokenAuth: {
        ...activeProfile.tokenAuth,
        token: generateAuthToken(),
      },
      updatedAt: new Date().toISOString(),
    };
    onAddProfile(created);
    setNewName('');
  };

  const handleExportUri = async () => {
    const uri = await exportProfileString(activeProfile, lockPassword);
    setExportedUri(uri);
    setCopied(false);
  };

  const handleCopyUri = async () => {
    if (!exportedUri) return;
    await navigator.clipboard.writeText(exportedUri);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadJson = () => {
    const data = JSON.stringify(
      {
        app: 'Oyrus dnst',
        exportedAt: new Date().toISOString(),
        profiles,
      },
      null,
      2
    );
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `oyrus-dnst-config-${new Date().toISOString().slice(0, 10)}.dnstt.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportSubmit = async () => {
    setImportFeedback(null);
    if (!importText.trim()) {
      setImportFeedback({ type: 'error', text: 'Tempelkan string konfigurasi atau pilih berkas.' });
      return;
    }
    try {
      const result = await importProfileString(importText, unlockPassword);
      onImportProfiles(result.profiles, result.encrypted);
      setImportText('');
      setUnlockPassword('');
      setImportFeedback({
        type: 'success',
        text: `${result.profiles.length} profil berhasil diimpor${
          result.encrypted ? ' (AES-256-GCM terdekripsi)' : ''
        }.`,
      });
    } catch (err) {
      setImportFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengimpor konfigurasi.',
      });
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImportText(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 7 columns: Saved Profiles */}
      <div className="lg:col-span-7 space-y-5">
        <section className="rounded-2xl bg-white dark:bg-[#1D171B] border border-[#E6DCE1] dark:border-[#32272E] p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h1 className="font-display text-lg font-bold text-[#1E161A] dark:text-[#F4ECEF]">
                Daftar Profil Tunnel
              </h1>
              <p className="text-xs text-[#6D5D65] dark:text-[#9F8D96]">
                Pilih profil aktif atau buat konfigurasi server DNS baru
              </p>
            </div>
          </div>

          <form onSubmit={handleCreateProfile} className="flex items-center gap-2.5 mb-5">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nama profil baru (mis. SG DoH Cepat)"
              className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm text-[#1E161A] dark:text-[#F4ECEF] focus:outline-none focus:border-[#8E3B5B] dark:focus:border-[#E8A0B8]"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#8E3B5B] hover:bg-[#7A304D] dark:bg-[#E8A0B8] dark:hover:bg-[#DFA0B5] text-white dark:text-[#1E1117] text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah</span>
            </button>
          </form>

          <div className="divide-y divide-[#E6DCE1] dark:divide-[#2E242A]">
            {profiles.map((item) => {
              const isSelected = item.id === activeProfileId;
              const isEditing = editingId === item.id;
              return (
                <div
                  key={item.id}
                  className={`py-3.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isSelected ? 'opacity-100' : 'opacity-90'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          className="min-h-[38px] px-2.5 py-1 rounded-lg bg-[#FBF9FA] dark:bg-[#141013] border border-[#8E3B5B] dark:border-[#E8A0B8] text-sm text-[#1E161A] dark:text-[#F4ECEF]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (editingName.trim()) onRenameProfile(item.id, editingName.trim());
                            setEditingId(null);
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#8E3B5B] text-white dark:bg-[#E8A0B8] dark:text-[#1E1117]"
                        >
                          Simpan
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectProfile(item.id)}
                        className="text-left w-full group cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-display text-sm font-semibold truncate ${
                              isSelected
                                ? 'text-[#8E3B5B] dark:text-[#E8A0B8]'
                                : 'text-[#1E161A] dark:text-[#F4ECEF] group-hover:text-[#8E3B5B] dark:group-hover:text-[#E8A0B8]'
                            }`}
                          >
                            {item.name}
                          </span>
                          {isSelected && (
                            <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                              · Aktif
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-[#6D5D65] dark:text-[#9F8D96] truncate font-mono">
                          {item.slowDnsType} · {item.dnsServer} · {item.nameserver}
                        </p>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!isSelected && (
                      <button
                        type="button"
                        onClick={() => onSelectProfile(item.id)}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium border border-[#E6DCE1] dark:border-[#352A31] text-[#1E161A] dark:text-[#F4ECEF] hover:bg-[#F4EEF1] dark:hover:bg-[#261E23] cursor-pointer"
                      >
                        Pakai
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(item.id);
                        setEditingName(item.name);
                      }}
                      className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#5C4D54] dark:text-[#B8A8B0] hover:bg-[#F4EEF1] dark:hover:bg-[#261E23] cursor-pointer"
                    >
                      Ubah
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicateProfile(item)}
                      className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#5C4D54] dark:text-[#B8A8B0] hover:bg-[#F4EEF1] dark:hover:bg-[#261E23] cursor-pointer"
                    >
                      Duplikat
                    </button>
                    {profiles.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteProfile(item.id)}
                        aria-label={`Hapus ${item.name}`}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Right 5 columns: Import & Export Configuration */}
      <div className="lg:col-span-5 space-y-5">
        {/* Export */}
        <section className="rounded-2xl bg-white dark:bg-[#1D171B] border border-[#E6DCE1] dark:border-[#32272E] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-[#1E161A] dark:text-[#F4ECEF]">
              Ekspor Konfigurasi
            </h2>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium border border-[#E6DCE1] dark:border-[#3B2E36] text-[#1E161A] dark:text-[#F4ECEF] hover:bg-[#F4EEF1] dark:hover:bg-[#261E23] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh .dnstt.json</span>
            </button>
          </div>

          <p className="text-xs text-[#6D5D65] dark:text-[#9F8D96]">
            Bagikan profil aktif <strong className="text-[#1E161A] dark:text-[#F4ECEF]">{activeProfile.name}</strong> sebagai URI aman. Tambahkan sandi opsional untuk mengunci payload dengan enkripsi AES-256-GCM.
          </p>

          <div>
            <label
              htmlFor="lock-pass"
              className="block text-xs font-medium text-[#6D5D65] dark:text-[#B8A8B0] mb-1.5"
            >
              Kata Sandi Kunci Konfigurasi (Opsional)
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Lock className="w-4 h-4 text-[#7D6D75] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="lock-pass"
                  type="password"
                  value={lockPassword}
                  onChange={(e) => setLockPassword(e.target.value)}
                  placeholder="Kosongkan untuk ekspor terbuka"
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm text-[#1E161A] dark:text-[#F4ECEF] focus:outline-none focus:border-[#8E3B5B] dark:focus:border-[#E8A0B8]"
                />
              </div>
              <button
                type="button"
                onClick={handleExportUri}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#8E3B5B] hover:bg-[#7A304D] dark:bg-[#E8A0B8] dark:hover:bg-[#DFA0B5] text-white dark:text-[#1E1117] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Buat URI
              </button>
            </div>
          </div>

          {exportedUri && (
            <div className="space-y-2">
              <textarea
                readOnly
                rows={3}
                value={exportedUri}
                className="w-full p-3 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-xs font-mono text-[#1E161A] dark:text-[#F4ECEF] break-all"
              />
              <button
                type="button"
                onClick={handleCopyUri}
                className="w-full min-h-[40px] px-4 py-2 rounded-xl border border-[#E6DCE1] dark:border-[#3B2E36] text-xs font-medium text-[#1E161A] dark:text-[#F4ECEF] hover:bg-[#F4EEF1] dark:hover:bg-[#261E23] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Tersalin ke Clipboard' : 'Salin URI Konfigurasi'}</span>
              </button>
            </div>
          )}
        </section>

        {/* Import */}
        <section className="rounded-2xl bg-white dark:bg-[#1D171B] border border-[#E6DCE1] dark:border-[#32272E] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-[#1E161A] dark:text-[#F4ECEF]">
              Impor Konfigurasi
            </h2>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.dnstt,.txt"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium border border-[#E6DCE1] dark:border-[#3B2E36] text-[#1E161A] dark:text-[#F4ECEF] hover:bg-[#F4EEF1] dark:hover:bg-[#261E23] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>Pilih Berkas</span>
            </button>
          </div>

          <textarea
            rows={3}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder="Tempelkan dnstt://plain/... atau dnstt://locked/... atau JSON konfigurasi"
            className="w-full p-3 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-xs font-mono text-[#1E161A] dark:text-[#F4ECEF] focus:outline-none focus:border-[#8E3B5B] dark:focus:border-[#E8A0B8]"
          />

          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Unlock className="w-4 h-4 text-[#7D6D75] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={unlockPassword}
                onChange={(e) => setUnlockPassword(e.target.value)}
                placeholder="Sandi pembuka (jika terkunci)"
                className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl bg-[#FBF9FA] dark:bg-[#141013] border border-[#DFD2D8] dark:border-[#41333B] text-sm text-[#1E161A] dark:text-[#F4ECEF] focus:outline-none focus:border-[#8E3B5B] dark:focus:border-[#E8A0B8]"
              />
            </div>
            <button
              type="button"
              onClick={handleImportSubmit}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#8E3B5B] hover:bg-[#7A304D] dark:bg-[#E8A0B8] dark:hover:bg-[#DFA0B5] text-white dark:text-[#1E1117] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Impor
            </button>
          </div>

          {importFeedback && (
            <p
              className={`text-xs ${
                importFeedback.type === 'success'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {importFeedback.text}
            </p>
          )}
        </section>
      </div>
    </div>
  );
};
