import React, { useEffect } from 'react';
import {
  CheckCircle2,
  Compass,
  Download,
  PlusSquare,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface PWAInstallModalProps {
  open: boolean;
  isIOSNonSafari: boolean;
  onClose: () => void;
}

export const PWAInstallModal: React.FC<PWAInstallModalProps> = ({
  open,
  isIOSNonSafari,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-[#111113]/65 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ios-install-heading"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="pwa-sheet w-full sm:max-w-md bg-white text-[#141211] rounded-t-3xl sm:rounded-2xl border border-[#dfd9d0] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-4 border-b border-[#dfd9d0]">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/apple-touch-icon.png"
              alt="RFE Foam Pro app icon"
              width={48}
              height={48}
              className="w-12 h-12 rounded-xl border border-[#dfd9d0] shrink-0"
            />
            <div className="min-w-0">
              <h2
                id="ios-install-heading"
                className="text-lg font-bold tracking-tight text-[#141211] truncate"
              >
                Add RFE Pro to iPhone
              </h2>
              <p className="text-sm text-[#615a53]">
                Full-screen access from your Home Screen
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#615a53] hover:bg-[#f4f0e9] hover:text-[#141211] transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-5 space-y-4">
          {isIOSNonSafari && (
            <div className="flex items-start gap-3 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-sm leading-relaxed">
              <Compass className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <p>
                <strong>Open in Safari</strong> if you do not see{' '}
                <strong>Add to Home Screen</strong> in your browser&apos;s share menu.
              </p>
            </div>
          )}

          <ol className="space-y-3.5 text-[15px] leading-snug text-[#141211]">
            <li className="flex items-start gap-3.5">
              <span className="w-9 h-9 rounded-xl bg-[#f4f0e9] border border-[#dfd9d0] flex items-center justify-center text-[#141211] shrink-0">
                <Share className="w-5 h-5" />
              </span>
              <div className="pt-0.5">
                <p className="font-semibold">1. Tap the Share button</p>
                <p className="text-sm text-[#615a53] mt-0.5">
                  Find the square-with-arrow icon at the bottom of Safari.
                </p>
              </div>
            </li>

            <li className="flex items-start gap-3.5">
              <span className="w-9 h-9 rounded-xl bg-[#f4f0e9] border border-[#dfd9d0] flex items-center justify-center text-[#141211] shrink-0">
                <PlusSquare className="w-5 h-5" />
              </span>
              <div className="pt-0.5">
                <p className="font-semibold">2. Tap Add to Home Screen</p>
                <p className="text-sm text-[#615a53] mt-0.5">
                  Scroll down the share sheet until you see{' '}
                  <span className="font-semibold text-[#141211]">Add to Home Screen</span>.
                </p>
              </div>
            </li>

            <li className="flex items-start gap-3.5">
              <span className="w-9 h-9 rounded-xl bg-[#f4f0e9] border border-[#dfd9d0] flex items-center justify-center text-emerald-700 shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </span>
              <div className="pt-0.5">
                <p className="font-semibold">3. Tap Add in the top right</p>
                <p className="text-sm text-[#615a53] mt-0.5">
                  Launch <span className="font-semibold text-[#141211]">RFE Pro</span> from your
                  Home Screen anytime—even on low-signal job sites.
                </p>
              </div>
            </li>
          </ol>

          <div className="pt-2 pb-[env(safe-area-inset-bottom)]">
            <button
              type="button"
              onClick={onClose}
              className="primary w-full min-h-[48px] text-base font-bold"
            >
              Got it
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface PWAInstallBannerProps {
  visible: boolean;
  isIOS: boolean;
  onInstall: () => void;
  onDismiss: () => void;
}

export const PWAInstallBanner: React.FC<PWAInstallBannerProps> = ({
  visible,
  isIOS,
  onInstall,
  onDismiss,
}) => {
  if (!visible) return null;

  return (
    <div
      role="region"
      aria-label="Install RFE Foam Pro"
      className="mb-4 rounded-2xl bg-[#111113] text-white border border-white/10 px-4 py-3 flex items-center justify-between gap-3"
    >
      <div className="flex items-center gap-3 min-w-0">
        <img
          src="/apple-touch-icon.png"
          alt=""
          aria-hidden="true"
          width={40}
          height={40}
          className="w-10 h-10 rounded-xl border border-white/15 shrink-0"
        />
        <div className="min-w-0">
          <p className="text-sm font-bold leading-tight text-white truncate">
            {isIOS ? 'Add RFE Pro to your iPhone' : 'Install RFE Foam Pro'}
          </p>
          <p className="text-xs text-[#dfd9d0] mt-0.5 truncate">
            {isIOS
              ? 'Full-screen field access from your Home Screen'
              : 'Faster startup and offline job-site access'}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onInstall}
          className="min-h-[44px] px-3.5 rounded-xl bg-[#E60012] hover:bg-[#b4161e] text-white text-sm font-bold flex items-center gap-1.5 transition-colors"
        >
          {isIOS ? <Smartphone className="w-4 h-4" /> : <Download className="w-4 h-4" />}
          <span>{isIOS ? 'How to add' : 'Install'}</span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss install banner"
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#dfd9d0] hover:bg-white/10 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="sticky top-0 z-[110] bg-amber-950 text-amber-50 border-b border-amber-800 px-4 py-2 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 pt-[calc(0.5rem+env(safe-area-inset-top))]"
    >
      <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
      <span>You&apos;re offline. Saved jobs stay readable and sync when reconnected.</span>
    </div>
  );
};
