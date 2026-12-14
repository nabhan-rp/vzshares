'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { VzSessionUser } from '@/lib/vz-accounts';
import { LegalPolicyModal, type LegalModalTab } from './LegalPolicyModal';
import { OfflineIndicator } from './OfflineIndicator';
import { PwaRegistry } from './PwaRegistry';

export type ThemeMode = 'system' | 'light' | 'dark';
export type Locale = 'id' | 'en';

interface AppContextValue {
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  locale: Locale;
  setLocale: (loc: Locale) => void;
  user: VzSessionUser | null;
  authLoading: boolean;
  previewWorkspaceAvailable: boolean;
  refreshSession: () => Promise<void>;
  signOut: () => Promise<void>;
  signInWorkspace: (name?: string, email?: string) => Promise<boolean>;
  accountModalOpen: boolean;
  setAccountModalOpen: (open: boolean) => void;
  legalModal: LegalModalTab | null;
  setLegalModal: (tab: LegalModalTab | null) => void;
  t: (idText: string, enText: string) => string;
}

const AppContext = createContext<AppContextValue | null>(null);

function applyThemeClass(mode: ThemeMode) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const shouldDark = mode === 'dark' || (mode === 'system' && prefersDark);
  root.classList.toggle('dark', shouldDark);
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>('dark');
  const [locale, setLocaleState] = useState<Locale>('id');
  const [user, setUser] = useState<VzSessionUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [previewWorkspaceAvailable, setPreviewWorkspaceAvailable] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [legalModal, setLegalModal] = useState<LegalModalTab | null>(null);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      try {
        const savedTheme = localStorage.getItem('vzshares_theme') as ThemeMode | null;
        const initialTheme: ThemeMode =
          savedTheme === 'light' || savedTheme === 'dark' || savedTheme === 'system'
            ? savedTheme
            : 'dark';
        setThemeState(initialTheme);
        applyThemeClass(initialTheme);

        const savedLocale = localStorage.getItem('vzshares_locale') as Locale | null;
        if (savedLocale === 'id' || savedLocale === 'en') {
          setLocaleState(savedLocale);
        }

        const legalAck = localStorage.getItem('vzshares_legal_ack_v1');
        if (legalAck !== '1') {
          setLegalModal('all');
        }
      } catch {
        applyThemeClass('dark');
      }
    });

    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const handleMediaChange = () => {
      const current = (localStorage.getItem('vzshares_theme') as ThemeMode | null) || 'dark';
      if (current === 'system') applyThemeClass('system');
    };
    media?.addEventListener?.('change', handleMediaChange);
    return () => {
      active = false;
      media?.removeEventListener?.('change', handleMediaChange);
    };
  }, []);

  const setTheme = useCallback((mode: ThemeMode) => {
    setThemeState(mode);
    applyThemeClass(mode);
    try {
      localStorage.setItem('vzshares_theme', mode);
    } catch {
      // ignore
    }
  }, []);

  const setLocale = useCallback((loc: Locale) => {
    setLocaleState(loc);
    try {
      localStorage.setItem('vzshares_locale', loc);
    } catch {
      // ignore
    }
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/session', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as {
          user: VzSessionUser | null;
          previewWorkspaceAvailable?: boolean;
        };
        setUser(data.user ?? null);
        setPreviewWorkspaceAvailable(Boolean(data.previewWorkspaceAvailable));
      }
    } catch {
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/session', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { user: VzSessionUser | null; previewWorkspaceAvailable?: boolean } | null) => {
        if (!active || !data) return;
        setUser(data.user ?? null);
        setPreviewWorkspaceAvailable(Boolean(data.previewWorkspaceAvailable));
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const signOut = useCallback(async () => {
    await fetch('/api/auth/session', { method: 'DELETE' });
    setUser(null);
    setAccountModalOpen(false);
  }, []);

  const signInWorkspace = useCallback(async (name?: string, email?: string) => {
    const res = await fetch('/api/auth/workspace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email }),
    });
    if (res.ok) {
      const data = (await res.json()) as { user?: VzSessionUser };
      setUser(data.user ?? null);
      setAccountModalOpen(false);
      return true;
    }
    return false;
  }, []);

  const closeLegalModal = useCallback(() => {
    try {
      localStorage.setItem('vzshares_legal_ack_v1', '1');
    } catch {
      // ignore storage write errors
    }
    setLegalModal(null);
  }, []);

  const t = useCallback(
    (idText: string, enText: string) => (locale === 'id' ? idText : enText),
    [locale]
  );

  return (
    <AppContext.Provider
      value={{
        theme,
        setTheme,
        locale,
        setLocale,
        user,
        authLoading,
        previewWorkspaceAvailable,
        refreshSession,
        signOut,
        signInWorkspace,
        accountModalOpen,
        setAccountModalOpen,
        legalModal,
        setLegalModal,
        t,
      }}
    >
      <PwaRegistry />
      <OfflineIndicator />
      {children}
      <LegalPolicyModal
        openTab={legalModal}
        onChangeTab={setLegalModal}
        onClose={closeLegalModal}
      />
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProviders');
  return ctx;
}
