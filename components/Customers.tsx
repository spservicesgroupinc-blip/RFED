import React, { useState, useEffect } from 'react';
import { Plus, Archive, Phone, Mail, MapPin, ArrowLeft, Search, X } from 'lucide-react';
import { CustomerDialog } from './CustomerDialog';
import { CalculatorState, CustomerProfile, EstimateRecord } from '../types';

interface CustomersProps {
  state: CalculatorState;
  viewingCustomerId: string | null;
  onSelectCustomer: (id: string | null) => void;
  onSaveCustomer: (customer: CustomerProfile) => void;
  onArchiveCustomer: (id: string) => void;
  onStartEstimate: (customer: CustomerProfile) => void;
  onLoadEstimate: (est: EstimateRecord) => void;
  autoOpen?: boolean;
  onAutoOpenComplete?: () => void;
}

const getStatusStyle = (status: string) => {
  if (status === 'Paid') {
    return 'bg-[#EBF4EE] text-[#226640]';
  }
  if (status === 'Invoiced') {
    return 'bg-[#FBF4E4] text-[#855800]';
  }
  return 'bg-[#F2EFE9] text-[#5C5850]';
};

export const Customers: React.FC<CustomersProps> = ({
  state,
  viewingCustomerId,
  onSelectCustomer,
  onSaveCustomer,
  onArchiveCustomer,
  onStartEstimate,
  onLoadEstimate,
  autoOpen,
  onAutoOpenComplete,
}) => {
  const [isModalOpen, setIsModalOpen] = useState(false);

  useEffect(() => {
    if (autoOpen) {
      setIsModalOpen(true);
      onAutoOpenComplete?.();
    }
  }, [autoOpen, onAutoOpenComplete]);

  const [query, setQuery] = useState('');
  const activeCustomers = state.customers.filter((c) => c.status !== 'Archived');
  const matchingCustomers = activeCustomers.filter((c) =>
    [c.name, c.email, c.phone, c.address].some((value) =>
      value?.toLowerCase().includes(query.trim().toLowerCase())
    )
  );

  // Customer Detail View — borderless architectural layout on #FAF9F6 canvas
  if (viewingCustomerId) {
    const customer = state.customers.find((c) => c.id === viewingCustomerId);
    if (!customer) {
      return (
        <div className="py-12 space-y-4">
          <button
            type="button"
            onClick={() => onSelectCustomer(null)}
            className="inline-flex items-center gap-2 min-h-[44px] text-[15px] font-medium text-[#5C5850] hover:text-[#1F1E1B] transition-colors duration-150"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to customers</span>
          </button>
          <p className="text-[16px] text-[#5C5850]">Customer not found.</p>
        </div>
      );
    }

    const customerEstimates = state.savedEstimates.filter(
      (e) => e.customerId === customer.id || e.customer?.id === customer.id
    );

    const mapsUrl = customer.address
      ? `https://maps.google.com/?q=${encodeURIComponent(customer.address)}`
      : null;

    return (
      <div className="space-y-8">
        <div>
          <button
            type="button"
            onClick={() => onSelectCustomer(null)}
            className="inline-flex items-center gap-2 min-h-[44px] -ml-2 px-2 text-[15px] font-medium text-[#5C5850] hover:text-[#1F1E1B] transition-colors duration-150"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to customers</span>
          </button>
        </div>

        {/* Customer Header Band */}
        <section className="pb-8 border-b border-[#E5E0D6] flex flex-col md:flex-row md:items-start justify-between gap-6">
          <div className="min-w-0 space-y-3">
            <h1 className="text-[28px] sm:text-[32px] font-bold tracking-[-0.025em] text-[#1F1E1B] leading-tight">
              {customer.name}
            </h1>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px] text-[#5C5850]">
              {customer.phone && (
                <a
                  href={`tel:${customer.phone}`}
                  className="inline-flex items-center gap-2 min-h-[44px] text-[#5C5850] hover:text-[#1F1E1B] transition-colors duration-150"
                >
                  <Phone className="w-4 h-4 text-[#8E887D]" />
                  <span className="tabular-nums">{customer.phone}</span>
                </a>
              )}
              {customer.email && (
                <a
                  href={`mailto:${customer.email}`}
                  className="inline-flex items-center gap-2 min-h-[44px] text-[#5C5850] hover:text-[#1F1E1B] transition-colors duration-150"
                >
                  <Mail className="w-4 h-4 text-[#8E887D]" />
                  <span>{customer.email}</span>
                </a>
              )}
              {customer.address && mapsUrl && (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 min-h-[44px] text-[#5C5850] hover:text-[#1F1E1B] transition-colors duration-150"
                >
                  <MapPin className="w-4 h-4 text-[#8E887D]" />
                  <span>{customer.address}</span>
                </a>
              )}
              {!customer.phone && !customer.email && !customer.address && (
                <span className="text-[#8E887D]">No contact details on file</span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 w-full md:w-auto">
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="flex-1 md:flex-none min-h-[48px] px-5 rounded-[10px] bg-[#F2EFE9] border border-[#E5E0D6] text-[15px] font-medium text-[#1F1E1B] hover:bg-[#E9E4DB] active:scale-[0.98] transition-all duration-150"
            >
              Edit customer
            </button>
            <button
              type="button"
              onClick={() => onStartEstimate(customer)}
              className="flex-1 md:flex-none min-h-[48px] px-5 rounded-[10px] bg-[#262420] text-[15px] font-semibold text-[#FAF9F6] hover:bg-[#3A3731] active:scale-[0.98] transition-all duration-150"
            >
              Start estimate
            </button>
          </div>
        </section>

        {/* Job History — Hairline rows directly on canvas */}
        <section aria-labelledby="customer-jobs-heading" className="space-y-4">
          <div className="flex items-baseline justify-between gap-4">
            <h2
              id="customer-jobs-heading"
              className="text-[18px] font-semibold tracking-[-0.015em] text-[#1F1E1B]"
            >
              Job history
            </h2>
            <span className="text-[14px] text-[#8E887D] tabular-nums">
              {customerEstimates.length} {customerEstimates.length === 1 ? 'job' : 'jobs'}
            </span>
          </div>

          {customerEstimates.length === 0 ? (
            <div className="py-12 border-t border-b border-[#E5E0D6] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-[16px] font-medium text-[#1F1E1B]">
                  No project history yet
                </p>
                <p className="text-[15px] text-[#8E887D] mt-1">
                  Start an estimate to record measurements and pricing for {customer.name}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onStartEstimate(customer)}
                className="min-h-[44px] px-4 rounded-[10px] bg-[#F2EFE9] border border-[#E5E0D6] text-[15px] font-medium text-[#1F1E1B] hover:bg-[#E9E4DB] active:scale-[0.98] transition-all duration-150 shrink-0"
              >
                Start estimate
              </button>
            </div>
          ) : (
            <div className="border-t border-b border-[#E5E0D6] divide-y divide-[#E5E0D6]">
              {/* Desktop Column Header */}
              <div className="hidden sm:grid sm:grid-cols-[1fr_140px_140px_96px] items-center gap-4 py-3 text-[13px] font-medium text-[#8E887D]">
                <span>Date</span>
                <span>Status</span>
                <span className="text-right">Quote</span>
                <span className="text-right">Action</span>
              </div>

              {customerEstimates.map((est) => (
                <button
                  key={est.id}
                  type="button"
                  onClick={() => onLoadEstimate(est)}
                  className="w-full text-left py-4 px-1 -mx-1 rounded-none hover:bg-[#F2EFE9] active:bg-[#EBE6DD] transition-colors duration-150 flex items-center justify-between gap-4 sm:grid sm:grid-cols-[1fr_140px_140px_96px]"
                >
                  <div className="min-w-0">
                    <span className="block text-[16px] font-medium text-[#1F1E1B] tabular-nums">
                      {new Date(est.date).toLocaleDateString()}
                    </span>
                    <span
                      className={`sm:hidden inline-flex items-center mt-1 px-2 py-0.5 rounded-[6px] text-[12px] font-medium whitespace-nowrap ${getStatusStyle(
                        est.status
                      )}`}
                    >
                      {est.status}
                    </span>
                  </div>

                  <div className="hidden sm:flex items-center">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-[6px] text-[13px] font-medium ${getStatusStyle(
                        est.status
                      )}`}
                    >
                      {est.status}
                    </span>
                  </div>

                  <div className="text-right">
                    <span className="text-[16px] font-semibold text-[#1F1E1B] tabular-nums">
                      ${(est.totalValue || 0).toLocaleString()}
                    </span>
                    <span className="sm:hidden block text-[13px] text-[#8E887D] mt-0.5">
                      Open quote
                    </span>
                  </div>

                  <div className="hidden sm:block text-right text-[14px] font-medium text-[#5C5850]">
                    Open
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {isModalOpen && (
          <CustomerDialog
            customer={customer}
            onSave={onSaveCustomer}
            onClose={() => setIsModalOpen(false)}
          />
        )}
      </div>
    );
  }

  // Customers List View — borderless hairline rows directly on #FAF9F6 canvas
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] sm:text-[32px] font-bold tracking-[-0.025em] text-[#1F1E1B] leading-tight">
            Customers
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 rounded-[10px] bg-[#262420] text-[15px] font-semibold text-[#FAF9F6] hover:bg-[#3A3731] active:scale-[0.98] transition-all duration-150"
        >
          <Plus className="w-[18px] h-[18px]" />
          <span>Add customer</span>
        </button>
      </header>

      {/* Soft Tonal Search Input directly on canvas */}
      {(activeCustomers.length > 0 || query) && (
        <div className="relative">
          <Search
            className="w-[18px] h-[18px] text-[#8E887D] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search customers by name, phone, email, or address"
            aria-label="Search customers"
            className="w-full min-h-[48px] pl-10 pr-11 rounded-[10px] bg-[#F2EFE9] border border-transparent text-[16px] text-[#1F1E1B] placeholder:text-[#8E887D] focus:outline-none focus:border-[#C9C2B5] focus:bg-[#FAF9F6] transition-colors duration-150"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-[#8E887D] hover:text-[#1F1E1B] transition-colors duration-150"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Full-Width Hairline Customer List */}
      {!activeCustomers.length ? (
        <div className="py-14 border-t border-b border-[#E5E0D6] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-[16px] font-medium text-[#1F1E1B]">
              No active customers yet
            </p>
            <p className="text-[15px] text-[#8E887D] mt-1">
              Add your first customer to keep job history and contact details in one place.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 rounded-[10px] bg-[#262420] text-[15px] font-semibold text-[#FAF9F6] hover:bg-[#3A3731] active:scale-[0.98] transition-all duration-150 shrink-0"
          >
            <Plus className="w-[18px] h-[18px]" />
            <span>Add customer</span>
          </button>
        </div>
      ) : !matchingCustomers.length ? (
        <div className="py-12 border-t border-b border-[#E5E0D6] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-[16px] text-[#5C5850]">
            No customers matching <span className="font-medium text-[#1F1E1B]">“{query}”</span>.
          </p>
          <button
            type="button"
            onClick={() => setQuery('')}
            className="min-h-[44px] px-4 rounded-[10px] bg-[#F2EFE9] border border-[#E5E0D6] text-[15px] font-medium text-[#1F1E1B] hover:bg-[#E9E4DB] active:scale-[0.98] transition-all duration-150 shrink-0"
          >
            Clear search
          </button>
        </div>
      ) : (
        <ul className="border-t border-b border-[#E5E0D6] divide-y divide-[#E5E0D6]">
          {matchingCustomers.map((c) => {
            const jobs = state.savedEstimates.filter(
              (e) => e.customerId === c.id || e.customer?.id === c.id
            ).length;
            const contactLine = [c.phone, c.email].filter(Boolean).join(' · ') || 'No contact details';

            return (
              <li
                key={c.id}
                className="flex items-center gap-2 hover:bg-[#F2EFE9] transition-colors duration-150"
              >
                <button
                  type="button"
                  onClick={() => onSelectCustomer(c.id)}
                  className="flex-1 min-w-0 min-h-[64px] py-4 pl-2 pr-2 text-left flex items-center justify-between gap-4 rounded-none"
                >
                  <span className="min-w-0">
                    <span className="block text-[16px] font-semibold text-[#1F1E1B] truncate">
                      {c.name}
                    </span>
                    <span className="block text-[14px] text-[#5C5850] truncate mt-0.5 tabular-nums">
                      {contactLine}
                    </span>
                  </span>
                  <span className="shrink-0 text-[14px] font-medium text-[#8E887D] tabular-nums text-right">
                    {jobs} {jobs === 1 ? 'job' : 'jobs'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onArchiveCustomer(c.id)}
                  aria-label={`Archive ${c.name}`}
                  title={`Archive ${c.name}`}
                  className="shrink-0 min-w-[44px] min-h-[44px] mr-1 inline-flex items-center justify-center rounded-[8px] text-[#8E887D] hover:text-[#B83232] hover:bg-[#B83232]/10 active:scale-[0.96] transition-all duration-150"
                >
                  <Archive className="w-[18px] h-[18px]" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {isModalOpen && (
        <CustomerDialog
          onSave={onSaveCustomer}
          onClose={() => setIsModalOpen(false)}
        />
      )}
    </div>
  );
};
