import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileDown,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { CalculatorState, EstimateRecord } from '../types';
import { BottomSheet } from './estimate/shared/BottomSheet';
import {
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
  const hasStockAttention =
    inventory.hasChemicalShortage || inventory.hasDraftDeficit || inventory.lowSupplyCount > 0;

  const handleOpenRestock = () => {
    if (onGoToMaterialOrder) onGoToMaterialOrder();
    else onGoToWarehouse();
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

  const lowSupplyNames = inventory.watchlistSupplies
    .filter((item) => item.status !== 'ok')
    .slice(0, 2)
    .map((item) => item.name)
    .join(', ');

  return (
    <div className="dashboard-root space-y-8">
      {/* Page Title & Actions */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[28px] sm:text-[32px] font-bold tracking-[-0.03em] leading-[1.15] text-[#1F1E1B]">
            Operations
          </h1>
          <p className="text-sm text-[#8E887D] mt-1 tabular-nums">
            {formatCurrency(pipeline.activeTotalValue)} active across {pipeline.activeCount}{' '}
            {pipeline.activeCount === 1 ? 'job' : 'jobs'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onSync}
            disabled={isSyncing}
            className="min-h-[46px] px-4 rounded-[9px] bg-[#F2EFE9] hover:bg-[#E9E4DB] active:scale-[0.98] text-[#1F1E1B] text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all duration-150"
          >
            <RefreshCw className={`w-4 h-4 text-[#5C5850] ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? 'Syncing…' : 'Refresh'}</span>
          </button>

          <button
            type="button"
            onClick={onNewEstimate}
            className="flex-1 sm:flex-initial min-h-[46px] px-5 rounded-[9px] bg-[#262420] hover:bg-[#3A3731] active:scale-[0.98] text-[#FAF9F6] text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all duration-150"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>New estimate</span>
          </button>
        </div>
      </header>

      {/* Low-Profile Full-Width Stock & Shortage Strip (No black banner) */}
      <section aria-label="Stock readiness">
        <div
          className={`border-y px-4 sm:px-5 py-4 transition-colors ${
            hasStockAttention
              ? 'bg-[#FBF4E4] border-[#EFE0B9] text-[#855800]'
              : 'bg-[#F2EFE9] border-[#E5E0D6] text-[#5C5850]'
          }`}
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6 sm:gap-y-2 min-w-0">
              <div className="flex items-center gap-2 font-semibold text-sm shrink-0">
                {hasStockAttention && (
                  <AlertTriangle className="w-4 h-4 text-[#855800] shrink-0" />
                )}
                <span className={hasStockAttention ? 'text-[#855800]' : 'text-[#1F1E1B]'}>
                  {inventory.hasChemicalShortage
                    ? 'Stock shortage'
                    : inventory.hasDraftDeficit
                    ? 'Draft demand exceeds stock'
                    : inventory.lowSupplyCount > 0
                    ? `${inventory.lowSupplyCount} low ${
                        inventory.lowSupplyCount === 1 ? 'supply' : 'supplies'
                      }`
                    : 'Warehouse stock'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:flex sm:flex-wrap sm:items-center gap-y-2 sm:gap-x-6 text-sm tabular-nums">
                <div className="flex items-baseline justify-between sm:justify-start gap-2">
                  <span className={hasStockAttention ? 'text-[#855800]/80' : 'text-[#8E887D]'}>
                    Open cell
                  </span>
                  <strong
                    className={`font-semibold ${
                      inventory.openCell.shortage > 0
                        ? 'text-[#B83232]'
                        : hasStockAttention
                        ? 'text-[#855800]'
                        : 'text-[#1F1E1B]'
                    }`}
                  >
                    {formatSets(inventory.openCell.onHand)} sets
                  </strong>
                  {inventory.openCell.draftDemand > 0 && (
                    <span className="text-xs opacity-75">
                      ({formatSets(inventory.openCell.draftDemand, 1)} drafts)
                    </span>
                  )}
                </div>

                <div className="flex items-baseline justify-between sm:justify-start gap-2">
                  <span className={hasStockAttention ? 'text-[#855800]/80' : 'text-[#8E887D]'}>
                    Closed cell
                  </span>
                  <strong
                    className={`font-semibold ${
                      inventory.closedCell.shortage > 0
                        ? 'text-[#B83232]'
                        : hasStockAttention
                        ? 'text-[#855800]'
                        : 'text-[#1F1E1B]'
                    }`}
                  >
                    {formatSets(inventory.closedCell.onHand)} sets
                  </strong>
                  {inventory.closedCell.draftDemand > 0 && (
                    <span className="text-xs opacity-75">
                      ({formatSets(inventory.closedCell.draftDemand, 1)} drafts)
                    </span>
                  )}
                </div>

                <div className="flex items-baseline justify-between sm:justify-start gap-2">
                  <span className={hasStockAttention ? 'text-[#855800]/80' : 'text-[#8E887D]'}>
                    Lifetime use
                  </span>
                  <strong className={hasStockAttention ? 'text-[#855800]' : 'text-[#1F1E1B]'}>
                    {formatSets(inventory.lifetimeTotal, 1)} sets
                  </strong>
                </div>

                {inventory.lowSupplyCount > 0 && lowSupplyNames && (
                  <div className="flex items-baseline justify-between sm:justify-start gap-2">
                    <span className="text-[#855800]/80">Low prep</span>
                    <span className="font-medium text-[#855800] truncate">{lowSupplyNames}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-4 shrink-0 border-t border-current/10 pt-3 lg:border-t-0 lg:pt-0">
              <button
                type="button"
                onClick={handleOpenRestock}
                className={`min-h-[44px] px-2 -mx-2 text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-opacity hover:opacity-75 ${
                  hasStockAttention ? 'text-[#855800]' : 'text-[#1F1E1B]'
                }`}
              >
                <span>Restock</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={onGoToWarehouse}
                className={`min-h-[44px] px-2 text-sm font-medium inline-flex items-center gap-1 whitespace-nowrap transition-opacity hover:opacity-75 ${
                  hasStockAttention ? 'text-[#855800]/85' : 'text-[#5C5850]'
                }`}
              >
                <span>Warehouse</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Clean Underline Tabs Separated by 1px Bottom Hairline */}
      <nav
        role="tablist"
        aria-label="Dashboard sections"
        className="flex items-center gap-6 border-b border-[#E5E0D6]"
      >
        {(
          [
            { id: 'overview', label: 'Operations' },
            { id: 'financials', label: 'Profit & loss' },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`relative min-h-[44px] pb-3 pt-1 text-[15px] whitespace-nowrap transition-colors duration-150 ${
                active
                  ? 'font-semibold text-[#1F1E1B]'
                  : 'font-medium text-[#8E887D] hover:text-[#5C5850]'
              }`}
            >
              {tab.label}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-[-1px] h-[2px] bg-[#262420]"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* =================================================================== */}
      {/* TAB 1: OPERATIONS                                                   */}
      {/* =================================================================== */}
      {activeTab === 'overview' && (
        <div className="space-y-8">
          {/* Borderless Horizontal Metric / Filter Bar Separated by Thin Vertical Hairlines */}
          <section aria-label="Filter jobs by stage">
            <div
              role="group"
              aria-label="Filter jobs by stage"
              className="flex items-stretch overflow-x-auto no-scrollbar border-b border-[#E5E0D6] divide-x divide-[#E5E0D6]"
            >
              {pipeline.buckets.map((bucket) => {
                const active = pipelineFilter === bucket.id;
                const displayLabel = bucket.id === 'all' ? 'Active jobs' : bucket.label;
                return (
                  <button
                    key={bucket.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setPipelineFilter(bucket.id)}
                    className={`relative flex-1 min-w-[132px] min-h-[72px] px-4 first:pl-0 py-3 text-left transition-colors duration-150 ${
                      active ? 'text-[#1F1E1B]' : 'text-[#5C5850] hover:bg-[#F2EFE9]/50'
                    }`}
                  >
                    <span
                      className={`block text-xs whitespace-nowrap ${
                        active ? 'font-semibold text-[#1F1E1B]' : 'font-medium text-[#8E887D]'
                      }`}
                    >
                      {displayLabel}
                    </span>
                    <span className="mt-1 flex items-baseline gap-2 tabular-nums">
                      <strong
                        className={`text-2xl tracking-[-0.02em] ${
                          active ? 'font-bold text-[#1F1E1B]' : 'font-semibold text-[#5C5850]'
                        }`}
                      >
                        {bucket.count}
                      </strong>
                      {bucket.value > 0 && (
                        <span className="text-xs text-[#8E887D]">
                          {formatCurrency(bucket.value)}
                        </span>
                      )}
                    </span>

                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 h-[2px] bg-[#262420]"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Borderless Jobs Section Directly on Canvas */}
          <section
            ref={pipelineSectionRef}
            aria-labelledby="pipeline-heading"
            className="space-y-4 scroll-mt-20"
          >
            {/* Quiet Section Header + Soft Filled Search Input */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-baseline gap-3">
                <h2
                  id="pipeline-heading"
                  className="text-lg font-semibold tracking-[-0.02em] text-[#1F1E1B]"
                >
                  {pipelineFilter === 'all'
                    ? 'All active jobs'
                    : pipeline.buckets.find((b) => b.id === pipelineFilter)?.label || 'Jobs'}
                </h2>
                {hasActiveFilterOrSearch && (
                  <span className="text-sm text-[#8E887D] tabular-nums">
                    {filteredJobs.length} · {formatCurrency(filteredValueTotal)}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-72">
                  <Search
                    aria-hidden="true"
                    className="w-4 h-4 text-[#8E887D] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search customer or #invoice"
                    aria-label="Search jobs by customer name, address, or invoice number"
                    autoComplete="off"
                    className="w-full min-h-[44px] pl-10 pr-10 rounded-[9px] bg-[#F2EFE9] border border-transparent focus:border-[#C9C2B5] focus:bg-[#FAF9F6] text-base sm:text-[15px] text-[#1F1E1B] placeholder:text-[#8E887D] outline-none transition-colors duration-150"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-0 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-[#8E887D] hover:text-[#1F1E1B]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {hasActiveFilterOrSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setPipelineFilter('all');
                      setSearchQuery('');
                    }}
                    className="min-h-[44px] px-3 rounded-[9px] text-sm font-medium text-[#5C5850] hover:bg-[#F2EFE9] hover:text-[#1F1E1B] whitespace-nowrap transition-colors duration-150"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {/* Loading / Empty / Populated Directly on Canvas */}
            {showInitialSkeleton ? (
              <div
                className="border-t border-[#E5E0D6] divide-y divide-[#E5E0D6]"
                aria-busy="true"
                aria-label="Loading jobs"
              >
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="py-4 flex items-center justify-between gap-4 animate-pulse"
                  >
                    <div className="space-y-2 flex-1 max-w-md">
                      <div className="h-4 bg-[#F2EFE9] rounded w-48" />
                      <div className="h-3.5 bg-[#F2EFE9] rounded w-32" />
                    </div>
                    <div className="h-4 bg-[#F2EFE9] rounded w-20" />
                  </div>
                ))}
              </div>
            ) : pipeline.nonArchivedCount === 0 ? (
              <div className="border-t border-[#E5E0D6] py-14 text-center space-y-3">
                <p className="text-base font-semibold text-[#1F1E1B]">No estimates yet</p>
                <p className="text-sm text-[#8E887D] max-w-sm mx-auto">
                  Start your first estimate to track chemical sets needed, work orders, and
                  invoicing.
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={onNewEstimate}
                    className="min-h-[46px] px-5 rounded-[9px] bg-[#262420] hover:bg-[#3A3731] text-[#FAF9F6] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors duration-150"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Create first estimate</span>
                  </button>
                </div>
              </div>
            ) : filteredJobs.length === 0 ? (
              <div className="border-t border-[#E5E0D6] py-14 text-center space-y-3">
                <p className="text-base font-semibold text-[#1F1E1B]">No matching jobs</p>
                <p className="text-sm text-[#8E887D] max-w-sm mx-auto">
                  {searchQuery.trim()
                    ? `Nothing matched “${searchQuery.trim()}” in this view.`
                    : 'No jobs are currently in this stage.'}
                </p>
                <div className="pt-2 flex items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPipelineFilter('all');
                      setSearchQuery('');
                    }}
                    className="min-h-[44px] px-4 rounded-[9px] bg-[#F2EFE9] hover:bg-[#E9E4DB] text-[#1F1E1B] text-sm font-medium"
                  >
                    Clear filters
                  </button>
                  <button
                    type="button"
                    onClick={onNewEstimate}
                    className="min-h-[44px] px-4 rounded-[9px] bg-[#262420] hover:bg-[#3A3731] text-[#FAF9F6] text-sm font-semibold"
                  >
                    New estimate
                  </button>
                </div>
              </div>
            ) : (
              <div className="border-t border-[#E5E0D6]">
                {/* Desktop Column Header */}
                <div
                  aria-hidden="true"
                  className="hidden md:grid md:grid-cols-[minmax(0,2.2fr)_minmax(150px,1.15fr)_minmax(130px,0.95fr)_minmax(100px,0.8fr)_120px] gap-4 py-3 border-b border-[#E5E0D6] text-xs font-medium text-[#8E887D]"
                >
                  <span>Customer</span>
                  <span>Status</span>
                  <span>Foam sets</span>
                  <span className="text-right">Value</span>
                  <span className="text-right">Actions</span>
                </div>

                {/* Hairline Rows Directly on Canvas */}
                <ul className="divide-y divide-[#E5E0D6] border-b border-[#E5E0D6]">
                  {filteredJobs.map((est) => {
                    const stage = getStagePresentation(est);
                    const foamDemand = formatFoamDemand(est);
                    const locationHint = [est.customer?.city, est.customer?.address]
                      .filter(Boolean)
                      .slice(0, 1)
                      .join('');
                    const isPdfBusy = downloadingInvoiceId === est.id;
                    const isPaidOrReady =
                      est.status === 'Paid' ||
                      (est.status === 'Work Order' && est.executionStatus === 'Completed');

                    return (
                      <li
                        key={est.id}
                        className="group hover:bg-[#F2EFE9] transition-colors duration-150"
                      >
                        {/* DESKTOP ROW */}
                        <div className="hidden md:grid md:grid-cols-[minmax(0,2.2fr)_minmax(150px,1.15fr)_minmax(130px,0.95fr)_minmax(100px,0.8fr)_120px] gap-4 items-center py-2">
                          <button
                            type="button"
                            onClick={() => onEditEstimate(est)}
                            className="col-span-4 grid grid-cols-[minmax(0,2.2fr)_minmax(150px,1.15fr)_minmax(130px,0.95fr)_minmax(100px,0.8fr)] gap-4 items-center text-left min-h-[52px] py-1.5 px-1 -mx-1"
                          >
                            <span className="min-w-0 block">
                              <span className="block text-[15px] font-semibold text-[#1F1E1B] truncate">
                                {est.customer?.name || 'Unnamed customer'}
                              </span>
                              <span className="block text-xs text-[#8E887D] truncate mt-0.5 tabular-nums">
                                {formatShortDate(est.date)}
                                {locationHint ? ` · ${locationHint}` : ''}
                              </span>
                            </span>

                            <span className="min-w-0">
                              <span
                                className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-[6px] ${
                                  isPaidOrReady
                                    ? 'bg-[#EBF4EE] text-[#226640]'
                                    : stage.tone === 'amber'
                                    ? 'bg-[#FBF4E4] text-[#855800]'
                                    : 'text-[#5C5850] px-0'
                                }`}
                              >
                                {est.status === 'Work Order' &&
                                  est.executionStatus === 'Completed' && (
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                {est.status === 'Work Order' &&
                                  est.executionStatus !== 'Completed' && (
                                    <Clock className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                <span className="truncate">{stage.label}</span>
                              </span>
                            </span>

                            <span className="text-sm text-[#5C5850] tabular-nums truncate">
                              {foamDemand}
                            </span>

                            <span className="text-right text-[15px] font-semibold text-[#1F1E1B] tabular-nums">
                              {formatCurrency(est.totalValue)}
                            </span>
                          </button>

                          <div className="flex items-center justify-end gap-1">
                            {est.status === 'Invoiced' && onViewInvoice && (
                              <button
                                type="button"
                                disabled={isPdfBusy}
                                onClick={(e) => void handleInvoicePdfClick(est, e)}
                                aria-label={`Download invoice PDF for ${
                                  est.customer?.name || 'job'
                                }`}
                                className="min-h-[44px] px-2.5 rounded-[8px] text-[#5C5850] hover:text-[#1F1E1B] hover:bg-[#E5E0D6]/60 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors duration-150"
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
                              className="min-w-[44px] min-h-[44px] rounded-[8px] text-[#8E887D] hover:text-[#B83232] hover:bg-[#B83232]/10 inline-flex items-center justify-center transition-colors duration-150"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* MOBILE RECEIPT-ALIGNED ROW */}
                        <div className="md:hidden flex items-center">
                          <button
                            type="button"
                            onClick={() => onEditEstimate(est)}
                            className="flex-1 min-w-0 min-h-[68px] py-3.5 pr-3 text-left space-y-1"
                          >
                            <div className="flex items-baseline justify-between gap-3">
                              <span className="text-base font-semibold text-[#1F1E1B] truncate">
                                {est.customer?.name || 'Unnamed customer'}
                              </span>
                              <span className="text-base font-semibold text-[#1F1E1B] tabular-nums shrink-0">
                                {formatCurrency(est.totalValue)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2 text-sm">
                              <span
                                className={`font-medium truncate ${
                                  isPaidOrReady
                                    ? 'text-[#226640]'
                                    : stage.tone === 'amber'
                                    ? 'text-[#855800]'
                                    : 'text-[#5C5850]'
                                }`}
                              >
                                {stage.label}
                              </span>
                              <span className="text-xs text-[#8E887D] tabular-nums shrink-0">
                                {foamDemand !== '—'
                                  ? `${foamDemand} · ${formatShortDate(est.date)}`
                                  : formatShortDate(est.date)}
                              </span>
                            </div>
                          </button>

                          <div className="flex items-center shrink-0">
                            {est.status === 'Invoiced' && onViewInvoice && (
                              <button
                                type="button"
                                disabled={isPdfBusy}
                                onClick={(e) => void handleInvoicePdfClick(est, e)}
                                aria-label={`Download invoice PDF for ${
                                  est.customer?.name || 'job'
                                }`}
                                className="min-w-[44px] min-h-[44px] rounded-[8px] text-[#5C5850] hover:text-[#1F1E1B] inline-flex items-center justify-center"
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
                              className="min-w-[44px] min-h-[44px] -mr-2 rounded-[8px] text-[#8E887D] hover:text-[#B83232] inline-flex items-center justify-center"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: PROFIT & LOSS (Borderless Hairline Summary & Ledger)         */}
      {/* =================================================================== */}
      {activeTab === 'financials' && (
        <div className="space-y-8">
          {/* Borderless 4-Metric Horizontal Financial Strip */}
          <section
            aria-label="Financial summary"
            className="grid grid-cols-1 md:grid-cols-4 border-b border-[#E5E0D6] divide-y md:divide-y-0 md:divide-x divide-[#E5E0D6]"
          >
            <div className="py-4 md:pr-6 flex flex-col justify-between gap-1">
              <span className="text-xs font-medium text-[#8E887D]">Total sold revenue</span>
              <span className="text-2xl sm:text-3xl font-bold tracking-[-0.03em] tabular-nums text-[#1F1E1B]">
                {formatCurrency(financials.totalRevenue)}
              </span>
              <span className="text-xs text-[#8E887D] tabular-nums">
                {financials.jobCount} {financials.jobCount === 1 ? 'job' : 'jobs'} (sold &amp;
                paid)
              </span>
            </div>

            <div className="py-4 md:px-6 flex flex-col justify-between gap-1">
              <span className="text-xs font-medium text-[#8E887D]">Est. net profit</span>
              <span
                className={`text-2xl sm:text-3xl font-bold tracking-[-0.03em] tabular-nums ${
                  financials.netProfit >= 0 ? 'text-[#226640]' : 'text-[#B83232]'
                }`}
              >
                {formatCurrency(financials.netProfit)}
              </span>
              <span className="text-xs text-[#8E887D]">Revenue minus COGS</span>
            </div>

            <div className="py-4 md:px-6 flex flex-col justify-between gap-1">
              <span className="text-xs font-medium text-[#8E887D]">Gross margin</span>
              <span
                className={`text-2xl sm:text-3xl font-bold tracking-[-0.03em] tabular-nums ${
                  financials.marginPercent >= 30
                    ? 'text-[#226640]'
                    : financials.marginPercent >= 15
                    ? 'text-[#855800]'
                    : 'text-[#B83232]'
                }`}
              >
                {financials.marginPercent.toFixed(1)}%
              </span>
              <span className="text-xs text-[#8E887D]">Target benchmark: 40%+</span>
            </div>

            <div className="py-4 md:pl-6 space-y-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-medium text-[#8E887D]">Cost breakdown</span>
                <span className="text-xs font-semibold text-[#1F1E1B] tabular-nums">
                  {formatCurrency(financials.totalCOGS)}
                </span>
              </div>

              <div className="space-y-2 text-xs tabular-nums">
                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[#5C5850]">Materials</span>
                    <span className="font-medium text-[#1F1E1B]">
                      {formatCurrency(financials.chemCost)}
                    </span>
                  </div>
                  <div className="w-full h-1 rounded-full bg-[#E5E0D6] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#262420]"
                      style={{ width: `${financials.chemSharePercent}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[#5C5850]">Labor</span>
                    <span className="font-medium text-[#1F1E1B]">
                      {formatCurrency(financials.laborCost)}
                    </span>
                  </div>
                  <div className="w-full h-1 rounded-full bg-[#E5E0D6] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#8E887D]"
                      style={{ width: `${financials.laborSharePercent}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Borderless Job Profitability Ledger */}
          <section aria-labelledby="pnl-ledger-heading" className="space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <h2
                id="pnl-ledger-heading"
                className="text-lg font-semibold text-[#1F1E1B] tracking-[-0.02em]"
              >
                Job profitability
              </h2>
              <span className="text-sm text-[#8E887D] tabular-nums">
                {financials.rows.length} {financials.rows.length === 1 ? 'job' : 'jobs'}
              </span>
            </div>

            {financials.rows.length === 0 ? (
              <div className="border-t border-[#E5E0D6] py-14 text-center space-y-3">
                <p className="text-base font-semibold text-[#1F1E1B]">No sold jobs yet</p>
                <p className="text-sm text-[#8E887D] max-w-sm mx-auto">
                  Once an estimate is marked sold, invoiced, or paid, its projected and realized
                  profitability appears here.
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('overview')}
                    className="min-h-[44px] px-4 rounded-[9px] bg-[#F2EFE9] hover:bg-[#E9E4DB] text-[#1F1E1B] text-sm font-medium"
                  >
                    Back to operations
                  </button>
                </div>
              </div>
            ) : (
              <div className="border-t border-[#E5E0D6]">
                <div
                  aria-hidden="true"
                  className="hidden md:grid md:grid-cols-[minmax(0,2fr)_110px_110px_110px_115px_85px] gap-4 py-3 border-b border-[#E5E0D6] text-xs font-medium text-[#8E887D]"
                >
                  <span>Job / customer</span>
                  <span>Basis</span>
                  <span className="text-right">Revenue</span>
                  <span className="text-right">COGS</span>
                  <span className="text-right">Net profit</span>
                  <span className="text-right">Margin</span>
                </div>

                <ul className="divide-y divide-[#E5E0D6] border-b border-[#E5E0D6]">
                  {financials.rows.map(
                    ({ job, isRealized, revenue, cogs, netProfit, marginPercent }) => {
                      const marginColor =
                        marginPercent >= 40
                          ? 'text-[#226640]'
                          : marginPercent >= 20
                          ? 'text-[#855800]'
                          : 'text-[#B83232]';

                      return (
                        <li
                          key={job.id}
                          className="hover:bg-[#F2EFE9] transition-colors duration-150"
                        >
                          {/* Desktop row */}
                          <button
                            type="button"
                            onClick={() => onEditEstimate(job)}
                            className="hidden md:grid md:grid-cols-[minmax(0,2fr)_110px_110px_110px_115px_85px] gap-4 items-center w-full py-3.5 text-left"
                          >
                            <span className="min-w-0 block">
                              <span className="block text-[15px] font-semibold text-[#1F1E1B] truncate">
                                {job.customer?.name || 'Unnamed customer'}
                              </span>
                              <span className="block text-xs text-[#8E887D] tabular-nums mt-0.5">
                                {job.invoiceNumber
                                  ? `#${job.invoiceNumber}`
                                  : `Job ${job.id.slice(0, 8)}`}{' '}
                                · {formatShortDate(job.date)}
                              </span>
                            </span>

                            <span>
                              <span
                                className={`inline-block text-xs font-medium px-2 py-0.5 rounded-[6px] ${
                                  isRealized
                                    ? 'bg-[#EBF4EE] text-[#226640]'
                                    : 'text-[#5C5850] px-0'
                                }`}
                              >
                                {isRealized ? 'Realized' : 'Projected'}
                              </span>
                            </span>

                            <span className="text-right text-sm font-medium text-[#1F1E1B] tabular-nums">
                              {formatCurrency(revenue)}
                            </span>

                            <span className="text-right text-sm font-medium text-[#B83232] tabular-nums">
                              -{formatCurrency(cogs)}
                            </span>

                            <span
                              className={`text-right text-[15px] font-semibold tabular-nums ${
                                netProfit >= 0 ? 'text-[#226640]' : 'text-[#B83232]'
                              }`}
                            >
                              {formatCurrency(netProfit)}
                            </span>

                            <span
                              className={`text-right text-sm font-semibold tabular-nums ${marginColor}`}
                            >
                              {marginPercent.toFixed(1)}%
                            </span>
                          </button>

                          {/* Mobile receipt row */}
                          <button
                            type="button"
                            onClick={() => onEditEstimate(job)}
                            className="md:hidden w-full py-3.5 text-left space-y-1"
                          >
                            <div className="flex items-baseline justify-between gap-3">
                              <span className="text-base font-semibold text-[#1F1E1B] truncate">
                                {job.customer?.name || 'Unnamed customer'}
                              </span>
                              <span
                                className={`text-base font-semibold tabular-nums shrink-0 ${
                                  netProfit >= 0 ? 'text-[#226640]' : 'text-[#B83232]'
                                }`}
                              >
                                {formatCurrency(netProfit)}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                              <span className="text-[#8E887D]">
                                <span
                                  className={
                                    isRealized
                                      ? 'font-semibold text-[#226640]'
                                      : 'font-medium text-[#5C5850]'
                                  }
                                >
                                  {isRealized ? 'Realized' : 'Projected'}
                                </span>{' '}
                                · Rev {formatCurrency(revenue)} · Cost {formatCurrency(cogs)}
                              </span>
                              <span className={`font-semibold shrink-0 ${marginColor}`}>
                                {marginPercent.toFixed(1)}%
                              </span>
                            </div>
                          </button>
                        </li>
                      );
                    }
                  )}
                </ul>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Safe Destructive Confirmation BottomSheet */}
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
              className="flex-1 min-h-[48px] px-4 rounded-[9px] bg-[#F2EFE9] hover:bg-[#E9E4DB] text-[#1F1E1B] font-medium text-base transition-colors duration-150"
            >
              {isDeleteBlockedByProgress ? 'Close' : 'Keep job'}
            </button>
            {!isDeleteBlockedByProgress && (
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="flex-1 min-h-[48px] px-4 rounded-[9px] bg-[#B83232] hover:bg-[#992828] active:scale-[0.98] text-[#FAF9F6] font-semibold text-base inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-all duration-150"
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
        <div className="space-y-3 text-base text-[#5C5850] leading-relaxed">
          {isDeleteBlockedByProgress ? (
            <div className="p-4 rounded-[9px] bg-[#FBF4E4] border border-[#EFE0B9] text-[#855800] text-sm font-medium">
              This work order is currently marked <strong>In Progress</strong> by a crew member.
              Complete the job with actual chemical usage before removing it.
            </div>
          ) : isWorkOrderCancellation ? (
            <p>
              Canceling this work order removes it from the active pipeline and{' '}
              <strong className="text-[#1F1E1B]">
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
