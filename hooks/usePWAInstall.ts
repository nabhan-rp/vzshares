'use client';

import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    window.matchMedia?.('(display-mode: window-controls-overlay)').matches === true ||
    nav.standalone === true
  );
}

function checkIsIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIosDevice =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!isIosDevice) return false;
  const isOtherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
  return !isOtherBrowser && /Safari/i.test(ua);
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIosSafari, setIsIosSafari] = useState(false);
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      setIsInstalled(checkIsStandalone());
      setIsIosSafari(checkIsIosSafari());
    });

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      if (!active) return;
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      if (!active) return;
      setIsInstalled(true);
      setDeferredPrompt(null);
      setIosGuideOpen(false);
    };

    const displayMedia = window.matchMedia?.('(display-mode: standalone)');
    const handleDisplayChange = () => {
      if (!active) return;
      setIsInstalled(checkIsStandalone());
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    displayMedia?.addEventListener?.('change', handleDisplayChange);

    return () => {
      active = false;
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
      displayMedia?.removeEventListener?.('change', handleDisplayChange);
    };
  }, []);

  const canNativePrompt = Boolean(deferredPrompt) && !isInstalled;
  const isIosSafariGuide = isIosSafari && !isInstalled;

  const triggerInstall = useCallback(async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setIsInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }
    if (isIosSafariGuide) {
      setIosGuideOpen(true);
    }
  }, [deferredPrompt, isIosSafariGuide]);

  return {
    canNativePrompt,
    isIosSafariGuide,
    isInstallable: canNativePrompt || isIosSafariGuide,
    isInstalled,
    iosGuideOpen,
    setIosGuideOpen,
    triggerInstall,
  };
}
