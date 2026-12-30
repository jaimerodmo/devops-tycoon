import type {
  AchievementId,
  BailoutOptionId,
  BurnoutStateId,
  ContractArchetype,
  ContractTemplateId,
  CrewRoleId,
  CrewShiftMode,
  DiagnosticCommand,
  DifficultyId,
  ElectricityTariffPeriod,
  EraId,
  GridTierId,
  HardwareCategory,
  HardwareId,
  IacBlueprintPresetId,
  IncidentFixType,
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
  WorldEventIllustrationKey,
} from '../data/index.ts';

export type {
  BailoutOptionId,
  CrewRoleId,
  CrewShiftMode,
  DiagnosticCommand,
  DifficultyId,
  IacBlueprintPresetId,
  IncidentFixType,
  IncidentRootCause,
  PostmortemTakeawayId,
  PostmortemTriggerKind,
  RunbookRuleId,
  SprintOkrId,
};

/**
 * Deterministic pseudo-random number generator function returning a float in [0, 1).
 */
export type Rng = () => number;

/**
 * High-level lifecycle status of the game simulation.
 * Note: 'era_2_unlocked' is kept strictly for legacy v0-v6 save compatibility;
 * Phase 1 transitions Eras continuously while keeping status === 'running'.
 */
export type GameStatus = 'running' | 'paused' | 'game_over' | 'era_2_unlocked';

/**
 * Supported simulation speed multipliers aligned with SIMULATION_CONFIG.speedMultipliers.
 */
export type SimulationSpeed = 0 | 1 | 2 | 4;

/**
 * Reasons the simulation can end in game_over.
 * Low SLA and low reputation shrink demand and revenue organically rather than ending the run directly.
 */
export type GameOverReason = 'bankruptcy';

/**
 * Operational lifecycle status of an installed or arriving hardware unit.
 */
export type HardwareStatus =
  | 'AWAITING_INSTALL'
  | 'INSTALLING'
  | 'ONLINE'
  | 'DEGRADED'
  | 'THERMAL_THROTTLED'
  | 'THERMAL_SHUTDOWN'
  | 'DISK_FULL'
  | 'OFFLINE_BROKEN'
  | 'OFFLINE_FAULT'
  | 'NETWORK_ISOLATED'
  | 'HUNG'
  | 'REBOOTING'
  | 'OFFLINE_MANUAL'
  | 'POWER_OUTAGE';

/**
 * A structured 5U physical rack cabinet placed on a CPD floor slot:
 * - Top 1U reserved exclusively for a Top-of-Rack (ToR) Switch
 * - Lower 4U payload bays for 1U/2U compute servers or a 2U rackmount UPS
 */
export interface RackCabinetInstance {
  readonly id: string;
  readonly cabinetId: RackCabinetId;
  readonly name: string;
  readonly totalU: number;
  readonly usedU: number;
  readonly freeU: number;
  readonly torCapacityU: number;
  readonly torUsedU: number;
  readonly torFreeU: number;
  readonly torSwitchId: string | null;
  readonly hasOperationalTor: boolean;
  readonly payloadCapacityU: number;
  readonly payloadUsedU: number;
  readonly payloadFreeU: number;
  readonly installedHardwareIds: readonly string[];
  readonly purchasedAtTick: number;
  readonly ecoModeActive: boolean;
}

/**
 * A physical hardware item present in the server room (compute, network, cooling, or power).
 */
export interface HardwareInstance {
  readonly id: string;
  readonly hardwareId: HardwareId;
  readonly category: HardwareCategory;
  readonly rackId: string | null;
  readonly hostname: string;
  readonly status: HardwareStatus;
  readonly purchasedAtTick: number;
  readonly installedAtTick: number | null;
  readonly uptimeTicks: number;
  readonly diskUsedGb: number;
  readonly diskUsedRatio: number;
  readonly ramUsedRatio: number;
  readonly memoryLeakRatio: number;
  readonly cpuLoadRatio: number;
  readonly effectiveRps: number;
  readonly servedRps: number;
  readonly dropped503Rps: number;
  readonly rebootRemainingTicks: number;
  readonly diskWarningLogged: boolean;
  readonly ramWarningLogged: boolean;
  readonly maintenanceCooldownRemaining: number;
  readonly maintenanceBoostRemainingTicks: number;
  readonly batteryWh: number;
  readonly batteryChargeRatio: number;
  readonly filterHealth: number;
  readonly turboMode: boolean;
  readonly isPoweredOn: boolean;
  readonly overclockTier: OverclockTier;
  readonly powerToggleCooldownRemaining: number;
}

