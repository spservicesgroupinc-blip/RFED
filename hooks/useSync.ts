import { useCallback, useEffect, useRef, useState } from 'react';
import { useCalculator, DEFAULT_STATE } from '../context/CalculatorContext';
import { syncUp, syncDown, watchOffice, type OrderChange } from '../services/api';
import {
  clearActiveSession,
  getScopedOfflineCacheKey,
  purgeLegacyOfflineCaches,
} from '../services/sessionStore';
import type { CalculatorState, UserSession } from '../types';

function mergeCloudState(cloudData: Partial<CalculatorState>): CalculatorState {
  const incomingWarehouse = cloudData.warehouse;
  return {
    ...DEFAULT_STATE,
    ...cloudData,
    companyProfile: {
      ...DEFAULT_STATE.companyProfile,
      ...(cloudData.companyProfile || {}),
    },
    warehouse: {
      ...DEFAULT_STATE.warehouse,
      ...(incomingWarehouse || {}),
      items: Array.isArray(incomingWarehouse?.items)
        ? incomingWarehouse.items
        : DEFAULT_STATE.warehouse.items,
    },
    costs: { ...DEFAULT_STATE.costs, ...(cloudData.costs || {}) },
    yields: { ...DEFAULT_STATE.yields, ...(cloudData.yields || {}) },
    expenses: { ...DEFAULT_STATE.expenses, ...(cloudData.expenses || {}) },
    lifetimeUsage: {
      ...DEFAULT_STATE.lifetimeUsage,
      ...(cloudData.lifetimeUsage || {}),
    },
    savedEstimates: Array.isArray(cloudData.savedEstimates)
      ? cloudData.savedEstimates
      : DEFAULT_STATE.savedEstimates,
    customers: Array.isArray(cloudData.customers)
      ? cloudData.customers
      : DEFAULT_STATE.customers,
    equipment: Array.isArray(cloudData.equipment)
      ? cloudData.equipment
      : DEFAULT_STATE.equipment,
  };
}

function writeScopedCache(session: UserSession, serialized: string): void {
  try {
    localStorage.setItem(getScopedOfflineCacheKey(session), serialized);
  } catch {
    // Ignore storage quota errors
  }
}

