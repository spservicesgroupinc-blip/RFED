import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdditionalArea,
  CalculationMode,
  CalculatorState,
  CustomerProfile,
  EquipmentItem,
  EstimateDraft,
  EstimateDraftInputs,
  EstimateLineOverride,
  EstimateLineSource,
  EstimatePricingSummary,
  EstimateRecord,
  EstimateStep,
  FoamSettings,
  InventoryItem,
  InvoiceLineItem,
  EstimateExpenses,
  UserSession,
} from '../types';
import {
  calculateEstimatePricing,
  createBlankEstimateDraft,
  createDraftFromEstimateRecord,
  createRecordVersionSignature,
  generateDraftId,
  roundCents,
} from '../utils/estimatePricing';
import {
  clearEstimateDraft,
  hasSubstantialDraftData,
  loadEstimateDraft,
  saveEstimateDraft,
} from '../services/estimateDraftStore';

export type DraftSaveNotice =
  | 'idle'
  | 'saving_draft'
  | 'saved_device'
  | 'saving_cloud'
  | 'saved_cloud'
  | 'offline_retry'
  | 'conflict'
  | 'storage_unavailable'
  | 'pdf_retry';

export const DRAFT_SAVE_MESSAGES: Record<DraftSaveNotice, string> = {
  idle: '',
  saving_draft: 'Saving draft…',
  saved_device: 'Saved on this device',
  saving_cloud: 'Saving estimate…',
  saved_cloud: 'Estimate saved',
  offline_retry: 'Saved on this device · Retry when connected',
  conflict: 'This job changed on another device',
  storage_unavailable: 'Draft recovery unavailable',
  pdf_retry: 'Estimate saved · Retry PDF',
};

interface UseEstimateDraftArgs {
  session: UserSession | null;
  companyState: CalculatorState;
  initialDraft: EstimateDraft;
}

