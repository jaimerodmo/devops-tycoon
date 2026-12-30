/**
 * Pure TypeScript data contracts for DevOps Tycoon (Eras 1-4).
 * Zero React, DOM, or PixiJS dependencies.
 */

export type EraId = 1 | 2 | 3 | 4;

export type RoomTier = 1 | 2 | 3 | 4;

export interface RoomTierConfig {
  readonly tier: RoomTier;
  readonly name: string;
  readonly maxCabinets: number;
  readonly maxCoolingSlots: number;
  readonly maxFloorTowers: number;
  readonly maxFloorUps: number;
  readonly maxActiveContracts: number;
}

export type RoomExpansionLevel = 0 | 1 | 2 | 3;

export interface RoomExpansionDefinition {
  readonly level: RoomExpansionLevel;
  readonly name: string;
  readonly description: string;
  readonly gridSize: number;
  readonly purchaseCost: number;
  readonly maxCabinets: number;
  readonly maxCoolingSlots: number;
  readonly maxFloorUps: number;
  readonly maxFirewalls: number;
  readonly maxFloorTowers: number;
}

export type RoomWingId =
  | 'wing_core'
  | 'wing_east'
  | 'wing_south'
  | 'wing_southeast';

export interface RoomWingDefinition {
  readonly id: RoomWingId;
  readonly name: string;
  readonly shortName: string;
  readonly description: string;
  readonly originGx: number;
  readonly originGy: number;
  readonly size: number;
  readonly purchaseCost: number;
  readonly prerequisites: readonly RoomWingId[];
  readonly bonusCabinets: number;
  readonly bonusCoolingSlots: number;
  readonly bonusFloorUps: number;
  readonly bonusFirewalls: number;
  readonly bonusFloorTowers: number;
}

export type HardwareCategory = 'compute' | 'network' | 'cooling' | 'power';

export type HardwareId =
  | 'hw_tower_recycled'
  | 'hw_rack_1u'
  | 'hw_rack_2u_ent'
  | 'hw_blade_hypervisor'
  | 'hw_k8s_worker_node'
  | 'hw_gpu_ai_cluster'
  | 'hw_firewall_edge'
  | 'hw_switch_basic'
  | 'hw_switch_gigabit'
  | 'hw_cooling_ac_basic'
  | 'hw_cooling_crac'
  | 'hw_cooling_chiller'
  | 'hw_cooling_liquid_loop'
  | 'hw_ups_basic'
  | 'hw_ups_floor';

export type IncidentId =
  | 'inc_disk_full_logs'
  | 'inc_overheating'
  | 'inc_psu_burnout'
  | 'inc_traffic_spike'
  | 'inc_network_cable_unplugged'
  | 'inc_memory_leak_hang';

export type TechId =
  | 'tech_cable_management'
  | 'tech_bash_logrotate'
  | 'tech_basic_monitoring'
  | 'tech_ups_surge_protection'
  | 'tech_power_zone_ups'
  | 'tech_gigabit_networking'
  | 'tech_watchdog_daemon'
  | 'tech_enterprise_hardware'
  | 'tech_hot_cold_aisle'
  | 'tech_crac_precision_cooling'
  | 'tech_cold_aisle_containment'
  | 'tech_chiller_industrial_cooling'
  | 'tech_hypervisor_type1'
  | 'tech_vm_live_migration'
  | 'tech_room_expansion_tier2'
  | 'tech_k8s_orchestration'
  | 'tech_k8s_hpa_autoscaler'
  | 'tech_liquid_cooling_rack'
  | 'tech_iac_blueprints'
  | 'tech_gitops_control_plane'
  | 'tech_ai_gpu_fabric'
  | 'tech_autonomous_sre_aiops';

export type TechBranch = 'infra' | 'ops' | 'sre' | 'capstone';

export type NetworkRole = 'perimeter' | 'tor';

export type UpsPlacement = 'rack' | 'floor';

export interface ComputeSpecs {
  readonly kind: 'compute';
  readonly nominalRps: number;
  readonly cpuCores: number;
  readonly ramGb: number;
  readonly diskGb: number;
  readonly baseDiskUsedRatio: number;
  readonly nicMbps: number;
  readonly maxUnitsInRoom?: number;
}

export interface NetworkSpecs {
  readonly kind: 'network';
  readonly networkRole: NetworkRole;
  readonly ports: number;
  readonly maxRps: number;
  readonly portSpeedMbps: number;
  readonly networkFaultMultiplier: number;
  readonly maxUnitsInRoom?: number;
}

