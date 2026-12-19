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
    <div className="w-full flex items-center justify-between gap-4 py-3.5 px-1 text-left">
      <div className="min-w-0">
        <div className={`text-base ${emphasized ? 'font-semibold' : 'font-medium'} text-[#1F1E1B]`}>
          {label}
        </div>
        {secondary && (
          <div className="text-sm text-[#8E887D] mt-0.5 truncate">{secondary}</div>
        )}
      </div>
      <div className="text-right shrink-0">
        <div
          className={`text-base tabular-nums ${
            mutedValue
              ? 'font-normal text-[#8E887D]'
              : emphasized
              ? 'font-semibold text-[#1F1E1B]'
              : 'font-medium text-[#1F1E1B]'
          }`}
        >
          {value}
        </div>
        {actionLabel && (
          <div className="text-sm font-medium text-[#5C5850] mt-0.5">{actionLabel}</div>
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
      className="w-full min-h-[56px] flex items-center text-left hover:bg-[#F2EFE9] active:bg-[#E9E4DB] transition-colors duration-150 rounded-none"
    >
      {content}
    </button>
  );
};
