import {
  BURNOUT_CONFIG,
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
  THERMAL_CONFIG,
} from '../data/index.ts';
import type { IncidentId, TechId } from '../data/index.ts';
import { advanceEngineerStep } from './actions.ts';
import { evaluateIncidentsStep } from './incidents.ts';
import {
  appendLog,
  computeNextSlaTrafficMultiplier,
  computeRoomResourceUsage,
  createHardwareInstance,
  createRackCabinetInstance,
  findRackForHardware,
  getBurnoutBand,
  getDerivedModifiers,
  getSlaBand,
  getThermalBand,
  isHardwareInstalled,
  syncRacksUsage,
} from './modifiers.ts';
import { simulatePowerStep } from './power.ts';
import { DEFAULT_RNG_SEED, nextPrngStep } from './prng.ts';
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
  Era2ProgressState,
  GameOverReason,
  GameState,
  GameStatus,
  HardwareInstance,
  PendingDelivery,
  RackCabinetInstance,
  Rng,
  TrafficBottleneck,
} from './types.ts';
import {
  createInitialWorldEvent,
  deriveTariffPeriodFromMultiplier,
  stepWorldEvent,
} from './worldEvents.ts';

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
 * initialized strictly from src/data/ definitions:
 * - 1x Perimeter Firewall / Edge Router (0U, CPD ingress)
 * - 1x 5U Rack Cabinet (1U ToR + 4U payload) with 1x Switch ToR (1U) + 1x 1U Server (1U).
 */
export function createInitialState(config?: EngineInitConfig): GameState {
  const seed = config?.seed ?? DEFAULT_RNG_SEED;
  const initialBudget = config?.initialBudget ?? ECONOMY_CONFIG.initialBudget;
  const maxLogEntries = config?.maxLogEntries ?? DEFAULT_MAX_LOG_ENTRIES;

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
  const initialIncomingRps = Math.max(
    ERA1_TRAFFIC_CONFIG.floorRps,
    initialRawBaseRps * initialReputationMultiplier,
  );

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
    'Era 1 (Bare Metal) booted. Perimeter Firewall, 5U rack, ToR switch, and 1U server online.',
  );

  return {
    saveVersion: CURRENT_SAVE_VERSION,
    tick: 0,
    currentEra: 1,
    status: 'running',
    gameOverReason: null,
    speed: 1,
    money: initialBudget,
    totalPowerWatts: usage.currentPowerWatts,
    maxPowerWatts: usage.contractedGridWatts,
    energyCostPerTick: usage.energyCostPerTick,
    rngState: seed | 0,
    nextEntitySeq,
    nextLogId: initialLog.nextLogId,
    maxLogEntries,
    nextFeedbackId: 1,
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
      lastTickMaintenance: 0,
      lastTickElectricity: 0,
      lastTickVariableElectricity: 0,
      lastTickGridFixedCost: usage.gridFixedCostPerTick,
      energyCostPerTick: usage.energyCostPerTick,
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
    era2Progress: computeEra2Progress({
      servedRpsHistory: [],
      sustainedRpsTicks: 0,
      rollingSla: 1.0,
      reputation: SLA_CONFIG.initialReputation,
      money: initialBudget,
      completedTechIds,
    }),
    hasColdAisleContainment: false,
    activeWorldEvent,
    worldEventHistory: [],
    logs: initialLog.logs,
    recentFeedback: [],
    lastActionResult: null,
  };
}

