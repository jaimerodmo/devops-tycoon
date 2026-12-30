import {
  ACHIEVEMENTS_BY_ID,
  ALL_ACHIEVEMENTS,
  ALL_CREW_ROLE_IDS,
  ALL_RUNBOOK_IDS,
  ALL_SPRINT_OKR_IDS,
  BURNOUT_CONFIG,
  CANONICAL_WING_UNLOCK_ORDER,
  CLIENT_TRUST_CONFIG,
  CONTRACTS_BY_ID,
  CONTRACTS_CONFIG,
  CREW_ROLES_BY_ID,
  DEFAULT_DIFFICULTY_ID,
  GRID_TIERS_BY_ID,
  HARDWARE_BY_ID,
  INCIDENT_CONFIG,
  INCIDENTS_BY_ID,
  ONBOARDING_STEP_ORDER,
  ONBOARDING_VETERAN_MIGRATION_TICK_THRESHOLD,
  POSTMORTEM_CONFIG,
  POSTMORTEM_TEMPLATES_BY_TRIGGER,
  POWER_CONFIG,
  RACK_CABINETS_BY_ID,
  RUNBOOKS_BY_ID,
  RUNBOOKS_CONFIG,
  SLA_CONFIG,
  SPRINT_OKRS_BY_ID,
  TECH_BY_ID,
  TELEMETRY_CONFIG,
  THERMAL_CONFIG,
  WORLD_EVENTS_BY_ID,
  WORLD_EVENTS_CONFIG,
} from '../data/index.ts';
import type {
  AchievementId,
  BurnoutStateId,
  ContractTemplateId,
  CrewRoleId,
  CrewShiftMode,
  DiagnosticCommand,
  DifficultyId,
  ElectricityTariffPeriod,
  EraId,
  GridTierId,
  HardwareId,
  IncidentId,
  IncidentRootCause,
  OnboardingStepId,
  OverclockTier,
  PostmortemTakeawayId,
  PostmortemTriggerKind,
  RackCabinetId,
  RoomExpansionLevel,
  RoomTier,
  RoomWingId,
  RunbookRuleId,
  SlaTierId,
  SprintOkrId,
  TechId,
  ThermalStateId,
  WorldEventId,
} from '../data/index.ts';
import {
  createInitialAchievementCounters,
  createInitialAchievementsState,
} from './achievements.ts';
import { createInitialCrewState } from './crew.ts';
import {
  computeEraProgress,
  computeMinimumRoomExpansionLevel,
  computeMinimumUnlockedWings,
  computeRoomResourceUsage,
  deriveHardwareStatus,
  getBurnoutBand,
  getDerivedModifiers,
  getThermalBand,
  normalizeUnlockedWings,
  syncRacksUsage,
} from './modifiers.ts';
import { createInitialOfflineHandoverState } from './offline.ts';
import { createInitialOkrsState } from './okrs.ts';
import { createInitialOnboardingState } from './onboarding.ts';
import { createInitialPostmortemsState } from './postmortems.ts';
import { computeThermalPue, getGridTierDefinition } from './power.ts';
import { createInitialAutomationState } from './runbooks.ts';
import { createInitialState } from './simulation.ts';
import { CURRENT_SAVE_VERSION } from './types.ts';
import type {
  AchievementsState,
  ActionResult,
  ActiveContract,
  ActiveIncident,
  ActiveResearch,
  ActiveWorldEvent,
  AutomationState,
  ContractOffer,
  ContractsState,
  CrewMemberInstance,
  CrewState,
  CrewTaskKind,
  DeliveryStatus,
  EconomyState,
  EngineerState,
  EngineerTask,
  EngineerTaskKind,
  Era2ProgressState,
  FeedbackTone,
  FinancialCrisisState,
  GameAction,
  GameOverReason,
  GameState,
  GameStatus,
  HardwareInstance,
  HardwareStatus,
  LogEntry,
  LogLevel,
  MaintenanceFeedback,
  OnboardingState,
  PendingDelivery,
  PostmortemRecord,
  PostmortemsState,
  RackCabinetInstance,
  RoomState,
  RunbookExecutionLog,
  SimulationSpeed,
  SlaState,
  TelemetrySample,
  TrafficBottleneck,
  TrafficMetrics,
  TrafficState,
  UnlockedAchievement,
  UpcomingWorldEventPreview,
  WorldEventHistoryEntry,
} from './types.ts';
import {
  createInitialWorldEvent,
  deriveTariffPeriodFromMultiplier,
} from './worldEvents.ts';

const VALID_ACHIEVEMENT_IDS = new Set<AchievementId>(
  ALL_ACHIEVEMENTS.map((a) => a.id),
);
const VALID_RUNBOOK_IDS = new Set<RunbookRuleId>(ALL_RUNBOOK_IDS);
const VALID_CREW_ROLE_IDS = new Set<CrewRoleId>(ALL_CREW_ROLE_IDS);
const VALID_CREW_SHIFT_MODES = new Set<CrewShiftMode>(['active', 'rest']);
const VALID_CREW_TASK_KINDS = new Set<CrewTaskKind>([
  'install_delivery',
  'clean_filter',
  'reset_breaker',
  'fix_incident',
]);
const VALID_POSTMORTEM_TAKEAWAYS = new Set<PostmortemTakeawayId>([
  'hardening',
  'research_boost',
  'client_transparency',
]);
const VALID_DIFFICULTIES = new Set<DifficultyId>(['cozy', 'standard', 'hardcore']);

const VALID_ERAS = new Set<EraId>([1, 2, 3, 4]);
const VALID_ROOM_TIERS = new Set<RoomTier>([1, 2, 3, 4]);
const VALID_ROOM_EXPANSION_LEVELS = new Set<RoomExpansionLevel>([0, 1, 2, 3]);
const VALID_GAME_STATUSES = new Set<GameStatus>([
  'running',
  'paused',
  'game_over',
  'era_2_unlocked',
]);
const VALID_SPEEDS = new Set<SimulationSpeed>([0, 1, 2, 4]);
const VALID_DELIVERY_STATUSES = new Set<DeliveryStatus>([
  'IN_TRANSIT',
  'DELIVERED_AT_DOOR',
  'INSTALLING',
  'INSTALLED',
]);
const VALID_HARDWARE_STATUSES = new Set<HardwareStatus>([
  'AWAITING_INSTALL',
  'INSTALLING',
  'ONLINE',
  'DEGRADED',
  'THERMAL_THROTTLED',
  'THERMAL_SHUTDOWN',
  'DISK_FULL',
  'OFFLINE_BROKEN',
  'OFFLINE_FAULT',
  'NETWORK_ISOLATED',
  'HUNG',
  'REBOOTING',
  'OFFLINE_MANUAL',
  'POWER_OUTAGE',
]);
const VALID_INCIDENT_ROOT_CAUSES = new Set<IncidentRootCause>([
  'DISK_FULL',
  'OOM',
  'OVERHEAT',
  'HARDWARE_FAULT',
]);
const VALID_DIAGNOSTIC_COMMANDS = new Set<DiagnosticCommand>([
  'top',
  'df',
  'sensors',
  'ipmi',
]);
const VALID_TARIFF_PERIODS = new Set<ElectricityTariffPeriod>([
  'TARIFF_VALLEY',
  'TARIFF_FLAT',
  'TARIFF_PEAK',
]);
const VALID_ENGINEER_TASK_KINDS = new Set<EngineerTaskKind>([
  'install_hardware',
  'resolve_incident',
  'clean_logs',
  'reboot_server',
  'enable_rate_limit',
  'micro_break',
]);
const VALID_BURNOUT_STATES = new Set<BurnoutStateId>([
  'fresh',
  'fatigued',
  'critical',
  'lockout',
]);
const VALID_THERMAL_STATES = new Set<ThermalStateId>([
  'optimal',
  'warm',
  'throttling',
  'shutdown',
]);
const VALID_SLA_TIERS = new Set<SlaTierId>([
  'excellent',
  'met',
  'minor_breach',
  'critical_breach',
]);
const VALID_TRAFFIC_BOTTLENECKS = new Set<TrafficBottleneck>([
  'none',
  'edge',
  'compute',
]);
const VALID_LOG_LEVELS = new Set<LogLevel>(['INFO', 'WARN', 'ERR', 'ECON']);
const VALID_FEEDBACK_TONES = new Set<FeedbackTone>([
  'success',
  'info',
  'cooling',
  'warning',
]);
const VALID_FEEDBACK_TARGETS = new Set<'hardware' | 'desk' | 'room'>([
  'hardware',
  'desk',
  'room',
]);
const VALID_ONBOARDING_STEPS = new Set<OnboardingStepId>(ONBOARDING_STEP_ORDER);
const VALID_ACTION_TYPES = new Set<GameAction['type']>([
  'BUY_RACK_CABINET',
  'SELL_RACK_CABINET',
  'BUY_POWER_ZONE_UPGRADE',
  'BUY_ROOM_EXPANSION',
  'BUY_ROOM_WING',
  'BUY_HARDWARE',
  'BUY_SERVER',
  'INSTALL_HARDWARE',
  'START_INSTALL_DELIVERY',
  'INSTALL_ALL_DELIVERIES',
  'CANCEL_DELIVERY',
  'SELL_HARDWARE',
  'TOGGLE_HARDWARE_POWER',
  'TOGGLE_SERVER_POWER',
  'SET_SERVER_OVERCLOCK',
  'RESET_ALL_OVERCLOCK',
  'TOGGLE_AC_TURBO',
  'UPGRADE_COOLING_UNIT',
  'TOGGLE_ECO_MODE',
  'TOGGLE_AUTO_LOAD_SHEDDING',
  'RESET_BREAKER',
  'UPGRADE_GRID_TIER',
  'RESOLVE_INCIDENT',
  'RUN_DIAGNOSTIC_CMD',
  'APPLY_INCIDENT_FIX',
  'REBOOT_SERVER',
  'CLEAN_LOGS',
  'MAINTAIN_HARDWARE',
  'MAINTAIN_RACK',
  'DESK_QUICK_REST',
  'SMART_MAINTAIN',
  'TAKE_MICRO_BREAK',
  'START_RESEARCH',
  'ENABLE_RATE_LIMIT',
  'ACCEPT_CONTRACT',
  'DECLINE_CONTRACT',
  'TERMINATE_CONTRACT',
  'ADVANCE_ERA',
  'SET_DIFFICULTY',
  'RESOLVE_FINANCIAL_CRISIS',
  'TOGGLE_RUNBOOK_RULE',
  'REORDER_RUNBOOK_RULE',
  'HIRE_CREW_MEMBER',
  'FIRE_CREW_MEMBER',
  'SET_CREW_SHIFT',
  'COMPLETE_POSTMORTEM',
  'DEPLOY_IAC_BLUEPRINT',
  'PRESTIGE_NEW_CAMPUS',
  'APPLY_OFFLINE_HANDOVER',
  'DISMISS_OFFLINE_HANDOVER',
  'CLAIM_OKR_REWARD',
  'SKIP_OKR',
  'ADVANCE_ONBOARDING_STEP',
  'SKIP_ONBOARDING',
  'COMPLETE_ONBOARDING',
  'SET_SPEED',
  'PAUSE',
  'RESUME',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readFiniteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function readNonNegNumber(value: unknown, fallback: number): number {
  const num = readFiniteNumber(value, fallback);
  return num >= 0 ? num : fallback;
}

function readClampedNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  const num = readFiniteNumber(value, fallback);
  return Math.max(min, Math.min(max, num));
}

function readNonNegInt(value: unknown, fallback: number): number {
  const num = readFiniteNumber(value, fallback);
  if (num < 0) return fallback;
  return Math.floor(num);
}

function readPositiveInt(value: unknown, fallback: number): number {
  const num = readFiniteNumber(value, fallback);
  if (num < 1) return fallback;
  return Math.floor(num);
}

function readBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function readString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

function readNullableString(
  value: unknown,
  fallback: string | null,
): string | null {
  if (value === null) return null;
  if (typeof value === 'string' && value.length > 0) return value;
  return fallback;
}

function readNullableNonNegInt(
  value: unknown,
  fallback: number | null,
): number | null {
  if (value === null) return null;
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return Math.floor(value);
  }
  return fallback;
}

