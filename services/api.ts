import { ConvexClient, ConvexHttpClient } from 'convex/browser';
import { api } from '../convex/_generated/api';
import { CONVEX_URL } from '../constants';
import type {
  CalculatorState,
  EstimateRecord,
  TeamAndActivityData,
  WorkspaceContextResult,
} from '../types';
import {
  clearActiveSession,
  clearTokenCache,
  getValidAccessToken,
  restoreServerSession,
} from './sessionStore';

const convexClient = new ConvexHttpClient(CONVEX_URL);

function extractErrorMessage(err: any, fallback: string): string {
  if (!err) return fallback;
  if (typeof err.data === 'string' && err.data.trim()) {
    return err.data.trim();
  }
  if (err.data && typeof err.data.message === 'string' && err.data.message.trim()) {
    return err.data.message.trim();
  }
  if (typeof err.message === 'string' && err.message.trim()) {
    const cleaned = err.message
      .replace(/^\[CONVEX[^\]]*\]\s*/i, '')
      .replace(/^Uncaught ConvexError:\s*/i, '')
      .replace(/^Server Error\s*/i, '')
      .trim();
    if (cleaned) return cleaned;
  }
  return fallback;
}

function isAuthExpiryError(err: any): boolean {
  const msg = extractErrorMessage(err, '').toLowerCase();
  return (
    msg.includes('unauthorized') ||
    msg.includes('expired') ||
    msg.includes('jwt') ||
    msg.includes('authentication') ||
    msg.includes('unauthenticated')
  );
}

async function runWithNativeAuth<T>(fn: () => Promise<T>): Promise<T> {
  const jwt = await getValidAccessToken(false);
  if (!jwt) {
    convexClient.clearAuth();
    throw new Error('Unauthorized: Your session has expired. Please sign in again.');
  }

  convexClient.setAuth(jwt);
  try {
    return await fn();
  } catch (err) {
    if (!isAuthExpiryError(err)) {
      throw err;
    }

    // Automatic transparent JWT renewal on expiry
    const refreshedJwt = await getValidAccessToken(true);
    if (!refreshedJwt) {
      clearTokenCache();
      convexClient.clearAuth();
      throw err;
    }

    convexClient.setAuth(refreshedJwt);
    return await fn();
  }
}

// --- WORKOS AUTHKIT BFF OPERATIONS ---

export { restoreServerSession };

