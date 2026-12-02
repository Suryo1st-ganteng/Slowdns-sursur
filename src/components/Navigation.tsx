import React from 'react';
import {
  Activity,
  Home,
  List,
  Moon,
  Power,
  Settings,
  Sun,
} from 'lucide-react';
import type { ConnectionState, NavTab } from '../types/tunnel';

interface NavigationProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  connectionState: ConnectionState;
  onToggleConnection: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  activeProfileName: string;
}

const NAV_ITEMS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'beranda', label: 'Beranda', icon: Home },
  { id: 'profil', label: 'Profil', icon: List },
  { id: 'pengaturan', label: 'Pengaturan', icon: Settings },
  { id: 'aktivitas', label: 'Statistik & Log', icon: Activity },
];

export const Navigation: React.FC<NavigationProps> = ({
  activeTab,
  onSelectTab,
  connectionState,
  onToggleConnection,
  theme,
  onToggleTheme,
  activeProfileName,
}) => {
  const isBusy =
    connectionState === 'connected' ||
    connectionState === 'connecting' ||
    connectionState === 'calibrating' ||
    connectionState === 'reconnecting';

  const ctaLabel =
    connectionState === 'connected'
      ? 'Putuskan'
      : connectionState === 'reconnecting'
      ? 'Batalkan'
      : connectionState === 'calibrating' || connectionState === 'connecting'
      ? 'Menghubungkan...'
      : 'Hubungkan';

  return (
    <>
      {/* Desktop Top Bar — Strict 3-Zone Contract */}
      <header className="hidden lg:flex sticky top-0 z-30 h-16 items-center justify-between gap-8 px-8 bg-white/90 dark:bg-[#141013]/90 backdrop-blur-md border-b border-[#E6DCE1] dark:border-[#2E242A]">
        <a
          href="#beranda"
          onClick={(e) => {
            e.preventDefault();
            onSelectTab('beranda');
          }}
          className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-[#1E161A] dark:text-[#F4ECEF] whitespace-nowrap shrink-0"
        >
          <span className="w-7 h-7 rounded-lg bg-[#22171D] border border-[#7A4459]/70 flex items-center justify-center text-sm font-extrabold text-[#E8A0B8] shadow-xs">
            S
          </span>
          <span>Oyrus dnst</span>
        </a>

        <nav className="flex items-center gap-7" aria-label="Navigasi utama">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                  active
                    ? 'border-[#8E3B5B] dark:border-[#E8A0B8] text-[#1E161A] dark:text-[#F4ECEF]'
                    : 'border-transparent text-[#5C4D54] dark:text-[#A998A0] hover:text-[#1E161A] dark:hover:text-[#F4ECEF]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleConnection}
            className={`px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              isBusy
                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                : 'bg-[#8E3B5B] hover:bg-[#7A304D] dark:bg-[#E8A0B8] dark:hover:bg-[#DFA0B5] text-white dark:text-[#1E1117]'
            }`}
          >
            {ctaLabel}
          </button>
        </div>
      </header>

      {/* Mobile Top App Bar (compact 52px) */}
      <header className="lg:hidden sticky top-0 z-30 h-[52px] px-4 flex items-center justify-between gap-3 bg-white/95 dark:bg-[#181316]/95 backdrop-blur-md border-b border-[#E6DCE1] dark:border-[#2E242A]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-6 h-6 rounded-md bg-[#22171D] border border-[#7A4459]/70 flex items-center justify-center text-xs font-extrabold text-[#E8A0B8] shrink-0">
            S
          </span>
          <span className="font-display text-base font-bold text-[#1E161A] dark:text-[#F4ECEF] whitespace-nowrap shrink-0">
            Oyrus dnst
          </span>
          <span className="text-[#9E8B95] dark:text-[#6E5C66]" aria-hidden="true">
            ·
          </span>
          <span className="text-xs text-[#5C4D54] dark:text-[#B8A8B0] truncate">
            {activeProfileName}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#5C4D54] dark:text-[#C9B9C1] hover:bg-[#F4EEF1] dark:hover:bg-[#261E23]"
          >
            {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={onToggleConnection}
            aria-label={ctaLabel}
            className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              isBusy
                ? 'bg-rose-600 text-white'
                : 'bg-[#8E3B5B] dark:bg-[#E8A0B8] text-white dark:text-[#1E1117]'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{connectionState === 'connected' ? 'Aktif' : 'Konek'}</span>
          </button>
        </div>
      </header>

      {/* Mobile Fixed Bottom Navigation (matching HTTP Custom 4-tab layout) */}
      <nav
        aria-label="Navigasi seluler"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#1C161A]/95 backdrop-blur-md border-t border-[#E6DCE1] dark:border-[#2E242A] pb-safe"
      >
        <div className="grid grid-cols-4 h-16 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors ${
                  active
                    ? 'text-[#8E3B5B] dark:text-[#E8A0B8]'
                    : 'text-[#6D5D65] dark:text-[#9F8D96]'
                }`}
              >
                <span
                  className={`px-3.5 py-1 rounded-full transition-colors ${
                    active ? 'bg-[#8E3B5B]/12 dark:bg-[#E8A0B8]/18' : 'bg-transparent'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </span>
                <span className="text-[11px] font-medium tracking-tight whitespace-nowrap">
                  {item.label === 'Statistik & Log' ? 'Aktivitas' : item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
