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
    <div className="space-y-8">
      <h1 className="text-[26px] leading-[1.15] font-bold tracking-[-0.03em] text-[#1F1E1B]">
        Review estimate
      </h1>

      {/* Save error notice */}
      {saveError && (
        <div
          role="alert"
          className="px-4 py-3.5 border-y border-[#B83232]/25 bg-[#B83232]/5 flex items-start gap-3 text-sm text-[#B83232]"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Could not save estimate</p>
            <p className="mt-0.5 opacity-90">{saveError}</p>
          </div>
        </div>
      )}

      {/* PDF retry recovery notice */}
      {pdfRetryAvailable && (
        <div
          role="status"
          className="px-4 py-3.5 border-y border-[#EFE0B9] bg-[#FBF4E4] flex items-center justify-between gap-3"
        >
          <div className="text-sm text-[#855800]">
            <p className="font-semibold">Estimate saved · PDF download failed</p>
            <p className="mt-0.5 opacity-90">Retry PDF without creating a duplicate estimate.</p>
          </div>
          <button
            type="button"
            onClick={onRetryPdf}
            className="min-h-[44px] px-4 rounded-[9px] bg-[#262420] text-[#FAF9F6] text-sm font-semibold inline-flex items-center gap-2 shrink-0"
          >
            <FileDown className="w-4 h-4" />
            Retry PDF
          </button>
        </div>
      )}

      {/* Compact editable summary rows directly on canvas */}
      <div className="border-t border-b border-[#E5E0D6] divide-y divide-[#E5E0D6]">
        <div className="py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-base font-semibold text-[#1F1E1B] truncate">
              {draft.customer.name || 'No customer selected'}
            </div>
            {customerSubline && (
              <div className="text-sm text-[#8E887D] truncate mt-0.5">{customerSubline}</div>
            )}
          </div>
          <button
            type="button"
            onClick={() => onEditSection('customer')}
            className="min-h-[44px] px-3 rounded-[9px] text-sm font-medium text-[#5C5850] hover:text-[#1F1E1B] hover:bg-[#F2EFE9] shrink-0 transition-colors duration-150"
          >
            Edit
          </button>
        </div>

        <div className="py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-base font-semibold text-[#1F1E1B]">Scope</div>
            <div className="text-sm text-[#5C5850] mt-0.5">{scopeText}</div>
          </div>
          <button
            type="button"
            onClick={() => onEditSection('measurements')}
            className="min-h-[44px] px-3 rounded-[9px] text-sm font-medium text-[#5C5850] hover:text-[#1F1E1B] hover:bg-[#F2EFE9] shrink-0 transition-colors duration-150"
          >
            Edit
          </button>
        </div>

        <div className="py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-base font-semibold text-[#1F1E1B]">Insulation &amp; pricing</div>
            <div className="text-sm text-[#5C5850] mt-0.5">{foamParts.join(' · ')}</div>
          </div>
          <button
            type="button"
            onClick={() => onEditSection('pricing')}
            className="min-h-[44px] px-3 rounded-[9px] text-sm font-medium text-[#5C5850] hover:text-[#1F1E1B] hover:bg-[#F2EFE9] shrink-0 transition-colors duration-150"
          >
            Edit
          </button>
        </div>
      </div>

      {/* Customer-facing line items directly on canvas */}
      <section aria-labelledby="review-lines-heading" className="space-y-2">
        <div className="flex items-baseline justify-between">
          <h2 id="review-lines-heading" className="text-xs font-medium text-[#8E887D]">
            Estimate lines
          </h2>
          <span className="text-xs text-[#8E887D]">Tap any line to edit</span>
        </div>

        <div className="architectural-list border-t border-b border-[#E5E0D6] divide-y divide-[#E5E0D6]">
          {pricing.finalLines.length === 0 ? (
            <div className="py-5 text-sm text-[#8E887D]">
              No customer lines yet. Add measurements or add a custom line item below.
            </div>
          ) : (
            pricing.finalLines.map((line) => (
              <button
                key={line.id}
                type="button"
                onClick={() => onEditLine(line)}
                className="w-full min-h-[60px] py-3.5 px-1 flex items-start justify-between gap-3 text-left hover:bg-[#F2EFE9] transition-colors duration-150"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-base font-medium text-[#1F1E1B]">{line.item}</span>
                    {line.isEdited && (
                      <span className="text-xs font-medium text-[#855800]">Edited</span>
                    )}
                  </div>
                  <div className="text-sm text-[#8E887D] mt-0.5">
                    {[line.qty, line.description].filter(Boolean).join(' · ')}
                  </div>
                  {line.hasRecalculationDelta && (
                    <div className="text-xs font-medium text-[#855800] mt-1 tabular-nums">
                      Recalculated: {formatMoneyExact(line.calculatedAmount)} · Tap to review
                    </div>
                  )}
                </div>
                <span className="text-base font-semibold text-[#1F1E1B] tabular-nums shrink-0 pt-0.5">
                  {formatMoney(line.amount)}
                </span>
              </button>
            ))
          )}

          <button
            type="button"
            onClick={onAddCustomLine}
            className="w-full min-h-[52px] py-3 px-1 flex items-center gap-2 text-base font-medium text-[#5C5850] hover:text-[#1F1E1B] hover:bg-[#F2EFE9] transition-colors duration-150"
          >
            <Plus className="w-4 h-4" />
            <span>Add line item</span>
          </button>
        </div>

        {/* Restore hidden generated lines */}
        {pricing.removedGeneratedLines.length > 0 && (
          <div className="pt-2 flex flex-wrap gap-2">
            {pricing.removedGeneratedLines.map((removed) => {
              if (removed.sourceKey === 'custom') return null;
              const key = removed.sourceKey;
              return (
                <button
                  key={removed.id}
                  type="button"
                  onClick={() => onRestoreRemovedLine(key)}
                  className="min-h-[44px] px-3 rounded-[9px] bg-[#F2EFE9] border border-[#E5E0D6] text-sm font-medium text-[#5C5850] hover:text-[#1F1E1B] inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restore {removed.item} ({formatMoney(removed.calculatedAmount)})
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* PDF pricing toggle & notes directly on canvas */}
      <div className="space-y-5 border-t border-[#E5E0D6] pt-4">
        <div className="flex items-center justify-between gap-4 min-h-[48px]">
          <div>
            <div id="toggle-pdf-pricing-label" className="text-base font-medium text-[#1F1E1B]">
              Show pricing on PDF
            </div>
            <div className="text-sm text-[#8E887D]">
              Display line amounts and total on customer quote
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={draft.showPricing}
            aria-labelledby="toggle-pdf-pricing-label"
            onClick={() => onShowPricingChange(!draft.showPricing)}
            className="min-w-[52px] min-h-[44px] flex items-center justify-end"
          >
            <span
              className={`w-11 h-6 rounded-full p-0.5 flex items-center transition-colors duration-150 ${
                draft.showPricing ? 'bg-[#262420] justify-end' : 'bg-[#D6D0C4] justify-start'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-[#FAF9F6] block" />
            </span>
          </button>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="review-job-notes" className="block text-sm font-medium text-[#5C5850]">
            Estimate notes (optional)
          </label>
          <textarea
            id="review-job-notes"
            rows={3}
            value={draft.jobNotes}
            onChange={(e) => onNotesChange(e.target.value)}
            placeholder="Access notes, prep conditions, exclusions..."
            className="w-full p-3.5 rounded-[9px] bg-[#F2EFE9] border border-transparent focus:border-[#C9C2B5] focus:bg-[#FAF9F6] text-base text-[#1F1E1B] placeholder:text-[#8E887D] outline-none resize-none transition-colors duration-150"
          />
        </div>
      </div>

      {/* Equal-height secondary final actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <button
          type="button"
          disabled={isSaving}
          onClick={onSaveOnly}
          className="min-h-[48px] px-4 py-2.5 rounded-[9px] bg-[#F2EFE9] border border-[#E5E0D6] text-[#1F1E1B] font-medium text-base flex items-center justify-center gap-2 hover:bg-[#E9E4DB] active:scale-[0.98] disabled:opacity-50 transition-all duration-150"
        >
          <Save className="w-4 h-4 text-[#5C5850] shrink-0" />
          <span>Save only</span>
        </button>

        <button
          type="button"
          disabled={isSaving}
          onClick={onMarkSold}
          className="min-h-[48px] px-4 py-2.5 rounded-[9px] bg-[#262420] hover:bg-[#3A3731] text-[#FAF9F6] font-semibold text-base flex items-center justify-center gap-2 active:scale-[0.98] disabled:opacity-50 transition-all duration-150"
        >
          <HardHat className="w-4 h-4 shrink-0" />
          <span>Mark sold</span>
        </button>
      </div>
    </div>
  );
};
