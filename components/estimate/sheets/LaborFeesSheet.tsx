import React, { useEffect, useMemo, useState } from 'react';
import { EstimateDraft, EstimateExpenses } from '../../../types';
import { formatMoney, parseDraftNumber, roundCents } from '../../../utils/estimatePricing';
import { BottomSheet } from '../shared/BottomSheet';
import { CurrencyInput } from '../shared/CurrencyInput';
import { MeasurementInput } from '../shared/MeasurementInput';

interface LaborFeesSheetProps {
  open: boolean;
  draft: EstimateDraft;
  companyLaborRate: number;
  onClose: () => void;
  onApply: (
    expenses: EstimateExpenses,
    inputs: {
      manHours: string;
      laborRate: string;
      tripCharge: string;
      fuelSurcharge: string;
      otherAmount: string;
    }
  ) => void;
}

export const LaborFeesSheet: React.FC<LaborFeesSheetProps> = ({
  open,
  draft,
  companyLaborRate,
  onClose,
  onApply,
}) => {
  const [manHours, setManHours] = useState('');
  const [laborRate, setLaborRate] = useState('');
  const [tripCharge, setTripCharge] = useState('');
  const [fuelSurcharge, setFuelSurcharge] = useState('');
  const [otherDesc, setOtherDesc] = useState('Misc');
  const [otherAmount, setOtherAmount] = useState('');
  const [showAdditionalFees, setShowAdditionalFees] = useState(false);

  useEffect(() => {
    if (!open) return;
    setManHours(draft.inputs.manHours);
    setLaborRate(draft.inputs.laborRate || String(companyLaborRate));
    setTripCharge(draft.inputs.tripCharge);
    setFuelSurcharge(draft.inputs.fuelSurcharge);
    setOtherDesc(draft.expenses.other?.description || 'Misc');
    setOtherAmount(draft.inputs.otherAmount);
    setShowAdditionalFees(
      Boolean(
        parseDraftNumber(draft.inputs.fuelSurcharge) > 0 ||
          parseDraftNumber(draft.inputs.otherAmount) > 0
      )
    );
  }, [companyLaborRate, draft, open]);

  const effectiveRate = laborRate.trim() === '' ? companyLaborRate : parseDraftNumber(laborRate);
  const laborTotal = useMemo(
    () => roundCents(parseDraftNumber(manHours) * effectiveRate),
    [effectiveRate, manHours]
  );
  const feesTotal = useMemo(
    () =>
      roundCents(
        parseDraftNumber(tripCharge) +
          parseDraftNumber(fuelSurcharge) +
          parseDraftNumber(otherAmount)
      ),
    [fuelSurcharge, otherAmount, tripCharge]
  );

  const hasUnsavedChanges = useMemo(() => {
    if (!open) return false;
    return (
      manHours !== draft.inputs.manHours ||
      laborRate !== (draft.inputs.laborRate || String(companyLaborRate)) ||
      tripCharge !== draft.inputs.tripCharge ||
      fuelSurcharge !== draft.inputs.fuelSurcharge ||
      otherAmount !== draft.inputs.otherAmount ||
      otherDesc !== (draft.expenses.other?.description || 'Misc')
    );
  }, [companyLaborRate, draft, fuelSurcharge, laborRate, manHours, open, otherAmount, otherDesc, tripCharge]);

  const handleApply = () => {
    onApply(
      {
        manHours: parseDraftNumber(manHours),
        laborRate: effectiveRate,
        tripCharge: parseDraftNumber(tripCharge),
        fuelSurcharge: parseDraftNumber(fuelSurcharge),
        other: {
          description: otherDesc.trim() || 'Misc',
          amount: parseDraftNumber(otherAmount),
        },
      },
      {
        manHours,
        laborRate,
        tripCharge,
        fuelSurcharge,
        otherAmount,
      }
    );
  };

  return (
    <BottomSheet
      open={open}
      title="Labor & fees"
      onClose={onClose}
      hasUnsavedChanges={hasUnsavedChanges}
      footer={
        <div className="space-y-3">
          <div className="space-y-1 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-[#615a53] font-medium">
                Labor{draft.pricingMode === 'sqft_pricing' ? ' (tracked internally)' : ''}
              </span>
              <span className="font-bold text-[#141211] tabular-nums">{formatMoney(laborTotal)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#615a53] font-medium">Fees</span>
              <span className="font-bold text-[#141211] tabular-nums">{formatMoney(feesTotal)}</span>
            </div>
          </div>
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
              onClick={handleApply}
              className="flex-1 min-h-[52px] px-5 rounded-[10px] bg-[#E60012] hover:bg-[#b4161e] text-white font-bold text-base active:scale-[0.98] transition-all"
            >
              Apply
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {draft.pricingMode === 'sqft_pricing' && (
          <p className="p-3.5 rounded-[12px] bg-[#f4f0e9] border border-[#dfd9d0] text-sm text-[#4a443e]">
            Labor is included in your square-foot price. Entering labor hours still tracks internal job cost and profit margin.
          </p>
        )}

        <MeasurementInput
          id="sheet-labor-hours"
          label="Estimated labor hours"
          unit="hrs"
          value={manHours}
          onChange={setManHours}
          placeholder="0"
        />

        <CurrencyInput
          id="sheet-labor-rate"
          label="Labor rate"
          suffix="/hr"
          value={laborRate}
          onChange={setLaborRate}
          helperText={`Company default: $${companyLaborRate}/hr. Changes apply to this job only.`}
        />

        <CurrencyInput
          id="sheet-trip-charge"
          label="Trip charge"
          value={tripCharge}
          onChange={setTripCharge}
          optional
        />

        {!showAdditionalFees ? (
          <button
            type="button"
            onClick={() => setShowAdditionalFees(true)}
            className="min-h-[48px] text-base font-semibold text-[#a81a20] hover:underline"
          >
            + Additional fees
          </button>
        ) : (
          <div className="pt-3 border-t border-[#dfd9d0] space-y-4">
            <CurrencyInput
              id="sheet-fuel-surcharge"
              label="Fuel surcharge"
              value={fuelSurcharge}
              onChange={setFuelSurcharge}
              optional
            />

            <div className="space-y-1.5">
              <label htmlFor="sheet-other-desc" className="block text-sm font-semibold text-[#141211]">
                Other fee description
              </label>
              <input
                id="sheet-other-desc"
                type="text"
                value={otherDesc}
                onChange={(e) => setOtherDesc(e.target.value)}
                placeholder="e.g. Lift rental, Disposal"
                className="w-full min-h-[52px] px-3.5 rounded-[10px] border border-[#92897f] text-base text-[#141211] bg-white"
              />
            </div>

            <CurrencyInput
              id="sheet-other-amount"
              label="Other fee amount"
              value={otherAmount}
              onChange={setOtherAmount}
              optional
              enterKeyHint="done"
            />
          </div>
        )}
      </div>
    </BottomSheet>
  );
};