export interface CoolingSpecs {
  readonly kind: 'cooling';
  readonly coolingCapacityUnits: number;
  readonly maxUnitsInRoom: number;
}

export interface PowerSpecs {
  readonly kind: 'power';
  readonly upsPlacement: UpsPlacement;
  readonly backupCapacityWatts: number;
  readonly backupDurationTicks: number;
  readonly batteryCapacityWh: number;
  readonly maxDischargeWatts: number;
  readonly maxChargeWatts: number;
  readonly psuFailureMultiplier: number;
  readonly maxUnitsInRoom?: number;
}

export type HardwareSpecs =
  | ComputeSpecs
  | NetworkSpecs
  | CoolingSpecs
  | PowerSpecs;

export type HardwareMountType =
  | 'rack_tor'
  | 'rack'
  | 'floor'
  | 'wall'
  | 'power_zone';

export type RackCabinetId = 'hw_rack_cabinet_5u';

export interface RackCabinetDefinition {
  readonly id: RackCabinetId;
  readonly era: EraId;
  readonly name: string;
  readonly description: string;
  /** Total height of the cabinet in U (5U = 1U ToR + 4U payload). */
  readonly capacityU: number;
  /** Reserved top slot exclusively for a 1U Top-of-Rack Switch. */
  readonly torSlotU: number;
  /** Lower usable bays for 1U/2U Servers or a 2U Rackmount UPS. */
  readonly payloadCapacityU: number;
  readonly floorSlotCost: number;
  readonly maxCabinetsInRoom: number;
  readonly purchaseCost: number;
  readonly maintenanceCostPerTick: number;
  readonly deliveryTicks: number;
  readonly installTicks: number;
  readonly installBurnoutCost: number;
  readonly idlePowerDrawWatts: number;
  readonly powerDrawWatts: number;
  readonly heatOutputUnits: number;
  readonly nominalRps: 0;
  readonly requiredTechId: TechId | null;
}

export interface HardwareItem {
  readonly id: HardwareId;
  readonly era: EraId;
  readonly category: HardwareCategory;
  readonly mountType: HardwareMountType;
  readonly name: string;
  readonly description: string;
  readonly rackUnits: number;
  readonly purchaseCost: number;
  readonly maintenanceCostPerTick: number;
  readonly deliveryTicks: number;
  readonly installTicks: number;
  readonly installBurnoutCost: number;
  /** Base power draw in Watts at 0% load (idle / standby). */
  readonly idlePowerDrawWatts: number;
  /** Peak rated power draw in Watts at 100% load. */
  readonly powerDrawWatts: number;
  readonly heatOutputUnits: number;
  readonly coolingCapacityUnits: number;
  readonly failureRateMultiplier: number;
  readonly specs: HardwareSpecs;
  readonly requiredTechId: TechId | null;
}

export interface InitialHardwarePlacement {
  readonly hardwareId: HardwareId;
  readonly quantity: number;
}

export interface InitialRackCabinetPlacement {
  readonly cabinetId: RackCabinetId;
  readonly quantity: number;
}

export interface InitialRackSetup {
  readonly cabinets: readonly InitialRackCabinetPlacement[];
  readonly mountedHardware: readonly InitialHardwarePlacement[];
  readonly floorHardware: readonly InitialHardwarePlacement[];
}

export interface RackArchitectureConfig {
  readonly defaultCabinetId: RackCabinetId;
  readonly cabinetCapacityU: number;
  readonly torSlotCapacityU: number;
  readonly payloadCapacityU: number;
  readonly initialCabinetsInstalled: number;
  readonly maxCabinetsEra1: number;
  readonly mountableCategories: readonly HardwareCategory[];
}

export interface PowerZoneConfig {
  readonly upgradeTechId: TechId;
  readonly unlockCost: number;
  readonly maxFloorUpsUnits: number;
  readonly floorUpsHardwareId: HardwareId;
}

export type GridTierId =
  | 'grid_tier_1_mono'
  | 'grid_tier_2_tri'
  | 'grid_tier_3_dedicated'
  | 'grid_tier_4_transformer';

export interface GridTierDefinition {
  readonly id: GridTierId;
  readonly tier: number;
  readonly name: string;
  readonly description: string;
  readonly contractedGridWatts: number;
  readonly upgradeCost: number;
  readonly gridFixedCostPerTick: number;
  readonly requiredTechId: TechId | null;
}

export type ElectricityTariffPeriod =
  | 'TARIFF_VALLEY'
  | 'TARIFF_FLAT'
  | 'TARIFF_PEAK';