/**
 * 4-phase lifecycle status for a hardware delivery before it is mounted as HardwareInstance.
 */
export type DeliveryStatus =
  | 'IN_TRANSIT'
  | 'DELIVERED_AT_DOOR'
  | 'INSTALLING'
  | 'INSTALLED';

/**
 * A hardware order progressing through delivery & physical installation.
 */
export interface PendingDelivery {
  readonly id: string;
  readonly hardwareId: HardwareId;
  readonly status: DeliveryStatus;
  readonly targetRackId: string | null;
  readonly orderedAtTick: number;
  readonly totalDeliveryTicks: number;
  readonly remainingTicks: number;
  readonly totalInstallTicks: number;
  readonly remainingInstallTicks: number;
  readonly paidCost?: number;
}

/**
 * An active operational incident affecting a server, switch, room, or global traffic.
 * Root cause is stored internally while banners expose only generic symptomText until diagnosed.
 */
export interface ActiveIncident {
  readonly id: string;
  readonly incidentId: IncidentId;
  readonly targetHardwareId: string | null;
  readonly startedAtTick: number;
  readonly remainingTicks: number | null;
  readonly trafficMultiplier: number | null;
  readonly availabilitySum: number;
  readonly availabilitySamples: number;
  readonly watchdogTriggered: boolean;
  readonly rootCause: IncidentRootCause | null;
  readonly isPowerOff: boolean;
  readonly discoveredClues: readonly string[];
  readonly symptomText: string;
}

/**
 * Kinds of timed manual tasks executed by the single engineer.
 */
export type EngineerTaskKind =
  | 'install_hardware'
  | 'resolve_incident'
  | 'clean_logs'
  | 'reboot_server'
  | 'enable_rate_limit'
  | 'micro_break';

/**
 * Active manual task currently occupying the engineer.
 */
export interface EngineerTask {
  readonly kind: EngineerTaskKind;
  readonly label: string;
  readonly targetHardwareId: string | null;
  readonly targetDeliveryId?: string | null;
  readonly targetIncidentId: string | null;
  readonly startedAtTick: number;
  readonly baseDurationTicks: number;
  readonly totalTicks: number;
  readonly remainingTicks: number;
  readonly hasRetried: boolean;
}

/**
 * Engineer fatigue, burnout, cooldown, and active task state.
 */
export interface EngineerState {
  readonly burnout: number;
  readonly stateId: BurnoutStateId;
  readonly lastManualActionTick: number | null;
  readonly lockoutRemainingTicks: number;
  readonly microBreakCooldownRemaining: number;
  readonly deskRestCooldownRemaining: number;
  readonly activeTask: EngineerTask | null;
}

/**
 * Physical server room metrics: space, tier, power, temperature, and temporary cooling.
 */
export interface RoomState {
  readonly roomTier: RoomTier;
  readonly roomExpansionLevel: RoomExpansionLevel;
  readonly unlockedWings: readonly RoomWingId[];
  readonly maxRackUnits: number;
  readonly usedRackUnits: number;
  readonly pendingRackUnits: number;
  readonly maxPowerWatts: number;
  readonly currentPowerWatts: number;
  readonly totalPowerWatts: number;
  readonly pendingPowerWatts: number;
  readonly powerLoadRatio: number;
  readonly powerOverloadActive: boolean;
  readonly powerZoneUnlocked: boolean;
  readonly gridTierId: GridTierId;
  readonly contractedGridWatts: number;
  readonly installedMaxWatts: number;
  readonly overprovisionRatio: number;
  readonly gridFixedCostPerTick: number;
  readonly pue: number;
  readonly itAndCoolingWatts: number;
  readonly ecoModeActive: boolean;
  readonly upsBatteryWh: number;
  readonly upsBatteryCapacityWh: number;
  readonly upsBatteryPercent: number;
  readonly upsDischargingWatts: number;
  readonly upsChargingWatts: number;
  readonly gridPowerDrawWatts: number;
  readonly overloadTicks: number;
  readonly overloadCountdownTicks: number;
  readonly isBreakerTripped: boolean;
  readonly autoLoadSheddingEnabled: boolean;
  readonly gridOutageRemainingTicks: number;
  readonly gridOutageCooldownTicks: number;
  readonly tariffPeriod: ElectricityTariffPeriod;
  readonly tariffMultiplier: number;
  readonly temperatureC: number;
  readonly thermalState: ThermalStateId;
  readonly thermalShutdownActive: boolean;
  readonly heatOutputUnits: number;
  readonly coolingCapacityUnits: number;
  readonly hasColdAisleContainment: boolean;
  readonly emergencyVentRemainingTicks: number;
  readonly tempWarningLogged: boolean;
}

