import { ONBOARDING_STEP_ORDER } from '../data/index.ts';
import type { OnboardingStepId } from '../data/index.ts';
import type { OnboardingState } from './types.ts';

/**
 * Creates a fresh or pre-completed OnboardingState (pure TypeScript).
 */
export function createInitialOnboardingState(
  alreadyCompleted = false,
): OnboardingState {
  if (alreadyCompleted) {
    return {
      completed: true,
      skipped: false,
      currentStepId: null,
      completedStepIds: [...ONBOARDING_STEP_ORDER],
    };
  }
  return {
    completed: false,
    skipped: false,
    currentStepId: ONBOARDING_STEP_ORDER[0] ?? null,
    completedStepIds: [],
  };
}

/**
 * Deterministically marks a step completed and advances currentStepId to the next
 * uncompleted step (or completes onboarding if all 5 steps or the final step are finished).
 */
export function markOnboardingStepCompleted(
  onboarding: OnboardingState,
  stepId: OnboardingStepId,
): OnboardingState {
  if (onboarding.completed || onboarding.skipped) {
    return onboarding;
  }

  const nextCompleted = onboarding.completedStepIds.includes(stepId)
    ? onboarding.completedStepIds
    : [...onboarding.completedStepIds, stepId];

  // Completing the final SSH debug step naturally closes the guided tour
  if (stepId === ONBOARDING_STEP_ORDER[ONBOARDING_STEP_ORDER.length - 1]) {
    return {
      completed: true,
      skipped: false,
      currentStepId: null,
      completedStepIds: nextCompleted,
    };
  }

  const nextStepId =
    ONBOARDING_STEP_ORDER.find((id) => !nextCompleted.includes(id)) ?? null;

  return {
    completed: nextStepId === null,
    skipped: false,
    currentStepId: nextStepId,
    completedStepIds: nextCompleted,
  };
}