export type OverclockTier = 0 | 1 | 2;

export interface OverclockTierProfile {
  readonly tier: OverclockTier;
  readonly label: string;
  readonly rpsMultiplier: number;
  readonly powerMultiplier: number;
  readonly heatMultiplier: number;
  readonly incidentRiskMultiplier: number;
}

export interface PowerGridConfig {
  readonly electricityCostPerKwTick: number;
  readonly baseGridLimitWatts: number;
  readonly upgradedGridLimitWatts: number;
  readonly initialGridTierId: GridTierId;
  readonly warningLoadRatio: number;
  readonly overloadThresholdRatio: number;
  readonly overloadTariffMultiplier: number;
  readonly overloadPsuFailureMultiplier: number;
  readonly upsPeakShavingEnabled: boolean;
  readonly ecoModePowerMultiplier: number;
  readonly ecoModeRpsMultiplier: number;
  readonly serverIdlePowerRatio: number;
  readonly serverPowerToggleCooldownTicks: number;
  readonly pueMin: number;
  readonly pueMax: number;
  readonly pueOptimalTempC: number;
  readonly pueMaxTempC: number;
  readonly breakerTripDelayTicks: number;
  readonly maxCombinedElectricityMultiplier: number;
  readonly upsPartialRideThroughMinRatio: number;
  readonly upsWhPerWattTick: number;
  readonly microOutageProbPerTick: number;
  readonly microOutageMinTick: number;
  readonly microOutageCooldownTicks: number;
  readonly microOutageDurationTicksMin: number;
  readonly microOutageDurationTicksMax: number;
  readonly overclockTiers: readonly OverclockTierProfile[];
}

export type IncidentScope = 'server' | 'network' | 'room' | 'global';

export type IncidentTriggerType =
  | 'deterministic_threshold'
  | 'conditional_stochastic'
  | 'stochastic'
  | 'progressive_leak'
  | 'global_event';

export type IncidentRootCause =
  | 'DISK_FULL'
  | 'OOM'
  | 'OVERHEAT'
  | 'HARDWARE_FAULT';

export type DiagnosticCommand = 'top' | 'df' | 'sensors' | 'ipmi';

export type IncidentFixType =
  | 'PURGE_LOGS'
  | 'RESTART_OOM'
  | 'COOL_SERVER'
  | 'REPLACE_PART';

export type ServerIncidentStatus =
  | 'DEGRADED'
  | 'DISK_FULL'
  | 'OFFLINE_BROKEN'
  | 'OFFLINE_FAULT'
  | 'NETWORK_ISOLATED'
  | 'HUNG'
  | 'THERMAL_THROTTLED';

export interface IncidentGlobalConfig {
  readonly globalCooldownTicksAfterResolution: number;
  readonly overheatPowerOffTempC: number;
  readonly wrongFixBurnoutPenalty: number;
  readonly correctFixBurnoutRelief: number;
  readonly replacePartMoneyCost: number;
}

export interface IncidentTrigger {
  readonly type: IncidentTriggerType;
  readonly baseProbPerTick: number;
  readonly minTick: number;
  readonly cooldownTicks: number;
  readonly scalesWithThermalWear: boolean;
  readonly thresholdMetric?:
    | 'diskUsedRatio'
    | 'roomTempC'
    | 'ramUsedRatio'
    | 'connectedEquipmentCount';
  readonly thresholdValue?: number;
  readonly guaranteedThresholdValue?: number;
  readonly minUptimeTicks?: number;
  readonly fatigueMultiplier?: number;
  readonly highReputationThreshold?: number;
  readonly highReputationMultiplier?: number;
  readonly mitigatedByHardwareCategory?: HardwareCategory;
  readonly hardwareMitigationMultiplier?: number;
  readonly mitigatedByTechId?: TechId;
  readonly techMitigationMultiplier?: number;
}

export interface IncidentEffects {
  readonly effectiveRpsMultiplier: number;
  readonly powerDrawMultiplier: number;
  readonly heatOutputMultiplier: number;
  readonly serverStatus?: ServerIncidentStatus;
  readonly trafficMultiplierMin?: number;
  readonly trafficMultiplierMax?: number;
  readonly durationTicksMin?: number;
  readonly durationTicksMax?: number;
  readonly switchUplinkFailureChance?: number;
  readonly surviveSlaThreshold?: number;
  readonly surviveReputationBonus?: number;
}