export const getWorkosAuthUrl = async (
  screenHint?: 'sign-in' | 'sign-up'
): Promise<{ url: string; enabled: boolean }> => {
  const query = screenHint ? `?screen_hint=${encodeURIComponent(screenHint)}` : '';
  const resp = await fetch(`/api/auth/url${query}`, {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.url) {
    throw new Error(data?.error || 'Unable to start WorkOS sign-in.');
  }
  return { url: String(data.url), enabled: Boolean(data.enabled) };
};

export const logoutUser = async (): Promise<void> => {
  const response = await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
  if (!response.ok) throw new Error('Unable to sign out. Check your connection and retry.');
  clearActiveSession();
  convexClient.clearAuth();
};

export const submitTrial = async (
  name: string,
  email: string,
  phone: string
): Promise<boolean> => {
  try {
    const res = await convexClient.action(api.auth.submitTrial, {
      name,
      email,
      phone,
    });
    return Boolean(res?.success);
  } catch (err) {
    console.error('Submit trial failed:', err);
    return false;
  }
};

// --- WORKSPACE MEMBERSHIP & TEAM RBAC (NATIVE CONVEX AUTH) ---

export const getWorkspaceContext = async (): Promise<WorkspaceContextResult> => {
  try {
    const res = await runWithNativeAuth(() =>
      convexClient.query(api.members.getWorkspaceContext, {})
    );
    return res as unknown as WorkspaceContextResult;
  } catch (err) {
    throw new Error(extractErrorMessage(err, 'Failed to load workspace access.'));
  }
};

export const ensureLegacyOwnerMembership = async (): Promise<{
  companyId: string;
  companyName: string;
  username: string;
  role: 'admin' | 'crew';
}> => {
  try {
    const res = await runWithNativeAuth(() =>
      convexClient.mutation(api.members.ensureLegacyOwnerMembership, {})
    );
    return res;
  } catch (err) {
    throw new Error(extractErrorMessage(err, 'Failed to migrate workspace ownership.'));
  }
};

export const createCompanyWorkspace = async (
  companyName: string,
  claimExistingCompanyId?: string
): Promise<{
  companyId: string;
  companyName: string;
  username: string;
  role: 'admin';
}> => {
  try {
    const res = await runWithNativeAuth(() =>
      convexClient.mutation(api.members.createCompanyWorkspace, {
        companyName,
        claimExistingCompanyId: claimExistingCompanyId as any,
      })
    );
    return res;
  } catch (err) {
    throw new Error(extractErrorMessage(err, 'Could not create company workspace.'));
  }
};

export const acceptInvitation = async (args: {
  inviteId?: string;
  inviteToken?: string;
}): Promise<{
  companyId: string;
  companyName: string;
  username: string;
  role: 'admin' | 'crew';
}> => {
  try {
    const res = await runWithNativeAuth(() =>
      convexClient.mutation(api.members.acceptInvitation, {
        inviteId: args.inviteId as any,
        inviteToken: args.inviteToken,
      })
    );
    return res;
  } catch (err) {
    throw new Error(extractErrorMessage(err, 'Could not accept invitation.'));
  }
};

export const listTeamAndActivity = async (): Promise<TeamAndActivityData> => {
  try {
    const res = await runWithNativeAuth(() =>
      convexClient.query(api.members.listTeamAndActivity, {})
    );
    return res as TeamAndActivityData;
  } catch (err) {
    throw new Error(extractErrorMessage(err, 'Failed to load team directory.'));
  }
};

export const inviteMember = async (
  email: string,
  displayName: string,
  role: 'crew' | 'admin'
): Promise<{
  inviteId: string;
  inviteToken: string;
  email: string;
  displayName: string;
  role: 'crew' | 'admin';
  expiresAt: number;
}> => {
  try {
    const res = await runWithNativeAuth(() =>
      convexClient.mutation(api.members.inviteMember, {
        email,
        displayName,
        role,
      })
    );
    return res;
  } catch (err) {
    throw new Error(extractErrorMessage(err, 'Failed to create invitation.'));
  }
};

export const revokeInvite = async (inviteId: string): Promise<boolean> => {
  try {
    const res = await runWithNativeAuth(() =>
      convexClient.mutation(api.members.revokeInvite, {
        inviteId: inviteId as any,
      })
    );
    return Boolean(res?.success);
  } catch (err) {
    throw new Error(extractErrorMessage(err, 'Failed to cancel invitation.'));
  }
};

export const revokeMember = async (memberId: string): Promise<boolean> => {
  try {
    const res = await runWithNativeAuth(() =>
      convexClient.mutation(api.members.revokeMember, {
        memberId: memberId as any,
      })
    );
    return Boolean(res?.success);
  } catch (err) {
    throw new Error(extractErrorMessage(err, 'Failed to revoke member access.'));
  }
};

export const restoreMember = async (memberId: string): Promise<boolean> => {
  try {
    const res = await runWithNativeAuth(() =>
      convexClient.mutation(api.members.restoreMember, {
        memberId: memberId as any,
      })
    );
    return Boolean(res?.success);
  } catch (err) {
    throw new Error(extractErrorMessage(err, 'Failed to restore member access.'));
  }
};

export const assignWorkOrderMembers = async (
  estimateId: string,
  assignedMemberIds: string[]
): Promise<boolean> => {
  try {
    const res = await runWithNativeAuth(() =>
      convexClient.mutation(api.data.assignWorkOrderMembers, {
        estimateId,
        assignedMemberIds,
      })
    );
    return Boolean(res?.success);
  } catch (err) {
    throw new Error(extractErrorMessage(err, 'Failed to update work order assignment.'));
  }
};

// --- BUSINESS DATA OPERATIONS (NATIVE CONVEX AUTH) ---

export const syncDown = async (workspaceId?: string) => {
  const data = await runWithNativeAuth(() => convexClient.query(api.data.syncDown, {}));
  if (!data || ('workspaceId' in data && data.workspaceId !== workspaceId)) {
    throw new Error('Unable to load the selected workspace.');
  }
  const { syncRevision, ...state } = data as Partial<CalculatorState> & { syncRevision?: number };
  return { state, syncRevision };
};

// Keep the office view current while other devices record material usage.
// The caller only applies newer snapshots while the workspace has no unsaved edits.
export function watchOffice(workspaceId: string, receive: (data: Partial<CalculatorState>, revision: number) => void) {
  const live = new ConvexClient(CONVEX_URL);
  live.setAuth(({ forceRefreshToken }) => getValidAccessToken(forceRefreshToken));
  const stop = live.onUpdate(api.data.syncDown, {}, result => {
    if ('workspaceId' in result && result.workspaceId === workspaceId) {
      const { syncRevision, ...data } = result;
      receive(data as Partial<CalculatorState>, syncRevision);
    }
  }, () => console.warn('Live warehouse updates unavailable. Reload to refresh stock.'));
  return () => { stop(); void live.close(); };
}

export type OrderChange = { kind: 'confirm' | 'delete'; id: string };

export const syncUp = async (state: CalculatorState, workspaceId: string, expectedRevision: number, orderChange?: OrderChange) => {
  const result = await runWithNativeAuth(() => convexClient.mutation(api.data.syncUp, {
    state, workspaceId: workspaceId as any, expectedRevision, allowEmptyCollectionDeletes: false,
    inventoryProtocol: 2, orderChange,
  }));
  return result;
};

export const startJob = async (estimateId: string): Promise<boolean> => {
  try {
    const res = await runWithNativeAuth(() =>
      convexClient.mutation(api.data.startJob, {
        estimateId,
      })
    );
    return Boolean(res?.success);
  } catch (err) {
    console.error('Start Job Error:', extractErrorMessage(err, 'Failed to start job'));
    return false;
  }
};

export const markJobPaid = async (
  estimateId: string,
  _spreadsheetId?: string
): Promise<{ success: boolean; estimate?: EstimateRecord }> => {
  try {
    const res = await runWithNativeAuth(() =>
      convexClient.mutation(api.data.markJobPaid, {
        estimateId,
      })
    );
    return {
      success: Boolean(res?.success),
      estimate: res?.estimate as EstimateRecord | undefined,
    };
  } catch (err) {
    console.error('Mark Job Paid Error:', extractErrorMessage(err, 'Failed to mark paid'));
    return { success: false };
  }
};

export const logCrewTime = async (
  workOrderUrl: string,
  startTime: string,
  endTime: string | null,
  user?: string
): Promise<boolean> => {
  try {
    const res = await runWithNativeAuth(() =>
      convexClient.mutation(api.data.logCrewTime, {
        workOrderRef: workOrderUrl,
        startTime,
        endTime: endTime || undefined,
        user,
      })
    );
    return Boolean(res?.success);
  } catch (err) {
    console.error('Log Crew Time Error:', extractErrorMessage(err, 'Failed'));
    return false;
  }
};

export const completeJob = async (
  estimateId: string,
  actuals: NonNullable<EstimateRecord['actuals']>,
  expectedCompletionVersion: number
): Promise<boolean> => {
  try {
    const res = await runWithNativeAuth(() =>
      convexClient.mutation(api.data.completeJob, {
        estimateId, expectedCompletionVersion,
        actuals: {
          openCellSets: actuals.openCellSets, closedCellSets: actuals.closedCellSets,
          openCellStrokes: actuals.openCellStrokes ?? 0, closedCellStrokes: actuals.closedCellStrokes ?? 0,
          laborHours: actuals.laborHours, notes: actuals.notes,
          inventory: actuals.inventory.map(({ id, quantity }) => ({ id, quantity })),
        },
      })
    );
    return res.success;
  } catch (err) {
    throw new Error(extractErrorMessage(err, 'Unable to confirm usage. Check your connection and retry.'));
  }
};

export const savePdfToDrive = async (
  fileName: string,
  base64Data: string,
  estimateId: string | undefined,
  _spreadsheetId?: string,
  _folderId?: string
): Promise<string | null> => {
  try {
    const res = await runWithNativeAuth(() =>
      convexClient.action(api.files.savePdf, {
        fileName,
        base64Data,
        estimateId,
      })
    );
    return res?.url || null;
  } catch (err) {
    console.error('Save PDF Error:', extractErrorMessage(err, 'Upload failed'));
    return null;
  }
};

export const uploadImage = async (
  base64Data: string,
  _spreadsheetId?: string,
  fileName: string = 'image.jpg'
): Promise<string | null> => {
  try {
    const res = await runWithNativeAuth(() =>
      convexClient.action(api.files.uploadImage, {
        base64Data,
        fileName,
      })
    );
    return res?.url || null;
  } catch (err) {
    console.error('Upload Image Error:', extractErrorMessage(err, 'Upload failed'));
    return null;
  }
};
