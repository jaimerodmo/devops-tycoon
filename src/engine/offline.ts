import { OFFLINE_HANDOVER_CONFIG, TECH_BY_ID } from '../data/index.ts';
import type {
  GameState,
  OfflineHandoverReport,
  OfflineHandoverState,
} from './types.ts';

/**
 * Initial empty Offline Shift Handover state.
 */
export function createInitialOfflineHandoverState(): OfflineHandoverState {
  return {
    pendingReport: null,
    totalClaimedCount: 0,
    totalOfflineEarned: 0,
  };
}

export type OfflineHandoverSkipReason =
  | 'pending_report'
  | 'breaker_tripped'
  | 'paused'
  | 'game_over'
  | 'new_save'
  | 'too_short';

export type OfflineHandoverResult =
  | {
      readonly ok: true;
      readonly state: GameState;
      readonly report: OfflineHandoverReport;
    }
  | {
      readonly ok: false;
      readonly reason: OfflineHandoverSkipReason;
      readonly message: string;
    };

/**
 * Pure, deterministic evaluator for Offline Shift Handover ("Parte de Cambio de Turno").
 * Returns either the updated GameState + report, or a structured skip reason with Spanish UI copy.
 */
export function evaluateOfflineHandover(
  state: GameState,
  elapsedSeconds: number,
): OfflineHandoverResult {
  if (state.offlineHandover.pendingReport !== null) {
    return {
      ok: false,
      reason: 'pending_report',
      message: 'Ya tienes un parte de relevo pendiente de confirmar.',
    };
  }
  if (state.room.isBreakerTripped) {
    return {
      ok: false,
      reason: 'breaker_tripped',
      message:
        'CPD en apagón: rearma el disyuntor eléctrico antes de solicitar un relevo.',
    };
  }
  if (state.status === 'paused') {
    return {
      ok: false,
      reason: 'paused',
      message:
        'Simulación en pausa: reanuda la partida para calcular el relevo de turno.',
    };
  }
  if (state.status !== 'running') {
    return {
      ok: false,
      reason: 'game_over',
      message: 'No se puede generar un relevo fuera de una partida activa.',
    };
  }
  if (state.tick < 10) {
    return {
      ok: false,
      reason: 'new_save',
      message:
        'Necesitas al menos 10 ticks de operación para generar un parte de relevo.',
    };
  }
  if (
    !Number.isFinite(elapsedSeconds) ||
    elapsedSeconds < OFFLINE_HANDOVER_CONFIG.minAwaySeconds
  ) {
    const safeElapsed = Number.isFinite(elapsedSeconds)
      ? Math.max(0, Math.floor(elapsedSeconds))
      : 0;
    const remaining = Math.max(
      1,
      OFFLINE_HANDOVER_CONFIG.minAwaySeconds - safeElapsed,
    );
    return {
      ok: false,
      reason: 'too_short',
      message: `Tiempo insuficiente desde el último relevo: espera ${remaining}s más (mínimo ${OFFLINE_HANDOVER_CONFIG.minAwaySeconds}s).`,
    };
  }

  const clampedSeconds = Math.min(
    OFFLINE_HANDOVER_CONFIG.maxAwaySeconds,
    Math.floor(elapsedSeconds),
  );
  const shiftTicks = Math.max(
    1,
    Math.floor(clampedSeconds / OFFLINE_HANDOVER_CONFIG.secondsPerShiftTick),
  );

  const hasRunbooks = state.automation.enabledRuleIds.length > 0;
  const hasActiveCrew = state.crew.members.some((m) => m.shiftMode === 'active');
  const efficiencyRatio = Math.min(
    OFFLINE_HANDOVER_CONFIG.maxEfficiencyRatio,
    OFFLINE_HANDOVER_CONFIG.baseEfficiencyRatio +
      (hasRunbooks ? OFFLINE_HANDOVER_CONFIG.runbookEfficiencyBonus : 0) +
      (hasActiveCrew ? OFFLINE_HANDOVER_CONFIG.crewEfficiencyBonus : 0),
  );

  // Use positive sustainable net baseline; never deduct offline cash
  const rawNetPerTick = Math.max(0, state.economy.lastTickNetIncome);
  const contractFloor = state.contracts.activeContracts.reduce(
    (sum, c) => sum + Math.max(0, c.payoutPerTick),
    0,
  );
  const baselinePerTick =
    rawNetPerTick > 0 ? rawNetPerTick : contractFloor * 0.5;
  const moneyEarned =
    Math.round(baselinePerTick * shiftTicks * efficiencyRatio * 100) / 100;

  // Advance active research gently (50% rate), completing cleanly if finished
  let nextResearch = state.research;
  let researchTicksAdvanced = 0;
  let completedTechName: string | null = null;
  if (state.research.activeResearch !== null) {
    const active = state.research.activeResearch;
    const rawAdvance = Math.floor(
      shiftTicks * OFFLINE_HANDOVER_CONFIG.researchProgressRatio,
    );
    if (rawAdvance > 0) {
      const nextRemaining = active.remainingTicks - rawAdvance;
      if (nextRemaining <= 0) {
        researchTicksAdvanced = Math.max(0, active.remainingTicks);
        const techDef = TECH_BY_ID[active.techId];
        completedTechName = techDef?.name ?? active.techId;
        const alreadyHas = state.research.completedTechIds.includes(
          active.techId,
        );
        nextResearch = {
          ...state.research,
          activeResearch: null,
          completedTechIds: alreadyHas
            ? state.research.completedTechIds
            : [...state.research.completedTechIds, active.techId],
        };
      } else {
        researchTicksAdvanced = rawAdvance;
        nextResearch = {
          ...state.research,
          activeResearch: {
            ...active,
            remainingTicks: nextRemaining,
          },
        };
      }
    }
  }

  const report: OfflineHandoverReport = {
    elapsedSeconds: clampedSeconds,
    shiftTicks,
    efficiencyRatio: Math.round(efficiencyRatio * 100) / 100,
    moneyEarned,
    researchTicksAdvanced,
    completedTechName,
    incidentsPrevented: 0,
  };

  return {
    ok: true,
    report,
    state: {
      ...state,
      money: Math.round((state.money + moneyEarned) * 100) / 100,
      research: nextResearch,
      economy: {
        ...state.economy,
        totalRevenueEarned:
          Math.round((state.economy.totalRevenueEarned + moneyEarned) * 100) /
          100,
      },
      offlineHandover: {
        pendingReport: report,
        totalClaimedCount: state.offlineHandover.totalClaimedCount + 1,
        totalOfflineEarned:
          Math.round(
            (state.offlineHandover.totalOfflineEarned + moneyEarned) * 100,
          ) / 100,
      },
    },
  };
}

/**
 * Pure, deterministic Offline Shift Handover ("Parte de Cambio de Turno") calculator.
 * - Ignores short absences (< 120s), paused/breaker-tripped/game-over states, or brand-new saves (tick < 10).
 * - Clamps absence window to 8 hours (28,800s -> 480 shift ticks).
 * - Strictly guarantees ZERO offline catastrophes, ZERO SLA drops, and >= $0 net earnings.
 */
export function computeOfflineHandover(
  state: GameState,
  elapsedSeconds: number,
): GameState | null {
  const result = evaluateOfflineHandover(state, elapsedSeconds);
  return result.ok ? result.state : null;
}
