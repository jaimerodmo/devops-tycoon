import {
  ACHIEVEMENTS_BY_ID,
  ACHIEVEMENT_THRESHOLDS,
  ALL_ACHIEVEMENTS,
  CONTRACTS_BY_ID,
} from '../data/index.ts';
import type { AchievementId } from '../data/index.ts';
import type {
  AchievementCounters,
  AchievementsState,
  GameState,
  UnlockedAchievement,
} from './types.ts';

export interface AchievementProgressView {
  readonly current: number;
  readonly target: number;
  readonly ratio: number;
  readonly label: string;
}

export interface AchievementEvalResult {
  readonly achievements: AchievementsState;
  readonly newlyUnlockedIds: readonly AchievementId[];
}

export function createInitialAchievementCounters(): AchievementCounters {
  return {
    consecutiveZeroDowntimeTicks: 0,
    maxConsecutiveZeroDowntimeTicks: 0,
    upsOutageTicksSurvived: 0,
    overclockSafeTicks: 0,
    survivedExpensiveEnergyTicks: 0,
    totalIncidentsResolved: 0,
    fintechCompletedCount: 0,
    peakServedRps: 0,
    everLockedOut: false,
  };
}

export function createInitialAchievementsState(): AchievementsState {
  return {
    unlocked: [],
    counters: createInitialAchievementCounters(),
    totalPoints: 0,
    lastUnlockedId: null,
  };
}

function isAchievementConditionMet(
  id: AchievementId,
  state: GameState,
  counters: AchievementCounters,
): boolean {
  const computeCount = state.hardware.filter(
    (h) => h.category === 'compute',
  ).length;

  switch (id) {
    case 'ach_first_rack_server':
      return computeCount >= 2 || state.racks.length >= 2;
    case 'ach_first_ssh_fix':
      return counters.totalIncidentsResolved >= 1;
    case 'ach_blackout_ups_survivor':
      return counters.upsOutageTicksSurvived >= 1;
    case 'ach_zero_downtime_500':
      return (
        counters.maxConsecutiveZeroDowntimeTicks >=
        ACHIEVEMENT_THRESHOLDS.zeroDowntimeTicks
      );
    case 'ach_overclock_master':
      return (
        counters.overclockSafeTicks >= ACHIEVEMENT_THRESHOLDS.overclockSafeTicks
      );
    case 'ach_first_fintech_sla':
      return (
        counters.fintechCompletedCount >= 1 ||
        state.contracts.completedCount >=
          ACHIEVEMENT_THRESHOLDS.fintechFallbackContracts
      );
    case 'ach_cold_aisle_tier3':
      return (
        (state.room.hasColdAisleContainment || state.hasColdAisleContainment) &&
        state.racks.length >= 2 &&
        state.room.powerZoneUnlocked
      );
    case 'ach_energy_whale_dodge':
      return (
        counters.survivedExpensiveEnergyTicks >=
        ACHIEVEMENT_THRESHOLDS.expensiveEnergyTicks
      );
    case 'ach_era2_virtualizer':
      return state.currentEra >= 2;
    case 'ach_high_throughput_300':
      return counters.peakServedRps >= ACHIEVEMENT_THRESHOLDS.highThroughputRps;
    case 'ach_treasury_15k':
      return (
        state.money >= ACHIEVEMENT_THRESHOLDS.treasuryMoney &&
        state.sla.reputation >= ACHIEVEMENT_THRESHOLDS.treasuryMinReputation
      );
    case 'ach_devops_zen':
      return (
        counters.totalIncidentsResolved >=
          ACHIEVEMENT_THRESHOLDS.devopsZenMinIncidents &&
        state.tick >= ACHIEVEMENT_THRESHOLDS.devopsZenMinTick &&
        !counters.everLockedOut
      );
  }
}

/**
 * Pure deterministic evaluator updating achievement counters and unlocking newly satisfied milestones.
 * Safe to invoke on both `stepTick` (tick advance) and `applyAction` (same-tick actions).
 */
