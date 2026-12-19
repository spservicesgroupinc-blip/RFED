import React from 'react';
import { EstimatePricingSummary, EstimateStep } from '../../types';
import { formatMoney } from '../../utils/estimatePricing';

interface EstimateLiveSummaryProps {
  step: EstimateStep;
  pricing: EstimatePricingSummary;
  onOpenBreakdown: () => void;
}

export const EstimateLiveSummary: React.FC<EstimateLiveSummaryProps> = ({
  step,
  pricing,
  onOpenBreakdown,
}) => {
  if (step === 'customer') return null;

  if (step === 'measurements') {
    const wallArea = Math.round(pricing.results.totalWallArea);
    const roofArea = Math.round(pricing.results.totalRoofArea);
    const hasCoverage = wallArea > 0 || roofArea > 0;

    return (
      <button
        type="button"
        onClick={onOpenBreakdown}
        className="w-full min-h-[44px] px-1 py-1 flex items-center justify-between gap-3 text-left text-[#1F1E1B] hover:bg-[#F2EFE9]/70 rounded-[8px] transition-colors duration-150"
      >
        <div className="flex items-center gap-4 min-w-0 text-sm tabular-nums">
          {hasCoverage ? (
            <>
              {wallArea > 0 && (
                <span>
                  <span className="text-[#8E887D]">Walls </span>
                  <strong className="font-semibold text-[#1F1E1B]">
                    {wallArea.toLocaleString()} ft²
                  </strong>
                </span>
              )}
              {roofArea > 0 && (
                <span>
                  <span className="text-[#8E887D]">Roof </span>
                  <strong className="font-semibold text-[#1F1E1B]">
                    {roofArea.toLocaleString()} ft²
                  </strong>
                </span>
              )}
            </>
          ) : (
            <span className="text-[#8E887D]">Enter measurements to see coverage</span>
          )}
        </div>
        <span className="text-xs font-semibold text-[#5C5850] shrink-0">Breakdown</span>
      </button>
    );
  }

  const hasCoverage = pricing.hasCoverage;

  return (
    <button
      type="button"
      onClick={onOpenBreakdown}
      className="w-full min-h-[44px] px-1 py-1 flex items-center justify-between gap-3 text-left text-[#1F1E1B] hover:bg-[#F2EFE9]/70 rounded-[8px] transition-colors duration-150"
    >
      <div className="min-w-0">
        <span className="block text-xs font-medium text-[#5C5850]">
          {step === 'review' ? 'Quote total' : 'Live estimate'}
          {pricing.hasManualOverrides ? ' · Adjusted' : ''}
        </span>
        <span className="block text-xs text-[#8E887D]">Tap for breakdown</span>
      </div>
      <span className="text-xl font-bold tracking-[-0.02em] tabular-nums text-[#1F1E1B] shrink-0">
        {hasCoverage ? formatMoney(pricing.finalCustomerTotal) : '—'}
      </span>
    </button>
  );
};
