import React from 'react';
import { AreaType, EstimateDraft, EstimatePricingSummary, EstimateStep } from '../../../types';
import { formatMoney, formatPitchDisplay } from '../../../utils/estimatePricing';
import { BottomSheet } from '../shared/BottomSheet';

interface CostBreakdownSheetProps {
  open: boolean;
  step: EstimateStep;
  draft: EstimateDraft;
  pricing: EstimatePricingSummary;
  onClose: () => void;
}

export const CostBreakdownSheet: React.FC<CostBreakdownSheetProps> = ({
  open,
  step,
  draft,
  pricing,
  onClose,
}) => {
  const isMeasurementMode = step === 'measurements';
  const r = pricing.results;

  const extraWallSqFt = draft.additionalAreas
    .filter((a) => a.type === AreaType.WALL)
    .reduce((sum, a) => sum + a.length * a.width, 0);
  const extraRoofSqFt = draft.additionalAreas
    .filter((a) => a.type === AreaType.ROOF)
    .reduce((sum, a) => sum + a.length * a.width, 0);

  return (
    <BottomSheet
      open={open}
      title={isMeasurementMode ? 'Measurement breakdown' : 'Estimate breakdown'}
      subtitle={
        isMeasurementMode
          ? 'Base areas, additions and surface adjustments'
          : 'Internal estimate summary (admin only)'
      }
      onClose={onClose}
      footer={
        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[52px] px-5 rounded-[10px] bg-[#111113] hover:bg-[#232327] text-white font-bold text-base active:scale-[0.98] transition-all"
        >
          Done
        </button>
      }
    >
      {isMeasurementMode ? (
        <div className="space-y-4 text-base">
          <div className="space-y-2">
            <div className="text-sm font-bold text-[#615a53]">Walls</div>
            <div className="flex justify-between">
              <span className="text-[#4a443e]">Base wall area</span>
              <span className="font-semibold tabular-nums">{Math.round(r.baseWallArea).toLocaleString()} ft²</span>
            </div>
            {r.gableArea > 0 && (
              <div className="flex justify-between">
                <span className="text-[#4a443e]">Gables ({formatPitchDisplay(draft.inputs.pitchFormat === 'flat' ? '0/12' : draft.inputs.roofPitch)})</span>
                <span className="font-semibold tabular-nums">+{Math.round(r.gableArea).toLocaleString()} ft²</span>
              </div>
            )}
            {extraWallSqFt > 0 && (
              <div className="flex justify-between">
                <span className="text-[#4a443e]">Additional wall areas</span>
                <span className="font-semibold tabular-nums">+{Math.round(extraWallSqFt).toLocaleString()} ft²</span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-[#dfd9d0] font-bold">
              <span>Total wall coverage</span>
              <span className="tabular-nums">{Math.round(r.totalWallArea).toLocaleString()} ft²</span>
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-[#dfd9d0]">
            <div className="text-sm font-bold text-[#615a53]">Roof / ceiling</div>
            <div className="flex justify-between">
              <span className="text-[#4a443e]">Base roof area</span>
              <span className="font-semibold tabular-nums">{Math.round(r.baseRoofArea).toLocaleString()} ft²</span>
            </div>
            {r.slopeFactor > 1.001 && (
              <div className="flex justify-between">
                <span className="text-[#4a443e]">Slope factor</span>
                <span className="font-semibold tabular-nums">×{r.slopeFactor.toFixed(3)}</span>
              </div>
            )}
            {extraRoofSqFt > 0 && (
              <div className="flex justify-between">
                <span className="text-[#4a443e]">Additional roof areas</span>
                <span className="font-semibold tabular-nums">+{Math.round(extraRoofSqFt).toLocaleString()} ft²</span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-[#dfd9d0] font-bold">
              <span>Total roof coverage</span>
              <span className="tabular-nums">{Math.round(r.totalRoofArea).toLocaleString()} ft²</span>
            </div>
          </div>

          {draft.isMetalSurface && (
            <div className="p-3 rounded-[12px] bg-[#f4f0e9] text-sm text-[#4a443e]">
              Metal surface adjustment (+15% corrugation factor) is applied to wall and roof coverage.
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5 text-base">
          {/* Customer price */}
          <div className="flex items-baseline justify-between pb-3 border-b border-[#dfd9d0]">
            <div>
              <span className="font-bold text-[#141211]">Customer price</span>
              {pricing.hasManualOverrides && (
                <span className="block text-xs text-[#615a53]">
                  Calculated: {formatMoney(pricing.calculatedCustomerTotal)}
                </span>
              )}
            </div>
            <span className="text-2xl font-bold tabular-nums text-[#141211]">
              {formatMoney(pricing.finalCustomerTotal)}
            </span>
          </div>

          {/* Foam requirements */}
          <div className="space-y-2">
            <div className="text-sm font-bold text-[#615a53]">Foam requirements</div>
            {r.closedCellSets > 0 && (
              <div className="flex justify-between">
                <span className="text-[#4a443e]">Closed cell</span>
                <span className="font-semibold tabular-nums">
                  {r.closedCellSets.toFixed(2)} sets ({Math.round(r.totalClosedCellBdFt).toLocaleString()} bdft)
                </span>
              </div>
            )}
            {r.openCellSets > 0 && (
              <div className="flex justify-between">
                <span className="text-[#4a443e]">Open cell</span>
                <span className="font-semibold tabular-nums">
                  {r.openCellSets.toFixed(2)} sets ({Math.round(r.totalOpenCellBdFt).toLocaleString()} bdft)
                </span>
              </div>
            )}
            {r.closedCellSets === 0 && r.openCellSets === 0 && (
              <div className="text-sm text-[#615a53]">No foam calculated yet.</div>
            )}
          </div>

          {/* Estimated internal costs */}
          <div className="space-y-2 pt-3 border-t border-[#dfd9d0]">
            <div className="text-sm font-bold text-[#615a53]">Estimated costs</div>
            <div className="flex justify-between">
              <span className="text-[#4a443e]">Foam</span>
              <span className="font-semibold tabular-nums">{formatMoney(pricing.foamCost)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#4a443e]">Materials</span>
              <span className="font-semibold tabular-nums">{formatMoney(pricing.materialsCost)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#4a443e]">Labor</span>
              <span className="font-semibold tabular-nums">{formatMoney(pricing.laborCost)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#4a443e]">Fees</span>
              <span className="font-semibold tabular-nums">{formatMoney(pricing.feesCost)}</span>
            </div>
          </div>

          {/* Profit & margin */}
          <div className="space-y-2 pt-3 border-t border-[#dfd9d0]">
            <div className="flex justify-between font-bold">
              <span>Estimated profit</span>
              <span
                className={`tabular-nums ${
                  pricing.estimatedProfit >= 0 ? 'text-[#166534]' : 'text-[#a81a20]'
                }`}
              >
                {formatMoney(pricing.estimatedProfit)}
              </span>
            </div>
            <div className="flex justify-between font-bold">
              <span>Estimated margin</span>
              <span className="tabular-nums">{pricing.estimatedMargin.toFixed(1)}%</span>
            </div>
          </div>
        </div>
      )}
    </BottomSheet>
  );
};