function readNullableFiniteNumber(
  value: unknown,
  fallback: number | null,
): number | null {
  if (value === null) return null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  return fallback;
}

function isHardwareId(value: unknown): value is HardwareId {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(HARDWARE_BY_ID, value)
  );
}

function isRackCabinetId(value: unknown): value is RackCabinetId {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(RACK_CABINETS_BY_ID, value)
  );
}

function isIncidentId(value: unknown): value is IncidentId {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(INCIDENTS_BY_ID, value)
  );
}

function isTechId(value: unknown): value is TechId {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(TECH_BY_ID, value)
  );
}

function isGridTierId(value: unknown): value is GridTierId {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(GRID_TIERS_BY_ID, value)
  );
}

function deserializeRacks(
  raw: unknown,
  defaults: readonly RackCabinetInstance[],
): readonly RackCabinetInstance[] {
  if (!Array.isArray(raw)) {
    return defaults;
  }

  const sanitized: RackCabinetInstance[] = [];
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (!isRecord(entry)) continue;
    if (!isRackCabinetId(entry.cabinetId)) continue;
    const spec = RACK_CABINETS_BY_ID[entry.cabinetId];
    const id = readString(entry.id, `rack_${i + 1}`);
    const torCapacityU = Math.max(
      spec.torSlotU,
      readNonNegInt(entry.torCapacityU, spec.torSlotU),
    );
    const payloadCapacityU = Math.max(
      spec.payloadCapacityU,
      readNonNegInt(entry.payloadCapacityU, spec.payloadCapacityU),
    );
    const totalU = Math.max(
      spec.capacityU,
      torCapacityU + payloadCapacityU,
      readPositiveInt(entry.totalU, spec.capacityU),
    );
    const rawName = readString(
      entry.name,
      `Rack-${String(i + 1).padStart(2, '0')} (${spec.capacityU}U)`,
    );

    sanitized.push({
      id,
      cabinetId: entry.cabinetId,
      name: rawName.replace('(5U)', '(10U)'),
      totalU,
      usedU: readNonNegInt(entry.usedU, 0),
      freeU: readNonNegInt(entry.freeU, totalU),
      torCapacityU,
      torUsedU: readNonNegInt(entry.torUsedU, 0),
      torFreeU: readNonNegInt(entry.torFreeU, torCapacityU),
      torSwitchId: readNullableString(entry.torSwitchId, null),
      hasOperationalTor: readBoolean(entry.hasOperationalTor, false),
      payloadCapacityU,
      payloadUsedU: readNonNegInt(entry.payloadUsedU, 0),
      payloadFreeU: readNonNegInt(entry.payloadFreeU, payloadCapacityU),
      installedHardwareIds: Array.isArray(entry.installedHardwareIds)
        ? entry.installedHardwareIds.filter(
            (hwId): hwId is string => typeof hwId === 'string' && hwId.length > 0,
          )
        : [],
      purchasedAtTick: readNonNegInt(entry.purchasedAtTick, 0),
      ecoModeActive: readBoolean(entry.ecoModeActive, false),
    });
  }

  if (raw.length > 0 && sanitized.length === 0) {
    return defaults;
  }

  return sanitized;
}

function deserializeHardware(
  raw: unknown,
  defaults: readonly HardwareInstance[],
): readonly HardwareInstance[] {
  if (!Array.isArray(raw)) {
    return defaults;
  }

  const sanitized: HardwareInstance[] = [];
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (!isRecord(entry)) continue;
    if (!isHardwareId(entry.hardwareId)) continue;

    const spec = HARDWARE_BY_ID[entry.hardwareId];
    const status =
      typeof entry.status === 'string' &&
      VALID_HARDWARE_STATUSES.has(entry.status as HardwareStatus)
        ? (entry.status as HardwareStatus)
        : 'ONLINE';
    const isCompute = spec.specs.kind === 'compute';
    const isPower = spec.specs.kind === 'power';
    const isCooling = spec.specs.kind === 'cooling';
    const defaultDiskRatio = isCompute ? spec.specs.baseDiskUsedRatio : 0;
    const defaultDiskGb = isCompute ? spec.specs.diskGb * defaultDiskRatio : 0;
    const batteryCapWh = isPower ? spec.specs.batteryCapacityWh : 0;
    const batteryWh = isPower
      ? readClampedNumber(entry.batteryWh, batteryCapWh, 0, batteryCapWh)
      : 0;
    const batteryChargeRatio = isPower
      ? readClampedNumber(
          entry.batteryChargeRatio,
          batteryCapWh > 0 ? batteryWh / batteryCapWh : 0,
          0,
          1,
        )
      : 0;
    const filterHealth = isCooling
      ? readClampedNumber(entry.filterHealth, 100, 0, 100)
      : 0;
    const turboMode = isCooling ? readBoolean(entry.turboMode, false) : false;
    const isPoweredOn = readBoolean(
      entry.isPoweredOn,
      status !== 'OFFLINE_MANUAL',
    );
    const overclockTier: OverclockTier =
      isCompute &&
      (entry.overclockTier === 0 ||
        entry.overclockTier === 1 ||
        entry.overclockTier === 2)
        ? entry.overclockTier
        : 0;
    const powerToggleCooldownRemaining = readNonNegInt(
      entry.powerToggleCooldownRemaining,
      0,
    );

    sanitized.push({
      id: readString(entry.id, `hw_${i + 1}`),
      hardwareId: entry.hardwareId,
      category: spec.category,
      rackId: readNullableString(entry.rackId, null),
      hostname: readString(entry.hostname, `${entry.hardwareId}-${i + 1}`),
      status,
      purchasedAtTick: readNonNegInt(entry.purchasedAtTick, 0),
      installedAtTick: readNullableNonNegInt(
        entry.installedAtTick,
        status === 'AWAITING_INSTALL' || status === 'INSTALLING' ? null : 0,
      ),
      uptimeTicks: readNonNegInt(entry.uptimeTicks, 0),
      diskUsedGb: readNonNegNumber(entry.diskUsedGb, defaultDiskGb),
      diskUsedRatio: readClampedNumber(
        entry.diskUsedRatio,
        defaultDiskRatio,
        0,
        1,
      ),
      ramUsedRatio: readClampedNumber(entry.ramUsedRatio, 0, 0, 1),
      memoryLeakRatio: readClampedNumber(entry.memoryLeakRatio, 0, 0, 1),
      cpuLoadRatio: readClampedNumber(entry.cpuLoadRatio, 0, 0, 1),
      effectiveRps: readNonNegNumber(entry.effectiveRps, 0),
      servedRps: readNonNegNumber(entry.servedRps, 0),
      dropped503Rps: readNonNegNumber(entry.dropped503Rps, 0),
      rebootRemainingTicks: readNonNegInt(entry.rebootRemainingTicks, 0),
      diskWarningLogged: readBoolean(entry.diskWarningLogged, false),
      ramWarningLogged: readBoolean(entry.ramWarningLogged, false),
      maintenanceCooldownRemaining: readNonNegInt(
        entry.maintenanceCooldownRemaining,
        0,
      ),
      maintenanceBoostRemainingTicks: readNonNegInt(
        entry.maintenanceBoostRemainingTicks,
        0,
      ),
      batteryWh,
      batteryChargeRatio,
      filterHealth,
      turboMode,
      isPoweredOn,
      overclockTier,
      powerToggleCooldownRemaining,
    });
  }

  if (raw.length > 0 && sanitized.length === 0) {
    return defaults;
  }

  return sanitized;
}

function deserializePendingDeliveries(raw: unknown): readonly PendingDelivery[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const sanitized: PendingDelivery[] = [];
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (!isRecord(entry)) continue;
    if (!isHardwareId(entry.hardwareId)) continue;
    const spec = HARDWARE_BY_ID[entry.hardwareId];

    const remainingTicks = readNonNegInt(
      entry.remainingTicks,
      spec.deliveryTicks,
    );
    const status: DeliveryStatus =
      typeof entry.status === 'string' &&
      VALID_DELIVERY_STATUSES.has(entry.status as DeliveryStatus)
        ? (entry.status as DeliveryStatus)
        : remainingTicks === 0
          ? 'DELIVERED_AT_DOOR'
          : 'IN_TRANSIT';
    const totalInstallTicks = readPositiveInt(
      entry.totalInstallTicks,
      Math.max(1, spec.installTicks),
    );
    const remainingInstallTicks = readNonNegInt(
      entry.remainingInstallTicks,
      totalInstallTicks,
    );

    const paidCost =
      typeof entry.paidCost === 'number' &&
      Number.isFinite(entry.paidCost) &&
      entry.paidCost >= 0
        ? entry.paidCost
        : undefined;

    sanitized.push({
      id: readString(entry.id, `deliv_${i + 1}`),
      hardwareId: entry.hardwareId,
      status,
      targetRackId: readNullableString(entry.targetRackId, null),
      orderedAtTick: readNonNegInt(entry.orderedAtTick, 0),
      totalDeliveryTicks: readPositiveInt(
        entry.totalDeliveryTicks,
        Math.max(1, spec.deliveryTicks),
      ),
      remainingTicks,
      totalInstallTicks,
      remainingInstallTicks,
      ...(paidCost !== undefined ? { paidCost } : {}),
    });
  }
  return sanitized;
}

function isWorldEventId(value: unknown): value is WorldEventId {
  return typeof value === 'string' && value in WORLD_EVENTS_BY_ID;
}

function deserializeActiveWorldEvent(
  raw: unknown,
  defaults: ActiveWorldEvent,
): ActiveWorldEvent {
  if (!isRecord(raw) || !isWorldEventId(raw.id)) {
    return defaults;
  }
  const def = WORLD_EVENTS_BY_ID[raw.id];
  const totalTicks = readPositiveInt(
    raw.totalTicks,
    WORLD_EVENTS_CONFIG.initialDurationTicks,
  );
  const remainingTicks = Math.max(
    1,
    Math.min(totalTicks, readPositiveInt(raw.remainingTicks, totalTicks)),
  );
  const electricityMultiplier =
    typeof raw.electricityMultiplier === 'number' &&
    Number.isFinite(raw.electricityMultiplier) &&
    raw.electricityMultiplier > 0
      ? raw.electricityMultiplier
      : def.electricityMultiplier;
  const hardwarePriceMultiplier =
    typeof raw.hardwarePriceMultiplier === 'number' &&
    Number.isFinite(raw.hardwarePriceMultiplier) &&
    raw.hardwarePriceMultiplier > 0
      ? raw.hardwarePriceMultiplier
      : def.hardwarePriceMultiplier;

  const trafficMultiplier =
    typeof raw.trafficMultiplier === 'number' &&
    Number.isFinite(raw.trafficMultiplier) &&
    raw.trafficMultiplier > 0
      ? raw.trafficMultiplier
      : def.trafficMultiplier;

  return {
    id: def.id,
    headline: readString(raw.headline, def.headline),
    subheadline: readString(raw.subheadline, def.subheadline),
    illustrationKey: def.illustrationKey,
    electricityMultiplier,
    hardwarePriceMultiplier,
    ...(trafficMultiplier !== undefined ? { trafficMultiplier } : {}),
    remainingTicks,
    totalTicks,
  };
}