export function evaluateAchievementsStep(
  prev: GameState | null,
  next: GameState,
): AchievementEvalResult {
  const base = next.achievements ?? createInitialAchievementsState();
  const prevCounters = base.counters;
  const isTickAdvance = prev !== null && next.tick > prev.tick;

  let consecutiveZeroDowntimeTicks = prevCounters.consecutiveZeroDowntimeTicks;
  let maxConsecutiveZeroDowntimeTicks =
    prevCounters.maxConsecutiveZeroDowntimeTicks;
  let upsOutageTicksSurvived = prevCounters.upsOutageTicksSurvived;
  let overclockSafeTicks = prevCounters.overclockSafeTicks;
  let survivedExpensiveEnergyTicks = prevCounters.survivedExpensiveEnergyTicks;
  let totalIncidentsResolved = prevCounters.totalIncidentsResolved;
  let fintechCompletedCount = prevCounters.fintechCompletedCount;
  const peakServedRps = Math.max(
    prevCounters.peakServedRps,
    next.traffic.servedRps,
  );
  const everLockedOut =
    prevCounters.everLockedOut || next.engineer.lockoutRemainingTicks > 0;

  // Detect resolved incidents (comparing prev -> next active incident IDs)
  if (prev !== null) {
    const nextIds = new Set(next.activeIncidents.map((i) => i.id));
    for (const prevInc of prev.activeIncidents) {
      if (!nextIds.has(prevInc.id)) {
        totalIncidentsResolved += 1;
      }
    }

    // Detect completed Fintech contracts between prev and next
    if (next.contracts.completedCount > prev.contracts.completedCount) {
      const nextActiveIds = new Set(
        next.contracts.activeContracts.map((c) => c.id),
      );
      for (const prevContract of prev.contracts.activeContracts) {
        if (!nextActiveIds.has(prevContract.id)) {
          const tpl = CONTRACTS_BY_ID[prevContract.templateId];
          if (tpl?.archetype === 'fintech') {
            fintechCompletedCount += 1;
          }
        }
      }
    }
  }

  // Per-tick temporal streaks (strictly gated on tick advance so actions never double-count ticks)
  if (isTickAdvance) {
    const hasOnlineCompute = next.hardware.some(
      (h) =>
        h.category === 'compute' &&
        h.isPoweredOn &&
        h.status !== 'OFFLINE_MANUAL' &&
        h.status !== 'OFFLINE_BROKEN' &&
        h.status !== 'OFFLINE_FAULT' &&
        h.status !== 'POWER_OUTAGE' &&
        h.status !== 'THERMAL_SHUTDOWN',
    );

    // 1. Zero-Downtime 500 ticks streak (rolling SLA >= 99%, no blackout, serving traffic)
    if (
      next.sla.rollingSla >= 0.99 &&
      !next.room.isBreakerTripped &&
      next.traffic.servedRps > 0
    ) {
      consecutiveZeroDowntimeTicks += 1;
      if (consecutiveZeroDowntimeTicks > maxConsecutiveZeroDowntimeTicks) {
        maxConsecutiveZeroDowntimeTicks = consecutiveZeroDowntimeTicks;
      }
    } else {
      consecutiveZeroDowntimeTicks = 0;
    }

    // 2. UPS Blackout Survival (SAIs actively discharging and keeping room alive without tripping)
    if (
      next.room.upsDischargingWatts > 0.01 &&
      !next.room.isBreakerTripped &&
      hasOnlineCompute
    ) {
      upsOutageTicksSurvived += 1;
    }

    // 3. Overclock Master safe ticks
    const anyActiveOc = next.hardware.some(
      (h) =>
        h.category === 'compute' &&
        h.isPoweredOn &&
        h.overclockTier >= 1 &&
        h.status !== 'OFFLINE_MANUAL' &&
        h.status !== 'OFFLINE_BROKEN' &&
        h.status !== 'OFFLINE_FAULT' &&
        h.status !== 'POWER_OUTAGE' &&
        h.status !== 'THERMAL_SHUTDOWN',
    );
    const hasThermalOrPsuFault =
      next.room.thermalShutdownActive ||
      next.hardware.some(
        (h) => h.status === 'OFFLINE_FAULT' || h.status === 'THERMAL_SHUTDOWN',
      );
    if (hasThermalOrPsuFault) {
      overclockSafeTicks = 0;
    } else if (anyActiveOc) {
      overclockSafeTicks += 1;
    }

    // 4. Energy Whale Dodge (positive net income during >= 1.4x electricity crisis using Eco or no OC)
    const anyEcoActive =
      next.room.ecoModeActive || next.racks.some((r) => r.ecoModeActive);
    if (
      next.activeWorldEvent.electricityMultiplier >=
        ACHIEVEMENT_THRESHOLDS.expensiveEnergyMultiplier &&
      next.economy.lastTickNetIncome > 0 &&
      (anyEcoActive || !anyActiveOc)
    ) {
      survivedExpensiveEnergyTicks += 1;
    }
  }

  const nextCounters: AchievementCounters = {
    consecutiveZeroDowntimeTicks,
    maxConsecutiveZeroDowntimeTicks,
    upsOutageTicksSurvived,
    overclockSafeTicks,
    survivedExpensiveEnergyTicks,
    totalIncidentsResolved,
    fintechCompletedCount,
    peakServedRps: Math.round(peakServedRps * 10) / 10,
    everLockedOut,
  };

  const alreadyUnlocked = new Set<AchievementId>(
    base.unlocked.map((entry) => entry.id),
  );
  const newlyUnlockedIds: AchievementId[] = [];
  const nextUnlocked: UnlockedAchievement[] = [...base.unlocked];

  for (const def of ALL_ACHIEVEMENTS) {
    if (alreadyUnlocked.has(def.id)) continue;
    if (isAchievementConditionMet(def.id, next, nextCounters)) {
      alreadyUnlocked.add(def.id);
      newlyUnlockedIds.push(def.id);
      nextUnlocked.push({
        id: def.id,
        unlockedAtTick: next.tick,
      });
    }
  }

  const totalPoints = nextUnlocked.reduce(
    (sum, item) => sum + (ACHIEVEMENTS_BY_ID[item.id]?.points ?? 0),
    0,
  );
  const lastUnlockedId =
    newlyUnlockedIds.length > 0
      ? newlyUnlockedIds[newlyUnlockedIds.length - 1]
      : base.lastUnlockedId;

  return {
    achievements: {
      unlocked: nextUnlocked,
      counters: nextCounters,
      totalPoints,
      lastUnlockedId,
    },
    newlyUnlockedIds,
  };
}

