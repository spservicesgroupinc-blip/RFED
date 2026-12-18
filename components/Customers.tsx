import { CustomerDialog } from './CustomerDialog';

import React, { useState, useEffect } from 'react';
import { Plus, Archive, Phone, Mail, MapPin, ArrowLeft } from 'lucide-react';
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

export const Customers: React.FC<CustomersProps> = ({
  state,
  viewingCustomerId,
  onSelectCustomer,
  onSaveCustomer,
  onArchiveCustomer,
  onStartEstimate,
  onLoadEstimate,
  autoOpen,
  onAutoOpenComplete
}) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  useEffect(() => {
    if (autoOpen) {
      setIsModalOpen(true);
      onAutoOpenComplete?.();
    }
  }, [autoOpen, onAutoOpenComplete]);

  const [query, setQuery] = useState('');
  const activeCustomers = state.customers.filter(c => c.status !== 'Archived');
  const matchingCustomers = activeCustomers.filter(c =>
    [c.name, c.email, c.phone].some(value => value?.toLowerCase().includes(query.trim().toLowerCase()))
  );

  // Detail View
  if (viewingCustomerId) {
    const customer = state.customers.find(c => c.id === viewingCustomerId);
    if (!customer) return <div>Customer not found.</div>;
    const customerEstimates = state.savedEstimates.filter(e => e.customerId === customer.id || e.customer?.id === customer.id);

    return (
        <div className="space-y-6 animate-in fade-in zoom-in duration-200">
             <button onClick={() => onSelectCustomer(null)} className="text-slate-400 hover:text-slate-900 flex items-center gap-2 mb-4 text-[10px] font-black uppercase tracking-widest transition-colors"> <ArrowLeft className="w-4 h-4" /> Back to customers </button>
             
            <div className="bg-white p-10 rounded-3xl border border-slate-200 shadow-sm flex flex-col md:flex-row justify-between items-start gap-8">
                <div>
                    <h2 className="text-3xl font-black text-slate-900 tracking-tight">{customer.name}</h2>
                    <div className="text-slate-400 flex flex-wrap gap-4 mt-4 font-bold text-sm">
                        {customer.phone && <span className="flex items-center gap-1.5"><Phone className="w-4 h-4 text-brand"/> {customer.phone}</span>}
                        {customer.email && <span className="flex items-center gap-1.5"><Mail className="w-4 h-4 text-brand"/> {customer.email}</span>}
                        {customer.address && <span className="flex items-center gap-1.5"><MapPin className="w-4 h-4 text-brand"/> {customer.address}</span>}
                    </div>
                </div>
                <div className="flex gap-3">
                    <button onClick={() => setIsModalOpen(true)} className="px-6 py-3 border-2 border-slate-100 rounded-2xl text-[10px] font-black uppercase tracking-widest text-slate-600 hover:bg-slate-50">Edit Lead</button>
                    <button onClick={() => onStartEstimate(customer)} className="px-6 py-3 bg-slate-900 text-white rounded-2xl text-[10px] font-black uppercase tracking-widest hover:bg-slate-800 shadow-lg shadow-slate-200">Start Estimate</button>
                </div>
            </div>
            
            <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="p-6 border-b border-slate-100 bg-slate-50 font-black uppercase text-[10px] tracking-widest text-slate-400">Job history</div>
                <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-[10px] font-black text-slate-300 uppercase tracking-widest border-b"><tr><th className="px-6 py-5">Date</th><th className="px-6 py-5">Status</th><th className="px-6 py-5">Quote</th><th className="px-6 py-5 text-right">Action</th></tr></thead>
                    <tbody>
                        {customerEstimates.map(est => (
                            <tr key={est.id} className="hover:bg-slate-50 border-b last:border-0 cursor-pointer transition-colors" onClick={() => onLoadEstimate(est)}>
                                <td className="px-6 py-5 font-bold text-slate-800">{new Date(est.date).toLocaleDateString()}</td>
                                <td className="px-6 py-5"> <span className="bg-slate-100 px-3 py-1 rounded-full text-[10px] font-black text-slate-600 uppercase tracking-tighter">{est.status}</span> </td>
                                <td className="px-6 py-5 font-mono font-black text-slate-900">${est.totalValue?.toLocaleString() || 0}</td>
                                <td className="px-6 py-5 text-right text-brand font-black uppercase text-[10px] tracking-widest">Open Quote</td>
                            </tr>
                        ))}
                        {customerEstimates.length === 0 && <tr><td colSpan={4} className="p-12 text-center text-slate-300 italic">No project history found for this lead.</td></tr>}
                    </tbody>
                    </table>
                </div>
            </div>

            {/* Modal */}
            {isModalOpen && <CustomerDialog customer={customer} onSave={onSaveCustomer} onClose={() => setIsModalOpen(false)} />}
        </div>
    );
  }

  // List View
  return (
    <div className="customers-page lg:space-y-6">
        <div className="screen-heading">
            <h1>Customers</h1>
            <button onClick={() => setIsModalOpen(true)} className="primary"><Plus size={18} /> Add customer</button>
        </div>
        {(activeCustomers.length > 7 || query) && (
          <input type="search" className="w-full px-4 border border-slate-200" value={query}
            onChange={event => setQuery(event.target.value)} placeholder="Search by name, email or phone"
            aria-label="Search customers" />
        )}
        <ul className="customer-list">
          {activeCustomers.length > 0 && !matchingCustomers.length && (
            <li>No matches. <button onClick={() => setQuery('')}>Clear search</button></li>
          )}
          {!activeCustomers.length && (
            <li className="text-slate-500">No active customers.</li>
          )}
          {matchingCustomers.map(c => {
            const jobs = state.savedEstimates.filter(e => e.customerId === c.id || e.customer?.id === c.id).length;
            return (
              <li key={c.id}>
                <button className="customer-row" onClick={() => onSelectCustomer(c.id)}>
                  <span>
                    <strong>{c.name}</strong>
                    <span>{c.phone || c.email || 'No contact details'}</span>
                  </span>
                  <span>{jobs} {jobs === 1 ? 'job' : 'jobs'}</span>
                </button>
                <button onClick={() => onArchiveCustomer(c.id)} aria-label={`Archive ${c.name}`}>
                  <Archive size={18} />
                </button>
              </li>
            );
          })}
        </ul>
        {isModalOpen && <CustomerDialog onSave={onSaveCustomer} onClose={() => setIsModalOpen(false)} />}
    </div>
  );
};
