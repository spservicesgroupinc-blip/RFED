import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, PlusSquare, Share, Smartphone, Wifi, WifiOff, X } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePWAInstall } from '../hooks/usePWAInstall';

const DISMISS_STORAGE_KEY = 'rfe_pwa_banner_dismissed_at';
const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function isBannerDismissed(): boolean {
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

function recordBannerDismissal(): void {
  try {
    localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
  } catch {
    // Ignore storage restrictions
  }
}

interface IOSInstallGuideModalProps {
  open: boolean;
  isIOSSafari: boolean;
  onClose: () => void;
}

export const IOSInstallGuideModal: React.FC<IOSInstallGuideModalProps> = ({
  open,
  isIOSSafari,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-[#111113]/60 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ios-install-guide-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md bg-white text-[#141211] rounded-t-[20px] sm:rounded-[16px] border border-[#dfd9d0] p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-6 shadow-2xl">
        <div className="w-10 h-1 rounded-full bg-[#dfd9d0] mx-auto mb-4 sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/pwa-192x192.png"
              width={48}
              height={48}
              alt="RFE Foam Pro icon"
              className="w-12 h-12 rounded-[12px] border border-[#dfd9d0] shrink-0"
            />
            <div>
              <h2
                id="ios-install-guide-title"
                className="text-lg font-bold tracking-[-0.02em] text-[#141211]"
              >
                Install on iPhone / iPad
              </h2>
              <p className="text-sm text-[#615a53]">Add RFE Pro to your Home Screen</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className="min-w-[44px] min-h-[44px] -mr-2 -mt-1 rounded-[10px] flex items-center justify-center text-[#615a53] hover:bg-[#ebe4d9] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!isIOSSafari && (
          <div className="mt-4 p-3.5 rounded-[12px] bg-[#fff8e6] border border-[#e3c26b] text-sm text-[#141211] leading-relaxed">
            For full-screen Home Screen installation on iOS, open this page in{' '}
            <strong>Safari</strong> if you do not see &ldquo;Add to Home Screen&rdquo; in your
            browser&apos;s Share menu.
          </div>
        )}

        <ol className="mt-5 space-y-3.5 text-base text-[#141211]">
          <li className="flex items-start gap-3">
            <span className="w-7 h-7 rounded-full bg-[#111113] text-[#D4AF37] text-sm font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
              1
            </span>
            <span className="leading-snug">
              Tap the <strong>Share</strong> icon{' '}
              <Share
                className="inline-block w-4 h-4 mx-0.5 text-[#a81a20] align-[-2px]"
                aria-hidden="true"
              />{' '}
              in your Safari toolbar.
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span className="w-7 h-7 rounded-full bg-[#111113] text-[#D4AF37] text-sm font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
              2
            </span>
            <span className="leading-snug">
              Scroll down and tap{' '}
              <strong>
                Add to Home Screen{' '}
                <PlusSquare
                  className="inline-block w-4 h-4 mx-0.5 text-[#141211] align-[-2px]"
                  aria-hidden="true"
                />
              </strong>
              .
            </span>
          </li>
          <li className="flex items-start gap-3">
            <span className="w-7 h-7 rounded-full bg-[#111113] text-[#D4AF37] text-sm font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
              3
            </span>
            <span className="leading-snug">
              Tap <strong>Add</strong> in the top-right corner to launch RFE Pro like a native app.
            </span>
          </li>
        </ol>

        <button
          type="button"
          onClick={onClose}
          className="mt-6 w-full min-h-[48px] rounded-[10px] bg-[#E60012] hover:bg-[#b4161e] active:scale-[0.98] text-white font-bold text-base transition-all"
        >
          Got it
        </button>
      </div>
    </div>,
    document.body
  );
};

