import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { parseDraftNumber } from '../../../utils/estimatePricing';

interface QuantityInputProps {
  id: string;
  label: string;
  value: string;
  unit?: string;
  step?: number;
  min?: number;
  onChange: (value: string) => void;
  error?: string;
}

const sanitizeDecimal = (raw: string): string => {
  let cleaned = raw.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length > 2) {
    cleaned = `${parts[0]}.${parts.slice(1).join('')}`;
  }
  return cleaned;
};

export const QuantityInput: React.FC<QuantityInputProps> = ({
  id,
  label,
  value,
  unit,
  step = 1,
  min = 0,
  onChange,
  error,
}) => {
  const numericValue = parseDraftNumber(value);

  const adjust = (delta: number) => {
    const next = Math.max(min, Math.round((numericValue + delta) * 100) / 100);
    onChange(String(next));
  };

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold text-[#141211]">
        {label}
      </label>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => adjust(-step)}
          disabled={numericValue <= min}
          aria-label={`Decrease ${label}`}
          className="min-w-[52px] min-h-[52px] flex items-center justify-center rounded-[10px] border border-[#92897f] bg-white text-[#141211] hover:bg-[#f4f0e9] active:scale-[0.97] disabled:opacity-40 transition-all shrink-0"
        >
          <Minus className="w-5 h-5" />
        </button>

        <div
          className={`flex-1 flex items-center min-h-[52px] bg-white rounded-[10px] border ${
            error
              ? 'border-[#E60012]'
              : 'border-[#92897f] focus-within:border-[#141211] focus-within:ring-2 focus-within:ring-[#a81a20]/20'
          }`}
        >
          <input
            id={id}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={value}
            onFocus={(e) => {
              if (e.currentTarget.value) e.currentTarget.select();
            }}
            onChange={(e) => onChange(sanitizeDecimal(e.target.value))}
            className="w-full min-h-[52px] px-3 bg-transparent text-base font-semibold text-center text-[#141211] tabular-nums outline-none border-0"
          />
          {unit && (
            <span className="pr-3 text-sm font-semibold text-[#615a53] shrink-0">
              {unit}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => adjust(step)}
          aria-label={`Increase ${label}`}
          className="min-w-[52px] min-h-[52px] flex items-center justify-center rounded-[10px] border border-[#92897f] bg-white text-[#141211] hover:bg-[#f4f0e9] active:scale-[0.97] transition-all shrink-0"
        >
          <Plus className="w-5 h-5" />
        </button>
      </div>

      {error && (
        <p role="alert" className="text-sm font-medium text-[#a81a20]">
          {error}
        </p>
      )}
    </div>
  );
};