function deserializeWorldEventHistory(
  raw: unknown,
): readonly WorldEventHistoryEntry[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const sanitized: WorldEventHistoryEntry[] = [];
  for (const entry of raw) {
    if (!isRecord(entry) || !isWorldEventId(entry.id)) continue;
    const def = WORLD_EVENTS_BY_ID[entry.id];
    const totalTicks = readPositiveInt(
      entry.totalTicks,
      WORLD_EVENTS_CONFIG.minDurationTicks,
    );
    const startedAtTick = readNonNegInt(entry.startedAtTick, 0);
    const endedAtTick = readNonNegInt(
      entry.endedAtTick,
      startedAtTick + totalTicks,
    );
    const trafficMultiplier =
      typeof entry.trafficMultiplier === 'number' &&
      Number.isFinite(entry.trafficMultiplier) &&
      entry.trafficMultiplier > 0
        ? entry.trafficMultiplier
        : def.trafficMultiplier;
    sanitized.push({
      id: def.id,
      headline: readString(entry.headline, def.headline),
      subheadline: readString(entry.subheadline, def.subheadline),
      illustrationKey: def.illustrationKey,
      electricityMultiplier:
        typeof entry.electricityMultiplier === 'number' &&
        Number.isFinite(entry.electricityMultiplier) &&
        entry.electricityMultiplier > 0
          ? entry.electricityMultiplier
          : def.electricityMultiplier,
      hardwarePriceMultiplier:
        typeof entry.hardwarePriceMultiplier === 'number' &&
        Number.isFinite(entry.hardwarePriceMultiplier) &&
        entry.hardwarePriceMultiplier > 0
          ? entry.hardwarePriceMultiplier
          : def.hardwarePriceMultiplier,
      ...(trafficMultiplier !== undefined ? { trafficMultiplier } : {}),
      startedAtTick,
      endedAtTick,
      totalTicks,
    });
  }
  return sanitized.slice(-WORLD_EVENTS_CONFIG.maxHistoryEntries);
}

function deserializeActiveIncidents(
  raw: unknown,
  roomTempC: number,
): readonly ActiveIncident[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const sanitized: ActiveIncident[] = [];
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (!isRecord(entry)) continue;
    if (!isIncidentId(entry.incidentId)) continue;

    const def = INCIDENTS_BY_ID[entry.incidentId];
    const defaultRootCause = def.rootCause;
    const rootCause: IncidentRootCause | null =
      entry.rootCause === null && defaultRootCause === null
        ? null
        : typeof entry.rootCause === 'string' &&
            VALID_INCIDENT_ROOT_CAUSES.has(entry.rootCause as IncidentRootCause)
          ? (entry.rootCause as IncidentRootCause)
          : defaultRootCause;

    const defaultIsPowerOff =
      rootCause === 'HARDWARE_FAULT' ||
      (rootCause === 'OVERHEAT' &&
        roomTempC >= INCIDENT_CONFIG.overheatPowerOffTempC);
    const isPowerOff = readBoolean(entry.isPowerOff, defaultIsPowerOff);

    const discoveredClues: string[] = Array.isArray(entry.discoveredClues)
      ? Array.from(
          new Set(
            entry.discoveredClues.filter(
              (clue): clue is string =>
                typeof clue === 'string' &&
                clue.length > 0 &&
                VALID_DIAGNOSTIC_COMMANDS.has(clue as DiagnosticCommand),
            ),
          ),
        )
      : [];

    const defaultSymptomText =
      isPowerOff && rootCause === 'OVERHEAT'
        ? 'Host inaccesible (0 RPS)'
        : def.symptomText;
    const symptomText = readString(entry.symptomText, defaultSymptomText);

    sanitized.push({
      id: readString(entry.id, `inc_${i + 1}`),
      incidentId: entry.incidentId,
      targetHardwareId: readNullableString(entry.targetHardwareId, null),
      startedAtTick: readNonNegInt(entry.startedAtTick, 0),
      remainingTicks: readNullableNonNegInt(entry.remainingTicks, null),
      trafficMultiplier: readNullableFiniteNumber(entry.trafficMultiplier, null),
      availabilitySum: readNonNegNumber(entry.availabilitySum, 0),
      availabilitySamples: readNonNegInt(entry.availabilitySamples, 0),
      watchdogTriggered: readBoolean(entry.watchdogTriggered, false),
      rootCause,
      isPowerOff,
      discoveredClues,
      symptomText,
    });
  }
  return sanitized;
}

function deserializeIncidentCooldowns(
  raw: unknown,
  defaults: Readonly<Record<IncidentId, number>>,
): Readonly<Record<IncidentId, number>> {
  const src = isRecord(raw) ? raw : {};
  const result = { ...defaults };
  for (const incidentId of Object.keys(defaults) as IncidentId[]) {
    result[incidentId] = readNonNegInt(src[incidentId], defaults[incidentId]);
  }
  return result;
}

function deserializeEngineerTask(raw: unknown): EngineerTask | null {
  if (!isRecord(raw)) return null;
  if (
    typeof raw.kind !== 'string' ||
    !VALID_ENGINEER_TASK_KINDS.has(raw.kind as EngineerTaskKind)
  ) {
    return null;
  }

  const baseDurationTicks = readPositiveInt(raw.baseDurationTicks, 1);
  const totalTicks = readPositiveInt(raw.totalTicks, baseDurationTicks);
  const remainingTicks = readNonNegInt(raw.remainingTicks, totalTicks);
  const targetDeliveryId =
    raw.targetDeliveryId !== undefined
      ? readNullableString(raw.targetDeliveryId, null)
      : undefined;

  return {
    kind: raw.kind as EngineerTaskKind,
    label: readString(raw.label, raw.kind),
    targetHardwareId: readNullableString(raw.targetHardwareId, null),
    ...(targetDeliveryId !== undefined ? { targetDeliveryId } : {}),
    targetIncidentId: readNullableString(raw.targetIncidentId, null),
    startedAtTick: readNonNegInt(raw.startedAtTick, 0),
    baseDurationTicks,
    totalTicks,
    remainingTicks,
    hasRetried: readBoolean(raw.hasRetried, false),
  };
}

function deserializeEngineer(
  raw: unknown,
  defaults: EngineerState,
): EngineerState {
  const src = isRecord(raw) ? raw : {};
  const burnout = readClampedNumber(
    src.burnout,
    defaults.burnout,
    BURNOUT_CONFIG.minBurnout,
    BURNOUT_CONFIG.maxBurnout,
  );
  const lockoutRemainingTicks = readNonNegInt(
    src.lockoutRemainingTicks,
    defaults.lockoutRemainingTicks,
  );
  const derivedStateId = getBurnoutBand(burnout, lockoutRemainingTicks).id;
  const stateId =
    typeof src.stateId === 'string' &&
    VALID_BURNOUT_STATES.has(src.stateId as BurnoutStateId)
      ? (src.stateId as BurnoutStateId)
      : derivedStateId;

  return {
    burnout,
    stateId,
    lastManualActionTick: readNullableNonNegInt(
      src.lastManualActionTick,
      defaults.lastManualActionTick,
    ),
    lockoutRemainingTicks,
    microBreakCooldownRemaining: readNonNegInt(
      src.microBreakCooldownRemaining,
      defaults.microBreakCooldownRemaining,
    ),
    deskRestCooldownRemaining: readNonNegInt(
      src.deskRestCooldownRemaining,
      defaults.deskRestCooldownRemaining,
    ),
    activeTask: deserializeEngineerTask(src.activeTask),
  };
}

function deserializeActiveResearch(raw: unknown): ActiveResearch | null {
  if (!isRecord(raw)) return null;
  if (!isTechId(raw.techId)) return null;
  const node = TECH_BY_ID[raw.techId];
  const totalTicks = readPositiveInt(raw.totalTicks, node.researchTicks);
  return {
    techId: raw.techId,
    startedAtTick: readNonNegInt(raw.startedAtTick, 0),
    totalTicks,
    remainingTicks: readNonNegInt(raw.remainingTicks, totalTicks),
  };
}

function isContractTemplateId(value: unknown): value is ContractTemplateId {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(CONTRACTS_BY_ID, value)
  );
}

function deserializeContracts(
  raw: unknown,
  defaults: ContractsState,
  tick: number,
): ContractsState {
  if (!isRecord(raw)) {
    return defaults;
  }

  const availableOffers: ContractOffer[] = [];
  if (Array.isArray(raw.availableOffers)) {
    for (let i = 0; i < raw.availableOffers.length; i++) {
      const entry = raw.availableOffers[i];
      if (!isRecord(entry) || !isContractTemplateId(entry.templateId)) continue;
      const tpl = CONTRACTS_BY_ID[entry.templateId];
      availableOffers.push({
        offerId: readString(entry.offerId, `offer_hydrated_${i + 1}`),
        templateId: tpl.id,
        archetype: tpl.archetype,
        clientName: readString(entry.clientName, tpl.clientName),
        tagline: readString(entry.tagline, tpl.tagline),
        demandRps: readNonNegNumber(entry.demandRps, tpl.demandRps),
        surgeMultiplier: readClampedNumber(
          entry.surgeMultiplier,
          tpl.surgeMultiplier,
          1,
          5,
        ),
        surgeDurationTicks: readNonNegInt(
          entry.surgeDurationTicks,
          tpl.surgeDurationTicks,
        ),
        surgeIntervalTicks: readNonNegInt(
          entry.surgeIntervalTicks,
          tpl.surgeIntervalTicks,
        ),
        targetSla: readClampedNumber(entry.targetSla, tpl.targetSla, 0.5, 1),
        durationTicks: readNonNegInt(entry.durationTicks, tpl.durationTicks),
        payoutPerTick: readNonNegNumber(entry.payoutPerTick, tpl.payoutPerTick),
        completionBonus: readNonNegNumber(
          entry.completionBonus,
          tpl.completionBonus,
        ),
        breachPenalty: readNonNegNumber(entry.breachPenalty, tpl.breachPenalty),
        reputationSuccess: readFiniteNumber(
          entry.reputationSuccess,
          tpl.reputationSuccess,
        ),
        reputationFailure: readFiniteNumber(
          entry.reputationFailure,
          tpl.reputationFailure,
        ),
        offeredAtTick: readNonNegInt(entry.offeredAtTick, tick),
        expiresAtTick: readNonNegInt(
          entry.expiresAtTick,
          tick + CONTRACTS_CONFIG.offerRefreshTicks,
        ),
        ...(typeof entry.clientTrustLevel === 'number' &&
        Number.isFinite(entry.clientTrustLevel)
          ? {
              clientTrustLevel: Math.max(
                0,
                Math.min(
                  CLIENT_TRUST_CONFIG.maxLevel,
                  Math.floor(entry.clientTrustLevel),
                ),
              ),
            }
          : {}),
      });
    }
  }

  const activeContracts: ActiveContract[] = [];
  if (Array.isArray(raw.activeContracts)) {
    for (let i = 0; i < raw.activeContracts.length; i++) {
      const entry = raw.activeContracts[i];
      if (!isRecord(entry) || !isContractTemplateId(entry.templateId)) continue;
      const tpl = CONTRACTS_BY_ID[entry.templateId];
      const totalTicks = readNonNegInt(entry.totalTicks, tpl.durationTicks);
      const remainingTicks = readNonNegInt(entry.remainingTicks, totalTicks);
      const availabilitySamples = readNonNegInt(entry.availabilitySamples, 0);
      const availabilitySum = readNonNegNumber(
        entry.availabilitySum,
        availabilitySamples,
      );
      const currentSla = readClampedNumber(
        entry.currentSla,
        availabilitySamples > 0 ? availabilitySum / availabilitySamples : 1.0,
        0,
        1,
      );
      activeContracts.push({
        id: readString(entry.id, `ctr_hydrated_${i + 1}`),
        templateId: tpl.id,
        archetype: tpl.archetype,
        clientName: readString(entry.clientName, tpl.clientName),
        demandRps: readNonNegNumber(entry.demandRps, tpl.demandRps),
        surgeMultiplier: readClampedNumber(
          entry.surgeMultiplier,
          tpl.surgeMultiplier,
          1,
          5,
        ),
        surgeDurationTicks: readNonNegInt(
          entry.surgeDurationTicks,
          tpl.surgeDurationTicks,
        ),
        surgeIntervalTicks: readNonNegInt(
          entry.surgeIntervalTicks,
          tpl.surgeIntervalTicks,
        ),
        varianceRatio: readClampedNumber(
          entry.varianceRatio,
          tpl.varianceRatio,
          0,
          0.5,
        ),
        targetSla: readClampedNumber(entry.targetSla, tpl.targetSla, 0.5, 1),
        payoutPerTick: readNonNegNumber(entry.payoutPerTick, tpl.payoutPerTick),
        completionBonus: readNonNegNumber(
          entry.completionBonus,
          tpl.completionBonus,
        ),
        breachPenalty: readNonNegNumber(entry.breachPenalty, tpl.breachPenalty),
        reputationSuccess: readFiniteNumber(
          entry.reputationSuccess,
          tpl.reputationSuccess,
        ),
        reputationFailure: readFiniteNumber(
          entry.reputationFailure,
          tpl.reputationFailure,
        ),
        isStarterBaseline: readBoolean(
          entry.isStarterBaseline,
          tpl.isStarterBaseline,
        ),
        startedAtTick: readNonNegInt(entry.startedAtTick, 0),
        totalTicks,
        remainingTicks,
        availabilitySum,
        availabilitySamples,
        currentSla,
        isSurgeActive: readBoolean(entry.isSurgeActive, false),
        ...(typeof entry.clientTrustLevel === 'number' &&
        Number.isFinite(entry.clientTrustLevel)
          ? {
              clientTrustLevel: Math.max(
                0,
                Math.min(
                  CLIENT_TRUST_CONFIG.maxLevel,
                  Math.floor(entry.clientTrustLevel),
                ),
              ),
            }
          : {}),
      });
    }
  }

  // Ensure starter SMB baseline retainer exists when migrating or sanitizing empty active lists
  const hasStarter = activeContracts.some((c) => c.isStarterBaseline);
  if (!hasStarter && defaults.activeContracts.length > 0) {
    activeContracts.unshift(defaults.activeContracts[0]);
  }

  const clientTrust: Record<string, number> = {};
  if (isRecord(raw.clientTrust)) {
    for (const [key, val] of Object.entries(raw.clientTrust)) {
      if (Object.prototype.hasOwnProperty.call(CONTRACTS_BY_ID, key)) {
        clientTrust[key] = Math.max(
          0,
          Math.min(CLIENT_TRUST_CONFIG.maxLevel, readNonNegInt(val, 0)),
        );
      }
    }
  }

  return {
    availableOffers:
      availableOffers.length > 0 ? availableOffers : defaults.availableOffers,
    activeContracts,
    completedCount: readNonNegInt(raw.completedCount, defaults.completedCount),
    breachedCount: readNonNegInt(raw.breachedCount, defaults.breachedCount),
    nextOfferRefreshTick: readNonNegInt(
      raw.nextOfferRefreshTick,
      tick + CONTRACTS_CONFIG.offerRefreshTicks,
    ),
    clientTrust,
  };
}

