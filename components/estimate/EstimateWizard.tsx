import React, { useMemo, useState } from 'react';
import { AlertTriangle, FileText, RefreshCw, Trash2 } from 'lucide-react';
import {
  AdditionalArea,
  CalculatorState,
  CustomerProfile,
  EstimateDraft,
  EstimateLineSource,
  EstimatePricingLine,
  EstimateRecord,
  EstimateStep,
  UserSession,
  WarehouseItem,
} from '../../types';
import { useEstimateDraft } from '../../hooks/useEstimateDraft';
import {
  ESTIMATE_STEP_FULL_TITLES,
  useEstimateNavigation,
} from '../../hooks/useEstimateNavigation';
import {
  buildEstimateRecordFromDraft,
  formatMoney,
  formatMoneyExact,
  generateDraftId,
  roundCents,
} from '../../utils/estimatePricing';
import {
  validateCustomerStep,
  validateEstimateForSave,
  validateMeasurementsStep,
  validatePricingStep,
} from '../../utils/estimateValidation';
import { formatRelativeEditTime } from '../../services/estimateDraftStore';
import { EstimateHeader } from './EstimateHeader';
import { EstimateProgress } from './EstimateProgress';
import { EstimateActionBar } from './EstimateActionBar';
import { CustomerStep } from './steps/CustomerStep';
import { MeasurementStep } from './steps/MeasurementStep';
import { PricingStep } from './steps/PricingStep';
import { ReviewStep } from './steps/ReviewStep';
import { CustomerSheet } from './sheets/CustomerSheet';
import { AdditionalAreaSheet } from './sheets/AdditionalAreaSheet';
import { LaborFeesSheet } from './sheets/LaborFeesSheet';
import { MaterialsSheet } from './sheets/MaterialsSheet';
import { EquipmentSheet } from './sheets/EquipmentSheet';
import { AdvancedSettingsSheet } from './sheets/AdvancedSettingsSheet';
import { CostBreakdownSheet } from './sheets/CostBreakdownSheet';
import { EstimateLineSheet } from './sheets/EstimateLineSheet';
import { BottomSheet } from './shared/BottomSheet';

type ActiveSheet =
  | null
  | 'menu'
  | 'customer'
  | 'area'
  | 'labor'
  | 'materials'
  | 'equipment'
  | 'advanced'
  | 'breakdown'
  | 'line';

interface EstimateWizardProps {
  session: UserSession | null;
  companyState: CalculatorState;
  initialDraft: EstimateDraft;
  pendingResumeDraft?: EstimateDraft | null;
  onExit: () => void;
  onPersistEstimate: (
    record: EstimateRecord,
    options: {
      newCustomer?: CustomerProfile | null;
      newWarehouseItems?: WarehouseItem[];
    }
  ) => Promise<{ ok: boolean; error?: string; savedRecord?: EstimateRecord }>;
  onDownloadPdf: (record: EstimateRecord) => Promise<{ ok: boolean; error?: string }>;
  onOpenSavedDetail: (record: EstimateRecord) => void;
  onProceedToWorkOrder: (record: EstimateRecord) => void;
}

