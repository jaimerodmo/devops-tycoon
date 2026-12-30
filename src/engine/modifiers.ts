import {
  BURNOUT_CONFIG,
  COMPUTE_RESOURCE_CONFIG,
  ERA2_UNLOCK_REQUIREMENT,
  ERA3_UNLOCK_REQUIREMENT,
  ERA4_UNLOCK_REQUIREMENT,
  GRID_TIERS,
  GRID_TIERS_BY_ID,
  HARDWARE_BY_ID,
  INCIDENTS_BY_ID,
  MAINTENANCE_CONFIG,
  OVERCLOCK_TIERS_BY_TIER,
  POWER_CONFIG,
  PRESTIGE_CONFIG,
  RACK_CABINETS_BY_ID,
  ROOM_EXPANSIONS,
  ROOM_EXPANSIONS_BY_LEVEL,
  ROOM_TIERS_BY_TIER,
  ROOM_WINGS,
  ROOM_WINGS_BY_ID,
  CANONICAL_WING_UNLOCK_ORDER,
  SIMULATION_CONFIG,
  SLA_CONFIG,
  TECH_BY_ID,
  THERMAL_CONFIG,
} from '../data/index.ts';
import type {
  BurnoutBand,
  EraId,
  EraUnlockRequirement,
  GridTierId,
  HardwareId,
  OverclockTier,
  RackCabinetId,
  RoomExpansionDefinition,
  RoomExpansionLevel,
  RoomTier,
  RoomTierConfig,
  RoomWingDefinition,
  RoomWingId,
  SlaBand,
  TechId,
  TechModifier,
  ThermalBand,
} from '../data/index.ts';
import type {
  ActiveIncident,
  DerivedModifiers,
  Era2ProgressState,
  EraProgressState,
  FeedbackTone,
  HardwareInstance,
  HardwareStatus,
  LogEntry,
  LogLevel,
  MaintenanceFeedback,
  PendingDelivery,
  PrestigeState,
  RackCabinetInstance,
} from './types.ts';

function applyModifierOp(
  current: number,
  modifier: TechModifier,
): number {
  switch (modifier.operation) {
    case 'set':
      return modifier.value;
    case 'add':
      return current + modifier.value;
    case 'multiply':
      return current * modifier.value;
  }
}

/**
 * Resolves the effective RoomTierConfig from current room tier, current era, and tech-unlocked minRoomTier.
 */
export function getRoomTierConfig(
  roomTier: RoomTier,
  currentEra: EraId = 1,
  minTechRoomTier: RoomTier = 1,
): RoomTierConfig {
  const effectiveTier = Math.max(
    1,
    Math.min(4, Math.max(roomTier, currentEra, minTechRoomTier)),
  ) as RoomTier;
  return ROOM_TIERS_BY_TIER[effectiveTier] ?? ROOM_TIERS_BY_TIER[1];
}

/**
 * Resolves the physical CPD expansion config for the given level (0..3).
 */
export function getRoomExpansionConfig(
  level: RoomExpansionLevel,
): RoomExpansionDefinition {
  return ROOM_EXPANSIONS_BY_LEVEL[level] ?? ROOM_EXPANSIONS_BY_LEVEL[0];
}

/**
 * Normalizes unlockedWings so 'wing_core' is always first, duplicates are removed,
 * chronological unlock order is preserved (ZERO SHIFT invariant), and 'wing_southeast'
 * always implies 'wing_east' and 'wing_south'.
 */
export function normalizeUnlockedWings(
  wings: readonly RoomWingId[] | undefined | null,
): readonly RoomWingId[] {
  const ordered: RoomWingId[] = ['wing_core'];
  const seen = new Set<RoomWingId>(ordered);
  if (wings && Array.isArray(wings)) {
    for (const w of wings) {
      if (w in ROOM_WINGS_BY_ID && !seen.has(w)) {
        if (w === 'wing_southeast') {
          if (!seen.has('wing_east')) {
            ordered.push('wing_east');
            seen.add('wing_east');
          }
          if (!seen.has('wing_south')) {
            ordered.push('wing_south');
            seen.add('wing_south');
          }
        }
        ordered.push(w);
        seen.add(w);
      }
    }
  }
  return ordered;
}

export interface CampusCapacity {
  readonly maxCabinets: number;
  readonly maxCoolingSlots: number;
  readonly maxFloorUps: number;
  readonly maxFirewalls: number;
  readonly maxFloorTowers: number;
  readonly wingCount: number;
}

/**
 * Computes cumulative physical hardware slot capacities across all unlocked wings.
 */
export function computeCampusCapacity(
  unlockedWings: readonly RoomWingId[],
): CampusCapacity {
  const normalized = normalizeUnlockedWings(unlockedWings);
  let maxCabinets = 0;
  let maxCoolingSlots = 0;
  let maxFloorUps = 0;
  let maxFirewalls = 0;
  let maxFloorTowers = 0;
  for (const wingId of normalized) {
    const def = ROOM_WINGS_BY_ID[wingId];
    maxCabinets += def.bonusCabinets;
    maxCoolingSlots += def.bonusCoolingSlots;
    maxFloorUps += def.bonusFloorUps;
    maxFirewalls += def.bonusFirewalls;
    maxFloorTowers += def.bonusFloorTowers;
  }
  return {
    maxCabinets,
    maxCoolingSlots,
    maxFloorUps,
    maxFirewalls,
    maxFloorTowers,
    wingCount: normalized.length,
  };
}

/**
 * Returns every locked wing whose prerequisites are already satisfied (available to buy).
 */
export function getNextPurchasableWings(
  unlockedWings: readonly RoomWingId[],
): readonly RoomWingDefinition[] {
  const unlockedSet = new Set<RoomWingId>(normalizeUnlockedWings(unlockedWings));
  return ROOM_WINGS.filter(
    (wing) =>
      !unlockedSet.has(wing.id) &&
      wing.prerequisites.every((prereq) => unlockedSet.has(prereq)),
  );
}

/**
 * Computes the minimum roomExpansionLevel (0..3) required to fit 100% of owned/pending hardware
 * so legacy saves without roomExpansionLevel never lose or overflow equipment.
 */
export function computeMinimumRoomExpansionLevel(counts: {
  readonly racksCount: number;
  readonly floorTowersCount: number;
  readonly coolingCount: number;
  readonly floorUpsCount: number;
  readonly firewallsCount: number;
}): RoomExpansionLevel {
  for (const cfg of ROOM_EXPANSIONS) {
    if (
      counts.racksCount <= cfg.maxCabinets &&
      counts.floorTowersCount <= cfg.maxFloorTowers &&
      counts.coolingCount <= cfg.maxCoolingSlots &&
      counts.floorUpsCount <= cfg.maxFloorUps &&
      counts.firewallsCount <= cfg.maxFirewalls
    ) {
      return cfg.level;
    }
  }
  return 3;
}

