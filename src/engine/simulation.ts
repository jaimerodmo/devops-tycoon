import {
  ACHIEVEMENTS_BY_ID,
  BAILOUT_CONFIG,
  BURNOUT_CONFIG,
  CREW_CONFIG,
  DEFAULT_DIFFICULTY_ID,
  DIFFICULTY_PROFILES_BY_ID,
  ECONOMY_CONFIG,
  ERA1_RACK_INITIAL_SETUP,
  ERA1_TRAFFIC_CONFIG,
  ERA2_UNLOCK_REQUIREMENT,
  HARDWARE_BY_ID,
  POWER_CONFIG,
  RACK_CABINETS_BY_ID,
  SIMULATION_CONFIG,
  SLA_CONFIG,
  TECH_BY_ID,
  TELEMETRY_CONFIG,
  THERMAL_CONFIG,
} from '../data/index.ts';
import type { IncidentId, RoomTier, TechId } from '../data/index.ts';
import {
  createInitialAchievementsState,
  evaluateAchievementsStep,
  getAchievementPassiveBonuses,
} from './achievements.ts';
import { advanceEngineerStep } from './actions.ts';
import {
  computeContractsDemandStep,
  createInitialContractsState,
  settleContractsStep,
} from './contracts.ts';
import {
  computeCrewPassiveBonuses,
  createInitialCrewState,
  stepCrewMembers,
} from './crew.ts';
import { evaluateIncidentsStep } from './incidents.ts';
import {
  appendLog,
  computeEra2Progress,
  computeEraProgress,
  computeNextSlaTrafficMultiplier,
  computeRoomResourceUsage,
  createHardwareInstance,
  createRackCabinetInstance,
  findRackForHardware,
  getBurnoutBand,
  getDerivedModifiers,
  getNextEraRequirement,
  getPrestigeBonuses,
  getSlaBand,
  getThermalBand,
  isHardwareInstalled,
  syncRacksUsage,
} from './modifiers.ts';
import { createInitialOfflineHandoverState } from './offline.ts';
import { createInitialOkrsState, stepSprintOkr } from './okrs.ts';
import {
  createInitialOnboardingState,
  markOnboardingStepCompleted,
} from './onboarding.ts';
import {
  createInitialPostmortemsState,
  maybeQueuePostmortem,
} from './postmortems.ts';
import { simulatePowerStep } from './power.ts';
import { DEFAULT_RNG_SEED, nextPrngStep } from './prng.ts';
import {
  createInitialAutomationState,
  evaluateRunbooksStep,
} from './runbooks.ts';
import { simulateThermalStep } from './thermal.ts';
import {
  computeBaseTrafficRps,
  computeRawCurveTrafficRps,
  computeReputationTrafficFactor,
  distributeEdgeTraffic,
  simulateTrafficAndComputeStep,
} from './traffic.ts';
import { CURRENT_SAVE_VERSION } from './types.ts';
import type {
  EngineInitConfig,
  GameOverReason,
  GameState,
  GameStatus,
  HardwareInstance,
  PendingDelivery,
  RackCabinetInstance,
  Rng,
  TelemetrySample,
  TrafficBottleneck,
} from './types.ts';
import {
  createInitialWorldEvent,
  deriveTariffPeriodFromMultiplier,
  stepWorldEvent,
} from './worldEvents.ts';

export { computeEra2Progress, computeEraProgress, getNextEraRequirement };

const DEFAULT_MAX_LOG_ENTRIES = 200;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Creates a fresh, JSON-serializable initial GameState for Era 1 (Bare Metal)
 * initialized strictly from src/data/ definitions:
 * - 1x Perimeter Firewall / Edge Router (0U, CPD ingress)
 * - 1x 5U Rack Cabinet (1U ToR + 4U payload) with 1x Switch ToR (1U) + 1x 1U Server (1U)
 * - 1x Starter SMB baseline contract + 3 eligible client offers on the contract board.
 */
