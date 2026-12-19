import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileDown,
  HardHat,
  Loader2,
  Package,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  TrendingUp,
  Warehouse,
  X,
} from 'lucide-react';
import { CalculatorState, EstimateRecord } from '../types';
import { BottomSheet } from './estimate/shared/BottomSheet';
import {
  AlertActionType,
  computeActionAlerts,
  computeFinancialOverview,
  computeInventoryOverview,
  computePipelineOverview,
  filterAndSearchJobs,
  formatCurrency,
  formatFoamDemand,
  formatSets,
  formatShortDate,
  getStagePresentation,
  PipelineFilter,
} from './dashboard/dashboardMetrics';

interface DashboardProps {
  state: CalculatorState;
  onEditEstimate: (record: EstimateRecord) => void;
  onDeleteEstimate: (
    id: string,
    e?: React.MouseEvent,
    options?: { skipConfirm?: boolean }
  ) => Promise<boolean> | void;
  onNewEstimate: () => void;
  onMarkPaid?: (id: string) => void;
  initialFilter?: 'all' | 'work_orders' | 'invoices';
  onGoToWarehouse: () => void;
  onGoToMaterialOrder?: () => void;
  onViewInvoice?: (record: EstimateRecord) => Promise<void> | void;
  onSync: () => void;
  syncStatus?: 'idle' | 'syncing' | 'error' | 'success' | 'pending';
}

