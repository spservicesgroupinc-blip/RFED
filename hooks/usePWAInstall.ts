import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface WindowEventMap {
    beforeinstallprompt: BeforeInstallPromptEvent;
    appinstalled: Event;
  }
}

let cachedDeferredPrompt: BeforeInstallPromptEvent | null = null;
let listenersInitialized = false;
const subscribers = new Set<() => void>();

function notifySubscribers() {
  subscribers.forEach((cb) => cb());
}

export function isStandaloneDisplayMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function detectIOSDevice(): { isIOS: boolean; isIOSSafari: boolean } {
  if (typeof window === 'undefined') {
    return { isIOS: false, isIOSSafari: false };
  }
  const ua = window.navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  const isIOSSafari =
    isIOS && /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua);
  return { isIOS, isIOSSafari };
}

/**
 * Attaches global window listeners as early as possible (before React mounts)
 * so Chromium's `beforeinstallprompt` event is never missed.
 */
export function captureEarlyInstallPrompt(): void {
  if (typeof window === 'undefined' || listenersInitialized) return;
  listenersInitialized = true;

  window.addEventListener('beforeinstallprompt', (event: BeforeInstallPromptEvent) => {
    event.preventDefault();
    cachedDeferredPrompt = event;
    notifySubscribers();
  });

  window.addEventListener('appinstalled', () => {
    cachedDeferredPrompt = null;
    notifySubscribers();
  });
}

export interface PWAInstallState {
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isIOSSafari: boolean;
  canShowInstall: boolean;
  install: () => Promise<boolean>;
}

export function usePWAInstall(onInstalled?: () => void): PWAInstallState {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => cachedDeferredPrompt
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => isStandaloneDisplayMode());
  const [{ isIOS, isIOSSafari }] = useState(() => detectIOSDevice());

  useEffect(() => {
    captureEarlyInstallPrompt();
    setDeferredPrompt(cachedDeferredPrompt);
    setIsInstalled(isStandaloneDisplayMode());

    const syncPrompt = () => {
      setDeferredPrompt(cachedDeferredPrompt);
      if (isStandaloneDisplayMode()) {
        setIsInstalled(true);
      }
    };
    subscribers.add(syncPrompt);

    const handleInstalled = () => {
      cachedDeferredPrompt = null;
      setDeferredPrompt(null);
      setIsInstalled(true);
      onInstalled?.();
    };
    window.addEventListener('appinstalled', handleInstalled);

    const standaloneQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
    };

    if (typeof standaloneQuery.addEventListener === 'function') {
      standaloneQuery.addEventListener('change', handleDisplayChange);
    }

    return () => {
      subscribers.delete(syncPrompt);
      window.removeEventListener('appinstalled', handleInstalled);
      if (typeof standaloneQuery.removeEventListener === 'function') {
        standaloneQuery.removeEventListener('change', handleDisplayChange);
      }
    };
  }, [onInstalled]);

  const install = useCallback(async (): Promise<boolean> => {
    const promptEvent = deferredPrompt || cachedDeferredPrompt;
    if (!promptEvent) return false;

    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      cachedDeferredPrompt = null;
      setDeferredPrompt(null);
      if (outcome === 'accepted') {
        setIsInstalled(true);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [deferredPrompt]);

  const isInstallable = Boolean(deferredPrompt) && !isInstalled;

  return {
    isInstallable,
    isInstalled,
    isIOS,
    isIOSSafari,
    canShowInstall: !isInstalled && (isInstallable || isIOS),
    install,
  };
}