export type TrafficBottleneck = 'none' | 'edge' | 'compute';

/**
 * 3-stage traffic funnel telemetry exposed to UI/HUD without duplicating simulation formulas.
 */
export interface TrafficMetrics {
  readonly baseDemandRps: number;
  readonly reputationMultiplier: number;
  readonly incomingDemandRps: number;
  readonly totalEdgeCapacityRps: number;
  readonly trafficEnteringCpdRps: number;
  readonly totalComputeCapacityRps: number;
  readonly servedRps: number;
  readonly droppedRps: number;
  readonly bottleneck: TrafficBottleneck;
}

/**
 * Real-time traffic & compute throughput telemetry for the current tick.
 */
export interface TrafficState {
  readonly baseRps: number;
  readonly contractDemandRps: number;
  readonly slaTrafficMultiplier: number;
  readonly incomingRps: number;
  readonly perimeterCapacityRps: number;
  readonly switchCapacityRps: number;
  readonly routedRps: number;
  readonly networkDroppedRps: number;
  readonly effectiveComputeRps: number;
  readonly servedRps: number;
  readonly droppedRps: number;
  readonly tickAvailability: number;
  readonly rateLimitRemainingTicks: number;
  readonly rateLimitUsedInCycle: boolean;
}

/**
 * Economy and cashflow summary for the current tick and billing cycle.
 */
export interface EconomyState {
  readonly lastTickRevenue: number;
  readonly lastTickContractRevenue: number;
  readonly lastTickContractBonuses: number;
  readonly lastTickContractPenalties: number;
  readonly lastTickMaintenance: number;
  readonly lastTickElectricity: number;
  readonly lastTickVariableElectricity: number;
  readonly lastTickGridFixedCost: number;
  readonly lastTickCrewSalaries: number;
  readonly energyCostPerTick: number;
  readonly lastTickOpex: number;
  readonly lastTickNetIncome: number;
  readonly cycleRevenue: number;
  readonly billingCycleCount: number;
  readonly overdraftTicks: number;
  readonly activeLoanBalance: number;
  readonly restructuringBoostRemainingTicks: number;
  readonly bailoutCount: number;
  readonly totalRevenueEarned: number;
  readonly totalOpexSpent: number;
  readonly totalCapexSpent: number;
}

/**
 * SLA, rolling availability, reputation, and dynamic SLA traffic multiplier tracking.
 */
export interface SlaState {
  readonly rollingSla: number;
  readonly globalUptime: number;
  readonly reputation: number;
  readonly trafficMultiplier: number;
  readonly lastCycleTier: SlaTierId | null;
  readonly availabilityHistory: readonly number[];
  readonly totalAvailabilitySum: number;
  readonly totalTicksSimulated: number;
}

/**
 * Active technology research progress.
 */
export interface ActiveResearch {
  readonly techId: TechId;
  readonly startedAtTick: number;
  readonly totalTicks: number;
  readonly remainingTicks: number;
}

/**
 * Tech tree progression state.
 */
export interface ResearchState {
  readonly completedTechIds: readonly TechId[];
  readonly activeResearch: ActiveResearch | null;
}

/**
 * Client contract offer currently displayed on the contract board.
 */
export interface ContractOffer {
  readonly offerId: string;
  readonly templateId: ContractTemplateId;
  readonly archetype: ContractArchetype;
  readonly clientName: string;
  readonly tagline: string;
  readonly demandRps: number;
  readonly surgeMultiplier: number;
  readonly surgeDurationTicks: number;
  readonly surgeIntervalTicks: number;
  readonly targetSla: number;
  readonly durationTicks: number;
  readonly payoutPerTick: number;
  readonly completionBonus: number;
  readonly breachPenalty: number;
  readonly reputationSuccess: number;
  readonly reputationFailure: number;
  readonly offeredAtTick: number;
  readonly expiresAtTick: number;
  readonly clientTrustLevel?: number;
}

