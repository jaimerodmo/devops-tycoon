import type {
  BurnoutConfig,
  ComputeResourceConfig,
  EconomyConfig,
  InitialHardwarePlacement,
  InitialRackSetup,
  MaintenanceConfig,
  PowerGridConfig,
  PowerZoneConfig,
  RackArchitectureConfig,
  SimulationConfig,
  SlaConfig,
  ThermalConfig,
  TrafficCurveConfig,
} from './types.ts';

/**
 * Core simulation timing and physical room limits for Era 1 (Bare Metal).
 * 1 tick = 1.0 real second at 1x speed; 1 billing cycle = 60 ticks (1 minute).
 * Target Era 1 progression window: 10-15 minutes (600-900 ticks).
 */
export const SIMULATION_CONFIG: SimulationConfig = {
  tickDurationRealSec: 1.0,
  speedMultipliers: [0, 1, 2, 4] as const,
  billingCycleTicks: 60,
  slaRollingWindowTicks: 60,
  sustainedRpsWindowTicks: 120,
  era1TargetDurationMinTicks: 600,
  era1TargetDurationMaxTicks: 900,
  initialRackUnits: 12,
  initialMaxPowerWatts: 3000,
  upgradedMaxPowerWatts: 5000,
  maxConcurrentResearchEra1: 1,
} as const;

/**
 * Era 1 structured 5U rack cabinet architecture.
 * Each 5U cabinet provides:
 * - 1U reserved top bay exclusively for a Top-of-Rack (ToR) Switch
 * - 4U lower payload bays for 1U/2U compute servers or a 2U rackmount UPS
 */
export const RACK_ARCHITECTURE_CONFIG: RackArchitectureConfig = {
  defaultCabinetId: 'hw_rack_cabinet_5u',
  cabinetCapacityU: 5,
  torSlotCapacityU: 1,
  payloadCapacityU: 4,
  initialCabinetsInstalled: 1,
  maxCabinetsEra1: 4,
  mountableCategories: ['compute', 'network', 'power'] as const,
} as const;

/**
 * Unlockable external CPD Power Zone configuration for 0U Floor Centralized UPS units.
 */
export const POWER_ZONE_CONFIG: PowerZoneConfig = {
  upgradeTechId: 'tech_power_zone_ups',
  unlockCost: 550,
  maxFloorUpsUnits: 2,
  floorUpsHardwareId: 'hw_ups_floor',
} as const;

/**
 * Target starting physical setup for the 5U cabinet + Perimeter Firewall architecture at tick 0:
 * - 1x Perimeter Firewall / Edge Router (0U, CPD ingress zone)
 * - 1x 5U Rack Cabinet (1U ToR + 4U payload) housing:
 *   - 1x Switch ToR Fast Ethernet (1U top slot, 350 RPS)
 *   - 1x 1U Server (1U lower payload, 80 RPS)
 * Leaves 3U free in lower payload bays (enough for e.g. 2U Rack UPS + 1U Server or 3x 1U Servers).
 */
export const ERA1_RACK_INITIAL_SETUP: InitialRackSetup = {
  cabinets: [{ cabinetId: 'hw_rack_cabinet_5u', quantity: 1 }] as const,
  mountedHardware: [
    { hardwareId: 'hw_switch_basic', quantity: 1 },
    { hardwareId: 'hw_rack_1u', quantity: 1 },
  ] as const,
  floorHardware: [{ hardwareId: 'hw_firewall_edge', quantity: 1 }] as const,
} as const;

/**
 * Legacy starting physical inventory kept for simplified balance simulations.
 * Fits within initialRackUnits (5U / 12U) and initialMaxPowerWatts (325 W / 3000 W).
 */
export const ERA1_INITIAL_INVENTORY: readonly InitialHardwarePlacement[] = [
  { hardwareId: 'hw_tower_recycled', quantity: 1 },
  { hardwareId: 'hw_switch_basic', quantity: 1 },
] as const;

/**
 * Calibrated Era 1 economic constants.
 * Combines an uptime-scaled hosting retainer ($3.50/tick) with per-request revenue ($0.16/req/tick)
 * to eliminate the minute 4-5 Gigabit/compute CAPEX cliff while preventing late-Era hyper-inflation.
 */