/**
 * Computes the minimal unlockedWings array required to hold 100% of owned/pending hardware.
 * Preserves existing chronological order and appends only the additional wings required.
 */
export function computeMinimumUnlockedWings(
  counts: {
    readonly racksCount: number;
    readonly floorTowersCount: number;
    readonly coolingCount: number;
    readonly floorUpsCount: number;
    readonly firewallsCount: number;
  },
  existingWings?: readonly RoomWingId[] | null,
): readonly RoomWingId[] {
  const current = [...normalizeUnlockedWings(existingWings)];
  const fits = (wings: readonly RoomWingId[]): boolean => {
    const cap = computeCampusCapacity(wings);
    return (
      counts.racksCount <= cap.maxCabinets &&
      counts.floorTowersCount <= cap.maxFloorTowers &&
      counts.coolingCount <= cap.maxCoolingSlots &&
      counts.floorUpsCount <= cap.maxFloorUps &&
      counts.firewallsCount <= cap.maxFirewalls
    );
  };
  if (fits(current)) {
    return current;
  }
  for (const candidate of CANONICAL_WING_UNLOCK_ORDER) {
    if (!current.includes(candidate)) {
      current.push(candidate);
      if (fits(current)) {
        return normalizeUnlockedWings(current);
      }
    }
  }
  return normalizeUnlockedWings(CANONICAL_WING_UNLOCK_ORDER);
}

/**
 * Computes all effective runtime modifiers purely from completed tech nodes and src/data configs.
 * Zero hardcoded tech values.
 */
export function getDerivedModifiers(
  completedTechIds: readonly TechId[],
): DerivedModifiers {
  const defaultTempWarn =
    THERMAL_CONFIG.bands.find((band) => band.id === 'warm')?.minTempC ?? 28.0;
  const defaultRateLimitReduction =
    INCIDENTS_BY_ID.inc_traffic_spike.resolution.slaPenaltyReductionRatio ?? 0;

  let maxPowerWatts = SIMULATION_CONFIG.initialMaxPowerWatts;
  let powerZoneUnlocked = false;
  let coldAisleContainmentUnlocked = false;
  let psuFailureMultiplier = 1.0;
  let serverCpuOverheadRatio = 0;
  let autoLogRotateThresholdRatio: number | null = null;
  let autoWatchdogDelayTicks: number | null = null;
  let oomProbMultiplier = 1.0;
  let oomRpsFloor: number | null = null;
  let watchdogPreDiagnoseOom = false;
  let virtualizationDensityMultiplier = 1.0;
  let incidentMitigationBonus = 0;
  let minRoomTier: RoomTier = 1;
  let coolingCapacityMultiplier = 1.0;
  let coolingPowerDrawMultiplier = 1.0;
  let networkCableProbMultiplier = 1.0;
  let networkCableBurnoutDelta = 0;
  let rateLimitSlaPenaltyReduction = defaultRateLimitReduction;
  let diskWarningThresholdRatio =
    COMPUTE_RESOURCE_CONFIG.diskWarningThresholdRatio;
  let ramWarningThresholdRatio = COMPUTE_RESOURCE_CONFIG.ramSwapThresholdRatio;
  let tempWarningThresholdC = defaultTempWarn;
  let trafficTrendForecastEnabled = false;
  let iacBlueprintUnlocked = false;

  for (const techId of completedTechIds) {
    const node = TECH_BY_ID[techId];
    if (!node) continue;

    for (const modifier of node.modifiers) {
      switch (modifier.target) {
        case 'room.maxPowerWatts':
          maxPowerWatts = applyModifierOp(maxPowerWatts, modifier);
          break;
        case 'room.powerZoneUnlocked':
          powerZoneUnlocked =
            applyModifierOp(powerZoneUnlocked ? 1 : 0, modifier) >= 1;
          break;
        case 'room.hasColdAisleContainment':
          coldAisleContainmentUnlocked =
            applyModifierOp(coldAisleContainmentUnlocked ? 1 : 0, modifier) >= 1;
          break;
        case 'room.minRoomTier': {
          const nextTier = Math.max(
            1,
            Math.min(4, Math.floor(applyModifierOp(minRoomTier, modifier))),
          ) as RoomTier;
          if (nextTier > minRoomTier) {
            minRoomTier = nextTier;
          }
          break;
        }
        case 'power.psuFailureMultiplier':
          psuFailureMultiplier = applyModifierOp(psuFailureMultiplier, modifier);
          break;
        case 'server.cpuOverheadRatio':
          serverCpuOverheadRatio = applyModifierOp(
            serverCpuOverheadRatio,
            modifier,
          );
          break;
        case 'automation.autoLogRotateThresholdRatio':
          autoLogRotateThresholdRatio = applyModifierOp(
            autoLogRotateThresholdRatio ?? 0,
            modifier,
          );
          break;
        case 'automation.autoWatchdogDelayTicks':
          autoWatchdogDelayTicks = applyModifierOp(
            autoWatchdogDelayTicks ?? 0,
            modifier,
          );
          break;
        case 'incident.inc_memory_leak_hang.probMultiplier':
          oomProbMultiplier = applyModifierOp(oomProbMultiplier, modifier);
          break;
        case 'incident.inc_memory_leak_hang.oomRpsFloor':
          oomRpsFloor = Math.max(
            oomRpsFloor ?? 0,
            Math.min(1, applyModifierOp(oomRpsFloor ?? 0, modifier)),
          );
          break;
        case 'automation.watchdogPreDiagnoseOom':
          watchdogPreDiagnoseOom =
            applyModifierOp(watchdogPreDiagnoseOom ? 1 : 0, modifier) >= 1;
          break;
        case 'compute.virtualizationDensityMultiplier':
          virtualizationDensityMultiplier = applyModifierOp(
            virtualizationDensityMultiplier,
            modifier,
          );
          break;
        case 'compute.incidentMitigationBonus':
          incidentMitigationBonus = Math.max(
            0,
            Math.min(0.6, applyModifierOp(incidentMitigationBonus, modifier)),
          );
          break;
        case 'cooling.capacityMultiplier':
          coolingCapacityMultiplier = applyModifierOp(
            coolingCapacityMultiplier,
            modifier,
          );
          break;
        case 'cooling.powerDrawMultiplier':
          coolingPowerDrawMultiplier = applyModifierOp(
            coolingPowerDrawMultiplier,
            modifier,
          );
          break;
        case 'incident.inc_network_cable_unplugged.probMultiplier':
          networkCableProbMultiplier = applyModifierOp(
            networkCableProbMultiplier,
            modifier,
          );
          break;
        case 'incident.inc_network_cable_unplugged.burnoutCost':
          networkCableBurnoutDelta = applyModifierOp(
            networkCableBurnoutDelta,
            modifier,
          );
          break;
        case 'incident.inc_traffic_spike.rateLimitSlaPenaltyReduction':
          rateLimitSlaPenaltyReduction = applyModifierOp(
            rateLimitSlaPenaltyReduction,
            modifier,
          );
          break;
        case 'alerts.diskWarningThresholdRatio':
          diskWarningThresholdRatio = applyModifierOp(
            diskWarningThresholdRatio,
            modifier,
          );
          break;
        case 'alerts.ramWarningThresholdRatio':
          ramWarningThresholdRatio = applyModifierOp(
            ramWarningThresholdRatio,
            modifier,
          );
          break;
        case 'alerts.tempWarningThresholdC':
          tempWarningThresholdC = applyModifierOp(
            tempWarningThresholdC,
            modifier,
          );
          break;
        case 'ui.trafficTrendForecastEnabled':
          trafficTrendForecastEnabled =
            applyModifierOp(trafficTrendForecastEnabled ? 1 : 0, modifier) >= 1;
          break;
        case 'automation.iacBlueprintUnlocked':
          iacBlueprintUnlocked =
            applyModifierOp(iacBlueprintUnlocked ? 1 : 0, modifier) >= 1;
          break;
        default:
          break;
      }
    }
  }

  return {
    maxPowerWatts,
    powerZoneUnlocked,
    coldAisleContainmentUnlocked,
    psuFailureMultiplier: Math.max(0.1, Math.min(1, psuFailureMultiplier)),
    serverCpuOverheadRatio: Math.max(0, Math.min(0.95, serverCpuOverheadRatio)),
    autoLogRotateThresholdRatio,
    autoWatchdogDelayTicks,
    oomProbMultiplier: Math.max(0.1, Math.min(1, oomProbMultiplier)),
    oomRpsFloor,
    watchdogPreDiagnoseOom,
    virtualizationDensityMultiplier: Math.max(1, virtualizationDensityMultiplier),
    incidentMitigationBonus,
    minRoomTier,
    coolingCapacityMultiplier,
    coolingPowerDrawMultiplier,
    networkCableProbMultiplier,
    networkCableBurnoutDelta,
    rateLimitSlaPenaltyReduction: Math.max(
      0,
      Math.min(1, rateLimitSlaPenaltyReduction),
    ),
    diskWarningThresholdRatio,
    ramWarningThresholdRatio,
    tempWarningThresholdC,
    trafficTrendForecastEnabled,
    iacBlueprintUnlocked,
  };
}