/**
 * Signed active client contract generating live traffic and SLA-bound payouts.
 */
export interface ActiveContract {
  readonly id: string;
  readonly templateId: ContractTemplateId;
  readonly archetype: ContractArchetype;
  readonly clientName: string;
  readonly demandRps: number;
  readonly surgeMultiplier: number;
  readonly surgeDurationTicks: number;
  readonly surgeIntervalTicks: number;
  readonly varianceRatio: number;
  readonly targetSla: number;
  readonly payoutPerTick: number;
  readonly completionBonus: number;
  readonly breachPenalty: number;
  readonly reputationSuccess: number;
  readonly reputationFailure: number;
  readonly isStarterBaseline: boolean;
  readonly startedAtTick: number;
  readonly totalTicks: number;
  readonly remainingTicks: number;
  readonly availabilitySum: number;
  readonly availabilitySamples: number;
  readonly currentSla: number;
  readonly isSurgeActive: boolean;
  readonly clientTrustLevel?: number;
}

/**
 * Full client contracts portfolio and board state.
 */
export interface ContractsState {
  readonly availableOffers: readonly ContractOffer[];
  readonly activeContracts: readonly ActiveContract[];
  readonly completedCount: number;
  readonly breachedCount: number;
  readonly nextOfferRefreshTick: number;
  readonly clientTrust: Readonly<Record<string, number>>;
}

/**
 * Compact historical telemetry snapshot for SVG sparklines (Dinero, Vatios, Temp, SLA).
 */
export interface TelemetrySample {
  readonly tick: number;
  readonly money: number;
  readonly watts: number;
  readonly contractedWatts: number;
  readonly tempC: number;
  readonly sla: number;
  readonly servedRps: number;
  readonly netIncome: number;
}

/**
 * Progress tracking toward Era 2 (Virtualization) unlock milestones.
 */
export interface Era2ProgressState {
  readonly rollingServedRps: number;
  readonly servedRpsHistory: readonly number[];
  readonly sustainedRpsTicks: number;
  readonly sustainedRpsMet: boolean;
  readonly slaMet: boolean;
  readonly reputationMet: boolean;
  readonly budgetMet: boolean;
  readonly capstonePrereqsMet: boolean;
  readonly capstoneCompleted: boolean;
}

/**
 * Generalized multi-Era progression tracking (Era 1 -> 2 -> 3 -> 4).
 */
export interface EraProgressState {
  readonly currentEra: EraId;
  readonly targetEra: EraId | null;
  readonly rollingServedRps: number;
  readonly sustainedRpsTicks: number;
  readonly sustainedRpsThreshold: number;
  readonly sustainedTicksRequired: number;
  readonly sustainedRpsMet: boolean;
  readonly slaMet: boolean;
  readonly reputationMet: boolean;
  readonly budgetMet: boolean;
  readonly capstoneCompleted: boolean;
  readonly canAdvance: boolean;
}

/**
 * Log severity level for the in-game syslog console.
 */
export type LogLevel = 'INFO' | 'WARN' | 'ERR' | 'ECON';

/**
 * Single syslog entry for the UI terminal.
 */
export interface LogEntry {
  readonly id: number;
  readonly tick: number;
  readonly level: LogLevel;
  readonly source: string;
  readonly message: string;
}

/**
 * Visual tone for floating canvas maintenance / resolution feedback events.
 */
export type FeedbackTone = 'success' | 'info' | 'cooling' | 'warning';

/**
 * Target of an interactive canvas tap in the isometric CPD.
 */
export type SmartTapTarget =
  | { readonly kind: 'hardware'; readonly instanceId: string }
  | { readonly kind: 'desk' };

/**
 * Structured, JSON-serializable effect feedback emitted when maintenance or an incident fix completes.
 */
export interface MaintenanceFeedback {
  readonly id: number;
  readonly tick: number;
  readonly targetKind: 'hardware' | 'desk' | 'room';
  readonly targetHardwareId: string | null;
  readonly text: string;
  readonly tone: FeedbackTone;
}

/**
 * Outcome metadata for the most recent applyAction call.
 */
