
import React, { useMemo, useEffect, useState, useCallback } from 'react';
import { Loader2, RefreshCw, AlertTriangle } from 'lucide-react';
import { 
  CustomerProfile,
  EstimateDraft,
  EstimateRecord,
  EstimateStep,
  CalculatorState,
  EquipmentItem,
  InvoiceLineItem,
  UserSession,
  WarehouseItem,
  WorkspaceContextResult
} from '../types';
import { useCalculator, DEFAULT_STATE } from '../context/CalculatorContext';
import { useSync } from '../hooks/useSync';
import { useEstimates } from '../hooks/useEstimates';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { calculateResults } from '../utils/calculatorHelpers';
import {
  createBlankEstimateDraft,
  createDraftFromEstimateRecord,
} from '../utils/estimatePricing';
import {
  findLatestNewEstimateDraft,
  loadEstimateDraft,
} from '../services/estimateDraftStore';
import { generateEstimatePDF, generateDocumentPDF } from '../utils/pdfGenerator';
import {
  logoutUser,
  restoreServerSession,
  getWorkspaceContext,
  ensureLegacyOwnerMembership,
} from '../services/api';
import { clearActiveSession, setActiveSession } from '../services/sessionStore';

import LoginPage from './LoginPage';
import { LandingPage, type EntryMode } from './LandingPage';
import { Layout } from './Layout';
import { EstimateWizard } from './estimate/EstimateWizard';
import { Dashboard } from './Dashboard';
import { Warehouse } from './Warehouse';
import { Customers } from './Customers';
import { Settings } from './Settings';
import { Profile } from './Profile';
import { WorkOrderStage } from './WorkOrderStage';
import { InvoiceStage } from './InvoiceStage';
import { EstimateStage } from './EstimateStage'; // NEW IMPORT
import { CrewDashboard } from './CrewDashboard';
import { MaterialOrder } from './MaterialOrder';
import { MaterialReport } from './MaterialReport';
import { EstimateDetail } from './EstimateDetail';
import { EquipmentTracker } from './EquipmentTracker';
import {
  OfflineIndicator,
  PWAInstallBanner,
  PWAInstallModal,
} from './PWAInstallPrompt';

