import React, { useEffect, useState } from 'react';
import { CalculatorState, EstimateDraft, EstimatePricingSummary } from '../../../types';
import { parseDraftNumber } from '../../../utils/estimatePricing';
import { BottomSheet } from '../shared/BottomSheet';
import { MeasurementInput } from '../shared/MeasurementInput';

interface AdvancedSettingsSheetProps {
  open: boolean;
  draft: EstimateDraft;
  pricing: EstimatePricingSummary;
  companyYields: CalculatorState['yields'];
  onClose: () => void;
  onApply: (wallWaste: string, roofWaste: string) => void;
}

export const AdvancedSettingsSheet: React.FC<AdvancedSettingsSheetProps> = ({
  open,
  draft,
  pricing,
  companyYields,
  onClose,
  onApply,
}) => {
  const [wallWaste, setWallWaste] = useState('5');
  const [roofWaste, setRoofWaste] = useState('5');

  useEffect(() => {
    if (!open) return;
    setWallWaste(draft.inputs.wallWaste);
    setRoofWaste(draft.inputs.roofWaste);
  }, [draft.inputs.roofWaste, draft.inputs.wallWaste, open]);

  const hasWalls = pricing.results.totalWallArea > 0;
  const hasRoof = pricing.results.totalRoofArea > 0;
  const hasUnsaved = open && (wallWaste !== draft.inputs.wallWaste || roofWaste !== draft.inputs.roofWaste);

  return (
    <BottomSheet
      open={open}
      title="Advanced settings"
      subtitle="Waste adjustments apply to this estimate only."
      onClose={onClose}
      hasUnsavedChanges={hasUnsaved}
      footer={
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[52px] px-4 rounded-[10px] border border-[#92897f] text-[#141211] font-semibold text-base hover:bg-[#f4f0e9]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() =>
              onApply(
                String(Math.min(100, Math.max(0, parseDraftNumber(wallWaste)))),
                String(Math.min(100, Math.max(0, parseDraftNumber(roofWaste))))
              )
            }
            className="flex-1 min-h-[52px] px-5 rounded-[10px] bg-[#E60012] hover:bg-[#b4161e] text-white font-bold text-base active:scale-[0.98] transition-all"
          >
            Apply
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {(hasWalls || !hasRoof) && (
            <MeasurementInput
              id="adv-wall-waste"
              label="Wall waste"
              unit="%"
              value={wallWaste}
              onChange={setWallWaste}
            />
          )}
          {(hasRoof || !hasWalls) && (
            <MeasurementInput
              id="adv-roof-waste"
              label="Roof waste"
              unit="%"
              value={roofWaste}
              onChange={setRoofWaste}
            />
          )}
        </div>

        {/* Technical job calculations */}
        <div className="border-t border-[#dfd9d0] pt-4 space-y-2.5 text-sm">
          <div className="font-bold text-[#141211]">Calculated foam volume</div>
          {pricing.results.totalClosedCellBdFt > 0 && (
            <div className="flex justify-between gap-4">
              <span className="text-[#615a53]">Closed cell</span>
              <span className="font-semibold text-[#141211] tabular-nums text-right">
                {Math.round(pricing.results.totalClosedCellBdFt).toLocaleString()} bdft ·{' '}
                {pricing.results.closedCellSets.toFixed(2)} sets ·{' '}
                {pricing.results.closedCellStrokes.toLocaleString()} strokes
              </span>
            </div>
          )}
          {pricing.results.totalOpenCellBdFt > 0 && (
            <div className="flex justify-between gap-4">
              <span className="text-[#615a53]">Open cell</span>
              <span className="font-semibold text-[#141211] tabular-nums text-right">
                {Math.round(pricing.results.totalOpenCellBdFt).toLocaleString()} bdft ·{' '}
                {pricing.results.openCellSets.toFixed(2)} sets ·{' '}
                {pricing.results.openCellStrokes.toLocaleString()} strokes
              </span>
            </div>
          )}
          {pricing.results.totalClosedCellBdFt === 0 && pricing.results.totalOpenCellBdFt === 0 && (
            <p className="text-[#615a53]">Enter measurements and foam thickness to view board feet and strokes.</p>
          )}
        </div>

        <div className="border-t border-[#dfd9d0] pt-4 space-y-2 text-sm">
          <div className="font-bold text-[#141211]">Company yield settings</div>
          <div className="flex justify-between">
            <span className="text-[#615a53]">Open cell yield</span>
            <span className="font-semibold text-[#141211] tabular-nums">
              {companyYields.openCell.toLocaleString()} bdft/set
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#615a53]">Closed cell yield</span>
            <span className="font-semibold text-[#141211] tabular-nums">
              {companyYields.closedCell.toLocaleString()} bdft/set
            </span>
          </div>
          <p className="text-xs text-[#615a53] pt-1">
            Yield and machine calibration settings are managed in Company Settings.
          </p>
        </div>
      </div>
    </BottomSheet>
  );
};