/**
 * Advances the Era 1 simulation by exactly 1 deterministic tick following the 6-phase pipeline:
 * 1. Pending hardware deliveries (and engineer task progress).
 * 2. Traffic generation (modulated by dynamic SLA multiplier) and round-robin distribution across active compute servers.
 * 3. Room thermodynamics (cooling/heat/hysteresis) and disk/RAM resource wear.
 * 4. Incident evaluation, firing, and automated mitigations.
 * 5. SLA tracking, dynamic SLA traffic multiplier update, revenue/OPEX, billing cycle settlement, stress recovery, and research.
 * 6. Defeat condition (bankruptcy) and Era 2 unlock check.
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
  let recentFeedback = state.recentFeedback;
  let nextFeedbackId = state.nextFeedbackId;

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

  // =========================================================================
  // STEP 1: Pending hardware deliveries & engineer manual task progression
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

  // Advance engineer tasks (installations, incident fixes, reboots, log purges, micro-breaks)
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

  const racks = syncRacksUsage(state.racks, hardware, pendingDeliveries);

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
    slaTrafficMultiplier: state.sla.trafficMultiplier,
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
  const trafficMetrics = trafficRes.trafficMetrics;
  logs = trafficRes.logs;
  nextLogId = trafficRes.nextLogId;

  // =========================================================================
  // STEP 3b: Room thermodynamics (temperature, cooling, shutdown hysteresis)
  // =========================================================================
  const thermalRes = simulateThermalStep({
    tick: nextTick,
    room,
    racks,
    hardware,
    activeIncidents,
    modifiers,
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
    racks,
    activeIncidents,
    incidentCooldowns,
    globalIncidentCooldownTicks,
    room,
    thermalBand: currentThermalBand,
    burnoutBand,
    reputation,
    tickAvailability: traffic.tickAvailability,
    modifiers,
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

  // =========================================================================
  // STEP 4a: World Event / News rotation & countdown
  // =========================================================================
  const worldEventRes = stepWorldEvent({
    tick: nextTick,
    activeWorldEvent: state.activeWorldEvent,
    worldEventHistory: state.worldEventHistory,
    rng,
    logs,
    nextLogId,
    maxLogEntries,
  });
  const activeWorldEvent = worldEventRes.activeWorldEvent;
  const worldEventHistory = worldEventRes.worldEventHistory;
  logs = worldEventRes.logs;
  nextLogId = worldEventRes.nextLogId;

  // =========================================================================
  // STEP 4b: Electrical grid, thermal PUE, UPS Peak Shaving, breaker & news multiplier
  // =========================================================================
  const syncedRacks = syncRacksUsage(racks, hardware, pendingDeliveries);
  const powerRes = simulatePowerStep({
    tick: nextTick,
    room: {
      ...room,
      powerZoneUnlocked: room.powerZoneUnlocked || modifiers.powerZoneUnlocked,
    },
    racks: syncedRacks,
    hardware,
    pendingDeliveries,
    activeIncidents,
    modifiers,
    electricityMultiplier: activeWorldEvent.electricityMultiplier,
    logs,
    nextLogId,
    maxLogEntries,
    rng,
  });
  room = powerRes.room;
  hardware = [...powerRes.hardware];
  logs = powerRes.logs;
  nextLogId = powerRes.nextLogId;

  // =========================================================================
  // STEP 5: SLA metrics, dynamic traffic multiplier, revenue, OPEX, billing cycle
  // =========================================================================
  const repRevenueMultiplier =
    1 +
    ECONOMY_CONFIG.reputationRevenueBonusMax *
      ((reputation - ECONOMY_CONFIG.neutralReputation) /
        ECONOMY_CONFIG.neutralReputation);

  const tickRevenue =
    (ECONOMY_CONFIG.baseContractRevenuePerTick *
      traffic.tickAvailability *
      traffic.slaTrafficMultiplier +
      traffic.servedRps * ECONOMY_CONFIG.revenuePerRequest) *
    repRevenueMultiplier;

  let tickMaintenance = 0;
  for (const rack of syncedRacks) {
    tickMaintenance += RACK_CABINETS_BY_ID[rack.cabinetId].maintenanceCostPerTick;
  }
  for (const unit of hardware) {
    if (isHardwareInstalled(unit.status)) {
      tickMaintenance += HARDWARE_BY_ID[unit.hardwareId].maintenanceCostPerTick;
    }
  }

  const tickVariableElectricity = powerRes.variableElectricityCost;
  const tickGridFixedCost = powerRes.gridFixedCostPerTick;
  const tickElectricity = powerRes.totalElectricityCost;
  const tickOpex = tickMaintenance + tickElectricity;
  const tickNetIncome = tickRevenue - tickOpex;

  money += tickNetIncome;
  let cycleRevenue = state.economy.cycleRevenue + tickRevenue;
  let billingCycleCount = state.economy.billingCycleCount;
  let totalRevenueEarned = state.economy.totalRevenueEarned + tickRevenue;
  let totalOpexSpent = state.economy.totalOpexSpent + tickOpex;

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
  const sustainedRpsTicks =
    rollingServedRps >= ERA2_UNLOCK_REQUIREMENT.sustainedRpsThreshold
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
  // STEP 6: Defeat check (bankruptcy) & Era 2 unlock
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
      lastTickMaintenance: tickMaintenance,
      lastTickElectricity: tickElectricity,
      lastTickVariableElectricity: tickVariableElectricity,
      lastTickGridFixedCost: tickGridFixedCost,
      energyCostPerTick: tickElectricity,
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
    era2Progress,
    hasColdAisleContainment: room.hasColdAisleContainment,
    activeWorldEvent,
    worldEventHistory,
    logs,
    recentFeedback,
  };
}