/**
 * Resolves the active thermal band for a room temperature, respecting thermal shutdown hysteresis.
 */
export function getThermalBand(
  temperatureC: number,
  thermalShutdownActive: boolean,
): ThermalBand {
  if (thermalShutdownActive) {
    const shutdownBand = THERMAL_CONFIG.bands.find(
      (band) => band.id === 'shutdown',
    );
    if (shutdownBand) return shutdownBand;
  }

  const matched = THERMAL_CONFIG.bands.find(
    (band) =>
      temperatureC >= band.minTempC &&
      (band.maxTempC === null || temperatureC < band.maxTempC),
  );
  return matched ?? THERMAL_CONFIG.bands[0];
}

/**
 * Resolves the active burnout band for the engineer.
 */
export function getBurnoutBand(
  burnout: number,
  lockoutRemainingTicks: number,
): BurnoutBand {
  if (lockoutRemainingTicks > 0) {
    const lockoutBand = BURNOUT_CONFIG.bands.find(
      (band) => band.id === 'lockout',
    );
    if (lockoutBand) return lockoutBand;
  }

  const clamped = Math.max(
    BURNOUT_CONFIG.minBurnout,
    Math.min(BURNOUT_CONFIG.maxBurnout, Math.floor(burnout)),
  );
  const matched = BURNOUT_CONFIG.bands.find(
    (band) => clamped >= band.minBurnout && clamped <= band.maxBurnout,
  );
  return matched ?? BURNOUT_CONFIG.bands[0];
}

/**
 * Resolves the SLA tier band for a rolling SLA value in [0, 1].
 */
export function getSlaBand(rollingSla: number): SlaBand {
  const clamped = Math.max(0, Math.min(1, rollingSla));
  const matched = SLA_CONFIG.bands.find((band) =>
    band.maxSla === 1
      ? clamped >= band.minSla && clamped <= band.maxSla
      : clamped >= band.minSla && clamped < band.maxSla,
  );
  return matched ?? SLA_CONFIG.bands[SLA_CONFIG.bands.length - 1];
}

/**
 * Advances the dynamic SLA traffic multiplier by 1 tick based on the active rolling SLA band.
 * Low SLA shrinks client demand toward minTrafficMultiplier; high SLA recovers it toward maxTrafficMultiplier.
 */
export function computeNextSlaTrafficMultiplier(
  currentMultiplier: number,
  rollingSla: number,
): number {
  const band = getSlaBand(rollingSla);
  const next = currentMultiplier + band.trafficMultiplierDeltaPerTick;
  return Math.max(
    SLA_CONFIG.minTrafficMultiplier,
    Math.min(SLA_CONFIG.maxTrafficMultiplier, next),
  );
}

/**
 * Returns whether a hardware unit is physically mounted and subject to maintenance costs.
 */
export function isHardwareInstalled(status: HardwareStatus): boolean {
  return status !== 'AWAITING_INSTALL' && status !== 'INSTALLING';
}

/**
 * Returns whether a hardware unit is operationally active (can serve/switch/cool/protect).
 */
export function isHardwareOperational(status: HardwareStatus): boolean {
  return (
    status === 'ONLINE' ||
    status === 'DEGRADED' ||
    status === 'THERMAL_THROTTLED'
  );
}

/**
 * Resolves the overclocking tier profile from src/data with safe fallback to Tier 0 (Stock).
 */
export function getOverclockProfile(tier: OverclockTier) {
  return OVERCLOCK_TIERS_BY_TIER[tier] ?? OVERCLOCK_TIERS_BY_TIER[0];
}

/**
 * Resolves the physically active overclocking tier for a compute server.
 * Overclocking is suspended (Tier 0) when powered off or when Eco Mode is active.
 */