function deserializeTelemetryHistory(
  raw: unknown,
): readonly TelemetrySample[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const sanitized: TelemetrySample[] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    if (typeof entry.tick !== 'number' || !Number.isFinite(entry.tick)) continue;
    sanitized.push({
      tick: Math.max(0, Math.floor(entry.tick)),
      money: readFiniteNumber(entry.money, 0),
      watts: readNonNegNumber(entry.watts, 0),
      contractedWatts: readNonNegNumber(
        entry.contractedWatts,
        POWER_CONFIG.baseGridLimitWatts,
      ),
      tempC: readFiniteNumber(entry.tempC, THERMAL_CONFIG.ambientTempC),
      sla: readClampedNumber(entry.sla, 100, 0, 100),
      servedRps: readNonNegNumber(entry.servedRps, 0),
      netIncome: readFiniteNumber(entry.netIncome, 0),
    });
  }
  return sanitized.slice(-TELEMETRY_CONFIG.maxSamples);
}

function deserializeRoom(
  raw: unknown,
  defaults: RoomState,
  computedUsage: ReturnType<typeof computeRoomResourceUsage>,
  derivedMaxPowerWatts: number,
  derivedPowerZoneUnlocked: boolean,
  derivedColdAisleContainment: boolean,
  activeWorldEventElectricityMultiplier: number,
  derivedMinRoomTier: RoomTier,
  derivedMinRoomExpansionLevel: RoomExpansionLevel,
  derivedMinUnlockedWings: readonly RoomWingId[],
): RoomState {
  const src = isRecord(raw) ? raw : {};
  const rawRoomTier =
    typeof src.roomTier === 'number' &&
    VALID_ROOM_TIERS.has(src.roomTier as RoomTier)
      ? (src.roomTier as RoomTier)
      : derivedMinRoomTier;
  const roomTier = Math.max(rawRoomTier, derivedMinRoomTier) as RoomTier;

  const rawExpansion =
    typeof src.roomExpansionLevel === 'number' &&
    VALID_ROOM_EXPANSION_LEVELS.has(src.roomExpansionLevel as RoomExpansionLevel)
      ? (src.roomExpansionLevel as RoomExpansionLevel)
      : derivedMinRoomExpansionLevel;
  const baseExpansionLevel = Math.max(
    rawExpansion,
    derivedMinRoomExpansionLevel,
  ) as RoomExpansionLevel;

  const rawUnlockedWings = Array.isArray(src.unlockedWings)
    ? (src.unlockedWings as readonly RoomWingId[])
    : CANONICAL_WING_UNLOCK_ORDER.slice(0, baseExpansionLevel + 1);
  const mergedWings = normalizeUnlockedWings([
    ...rawUnlockedWings,
    ...derivedMinUnlockedWings,
  ]);
  const unlockedWings = mergedWings;
  const roomExpansionLevel = Math.min(
    3,
    Math.max(baseExpansionLevel, unlockedWings.length - 1),
  ) as RoomExpansionLevel;

  const temperatureC = Math.max(
    THERMAL_CONFIG.ambientTempC,
    readFiniteNumber(src.temperatureC, defaults.temperatureC),
  );
  const thermalShutdownActive = readBoolean(
    src.thermalShutdownActive,
    defaults.thermalShutdownActive,
  );
  const derivedThermalState = getThermalBand(
    temperatureC,
    thermalShutdownActive,
  ).id;
  const thermalState =
    typeof src.thermalState === 'string' &&
    VALID_THERMAL_STATES.has(src.thermalState as ThermalStateId)
      ? (src.thermalState as ThermalStateId)
      : derivedThermalState;

  const hasExplicitGridTier = isGridTierId(src.gridTierId);
  const gridTierId: GridTierId = isGridTierId(src.gridTierId)
    ? src.gridTierId
    : POWER_CONFIG.initialGridTierId;
  const gridTier = getGridTierDefinition(gridTierId);
  const contractedGridWatts = hasExplicitGridTier
    ? readPositiveInt(src.contractedGridWatts, gridTier.contractedGridWatts)
    : Math.max(gridTier.contractedGridWatts, derivedMaxPowerWatts);
  const maxPowerWatts = hasExplicitGridTier
    ? readPositiveInt(src.maxPowerWatts, contractedGridWatts)
    : contractedGridWatts;
  const gridFixedCostPerTick = readNonNegNumber(
    src.gridFixedCostPerTick,
    gridTier.gridFixedCostPerTick,
  );
  const derivedPue = computeThermalPue(temperatureC);
  const pue = readClampedNumber(
    src.pue,
    derivedPue,
    POWER_CONFIG.pueMin,
    POWER_CONFIG.pueMax,
  );
  const isBreakerTripped = readBoolean(src.isBreakerTripped, false);
  const currentPowerWatts = readNonNegNumber(
    src.currentPowerWatts,
    computedUsage.currentPowerWatts,
  );
  const itAndCoolingWatts = readNonNegNumber(
    src.itAndCoolingWatts,
    computedUsage.itAndCoolingWatts,
  );
  const tariffMultiplier = readNonNegNumber(
    src.tariffMultiplier,
    activeWorldEventElectricityMultiplier,
  );
  const derivedTariffPeriod = deriveTariffPeriodFromMultiplier(tariffMultiplier);
  const tariffPeriod =
    typeof src.tariffPeriod === 'string' &&
    VALID_TARIFF_PERIODS.has(src.tariffPeriod as ElectricityTariffPeriod)
      ? (src.tariffPeriod as ElectricityTariffPeriod)
      : derivedTariffPeriod;

  return {
    roomTier,
    roomExpansionLevel,
    unlockedWings,
    maxRackUnits: readNonNegInt(src.maxRackUnits, computedUsage.maxRackUnits),
    usedRackUnits: readNonNegInt(
      src.usedRackUnits,
      computedUsage.usedRackUnits,
    ),
    pendingRackUnits: readNonNegInt(
      src.pendingRackUnits,
      computedUsage.pendingRackUnits,
    ),
    maxPowerWatts,
    currentPowerWatts,
    totalPowerWatts: readNonNegNumber(src.totalPowerWatts, currentPowerWatts),
    pendingPowerWatts: readNonNegNumber(
      src.pendingPowerWatts,
      computedUsage.pendingPowerWatts,
    ),
    powerLoadRatio: readNonNegNumber(
      src.powerLoadRatio,
      computedUsage.powerLoadRatio,
    ),
    powerOverloadActive: readBoolean(
      src.powerOverloadActive,
      computedUsage.powerOverloadActive,
    ),
    powerZoneUnlocked: readBoolean(
      src.powerZoneUnlocked,
      derivedPowerZoneUnlocked,
    ),
    gridTierId,
    contractedGridWatts,
    installedMaxWatts: readNonNegNumber(
      src.installedMaxWatts,
      computedUsage.installedMaxWatts,
    ),
    overprovisionRatio: readNonNegNumber(
      src.overprovisionRatio,
      computedUsage.overprovisionRatio,
    ),
    gridFixedCostPerTick,
    pue,
    itAndCoolingWatts,
    ecoModeActive: readBoolean(src.ecoModeActive, false),
    upsBatteryWh: readNonNegNumber(
      src.upsBatteryWh,
      computedUsage.upsBatteryWh,
    ),
    upsBatteryCapacityWh: readNonNegNumber(
      src.upsBatteryCapacityWh,
      computedUsage.upsBatteryCapacityWh,
    ),
    upsBatteryPercent: readClampedNumber(
      src.upsBatteryPercent,
      computedUsage.upsBatteryPercent,
      0,
      100,
    ),
    upsDischargingWatts: readNonNegNumber(src.upsDischargingWatts, 0),
    upsChargingWatts: readNonNegNumber(src.upsChargingWatts, 0),
    gridPowerDrawWatts: readNonNegNumber(
      src.gridPowerDrawWatts,
      currentPowerWatts,
    ),
    overloadTicks: readNonNegInt(src.overloadTicks, 0),
    overloadCountdownTicks: readNonNegInt(src.overloadCountdownTicks, 0),
    isBreakerTripped,
    autoLoadSheddingEnabled: readBoolean(
      src.autoLoadSheddingEnabled,
      defaults.autoLoadSheddingEnabled,
    ),
    gridOutageRemainingTicks: readNonNegInt(src.gridOutageRemainingTicks, 0),
    gridOutageCooldownTicks: readNonNegInt(src.gridOutageCooldownTicks, 0),
    tariffPeriod,
    tariffMultiplier,
    temperatureC,
    thermalState,
    thermalShutdownActive,
    heatOutputUnits: readNonNegNumber(
      src.heatOutputUnits,
      defaults.heatOutputUnits,
    ),
    coolingCapacityUnits: readNonNegNumber(
      src.coolingCapacityUnits,
      defaults.coolingCapacityUnits,
    ),
    hasColdAisleContainment: readBoolean(
      src.hasColdAisleContainment,
      derivedColdAisleContainment,
    ),
    emergencyVentRemainingTicks: readNonNegInt(
      src.emergencyVentRemainingTicks,
      defaults.emergencyVentRemainingTicks,
    ),
    tempWarningLogged: readBoolean(
      src.tempWarningLogged,
      defaults.tempWarningLogged,
    ),
  };
}

