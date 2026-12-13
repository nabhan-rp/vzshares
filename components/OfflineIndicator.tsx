'use client';

import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { useApp } from './AppProviders';

export function OfflineIndicator() {
  const { t } = useApp();
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      if (typeof navigator !== 'undefined') {
        setIsOffline(!navigator.onLine);
      }
    });

    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (!isOffline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-center text-xs font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/60 dark:text-amber-200"
    >
      <span className="inline-flex items-center gap-2">
        <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          {t(
            'Mode luring (offline): Unggahan paralel dan pemeriksaan mirror menunggu koneksi kembali tersambung.',
            'Offline mode: Parallel uploads and mirror link checks will resume once your connection returns.'
          )}
        </span>
      </span>
    </div>
  );
}