export function getEffectiveOverclockTier(
  instance: Pick<HardwareInstance, 'category' | 'isPoweredOn' | 'status' | 'overclockTier'>,
  ecoModeActive: boolean,
): OverclockTier {
  if (
    instance.category !== 'compute' ||
    !instance.isPoweredOn ||
    instance.status === 'OFFLINE_MANUAL' ||
    ecoModeActive
  ) {
    return 0;
  }
  return instance.overclockTier;
}

/**
 * Calculates live electrical power draw (watts) for a hardware instance.
 * Compute servers consume 0W when powered off, and when ON scale linearly from
 * 25% of their effective max watts (idle) up to 100% at full load (assignedRps / effectiveMaxRps).
 */
export function getHardwarePowerWatts(
  instance: HardwareInstance,
  modifiers: DerivedModifiers,
  activeIncidents: readonly ActiveIncident[],
  ecoModeActive = false,
  roomTempC?: number,
): number {
  if (
    !instance.isPoweredOn ||
    instance.status === 'AWAITING_INSTALL' ||
    instance.status === 'INSTALLING' ||
    instance.status === 'OFFLINE_MANUAL' ||
    instance.status === 'OFFLINE_BROKEN' ||
    instance.status === 'OFFLINE_FAULT' ||
    instance.status === 'REBOOTING' ||
    instance.status === 'THERMAL_SHUTDOWN' ||
    instance.status === 'POWER_OUTAGE'
  ) {
    return 0;
  }

  const spec = HARDWARE_BY_ID[instance.hardwareId];
  let powerMultiplier =
    spec.category === 'cooling'
      ? modifiers.coolingPowerDrawMultiplier *
        (instance.turboMode ? THERMAL_CONFIG.acTurboPowerMultiplier : 1.0)
      : 1.0;

  for (const incident of activeIncidents) {
    if (incident.targetHardwareId === instance.id) {
      const def = INCIDENTS_BY_ID[incident.incidentId];
      powerMultiplier *= def.effects.powerDrawMultiplier;
    }
  }

  const ecoMultiplier =
    spec.category === 'compute' && ecoModeActive
      ? POWER_CONFIG.ecoModePowerMultiplier
      : 1.0;

  if (spec.category === 'compute') {
    const effectiveOcTier = getEffectiveOverclockTier(instance, ecoModeActive);
    const ocPowerMultiplier =
      getOverclockProfile(effectiveOcTier).powerMultiplier;
    const effectiveMaxWatts =
      spec.powerDrawWatts * ocPowerMultiplier * powerMultiplier * ecoMultiplier;
    const idleWatts = effectiveMaxWatts * POWER_CONFIG.serverIdlePowerRatio;
    const clampedLoad = Math.max(0, Math.min(1, instance.cpuLoadRatio));
    return idleWatts + (effectiveMaxWatts - idleWatts) * clampedLoad;
  }

  if (spec.category === 'cooling') {
    // Inverter cooling: scales smoothly from idlePowerDrawWatts at ambientTempC up to peak powerDrawWatts
    // as room temperature rises across coolingInverterTempSpanC (or 100% duty cycle while Turbo is ON).
    const idleWatts = spec.idlePowerDrawWatts * powerMultiplier;
    const maxWatts = spec.powerDrawWatts * powerMultiplier;
    if (instance.turboMode) {
      return maxWatts;
    }
    const effectiveTempC = roomTempC ?? THERMAL_CONFIG.ambientTempC;
    const span = Math.max(1, THERMAL_CONFIG.coolingInverterTempSpanC);
    const thermalDutyRatio = Math.max(
      0,
      Math.min(1, (effectiveTempC - THERMAL_CONFIG.ambientTempC) / span),
    );
    return idleWatts + (maxWatts - idleWatts) * thermalDutyRatio;
  }

  return spec.powerDrawWatts * powerMultiplier * ecoMultiplier;
}

/**
 * Creates a fresh JSON-serializable 5U RackCabinetInstance (1U reserved ToR + 4U lower payload).
 */
export function createRackCabinetInstance(
  cabinetId: RackCabinetId,
  seq: number,
  purchasedAtTick: number,
): RackCabinetInstance {
  const spec = RACK_CABINETS_BY_ID[cabinetId];
  const padded = String(seq).padStart(2, '0');
  return {
    id: `rack_${seq}`,
    cabinetId,
    name: `Rack-${padded} (${spec.capacityU}U)`,
    totalU: spec.capacityU,
    usedU: 0,
    freeU: spec.capacityU,
    torCapacityU: spec.torSlotU,
    torUsedU: 0,
    torFreeU: spec.torSlotU,
    torSwitchId: null,
    hasOperationalTor: false,
    payloadCapacityU: spec.payloadCapacityU,
    payloadUsedU: 0,
    payloadFreeU: spec.payloadCapacityU,
    installedHardwareIds: [],
    purchasedAtTick,
    ecoModeActive: false,
  };
}

/**
 * Recomputes each 5U rack cabinet's ToR slot (1U) and lower payload bays (4U),
 * total occupied/free U, ToR operational status, and installed hardware IDs.
 */
export function syncRacksUsage(
  racks: readonly RackCabinetInstance[],
  hardware: readonly HardwareInstance[],
  pendingDeliveries: readonly PendingDelivery[],
): readonly RackCabinetInstance[] {
  return racks.map((rack) => {
    const spec = RACK_CABINETS_BY_ID[rack.cabinetId];
    const torCapacityU = spec?.torSlotU ?? rack.torCapacityU ?? 1;
    const payloadCapacityU =
      spec?.payloadCapacityU ?? rack.payloadCapacityU ?? 4;
    const totalU = torCapacityU + payloadCapacityU;

    const installedIds: string[] = [];
    let torUsedU = 0;
    let payloadUsedU = 0;
    let torSwitchId: string | null = null;
    let hasOperationalTor = false;

    for (const unit of hardware) {
      if (unit.rackId !== rack.id) continue;
      const item = HARDWARE_BY_ID[unit.hardwareId];
      installedIds.push(unit.id);
      if (item.mountType === 'rack_tor') {
        torUsedU += item.rackUnits;
        if (torSwitchId === null) {
          torSwitchId = unit.id;
        }
        if (isHardwareOperational(unit.status)) {
          hasOperationalTor = true;
        }
      } else if (item.mountType === 'rack') {
        payloadUsedU += item.rackUnits;
      }
    }

    for (const delivery of pendingDeliveries) {
      if (delivery.targetRackId !== rack.id) continue;
      const item = HARDWARE_BY_ID[delivery.hardwareId];
      if (item.mountType === 'rack_tor') {
        torUsedU += item.rackUnits;
      } else if (item.mountType === 'rack') {
        payloadUsedU += item.rackUnits;
      }
    }

    const torFreeU = Math.max(0, torCapacityU - torUsedU);
    const payloadFreeU = Math.max(0, payloadCapacityU - payloadUsedU);
    const usedU = torUsedU + payloadUsedU;
    const freeU = torFreeU + payloadFreeU;

    return {
      ...rack,
      totalU,
      usedU,
      freeU,
      torCapacityU,
      torUsedU,
      torFreeU,
      torSwitchId,
      hasOperationalTor,
      payloadCapacityU,
      payloadUsedU,
      payloadFreeU,
      installedHardwareIds: installedIds,
    };
  });
}