function deserializeTraffic(
  raw: unknown,
  defaults: TrafficState,
): TrafficState {
  const src = isRecord(raw) ? raw : {};
  return {
    baseRps: readNonNegNumber(src.baseRps, defaults.baseRps),
    contractDemandRps: readNonNegNumber(
      src.contractDemandRps,
      defaults.contractDemandRps,
    ),
    slaTrafficMultiplier: readClampedNumber(
      src.slaTrafficMultiplier,
      defaults.slaTrafficMultiplier,
      SLA_CONFIG.minTrafficMultiplier,
      SLA_CONFIG.maxTrafficMultiplier,
    ),
    incomingRps: readNonNegNumber(src.incomingRps, defaults.incomingRps),
    perimeterCapacityRps: readNonNegNumber(
      src.perimeterCapacityRps,
      defaults.perimeterCapacityRps,
    ),
    switchCapacityRps: readNonNegNumber(
      src.switchCapacityRps,
      defaults.switchCapacityRps,
    ),
    routedRps: readNonNegNumber(src.routedRps, defaults.routedRps),
    networkDroppedRps: readNonNegNumber(
      src.networkDroppedRps,
      defaults.networkDroppedRps,
    ),
    effectiveComputeRps: readNonNegNumber(
      src.effectiveComputeRps,
      defaults.effectiveComputeRps,
    ),
    servedRps: readNonNegNumber(src.servedRps, defaults.servedRps),
    droppedRps: readNonNegNumber(src.droppedRps, defaults.droppedRps),
    tickAvailability: readClampedNumber(
      src.tickAvailability,
      defaults.tickAvailability,
      0,
      1,
    ),
    rateLimitRemainingTicks: readNonNegInt(
      src.rateLimitRemainingTicks,
      defaults.rateLimitRemainingTicks,
    ),
    rateLimitUsedInCycle: readBoolean(
      src.rateLimitUsedInCycle,
      defaults.rateLimitUsedInCycle,
    ),
  };
}

function deserializeTrafficMetrics(
  raw: unknown,
  traffic: TrafficState,
  defaults: TrafficMetrics,
): TrafficMetrics {
  const src = isRecord(raw) ? raw : {};
  const bottleneck =
    typeof src.bottleneck === 'string' &&
    VALID_TRAFFIC_BOTTLENECKS.has(src.bottleneck as TrafficBottleneck)
      ? (src.bottleneck as TrafficBottleneck)
      : defaults.bottleneck;

  return {
    baseDemandRps: readNonNegNumber(src.baseDemandRps, traffic.baseRps),
    reputationMultiplier: readNonNegNumber(
      src.reputationMultiplier,
      defaults.reputationMultiplier,
    ),
    incomingDemandRps: readNonNegNumber(
      src.incomingDemandRps,
      traffic.incomingRps,
    ),
    totalEdgeCapacityRps: readNonNegNumber(
      src.totalEdgeCapacityRps,
      traffic.perimeterCapacityRps,
    ),
    trafficEnteringCpdRps: readNonNegNumber(
      src.trafficEnteringCpdRps,
      traffic.routedRps,
    ),
    totalComputeCapacityRps: readNonNegNumber(
      src.totalComputeCapacityRps,
      traffic.effectiveComputeRps,
    ),
    servedRps: readNonNegNumber(src.servedRps, traffic.servedRps),
    droppedRps: readNonNegNumber(src.droppedRps, traffic.droppedRps),
    bottleneck,
  };
}

function deserializeEconomy(
  raw: unknown,
  defaults: EconomyState,
  computedEnergyCostPerTick: number,
  computedGridFixedCostPerTick: number,
): EconomyState {
  const src = isRecord(raw) ? raw : {};
  const lastTickElectricity = readNonNegNumber(
    src.lastTickElectricity,
    defaults.lastTickElectricity,
  );
  const lastTickGridFixedCost = readNonNegNumber(
    src.lastTickGridFixedCost,
    computedGridFixedCostPerTick,
  );
  const lastTickVariableElectricity = readNonNegNumber(
    src.lastTickVariableElectricity,
    Math.max(0, lastTickElectricity - lastTickGridFixedCost),
  );
  return {
    lastTickRevenue: readFiniteNumber(
      src.lastTickRevenue,
      defaults.lastTickRevenue,
    ),
    lastTickContractRevenue: readNonNegNumber(
      src.lastTickContractRevenue,
      defaults.lastTickContractRevenue,
    ),
    lastTickContractBonuses: readNonNegNumber(
      src.lastTickContractBonuses,
      defaults.lastTickContractBonuses,
    ),
    lastTickContractPenalties: readNonNegNumber(
      src.lastTickContractPenalties,
      defaults.lastTickContractPenalties,
    ),
    lastTickMaintenance: readNonNegNumber(
      src.lastTickMaintenance,
      defaults.lastTickMaintenance,
    ),
    lastTickElectricity,
    lastTickVariableElectricity,
    lastTickGridFixedCost,
    lastTickCrewSalaries: readNonNegNumber(
      src.lastTickCrewSalaries,
      defaults.lastTickCrewSalaries,
    ),
    energyCostPerTick: readNonNegNumber(
      src.energyCostPerTick,
      lastTickElectricity > 0 ? lastTickElectricity : computedEnergyCostPerTick,
    ),
    lastTickOpex: readNonNegNumber(src.lastTickOpex, defaults.lastTickOpex),
    lastTickNetIncome: readFiniteNumber(
      src.lastTickNetIncome,
      defaults.lastTickNetIncome,
    ),
    cycleRevenue: readFiniteNumber(src.cycleRevenue, defaults.cycleRevenue),
    billingCycleCount: readNonNegInt(
      src.billingCycleCount,
      defaults.billingCycleCount,
    ),
    overdraftTicks: readNonNegInt(src.overdraftTicks, defaults.overdraftTicks),
    activeLoanBalance: readNonNegNumber(
      src.activeLoanBalance,
      defaults.activeLoanBalance,
    ),
    restructuringBoostRemainingTicks: readNonNegInt(
      src.restructuringBoostRemainingTicks,
      defaults.restructuringBoostRemainingTicks,
    ),
    bailoutCount: readNonNegInt(src.bailoutCount, defaults.bailoutCount),
    totalRevenueEarned: readFiniteNumber(
      src.totalRevenueEarned,
      defaults.totalRevenueEarned,
    ),
    totalOpexSpent: readNonNegNumber(
      src.totalOpexSpent,
      defaults.totalOpexSpent,
    ),
    totalCapexSpent: readNonNegNumber(
      src.totalCapexSpent,
      defaults.totalCapexSpent,
    ),
  };
}

function deserializeSla(raw: unknown, defaults: SlaState): SlaState {
  const src = isRecord(raw) ? raw : {};
  const lastCycleTier =
    src.lastCycleTier === null
      ? null
      : typeof src.lastCycleTier === 'string' &&
          VALID_SLA_TIERS.has(src.lastCycleTier as SlaTierId)
        ? (src.lastCycleTier as SlaTierId)
        : defaults.lastCycleTier;

  const availabilityHistory = Array.isArray(src.availabilityHistory)
    ? src.availabilityHistory
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
        .map((v) => Math.max(0, Math.min(1, v)))
    : defaults.availabilityHistory;

  return {
    rollingSla: readClampedNumber(src.rollingSla, defaults.rollingSla, 0, 1),
    globalUptime: readClampedNumber(
      src.globalUptime,
      defaults.globalUptime,
      0,
      1,
    ),
    reputation: readClampedNumber(
      src.reputation,
      defaults.reputation,
      SLA_CONFIG.minReputation,
      SLA_CONFIG.maxReputation,
    ),
    trafficMultiplier: readClampedNumber(
      src.trafficMultiplier,
      defaults.trafficMultiplier,
      SLA_CONFIG.minTrafficMultiplier,
      SLA_CONFIG.maxTrafficMultiplier,
    ),
    lastCycleTier,
    availabilityHistory,
    totalAvailabilitySum: readNonNegNumber(
      src.totalAvailabilitySum,
      defaults.totalAvailabilitySum,
    ),
    totalTicksSimulated: readNonNegInt(
      src.totalTicksSimulated,
      defaults.totalTicksSimulated,
    ),
  };
}

function deserializeEra2Progress(
  raw: unknown,
  defaults: Era2ProgressState,
): Era2ProgressState {
  const src = isRecord(raw) ? raw : {};
  const servedRpsHistory = Array.isArray(src.servedRpsHistory)
    ? src.servedRpsHistory
        .filter(
          (v): v is number =>
            typeof v === 'number' && Number.isFinite(v) && v >= 0,
        )
    : defaults.servedRpsHistory;

  return {
    rollingServedRps: readNonNegNumber(
      src.rollingServedRps,
      defaults.rollingServedRps,
    ),
    servedRpsHistory,
    sustainedRpsTicks: readNonNegInt(
      src.sustainedRpsTicks,
      defaults.sustainedRpsTicks,
    ),
    sustainedRpsMet: readBoolean(src.sustainedRpsMet, defaults.sustainedRpsMet),
    slaMet: readBoolean(src.slaMet, defaults.slaMet),
    reputationMet: readBoolean(src.reputationMet, defaults.reputationMet),
    budgetMet: readBoolean(src.budgetMet, defaults.budgetMet),
    capstonePrereqsMet: readBoolean(
      src.capstonePrereqsMet,
      defaults.capstonePrereqsMet,
    ),
    capstoneCompleted: readBoolean(
      src.capstoneCompleted,
      defaults.capstoneCompleted,
    ),
  };
}

function deserializeLogs(
  raw: unknown,
  defaults: readonly LogEntry[],
  maxLogEntries: number,
): readonly LogEntry[] {
  if (!Array.isArray(raw)) {
    return defaults;
  }

  const sanitized: LogEntry[] = [];
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (!isRecord(entry)) continue;
    const level =
      typeof entry.level === 'string' &&
      VALID_LOG_LEVELS.has(entry.level as LogLevel)
        ? (entry.level as LogLevel)
        : 'INFO';
    const message = readString(entry.message, '');
    if (message.length === 0) continue;

    sanitized.push({
      id: readPositiveInt(entry.id, i + 1),
      tick: readNonNegInt(entry.tick, 0),
      level,
      source: readString(entry.source, 'system'),
      message,
    });
  }

  if (sanitized.length > maxLogEntries) {
    return sanitized.slice(sanitized.length - maxLogEntries);
  }
  return sanitized;
}

function deserializeFeedback(raw: unknown): readonly MaintenanceFeedback[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const sanitized: MaintenanceFeedback[] = [];
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (!isRecord(entry)) continue;
    const targetKind =
      typeof entry.targetKind === 'string' &&
      VALID_FEEDBACK_TARGETS.has(entry.targetKind as 'hardware' | 'desk' | 'room')
        ? (entry.targetKind as 'hardware' | 'desk' | 'room')
        : 'room';
    const tone =
      typeof entry.tone === 'string' &&
      VALID_FEEDBACK_TONES.has(entry.tone as FeedbackTone)
        ? (entry.tone as FeedbackTone)
        : 'info';
    const text = readString(entry.text, '');
    if (text.length === 0) continue;

    sanitized.push({
      id: readPositiveInt(entry.id, i + 1),
      tick: readNonNegInt(entry.tick, 0),
      targetKind,
      targetHardwareId: readNullableString(entry.targetHardwareId, null),
      text,
      tone,
    });
  }
  return sanitized;
}