export const Dashboard: React.FC<DashboardProps> = ({
  state,
  onEditEstimate,
  onDeleteEstimate,
  onNewEstimate,
  initialFilter = 'all',
  onGoToWarehouse,
  onGoToMaterialOrder,
  onViewInvoice,
  onSync,
  syncStatus = 'idle',
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'financials'>('overview');
  const [pipelineFilter, setPipelineFilter] = useState<PipelineFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingDeleteJob, setPendingDeleteJob] = useState<EstimateRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [downloadingInvoiceId, setDownloadingInvoiceId] = useState<string | null>(null);

  const pipelineSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (initialFilter === 'work_orders') setPipelineFilter('work_orders');
    else if (initialFilter === 'invoices') setPipelineFilter('invoices');
    else setPipelineFilter('all');
  }, [initialFilter]);

  const inventory = useMemo(() => computeInventoryOverview(state), [state]);
  const pipeline = useMemo(
    () => computePipelineOverview(state.savedEstimates || []),
    [state.savedEstimates]
  );
  const alerts = useMemo(
    () => computeActionAlerts(inventory, pipeline),
    [inventory, pipeline]
  );
  const filteredJobs = useMemo(
    () => filterAndSearchJobs(state.savedEstimates || [], pipelineFilter, searchQuery),
    [state.savedEstimates, pipelineFilter, searchQuery]
  );
  const financials = useMemo(() => computeFinancialOverview(state), [state]);

  const filteredValueTotal = useMemo(
    () => filteredJobs.reduce((sum, job) => sum + (Number(job.totalValue) || 0), 0),
    [filteredJobs]
  );

  const isSyncing = syncStatus === 'syncing';
  const showInitialSkeleton = isSyncing && pipeline.nonArchivedCount === 0;

  const handleOpenRestock = () => {
    if (onGoToMaterialOrder) {
      onGoToMaterialOrder();
    } else {
      onGoToWarehouse();
    }
  };

  const scrollToPipeline = () => {
    requestAnimationFrame(() => {
      pipelineSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const handleAlertAction = (action: AlertActionType) => {
    if (action === 'restock') {
      handleOpenRestock();
      return;
    }
    if (action === 'warehouse') {
      onGoToWarehouse();
      return;
    }
    if (action === 'filter_review') {
      setActiveTab('overview');
      setPipelineFilter('review');
      setSearchQuery('');
      scrollToPipeline();
      return;
    }
    if (action === 'filter_invoices') {
      setActiveTab('overview');
      setPipelineFilter('invoices');
      setSearchQuery('');
      scrollToPipeline();
    }
  };

  const handleInvoicePdfClick = async (job: EstimateRecord, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onViewInvoice || downloadingInvoiceId === job.id) return;
    setDownloadingInvoiceId(job.id);
    try {
      await onViewInvoice(job);
    } finally {
      setDownloadingInvoiceId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDeleteJob || isDeleting) return;
    setIsDeleting(true);
    try {
      await onDeleteEstimate(pendingDeleteJob.id, undefined, { skipConfirm: true });
      setPendingDeleteJob(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const isWorkOrderCancellation = Boolean(
    pendingDeleteJob &&
      (pendingDeleteJob.status === 'Work Order' ||
        pendingDeleteJob.materialCommitment ||
        pendingDeleteJob.workOrderSheetUrl?.startsWith('convex-wo:')) &&
      pendingDeleteJob.executionStatus !== 'Completed'
  );
  const isDeleteBlockedByProgress = pendingDeleteJob?.executionStatus === 'In Progress';

  const hasActiveFilterOrSearch = pipelineFilter !== 'all' || searchQuery.trim().length > 0;

  const toneTextClass: Record<'neutral' | 'amber' | 'emerald' | 'crimson' | 'blue', string> = {
    neutral: 'text-[#615a53]',
    amber: 'text-[#9a5b00]',
    emerald: 'text-[#157347]',
    crimson: 'text-[#a81a20]',
    blue: 'text-[#1d4ed8]',
  };

  return (
    <div className="dashboard-root space-y-6">
      {/* Top Workspace Header */}
      <header className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between lg:justify-start lg:gap-6">
          <div className="flex items-center justify-between gap-3">
            <h1 className="flex items-center gap-3 text-[28px] sm:text-[34px] font-bold tracking-[-0.03em] leading-[1.1] text-[#141211]">
              <span
                aria-hidden="true"
                className="inline-block w-[5px] h-[1.05em] -skew-x-12 bg-[#E60012] shrink-0"
              />
              <span>Dashboard</span>
            </h1>

            {/* Mobile compact refresh button aligned opposite title */}
            <button
              type="button"
              onClick={onSync}
              disabled={isSyncing}
              aria-label="Refresh dashboard data"
              className="sm:hidden min-h-[48px] min-w-[48px] px-3 rounded-[10px] border border-[#dfd9d0] bg-white text-[#141211] hover:bg-[#ebe4d9] active:scale-[0.98] inline-flex items-center justify-center gap-1.5 text-sm font-semibold transition-all"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>Sync</span>
            </button>
          </div>

          {/* Primary / Secondary View Switch: Operations | Profit & loss */}
          <div
            role="tablist"
            aria-label="Dashboard sections"
            className="grid grid-cols-2 sm:inline-grid p-1 rounded-[12px] bg-[#ebe4d9] border border-[#dfd9d0] shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'overview'}
              onClick={() => setActiveTab('overview')}
              className={`min-h-[44px] px-4 rounded-[9px] text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all ${
                activeTab === 'overview'
                  ? 'bg-[#111113] text-white'
                  : 'text-[#615a53] hover:text-[#141211]'
              }`}
            >
              <HardHat className="w-4 h-4 shrink-0" />
              <span>Operations</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'financials'}
              onClick={() => setActiveTab('financials')}
              className={`min-h-[44px] px-4 rounded-[9px] text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all ${
                activeTab === 'financials'
                  ? 'bg-[#111113] text-white'
                  : 'text-[#615a53] hover:text-[#141211]'
              }`}
            >
              <TrendingUp className="w-4 h-4 shrink-0" />
              <span>Profit &amp; loss</span>
            </button>
          </div>
        </div>

        {/* Right Actions: Refresh (desktop/tablet) + Primary CTA */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onSync}
            disabled={isSyncing}
            className="hidden sm:inline-flex min-h-[48px] px-4 rounded-[10px] border border-[#cfc7bc] bg-white text-[#141211] hover:bg-[#ebe4d9] active:scale-[0.98] items-center justify-center gap-2 text-sm font-semibold whitespace-nowrap transition-all"
          >
            <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? 'Syncing…' : 'Refresh'}</span>
          </button>

          <button
            type="button"
            onClick={onNewEstimate}
            className="w-full sm:w-auto min-h-[52px] px-5 rounded-[10px] bg-[#E60012] hover:bg-[#b4161e] active:scale-[0.98] text-white font-bold text-base inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all"
          >
            <Plus className="w-5 h-5 shrink-0" />
            <span>New estimate</span>
          </button>
        </div>
      </header>

      {/* =================================================================== */}
      {/* TAB 1: OPERATIONS (Alerts -> Chemical & Supply Health -> Pipeline)  */}
      {/* =================================================================== */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* 1. CONDITIONAL ACTION ALERTS STRIP */}
          {alerts.length > 0 && (
            <section aria-labelledby="alerts-heading">
              <div className="bg-white rounded-[16px] border border-[#dfd9d0] overflow-hidden">
                <div className="px-4 sm:px-5 py-3 border-b border-[#dfd9d0] bg-[#faf8f5] flex items-center justify-between gap-3">
                  <h2
                    id="alerts-heading"
                    className="text-sm font-bold text-[#141211] tracking-[-0.01em]"
                  >
                    Needs attention
                  </h2>
                  <span className="text-sm font-semibold text-[#615a53] tabular-nums">
                    {alerts.length} {alerts.length === 1 ? 'item' : 'items'}
                  </span>
                </div>

                <div className="divide-y divide-[#dfd9d0]">
                  {alerts.map((alert) => {
                    const iconColor =
                      alert.severity === 'critical'
                        ? 'text-[#a81a20]'
                        : alert.severity === 'warning'
                        ? 'text-[#a17200]'
                        : 'text-[#141211]';

                    const Icon =
                      alert.action === 'restock'
                        ? AlertTriangle
                        : alert.action === 'warehouse'
                        ? Package
                        : alert.action === 'filter_review'
                        ? CheckCircle2
                        : Receipt;

                    return (
                      <button
                        key={alert.id}
                        type="button"
                        onClick={() => handleAlertAction(alert.action)}
                        className="w-full min-h-[56px] px-4 sm:px-5 py-3 flex items-center justify-between gap-4 text-left hover:bg-[#f4f0e9]/70 active:bg-[#ebe4d9] transition-colors"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <Icon className={`w-5 h-5 mt-0.5 shrink-0 ${iconColor}`} />
                          <div className="min-w-0">
                            <div className="text-[15px] sm:text-base font-bold text-[#141211] leading-snug">
                              {alert.title}
                            </div>
                            <div className="text-sm text-[#615a53] truncate mt-0.5">
                              {alert.detail}
                            </div>
                          </div>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1.5 text-sm font-bold shrink-0 whitespace-nowrap ${
                            alert.severity === 'critical' ? 'text-[#a81a20]' : 'text-[#141211]'
                          }`}
                        >
                          <span>{alert.actionLabel}</span>
                          <ArrowRight className="w-4 h-4" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* 2. INVENTORY & SUPPLY HEALTH BAND (Asymmetric 8 / 4 on Desktop) */}
          <section
            aria-label="Inventory and supply health"
            className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch"
          >
            {/* Left (8 cols): Chemical Readiness Anchor Card */}
            <div className="lg:col-span-8 bg-[#111113] text-white rounded-[16px] p-5 sm:p-6 flex flex-col justify-between gap-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-white tracking-[-0.02em]">
                    Chemical stock
                  </h2>
                  <p className="text-sm text-[#cfc7bc] mt-0.5">
                    On hand compared against active draft estimates
                  </p>
                </div>
                <div className="text-sm text-[#cfc7bc] tabular-nums">
                  Lifetime sprayed:{' '}
                  <strong className="text-white font-semibold">
                    {formatSets(inventory.lifetimeTotal, 1)} sets
                  </strong>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-4 border-t border-white/10">
                {[inventory.openCell, inventory.closedCell].map((chem) => {
                  const statusTone =
                    chem.status === 'shortage'
                      ? 'text-[#fca5a5]'
                      : chem.status === 'low'
                      ? 'text-[#f6c453]'
                      : 'text-[#6ee7b7]';

                  const barTone =
                    chem.status === 'shortage'
                      ? 'bg-[#E60012]'
                      : chem.status === 'low'
                      ? 'bg-[#D4AF37]'
                      : 'bg-[#34d399]';

                  const valueTone =
                    chem.status === 'shortage' ? 'text-[#fca5a5]' : 'text-[#D4AF37]';

                  return (
                    <div key={chem.key} className="space-y-2.5">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-base font-bold text-white">{chem.label}</span>
                        <span className={`text-sm font-semibold ${statusTone}`}>
                          {chem.statusLabel}
                        </span>
                      </div>

                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={`text-3xl font-bold tracking-[-0.03em] tabular-nums ${valueTone}`}
                        >
                          {formatSets(chem.onHand)}
                        </span>
                        <span className="text-sm text-[#cfc7bc] tabular-nums">sets on hand</span>
                      </div>

                      <div
                        className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden"
                        role="progressbar"
                        aria-label={`${chem.label} stock coverage`}
                        aria-valuenow={chem.coveragePercent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${barTone}`}
                          style={{ width: `${chem.coveragePercent}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 text-sm text-[#cfc7bc] tabular-nums">
                        <span>Draft demand: {formatSets(chem.draftDemand, 1)} sets</span>
                        <span>
                          Net:{' '}
                          <strong
                            className={
                              chem.netAfterDrafts < 0 ? 'text-[#fca5a5]' : 'text-white'
                            }
                          >
                            {chem.netAfterDrafts >= 0 ? '+' : ''}
                            {formatSets(chem.netAfterDrafts, 1)}
                          </strong>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-4 border-t border-white/10 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleOpenRestock}
                  className="min-h-[48px] px-4 rounded-[10px] bg-[#D4AF37] hover:bg-[#c19d2e] active:scale-[0.98] text-[#141211] font-bold text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all"
                >
                  <ShoppingCart className="w-4 h-4 shrink-0" />
                  <span>Restock chemicals</span>
                </button>
                <button
                  type="button"
                  onClick={onGoToWarehouse}
                  className="min-h-[48px] px-4 rounded-[10px] bg-white/10 hover:bg-white/15 active:scale-[0.98] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all"
                >
                  <Warehouse className="w-4 h-4 shrink-0" />
                  <span>Manage warehouse</span>
                </button>
              </div>
            </div>

            {/* Right (4 cols): Warehouse Supplies Watchlist */}
            <div className="lg:col-span-4 bg-white rounded-[16px] border border-[#dfd9d0] p-5 sm:p-6 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-lg font-bold text-[#141211] tracking-[-0.02em]">
                    Supplies &amp; prep
                  </h2>
                  <span className="text-sm text-[#615a53] tabular-nums">
                    {inventory.totalSupplyItems} tracked
                  </span>
                </div>

                {inventory.totalSupplyItems === 0 ? (
                  <div className="py-4 space-y-2">
                    <p className="text-sm text-[#615a53] leading-relaxed">
                      No prep or job supplies tracked yet. Add poly sheeting, tape, suits, or
                      nozzles to get low-stock alerts here.
                    </p>
                  </div>
                ) : (
                  <>
                    {inventory.lowSupplyCount === 0 && (
                      <p className="text-sm font-semibold text-[#157347]">
                        All tracked supplies are stocked.
                      </p>
                    )}

                    <ul className="divide-y divide-[#dfd9d0] border-t border-[#dfd9d0]">
                      {inventory.watchlistSupplies.map((item) => {
                        const statusColor =
                          item.status === 'out'
                            ? 'text-[#a81a20]'
                            : item.status === 'short_for_drafts' || item.status === 'low'
                            ? 'text-[#9a5b00]'
                            : 'text-[#615a53]';

                        return (
                          <li
                            key={item.id}
                            className="py-2.5 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="text-[15px] font-semibold text-[#141211] truncate">
                                {item.name}
                              </div>
                              <div className={`text-xs font-semibold mt-0.5 ${statusColor}`}>
                                {item.statusLabel}
                                {item.draftDemand > 0
                                  ? ` · ${item.draftDemand} needed for drafts`
                                  : ''}
                              </div>
                            </div>
                            <span className="text-sm font-bold text-[#141211] tabular-nums shrink-0">
                              {item.onHand} {item.unit}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
              </div>

              <div className="pt-3 border-t border-[#dfd9d0] flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleOpenRestock}
                  className="flex-1 min-h-[48px] px-3.5 rounded-[10px] border border-[#92897f] bg-white hover:bg-[#f4f0e9] active:scale-[0.98] text-[#141211] text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all"
                >
                  <ShoppingCart className="w-4 h-4 shrink-0" />
                  <span>Order stock</span>
                </button>
                <button
                  type="button"
                  onClick={onGoToWarehouse}
                  className="min-h-[48px] px-3.5 rounded-[10px] text-[#a81a20] hover:bg-[#fdf3f3] active:scale-[0.98] text-sm font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-all"
                >
                  <span>All stock</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </section>

          {/* 3. ESTIMATING PIPELINE & ACTIVE JOBS WORKSPACE */}
          <section
            ref={pipelineSectionRef}
            aria-labelledby="pipeline-heading"
            className="space-y-4 scroll-mt-20"
          >
            {/* Pipeline Title & Active Value */}
            <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
              <h2
                id="pipeline-heading"
                className="text-xl font-bold tracking-[-0.02em] text-[#141211]"
              >
                Estimating pipeline
              </h2>
              <p className="text-sm text-[#615a53] tabular-nums">
                Active value:{' '}
                <strong className="text-[#141211] font-bold">
                  {formatCurrency(pipeline.activeTotalValue)}
                </strong>{' '}
                across {pipeline.activeCount} {pipeline.activeCount === 1 ? 'job' : 'jobs'}
              </p>
            </div>

            {/* Stage Filter Strip + Live Search Bar */}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div
                role="group"
                aria-label="Filter jobs by stage"
                className="flex items-center gap-1 p-1 rounded-[12px] bg-[#ebe4d9] border border-[#dfd9d0] overflow-x-auto"
              >
                {pipeline.buckets.map((bucket) => {
                  const active = pipelineFilter === bucket.id;
                  return (
                    <button
                      key={bucket.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setPipelineFilter(bucket.id)}
                      className={`min-h-[44px] px-3.5 rounded-[9px] text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-all ${
                        active
                          ? 'bg-[#111113] text-white'
                          : 'text-[#615a53] hover:text-[#141211]'
                      }`}
                    >
                      <span>{bucket.label}</span>
                      <span
                        className={`text-xs tabular-nums ${
                          active ? 'text-[#D4AF37]' : 'text-[#615a53]'
                        }`}
                      >
                        {bucket.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full lg:w-80 shrink-0">
                <Search
                  aria-hidden="true"
                  className="w-5 h-5 text-[#615a53] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search customer or #invoice"
                  aria-label="Search jobs by customer name, address, or invoice number"
                  autoComplete="off"
                  className="w-full min-h-[48px] pl-11 pr-12 rounded-[10px] border border-[#92897f] bg-white text-base text-[#141211] placeholder:text-[#615a53] outline-none focus:border-[#141211] focus:ring-2 focus:ring-[#a81a20]/20"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-[#615a53] hover:text-[#141211] rounded-[8px]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Pipeline List Panel */}
            <div className="bg-white rounded-[16px] border border-[#dfd9d0] overflow-hidden">
              {hasActiveFilterOrSearch && (
                <div className="px-4 sm:px-5 py-2.5 bg-[#faf8f5] border-b border-[#dfd9d0] flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="text-[#615a53] tabular-nums">
                    Showing <strong className="text-[#141211]">{filteredJobs.length}</strong>{' '}
                    {filteredJobs.length === 1 ? 'job' : 'jobs'} ·{' '}
                    <strong className="text-[#141211]">
                      {formatCurrency(filteredValueTotal)}
                    </strong>
                    {searchQuery.trim() ? ` matching “${searchQuery.trim()}”` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPipelineFilter('all');
                      setSearchQuery('');
                    }}
                    className="min-h-[44px] px-3 -my-1.5 rounded-[8px] text-sm font-bold text-[#a81a20] hover:bg-[#fdf3f3]"
                  >
                    Clear filters
                  </button>
                </div>
              )}

              {/* Loading Skeleton State */}
              {showInitialSkeleton ? (
                <div className="divide-y divide-[#dfd9d0]" aria-busy="true" aria-label="Loading jobs">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className="px-4 sm:px-5 py-4 flex items-center justify-between gap-4 animate-pulse"
                    >
                      <div className="space-y-2 flex-1 max-w-md">
                        <div className="h-4 bg-[#ebe4d9] rounded w-48" />
                        <div className="h-3.5 bg-[#f4f0e9] rounded w-32" />
                      </div>
                      <div className="h-5 bg-[#ebe4d9] rounded w-20" />
                    </div>
                  ))}
                </div>
              ) : pipeline.nonArchivedCount === 0 ? (
                /* Zero-Data Onboarding Empty State */
                <div className="px-6 py-12 text-center space-y-3">
                  <p className="text-lg font-bold text-[#141211]">No estimates yet</p>
                  <p className="text-base text-[#615a53] max-w-md mx-auto">
                    Create your first estimate to track chemical sets needed, dispatch crew work
                    orders, and invoice finished jobs.
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={onNewEstimate}
                      className="min-h-[52px] px-6 rounded-[10px] bg-[#E60012] hover:bg-[#b4161e] active:scale-[0.98] text-white font-bold text-base inline-flex items-center justify-center gap-2 transition-all"
                    >
                      <Plus className="w-5 h-5" />
                      <span>Create first estimate</span>
                    </button>
                  </div>
                </div>
              ) : filteredJobs.length === 0 ? (
                /* Zero-Match Filter/Search Empty State */
                <div className="px-6 py-12 text-center space-y-3">
                  <p className="text-lg font-bold text-[#141211]">No matching jobs</p>
                  <p className="text-sm text-[#615a53] max-w-md mx-auto">
                    {searchQuery.trim()
                      ? `Nothing matched “${searchQuery.trim()}” in this view. Try clearing your search or switching stages.`
                      : 'No jobs are currently in this stage.'}
                  </p>
                  <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setPipelineFilter('all');
                        setSearchQuery('');
                      }}
                      className="min-h-[48px] px-5 rounded-[10px] border border-[#92897f] bg-white hover:bg-[#f4f0e9] text-[#141211] font-bold text-sm"
                    >
                      Clear filters
                    </button>
                    <button
                      type="button"
                      onClick={onNewEstimate}
                      className="min-h-[48px] px-5 rounded-[10px] bg-[#E60012] hover:bg-[#b4161e] text-white font-bold text-sm inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      <span>New estimate</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Desktop Column Header */}
                  <div
                    aria-hidden="true"
                    className="hidden md:grid md:grid-cols-[minmax(0,2.2fr)_minmax(150px,1.15fr)_minmax(130px,0.95fr)_minmax(100px,0.8fr)_132px] gap-4 px-5 py-3 bg-[#faf8f5] border-b border-[#dfd9d0] text-xs font-bold text-[#615a53]"
                  >
                    <span>Customer &amp; job</span>
                    <span>Stage</span>
                    <span>Foam demand</span>
                    <span className="text-right">Value</span>
                    <span className="text-right">Actions</span>
                  </div>

                  {/* Unified Responsive Job Rows (No nested interactive elements) */}
                  <ul className="divide-y divide-[#dfd9d0]">
                    {filteredJobs.map((est) => {
                      const stage = getStagePresentation(est);
                      const foamDemand = formatFoamDemand(est);
                      const locationHint = [est.customer?.city, est.customer?.address]
                        .filter(Boolean)
                        .slice(0, 1)
                        .join('');
                      const isPdfBusy = downloadingInvoiceId === est.id;

                      return (
                        <li
                          key={est.id}
                          className="group hover:bg-[#f4f0e9]/55 transition-colors"
                        >
                          {/* DESKTOP ROW */}
                          <div className="hidden md:grid md:grid-cols-[minmax(0,2.2fr)_minmax(150px,1.15fr)_minmax(130px,0.95fr)_minmax(100px,0.8fr)_132px] gap-4 items-center px-5 py-2.5">
                            <button
                              type="button"
                              onClick={() => onEditEstimate(est)}
                              className="col-span-4 grid grid-cols-[minmax(0,2.2fr)_minmax(150px,1.15fr)_minmax(130px,0.95fr)_minmax(100px,0.8fr)] gap-4 items-center text-left min-h-[52px] -mx-2 px-2 rounded-[10px] focus-visible:outline-[#a81a20]"
                            >
                              <span className="min-w-0 block">
                                <span className="block text-[15px] font-bold text-[#141211] truncate group-hover:text-[#a81a20] transition-colors">
                                  {est.customer?.name || 'Unnamed customer'}
                                </span>
                                <span className="block text-xs text-[#615a53] truncate mt-0.5 tabular-nums">
                                  {formatShortDate(est.date)}
                                  {locationHint ? ` · ${locationHint}` : ''}
                                </span>
                              </span>

                              <span
                                className={`inline-flex items-center gap-1.5 text-sm font-semibold truncate ${toneTextClass[stage.tone]}`}
                              >
                                {est.status === 'Work Order' &&
                                  est.executionStatus === 'Completed' && (
                                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                                  )}
                                {est.status === 'Work Order' &&
                                  est.executionStatus !== 'Completed' && (
                                    <Clock className="w-4 h-4 shrink-0" />
                                  )}
                                <span className="truncate">{stage.label}</span>
                              </span>

                              <span className="text-sm text-[#4a443e] tabular-nums truncate">
                                {foamDemand}
                              </span>

                              <span className="text-right text-[15px] font-bold text-[#141211] tabular-nums">
                                {formatCurrency(est.totalValue)}
                              </span>
                            </button>

                            <div className="flex items-center justify-end gap-1.5">
                              {est.status === 'Invoiced' && onViewInvoice && (
                                <button
                                  type="button"
                                  disabled={isPdfBusy}
                                  onClick={(e) => void handleInvoicePdfClick(est, e)}
                                  aria-label={`Download invoice PDF for ${est.customer?.name || 'job'}`}
                                  className="min-h-[44px] px-3 rounded-[8px] border border-[#dfd9d0] bg-white hover:bg-[#ebe4d9] text-[#141211] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                                >
                                  {isPdfBusy ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <FileDown className="w-3.5 h-3.5" />
                                  )}
                                  <span>PDF</span>
                                </button>
                              )}
                              <button
                                type="button"
                                aria-label={`Delete or cancel ${est.customer?.name || 'job'}`}
                                onClick={() => setPendingDeleteJob(est)}
                                className="min-w-[44px] min-h-[44px] rounded-[8px] text-[#615a53] hover:text-[#a81a20] hover:bg-[#fdf3f3] inline-flex items-center justify-center transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {/* MOBILE RECEIPT-ALIGNED ROW */}
                          <div className="md:hidden flex items-stretch">
                            <button
                              type="button"
                              onClick={() => onEditEstimate(est)}
                              className="flex-1 min-w-0 min-h-[72px] px-4 py-3 text-left active:bg-[#ebe4d9] transition-colors space-y-1"
                            >
                              <div className="flex items-baseline justify-between gap-3">
                                <span className="text-base font-bold text-[#141211] truncate">
                                  {est.customer?.name || 'Unnamed customer'}
                                </span>
                                <span className="text-base font-bold text-[#141211] tabular-nums shrink-0">
                                  {formatCurrency(est.totalValue)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 text-sm">
                                <span
                                  className={`font-semibold truncate ${toneTextClass[stage.tone]}`}
                                >
                                  {stage.label}
                                </span>
                                <span className="text-xs text-[#615a53] tabular-nums shrink-0">
                                  {foamDemand !== '—'
                                    ? `${foamDemand} · ${formatShortDate(est.date)}`
                                    : formatShortDate(est.date)}
                                </span>
                              </div>
                            </button>

                            <div className="flex items-center gap-0.5 pr-2 shrink-0 border-l border-[#f0ebe3]">
                              {est.status === 'Invoiced' && onViewInvoice && (
                                <button
                                  type="button"
                                  disabled={isPdfBusy}
                                  onClick={(e) => void handleInvoicePdfClick(est, e)}
                                  aria-label={`Download invoice PDF for ${est.customer?.name || 'job'}`}
                                  className="min-w-[44px] min-h-[44px] rounded-[8px] text-[#141211] hover:bg-[#ebe4d9] inline-flex items-center justify-center"
                                >
                                  {isPdfBusy ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <FileDown className="w-4 h-4" />
                                  )}
                                </button>
                              )}
                              <button
                                type="button"
                                aria-label={`Delete or cancel ${est.customer?.name || 'job'}`}
                                onClick={() => setPendingDeleteJob(est)}
                                className="min-w-[44px] min-h-[44px] rounded-[8px] text-[#615a53] hover:text-[#a81a20] hover:bg-[#fdf3f3] inline-flex items-center justify-center"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </div>
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: PROFIT & LOSS (Unified Warm-Paper / Charcoal Financial View) */}
      {/* =================================================================== */}
      {activeTab === 'financials' && (
        <div className="space-y-6">
          {/* 4-Metric Financial Strip */}
          <section
            aria-label="Financial summary"
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
          >
            <div className="bg-[#111113] text-white rounded-[16px] p-5 flex flex-col justify-between gap-2">
              <span className="text-sm font-semibold text-[#cfc7bc]">Total sold revenue</span>
              <span className="text-3xl font-bold tracking-[-0.03em] tabular-nums text-[#D4AF37]">
                {formatCurrency(financials.totalRevenue)}
              </span>
              <span className="text-xs text-[#cfc7bc] tabular-nums">
                {financials.jobCount} {financials.jobCount === 1 ? 'job' : 'jobs'} (sold &amp;
                paid)
              </span>
            </div>

            <div className="bg-white rounded-[16px] border border-[#dfd9d0] p-5 flex flex-col justify-between gap-2">
              <span className="text-sm font-semibold text-[#615a53]">Est. net profit</span>
              <span
                className={`text-3xl font-bold tracking-[-0.03em] tabular-nums ${
                  financials.netProfit >= 0 ? 'text-[#157347]' : 'text-[#a81a20]'
                }`}
              >
                {formatCurrency(financials.netProfit)}
              </span>
              <span className="text-xs text-[#615a53]">Revenue minus total COGS</span>
            </div>

            <div className="bg-white rounded-[16px] border border-[#dfd9d0] p-5 flex flex-col justify-between gap-2">
              <span className="text-sm font-semibold text-[#615a53]">Gross margin</span>
              <span
                className={`text-3xl font-bold tracking-[-0.03em] tabular-nums ${
                  financials.marginPercent >= 30
                    ? 'text-[#157347]'
                    : financials.marginPercent >= 15
                    ? 'text-[#9a5b00]'
                    : 'text-[#a81a20]'
                }`}
              >
                {financials.marginPercent.toFixed(1)}%
              </span>
              <span className="text-xs text-[#615a53]">Target benchmark: 40%+</span>
            </div>

            <div className="bg-white rounded-[16px] border border-[#dfd9d0] p-5 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-semibold text-[#615a53]">Cost breakdown</span>
                <span className="text-xs font-semibold text-[#615a53] tabular-nums">
                  {formatCurrency(financials.totalCOGS)}
                </span>
              </div>

              <div className="space-y-2 text-xs font-semibold tabular-nums">
                <div className="space-y-1">
                  <div className="flex justify-between text-[#141211]">
                    <span className="text-[#615a53]">Materials</span>
                    <span>{formatCurrency(financials.chemCost)}</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[#ebe4d9] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#E60012]"
                      style={{ width: `${financials.chemSharePercent}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[#141211]">
                    <span className="text-[#615a53]">Labor</span>
                    <span>{formatCurrency(financials.laborCost)}</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[#ebe4d9] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#111113]"
                      style={{ width: `${financials.laborSharePercent}%` }}
                    />
                  </div>
                </div>

                {financials.otherCost > 0 && (
                  <div className="flex justify-between text-[#615a53] pt-0.5">
                    <span>Trip &amp; misc fees</span>
                    <span className="text-[#141211]">{formatCurrency(financials.otherCost)}</span>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Responsive Job Profitability Ledger */}
          <section aria-labelledby="pnl-ledger-heading">
            <div className="bg-white rounded-[16px] border border-[#dfd9d0] overflow-hidden">
              <div className="px-4 sm:px-5 py-4 border-b border-[#dfd9d0] flex items-baseline justify-between gap-3">
                <h2
                  id="pnl-ledger-heading"
                  className="text-lg font-bold text-[#141211] tracking-[-0.02em]"
                >
                  Job profitability
                </h2>
                <span className="text-sm text-[#615a53] tabular-nums">
                  {financials.rows.length} {financials.rows.length === 1 ? 'job' : 'jobs'}
                </span>
              </div>

              {financials.rows.length === 0 ? (
                <div className="px-6 py-12 text-center space-y-3">
                  <p className="text-lg font-bold text-[#141211]">No sold jobs yet</p>
                  <p className="text-sm text-[#615a53] max-w-md mx-auto">
                    Once an estimate is marked sold, invoiced, or paid, its projected and realized
                    profitability appears here.
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('overview')}
                      className="min-h-[48px] px-5 rounded-[10px] border border-[#92897f] bg-white hover:bg-[#f4f0e9] text-[#141211] font-bold text-sm"
                    >
                      Back to operations
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Desktop P&L Column Header */}
                  <div
                    aria-hidden="true"
                    className="hidden md:grid md:grid-cols-[minmax(0,2fr)_110px_110px_110px_115px_85px] gap-4 px-5 py-3 bg-[#faf8f5] border-b border-[#dfd9d0] text-xs font-bold text-[#615a53]"
                  >
                    <span>Job / customer</span>
                    <span>Basis</span>
                    <span className="text-right">Revenue</span>
                    <span className="text-right">COGS</span>
                    <span className="text-right">Net profit</span>
                    <span className="text-right">Margin</span>
                  </div>

                  <ul className="divide-y divide-[#dfd9d0]">
                    {financials.rows.map(({ job, isRealized, revenue, cogs, netProfit, marginPercent }) => {
                      const marginColor =
                        marginPercent >= 40
                          ? 'text-[#157347]'
                          : marginPercent >= 20
                          ? 'text-[#9a5b00]'
                          : 'text-[#a81a20]';

                      return (
                        <li key={job.id} className="hover:bg-[#f4f0e9]/55 transition-colors">
                          {/* Desktop row */}
                          <button
                            type="button"
                            onClick={() => onEditEstimate(job)}
                            className="hidden md:grid md:grid-cols-[minmax(0,2fr)_110px_110px_110px_115px_85px] gap-4 items-center w-full px-5 py-3.5 text-left"
                          >
                            <span className="min-w-0 block">
                              <span className="block text-[15px] font-bold text-[#141211] truncate">
                                {job.customer?.name || 'Unnamed customer'}
                              </span>
                              <span className="block text-xs text-[#615a53] tabular-nums mt-0.5">
                                {job.invoiceNumber
                                  ? `#${job.invoiceNumber}`
                                  : `Job ${job.id.slice(0, 8)}`}{' '}
                                · {formatShortDate(job.date)}
                              </span>
                            </span>

                            <span
                              className={`text-xs font-bold ${
                                isRealized ? 'text-[#157347]' : 'text-[#615a53]'
                              }`}
                            >
                              {isRealized ? 'Realized' : 'Projected'}
                            </span>

                            <span className="text-right text-sm font-semibold text-[#141211] tabular-nums">
                              {formatCurrency(revenue)}
                            </span>

                            <span className="text-right text-sm font-semibold text-[#a81a20] tabular-nums">
                              -{formatCurrency(cogs)}
                            </span>

                            <span
                              className={`text-right text-[15px] font-bold tabular-nums ${
                                netProfit >= 0 ? 'text-[#157347]' : 'text-[#a81a20]'
                              }`}
                            >
                              {formatCurrency(netProfit)}
                            </span>

                            <span className={`text-right text-sm font-bold tabular-nums ${marginColor}`}>
                              {marginPercent.toFixed(1)}%
                            </span>
                          </button>

                          {/* Mobile Receipt Card Row */}
                          <button
                            type="button"
                            onClick={() => onEditEstimate(job)}
                            className="md:hidden w-full px-4 py-3.5 text-left active:bg-[#ebe4d9] space-y-1.5"
                          >
                            <div className="flex items-baseline justify-between gap-3">
                              <span className="text-base font-bold text-[#141211] truncate">
                                {job.customer?.name || 'Unnamed customer'}
                              </span>
                              <span
                                className={`text-base font-bold tabular-nums shrink-0 ${
                                  netProfit >= 0 ? 'text-[#157347]' : 'text-[#a81a20]'
                                }`}
                              >
                                {formatCurrency(netProfit)}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                              <span className="text-[#615a53]">
                                <strong
                                  className={isRealized ? 'text-[#157347]' : 'text-[#615a53]'}
                                >
                                  {isRealized ? 'Realized' : 'Projected'}
                                </strong>{' '}
                                · Rev {formatCurrency(revenue)} · Cost {formatCurrency(cogs)}
                              </span>
                              <span className={`font-bold shrink-0 ${marginColor}`}>
                                {marginPercent.toFixed(1)}%
                              </span>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Safe Destructive Confirmation BottomSheet (Replaces native window.confirm) */}
      <BottomSheet
        open={Boolean(pendingDeleteJob)}
        title={isWorkOrderCancellation ? 'Cancel work order?' : 'Delete job?'}
        subtitle={pendingDeleteJob?.customer?.name || undefined}
        onClose={() => {
          if (!isDeleting) setPendingDeleteJob(null);
        }}
        footer={
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => setPendingDeleteJob(null)}
              className="flex-1 min-h-[52px] px-4 rounded-[10px] border border-[#92897f] bg-white hover:bg-[#f4f0e9] text-[#141211] font-semibold text-base"
            >
              {isDeleteBlockedByProgress ? 'Close' : 'Keep job'}
            </button>
            {!isDeleteBlockedByProgress && (
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="flex-1 min-h-[52px] px-4 rounded-[10px] bg-[#E60012] hover:bg-[#b4161e] active:scale-[0.98] text-white font-bold text-base inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-all"
              >
                {isDeleting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {isDeleting
                    ? 'Removing…'
                    : isWorkOrderCancellation
                    ? 'Cancel work order'
                    : 'Delete job'}
                </span>
              </button>
            )}
          </div>
        }
      >
        <div className="space-y-3 text-base text-[#4a443e] leading-relaxed">
          {isDeleteBlockedByProgress ? (
            <div className="p-4 rounded-[12px] bg-[#fff8e6] border border-[#e3c26b] text-[#5c4300] text-sm font-medium">
              This work order is currently marked <strong>In Progress</strong> by a crew member.
              Complete the job with actual chemical usage before removing it.
            </div>
          ) : isWorkOrderCancellation ? (
            <p>
              Canceling this work order removes it from the active pipeline and{' '}
              <strong className="text-[#141211]">
                returns its committed foam sets and warehouse supplies to stock
              </strong>
              .
            </p>
          ) : (
            <p>
              This permanently removes the record from your pipeline. Any previously recorded crew
              material usage remains in inventory history.
            </p>
          )}
        </div>
      </BottomSheet>
    </div>
  );
};