/**
 * Finds a 5U rack cabinet with free capacity matching the hardware's exact mount slot:
 * - 'rack_tor' (1U Switch ToR) -> requires free space in top reserved 1U ToR slot
 * - 'rack' (1U/2U Servers or 2U Rack UPS) -> requires free space in lower 4U payload bays
 */
export function findRackForHardware(
  racks: readonly RackCabinetInstance[],
  hardwareId: HardwareId,
  preferredRackId?: string,
): RackCabinetInstance | null {
  const item = HARDWARE_BY_ID[hardwareId];
  const hasRoom = (rack: RackCabinetInstance): boolean => {
    if (item.mountType === 'rack_tor') {
      return rack.torFreeU >= item.rackUnits;
    }
    if (item.mountType === 'rack') {
      return rack.payloadFreeU >= item.rackUnits;
    }
    return false;
  };

  if (preferredRackId !== undefined) {
    const target = racks.find((rack) => rack.id === preferredRackId);
    if (!target || !hasRoom(target)) {
      return null;
    }
    return target;
  }

  // Prefer a rack that already has an operational ToR (highest bandwidth first) when auto-placing compute servers
  if (item.category === 'compute' && item.mountType === 'rack') {
    const withTor = racks.filter((rack) => rack.hasOperationalTor && hasRoom(rack));
    if (withTor.length > 0) {
      return withTor[withTor.length - 1];
    }
  }
  return racks.find((rack) => hasRoom(rack)) ?? null;
}

/**
 * Finds a rack cabinet with at least requiredU free in its lower 4U payload bays.
 */
export function findRackWithFreeSpace(
  racks: readonly RackCabinetInstance[],
  requiredU: number,
  preferredRackId?: string,
): RackCabinetInstance | null {
  if (preferredRackId !== undefined) {
    const target = racks.find((rack) => rack.id === preferredRackId);
    if (!target || target.payloadFreeU < requiredU) {
      return null;
    }
    return target;
  }
  return racks.find((rack) => rack.payloadFreeU >= requiredU) ?? null;
}

export interface RoomResourceUsageOptions {
  readonly temperatureC?: number;
  readonly roomEcoModeActive?: boolean;
  readonly gridTierId?: GridTierId;
  readonly tariffMultiplier?: number;
  readonly electricityCostMultiplier?: number;
  readonly isBreakerTripped?: boolean;
}

function computePueFactor(temperatureC: number): number {
  if (temperatureC <= POWER_CONFIG.pueOptimalTempC) {
    return POWER_CONFIG.pueMin;
  }
  if (temperatureC >= POWER_CONFIG.pueMaxTempC) {
    return POWER_CONFIG.pueMax;
  }
  const span = POWER_CONFIG.pueMaxTempC - POWER_CONFIG.pueOptimalTempC;
  if (span <= 0) {
    return POWER_CONFIG.pueMin;
  }
  const ratio = (temperatureC - POWER_CONFIG.pueOptimalTempC) / span;
  return (
    POWER_CONFIG.pueMin + (POWER_CONFIG.pueMax - POWER_CONFIG.pueMin) * ratio
  );
}

/**
 * Computes total installed maximum facility Watts (including thermal PUE, active OC tiers,
 * Eco Mode caps, A/C Turbo/tech modifiers, and rack cabinets) and overprovisionRatio vs contractedGridWatts.
 */
export function computeInstalledMaxWatts(params: {
  readonly hardware: readonly HardwareInstance[];
  readonly racks: readonly RackCabinetInstance[];
  readonly modifiers: DerivedModifiers;
  readonly roomEcoModeActive: boolean;
  readonly pue: number;
  readonly contractedGridWatts: number;
}): {
  readonly installedMaxWatts: number;
  readonly overprovisionRatio: number;
} {
  const {
    hardware,
    racks,
    modifiers,
    roomEcoModeActive,
    pue,
    contractedGridWatts,
  } = params;

  let installedItAndCoolingMaxWatts = 0;
  for (const rack of racks) {
    installedItAndCoolingMaxWatts +=
      RACK_CABINETS_BY_ID[rack.cabinetId].powerDrawWatts;
  }

  for (const unit of hardware) {
    if (!isHardwareInstalled(unit.status)) {
      continue;
    }
    const item = HARDWARE_BY_ID[unit.hardwareId];
    if (item.category === 'compute') {
      const hostRack =
        unit.rackId !== null ? racks.find((r) => r.id === unit.rackId) : undefined;
      const ecoActive = roomEcoModeActive || (hostRack?.ecoModeActive ?? false);
      const ecoMult = ecoActive ? POWER_CONFIG.ecoModePowerMultiplier : 1.0;
      const effectiveOcTier: OverclockTier = ecoActive ? 0 : unit.overclockTier;
      const ocMult = getOverclockProfile(effectiveOcTier).powerMultiplier;
      installedItAndCoolingMaxWatts += item.powerDrawWatts * ocMult * ecoMult;
    } else if (item.category === 'cooling') {
      const coolingMult =
        modifiers.coolingPowerDrawMultiplier *
        (unit.turboMode ? THERMAL_CONFIG.acTurboPowerMultiplier : 1.0);
      installedItAndCoolingMaxWatts += item.powerDrawWatts * coolingMult;
    } else {
      installedItAndCoolingMaxWatts += item.powerDrawWatts;
    }
  }

  const installedMaxWatts = installedItAndCoolingMaxWatts * pue;
  const overprovisionRatio =
    contractedGridWatts > 0 ? installedMaxWatts / contractedGridWatts : 0;

  return {
    installedMaxWatts,
    overprovisionRatio,
  };
}