export const useSync = () => {
  const { state, dispatch } = useCalculator();
  const { session, appData, ui } = state;
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSyncedStateRef = useRef<string>('');
  const hasCloudHydratedRef = useRef<boolean>(false);
  const [cloudLoadError, setCloudLoadError] = useState<string | null>(null);

  const revision = useRef<number | undefined>(undefined);
  const pending = useRef(Promise.resolve());
  const currentSession = useRef(session);
  currentSession.current = session;

  const changingOrder = useRef(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const pushSnapshot = useCallback(async (snapshot: CalculatorState, orderChange?: OrderChange) => {
    if (changingOrder.current) return false;
    if (orderChange) {
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      changingOrder.current = true;
      setSavingOrder(true);
      dispatch({ type: 'SET_SYNC_STATUS', payload: 'syncing' });
    }
    const task = pending.current.then(async () => {
      if (!session?.spreadsheetId || session.role !== 'admin' || session !== currentSession.current ||
          !hasCloudHydratedRef.current || revision.current === undefined) return false;
      try {
        const next = await syncUp(snapshot, session.spreadsheetId, revision.current, orderChange);
        if (currentSession.current !== session) return false;
        revision.current = next.syncRevision;
        if (orderChange) {
          const saved = { ...snapshot, warehouse: next.warehouse ?? snapshot.warehouse };
          lastSyncedStateRef.current = JSON.stringify(saved);
          writeScopedCache(session, lastSyncedStateRef.current);
          dispatch({ type: 'UPDATE_DATA', payload: saved });
          dispatch({ type: 'SET_SYNC_STATUS', payload: 'success' });
        }
        return true;
      } catch (err: any) {
        if (currentSession.current === session) {
          hasCloudHydratedRef.current = false;
          dispatch({ type: 'SET_SYNC_STATUS', payload: 'error' });
          setCloudLoadError(typeof err?.data === 'string' ? err.data :
            'Save could not be confirmed. Copy any unsaved edits before reloading the latest cloud data.');
        }
        return false;
      }
    });
    pending.current = task.then(() => {});
    try {
      return await task;
    } finally {
      if (orderChange) {
        changingOrder.current = false;
        setSavingOrder(false);
      }
    }
  }, [session, dispatch]);

  const commitSnapshot = useCallback(
    async (snapshot: CalculatorState): Promise<{ ok: boolean; error?: string }> => {
      if (changingOrder.current) {
        return { ok: false, error: 'Another save is currently in progress. Please try again.' };
      }
      if (!session?.spreadsheetId || session.role !== 'admin') {
        return { ok: false, error: 'Only administrators can save estimates.' };
      }
      if (!hasCloudHydratedRef.current || revision.current === undefined) {
        return {
          ok: false,
          error: 'Cloud connection is not ready yet. Your draft is saved on this device.',
        };
      }

      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      dispatch({ type: 'SET_SYNC_STATUS', payload: 'syncing' });

      const task = pending.current.then(async (): Promise<{ ok: boolean; error?: string }> => {
        if (
          !session?.spreadsheetId ||
          session !== currentSession.current ||
          !hasCloudHydratedRef.current ||
          revision.current === undefined
        ) {
          return { ok: false, error: 'Workspace session changed. Please retry.' };
        }
        try {
          const next = await syncUp(snapshot, session.spreadsheetId, revision.current);
          if (currentSession.current !== session) {
            return { ok: false, error: 'Session changed during save.' };
          }
          revision.current = next.syncRevision;
          const saved: CalculatorState = {
            ...snapshot,
            warehouse: next.warehouse ?? snapshot.warehouse,
          };
          const serialized = JSON.stringify(saved);
          lastSyncedStateRef.current = serialized;
          writeScopedCache(session, serialized);
          dispatch({ type: 'UPDATE_DATA', payload: saved });
          dispatch({ type: 'SET_SYNC_STATUS', payload: 'success' });
          setTimeout(() => dispatch({ type: 'SET_SYNC_STATUS', payload: 'idle' }), 3000);
          return { ok: true };
        } catch (err: any) {
          const message =
            typeof err?.data === 'string'
              ? err.data
              : err?.message || 'Could not confirm save with Convex. Your draft is safe on this device.';
          if (currentSession.current === session) {
            dispatch({ type: 'SET_SYNC_STATUS', payload: 'error' });
          }
          return { ok: false, error: message };
        }
      });

      pending.current = task.then(() => {});
      return await task;
    },
    [session, dispatch]
  );

  // 1. Clean up legacy caches and reset hydration flag when signed out
  useEffect(() => {
    purgeLegacyOfflineCaches();
    if (!session) {
      hasCloudHydratedRef.current = false;
      lastSyncedStateRef.current = '';
      setCloudLoadError(null);
      clearActiveSession();
      dispatch({ type: 'SET_LOADING', payload: false });
    }
  }, [session, dispatch]);

  // 2. Cloud-first initialization (Convex) — never enables auto-syncUp on failure
  useEffect(() => {
    if (!session) return;

    let cancelled = false;
    hasCloudHydratedRef.current = false;
    setCloudLoadError(null);

    const initializeApp = async () => {
      dispatch({ type: 'SET_LOADING', payload: true });
      dispatch({ type: 'SET_SYNC_STATUS', payload: 'syncing' });

      try {
        const { state: cloudData, syncRevision } = await syncDown(session.spreadsheetId);
        if (cancelled) return;

        const mergedState = mergeCloudState(cloudData);
        const serialized = JSON.stringify(mergedState);

        revision.current = syncRevision;
        hasCloudHydratedRef.current = true;
        lastSyncedStateRef.current = serialized;
        setCloudLoadError(null);

        // Save strictly to company+role+user isolated offline cache
        writeScopedCache(session, serialized);

        dispatch({ type: 'LOAD_DATA', payload: mergedState });
        dispatch({ type: 'SET_INITIALIZED', payload: true });
        dispatch({ type: 'SET_SYNC_STATUS', payload: 'success' });

        setTimeout(() => {
          dispatch({ type: 'SET_SYNC_STATUS', payload: 'idle' });
        }, 3000);
      } catch (err: any) {
        if (cancelled) return;
        console.error('Cloud syncDown failed (blocking auto-syncUp to protect cloud data):', err);

        // CRITICAL SAFETY: keep hasCloudHydratedRef = false so empty or stale local
        // records can NEVER auto-sync over existing cloud customers, inventory, or equipment.
        hasCloudHydratedRef.current = false;
        const message =
          err?.message || 'Unable to load cloud data. Check your connection and retry.';
        setCloudLoadError(message);

        const scopedKey = getScopedOfflineCacheKey(session);
        const localSaved = localStorage.getItem(scopedKey);

        if (localSaved) {
          try {
            const localState = mergeCloudState(JSON.parse(localSaved));
            dispatch({ type: 'LOAD_DATA', payload: localState });
            dispatch({ type: 'SET_INITIALIZED', payload: true });
            dispatch({ type: 'SET_SYNC_STATUS', payload: 'error' });
            dispatch({
              type: 'SET_NOTIFICATION',
              payload: {
                type: 'error',
                message: 'Offline read-only mode: showing last cached copy. Cloud sync paused until reconnected.',
              },
            });
          } catch {
            dispatch({ type: 'LOAD_DATA', payload: DEFAULT_STATE });
            dispatch({ type: 'SET_INITIALIZED', payload: false });
            dispatch({ type: 'SET_SYNC_STATUS', payload: 'error' });
          }
        } else {
          dispatch({ type: 'LOAD_DATA', payload: DEFAULT_STATE });
          dispatch({ type: 'SET_INITIALIZED', payload: false });
          dispatch({ type: 'SET_SYNC_STATUS', payload: 'error' });
          dispatch({
            type: 'SET_NOTIFICATION',
            payload: {
              type: 'error',
              message: 'Could not reach cloud workspace. Cloud writes are paused until you reconnect.',
            },
          });
        }
      } finally {
        if (!cancelled) {
          dispatch({ type: 'SET_LOADING', payload: false });
        }
      }
    };

    initializeApp();

    return () => {
      cancelled = true;
    };
  }, [session?.userId, session?.spreadsheetId, session?.role, dispatch]);

  const [office, setOffice] = useState<{ session: UserSession; data: Partial<CalculatorState>; revision: number }>();
  useEffect(() => {
    if (session?.role !== 'admin' || !ui.isInitialized) return;
    const stop = watchOffice(session.spreadsheetId, (data, next) => {
      if (currentSession.current === session) setOffice({ session, data, revision: next });
    });
    return () => { stop(); setOffice(undefined); };
  }, [session, ui.isInitialized]);

  useEffect(() => {
    if (!session || !office || office.session !== session || ui.isLoading || savingOrder ||
        !hasCloudHydratedRef.current || revision.current === undefined ||
        office.revision <= revision.current || JSON.stringify(appData) !== lastSyncedStateRef.current) return;
    const updated = { ...appData, ...office.data };
    revision.current = office.revision;
    lastSyncedStateRef.current = JSON.stringify(updated);
    writeScopedCache(session, lastSyncedStateRef.current);
    dispatch({ type: 'UPDATE_DATA', payload: updated });
  }, [office, session, appData, ui.isLoading, ui.syncStatus, savingOrder, dispatch]);

  // 3. Auto-sync (Write to Convex Cloud) — strictly gated on confirmed cloud hydration
  useEffect(() => {
    if (ui.isLoading || !ui.isInitialized || !session) return;
    if (session.role === 'crew') return;
    if (!hasCloudHydratedRef.current) return;

    const currentStateStr = JSON.stringify(appData);
    writeScopedCache(session, currentStateStr);

    if (currentStateStr === lastSyncedStateRef.current) return;

    dispatch({ type: 'SET_SYNC_STATUS', payload: 'pending' });
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);

    syncTimerRef.current = setTimeout(async () => {
      if (!hasCloudHydratedRef.current) return;
      dispatch({ type: 'SET_SYNC_STATUS', payload: 'syncing' });

      const success = await pushSnapshot(appData);

      if (success) {
        lastSyncedStateRef.current = currentStateStr;
        dispatch({ type: 'SET_SYNC_STATUS', payload: 'success' });
        setTimeout(() => dispatch({ type: 'SET_SYNC_STATUS', payload: 'idle' }), 3000);
      } else {
        dispatch({ type: 'SET_SYNC_STATUS', payload: 'error' });
      }
    }, 3000);

    return () => {
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    };
  }, [appData, ui.isLoading, ui.isInitialized, session, dispatch]);

  // 4. Force refresh (Pull from Convex Cloud)
  const forceRefresh = useCallback(async () => {
    if (!session) return;
    dispatch({ type: 'SET_SYNC_STATUS', payload: 'syncing' });
    hasCloudHydratedRef.current = false;
    try {
      await pending.current;
      const { state: cloudData, syncRevision } = await syncDown(session.spreadsheetId);
      if (session !== currentSession.current) return;
      const mergedState = mergeCloudState(cloudData);
      const serialized = JSON.stringify(mergedState);

      revision.current = syncRevision;
      hasCloudHydratedRef.current = true;
      lastSyncedStateRef.current = serialized;
      setCloudLoadError(null);
      writeScopedCache(session, serialized);

      dispatch({ type: 'LOAD_DATA', payload: mergedState });
      dispatch({ type: 'SET_INITIALIZED', payload: true });
      dispatch({ type: 'SET_SYNC_STATUS', payload: 'success' });
      setTimeout(() => dispatch({ type: 'SET_SYNC_STATUS', payload: 'idle' }), 3000);
    } catch (err: any) {
      hasCloudHydratedRef.current = false;
      console.error(err);
      setCloudLoadError(err?.message || 'Refresh failed.');
      dispatch({ type: 'SET_SYNC_STATUS', payload: 'error' });
      dispatch({
        type: 'SET_NOTIFICATION',
        payload: { type: 'error', message: 'Could not refresh cloud data. Check your connection.' },
      });
    }
  }, [session, dispatch]);

  // 5. Manual force sync (Push) — blocked if initial cloud load failed
  const handleManualSync = useCallback(async () => {
    if (!session || session.role === 'crew') return;
    if (!hasCloudHydratedRef.current) {
      dispatch({
        type: 'SET_NOTIFICATION',
        payload: {
          type: 'error',
          message: 'Reconnect and reload cloud data before pushing changes.',
        },
      });
      await forceRefresh();
      return;
    }

    dispatch({ type: 'SET_SYNC_STATUS', payload: 'syncing' });

    const success = await pushSnapshot(appData);

    if (success) {
      const serialized = JSON.stringify(appData);
      lastSyncedStateRef.current = serialized;
      writeScopedCache(session, serialized);
      dispatch({ type: 'SET_SYNC_STATUS', payload: 'success' });
      dispatch({
        type: 'SET_NOTIFICATION',
        payload: { type: 'success', message: 'Cloud Sync Complete' },
      });
      setTimeout(() => dispatch({ type: 'SET_SYNC_STATUS', payload: 'idle' }), 3000);
    } else {
      dispatch({ type: 'SET_SYNC_STATUS', payload: 'error' });
      dispatch({
        type: 'SET_NOTIFICATION',
        payload: { type: 'error', message: 'Sync Failed. Check Internet.' },
      });
    }
  }, [session, appData, dispatch, forceRefresh]);

  return {
    savingOrder,
    pushSnapshot,
    commitSnapshot,
    handleManualSync,
    forceRefresh,
    cloudLoadError,
    isCloudHydrated: hasCloudHydratedRef.current,
  };
};
