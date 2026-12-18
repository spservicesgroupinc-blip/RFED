import { useCallback, useEffect, useState } from 'react';
import { EstimateStep } from '../types';

export const ESTIMATE_STEPS: EstimateStep[] = ['customer', 'measurements', 'pricing', 'review'];

export const ESTIMATE_STEP_LABELS: Record<EstimateStep, string> = {
  customer: 'Customer',
  measurements: 'Measure',
  pricing: 'Foam',
  review: 'Review',
};

export const ESTIMATE_STEP_FULL_TITLES: Record<EstimateStep, string> = {
  customer: 'Customer selection',
  measurements: 'Measurements',
  pricing: 'Insulation & pricing',
  review: 'Review estimate',
};

interface UseEstimateNavigationArgs {
  currentStep: EstimateStep;
  completedSteps: EstimateStep[];
  onChangeStep: (step: EstimateStep, markCompleted?: EstimateStep) => void;
  onExit: () => void;
  activeSheet: string | null;
  onCloseSheet: () => void;
}

export const useEstimateNavigation = ({
  currentStep,
  completedSteps,
  onChangeStep,
  onExit,
  activeSheet,
  onCloseSheet,
}: UseEstimateNavigationArgs) => {
  const [returnToReview, setReturnToReview] = useState(false);

  const currentIndex = ESTIMATE_STEPS.indexOf(currentStep);

  const canJumpToStep = useCallback(
    (target: EstimateStep): boolean => {
      if (target === currentStep) return true;
      const targetIndex = ESTIMATE_STEPS.indexOf(target);
      if (targetIndex < currentIndex) return true;
      if (completedSteps.includes(target)) return true;
      // Allow moving to the next step immediately after the last completed step
      const prevStep = ESTIMATE_STEPS[targetIndex - 1];
      return Boolean(prevStep && completedSteps.includes(prevStep));
    },
    [completedSteps, currentIndex, currentStep]
  );

  const goToStep = useCallback(
    (target: EstimateStep, options?: { markCompleted?: EstimateStep; returnAfter?: boolean }) => {
      if (options?.returnAfter) {
        setReturnToReview(true);
      } else if (target === 'review') {
        setReturnToReview(false);
      }
      onChangeStep(target, options?.markCompleted);
    },
    [onChangeStep]
  );

  const goNext = useCallback(() => {
    if (returnToReview && currentStep !== 'review') {
      setReturnToReview(false);
      onChangeStep('review', currentStep);
      return;
    }
    const nextStep = ESTIMATE_STEPS[currentIndex + 1];
    if (nextStep) {
      onChangeStep(nextStep, currentStep);
    }
  }, [currentIndex, currentStep, onChangeStep, returnToReview]);

  const goBack = useCallback(() => {
    if (activeSheet) {
      onCloseSheet();
      return;
    }
    if (returnToReview && currentStep !== 'review') {
      setReturnToReview(false);
      onChangeStep('review');
      return;
    }
    if (currentIndex <= 0) {
      onExit();
      return;
    }
    const prevStep = ESTIMATE_STEPS[currentIndex - 1];
    onChangeStep(prevStep);
  }, [activeSheet, currentIndex, currentStep, onChangeStep, onCloseSheet, onExit, returnToReview]);

  const editSectionFromReview = useCallback(
    (target: Exclude<EstimateStep, 'review'>) => {
      setReturnToReview(true);
      onChangeStep(target);
    },
    [onChangeStep]
  );

  // Close open sheet on browser Escape key
  useEffect(() => {
    if (!activeSheet) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseSheet();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSheet, onCloseSheet]);

  return {
    currentIndex,
    returnToReview,
    setReturnToReview,
    canJumpToStep,
    goToStep,
    goNext,
    goBack,
    editSectionFromReview,
  };
};
