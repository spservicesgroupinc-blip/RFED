import { ConvexHttpClient } from 'convex/browser';
import { api } from '../convex/_generated/api';
import { CONVEX_URL } from '../constants';
import { CalculatorState, EstimateRecord, UserSession } from '../types';
import { clearActiveSession, getActiveSession } from './sessionStore';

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

function getSessionToken(): string {
  const session = getActiveSession();
  if (!session?.token) {
    throw new Error('Unauthorized: Missing active session. Please sign in again.');
  }
  return session.token;
}

// --- WORKOS + AUTH OPERATIONS ---

export const getWorkosConfig = async (): Promise<{
  enabled: boolean;
  clientId: string | null;
}> => {
  try {
    return await convexClient.action(api.auth.getWorkosConfig, {});
  } catch (err) {
    console.warn('Could not load WorkOS config:', err);
    return { enabled: false, clientId: null };
  }
};

export const exchangeWorkosCode = async (
  code: string,
  codeVerifier?: string,
  companyName?: string
): Promise<UserSession> => {
  try {
    const session = await convexClient.action(api.auth.workosExchangeCode, {
      code,
      codeVerifier,
      companyName,
    });
    return session as UserSession;
  } catch (err) {
    throw new Error(extractErrorMessage(err, 'WorkOS sign-in failed.'));
  }
};

export const loginUser = async (
  username: string,
  password: string
): Promise<UserSession | null> => {
  try {
    const session = await convexClient.action(api.auth.login, {
      username,
      password,
    });
    return session as UserSession;
  } catch (err) {
    throw new Error(extractErrorMessage(err, 'Invalid email or password.'));
  }
};

export const loginCrew = async (
  username: string,
  pin: string
): Promise<UserSession | null> => {
  try {
    const session = await convexClient.action(api.auth.crewLogin, {
      username,
      pin,
    });
    return session as UserSession;
  } catch (err) {
    throw new Error(extractErrorMessage(err, 'Invalid Company ID or Crew PIN.'));
  }
};

export const signupUser = async (
  email: string,
  password: string,
  companyName: string,
  username?: string
): Promise<UserSession | null> => {
  try {
    const session = await convexClient.action(api.auth.signup, {
      email,
      password,
      companyName,
      username,
    });
    return session as UserSession;
  } catch (err) {
    throw new Error(extractErrorMessage(err, 'Account creation failed.'));
  }
};

export const logoutUser = async (): Promise<void> => {
  const token = getActiveSession()?.token;
  clearActiveSession();
  if (!token) return;
  try {
    await convexClient.action(api.auth.logout, { token });
  } catch (err) {
    console.warn('Logout revocation warning:', err);
  }
};

export const updatePassword = async (
  currentPassword: string,
  newPassword: string
): Promise<boolean> => {
  try {
    const token = getSessionToken();
    const res = await convexClient.action(api.auth.updatePassword, {
      token,
      currentPassword,
      newPassword,
    });
    return Boolean(res?.success);
  } catch (err) {
    throw new Error(extractErrorMessage(err, 'Password update failed.'));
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

// --- DATA OPERATIONS ---

export const syncDown = async (
  _spreadsheetId: string
): Promise<Partial<CalculatorState> | null> => {
  try {
    const token = getSessionToken();
    const data = await convexClient.query(api.data.syncDown, { token });
    return data as Partial<CalculatorState>;
  } catch (err) {
    console.error('Sync Down Error:', extractErrorMessage(err, 'Sync failed'));
    return null;
  }
};

export const syncUp = async (
  state: CalculatorState,
  _spreadsheetId: string
): Promise<boolean> => {
  try {
    const token = getSessionToken();
    const res = await convexClient.mutation(api.data.syncUp, { token, state });
    return Boolean(res?.synced);
  } catch (err) {
    console.error('Sync Up Error:', extractErrorMessage(err, 'Sync failed'));
    return false;
  }
};

export const startJob = async (estimateId: string): Promise<boolean> => {
  try {
    const token = getSessionToken();
    const res = await convexClient.mutation(api.data.startJob, {
      token,
      estimateId,
    });
    return Boolean(res?.success);
  } catch (err) {
    console.error('Start Job Error:', extractErrorMessage(err, 'Failed to start job'));
    return false;
  }
};

export const markJobPaid = async (
  estimateId: string,
  _spreadsheetId: string
): Promise<{ success: boolean; estimate?: EstimateRecord }> => {
  try {
    const token = getSessionToken();
    const res = await convexClient.mutation(api.data.markJobPaid, {
      token,
      estimateId,
    });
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
  _folderId: string | undefined,
  _spreadsheetId: string
): Promise<string | null> => {
  try {
    const token = getSessionToken();
    const res = await convexClient.mutation(api.data.createWorkOrder, {
      token,
      estimateData,
    });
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
  user: string
): Promise<boolean> => {
  try {
    const token = getSessionToken();
    const res = await convexClient.mutation(api.data.logCrewTime, {
      token,
      workOrderRef: workOrderUrl,
      startTime,
      endTime: endTime || undefined,
      user,
    });
    return Boolean(res?.success);
  } catch (err) {
    console.error('Log Crew Time Error:', extractErrorMessage(err, 'Failed'));
    return false;
  }
};

export const completeJob = async (
  estimateId: string,
  actuals: any,
  _spreadsheetId: string
): Promise<boolean> => {
  try {
    const token = getSessionToken();
    const res = await convexClient.mutation(api.data.completeJob, {
      token,
      estimateId,
      actuals,
    });
    return Boolean(res?.success);
  } catch (err) {
    console.error('Complete Job Error:', extractErrorMessage(err, 'Failed'));
    return false;
  }
};

export const deleteEstimate = async (
  estimateId: string,
  _spreadsheetId: string
): Promise<boolean> => {
  try {
    const token = getSessionToken();
    const res = await convexClient.mutation(api.data.deleteEstimate, {
      token,
      estimateId,
    });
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
  _spreadsheetId: string,
  _folderId?: string
): Promise<string | null> => {
  try {
    const token = getSessionToken();
    const res = await convexClient.action(api.files.savePdf, {
      token,
      fileName,
      base64Data,
      estimateId,
    });
    return res?.url || null;
  } catch (err) {
    console.error('Save PDF Error:', extractErrorMessage(err, 'Upload failed'));
    return null;
  }
};

export const uploadImage = async (
  base64Data: string,
  _spreadsheetId: string,
  fileName: string = 'image.jpg'
): Promise<string | null> => {
  try {
    const token = getSessionToken();
    const res = await convexClient.action(api.files.uploadImage, {
      token,
      base64Data,
      fileName,
    });
    return res?.url || null;
  } catch (err) {
    console.error('Upload Image Error:', extractErrorMessage(err, 'Upload failed'));
    return null;
  }
};
