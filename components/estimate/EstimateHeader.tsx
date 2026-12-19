import React from 'react';
import { MoreHorizontal } from 'lucide-react';
import { DraftSaveNotice } from '../../hooks/useEstimateDraft';
import { BrandLogo } from '../Brand';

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
    <header className="sticky top-0 z-30 bg-[#FAF9F6]/95 backdrop-blur-md text-[#1F1E1B] pt-[env(safe-area-inset-top)] border-b border-[#E5E0D6]">
      <div className="w-full px-4 sm:px-6 min-h-[56px] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onLogoClick}
            aria-label="Return to dashboard"
            className="min-h-[44px] -ml-1 px-1 flex items-center shrink-0 hover:opacity-85 active:scale-[0.98] transition-all duration-150"
          >
            <span className="block w-[104px] sm:w-[116px]">
              <BrandLogo />
            </span>
          </button>

          <span aria-hidden="true" className="h-5 w-px bg-[#E5E0D6] shrink-0" />

          <div className="min-w-0">
            <span className="block text-sm font-semibold leading-tight text-[#1F1E1B] truncate max-w-[160px] sm:max-w-[280px]">
              {customerName?.trim()
                ? customerName.trim()
                : isEditingExisting
                ? 'Edit estimate'
                : 'New estimate'}
            </span>
            <span
              className={`block text-xs leading-tight truncate mt-0.5 ${
                isWarning ? 'text-[#855800] font-medium' : 'text-[#8E887D]'
              }`}
              role="status"
            >
              {saveNoticeLabel || (isEditingExisting ? 'Editing saved job' : 'Draft')}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Estimate options"
          className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-[9px] text-[#5C5850] hover:bg-[#F2EFE9] hover:text-[#1F1E1B] active:scale-[0.97] transition-all duration-150 shrink-0"
        >
          <MoreHorizontal className="w-5 h-5" />
        </button>
      </div>
    </header>
  );
};
