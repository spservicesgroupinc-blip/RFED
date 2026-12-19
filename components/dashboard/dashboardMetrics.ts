import { CalculatorState, EstimateRecord } from '../../types';

export type PipelineFilter =
  | 'all'
  | 'drafts'
  | 'work_orders'
  | 'review'
  | 'invoices'
  | 'paid';

export type AlertSeverity = 'critical' | 'warning' | 'info';

export type AlertActionType =
  | 'restock'
  | 'warehouse'
  | 'filter_review'
  | 'filter_invoices';

export interface DashboardAlert {
  id: string;
  severity: AlertSeverity;
  title: string;
  detail: string;
  actionLabel: string;
  action: AlertActionType;
}

export interface ChemicalReadiness {
  key: 'open_cell' | 'closed_cell';
  label: string;
  shortLabel: string;
  onHand: number;
  draftDemand: number;
  shortage: number;
  netAfterDrafts: number;
  status: 'shortage' | 'low' | 'healthy';
  statusLabel: string;
  coveragePercent: number;
}

export interface SupplyWatchItem {
  id: string;
  name: string;
  unit: string;
  onHand: number;
  draftDemand: number;
  status: 'out' | 'short_for_drafts' | 'low' | 'ok';
  statusLabel: string;
}

export interface InventoryOverview {
  openCell: ChemicalReadiness;
  closedCell: ChemicalReadiness;
  hasChemicalShortage: boolean;
  hasDraftDeficit: boolean;
  lifetimeOpenCell: number;
  lifetimeClosedCell: number;
  lifetimeTotal: number;
  totalSupplyItems: number;
  watchlistSupplies: SupplyWatchItem[];
  lowSupplyCount: number;
  outSupplyCount: number;
}

export interface PipelineBucket {
  id: PipelineFilter;
  label: string;
  count: number;
  value: number;
}

export interface PipelineOverview {
  buckets: PipelineBucket[];
  activeTotalValue: number;
  activeCount: number;
  reviewNeededCount: number;
  unpaidInvoicesCount: number;
  unpaidInvoicesValue: number;
  nonArchivedCount: number;
}

export interface FinancialJobRow {
  job: EstimateRecord;
  isRealized: boolean;
  revenue: number;
  cogs: number;
  netProfit: number;
  marginPercent: number;
}

export interface FinancialOverview {
  totalRevenue: number;
  totalCOGS: number;
  netProfit: number;
  marginPercent: number;
  chemCost: number;
  laborCost: number;
  otherCost: number;
  chemSharePercent: number;
  laborSharePercent: number;
  otherSharePercent: number;
  jobCount: number;
  rows: FinancialJobRow[];
}

const LOW_SUPPLY_THRESHOLD = 2;
const LOW_CHEMICAL_BUFFER = 2;

