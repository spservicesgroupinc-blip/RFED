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
        className="w-full min-h-[48px] px-1 py-1.5 flex items-center justify-between gap-3 text-left text-white hover:bg-white/5 rounded-[10px] transition-colors"
      >
        <div className="flex items-center gap-4 min-w-0 text-sm tabular-nums">
          {hasCoverage ? (
            <>
              {wallArea > 0 && (
                <span>
                  <span className="text-[#cfc7bc]">Walls </span>
                  <strong className="font-bold text-white">{wallArea.toLocaleString()} ft²</strong>
                </span>
              )}
              {roofArea > 0 && (
                <span>
                  <span className="text-[#cfc7bc]">Roof </span>
                  <strong className="font-bold text-white">{roofArea.toLocaleString()} ft²</strong>
                </span>
              )}
            </>
          ) : (
            <span className="text-[#cfc7bc]">Enter measurements to see coverage</span>
          )}
        </div>
        <span className="text-xs font-semibold text-[#D4AF37] shrink-0">Breakdown</span>
      </button>
    );
  }

  // Pricing and Review steps show authoritative estimate total in Metallic Gold
  const hasCoverage = pricing.hasCoverage;

  return (
    <button
      type="button"
      onClick={onOpenBreakdown}
      className="w-full min-h-[48px] px-1 py-1 flex items-center justify-between gap-3 text-left text-white hover:bg-white/5 rounded-[10px] transition-colors"
    >
      <div className="min-w-0">
        <span className="block text-xs font-semibold text-[#cfc7bc]">
          {step === 'review' ? 'Total' : 'Estimate'}
          {pricing.hasManualOverrides ? ' · Adjusted' : ''}
        </span>
        <span className="block text-xs text-[#a9a299]">Tap for cost breakdown</span>
      </div>
      <span className="text-2xl font-bold tracking-[-0.02em] tabular-nums text-[#D4AF37] shrink-0">
        {hasCoverage ? formatMoney(pricing.finalCustomerTotal) : '—'}
      </span>
    </button>
  );
};
