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
    <div className="space-y-5">
      <h1 className="text-[26px] leading-[1.15] font-bold tracking-[-0.03em] text-[#141211]">
        Insulation & pricing
      </h1>

      {/* Conditional foam configuration based on actual calculated coverage */}
      <div className="bg-white rounded-[16px] border border-[#dfd9d0] divide-y divide-[#dfd9d0]">
        {hasWalls && (
          <div className="p-4 sm:p-5 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-base font-bold text-[#141211]">Walls</span>
              <span className="text-base font-bold text-[#615a53] tabular-nums">
                {wallArea.toLocaleString()} ft²
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="wall-foam-type" className="block text-sm font-semibold text-[#141211]">
                  Foam type
                </label>
                <select
                  id="wall-foam-type"
                  value={draft.wallSettings.type}
                  onChange={(e) => onWallTypeChange(e.target.value as FoamType)}
                  className="w-full min-h-[52px] px-3.5 rounded-[10px] border border-[#92897f] bg-white text-base font-semibold text-[#141211]"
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
          <div className="p-4 sm:p-5 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-base font-bold text-[#141211]">Roof / ceiling</span>
              <span className="text-base font-bold text-[#615a53] tabular-nums">
                {roofArea.toLocaleString()} ft²
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="roof-foam-type" className="block text-sm font-semibold text-[#141211]">
                  Foam type
                </label>
                <select
                  id="roof-foam-type"
                  value={draft.roofSettings.type}
                  onChange={(e) => onRoofTypeChange(e.target.value as FoamType)}
                  className="w-full min-h-[52px] px-3.5 rounded-[10px] border border-[#92897f] bg-white text-base font-semibold text-[#141211]"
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
          <div className="p-5 text-sm text-[#615a53]">
            No surface coverage calculated yet. Go back to Measurements to enter dimensions.
          </div>
        )}
      </div>

      {/* Pricing mode toggle */}
      <div className="space-y-3">
        <div
          role="group"
          aria-label="Pricing mode"
          className="grid grid-cols-2 gap-1.5 p-1 bg-[#ebe4d9] rounded-[12px] border border-[#dfd9d0]"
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
                className={`min-h-[48px] rounded-[9px] text-base font-bold transition-all ${
                  active
                    ? 'bg-[#111113] text-white shadow-sm'
                    : 'text-[#615a53] hover:text-[#141211]'
                }`}
              >
                {mode.label}
              </button>
            );
          })}
        </div>

        {/* Conditional sq-ft rate inputs */}
        {draft.pricingMode === 'sqft_pricing' && (hasWalls || hasRoof) && (
          <div className="bg-white rounded-[16px] border border-[#dfd9d0] p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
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

      {/* Optional editors via bottom sheets (single flat panel with hairline dividers) */}
      <div className="bg-white rounded-[16px] border border-[#dfd9d0] divide-y divide-[#dfd9d0] overflow-hidden">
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