export interface IncidentResolution {
  readonly actionId: string;
  readonly label: string;
  readonly durationTicks: number;
  readonly moneyCost: number;
  readonly burnoutCost: number;
  readonly effectDurationTicks?: number;
  readonly tempDropC?: number;
  readonly slaPenaltyReductionRatio?: number;
  readonly automatedByTechId?: TechId;
  readonly automatedDelayTicks?: number;
  readonly reducedBurnoutByTechId?: TechId;
  readonly burnoutReductionAmount?: number;
}

export interface IncidentVisualCue {
  readonly ledPattern:
    | 'critical_blink_red'
    | 'critical_solid_red'
    | 'warning_solid_amber'
    | 'warning_blink_amber'
    | 'network_off'
    | 'traffic_surge';
  readonly vfx:
    | 'disk_full_bounce'
    | 'heat_waves'
    | 'dark_smoke_burst'
    | 'golden_particle_torrent'
    | 'loose_rj45_cable'
    | 'frozen_hourglass';
  readonly badgeIcon:
    | 'disk_full'
    | 'overheat'
    | 'power_fault'
    | 'traffic_spike'
    | 'cable_unplugged'
    | 'process_hung';
}

export interface IncidentDefinition {
  readonly id: IncidentId;
  readonly era: EraId;
  readonly name: string;
  readonly description: string;
  readonly scope: IncidentScope;
  readonly rootCause: IncidentRootCause | null;
  readonly symptomText: string;
  readonly trigger: IncidentTrigger;
  readonly effects: IncidentEffects;
  readonly resolution: IncidentResolution;
  readonly visualCue: IncidentVisualCue;
}

export type ModifierOperation = 'set' | 'add' | 'multiply';

export interface TechModifier {
  readonly target: string;
  readonly operation: ModifierOperation;
  readonly value: number;
}

export interface TechNode {
  readonly id: TechId;
  readonly era: EraId;
  readonly tier: 1 | 2 | 3 | 'capstone';
  readonly branch: TechBranch;
  readonly name: string;
  readonly description: string;
  readonly prerequisites: readonly TechId[];
  readonly moneyCost: number;
  readonly researchTicks: number;
  readonly unlocksHardwareIds: readonly HardwareId[];
  readonly unlocksEraId: EraId | null;
  readonly modifiers: readonly TechModifier[];
}

export interface SimulationConfig {
  readonly tickDurationRealSec: number;
  readonly speedMultipliers: readonly number[];
  readonly billingCycleTicks: number;
  readonly slaRollingWindowTicks: number;
  readonly sustainedRpsWindowTicks: number;
  readonly era1TargetDurationMinTicks: number;
  readonly era1TargetDurationMaxTicks: number;
  readonly initialRackUnits: number;
  readonly initialMaxPowerWatts: number;
  readonly upgradedMaxPowerWatts: number;
  readonly maxConcurrentResearchEra1: number;
}

export interface TrafficCurveConfig {
  readonly initialBaseRps: number;
  readonly asymptoticCapRps: number;
  readonly floorRps: number;
  readonly logisticSlope: number;
  readonly logisticMidpointTick: number;
  readonly reputationTrafficSensitivity: number;
  readonly neutralReputation: number;
  readonly cycleAmplitude: number;
  readonly cyclePeriodTicks: number;
  readonly noiseMaxAmplitude: number;
}

export type ThermalStateId =
  | 'optimal'
  | 'warm'
  | 'throttling'
  | 'shutdown';

export interface ThermalBand {
  readonly id: ThermalStateId;
  readonly minTempC: number;
  readonly maxTempC: number | null;
  readonly performanceMultiplier: number;
  readonly wearMultiplier: number;
}

export interface ThermalConfig {
  readonly ambientTempC: number;
  readonly passiveCoolingUnits: number;
  readonly ambientDissipationPerDegree: number;
  readonly thermalInertia: number;
  readonly itWattsToHeatFactor: number;
  readonly coldAisleContainmentMultiplier: number;
  readonly filterDegradationPerTick: number;
  readonly minFilterCoolingEfficiency: number;
  readonly coolingInverterTempSpanC: number;
  readonly acTurboCoolingMultiplier: number;
  readonly acTurboPowerMultiplier: number;
  readonly coolingRoomMaxSlots: number;
  readonly computeIdleHeatRatio: number;
  readonly computeLoadHeatRatio: number;
  readonly shutdownRecoveryTempC: number;
  readonly emergencyVentTempDropC: number;
  readonly emergencyVentDurationTicks: number;
  readonly bands: readonly ThermalBand[];
}

