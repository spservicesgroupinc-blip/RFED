import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileDown,
  Loader2,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  Trash2,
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
  const [activeTab, setActiveTab] = useState<'overview' | 'stock' | 'financials'>('overview');
  const [pipelineFilter, setPipelineFilter] = useState<PipelineFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingDeleteJob, setPendingDeleteJob] = useState<EstimateRecord | null>(null);
  const [activeJobActions, setActiveJobActions] = useState<EstimateRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [downloadingInvoiceId, setDownloadingInvoiceId] = useState<string | null>(null);

  const [alertsOpen, setAlertsOpen] = useState(false);
  const [page, setPage] = useState(0);
  const pageSize = 6;
  const pipelineSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setPage(0);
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

  const rowCount = activeTab === 'financials' ? financials.rows.length : filteredJobs.length;
  const pageCount = Math.max(1, Math.ceil(rowCount / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const pageStart = currentPage * pageSize;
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
    setAlertsOpen(false);
    setPage(0);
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
      <header className="dash-head">
        <h1>Dashboard</h1>
        <button type="button" onClick={onSync} disabled={isSyncing} aria-label="Refresh dashboard data"><RefreshCw size={18} /></button>
        <button type="button" className="primary" onClick={onNewEstimate}><Plus size={17} /> New estimate</button>
      </header>
      {activeTab === 'overview' && <section className="dash-foam" aria-labelledby="dash-foam-heading">
        <div className="dash-foam-heading">
          <h2 id="dash-foam-heading">Foam on hand</h2>
          <button type="button" onClick={onGoToWarehouse}>Stock details <ArrowRight size={15} /></button>
        </div>
        <div className="dash-foam-values">
          {[inventory.openCell, inventory.closedCell].map((chem) => (
            <div className="dash-foam-value" key={chem.key}>
              <span>{chem.label}</span>
              <strong className={chem.onHand < 0 ? 'is-short' : undefined}>{formatSets(chem.onHand)} <small>sets</small></strong>
              <span className="dash-foam-secondary">
                {chem.draftDemand > 0 ? `${formatSets(chem.draftDemand)} sets in draft estimates` : chem.statusLabel}
              </span>
            </div>
          ))}
        </div>
      </section>}
      <nav aria-label="Dashboard sections" className="dash-nav">
        {([['overview', 'Jobs'], ['stock', 'Stock'], ['financials', 'Financials']] as const).map(([key, label]) => (
          <button key={key} aria-current={activeTab === key ? 'page' : undefined} onClick={() => { setActiveTab(key); setPage(0); }}>{label}</button>
        ))}
      </nav>
      {alerts.length > 0 && <button className="dash-alert" onClick={() => setAlertsOpen(true)}>
        <AlertTriangle size={16} /> Needs attention ({alerts.length}) <ArrowRight size={16} />
      </button>}
      <BottomSheet open={alertsOpen} title="Needs attention" onClose={() => setAlertsOpen(false)}>
        {alerts.map(alert => <button key={alert.id} className="dash-alert-row" onClick={() => handleAlertAction(alert.action)}>
          <strong>{alert.title}</strong><span>{alert.detail}</span><b>{alert.actionLabel}</b>
        </button>)}
      </BottomSheet>
      <BottomSheet
        open={Boolean(activeJobActions)}
        title="Job actions"
        subtitle={activeJobActions?.customer?.name || undefined}
        onClose={() => setActiveJobActions(null)}
      >
        <button
          type="button"
          className="dash-job-action"
          onClick={() => {
            if (activeJobActions) setPendingDeleteJob(activeJobActions);
            setActiveJobActions(null);
          }}
        >
          Delete or cancel job
        </button>
      </BottomSheet>
      {activeTab === 'stock' && <section className="dash-stock">
        <h2>Chemical stock</h2>
        <p>{formatSets(inventory.lifetimeTotal, 1)} sets sprayed to date</p>
        {[inventory.openCell, inventory.closedCell].map(chem => <div className="dash-line" key={chem.key}>
          <strong>{chem.label}</strong><b>{formatSets(chem.onHand)} sets</b>
          <span>{chem.statusLabel} · Draft demand {formatSets(chem.draftDemand)} · Net {formatSets(chem.netAfterDrafts)}</span>
        </div>)}
        <h2>Supplies &amp; prep</h2><p>{inventory.totalSupplyItems} tracked</p>
        {inventory.watchlistSupplies.map(item => <div className="dash-line" key={item.id}>
          <strong>{item.name}</strong><b>{item.onHand} {item.unit}</b>
          <span>{item.statusLabel} · Draft demand {item.draftDemand}</span>
        </div>)}
        <div className="dash-links"><button onClick={handleOpenRestock}>Order stock</button><button onClick={onGoToWarehouse}>All stock</button></div>
      </section>}
      {activeTab === 'overview' && <div>
          <section
            ref={pipelineSectionRef}
            aria-labelledby="pipeline-heading"
            className="space-y-4 scroll-mt-20"
          >
            {/* Pipeline Title & Active Value */}
            <div className="dash-pipeline-heading flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
              <h2
                id="pipeline-heading"
                className="text-xl font-bold tracking-[-0.02em] text-[#141211]"
              >
                Current jobs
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
            <div className="dash-filter-row flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <select aria-label="Filter jobs by stage" value={pipelineFilter} onChange={e => {setPipelineFilter(e.target.value as PipelineFilter); setPage(0);}}>
                {pipeline.buckets.map(bucket => <option value={bucket.id} key={bucket.id}>{bucket.id === 'all' ? 'Active' : bucket.label} ({bucket.count})</option>)}
              </select>
              <div className="relative w-full lg:w-80 shrink-0">
                <Search
                  aria-hidden="true"
                  className="w-5 h-5 text-[#615a53] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => { setSearchQuery(e.target.value); setPage(0); }}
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
            <div className="dash-ledger">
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
                    {filteredJobs.slice(pageStart, pageStart + pageSize).map((est) => {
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
                              className="relative flex-1 min-w-0 min-h-[72px] pl-3 pr-7 py-3 text-left active:bg-[#ebe4d9] transition-colors space-y-1"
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
                              <ChevronRight className="absolute right-1 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8a8177]" aria-hidden="true" />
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
                                aria-label={`More actions for ${est.customer?.name || 'job'}`}
                                onClick={() => setActiveJobActions(est)}
                                className="min-w-[44px] min-h-[44px] text-[#8a8177] inline-flex items-center justify-center"
                              >
                                <MoreHorizontal className="w-5 h-5" />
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
      </div>}

      {/* =================================================================== */}
      {/* TAB 2: PROFIT & LOSS (Unified Warm-Paper / Charcoal Financial View) */}
      {/* =================================================================== */}
      {activeTab === 'financials' && (
        <div className="space-y-6">
          {/* 4-Metric Financial Strip */}
          <section className="dash-finance" aria-label="Financial summary">
            <h2>Financial summary</h2>
            <dl>{[['Revenue', formatCurrency(financials.totalRevenue)], ['Net profit', formatCurrency(financials.netProfit)], ['Margin', financials.marginPercent.toFixed(1)+'%'], ['Total costs', formatCurrency(financials.totalCOGS)]].map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
            <details><summary>Cost breakdown</summary><p>Chemicals {formatCurrency(financials.chemCost)} · Labor {formatCurrency(financials.laborCost)} · Other {formatCurrency(financials.otherCost)}</p></details>
          </section>
          <section aria-labelledby="pnl-ledger-heading">
            <div className="dash-ledger">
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
                      Back to jobs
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
                    {financials.rows.slice(pageStart, pageStart + pageSize).map(({ job, isRealized, revenue, cogs, netProfit, marginPercent }) => {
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

      {activeTab !== 'stock' && pageCount > 1 && <nav className="dash-pages" aria-label="Result pages">
        <button disabled={!currentPage} onClick={() => setPage(currentPage - 1)}>Previous</button>
        <span aria-live="polite">{pageStart + 1}–{Math.min(pageStart + pageSize, rowCount)} of {rowCount}</span>
        <button disabled={currentPage + 1 >= pageCount} onClick={() => setPage(currentPage + 1)}>Next</button>
      </nav>}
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
