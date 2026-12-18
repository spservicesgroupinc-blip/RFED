import React from 'react';

interface SummaryRowProps {
  label: string;
  value: string;
  secondary?: string;
  actionLabel?: string;
  onClick?: () => void;
  emphasized?: boolean;
  mutedValue?: boolean;
}

export const SummaryRow: React.FC<SummaryRowProps> = ({
  label,
  value,
  secondary,
  actionLabel,
  onClick,
  emphasized = false,
  mutedValue = false,
}) => {
  const content = (
    <div className="w-full flex items-center justify-between gap-4 py-3.5 px-4 text-left">
      <div className="min-w-0">
        <div className={`text-base ${emphasized ? 'font-bold' : 'font-semibold'} text-[#141211]`}>
          {label}
        </div>
        {secondary && (
          <div className="text-sm text-[#615a53] mt-0.5 truncate">{secondary}</div>
        )}
      </div>
      <div className="text-right shrink-0">
        <div
          className={`text-base tabular-nums ${
            mutedValue
              ? 'font-medium text-[#615a53]'
              : emphasized
              ? 'font-bold text-[#141211]'
              : 'font-semibold text-[#141211]'
          }`}
        >
          {value}
        </div>
        {actionLabel && (
          <div className="text-sm font-semibold text-[#a81a20] mt-0.5">{actionLabel}</div>
        )}
      </div>
    </div>
  );

  if (!onClick) {
    return <div className="min-h-[56px] flex items-center">{content}</div>;
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full min-h-[56px] flex items-center text-left hover:bg-[#f4f0e9]/70 active:bg-[#ebe4d9] transition-colors rounded-none first:rounded-t-[16px] last:rounded-b-[16px]"
    >
      {content}
    </button>
  );
};