export interface ActionResult {
  readonly accepted: boolean;
  readonly actionType: GameAction['type'];
  readonly tick: number;
  readonly reason?: string;
  readonly terminalOutput?: string;
}

/**
 * Active global news / world event governing live electricity and shop hardware price multipliers.
 */
export interface ActiveWorldEvent {
  readonly id: WorldEventId;
  readonly headline: string;
  readonly subheadline: string;
  readonly illustrationKey: WorldEventIllustrationKey;
  readonly electricityMultiplier: number;
  readonly hardwarePriceMultiplier: number;
  readonly trafficMultiplier?: number;
  readonly remainingTicks: number;
  readonly totalTicks: number;
}

/**
 * Completed world event record stored in the bounded recent news history.
 */
export interface WorldEventHistoryEntry {
  readonly id: WorldEventId;
  readonly headline: string;
  readonly subheadline: string;
  readonly illustrationKey: WorldEventIllustrationKey;
  readonly electricityMultiplier: number;
  readonly hardwarePriceMultiplier: number;
  readonly trafficMultiplier?: number;
  readonly startedAtTick: number;
  readonly endedAtTick: number;
  readonly totalTicks: number;
}

/**
 * Interactive 90-second FTUE walkthrough state (serializable, v8+).
 */
export interface OnboardingState {
  readonly completed: boolean;
  readonly skipped: boolean;
  readonly currentStepId: OnboardingStepId | null;
  readonly completedStepIds: readonly OnboardingStepId[];
}

export interface UnlockedAchievement {
  readonly id: AchievementId;
  readonly unlockedAtTick: number;
}

export interface AchievementCounters {
  readonly consecutiveZeroDowntimeTicks: number;
  readonly maxConsecutiveZeroDowntimeTicks: number;
  readonly upsOutageTicksSurvived: number;
  readonly overclockSafeTicks: number;
  readonly survivedExpensiveEnergyTicks: number;
  readonly totalIncidentsResolved: number;
  readonly fintechCompletedCount: number;
  readonly peakServedRps: number;
  readonly everLockedOut: boolean;
}

export interface AchievementsState {
  readonly unlocked: readonly UnlockedAchievement[];
  readonly counters: AchievementCounters;
  readonly totalPoints: number;
  readonly lastUnlockedId: AchievementId | null;
}

/**
 * Optional VC board milestone triggered when the player opts for a VC Bridge Round rescue.
 */
export interface VcBoardMilestoneState {
  readonly remainingTicks: number;
  readonly targetSla: number;
  readonly availabilitySum: number;
  readonly availabilitySamples: number;
}

/**
 * Financial Crisis Committee state replacing destructive permadeath in Cozy/Standard profiles.
 */
export interface FinancialCrisisState {
  readonly active: boolean;
  readonly triggeredAtTick: number | null;
  readonly vcMilestone: VcBoardMilestoneState | null;
}

/**
 * Deterministic preview of the upcoming World Event shown ~15-20 ticks before transition.
 */
export interface UpcomingWorldEventPreview {
  readonly id: WorldEventId;
  readonly headline: string;
  readonly electricityMultiplier: number;
  readonly hardwarePriceMultiplier: number;
  readonly trafficMultiplier?: number;
  readonly durationTicks: number;
}

/**
 * Compact execution record shown in the Runbooks automation log.
 */
export interface RunbookExecutionLog {
  readonly tick: number;
  readonly ruleId: RunbookRuleId;
  readonly summary: string;
}

/**
 * Deterministic IF-THEN Runbooks automation state (v11+).
 */
export interface AutomationState {
  readonly enabledRuleIds: readonly RunbookRuleId[];
  readonly rulePriorityOrder: readonly RunbookRuleId[];
  readonly cooldownsByRule: Readonly<Record<RunbookRuleId, number>>;
  readonly totalAutoExecutions: number;
  readonly executionLog: readonly RunbookExecutionLog[];
}

export type CrewTaskKind =
  | 'install_delivery'
  | 'clean_filter'
  | 'reset_breaker'
  | 'fix_incident';

/**
 * Active hired DevOps specialist working inside the CPD (v11+).
 */
export interface CrewMemberInstance {
  readonly id: string;
  readonly roleId: CrewRoleId;
  readonly name: string;
  readonly hiredAtTick: number;
  readonly shiftMode: CrewShiftMode;
  readonly fatigue: number;
  readonly onBreakTicks: number;
  readonly activeTaskKind: CrewTaskKind | null;
  readonly activeTaskLabel: string | null;
  readonly taskRemainingTicks: number;
  readonly targetHardwareId: string | null;
}