function deserializeLastActionResult(raw: unknown): ActionResult | null {
  if (!isRecord(raw)) return null;
  if (
    typeof raw.actionType !== 'string' ||
    !VALID_ACTION_TYPES.has(raw.actionType as GameAction['type'])
  ) {
    return null;
  }

  const base: ActionResult = {
    accepted: readBoolean(raw.accepted, false),
    actionType: raw.actionType as GameAction['type'],
    tick: readNonNegInt(raw.tick, 0),
    ...(typeof raw.reason === 'string' ? { reason: raw.reason } : {}),
    ...(typeof raw.terminalOutput === 'string'
      ? { terminalOutput: raw.terminalOutput }
      : {}),
  };
  return base;
}

const INCIDENT_DERIVED_STATUSES = new Set<HardwareStatus>([
  'OFFLINE_BROKEN',
  'OFFLINE_FAULT',
  'DISK_FULL',
  'HUNG',
  'NETWORK_ISOLATED',
  'THERMAL_THROTTLED',
]);

/**
 * Serializes a GameState into a stable, versioned JSON string.
 * Pure TypeScript — zero browser or persistence SDK dependencies.
 */
export function serializeGameState(state: GameState): string {
  return JSON.stringify({
    ...state,
    saveVersion: CURRENT_SAVE_VERSION,
  });
}

function deserializeOnboarding(raw: unknown, tick: number): OnboardingState {
  if (!isRecord(raw)) {
    return createInitialOnboardingState(
      tick > ONBOARDING_VETERAN_MIGRATION_TICK_THRESHOLD,
    );
  }

  const completed = readBoolean(raw.completed, false);
  const skipped = readBoolean(raw.skipped, false);
  const completedStepIds: OnboardingStepId[] = Array.isArray(
    raw.completedStepIds,
  )
    ? Array.from(
        new Set(
          raw.completedStepIds.filter(
            (step): step is OnboardingStepId =>
              typeof step === 'string' &&
              VALID_ONBOARDING_STEPS.has(step as OnboardingStepId),
          ),
        ),
      )
    : [];

  if (completed || skipped) {
    return {
      completed,
      skipped,
      currentStepId: null,
      completedStepIds,
    };
  }

  const rawStep =
    typeof raw.currentStepId === 'string' &&
    VALID_ONBOARDING_STEPS.has(raw.currentStepId as OnboardingStepId)
      ? (raw.currentStepId as OnboardingStepId)
      : null;
  const fallbackStep =
    ONBOARDING_STEP_ORDER.find((id) => !completedStepIds.includes(id)) ?? null;
  const currentStepId =
    rawStep !== null && !completedStepIds.includes(rawStep)
      ? rawStep
      : fallbackStep;

  return {
    completed: currentStepId === null,
    skipped: false,
    currentStepId,
    completedStepIds,
  };
}

function deserializeAchievements(
  raw: unknown,
  fallbackPeakRps: number,
): AchievementsState {
  if (!isRecord(raw)) {
    const base = createInitialAchievementsState();
    return {
      ...base,
      counters: {
        ...base.counters,
        peakServedRps: Math.max(0, Math.round(fallbackPeakRps * 10) / 10),
      },
    };
  }

  const seen = new Set<AchievementId>();
  const unlocked: UnlockedAchievement[] = [];
  if (Array.isArray(raw.unlocked)) {
    for (const entry of raw.unlocked) {
      if (!isRecord(entry) || typeof entry.id !== 'string') continue;
      if (!VALID_ACHIEVEMENT_IDS.has(entry.id as AchievementId)) continue;
      const id = entry.id as AchievementId;
      if (seen.has(id)) continue;
      seen.add(id);
      unlocked.push({
        id,
        unlockedAtTick: readNonNegInt(entry.unlockedAtTick, 0),
      });
    }
  }

  const rawCounters = isRecord(raw.counters) ? raw.counters : {};
  const defaultCounters = createInitialAchievementCounters();
  const consecutiveZeroDowntimeTicks = readNonNegInt(
    rawCounters.consecutiveZeroDowntimeTicks,
    defaultCounters.consecutiveZeroDowntimeTicks,
  );
  const maxConsecutiveZeroDowntimeTicks = Math.max(
    consecutiveZeroDowntimeTicks,
    readNonNegInt(
      rawCounters.maxConsecutiveZeroDowntimeTicks,
      defaultCounters.maxConsecutiveZeroDowntimeTicks,
    ),
  );
  const counters = {
    consecutiveZeroDowntimeTicks,
    maxConsecutiveZeroDowntimeTicks,
    upsOutageTicksSurvived: readNonNegInt(
      rawCounters.upsOutageTicksSurvived,
      defaultCounters.upsOutageTicksSurvived,
    ),
    overclockSafeTicks: readNonNegInt(
      rawCounters.overclockSafeTicks,
      defaultCounters.overclockSafeTicks,
    ),
    survivedExpensiveEnergyTicks: readNonNegInt(
      rawCounters.survivedExpensiveEnergyTicks,
      defaultCounters.survivedExpensiveEnergyTicks,
    ),
    totalIncidentsResolved: readNonNegInt(
      rawCounters.totalIncidentsResolved,
      defaultCounters.totalIncidentsResolved,
    ),
    fintechCompletedCount: readNonNegInt(
      rawCounters.fintechCompletedCount,
      defaultCounters.fintechCompletedCount,
    ),
    peakServedRps: Math.max(
      readNonNegNumber(rawCounters.peakServedRps, fallbackPeakRps),
      0,
    ),
    everLockedOut: readBoolean(
      rawCounters.everLockedOut,
      defaultCounters.everLockedOut,
    ),
  };

  const totalPoints = unlocked.reduce(
    (sum, item) => sum + (ACHIEVEMENTS_BY_ID[item.id]?.points ?? 0),
    0,
  );
  const rawLast =
    typeof raw.lastUnlockedId === 'string' &&
    VALID_ACHIEVEMENT_IDS.has(raw.lastUnlockedId as AchievementId) &&
    seen.has(raw.lastUnlockedId as AchievementId)
      ? (raw.lastUnlockedId as AchievementId)
      : unlocked.length > 0
        ? unlocked[unlocked.length - 1].id
        : null;

  return {
    unlocked,
    counters,
    totalPoints,
    lastUnlockedId: rawLast,
  };
}

function deserializeFinancialCrisis(raw: unknown): FinancialCrisisState {
  if (!isRecord(raw)) {
    return { active: false, triggeredAtTick: null, vcMilestone: null };
  }
  const active = readBoolean(raw.active, false);
  const triggeredAtTick = readNullableNonNegInt(raw.triggeredAtTick, null);
  let vcMilestone: FinancialCrisisState['vcMilestone'] = null;
  if (isRecord(raw.vcMilestone)) {
    const remainingTicks = readNonNegInt(raw.vcMilestone.remainingTicks, 0);
    if (remainingTicks > 0) {
      vcMilestone = {
        remainingTicks,
        targetSla: readClampedNumber(raw.vcMilestone.targetSla, 0.88, 0.5, 1),
        availabilitySum: readNonNegNumber(raw.vcMilestone.availabilitySum, 0),
        availabilitySamples: readNonNegInt(
          raw.vcMilestone.availabilitySamples,
          0,
        ),
      };
    }
  }
  return { active, triggeredAtTick, vcMilestone };
}

function deserializeUpcomingWorldEvent(
  raw: unknown,
): UpcomingWorldEventPreview | null {
  if (!isRecord(raw)) return null;
  if (
    typeof raw.id !== 'string' ||
    !Object.prototype.hasOwnProperty.call(WORLD_EVENTS_BY_ID, raw.id)
  ) {
    return null;
  }
  const def = WORLD_EVENTS_BY_ID[raw.id as WorldEventId];
  return {
    id: def.id,
    headline: readString(raw.headline, def.headline),
    electricityMultiplier: readNonNegNumber(
      raw.electricityMultiplier,
      def.electricityMultiplier,
    ),
    hardwarePriceMultiplier: readNonNegNumber(
      raw.hardwarePriceMultiplier,
      def.hardwarePriceMultiplier,
    ),
    ...(def.trafficMultiplier !== undefined
      ? {
          trafficMultiplier: readNonNegNumber(
            raw.trafficMultiplier,
            def.trafficMultiplier,
          ),
        }
      : {}),
    durationTicks: readPositiveInt(
      raw.durationTicks,
      WORLD_EVENTS_CONFIG.minDurationTicks,
    ),
  };
}

function deserializeAutomation(raw: unknown): AutomationState {
  const defaults = createInitialAutomationState();
  if (!isRecord(raw)) return defaults;

  const enabledSet = new Set<RunbookRuleId>();
  const enabledRuleIds: RunbookRuleId[] = [];
  if (Array.isArray(raw.enabledRuleIds)) {
    for (const item of raw.enabledRuleIds) {
      if (
        typeof item === 'string' &&
        VALID_RUNBOOK_IDS.has(item as RunbookRuleId) &&
        !enabledSet.has(item as RunbookRuleId)
      ) {
        const id = item as RunbookRuleId;
        enabledSet.add(id);
        enabledRuleIds.push(id);
      }
    }
  }

  const orderSeen = new Set<RunbookRuleId>();
  const rulePriorityOrder: RunbookRuleId[] = [];
  if (Array.isArray(raw.rulePriorityOrder)) {
    for (const item of raw.rulePriorityOrder) {
      if (
        typeof item === 'string' &&
        VALID_RUNBOOK_IDS.has(item as RunbookRuleId) &&
        !orderSeen.has(item as RunbookRuleId)
      ) {
        const id = item as RunbookRuleId;
        orderSeen.add(id);
        rulePriorityOrder.push(id);
      }
    }
  }
  for (const id of ALL_RUNBOOK_IDS) {
    if (!orderSeen.has(id)) rulePriorityOrder.push(id);
  }

  const cooldownsByRule: Record<RunbookRuleId, number> = {
    ...defaults.cooldownsByRule,
  };
  if (isRecord(raw.cooldownsByRule)) {
    for (const id of ALL_RUNBOOK_IDS) {
      cooldownsByRule[id] = readNonNegInt(raw.cooldownsByRule[id], 0);
    }
  }

  const executionLog: RunbookExecutionLog[] = [];
  if (Array.isArray(raw.executionLog)) {
    for (const item of raw.executionLog.slice(0, RUNBOOKS_CONFIG.maxLogEntries)) {
      if (!isRecord(item)) continue;
      if (
        typeof item.ruleId !== 'string' ||
        !VALID_RUNBOOK_IDS.has(item.ruleId as RunbookRuleId)
      ) {
        continue;
      }
      const def = RUNBOOKS_BY_ID[item.ruleId as RunbookRuleId];
      executionLog.push({
        tick: readNonNegInt(item.tick, 0),
        ruleId: def.id,
        summary: readString(item.summary, def.actionLabel),
      });
    }
  }

  return {
    enabledRuleIds,
    rulePriorityOrder,
    cooldownsByRule,
    totalAutoExecutions: readNonNegInt(raw.totalAutoExecutions, 0),
    executionLog,
  };
}

function deserializeCrew(raw: unknown): CrewState {
  const defaults = createInitialCrewState();
  if (!isRecord(raw)) return defaults;

  const members: CrewMemberInstance[] = [];
  const seenRoles = new Set<CrewRoleId>();
  if (Array.isArray(raw.members)) {
    for (const item of raw.members) {
      if (!isRecord(item)) continue;
      if (
        typeof item.roleId !== 'string' ||
        !VALID_CREW_ROLE_IDS.has(item.roleId as CrewRoleId)
      ) {
        continue;
      }
      const roleId = item.roleId as CrewRoleId;
      if (seenRoles.has(roleId)) continue;
      seenRoles.add(roleId);
      const def = CREW_ROLES_BY_ID[roleId];
      const shiftMode =
        typeof item.shiftMode === 'string' &&
        VALID_CREW_SHIFT_MODES.has(item.shiftMode as CrewShiftMode)
          ? (item.shiftMode as CrewShiftMode)
          : 'active';
      const activeTaskKind =
        typeof item.activeTaskKind === 'string' &&
        VALID_CREW_TASK_KINDS.has(item.activeTaskKind as CrewTaskKind)
          ? (item.activeTaskKind as CrewTaskKind)
          : null;
      members.push({
        id: readString(item.id, `crew_${roleId}`),
        roleId,
        name: readString(item.name, def.defaultName),
        hiredAtTick: readNonNegInt(item.hiredAtTick, 0),
        shiftMode,
        fatigue: readClampedNumber(item.fatigue, 0, 0, 100),
        onBreakTicks: readNonNegInt(item.onBreakTicks, 0),
        activeTaskKind,
        activeTaskLabel:
          typeof item.activeTaskLabel === 'string' ? item.activeTaskLabel : null,
        taskRemainingTicks: readNonNegInt(item.taskRemainingTicks, 0),
        targetHardwareId:
          typeof item.targetHardwareId === 'string' ? item.targetHardwareId : null,
      });
    }
  }

  return {
    members,
    totalSalariesPaid: readNonNegNumber(raw.totalSalariesPaid, 0),
  };
}

