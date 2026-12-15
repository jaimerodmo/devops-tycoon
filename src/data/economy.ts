import type {
  BurnoutConfig,
  ComputeResourceConfig,
  EconomyConfig,
  GridTierDefinition,
  GridTierId,
  InitialHardwarePlacement,
  InitialRackSetup,
  MaintenanceConfig,
  OverclockTier,
  OverclockTierProfile,
  PowerGridConfig,
  PowerZoneConfig,
  RackArchitectureConfig,
  SimulationConfig,
  SlaConfig,
  TariffPhaseDefinition,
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
  era1TargetDurationMaxTicks: 1050,
  initialRackUnits: 12,
  initialMaxPowerWatts: 3500,
  upgradedMaxPowerWatts: 8000,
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
  unlockCost: 1400,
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
 * Fits within initialRackUnits (0U floor + 1U ToR / 12U) and initialMaxPowerWatts (110 W / 3500 W).
 */
export const ERA1_INITIAL_INVENTORY: readonly InitialHardwarePlacement[] = [
  { hardwareId: 'hw_tower_recycled', quantity: 1 },
  { hardwareId: 'hw_switch_basic', quantity: 1 },
] as const;

/**
 * Calibrated Era 1 economic constants.
 * Combines an uptime-scaled hosting retainer ($3.50/tick) with per-request revenue ($0.136/req/tick, -20%)
 * and electricityCostPerKwTick ($5.00/kW·t) calibrated so overclocking extra OpEx under normal/cheap news
 * stays far cheaper than new-server CapEx over dozens of ticks, turning expensive only when a World Event spikes electricity or PUE climbs.
 */
export const ECONOMY_CONFIG: EconomyConfig = {
  initialBudget: 1000,
  baseContractRevenuePerTick: 3.5,
  revenuePerRequest: 0.136,
  reputationRevenueBonusMax: 0.3,
  neutralReputation: 50,
  electricityCostPerKwTick: 5.0,
  salvageRefundRate: 0.4,
  overdraftLimit: -500,
  bankruptcyGraceTicks: 30,
} as const;

/**
 * Contractable electrical grid supply tiers upgraded via UPGRADE_GRID_TIER.
 * Higher tiers raise contractedGridWatts at the expense of higher fixed per-tick grid fees.
 */
export const GRID_TIERS: readonly GridTierDefinition[] = [
  {
    id: 'grid_tier_1_mono',
    tier: 1,
    name: '3.5 kW Monofásica',
    description:
      'Acometida monofásica básica de oficina/trastero (3,500 W). Coste fijo mínimo para arrancar el CPD.',
    contractedGridWatts: 3500,
    upgradeCost: 0,
    gridFixedCostPerTick: 0.15,
    requiredTechId: null,
  },
  {
    id: 'grid_tier_2_tri',
    tier: 2,
    name: '8 kW Trifásica',
    description:
      'Acometida trifásica industrial (8,000 W). Soporta múltiples racks cargados y doble A/C sin disparar protecciones.',
    contractedGridWatts: 8000,
    upgradeCost: 1500,
    gridFixedCostPerTick: 0.75,
    requiredTechId: null,
  },
  {
    id: 'grid_tier_3_dedicated',
    tier: 3,
    name: '18 kW Línea Dedicada',
    description:
      'Línea dedicada de alta capacidad (18,000 W) directa desde cuadro general para expansión multi-armario.',
    contractedGridWatts: 18000,
    upgradeCost: 4200,
    gridFixedCostPerTick: 1.85,
    requiredTechId: null,
  },
  {
    id: 'grid_tier_4_transformer',
    tier: 4,
    name: '40 kW Transformador',
    description:
      'Centro de transformación propio de CPD (40,000 W) preparado para escalar a clusters de virtualización.',
    contractedGridWatts: 40000,
    upgradeCost: 10500,
    gridFixedCostPerTick: 4.2,
    requiredTechId: null,
  },
] as const;

export const GRID_TIERS_BY_ID: Readonly<Record<GridTierId, GridTierDefinition>> =
  Object.fromEntries(
    GRID_TIERS.map((tier) => [tier.id, tier]),
  ) as Readonly<Record<GridTierId, GridTierDefinition>>;

/**
 * Periodic 120-tick electrical tariff cycle aligned with the demand wave:
 * - Ticks 0..29:   TARIFF_FLAT   (1.0x)
 * - Ticks 30..59:  TARIFF_PEAK   (2.3x)
 * - Ticks 60..89:  TARIFF_FLAT   (1.0x)
 * - Ticks 90..119: TARIFF_VALLEY (0.8x)
 */
export const ELECTRICITY_TARIFF_SCHEDULE: readonly TariffPhaseDefinition[] = [
  {
    period: 'TARIFF_FLAT',
    label: 'Tarifa Llano (1.0x)',
    multiplier: 1.0,
    durationTicks: 30,
  },
  {
    period: 'TARIFF_PEAK',
    label: 'Tarifa Punta (2.3x)',
    multiplier: 2.3,
    durationTicks: 30,
  },
  {
    period: 'TARIFF_FLAT',
    label: 'Tarifa Llano (1.0x)',
    multiplier: 1.0,
    durationTicks: 30,
  },
  {
    period: 'TARIFF_VALLEY',
    label: 'Tarifa Valle (0.8x)',
    multiplier: 0.8,
    durationTicks: 30,
  },
] as const;

const TARIFF_CYCLE_TICKS = ELECTRICITY_TARIFF_SCHEDULE.reduce(
  (sum, phase) => sum + phase.durationTicks,
  0,
);

/**
 * Non-linear CPU Overclocking profiles (linear RPS gain vs non-linear power/heat/incident risk):
 * - Tier 0 (Stock):   1.00x RPS · 1.00x Watts · 1.00x Heat · 1.00x Incident Risk
 * - Tier 1 (OC +20%): 1.20x RPS · 1.45x Watts · 1.30x Heat · 1.15x Incident Risk (+15%)
 * - Tier 2 (OC +40%): 1.40x RPS · 2.10x Watts · 1.75x Heat · 1.35x Incident Risk (+35%)
 */
export const OVERCLOCK_TIERS: readonly OverclockTierProfile[] = [
  {
    tier: 0,
    label: 'Stock',
    rpsMultiplier: 1.0,
    powerMultiplier: 1.0,
    heatMultiplier: 1.0,
    incidentRiskMultiplier: 1.0,
  },
  {
    tier: 1,
    label: 'OC +20%',
    rpsMultiplier: 1.2,
    powerMultiplier: 1.45,
    heatMultiplier: 1.3,
    incidentRiskMultiplier: 1.15,
  },
  {
    tier: 2,
    label: 'OC Extremo +40%',
    rpsMultiplier: 1.4,
    powerMultiplier: 2.1,
    heatMultiplier: 1.75,
    incidentRiskMultiplier: 1.35,
  },
] as const;

export const OVERCLOCK_TIERS_BY_TIER: Readonly<
  Record<OverclockTier, OverclockTierProfile>
> = {
  0: OVERCLOCK_TIERS[0],
  1: OVERCLOCK_TIERS[1],
  2: OVERCLOCK_TIERS[2],
} as const;

/**
 * Era 1 electrical power grid limits, PUE thermal coupling, Eco Mode, UPS battery scale,
 * breaker trip countdown, micro-outages, Valley/Flat/Peak tariff schedule, and overclocking.
 */
export const POWER_CONFIG: PowerGridConfig = {
  electricityCostPerKwTick: ECONOMY_CONFIG.electricityCostPerKwTick,
  baseGridLimitWatts: SIMULATION_CONFIG.initialMaxPowerWatts,
  upgradedGridLimitWatts: SIMULATION_CONFIG.upgradedMaxPowerWatts,
  initialGridTierId: 'grid_tier_1_mono',
  warningLoadRatio: 0.85,
  overloadThresholdRatio: 1.0,
  overloadTariffMultiplier: 1.5,
  overloadPsuFailureMultiplier: 2.5,
  upsPeakShavingEnabled: true,
  ecoModePowerMultiplier: 0.7,
  ecoModeRpsMultiplier: 0.75,
  serverIdlePowerRatio: 0.25,
  serverPowerToggleCooldownTicks: 2,
  pueMin: 1.15,
  pueMax: 1.5,
  pueOptimalTempC: 24.0,
  pueMaxTempC: 34.0,
  breakerTripDelayTicks: 4,
  upsWhPerWattTick: 1 / 60,
  microOutageProbPerTick: 0.001,
  microOutageMinTick: 300,
  microOutageCooldownTicks: 240,
  microOutageDurationTicksMin: 3,
  microOutageDurationTicksMax: 6,
  tariffSchedule: ELECTRICITY_TARIFF_SCHEDULE,
  tariffCycleTicks: TARIFF_CYCLE_TICKS,
  overclockTiers: OVERCLOCK_TIERS,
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
 * (itWattsToHeatFactor = 0.018 heatUnits/W, ambientDissipationPerDegree = 0.25 heatUnits/°C)
 * coupling active IT wattage directly to heat generation and supporting filter degradation,
 * Cold Aisle Containment (+35%), and per-unit A/C Turbo Mode (+40% cooling / +60% power).
 */
export const THERMAL_CONFIG: ThermalConfig = {
  ambientTempC: 22.0,
  passiveCoolingUnits: 4.5,
  ambientDissipationPerDegree: 0.25,
  thermalInertia: 0.06,
  itWattsToHeatFactor: 0.018,
  coldAisleContainmentMultiplier: 1.35,
  filterDegradationPerTick: 0.15,
  minFilterCoolingEfficiency: 0.5,
  acTurboCoolingMultiplier: 1.4,
  acTurboPowerMultiplier: 1.6,
  coolingRoomMaxSlots: 2,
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