/**
 * Computes room rack unit usage, active/pending electrical load (with thermal PUE & Eco Mode),
 * installedMaxWatts/overprovisionRatio, UPS battery totals, contracted grid limit, and live energy cost per tick.
 * Floor/wall/power_zone hardware (Perimeter Firewall, Wall A/C, Floor UPS) consumes 0U.
 */
export function computeRoomResourceUsage(
  hardware: readonly HardwareInstance[],
  pendingDeliveries: readonly PendingDelivery[],
  modifiers: DerivedModifiers,
  activeIncidents: readonly ActiveIncident[],
  racks: readonly RackCabinetInstance[] = [],
  options?: RoomResourceUsageOptions,
): {
  readonly maxRackUnits: number;
  readonly usedRackUnits: number;
  readonly pendingRackUnits: number;
  readonly pue: number;
  readonly itAndCoolingWatts: number;
  readonly currentPowerWatts: number;
  readonly ratedPowerWatts: number;
  readonly installedMaxWatts: number;
  readonly overprovisionRatio: number;
  readonly pendingPowerWatts: number;
  readonly contractedGridWatts: number;
  readonly gridFixedCostPerTick: number;
  readonly powerLoadRatio: number;
  readonly powerOverloadActive: boolean;
  readonly variableElectricityCost: number;
  readonly energyCostPerTick: number;
  readonly upsBatteryWh: number;
  readonly upsBatteryCapacityWh: number;
  readonly upsBatteryPercent: number;
} {
  const temperatureC = options?.temperatureC ?? THERMAL_CONFIG.ambientTempC;
  const roomEcoModeActive = options?.roomEcoModeActive ?? false;
  const gridTier =
    (options?.gridTierId !== undefined
      ? GRID_TIERS_BY_ID[options.gridTierId]
      : undefined) ??
    GRID_TIERS_BY_ID[POWER_CONFIG.initialGridTierId] ??
    GRID_TIERS[0];
  const tariffMultiplier = options?.tariffMultiplier ?? 1.0;
  const isBreakerTripped = options?.isBreakerTripped ?? false;
  const pue = computePueFactor(temperatureC);
  const contractedGridWatts = Math.max(
    gridTier.contractedGridWatts,
    modifiers.maxPowerWatts,
  );
  const gridFixedCostPerTick = gridTier.gridFixedCostPerTick;

  let usedRackUnits = 0;
  let itAndCoolingWatts = 0;
  let ratedPowerWatts = 0;
  let upsPowerBoostActive = false;
  let upsBatteryWh = 0;
  let upsBatteryCapacityWh = 0;

  if (!isBreakerTripped) {
    for (const rack of racks) {
      const rackWatts = RACK_CABINETS_BY_ID[rack.cabinetId].powerDrawWatts;
      itAndCoolingWatts += rackWatts;
      ratedPowerWatts += rackWatts;
    }
  }

  for (const unit of hardware) {
    const item = HARDWARE_BY_ID[unit.hardwareId];
    if (item.mountType === 'rack' || item.mountType === 'rack_tor') {
      usedRackUnits += item.rackUnits;
    }
    const hostRack =
      unit.rackId !== null ? racks.find((r) => r.id === unit.rackId) : undefined;
    const ecoActive =
      item.category === 'compute' &&
      (roomEcoModeActive || (hostRack?.ecoModeActive ?? false));

    if (!isBreakerTripped) {
      const liveWatts = getHardwarePowerWatts(
        unit,
        modifiers,
        activeIncidents,
        ecoActive,
        temperatureC,
      );
      itAndCoolingWatts += liveWatts;
      const ratedMult =
        item.category === 'cooling'
          ? modifiers.coolingPowerDrawMultiplier *
            (unit.turboMode ? THERMAL_CONFIG.acTurboPowerMultiplier : 1.0)
          : item.category === 'compute'
            ? getOverclockProfile(getEffectiveOverclockTier(unit, ecoActive))
                .powerMultiplier
            : 1.0;
      const ratedEcoMult = ecoActive ? POWER_CONFIG.ecoModePowerMultiplier : 1.0;
      if (
        unit.isPoweredOn &&
        unit.status !== 'AWAITING_INSTALL' &&
        unit.status !== 'OFFLINE_MANUAL' &&
        unit.status !== 'POWER_OUTAGE'
      ) {
        ratedPowerWatts += item.powerDrawWatts * ratedMult * ratedEcoMult;
      }
    }

    if (
      unit.category === 'power' &&
      isHardwareOperational(unit.status)
    ) {
      if (unit.maintenanceBoostRemainingTicks > 0) {
        upsPowerBoostActive = true;
      }
      if (item.specs.kind === 'power') {
        const cap = item.specs.batteryCapacityWh;
        upsBatteryCapacityWh += cap;
        upsBatteryWh += Math.max(0, Math.min(cap, unit.batteryWh));
      }
    }
  }

  if (upsPowerBoostActive && !isBreakerTripped) {
    itAndCoolingWatts *= 1 - MAINTENANCE_CONFIG.powerDrawReductionRatio;
  }

  const currentPowerWatts = isBreakerTripped ? 0 : itAndCoolingWatts * pue;
  const { installedMaxWatts, overprovisionRatio } = computeInstalledMaxWatts({
    hardware,
    racks,
    modifiers,
    roomEcoModeActive,
    pue,
    contractedGridWatts,
  });

  let pendingRackUnits = 0;
  let pendingPowerWatts = 0;

  for (const unit of hardware) {
    if (unit.status === 'AWAITING_INSTALL') {
      const item = HARDWARE_BY_ID[unit.hardwareId];
      const mult =
        item.category === 'cooling' ? modifiers.coolingPowerDrawMultiplier : 1.0;
      pendingPowerWatts += item.powerDrawWatts * mult;
    }
  }

  for (const delivery of pendingDeliveries) {
    const item = HARDWARE_BY_ID[delivery.hardwareId];
    if (item.mountType === 'rack' || item.mountType === 'rack_tor') {
      pendingRackUnits += item.rackUnits;
    }
    const mult =
      item.category === 'cooling' ? modifiers.coolingPowerDrawMultiplier : 1.0;
    pendingPowerWatts += item.powerDrawWatts * mult;
  }

  const maxRackUnits =
    racks.length > 0
      ? racks.reduce((sum, rack) => sum + rack.totalU, 0)
      : SIMULATION_CONFIG.initialRackUnits;
  const powerLoadRatio =
    contractedGridWatts > 0 ? currentPowerWatts / contractedGridWatts : 0;
  const powerOverloadActive =
    !isBreakerTripped && powerLoadRatio > POWER_CONFIG.overloadThresholdRatio;
  const overloadMultiplier = powerOverloadActive
    ? POWER_CONFIG.overloadTariffMultiplier
    : 1.0;
  const effectiveElectricityMult = Math.min(
    POWER_CONFIG.maxCombinedElectricityMultiplier,
    tariffMultiplier * overloadMultiplier,
  );
  const difficultyElecMult = options?.electricityCostMultiplier ?? 1.0;
  const variableElectricityCost = isBreakerTripped
    ? 0
    : (currentPowerWatts / 1000) *
      POWER_CONFIG.electricityCostPerKwTick *
      effectiveElectricityMult *
      difficultyElecMult;
  const energyCostPerTick = variableElectricityCost + gridFixedCostPerTick;
  const upsBatteryPercent =
    upsBatteryCapacityWh > 0
      ? Math.max(0, Math.min(100, (upsBatteryWh / upsBatteryCapacityWh) * 100))
      : 0;

  return {
    maxRackUnits,
    usedRackUnits,
    pendingRackUnits,
    pue,
    itAndCoolingWatts: isBreakerTripped ? 0 : itAndCoolingWatts,
    currentPowerWatts,
    ratedPowerWatts,
    installedMaxWatts,
    overprovisionRatio,
    pendingPowerWatts,
    contractedGridWatts,
    gridFixedCostPerTick,
    powerLoadRatio,
    powerOverloadActive,
    variableElectricityCost,
    energyCostPerTick,
    upsBatteryWh,
    upsBatteryCapacityWh,
    upsBatteryPercent,
  };
}

