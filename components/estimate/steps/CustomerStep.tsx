import React, { useMemo, useState } from 'react';
import { Plus, Search, Check } from 'lucide-react';
import { CustomerProfile, EstimateRecord } from '../../../types';

interface CustomerStepProps {
  customers: CustomerProfile[];
  savedEstimates: EstimateRecord[];
  selectedCustomer: CustomerProfile;
  isNewCustomer: boolean;
  error?: string;
  onSelectCustomer: (customer: CustomerProfile) => void;
  onOpenNewCustomer: () => void;
  onEditSelectedCustomer: () => void;
}

export const CustomerStep: React.FC<CustomerStepProps> = ({
  customers,
  savedEstimates,
  selectedCustomer,
  isNewCustomer,
  error,
  onSelectCustomer,
  onOpenNewCustomer,
  onEditSelectedCustomer,
}) => {
  const [search, setSearch] = useState('');

  const activeCustomers = useMemo(
    () => (customers || []).filter((c) => c && c.status !== 'Archived'),
    [customers]
  );

  // Prioritize up to 5 most recently used customers based on saved jobs
  const recentCustomers = useMemo(() => {
    const activeById = new Map<string, CustomerProfile>();
    activeCustomers.forEach((c) => activeById.set(c.id, c));

    const sortedJobs = [...(savedEstimates || [])]
      .filter((e) => e && e.status !== 'Archived' && e.customerId)
      .sort((a, b) => (b.updatedAt || b.date || '').localeCompare(a.updatedAt || a.date || ''));

    const recent: CustomerProfile[] = [];
    const seen = new Set<string>();
    for (const job of sortedJobs) {
      if (recent.length >= 5) break;
      const cust = activeById.get(job.customerId);
      if (cust && !seen.has(cust.id)) {
        seen.add(cust.id);
        recent.push(cust);
      }
    }
    return recent;
  }, [activeCustomers, savedEstimates]);

  const query = search.trim().toLowerCase();

  const filteredCustomers = useMemo(() => {
    if (!query) return activeCustomers;
    const digitsQuery = query.replace(/\D/g, '');
    return activeCustomers.filter((c) => {
      const hay = `${c.name} ${c.address} ${c.city} ${c.state} ${c.email} ${c.phone}`.toLowerCase();
      if (hay.includes(query)) return true;
      if (digitsQuery.length >= 3 && c.phone.replace(/\D/g, '').includes(digitsQuery)) return true;
      return false;
    });
  }, [activeCustomers, query]);

  const otherCustomers = useMemo(() => {
    if (query) return filteredCustomers;
    const recentIds = new Set(recentCustomers.map((c) => c.id));
    return activeCustomers
      .filter((c) => !recentIds.has(c.id))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [activeCustomers, filteredCustomers, query, recentCustomers]);

  const formatSubline = (c: CustomerProfile) => {
    const parts = [c.address, c.city, c.phone].filter((p) => p && p.trim());
    return parts.join(' · ');
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[26px] leading-[1.15] font-bold tracking-[-0.03em] text-[#141211]">
          Who is this estimate for?
        </h1>
        {error && (
          <p role="alert" className="mt-2 text-sm font-semibold text-[#a81a20]">
            {error}
          </p>
        )}
      </div>

      {/* Currently selected customer banner (when returning or editing an existing job) */}
      {selectedCustomer.name.trim() && (
        <div className="bg-white rounded-[16px] border border-[#141211]/20 px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#615a53]">
              Selected customer{isNewCustomer ? ' · New' : ''}
            </div>
            <div className="text-base font-bold text-[#141211] truncate mt-0.5">
              {selectedCustomer.name}
            </div>
            {formatSubline(selectedCustomer) && (
              <div className="text-sm text-[#615a53] truncate">
                {formatSubline(selectedCustomer)}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onEditSelectedCustomer}
            className="min-h-[44px] px-3 rounded-[10px] text-sm font-bold text-[#a81a20] hover:bg-[#f4f0e9] shrink-0"
          >
            Edit
          </button>
        </div>
      )}

      {/* Search input */}
      <div className="relative">
        <Search className="w-5 h-5 text-[#615a53] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, phone, address"
          aria-label="Search customers"
          className="w-full min-h-[52px] pl-11 pr-4 rounded-[10px] border border-[#92897f] bg-white text-base text-[#141211] placeholder:text-[#736b62] outline-none focus:border-[#141211] focus:ring-2 focus:ring-[#a81a20]/20"
        />
      </div>

      {/* Add new customer trigger */}
      <button
        type="button"
        onClick={onOpenNewCustomer}
        className="w-full min-h-[52px] px-4 rounded-[12px] bg-white border border-[#92897f] text-[#141211] font-bold text-base flex items-center gap-2.5 hover:bg-[#ebe4d9]/60 active:scale-[0.99] transition-all"
      >
        <Plus className="w-5 h-5 text-[#E60012]" />
        <span>Add new customer</span>
      </button>

      {/* Recent customers (when not searching) */}
      {!query && recentCustomers.length > 0 && (
        <section aria-labelledby="recent-customers-heading" className="space-y-2">
          <h2 id="recent-customers-heading" className="text-sm font-bold text-[#615a53] px-1">
            Recent customers
          </h2>
          <div className="bg-white rounded-[16px] border border-[#dfd9d0] divide-y divide-[#dfd9d0] overflow-hidden">
            {recentCustomers.map((c) => {
              const isSelected = c.id === selectedCustomer.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectCustomer(c)}
                  className={`w-full min-h-[60px] px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors ${
                    isSelected ? 'bg-[#fdf3f3]' : 'hover:bg-[#f4f0e9]/70 active:bg-[#ebe4d9]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-base font-bold text-[#141211] truncate">{c.name}</div>
                    {formatSubline(c) && (
                      <div className="text-sm text-[#615a53] truncate mt-0.5">
                        {formatSubline(c)}
                      </div>
                    )}
                  </div>
                  {isSelected && <Check className="w-5 h-5 text-[#E60012] shrink-0" />}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Search results or remaining customers */}
      {otherCustomers.length > 0 ? (
        <section aria-labelledby="all-customers-heading" className="space-y-2">
          <h2 id="all-customers-heading" className="text-sm font-bold text-[#615a53] px-1">
            {query
              ? `Matching customers (${otherCustomers.length})`
              : recentCustomers.length > 0
              ? 'All customers'
              : 'Customers'}
          </h2>
          <div className="bg-white rounded-[16px] border border-[#dfd9d0] divide-y divide-[#dfd9d0] overflow-hidden">
            {otherCustomers.map((c) => {
              const isSelected = c.id === selectedCustomer.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectCustomer(c)}
                  className={`w-full min-h-[60px] px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors ${
                    isSelected ? 'bg-[#fdf3f3]' : 'hover:bg-[#f4f0e9]/70 active:bg-[#ebe4d9]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-base font-bold text-[#141211] truncate">{c.name}</div>
                    {formatSubline(c) && (
                      <div className="text-sm text-[#615a53] truncate mt-0.5">
                        {formatSubline(c)}
                      </div>
                    )}
                  </div>
                  {isSelected && <Check className="w-5 h-5 text-[#E60012] shrink-0" />}
                </button>
              );
            })}
          </div>
        </section>
      ) : query ? (
        <div className="bg-white rounded-[16px] border border-[#dfd9d0] p-6 text-center space-y-3">
          <p className="text-base font-semibold text-[#141211]">No matching customers</p>
          <p className="text-sm text-[#615a53]">
            Try a different search or add a new customer for this estimate.
          </p>
          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => setSearch('')}
              className="min-h-[48px] px-4 rounded-[10px] border border-[#92897f] text-sm font-semibold text-[#141211]"
            >
              Clear search
            </button>
            <button
              type="button"
              onClick={onOpenNewCustomer}
              className="min-h-[48px] px-4 rounded-[10px] bg-[#E60012] text-white text-sm font-bold"
            >
              Add customer
            </button>
          </div>
        </div>
      ) : activeCustomers.length === 0 ? (
        <div className="bg-white rounded-[16px] border border-[#dfd9d0] p-6 text-center space-y-2">
          <p className="text-base font-semibold text-[#141211]">No saved customers yet</p>
          <p className="text-sm text-[#615a53]">
            Tap Add new customer above to start your first estimate.
          </p>
        </div>
      ) : null}
    </div>
  );
};
