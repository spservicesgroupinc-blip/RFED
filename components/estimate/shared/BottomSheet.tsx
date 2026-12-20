import React, { useEffect, useRef, useState } from 'react';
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

    // Move focus into the sheet header without forcing the mobile keyboard open on an input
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

  const requestClose = () => {
    if (hasUnsavedChanges && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onClose();
  };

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
  });

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Backdrop scrim */}
      <div
        className="fixed inset-0 bg-[#111113]/45 backdrop-blur-[2px] transition-opacity duration-200"
        onClick={requestClose}
        aria-hidden="true"
      />

      {/* Sheet container */}
      <div
        ref={sheetRef}
        tabIndex={-1}
        className={`relative z-10 w-full ${maxWidthClass} max-h-[90dvh] flex flex-col bg-white text-[#141211] rounded-t-[20px] md:rounded-[16px] border border-[#dfd9d0] shadow-xl outline-none transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]`}
      >
        {/* Drag handle affordance (mobile only) */}
        <div className="md:hidden pt-2.5 pb-1 flex justify-center shrink-0" aria-hidden="true">
          <div className="w-10 h-1 rounded-full bg-[#cfc7bc]" />
        </div>

        {/* Sticky header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-[#dfd9d0] shrink-0">
          <div className="min-w-0">
            <h2 className="text-lg font-bold tracking-[-0.02em] text-[#141211] truncate">{title}</h2>
            {subtitle && (
              <p className="text-sm text-[#615a53] truncate mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label={`Close ${title}`}
            className="min-w-[48px] min-h-[48px] -mr-2 flex items-center justify-center rounded-[10px] text-[#615a53] hover:bg-[#f4f0e9] hover:text-[#141211] active:scale-[0.97] transition-all shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Inline discard confirmation banner when closing with substantial unapplied edits */}
        {confirmDiscard && (
          <div className="px-4 sm:px-5 py-3 bg-[#fdf3f3] border-b border-[#f0c7c9] flex items-center justify-between gap-3 shrink-0">
            <span className="text-sm font-medium text-[#8b141a]">
              Discard unapplied changes?
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="min-h-[44px] px-3 rounded-[10px] text-sm font-semibold text-[#141211] bg-white border border-[#dfd9d0] hover:bg-[#f4f0e9]"
              >
                Keep editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDiscard(false);
                  onClose();
                }}
                className="min-h-[44px] px-3 rounded-[10px] text-sm font-bold text-white bg-[#E60012] hover:bg-[#b4161e]"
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
          <div className="px-4 sm:px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-[#dfd9d0] bg-white rounded-b-[16px] shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
