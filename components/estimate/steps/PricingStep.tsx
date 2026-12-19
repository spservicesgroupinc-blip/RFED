import React from 'react';
import {
  EstimateDraft,
  EstimateDraftInputs,
  EstimatePricingSummary,
  FoamType,
} from '../../../types';
import { formatMoney, parseDraftNumber } from '../../../utils/estimatePricing';
import { CurrencyInput } from '../shared/CurrencyInput';
import { MeasurementInput } from '../shared/MeasurementInput';
import { SummaryRow } from '../shared/SummaryRow';

interface PricingStepProps {
  draft: EstimateDraft;
  pricing: EstimatePricingSummary;
  errors: Record<string, string>;
  onWallTypeChange: (type: FoamType) => void;
  onRoofTypeChange: (type: FoamType) => void;
  onInputChange: <K extends keyof EstimateDraftInputs>(field: K, value: EstimateDraftInputs[K]) => void;
  onPricingModeChange: (mode: 'level_pricing' | 'sqft_pricing') => void;
  onOpenLaborFees: () => void;
  onOpenMaterials: () => void;
  onOpenEquipment: () => void;
  onOpenAdvanced: () => void;
}

export const PricingStep: React.FC<PricingStepProps> = ({
  draft,
  pricing,
  errors,
  onWallTypeChange,
  onRoofTypeChange,
  onInputChange,
  onPricingModeChange,
  onOpenLaborFees,
  onOpenMaterials,
  onOpenEquipment,
  onOpenAdvanced,
}) => {
  const wallArea = Math.round(pricing.results.totalWallArea);
  const roofArea = Math.round(pricing.results.totalRoofArea);
  const hasWalls = wallArea > 0;
  const hasRoof = roofArea > 0;

  const laborAndFeesDisplay =
    draft.pricingMode === 'sqft_pricing'
      ? pricing.feesCost > 0
        ? formatMoney(pricing.feesCost)
        : pricing.laborCost > 0
        ? 'Labor internal'
        : '$0'
      : formatMoney(pricing.laborCost + pricing.feesCost);

  const laborSubline =
    draft.pricingMode === 'sqft_pricing'
      ? pricing.laborCost > 0
        ? `Labor ${formatMoney(pricing.laborCost)} tracked internally`
        : 'Trip & extra fees'
      : parseDraftNumber(draft.inputs.manHours) > 0
      ? `${parseDraftNumber(draft.inputs.manHours)} hrs · Fees ${formatMoney(pricing.feesCost)}`
      : 'Hours, rate & trip charge';

  const materialsValue =
    draft.inventory.length > 0 ? formatMoney(pricing.materialsCost) : 'None';
  const materialsSubline =
    draft.inventory.length > 0
      ? `${draft.inventory.length} ${draft.inventory.length === 1 ? 'item' : 'items'} selected`
      : 'Warehouse & job supplies';

  const equipmentValue =
    draft.jobEquipment.length > 0
      ? `${draft.jobEquipment.length} ${draft.jobEquipment.length === 1 ? 'item' : 'items'}`
      : 'None';

  const wallWasteVal = parseDraftNumber(draft.inputs.wallWaste);
  const roofWasteVal = parseDraftNumber(draft.inputs.roofWaste);
  const wasteSummary =
    hasWalls && hasRoof && wallWasteVal !== roofWasteVal
      ? `${wallWasteVal}% / ${roofWasteVal}% waste`
      : `${hasWalls ? wallWasteVal : roofWasteVal}% waste`;

  return (
    <div className="space-y-8">
      <h1 className="text-[26px] leading-[1.15] font-bold tracking-[-0.03em] text-[#1F1E1B]">
        Insulation &amp; pricing
      </h1>

      {/* Foam sections directly on canvas separated by hairlines */}
      <div className="border-t border-b border-[#E5E0D6] divide-y divide-[#E5E0D6]">
        {hasWalls && (
          <div className="py-5 space-y-4">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-base font-semibold text-[#1F1E1B]">Walls</span>
              <span className="text-sm font-medium text-[#8E887D] tabular-nums">
                {wallArea.toLocaleString()} ft²
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="wall-foam-type" className="block text-sm font-medium text-[#5C5850]">
                  Foam type
                </label>
                <select
                  id="wall-foam-type"
                  value={draft.wallSettings.type}
                  onChange={(e) => onWallTypeChange(e.target.value as FoamType)}
                  className="w-full min-h-[48px] px-3.5 rounded-[9px] bg-[#F2EFE9] border border-transparent focus:border-[#C9C2B5] focus:bg-[#FAF9F6] text-base font-medium text-[#1F1E1B] outline-none transition-colors duration-150"
                >
                  <option value={FoamType.CLOSED_CELL}>Closed cell</option>
                  <option value={FoamType.OPEN_CELL}>Open cell</option>
                </select>
              </div>
              <MeasurementInput
                id="wall-thickness"
                label="Thickness"
                unit="in"
                value={draft.inputs.wallThickness}
                onChange={(v) => onInputChange('wallThickness', v)}
                error={errors.wallThickness}
                enterKeyHint={hasRoof ? 'next' : 'done'}
              />
            </div>
          </div>
        )}

        {hasRoof && (
          <div className="py-5 space-y-4">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-base font-semibold text-[#1F1E1B]">Roof / ceiling</span>
              <span className="text-sm font-medium text-[#8E887D] tabular-nums">
                {roofArea.toLocaleString()} ft²
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="roof-foam-type" className="block text-sm font-medium text-[#5C5850]">
                  Foam type
                </label>
                <select
                  id="roof-foam-type"
                  value={draft.roofSettings.type}
                  onChange={(e) => onRoofTypeChange(e.target.value as FoamType)}
                  className="w-full min-h-[48px] px-3.5 rounded-[9px] bg-[#F2EFE9] border border-transparent focus:border-[#C9C2B5] focus:bg-[#FAF9F6] text-base font-medium text-[#1F1E1B] outline-none transition-colors duration-150"
                >
                  <option value={FoamType.OPEN_CELL}>Open cell</option>
                  <option value={FoamType.CLOSED_CELL}>Closed cell</option>
                </select>
              </div>
              <MeasurementInput
                id="roof-thickness"
                label="Thickness"
                unit="in"
                value={draft.inputs.roofThickness}
                onChange={(v) => onInputChange('roofThickness', v)}
                error={errors.roofThickness}
                enterKeyHint="done"
              />
            </div>
          </div>
        )}

        {!hasWalls && !hasRoof && (
          <div className="py-5 text-sm text-[#8E887D]">
            No surface coverage calculated yet. Go back to Measurements to enter dimensions.
          </div>
        )}
      </div>

      {/* Pricing mode toggle & conditional sq-ft rate fields directly on canvas */}
      <div className="space-y-5">
        <div
          role="group"
          aria-label="Pricing mode"
          className="grid grid-cols-2 gap-1 p-1 bg-[#F2EFE9] rounded-[10px]"
        >
          {[
            { id: 'level_pricing' as const, label: 'Cost plus' },
            { id: 'sqft_pricing' as const, label: 'Price per ft²' },
          ].map((mode) => {
            const active = draft.pricingMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                aria-pressed={active}
                onClick={() => onPricingModeChange(mode.id)}
                className={`min-h-[44px] rounded-[8px] text-base transition-all duration-150 ${
                  active
                    ? 'bg-[#262420] text-[#FAF9F6] font-semibold'
                    : 'text-[#5C5850] font-medium hover:text-[#1F1E1B]'
                }`}
              >
                {mode.label}
              </button>
            );
          })}
        </div>

        {draft.pricingMode === 'sqft_pricing' && (hasWalls || hasRoof) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {hasWalls && (
              <CurrencyInput
                id="wall-sqft-rate"
                label="Wall price per ft²"
                suffix="/ft²"
                value={draft.inputs.wallSqFtRate}
                onChange={(v) => onInputChange('wallSqFtRate', v)}
                error={errors.wallSqFtRate}
                placeholder="0.00"
              />
            )}
            {hasRoof && (
              <CurrencyInput
                id="roof-sqft-rate"
                label="Roof price per ft²"
                suffix="/ft²"
                value={draft.inputs.roofSqFtRate}
                onChange={(v) => onInputChange('roofSqFtRate', v)}
                error={errors.roofSqFtRate}
                placeholder="0.00"
                enterKeyHint="done"
              />
            )}
          </div>
        )}
      </div>

      {/* Optional editors directly on canvas with hairline dividers */}
      <div className="architectural-list border-t border-b border-[#E5E0D6] divide-y divide-[#E5E0D6]">
        <SummaryRow
          label="Labor & fees"
          secondary={laborSubline}
          value={laborAndFeesDisplay}
          mutedValue={pricing.laborCost + pricing.feesCost === 0}
          onClick={onOpenLaborFees}
        />
        <SummaryRow
          label="Materials"
          secondary={materialsSubline}
          value={materialsValue}
          mutedValue={draft.inventory.length === 0}
          onClick={onOpenMaterials}
        />
        <SummaryRow
          label="Equipment"
          secondary={
            draft.jobEquipment.length > 0
              ? draft.jobEquipment.map((e) => e.name).slice(0, 2).join(', ')
              : 'Optional crew gear'
          }
          value={equipmentValue}
          mutedValue={draft.jobEquipment.length === 0}
          onClick={onOpenEquipment}
        />
        <SummaryRow
          label="Advanced settings"
          secondary="Waste %, board feet, sets & strokes"
          value={wasteSummary}
          mutedValue
          onClick={onOpenAdvanced}
        />
      </div>
    </div>
  );
};
