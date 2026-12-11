import {
  BURNOUT_CONFIG,
  ECONOMY_CONFIG,
  ERA1_INITIAL_INVENTORY,
  ERA2_UNLOCK_REQUIREMENT,
  HARDWARE_BY_ID,
  SIMULATION_CONFIG,
  SLA_CONFIG,
  TECH_BY_ID,
  THERMAL_CONFIG,
} from '../data/index.ts';
import type { IncidentId, TechId } from '../data/index.ts';
import { advanceEngineerStep } from './actions.ts';
import { evaluateIncidentsStep } from './incidents.ts';
import {
  appendLog,
  computeRoomResourceUsage,
  createHardwareInstance,
  getBurnoutBand,
  getDerivedModifiers,
  getSlaBand,
  getThermalBand,
  isHardwareInstalled,
} from './modifiers.ts';
import { DEFAULT_RNG_SEED, nextPrngStep } from './prng.ts';
import { simulateThermalStep } from './thermal.ts';
import { computeBaseTrafficRps, simulateTrafficAndComputeStep } from './traffic.ts';
import type {
  EngineInitConfig,
  Era2ProgressState,
  GameOverReason,
  GameState,
  GameStatus,
  HardwareInstance,
  PendingDelivery,
  Rng,
} from './types.ts';

const DEFAULT_MAX_LOG_ENTRIES = 200;

function computeEra2Progress(params: {
  readonly servedRpsHistory: readonly number[];
  readonly sustainedRpsTicks: number;
  readonly rollingSla: number;
  readonly reputation: number;
  readonly money: number;
  readonly completedTechIds: readonly TechId[];
}): Era2ProgressState {
  const {
    servedRpsHistory,
    sustainedRpsTicks,
    rollingSla,
    reputation,
    money,
    completedTechIds,
  } = params;

  const rollingServedRps =
    servedRpsHistory.length > 0
      ? servedRpsHistory.reduce((sum, value) => sum + value, 0) /
        servedRpsHistory.length
      : 0;

  const capstoneNode = TECH_BY_ID[ERA2_UNLOCK_REQUIREMENT.requiredTechId];
  const capstonePrereqsMet = capstoneNode.prerequisites.every((prereq) =>
    completedTechIds.includes(prereq),
  );
  const capstoneCompleted = completedTechIds.includes(
    ERA2_UNLOCK_REQUIREMENT.requiredTechId,
  );

  return {
    rollingServedRps,
    servedRpsHistory,
    sustainedRpsTicks,
    sustainedRpsMet: sustainedRpsTicks >= ERA2_UNLOCK_REQUIREMENT.sustainedTicks,
    slaMet: rollingSla >= ERA2_UNLOCK_REQUIREMENT.minRollingSla,
    reputationMet: reputation >= ERA2_UNLOCK_REQUIREMENT.minReputation,
    budgetMet: money >= ERA2_UNLOCK_REQUIREMENT.minBudget,
    capstonePrereqsMet,
    capstoneCompleted,
  };
}

/**
 * Creates a fresh, JSON-serializable initial GameState for Era 1 (Bare Metal)
 * initialized strictly from src/data/ definitions.
 */
