import type { UserSession } from '../types';

/**
 * In-memory session store.
 * Keeps custom bearer session tokens strictly in JS/React memory
 * rather than localStorage or sessionStorage.
 */
let activeSession: UserSession | null = null;

export function getActiveSession(): UserSession | null {
  return activeSession;
}

export function setActiveSession(session: UserSession | null): void {
  activeSession = session;
}

export function clearActiveSession(): void {
  activeSession = null;
  try {
    localStorage.removeItem('foamProSession');
  } catch {
    // Ignore storage access errors in restricted environments
  }
}