function deserializePostmortemRecord(raw: unknown): PostmortemRecord | null {
  if (!isRecord(raw)) return null;
  if (
    typeof raw.triggerKind !== 'string' ||
    !Object.prototype.hasOwnProperty.call(
      POSTMORTEM_TEMPLATES_BY_TRIGGER,
      raw.triggerKind,
    )
  ) {
    return null;
  }
  const triggerKind = raw.triggerKind as PostmortemTriggerKind;
  const tpl = POSTMORTEM_TEMPLATES_BY_TRIGGER[triggerKind];
  const chosenTakeawayId =
    typeof raw.chosenTakeawayId === 'string' &&
    VALID_POSTMORTEM_TAKEAWAYS.has(raw.chosenTakeawayId as PostmortemTakeawayId)
      ? (raw.chosenTakeawayId as PostmortemTakeawayId)
      : null;
  return {
    id: readString(raw.id, `pm_${triggerKind}_0`),
    triggerKind,
    title: readString(raw.title, tpl.title),
    summary: readString(raw.summary, tpl.summary),
    satiricalQuote: readString(raw.satiricalQuote, tpl.satiricalQuote),
    sourceLabel: readString(raw.sourceLabel, 'CPD'),
    createdAtTick: readNonNegInt(raw.createdAtTick, 0),
    chosenTakeawayId,
  };
}

function deserializePostmortems(raw: unknown): PostmortemsState {
  const defaults = createInitialPostmortemsState();
  if (!isRecord(raw)) return defaults;
  const pending = deserializePostmortemRecord(raw.pending);
  const history: PostmortemRecord[] = [];
  if (Array.isArray(raw.history)) {
    for (const item of raw.history.slice(0, POSTMORTEM_CONFIG.maxHistoryEntries)) {
      const rec = deserializePostmortemRecord(item);
      if (rec) history.push(rec);
    }
  }
  return {
    pending,
    history,
    resilienceBonus: readClampedNumber(
      raw.resilienceBonus,
      0,
      0,
      POSTMORTEM_CONFIG.maxResilienceBonus,
    ),
    lastGeneratedAtTick: readNullableNonNegInt(raw.lastGeneratedAtTick, null),
  };
}

const VALID_SPRINT_OKR_IDS = new Set<SprintOkrId>(ALL_SPRINT_OKR_IDS);

function deserializeOkrs(raw: unknown, currentEra: EraId, tick: number) {
  if (!isRecord(raw)) {
    return createInitialOkrsState(currentEra, tick);
  }
  const completedIds: SprintOkrId[] = [];
  if (Array.isArray(raw.completedIds)) {
    for (const id of raw.completedIds) {
      if (
        typeof id === 'string' &&
        VALID_SPRINT_OKR_IDS.has(id as SprintOkrId) &&
        !completedIds.includes(id as SprintOkrId)
      ) {
        completedIds.push(id as SprintOkrId);
      }
    }
  }
  let activeOkr = createInitialOkrsState(currentEra, tick).activeOkr;
  if (raw.activeOkr === null) {
    activeOkr = null;
  } else if (
    isRecord(raw.activeOkr) &&
    typeof raw.activeOkr.okrId === 'string' &&
    VALID_SPRINT_OKR_IDS.has(raw.activeOkr.okrId as SprintOkrId)
  ) {
    const def = SPRINT_OKRS_BY_ID[raw.activeOkr.okrId as SprintOkrId];
    const target = readPositiveInt(raw.activeOkr.target, def.target);
    const progress = readClampedNumber(raw.activeOkr.progress, 0, 0, target);
    activeOkr = {
      okrId: def.id,
      progress,
      target,
      completed: readBoolean(raw.activeOkr.completed, progress >= target),
      startedAtTick: readNonNegInt(raw.activeOkr.startedAtTick, tick),
      baselineValue: readNonNegNumber(raw.activeOkr.baselineValue, 0),
    };
  }
  return {
    activeOkr,
    completedCount: readNonNegInt(raw.completedCount, completedIds.length),
    completedIds,
  };
}

function deserializePrestige(raw: unknown) {
  if (!isRecord(raw)) {
    return { campusCount: 0, totalLifetimeErasCompleted: 0 };
  }
  return {
    campusCount: readNonNegInt(raw.campusCount, 0),
    totalLifetimeErasCompleted: readNonNegInt(
      raw.totalLifetimeErasCompleted,
      0,
    ),
  };
}

function deserializeOfflineHandover(raw: unknown) {
  if (!isRecord(raw)) {
    return createInitialOfflineHandoverState();
  }
  let pendingReport = null;
  if (isRecord(raw.pendingReport)) {
    pendingReport = {
      elapsedSeconds: readNonNegInt(raw.pendingReport.elapsedSeconds, 0),
      shiftTicks: readNonNegInt(raw.pendingReport.shiftTicks, 0),
      efficiencyRatio: readClampedNumber(
        raw.pendingReport.efficiencyRatio,
        0.45,
        0,
        1,
      ),
      moneyEarned: readNonNegNumber(raw.pendingReport.moneyEarned, 0),
      researchTicksAdvanced: readNonNegInt(
        raw.pendingReport.researchTicksAdvanced,
        0,
      ),
      completedTechName: readNullableString(
        raw.pendingReport.completedTechName,
        null,
      ),
      incidentsPrevented: readNonNegInt(
        raw.pendingReport.incidentsPrevented,
        0,
      ),
    };
  }
  return {
    pendingReport,
    totalClaimedCount: readNonNegInt(raw.totalClaimedCount, 0),
    totalOfflineEarned: readNonNegNumber(raw.totalOfflineEarned, 0),
  };
}

/**
 * Runs explicit step-by-step schema migrations from legacy saveVersion (v0..v11) up to CURRENT_SAVE_VERSION (v12).
 */
function migrateRawSaveToCurrent(
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const version = readNonNegInt(raw.saveVersion, 0);
  if (version >= CURRENT_SAVE_VERSION) {
    return raw;
  }

  let migrated: Record<string, unknown> = { ...raw };

  // v0..v9 -> v10: add difficulty profile ('standard'), saveEpoch, autoLoadSheddingEnabled,
  // autoInstallQueueActive, financialCrisis, and upcomingWorldEvent without losing any progress.
  if (version < 10) {
    const rawRoom = isRecord(migrated.room) ? { ...migrated.room } : {};
    if (typeof rawRoom.autoLoadSheddingEnabled !== 'boolean') {
      rawRoom.autoLoadSheddingEnabled = true;
    }
    migrated = {
      ...migrated,
      difficulty:
        typeof migrated.difficulty === 'string' &&
        VALID_DIFFICULTIES.has(migrated.difficulty as DifficultyId)
          ? migrated.difficulty
          : DEFAULT_DIFFICULTY_ID,
      saveEpoch: readPositiveInt(migrated.saveEpoch, 1),
      autoInstallQueueActive: readBoolean(migrated.autoInstallQueueActive, false),
      room: rawRoom,
      financialCrisis: isRecord(migrated.financialCrisis)
        ? migrated.financialCrisis
        : { active: false, triggeredAtTick: null, vcMilestone: null },
      upcomingWorldEvent: migrated.upcomingWorldEvent ?? null,
      saveVersion: 10,
    };
  }

  // v10 -> v11: add IF-THEN Runbooks (automation), DevOps Crew (crew),
  // Blameless Postmortems (postmortems), economy.lastTickCrewSalaries, and contracts.clientTrust.
  if (version < 11) {
    const rawEconomy = isRecord(migrated.economy) ? { ...migrated.economy } : {};
    if (typeof rawEconomy.lastTickCrewSalaries !== 'number') {
      rawEconomy.lastTickCrewSalaries = 0;
    }
    const rawContracts = isRecord(migrated.contracts)
      ? { ...migrated.contracts }
      : {};
    if (!isRecord(rawContracts.clientTrust)) {
      rawContracts.clientTrust = {};
    }
    migrated = {
      ...migrated,
      economy: rawEconomy,
      contracts: rawContracts,
      automation: isRecord(migrated.automation)
        ? migrated.automation
        : createInitialAutomationState(),
      crew: isRecord(migrated.crew) ? migrated.crew : createInitialCrewState(),
      postmortems: isRecord(migrated.postmortems)
        ? migrated.postmortems
        : createInitialPostmortemsState(),
      saveVersion: 11,
    };
  }

  // v11 -> v12: add Sprint OKRs (okrs), Prestige (prestige), and Offline Shift Handover (offlineHandover).
  if (version < 12) {
    const era =
      typeof migrated.currentEra === 'number' &&
      migrated.currentEra >= 1 &&
      migrated.currentEra <= 4
        ? (Math.floor(migrated.currentEra) as EraId)
        : 1;
    const tick = readNonNegInt(migrated.tick, 0);
    migrated = {
      ...migrated,
      okrs: isRecord(migrated.okrs)
        ? migrated.okrs
        : createInitialOkrsState(era, tick),
      prestige: isRecord(migrated.prestige)
        ? migrated.prestige
        : { campusCount: 0, totalLifetimeErasCompleted: 0 },
      offlineHandover: isRecord(migrated.offlineHandover)
        ? migrated.offlineHandover
        : createInitialOfflineHandoverState(),
      saveVersion: 12,
    };
  }

  // v12 -> v13: migrate legacy roomExpansionLevel (0..3) to modular unlockedWings.
  if (version < 13) {
    const rawRoom = isRecord(migrated.room) ? { ...migrated.room } : {};
    if (!Array.isArray(rawRoom.unlockedWings)) {
      const legacyLevel =
        typeof rawRoom.roomExpansionLevel === 'number' &&
        VALID_ROOM_EXPANSION_LEVELS.has(
          rawRoom.roomExpansionLevel as RoomExpansionLevel,
        )
          ? (rawRoom.roomExpansionLevel as RoomExpansionLevel)
          : 0;
      rawRoom.unlockedWings = CANONICAL_WING_UNLOCK_ORDER.slice(
        0,
        legacyLevel + 1,
      );
    }
    migrated = {
      ...migrated,
      room: rawRoom,
      saveVersion: 13,
    };
  }

  // v13 -> v14: upgrade all legacy 5U rack cabinets to 10U (1U ToR + 9U payload), preserving all installed servers.
  if (version < 14) {
    const rawRacks = Array.isArray(migrated.racks)
      ? migrated.racks.map((r) => {
          if (!isRecord(r)) return r;
          const nextName =
            typeof r.name === 'string' ? r.name.replace('(5U)', '(10U)') : r.name;
          return {
            ...r,
            name: nextName,
            totalU: Math.max(10, readPositiveInt(r.totalU, 10)),
            torCapacityU: Math.max(1, readNonNegInt(r.torCapacityU, 1)),
            payloadCapacityU: Math.max(9, readNonNegInt(r.payloadCapacityU, 9)),
          };
        })
      : migrated.racks;
    migrated = {
      ...migrated,
      racks: rawRacks,
      saveVersion: 14,
    };
  }

  return migrated;
}