export function createInitialState(config?: EngineInitConfig): GameState {
  const seed = config?.seed ?? DEFAULT_RNG_SEED;
  const initialBudget = config?.initialBudget ?? ECONOMY_CONFIG.initialBudget;
  const maxLogEntries = config?.maxLogEntries ?? DEFAULT_MAX_LOG_ENTRIES;

  const hardware: HardwareInstance[] = [];
  let nextEntitySeq = 1;

  for (const placement of ERA1_INITIAL_INVENTORY) {
    for (let i = 0; i < placement.quantity; i++) {
      hardware.push(
        createHardwareInstance(
          placement.hardwareId,
          nextEntitySeq++,
          0,
          0,
          'ONLINE',
        ),
      );
    }
  }

  const completedTechIds: readonly TechId[] = [];
  const modifiers = getDerivedModifiers(completedTechIds);
  const usage = computeRoomResourceUsage(hardware, [], modifiers, []);
  const thermalBand = getThermalBand(THERMAL_CONFIG.ambientTempC, false);
  const burnoutBand = getBurnoutBand(BURNOUT_CONFIG.initialBurnout, 0);
  const initialBaseRps = computeBaseTrafficRps(0, SLA_CONFIG.initialReputation);

  let switchCapacityRps = 0;
  let effectiveComputeRps = 0;
  for (const unit of hardware) {
    const spec = HARDWARE_BY_ID[unit.hardwareId];
    if (spec.specs.kind === 'network') {
      switchCapacityRps = Math.max(switchCapacityRps, spec.specs.maxRps);
    } else if (spec.specs.kind === 'compute') {
      effectiveComputeRps += spec.specs.nominalRps;
    }
  }

  const incidentCooldowns: Record<IncidentId, number> = {
    inc_disk_full_logs: 0,
    inc_overheating: 0,
    inc_psu_burnout: 0,
    inc_traffic_spike: 0,
    inc_network_cable_unplugged: 0,
    inc_memory_leak_hang: 0,
  };

  const initialLog = appendLog(
    [],
    1,
    maxLogEntries,
    0,
    'INFO',
    'system',
    'Era 1 (Bare Metal) booted. Starter server and switch online.',
  );

  return {
    tick: 0,
    currentEra: 1,
    status: 'running',
    gameOverReason: null,
    speed: 1,
    money: initialBudget,
    rngState: seed | 0,
    nextEntitySeq,
    nextLogId: initialLog.nextLogId,
    maxLogEntries,
    hardware,
    pendingDeliveries: [],
    activeIncidents: [],
    incidentCooldowns,
    engineer: {
      burnout: BURNOUT_CONFIG.initialBurnout,
      stateId: burnoutBand.id,
      lastManualActionTick: null,
      lockoutRemainingTicks: 0,
      microBreakCooldownRemaining: 0,
      activeTask: null,
    },
    room: {
      maxRackUnits: SIMULATION_CONFIG.initialRackUnits,
      usedRackUnits: usage.usedRackUnits,
      pendingRackUnits: usage.pendingRackUnits,
      maxPowerWatts: modifiers.maxPowerWatts,
      currentPowerWatts: usage.currentPowerWatts,
      pendingPowerWatts: usage.pendingPowerWatts,
      temperatureC: THERMAL_CONFIG.ambientTempC,
      thermalState: thermalBand.id,
      thermalShutdownActive: false,
      heatOutputUnits: 0,
      coolingCapacityUnits: THERMAL_CONFIG.passiveCoolingUnits,
      emergencyVentRemainingTicks: 0,
      tempWarningLogged: false,
    },
    traffic: {
      baseRps: initialBaseRps,
      incomingRps: initialBaseRps,
      switchCapacityRps,
      routedRps: Math.min(initialBaseRps, switchCapacityRps),
      networkDroppedRps: Math.max(0, initialBaseRps - switchCapacityRps),
      effectiveComputeRps,
      servedRps: Math.min(
        Math.min(initialBaseRps, switchCapacityRps),
        effectiveComputeRps,
      ),
      droppedRps: 0,
      tickAvailability: 1.0,
      rateLimitRemainingTicks: 0,
      rateLimitUsedInCycle: false,
    },
    economy: {
      lastTickRevenue: 0,
      lastTickMaintenance: 0,
      lastTickElectricity: 0,
      lastTickOpex: 0,
      lastTickNetIncome: 0,
      cycleRevenue: 0,
      billingCycleCount: 0,
      overdraftTicks: 0,
      totalRevenueEarned: 0,
      totalOpexSpent: 0,
      totalCapexSpent: 0,
    },
    sla: {
      rollingSla: 1.0,
      globalUptime: 1.0,
      reputation: SLA_CONFIG.initialReputation,
      lastCycleTier: null,
      consecutiveCriticalBreachCycles: 0,
      availabilityHistory: [],
      totalAvailabilitySum: 0,
      totalTicksSimulated: 0,
    },
    research: {
      completedTechIds,
      activeResearch: null,
    },
    era2Progress: computeEra2Progress({
      servedRpsHistory: [],
      sustainedRpsTicks: 0,
      rollingSla: 1.0,
      reputation: SLA_CONFIG.initialReputation,
      money: initialBudget,
      completedTechIds,
    }),
    logs: initialLog.logs,
    lastActionResult: null,
  };
}

