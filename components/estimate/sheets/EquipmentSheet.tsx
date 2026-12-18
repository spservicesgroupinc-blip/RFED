import React, { useEffect, useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { EquipmentItem } from '../../../types';
import { BottomSheet } from '../shared/BottomSheet';

interface EquipmentSheetProps {
  open: boolean;
  companyEquipment: EquipmentItem[];
  selectedEquipment: EquipmentItem[];
  onClose: () => void;
  onApply: (equipment: EquipmentItem[]) => void;
}

export const EquipmentSheet: React.FC<EquipmentSheetProps> = ({
  open,
  companyEquipment,
  selectedEquipment,
  onClose,
  onApply,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!open) return;
    // Deduplicate by ID on open
    setSelectedIds(Array.from(new Set(selectedEquipment.map((e) => e.id))));
    setSearch('');
  }, [open, selectedEquipment]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return companyEquipment;
    return companyEquipment.filter(
      (eq) =>
        eq.name.toLowerCase().includes(q) ||
        eq.status.toLowerCase().includes(q)
    );
  }, [companyEquipment, search]);

  const hasUnsavedChanges = useMemo(() => {
    if (!open) return false;
    const orig = Array.from(new Set(selectedEquipment.map((e) => e.id))).sort().join(',');
    const curr = [...selectedIds].sort().join(',');
    return orig !== curr;
  }, [open, selectedEquipment, selectedIds]);

  const toggle = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleApply = () => {
    // Preserve exact equipment records by ID without duplicates
    const lookup = new Map<string, EquipmentItem>();
    selectedEquipment.forEach((e) => lookup.set(e.id, e));
    companyEquipment.forEach((e) => lookup.set(e.id, e));
    const next = selectedIds
      .map((id) => lookup.get(id))
      .filter((item): item is EquipmentItem => Boolean(item));
    onApply(next);
  };

  return (
    <BottomSheet
      open={open}
      title="Equipment"
      subtitle="Tracked for the crew work order. Does not add customer charges."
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
            type="button"
            onClick={handleApply}
            className="flex-1 min-h-[52px] px-5 rounded-[10px] bg-[#E60012] hover:bg-[#b4161e] text-white font-bold text-base active:scale-[0.98] transition-all"
          >
            Apply ({selectedIds.length})
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {companyEquipment.length > 5 && (
          <div className="relative">
            <Search className="w-5 h-5 text-[#615a53] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search equipment"
              className="w-full min-h-[52px] pl-11 pr-4 rounded-[10px] border border-[#92897f] text-base text-[#141211] bg-white outline-none focus:border-[#141211]"
            />
          </div>
        )}

        {filtered.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#615a53]">
            {companyEquipment.length === 0
              ? 'No equipment added in Warehouse yet.'
              : 'No matching equipment.'}
          </p>
        ) : (
          <div className="divide-y divide-[#dfd9d0] border border-[#dfd9d0] rounded-[14px] bg-white overflow-hidden">
            {filtered.map((eq) => {
              const checked = selectedIds.includes(eq.id);
              return (
                <button
                  key={eq.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => toggle(eq.id)}
                  className={`w-full min-h-[60px] px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors ${
                    checked ? 'bg-[#fdf3f3]' : 'hover:bg-[#f4f0e9]/70'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-base font-semibold text-[#141211] truncate">{eq.name}</div>
                    <div className="text-sm text-[#615a53]">
                      {eq.status}
                      {eq.lastSeen?.customerName ? ` · Last at ${eq.lastSeen.customerName}` : ''}
                    </div>
                  </div>
                  <span
                    className={`w-6 h-6 rounded-[6px] border flex items-center justify-center shrink-0 transition-colors ${
                      checked
                        ? 'bg-[#E60012] border-[#E60012] text-white'
                        : 'border-[#92897f] bg-white'
                    }`}
                  >
                    {checked && <Check className="w-4 h-4 stroke-[2.5]" />}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </BottomSheet>
  );
};
