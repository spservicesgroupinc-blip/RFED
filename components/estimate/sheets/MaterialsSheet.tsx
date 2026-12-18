import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Plus, Search } from 'lucide-react';
import { InventoryItem, WarehouseItem } from '../../../types';
import { formatMoney, generateDraftId, roundCents } from '../../../utils/estimatePricing';
import { BottomSheet } from '../shared/BottomSheet';
import { MaterialEditorSheet } from './MaterialEditorSheet';

interface MaterialsSheetProps {
  open: boolean;
  selectedItems: InventoryItem[];
  warehouseItems: WarehouseItem[];
  onClose: () => void;
  onApply: (items: InventoryItem[], newWarehouseItems: WarehouseItem[]) => void;
}

export const MaterialsSheet: React.FC<MaterialsSheetProps> = ({
  open,
  selectedItems,
  warehouseItems,
  onClose,
  onApply,
}) => {
  const [stagedItems, setStagedItems] = useState<InventoryItem[]>([]);
  const [stagedNewWarehouse, setStagedNewWarehouse] = useState<WarehouseItem[]>([]);
  const [search, setSearch] = useState('');
  const [showPicker, setShowPicker] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [addingCustom, setAddingCustom] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStagedItems(selectedItems.map((i) => ({ ...i })));
    setStagedNewWarehouse([]);
    setSearch('');
    setShowPicker(selectedItems.length === 0 && warehouseItems.length > 0);
    setEditingIndex(null);
    setAddingCustom(false);
  }, [open, selectedItems, warehouseItems.length]);

  const allWarehouseItems = useMemo(
    () => [...warehouseItems, ...stagedNewWarehouse],
    [stagedNewWarehouse, warehouseItems]
  );

  const filteredWarehouse = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allWarehouseItems;
    return allWarehouseItems.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.unit.toLowerCase().includes(q)
    );
  }, [allWarehouseItems, search]);

  const totalCost = useMemo(
    () =>
      roundCents(
        stagedItems.reduce(
          (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitCost) || 0),
          0
        )
      ),
    [stagedItems]
  );

  const hasUnsavedChanges = useMemo(() => {
    if (!open) return false;
    return JSON.stringify(stagedItems) !== JSON.stringify(selectedItems);
  }, [open, selectedItems, stagedItems]);

  const handleSelectWarehouseItem = (wh: WarehouseItem) => {
    setStagedItems((prev) => {
      // Combine repeated selections of the same warehouse item by permanent warehouseItemId
      const existingIdx = prev.findIndex((i) => i.warehouseItemId === wh.id);
      if (existingIdx >= 0) {
        const updated = [...prev];
        updated[existingIdx] = {
          ...updated[existingIdx],
          quantity: Math.round((updated[existingIdx].quantity + 1) * 100) / 100,
        };
        return updated;
      }
      return [
        ...prev,
        {
          id: `mat-${generateDraftId()}`,
          warehouseItemId: wh.id,
          name: wh.name,
          quantity: 1,
          unit: wh.unit,
          unitCost: wh.unitCost,
        },
      ];
    });
  };

  const handleSaveEditedMaterial = (item: InventoryItem, saveToWarehouse?: boolean) => {
    let finalItem = { ...item };

    if (saveToWarehouse && !item.warehouseItemId) {
      const newWh: WarehouseItem = {
        id: `wh-${generateDraftId()}`,
        name: item.name,
        quantity: 0,
        unit: item.unit,
        unitCost: item.unitCost || 0,
      };
      setStagedNewWarehouse((prev) => [...prev, newWh]);
      finalItem.warehouseItemId = newWh.id;
    }

    if (editingIndex !== null) {
      setStagedItems((prev) => prev.map((it, idx) => (idx === editingIndex ? finalItem : it)));
      setEditingIndex(null);
    } else {
      // If user linked to an existing warehouse item, merge if already selected
      setStagedItems((prev) => {
        if (finalItem.warehouseItemId) {
          const existingIdx = prev.findIndex(
            (i) => i.warehouseItemId === finalItem.warehouseItemId
          );
          if (existingIdx >= 0) {
            const copy = [...prev];
            copy[existingIdx] = {
              ...copy[existingIdx],
              quantity: Math.round((copy[existingIdx].quantity + finalItem.quantity) * 100) / 100,
              unitCost: finalItem.unitCost,
            };
            return copy;
          }
        }
        return [...prev, finalItem];
      });
      setAddingCustom(false);
    }
  };

  return (
    <>
      <BottomSheet
        open={open}
        title="Materials"
        subtitle="Customer estimate shows one combined Materials total."
        onClose={onClose}
        hasUnsavedChanges={hasUnsavedChanges}
        footer={
          <div className="space-y-3">
            <div className="flex items-center justify-between text-base">
              <span className="font-semibold text-[#615a53]">Materials total</span>
              <span className="font-bold text-[#141211] tabular-nums">{formatMoney(totalCost)}</span>
            </div>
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
                onClick={() => onApply(stagedItems, stagedNewWarehouse)}
                className="flex-1 min-h-[52px] px-5 rounded-[10px] bg-[#E60012] hover:bg-[#b4161e] text-white font-bold text-base active:scale-[0.98] transition-all"
              >
                Apply
              </button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          {/* Selected materials list */}
          {stagedItems.length > 0 && (
            <div className="space-y-1">
              <div className="text-sm font-bold text-[#615a53]">
                Selected materials ({stagedItems.length})
              </div>
              <div className="divide-y divide-[#dfd9d0] border border-[#dfd9d0] rounded-[14px] bg-white overflow-hidden">
                {stagedItems.map((item, idx) => {
                  const wh = item.warehouseItemId
                    ? allWarehouseItems.find((w) => w.id === item.warehouseItemId)
                    : null;
                  const overStock = Boolean(wh && item.quantity > wh.quantity);
                  const subtotal = roundCents((item.quantity || 0) * (item.unitCost || 0));

                  return (
                    <button
                      key={item.id || idx}
                      type="button"
                      onClick={() => setEditingIndex(idx)}
                      className="w-full min-h-[60px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#f4f0e9]/70 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-base font-semibold text-[#141211] truncate">
                          {item.name}
                        </div>
                        <div className="text-sm text-[#615a53] flex items-center gap-2 flex-wrap">
                          <span className="tabular-nums">
                            {item.quantity} {item.unit}
                          </span>
                          <span>·</span>
                          <span>{item.warehouseItemId ? 'Warehouse' : 'One-time supply'}</span>
                          {overStock && (
                            <span className="inline-flex items-center gap-1 text-[#a17200] font-semibold">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Over stock
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="text-base font-bold text-[#141211] tabular-nums shrink-0">
                        {formatMoney(subtotal)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Action triggers */}
          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={() => setShowPicker((p) => !p)}
              className="flex-1 min-h-[48px] px-4 rounded-[10px] border border-[#92897f] text-[#141211] font-semibold text-base flex items-center justify-center gap-2 hover:bg-[#f4f0e9]"
            >
              <Plus className="w-4 h-4" />
              {showPicker ? 'Hide warehouse list' : 'Add warehouse item'}
            </button>
            <button
              type="button"
              onClick={() => setAddingCustom(true)}
              className="flex-1 min-h-[48px] px-4 rounded-[10px] border border-[#dfd9d0] bg-[#f4f0e9] text-[#141211] font-semibold text-base flex items-center justify-center gap-2 hover:bg-[#ebe4d9]"
            >
              <Plus className="w-4 h-4" />
              Add custom supply
            </button>
          </div>

          {/* Searchable warehouse picker */}
          {showPicker && (
            <div className="space-y-3 pt-1">
              <div className="relative">
                <Search className="w-5 h-5 text-[#615a53] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search warehouse items"
                  className="w-full min-h-[52px] pl-11 pr-4 rounded-[10px] border border-[#92897f] text-base text-[#141211] bg-white outline-none focus:border-[#141211]"
                />
              </div>

              {filteredWarehouse.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#615a53]">
                  {allWarehouseItems.length === 0
                    ? 'No warehouse supplies added yet. Add a custom supply above.'
                    : 'No matching warehouse items.'}
                </p>
              ) : (
                <div className="divide-y divide-[#dfd9d0] border border-[#dfd9d0] rounded-[14px] bg-white overflow-hidden">
                  {filteredWarehouse.map((wh) => {
                    const selected = stagedItems.find((i) => i.warehouseItemId === wh.id);
                    return (
                      <button
                        key={wh.id}
                        type="button"
                        onClick={() => handleSelectWarehouseItem(wh)}
                        className="w-full min-h-[56px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#f4f0e9]/70 active:bg-[#ebe4d9] transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-base font-semibold text-[#141211] truncate">
                            {wh.name}
                          </div>
                          <div className="text-sm text-[#615a53] tabular-nums">
                            {wh.quantity} {wh.unit} in stock · {formatMoney(wh.unitCost)}/{wh.unit}
                          </div>
                        </div>
                        <span className="text-sm font-bold text-[#a81a20] shrink-0">
                          {selected ? `Added (${selected.quantity})` : '+ Add'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </BottomSheet>

      <MaterialEditorSheet
        open={editingIndex !== null || addingCustom}
        editingItem={editingIndex !== null ? stagedItems[editingIndex] || null : null}
        warehouseItems={allWarehouseItems}
        onClose={() => {
          setEditingIndex(null);
          setAddingCustom(false);
        }}
        onApply={handleSaveEditedMaterial}
        onDelete={
          editingIndex !== null
            ? () => {
                setStagedItems((prev) => prev.filter((_, idx) => idx !== editingIndex));
                setEditingIndex(null);
              }
            : undefined
        }
      />
    </>
  );
};
