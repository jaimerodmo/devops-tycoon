import type { OfflineHandoverConfig } from './types.ts';

/**
 * Respectful Offline Shift Handover configuration ("Parte de Cambio de Turno").
 * Bounded to 8 hours (28,800s) with zero offline catastrophes guaranteed.
 */
export const OFFLINE_HANDOVER_CONFIG: OfflineHandoverConfig = {
  minAwaySeconds: 120,
  maxAwaySeconds: 28_800,
  secondsPerShiftTick: 60,
  baseEfficiencyRatio: 0.45,
  runbookEfficiencyBonus: 0.1,
  crewEfficiencyBonus: 0.1,
  maxEfficiencyRatio: 0.7,
  researchProgressRatio: 0.5,
} as const;
