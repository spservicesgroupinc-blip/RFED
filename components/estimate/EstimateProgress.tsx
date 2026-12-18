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
      className="bg-[#18181b] text-white border-b border-white/10"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-5 grid grid-cols-4 gap-2">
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
              className="min-h-[48px] pt-2 pb-2 flex flex-col justify-center gap-1.5 text-left disabled:opacity-45 hover:opacity-100 transition-opacity focus-visible:outline-[#D4AF37]"
            >
              <span
                className={`block w-full h-[3px] rounded-full transition-colors ${
                  isCurrent
                    ? 'bg-[#E60012]'
                    : isCompleted
                    ? 'bg-[#D4AF37]'
                    : 'bg-white/20'
                }`}
              />
              <span
                className={`text-xs sm:text-sm truncate ${
                  isCurrent
                    ? 'font-bold text-white'
                    : isCompleted
                    ? 'font-semibold text-[#e6dfd5]'
                    : 'font-medium text-[#9e978e]'
                }`}
              >
                {ESTIMATE_STEP_LABELS[step]}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
