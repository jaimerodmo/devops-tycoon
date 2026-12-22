import {
  ONBOARDING_STEP_ORDER,
  ONBOARDING_STEPS_BY_ID,
} from '../data/index.ts';
import type { OnboardingStepId } from '../data/index.ts';
import type { OnboardingState } from '../engine/index.ts';
import './onboardingOverlay.css';

interface OnboardingOverlayProps {
  readonly onboarding: OnboardingState;
  readonly onStepAction: (stepId: OnboardingStepId) => void;
  readonly onSkip: () => void;
}

/**
 * Compact, non-blocking 90-second FTUE floating guide (<= 118px height)
 * anchored cleanly above the bottom dock without obstructing the isometric CPD canvas.
 */
export function OnboardingOverlay({
  onboarding,
  onStepAction,
  onSkip,
}: OnboardingOverlayProps) {
  if (
    onboarding.completed ||
    onboarding.skipped ||
    onboarding.currentStepId === null
  ) {
    return null;
  }

  const step = ONBOARDING_STEPS_BY_ID[onboarding.currentStepId];
  if (!step) {
    return null;
  }

  const totalSteps = ONBOARDING_STEP_ORDER.length;

  return (
    <aside
      className="onboarding-card"
      role="region"
      aria-label={`Guía rápida paso ${step.index} de ${totalSteps}`}
      data-testid="onboarding-overlay"
      data-onboarding-step={step.id}
    >
      <div className="onboarding-top">
        <span className="onboarding-badge">
          GUÍA {step.index}/{totalSteps} · {step.title}
        </span>
        <div className="onboarding-dots" aria-hidden="true">
          {ONBOARDING_STEP_ORDER.map((id) => {
            const done = onboarding.completedStepIds.includes(id);
            const active = id === step.id;
            return (
              <span
                key={id}
                className={`onboarding-dot ${done ? 'is-done' : ''} ${active ? 'is-active' : ''}`}
              />
            );
          })}
        </div>
      </div>

      <div className="onboarding-body">
        <p className="onboarding-copy">{step.copy}</p>
        <div className="onboarding-actions">
          <button
            type="button"
            className="onboarding-btn onboarding-btn-cta"
            onClick={() => onStepAction(step.id)}
          >
            {step.ctaLabel}
          </button>
          <button
            type="button"
            className="onboarding-btn onboarding-btn-skip"
            onClick={onSkip}
          >
            Omitir
          </button>
        </div>
      </div>
    </aside>
  );
}
