'use client';

import { useEffect } from 'react';

export function PwaRegistry() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    // Skip service worker registration when embedded in sandboxed preview iframes
    try {
      if (window.self !== window.top) return;
    } catch {
      return;
    }
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .catch(() => {
        // Ignore service worker registration errors in restricted contexts
      });
  }, []);

  return null;
}
