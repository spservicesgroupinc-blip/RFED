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
        <label htmlFor={id} className="text-sm font-medium text-[#5C5850]">
          {label}
        </label>
        {optional && <span className="text-xs text-[#8E887D]">Optional</span>}
      </div>

      <div
        className={`flex items-center min-h-[48px] rounded-[9px] border transition-colors duration-150 ${
          error
            ? 'bg-[#FAF9F6] border-[#B83232]'
            : 'bg-[#F2EFE9] border-transparent focus-within:bg-[#FAF9F6] focus-within:border-[#C9C2B5]'
        } ${disabled ? 'opacity-55' : ''}`}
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
          className="w-full min-h-[48px] px-3.5 bg-transparent text-base font-medium text-[#1F1E1B] placeholder:text-[#8E887D] tabular-nums outline-none border-0"
        />
        {unit && (
          <span className="pr-3.5 pl-1 text-sm font-medium text-[#8E887D] select-none shrink-0">
            {unit}
          </span>
        )}
      </div>

      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm font-medium text-[#B83232]">
          {error}
        </p>
      ) : helperText ? (
        <p id={`${id}-help`} className="text-sm text-[#8E887D]">
          {helperText}
        </p>
      ) : null}
    </div>
  );
};
