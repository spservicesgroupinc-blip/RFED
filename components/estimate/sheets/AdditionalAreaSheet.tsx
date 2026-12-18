import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { AdditionalArea, AreaType } from '../../../types';
import { generateDraftId, parseDraftNumber } from '../../../utils/estimatePricing';
import { BottomSheet } from '../shared/BottomSheet';
import { MeasurementInput } from '../shared/MeasurementInput';

interface AdditionalAreaSheetProps {
  open: boolean;
  editingArea?: AdditionalArea | null;
  onClose: () => void;
  onApply: (area: AdditionalArea) => void;
  onDelete?: () => void;
}

export const AdditionalAreaSheet: React.FC<AdditionalAreaSheetProps> = ({
  open,
  editingArea,
  onClose,
  onApply,
  onDelete,
}) => {
  const [type, setType] = useState<AreaType>(AreaType.WALL);
  const [lengthStr, setLengthStr] = useState('');
  const [widthStr, setWidthStr] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<{ length?: string; width?: string }>({});

  const widthInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setType(editingArea?.type || AreaType.WALL);
    setLengthStr(editingArea && editingArea.length > 0 ? String(editingArea.length) : '');
    setWidthStr(editingArea && editingArea.width > 0 ? String(editingArea.width) : '');
    setDescription(editingArea?.description || '');
    setErrors({});
  }, [open, editingArea]);

  const computedArea = useMemo(() => {
    const l = parseDraftNumber(lengthStr);
    const w = parseDraftNumber(widthStr);
    return l > 0 && w > 0 ? Math.round(l * w * 100) / 100 : 0;
  }, [lengthStr, widthStr]);

  const hasUnsavedChanges = useMemo(() => {
    if (!open) return false;
    const origL = editingArea ? String(editingArea.length) : '';
    const origW = editingArea ? String(editingArea.width) : '';
    return lengthStr !== origL || widthStr !== origW || description !== (editingArea?.description || '');
  }, [description, editingArea, lengthStr, open, widthStr]);

  const handleApply = () => {
    const l = parseDraftNumber(lengthStr);
    const w = parseDraftNumber(widthStr);
    const nextErrors: { length?: string; width?: string } = {};
    if (l <= 0) nextErrors.length = 'Enter length greater than 0.';
    if (w <= 0) nextErrors.width = 'Enter width or height greater than 0.';
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    onApply({
      id: editingArea?.id || `area-${generateDraftId()}`,
      type,
      length: l,
      width: w,
      description: description.trim() || undefined,
    });
  };

  return (
    <BottomSheet
      open={open}
      title={editingArea ? 'Edit additional area' : 'Additional area'}
      onClose={onClose}
      hasUnsavedChanges={hasUnsavedChanges}
      footer={
        <div className="space-y-3">
          <div className="flex items-center justify-between text-base">
            <span className="font-semibold text-[#615a53]">Area</span>
            <span className="font-bold text-[#141211] tabular-nums">
              {computedArea.toLocaleString()} ft²
            </span>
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
              {editingArea ? 'Apply' : 'Add area'}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2 p-1 bg-[#f4f0e9] rounded-[12px] border border-[#dfd9d0]">
          {[
            { value: AreaType.WALL, label: 'Wall' },
            { value: AreaType.ROOF, label: 'Roof' },
          ].map((opt) => {
            const active = type === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => setType(opt.value)}
                className={`min-h-[48px] rounded-[9px] text-base font-bold transition-all ${
                  active
                    ? 'bg-[#111113] text-white shadow-sm'
                    : 'text-[#615a53] hover:text-[#141211]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <MeasurementInput
          id="area-length"
          label="Length"
          unit="ft"
          value={lengthStr}
          onChange={(v) => {
            setLengthStr(v);
            if (errors.length) setErrors((p) => ({ ...p, length: undefined }));
          }}
          error={errors.length}
          enterKeyHint="next"
          onEnterNext={() => widthInputRef.current?.focus()}
        />

        <MeasurementInput
          id="area-width"
          inputRef={widthInputRef}
          label={type === AreaType.WALL ? 'Height' : 'Width'}
          unit="ft"
          value={widthStr}
          onChange={(v) => {
            setWidthStr(v);
            if (errors.width) setErrors((p) => ({ ...p, width: undefined }));
          }}
          error={errors.width}
          enterKeyHint="done"
          onEnterNext={handleApply}
        />

        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between">
            <label htmlFor="area-desc" className="text-sm font-semibold text-[#141211]">
              Label
            </label>
            <span className="text-sm text-[#615a53]">Optional</span>
          </div>
          <input
            id="area-desc"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. Lean-to, Dormer, Bonus room"
            className="w-full min-h-[52px] px-3.5 rounded-[10px] border border-[#92897f] text-base text-[#141211] bg-white outline-none focus:border-[#141211]"
          />
        </div>

        {editingArea && onDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-[10px] border border-[#f0c7c9] text-[#a81a20] font-semibold text-base hover:bg-[#fdf3f3]"
          >
            <Trash2 className="w-4 h-4" />
            Remove area
          </button>
        )}
      </div>
    </BottomSheet>
  );
};