/**
 * Generates a deterministic human-readable hostname for a hardware unit.
 */
export function formatHostname(hardwareId: HardwareId, seq: number): string {
  const padded = String(seq).padStart(2, '0');
  switch (hardwareId) {
    case 'hw_tower_recycled':
      return `srv-tower-${padded}`;
    case 'hw_rack_1u':
      return `srv-rack1u-${padded}`;
    case 'hw_rack_2u_ent':
      return `srv-ent2u-${padded}`;
    case 'hw_blade_hypervisor':
      return `hv-blade-${padded}`;
    case 'hw_k8s_worker_node':
      return `k8s-node-${padded}`;
    case 'hw_gpu_ai_cluster':
      return `ai-gpu-${padded}`;
    case 'hw_firewall_edge':
      return `fw-edge-${padded}`;
    case 'hw_switch_basic':
      return `tor-fe-${padded}`;
    case 'hw_switch_gigabit':
      return `tor-gbe-${padded}`;
    case 'hw_cooling_ac_basic':
      return `ac-split-${padded}`;
    case 'hw_cooling_crac':
      return `crac-${padded}`;
    case 'hw_cooling_chiller':
      return `chiller-${padded}`;
    case 'hw_cooling_liquid_loop':
      return `liq-loop-${padded}`;
    case 'hw_ups_basic':
      return `ups-rack-${padded}`;
    case 'hw_ups_floor':
      return `ups-floor-${padded}`;
  }
}

/**
 * Creates a fresh JSON-serializable HardwareInstance from the src/data hardware catalog.
 */
export function createHardwareInstance(
  hardwareId: HardwareId,
  seq: number,
  purchasedAtTick: number,
  installedAtTick: number | null,
  status: HardwareStatus,
  rackId: string | null = null,
): HardwareInstance {
  const item = HARDWARE_BY_ID[hardwareId];
  const isCompute = item.specs.kind === 'compute';
  const isPower = item.specs.kind === 'power';
  const isCooling = item.specs.kind === 'cooling';
  const baseDiskRatio = isCompute ? item.specs.baseDiskUsedRatio : 0;
  const diskUsedGb = isCompute ? item.specs.diskGb * baseDiskRatio : 0;
  const baseRamRatio = isCompute ? COMPUTE_RESOURCE_CONFIG.baseRamRatio : 0;
  const batteryWh = isPower ? item.specs.batteryCapacityWh : 0;
  const batteryChargeRatio = isPower ? 1.0 : 0;
  const filterHealth = isCooling ? 100 : 0;

  return {
    id: `hw_${seq}`,
    hardwareId,
    category: item.category,
    rackId,
    hostname: formatHostname(hardwareId, seq),
    status,
    purchasedAtTick,
    installedAtTick,
    uptimeTicks: 0,
    diskUsedGb,
    diskUsedRatio: baseDiskRatio,
    ramUsedRatio: baseRamRatio,
    memoryLeakRatio: 0,
    cpuLoadRatio: 0,
    effectiveRps: 0,
    servedRps: 0,
    dropped503Rps: 0,
    rebootRemainingTicks: 0,
    diskWarningLogged: false,
    ramWarningLogged: false,
    maintenanceCooldownRemaining: 0,
    maintenanceBoostRemainingTicks: 0,
    batteryWh,
    batteryChargeRatio,
    filterHealth,
    turboMode: false,
    isPoweredOn: status !== 'OFFLINE_MANUAL',
    overclockTier: 0,
    powerToggleCooldownRemaining: 0,
  };
}

/**
 * Appends a log entry while bounding total log history size.
 */
export function appendLog(
  logs: readonly LogEntry[],
  nextLogId: number,
  maxLogEntries: number,
  tick: number,
  level: LogLevel,
  source: string,
  message: string,
): { readonly logs: readonly LogEntry[]; readonly nextLogId: number } {
  const entry: LogEntry = {
    id: nextLogId,
    tick,
    level,
    source,
    message,
  };
  const updated = [...logs, entry];
  const bounded =
    updated.length > maxLogEntries
      ? updated.slice(updated.length - maxLogEntries)
      : updated;

  return {
    logs: bounded,
    nextLogId: nextLogId + 1,
  };
}

const MAX_FEEDBACK_ENTRIES = 8;

/**
 * Appends a structured floating-text feedback event while keeping the ring buffer bounded.
 */
export function appendFeedback(
  recentFeedback: readonly MaintenanceFeedback[],
  nextFeedbackId: number,
  tick: number,
  targetKind: 'hardware' | 'desk' | 'room',
  targetHardwareId: string | null,
  text: string,
  tone: FeedbackTone,
): {
  readonly recentFeedback: readonly MaintenanceFeedback[];
  readonly nextFeedbackId: number;
} {
  const entry: MaintenanceFeedback = {
    id: nextFeedbackId,
    tick,
    targetKind,
    targetHardwareId,
    text,
    tone,
  };
  const updated = [...recentFeedback, entry];
  const bounded =
    updated.length > MAX_FEEDBACK_ENTRIES
      ? updated.slice(updated.length - MAX_FEEDBACK_ENTRIES)
      : updated;

  return {
    recentFeedback: bounded,
    nextFeedbackId: nextFeedbackId + 1,
  };
}