export function createInitialState(config?: EngineInitConfig): GameState {
  const seed = config?.seed ?? DEFAULT_RNG_SEED;
  const initialBudget = config?.initialBudget ?? ECONOMY_CONFIG.initialBudget;
  const maxLogEntries = config?.maxLogEntries ?? DEFAULT_MAX_LOG_ENTRIES;
  const difficulty = config?.difficulty ?? DEFAULT_DIFFICULTY_ID;
  const saveEpoch =
    typeof config?.saveEpoch === 'number' &&
    Number.isFinite(config.saveEpoch) &&
    config.saveEpoch >= 1
      ? Math.floor(config.saveEpoch)
      : 1;

  let rngState = seed | 0;
  const rng: Rng = () => {
    const step = nextPrngStep(rngState);
    rngState = step.nextState;
    return step.value;
  };

  let racks: RackCabinetInstance[] = [];
  const hardware: HardwareInstance[] = [];
  let nextEntitySeq = 1;

  for (const cabinetPlacement of ERA1_RACK_INITIAL_SETUP.cabinets) {
    for (let i = 0; i < cabinetPlacement.quantity; i++) {
      racks.push(
        createRackCabinetInstance(
          cabinetPlacement.cabinetId,
          nextEntitySeq++,
          0,
        ),
      );
    }
  }

  for (const placement of ERA1_RACK_INITIAL_SETUP.mountedHardware) {
    const spec = HARDWARE_BY_ID[placement.hardwareId];
    for (let i = 0; i < placement.quantity; i++) {
      let assignedRackId: string | null = null;
      if (spec.mountType === 'rack' || spec.mountType === 'rack_tor') {
        const synced = syncRacksUsage(racks, hardware, []);
        const targetRack = findRackForHardware(synced, placement.hardwareId);
        assignedRackId = targetRack?.id ?? null;
      }
      hardware.push(
        createHardwareInstance(
          placement.hardwareId,
          nextEntitySeq++,
          0,
          0,
          'ONLINE',
          assignedRackId,
        ),
      );
    }
  }

  for (const floorPlacement of ERA1_RACK_INITIAL_SETUP.floorHardware) {
    for (let i = 0; i < floorPlacement.quantity; i++) {
      hardware.push(
        createHardwareInstance(
          floorPlacement.hardwareId,
          nextEntitySeq++,
          0,
          0,
          'ONLINE',
          null,
        ),
      );
    }
  }

  racks = [...syncRacksUsage(racks, hardware, [])];

  const initialContractsRes = createInitialContractsState({
    tick: 0,
    currentEra: 1,
    reputation: SLA_CONFIG.initialReputation,
    nextEntitySeq,
    rng,
  });
  const contracts = initialContractsRes.contracts;
  nextEntitySeq = initialContractsRes.nextEntitySeq;

  const initialContractDemandRps = contracts.activeContracts.reduce(
    (sum, c) => sum + c.demandRps,
    0,
  );

  const completedTechIds: readonly TechId[] = [];
  const modifiers = getDerivedModifiers(completedTechIds);
  const initialGridTierId = POWER_CONFIG.initialGridTierId;
  const activeWorldEvent = createInitialWorldEvent();
  const usage = computeRoomResourceUsage(hardware, [], modifiers, [], racks, {
    temperatureC: THERMAL_CONFIG.ambientTempC,
    roomEcoModeActive: false,
    gridTierId: initialGridTierId,
    tariffMultiplier: activeWorldEvent.electricityMultiplier,
    isBreakerTripped: false,
  });
  const thermalBand = getThermalBand(THERMAL_CONFIG.ambientTempC, false);
  const burnoutBand = getBurnoutBand(BURNOUT_CONFIG.initialBurnout, 0);
  const initialRawBaseRps = computeRawCurveTrafficRps(0);
  const initialBaseRps = computeBaseTrafficRps(0, SLA_CONFIG.initialReputation);
  const initialSlaTrafficMultiplier = SLA_CONFIG.initialTrafficMultiplier;
  const initialReputationMultiplier =
    computeReputationTrafficFactor(SLA_CONFIG.initialReputation) *
    initialSlaTrafficMultiplier;
  const initialIncomingRps =
    Math.max(
      ERA1_TRAFFIC_CONFIG.floorRps,
      initialRawBaseRps * initialReputationMultiplier,
    ) + initialContractDemandRps;

  let perimeterCapacityRps = 0;
  let totalTorCapacityRps = 0;
  let effectiveComputeRps = 0;
  const initialEdgeIndices: number[] = [];
  const initialEdgeCaps: number[] = [];
  for (let i = 0; i < hardware.length; i++) {
    const unit = hardware[i];
    const spec = HARDWARE_BY_ID[unit.hardwareId];
    if (spec.specs.kind === 'network') {
      if (spec.specs.networkRole === 'perimeter') {
        perimeterCapacityRps += spec.specs.maxRps;
        initialEdgeIndices.push(i);
        initialEdgeCaps.push(spec.specs.maxRps);
      } else if (spec.specs.networkRole === 'tor') {
        totalTorCapacityRps += spec.specs.maxRps;
      }
    } else if (spec.specs.kind === 'compute') {
      effectiveComputeRps += spec.specs.nominalRps;
    }
  }
  const initialEdgeDist = distributeEdgeTraffic(
    initialIncomingRps,
    initialEdgeCaps,
  );
  for (let e = 0; e < initialEdgeIndices.length; e++) {
    const hwIdx = initialEdgeIndices[e];
    const cap = initialEdgeCaps[e];
    const load = initialEdgeDist.loadByEdge[e];
    hardware[hwIdx] = {
      ...hardware[hwIdx],
      effectiveRps: cap,
      servedRps: load,
      dropped503Rps: initialEdgeDist.droppedByEdge[e],
      cpuLoadRatio: cap > 0 ? Math.min(1, load / cap) : 0,
    };
  }

  const switchCapacityRps = Math.min(perimeterCapacityRps, totalTorCapacityRps);
  const initialTotalComputeCapacityRps = Math.min(
    totalTorCapacityRps,
    effectiveComputeRps,
  );
  const initialTrafficEnteringCpdRps = initialEdgeDist.trafficEnteringCpdRps;
  const initialServedRps = Math.min(
    initialTrafficEnteringCpdRps,
    initialTotalComputeCapacityRps,
  );
  const initialDroppedRps = Math.max(0, initialIncomingRps - initialServedRps);
  const initialBottleneck: TrafficBottleneck =
    initialDroppedRps <= 1e-6
      ? 'none'
      : initialIncomingRps > perimeterCapacityRps &&
          (initialTrafficEnteringCpdRps <= initialTotalComputeCapacityRps ||
            perimeterCapacityRps <= initialTotalComputeCapacityRps)
        ? 'edge'
        : 'compute';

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
    'Era 1 (Bare Metal) booted. Perimeter Firewall, 5U rack, ToR switch, 1U server & SMB retainer online.',
  );

  const era2Progress = computeEra2Progress({
    servedRpsHistory: [],
    sustainedRpsTicks: 0,
    rollingSla: 1.0,
    reputation: SLA_CONFIG.initialReputation,
    money: initialBudget,
    completedTechIds,
  });
  const eraProgress = computeEraProgress({
    currentEra: 1,
    rollingServedRps: 0,
    sustainedRpsTicks: 0,
    rollingSla: 1.0,
    reputation: SLA_CONFIG.initialReputation,
    money: initialBudget,
    completedTechIds,
  });

  const initialTelemetry: TelemetrySample = {
    tick: 0,
    money: round2(initialBudget),
    watts: round1(usage.currentPowerWatts),
    contractedWatts: usage.contractedGridWatts,
    tempC: round1(THERMAL_CONFIG.ambientTempC),
    sla: 100,
    servedRps: round1(initialServedRps),
    netIncome: 0,
  };

  return {
    saveVersion: CURRENT_SAVE_VERSION,
    saveEpoch,
    difficulty,
    tick: 0,
    currentEra: 1,
    status: 'running',
    gameOverReason: null,
    speed: 1,
    money: initialBudget,
    totalPowerWatts: usage.currentPowerWatts,
    maxPowerWatts: usage.contractedGridWatts,
    energyCostPerTick: usage.energyCostPerTick,
    rngState,
    nextEntitySeq,
    nextLogId: initialLog.nextLogId,
    maxLogEntries,
    nextFeedbackId: 1,
    autoInstallQueueActive: false,
    racks,
    hardware,
    pendingDeliveries: [],
    activeIncidents: [],
    incidentCooldowns,
    globalIncidentCooldownTicks: 0,
    engineer: {
      burnout: BURNOUT_CONFIG.initialBurnout,
      stateId: burnoutBand.id,
      lastManualActionTick: null,
      lockoutRemainingTicks: 0,
      microBreakCooldownRemaining: 0,
      deskRestCooldownRemaining: 0,
      activeTask: null,
    },
    room: {
      roomTier: 1,
      roomExpansionLevel: 0,
      unlockedWings: ['wing_core'],
      maxRackUnits: usage.maxRackUnits,
      usedRackUnits: usage.usedRackUnits,
      pendingRackUnits: usage.pendingRackUnits,
      maxPowerWatts: usage.contractedGridWatts,
      currentPowerWatts: usage.currentPowerWatts,
      totalPowerWatts: usage.currentPowerWatts,
      pendingPowerWatts: usage.pendingPowerWatts,
      powerLoadRatio: usage.powerLoadRatio,
      powerOverloadActive: usage.powerOverloadActive,
      powerZoneUnlocked: modifiers.powerZoneUnlocked,
      gridTierId: initialGridTierId,
      contractedGridWatts: usage.contractedGridWatts,
      installedMaxWatts: usage.installedMaxWatts,
      overprovisionRatio: usage.overprovisionRatio,
      gridFixedCostPerTick: usage.gridFixedCostPerTick,
      pue: usage.pue,
      itAndCoolingWatts: usage.itAndCoolingWatts,
      ecoModeActive: false,
      upsBatteryWh: usage.upsBatteryWh,
      upsBatteryCapacityWh: usage.upsBatteryCapacityWh,
      upsBatteryPercent: usage.upsBatteryPercent,
      upsDischargingWatts: 0,
      upsChargingWatts: 0,
      gridPowerDrawWatts: usage.currentPowerWatts,
      overloadTicks: 0,
      overloadCountdownTicks: 0,
      isBreakerTripped: false,
      autoLoadSheddingEnabled: true,
      gridOutageRemainingTicks: 0,
      gridOutageCooldownTicks: 0,
      tariffPeriod: deriveTariffPeriodFromMultiplier(
        activeWorldEvent.electricityMultiplier,
      ),
      tariffMultiplier: activeWorldEvent.electricityMultiplier,
      temperatureC: THERMAL_CONFIG.ambientTempC,
      thermalState: thermalBand.id,
      thermalShutdownActive: false,
      heatOutputUnits: 0,
      coolingCapacityUnits: THERMAL_CONFIG.passiveCoolingUnits,
      hasColdAisleContainment: false,
      emergencyVentRemainingTicks: 0,
      tempWarningLogged: false,
    },
    traffic: {
      baseRps: initialBaseRps,
      contractDemandRps: initialContractDemandRps,
      slaTrafficMultiplier: initialSlaTrafficMultiplier,
      incomingRps: initialIncomingRps,
      perimeterCapacityRps,
      switchCapacityRps,
      routedRps: Math.min(initialIncomingRps, switchCapacityRps),
      networkDroppedRps: Math.max(0, initialIncomingRps - switchCapacityRps),
      effectiveComputeRps,
      servedRps: initialServedRps,
      droppedRps: initialDroppedRps < 1e-6 ? 0 : initialDroppedRps,
      tickAvailability: 1.0,
      rateLimitRemainingTicks: 0,
      rateLimitUsedInCycle: false,
    },
    trafficMetrics: {
      baseDemandRps: initialRawBaseRps,
      reputationMultiplier: initialReputationMultiplier,
      incomingDemandRps: initialIncomingRps,
      totalEdgeCapacityRps: perimeterCapacityRps,
      trafficEnteringCpdRps: initialTrafficEnteringCpdRps,
      totalComputeCapacityRps: initialTotalComputeCapacityRps,
      servedRps: initialServedRps,
      droppedRps: initialDroppedRps < 1e-6 ? 0 : initialDroppedRps,
      bottleneck: initialBottleneck,
    },
    economy: {
      lastTickRevenue: 0,
      lastTickContractRevenue: 0,
      lastTickContractBonuses: 0,
      lastTickContractPenalties: 0,
      lastTickMaintenance: 0,
      lastTickElectricity: 0,
      lastTickVariableElectricity: 0,
      lastTickGridFixedCost: usage.gridFixedCostPerTick,
      lastTickCrewSalaries: 0,
      energyCostPerTick: usage.energyCostPerTick,
      lastTickOpex: 0,
      lastTickNetIncome: 0,
      cycleRevenue: 0,
      billingCycleCount: 0,
      overdraftTicks: 0,
      activeLoanBalance: 0,
      restructuringBoostRemainingTicks: 0,
      bailoutCount: 0,
      totalRevenueEarned: 0,
      totalOpexSpent: 0,
      totalCapexSpent: 0,
    },
    financialCrisis: {
      active: false,
      triggeredAtTick: null,
      vcMilestone: null,
    },
    sla: {
      rollingSla: 1.0,
      globalUptime: 1.0,
      reputation: SLA_CONFIG.initialReputation,
      trafficMultiplier: initialSlaTrafficMultiplier,
      lastCycleTier: null,
      availabilityHistory: [],
      totalAvailabilitySum: 0,
      totalTicksSimulated: 0,
    },
    research: {
      completedTechIds,
      activeResearch: null,
    },
    contracts,
    telemetryHistory: [initialTelemetry],
    era2Progress,
    eraProgress,
    hasColdAisleContainment: false,
    activeWorldEvent,
    upcomingWorldEvent: null,
    worldEventHistory: [],
    onboarding: createInitialOnboardingState(false),
    achievements: createInitialAchievementsState(),
    automation: createInitialAutomationState(),
    crew: createInitialCrewState(),
    postmortems: createInitialPostmortemsState(),
    okrs: createInitialOkrsState(1, 0),
    prestige: { campusCount: 0, totalLifetimeErasCompleted: 0 },
    offlineHandover: createInitialOfflineHandoverState(),
    logs: initialLog.logs,
    recentFeedback: [],
    lastActionResult: null,
  };
}

