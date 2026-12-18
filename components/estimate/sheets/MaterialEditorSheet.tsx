import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { InventoryItem, WarehouseItem } from '../../../types';
import { formatMoney, generateDraftId, parseDraftNumber, roundCents } from '../../../utils/estimatePricing';
import { BottomSheet } from '../shared/BottomSheet';
import { CurrencyInput } from '../shared/CurrencyInput';
import { QuantityInput } from '../shared/QuantityInput';

interface MaterialEditorSheetProps {
  open: boolean;
  editingItem: InventoryItem | null;
  warehouseItems: WarehouseItem[];
  onClose: () => void;
  onApply: (item: InventoryItem, saveToWarehouse?: boolean) => void;
  onDelete?: () => void;
}

export const MaterialEditorSheet: React.FC<MaterialEditorSheetProps> = ({
  open,
  editingItem,
  warehouseItems,
  onClose,
  onApply,
  onDelete,
}) => {
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('each');
  const [qtyStr, setQtyStr] = useState('1');
  const [unitCostStr, setUnitCostStr] = useState('');
  const [saveToWarehouse, setSaveToWarehouse] = useState(false);
  const [linkedWarehouseId, setLinkedWarehouseId] = useState<string | undefined>(undefined);
  const [errors, setErrors] = useState<{ name?: string; qty?: string }>({});

  useEffect(() => {
    if (!open) return;
    if (editingItem) {
      setName(editingItem.name);
      setUnit(editingItem.unit || 'each');
      setQtyStr(String(editingItem.quantity || 1));
      setUnitCostStr(editingItem.unitCost !== undefined ? String(editingItem.unitCost) : '');
      setLinkedWarehouseId(editingItem.warehouseItemId);
      setSaveToWarehouse(false);
    } else {
      setName('');
      setUnit('rolls');
      setQtyStr('1');
      setUnitCostStr('');
      setLinkedWarehouseId(undefined);
      setSaveToWarehouse(false);
    }
    setErrors({});
  }, [editingItem, open]);

  const linkedWarehouse = useMemo(
    () => warehouseItems.find((w) => w.id === linkedWarehouseId) || null,
    [linkedWarehouseId, warehouseItems]
  );

  // Detect ambiguous name match to an existing warehouse item for custom entries
  const matchingWarehouseByName = useMemo(() => {
    if (linkedWarehouseId) return null;
    const clean = name.trim().toLowerCase();
    if (!clean) return null;
    return warehouseItems.find((w) => w.name.trim().toLowerCase() === clean) || null;
  }, [linkedWarehouseId, name, warehouseItems]);

  const numericQty = parseDraftNumber(qtyStr);
  const numericCost = parseDraftNumber(unitCostStr);
  const lineTotal = roundCents(numericQty * numericCost);
  const exceedsStock = Boolean(linkedWarehouse && numericQty > linkedWarehouse.quantity);

  const handleApply = () => {
    const nextErrors: { name?: string; qty?: string } = {};
    if (!name.trim()) nextErrors.name = 'Enter a material name.';
    if (numericQty <= 0) nextErrors.qty = 'Enter quantity greater than 0.';
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    onApply(
      {
        id: editingItem?.id || `mat-${generateDraftId()}`,
        warehouseItemId: linkedWarehouseId,
        name: name.trim(),
        unit: unit.trim() || 'each',
        quantity: numericQty,
        unitCost: roundCents(numericCost),
      },
      !linkedWarehouseId && saveToWarehouse
    );
  };

  return (
    <BottomSheet
      open={open}
      title={editingItem ? 'Edit material' : 'Custom supply'}
      subtitle={
        linkedWarehouse
          ? `Linked to warehouse · ${linkedWarehouse.quantity} ${linkedWarehouse.unit} in stock`
          : 'One-time supply for this estimate'
      }
      onClose={onClose}
      footer={
        <div className="space-y-3">
          <div className="flex items-center justify-between text-base">
            <span className="font-semibold text-[#615a53]">Subtotal</span>
            <span className="font-bold text-[#141211] tabular-nums">{formatMoney(lineTotal)}</span>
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
              onClick={handleApply}
              className="flex-1 min-h-[52px] px-5 rounded-[10px] bg-[#E60012] hover:bg-[#b4161e] text-white font-bold text-base active:scale-[0.98] transition-all"
            >
              {editingItem ? 'Save material' : 'Add material'}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="mat-name" className="block text-sm font-semibold text-[#141211]">
            Material name
          </label>
          <input
            id="mat-name"
            type="text"
            value={name}
            disabled={Boolean(linkedWarehouse)}
            onChange={(e) => {
              setName(e.target.value);
              if (errors.name) setErrors((p) => ({ ...p, name: undefined }));
            }}
            placeholder="e.g. Plastic sheeting, Poly tape"
            className="w-full min-h-[52px] px-3.5 rounded-[10px] border border-[#92897f] text-base font-medium text-[#141211] bg-white disabled:bg-[#f4f0e9] disabled:text-[#615a53]"
          />
          {errors.name && (
            <p role="alert" className="text-sm font-medium text-[#a81a20]">
              {errors.name}
            </p>
          )}
        </div>

        {matchingWarehouseByName && (
          <div className="p-3.5 rounded-[12px] bg-[#fff8e6] border border-[#e3c26b] space-y-2">
            <p className="text-sm text-[#5c4300]">
              <strong>{matchingWarehouseByName.name}</strong> already exists in your warehouse ({matchingWarehouseByName.quantity} {matchingWarehouseByName.unit} @ {formatMoney(matchingWarehouseByName.unitCost)}). Link it so inventory tracks accurately?
            </p>
            <button
              type="button"
              onClick={() => {
                setLinkedWarehouseId(matchingWarehouseByName.id);
                setName(matchingWarehouseByName.name);
                setUnit(matchingWarehouseByName.unit);
                setUnitCostStr(String(matchingWarehouseByName.unitCost));
                setSaveToWarehouse(false);
              }}
              className="w-full min-h-[44px] px-3 rounded-[10px] bg-white border border-[#cfa94e] text-sm font-bold text-[#141211]"
            >
              Link to warehouse item
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="mat-unit" className="block text-sm font-semibold text-[#141211]">
              Unit
            </label>
            <input
              id="mat-unit"
              type="text"
              value={unit}
              disabled={Boolean(linkedWarehouse)}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="rolls, boxes, each"
              className="w-full min-h-[52px] px-3.5 rounded-[10px] border border-[#92897f] text-base text-[#141211] bg-white disabled:bg-[#f4f0e9]"
            />
          </div>

          <CurrencyInput
            id="mat-unit-cost"
            label="Unit cost"
            value={unitCostStr}
            onChange={setUnitCostStr}
          />
        </div>

        <QuantityInput
          id="mat-qty"
          label="Quantity"
          value={qtyStr}
          unit={unit || 'units'}
          onChange={(v) => {
            setQtyStr(v);
            if (errors.qty) setErrors((p) => ({ ...p, qty: undefined }));
          }}
          error={errors.qty}
        />

        {exceedsStock && linkedWarehouse && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-[12px] bg-[#fff8e6] border border-[#e3c26b] text-sm text-[#5c4300]">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-[#a17200]" />
            <span>
              Planned usage ({numericQty} {linkedWarehouse.unit}) exceeds current warehouse stock ({linkedWarehouse.quantity} {linkedWarehouse.unit}). You can still continue.
            </span>
          </div>
        )}

        {!linkedWarehouse && !editingItem && (
          <label className="flex items-center gap-3 min-h-[48px] cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={saveToWarehouse}
              onChange={(e) => setSaveToWarehouse(e.target.checked)}
              className="estimate-checkbox"
            />
            <span className="text-sm font-medium text-[#141211]">
              Also add this item to warehouse inventory
            </span>
          </label>
        )}

        {editingItem && onDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-[10px] border border-[#f0c7c9] text-[#a81a20] font-semibold text-base hover:bg-[#fdf3f3]"
          >
            <Trash2 className="w-4 h-4" />
            Remove from estimate
          </button>
        )}
      </div>
    </BottomSheet>
  );
};
