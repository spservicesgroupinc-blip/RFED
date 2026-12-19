import React from 'react';
import { Loader2 } from 'lucide-react';
import { EstimatePricingSummary, EstimateStep } from '../../types';
import { EstimateLiveSummary } from './EstimateLiveSummary';

interface EstimateActionBarProps {
  step: EstimateStep;
  pricing: EstimatePricingSummary;
  backLabel: string;
  primaryLabel?: string;
  primaryDisabled?: boolean;
  primaryLoading?: boolean;
  onBack: () => void;
  onPrimary?: () => void;
  onOpenBreakdown: () => void;
}

export const EstimateActionBar: React.FC<EstimateActionBarProps> = ({
  step,
  pricing,
  backLabel,
  primaryLabel,
  primaryDisabled = false,
  primaryLoading = false,
  onBack,
  onPrimary,
  onOpenBreakdown,
}) => {
  return (
    <footer className="estimate-action-bar sticky bottom-0 z-30 bg-[#FAF9F6]/90 backdrop-blur-md text-[#1F1E1B] border-t border-[#E5E0D6] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-2.5 space-y-2">
        <div className="lg:hidden">
          <EstimateLiveSummary
            step={step}
            pricing={pricing}
            onOpenBreakdown={onOpenBreakdown}
          />
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            disabled={primaryLoading}
            className="min-h-[48px] px-5 py-2.5 rounded-[9px] bg-[#F2EFE9] border border-[#E5E0D6] text-[#1F1E1B] text-base font-medium hover:bg-[#E9E4DB] active:scale-[0.98] disabled:opacity-50 transition-all duration-150 shrink-0"
          >
            {backLabel}
          </button>

          {primaryLabel && onPrimary && (
            <button
              type="button"
              onClick={onPrimary}
              disabled={primaryDisabled || primaryLoading}
              className="flex-1 min-h-[48px] px-5 py-2.5 rounded-[9px] bg-[#262420] hover:bg-[#3A3731] active:scale-[0.98] text-[#FAF9F6] text-base font-semibold flex items-center justify-center gap-2 disabled:opacity-50 transition-all duration-150"
            >
              {primaryLoading && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
              <span className="truncate">{primaryLabel}</span>
            </button>
          )}
        </div>
      </div>
    </footer>
  );
};
