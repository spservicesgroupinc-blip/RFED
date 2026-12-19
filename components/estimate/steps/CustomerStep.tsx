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
    <div className="space-y-6">
      <div>
        <h1 className="text-[26px] leading-[1.15] font-bold tracking-[-0.03em] text-[#1F1E1B]">
          Who is this estimate for?
        </h1>
        {error && (
          <p role="alert" className="mt-2 text-sm font-medium text-[#B83232]">
            {error}
          </p>
        )}
      </div>

      {/* Currently selected customer strip */}
      {selectedCustomer.name.trim() && (
        <div className="bg-[#F2EFE9] border-y border-[#E5E0D6] px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#8E887D]">
              Selected customer{isNewCustomer ? ' · New' : ''}
            </div>
            <div className="text-base font-semibold text-[#1F1E1B] truncate mt-0.5">
              {selectedCustomer.name}
            </div>
            {formatSubline(selectedCustomer) && (
              <div className="text-sm text-[#5C5850] truncate">
                {formatSubline(selectedCustomer)}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onEditSelectedCustomer}
            className="min-h-[44px] px-3 rounded-[9px] text-sm font-medium text-[#1F1E1B] hover:bg-[#E5E0D6]/60 shrink-0 transition-colors duration-150"
          >
            Edit
          </button>
        </div>
      )}

      {/* Search & New Customer controls directly on canvas */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#8E887D] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, address"
            aria-label="Search customers"
            className="w-full min-h-[48px] pl-10 pr-4 rounded-[9px] bg-[#F2EFE9] border border-transparent focus:border-[#C9C2B5] focus:bg-[#FAF9F6] text-base text-[#1F1E1B] placeholder:text-[#8E887D] outline-none transition-colors duration-150"
          />
        </div>

        <button
          type="button"
          onClick={onOpenNewCustomer}
          className="min-h-[48px] px-4 rounded-[9px] bg-[#262420] hover:bg-[#3A3731] active:scale-[0.98] text-[#FAF9F6] font-semibold text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all duration-150 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New customer</span>
        </button>
      </div>

      {/* Recent customers hairline list */}
      {!query && recentCustomers.length > 0 && (
        <section aria-labelledby="recent-customers-heading" className="space-y-2">
          <h2 id="recent-customers-heading" className="text-xs font-medium text-[#8E887D]">
            Recent customers
          </h2>
          <div className="architectural-list border-t border-b border-[#E5E0D6] divide-y divide-[#E5E0D6]">
            {recentCustomers.map((c) => {
              const isSelected = c.id === selectedCustomer.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectCustomer(c)}
                  className={`w-full min-h-[60px] py-3.5 px-1 flex items-center justify-between gap-3 text-left transition-colors duration-150 ${
                    isSelected ? 'bg-[#F2EFE9]' : 'hover:bg-[#F2EFE9]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-base font-semibold text-[#1F1E1B] truncate">{c.name}</div>
                    {formatSubline(c) && (
                      <div className="text-sm text-[#5C5850] truncate mt-0.5">
                        {formatSubline(c)}
                      </div>
                    )}
                  </div>
                  {isSelected && <Check className="w-4 h-4 text-[#1F1E1B] shrink-0" />}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Search results or remaining customers */}
      {otherCustomers.length > 0 ? (
        <section aria-labelledby="all-customers-heading" className="space-y-2">
          <h2 id="all-customers-heading" className="text-xs font-medium text-[#8E887D]">
            {query
              ? `Matching customers (${otherCustomers.length})`
              : recentCustomers.length > 0
              ? 'All customers'
              : 'Customers'}
          </h2>
          <div className="architectural-list border-t border-b border-[#E5E0D6] divide-y divide-[#E5E0D6]">
            {otherCustomers.map((c) => {
              const isSelected = c.id === selectedCustomer.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectCustomer(c)}
                  className={`w-full min-h-[60px] py-3.5 px-1 flex items-center justify-between gap-3 text-left transition-colors duration-150 ${
                    isSelected ? 'bg-[#F2EFE9]' : 'hover:bg-[#F2EFE9]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-base font-semibold text-[#1F1E1B] truncate">{c.name}</div>
                    {formatSubline(c) && (
                      <div className="text-sm text-[#5C5850] truncate mt-0.5">
                        {formatSubline(c)}
                      </div>
                    )}
                  </div>
                  {isSelected && <Check className="w-4 h-4 text-[#1F1E1B] shrink-0" />}
                </button>
              );
            })}
          </div>
        </section>
      ) : query ? (
        <div className="border-t border-[#E5E0D6] py-10 text-center space-y-3">
          <p className="text-base font-semibold text-[#1F1E1B]">No matching customers</p>
          <p className="text-sm text-[#8E887D]">
            Try a different search or add a new customer for this estimate.
          </p>
          <div className="flex items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setSearch('')}
              className="min-h-[44px] px-4 rounded-[9px] bg-[#F2EFE9] hover:bg-[#E9E4DB] text-sm font-medium text-[#1F1E1B]"
            >
              Clear search
            </button>
            <button
              type="button"
              onClick={onOpenNewCustomer}
              className="min-h-[44px] px-4 rounded-[9px] bg-[#262420] hover:bg-[#3A3731] text-[#FAF9F6] text-sm font-semibold"
            >
              New customer
            </button>
          </div>
        </div>
      ) : activeCustomers.length === 0 ? (
        <div className="border-t border-[#E5E0D6] py-10 text-center space-y-2">
          <p className="text-base font-semibold text-[#1F1E1B]">No saved customers yet</p>
          <p className="text-sm text-[#8E887D]">
            Tap New customer above to start your first estimate.
          </p>
        </div>
      ) : null}
    </div>
  );
};
