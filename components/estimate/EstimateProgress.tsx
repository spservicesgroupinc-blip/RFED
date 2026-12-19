import React from 'react';
import { EstimateStep } from '../../types';
import { ESTIMATE_STEPS, ESTIMATE_STEP_LABELS } from '../../hooks/useEstimateNavigation';

interface EstimateProgressProps {
  currentStep: EstimateStep;
  completedSteps: EstimateStep[];
  canJumpToStep: (step: EstimateStep) => boolean;
  onSelectStep: (step: EstimateStep) => void;
}

export const EstimateProgress: React.FC<EstimateProgressProps> = ({
  currentStep,
  completedSteps,
  canJumpToStep,
  onSelectStep,
}) => {
  const currentIndex = ESTIMATE_STEPS.indexOf(currentStep);

  return (
    <nav
      aria-label="Estimate progress"
      className="bg-[#FAF9F6] border-b border-[#E5E0D6]"
    >
      <div className="w-full px-4 sm:px-6 flex items-center gap-6 overflow-x-auto no-scrollbar">
        {ESTIMATE_STEPS.map((step, index) => {
          const isCurrent = step === currentStep;
          const isCompleted = completedSteps.includes(step) || index < currentIndex;
          const clickable = canJumpToStep(step);

          return (
            <button
              key={step}
              type="button"
              disabled={!clickable}
              aria-current={isCurrent ? 'step' : undefined}
              onClick={() => clickable && onSelectStep(step)}
              className={`relative min-h-[44px] py-2.5 text-sm whitespace-nowrap shrink-0 transition-colors duration-150 disabled:opacity-45 ${
                isCurrent
                  ? 'font-semibold text-[#1F1E1B]'
                  : isCompleted
                  ? 'font-medium text-[#5C5850] hover:text-[#1F1E1B]'
                  : 'font-normal text-[#8E887D]'
              }`}
            >
              <span>{ESTIMATE_STEP_LABELS[step]}</span>
              {isCurrent && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-[-1px] h-[2px] bg-[#262420]"
                />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