/**
 * Safely validates and hydrates a serialized GameState (JSON string or parsed object).
 * Runs explicit versioned migrations (v0..CURRENT_SAVE_VERSION) and applies safe defaults
 * from createInitialState() for any missing or corrupted fields so saves never crash or lose progress.
 */
export function deserializeGameState(raw: unknown): GameState {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      return createInitialState();
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return createInitialState();
    }
  }

  if (!isRecord(parsed)) {
    return createInitialState();
  }

  const migrated = migrateRawSaveToCurrent(parsed);
  const defaults = createInitialState();

  const saveEpoch = readPositiveInt(migrated.saveEpoch, defaults.saveEpoch);
  const difficulty: DifficultyId =
    typeof migrated.difficulty === 'string' &&
    VALID_DIFFICULTIES.has(migrated.difficulty as DifficultyId)
      ? (migrated.difficulty as DifficultyId)
      : defaults.difficulty;
  const autoInstallQueueActive = readBoolean(
    migrated.autoInstallQueueActive,
    defaults.autoInstallQueueActive,
  );
  const tick = readNonNegInt(migrated.tick, defaults.tick);
  const rawEra =
    typeof migrated.currentEra === 'number' &&
    VALID_ERAS.has(migrated.currentEra as EraId)
      ? (migrated.currentEra as EraId)
      : defaults.currentEra;
  const rawStatus =
    typeof migrated.status === 'string' &&
    VALID_GAME_STATUSES.has(migrated.status as GameStatus)
      ? (migrated.status as GameStatus)
      : defaults.status;

  // Migrate legacy v0..v6 saves frozen in 'era_2_unlocked' into active Era 2 continuous play
  const isLegacyEra2Frozen = rawStatus === 'era_2_unlocked';
  const currentEra: EraId = isLegacyEra2Frozen
    ? (Math.max(rawEra, 2) as EraId)
    : rawEra;
  const status: GameStatus = isLegacyEra2Frozen ? 'running' : rawStatus;

  const gameOverReason: GameOverReason | null =
    migrated.gameOverReason === 'bankruptcy' ? 'bankruptcy' : null;
  const speed =
    typeof migrated.speed === 'number' &&
    VALID_SPEEDS.has(migrated.speed as SimulationSpeed)
      ? (migrated.speed as SimulationSpeed)
      : defaults.speed;
  const money = readFiniteNumber(migrated.money, defaults.money);
  const rngState = readFiniteNumber(migrated.rngState, defaults.rngState) | 0;
  const maxLogEntries = readPositiveInt(
    migrated.maxLogEntries,
    defaults.maxLogEntries,
  );
  const nextEntitySeq = readPositiveInt(
    migrated.nextEntitySeq,
    defaults.nextEntitySeq,
  );
  const nextLogId = readPositiveInt(migrated.nextLogId, defaults.nextLogId);
  const nextFeedbackId = readPositiveInt(
    migrated.nextFeedbackId,
    defaults.nextFeedbackId,
  );

  const rawRacks = deserializeRacks(migrated.racks, defaults.racks);
  const rawHardware = deserializeHardware(migrated.hardware, defaults.hardware);
  const pendingDeliveries = deserializePendingDeliveries(
    migrated.pendingDeliveries,
  );
  const rawRoomRecord = isRecord(migrated.room) ? migrated.room : {};
  const rawTempC = Math.max(
    THERMAL_CONFIG.ambientTempC,
    readFiniteNumber(rawRoomRecord.temperatureC, defaults.room.temperatureC),
  );
  const activeIncidents = deserializeActiveIncidents(
    migrated.activeIncidents,
    rawTempC,
  ).filter(
    (inc) =>
      inc.targetHardwareId === null ||
      rawHardware.some((hw) => hw.id === inc.targetHardwareId),
  );
  const incidentCooldowns = deserializeIncidentCooldowns(
    migrated.incidentCooldowns,
    defaults.incidentCooldowns,
  );
  const globalIncidentCooldownTicks = readNonNegInt(
    migrated.globalIncidentCooldownTicks,
    defaults.globalIncidentCooldownTicks,
  );

  const rawResearch = isRecord(migrated.research) ? migrated.research : {};
  const completedTechIds: TechId[] = Array.isArray(rawResearch.completedTechIds)
    ? Array.from(
        new Set(rawResearch.completedTechIds.filter((t): t is TechId => isTechId(t))),
      )
    : [...defaults.research.completedTechIds];
  const activeResearch = deserializeActiveResearch(rawResearch.activeResearch);

  const rawThermalShutdown = readBoolean(
    rawRoomRecord.thermalShutdownActive,
    defaults.room.thermalShutdownActive,
  );
  const rawBreakerTripped = readBoolean(rawRoomRecord.isBreakerTripped, false);
  const rawThermalBand = getThermalBand(rawTempC, rawThermalShutdown);
  const rawIsThrottling =
    !rawThermalShutdown && rawThermalBand.id === 'throttling';

  const hardware = rawHardware.map((unit) =>
    INCIDENT_DERIVED_STATUSES.has(unit.status)
      ? {
          ...unit,
          status: deriveHardwareStatus(
            unit,
            activeIncidents,
            rawThermalShutdown,
            rawIsThrottling,
            rawBreakerTripped,
          ),
        }
      : unit,
  );

  const activeWorldEvent = deserializeActiveWorldEvent(
    migrated.activeWorldEvent,
    createInitialWorldEvent(),
  );
  const upcomingWorldEvent = deserializeUpcomingWorldEvent(
    migrated.upcomingWorldEvent,
  );
  const worldEventHistory = deserializeWorldEventHistory(
    migrated.worldEventHistory,
  );

  const racks = syncRacksUsage(rawRacks, hardware, pendingDeliveries);
  const modifiers = getDerivedModifiers(completedTechIds);
  const derivedMinRoomTier = Math.max(
    currentEra,
    modifiers.minRoomTier,
  ) as RoomTier;
  const hasExplicitRoomGridTier = isGridTierId(rawRoomRecord.gridTierId);
  const rawGridTierId: GridTierId = isGridTierId(rawRoomRecord.gridTierId)
    ? rawRoomRecord.gridTierId
    : POWER_CONFIG.initialGridTierId;
  const computedUsage = computeRoomResourceUsage(
    hardware,
    pendingDeliveries,
    modifiers,
    activeIncidents,
    racks,
    {
      temperatureC: rawTempC,
      roomEcoModeActive: readBoolean(rawRoomRecord.ecoModeActive, false),
      gridTierId: rawGridTierId,
      tariffMultiplier: readNonNegNumber(
        rawRoomRecord.tariffMultiplier,
        activeWorldEvent.electricityMultiplier,
      ),
      isBreakerTripped: rawBreakerTripped,
    },
  );

  const engineer = deserializeEngineer(migrated.engineer, defaults.engineer);
  const derivedColdAisleContainment =
    typeof migrated.hasColdAisleContainment === 'boolean'
      ? migrated.hasColdAisleContainment
      : modifiers.coldAisleContainmentUnlocked;
  const roomHardwareCounts = {
    racksCount: racks.length,
    floorTowersCount:
      hardware.filter((u) => u.hardwareId === 'hw_tower_recycled').length +
      pendingDeliveries.filter((d) => d.hardwareId === 'hw_tower_recycled')
        .length,
    coolingCount:
      hardware.filter((u) => u.category === 'cooling').length +
      pendingDeliveries.filter(
        (d) => HARDWARE_BY_ID[d.hardwareId].category === 'cooling',
      ).length,
    floorUpsCount:
      hardware.filter(
        (u) => HARDWARE_BY_ID[u.hardwareId].mountType === 'power_zone',
      ).length +
      pendingDeliveries.filter(
        (d) => HARDWARE_BY_ID[d.hardwareId].mountType === 'power_zone',
      ).length,
    firewallsCount:
      hardware.filter((u) => u.hardwareId === 'hw_firewall_edge').length +
      pendingDeliveries.filter((d) => d.hardwareId === 'hw_firewall_edge')
        .length,
  };
  const minRequiredExpansion =
    computeMinimumRoomExpansionLevel(roomHardwareCounts);
  const rawMigratedWings = Array.isArray(rawRoomRecord.unlockedWings)
    ? (rawRoomRecord.unlockedWings as readonly RoomWingId[])
    : null;
  const minRequiredWings = computeMinimumUnlockedWings(
    roomHardwareCounts,
    rawMigratedWings,
  );
  const room = deserializeRoom(
    migrated.room,
    defaults.room,
    computedUsage,
    modifiers.maxPowerWatts,
    modifiers.powerZoneUnlocked,
    derivedColdAisleContainment,
    activeWorldEvent.electricityMultiplier,
    derivedMinRoomTier,
    minRequiredExpansion,
    minRequiredWings,
  );
  const traffic = deserializeTraffic(migrated.traffic, defaults.traffic);
  const trafficMetrics = deserializeTrafficMetrics(
    migrated.trafficMetrics,
    traffic,
    defaults.trafficMetrics,
  );
  const economy = deserializeEconomy(
    migrated.economy,
    defaults.economy,
    computedUsage.energyCostPerTick,
    room.gridFixedCostPerTick,
  );
  const financialCrisis = deserializeFinancialCrisis(migrated.financialCrisis);
  const sla = deserializeSla(migrated.sla, defaults.sla);
  const contracts = deserializeContracts(
    migrated.contracts,
    defaults.contracts,
    tick,
  );
  const telemetryHistory = deserializeTelemetryHistory(
    migrated.telemetryHistory,
  );
  const era2Progress = deserializeEra2Progress(
    migrated.era2Progress,
    defaults.era2Progress,
  );
  const eraProgress = computeEraProgress({
    currentEra,
    rollingServedRps: era2Progress.rollingServedRps,
    sustainedRpsTicks: era2Progress.sustainedRpsTicks,
    rollingSla: sla.rollingSla,
    reputation: sla.reputation,
    money,
    completedTechIds,
  });
  const onboarding = deserializeOnboarding(migrated.onboarding, tick);
  const achievements = deserializeAchievements(
    migrated.achievements,
    traffic.servedRps,
  );
  const logs = deserializeLogs(migrated.logs, defaults.logs, maxLogEntries);
  const recentFeedback = deserializeFeedback(migrated.recentFeedback);
  const lastActionResult = deserializeLastActionResult(
    migrated.lastActionResult,
  );

  return {
    saveVersion: CURRENT_SAVE_VERSION,
    saveEpoch,
    difficulty,
    tick,
    currentEra,
    status,
    gameOverReason,
    speed,
    money,
    totalPowerWatts: readNonNegNumber(
      migrated.totalPowerWatts,
      room.currentPowerWatts,
    ),
    maxPowerWatts: hasExplicitRoomGridTier
      ? readPositiveInt(migrated.maxPowerWatts, room.maxPowerWatts)
      : room.maxPowerWatts,
    energyCostPerTick: readNonNegNumber(
      migrated.energyCostPerTick,
      economy.energyCostPerTick,
    ),
    rngState,
    nextEntitySeq,
    nextLogId,
    maxLogEntries,
    nextFeedbackId,
    autoInstallQueueActive,
    racks,
    hardware,
    pendingDeliveries,
    activeIncidents,
    incidentCooldowns,
    globalIncidentCooldownTicks,
    engineer,
    room,
    traffic,
    trafficMetrics,
    economy,
    financialCrisis,
    sla,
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
    achievements,
    automation: deserializeAutomation(migrated.automation),
    crew: deserializeCrew(migrated.crew),
    postmortems: deserializePostmortems(migrated.postmortems),
    okrs: deserializeOkrs(migrated.okrs, currentEra, tick),
    prestige: deserializePrestige(migrated.prestige),
    offlineHandover: deserializeOfflineHandover(migrated.offlineHandover),
    logs,
    recentFeedback,
    lastActionResult,
  };
}