/**
 * Full DevOps Crew roster state (v11+).
 */
export interface CrewState {
  readonly members: readonly CrewMemberInstance[];
  readonly totalSalariesPaid: number;
}

/**
 * Blameless Postmortem record generated after a severe incident or blackout recovery.
 */
export interface PostmortemRecord {
  readonly id: string;
  readonly triggerKind: PostmortemTriggerKind;
  readonly title: string;
  readonly summary: string;
  readonly satiricalQuote: string;
  readonly sourceLabel: string;
  readonly createdAtTick: number;
  readonly chosenTakeawayId: PostmortemTakeawayId | null;
}

/**
 * Reactive Postmortems learning state (v11+).
 */
export interface PostmortemsState {
  readonly pending: PostmortemRecord | null;
  readonly history: readonly PostmortemRecord[];
  readonly resilienceBonus: number;
  readonly lastGeneratedAtTick: number | null;
}

/**
 * Summary report displayed by "Parte de Cambio de Turno" after returning from an offline break (v12+).
 */
export interface OfflineHandoverReport {
  readonly elapsedSeconds: number;
  readonly shiftTicks: number;
  readonly efficiencyRatio: number;
  readonly moneyEarned: number;
  readonly researchTicksAdvanced: number;
  readonly completedTechName: string | null;
  readonly incidentsPrevented: number;
}

/**
 * Respectful offline progress state (v12+).
 */
export interface OfflineHandoverState {
  readonly pendingReport: OfflineHandoverReport | null;
  readonly totalClaimedCount: number;
  readonly totalOfflineEarned: number;
}

/**
 * Active optional Sprint OKR goal (v12+).
 */
export interface ActiveSprintOkr {
  readonly okrId: SprintOkrId;
  readonly progress: number;
  readonly target: number;
  readonly completed: boolean;
  readonly startedAtTick: number;
  readonly baselineValue: number;
}

/**
 * Optional Sprint OKRs progression state (v12+).
 */
export interface SprintOkrsState {
  readonly activeOkr: ActiveSprintOkr | null;
  readonly completedCount: number;
  readonly completedIds: readonly SprintOkrId[];
}

/**
 * Permanent Prestige ("Nuevo Campus") progression across runs (v12+).
 */
export interface PrestigeState {
  readonly campusCount: number;
  readonly totalLifetimeErasCompleted: number;
}

/**
 * Current schema version for serialized GameState snapshots.
 * v12 (Phase 4 v2.0 Gold Master): adds okrs (Sprint OKRs), prestige (Nuevo Campus),
 * and offlineHandover (Parte de Cambio de Turno), plus Eras 3-4 content.
 */
export const CURRENT_SAVE_VERSION = 13;

/**
 * Complete, immutable, JSON-serializable simulation state for DevOps Tycoon.
 */
export interface GameState {
  readonly saveVersion: number;
  readonly saveEpoch: number;
  readonly difficulty: DifficultyId;
  readonly tick: number;
  readonly currentEra: EraId;
  readonly status: GameStatus;
  readonly gameOverReason: GameOverReason | null;
  readonly speed: SimulationSpeed;
  readonly money: number;
  readonly totalPowerWatts: number;
  readonly maxPowerWatts: number;
  readonly energyCostPerTick: number;
  readonly rngState: number;
  readonly nextEntitySeq: number;
  readonly nextLogId: number;
  readonly maxLogEntries: number;
  readonly nextFeedbackId: number;
  readonly autoInstallQueueActive: boolean;
  readonly racks: readonly RackCabinetInstance[];
  readonly hardware: readonly HardwareInstance[];
  readonly pendingDeliveries: readonly PendingDelivery[];
  readonly activeIncidents: readonly ActiveIncident[];
  readonly incidentCooldowns: Readonly<Record<IncidentId, number>>;
  readonly globalIncidentCooldownTicks: number;
  readonly engineer: EngineerState;
  readonly room: RoomState;
  readonly traffic: TrafficState;
  readonly trafficMetrics: TrafficMetrics;
  readonly economy: EconomyState;
  readonly financialCrisis: FinancialCrisisState;
  readonly sla: SlaState;
  readonly research: ResearchState;
  readonly contracts: ContractsState;
  readonly telemetryHistory: readonly TelemetrySample[];
  readonly era2Progress: Era2ProgressState;
  readonly eraProgress: EraProgressState;
  readonly hasColdAisleContainment: boolean;
  readonly activeWorldEvent: ActiveWorldEvent;
  readonly upcomingWorldEvent: UpcomingWorldEventPreview | null;
  readonly worldEventHistory: readonly WorldEventHistoryEntry[];
  readonly onboarding: OnboardingState;
  readonly achievements: AchievementsState;
  readonly automation: AutomationState;
  readonly crew: CrewState;
  readonly postmortems: PostmortemsState;
  readonly okrs: SprintOkrsState;
  readonly prestige: PrestigeState;
  readonly offlineHandover: OfflineHandoverState;
  readonly logs: readonly LogEntry[];
  readonly recentFeedback: readonly MaintenanceFeedback[];
  readonly lastActionResult: ActionResult | null;
}