export const ECONOMY_CONFIG: EconomyConfig = {
  initialBudget: 1000,
  baseContractRevenuePerTick: 3.5,
  revenuePerRequest: 0.16,
  reputationRevenueBonusMax: 0.3,
  neutralReputation: 50,
  electricityCostPerKwTick: 0.55,
  salvageRefundRate: 0.4,
  overdraftLimit: -500,
  bankruptcyGraceTicks: 30,
} as const;

/**
 * Era 1 electrical power grid limits, tariff, overload penalties, and UPS integration.
 */
export const POWER_CONFIG: PowerGridConfig = {
  electricityCostPerKwTick: ECONOMY_CONFIG.electricityCostPerKwTick,
  baseGridLimitWatts: SIMULATION_CONFIG.initialMaxPowerWatts,
  upgradedGridLimitWatts: SIMULATION_CONFIG.upgradedMaxPowerWatts,
  warningLoadRatio: 0.85,
  overloadThresholdRatio: 1.0,
  overloadTariffMultiplier: 1.5,
  overloadPsuFailureMultiplier: 2.5,
  upsPeakShavingEnabled: true,
} as const;

/**
 * Normalized logistic traffic growth curve modulated by reputation, cyclic demand wave,
 * bounded deterministic PRNG noise, and viral spikes.
 * At t = 0 and rep = 50, baseTraffic is guaranteed to equal initialBaseRps (15 req/s).
 */
export const ERA1_TRAFFIC_CONFIG: TrafficCurveConfig = {
  initialBaseRps: 15,
  asymptoticCapRps: 395,
  floorRps: 5,
  logisticSlope: 0.006,
  logisticMidpointTick: 320,
  reputationTrafficSensitivity: 0.25,
  neutralReputation: 50,
  cycleAmplitude: 0.15,
  cyclePeriodTicks: 120,
  noiseMaxAmplitude: 0.05,
} as const;

/**
 * Deterministic room thermal model with Newton's law ambient dissipation
 * (ambientDissipationPerDegree = 0.35 heatUnits/°C) ensuring realistic equilibrium
 * temperatures across all four thermal states.
 */
export const THERMAL_CONFIG: ThermalConfig = {
  ambientTempC: 22.0,
  passiveCoolingUnits: 4.5,
  ambientDissipationPerDegree: 0.35,
  thermalInertia: 0.08,
  computeIdleHeatRatio: 0.4,
  computeLoadHeatRatio: 0.6,
  shutdownRecoveryTempC: 38.0,
  emergencyVentTempDropC: 6.0,
  emergencyVentDurationTicks: 30,
  bands: [
    {
      id: 'optimal',
      minTempC: 0,
      maxTempC: 28.0,
      performanceMultiplier: 1.0,
      wearMultiplier: 1.0,
    },
    {
      id: 'warm',
      minTempC: 28.0,
      maxTempC: 36.0,
      performanceMultiplier: 0.85,
      wearMultiplier: 1.5,
    },
    {
      id: 'throttling',
      minTempC: 36.0,
      maxTempC: 45.0,
      performanceMultiplier: 0.55,
      wearMultiplier: 3.0,
    },
    {
      id: 'shutdown',
      minTempC: 45.0,
      maxTempC: null,
      performanceMultiplier: 0.0,
      wearMultiplier: 5.0,
    },
  ] as const,
} as const;

/**
 * Engineer stress / burnout progression and recovery model.
 */
export const BURNOUT_CONFIG: BurnoutConfig = {
  initialBurnout: 0,
  minBurnout: 0,
  maxBurnout: 100,
  comboWindowTicks: 10,
  comboStressMultiplier: 1.25,
  passiveRecoveryPerTick: 0.5,
  passiveRecoveryIdleDelayTicks: 5,
  microBreakDurationTicks: 10,
  microBreakBurnoutReduction: 25,
  microBreakCooldownTicks: 45,
  lockoutDurationTicks: 20,
  lockoutRecoveryBurnout: 60,
  lockoutPausesResearch: true,
  bands: [
    {
      id: 'fresh',
      minBurnout: 0,
      maxBurnout: 49,
      actionDurationMultiplier: 1.0,
      humanMistakeChance: 0.0,
      blocksManualActions: false,
    },
    {
      id: 'fatigued',
      minBurnout: 50,
      maxBurnout: 79,
      actionDurationMultiplier: 1.4,
      humanMistakeChance: 0.08,
      blocksManualActions: false,
    },
    {
      id: 'critical',
      minBurnout: 80,
      maxBurnout: 99,
      actionDurationMultiplier: 2.0,
      humanMistakeChance: 0.2,
      blocksManualActions: false,
    },
    {
      id: 'lockout',
      minBurnout: 100,
      maxBurnout: 100,
      actionDurationMultiplier: 0.0,
      humanMistakeChance: 0.0,
      blocksManualActions: true,
    },
  ] as const,
} as const;

