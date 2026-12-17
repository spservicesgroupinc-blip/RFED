import type { UserSession, WorkosIdentitySummary } from '../types';

interface ServerSessionResponse {
  authenticated: boolean;
  accessToken?: string;
  expiresAt?: number;
  user?: WorkosIdentitySummary;
}

const JWT_EXPIRY_BUFFER_MS = 45 * 1000;

/**
 * Strictly in-memory session and short-lived WorkOS JWT store.
 * Persistent sessions are managed exclusively by the Express BFF HttpOnly cookie
 * backed by rotating refresh tokens in Convex — NEVER in localStorage or sessionStorage.
 */
let activeSession: UserSession | null = null;
let cachedAccessToken: string | null = null;
let cachedAccessTokenExpiresAt = 0;
let cachedWorkosUser: WorkosIdentitySummary | null = null;
let inFlightTokenFetch: Promise<ServerSessionResponse> | null = null;

export function getActiveSession(): UserSession | null {
  return activeSession;
}

export function setActiveSession(session: UserSession | null): void {
  activeSession = session;
}

export function getCachedWorkosUser(): WorkosIdentitySummary | null {
  return cachedWorkosUser;
}

export function clearTokenCache(): void {
  cachedAccessToken = null;
  cachedAccessTokenExpiresAt = 0;
  cachedWorkosUser = null;
}

export function clearActiveSession(): void {
  activeSession = null;
  clearTokenCache();
  try {
    localStorage.removeItem('foamProSession');
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

/**
 * Generates an isolated offline cache key scoped to company + role + individual WorkOS user.
 * Prevents cross-role or cross-account leakage on shared shop devices.
 */
export function getScopedOfflineCacheKey(session: UserSession): string {
  const company = (session.spreadsheetId || 'unknown').replace(/[^a-zA-Z0-9_-]/g, '');
  const role = session.role === 'admin' ? 'admin' : 'crew';
  const user = (session.userId || 'unknown').replace(/[^a-zA-Z0-9_-]/g, '');
  return `rfe_cache_v2_${company}_${role}_${user}`;
}

/**
 * Removes legacy shared username-based offline caches (`foamProState_*`)
 * so old admin financial caches can never be read by crew sessions.
 */
export function purgeLegacyOfflineCaches(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith('foamProState_') || k === 'foamProSession')) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage access errors
  }
}

async function fetchServerAuthState(
  endpoint: '/api/auth/session' | '/api/auth/token',
  forceRefresh: boolean
): Promise<ServerSessionResponse> {
  if (!forceRefresh && inFlightTokenFetch) {
    return inFlightTokenFetch;
  }

  const reqPromise = (async (): Promise<ServerSessionResponse> => {
    try {
      const url = forceRefresh ? `${endpoint}?force=1` : endpoint;
      const resp = await fetch(url, {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      if (!resp.ok) {
        clearTokenCache();
        return { authenticated: false };
      }
      const data = (await resp.json()) as ServerSessionResponse;
      if (data?.authenticated && data.accessToken && data.user) {
        cachedAccessToken = data.accessToken;
        cachedAccessTokenExpiresAt =
          typeof data.expiresAt === 'number'
            ? data.expiresAt
            : Date.now() + 4 * 60 * 1000;
        cachedWorkosUser = data.user;
        return data;
      }
      clearTokenCache();
      return { authenticated: false };
    } catch {
      return { authenticated: false };
    } finally {
      if (inFlightTokenFetch === reqPromise) {
        inFlightTokenFetch = null;
      }
    }
  })();

  if (!forceRefresh) {
    inFlightTokenFetch = reqPromise;
  }
  return reqPromise;
}

export async function restoreServerSession(
  forceRefresh: boolean = false
): Promise<ServerSessionResponse> {
  return fetchServerAuthState('/api/auth/session', forceRefresh);
}

export async function getValidAccessToken(
  forceRefresh: boolean = false
): Promise<string | null> {
  if (
    !forceRefresh &&
    cachedAccessToken &&
    Date.now() + JWT_EXPIRY_BUFFER_MS < cachedAccessTokenExpiresAt
  ) {
    return cachedAccessToken;
  }

  const state = await fetchServerAuthState('/api/auth/token', forceRefresh);
  return state.authenticated && state.accessToken ? state.accessToken : null;
}
