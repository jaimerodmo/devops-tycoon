import {
  BURNOUT_CONFIG,
  COMPUTE_RESOURCE_CONFIG,
  HARDWARE_BY_ID,
  INCIDENTS_BY_ID,
  MAINTENANCE_CONFIG,
  POWER_CONFIG,
  RACK_CABINETS_BY_ID,
  SIMULATION_CONFIG,
  SLA_CONFIG,
  TECH_BY_ID,
  THERMAL_CONFIG,
} from '../data/index.ts';
import type {
  BurnoutBand,
  HardwareId,
  RackCabinetId,
  SlaBand,
  TechId,
  TechModifier,
  ThermalBand,
} from '../data/index.ts';
import type {
  ActiveIncident,
  DerivedModifiers,
  FeedbackTone,
  HardwareInstance,
  HardwareStatus,
  LogEntry,
  LogLevel,
  MaintenanceFeedback,
  PendingDelivery,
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
  let psuFailureMultiplier = 1.0;
  let serverCpuOverheadRatio = 0;
  let autoLogRotateThresholdRatio: number | null = null;
  let autoWatchdogDelayTicks: number | null = null;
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
        default:
          break;
      }
    }
  }

  return {
    maxPowerWatts,
    powerZoneUnlocked,
    psuFailureMultiplier: Math.max(0.1, Math.min(1, psuFailureMultiplier)),
    serverCpuOverheadRatio: Math.max(0, Math.min(0.95, serverCpuOverheadRatio)),
    autoLogRotateThresholdRatio,
    autoWatchdogDelayTicks,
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
 * Calculates live electrical power draw (watts) for a hardware instance.
 * Compute servers scale dynamically between idlePowerDrawWatts (0% CPU) and powerDrawWatts (100% CPU).
 */
export function getHardwarePowerWatts(
  instance: HardwareInstance,
  modifiers: DerivedModifiers,
  activeIncidents: readonly ActiveIncident[],
): number {
  if (
    instance.status === 'AWAITING_INSTALL' ||
    instance.status === 'INSTALLING' ||
    instance.status === 'OFFLINE_MANUAL' ||
    instance.status === 'OFFLINE_BROKEN' ||
    instance.status === 'REBOOTING' ||
    instance.status === 'THERMAL_SHUTDOWN'
  ) {
    return 0;
  }

  const spec = HARDWARE_BY_ID[instance.hardwareId];
  let powerMultiplier =
    spec.category === 'cooling' ? modifiers.coolingPowerDrawMultiplier : 1.0;

  let hasUnitIncident = false;
  for (const incident of activeIncidents) {
    if (incident.targetHardwareId === instance.id) {
      hasUnitIncident = true;
      const def = INCIDENTS_BY_ID[incident.incidentId];
      powerMultiplier *= def.effects.powerDrawMultiplier;
    }
  }

  if (spec.category === 'compute' && !hasUnitIncident) {
    const clampedLoad = Math.max(0, Math.min(1, instance.cpuLoadRatio));
    const dynamicWatts =
      spec.idlePowerDrawWatts +
      (spec.powerDrawWatts - spec.idlePowerDrawWatts) * clampedLoad;
    return dynamicWatts * powerMultiplier;
  }

  return spec.powerDrawWatts * powerMultiplier;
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

/**
 * Computes room rack unit usage, active/pending electrical load, and live energy cost per tick.
 * Floor/wall/power_zone hardware (Perimeter Firewall, Wall A/C, Floor UPS) consumes 0U.
 */
export function computeRoomResourceUsage(
  hardware: readonly HardwareInstance[],
  pendingDeliveries: readonly PendingDelivery[],
  modifiers: DerivedModifiers,
  activeIncidents: readonly ActiveIncident[],
  racks: readonly RackCabinetInstance[] = [],
): {
  readonly maxRackUnits: number;
  readonly usedRackUnits: number;
  readonly pendingRackUnits: number;
  readonly currentPowerWatts: number;
  readonly ratedPowerWatts: number;
  readonly pendingPowerWatts: number;
  readonly powerLoadRatio: number;
  readonly powerOverloadActive: boolean;
  readonly energyCostPerTick: number;
} {
  let usedRackUnits = 0;
  let currentPowerWatts = 0;
  let ratedPowerWatts = 0;
  let upsPowerBoostActive = false;

  for (const rack of racks) {
    const rackWatts = RACK_CABINETS_BY_ID[rack.cabinetId].powerDrawWatts;
    currentPowerWatts += rackWatts;
    ratedPowerWatts += rackWatts;
  }

  for (const unit of hardware) {
    const item = HARDWARE_BY_ID[unit.hardwareId];
    if (item.mountType === 'rack' || item.mountType === 'rack_tor') {
      usedRackUnits += item.rackUnits;
    }
    const liveWatts = getHardwarePowerWatts(unit, modifiers, activeIncidents);
    currentPowerWatts += liveWatts;
    const ratedMult =
      item.category === 'cooling' ? modifiers.coolingPowerDrawMultiplier : 1.0;
    if (
      unit.status !== 'AWAITING_INSTALL' &&
      unit.status !== 'OFFLINE_MANUAL'
    ) {
      ratedPowerWatts += item.powerDrawWatts * ratedMult;
    }
    if (
      unit.category === 'power' &&
      isHardwareOperational(unit.status) &&
      unit.maintenanceBoostRemainingTicks > 0
    ) {
      upsPowerBoostActive = true;
    }
  }

  if (upsPowerBoostActive) {
    currentPowerWatts *= 1 - MAINTENANCE_CONFIG.powerDrawReductionRatio;
  }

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
    modifiers.maxPowerWatts > 0
      ? currentPowerWatts / modifiers.maxPowerWatts
      : 0;
  const powerOverloadActive =
    powerLoadRatio > POWER_CONFIG.overloadThresholdRatio;
  const overloadMultiplier = powerOverloadActive
    ? POWER_CONFIG.overloadTariffMultiplier
    : 1.0;
  const energyCostPerTick =
    (currentPowerWatts / 1000) *
    POWER_CONFIG.electricityCostPerKwTick *
    overloadMultiplier;

  return {
    maxRackUnits,
    usedRackUnits,
    pendingRackUnits,
    currentPowerWatts,
    ratedPowerWatts,
    pendingPowerWatts,
    powerLoadRatio,
    powerOverloadActive,
    energyCostPerTick,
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
    case 'hw_firewall_edge':
      return `fw-edge-${padded}`;
    case 'hw_switch_basic':
      return `tor-fe-${padded}`;
    case 'hw_switch_gigabit':
      return `tor-gbe-${padded}`;
    case 'hw_cooling_ac_basic':
      return `ac-split-${padded}`;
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
  const baseDiskRatio = isCompute ? item.specs.baseDiskUsedRatio : 0;
  const diskUsedGb = isCompute ? item.specs.diskGb * baseDiskRatio : 0;
  const baseRamRatio = isCompute ? COMPUTE_RESOURCE_CONFIG.baseRamRatio : 0;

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
 * Computes the effective status of a hardware instance based on its active incidents and thermal state.
 */
export function deriveHardwareStatus(
  instance: HardwareInstance,
  activeIncidents: readonly ActiveIncident[],
  thermalShutdownActive: boolean,
  isThermalThrottling: boolean,
): HardwareStatus {
  if (
    instance.status === 'AWAITING_INSTALL' ||
    instance.status === 'INSTALLING' ||
    instance.status === 'OFFLINE_MANUAL' ||
    instance.status === 'REBOOTING'
  ) {
    return instance.status;
  }

  const unitIncidents = activeIncidents.filter(
    (inc) => inc.targetHardwareId === instance.id,
  );
  // Highest-priority critical hardware outages first
  for (const inc of unitIncidents) {
    const def = INCIDENTS_BY_ID[inc.incidentId];
    if (def.effects.serverStatus === 'OFFLINE_BROKEN') return 'OFFLINE_BROKEN';
  }
  for (const inc of unitIncidents) {
    const def = INCIDENTS_BY_ID[inc.incidentId];
    if (def.effects.serverStatus === 'NETWORK_ISOLATED')
      return 'NETWORK_ISOLATED';
  }
  for (const inc of unitIncidents) {
    const def = INCIDENTS_BY_ID[inc.incidentId];
    if (def.effects.serverStatus === 'DISK_FULL') return 'DISK_FULL';
  }
  for (const inc of unitIncidents) {
    const def = INCIDENTS_BY_ID[inc.incidentId];
    if (def.effects.serverStatus === 'HUNG') return 'HUNG';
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
