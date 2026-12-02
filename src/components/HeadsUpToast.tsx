import React, { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Info, WifiOff, X, XCircle } from 'lucide-react';
import type { HeadsUpNotification } from '../types/tunnel';

interface HeadsUpToastProps {
  toast: HeadsUpNotification | null;
  isOnline: boolean;
  onDismiss: () => void;
  onOpenLogs: () => void;
}

export const HeadsUpToast: React.FC<HeadsUpToastProps> = ({
  toast,
  isOnline,
  onDismiss,
  onOpenLogs,
}) => {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onDismiss, 5500);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  const iconMap = {
    success: <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />,
    warning: <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />,
    error: <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />,
    info: <Info className="w-5 h-5 text-[#8E3B5B] dark:text-[#E8A0B8] shrink-0" />,
  };

  return (
    <>
      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-5 left-4 z-50 flex items-center gap-2.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-medium text-white shadow-lg"
        >
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>Mode Offline — Data konfigurasi & log lokal tetap aktif</span>
        </div>
      )}

      {toast && (
        <div
          role="alert"
          className="fixed top-16 lg:top-20 right-4 left-4 sm:left-auto sm:w-96 z-50 rounded-2xl bg-white/95 dark:bg-[#261E23]/95 backdrop-blur-md border border-[#E6DCE1] dark:border-[#3D2F37] shadow-xl p-3.5 transition-all duration-200"
        >
          <div className="flex items-start gap-3">
            <div className="mt-0.5">{iconMap[toast.level]}</div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[#1E161A] dark:text-[#F4ECEF] truncate">
                  {toast.title}
                </p>
                <span className="text-[11px] font-mono tabular-nums text-[#7D6D75] dark:text-[#9F8D96] shrink-0">
                  {toast.timestamp}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#5C4D54] dark:text-[#C9B9C1] leading-relaxed">
                {toast.body}
              </p>
              <div className="mt-2 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    onOpenLogs();
                    onDismiss();
                  }}
                  className="text-xs font-medium text-[#8E3B5B] dark:text-[#E8A0B8] hover:underline whitespace-nowrap"
                >
                  Lihat Log Aktivitas
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Tutup notifikasi"
              className="min-h-[36px] min-w-[36px] -mt-1 -mr-1 flex items-center justify-center rounded-lg text-[#7D6D75] dark:text-[#9F8D96] hover:bg-[#F4EEF1] dark:hover:bg-[#352A31]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
};
