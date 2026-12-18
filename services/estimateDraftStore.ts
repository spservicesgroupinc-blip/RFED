import { EstimateDraft, UserSession } from '../types';

const DRAFT_PREFIX = 'rfe_est_draft_v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  length: number;
  key(index: number): string | null;
}

const getDefaultStorage = (): StorageLike | null => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
};

export type DraftScope = Pick<UserSession, 'username' | 'role' | 'userId'> & {
  spreadsheetId?: string;
  companyId?: string;
};

const normalizeScopeSegment = (value: string | undefined, fallback: string): string => {
  const cleaned = (value || fallback).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  return cleaned || fallback;
};

/**
 * Crew accounts must never read or write administrator estimate drafts.
 */
export const isDraftScopeAllowed = (scope: DraftScope | null | undefined): boolean => {
  if (!scope) return false;
  return scope.role === 'admin';
};

export const buildDraftScopePrefix = (scope: DraftScope): string => {
  const company = normalizeScopeSegment(
    scope.companyId || scope.spreadsheetId || scope.username,
    'company'
  );
  const role = normalizeScopeSegment(scope.role, 'admin');
  const user = normalizeScopeSegment(scope.userId || scope.username, 'user');
  return `${DRAFT_PREFIX}:${company}:${role}:${user}:`;
};

export const buildDraftStorageKey = (scope: DraftScope, editingEstimateId: string | null): string => {
  const suffix = editingEstimateId ? `edit_${normalizeScopeSegment(editingEstimateId, 'id')}` : 'new';
  return `${buildDraftScopePrefix(scope)}${suffix}`;
};

export const hasSubstantialDraftData = (draft: EstimateDraft | null | undefined): boolean => {
  if (!draft) return false;
  if (draft.editingEstimateId) return true;
  if (draft.customer?.name?.trim()) return true;
  if (draft.inputs.length.trim() || draft.inputs.width.trim() || draft.inputs.wallHeight.trim()) return true;
  if (draft.additionalAreas.length > 0) return true;
  if (draft.inventory.length > 0) return true;
  if (draft.jobEquipment.length > 0) return true;
  if (draft.customLines.length > 0) return true;
  if (Object.keys(draft.lineOverrides || {}).length > 0) return true;
  if (draft.inputs.manHours.trim() || draft.inputs.tripCharge.trim() || draft.inputs.fuelSurcharge.trim() || draft.inputs.otherAmount.trim()) {
    return true;
  }
  return false;
};

export const saveEstimateDraft = (
  scope: DraftScope | null | undefined,
  draft: EstimateDraft,
  storage: StorageLike | null = getDefaultStorage()
): boolean => {
  if (!isDraftScopeAllowed(scope) || !storage) return false;
  try {
    const key = buildDraftStorageKey(scope!, draft.editingEstimateId);
    const payload = JSON.stringify({
      ...draft,
      updatedAt: draft.updatedAt || new Date().toISOString(),
    });
    storage.setItem(key, payload);
    return true;
  } catch {
    return false;
  }
};

export const loadEstimateDraft = (
  scope: DraftScope | null | undefined,
  editingEstimateId: string | null,
  storage: StorageLike | null = getDefaultStorage()
): EstimateDraft | null => {
  if (!isDraftScopeAllowed(scope) || !storage) return null;
  try {
    const key = buildDraftStorageKey(scope!, editingEstimateId);
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EstimateDraft;
    if (!parsed || typeof parsed !== 'object' || !parsed.draftId || !parsed.inputs) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

export const clearEstimateDraft = (
  scope: DraftScope | null | undefined,
  editingEstimateId: string | null,
  storage: StorageLike | null = getDefaultStorage()
): void => {
  if (!isDraftScopeAllowed(scope) || !storage) return;
  try {
    const key = buildDraftStorageKey(scope!, editingEstimateId);
    storage.removeItem(key);
  } catch {
    // Ignore storage removal errors
  }
};

export const listAccountDrafts = (
  scope: DraftScope | null | undefined,
  storage: StorageLike | null = getDefaultStorage()
): EstimateDraft[] => {
  if (!isDraftScopeAllowed(scope) || !storage) return [];
  const prefix = buildDraftScopePrefix(scope!);
  const drafts: EstimateDraft[] = [];
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key || !key.startsWith(prefix)) continue;
      const raw = storage.getItem(key);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw) as EstimateDraft;
        if (parsed && parsed.draftId && parsed.inputs && hasSubstantialDraftData(parsed)) {
          drafts.push(parsed);
        }
      } catch {
        // Ignore malformed entry
      }
    }
  } catch {
    return [];
  }
  return drafts.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
};

export const findLatestNewEstimateDraft = (
  scope: DraftScope | null | undefined,
  storage: StorageLike | null = getDefaultStorage()
): EstimateDraft | null => {
  const draft = loadEstimateDraft(scope, null, storage);
  return hasSubstantialDraftData(draft) ? draft : null;
};

export const formatRelativeEditTime = (isoDate: string): string => {
  const parsed = Date.parse(isoDate);
  if (!Number.isFinite(parsed)) return 'Recently';
  const diffMs = Math.max(0, Date.now() - parsed);
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'Just now';
  if (diffMin === 1) return '1 minute ago';
  if (diffMin < 60) return `${diffMin} minutes ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs === 1) return '1 hour ago';
  if (diffHrs < 24) return `${diffHrs} hours ago`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays === 1) return 'Yesterday';
  return `${diffDays} days ago`;
};