const SprayFoamCalculator: React.FC = () => {
  const { state, dispatch } = useCalculator();
  const { appData, ui, session } = state;
  const { handleManualSync, forceRefresh, cloudLoadError, savingOrder, pushSnapshot, commitSnapshot } = useSync();
  const { loadEstimateForEditing, saveEstimate, handleDeleteEstimate, handleMarkPaid, saveCustomer, confirmWorkOrder, createPurchaseOrder } = useEstimates(pushSnapshot);

  const [wizardSession, setWizardSession] = useState<{
    key: number;
    initialDraft: EstimateDraft;
    pendingResumeDraft: EstimateDraft | null;
  } | null>(null);

  const [entryMode, setEntryMode] = useState<EntryMode>('admin');
  const [isRestoringAuth, setIsRestoringAuth] = useState(true);
  const [workspaceContext, setWorkspaceContext] = useState<WorkspaceContextResult | null>(null);
  const [pendingInviteToken, setPendingInviteToken] = useState<string | null>(() => {
    try {
      const token = new URLSearchParams(window.location.search).get('invite');
      return token ? token.trim() : null;
    } catch {
      return null;
    }
  });
  const [autoTriggerCustomerModal, setAutoTriggerCustomerModal] = useState(false);
  const [initialDashboardFilter, setInitialDashboardFilter] = useState<'all' | 'work_orders'>('all');

  const handlePwaInstalled = useCallback(() => {
    dispatch({
      type: 'SET_NOTIFICATION',
      payload: { type: 'success', message: 'RFE Foam Pro installed on this device' },
    });
  }, [dispatch]);

  const {
    isIOS,
    isIOSNonSafari,
    canInstall,
    showIOSGuide,
    showBanner,
    triggerInstall,
    closeIOSGuide,
    dismissBanner,
  } = usePWAInstall(handlePwaInstalled);

  const resolveAuthenticatedWorkspace = useCallback(async () => {
    setIsRestoringAuth(true);
    try {
      const serverSession = await restoreServerSession(false);
      if (!serverSession.authenticated) {
        clearActiveSession();
        setWorkspaceContext(null);
        dispatch({ type: 'SET_SESSION', payload: null });
        return;
      }

      let ctx = await getWorkspaceContext();

      // Transparently migrate existing WorkOS company owner to companyMembers
      if (ctx.status === 'migrate_owner') {
        await ensureLegacyOwnerMembership();
        ctx = await getWorkspaceContext();
      }

      if (ctx.status === 'active') {
        const nextSession: UserSession = {
          userId: ctx.identity.workosUserId,
          memberId: ctx.memberId,
          username: ctx.company.username,
          displayName: ctx.identity.displayName,
          companyName: ctx.company.companyName,
          email: ctx.identity.email,
          emailVerified: ctx.identity.emailVerified,
          spreadsheetId: ctx.company.id,
          role: ctx.role,
          authProvider: 'workos',
        };
        setActiveSession(nextSession);
        setWorkspaceContext(null);
        setPendingInviteToken(null);
        if (window.location.search.includes('invite=')) {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
        dispatch({ type: 'SET_TRIAL_ACCESS', payload: true });
        dispatch({ type: 'SET_SESSION', payload: nextSession });
        return;
      }

      // Signed in to WorkOS, but needs onboarding, email verification, invite acceptance, or revoked notice
      setWorkspaceContext(ctx);
      dispatch({ type: 'SET_TRIAL_ACCESS', payload: true });
      dispatch({ type: 'SET_SESSION', payload: null });
    } catch (err) {
      console.error('Session restore warning:', err);
      clearActiveSession();
      setWorkspaceContext(null);
      dispatch({ type: 'SET_SESSION', payload: null });
    } finally {
      setIsRestoringAuth(false);
    }
  }, [dispatch]);

  // Restore persistent HttpOnly WorkOS + Convex session automatically on page load / refresh
  useEffect(() => {
    if (pendingInviteToken) {
      setEntryMode('crew');
      dispatch({ type: 'SET_TRIAL_ACCESS', payload: true });
    }
    void resolveAuthenticatedWorkspace();
  }, [resolveAuthenticatedWorkspace, pendingInviteToken, dispatch]);

  // PWA installation events & iOS Home Screen guidance are managed by usePWAInstall()

  // Unified entry point for all estimating flows (New, Customer preselected, PWA shortcut, Edit section)
  const openEstimateWizard = useCallback(
    (
      options:
        | { mode: 'new'; preselectedCustomer?: CustomerProfile | null; skipResumePrompt?: boolean }
        | { mode: 'edit'; record: EstimateRecord; step?: EstimateStep }
    ) => {
      if (options.mode === 'edit') {
        const recovered = loadEstimateDraft(session, options.record.id);
        const baseDraft = createDraftFromEstimateRecord(
          options.record,
          appData,
          options.step || 'review'
        );
        const initialDraft: EstimateDraft = recovered
          ? { ...recovered, step: options.step || recovered.step }
          : baseDraft;
        dispatch({ type: 'SET_EDITING_ESTIMATE', payload: options.record.id });
        setWizardSession({
          key: Date.now(),
          initialDraft,
          pendingResumeDraft: null,
        });
        dispatch({ type: 'SET_VIEW', payload: 'calculator' });
        window.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }

      const preselected = options.preselectedCustomer || null;
      const unfinished =
        !options.skipResumePrompt && !preselected
          ? findLatestNewEstimateDraft(session)
          : null;
      const initialDraft = createBlankEstimateDraft(appData, preselected);
      dispatch({ type: 'SET_EDITING_ESTIMATE', payload: null });
      setWizardSession({
        key: Date.now(),
        initialDraft,
        pendingResumeDraft: unfinished,
      });
      dispatch({ type: 'SET_VIEW', payload: 'calculator' });
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [appData, dispatch, session]
  );

  const handlePersistWizardEstimate = useCallback(
    async (
      record: EstimateRecord,
      options: {
        newCustomer?: CustomerProfile | null;
        newWarehouseItems?: WarehouseItem[];
      }
    ): Promise<{ ok: boolean; error?: string; savedRecord?: EstimateRecord }> => {
      const existingIdx = appData.savedEstimates.findIndex((e) => e.id === record.id);
      const updatedEstimates =
        existingIdx >= 0
          ? appData.savedEstimates.map((e, i) => (i === existingIdx ? record : e))
          : [record, ...appData.savedEstimates];

      const updatedCustomers =
        options.newCustomer && !appData.customers.some((c) => c.id === options.newCustomer!.id)
          ? [...appData.customers, options.newCustomer]
          : appData.customers;

      const currentWarehouseItems = appData.warehouse?.items || [];
      const existingWhIds = new Set(currentWarehouseItems.map((w) => w.id));
      const addedWhItems = (options.newWarehouseItems || []).filter(
        (w) => !existingWhIds.has(w.id)
      );
      const updatedWarehouse =
        addedWhItems.length > 0
          ? {
              ...(appData.warehouse || DEFAULT_STATE.warehouse),
              items: [...currentWarehouseItems, ...addedWhItems],
            }
          : appData.warehouse || DEFAULT_STATE.warehouse;

      const snapshot: CalculatorState = {
        ...appData,
        savedEstimates: updatedEstimates,
        customers: updatedCustomers,
        warehouse: updatedWarehouse,
      };

      const result = await commitSnapshot(snapshot);
      if (!result.ok) {
        return { ok: false, error: result.error };
      }

      dispatch({ type: 'SET_EDITING_ESTIMATE', payload: record.id });
      dispatch({
        type: 'SET_NOTIFICATION',
        payload: { type: 'success', message: 'Estimate saved' },
      });
      return { ok: true, savedRecord: record };
    },
    [appData, commitSnapshot, dispatch]
  );

  // Handle PWA Shortcuts and Deep Links
  useEffect(() => {
    if (session && ui.isInitialized) {
        const params = new URLSearchParams(window.location.search);
        const action = params.get('action');
        if (action === 'new_estimate') {
            openEstimateWizard({ mode: 'new' });
            window.history.replaceState({}, document.title, window.location.pathname);
        } else if (action === 'warehouse') {
            dispatch({ type: 'SET_VIEW', payload: 'warehouse' });
            window.history.replaceState({}, document.title, window.location.pathname);
        }
    }
  }, [session, ui.isInitialized, openEstimateWizard, dispatch]);

  const handleInstallApp = () => {
    void triggerInstall();
  };

  const results = useMemo(() => calculateResults(appData), [appData]);

  const handleLogout = async () => {
    try {
      await logoutUser();
    } catch {
      dispatch({ type: 'SET_NOTIFICATION', payload: { type: 'error', message: 'Sign-out failed. Check your connection and retry.' } });
      return;
    }
    setWorkspaceContext(null);
    dispatch({ type: 'LOGOUT' });
  };

  const resetCalculator = () => {
    dispatch({ type: 'RESET_CALCULATOR' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleInputChange = (field: keyof CalculatorState, value: any) => {
    dispatch({ type: 'UPDATE_DATA', payload: { [field]: value } });
  };

  const handleSettingsChange = (category: 'wallSettings' | 'roofSettings', field: string, value: any) => {
    dispatch({ type: 'UPDATE_NESTED_DATA', category, field, value });
  };

  const handleProfileChange = (field: keyof typeof appData.companyProfile, value: string) => {
    dispatch({ 
        type: 'UPDATE_DATA', 
        payload: { companyProfile: { ...appData.companyProfile, [field]: value } } 
    });
  };

  const handleWarehouseStockChange = (field: 'openCellSets' | 'closedCellSets', value: number) => {
    dispatch({ 
        type: 'UPDATE_DATA', 
        payload: { warehouse: { ...appData.warehouse, [field]: Math.max(0, value) } } 
    });
  };

  const handleCreateWarehouseItem = (name: string, unit: string, cost: number) => {
      const newItem = {
          id: Math.random().toString(36).substr(2, 9),
          name, unit, unitCost: cost, quantity: 0
      };
      dispatch({ type: 'UPDATE_DATA', payload: { warehouse: { ...appData.warehouse, items: [...appData.warehouse.items, newItem] } } });
      return newItem.id;
  };

  const handleCustomerSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const custId = e.target.value;
    if (custId === 'new') {
        dispatch({ type: 'UPDATE_DATA', payload: { customerProfile: { ...DEFAULT_STATE.customerProfile } } });
    } else {
        const selected = appData.customers.find(c => c.id === custId);
        if (selected) dispatch({ type: 'UPDATE_DATA', payload: { customerProfile: { ...selected } } });
    }
  };

  const archiveCustomer = (id: string) => {
    if (confirm("Archive this customer?")) {
        const updated = appData.customers.map(c => c.id === id ? { ...c, status: 'Archived' as const } : c);
        dispatch({ type: 'UPDATE_DATA', payload: { customers: updated } });
    }
  };

  const updateInventoryItem = (id: string, field: string, value: any) => { 
    const fields = field === 'warehouseItem' ? value : field === 'name' ? { name: value, warehouseItemId: undefined } : { [field]: value };
    const updatedInv = appData.inventory.map(i => i.id === id ? { ...i, ...fields } : i);
    dispatch({ type: 'UPDATE_DATA', payload: { inventory: updatedInv } });
  };

  const addInventoryItem = () => {
      const newItem = { id: Math.random().toString(36).substr(2,9), name: '', quantity: 1, unit: 'pcs' };
      dispatch({ type: 'UPDATE_DATA', payload: { inventory: [...appData.inventory, newItem] } });
  };

  const removeInventoryItem = (id: string) => {
      dispatch({ type: 'UPDATE_DATA', payload: { inventory: appData.inventory.filter(i => i.id !== id) } });
  };

  const updateWarehouseItem = (id: string, field: string, value: any) => {
     const updatedItems = appData.warehouse.items.map(i => i.id === id ? { ...i, [field]: value } : i);
     dispatch({ type: 'UPDATE_DATA', payload: { warehouse: { ...appData.warehouse, items: updatedItems } } });
  };

  const addEquipment = () => {
      const newEq: EquipmentItem = { id: Math.random().toString(36).substr(2,9), name: '', status: 'Available' };
      dispatch({ type: 'UPDATE_DATA', payload: { equipment: [...(appData.equipment || []), newEq] } });
  };
  const removeEquipment = (id: string) => {
      dispatch({ type: 'UPDATE_DATA', payload: { equipment: appData.equipment.filter(e => e.id !== id) } });
  };
  const updateEquipment = (id: string, field: keyof EquipmentItem, value: any) => {
      const updated = appData.equipment.map(e => e.id === id ? { ...e, [field]: value } : e);
      dispatch({ type: 'UPDATE_DATA', payload: { equipment: updated } });
  };

  const handleSaveAndMarkPaid = async (lines: InvoiceLineItem[]) => {
      // Pass lines here to ensure they are saved.
      const totalFromLines = lines.reduce((sum, l) => sum + (Number(l.amount) || 0), 0);

      const savedRecord = await saveEstimate(results, 'Invoiced', {
          invoiceLines: lines,
          totalValue: totalFromLines
      });

      if (savedRecord) {
          const snapshot = {
            ...appData,
            savedEstimates: [savedRecord, ...appData.savedEstimates.filter(e => e.id !== savedRecord.id)]
          };
          if (!(await pushSnapshot(snapshot))) return;
          await handleMarkPaid(savedRecord.id);
      }
  };

  const handleStageWorkOrder = () => {
    if (!appData.customerProfile.name) { 
        dispatch({ type: 'SET_NOTIFICATION', payload: { type: 'error', message: 'Customer Name Required' } });
        return; 
    }
    dispatch({ type: 'SET_VIEW', payload: 'work_order_stage' });
  };

  const handleStageInvoice = () => {
    if (!appData.customerProfile.name) { 
        dispatch({ type: 'SET_NOTIFICATION', payload: { type: 'error', message: 'Customer Name Required' } });
        return; 
    }
    if (!appData.invoiceDate) {
        dispatch({ type: 'UPDATE_DATA', payload: { invoiceDate: new Date().toISOString().split('T')[0] } });
    }
    dispatch({ type: 'SET_VIEW', payload: 'invoice_stage' });
  };

  const handleStageEstimate = () => {
    if (!appData.customerProfile.name) { 
        dispatch({ type: 'SET_NOTIFICATION', payload: { type: 'error', message: 'Customer Name Required' } });
        return; 
    }
    dispatch({ type: 'SET_VIEW', payload: 'estimate_stage' });
  };

  // Called after InvoiceStage saves its lines to the record
  const handleConfirmInvoice = async (record?: EstimateRecord) => {
    const finalRecord = record || appData.savedEstimates.find(e => e.id === ui.editingEstimateId);
    
    if (finalRecord) {
        await generateDocumentPDF(appData, finalRecord.results, 'INVOICE', finalRecord);
        dispatch({ type: 'SET_VIEW', payload: 'dashboard' });
    } else {
        const newRec = await saveEstimate(results, 'Invoiced');
        if (newRec) {
            await generateDocumentPDF(appData, results, 'INVOICE', newRec);
            dispatch({ type: 'SET_VIEW', payload: 'dashboard' });
        }
    }
  };

  // Called after EstimateStage saves its lines
  const handleConfirmEstimate = async (record: EstimateRecord, shouldPrint: boolean) => {
      if (shouldPrint) {
          await generateEstimatePDF(appData, record.results, record);
      }
      dispatch({ type: 'SET_VIEW', payload: 'dashboard' });
  };

  // Called when WorkOrderStage confirms
  const handleConfirmWorkOrder = async (
    customLines: InvoiceLineItem[],
    assignedMemberIds?: string[]
  ) => {
      await confirmWorkOrder(results, customLines, assignedMemberIds);
  };

  const handleQuickAction = (action: 'new_estimate' | 'new_customer' | 'new_invoice') => {
    switch(action) {
      case 'new_customer':
        dispatch({ type: 'SET_VIEW', payload: 'customers' });
        setAutoTriggerCustomerModal(true);
        break;
      case 'new_estimate':
        openEstimateWizard({ mode: 'new' });
        break;
      case 'new_invoice':
        setInitialDashboardFilter('work_orders');
        dispatch({ type: 'SET_VIEW', payload: 'dashboard' });
        dispatch({ type: 'SET_NOTIFICATION', payload: { type: 'success', message: 'Select a sold job to invoice' } });
        break;
    }
  };

  // Helper logic for Dashboard Routing
  const handleEditFromDashboard = (rec: EstimateRecord) => {
      dispatch({ type: 'SET_EDITING_ESTIMATE', payload: rec.id });
      loadEstimateForEditing(rec);
      
      // SMART ROUTING: 
      if (rec.status === 'Work Order' && rec.executionStatus === 'Completed') {
          dispatch({ type: 'SET_VIEW', payload: 'invoice_stage' });
      }
  };

  const pwaChrome = (
    <>
      <OfflineIndicator />
      <PWAInstallModal
        open={showIOSGuide}
        isIOSNonSafari={isIOSNonSafari}
        onClose={closeIOSGuide}
      />
    </>
  );

  if (isRestoringAuth) {
      return (
        <>
          {pwaChrome}
          <div className="flex min-h-[100dvh] items-center justify-center text-slate-600 bg-slate-50">
            <Loader2 className="animate-spin mr-2 w-5 h-5 text-brand" /> Restoring session…
          </div>
        </>
      );
  }

  if (!ui.hasTrialAccess && !session && !workspaceContext) {
      return (
        <>
          {pwaChrome}
          <LandingPage onEnterApp={(mode) => {
            setEntryMode(mode);
            dispatch({ type: 'SET_TRIAL_ACCESS', payload: true });
          }} />
        </>
      );
  }

  if (!session) {
      return (
        <>
          {pwaChrome}
          <LoginPage
            initialMode={entryMode}
            onBack={() => {
              setWorkspaceContext(null);
              dispatch({ type: 'SET_TRIAL_ACCESS', payload: false });
            }}
            onAuthReady={resolveAuthenticatedWorkspace}
            workspaceContext={workspaceContext}
            pendingInviteToken={pendingInviteToken}
            installPrompt={canInstall}
            isIOS={isIOS}
            onInstall={handleInstallApp}
          />
        </>
      );
  }

  if (ui.isLoading) {
      return (
        <>
          {pwaChrome}
          <div className="flex min-h-[100dvh] items-center justify-center text-slate-600 bg-slate-50">
            <Loader2 className="animate-spin mr-2 w-5 h-5 text-brand"/> Opening your workspace…
          </div>
        </>
      );
  }

  if (session.role === 'crew') {
      return (
        <>
          {pwaChrome}
          <CrewDashboard 
            state={appData} 
            session={session}
            onLogout={handleLogout} 
            syncStatus={ui.syncStatus}
            onSync={forceRefresh} 
            installPrompt={canInstall}
            isIOS={isIOS}
            onInstall={handleInstallApp}
          />
        </>
      );
  }

  // Focused mobile-first estimating wizard hides global top/bottom workspace chrome
  if (ui.view === 'calculator') {
      const activeWizard = wizardSession || {
        key: 0,
        initialDraft: createBlankEstimateDraft(appData),
        pendingResumeDraft: findLatestNewEstimateDraft(session),
      };
      return (
        <>
          {pwaChrome}
          <EstimateWizard
            key={activeWizard.key}
            session={session}
            companyState={appData}
            initialDraft={activeWizard.initialDraft}
            pendingResumeDraft={activeWizard.pendingResumeDraft}
            onExit={() => {
              setWizardSession(null);
              dispatch({ type: 'SET_VIEW', payload: 'dashboard' });
            }}
            onPersistEstimate={handlePersistWizardEstimate}
            onDownloadPdf={async (record) => {
              try {
                await generateEstimatePDF(appData, record.results, record);
                return { ok: true };
              } catch (err: any) {
                return { ok: false, error: err?.message || 'PDF download failed.' };
              }
            }}
            onOpenSavedDetail={(record) => {
              setWizardSession(null);
              loadEstimateForEditing(record);
            }}
            onProceedToWorkOrder={(record) => {
              setWizardSession(null);
              loadEstimateForEditing(record);
              dispatch({ type: 'SET_VIEW', payload: 'work_order_stage' });
            }}
          />
        </>
      );
  }

  return (
    <>
    {pwaChrome}
    <Layout 
      userSession={session} 
      view={ui.view} 
      setView={(v) => dispatch({ type: 'SET_VIEW', payload: v })} 
      syncStatus={ui.syncStatus}
      onLogout={handleLogout}
      notification={ui.notification}
      clearNotification={() => dispatch({ type: 'SET_NOTIFICATION', payload: null })}
      onQuickAction={handleQuickAction}
      installPrompt={canInstall}
      isIOS={isIOS}
      onInstall={handleInstallApp}
    >
        <PWAInstallBanner
          visible={showBanner}
          isIOS={isIOS}
          onInstall={handleInstallApp}
          onDismiss={dismissBanner}
        />
        {cloudLoadError && (
            <div
              role="alert"
              className="mb-4 p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 text-sm">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">Cloud sync paused (read-only offline protection):</span>{' '}
                  {cloudLoadError}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void forceRefresh()}
                className="secondary min-h-[44px] px-4 shrink-0"
              >
                <RefreshCw className="w-4 h-4" /> Retry cloud load
              </button>
            </div>
        )}
        <div className="contents" inert={!!cloudLoadError || savingOrder}>

        {ui.view === 'dashboard' && (
            <Dashboard 
                state={appData} 
                onEditEstimate={handleEditFromDashboard}
                onDeleteEstimate={handleDeleteEstimate}
                onNewEstimate={() => openEstimateWizard({ mode: 'new' })}
                onMarkPaid={handleMarkPaid}
                initialFilter={initialDashboardFilter}
                onGoToWarehouse={() => dispatch({ type: 'SET_VIEW', payload: 'warehouse' })}
                onViewInvoice={async (rec) => await generateDocumentPDF(appData, rec.results, 'INVOICE', rec)}
                onSync={forceRefresh}
            />
        )}

        {ui.view === 'estimate_detail' && ui.editingEstimateId && (() => {
            const detailRecord = appData.savedEstimates.find(e => e.id === ui.editingEstimateId);
            if (!detailRecord) {
              return (
                <div className="max-w-xl mx-auto py-12 px-4 text-center space-y-4">
                  <p className="text-base font-semibold text-[#141211]">
                    This estimate could not be opened right now.
                  </p>
                  <button
                    type="button"
                    onClick={() => dispatch({ type: 'SET_VIEW', payload: 'dashboard' })}
                    className="secondary min-h-[48px] px-5 mx-auto"
                  >
                    Back to jobs
                  </button>
                </div>
              );
            }
            return (
              <EstimateDetail 
                  record={detailRecord}
                  results={detailRecord.results || results}
                  companyYields={appData.yields}
                  companyCosts={appData.costs}
                  onBack={() => dispatch({ type: 'SET_VIEW', payload: 'dashboard' })}
                  onEdit={(step) => openEstimateWizard({ mode: 'edit', record: detailRecord, step: step || 'review' })}
                  onGeneratePDF={async () => await generateEstimatePDF(appData, detailRecord.results || results, detailRecord)}
                  onSold={handleStageWorkOrder}
                  onInvoice={handleStageInvoice}
              />
            );
        })()}

        {ui.view === 'work_order_stage' && (
            <WorkOrderStage
                isEdit={appData.savedEstimates.some(e => e.id === ui.editingEstimateId && e.status === 'Work Order')}
                initialCrewIds={appData.savedEstimates.find(e => e.id === ui.editingEstimateId)?.assignedMemberIds}
                state={appData}
                results={results}
                onUpdateState={handleInputChange}
                onCancel={() => dispatch({ type: 'SET_VIEW', payload: ui.editingEstimateId ? 'estimate_detail' : 'dashboard' })}
                onConfirm={handleConfirmWorkOrder} 
            />
        )}

        {ui.view === 'invoice_stage' && (
            <InvoiceStage 
                state={appData}
                results={results}
                currentRecord={appData.savedEstimates.find(e => e.id === ui.editingEstimateId)}
                onUpdateState={handleInputChange}
                onUpdateExpense={(field, val) => dispatch({ type: 'UPDATE_DATA', payload: { expenses: { ...appData.expenses, [field]: val } } })}
                onCancel={() => dispatch({ type: 'SET_VIEW', payload: 'dashboard' })}
                onConfirm={handleConfirmInvoice}
                onMarkPaid={handleMarkPaid}
                onSaveAndMarkPaid={handleSaveAndMarkPaid}
            />
        )}

        {/* NEW: Estimate Stage View */}
        {ui.view === 'estimate_stage' && (
            <EstimateStage 
                state={appData}
                results={results}
                currentRecord={appData.savedEstimates.find(e => e.id === ui.editingEstimateId)}
                onUpdateState={handleInputChange}
                onCancel={() => dispatch({ type: 'SET_VIEW', payload: 'calculator' })}
                onConfirm={handleConfirmEstimate}
            />
        )}

        {ui.view === 'warehouse' && (
            <Warehouse 
                state={appData}
                onStockChange={handleWarehouseStockChange}
                onAddItem={() => dispatch({ type: 'UPDATE_DATA', payload: { warehouse: { ...appData.warehouse, items: [...appData.warehouse.items, { id: Math.random().toString(36).substr(2,9), name: '', quantity: 0, unit: 'pcs', unitCost: 0 }] } } })}
                onRemoveItem={(id) => dispatch({ type: 'UPDATE_DATA', payload: { warehouse: { ...appData.warehouse, items: appData.warehouse.items.filter(i => i.id !== id) } } })}
                onUpdateItem={updateWarehouseItem}
                onFinishSetup={() => dispatch({ type: 'SET_VIEW', payload: 'dashboard' })}
                onViewReport={() => dispatch({ type: 'SET_VIEW', payload: 'material_report' })}
                onViewEquipmentTracker={() => dispatch({ type: 'SET_VIEW', payload: 'equipment_tracker' })}
                onAddEquipment={addEquipment}
                onRemoveEquipment={removeEquipment}
                onUpdateEquipment={updateEquipment}
            />
        )}

        {ui.view === 'material_order' && (
            <MaterialOrder 
                state={appData}
                onCancel={() => dispatch({ type: 'SET_VIEW', payload: 'warehouse' })}
                onSavePO={createPurchaseOrder}
            />
        )}

        {ui.view === 'material_report' && (
            <MaterialReport 
                state={appData}
                onBack={() => dispatch({ type: 'SET_VIEW', payload: 'warehouse' })}
            />
        )}

        {ui.view === 'equipment_tracker' && (
            <EquipmentTracker 
                state={appData}
                onBack={() => dispatch({ type: 'SET_VIEW', payload: 'warehouse' })}
            />
        )}

        {(ui.view === 'customers' || ui.view === 'customer_detail') && (
            <Customers 
                state={appData}
                viewingCustomerId={ui.view === 'customer_detail' ? ui.viewingCustomerId : null}
                onSelectCustomer={(id) => { 
                    dispatch({ type: 'SET_VIEWING_CUSTOMER', payload: id }); 
                    dispatch({ type: 'SET_VIEW', payload: id ? 'customer_detail' : 'customers' }); 
                }}
                onSaveCustomer={saveCustomer}
                onArchiveCustomer={archiveCustomer}
                onStartEstimate={(customer) => { 
                    openEstimateWizard({ mode: 'new', preselectedCustomer: customer });
                }}
                onLoadEstimate={loadEstimateForEditing}
                autoOpen={autoTriggerCustomerModal}
                onAutoOpenComplete={() => setAutoTriggerCustomerModal(false)}
            />
        )}

        {ui.view === 'settings' && (
            <Settings 
                state={appData}
                onUpdateState={(partial) => dispatch({ type: 'UPDATE_DATA', payload: partial })}
                onManualSync={handleManualSync}
                syncStatus={ui.syncStatus}
                onNext={() => {
                   dispatch({ type: 'SET_VIEW', payload: 'warehouse' });
                   dispatch({ type: 'SET_NOTIFICATION', payload: { type: 'success', message: 'Settings Saved. Now update your inventory.' } });
                }}
                username={session?.username}
            />
        )}

        {ui.view === 'profile' && (
            <Profile 
                state={appData}
                onUpdateProfile={handleProfileChange}
                onManualSync={handleManualSync}
                syncStatus={ui.syncStatus}
                username={session?.username} 
                spreadsheetId={session?.spreadsheetId} 
            />
        )}
        </div>
    </Layout>
    </>
  );
};

export default SprayFoamCalculator;
