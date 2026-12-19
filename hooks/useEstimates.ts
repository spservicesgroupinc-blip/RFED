
import React from 'react';
import { useCalculator, DEFAULT_STATE } from '../context/CalculatorContext';
import { CalculatorState, EstimateRecord, CalculationResults, CustomerProfile, PurchaseOrder, InvoiceLineItem } from '../types';
import { markJobPaid, type OrderChange } from '../services/api';
import { generateWorkOrderPDF, generateDocumentPDF } from '../utils/pdfGenerator';

export const useEstimates = (pushSnapshot?: (state: CalculatorState, change: OrderChange) => Promise<boolean>) => {
  const { state, dispatch } = useCalculator();
  const { appData, ui, session } = state;

  const loadEstimateForEditing = (record: EstimateRecord) => {
    dispatch({
        type: 'UPDATE_DATA',
        payload: {
            mode: record.inputs.mode,
            length: record.inputs.length,
            width: record.inputs.width,
            wallHeight: record.inputs.wallHeight,
            roofPitch: record.inputs.roofPitch,
            includeGables: record.inputs.includeGables,
            isMetalSurface: record.inputs.isMetalSurface || false,
            additionalAreas: record.inputs.additionalAreas || [],
            wallSettings: record.wallSettings,
            roofSettings: record.roofSettings,
            expenses: { ...record.expenses, laborRate: record.expenses?.laborRate ?? appData.costs.laborRate },
            inventory: record.materials.inventory,
            jobEquipment: record.materials.equipment || [],
            customerProfile: record.customer,
            jobNotes: record.notes || '',
            scheduledDate: record.scheduledDate || '',
            invoiceDate: record.invoiceDate || '',
            invoiceNumber: record.invoiceNumber || '',
            paymentTerms: record.paymentTerms || 'Due on Receipt',
            pricingMode: record.pricingMode || 'level_pricing',
            sqFtRates: record.sqFtRates || { wall: 0, roof: 0 }
        }
    });
    dispatch({ type: 'SET_EDITING_ESTIMATE', payload: record.id });
    dispatch({ type: 'SET_VIEW', payload: 'estimate_detail' }); 
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const saveEstimate = async (results: CalculationResults, targetStatus?: EstimateRecord['status'], extraData?: Partial<EstimateRecord>, shouldRedirect: boolean = true) => {
    if (!appData.customerProfile.name) { 
        dispatch({ type: 'SET_NOTIFICATION', payload: { type: 'error', message: 'Customer Name Required to Save' } });
        return null; 
    }

    const estimateId = ui.editingEstimateId || Math.random().toString(36).substr(2, 9);
    const existingRecord = appData.savedEstimates.find(e => e.id === estimateId);
    
    let newStatus: EstimateRecord['status'] = targetStatus || (existingRecord?.status || 'Draft');
    
    let invoiceNumber = appData.invoiceNumber;
    if (!invoiceNumber) {
        invoiceNumber = existingRecord?.invoiceNumber;
        if (newStatus === 'Invoiced' && !invoiceNumber) invoiceNumber = `INV-${Math.floor(Math.random() * 100000)}`;
    }

    const customerId = appData.customerProfile.id || Math.random().toString(36).substr(2, 9);
    const newEstimate: EstimateRecord = {
      id: estimateId,
      customerId,
      date: existingRecord?.date || new Date().toISOString(),
      scheduledDate: appData.scheduledDate,
      invoiceDate: appData.invoiceDate,
      paymentTerms: appData.paymentTerms,
      status: newStatus,
      invoiceNumber: invoiceNumber,
      customer: { ...appData.customerProfile, id: customerId },
      inputs: {
          mode: appData.mode, length: appData.length, width: appData.width, wallHeight: appData.wallHeight,
          roofPitch: appData.roofPitch, includeGables: appData.includeGables, 
          isMetalSurface: appData.isMetalSurface, 
          additionalAreas: appData.additionalAreas
      },
      results: { ...results },
      materials: { openCellSets: results.openCellSets, closedCellSets: results.closedCellSets, inventory: [...appData.inventory], equipment: [...appData.jobEquipment] },
      totalValue:
        extraData?.totalValue !== undefined
          ? extraData.totalValue
          : targetStatus === 'Work Order' && existingRecord?.totalValue
          ? existingRecord.totalValue
          : results.totalCost,
      wallSettings: { ...appData.wallSettings },
      roofSettings: { ...appData.roofSettings },
      expenses: { ...appData.expenses },
      notes: appData.jobNotes,
      pricingMode: appData.pricingMode,
      sqFtRates: appData.sqFtRates,
      showPricing: existingRecord?.showPricing ?? appData.showPricing,
      executionStatus: existingRecord?.executionStatus || 'Not Started',
      materialCommitment: existingRecord?.materialCommitment,
      actuals: existingRecord?.actuals,
      financials: existingRecord?.financials,
      workOrderSheetUrl: newStatus === 'Work Order' ? 'convex-wo:' + estimateId : existingRecord?.workOrderSheetUrl,
      assignedMemberIds: existingRecord?.assignedMemberIds,
      
      // Preserve custom lines and overrides if not provided in extraData
      invoiceLines: extraData?.invoiceLines || existingRecord?.invoiceLines,
      workOrderLines: extraData?.workOrderLines || existingRecord?.workOrderLines,
      estimateLines: extraData?.estimateLines || existingRecord?.estimateLines,
      lineOverrides: extraData?.lineOverrides || existingRecord?.lineOverrides,
      customLines: extraData?.customLines || existingRecord?.customLines,

      ...extraData 
    };

    let updatedEstimates = [...appData.savedEstimates];
    const idx = updatedEstimates.findIndex(e => e.id === estimateId);
    if (idx >= 0) updatedEstimates[idx] = newEstimate;
    else updatedEstimates.unshift(newEstimate);

    const customers = appData.customers.some(c => c.id === customerId)
      ? appData.customers : [...appData.customers, newEstimate.customer];
    const update = { savedEstimates: updatedEstimates, customers, customerProfile: newEstimate.customer };
    if (targetStatus === 'Work Order') {
      // Wait for the server's atomic sale + stock update before showing success.
      if (!await pushSnapshot?.({ ...appData, ...update }, { kind: 'confirm', id: estimateId })) return null;
    } else {
      dispatch({ type: 'UPDATE_DATA', payload: update });
    }
    dispatch({ type: 'SET_EDITING_ESTIMATE', payload: estimateId });

    // Redirect control
    if (shouldRedirect) {
        dispatch({ type: 'SET_VIEW', payload: 'estimate_detail' });
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    const actionLabel = targetStatus === 'Work Order' ? 'Work order saved.' :
                        targetStatus === 'Invoiced' ? 'Invoice Generated' : 
                        targetStatus === 'Paid' ? 'Payment Recorded' : 'Estimate Saved';
    dispatch({ type: 'SET_NOTIFICATION', payload: { type: 'success', message: actionLabel } });

    return newEstimate;
  };

  const handleDeleteEstimate = async (
    id: string,
    e?: React.MouseEvent,
    options?: { skipConfirm?: boolean }
  ): Promise<boolean> => {
    if (e) e.stopPropagation();
    const record = appData.savedEstimates.find(job => job.id === id);
    if (!record || !pushSnapshot) return false;
    if (record.executionStatus === 'In Progress') {
      dispatch({ type: 'SET_NOTIFICATION', payload: { type: 'error', message: 'Finish the job with actual usage before deleting it.' } });
      return false;
    }
    const cancel = (record.status === 'Work Order' || record.materialCommitment || record.workOrderSheetUrl?.startsWith('convex-wo:'))
      && record.executionStatus !== 'Completed';
    if (!options?.skipConfirm) {
      if (!confirm(cancel ? 'Cancel this work order and return its committed materials to inventory?' : 'Delete this job? Recorded usage will remain in inventory history.')) return false;
    }
    const snapshot = { ...appData, savedEstimates: appData.savedEstimates.filter(job => job.id !== id) };
    if (!await pushSnapshot(snapshot, { kind: 'delete', id })) return false;
    if (ui.editingEstimateId === id) {
      dispatch({ type: 'SET_EDITING_ESTIMATE', payload: null });
      dispatch({ type: 'SET_VIEW', payload: 'dashboard' });
    }
    dispatch({ type: 'SET_NOTIFICATION', payload: { type: 'success', message: cancel ? 'Work order canceled and inventory restored.' : 'Job deleted.' } });
    return true;
  };

  const handleMarkPaid = async (id: string) => {
      const estimate = appData.savedEstimates.find(e => e.id === id);
      if (estimate) {
         dispatch({ type: 'SET_NOTIFICATION', payload: { type: 'success', message: 'Processing Payment & P&L...' } });
         dispatch({ type: 'SET_SYNC_STATUS', payload: 'syncing' });
         const result = await markJobPaid(id, session?.spreadsheetId || '');
         if (result.success && result.estimate) {
             const updatedEstimates = appData.savedEstimates.map(e => e.id === id ? result.estimate! : e);
             dispatch({ type: 'UPDATE_DATA', payload: { savedEstimates: updatedEstimates } });
             dispatch({ type: 'SET_NOTIFICATION', payload: { type: 'success', message: 'Paid! Profit Calculated.' } });
             generateDocumentPDF(appData, estimate.results, 'RECEIPT', result.estimate);
         } else {
             dispatch({ type: 'SET_NOTIFICATION', payload: { type: 'error', message: 'Failed to update P&L.' } });
         }
         dispatch({ type: 'SET_SYNC_STATUS', payload: 'idle' });
      }
  };

  const saveCustomer = (customerData: CustomerProfile) => {
    let updatedCustomers = [...appData.customers];
    const existingIndex = updatedCustomers.findIndex(c => c.id === customerData.id);
    if (existingIndex >= 0) updatedCustomers[existingIndex] = customerData;
    else updatedCustomers.push(customerData);
    
    if (appData.customerProfile.id === customerData.id) {
        dispatch({ type: 'UPDATE_DATA', payload: { customers: updatedCustomers, customerProfile: customerData } });
    } else {
        dispatch({ type: 'UPDATE_DATA', payload: { customers: updatedCustomers } });
    }
  };

  const confirmWorkOrder = async (
    results: CalculationResults,
    workOrderLines?: InvoiceLineItem[],
    assignedMemberIds?: string[]
  ) => {
    const record = await saveEstimate(
      results,
      'Work Order',
      { workOrderLines, assignedMemberIds },
      false
    );
    
    if (record) {
        dispatch({ type: 'SET_VIEW', payload: 'dashboard' });
        dispatch({ type: 'SET_NOTIFICATION', payload: { type: 'success', message: 'Work order saved.' } });
        
        // Only print confirmed work orders.
        generateWorkOrderPDF(appData, record!);

    }
  };

  const createPurchaseOrder = async (po: PurchaseOrder) => {
      // Add stock to warehouse
      const newWarehouse = { ...appData.warehouse };
      po.items.forEach(item => {
          if (item.type === 'open_cell') newWarehouse.openCellSets += item.quantity;
          if (item.type === 'closed_cell') newWarehouse.closedCellSets += item.quantity;
          if (item.type === 'inventory' && item.inventoryId) {
              const invItem = newWarehouse.items.find(i => i.id === item.inventoryId);
              if (invItem) invItem.quantity += item.quantity;
          }
      });

      const updatedPOs = [...(appData.purchaseOrders || []), po];
      
      dispatch({ type: 'UPDATE_DATA', payload: { warehouse: newWarehouse, purchaseOrders: updatedPOs } });
      dispatch({ type: 'SET_NOTIFICATION', payload: { type: 'success', message: 'Order added. Waiting for cloud sync.' } });
      dispatch({ type: 'SET_VIEW', payload: 'warehouse' });
      
  };

  return {
    loadEstimateForEditing,
    saveEstimate,
    handleDeleteEstimate,
    handleMarkPaid,
    saveCustomer,
    confirmWorkOrder,
    createPurchaseOrder
  };
};
