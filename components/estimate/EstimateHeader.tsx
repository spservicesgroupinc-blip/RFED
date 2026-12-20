import React from 'react';
import { MoreHorizontal } from 'lucide-react';
import { DraftSaveNotice } from '../../hooks/useEstimateDraft';

interface EstimateHeaderProps {
  isEditingExisting: boolean;
  customerName?: string;
  saveNotice: DraftSaveNotice;
  saveNoticeLabel: string;
  onOpenMenu: () => void;
  onLogoClick: () => void;
}

export const EstimateHeader: React.FC<EstimateHeaderProps> = ({
  isEditingExisting,
  customerName,
  saveNotice,
  saveNoticeLabel,
  onOpenMenu,
  onLogoClick,
}) => {
  const isWarning =
    saveNotice === 'conflict' ||
    saveNotice === 'offline_retry' ||
    saveNotice === 'pdf_retry' ||
    saveNotice === 'storage_unavailable';

  return (
    <header className="sticky top-0 z-30 bg-[#111113] text-white pt-[env(safe-area-inset-top)] border-b border-white/10">
      <div className="max-w-6xl mx-auto px-4 sm:px-5 min-h-[56px] flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onLogoClick}
          aria-label="Return to jobs"
          className="min-h-[48px] min-w-[48px] -ml-1 px-1 flex items-center gap-2.5 text-left shrink-0 hover:opacity-90 active:scale-[0.98] transition-all"
        >
          <span className="inline-flex items-center justify-center w-8 h-8 rounded-[8px] bg-[#E60012] text-white text-xs font-extrabold tracking-tight shrink-0">
            RFE
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-bold leading-tight text-white truncate max-w-[190px] sm:max-w-[280px]">
              {customerName?.trim()
                ? customerName.trim()
                : isEditingExisting
                ? 'Edit estimate'
                : 'New estimate'}
            </span>
            <span
              className={`block text-xs leading-tight truncate mt-0.5 ${
                isWarning ? 'text-[#f6c453] font-semibold' : 'text-[#cfc7bc]'
              }`}
              role="status"
            >
              {saveNoticeLabel || (isEditingExisting ? 'Editing saved job' : 'New estimate')}
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Estimate options"
          className="min-w-[48px] min-h-[48px] -mr-2 flex items-center justify-center rounded-[10px] text-white hover:bg-white/10 active:scale-[0.97] transition-all shrink-0"
        >
          <MoreHorizontal className="w-6 h-6" />
        </button>
      </div>
    </header>
  );
};
