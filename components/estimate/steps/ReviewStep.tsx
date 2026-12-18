import React from 'react';
import { AlertTriangle, FileDown, HardHat, Plus, RotateCcw, Save } from 'lucide-react';
import {
  EstimateDraft,
  EstimateLineSource,
  EstimatePricingLine,
  EstimatePricingSummary,
} from '../../../types';
import {
  formatMoney,
  formatMoneyExact,
  formatScopeSummary,
  parseDraftNumber,
  resolvePitchString,
} from '../../../utils/estimatePricing';

interface ReviewStepProps {
  draft: EstimateDraft;
  pricing: EstimatePricingSummary;
  isSaving: boolean;
  pdfRetryAvailable: boolean;
  saveError?: string | null;
  onEditSection: (step: 'customer' | 'measurements' | 'pricing') => void;
  onEditLine: (line: EstimatePricingLine) => void;
  onAddCustomLine: () => void;
  onRestoreRemovedLine: (sourceKey: Exclude<EstimateLineSource, 'custom'>) => void;
  onShowPricingChange: (show: boolean) => void;
  onNotesChange: (notes: string) => void;
  onSaveOnly: () => void;
  onMarkSold: () => void;
  onRetryPdf: () => void;
}

export const ReviewStep: React.FC<ReviewStepProps> = ({
  draft,
  pricing,
  isSaving,
  pdfRetryAvailable,
  saveError,
  onEditSection,
  onEditLine,
  onAddCustomLine,
  onRestoreRemovedLine,
  onShowPricingChange,
  onNotesChange,
  onSaveOnly,
  onMarkSold,
  onRetryPdf,
}) => {
  const scopeText = formatScopeSummary({
    mode: draft.mode,
    length: parseDraftNumber(draft.inputs.length),
    width: parseDraftNumber(draft.inputs.width),
    wallHeight: parseDraftNumber(draft.inputs.wallHeight),
    roofPitch: resolvePitchString(draft.inputs),
    includeGables: draft.includeGables,
    isMetalSurface: draft.isMetalSurface,
    additionalAreas: draft.additionalAreas,
  });

  const customerSubline = [
    draft.customer.address,
    draft.customer.city,
    draft.customer.phone,
  ]
    .filter((p) => p && p.trim())
    .join(' · ');

  const foamParts: string[] = [];
  if (pricing.results.totalWallArea > 0) {
    foamParts.push(`Walls: ${draft.inputs.wallThickness}" ${draft.wallSettings.type}`);
  }
  if (pricing.results.totalRoofArea > 0) {
    foamParts.push(`Roof: ${draft.inputs.roofThickness}" ${draft.roofSettings.type}`);
  }
  foamParts.push(draft.pricingMode === 'sqft_pricing' ? 'Price per ft²' : 'Cost plus');

  return (
    <div className="space-y-5">
      <h1 className="text-[26px] leading-[1.15] font-bold tracking-[-0.03em] text-[#141211]">
        Review estimate
      </h1>

      {/* Save error banner */}
      {saveError && (
        <div
          role="alert"
          className="p-4 rounded-[14px] bg-[#fdf3f3] border border-[#f0c7c9] flex items-start gap-3 text-sm text-[#8b141a]"
        >
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-[#E60012]" />
          <div>
            <p className="font-bold">Could not save estimate</p>
            <p className="mt-0.5">{saveError}</p>
          </div>
        </div>
      )}

      {/* PDF retry recovery banner after confirmed cloud save */}
      {pdfRetryAvailable && (
        <div
          role="status"
          className="p-4 rounded-[14px] bg-[#fff8e6] border border-[#e3c26b] flex items-center justify-between gap-3"
        >
          <div className="text-sm text-[#5c4300]">
            <p className="font-bold">Estimate saved · PDF download failed</p>
            <p className="mt-0.5">Retry PDF without creating a duplicate estimate.</p>
          </div>
          <button
            type="button"
            onClick={onRetryPdf}
            className="min-h-[48px] px-4 rounded-[10px] bg-[#111113] text-white text-sm font-bold inline-flex items-center gap-2 shrink-0"
          >
            <FileDown className="w-4 h-4" />
            Retry PDF
          </button>
        </div>
      )}

      {/* Compact editable summary header rows */}
      <div className="bg-white rounded-[16px] border border-[#dfd9d0] divide-y divide-[#dfd9d0] overflow-hidden">
        <div className="px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-base font-bold text-[#141211] truncate">
              {draft.customer.name || 'No customer selected'}
            </div>
            {customerSubline && (
              <div className="text-sm text-[#615a53] truncate mt-0.5">{customerSubline}</div>
            )}
          </div>
          <button
            type="button"
            onClick={() => onEditSection('customer')}
            className="min-h-[48px] px-3 rounded-[10px] text-sm font-bold text-[#a81a20] hover:bg-[#f4f0e9] shrink-0"
          >
            Edit
          </button>
        </div>

        <div className="px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-base font-bold text-[#141211]">Scope</div>
            <div className="text-sm text-[#615a53] mt-0.5">{scopeText}</div>
          </div>
          <button
            type="button"
            onClick={() => onEditSection('measurements')}
            className="min-h-[48px] px-3 rounded-[10px] text-sm font-bold text-[#a81a20] hover:bg-[#f4f0e9] shrink-0"
          >
            Edit
          </button>
        </div>

        <div className="px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-base font-bold text-[#141211]">Insulation & pricing</div>
            <div className="text-sm text-[#615a53] mt-0.5">{foamParts.join(' · ')}</div>
          </div>
          <button
            type="button"
            onClick={() => onEditSection('pricing')}
            className="min-h-[48px] px-3 rounded-[10px] text-sm font-bold text-[#a81a20] hover:bg-[#f4f0e9] shrink-0"
          >
            Edit
          </button>
        </div>
      </div>

      {/* Single authoritative customer-facing line list */}
      <section aria-labelledby="review-lines-heading" className="space-y-2">
        <div className="flex items-baseline justify-between px-1">
          <h2 id="review-lines-heading" className="text-sm font-bold text-[#615a53]">
            Estimate lines
          </h2>
          <span className="text-xs text-[#615a53]">Tap any line to edit</span>
        </div>

        <div className="bg-white rounded-[16px] border border-[#dfd9d0] divide-y divide-[#dfd9d0] overflow-hidden">
          {pricing.finalLines.length === 0 ? (
            <div className="p-5 text-sm text-[#615a53]">
              No customer lines yet. Add measurements or add a custom line item below.
            </div>
          ) : (
            pricing.finalLines.map((line) => (
              <button
                key={line.id}
                type="button"
                onClick={() => onEditLine(line)}
                className="w-full min-h-[60px] px-4 py-3 flex items-start justify-between gap-3 text-left hover:bg-[#f4f0e9]/70 active:bg-[#ebe4d9] transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-base font-semibold text-[#141211]">{line.item}</span>
                    {line.isEdited && (
                      <span className="text-xs font-bold text-[#a81a20]">Edited</span>
                    )}
                  </div>
                  <div className="text-sm text-[#615a53] mt-0.5">
                    {[line.qty, line.description].filter(Boolean).join(' · ')}
                  </div>
                  {line.hasRecalculationDelta && (
                    <div className="text-xs font-semibold text-[#8a5d00] mt-1 tabular-nums">
                      Recalculated: {formatMoneyExact(line.calculatedAmount)} · Tap to review
                    </div>
                  )}
                </div>
                <span className="text-base font-bold text-[#141211] tabular-nums shrink-0 pt-0.5">
                  {formatMoney(line.amount)}
                </span>
              </button>
            ))
          )}

          <button
            type="button"
            onClick={onAddCustomLine}
            className="w-full min-h-[52px] px-4 py-3 flex items-center gap-2 text-base font-bold text-[#a81a20] hover:bg-[#f4f0e9]/70 transition-colors"
          >
            <Plus className="w-5 h-5" />
            <span>Add line item</span>
          </button>
        </div>

        {/* Restore any hidden generated lines */}
        {pricing.removedGeneratedLines.length > 0 && (
          <div className="pt-1 flex flex-wrap gap-2">
            {pricing.removedGeneratedLines.map((removed) => {
              if (removed.sourceKey === 'custom') return null;
              const key = removed.sourceKey;
              return (
                <button
                  key={removed.id}
                  type="button"
                  onClick={() => onRestoreRemovedLine(key)}
                  className="min-h-[44px] px-3 rounded-[10px] border border-[#dfd9d0] bg-white text-sm font-semibold text-[#4a443e] hover:bg-[#f4f0e9] inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restore {removed.item} ({formatMoney(removed.calculatedAmount)})
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Customer PDF options & notes */}
      <div className="bg-white rounded-[16px] border border-[#dfd9d0] p-4 space-y-3">
        <div className="flex items-center justify-between gap-4 min-h-[48px]">
          <div>
            <div className="text-base font-semibold text-[#141211]">Show pricing on PDF</div>
            <div className="text-sm text-[#615a53]">Display line amounts and total on customer quote</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={draft.showPricing}
            onClick={() => onShowPricingChange(!draft.showPricing)}
            className="min-w-[56px] min-h-[48px] flex items-center justify-end"
          >
            <span
              className={`w-12 h-7 rounded-full p-0.5 flex items-center transition-colors ${
                draft.showPricing ? 'bg-[#E60012] justify-end' : 'bg-[#cfc7bc] justify-start'
              }`}
            >
              <span className="w-6 h-6 rounded-full bg-white shadow-sm block" />
            </span>
          </button>
        </div>

        <div className="pt-2 border-t border-[#dfd9d0] space-y-1.5">
          <label htmlFor="review-job-notes" className="block text-sm font-semibold text-[#141211]">
            Estimate notes (optional)
          </label>
          <textarea
            id="review-job-notes"
            rows={2}
            value={draft.jobNotes}
            onChange={(e) => onNotesChange(e.target.value)}
            placeholder="Access notes, prep conditions, exclusions..."
            className="w-full p-3 rounded-[10px] border border-[#92897f] text-base text-[#141211] bg-white resize-none"
          />
        </div>
      </div>

      {/* Secondary final actions: Save only & Mark sold */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          disabled={isSaving}
          onClick={onSaveOnly}
          className="min-h-[52px] px-4 rounded-[10px] bg-white border border-[#92897f] text-[#141211] font-bold text-base flex items-center justify-center gap-2 hover:bg-[#ebe4d9]/60 active:scale-[0.98] disabled:opacity-50 transition-all"
        >
          <Save className="w-4 h-4 shrink-0" />
          <span>Save only</span>
        </button>

        <button
          type="button"
          disabled={isSaving}
          onClick={onMarkSold}
          className="min-h-[52px] px-4 rounded-[10px] bg-[#111113] text-white font-bold text-base flex items-center justify-center gap-2 hover:bg-[#232327] active:scale-[0.98] disabled:opacity-50 transition-all"
        >
          <HardHat className="w-4 h-4 text-[#D4AF37] shrink-0" />
          <span>Mark sold</span>
        </button>
      </div>
    </div>
  );
};
