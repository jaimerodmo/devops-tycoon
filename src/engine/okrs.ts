import {
  SPRINT_OKRS_BY_ID,
  SPRINT_OKRS_CONFIG,
  SPRINT_OKR_DEFINITIONS,
} from '../data/index.ts';
import type { EraId, SprintOkrId } from '../data/index.ts';
import type {
  ActiveSprintOkr,
  GameState,
  SprintOkrsState,
} from './types.ts';

function computeMetricBaseline(
  okrId: SprintOkrId,
  snapshot: {
    readonly contractsCompleted: number;
    readonly totalAutoExecutions: number;
    readonly totalIncidentsResolved: number;
    readonly totalRevenue: number;
    readonly completedTechCount: number;
  },
): number {
  const def = SPRINT_OKRS_BY_ID[okrId];
  switch (def.metric) {
    case 'complete_contract':
      return snapshot.contractsCompleted;
    case 'auto_or_fix_ops':
      return snapshot.totalAutoExecutions + snapshot.totalIncidentsResolved;
    case 'net_profit':
      return snapshot.totalRevenue;
    case 'research_tech':
      return snapshot.completedTechCount;
    default:
      return 0;
  }
}

/**
 * Picks the next eligible optional Sprint OKR deterministically without repeating completed or skipped IDs when alternatives exist.
 */
export function pickNextOkr(params: {
  readonly currentEra: EraId;
  readonly completedIds: readonly SprintOkrId[];
  readonly currentOkrId: SprintOkrId | null;
  readonly tick: number;
  readonly contractsCompleted: number;
  readonly totalAutoExecutions: number;
  readonly totalIncidentsResolved: number;
  readonly totalRevenue: number;
  readonly completedTechCount: number;
}): ActiveSprintOkr | null {
  const eligible = SPRINT_OKR_DEFINITIONS.filter(
    (def) => def.minEra <= params.currentEra,
  );
  if (eligible.length === 0) return null;

  const doneSet = new Set(params.completedIds);
  const uncompleted = eligible.filter(
    (def) => !doneSet.has(def.id) && def.id !== params.currentOkrId,
  );
  const fallbackPool = eligible.filter((def) => def.id !== params.currentOkrId);
  const pool =
    uncompleted.length > 0
      ? uncompleted
      : fallbackPool.length > 0
        ? fallbackPool
        : eligible;

  const chosen = pool[Math.abs(params.tick) % pool.length];
  const baselineValue = computeMetricBaseline(chosen.id, params);

  return {
    okrId: chosen.id,
    progress: 0,
    target: chosen.target,
    completed: false,
    startedAtTick: params.tick,
    baselineValue,
  };
}

/**
 * Initial Sprint OKRs state for a fresh run.
 */
export function createInitialOkrsState(
  currentEra: EraId = 1,
  tick = 0,
): SprintOkrsState {
  const first = SPRINT_OKR_DEFINITIONS.find((d) => d.minEra <= currentEra);
  return {
    activeOkr: first
      ? {
          okrId: first.id,
          progress: 0,
          target: first.target,
          completed: false,
          startedAtTick: tick,
          baselineValue: 0,
        }
      : null,
    completedCount: 0,
    completedIds: [],
  };
}

/**
 * Updates active Sprint OKR progress deterministically once per simulation tick.
 * Never mutates anything outside `okrs`.
 */
export function stepSprintOkr(state: GameState): SprintOkrsState {
  const okrs = state.okrs;
  const active = okrs.activeOkr;
  if (!active || active.completed) {
    return okrs;
  }

  const def = SPRINT_OKRS_BY_ID[active.okrId];
  if (!def) return okrs;

  let nextProgress = active.progress;
  switch (def.metric) {
    case 'sla_streak':
      nextProgress =
        state.sla.rollingSla >= SPRINT_OKRS_CONFIG.slaStreakTarget &&
        !state.room.isBreakerTripped
          ? active.progress + 1
          : 0;
      break;
    case 'temp_cool_streak':
      nextProgress =
        state.room.temperatureC <= SPRINT_OKRS_CONFIG.tempCoolCeilingC
          ? active.progress + 1
          : 0;
      break;
    case 'enable_runbooks':
      nextProgress = state.automation.enabledRuleIds.length;
      break;
    case 'hire_crew':
      nextProgress = state.crew.members.length;
      break;
    case 'complete_contract':
      nextProgress = Math.max(
        0,
        state.contracts.completedCount - active.baselineValue,
      );
      break;
    case 'net_profit':
      nextProgress = Math.max(
        0,
        Math.round(state.economy.totalRevenueEarned - active.baselineValue),
      );
      break;
    case 'auto_or_fix_ops': {
      const totalOps =
        state.automation.totalAutoExecutions +
        state.achievements.counters.totalIncidentsResolved;
      nextProgress = Math.max(0, totalOps - active.baselineValue);
      break;
    }
    case 'research_tech':
      nextProgress = Math.max(
        0,
        state.research.completedTechIds.length - active.baselineValue,
      );
      break;
    case 'sustained_rps':
      nextProgress = Math.round(state.eraProgress.rollingServedRps);
      break;
    case 'era_advance':
      nextProgress = state.currentEra;
      break;
  }

  const clamped = Math.min(active.target, nextProgress);
  const completed = clamped >= active.target;

  if (clamped === active.progress && completed === active.completed) {
    return okrs;
  }

  return {
    ...okrs,
    activeOkr: {
      ...active,
      progress: clamped,
      completed,
    },
  };
}
