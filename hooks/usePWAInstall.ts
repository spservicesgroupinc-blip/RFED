import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt: () => Promise<void>;
}

const DISMISS_STORAGE_KEY = 'rfe_pwa_install_dismissed_at';
const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

function detectIOSPlatforms(): {
  isIOS: boolean;
  isIOSSafari: boolean;
  isIOSNonSafari: boolean;
} {
  if (typeof navigator === 'undefined') {
    return { isIOS: false, isIOSSafari: false, isIOSNonSafari: false };
  }

  const ua = navigator.userAgent || '';
  const isIOSDevice =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  if (!isIOSDevice) {
    return { isIOS: false, isIOSSafari: false, isIOSNonSafari: false };
  }

  const isOtherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|FBAN|FBAV|Instagram|Line|MicroMessenger/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !isOtherBrowser;

  return {
    isIOS: true,
    isIOSSafari: isSafari,
    isIOSNonSafari: !isSafari,
  };
}

function readBannerDismissed(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const timestamp = Number(raw);
    if (!Number.isFinite(timestamp)) return false;
    return Date.now() - timestamp < DISMISS_TTL_MS;
  } catch {
    return false;
  }
}

export interface UsePWAInstallResult {
  isStandalone: boolean;
  isIOS: boolean;
  isIOSSafari: boolean;
  isIOSNonSafari: boolean;
  hasNativePrompt: boolean;
  canInstall: boolean;
  showIOSGuide: boolean;
  showBanner: boolean;
  triggerInstall: () => Promise<void>;
  openIOSGuide: () => void;
  closeIOSGuide: () => void;
  dismissBanner: () => void;
}

export function usePWAInstall(onInstalled?: () => void): UsePWAInstallResult {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(detectStandalone);
  const [showIOSGuide, setShowIOSGuide] = useState<boolean>(false);
  const [isBannerDismissed, setIsBannerDismissed] = useState<boolean>(readBannerDismissed);
  const [{ isIOS, isIOSSafari, isIOSNonSafari }] = useState(detectIOSPlatforms);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = () => {
      const standaloneNow = detectStandalone();
      setIsStandalone(standaloneNow);
      if (standaloneNow) {
        setDeferredPrompt(null);
        setShowIOSGuide(false);
      }
    };

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
      setShowIOSGuide(false);
      onInstalled?.();
    };

    mediaQuery.addEventListener?.('change', handleDisplayModeChange);
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      mediaQuery.removeEventListener?.('change', handleDisplayModeChange);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, [onInstalled]);

  const dismissBanner = useCallback(() => {
    setIsBannerDismissed(true);
    try {
      localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
    } catch {
      // Ignore storage quota errors in private browsing
    }
  }, []);

  const openIOSGuide = useCallback(() => {
    setShowIOSGuide(true);
  }, []);

  const closeIOSGuide = useCallback(() => {
    setShowIOSGuide(false);
  }, []);

  const triggerInstall = useCallback(async () => {
    if (isStandalone) return;

    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setDeferredPrompt(null);
      }
      return;
    }

    if (isIOS) {
      setShowIOSGuide(true);
    }
  }, [deferredPrompt, isIOS, isStandalone]);

  const hasNativePrompt = Boolean(deferredPrompt);
  const canInstall = !isStandalone && (hasNativePrompt || isIOS);
  const showBanner = canInstall && !isBannerDismissed;

  return {
    isStandalone,
    isIOS,
    isIOSSafari,
    isIOSNonSafari,
    hasNativePrompt,
    canInstall,
    showIOSGuide,
    showBanner,
    triggerInstall,
    openIOSGuide,
    closeIOSGuide,
    dismissBanner,
  };
}