/**
 * Pure progress helper powering live progress bars in EraProgressSheet -> Logros.
 */
export function getAchievementProgress(
  id: AchievementId,
  state: GameState,
): AchievementProgressView {
  const c = state.achievements.counters;
  const computeCount = state.hardware.filter(
    (h) => h.category === 'compute',
  ).length;
  const clamp = (cur: number, tgt: number, label: string): AchievementProgressView => ({
    current: Math.min(tgt, Math.max(0, cur)),
    target: tgt,
    ratio: tgt > 0 ? Math.min(1, Math.max(0, cur / tgt)) : 1,
    label,
  });

  switch (id) {
    case 'ach_first_rack_server': {
      const cur = Math.max(computeCount, state.racks.length);
      return clamp(cur, 2, `${Math.min(2, cur)}/2 nodos`);
    }
    case 'ach_first_ssh_fix':
      return clamp(c.totalIncidentsResolved, 1, `${Math.min(1, c.totalIncidentsResolved)}/1 fix`);
    case 'ach_blackout_ups_survivor':
      return clamp(c.upsOutageTicksSurvived, 1, `${Math.min(1, c.upsOutageTicksSurvived)}/1 corte SAI`);
    case 'ach_zero_downtime_500':
      return clamp(
        c.maxConsecutiveZeroDowntimeTicks,
        ACHIEVEMENT_THRESHOLDS.zeroDowntimeTicks,
        `${Math.min(ACHIEVEMENT_THRESHOLDS.zeroDowntimeTicks, c.maxConsecutiveZeroDowntimeTicks)}/${ACHIEVEMENT_THRESHOLDS.zeroDowntimeTicks}t`,
      );
    case 'ach_overclock_master':
      return clamp(
        c.overclockSafeTicks,
        ACHIEVEMENT_THRESHOLDS.overclockSafeTicks,
        `${Math.min(ACHIEVEMENT_THRESHOLDS.overclockSafeTicks, c.overclockSafeTicks)}/${ACHIEVEMENT_THRESHOLDS.overclockSafeTicks}t OC`,
      );
    case 'ach_first_fintech_sla': {
      if (c.fintechCompletedCount >= 1) {
        return clamp(1, 1, 'Fintech completado');
      }
      const tgt = ACHIEVEMENT_THRESHOLDS.fintechFallbackContracts;
      return clamp(
        state.contracts.completedCount,
        tgt,
        `${Math.min(tgt, state.contracts.completedCount)}/${tgt} contratos`,
      );
    }
    case 'ach_cold_aisle_tier3': {
      const parts =
        (state.room.hasColdAisleContainment || state.hasColdAisleContainment
          ? 1
          : 0) +
        (state.racks.length >= 2 ? 1 : 0) +
        (state.room.powerZoneUnlocked ? 1 : 0);
      return clamp(parts, 3, `${parts}/3 requisitos`);
    }
    case 'ach_energy_whale_dodge':
      return clamp(
        c.survivedExpensiveEnergyTicks,
        ACHIEVEMENT_THRESHOLDS.expensiveEnergyTicks,
        `${Math.min(ACHIEVEMENT_THRESHOLDS.expensiveEnergyTicks, c.survivedExpensiveEnergyTicks)}/${ACHIEVEMENT_THRESHOLDS.expensiveEnergyTicks}t`,
      );
    case 'ach_era2_virtualizer':
      return clamp(state.currentEra >= 2 ? 1 : 0, 1, `Era ${state.currentEra}/2`);
    case 'ach_high_throughput_300':
      return clamp(
        Math.round(c.peakServedRps),
        ACHIEVEMENT_THRESHOLDS.highThroughputRps,
        `${Math.min(ACHIEVEMENT_THRESHOLDS.highThroughputRps, Math.round(c.peakServedRps))}/${ACHIEVEMENT_THRESHOLDS.highThroughputRps} RPS`,
      );
    case 'ach_treasury_15k':
      return clamp(
        Math.round(state.money),
        ACHIEVEMENT_THRESHOLDS.treasuryMoney,
        `$${Math.max(0, Math.round(state.money)).toLocaleString()}/$15,000`,
      );
    case 'ach_devops_zen': {
      if (c.everLockedOut) {
        return clamp(0, 1, 'Burnout sufrido');
      }
      const incRatio = Math.min(
        1,
        c.totalIncidentsResolved / ACHIEVEMENT_THRESHOLDS.devopsZenMinIncidents,
      );
      const tickRatio = Math.min(
        1,
        state.tick / ACHIEVEMENT_THRESHOLDS.devopsZenMinTick,
      );
      const pct = Math.round(((incRatio + tickRatio) / 2) * 100);
      return clamp(
        pct,
        100,
        `${c.totalIncidentsResolved}/${ACHIEVEMENT_THRESHOLDS.devopsZenMinIncidents} fixes · ${Math.min(ACHIEVEMENT_THRESHOLDS.devopsZenMinTick, state.tick)}/${ACHIEVEMENT_THRESHOLDS.devopsZenMinTick}t`,
      );
    }
  }
}