/**
 * SLA billing cycle tiers, reputation updates, and dynamic SLA traffic multiplier rules.
 * Low SLA reduces incoming client traffic and revenue; sustained high SLA recovers them.
 */
export const SLA_CONFIG: SlaConfig = {
  initialReputation: 50,
  minReputation: 0,
  maxReputation: 100,
  initialTrafficMultiplier: 1.0,
  minTrafficMultiplier: 0.25,
  maxTrafficMultiplier: 1.0,
  bands: [
    {
      id: 'excellent',
      minSla: 0.995,
      maxSla: 1.0,
      cycleRevenueBonusRate: 0.15,
      cycleRevenuePenaltyRate: 0.0,
      flatFine: 0,
      reputationDelta: 3,
      trafficMultiplierDeltaPerTick: 0.005,
    },
    {
      id: 'met',
      minSla: 0.95,
      maxSla: 0.995,
      cycleRevenueBonusRate: 0.0,
      cycleRevenuePenaltyRate: 0.0,
      flatFine: 0,
      reputationDelta: 1,
      trafficMultiplierDeltaPerTick: 0.002,
    },
    {
      id: 'minor_breach',
      minSla: 0.85,
      maxSla: 0.95,
      cycleRevenueBonusRate: 0.0,
      cycleRevenuePenaltyRate: 0.25,
      flatFine: 0,
      reputationDelta: -5,
      trafficMultiplierDeltaPerTick: -0.002,
    },
    {
      id: 'critical_breach',
      minSla: 0.0,
      maxSla: 0.85,
      cycleRevenueBonusRate: 0.0,
      cycleRevenuePenaltyRate: 0.5,
      flatFine: 150,
      reputationDelta: -15,
      trafficMultiplierDeltaPerTick: -0.008,
    },
  ] as const,
} as const;

/**
 * Server RAM, memory leak, and disk /var/log accumulation parameters.
 * logGrowthGbPerServedReq is calibrated to 0.035 GB/req-tick so the starter 120 GB HDD
 * triggers its first disk warning around tick 100-115, making logrotate genuinely impactful.
 */
export const COMPUTE_RESOURCE_CONFIG: ComputeResourceConfig = {
  baseRamRatio: 0.2,
  loadRamWeight: 0.55,
  ramSwapThresholdRatio: 0.9,
  ramSwapThroughputMultiplier: 0.5,
  ramOomThresholdRatio: 1.0,
  memoryLeakStartUptimeTicks: 150,
  memoryLeakRatePerTick: 0.0018,
  logGrowthGbPerServedReq: 0.035,
  error503LogMultiplier: 3.0,
  diskWarningThresholdRatio: 0.85,
  diskFullThresholdRatio: 1.0,
} as const;

/**
 * Tactical basic maintenance parameters executed via smart canvas tap or Node inspector.
 * Every equipment type has a short per-unit cooldown (5 ticks) to prevent spam while
 * rewarding active hands-on DevOps operations.
 */
export const MAINTENANCE_CONFIG: MaintenanceConfig = {
  computeCooldownTicks: 5,
  computeEfficiencyBonusRatio: 0.12,
  computeBoostDurationTicks: 12,
  computeBurnoutCost: 2,
  coolingCooldownTicks: 5,
  coolingTempDropC: 4.0,
  coolingBonusRatio: 0.35,
  coolingBoostDurationTicks: 15,
  coolingBurnoutCost: 2,
  networkCooldownTicks: 5,
  networkCapacityBonusRatio: 0.2,
  networkSpikeDampingRatio: 0.25,
  networkBoostDurationTicks: 15,
  networkBurnoutCost: 2,
  powerCooldownTicks: 5,
  powerDrawReductionRatio: 0.1,
  powerBoostDurationTicks: 15,
  powerBurnoutCost: 2,
  deskRestCooldownTicks: 5,
  deskRestBurnoutReduction: 10,
} as const;
