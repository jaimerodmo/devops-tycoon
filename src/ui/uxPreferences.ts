import { DIFFICULTY_PROFILES_BY_ID } from '../data/index.ts';
import type { DifficultyId } from '../data/index.ts';

export const UX_PREFS_STORAGE_KEY = 'devops_tycoon_ux_prefs_v1';

export interface UxPreferences {
  readonly autoPauseOnModals: boolean;
  readonly autoPauseOnTabHide: boolean;
  readonly tacticalPauseOnCritical: boolean;
  readonly showServerTelemetryLabels: boolean;
}

export function getDefaultUxPreferences(
  difficulty: DifficultyId = 'standard',
): UxPreferences {
  const profile = DIFFICULTY_PROFILES_BY_ID[difficulty];
  return {
    autoPauseOnModals: profile?.autoPauseDefault ?? true,
    autoPauseOnTabHide: true,
    tacticalPauseOnCritical: profile?.tacticalPauseOnCriticalDefault ?? false,
    showServerTelemetryLabels: false,
  };
}

export function loadUxPreferences(
  difficulty: DifficultyId = 'standard',
): UxPreferences {
  const defaults = getDefaultUxPreferences(difficulty);
  if (typeof window === 'undefined') {
    return defaults;
  }
  try {
    const raw = window.localStorage.getItem(UX_PREFS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<UxPreferences>;
    return {
      autoPauseOnModals:
        typeof parsed.autoPauseOnModals === 'boolean'
          ? parsed.autoPauseOnModals
          : defaults.autoPauseOnModals,
      autoPauseOnTabHide:
        typeof parsed.autoPauseOnTabHide === 'boolean'
          ? parsed.autoPauseOnTabHide
          : defaults.autoPauseOnTabHide,
      tacticalPauseOnCritical:
        typeof parsed.tacticalPauseOnCritical === 'boolean'
          ? parsed.tacticalPauseOnCritical
          : defaults.tacticalPauseOnCritical,
      showServerTelemetryLabels:
        typeof parsed.showServerTelemetryLabels === 'boolean'
          ? parsed.showServerTelemetryLabels
          : defaults.showServerTelemetryLabels,
    };
  } catch {
    return defaults;
  }
}

export function saveUxPreferences(prefs: UxPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(UX_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors in private browsing
  }
}
