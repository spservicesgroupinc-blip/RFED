import React from 'react';

interface MeasurementInputProps {
  id: string;
  label: string;
  value: string;
  unit: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  helperText?: string;
  enterKeyHint?: 'next' | 'done';
  onEnterNext?: () => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  disabled?: boolean;
  optional?: boolean;
}

const sanitizeDecimalInput = (raw: string): string => {
  // Allow digits and at most one decimal point
  let cleaned = raw.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length > 2) {
    cleaned = `${parts[0]}.${parts.slice(1).join('')}`;
  }
  return cleaned;
};

export const MeasurementInput: React.FC<MeasurementInputProps> = ({
  id,
  label,
  value,
  unit,
  onChange,
  placeholder = '0',
  error,
  helperText,
  enterKeyHint = 'next',
  onEnterNext,
  inputRef,
  disabled = false,
  optional = false,
}) => {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-semibold text-[#141211]">
          {label}
        </label>
        {optional && <span className="text-sm text-[#615a53]">Optional</span>}
      </div>

      <div
        className={`flex items-center min-h-[52px] bg-white rounded-[10px] border transition-colors ${
          error
            ? 'border-[#E60012] ring-1 ring-[#E60012]/30'
            : 'border-[#92897f] focus-within:border-[#141211] focus-within:ring-2 focus-within:ring-[#a81a20]/20'
        } ${disabled ? 'opacity-60 bg-[#f4f0e9]' : ''}`}
      >
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode="decimal"
          enterKeyHint={enterKeyHint}
          autoComplete="off"
          disabled={disabled}
          value={value}
          placeholder={placeholder}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : helperText ? `${id}-help` : undefined}
          onFocus={(e) => {
            if (e.currentTarget.value) {
              e.currentTarget.select();
            }
          }}
          onChange={(e) => onChange(sanitizeDecimalInput(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && onEnterNext) {
              e.preventDefault();
              onEnterNext();
            }
          }}
          className="w-full min-h-[52px] px-3.5 bg-transparent text-base font-semibold text-[#141211] placeholder:text-[#8c847b] tabular-nums outline-none border-0"
        />
        {unit && (
          <span className="pr-3.5 pl-1 text-sm font-semibold text-[#615a53] select-none shrink-0">
            {unit}
          </span>
        )}
      </div>

      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm font-medium text-[#a81a20]">
          {error}
        </p>
      ) : helperText ? (
        <p id={`${id}-help`} className="text-sm text-[#615a53]">
          {helperText}
        </p>
      ) : null}
    </div>
  );
};