/**
 * Optional configuration overrides when initializing a new game session.
 */
export interface EngineInitConfig {
  readonly seed?: number;
  readonly initialBudget?: number;
  readonly maxLogEntries?: number;
  readonly difficulty?: DifficultyId;
  readonly saveEpoch?: number;
}

/**
 * Derived runtime modifiers aggregated purely from completed tech nodes and src/data configs.
 */
export interface DerivedModifiers {
  readonly maxPowerWatts: number;
  readonly powerZoneUnlocked: boolean;
  readonly coldAisleContainmentUnlocked: boolean;
  readonly psuFailureMultiplier: number;
  readonly serverCpuOverheadRatio: number;
  readonly autoLogRotateThresholdRatio: number | null;
  readonly autoWatchdogDelayTicks: number | null;
  readonly oomProbMultiplier: number;
  readonly oomRpsFloor: number | null;
  readonly watchdogPreDiagnoseOom: boolean;
  readonly virtualizationDensityMultiplier: number;
  readonly incidentMitigationBonus: number;
  readonly minRoomTier: RoomTier;
  readonly coolingCapacityMultiplier: number;
  readonly coolingPowerDrawMultiplier: number;
  readonly networkCableProbMultiplier: number;
  readonly networkCableBurnoutDelta: number;
  readonly rateLimitSlaPenaltyReduction: number;
  readonly diskWarningThresholdRatio: number;
  readonly ramWarningThresholdRatio: number;
  readonly tempWarningThresholdC: number;
  readonly trafficTrendForecastEnabled: boolean;
  readonly iacBlueprintUnlocked: boolean;
}

/**
 * Discriminated union of all player actions accepted by applyAction().
 */
