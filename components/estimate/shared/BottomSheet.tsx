import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

interface BottomSheetProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  hasUnsavedChanges?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  open,
  title,
  subtitle,
  onClose,
  hasUnsavedChanges = false,
  children,
  footer,
  maxWidthClass = 'md:max-w-lg',
}) => {
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setConfirmDiscard(false);
      return;
    }

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    requestAnimationFrame(() => {
      sheetRef.current?.focus();
    });

    return () => {
      document.body.style.overflow = prevOverflow;
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, [open]);

  const requestClose = useCallback(() => {
    if (hasUnsavedChanges && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onClose();
  }, [confirmDiscard, hasUnsavedChanges, onClose]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        requestClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, requestClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Calm backdrop scrim */}
      <div
        className="fixed inset-0 bg-[#1F1E1B]/35 backdrop-blur-[2px] transition-opacity duration-200"
        onClick={requestClose}
        aria-hidden="true"
      />

      {/* Sheet container */}
      <div
        ref={sheetRef}
        tabIndex={-1}
        className={`relative z-10 w-full ${maxWidthClass} max-h-[90dvh] flex flex-col bg-[#FAF9F6] text-[#1F1E1B] rounded-t-[20px] md:rounded-[12px] border border-[#E5E0D6] outline-none transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]`}
      >
        <div className="md:hidden pt-2.5 pb-1 flex justify-center shrink-0" aria-hidden="true">
          <div className="w-9 h-1 rounded-full bg-[#C9C2B5]" />
        </div>

        {/* Sticky header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-[#E5E0D6] shrink-0">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#1F1E1B] truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="text-sm text-[#8E887D] truncate mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label={`Close ${title}`}
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-[9px] text-[#5C5850] hover:bg-[#F2EFE9] hover:text-[#1F1E1B] active:scale-[0.97] transition-all duration-150 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Inline discard confirmation */}
        {confirmDiscard && (
          <div className="px-4 sm:px-5 py-3 bg-[#FBF4E4] border-b border-[#EFE0B9] flex items-center justify-between gap-3 shrink-0">
            <span className="text-sm font-medium text-[#855800]">
              Discard unapplied changes?
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="min-h-[44px] px-3 rounded-[9px] text-sm font-medium text-[#1F1E1B] bg-[#FAF9F6] border border-[#E5E0D6] hover:bg-[#F2EFE9]"
              >
                Keep editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDiscard(false);
                  onClose();
                }}
                className="min-h-[44px] px-3 rounded-[9px] text-sm font-semibold text-[#FAF9F6] bg-[#B83232] hover:bg-[#992828]"
              >
                Discard
              </button>
            </div>
          </div>
        )}

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-5 py-4">
          {children}
        </div>

        {/* Sticky footer */}
        {footer && (
          <div className="px-4 sm:px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-[#E5E0D6] bg-[#FAF9F6] md:rounded-b-[12px] shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