interface PWAInstallButtonProps {
  variant?: 'secondary' | 'menu' | 'header-icon' | 'footer-link';
  label?: string;
  className?: string;
  onActionTriggered?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'secondary',
  label,
  className = '',
  onActionTriggered,
}) => {
  const { isInstallable, isInstalled, isIOS, isIOSSafari, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  const buttonText =
    label || (isIOS && !isInstallable ? 'Install on iPhone' : 'Install Foam Pro');

  const handleClick = async () => {
    onActionTriggered?.();
    if (isInstallable) {
      await install();
      return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  let buttonElement: React.ReactNode;

  if (variant === 'menu') {
    buttonElement = (
      <button type="button" onClick={handleClick} className={className}>
        {isIOS && !isInstallable ? <Smartphone size={20} /> : <Download size={20} />} {buttonText}
      </button>
    );
  } else if (variant === 'header-icon') {
    buttonElement = (
      <button
        type="button"
        onClick={handleClick}
        aria-label={buttonText}
        title={buttonText}
        className={`min-w-[44px] min-h-[44px] p-2 bg-emerald-500/20 text-emerald-300 rounded-xl hover:bg-emerald-500/35 transition-colors flex items-center justify-center ${className}`}
      >
        <Download className="w-5 h-5" />
      </button>
    );
  } else if (variant === 'footer-link') {
    buttonElement = (
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center gap-1.5 font-semibold text-[#141211] hover:text-[#a81a20] transition-colors ${className}`}
      >
        <Download className="w-4 h-4" />
        <span>{buttonText}</span>
      </button>
    );
  } else {
    buttonElement = (
      <button
        type="button"
        onClick={handleClick}
        className={`secondary min-h-[48px] ${className}`}
      >
        {isIOS && !isInstallable ? <Smartphone size={18} /> : <Download size={18} />}
        <span>{buttonText}</span>
      </button>
    );
  }

  return (
    <>
      {buttonElement}
      <IOSInstallGuideModal
        open={showIOSGuide}
        isIOSSafari={isIOSSafari}
        onClose={() => setShowIOSGuide(false)}
      />
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const { isOnline, recentlyReconnected } = useOnlineStatus();

  if (isOnline && !recentlyReconnected) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-[calc(0.75rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[110] max-w-[calc(100vw-2rem)] pointer-events-none"
    >
      <div
        className={`flex items-center gap-2.5 px-4 py-2.5 rounded-[12px] text-sm font-semibold shadow-lg border ${
          isOnline
            ? 'bg-[#111113] text-[#D4AF37] border-[#D4AF37]/40'
            : 'bg-[#111113] text-white border-[#E60012]/60'
        }`}
      >
        {isOnline ? (
          <>
            <Wifi className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Back online — syncing changes</span>
          </>
        ) : (
          <>
            <WifiOff className="w-4 h-4 text-[#E60012] shrink-0" />
            <span>Offline mode — using cached app &amp; local drafts</span>
          </>
        )}
      </div>
    </div>
  );
};

interface PWAInstallPromptProps {
  /** Offset extra bottom space when mobile bottom navigation bar is visible */
  hasBottomNav?: boolean;
}

const PWAInstallPrompt: React.FC<PWAInstallPromptProps> = ({ hasBottomNav = false }) => {
  const { isInstallable, isInstalled, isIOS, isIOSSafari, install } = usePWAInstall();
  const [visible, setVisible] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    if (isInstalled || (!isInstallable && !isIOS)) {
      setVisible(false);
      return;
    }
    if (isBannerDismissed()) {
      return;
    }

    const timer = window.setTimeout(() => {
      setVisible(true);
    }, 2500);

    return () => window.clearTimeout(timer);
  }, [isInstalled, isInstallable, isIOS]);

  const handleDismiss = () => {
    setVisible(false);
    recordBannerDismissal();
  };

  const handleInstallClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        setVisible(false);
      }
      return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  if (isInstalled || (!visible && !showIOSGuide)) {
    return null;
  }

  return (
    <>
      {visible && (
        <div
          className={`fixed left-3 right-3 sm:left-auto sm:right-4 sm:w-[24rem] z-[95] transition-all ${
            hasBottomNav
              ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-4'
              : 'bottom-[calc(1rem+env(safe-area-inset-bottom))]'
          }`}
        >
          <div className="bg-[#111113] text-white rounded-[16px] border border-white/15 p-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <img
                src="/pwa-192x192.png"
                width={44}
                height={44}
                alt="RFE Foam Pro"
                className="w-11 h-11 rounded-[10px] shrink-0"
              />
              <div className="flex-1 min-w-0">
                <h3 className="font-bold text-base leading-tight text-white">
                  Install RFE Foam Pro
                </h3>
                <p className="text-sm text-[#cfc7bc] mt-1 leading-snug">
                  {isIOS && !isInstallable
                    ? 'Add to your iPhone Home Screen for full-screen field access.'
                    : 'Launch straight from your home screen with offline caching.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleDismiss}
                aria-label="Dismiss install prompt"
                className="min-w-[44px] min-h-[44px] -mr-2 -mt-2 rounded-[10px] flex items-center justify-center text-[#cfc7bc] hover:text-white hover:bg-white/10 transition-colors shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-3.5 flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleInstallClick}
                className="flex-1 min-h-[48px] px-4 rounded-[10px] bg-[#E60012] hover:bg-[#b4161e] active:scale-[0.98] text-white font-bold text-sm flex items-center justify-center gap-2 transition-all"
              >
                {isIOS && !isInstallable ? (
                  <>
                    <Smartphone className="w-4 h-4" /> How to install
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" /> Install App
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                className="min-h-[48px] px-4 rounded-[10px] border border-white/20 text-[#dfd9d0] hover:bg-white/10 font-semibold text-sm transition-colors"
              >
                Not now
              </button>
            </div>
          </div>
        </div>
      )}

      <IOSInstallGuideModal
        open={showIOSGuide}
        isIOSSafari={isIOSSafari}
        onClose={() => {
          setShowIOSGuide(false);
          handleDismiss();
        }}
      />
    </>
  );
};

export default PWAInstallPrompt;