export const useEstimateDraft = ({
  session,
  companyState,
  initialDraft,
}: UseEstimateDraftArgs) => {
  const [draft, setDraft] = useState<EstimateDraft>(initialDraft);
  const [saveNotice, setSaveNotice] = useState<DraftSaveNotice>('idle');
  const [dirty, setDirty] = useState(false);

  const draftRef = useRef<EstimateDraft>(draft);
  draftRef.current = draft;

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pricing: EstimatePricingSummary = useMemo(
    () => calculateEstimatePricing(draft, companyState.yields, companyState.costs),
    [draft, companyState.yields, companyState.costs]
  );

  // Detect if another office user modified the same saved estimate while editing
  const conflictingServerRecord: EstimateRecord | null = useMemo(() => {
    if (!draft.editingEstimateId || !draft.baseVersionSignature) return null;
    const latest = companyState.savedEstimates.find((e) => e.id === draft.editingEstimateId);
    if (!latest) return null;
    const currentSig = createRecordVersionSignature(latest);
    if (currentSig !== draft.baseVersionSignature) {
      return latest;
    }
    return null;
  }, [companyState.savedEstimates, draft.editingEstimateId, draft.baseVersionSignature]);

  const flushLocalDraft = useCallback(
    (targetDraft?: EstimateDraft) => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const toSave = targetDraft || draftRef.current;
      if (!hasSubstantialDraftData(toSave)) return;
      const ok = saveEstimateDraft(session, {
        ...toSave,
        updatedAt: new Date().toISOString(),
      });
      setSaveNotice((prev) => {
        if (prev === 'saving_cloud' || prev === 'pdf_retry' || prev === 'conflict') return prev;
        return ok ? 'saved_device' : 'storage_unavailable';
      });
    },
    [session]
  );

  const scheduleLocalSave = useCallback(
    (nextDraft: EstimateDraft) => {
      if (!hasSubstantialDraftData(nextDraft)) return;
      setSaveNotice((prev) =>
        prev === 'saving_cloud' || prev === 'pdf_retry' ? prev : 'saving_draft'
      );
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        const ok = saveEstimateDraft(session, nextDraft);
        setSaveNotice((prev) =>
          prev === 'saving_cloud' || prev === 'pdf_retry'
            ? prev
            : ok
            ? 'saved_device'
            : 'storage_unavailable'
        );
      }, 350);
    },
    [session]
  );

  // Flush draft when backgrounding, hiding tab, or unmounting
  useEffect(() => {
    const handleFlush = () => {
      if (hasSubstantialDraftData(draftRef.current)) {
        saveEstimateDraft(session, {
          ...draftRef.current,
          updatedAt: new Date().toISOString(),
        });
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') handleFlush();
    };
    window.addEventListener('pagehide', handleFlush);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      window.removeEventListener('pagehide', handleFlush);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [session]);

  const updateDraft = useCallback(
    (updater: (prev: EstimateDraft) => EstimateDraft) => {
      setDirty(true);
      setDraft((prev) => {
        const next: EstimateDraft = {
          ...updater(prev),
          updatedAt: new Date().toISOString(),
        };
        scheduleLocalSave(next);
        return next;
      });
    },
    [scheduleLocalSave]
  );

  const replaceDraft = useCallback((nextDraft: EstimateDraft) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setDraft(nextDraft);
    setDirty(false);
    setSaveNotice('idle');
  }, []);

  const setStep = useCallback(
    (step: EstimateStep, markCompleted?: EstimateStep) => {
      setDraft((prev) => {
        const completed = new Set<EstimateStep>(prev.completedSteps);
        if (markCompleted) completed.add(markCompleted);
        const next: EstimateDraft = {
          ...prev,
          step,
          completedSteps: Array.from(completed),
          updatedAt: new Date().toISOString(),
        };
        flushLocalDraft(next);
        return next;
      });
    },
    [flushLocalDraft]
  );

  const setCustomer = useCallback(
    (customer: CustomerProfile, isNewCustomer = false) => {
      updateDraft((prev) => ({
        ...prev,
        customer: { ...customer },
        isNewCustomer,
        completedSteps: Array.from(new Set<EstimateStep>([...prev.completedSteps, 'customer'])),
      }));
    },
    [updateDraft]
  );

  const setMode = useCallback(
    (mode: CalculationMode) => {
      updateDraft((prev) => ({ ...prev, mode }));
    },
    [updateDraft]
  );

  const setInput = useCallback(
    <K extends keyof EstimateDraftInputs>(field: K, value: EstimateDraftInputs[K]) => {
      updateDraft((prev) => ({
        ...prev,
        inputs: { ...prev.inputs, [field]: value },
      }));
    },
    [updateDraft]
  );

  const setIncludeGables = useCallback(
    (includeGables: boolean) => updateDraft((prev) => ({ ...prev, includeGables })),
    [updateDraft]
  );

  const setIsMetalSurface = useCallback(
    (isMetalSurface: boolean) => updateDraft((prev) => ({ ...prev, isMetalSurface })),
    [updateDraft]
  );

  const setAdditionalAreas = useCallback(
    (additionalAreas: AdditionalArea[]) => updateDraft((prev) => ({ ...prev, additionalAreas })),
    [updateDraft]
  );

  const setWallSettings = useCallback(
    (patch: Partial<FoamSettings>) =>
      updateDraft((prev) => ({
        ...prev,
        wallSettings: { ...prev.wallSettings, ...patch },
        inputs: {
          ...prev.inputs,
          wallThickness:
            patch.thickness !== undefined ? String(patch.thickness) : prev.inputs.wallThickness,
          wallWaste:
            patch.wastePercentage !== undefined ? String(patch.wastePercentage) : prev.inputs.wallWaste,
        },
      })),
    [updateDraft]
  );

  const setRoofSettings = useCallback(
    (patch: Partial<FoamSettings>) =>
      updateDraft((prev) => ({
        ...prev,
        roofSettings: { ...prev.roofSettings, ...patch },
        inputs: {
          ...prev.inputs,
          roofThickness:
            patch.thickness !== undefined ? String(patch.thickness) : prev.inputs.roofThickness,
          roofWaste:
            patch.wastePercentage !== undefined ? String(patch.wastePercentage) : prev.inputs.roofWaste,
        },
      })),
    [updateDraft]
  );

  const setPricingMode = useCallback(
    (pricingMode: 'level_pricing' | 'sqft_pricing') =>
      updateDraft((prev) => ({ ...prev, pricingMode })),
    [updateDraft]
  );

  const setExpensesAndInputs = useCallback(
    (
      expenses: EstimateExpenses,
      inputPatch: Partial<
        Pick<EstimateDraftInputs, 'manHours' | 'laborRate' | 'tripCharge' | 'fuelSurcharge' | 'otherAmount'>
      >
    ) =>
      updateDraft((prev) => ({
        ...prev,
        expenses,
        inputs: { ...prev.inputs, ...inputPatch },
      })),
    [updateDraft]
  );

  const setInventory = useCallback(
    (inventory: InventoryItem[]) => updateDraft((prev) => ({ ...prev, inventory })),
    [updateDraft]
  );

  const setJobEquipment = useCallback(
    (jobEquipment: EquipmentItem[]) => updateDraft((prev) => ({ ...prev, jobEquipment })),
    [updateDraft]
  );

  const setShowPricing = useCallback(
    (showPricing: boolean) => updateDraft((prev) => ({ ...prev, showPricing })),
    [updateDraft]
  );

  const setJobNotes = useCallback(
    (jobNotes: string) => updateDraft((prev) => ({ ...prev, jobNotes })),
    [updateDraft]
  );

  const applyLineOverride = useCallback(
    (
      sourceKey: Exclude<EstimateLineSource, 'custom'>,
      override: Omit<EstimateLineOverride, 'sourceKey'>
    ) => {
      updateDraft((prev) => ({
        ...prev,
        lineOverrides: {
          ...prev.lineOverrides,
          [sourceKey]: {
            ...prev.lineOverrides[sourceKey],
            ...override,
            sourceKey,
            amount: override.amount !== undefined ? roundCents(override.amount) : override.amount,
          },
        },
      }));
    },
    [updateDraft]
  );

  const clearLineOverride = useCallback(
    (sourceKey: Exclude<EstimateLineSource, 'custom'>) => {
      updateDraft((prev) => {
        const next = { ...prev.lineOverrides };
        delete next[sourceKey];
        return { ...prev, lineOverrides: next };
      });
    },
    [updateDraft]
  );

  const upsertCustomLine = useCallback(
    (line: InvoiceLineItem) => {
      updateDraft((prev) => {
        const normalized: InvoiceLineItem = {
          ...line,
          id: line.id || `custom-${generateDraftId()}`,
          amount: roundCents(line.amount),
          sourceKey: 'custom',
          isEdited: true,
        };
        const exists = prev.customLines.some((l) => l.id === normalized.id);
        return {
          ...prev,
          customLines: exists
            ? prev.customLines.map((l) => (l.id === normalized.id ? normalized : l))
            : [...prev.customLines, normalized],
        };
      });
    },
    [updateDraft]
  );

  const removeCustomLine = useCallback(
    (id: string) => {
      updateDraft((prev) => ({
        ...prev,
        customLines: prev.customLines.filter((l) => l.id !== id),
      }));
    },
    [updateDraft]
  );

  const markSavedToCloud = useCallback(
    (savedRecord: EstimateRecord) => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      clearEstimateDraft(session, draftRef.current.editingEstimateId);
      clearEstimateDraft(session, null);
      setDirty(false);
      setDraft((prev) => ({
        ...prev,
        draftId: savedRecord.id,
        editingEstimateId: savedRecord.id,
        baseVersionSignature: createRecordVersionSignature(savedRecord),
        existingStatus: savedRecord.status,
        isNewCustomer: false,
        customer: { ...savedRecord.customer },
      }));
      setSaveNotice('saved_cloud');
    },
    [session]
  );

  const discardLocalDraft = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    clearEstimateDraft(session, draftRef.current.editingEstimateId);
    setDirty(false);
    setSaveNotice('idle');
  }, [session]);

  const reloadFromServerRecord = useCallback(
    (record: EstimateRecord) => {
      clearEstimateDraft(session, record.id);
      const refreshed = createDraftFromEstimateRecord(record, companyState, draftRef.current.step);
      replaceDraft(refreshed);
    },
    [companyState, replaceDraft, session]
  );

  const saveAsNewDraftFromConflict = useCallback(() => {
    updateDraft((prev) => ({
      ...prev,
      draftId: generateDraftId(),
      editingEstimateId: null,
      baseVersionSignature: undefined,
      existingStatus: 'Draft',
      existingRecordSnapshot: undefined,
    }));
    setSaveNotice('saved_device');
  }, [updateDraft]);

  return {
    draft,
    pricing,
    dirty,
    saveNotice,
    saveNoticeLabel: DRAFT_SAVE_MESSAGES[saveNotice],
    setSaveNotice,
    conflictingServerRecord,
    replaceDraft,
    updateDraft,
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
    createBlankDraft: (customer?: CustomerProfile | null) =>
      createBlankEstimateDraft(companyState, customer),
    loadRecoveredDraft: (editId: string | null) => loadEstimateDraft(session, editId),
  };
};
