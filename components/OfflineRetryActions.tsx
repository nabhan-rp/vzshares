'use client';

import React from 'react';
import { RefreshCw } from 'lucide-react';
import { useApp } from './AppProviders';

export function OfflineRetryActions() {
  const { t } = useApp();

  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
    >
      <RefreshCw className="h-4 w-4" aria-hidden="true" />
      <span>{t('Coba Sambung Lagi', 'Retry Connection')}</span>
    </button>
  );
}
