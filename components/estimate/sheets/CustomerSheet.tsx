import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { CustomerProfile } from '../../../types';
import { generateDraftId } from '../../../utils/estimatePricing';
import { BottomSheet } from '../shared/BottomSheet';

interface CustomerSheetProps {
  open: boolean;
  existingCustomers: CustomerProfile[];
  initialCustomer?: CustomerProfile | null;
  onClose: () => void;
  onSelectExisting: (customer: CustomerProfile) => void;
  onApply: (customer: CustomerProfile) => void;
}

const normalizeDigits = (val: string) => val.replace(/\D/g, '');
const normalizeEmail = (val: string) => val.trim().toLowerCase();

export const CustomerSheet: React.FC<CustomerSheetProps> = ({
  open,
  existingCustomers,
  initialCustomer,
  onClose,
  onSelectExisting,
  onApply,
}) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [zip, setZip] = useState('');
  const [email, setEmail] = useState('');
  const [showCityState, setShowCityState] = useState(false);
  const [nameError, setNameError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(initialCustomer?.name || '');
    setPhone(initialCustomer?.phone || '');
    setAddress(initialCustomer?.address || '');
    setCity(initialCustomer?.city || '');
    setStateCode(initialCustomer?.state || '');
    setZip(initialCustomer?.zip || '');
    setEmail(initialCustomer?.email || '');
    setShowCityState(Boolean(initialCustomer?.city || initialCustomer?.state || initialCustomer?.zip));
    setNameError('');
  }, [open, initialCustomer]);

  const duplicateMatch = useMemo(() => {
    const cleanPhone = normalizeDigits(phone);
    const cleanEmail = normalizeEmail(email);
    if (cleanPhone.length < 7 && !cleanEmail) return null;

    return (
      existingCustomers.find((c) => {
        if (c.status === 'Archived') return false;
        if (initialCustomer?.id && c.id === initialCustomer.id) return false;
        if (cleanEmail && normalizeEmail(c.email) === cleanEmail) return true;
        if (cleanPhone.length >= 7 && normalizeDigits(c.phone) === cleanPhone) return true;
        return false;
      }) || null
    );
  }, [email, existingCustomers, initialCustomer?.id, phone]);

  const hasUnsavedChanges = useMemo(() => {
    if (!open) return false;
    return (
      name.trim() !== (initialCustomer?.name || '').trim() ||
      phone.trim() !== (initialCustomer?.phone || '').trim() ||
      address.trim() !== (initialCustomer?.address || '').trim() ||
      email.trim() !== (initialCustomer?.email || '').trim()
    );
  }, [address, email, initialCustomer, name, open, phone]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setNameError('Enter a customer name.');
      return;
    }

    const customer: CustomerProfile = {
      id: initialCustomer?.id || `cust-${generateDraftId()}`,
      name: name.trim(),
      phone: phone.trim(),
      address: address.trim(),
      city: city.trim(),
      state: stateCode.trim(),
      zip: zip.trim(),
      email: email.trim(),
      notes: initialCustomer?.notes || '',
      status: 'Active',
    };
    onApply(customer);
  };

  return (
    <BottomSheet
      open={open}
      title={initialCustomer?.name ? 'Edit customer' : 'Add customer'}
      subtitle="Saved to your customer list when you save this estimate."
      onClose={onClose}
      hasUnsavedChanges={hasUnsavedChanges}
      footer={
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[52px] px-4 rounded-[10px] border border-[#92897f] text-[#141211] font-semibold text-base hover:bg-[#f4f0e9]"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="estimate-customer-sheet-form"
            className="flex-1 min-h-[52px] px-5 rounded-[10px] bg-[#E60012] hover:bg-[#b4161e] text-white font-bold text-base active:scale-[0.98] transition-all"
          >
            Use customer
          </button>
        </div>
      }
    >
      <form id="estimate-customer-sheet-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="sheet-cust-name" className="block text-sm font-semibold text-[#141211]">
            Name
          </label>
          <input
            id="sheet-cust-name"
            type="text"
            autoComplete="name"
            enterKeyHint="next"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError('');
            }}
            placeholder="Full name or company"
            aria-invalid={Boolean(nameError)}
            className={`w-full min-h-[52px] px-3.5 rounded-[10px] border text-base font-medium text-[#141211] bg-white outline-none ${
              nameError
                ? 'border-[#E60012]'
                : 'border-[#92897f] focus:border-[#141211] focus:ring-2 focus:ring-[#a81a20]/20'
            }`}
          />
          {nameError && (
            <p role="alert" className="text-sm font-medium text-[#a81a20]">
              {nameError}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between">
            <label htmlFor="sheet-cust-phone" className="text-sm font-semibold text-[#141211]">
              Phone
            </label>
            <span className="text-sm text-[#615a53]">Optional</span>
          </div>
          <input
            id="sheet-cust-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            enterKeyHint="next"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="(260) 555-0199"
            className="w-full min-h-[52px] px-3.5 rounded-[10px] border border-[#92897f] text-base font-medium text-[#141211] bg-white outline-none focus:border-[#141211] focus:ring-2 focus:ring-[#a81a20]/20"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between">
            <label htmlFor="sheet-cust-address" className="text-sm font-semibold text-[#141211]">
              Address
            </label>
            <span className="text-sm text-[#615a53]">Optional</span>
          </div>
          <input
            id="sheet-cust-address"
            type="text"
            autoComplete="street-address"
            enterKeyHint="next"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Street address"
            className="w-full min-h-[52px] px-3.5 rounded-[10px] border border-[#92897f] text-base font-medium text-[#141211] bg-white outline-none focus:border-[#141211] focus:ring-2 focus:ring-[#a81a20]/20"
          />
        </div>

        {!showCityState ? (
          <button
            type="button"
            onClick={() => setShowCityState(true)}
            className="min-h-[44px] text-sm font-semibold text-[#a81a20] hover:underline"
          >
            + Add city, state & ZIP
          </button>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label htmlFor="sheet-cust-city" className="block text-sm font-semibold text-[#141211]">
                City
              </label>
              <input
                id="sheet-cust-city"
                type="text"
                autoComplete="address-level2"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full min-h-[52px] px-3 rounded-[10px] border border-[#92897f] text-base text-[#141211] bg-white"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="sheet-cust-state" className="block text-sm font-semibold text-[#141211]">
                State
              </label>
              <input
                id="sheet-cust-state"
                type="text"
                autoComplete="address-level1"
                value={stateCode}
                onChange={(e) => setStateCode(e.target.value)}
                className="w-full min-h-[52px] px-3 rounded-[10px] border border-[#92897f] text-base text-[#141211] bg-white"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="sheet-cust-zip" className="block text-sm font-semibold text-[#141211]">
                ZIP
              </label>
              <input
                id="sheet-cust-zip"
                type="text"
                inputMode="numeric"
                autoComplete="postal-code"
                value={zip}
                onChange={(e) => setZip(e.target.value)}
                className="w-full min-h-[52px] px-3 rounded-[10px] border border-[#92897f] text-base text-[#141211] bg-white"
              />
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between">
            <label htmlFor="sheet-cust-email" className="text-sm font-semibold text-[#141211]">
              Email
            </label>
            <span className="text-sm text-[#615a53]">Optional</span>
          </div>
          <input
            id="sheet-cust-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            enterKeyHint="done"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            className="w-full min-h-[52px] px-3.5 rounded-[10px] border border-[#92897f] text-base font-medium text-[#141211] bg-white outline-none focus:border-[#141211] focus:ring-2 focus:ring-[#a81a20]/20"
          />
        </div>

        {duplicateMatch && (
          <div
            role="status"
            className="p-3.5 rounded-[12px] bg-[#fff8e6] border border-[#e3c26b] space-y-2"
          >
            <div className="flex items-start gap-2.5 text-sm text-[#5c4300]">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-[#a17200]" />
              <div>
                <p className="font-bold">Existing customer matches this phone or email</p>
                <p className="mt-0.5">
                  {duplicateMatch.name}
                  {duplicateMatch.address ? ` · ${duplicateMatch.address}` : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectExisting(duplicateMatch)}
              className="w-full min-h-[44px] px-3 rounded-[10px] bg-white border border-[#cfa94e] text-sm font-bold text-[#141211] hover:bg-[#fdf6e2]"
            >
              Use existing {duplicateMatch.name}
            </button>
          </div>
        )}
      </form>
    </BottomSheet>
  );
};