export const EstimateWizard: React.FC<EstimateWizardProps> = ({
  session,
  companyState,
  initialDraft,
  pendingResumeDraft = null,
  onExit,
  onPersistEstimate,
  onDownloadPdf,
  onOpenSavedDetail,
  onProceedToWorkOrder,
}) => {
  const [resumePromptDraft, setResumePromptDraft] = useState<EstimateDraft | null>(
    pendingResumeDraft
  );
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null);
  const [editingAreaIndex, setEditingAreaIndex] = useState<number | null>(null);
  const [recentlyRemovedArea, setRecentlyRemovedArea] = useState<{
    area: AdditionalArea;
    index: number;
  } | null>(null);
  const [editingLine, setEditingLine] = useState<EstimatePricingLine | null>(null);
  const [addingCustomLine, setAddingCustomLine] = useState(false);
  const [pendingNewWarehouseItems, setPendingNewWarehouseItems] = useState<WarehouseItem[]>([]);
  const [stepErrors, setStepErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedRecordPendingPdf, setSavedRecordPendingPdf] = useState<EstimateRecord | null>(null);
  const [confirmDiscardMenu, setConfirmDiscardMenu] = useState(false);

  const {
    draft,
    pricing,
    saveNotice,
    saveNoticeLabel,
    setSaveNotice,
    conflictingServerRecord,
    replaceDraft,
    flushLocalDraft,
    setStep,
    setCustomer,
    setMode,
    setInput,
    setIncludeGables,
    setIsMetalSurface,
    setAdditionalAreas,
    setWallSettings,
    setRoofSettings,
    setPricingMode,
    setExpensesAndInputs,
    setInventory,
    setJobEquipment,
    setShowPricing,
    setJobNotes,
    applyLineOverride,
    clearLineOverride,
    upsertCustomLine,
    removeCustomLine,
    markSavedToCloud,
    discardLocalDraft,
    reloadFromServerRecord,
    saveAsNewDraftFromConflict,
    createBlankDraft,
  } = useEstimateDraft({
    session,
    companyState,
    initialDraft,
  });

  const nav = useEstimateNavigation({
    currentStep: draft.step,
    completedSteps: draft.completedSteps,
    onChangeStep: (step, markCompleted) => {
      setStepErrors({});
      setSaveError(null);
      setStep(step, markCompleted);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    onExit: () => {
      flushLocalDraft();
      onExit();
    },
    activeSheet,
    onCloseSheet: () => {
      setActiveSheet(null);
      setConfirmDiscardMenu(false);
    },
  });

  // Step validation and forward progression
  const handlePrimaryAction = () => {
    if (draft.step === 'customer') {
      const check = validateCustomerStep(draft);
      if (!check.isValid) {
        setStepErrors(check.errors);
        return;
      }
      setStepErrors({});
      nav.goNext();
      return;
    }

    if (draft.step === 'measurements') {
      const check = validateMeasurementsStep(draft, pricing);
      if (!check.isValid) {
        setStepErrors(check.errors);
        return;
      }
      setStepErrors({});
      nav.goNext();
      return;
    }

    if (draft.step === 'pricing') {
      const check = validatePricingStep(draft, pricing);
      if (!check.isValid) {
        setStepErrors(check.errors);
        return;
      }
      setStepErrors({});
      nav.goNext();
      return;
    }

    if (draft.step === 'review') {
      void handleFinalSave('save_pdf');
    }
  };

  const handleFinalSave = async (action: 'save_only' | 'save_pdf' | 'mark_sold') => {
    if (isSaving) return;

    // Require explicit refresh if editing a sold job that changed on another device
    if (conflictingServerRecord && draft.existingStatus && draft.existingStatus !== 'Draft') {
      setSaveNotice('conflict');
      setSaveError('This sold job changed on another device. Reload the latest version before saving.');
      return;
    }

    const validation = validateEstimateForSave(draft, pricing);
    if (!validation.isValid) {
      setStepErrors(validation.errors);
      setSaveError(validation.summaryMessage || 'Please complete required estimate fields.');
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    setSaveNotice('saving_cloud');

    try {
      const customerToUse: CustomerProfile = {
        ...draft.customer,
        id: draft.customer.id || `cust-${generateDraftId()}`,
      };
      const record = buildEstimateRecordFromDraft(draft, pricing, customerToUse);

      const persistResult = await onPersistEstimate(record, {
        newCustomer: draft.isNewCustomer ? customerToUse : null,
        newWarehouseItems: pendingNewWarehouseItems,
      });

      if (!persistResult.ok || !persistResult.savedRecord) {
        flushLocalDraft();
        setSaveNotice('offline_retry');
        setSaveError(
          persistResult.error ||
            'Could not reach the server. Your work is safely stored on this device.'
        );
        return;
      }

      const confirmedRecord = persistResult.savedRecord;
      markSavedToCloud(confirmedRecord);
      setPendingNewWarehouseItems([]);

      if (action === 'save_pdf') {
        const pdfResult = await onDownloadPdf(confirmedRecord);
        if (!pdfResult.ok) {
          setSavedRecordPendingPdf(confirmedRecord);
          setSaveNotice('pdf_retry');
          return;
        }
        setSavedRecordPendingPdf(null);
        onOpenSavedDetail(confirmedRecord);
        return;
      }

      if (action === 'mark_sold') {
        onProceedToWorkOrder(confirmedRecord);
        return;
      }

      onOpenSavedDetail(confirmedRecord);
    } catch (err: any) {
      flushLocalDraft();
      setSaveNotice('offline_retry');
      setSaveError(
        err?.message || 'Something went wrong while saving. Your draft is safe on this device.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleRetryPdf = async () => {
    if (!savedRecordPendingPdf || isSaving) return;
    setIsSaving(true);
    try {
      const pdfResult = await onDownloadPdf(savedRecordPendingPdf);
      if (pdfResult.ok) {
        const rec = savedRecordPendingPdf;
        setSavedRecordPendingPdf(null);
        setSaveNotice('saved_cloud');
        onOpenSavedDetail(rec);
      } else {
        setSaveError(pdfResult.error || 'PDF generation failed again.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  // Primary CTA label adapts cleanly to step & return-to-review mode
  const primaryLabel = useMemo(() => {
    if (draft.step === 'customer') {
      return draft.customer.name.trim()
        ? nav.returnToReview
          ? 'Return to review'
          : 'Measurements'
        : undefined;
    }
    if (draft.step === 'measurements') {
      return nav.returnToReview ? 'Return to review' : 'Insulation';
    }
    if (draft.step === 'pricing') {
      return nav.returnToReview ? 'Return to review' : 'Review';
    }
    return isSaving ? 'Saving…' : 'Save & download PDF';
  }, [draft.customer.name, draft.step, isSaving, nav.returnToReview]);

  const backLabel = useMemo(() => {
    if (nav.returnToReview && draft.step !== 'review') return 'Review';
    if (draft.step === 'customer') return 'Cancel';
    return 'Back';
  }, [draft.step, nav.returnToReview]);

  // Resume unfinished draft modal screen (Section 11)
  if (resumePromptDraft) {
    return (
      <div className="min-h-[100dvh] bg-[#FAF9F6] text-[#1F1E1B] flex flex-col">
        <EstimateHeader
          isEditingExisting={false}
          saveNotice="saved_device"
          saveNoticeLabel="Unfinished draft on this device"
          onOpenMenu={() => onExit()}
          onLogoClick={onExit}
        />

        <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-10">
          <div className="w-full max-w-md space-y-6">
            <div className="space-y-1.5 border-b border-[#E5E0D6] pb-5">
              <p className="text-xs font-semibold text-[#855800]">Unfinished estimate</p>
              <h1 className="text-2xl font-bold tracking-[-0.025em] text-[#1F1E1B]">
                {resumePromptDraft.customer?.name?.trim() || 'Untitled estimate'}
              </h1>
              <p className="text-sm text-[#8E887D]">
                {ESTIMATE_STEP_FULL_TITLES[resumePromptDraft.step]} · Last edited{' '}
                {formatRelativeEditTime(resumePromptDraft.updatedAt)}
              </p>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  replaceDraft(resumePromptDraft);
                  setResumePromptDraft(null);
                }}
                className="w-full min-h-[48px] px-5 rounded-[9px] bg-[#262420] hover:bg-[#3A3731] text-[#FAF9F6] font-semibold text-base active:scale-[0.98] transition-all duration-150"
              >
                Resume estimate
              </button>

              <button
                type="button"
                onClick={() => {
                  discardLocalDraft();
                  replaceDraft(createBlankDraft());
                  setResumePromptDraft(null);
                }}
                className="w-full min-h-[48px] px-4 rounded-[9px] bg-[#F2EFE9] border border-[#E5E0D6] text-[#1F1E1B] font-medium text-base hover:bg-[#E9E4DB] transition-colors duration-150"
              >
                Discard &amp; start fresh
              </button>

              <button
                type="button"
                onClick={onExit}
                className="w-full min-h-[48px] px-4 rounded-[9px] text-[#5C5850] font-medium text-base hover:bg-[#F2EFE9] transition-colors duration-150"
              >
                Back to operations
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#FAF9F6] text-[#1F1E1B] flex flex-col">
      <EstimateHeader
        isEditingExisting={Boolean(draft.editingEstimateId)}
        customerName={draft.customer.name}
        saveNotice={conflictingServerRecord ? 'conflict' : saveNotice}
        saveNoticeLabel={
          conflictingServerRecord
            ? 'This job changed on another device'
            : saveNoticeLabel
        }
        onOpenMenu={() => setActiveSheet('menu')}
        onLogoClick={() => {
          flushLocalDraft();
          onExit();
        }}
      />

      <EstimateProgress
        currentStep={draft.step}
        completedSteps={draft.completedSteps}
        canJumpToStep={nav.canJumpToStep}
        onSelectStep={(step) => nav.goToStep(step)}
      />

      {/* Concurrent-edit conflict notice */}
      {conflictingServerRecord && (
        <div className="bg-[#FBF4E4] border-b border-[#EFE0B9]">
          <div className="w-full px-4 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-sm text-[#855800]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#855800]" />
              <div>
                <p className="font-semibold">This job changed on another device</p>
                <p className="text-[#855800]/85 tabular-nums">
                  Latest cloud version: {conflictingServerRecord.status} ·{' '}
                  {formatMoney(conflictingServerRecord.totalValue)}. Your local edits are safe.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => reloadFromServerRecord(conflictingServerRecord)}
                className="min-h-[44px] px-3.5 rounded-[9px] bg-[#262420] hover:bg-[#3A3731] text-[#FAF9F6] text-sm font-semibold inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-4 h-4" />
                Reload latest
              </button>
              {(!draft.existingStatus || draft.existingStatus === 'Draft') && (
                <button
                  type="button"
                  onClick={saveAsNewDraftFromConflict}
                  className="min-h-[44px] px-3.5 rounded-[9px] bg-[#FAF9F6] border border-[#EFE0B9] text-[#855800] text-sm font-medium"
                >
                  Save as new draft
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Architectural split: Alabaster canvas left + full-height docked oat right rail on desktop */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        <div className="flex-1 flex flex-col min-w-0">
          <main className="flex-1 w-full max-w-2xl mx-auto px-4 sm:px-6 py-7 pb-10">
            {draft.step === 'customer' && (
              <CustomerStep
                customers={companyState.customers}
                savedEstimates={companyState.savedEstimates}
                selectedCustomer={draft.customer}
                isNewCustomer={draft.isNewCustomer}
                error={stepErrors.customer}
                onSelectCustomer={(customer) => {
                  setCustomer(customer, false);
                  setStepErrors({});
                  if (nav.returnToReview) {
                    nav.setReturnToReview(false);
                    nav.goToStep('review', { markCompleted: 'customer' });
                  } else {
                    nav.goToStep('measurements', { markCompleted: 'customer' });
                  }
                }}
                onOpenNewCustomer={() => setActiveSheet('customer')}
                onEditSelectedCustomer={() => setActiveSheet('customer')}
              />
            )}

            {draft.step === 'measurements' && (
              <MeasurementStep
                draft={draft}
                errors={stepErrors}
                recentlyRemovedArea={recentlyRemovedArea}
                onModeChange={(mode) => {
                  setMode(mode);
                  setStepErrors({});
                }}
                onInputChange={(field, value) => {
                  setInput(field, value);
                  if (stepErrors[field]) {
                    setStepErrors((prev) => {
                      const next = { ...prev };
                      delete next[field];
                      delete next.coverage;
                      return next;
                    });
                  }
                }}
                onIncludeGablesChange={setIncludeGables}
                onMetalSurfaceChange={setIsMetalSurface}
                onAddArea={() => {
                  setEditingAreaIndex(null);
                  setActiveSheet('area');
                }}
                onEditArea={(idx) => {
                  setEditingAreaIndex(idx);
                  setActiveSheet('area');
                }}
                onUndoRemoveArea={() => {
                  if (!recentlyRemovedArea) return;
                  const next = [...draft.additionalAreas];
                  next.splice(recentlyRemovedArea.index, 0, recentlyRemovedArea.area);
                  setAdditionalAreas(next);
                  setRecentlyRemovedArea(null);
                }}
                onAdvanceNext={handlePrimaryAction}
              />
            )}

            {draft.step === 'pricing' && (
              <PricingStep
                draft={draft}
                pricing={pricing}
                errors={stepErrors}
                onWallTypeChange={(type) => setWallSettings({ type })}
                onRoofTypeChange={(type) => setRoofSettings({ type })}
                onInputChange={(field, value) => {
                  setInput(field, value);
                  if (stepErrors[field]) {
                    setStepErrors((prev) => {
                      const next = { ...prev };
                      delete next[field];
                      return next;
                    });
                  }
                }}
                onPricingModeChange={setPricingMode}
                onOpenLaborFees={() => setActiveSheet('labor')}
                onOpenMaterials={() => setActiveSheet('materials')}
                onOpenEquipment={() => setActiveSheet('equipment')}
                onOpenAdvanced={() => setActiveSheet('advanced')}
              />
            )}

            {draft.step === 'review' && (
              <ReviewStep
                draft={draft}
                pricing={pricing}
                isSaving={isSaving}
                pdfRetryAvailable={Boolean(savedRecordPendingPdf)}
                saveError={saveError}
                onEditSection={(target) => nav.editSectionFromReview(target)}
                onEditLine={(line) => {
                  setAddingCustomLine(false);
                  setEditingLine(line);
                  setActiveSheet('line');
                }}
                onAddCustomLine={() => {
                  setEditingLine(null);
                  setAddingCustomLine(true);
                  setActiveSheet('line');
                }}
                onRestoreRemovedLine={(sourceKey) => clearLineOverride(sourceKey)}
                onShowPricingChange={setShowPricing}
                onNotesChange={setJobNotes}
                onSaveOnly={() => void handleFinalSave('save_only')}
                onMarkSold={() => void handleFinalSave('mark_sold')}
                onRetryPdf={() => void handleRetryPdf()}
              />
            )}
          </main>

          <EstimateActionBar
            step={draft.step}
            pricing={pricing}
            backLabel={backLabel}
            primaryLabel={primaryLabel}
            primaryLoading={isSaving}
            onBack={nav.goBack}
            onPrimary={handlePrimaryAction}
            onOpenBreakdown={() => setActiveSheet('breakdown')}
          />
        </div>

        {/* Full-height docked #F2EFE9 desktop live-estimate rail separated by 1px vertical hairline */}
        <aside className="hidden lg:block lg:w-[340px] xl:w-[380px] shrink-0 bg-[#F2EFE9] border-l border-[#E5E0D6]">
          <div className="sticky top-[104px] p-6 space-y-6">
            <div className="space-y-1">
              <span className="block text-xs font-medium text-[#8E887D]">
                {draft.step === 'review' ? 'Quote total' : 'Live estimate'}
              </span>
              <div className="text-3xl font-bold tracking-[-0.03em] tabular-nums text-[#1F1E1B]">
                {pricing.hasCoverage ? formatMoney(pricing.finalCustomerTotal) : '—'}
              </div>
              {pricing.hasManualOverrides && (
                <span className="block text-xs text-[#855800]">Includes line adjustments</span>
              )}
            </div>

            <div className="border-t border-[#E5E0D6] divide-y divide-[#E5E0D6] text-sm tabular-nums">
              <div className="py-2.5 flex items-baseline justify-between gap-3">
                <span className="text-[#5C5850]">Wall coverage</span>
                <span className="font-medium text-[#1F1E1B]">
                  {Math.round(pricing.results.totalWallArea).toLocaleString()} ft²
                </span>
              </div>
              <div className="py-2.5 flex items-baseline justify-between gap-3">
                <span className="text-[#5C5850]">Roof coverage</span>
                <span className="font-medium text-[#1F1E1B]">
                  {Math.round(pricing.results.totalRoofArea).toLocaleString()} ft²
                </span>
              </div>
              {pricing.results.closedCellSets > 0 && (
                <div className="py-2.5 flex items-baseline justify-between gap-3">
                  <span className="text-[#5C5850]">Closed cell</span>
                  <span className="font-medium text-[#1F1E1B]">
                    {pricing.results.closedCellSets.toFixed(2)} sets
                  </span>
                </div>
              )}
              {pricing.results.openCellSets > 0 && (
                <div className="py-2.5 flex items-baseline justify-between gap-3">
                  <span className="text-[#5C5850]">Open cell</span>
                  <span className="font-medium text-[#1F1E1B]">
                    {pricing.results.openCellSets.toFixed(2)} sets
                  </span>
                </div>
              )}
            </div>

            {pricing.hasCoverage && (
              <div className="border-t border-[#E5E0D6] divide-y divide-[#E5E0D6] text-sm tabular-nums">
                <div className="py-2.5 flex items-baseline justify-between gap-3">
                  <span className="text-[#5C5850]">Internal cost</span>
                  <span className="font-medium text-[#1F1E1B]">
                    {formatMoney(pricing.internalCost)}
                  </span>
                </div>
                <div className="py-2.5 flex items-baseline justify-between gap-3">
                  <span className="text-[#5C5850]">Est. profit</span>
                  <span
                    className={`font-semibold ${
                      pricing.estimatedProfit >= 0 ? 'text-[#226640]' : 'text-[#B83232]'
                    }`}
                  >
                    {formatMoney(pricing.estimatedProfit)} ({pricing.estimatedMargin.toFixed(0)}%)
                  </span>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setActiveSheet('breakdown')}
              className="w-full min-h-[44px] rounded-[9px] bg-[#FAF9F6] border border-[#E5E0D6] hover:bg-[#E9E4DB] text-sm font-medium text-[#1F1E1B] transition-colors duration-150"
            >
              Full breakdown
            </button>
          </div>
        </aside>
      </div>

      {/* Contextual Bottom Sheets */}
      <CustomerSheet
        open={activeSheet === 'customer'}
        existingCustomers={companyState.customers}
        initialCustomer={draft.customer.name.trim() ? draft.customer : null}
        onClose={() => setActiveSheet(null)}
        onSelectExisting={(existing) => {
          setCustomer(existing, false);
          setActiveSheet(null);
          if (draft.step === 'customer') {
            nav.goToStep(nav.returnToReview ? 'review' : 'measurements', {
              markCompleted: 'customer',
            });
          }
        }}
        onApply={(newCustomer) => {
          const isBrandNew = !companyState.customers.some((c) => c.id === newCustomer.id);
          setCustomer(newCustomer, isBrandNew);
          setActiveSheet(null);
          if (draft.step === 'customer') {
            nav.goToStep(nav.returnToReview ? 'review' : 'measurements', {
              markCompleted: 'customer',
            });
          }
        }}
      />

      <AdditionalAreaSheet
        open={activeSheet === 'area'}
        editingArea={
          editingAreaIndex !== null ? draft.additionalAreas[editingAreaIndex] || null : null
        }
        onClose={() => {
          setActiveSheet(null);
          setEditingAreaIndex(null);
        }}
        onApply={(area) => {
          if (editingAreaIndex !== null) {
            setAdditionalAreas(
              draft.additionalAreas.map((a, idx) => (idx === editingAreaIndex ? area : a))
            );
          } else {
            setAdditionalAreas([...draft.additionalAreas, area]);
          }
          setRecentlyRemovedArea(null);
          setActiveSheet(null);
          setEditingAreaIndex(null);
        }}
        onDelete={
          editingAreaIndex !== null
            ? () => {
                const removed = draft.additionalAreas[editingAreaIndex];
                if (removed) {
                  setRecentlyRemovedArea({ area: removed, index: editingAreaIndex });
                }
                setAdditionalAreas(
                  draft.additionalAreas.filter((_, idx) => idx !== editingAreaIndex)
                );
                setActiveSheet(null);
                setEditingAreaIndex(null);
              }
            : undefined
        }
      />

      <LaborFeesSheet
        open={activeSheet === 'labor'}
        draft={draft}
        companyLaborRate={companyState.costs.laborRate}
        onClose={() => setActiveSheet(null)}
        onApply={(expenses, inputs) => {
          setExpensesAndInputs(expenses, inputs);
          setActiveSheet(null);
        }}
      />

      <MaterialsSheet
        open={activeSheet === 'materials'}
        selectedItems={draft.inventory}
        warehouseItems={[...(companyState.warehouse?.items || []), ...pendingNewWarehouseItems]}
        onClose={() => setActiveSheet(null)}
        onApply={(items, newWarehouseItems) => {
          setInventory(items);
          if (newWarehouseItems.length > 0) {
            setPendingNewWarehouseItems((prev) => [...prev, ...newWarehouseItems]);
          }
          setActiveSheet(null);
        }}
      />

      <EquipmentSheet
        open={activeSheet === 'equipment'}
        companyEquipment={companyState.equipment}
        selectedEquipment={draft.jobEquipment}
        onClose={() => setActiveSheet(null)}
        onApply={(equipment) => {
          setJobEquipment(equipment);
          setActiveSheet(null);
        }}
      />

      <AdvancedSettingsSheet
        open={activeSheet === 'advanced'}
        draft={draft}
        pricing={pricing}
        companyYields={companyState.yields}
        onClose={() => setActiveSheet(null)}
        onApply={(wallWaste, roofWaste) => {
          setWallSettings({ wastePercentage: Number(wallWaste) || 0 });
          setRoofSettings({ wastePercentage: Number(roofWaste) || 0 });
          setActiveSheet(null);
        }}
      />

      <CostBreakdownSheet
        open={activeSheet === 'breakdown'}
        step={draft.step}
        draft={draft}
        pricing={pricing}
        onClose={() => setActiveSheet(null)}
      />

      <EstimateLineSheet
        open={activeSheet === 'line'}
        line={editingLine}
        isNewCustom={addingCustomLine}
        onClose={() => {
          setActiveSheet(null);
          setEditingLine(null);
          setAddingCustomLine(false);
        }}
        onApply={(updated) => {
          if (addingCustomLine) {
            upsertCustomLine({
              id: `custom-${generateDraftId()}`,
              item: updated.item,
              description: updated.description,
              qty: updated.qty,
              amount: roundCents(updated.amount),
              sourceKey: 'custom',
              isEdited: true,
            });
          } else if (editingLine) {
            if (editingLine.sourceKey === 'custom') {
              upsertCustomLine({
                ...editingLine,
                item: updated.item,
                description: updated.description,
                qty: updated.qty,
                amount: roundCents(updated.amount),
                sourceKey: 'custom',
                isEdited: true,
              });
            } else {
              applyLineOverride(editingLine.sourceKey as Exclude<EstimateLineSource, 'custom'>, {
                item: updated.item,
                description: updated.description,
                qty: updated.qty,
                amount: roundCents(updated.amount),
                baseCalculatedAmount: editingLine.calculatedAmount,
                removed: false,
              });
            }
          }
          setActiveSheet(null);
          setEditingLine(null);
          setAddingCustomLine(false);
        }}
        onRestoreCalculated={
          editingLine && editingLine.sourceKey !== 'custom'
            ? () => {
                clearLineOverride(editingLine.sourceKey as Exclude<EstimateLineSource, 'custom'>);
                setActiveSheet(null);
                setEditingLine(null);
              }
            : undefined
        }
        onRemove={
          editingLine
            ? () => {
                if (editingLine.sourceKey === 'custom') {
                  removeCustomLine(editingLine.id);
                } else {
                  applyLineOverride(editingLine.sourceKey as Exclude<EstimateLineSource, 'custom'>, {
                    removed: true,
                  });
                }
                setActiveSheet(null);
                setEditingLine(null);
              }
            : undefined
        }
      />

      {/* Overflow Menu Sheet */}
      <BottomSheet
        open={activeSheet === 'menu'}
        title="Estimate options"
        onClose={() => {
          setActiveSheet(null);
          setConfirmDiscardMenu(false);
        }}
      >
        <div className="divide-y divide-[#E5E0D6] border-t border-b border-[#E5E0D6]">
          <button
            type="button"
            onClick={() => {
              flushLocalDraft();
              setActiveSheet(null);
            }}
            className="w-full min-h-[52px] px-2 text-left font-medium text-[16px] text-[#1F1E1B] hover:bg-[#F2EFE9] active:bg-[#EBE6DD] flex items-center gap-3 rounded-none transition-colors duration-150"
          >
            <FileText className="w-5 h-5 text-[#5C5850]" />
            <span>Save draft on this device</span>
          </button>

          <button
            type="button"
            onClick={() => {
              flushLocalDraft();
              setActiveSheet(null);
              onExit();
            }}
            className="w-full min-h-[52px] px-2 text-left font-medium text-[16px] text-[#1F1E1B] hover:bg-[#F2EFE9] active:bg-[#EBE6DD] flex items-center rounded-none transition-colors duration-150"
          >
            Leave & keep draft for later
          </button>

          {!confirmDiscardMenu ? (
            <button
              type="button"
              onClick={() => setConfirmDiscardMenu(true)}
              className="w-full min-h-[52px] px-2 text-left font-medium text-[16px] text-[#B83232] hover:bg-[#B83232]/10 active:bg-[#B83232]/15 flex items-center gap-3 rounded-none transition-colors duration-150"
            >
              <Trash2 className="w-5 h-5" />
              <span>Discard unfinished changes</span>
            </button>
          ) : (
            <div className="py-4 px-2 space-y-3 bg-[#FBF4E4]/60">
              <p className="text-[15px] leading-relaxed font-medium text-[#855800]">
                Discard this draft? Unsaved entries on this device will be permanently cleared.
              </p>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmDiscardMenu(false)}
                  className="flex-1 min-h-[48px] rounded-[10px] bg-[#F2EFE9] border border-[#E5E0D6] font-medium text-[15px] text-[#1F1E1B] hover:bg-[#E9E4DB] active:scale-[0.98] transition-all duration-150"
                >
                  Keep editing
                </button>
                <button
                  type="button"
                  onClick={() => {
                    discardLocalDraft();
                    setConfirmDiscardMenu(false);
                    setActiveSheet(null);
                    onExit();
                  }}
                  className="flex-1 min-h-[48px] rounded-[10px] bg-[#B83232] font-semibold text-[15px] text-[#FAF9F6] hover:bg-[#992828] active:scale-[0.98] transition-all duration-150"
                >
                  Discard
                </button>
              </div>
            </div>
          )}
        </div>
      </BottomSheet>
    </div>
  );
};
