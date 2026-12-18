import React, { useMemo } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  DollarSign,
  FileText,
  Pencil,
  Receipt,
} from 'lucide-react';
import {
  CalculationResults,
  CalculatorState,
  EstimateRecord,
  EstimateStep,
} from '../types';
import {
  formatMoney,
  formatMoneyExact,
  formatScopeSummary,
  getSavedEstimateDisplayLines,
} from '../utils/estimatePricing';
import { JobProgress } from './JobProgress';

interface EstimateDetailProps {
  record: EstimateRecord;
  results: CalculationResults;
  companyYields?: CalculatorState['yields'];
  companyCosts?: CalculatorState['costs'];
  onBack: () => void;
  onEdit: (step?: EstimateStep) => void;
  onGeneratePDF: () => void;
  onSold: () => void;
  onInvoice: () => void;
}

export const EstimateDetail: React.FC<EstimateDetailProps> = ({
  record,
  results,
  companyYields = { openCell: 16000, closedCell: 4000, openCellStrokes: 6600, closedCellStrokes: 6600 },
  companyCosts = { openCell: 2000, closedCell: 2600, laborRate: 85 },
  onBack,
  onEdit,
  onGeneratePDF,
  onSold,
  onInvoice,
}) => {
  const display = useMemo(
    () => getSavedEstimateDisplayLines(record, companyYields, companyCosts),
    [companyCosts, companyYields, record]
  );

  if (!record?.id) {
    return (
      <div className="max-w-2xl mx-auto py-12 text-center space-y-4">
        <p className="text-base font-semibold text-[#141211]">Estimate not found.</p>
        <button type="button" onClick={onBack} className="secondary mx-auto">
          Back to jobs
        </button>
      </div>
    );
  }

  const recordResults = record.results || results;
  const totalSqFt = Math.round(
    (recordResults.totalWallArea || 0) + (recordResults.totalRoofArea || 0)
  );
  const surfaceCount =
    (recordResults.totalWallArea > 0 ? 1 : 0) + (recordResults.totalRoofArea > 0 ? 1 : 0);
  const materialsCount = record.materials?.inventory?.length || 0;
  const equipmentCount = record.materials?.equipment?.length || 0;

  const isCompletedWorkOrder =
    record.status === 'Work Order' && record.executionStatus === 'Completed';
  const isScheduledWorkOrder =
    record.status === 'Work Order' && !isCompletedWorkOrder && Boolean(record.scheduledDate);
  const isUnscheduledWorkOrder =
    record.status === 'Work Order' && !isCompletedWorkOrder && !record.scheduledDate;

  // Status-specific primary action (Section 10)
  const primaryAction = (() => {
    if (record.status === 'Draft') {
      return { label: 'Mark sold', icon: CheckCircle2, onClick: onSold };
    }
    if (isUnscheduledWorkOrder) {
      return { label: 'Schedule job', icon: Calendar, onClick: onSold };
    }
    if (isScheduledWorkOrder) {
      return { label: 'Review work order', icon: Calendar, onClick: onSold };
    }
    if (isCompletedWorkOrder) {
      return { label: 'Review invoice', icon: DollarSign, onClick: onInvoice };
    }
    if (record.status === 'Invoiced') {
      return { label: 'Manage invoice', icon: Receipt, onClick: onInvoice };
    }
    return { label: 'View receipt', icon: Receipt, onClick: onInvoice };
  })();

  const PrimaryIcon = primaryAction.icon;
  const statusDisplay = isCompletedWorkOrder
    ? 'Ready for invoice'
    : isScheduledWorkOrder
    ? `Scheduled · ${record.scheduledDate}`
    : record.status;

  const customerMeta = [
    record.customer?.address,
    record.customer?.city,
    record.customer?.phone,
  ]
    .filter((v) => v && v.trim())
    .join(' · ');

  return (
    <div className="max-w-3xl mx-auto space-y-5 pb-8">
      {/* Top header & status */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[48px] px-2 -ml-2 inline-flex items-center gap-2 text-base font-semibold text-[#615a53] hover:text-[#141211]"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>Jobs</span>
        </button>

        <div className="text-right text-sm">
          <span className="font-bold text-[#141211]">
            #{record.invoiceNumber || record.id.substring(0, 6).toUpperCase()}
          </span>
          <span className="text-[#615a53]"> · {statusDisplay}</span>
        </div>
      </div>

      {/* Main Dark Charcoal Job Summary Header */}
      <section className="bg-[#111113] text-white rounded-[16px] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.03em] text-white">
              {record.customer?.name || 'Unknown customer'}
            </h1>
            {customerMeta && (
              <p className="text-sm text-[#cfc7bc] mt-1">{customerMeta}</p>
            )}
            <p className="text-xs text-[#a9a299] mt-2">
              {formatScopeSummary(record.inputs)}
            </p>
          </div>

          <div className="sm:text-right shrink-0">
            <div className="text-xs font-semibold text-[#cfc7bc]">Estimate total</div>
            <div className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] tabular-nums text-[#D4AF37]">
              {formatMoneyExact(display.totalValue)}
            </div>
            <div className="text-xs text-[#cfc7bc] mt-1 tabular-nums">
              {display.margin.toFixed(1)}% margin · Est. profit {formatMoney(display.profit)}
            </div>
          </div>
        </div>

        {/* Quick secondary actions */}
        <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={() => onEdit('review')}
            className="min-h-[48px] px-4 rounded-[10px] bg-white/10 hover:bg-white/15 text-white font-semibold text-base inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Pencil className="w-4 h-4" />
            <span>Edit estimate</span>
          </button>
          <button
            type="button"
            onClick={onGeneratePDF}
            className="min-h-[48px] px-4 rounded-[10px] bg-white/10 hover:bg-white/15 text-white font-semibold text-base inline-flex items-center justify-center gap-2 transition-colors"
          >
            <FileText className="w-4 h-4" />
            <span>View PDF</span>
          </button>
        </div>
      </section>

      {/* Job Lifecycle Tracker (lives here on saved estimate detail, not inside the estimating wizard) */}
      <section className="bg-white rounded-[16px] border border-[#dfd9d0] px-4 sm:px-6 py-3">
        <JobProgress status={record.status} scheduledDate={record.scheduledDate} />
      </section>

      {/* Job Details with 1-tap Jump to Section */}
      <section aria-labelledby="job-details-heading" className="space-y-2">
        <h2 id="job-details-heading" className="text-sm font-bold text-[#615a53] px-1">
          Job details
        </h2>
        <div className="bg-white rounded-[16px] border border-[#dfd9d0] divide-y divide-[#dfd9d0] overflow-hidden">
          <button
            type="button"
            onClick={() => onEdit('measurements')}
            className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-4 text-left hover:bg-[#f4f0e9]/70 transition-colors"
          >
            <div>
              <div className="text-base font-semibold text-[#141211]">Measurements</div>
              <div className="text-sm text-[#615a53]">Tap to edit dimensions</div>
            </div>
            <span className="text-base font-bold text-[#141211] tabular-nums">
              {totalSqFt.toLocaleString()} ft²
            </span>
          </button>

          <button
            type="button"
            onClick={() => onEdit('pricing')}
            className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-4 text-left hover:bg-[#f4f0e9]/70 transition-colors"
          >
            <div>
              <div className="text-base font-semibold text-[#141211]">Insulation & pricing</div>
              <div className="text-sm text-[#615a53]">
                {recordResults.closedCellSets > 0
                  ? `${recordResults.closedCellSets.toFixed(2)} CC`
                  : ''}
                {recordResults.closedCellSets > 0 && recordResults.openCellSets > 0 ? ' · ' : ''}
                {recordResults.openCellSets > 0
                  ? `${recordResults.openCellSets.toFixed(2)} OC`
                  : ''}
                {recordResults.closedCellSets === 0 && recordResults.openCellSets === 0
                  ? 'Tap to edit foam & rates'
                  : ' sets'}
              </div>
            </div>
            <span className="text-base font-bold text-[#141211]">
              {surfaceCount} {surfaceCount === 1 ? 'surface' : 'surfaces'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onEdit('pricing')}
            className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-4 text-left hover:bg-[#f4f0e9]/70 transition-colors"
          >
            <div className="text-base font-semibold text-[#141211]">Materials</div>
            <span className="text-base font-semibold text-[#615a53] tabular-nums">
              {materialsCount === 0
                ? 'None'
                : `${materialsCount} ${materialsCount === 1 ? 'item' : 'items'}`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onEdit('pricing')}
            className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-4 text-left hover:bg-[#f4f0e9]/70 transition-colors"
          >
            <div className="text-base font-semibold text-[#141211]">Equipment</div>
            <span className="text-base font-semibold text-[#615a53] tabular-nums">
              {equipmentCount === 0
                ? 'None'
                : `${equipmentCount} ${equipmentCount === 1 ? 'item' : 'items'}`}
            </span>
          </button>
        </div>
      </section>

      {/* Customer-Facing Estimate Breakdown */}
      <section aria-labelledby="estimate-lines-detail-heading" className="space-y-2">
        <h2 id="estimate-lines-detail-heading" className="text-sm font-bold text-[#615a53] px-1">
          Customer quote lines
        </h2>
        <div className="bg-white rounded-[16px] border border-[#dfd9d0] divide-y divide-[#dfd9d0] overflow-hidden">
          {display.lines.map((line) => (
            <div key={line.id} className="px-4 py-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-base font-semibold text-[#141211]">{line.item}</div>
                <div className="text-sm text-[#615a53]">
                  {[line.qty, line.description].filter(Boolean).join(' · ')}
                </div>
              </div>
              <span className="text-base font-bold text-[#141211] tabular-nums shrink-0">
                {formatMoney(line.amount)}
              </span>
            </div>
          ))}
          <div className="px-4 py-3.5 bg-[#f4f0e9]/60 flex items-center justify-between font-bold text-base">
            <span>Total quote</span>
            <span className="tabular-nums text-[#141211]">{formatMoneyExact(display.totalValue)}</span>
          </div>
        </div>
      </section>

      {/* Internal Financial Breakdown (Admin Only) */}
      <section aria-labelledby="financial-breakdown-heading" className="space-y-2">
        <h2 id="financial-breakdown-heading" className="text-sm font-bold text-[#615a53] px-1">
          Financial breakdown
        </h2>
        <div className="bg-white rounded-[16px] border border-[#dfd9d0] p-4 space-y-2 text-base">
          <div className="flex justify-between">
            <span className="text-[#615a53]">Customer quote</span>
            <span className="font-semibold tabular-nums">{formatMoneyExact(display.totalValue)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#615a53]">Estimated internal cost</span>
            <span className="font-semibold tabular-nums">{formatMoneyExact(display.internalCost)}</span>
          </div>
          <div className="flex justify-between pt-2 border-t border-[#dfd9d0] font-bold">
            <span>Estimated profit</span>
            <span
              className={`tabular-nums ${
                display.profit >= 0 ? 'text-[#166534]' : 'text-[#a81a20]'
              }`}
            >
              {formatMoneyExact(display.profit)} ({display.margin.toFixed(1)}%)
            </span>
          </div>
        </div>
      </section>

      {/* Sticky Bottom Action Bar */}
      <div className="task-actions">
        <button type="button" onClick={onBack} className="min-h-[52px] px-4">
          Jobs
        </button>
        <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
          {record.status === 'Work Order' && !isCompletedWorkOrder && (
            <button
              type="button"
              onClick={onInvoice}
              className="secondary min-h-[52px] px-4"
            >
              Invoice
            </button>
          )}
          <button
            type="button"
            onClick={primaryAction.onClick}
            className="primary flex-1 sm:flex-initial min-h-[52px] px-5"
          >
            <PrimaryIcon className="w-5 h-5" />
            <span>{primaryAction.label}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