/**
 * Computes the effective status of a hardware instance based on its active incidents,
 * thermal state, and main electrical breaker state.
 */
export function deriveHardwareStatus(
  instance: HardwareInstance,
  activeIncidents: readonly ActiveIncident[],
  thermalShutdownActive: boolean,
  isThermalThrottling: boolean,
  isBreakerTripped = false,
): HardwareStatus {
  if (
    instance.status === 'AWAITING_INSTALL' ||
    instance.status === 'INSTALLING' ||
    instance.status === 'OFFLINE_MANUAL' ||
    instance.status === 'REBOOTING'
  ) {
    return instance.status;
  }

  if (!instance.isPoweredOn) {
    return 'OFFLINE_MANUAL';
  }

  const unitIncidents = activeIncidents.filter(
    (inc) => inc.targetHardwareId === instance.id,
  );
  // Highest-priority critical hardware outages first (powered-off faults)
  for (const inc of unitIncidents) {
    if (inc.isPowerOff) return 'OFFLINE_FAULT';
    const def = INCIDENTS_BY_ID[inc.incidentId];
    if (def.effects.serverStatus === 'OFFLINE_FAULT') return 'OFFLINE_FAULT';
    if (def.effects.serverStatus === 'OFFLINE_BROKEN') return 'OFFLINE_BROKEN';
  }

  if (instance.category === 'compute' && isBreakerTripped) {
    return 'POWER_OUTAGE';
  }

  for (const inc of unitIncidents) {
    const def = INCIDENTS_BY_ID[inc.incidentId];
    if (def.effects.serverStatus === 'NETWORK_ISOLATED')
      return 'NETWORK_ISOLATED';
  }
  for (const inc of unitIncidents) {
    if (inc.rootCause === 'OVERHEAT' && !inc.isPowerOff) {
      return 'THERMAL_THROTTLED';
    }
    const def = INCIDENTS_BY_ID[inc.incidentId];
    if (def.effects.serverStatus === 'THERMAL_THROTTLED') {
      return 'THERMAL_THROTTLED';
    }
  }
  for (const inc of unitIncidents) {
    if (inc.rootCause === 'DISK_FULL' || inc.rootCause === 'OOM') {
      return 'DEGRADED';
    }
    const def = INCIDENTS_BY_ID[inc.incidentId];
    if (def.effects.serverStatus === 'DISK_FULL') return 'DISK_FULL';
    if (def.effects.serverStatus === 'HUNG') return 'HUNG';
    if (def.effects.serverStatus === 'DEGRADED') return 'DEGRADED';
  }

  if (instance.category === 'compute') {
    if (thermalShutdownActive) return 'THERMAL_SHUTDOWN';
    if (isThermalThrottling) return 'THERMAL_THROTTLED';
    if (instance.ramUsedRatio >= COMPUTE_RESOURCE_CONFIG.ramSwapThresholdRatio) {
      return 'DEGRADED';
    }
  }

  return 'ONLINE';
}

/**
 * Returns the unlock requirement for advancing beyond currentEra, or null if no further automated gate exists.
 */
export function getNextEraRequirement(
  currentEra: EraId,
): EraUnlockRequirement | null {
  if (currentEra === 1) return ERA2_UNLOCK_REQUIREMENT;
  if (currentEra === 2) return ERA3_UNLOCK_REQUIREMENT;
  if (currentEra === 3) return ERA4_UNLOCK_REQUIREMENT;
  return null;
}

/**
 * Computes permanent compounding Prestige ("Nuevo Campus") bonuses across runs.
 */
export function getPrestigeBonuses(prestige: PrestigeState): {
  readonly revenueMultiplier: number;
  readonly researchSpeedMultiplier: number;
  readonly startingBudgetBonus: number;
} {
  const campuses = Math.max(0, Math.floor(prestige.campusCount));
  const revBonus = Math.min(
    PRESTIGE_CONFIG.maxCampusBonus,
    campuses * PRESTIGE_CONFIG.revenueBonusPerCampus,
  );
  const researchBonus = Math.min(
    PRESTIGE_CONFIG.maxCampusBonus,
    campuses * PRESTIGE_CONFIG.researchSpeedBonusPerCampus,
  );
  const startingBudgetBonus = Math.min(
    PRESTIGE_CONFIG.maxStartingBudgetBonus,
    Math.round(campuses * 1000 * PRESTIGE_CONFIG.startingBudgetBonusPerCampus),
  );
  return {
    revenueMultiplier: Math.round((1 + revBonus) * 1000) / 1000,
    researchSpeedMultiplier: Math.round((1 + researchBonus) * 1000) / 1000,
    startingBudgetBonus,
  };
}

/**
 * Computes detailed Era 2 unlock progress (kept alongside generalized eraProgress for UI/test compatibility).
 */
export function computeEra2Progress(params: {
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
 * Computes generalized Era progression status for Eras 1-4.
 */
export function computeEraProgress(params: {
  readonly currentEra: EraId;
  readonly rollingServedRps: number;
  readonly sustainedRpsTicks: number;
  readonly rollingSla: number;
  readonly reputation: number;
  readonly money: number;
  readonly completedTechIds: readonly TechId[];
}): EraProgressState {
  const {
    currentEra,
    rollingServedRps,
    sustainedRpsTicks,
    rollingSla,
    reputation,
    money,
    completedTechIds,
  } = params;
  const req = getNextEraRequirement(currentEra);
  if (!req) {
    return {
      currentEra,
      targetEra: null,
      rollingServedRps,
      sustainedRpsTicks,
      sustainedRpsThreshold: 0,
      sustainedTicksRequired: 0,
      sustainedRpsMet: true,
      slaMet: true,
      reputationMet: true,
      budgetMet: true,
      capstoneCompleted: true,
      canAdvance: false,
    };
  }

  const sustainedRpsMet = sustainedRpsTicks >= req.sustainedTicks;
  const slaMet = rollingSla >= req.minRollingSla;
  const reputationMet = reputation >= req.minReputation;
  const budgetMet = money >= req.minBudget;
  const capstoneCompleted = completedTechIds.includes(req.requiredTechId);

  return {
    currentEra,
    targetEra: req.targetEra,
    rollingServedRps,
    sustainedRpsTicks,
    sustainedRpsThreshold: req.sustainedRpsThreshold,
    sustainedTicksRequired: req.sustainedTicks,
    sustainedRpsMet,
    slaMet,
    reputationMet,
    budgetMet,
    capstoneCompleted,
    canAdvance: capstoneCompleted,
  };
}

