import { ConvexHttpClient } from 'convex/browser';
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
  clearActiveSession();
  convexClient.clearAuth();
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.warn('Logout revocation warning:', err);
  }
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

export const syncDown = async (
  _spreadsheetId?: string
): Promise<Partial<CalculatorState>> => {
  try {
    const data = await runWithNativeAuth(() =>
      convexClient.query(api.data.syncDown, {})
    );
    if (!data) {
      throw new Error('Empty response from cloud workspace.');
    }
    return data as Partial<CalculatorState>;
  } catch (err) {
    throw new Error(extractErrorMessage(err, 'Unable to load cloud workspace data.'));
  }
};

export const syncUp = async (
  state: CalculatorState,
  _spreadsheetId?: string,
  options?: {
    hydratedFromServer?: boolean;
    allowEmptyCollectionDeletes?: boolean;
  }
): Promise<boolean> => {
  try {
    const res = await runWithNativeAuth(() =>
      convexClient.mutation(api.data.syncUp, {
        state,
        hydratedFromServer: options?.hydratedFromServer ?? true,
        allowEmptyCollectionDeletes: options?.allowEmptyCollectionDeletes ?? false,
      })
    );
    return Boolean(res?.synced);
  } catch (err) {
    console.error('Sync Up Error:', extractErrorMessage(err, 'Sync failed'));
    return false;
  }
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

export const createWorkOrderSheet = async (
  estimateData: EstimateRecord,
  _folderId?: string,
  _spreadsheetId?: string,
  assignedMemberIds?: string[]
): Promise<string | null> => {
  try {
    const res = await runWithNativeAuth(() =>
      convexClient.mutation(api.data.createWorkOrder, {
        estimateData,
        assignedMemberIds,
      })
    );
    return res?.url || null;
  } catch (err) {
    console.error('Create Work Order Error:', extractErrorMessage(err, 'Failed'));
    return null;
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
  actuals: any,
  _spreadsheetId?: string
): Promise<boolean> => {
  try {
    const res = await runWithNativeAuth(() =>
      convexClient.mutation(api.data.completeJob, {
        estimateId,
        actuals,
      })
    );
    return Boolean(res?.success);
  } catch (err) {
    console.error('Complete Job Error:', extractErrorMessage(err, 'Failed'));
    return false;
  }
};

export const deleteEstimate = async (
  estimateId: string,
  _spreadsheetId?: string
): Promise<boolean> => {
  try {
    const res = await runWithNativeAuth(() =>
      convexClient.mutation(api.data.deleteEstimate, {
        estimateId,
      })
    );
    return Boolean(res?.success);
  } catch (err) {
    console.error('Delete Estimate Error:', extractErrorMessage(err, 'Failed'));
    return false;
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