/**
 * Advances the Era 1 simulation by exactly 1 deterministic tick following the 6-phase pipeline:
 * 1. Pending hardware deliveries (and engineer task progress).
 * 2. Traffic generation and round-robin distribution across active compute servers.
 * 3. Room thermodynamics (cooling/heat/hysteresis) and disk/RAM resource wear.
 * 4. Incident evaluation, firing, and automated mitigations.
 * 5. SLA tracking, revenue/OPEX, billing cycle settlement, stress recovery, and research.
 * 6. Defeat conditions (bankruptcy / critical SLA / reputation 0) and Era 2 unlock check.
 */
export function stepTick(state: GameState, injectedRng?: Rng): GameState {
  if (state.status !== 'running') {
    return state;
  }

  let rngState = state.rngState;
  const rng: Rng =
    injectedRng ??
    (() => {
      const step = nextPrngStep(rngState);
      rngState = step.nextState;
      return step.value;
    });

  const nextTick = state.tick + 1;
  let nextEntitySeq = state.nextEntitySeq;
  let logs = state.logs;
  let nextLogId = state.nextLogId;
  const maxLogEntries = state.maxLogEntries;

  let hardware = [...state.hardware];
  let activeIncidents = [...state.activeIncidents];
  let incidentCooldowns = state.incidentCooldowns;
  let room = state.room;
  let traffic = state.traffic;
  let engineer = state.engineer;
  let money = state.money;
  let reputation = state.sla.reputation;
  let completedTechIds = [...state.research.completedTechIds];
  let activeResearch = state.research.activeResearch;

  // =========================================================================
  // STEP 1: Pending hardware deliveries & engineer manual task progression
  // =========================================================================
  const pendingDeliveries: PendingDelivery[] = [];
  for (const delivery of state.pendingDeliveries) {
    const remainingTicks = delivery.remainingTicks - 1;
    if (remainingTicks <= 0) {
      const newUnit = createHardwareInstance(
        delivery.hardwareId,
        nextEntitySeq++,
        delivery.orderedAtTick,
        null,
        'AWAITING_INSTALL',
      );
      hardware.push(newUnit);
      const item = HARDWARE_BY_ID[delivery.hardwareId];
      const logRes = appendLog(
        logs,
        nextLogId,
        maxLogEntries,
        nextTick,
        'INFO',
        'logistics',
        `Delivered ${item.name} (${newUnit.hostname}) — ready to install`,
      );
      logs = logRes.logs;
      nextLogId = logRes.nextLogId;
    } else {
      pendingDeliveries.push({
        ...delivery,
        remainingTicks,
      });
    }
  }

  // Advance engineer tasks (installations, incident fixes, reboots, log purges, micro-breaks)
  const wasLockedOut = engineer.lockoutRemainingTicks > 0;
  const engineerRes = advanceEngineerStep({
    tick: nextTick,
    engineer,
    hardware,
    activeIncidents,
    incidentCooldowns,
    room,
    traffic,
    logs,
    nextLogId,
    maxLogEntries,
    rng,
  });
  engineer = engineerRes.engineer;
  hardware = [...engineerRes.hardware];
  activeIncidents = [...engineerRes.activeIncidents];
  incidentCooldowns = engineerRes.incidentCooldowns;
  room = engineerRes.room;
  traffic = engineerRes.traffic;
  logs = engineerRes.logs;
  nextLogId = engineerRes.nextLogId;

  // Advance active research (paused during burnout lockout per BURNOUT_CONFIG)
  const researchPausedByLockout =
    BURNOUT_CONFIG.lockoutPausesResearch &&
    (wasLockedOut || engineer.lockoutRemainingTicks > 0);
  if (activeResearch !== null && !researchPausedByLockout) {
    const remainingTicks = activeResearch.remainingTicks - 1;
    if (remainingTicks <= 0) {
      const finishedNode = TECH_BY_ID[activeResearch.techId];
      completedTechIds = [...completedTechIds, activeResearch.techId];
      activeResearch = null;
      const logRes = appendLog(
        logs,
        nextLogId,
        maxLogEntries,
        nextTick,
        'INFO',
        'research',
        `Research completed: ${finishedNode.name}`,
      );
      logs = logRes.logs;
      nextLogId = logRes.nextLogId;
    } else {
      activeResearch = {
        ...activeResearch,
        remainingTicks,
      };
    }
  }

  const modifiers = getDerivedModifiers(completedTechIds);
  const preThermalBand = getThermalBand(
    room.temperatureC,
    room.thermalShutdownActive,
  );

  // =========================================================================
  // STEP 2 & 3a: Traffic generation, routing, compute load, disk & RAM wear
  // =========================================================================
  const trafficRes = simulateTrafficAndComputeStep({
    tick: nextTick,
    reputation,
    hardware,
    activeIncidents,
    thermalBand: preThermalBand,
    thermalShutdownActive: room.thermalShutdownActive,
    modifiers,
    rateLimitRemainingTicks: traffic.rateLimitRemainingTicks,
    rateLimitUsedInCycle: traffic.rateLimitUsedInCycle,
    logs,
    nextLogId,
    maxLogEntries,
    rng,
  });
  hardware = [...trafficRes.hardware];
  traffic = trafficRes.traffic;
  logs = trafficRes.logs;
  nextLogId = trafficRes.nextLogId;

  // =========================================================================
  // STEP 3b: Room thermodynamics (temperature, cooling, shutdown hysteresis)
  // =========================================================================
  const thermalRes = simulateThermalStep({
    tick: nextTick,
    room: {
      ...room,
      maxPowerWatts: modifiers.maxPowerWatts,
    },
    hardware,
    activeIncidents,
    modifiers,
    logs,
    nextLogId,
    maxLogEntries,
  });
  room = thermalRes.room;
  const currentThermalBand = thermalRes.thermalBand;
  logs = thermalRes.logs;
  nextLogId = thermalRes.nextLogId;

  // =========================================================================
  // STEP 4: Incident evaluation, triggering, and automated mitigations
  // =========================================================================
  const burnoutBand = getBurnoutBand(
    engineer.burnout,
    engineer.lockoutRemainingTicks,
  );
  const incidentRes = evaluateIncidentsStep({
    tick: nextTick,
    hardware,
    activeIncidents,
    incidentCooldowns,
    room,
    thermalBand: currentThermalBand,
    burnoutBand,
    reputation,
    tickAvailability: traffic.tickAvailability,
    engineerActiveTask: engineer.activeTask,
    modifiers,
    nextEntitySeq,
    logs,
    nextLogId,
    maxLogEntries,
    rng,
  });
  activeIncidents = [...incidentRes.activeIncidents];
  incidentCooldowns = incidentRes.incidentCooldowns;
  hardware = [...incidentRes.hardware];
  nextEntitySeq = incidentRes.nextEntitySeq;
  logs = incidentRes.logs;
  nextLogId = incidentRes.nextLogId;

  if (incidentRes.reputationDelta !== 0) {
    reputation = Math.max(
      SLA_CONFIG.minReputation,
      Math.min(SLA_CONFIG.maxReputation, reputation + incidentRes.reputationDelta),
    );
  }

  // Recompute room rack & power stats after deliveries/incidents/tech upgrades
  const roomUsage = computeRoomResourceUsage(
    hardware,
    pendingDeliveries,
    modifiers,
    activeIncidents,
  );
  room = {
    ...room,
    maxPowerWatts: modifiers.maxPowerWatts,
    usedRackUnits: roomUsage.usedRackUnits,
    pendingRackUnits: roomUsage.pendingRackUnits,
    currentPowerWatts: roomUsage.currentPowerWatts,
    pendingPowerWatts: roomUsage.pendingPowerWatts,
  };

  // =========================================================================
  // STEP 5: SLA metrics, revenue, OPEX, billing cycle settlement
  // =========================================================================
  const repRevenueMultiplier =
    1 +
    ECONOMY_CONFIG.reputationRevenueBonusMax *
      ((reputation - ECONOMY_CONFIG.neutralReputation) /
        ECONOMY_CONFIG.neutralReputation);

  const tickRevenue =
    (ECONOMY_CONFIG.baseContractRevenuePerTick * traffic.tickAvailability +
      traffic.servedRps * ECONOMY_CONFIG.revenuePerRequest) *
    repRevenueMultiplier;

  let tickMaintenance = 0;
  for (const unit of hardware) {
    if (isHardwareInstalled(unit.status)) {
      tickMaintenance += HARDWARE_BY_ID[unit.hardwareId].maintenanceCostPerTick;
    }
  }

  const tickElectricity =
    (room.currentPowerWatts / 1000) * ECONOMY_CONFIG.electricityCostPerKwTick;
  const tickOpex = tickMaintenance + tickElectricity;
  const tickNetIncome = tickRevenue - tickOpex;

  money += tickNetIncome;
  let cycleRevenue = state.economy.cycleRevenue + tickRevenue;
  let billingCycleCount = state.economy.billingCycleCount;
  let totalRevenueEarned = state.economy.totalRevenueEarned + tickRevenue;
  let totalOpexSpent = state.economy.totalOpexSpent + tickOpex;

  // Rolling SLA & Global Uptime
  const nextAvailHistory = [
    ...state.sla.availabilityHistory,
    traffic.tickAvailability,
  ];
  const boundedAvailHistory =
    nextAvailHistory.length > SIMULATION_CONFIG.slaRollingWindowTicks
      ? nextAvailHistory.slice(
          nextAvailHistory.length - SIMULATION_CONFIG.slaRollingWindowTicks,
        )
      : nextAvailHistory;
  const rollingSla =
    boundedAvailHistory.reduce((sum, val) => sum + val, 0) /
    boundedAvailHistory.length;
  const totalAvailabilitySum =
    state.sla.totalAvailabilitySum + traffic.tickAvailability;
  const totalTicksSimulated = state.sla.totalTicksSimulated + 1;
  const globalUptime = totalAvailabilitySum / totalTicksSimulated;

  // Sustained RPS rolling window (120 ticks = 1 full demand wave cycle)
  const nextServedHistory = [
    ...state.era2Progress.servedRpsHistory,
    traffic.servedRps,
  ];
  const boundedServedHistory =
    nextServedHistory.length > SIMULATION_CONFIG.sustainedRpsWindowTicks
      ? nextServedHistory.slice(
          nextServedHistory.length - SIMULATION_CONFIG.sustainedRpsWindowTicks,
        )
      : nextServedHistory;
  const rollingServedRps =
    boundedServedHistory.reduce((sum, val) => sum + val, 0) /
    boundedServedHistory.length;
  const sustainedRpsTicks =
    rollingServedRps >= ERA2_UNLOCK_REQUIREMENT.sustainedRpsThreshold
      ? state.era2Progress.sustainedRpsTicks + 1
      : 0;

  let lastCycleTier = state.sla.lastCycleTier;
  let consecutiveCriticalBreachCycles =
    state.sla.consecutiveCriticalBreachCycles;
  let rateLimitUsedInCycle = traffic.rateLimitUsedInCycle;

  // Billing cycle settlement every billingCycleTicks (60 ticks)
  if (nextTick % SIMULATION_CONFIG.billingCycleTicks === 0) {
    billingCycleCount += 1;
    const slaBand = getSlaBand(rollingSla);
    lastCycleTier = slaBand.id;

    const bonus = cycleRevenue * slaBand.cycleRevenueBonusRate;
    const rawPenalty =
      cycleRevenue * slaBand.cycleRevenuePenaltyRate + slaBand.flatFine;
    const penaltyMultiplier = rateLimitUsedInCycle
      ? 1 - modifiers.rateLimitSlaPenaltyReduction
      : 1.0;
    const effectivePenalty = rawPenalty * penaltyMultiplier;

    money += bonus - effectivePenalty;
    totalRevenueEarned += bonus;
    totalOpexSpent += effectivePenalty;

    const effectiveRepDelta =
      slaBand.reputationDelta < 0 && rateLimitUsedInCycle
        ? Math.round(slaBand.reputationDelta * penaltyMultiplier)
        : slaBand.reputationDelta;

    reputation = Math.max(
      SLA_CONFIG.minReputation,
      Math.min(SLA_CONFIG.maxReputation, reputation + effectiveRepDelta),
    );

    if (rollingSla < SLA_CONFIG.criticalBreachThreshold) {
      consecutiveCriticalBreachCycles += 1;
    } else {
      consecutiveCriticalBreachCycles = 0;
    }

    const netAdjustment = bonus - effectivePenalty;
    const sign = netAdjustment >= 0 ? '+' : '-';
    const logRes = appendLog(
      logs,
      nextLogId,
      maxLogEntries,
      nextTick,
      'ECON',
      'billing',
      `Cycle #${billingCycleCount} closed — SLA ${(rollingSla * 100).toFixed(1)}% (${slaBand.id}), ${sign}$${Math.abs(netAdjustment).toFixed(2)}, rep ${effectiveRepDelta >= 0 ? '+' : ''}${effectiveRepDelta}`,
    );
    logs = logRes.logs;
    nextLogId = logRes.nextLogId;

    cycleRevenue = 0;
    rateLimitUsedInCycle = traffic.rateLimitRemainingTicks > 0;
  }

  // =========================================================================
  // STEP 6: Defeat checks (bankruptcy / SLA breach / reputation) & Era 2 unlock
  // =========================================================================
  const overdraftTicks =
    money < ECONOMY_CONFIG.overdraftLimit
      ? state.economy.overdraftTicks + 1
      : 0;

  let status: GameStatus = state.status;
  let gameOverReason: GameOverReason | null = state.gameOverReason;
  let currentEra = state.currentEra;

  if (overdraftTicks >= ECONOMY_CONFIG.bankruptcyGraceTicks) {
    status = 'game_over';
    gameOverReason = 'bankruptcy';
    const logRes = appendLog(
      logs,
      nextLogId,
      maxLogEntries,
      nextTick,
      'ERR',
      'system',
      `GAME OVER: Bankruptcy (${overdraftTicks} ticks below $${ECONOMY_CONFIG.overdraftLimit})`,
    );
    logs = logRes.logs;
    nextLogId = logRes.nextLogId;
  } else if (reputation <= SLA_CONFIG.minReputation) {
    status = 'game_over';
    gameOverReason = 'reputation_depleted';
    const logRes = appendLog(
      logs,
      nextLogId,
      maxLogEntries,
      nextTick,
      'ERR',
      'system',
      'GAME OVER: Reputation fell to 0 — all customers churned',
    );
    logs = logRes.logs;
    nextLogId = logRes.nextLogId;
  } else if (
    consecutiveCriticalBreachCycles >=
    SLA_CONFIG.consecutiveBreachCyclesForGameOver
  ) {
    status = 'game_over';
    gameOverReason = 'sla_breach';
    const logRes = appendLog(
      logs,
      nextLogId,
      maxLogEntries,
      nextTick,
      'ERR',
      'system',
      `GAME OVER: Contract terminated after ${consecutiveCriticalBreachCycles} consecutive critical SLA breaches`,
    );
    logs = logRes.logs;
    nextLogId = logRes.nextLogId;
  }

  const era2Progress = computeEra2Progress({
    servedRpsHistory: boundedServedHistory,
    sustainedRpsTicks,
    rollingSla,
    reputation,
    money,
    completedTechIds,
  });

  if (status === 'running' && era2Progress.capstoneCompleted) {
    status = 'era_2_unlocked';
    currentEra = ERA2_UNLOCK_REQUIREMENT.targetEra;
    const logRes = appendLog(
      logs,
      nextLogId,
      maxLogEntries,
      nextTick,
      'INFO',
      'system',
      'ERA 2 UNLOCKED: Virtualization! Type-1 Hypervisor ready for deployment.',
    );
    logs = logRes.logs;
    nextLogId = logRes.nextLogId;
  }

  return {
    ...state,
    tick: nextTick,
    currentEra,
    status,
    gameOverReason,
    money,
    rngState,
    nextEntitySeq,
    nextLogId,
    hardware,
    pendingDeliveries,
    activeIncidents,
    incidentCooldowns,
    engineer,
    room,
    traffic: {
      ...traffic,
      rateLimitUsedInCycle,
    },
    economy: {
      lastTickRevenue: tickRevenue,
      lastTickMaintenance: tickMaintenance,
      lastTickElectricity: tickElectricity,
      lastTickOpex: tickOpex,
      lastTickNetIncome: tickNetIncome,
      cycleRevenue,
      billingCycleCount,
      overdraftTicks,
      totalRevenueEarned,
      totalOpexSpent,
      totalCapexSpent: state.economy.totalCapexSpent,
    },
    sla: {
      rollingSla,
      globalUptime,
      reputation,
      lastCycleTier,
      consecutiveCriticalBreachCycles,
      availabilityHistory: boundedAvailHistory,
      totalAvailabilitySum,
      totalTicksSimulated,
    },
    research: {
      completedTechIds,
      activeResearch,
    },
    era2Progress,
    logs,
  };
}
