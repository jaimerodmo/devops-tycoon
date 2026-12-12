import {
  BURNOUT_CONFIG,
  COMPUTE_RESOURCE_CONFIG,
  HARDWARE_BY_ID,
  INCIDENTS_BY_ID,
  MAINTENANCE_CONFIG,
  SIMULATION_CONFIG,
  SLA_CONFIG,
  TECH_BY_ID,
  THERMAL_CONFIG,
} from '../data/index.ts';
import type {
  BurnoutBand,
  HardwareId,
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

  for (const incident of activeIncidents) {
    if (incident.targetHardwareId === instance.id) {
      const def = INCIDENTS_BY_ID[incident.incidentId];
      powerMultiplier *= def.effects.powerDrawMultiplier;
    }
  }

  return spec.powerDrawWatts * powerMultiplier;
}

/**
 * Computes room rack unit usage and active/pending electrical load.
 */
export function computeRoomResourceUsage(
  hardware: readonly HardwareInstance[],
  pendingDeliveries: readonly PendingDelivery[],
  modifiers: DerivedModifiers,
  activeIncidents: readonly ActiveIncident[],
): {
  readonly usedRackUnits: number;
  readonly pendingRackUnits: number;
  readonly currentPowerWatts: number;
  readonly pendingPowerWatts: number;
} {
  let usedRackUnits = 0;
  let currentPowerWatts = 0;
  let upsPowerBoostActive = false;

  for (const unit of hardware) {
    const item = HARDWARE_BY_ID[unit.hardwareId];
    usedRackUnits += item.rackUnits;
    currentPowerWatts += getHardwarePowerWatts(unit, modifiers, activeIncidents);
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

  for (const delivery of pendingDeliveries) {
    const item = HARDWARE_BY_ID[delivery.hardwareId];
    pendingRackUnits += item.rackUnits;
    const mult =
      item.category === 'cooling' ? modifiers.coolingPowerDrawMultiplier : 1.0;
    pendingPowerWatts += item.powerDrawWatts * mult;
  }

  return {
    usedRackUnits,
    pendingRackUnits,
    currentPowerWatts,
    pendingPowerWatts,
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
    case 'hw_switch_basic':
      return `sw-fe-${padded}`;
    case 'hw_switch_gigabit':
      return `sw-gbe-${padded}`;
    case 'hw_cooling_ac_basic':
      return `ac-split-${padded}`;
    case 'hw_ups_basic':
      return `ups-rack-${padded}`;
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
