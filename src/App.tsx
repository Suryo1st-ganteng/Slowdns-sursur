import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityView } from './components/ActivityView';
import { HeadsUpToast } from './components/HeadsUpToast';
import { HomeView } from './components/HomeView';
import { Navigation } from './components/Navigation';
import { ProfilesView } from './components/ProfilesView';
import { SettingsView } from './components/SettingsView';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { useTunnelEngine } from './hooks/useTunnelEngine';
import type {
  ActivityLogEntry,
  AppSettings,
  LogCategory,
  LogLevel,
  NavTab,
  TunnelProfile,
} from './types/tunnel';
import {
  loadActiveProfileId,
  loadLogs,
  loadProfiles,
  loadSettings,
  saveActiveProfileId,
  saveLogs,
  saveProfiles,
  saveSettings,
} from './utils/storage';

export default function App() {
  const [profiles, setProfiles] = useState<TunnelProfile[]>(() => loadProfiles());
  const [activeProfileId, setActiveProfileId] = useState<string>(() =>
    loadActiveProfileId(loadProfiles())
  );
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [logs, setLogs] = useState<ActivityLogEntry[]>(() => loadLogs());
  const [activeTab, setActiveTab] = useState<NavTab>('beranda');

  const isOnline = useOnlineStatus();

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? profiles[0],
    [activeProfileId, profiles]
  );

  // Sync dark/light mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', settings.theme === 'dark' ? '#141013' : '#FBF9FA');
    }
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveProfiles(profiles);
  }, [profiles]);

  useEffect(() => {
    saveActiveProfileId(activeProfileId);
  }, [activeProfileId]);

  useEffect(() => {
    saveLogs(logs);
  }, [logs]);

  const addLog = useCallback(
    (level: LogLevel, category: LogCategory, message: string, detail?: string) => {
      const entry: ActivityLogEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toISOString(),
        level,
        category,
        message,
        detail,
      };
      setLogs((prev) => [entry, ...prev].slice(0, 500));
    },
    []
  );

  const engine = useTunnelEngine({
    profile: activeProfile,
    settings,
    onAddLog: addLog,
  });

  const handleUpdateProfile = useCallback(
    (patch: Partial<TunnelProfile>) => {
      setProfiles((prev) =>
        prev.map((item) =>
          item.id === activeProfile.id
            ? { ...item, ...patch, updatedAt: new Date().toISOString() }
            : item
        )
      );
    },
    [activeProfile.id]
  );

  const handleToggleConnection = useCallback(() => {
    const busy =
      engine.connectionState === 'connected' ||
      engine.connectionState === 'connecting' ||
      engine.connectionState === 'calibrating' ||
      engine.connectionState === 'reconnecting';
    if (busy) {
      engine.disconnect();
    } else {
      engine.connect();
    }
  }, [engine]);

  const handleToggleTheme = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      theme: prev.theme === 'dark' ? 'light' : 'dark',
    }));
  }, []);

  const handleAddProfile = useCallback(
    (created: TunnelProfile) => {
      setProfiles((prev) => [created, ...prev]);
      setActiveProfileId(created.id);
      addLog('info', 'Konfigurasi', `Profil baru "${created.name}" dibuat`);
    },
    [addLog]
  );

  const handleDuplicateProfile = useCallback(
    (source: TunnelProfile) => {
      const copy: TunnelProfile = {
        ...source,
        id: `prof-${Date.now()}`,
        name: `${source.name} (Salinan)`,
        updatedAt: new Date().toISOString(),
      };
      setProfiles((prev) => [copy, ...prev]);
      setActiveProfileId(copy.id);
      addLog('info', 'Konfigurasi', `Profil "${source.name}" diduplikasi`);
    },
    [addLog]
  );

  const handleDeleteProfile = useCallback(
    (id: string) => {
      setProfiles((prev) => {
        if (prev.length <= 1) return prev;
        const target = prev.find((p) => p.id === id);
        const next = prev.filter((p) => p.id !== id);
        if (activeProfileId === id && next[0]) {
          setActiveProfileId(next[0].id);
        }
        if (target) {
          addLog('info', 'Konfigurasi', `Profil "${target.name}" dihapus`);
        }
        return next;
      });
    },
    [activeProfileId, addLog]
  );

  const handleRenameProfile = useCallback((id: string, name: string) => {
    setProfiles((prev) =>
      prev.map((p) => (p.id === id ? { ...p, name, updatedAt: new Date().toISOString() } : p))
    );
  }, []);

  const handleImportProfiles = useCallback(
    (imported: TunnelProfile[], encrypted: boolean) => {
      const normalized = imported.map((p, idx) => ({
        ...p,
        id: `prof-imp-${Date.now()}-${idx}`,
        updatedAt: new Date().toISOString(),
      }));
      setProfiles((prev) => [...normalized, ...prev]);
      if (normalized[0]) {
        setActiveProfileId(normalized[0].id);
      }
      addLog(
        'success',
        'Konfigurasi',
        `${normalized.length} konfigurasi berhasil diimpor`,
        encrypted ? 'Terdekripsi menggunakan AES-256-GCM' : 'Format terbuka'
      );
    },
    [addLog]
  );

  const handleClearLogs = useCallback(() => {
    const resetEntry: ActivityLogEntry = {
      id: `clear-${Date.now()}`,
      timestamp: new Date().toISOString(),
      level: 'info',
      category: 'Sistem',
      message: 'Histori log lokal dibersihkan oleh pengguna',
    };
    setLogs([resetEntry]);
  }, []);

  return (
    <div className="min-h-screen bg-[#FBF9FA] dark:bg-[#141013] text-[#1E161A] dark:text-[#F4ECEF] transition-colors">
      <Navigation
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        connectionState={engine.connectionState}
        onToggleConnection={handleToggleConnection}
        theme={settings.theme}
        onToggleTheme={handleToggleTheme}
        activeProfileName={activeProfile.name}
      />

      <HeadsUpToast
        toast={engine.toast}
        isOnline={isOnline}
        onDismiss={engine.dismissToast}
        onOpenLogs={() => setActiveTab('aktivitas')}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-24 lg:py-8">
        {activeTab === 'beranda' && (
          <HomeView
            profile={activeProfile}
            profiles={profiles}
            activeProfileId={activeProfile.id}
            settings={settings}
            connectionState={engine.connectionState}
            stats={engine.stats}
            trafficHistory={engine.trafficHistory}
            probeResult={engine.probeResult}
            batchProbeResults={engine.batchProbeResults}
            isProbing={engine.isProbing}
            onSelectProfile={(id) => {
              setActiveProfileId(id);
              const found = profiles.find((p) => p.id === id);
              if (found) addLog('info', 'Konfigurasi', `Beralih cepat ke akun "${found.name}"`);
            }}
            onAddProfile={handleAddProfile}
            onDuplicateProfile={handleDuplicateProfile}
            onDeleteProfile={handleDeleteProfile}
            onUpdateProfile={handleUpdateProfile}
            onConnect={engine.connect}
            onDisconnect={engine.disconnect}
            onSimulateDrop={engine.simulateNetworkDrop}
            onSimulateDnsFailover={engine.simulateDnsFailover}
            onRunDnsProbe={engine.runDnsProbe}
            onToggleTheme={handleToggleTheme}
            onOpenSettings={() => setActiveTab('pengaturan')}
            onOpenLogs={() => setActiveTab('aktivitas')}
          />
        )}

        {activeTab === 'profil' && (
          <ProfilesView
            profiles={profiles}
            activeProfileId={activeProfile.id}
            onSelectProfile={(id) => {
              setActiveProfileId(id);
              const found = profiles.find((p) => p.id === id);
              if (found) addLog('info', 'Konfigurasi', `Beralih ke profil "${found.name}"`);
            }}
            onAddProfile={handleAddProfile}
            onDuplicateProfile={handleDuplicateProfile}
            onDeleteProfile={handleDeleteProfile}
            onRenameProfile={handleRenameProfile}
            onImportProfiles={handleImportProfiles}
          />
        )}

        {activeTab === 'pengaturan' && (
          <SettingsView
            profile={activeProfile}
            settings={settings}
            onUpdateProfile={handleUpdateProfile}
            onUpdateSettings={setSettings}
            onTestNotification={engine.triggerTestNotification}
          />
        )}

        {activeTab === 'aktivitas' && (
          <ActivityView
            profile={activeProfile}
            connectionState={engine.connectionState}
            stats={engine.stats}
            trafficHistory={engine.trafficHistory}
            logs={logs}
            onClearLogs={handleClearLogs}
          />
        )}
      </main>
    </div>
  );
}