export type BurnoutStateId = 'fresh' | 'fatigued' | 'critical' | 'lockout';

export interface BurnoutBand {
  readonly id: BurnoutStateId;
  readonly minBurnout: number;
  readonly maxBurnout: number;
  readonly actionDurationMultiplier: number;
  readonly humanMistakeChance: number;
  readonly blocksManualActions: boolean;
}

export interface BurnoutConfig {
  readonly initialBurnout: number;
  readonly minBurnout: number;
  readonly maxBurnout: number;
  readonly comboWindowTicks: number;
  readonly comboStressMultiplier: number;
  readonly passiveRecoveryPerTick: number;
  readonly passiveRecoveryIdleDelayTicks: number;
  readonly microBreakDurationTicks: number;
  readonly microBreakBurnoutReduction: number;
  readonly microBreakCooldownTicks: number;
  readonly lockoutDurationTicks: number;
  readonly lockoutRecoveryBurnout: number;
  readonly lockoutPausesResearch: boolean;
  readonly bands: readonly BurnoutBand[];
}

export type SlaTierId = 'excellent' | 'met' | 'minor_breach' | 'critical_breach';

export interface SlaBand {
  readonly id: SlaTierId;
  readonly minSla: number;
  readonly maxSla: number;
  readonly cycleRevenueBonusRate: number;
  readonly cycleRevenuePenaltyRate: number;
  readonly flatFine: number;
  readonly reputationDelta: number;
  readonly trafficMultiplierDeltaPerTick: number;
}

export interface SlaConfig {
  readonly initialReputation: number;
  readonly minReputation: number;
  readonly maxReputation: number;
  readonly initialTrafficMultiplier: number;
  readonly minTrafficMultiplier: number;
  readonly maxTrafficMultiplier: number;
  readonly bands: readonly SlaBand[];
}

export interface ComputeResourceConfig {
  readonly baseRamRatio: number;
  readonly loadRamWeight: number;
  readonly ramSwapThresholdRatio: number;
  readonly ramSwapThroughputMultiplier: number;
  readonly ramOomThresholdRatio: number;
  readonly memoryLeakStartUptimeTicks: number;
  readonly memoryLeakRatePerTick: number;
  readonly memoryLeakMinCpuLoadRatio: number;
  readonly logGrowthGbPerServedReq: number;
  readonly error503LogMultiplier: number;
  readonly diskWarningThresholdRatio: number;
  readonly diskFullThresholdRatio: number;
}

export interface EconomyConfig {
  readonly initialBudget: number;
  readonly baseContractRevenuePerTick: number;
  readonly revenuePerRequest: number;
  readonly reputationRevenueBonusMax: number;
  readonly neutralReputation: number;
  readonly electricityCostPerKwTick: number;
  readonly salvageRefundRate: number;
  readonly overdraftLimit: number;
  readonly bankruptcyGraceTicks: number;
}

export interface MaintenanceConfig {
  readonly computeCooldownTicks: number;
  readonly computeEfficiencyBonusRatio: number;
  readonly computeBoostDurationTicks: number;
  readonly computeBurnoutCost: number;
  readonly coolingCooldownTicks: number;
  readonly coolingTempDropC: number;
  readonly coolingBonusRatio: number;
  readonly coolingBoostDurationTicks: number;
  readonly coolingBurnoutCost: number;
  readonly networkCooldownTicks: number;
  readonly networkCapacityBonusRatio: number;
  readonly networkSpikeDampingRatio: number;
  readonly networkBoostDurationTicks: number;
  readonly networkBurnoutCost: number;
  readonly powerCooldownTicks: number;
  readonly powerDrawReductionRatio: number;
  readonly powerBoostDurationTicks: number;
  readonly powerBurnoutCost: number;
  readonly deskRestCooldownTicks: number;
  readonly deskRestBurnoutReduction: number;
}

export interface TelemetryConfig {
  readonly sampleIntervalTicks: number;
  readonly maxSamples: number;
}

export interface EraUnlockRequirement {
  readonly targetEra: EraId;
  readonly sustainedRpsThreshold: number;
  readonly sustainedTicks: number;
  readonly minRollingSla: number;
  readonly minReputation: number;
  readonly minBudget: number;
  readonly requiredTechId: TechId;
}

export interface EraDefinition {
  readonly id: EraId;
  readonly code: string;
  readonly name: string;
  readonly summary: string;
  readonly unlockRequirement: EraUnlockRequirement | null;
}