export interface AchievementPassiveBonuses {
  readonly revenueBonus: number;
  readonly incidentRiskReduction: number;
  readonly coolingEfficiencyBonus: number;
}

/**
 * Computes modest capped passive gameplay bonuses earned by unlocked achievements.
 * Returns exact zeroes when no achievements are unlocked so tick-0 balance is untouched.
 */
export function getAchievementPassiveBonuses(
  unlocked: readonly UnlockedAchievement[],
): AchievementPassiveBonuses {
  let revenueBonus = 0;
  let incidentRiskReduction = 0;
  let coolingEfficiencyBonus = 0;

  for (const entry of unlocked) {
    switch (entry.id) {
      case 'ach_first_rack_server':
      case 'ach_energy_whale_dodge':
      case 'ach_high_throughput_300':
      case 'ach_treasury_15k':
        revenueBonus += 0.005;
        break;
      case 'ach_zero_downtime_500':
      case 'ach_first_fintech_sla':
        revenueBonus += 0.01;
        break;
      case 'ach_first_ssh_fix':
      case 'ach_blackout_ups_survivor':
        incidentRiskReduction += 0.01;
        break;
      case 'ach_era2_virtualizer':
        incidentRiskReduction += 0.015;
        break;
      case 'ach_devops_zen':
        incidentRiskReduction += 0.025;
        break;
      case 'ach_overclock_master':
        coolingEfficiencyBonus += 0.015;
        break;
      case 'ach_cold_aisle_tier3':
        coolingEfficiencyBonus += 0.025;
        break;
    }
  }

  return {
    revenueBonus: Math.min(0.04, Math.round(revenueBonus * 1000) / 1000),
    incidentRiskReduction: Math.min(
      0.06,
      Math.round(incidentRiskReduction * 1000) / 1000,
    ),
    coolingEfficiencyBonus: Math.min(
      0.04,
      Math.round(coolingEfficiencyBonus * 1000) / 1000,
    ),
  };
}

