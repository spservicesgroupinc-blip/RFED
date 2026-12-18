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
    <footer className="estimate-action-bar sticky bottom-0 z-30 bg-[#111113] text-white border-t border-white/10 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="max-w-6xl mx-auto px-4 sm:px-5 pt-2 space-y-2">
        <EstimateLiveSummary
          step={step}
          pricing={pricing}
          onOpenBreakdown={onOpenBreakdown}
        />

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            disabled={primaryLoading}
            className="min-h-[52px] px-4 rounded-[10px] border border-white/25 text-white text-base font-semibold hover:bg-white/10 active:scale-[0.98] disabled:opacity-50 transition-all shrink-0"
          >
            {backLabel}
          </button>

          {primaryLabel && onPrimary && (
            <button
              type="button"
              onClick={onPrimary}
              disabled={primaryDisabled || primaryLoading}
              className="flex-1 min-h-[52px] px-5 rounded-[10px] bg-[#E60012] hover:bg-[#b4161e] active:scale-[0.98] text-white text-base font-bold flex items-center justify-center gap-2 disabled:opacity-50 transition-all"
            >
              {primaryLoading && <Loader2 className="w-5 h-5 animate-spin shrink-0" />}
              <span className="truncate">{primaryLabel}</span>
            </button>
          )}
        </div>
      </div>
    </footer>
  );
};