export type WorldEventId =
  | 'evt_oil_roundabout'
  | 'evt_record_rainfall'
  | 'evt_intern_cold_fusion'
  | 'evt_extreme_heatwave'
  | 'evt_churrocoin_mining'
  | 'evt_goat_substation'
  | 'evt_ai_bubble_pop'
  | 'evt_cargo_ship_drift'
  | 'evt_microwave_recycle'
  | 'evt_rack_screw_fire'
  | 'evt_quiet_day'
  | 'evt_metaverse_auction'
  | 'evt_solar_siesta_surplus'
  | 'evt_gpu_scalper_crash'
  | 'evt_silicon_tariff_war'
  | 'evt_black_friday_hype';

export type WorldEventIllustrationKey =
  | 'oil_roundabout'
  | 'hydro_reservoirs'
  | 'solar_cold_fusion'
  | 'extreme_heatwave'
  | 'churrocoin_airfryer'
  | 'goat_substation'
  | 'ai_bubble_sale'
  | 'cargo_ship_canal'
  | 'microwave_motherboards'
  | 'rack_screw_fire'
  | 'quiet_datacenter'
  | 'metaverse_liquidation'
  | 'solar_siesta_surplus'
  | 'gpu_scalper_crash'
  | 'silicon_tariff_war'
  | 'black_friday_hype';

export type WorldEventCategory =
  | 'energy_drop'
  | 'energy_spike'
  | 'hardware_shift'
  | 'neutral';

export interface WorldEventDefinition {
  readonly id: WorldEventId;
  readonly category: WorldEventCategory;
  readonly headline: string;
  readonly subheadline: string;
  readonly illustrationKey: WorldEventIllustrationKey;
  readonly electricityMultiplier: number;
  readonly hardwarePriceMultiplier: number;
  readonly trafficMultiplier?: number;
}

export interface WorldEventsConfig {
  readonly minDurationTicks: number;
  readonly maxDurationTicks: number;
  readonly initialEventId: WorldEventId;
  readonly initialDurationTicks: number;
  readonly maxHistoryEntries: number;
}

export type ContractArchetype =
  | 'starter_smb'
  | 'startup'
  | 'ecommerce'
  | 'fintech'
  | 'enterprise_stream';

export type ContractTemplateId =
  | 'ctr_starter_smb'
  | 'ctr_patatacloud'
  | 'ctr_nubelocal'
  | 'ctr_kebabdelivery'
  | 'ctr_zapaflash'
  | 'ctr_bazarcuantico'
  | 'ctr_entradasya'
  | 'ctr_bancabit'
  | 'ctr_nominazero'
  | 'ctr_criptopago'
  | 'ctr_streamflix'
  | 'ctr_nubeestado'
  | 'ctr_bolsaiberica'
  | 'ctr_cloudmesh_global'
  | 'ctr_neuronet_inference'
  | 'ctr_hyperscale_llm';

export interface ContractTemplate {
  readonly id: ContractTemplateId;
  readonly archetype: ContractArchetype;
  readonly clientName: string;
  readonly tagline: string;
  readonly demandRps: number;
  /** Optional periodic traffic surge multiplier (e.g. 1.75x for E-commerce flash sales). */
  readonly surgeMultiplier: number;
  readonly surgeDurationTicks: number;
  readonly surgeIntervalTicks: number;
  /** Optional random demand variance ratio (e.g. 0.15 for ±15% Startup load). */
  readonly varianceRatio: number;
  readonly targetSla: number;
  /** Contract length in ticks (0 = continuous auto-renewing baseline). */
  readonly durationTicks: number;
  readonly payoutPerTick: number;
  readonly completionBonus: number;
  readonly breachPenalty: number;
  readonly reputationSuccess: number;
  readonly reputationFailure: number;
  readonly minEra: EraId;
  readonly minReputation: number;
  readonly isStarterBaseline: boolean;
}

export interface ContractsConfig {
  readonly offerBoardSize: number;
  readonly offerRefreshTicks: number;
  readonly severeBreachMargin: number;
  readonly severeBreachMinTicks: number;
  readonly errorBudgetGraceMargin: number;
  readonly partialFulfillmentBonusRatio: number;
  readonly terminationPenaltyRatio: number;
  readonly starterContractId: ContractTemplateId;
}

export type DifficultyId = 'cozy' | 'standard' | 'hardcore';