export type GameAction =
  | { readonly type: 'BUY_RACK_CABINET'; readonly cabinetId?: RackCabinetId }
  | { readonly type: 'SELL_RACK_CABINET'; readonly rackId: string }
  | { readonly type: 'BUY_POWER_ZONE_UPGRADE' }
  | { readonly type: 'BUY_ROOM_EXPANSION' }
  | { readonly type: 'BUY_ROOM_WING'; readonly wingId: RoomWingId }
  | {
      readonly type: 'BUY_HARDWARE';
      readonly hardwareId: HardwareId;
      readonly rackId?: string;
    }
  | {
      readonly type: 'BUY_SERVER';
      readonly hardwareId: HardwareId;
      readonly rackId?: string;
    }
  | { readonly type: 'INSTALL_HARDWARE'; readonly instanceId: string }
  | { readonly type: 'START_INSTALL_DELIVERY'; readonly deliveryId: string }
  | { readonly type: 'INSTALL_ALL_DELIVERIES' }
  | { readonly type: 'CANCEL_DELIVERY'; readonly deliveryId: string }
  | { readonly type: 'SELL_HARDWARE'; readonly instanceId: string }
  | { readonly type: 'TOGGLE_HARDWARE_POWER'; readonly instanceId: string }
  | {
      readonly type: 'TOGGLE_SERVER_POWER';
      readonly nodeId: string;
      readonly enabled?: boolean;
    }
  | {
      readonly type: 'SET_SERVER_OVERCLOCK';
      readonly nodeId: string;
      readonly tier: OverclockTier;
    }
  | { readonly type: 'RESET_ALL_OVERCLOCK' }
  | {
      readonly type: 'TOGGLE_AC_TURBO';
      readonly instanceId: string;
      readonly enabled?: boolean;
    }
  | {
      readonly type: 'UPGRADE_COOLING_UNIT';
      readonly instanceId: string;
      readonly targetHardwareId: HardwareId;
    }
  | {
      readonly type: 'TOGGLE_ECO_MODE';
      readonly rackId?: string;
      readonly enabled?: boolean;
    }
  | {
      readonly type: 'TOGGLE_AUTO_LOAD_SHEDDING';
      readonly enabled?: boolean;
    }
  | { readonly type: 'RESET_BREAKER' }
  | { readonly type: 'UPGRADE_GRID_TIER'; readonly tierId?: GridTierId }
  | { readonly type: 'RESOLVE_INCIDENT'; readonly incidentInstanceId: string }
  | {
      readonly type: 'RUN_DIAGNOSTIC_CMD';
      readonly incidentId: string;
      readonly cmd: DiagnosticCommand;
    }
  | {
      readonly type: 'APPLY_INCIDENT_FIX';
      readonly incidentId: string;
      readonly fixType: IncidentFixType;
    }
  | { readonly type: 'REBOOT_SERVER'; readonly instanceId: string }
  | { readonly type: 'CLEAN_LOGS'; readonly instanceId: string }
  | { readonly type: 'MAINTAIN_HARDWARE'; readonly instanceId: string }
  | { readonly type: 'MAINTAIN_RACK'; readonly rackId: string }
  | { readonly type: 'DESK_QUICK_REST' }
  | { readonly type: 'SMART_MAINTAIN'; readonly target: SmartTapTarget }
  | { readonly type: 'TAKE_MICRO_BREAK' }
  | { readonly type: 'START_RESEARCH'; readonly techId: TechId }
  | { readonly type: 'ENABLE_RATE_LIMIT' }
  | { readonly type: 'ACCEPT_CONTRACT'; readonly offerId: string }
  | { readonly type: 'DECLINE_CONTRACT'; readonly offerId: string }
  | { readonly type: 'TERMINATE_CONTRACT'; readonly contractId: string }
  | { readonly type: 'ADVANCE_ERA' }
  | { readonly type: 'SET_DIFFICULTY'; readonly difficulty: DifficultyId }
  | {
      readonly type: 'RESOLVE_FINANCIAL_CRISIS';
      readonly option: BailoutOptionId;
    }
  | {
      readonly type: 'TOGGLE_RUNBOOK_RULE';
      readonly ruleId: RunbookRuleId;
      readonly enabled?: boolean;
    }
  | {
      readonly type: 'REORDER_RUNBOOK_RULE';
      readonly ruleId: RunbookRuleId;
      readonly direction: 'up' | 'down';
    }
  | {
      readonly type: 'HIRE_CREW_MEMBER';
      readonly roleId: CrewRoleId;
    }
  | {
      readonly type: 'FIRE_CREW_MEMBER';
      readonly memberId: string;
    }
  | {
      readonly type: 'SET_CREW_SHIFT';
      readonly memberId: string;
      readonly shiftMode: CrewShiftMode;
    }
  | {
      readonly type: 'COMPLETE_POSTMORTEM';
      readonly postmortemId: string;
      readonly takeawayId: PostmortemTakeawayId;
    }
  | {
      readonly type: 'DEPLOY_IAC_BLUEPRINT';
      readonly preset: IacBlueprintPresetId;
    }
  | { readonly type: 'PRESTIGE_NEW_CAMPUS' }
  | {
      readonly type: 'APPLY_OFFLINE_HANDOVER';
      readonly elapsedSeconds: number;
    }
  | { readonly type: 'DISMISS_OFFLINE_HANDOVER' }
  | { readonly type: 'CLAIM_OKR_REWARD' }
  | { readonly type: 'SKIP_OKR' }
  | {
      readonly type: 'ADVANCE_ONBOARDING_STEP';
      readonly stepId?: OnboardingStepId;
    }
  | { readonly type: 'SKIP_ONBOARDING' }
  | { readonly type: 'COMPLETE_ONBOARDING' }
  | { readonly type: 'SET_SPEED'; readonly speed: SimulationSpeed }
  | { readonly type: 'PAUSE' }
  | { readonly type: 'RESUME' };