export function formatCurrency(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatSets(value: number, digits = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toFixed(digits);
}

export function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function buildChemicalReadiness(
  key: 'open_cell' | 'closed_cell',
  label: string,
  shortLabel: string,
  onHandRaw: number,
  draftDemandRaw: number
): ChemicalReadiness {
  const onHand = Number.isFinite(onHandRaw) ? onHandRaw : 0;
  const draftDemand = Number.isFinite(draftDemandRaw) ? Math.max(0, draftDemandRaw) : 0;
  const shortage = onHand < 0 ? Math.abs(onHand) : 0;
  const netAfterDrafts = onHand - draftDemand;

  let status: ChemicalReadiness['status'] = 'healthy';
  let statusLabel = 'Covered';

  if (shortage > 0) {
    status = 'shortage';
    statusLabel = `Short ${formatSets(shortage)} sets`;
  } else if (draftDemand > 0 && netAfterDrafts < 0) {
    status = 'low';
    statusLabel = `Need +${formatSets(Math.abs(netAfterDrafts))} for drafts`;
  } else if (onHand <= LOW_CHEMICAL_BUFFER) {
    status = 'low';
    statusLabel = onHand === 0 ? 'Out of stock' : 'Low buffer';
  }

  let coveragePercent = 100;
  if (onHand <= 0) {
    coveragePercent = 0;
  } else if (draftDemand > 0) {
    coveragePercent = Math.min(100, Math.max(6, Math.round((onHand / draftDemand) * 100)));
  } else if (onHand <= LOW_CHEMICAL_BUFFER) {
    coveragePercent = Math.min(100, Math.round((onHand / (LOW_CHEMICAL_BUFFER * 3)) * 100));
  }

  return {
    key,
    label,
    shortLabel,
    onHand,
    draftDemand,
    shortage,
    netAfterDrafts,
    status,
    statusLabel,
    coveragePercent,
  };
}

export function computeInventoryOverview(state: CalculatorState): InventoryOverview {
  const estimates = (state.savedEstimates || []).filter(Boolean);
  const warehouseItems = (state.warehouse?.items || []).filter(Boolean);

  let draftOc = 0;
  let draftCc = 0;
  const supplyDemandById = new Map<string, number>();
  const supplyDemandByName = new Map<string, number>();

  for (const est of estimates) {
    if (est.status !== 'Draft') continue;
    draftOc += Number(est.results?.openCellSets) || 0;
    draftCc += Number(est.results?.closedCellSets) || 0;

    for (const item of est.materials?.inventory || []) {
      const qty = Number(item.quantity) || 0;
      if (qty <= 0) continue;
      if (item.warehouseItemId) {
        supplyDemandById.set(
          item.warehouseItemId,
          (supplyDemandById.get(item.warehouseItemId) || 0) + qty
        );
      } else if (item.name?.trim()) {
        const key = item.name.trim().toLowerCase();
        supplyDemandByName.set(key, (supplyDemandByName.get(key) || 0) + qty);
      }
    }
  }

  const openCell = buildChemicalReadiness(
    'open_cell',
    'Open cell',
    'OC',
    state.warehouse?.openCellSets ?? 0,
    draftOc
  );
  const closedCell = buildChemicalReadiness(
    'closed_cell',
    'Closed cell',
    'CC',
    state.warehouse?.closedCellSets ?? 0,
    draftCc
  );

  const scoredSupplies: SupplyWatchItem[] = warehouseItems
    .filter((item) => item.name?.trim())
    .map((item) => {
      const onHand = Number.isFinite(item.quantity) ? item.quantity : 0;
      const draftDemand =
        (supplyDemandById.get(item.id) || 0) +
        (supplyDemandByName.get(item.name.trim().toLowerCase()) || 0);

      let status: SupplyWatchItem['status'] = 'ok';
      let statusLabel = 'In stock';

      if (onHand <= 0) {
        status = 'out';
        statusLabel = 'Out of stock';
      } else if (draftDemand > onHand) {
        status = 'short_for_drafts';
        statusLabel = `Need ${Math.ceil(draftDemand - onHand)} more`;
      } else if (onHand <= LOW_SUPPLY_THRESHOLD) {
        status = 'low';
        statusLabel = 'Low stock';
      }

      return {
        id: item.id,
        name: item.name.trim(),
        unit: item.unit || 'pcs',
        onHand,
        draftDemand,
        status,
        statusLabel,
      };
    });

  const severityOrder: Record<SupplyWatchItem['status'], number> = {
    out: 0,
    short_for_drafts: 1,
    low: 2,
    ok: 3,
  };

  scoredSupplies.sort((a, b) => {
    const diff = severityOrder[a.status] - severityOrder[b.status];
    if (diff !== 0) return diff;
    return a.onHand - b.onHand;
  });

  const outSupplyCount = scoredSupplies.filter((s) => s.status === 'out').length;
  const lowSupplyCount = scoredSupplies.filter(
    (s) => s.status === 'out' || s.status === 'short_for_drafts' || s.status === 'low'
  ).length;

  const lifetimeOpenCell = Number(state.lifetimeUsage?.openCell) || 0;
  const lifetimeClosedCell = Number(state.lifetimeUsage?.closedCell) || 0;

  return {
    openCell,
    closedCell,
    hasChemicalShortage: openCell.shortage > 0 || closedCell.shortage > 0,
    hasDraftDeficit:
      (openCell.draftDemand > 0 && openCell.netAfterDrafts < 0) ||
      (closedCell.draftDemand > 0 && closedCell.netAfterDrafts < 0),
    lifetimeOpenCell,
    lifetimeClosedCell,
    lifetimeTotal: lifetimeOpenCell + lifetimeClosedCell,
    totalSupplyItems: scoredSupplies.length,
    watchlistSupplies: scoredSupplies.slice(0, 4),
    lowSupplyCount,
    outSupplyCount,
  };
}

export function computePipelineOverview(estimates: EstimateRecord[]): PipelineOverview {
  const valid = (estimates || []).filter((e) => e && e.status !== 'Archived');

  let activeCount = 0;
  let activeTotalValue = 0;
  let draftsCount = 0;
  let draftsValue = 0;
  let workOrdersCount = 0;
  let workOrdersValue = 0;
  let reviewCount = 0;
  let reviewValue = 0;
  let invoicesCount = 0;
  let invoicesValue = 0;
  let paidCount = 0;
  let paidValue = 0;

  for (const est of valid) {
    const val = Number(est.totalValue) || 0;
    if (est.status !== 'Paid') {
      activeCount++;
      activeTotalValue += val;
    }

    if (est.status === 'Draft') {
      draftsCount++;
      draftsValue += val;
    } else if (est.status === 'Work Order' && est.executionStatus === 'Completed') {
      reviewCount++;
      reviewValue += val;
    } else if (est.status === 'Work Order') {
      workOrdersCount++;
      workOrdersValue += val;
    } else if (est.status === 'Invoiced') {
      invoicesCount++;
      invoicesValue += val;
    } else if (est.status === 'Paid') {
      paidCount++;
      paidValue += val;
    }
  }

  const buckets: PipelineBucket[] = [
    { id: 'all', label: 'All active', count: activeCount, value: activeTotalValue },
    { id: 'drafts', label: 'Drafts', count: draftsCount, value: draftsValue },
    { id: 'work_orders', label: 'Work orders', count: workOrdersCount, value: workOrdersValue },
    { id: 'review', label: 'Review needed', count: reviewCount, value: reviewValue },
    { id: 'invoices', label: 'Invoiced', count: invoicesCount, value: invoicesValue },
    { id: 'paid', label: 'Paid', count: paidCount, value: paidValue },
  ];

  return {
    buckets,
    activeTotalValue,
    activeCount,
    reviewNeededCount: reviewCount,
    unpaidInvoicesCount: invoicesCount,
    unpaidInvoicesValue: invoicesValue,
    nonArchivedCount: valid.length,
  };
}

export function computeActionAlerts(
  inventory: InventoryOverview,
  pipeline: PipelineOverview
): DashboardAlert[] {
  const alerts: DashboardAlert[] = [];

  if (inventory.hasChemicalShortage) {
    const parts: string[] = [];
    if (inventory.openCell.shortage > 0) {
      parts.push(`Open cell short ${formatSets(inventory.openCell.shortage)} sets`);
    }
    if (inventory.closedCell.shortage > 0) {
      parts.push(`Closed cell short ${formatSets(inventory.closedCell.shortage)} sets`);
    }
    alerts.push({
      id: 'chem-shortage',
      severity: 'critical',
      title: 'Chemical stock shortage',
      detail: parts.join(' · '),
      actionLabel: 'Restock',
      action: 'restock',
    });
  } else if (inventory.hasDraftDeficit) {
    const parts: string[] = [];
    if (inventory.openCell.draftDemand > 0 && inventory.openCell.netAfterDrafts < 0) {
      parts.push(`+${formatSets(Math.abs(inventory.openCell.netAfterDrafts))} OC`);
    }
    if (inventory.closedCell.draftDemand > 0 && inventory.closedCell.netAfterDrafts < 0) {
      parts.push(`+${formatSets(Math.abs(inventory.closedCell.netAfterDrafts))} CC`);
    }
    alerts.push({
      id: 'draft-deficit',
      severity: 'warning',
      title: 'Draft demand exceeds foam on hand',
      detail: `Order ${parts.join(' & ')} sets before confirming pending estimates`,
      actionLabel: 'Order stock',
      action: 'restock',
    });
  }

  if (inventory.lowSupplyCount > 0) {
    const sampleNames = inventory.watchlistSupplies
      .filter((item) => item.status !== 'ok')
      .slice(0, 2)
      .map((item) => item.name)
      .join(', ');
    alerts.push({
      id: 'low-supplies',
      severity: inventory.outSupplyCount > 0 ? 'critical' : 'warning',
      title:
        inventory.outSupplyCount > 0
          ? `${inventory.outSupplyCount} warehouse ${inventory.outSupplyCount === 1 ? 'supply' : 'supplies'} out of stock`
          : `${inventory.lowSupplyCount} warehouse ${inventory.lowSupplyCount === 1 ? 'supply' : 'supplies'} running low`,
      detail: sampleNames
        ? `${sampleNames}${inventory.lowSupplyCount > 2 ? ` + ${inventory.lowSupplyCount - 2} more` : ''}`
        : 'Review prep and job supply levels',
      actionLabel: 'Open stock',
      action: 'warehouse',
    });
  }

  if (pipeline.reviewNeededCount > 0) {
    alerts.push({
      id: 'crew-review',
      severity: 'warning',
      title: `${pipeline.reviewNeededCount} completed ${pipeline.reviewNeededCount === 1 ? 'job' : 'jobs'} ready for review`,
      detail: 'Crew logged actuals — verify usage and generate invoice',
      actionLabel: 'Review jobs',
      action: 'filter_review',
    });
  }

  if (pipeline.unpaidInvoicesCount > 0) {
    alerts.push({
      id: 'unpaid-invoices',
      severity: 'info',
      title: `${pipeline.unpaidInvoicesCount} unpaid ${pipeline.unpaidInvoicesCount === 1 ? 'invoice' : 'invoices'}`,
      detail: `${formatCurrency(pipeline.unpaidInvoicesValue)} awaiting payment collection`,
      actionLabel: 'View invoices',
      action: 'filter_invoices',
    });
  }

  return alerts.slice(0, 4);
}

export function filterAndSearchJobs(
  estimates: EstimateRecord[],
  filter: PipelineFilter,
  searchQuery: string
): EstimateRecord[] {
  const nonArchived = (estimates || []).filter((e) => e && e.status !== 'Archived');
  const trimmed = searchQuery.trim().toLowerCase();

  let stageFiltered: EstimateRecord[];
  if (trimmed && filter === 'all') {
    // When actively searching from "All active", include Paid jobs too so users can find any invoice #
    stageFiltered = nonArchived;
  } else {
    switch (filter) {
      case 'drafts':
        stageFiltered = nonArchived.filter((e) => e.status === 'Draft');
        break;
      case 'work_orders':
        stageFiltered = nonArchived.filter(
          (e) => e.status === 'Work Order' && e.executionStatus !== 'Completed'
        );
        break;
      case 'review':
        stageFiltered = nonArchived.filter(
          (e) => e.status === 'Work Order' && e.executionStatus === 'Completed'
        );
        break;
      case 'invoices':
        stageFiltered = nonArchived.filter((e) => e.status === 'Invoiced');
        break;
      case 'paid':
        stageFiltered = nonArchived.filter((e) => e.status === 'Paid');
        break;
      case 'all':
      default:
        stageFiltered = nonArchived.filter((e) => e.status !== 'Paid');
        break;
    }
  }

  const matched = trimmed
    ? stageFiltered.filter((est) => {
        const cleanQuery = trimmed.replace(/^#/, '');
        const haystack = [
          est.customer?.name,
          est.customer?.address,
          est.customer?.city,
          est.customer?.phone,
          est.invoiceNumber,
          est.notes,
          est.id,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return haystack.includes(cleanQuery);
      })
    : stageFiltered;

  return [...matched].sort((a, b) => {
    const dateA = a.updatedAt || a.date || '';
    const dateB = b.updatedAt || b.date || '';
    return dateB.localeCompare(dateA);
  });
}

export function computeFinancialOverview(state: CalculatorState): FinancialOverview {
  const soldJobs = (state.savedEstimates || []).filter(
    (e) => e && ['Work Order', 'Invoiced', 'Paid'].includes(e.status)
  );

  let totalRevenue = 0;
  let totalCOGS = 0;
  let chemCost = 0;
  let laborCost = 0;

  const rows: FinancialJobRow[] = soldJobs.map((job) => {
    let revenue = 0;
    let cogs = 0;
    let netProfit = 0;
    let marginPercent = 0;
    const isRealized = job.status === 'Paid' && Boolean(job.financials);

    if (isRealized && job.financials) {
      revenue = Number(job.financials.revenue) || 0;
      cogs = Number(job.financials.totalCOGS) || 0;
      netProfit = Number(job.financials.netProfit) || revenue - cogs;
      marginPercent = (Number(job.financials.margin) || 0) * 100;
      chemCost += Number(job.financials.chemicalCost) || 0;
      laborCost += Number(job.financials.laborCost) || 0;
    } else {
      revenue = Number(job.totalValue) || 0;
      const matCost = Number(job.results?.materialCost) || 0;
      const laborHrs =
        Number(job.actuals?.laborHours) || Number(job.expenses?.manHours) || 0;
      const laborRate =
        Number(job.expenses?.laborRate) || Number(state.costs?.laborRate) || 0;
      const lCost = laborHrs * laborRate;
      const misc =
        (Number(job.expenses?.tripCharge) || 0) +
        (Number(job.expenses?.fuelSurcharge) || 0) +
        (Number(job.expenses?.other?.amount) || 0);
      cogs = matCost + lCost + misc;
      netProfit = revenue - cogs;
      marginPercent = revenue > 0 ? (netProfit / revenue) * 100 : 0;
      chemCost += matCost;
      laborCost += lCost;
    }

    totalRevenue += revenue;
    totalCOGS += cogs;

    return {
      job,
      isRealized,
      revenue,
      cogs,
      netProfit,
      marginPercent,
    };
  });

  const netProfit = totalRevenue - totalCOGS;
  const marginPercent = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;
  const otherCost = Math.max(0, totalCOGS - chemCost - laborCost);

  const chemSharePercent =
    totalCOGS > 0 ? Math.min(100, Math.max(0, (chemCost / totalCOGS) * 100)) : 0;
  const laborSharePercent =
    totalCOGS > 0 ? Math.min(100, Math.max(0, (laborCost / totalCOGS) * 100)) : 0;
  const otherSharePercent =
    totalCOGS > 0 ? Math.min(100, Math.max(0, (otherCost / totalCOGS) * 100)) : 0;

  return {
    totalRevenue,
    totalCOGS,
    netProfit,
    marginPercent,
    chemCost,
    laborCost,
    otherCost,
    chemSharePercent,
    laborSharePercent,
    otherSharePercent,
    jobCount: soldJobs.length,
    rows,
  };
}

export function getStagePresentation(est: EstimateRecord): {
  label: string;
  tone: 'neutral' | 'amber' | 'emerald' | 'crimson' | 'blue';
} {
  if (est.status === 'Work Order' && est.executionStatus === 'Completed') {
    return { label: 'Ready for review', tone: 'emerald' };
  }
  if (est.status === 'Work Order' && est.executionStatus === 'In Progress') {
    return { label: 'Spraying now', tone: 'amber' };
  }
  if (est.status === 'Work Order') {
    return {
      label: est.scheduledDate ? `Scheduled ${formatShortDate(est.scheduledDate)}` : 'Work order',
      tone: 'amber',
    };
  }
  if (est.status === 'Invoiced') {
    return {
      label: est.invoiceNumber ? `Invoiced #${est.invoiceNumber}` : 'Invoiced',
      tone: 'blue',
    };
  }
  if (est.status === 'Paid') {
    return { label: 'Paid', tone: 'emerald' };
  }
  return { label: 'Draft estimate', tone: 'neutral' };
}

export function formatFoamDemand(est: EstimateRecord): string {
  const oc = Number(est.results?.openCellSets) || 0;
  const cc = Number(est.results?.closedCellSets) || 0;
  const parts: string[] = [];
  if (oc > 0.01) parts.push(`${oc.toFixed(1)} OC`);
  if (cc > 0.01) parts.push(`${cc.toFixed(1)} CC`);
  return parts.length > 0 ? parts.join(' · ') : '—';
}