export interface DifficultyProfile {
  readonly id: DifficultyId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly allowFinancialRescue: boolean;
  readonly allowBankruptcyGameOver: boolean;
  readonly incidentProbMultiplier: number;
  readonly incidentCooldownMultiplier: number;
  readonly electricityCostMultiplier: number;
  readonly slaPenaltyMultiplier: number;
  readonly burnoutCostMultiplier: number;
  readonly autoPauseDefault: boolean;
  readonly tacticalPauseOnCriticalDefault: boolean;
  readonly overdraftLimit: number;
  readonly bankruptcyGraceTicks: number;
}

export type BailoutOptionId =
  | 'bridge_loan'
  | 'vc_bridge_round'
  | 'restructuring';

export interface BailoutConfig {
  readonly bridgeLoanBaseCash: number;
  readonly bridgeLoanMinHeadroom: number;
  readonly bridgeLoanInterestMultiplier: number;
  readonly bridgeLoanPositiveNetRepaymentRatio: number;
  readonly vcRoundBaseCash: number;
  readonly vcRoundMinHeadroom: number;
  readonly vcMilestoneDurationTicks: number;
  readonly vcMilestoneTargetSla: number;
  readonly vcMilestoneSuccessRep: number;
  readonly vcMilestoneFailRep: number;
  readonly restructuringBaseFloor: number;
  readonly restructuringSalvageRate: number;
  readonly restructuringBoostDurationTicks: number;
}

export type OnboardingStepId =
  | 'step_inspect_rack'
  | 'step_order_install'
  | 'step_power_oc'
  | 'step_news_contract'
  | 'step_ssh_debug';

export interface OnboardingStepDefinition {
  readonly id: OnboardingStepId;
  readonly index: number;
  readonly title: string;
  readonly copy: string;
  readonly targetHint: string;
  readonly ctaLabel: string;
}

export type AchievementCategory =
  | 'infra'
  | 'sre'
  | 'power'
  | 'sla'
  | 'economy'
  | 'progression';

export type AchievementId =
  | 'ach_first_rack_server'
  | 'ach_first_ssh_fix'
  | 'ach_blackout_ups_survivor'
  | 'ach_zero_downtime_500'
  | 'ach_overclock_master'
  | 'ach_first_fintech_sla'
  | 'ach_cold_aisle_tier3'
  | 'ach_energy_whale_dodge'
  | 'ach_era2_virtualizer'
  | 'ach_high_throughput_300'
  | 'ach_treasury_15k'
  | 'ach_devops_zen';

export interface AchievementDefinition {
  readonly id: AchievementId;
  readonly category: AchievementCategory;
  readonly icon: string;
  readonly title: string;
  readonly description: string;
  readonly flavorQuote: string;
  readonly points: number;
  readonly rewardLabel?: string;
  readonly cosmeticBadge?: string;
}

export interface DevOpsRankDefinition {
  readonly id: string;
  readonly title: string;
  readonly minPoints: number;
}

// =============================================================================
// Phase 3 (v2.0): Runbooks IF-THEN, DevOps Crew, Postmortems & Client Trust
// =============================================================================

export type RunbookRuleId =
  | 'rb_temp_ac_turbo'
  | 'rb_tariff_eco_shield'
  | 'rb_disk_auto_clean'
  | 'rb_oom_auto_restart'
  | 'rb_filter_preventive'
  | 'rb_surge_rate_limit';

export interface RunbookDefinition {
  readonly id: RunbookRuleId;
  readonly name: string;
  readonly conditionLabel: string;
  readonly actionLabel: string;
  readonly description: string;
  readonly minEra: EraId;
  readonly requiredTechId: TechId | null;
  readonly cooldownTicks: number;
  readonly defaultEnabled: boolean;
}

export interface RunbooksConfig {
  readonly maxLogEntries: number;
  readonly tempTurboOnC: number;
  readonly tempTurboOffC: number;
  readonly tariffEcoOnMultiplier: number;
  readonly tariffEcoOffMultiplier: number;
  readonly diskCleanThresholdRatio: number;
  readonly filterMaintainThreshold: number;
  readonly filterMaintainCost: number;
  readonly surgeDropRatioThreshold: number;
}

export type CrewRoleId =
  | 'junior_ops'
  | 'sre_oncall'
  | 'thermal_hw_eng'
  | 'cloud_architect';

export type CrewShiftMode = 'active' | 'rest';

export interface CrewRoleDefinition {
  readonly id: CrewRoleId;
  readonly title: string;
  readonly defaultName: string;
  readonly bio: string;
  readonly specialtySummary: string;
  readonly minEra: EraId;
  readonly hireCost: number;
  readonly salaryPerTick: number;
  readonly accentColorHex: number;
  readonly hoodieColorHex: number;
  readonly hoodieLightColorHex: number;
  readonly workTicksBeforeBreak: number;
  readonly breakDurationTicks: number;
}

