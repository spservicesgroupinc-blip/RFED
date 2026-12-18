import React, { useEffect, useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { EstimatePricingLine } from '../../../types';
import { formatMoneyExact, parseDraftNumber, roundCents } from '../../../utils/estimatePricing';
import { BottomSheet } from '../shared/BottomSheet';
import { CurrencyInput } from '../shared/CurrencyInput';

interface EstimateLineSheetProps {
  open: boolean;
  line: EstimatePricingLine | null;
  isNewCustom?: boolean;
  onClose: () => void;
  onApply: (updated: { item: string; description: string; qty: string; amount: number }) => void;
  onRestoreCalculated?: () => void;
  onRemove?: () => void;
}

export const EstimateLineSheet: React.FC<EstimateLineSheetProps> = ({
  open,
  line,
  isNewCustom = false,
  onClose,
  onApply,
  onRestoreCalculated,
  onRemove,
}) => {
  const [item, setItem] = useState('');
  const [description, setDescription] = useState('');
  const [qty, setQty] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [itemError, setItemError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (line && !isNewCustom) {
      setItem(line.item);
      setDescription(line.description || '');
      setQty(line.qty || '');
      setAmountStr(line.amount.toFixed(2));
    } else {
      setItem('');
      setDescription('');
      setQty('1');
      setAmountStr('');
    }
    setItemError('');
  }, [isNewCustom, line, open]);

  const isGenerated = Boolean(line && !isNewCustom && line.sourceKey !== 'custom');

  const handleApply = () => {
    if (!item.trim()) {
      setItemError('Enter a line item name.');
      return;
    }
    onApply({
      item: item.trim(),
      description: description.trim(),
      qty: qty.trim() || '1',
      amount: roundCents(parseDraftNumber(amountStr)),
    });
  };

  return (
    <BottomSheet
      open={open}
      title={isNewCustom ? 'Add line item' : 'Edit line item'}
      subtitle={
        isGenerated
          ? 'Line amount is the complete customer charge. Editing text does not alter planned inventory.'
          : 'Custom customer-facing line item.'
      }
      onClose={onClose}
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
            {isNewCustom ? 'Add line' : 'Apply'}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {isGenerated && line?.hasRecalculationDelta && (
          <div className="p-3.5 rounded-[12px] bg-[#fff8e6] border border-[#e3c26b] text-sm text-[#5c4300]">
            Measurements or settings changed since this override. Recalculated amount is{' '}
            <strong className="tabular-nums">{formatMoneyExact(line.calculatedAmount)}</strong>.
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="line-item-name" className="block text-sm font-semibold text-[#141211]">
            Item
          </label>
          <input
            id="line-item-name"
            type="text"
            value={item}
            onChange={(e) => {
              setItem(e.target.value);
              if (itemError) setItemError('');
            }}
            placeholder="e.g. Wall insulation, Mobilization"
            className={`w-full min-h-[52px] px-3.5 rounded-[10px] border text-base font-medium text-[#141211] bg-white ${
              itemError ? 'border-[#E60012]' : 'border-[#92897f]'
            }`}
          />
          {itemError && (
            <p role="alert" className="text-sm font-medium text-[#a81a20]">
              {itemError}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="line-item-desc" className="block text-sm font-semibold text-[#141211]">
            Description
          </label>
          <textarea
            id="line-item-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Customer-facing scope details"
            className="w-full p-3.5 rounded-[10px] border border-[#92897f] text-base text-[#141211] bg-white resize-none"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="line-item-qty" className="block text-sm font-semibold text-[#141211]">
            Quantity / coverage
          </label>
          <input
            id="line-item-qty"
            type="text"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            placeholder="e.g. 1,400 ft²"
            className="w-full min-h-[52px] px-3.5 rounded-[10px] border border-[#92897f] text-base text-[#141211] bg-white"
          />
        </div>

        <CurrencyInput
          id="line-item-amount"
          label="Line amount"
          value={amountStr}
          onChange={setAmountStr}
          helperText={
            isGenerated && line
              ? `Calculated amount: ${formatMoneyExact(line.calculatedAmount)}`
              : undefined
          }
          enterKeyHint="done"
        />

        {isGenerated && line?.isEdited && onRestoreCalculated && (
          <button
            type="button"
            onClick={onRestoreCalculated}
            className="w-full min-h-[48px] px-4 rounded-[10px] border border-[#92897f] text-[#141211] font-semibold text-base flex items-center justify-center gap-2 hover:bg-[#f4f0e9]"
          >
            <RotateCcw className="w-4 h-4" />
            Restore calculated amount ({formatMoneyExact(line.calculatedAmount)})
          </button>
        )}

        {!isNewCustom && onRemove && (
          <button
            type="button"
            onClick={onRemove}
            className="w-full min-h-[48px] px-4 rounded-[10px] border border-[#f0c7c9] text-[#a81a20] font-semibold text-base flex items-center justify-center gap-2 hover:bg-[#fdf3f3]"
          >
            <Trash2 className="w-4 h-4" />
            {isGenerated ? 'Hide from customer estimate' : 'Remove line item'}
          </button>
        )}
      </div>
    </BottomSheet>
  );
};