/**
 * Advances the simulation by exactly 1 deterministic tick following the causally ordered pipeline:
 * 1. Pending deliveries, engineer tasks & research progression.
 * 2. World Event rotation & Client Contract additive demand (with scheduled flash surges).
 * 3. Traffic funnel, round-robin compute load, disk /var/log & RAM wear.
 * 4. Room thermodynamics (IT-watt heat coupling, cooling, shutdown hysteresis).
 * 5. Electrical grid, PUE, UPS Peak Shaving & Breaker Trip (evaluated BEFORE Incidents & Economy).
 * 6. Incident evaluation (reading current-tick powerOverloadActive & Watchdog mitigation).
 * 7. Client Contract settlement, organic revenue/OPEX, 60t billing cycle & bankruptcy check.
 * 8. Bounded telemetry sampling & continuous Era milestone tracking.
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
  const difficultyProfile =
    DIFFICULTY_PROFILES_BY_ID[state.difficulty] ??
    DIFFICULTY_PROFILES_BY_ID[DEFAULT_DIFFICULTY_ID];
  let nextEntitySeq = state.nextEntitySeq;
  let logs = state.logs;
  let nextLogId = state.nextLogId;
  const maxLogEntries = state.maxLogEntries;
  let recentFeedback = state.recentFeedback;
  let nextFeedbackId = state.nextFeedbackId;
  let autoInstallQueueActive = state.autoInstallQueueActive;

  let hardware = [...state.hardware];
  let activeIncidents = [...state.activeIncidents];
  let incidentCooldowns = state.incidentCooldowns;
  let globalIncidentCooldownTicks = state.globalIncidentCooldownTicks;
  let room = state.room;
  let traffic = state.traffic;
  let engineer = state.engineer;
  let money = state.money;
  let reputation = state.sla.reputation;
  let completedTechIds = [...state.research.completedTechIds];
  let activeResearch = state.research.activeResearch;
  const currentEra = state.currentEra;
  const crewBonuses = computeCrewPassiveBonuses(state.crew);
  let automation = state.automation;
  let crew = state.crew;
  let postmortems = state.postmortems;

  // =========================================================================
  // STEP 1: Pending hardware deliveries, engineer tasks & research progression
  // =========================================================================
  let pendingDeliveries: PendingDelivery[] = [];
  for (const delivery of state.pendingDeliveries) {
    if (delivery.status === 'IN_TRANSIT') {
      const remainingTicks = delivery.remainingTicks - 1;
      if (remainingTicks <= 0) {
        pendingDeliveries.push({
          ...delivery,
          status: 'DELIVERED_AT_DOOR',
          remainingTicks: 0,
        });
        const item = HARDWARE_BY_ID[delivery.hardwareId];
        const logRes = appendLog(
          logs,
          nextLogId,
          maxLogEntries,
          nextTick,
          'INFO',
          'logistics',
          `Delivered ${item.name} — waiting at CPD door (ready to install)`,
        );
        logs = logRes.logs;
        nextLogId = logRes.nextLogId;
      } else {
        pendingDeliveries.push({
          ...delivery,
          remainingTicks,
        });
      }
    } else {
      pendingDeliveries.push(delivery);
    }
  }

  const wasLockedOut = engineer.lockoutRemainingTicks > 0;
  const engineerRes = advanceEngineerStep({
    tick: nextTick,
    engineer,
    hardware,
    pendingDeliveries,
    nextEntitySeq,
    activeIncidents,
    incidentCooldowns,
    globalIncidentCooldownTicks,
    room,
    traffic,
    logs,
    nextLogId,
    maxLogEntries,
    recentFeedback,
    nextFeedbackId,
    rng,
  });
  engineer = engineerRes.engineer;
  hardware = [...engineerRes.hardware];
  pendingDeliveries = [...engineerRes.pendingDeliveries];
  nextEntitySeq = engineerRes.nextEntitySeq;
  activeIncidents = [...engineerRes.activeIncidents];
  incidentCooldowns = engineerRes.incidentCooldowns;
  globalIncidentCooldownTicks = engineerRes.globalIncidentCooldownTicks;
  room = engineerRes.room;
  traffic = engineerRes.traffic;
  logs = engineerRes.logs;
  nextLogId = engineerRes.nextLogId;
  recentFeedback = engineerRes.recentFeedback;
  nextFeedbackId = engineerRes.nextFeedbackId;
  const onboarding = engineerRes.completedInstall
    ? markOnboardingStepCompleted(state.onboarding, 'step_order_install')
    : state.onboarding;

  // Auto-install queue continuation (triggered by INSTALL_ALL_DELIVERIES)
  if (autoInstallQueueActive) {
    const nextDoorIdx = pendingDeliveries.findIndex(
      (d) => d.status === 'DELIVERED_AT_DOOR',
    );
    if (nextDoorIdx < 0) {
      if (!pendingDeliveries.some((d) => d.status === 'INSTALLING')) {
        autoInstallQueueActive = false;
      }
    } else if (
      engineer.activeTask === null &&
      engineer.lockoutRemainingTicks <= 0
    ) {
      const nextDelivery = pendingDeliveries[nextDoorIdx];
      const item = HARDWARE_BY_ID[nextDelivery.hardwareId];
      const band = getBurnoutBand(
        engineer.burnout,
        engineer.lockoutRemainingTicks,
      );
      const scaledTicks = Math.max(
        1,
        Math.ceil(item.installTicks * band.actionDurationMultiplier),
      );
      pendingDeliveries = pendingDeliveries.map((d, idx) =>
        idx === nextDoorIdx
          ? {
              ...d,
              status: 'INSTALLING',
              totalInstallTicks: scaledTicks,
              remainingInstallTicks: scaledTicks,
            }
          : d,
      );
      engineer = {
        ...engineer,
        activeTask: {
          kind: 'install_hardware',
          label: `Instalar ${item.name}`,
          targetHardwareId: null,
          targetDeliveryId: nextDelivery.id,
          targetIncidentId: null,
          startedAtTick: nextTick,
          baseDurationTicks: item.installTicks,
          totalTicks: scaledTicks,
          remainingTicks: scaledTicks,
          hasRetried: false,
        },
      };
    }
  }

  const racks = syncRacksUsage(state.racks, hardware, pendingDeliveries);

  const researchPausedByLockout =
    BURNOUT_CONFIG.lockoutPausesResearch &&
    (wasLockedOut || engineer.lockoutRemainingTicks > 0);
  if (activeResearch !== null && !researchPausedByLockout) {
    const prestigeBonuses = getPrestigeBonuses(state.prestige);
    const extraPrestigeTick =
      prestigeBonuses.researchSpeedMultiplier > 1 &&
      nextTick %
        Math.max(
          2,
          Math.round(1 / (prestigeBonuses.researchSpeedMultiplier - 1)),
        ) ===
        0
        ? 1
        : 0;
    const crewBonusTick =
      crewBonuses.researchBonusActive &&
      nextTick % CREW_CONFIG.cloudArchitectResearchEveryTicks === 0
        ? 1
        : 0;
    const researchStep = 1 + crewBonusTick + extraPrestigeTick;
    const remainingTicks = activeResearch.remainingTicks - researchStep;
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
  const effectiveRoomTier = Math.max(
    room.roomTier,
    currentEra,
    modifiers.minRoomTier,
  ) as RoomTier;
  if (effectiveRoomTier !== room.roomTier) {
    room = { ...room, roomTier: effectiveRoomTier };
  }

  // =========================================================================
  // STEP 2: World Events rotation & Client Contract live traffic demand
  // =========================================================================
  const worldEventRes = stepWorldEvent({
    tick: nextTick,
    activeWorldEvent: state.activeWorldEvent,
    upcomingWorldEvent: state.upcomingWorldEvent,
    worldEventHistory: state.worldEventHistory,
    rng,
    logs,
    nextLogId,
    maxLogEntries,
  });
  const activeWorldEvent = worldEventRes.activeWorldEvent;
  const upcomingWorldEvent = worldEventRes.upcomingWorldEvent;
  const worldEventHistory = worldEventRes.worldEventHistory;
  logs = worldEventRes.logs;
  nextLogId = worldEventRes.nextLogId;

  const contractDemandRes = computeContractsDemandStep({
    tick: nextTick,
    activeContracts: state.contracts.activeContracts,
    slaTrafficMultiplier: state.sla.trafficMultiplier,
    rng,
  });
  const contractsWithDemand = {
    ...state.contracts,
    activeContracts: contractDemandRes.updatedContracts,
  };

  // =========================================================================
  // STEP 3: Traffic funnel, round-robin compute load, disk & RAM wear
  // =========================================================================
  const preThermalBand = getThermalBand(
    room.temperatureC,
    room.thermalShutdownActive,
  );
  const trafficRes = simulateTrafficAndComputeStep({
    tick: nextTick,
    reputation,
    slaTrafficMultiplier: state.sla.trafficMultiplier,
    contractDemandRps: contractDemandRes.totalContractDemandRps,
    worldEventTrafficMultiplier: activeWorldEvent.trafficMultiplier ?? 1.0,
    hardware,
    racks,
    activeIncidents,
    thermalBand: preThermalBand,
    thermalShutdownActive: room.thermalShutdownActive,
    roomEcoModeActive: room.ecoModeActive,
    isBreakerTripped: room.isBreakerTripped,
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
  let trafficMetrics = trafficRes.trafficMetrics;
  logs = trafficRes.logs;
  nextLogId = trafficRes.nextLogId;

  // =========================================================================
  // STEP 4: Room thermodynamics (temperature, cooling, shutdown hysteresis)
  // =========================================================================
  const achievementBonuses = getAchievementPassiveBonuses(
    state.achievements.unlocked,
  );
  const totalCoolingBonus =
    crewBonuses.coolingCapacityBonus + achievementBonuses.coolingEfficiencyBonus;
  const thermalModifiers =
    totalCoolingBonus > 0
      ? {
          ...modifiers,
          coolingCapacityMultiplier:
            modifiers.coolingCapacityMultiplier * (1 + totalCoolingBonus),
        }
      : modifiers;
  const preThermalFilters =
    crewBonuses.filterWearMultiplier < 1
      ? new Map(
          hardware
            .filter((u) => u.category === 'cooling')
            .map((u) => [u.id, u.filterHealth]),
        )
      : null;
  const thermalRes = simulateThermalStep({
    tick: nextTick,
    room,
    racks,
    hardware,
    activeIncidents,
    modifiers: thermalModifiers,
    hasColdAisleContainment:
      state.hasColdAisleContainment ||
      room.hasColdAisleContainment ||
      modifiers.coldAisleContainmentUnlocked,
    logs,
    nextLogId,
    maxLogEntries,
  });
  room = thermalRes.room;
  hardware = [...thermalRes.hardware];
  if (preThermalFilters !== null) {
    hardware = hardware.map((u) => {
      if (u.category !== 'cooling') return u;
      const before = preThermalFilters.get(u.id);
      if (before === undefined || u.filterHealth >= before) return u;
      const wear = before - u.filterHealth;
      const reducedWear = wear * crewBonuses.filterWearMultiplier;
      return { ...u, filterHealth: Math.max(0, before - reducedWear) };
    });
  }
  const currentThermalBand = thermalRes.thermalBand;
  logs = thermalRes.logs;
  nextLogId = thermalRes.nextLogId;

  // =========================================================================
  // STEP 5: Electrical grid, PUE, UPS Peak Shaving, Auto Load-Shedding & Breaker Trip
  // =========================================================================
  const wasBreakerTripped = room.isBreakerTripped;
  const prePowerRacks = syncRacksUsage(racks, hardware, pendingDeliveries);
  const powerRes = simulatePowerStep({
    tick: nextTick,
    room: {
      ...room,
      powerZoneUnlocked: room.powerZoneUnlocked || modifiers.powerZoneUnlocked,
    },
    racks: prePowerRacks,
    hardware,
    pendingDeliveries,
    activeIncidents,
    modifiers,
    electricityMultiplier: activeWorldEvent.electricityMultiplier,
    electricityCostMultiplier: difficultyProfile.electricityCostMultiplier,
    logs,
    nextLogId,
    maxLogEntries,
    rng,
  });
  room = powerRes.room;
  hardware = [...powerRes.hardware];
  logs = powerRes.logs;
  nextLogId = powerRes.nextLogId;

  // Causal fix: if the breaker tripped on THIS tick, nullify traffic served & availability
  // so the player cannot earn 100% revenue with $0 variable electricity on the blackout tick.
  if (!wasBreakerTripped && room.isBreakerTripped) {
    traffic = {
      ...traffic,
      servedRps: 0,
      droppedRps: traffic.incomingRps,
      tickAvailability: 0,
    };
    trafficMetrics = {
      ...trafficMetrics,
      servedRps: 0,
      droppedRps: trafficMetrics.incomingDemandRps,
      bottleneck: trafficMetrics.incomingDemandRps > 0 ? 'compute' : 'none',
    };
  }

  // =========================================================================
  // STEP 6: Incident evaluation (reads current-tick powerOverloadActive & thermalBand)
  // =========================================================================
  const preIncidentHardware = hardware;
  const burnoutBand = getBurnoutBand(
    engineer.burnout,
    engineer.lockoutRemainingTicks,
  );
  const incidentRes = evaluateIncidentsStep({
    tick: nextTick,
    hardware,
    racks: prePowerRacks,
    activeIncidents,
    incidentCooldowns,
    globalIncidentCooldownTicks,
    room,
    thermalBand: currentThermalBand,
    burnoutBand,
    reputation,
    tickAvailability: traffic.tickAvailability,
    modifiers,
    incidentProbMultiplier:
      difficultyProfile.incidentProbMultiplier *
      Math.max(
        0.1,
        1 - postmortems.resilienceBonus - achievementBonuses.incidentRiskReduction,
      ),
    incidentCooldownMultiplier: difficultyProfile.incidentCooldownMultiplier,
    nextEntitySeq,
    logs,
    nextLogId,
    maxLogEntries,
    rng,
  });
  activeIncidents = [...incidentRes.activeIncidents];
  incidentCooldowns = incidentRes.incidentCooldowns;
  globalIncidentCooldownTicks = incidentRes.globalIncidentCooldownTicks;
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

  // Step 6b: Declarative IF-THEN Runbooks evaluation (zero engineer burnout)
  const runbooksRes = evaluateRunbooksStep({
    tick: nextTick,
    currentEra,
    completedTechIds,
    automation,
    hardware,
    room,
    traffic,
    activeIncidents,
    tariffMultiplier: activeWorldEvent.electricityMultiplier,
    money,
    overdraftLimit: difficultyProfile.overdraftLimit,
    logs,
    nextLogId,
    maxLogEntries,
    recentFeedback,
    nextFeedbackId,
  });
  automation = runbooksRes.automation;
  hardware = [...runbooksRes.hardware];
  room = runbooksRes.room;
  traffic = runbooksRes.traffic;
  activeIncidents = [...runbooksRes.activeIncidents];
  money = runbooksRes.money;
  logs = runbooksRes.logs;
  nextLogId = runbooksRes.nextLogId;
  recentFeedback = runbooksRes.recentFeedback;
  nextFeedbackId = runbooksRes.nextFeedbackId;

  // Step 6c: DevOps Crew parallel specialist tasks & salaries
  const crewRes = stepCrewMembers({
    tick: nextTick,
    crew,
    racks: prePowerRacks,
    hardware,
    pendingDeliveries,
    activeIncidents,
    room,
    nextEntitySeq,
    logs,
    nextLogId,
    maxLogEntries,
    recentFeedback,
    nextFeedbackId,
  });
  crew = crewRes.crew;
  hardware = [...crewRes.hardware];
  pendingDeliveries = [...crewRes.pendingDeliveries];
  activeIncidents = [...crewRes.activeIncidents];
  room = crewRes.room;
  nextEntitySeq = crewRes.nextEntitySeq;
  const lastTickCrewSalaries = crewRes.lastTickCrewSalary;
  logs = crewRes.logs;
  nextLogId = crewRes.nextLogId;
  recentFeedback = crewRes.recentFeedback;
  nextFeedbackId = crewRes.nextFeedbackId;
  for (const trig of crewRes.triggeredPostmortems) {
    postmortems = maybeQueuePostmortem({
      postmortems,
      tick: nextTick,
      triggerKind: trig.triggerKind,
      sourceLabel: trig.sourceLabel,
    });
  }

  const syncedRacks = syncRacksUsage(prePowerRacks, hardware, pendingDeliveries);

  // If Step 6 immediately took a server offline (e.g., PSU burnout -> OFFLINE_FAULT),
  // refresh the room's instantaneous electrical snapshot so dead hardware draws 0W right away
  // while preserving Step 5's causal breaker/overload evaluation.
  let tickVariableElectricity = powerRes.variableElectricityCost;
  const tickGridFixedCost = powerRes.gridFixedCostPerTick;
  let tickElectricity = powerRes.totalElectricityCost;

  const powerFaultSpawned = hardware.some(
    (unit, idx) =>
      unit.status === 'OFFLINE_FAULT' &&
      preIncidentHardware[idx]?.status !== 'OFFLINE_FAULT',
  );
  if (powerFaultSpawned && !room.isBreakerTripped) {
    const refreshedUsage = computeRoomResourceUsage(
      hardware,
      pendingDeliveries,
      modifiers,
      activeIncidents,
      syncedRacks,
      {
        temperatureC: room.temperatureC,
        roomEcoModeActive: room.ecoModeActive,
        gridTierId: room.gridTierId,
        tariffMultiplier: activeWorldEvent.electricityMultiplier,
        electricityCostMultiplier: difficultyProfile.electricityCostMultiplier,
        isBreakerTripped: room.isBreakerTripped,
      },
    );
    room = {
      ...room,
      itAndCoolingWatts: refreshedUsage.itAndCoolingWatts,
      currentPowerWatts: refreshedUsage.currentPowerWatts,
      installedMaxWatts: refreshedUsage.installedMaxWatts,
      overprovisionRatio: refreshedUsage.overprovisionRatio,
      powerLoadRatio: refreshedUsage.powerLoadRatio,
    };
    tickVariableElectricity = refreshedUsage.variableElectricityCost;
    tickElectricity = refreshedUsage.energyCostPerTick;
  }

  // =========================================================================
  // STEP 7: Client Contracts settlement, organic revenue, OPEX, Loan Repayment & 60t cycle
  // =========================================================================
  const contractsRes = settleContractsStep({
    tick: nextTick,
    currentEra,
    reputation,
    tickAvailability: traffic.tickAvailability,
    slaTrafficMultiplier: state.sla.trafficMultiplier,
    slaPenaltyMultiplier:
      difficultyProfile.slaPenaltyMultiplier * crewBonuses.slaPenaltyMultiplier,
    contracts: contractsWithDemand,
    nextEntitySeq,
    logs,
    nextLogId,
    maxLogEntries,
    recentFeedback,
    nextFeedbackId,
    rng,
  });
  const contracts = contractsRes.contracts;
  nextEntitySeq = contractsRes.nextEntitySeq;
  logs = contractsRes.logs;
  nextLogId = contractsRes.nextLogId;
  recentFeedback = contractsRes.recentFeedback;
  nextFeedbackId = contractsRes.nextFeedbackId;

  if (contractsRes.reputationDelta !== 0) {
    reputation = Math.max(
      SLA_CONFIG.minReputation,
      Math.min(
        SLA_CONFIG.maxReputation,
        reputation + contractsRes.reputationDelta,
      ),
    );
  }

  const repRevenueMultiplier =
    1 +
    ECONOMY_CONFIG.reputationRevenueBonusMax *
      ((reputation - ECONOMY_CONFIG.neutralReputation) /
        ECONOMY_CONFIG.neutralReputation);

  const organicRevenue =
    (ECONOMY_CONFIG.baseContractRevenuePerTick *
      traffic.tickAvailability *
      traffic.slaTrafficMultiplier +
      traffic.servedRps * ECONOMY_CONFIG.revenuePerRequest) *
    repRevenueMultiplier;
  const prestigeBonusesForRev = getPrestigeBonuses(state.prestige);
  const revenueBonusMult =
    prestigeBonusesForRev.revenueMultiplier *
    (1 + achievementBonuses.revenueBonus);
  const tickContractRevenue =
    Math.round(contractsRes.tickContractRevenue * revenueBonusMult * 100) / 100;
  const tickRevenue = organicRevenue * revenueBonusMult + tickContractRevenue;

  let tickMaintenance = 0;
  for (const rack of syncedRacks) {
    tickMaintenance += RACK_CABINETS_BY_ID[rack.cabinetId].maintenanceCostPerTick;
  }
  for (const unit of hardware) {
    if (isHardwareInstalled(unit.status)) {
      tickMaintenance += HARDWARE_BY_ID[unit.hardwareId].maintenanceCostPerTick;
    }
  }

  const tickOpex = tickMaintenance + tickElectricity + lastTickCrewSalaries;
  let tickNetIncome =
    tickRevenue +
    contractsRes.contractBonuses -
    tickOpex -
    contractsRes.contractPenalties;

  // Bridge Loan repayment: deducts up to 20% ONLY from positive net income ticks (never drives cash negative)
  let activeLoanBalance = state.economy.activeLoanBalance;
  if (activeLoanBalance > 0 && tickNetIncome > 0) {
    const repayment = Math.min(
      activeLoanBalance,
      tickNetIncome * BAILOUT_CONFIG.bridgeLoanPositiveNetRepaymentRatio,
    );
    activeLoanBalance = Math.max(0, round2(activeLoanBalance - repayment));
    tickNetIncome -= repayment;
    if (activeLoanBalance === 0) {
      const logRes = appendLog(
        logs,
        nextLogId,
        maxLogEntries,
        nextTick,
        'ECON',
        'finance',
        'Préstamo puente liquidado al 100% — balance libre de deuda.',
      );
      logs = logRes.logs;
      nextLogId = logRes.nextLogId;
    }
  }

  const restructuringBoostRemainingTicks = Math.max(
    0,
    state.economy.restructuringBoostRemainingTicks - 1,
  );

  money += tickNetIncome;
  let cycleRevenue = state.economy.cycleRevenue + tickRevenue;
  let billingCycleCount = state.economy.billingCycleCount;
  let totalRevenueEarned =
    state.economy.totalRevenueEarned +
    tickRevenue +
    contractsRes.contractBonuses;
  let totalOpexSpent =
    state.economy.totalOpexSpent + tickOpex + contractsRes.contractPenalties;

  // VC Board Milestone tracking (if player accepted a VC Bridge Round rescue)
  let financialCrisis = state.financialCrisis;
  if (financialCrisis.vcMilestone !== null) {
    const ms = financialCrisis.vcMilestone;
    const nextAvailSum = ms.availabilitySum + traffic.tickAvailability;
    const nextSamples = ms.availabilitySamples + 1;
    const nextRemaining = ms.remainingTicks - 1;
    if (nextRemaining <= 0) {
      const avgSla = nextSamples > 0 ? nextAvailSum / nextSamples : 1.0;
      const met = avgSla >= ms.targetSla;
      const repDelta = met
        ? BAILOUT_CONFIG.vcMilestoneSuccessRep
        : BAILOUT_CONFIG.vcMilestoneFailRep;
      reputation = Math.max(
        SLA_CONFIG.minReputation,
        Math.min(SLA_CONFIG.maxReputation, reputation + repDelta),
      );
      const logRes = appendLog(
        logs,
        nextLogId,
        maxLogEntries,
        nextTick,
        met ? 'INFO' : 'WARN',
        'finance',
        met
          ? `Hito del Consejo VC superado (SLA ${(avgSla * 100).toFixed(1)}% >= ${(ms.targetSla * 100).toFixed(0)}%, rep +${repDelta}).`
          : `Hito del Consejo VC incumplido (SLA ${(avgSla * 100).toFixed(1)}%, rep ${repDelta}) — sin sanción de caja.`,
      );
      logs = logRes.logs;
      nextLogId = logRes.nextLogId;
      financialCrisis = { ...financialCrisis, vcMilestone: null };
    } else {
      financialCrisis = {
        ...financialCrisis,
        vcMilestone: {
          ...ms,
          remainingTicks: nextRemaining,
          availabilitySum: nextAvailSum,
          availabilitySamples: nextSamples,
        },
      };
    }
  }

  // Rolling SLA, Global Uptime & Dynamic SLA Traffic Multiplier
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
  const slaTrafficMultiplier = computeNextSlaTrafficMultiplier(
    state.sla.trafficMultiplier,
    rollingSla,
  );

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
  const activeEraReq = getNextEraRequirement(currentEra);
  const sustainedThreshold =
    activeEraReq?.sustainedRpsThreshold ??
    ERA2_UNLOCK_REQUIREMENT.sustainedRpsThreshold;
  const sustainedRpsTicks =
    rollingServedRps >= sustainedThreshold
      ? state.era2Progress.sustainedRpsTicks + 1
      : 0;

  let lastCycleTier = state.sla.lastCycleTier;
  let rateLimitUsedInCycle = traffic.rateLimitUsedInCycle;

  // Billing cycle settlement every billingCycleTicks (60 ticks)
  if (nextTick % SIMULATION_CONFIG.billingCycleTicks === 0) {
    billingCycleCount += 1;
    const slaBand = getSlaBand(rollingSla);
    lastCycleTier = slaBand.id;

    const bonus = cycleRevenue * slaBand.cycleRevenueBonusRate;
    const rawPenalty =
      (cycleRevenue * slaBand.cycleRevenuePenaltyRate + slaBand.flatFine) *
      difficultyProfile.slaPenaltyMultiplier;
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

    const netAdjustment = bonus - effectivePenalty;
    const sign = netAdjustment >= 0 ? '+' : '-';
    const logRes = appendLog(
      logs,
      nextLogId,
      maxLogEntries,
      nextTick,
      'ECON',
      'billing',
      `Cycle #${billingCycleCount} closed — SLA ${(rollingSla * 100).toFixed(1)}% (${slaBand.id}), ${sign}$${Math.abs(netAdjustment).toFixed(2)}, rep ${effectiveRepDelta >= 0 ? '+' : ''}${effectiveRepDelta}, demand x${slaTrafficMultiplier.toFixed(2)}`,
    );
    logs = logRes.logs;
    nextLogId = logRes.nextLogId;

    cycleRevenue = 0;
    rateLimitUsedInCycle = traffic.rateLimitRemainingTicks > 0;
  }

  // =========================================================================
  // STEP 8: Solvency check (Financial Crisis Committee vs Hardcore Bankruptcy),
  // telemetry ring buffer & continuous Era milestones
  // =========================================================================
  const overdraftTicks =
    money < difficultyProfile.overdraftLimit
      ? state.economy.overdraftTicks + 1
      : 0;

  let status: GameStatus = state.status;
  let gameOverReason: GameOverReason | null = state.gameOverReason;

  if (overdraftTicks >= difficultyProfile.bankruptcyGraceTicks) {
    if (difficultyProfile.allowFinancialRescue) {
      status = 'paused';
      financialCrisis = {
        ...financialCrisis,
        active: true,
        triggeredAtTick: nextTick,
      };
      const logRes = appendLog(
        logs,
        nextLogId,
        maxLogEntries,
        nextTick,
        'WARN',
        'finance',
        `COMITÉ DE CRISIS FINANCIERA: ${overdraftTicks}t por debajo de $${difficultyProfile.overdraftLimit}. Elige rescate o reestructuración sin perder tu partida.`,
      );
      logs = logRes.logs;
      nextLogId = logRes.nextLogId;
    } else {
      status = 'game_over';
      gameOverReason = 'bankruptcy';
      const logRes = appendLog(
        logs,
        nextLogId,
        maxLogEntries,
        nextTick,
        'ERR',
        'system',
        `GAME OVER: Bankruptcy (${overdraftTicks} ticks below $${difficultyProfile.overdraftLimit})`,
      );
      logs = logRes.logs;
      nextLogId = logRes.nextLogId;
    }
  }

  const era2Progress = computeEra2Progress({
    servedRpsHistory: boundedServedHistory,
    sustainedRpsTicks,
    rollingSla,
    reputation,
    money,
    completedTechIds,
  });

  const eraProgress = computeEraProgress({
    currentEra,
    rollingServedRps,
    sustainedRpsTicks,
    rollingSla,
    reputation,
    money,
    completedTechIds,
  });

  if (
    status === 'running' &&
    eraProgress.canAdvance &&
    !state.eraProgress.canAdvance &&
    eraProgress.targetEra !== null
  ) {
    const logRes = appendLog(
      logs,
      nextLogId,
      maxLogEntries,
      nextTick,
      'INFO',
      'system',
      `Hito de Era ${eraProgress.targetEra} alcanzado — ejecuta ADVANCE_ERA para expandir el CPD sin detener la simulación.`,
    );
    logs = logRes.logs;
    nextLogId = logRes.nextLogId;
  }

  let telemetryHistory = state.telemetryHistory;
  if (nextTick % TELEMETRY_CONFIG.sampleIntervalTicks === 0) {
    const sample: TelemetrySample = {
      tick: nextTick,
      money: round2(money),
      watts: round1(room.currentPowerWatts),
      contractedWatts: room.contractedGridWatts,
      tempC: round1(room.temperatureC),
      sla: round1(rollingSla * 100),
      servedRps: round1(traffic.servedRps),
      netIncome: round2(tickNetIncome),
    };
    const nextTelemetry = [...telemetryHistory, sample];
    telemetryHistory =
      nextTelemetry.length > TELEMETRY_CONFIG.maxSamples
        ? nextTelemetry.slice(nextTelemetry.length - TELEMETRY_CONFIG.maxSamples)
        : nextTelemetry;
  }

  const draftNextState: GameState = {
    ...state,
    saveVersion: CURRENT_SAVE_VERSION,
    tick: nextTick,
    currentEra,
    status,
    gameOverReason,
    money,
    totalPowerWatts: room.currentPowerWatts,
    maxPowerWatts: room.maxPowerWatts,
    energyCostPerTick: tickElectricity,
    rngState,
    nextEntitySeq,
    nextLogId,
    nextFeedbackId,
    autoInstallQueueActive,
    racks: syncedRacks,
    hardware,
    pendingDeliveries,
    activeIncidents,
    incidentCooldowns,
    globalIncidentCooldownTicks,
    engineer,
    room,
    traffic: {
      ...traffic,
      rateLimitUsedInCycle,
    },
    trafficMetrics,
    economy: {
      lastTickRevenue: tickRevenue,
      lastTickContractRevenue: tickContractRevenue,
      lastTickContractBonuses: contractsRes.contractBonuses,
      lastTickContractPenalties: contractsRes.contractPenalties,
      lastTickMaintenance: tickMaintenance,
      lastTickElectricity: tickElectricity,
      lastTickVariableElectricity: tickVariableElectricity,
      lastTickGridFixedCost: tickGridFixedCost,
      lastTickCrewSalaries,
      energyCostPerTick: tickElectricity,
      lastTickOpex: tickOpex,
      lastTickNetIncome: tickNetIncome,
      cycleRevenue,
      billingCycleCount,
      overdraftTicks,
      activeLoanBalance,
      restructuringBoostRemainingTicks,
      bailoutCount: state.economy.bailoutCount,
      totalRevenueEarned,
      totalOpexSpent,
      totalCapexSpent: state.economy.totalCapexSpent,
    },
    financialCrisis,
    sla: {
      rollingSla,
      globalUptime,
      reputation,
      trafficMultiplier: slaTrafficMultiplier,
      lastCycleTier,
      availabilityHistory: boundedAvailHistory,
      totalAvailabilitySum,
      totalTicksSimulated,
    },
    research: {
      completedTechIds,
      activeResearch,
    },
    contracts,
    telemetryHistory,
    era2Progress,
    eraProgress,
    hasColdAisleContainment: room.hasColdAisleContainment,
    activeWorldEvent,
    upcomingWorldEvent,
    worldEventHistory,
    onboarding,
    achievements: state.achievements,
    automation,
    crew,
    postmortems,
    logs,
    recentFeedback,
  };

  const achRes = evaluateAchievementsStep(state, draftNextState);
  for (const id of achRes.newlyUnlockedIds) {
    const def = ACHIEVEMENTS_BY_ID[id];
    const logRes = appendLog(
      logs,
      nextLogId,
      maxLogEntries,
      nextTick,
      'INFO',
      'system',
      `🏆 Logro desbloqueado: ${def.title} (+${def.points} pts)`,
    );
    logs = logRes.logs;
    nextLogId = logRes.nextLogId;
  }

  const stateWithAch: GameState = {
    ...draftNextState,
    achievements: achRes.achievements,
    logs,
    nextLogId,
  };
  return {
    ...stateWithAch,
    okrs: stepSprintOkr(stateWithAch),
  };
}