export interface CrewConfig {
  readonly maxCrewByRoomTier: Readonly<Record<RoomTier, number>>;
  readonly fatiguePerWorkTick: number;
  readonly fatigueRecoveryPerRestTick: number;
  readonly restSalaryMultiplier: number;
  readonly juniorInstallDurationTicks: number;
  readonly juniorFilterCleanThreshold: number;
  readonly juniorFilterCleanDurationTicks: number;
  readonly sreBreakerResetTicks: number;
  readonly sreIncidentFixTicks: number;
  readonly thermalEngCoolingBonus: number;
  readonly thermalEngFilterWearMultiplier: number;
  readonly thermalEngFaultRepairTicks: number;
  readonly cloudArchitectResearchEveryTicks: number;
  readonly cloudArchitectSlaPenaltyMultiplier: number;
}

export type PostmortemTakeawayId =
  | 'hardening'
  | 'research_boost'
  | 'client_transparency';

export type PostmortemTriggerKind =
  | 'inc_psu_burnout'
  | 'inc_memory_leak_hang'
  | 'inc_disk_full_logs'
  | 'inc_traffic_spike'
  | 'blackout_recovery';

export interface PostmortemTakeawayOption {
  readonly id: PostmortemTakeawayId;
  readonly label: string;
  readonly effectLabel: string;
}

export interface PostmortemTemplate {
  readonly triggerKind: PostmortemTriggerKind;
  readonly title: string;
  readonly summary: string;
  readonly satiricalQuote: string;
  readonly takeaways: readonly PostmortemTakeawayOption[];
}

export interface PostmortemConfig {
  readonly cooldownTicks: number;
  readonly maxHistoryEntries: number;
  readonly resilienceBonusPerHardening: number;
  readonly maxResilienceBonus: number;
  readonly researchBoostTicks: number;
  readonly researchFallbackCredit: number;
  readonly transparencyReputationBonus: number;
}

export interface ClientTrustConfig {
  readonly maxLevel: number;
  readonly payoutBonusPerLevel: number;
  readonly completionBonusPerLevel: number;
}

// =============================================================================
// Phase 4 (v2.0): Eras 3-4 Endgame, IaC Blueprints, Prestige, Offline & OKRs
// =============================================================================

export type IacBlueprintPresetId = 'k8s_pod_rack' | 'ai_gpu_rack';

export interface IacBlueprintConfig {
  readonly discountRatio: number;
  readonly deliverySpeedMultiplier: number;
}

export interface PrestigeConfig {
  readonly revenueBonusPerCampus: number;
  readonly researchSpeedBonusPerCampus: number;
  readonly maxCampusBonus: number;
  readonly startingBudgetBonusPerCampus: number;
  readonly maxStartingBudgetBonus: number;
}

export interface OfflineHandoverConfig {
  readonly minAwaySeconds: number;
  readonly maxAwaySeconds: number;
  readonly secondsPerShiftTick: number;
  readonly baseEfficiencyRatio: number;
  readonly runbookEfficiencyBonus: number;
  readonly crewEfficiencyBonus: number;
  readonly maxEfficiencyRatio: number;
  readonly researchProgressRatio: number;
}

export type SprintOkrId =
  | 'okr_sla_steady_30'
  | 'okr_temp_cool_25'
  | 'okr_enable_runbook'
  | 'okr_hire_first_crew'
  | 'okr_complete_contract'
  | 'okr_net_profit_400'
  | 'okr_ops_resolved_3'
  | 'okr_research_node'
  | 'okr_sustained_rps_400'
  | 'okr_k8s_era_mastery';

export type SprintOkrMetric =
  | 'sla_streak'
  | 'temp_cool_streak'
  | 'complete_contract'
  | 'auto_or_fix_ops'
  | 'sustained_rps'
  | 'net_profit'
  | 'hire_crew'
  | 'enable_runbooks'
  | 'research_tech'
  | 'era_advance';

export interface SprintOkrDefinition {
  readonly id: SprintOkrId;
  readonly title: string;
  readonly description: string;
  readonly metric: SprintOkrMetric;
  readonly target: number;
  readonly minEra: EraId;
  readonly rewardMoney: number;
  readonly rewardReputation: number;
}

export interface SprintOkrsConfig {
  readonly slaStreakTarget: number;
  readonly tempCoolCeilingC: number;
}
