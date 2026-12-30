import type {
  BailoutConfig,
  BurnoutConfig,
  ComputeResourceConfig,
  DifficultyId,
  DifficultyProfile,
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
  RoomExpansionDefinition,
  RoomExpansionLevel,
  RoomTier,
  RoomTierConfig,
  RoomWingDefinition,
  RoomWingId,
  SimulationConfig,
  SlaConfig,
  TelemetryConfig,
  ThermalConfig,
  TrafficCurveConfig,
} from './types.ts';

/**
 * Core simulation timing and physical room limits.
 * 1 tick = 1.0 real second at 1x speed; 1 billing cycle = 60 ticks (1 minute).
 * Target Era 1 progression window: 10-18 minutes (600-1100 ticks).
 */
export const SIMULATION_CONFIG: SimulationConfig = {
  tickDurationRealSec: 1.0,
  speedMultipliers: [0, 1, 2, 4] as const,
  billingCycleTicks: 60,
  slaRollingWindowTicks: 60,
  sustainedRpsWindowTicks: 120,
  era1TargetDurationMinTicks: 600,
  era1TargetDurationMaxTicks: 1100,
  initialRackUnits: 12,
  initialMaxPowerWatts: 3500,
  upgradedMaxPowerWatts: 8000,
  maxConcurrentResearchEra1: 1,
} as const;

/**
 * Progressive CPD spatial & contract capacity tiers unlocked as the player expands across Eras.
 */
export const ROOM_TIERS: readonly RoomTierConfig[] = [
  {
    tier: 1,
    name: 'Sala Bare Metal (Tier-I)',
    maxCabinets: 4,
    maxCoolingSlots: 2,
    maxFloorTowers: 4,
    maxFloorUps: 2,
    maxActiveContracts: 2,
  },
  {
    tier: 2,
    name: 'CPD Virtualización (Tier-II)',
    maxCabinets: 6,
    maxCoolingSlots: 3,
    maxFloorTowers: 4,
    maxFloorUps: 3,
    maxActiveContracts: 3,
  },
  {
    tier: 3,
    name: 'Data Center K8s (Tier-III)',
    maxCabinets: 8,
    maxCoolingSlots: 4,
    maxFloorTowers: 4,
    maxFloorUps: 4,
    maxActiveContracts: 4,
  },
  {
    tier: 4,
    name: 'Hyperscale GitOps (Tier-IV)',
    maxCabinets: 8,
    maxCoolingSlots: 4,
    maxFloorTowers: 4,
    maxFloorUps: 4,
    maxActiveContracts: 5,
  },
] as const;

export const ROOM_TIERS_BY_TIER: Readonly<Record<RoomTier, RoomTierConfig>> = {
  1: ROOM_TIERS[0],
  2: ROOM_TIERS[1],
  3: ROOM_TIERS[2],
  4: ROOM_TIERS[3],
} as const;

/**
 * Modular 2x2 isometric campus wing dimensions (each wing occupies a fixed 12x12 tile plot).
 * World coordinates are strictly immutable: unlocking a new wing NEVER shifts existing hardware.
 */
export const WING_SIZE = 12;

export const CANONICAL_WING_UNLOCK_ORDER: readonly RoomWingId[] = [
  'wing_core',
  'wing_east',
  'wing_south',
  'wing_southeast',
] as const;

export const ROOM_WINGS: readonly RoomWingDefinition[] = [
  {
    id: 'wing_core',
    name: 'Ala Core',
    shortName: 'ALA CORE',
    description:
      'Pabellón inicial con Oficina DevOps, puerta principal, Firewalls, 1er bloque de racks, energía y climatización base.',
    originGx: 0,
    originGy: 0,
    size: WING_SIZE,
    purchaseCost: 0,
    prerequisites: [],
    bonusCabinets: 8,
    bonusCoolingSlots: 2,
    bonusFloorUps: 2,
    bonusFirewalls: 2,
    bonusFloorTowers: 4,
  },
  {
    id: 'wing_east',
    name: 'Ala Este',
    shortName: 'ALA ESTE',
    description:
      'Nuevo pabellón de cómputo y climatización (+8 racks en pasillo frío, +4 A/C y +2 torres).',
    originGx: WING_SIZE,
    originGy: 0,
    size: WING_SIZE,
    purchaseCost: 4500,
    prerequisites: ['wing_core'],
    bonusCabinets: 8,
    bonusCoolingSlots: 4,
    bonusFloorUps: 0,
    bonusFirewalls: 0,
    bonusFloorTowers: 2,
  },
  {
    id: 'wing_south',
    name: 'Ala Sur',
    shortName: 'ALA SUR',
    description:
      'Pabellón de energía, red y cómputo (+8 racks, +4 SAIs industriales, +2 Firewalls y +2 torres).',
    originGx: 0,
    originGy: WING_SIZE,
    size: WING_SIZE,
    purchaseCost: 6500,
    prerequisites: ['wing_core'],
    bonusCabinets: 8,
    bonusCoolingSlots: 0,
    bonusFloorUps: 4,
    bonusFirewalls: 2,
    bonusFloorTowers: 2,
  },
  {
    id: 'wing_southeast',
    name: 'Ala Sureste',
    shortName: 'ALA SURESTE',
    description:
      'Expansión final de alta densidad que completa el campus Tier-IV (+8 racks, +2 SAIs y +2 torres).',
    originGx: WING_SIZE,
    originGy: WING_SIZE,
    size: WING_SIZE,
    purchaseCost: 14000,
    prerequisites: ['wing_east', 'wing_south'],
    bonusCabinets: 8,
    bonusCoolingSlots: 0,
    bonusFloorUps: 2,
    bonusFirewalls: 0,
    bonusFloorTowers: 2,
  },
] as const;

export const ROOM_WINGS_BY_ID: Readonly<Record<RoomWingId, RoomWingDefinition>> = {
  wing_core: ROOM_WINGS[0],
  wing_east: ROOM_WINGS[1],
  wing_south: ROOM_WINGS[2],
  wing_southeast: ROOM_WINGS[3],
} as const;

/**
 * Legacy room expansion summary aligned with canonical wing unlock order (0..3).
 * Used for backwards compatibility with older saves and UI summaries.
 */
export const ROOM_EXPANSIONS: readonly RoomExpansionDefinition[] = [
  {
    level: 0,
    name: 'Ala Core (12×12)',
    description: ROOM_WINGS[0].description,
    gridSize: 12,
    purchaseCost: 0,
    maxCabinets: 8,
    maxCoolingSlots: 2,
    maxFloorUps: 2,
    maxFirewalls: 2,
    maxFloorTowers: 4,
  },
  {
    level: 1,
    name: 'Ala Core + Este',
    description: ROOM_WINGS[1].description,
    gridSize: 24,
    purchaseCost: ROOM_WINGS[1].purchaseCost,
    maxCabinets: 16,
    maxCoolingSlots: 6,
    maxFloorUps: 2,
    maxFirewalls: 2,
    maxFloorTowers: 6,
  },
  {
    level: 2,
    name: 'Campus L (Core + E + S)',
    description: ROOM_WINGS[2].description,
    gridSize: 24,
    purchaseCost: ROOM_WINGS[2].purchaseCost,
    maxCabinets: 24,
    maxCoolingSlots: 6,
    maxFloorUps: 6,
    maxFirewalls: 4,
    maxFloorTowers: 8,
  },
  {
    level: 3,
    name: 'Megacentro Tier-IV (2×2)',
    description: ROOM_WINGS[3].description,
    gridSize: 24,
    purchaseCost: ROOM_WINGS[3].purchaseCost,
    maxCabinets: 32,
    maxCoolingSlots: 6,
    maxFloorUps: 8,
    maxFirewalls: 4,
    maxFloorTowers: 10,
  },
] as const;

export const ROOM_EXPANSIONS_BY_LEVEL: Readonly<
  Record<RoomExpansionLevel, RoomExpansionDefinition>
> = {
  0: ROOM_EXPANSIONS[0],
  1: ROOM_EXPANSIONS[1],
  2: ROOM_EXPANSIONS[2],
  3: ROOM_EXPANSIONS[3],
} as const;

/**
 * Bounded telemetry history ring buffer configuration (5t interval x 120 samples = 600t window).
 */
export const TELEMETRY_CONFIG: TelemetryConfig = {
  sampleIntervalTicks: 5,
  maxSamples: 120,
} as const;

/**
 * Structured 10U rack cabinet architecture.
 * Each 10U cabinet provides:
 * - 1U reserved top bay exclusively for a Top-of-Rack (ToR) Switch
 * - 9U lower payload bays for 1U/2U compute servers or a 2U rackmount UPS
 */
export const RACK_ARCHITECTURE_CONFIG: RackArchitectureConfig = {
  defaultCabinetId: 'hw_rack_cabinet_5u',
  cabinetCapacityU: 10,
  torSlotCapacityU: 1,
  payloadCapacityU: 9,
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
 * Starting physical setup for the 5U cabinet + Perimeter Firewall architecture at tick 0:
 * - 1x Perimeter Firewall / Edge Router (0U, CPD ingress zone)
 * - 1x 5U Rack Cabinet (1U ToR + 4U payload) housing:
 *   - 1x Switch ToR Fast Ethernet (1U top slot, 350 RPS)
 *   - 1x 1U Server (1U lower payload, 90 RPS)
 * Leaves 3U free in lower payload bays.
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
 * Legacy starting placement list preserved for backward reference.
 */
export const ERA1_INITIAL_INVENTORY: readonly InitialHardwarePlacement[] = [
  { hardwareId: 'hw_tower_recycled', quantity: 1 },
  { hardwareId: 'hw_switch_basic', quantity: 1 },
] as const;

/**
 * Phase 1 hardcore economic calibration (docs/studio/02-SYSTEMS-ECONOMY-SPEC.md):
 * - Organic revenue: $0.105/req/tick; recurring baseline retainer moved to active starter contract ctr_starter_smb ($4.20/t)
 * - Electricity rate: $6.50/kW·t modulated strictly by World Events (no cyclic tariffs)
 * - OC Tier 1/2 stays profitable vs CapEx under normal/cheap news while OC Tier 2 turns negative under severe energy spikes (>=1.95x + high PUE)
 */
export const ECONOMY_CONFIG: EconomyConfig = {
  initialBudget: 1600,
  baseContractRevenuePerTick: 0,
  revenuePerRequest: 0.105,
  reputationRevenueBonusMax: 0.3,
  neutralReputation: 50,
  electricityCostPerKwTick: 6.5,
  salvageRefundRate: 0.4,
  overdraftLimit: -500,
  bankruptcyGraceTicks: 35,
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
 * Non-linear CPU Overclocking profiles (linear RPS gain vs steep non-linear power/heat/incident risk):
 * - Tier 0 (Stock):   1.00x RPS · 1.00x Watts · 1.00x Heat · 1.00x Incident Risk
 * - Tier 1 (OC +20%): 1.20x RPS · 1.50x Watts · 1.35x Heat · 1.25x Incident Risk (+25%)
 * - Tier 2 (OC +40%): 1.40x RPS · 2.35x Watts · 1.90x Heat · 1.65x Incident Risk (+65%)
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
    powerMultiplier: 1.5,
    heatMultiplier: 1.35,
    incidentRiskMultiplier: 1.25,
  },
  {
    tier: 2,
    label: 'OC Extremo +40%',
    rpsMultiplier: 1.4,
    powerMultiplier: 2.35,
    heatMultiplier: 1.9,
    incidentRiskMultiplier: 1.65,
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
 * Electrical power grid limits, thermal PUE coupling, Eco Mode, UPS battery scale,
 * breaker trip countdown, micro-outages, and overclocking (World Events drive all electricity price changes).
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
  breakerTripDelayTicks: 12,
  maxCombinedElectricityMultiplier: 2.5,
  upsPartialRideThroughMinRatio: 0.4,
  upsWhPerWattTick: 1 / 60,
  microOutageProbPerTick: 0.001,
  microOutageMinTick: 300,
  microOutageCooldownTicks: 240,
  microOutageDurationTicksMin: 3,
  microOutageDurationTicksMax: 6,
  overclockTiers: OVERCLOCK_TIERS,
} as const;

/**
 * Normalized logistic organic traffic growth curve modulated by reputation, cyclic demand wave,
 * bounded deterministic PRNG noise, viral spikes, and additive client contract traffic.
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
 * (itWattsToHeatFactor = 0.018 heatUnits/W, ambientDissipationPerDegree = 0.25 heatUnits/°C).
 */
export const THERMAL_CONFIG: ThermalConfig = {
  ambientTempC: 22.0,
  passiveCoolingUnits: 4.5,
  ambientDissipationPerDegree: 0.25,
  thermalInertia: 0.06,
  itWattsToHeatFactor: 0.018,
  coldAisleContainmentMultiplier: 1.35,
  filterDegradationPerTick: 0.08,
  minFilterCoolingEfficiency: 0.65,
  coolingInverterTempSpanC: 14.0,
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
  passiveRecoveryPerTick: 1.0,
  passiveRecoveryIdleDelayTicks: 3,
  microBreakDurationTicks: 8,
  microBreakBurnoutReduction: 40,
  microBreakCooldownTicks: 30,
  lockoutDurationTicks: 20,
  lockoutRecoveryBurnout: 35,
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
      cycleRevenuePenaltyRate: 0.15,
      flatFine: 0,
      reputationDelta: -4,
      trafficMultiplierDeltaPerTick: -0.002,
    },
    {
      id: 'critical_breach',
      minSla: 0.0,
      maxSla: 0.85,
      cycleRevenueBonusRate: 0.0,
      cycleRevenuePenaltyRate: 0.25,
      flatFine: 75,
      reputationDelta: -10,
      trafficMultiplierDeltaPerTick: -0.006,
    },
  ] as const,
} as const;

/**
 * Server RAM, memory leak, and disk /var/log accumulation parameters.
 */
export const COMPUTE_RESOURCE_CONFIG: ComputeResourceConfig = {
  baseRamRatio: 0.2,
  loadRamWeight: 0.55,
  ramSwapThresholdRatio: 0.9,
  ramSwapThroughputMultiplier: 0.5,
  ramOomThresholdRatio: 1.0,
  memoryLeakStartUptimeTicks: 240,
  memoryLeakRatePerTick: 0.0011,
  memoryLeakMinCpuLoadRatio: 0.7,
  logGrowthGbPerServedReq: 0.022,
  error503LogMultiplier: 2.0,
  diskWarningThresholdRatio: 0.85,
  diskFullThresholdRatio: 1.0,
} as const;

/**
 * Tactical basic maintenance parameters executed via smart canvas tap or Node inspector.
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

/**
 * Experience / Pace profiles governing incident frequency, financial safety net,
 * auto-pause defaults, and optional hardcore permadeath.
 */
export const DEFAULT_DIFFICULTY_ID: DifficultyId = 'standard';

export const DIFFICULTY_PROFILES: readonly DifficultyProfile[] = [
  {
    id: 'cozy',
    label: 'Cozy Ops (Relajado)',
    shortLabel: 'Cozy',
    description:
      'Ritmo sereno con auto-pausa activa, incidentes suaves, facturas amables y rescate financiero automático sin perder la partida.',
    allowFinancialRescue: true,
    allowBankruptcyGameOver: false,
    incidentProbMultiplier: 0.55,
    incidentCooldownMultiplier: 1.5,
    electricityCostMultiplier: 0.8,
    slaPenaltyMultiplier: 0.45,
    burnoutCostMultiplier: 0.65,
    autoPauseDefault: true,
    tacticalPauseOnCriticalDefault: true,
    overdraftLimit: -750,
    bankruptcyGraceTicks: 60,
  },
  {
    id: 'standard',
    label: 'Estándar (Arquitecto)',
    shortLabel: 'Estándar',
    description:
      'Equilibrio estratégico recomendado: reto económico justo, auto-pausa al abrir paneles y Comité de Crisis Financiera en vez de reinicio forzoso.',
    allowFinancialRescue: true,
    allowBankruptcyGameOver: false,
    incidentProbMultiplier: 0.85,
    incidentCooldownMultiplier: 1.15,
    electricityCostMultiplier: 0.95,
    slaPenaltyMultiplier: 0.7,
    burnoutCostMultiplier: 0.85,
    autoPauseDefault: true,
    tacticalPauseOnCriticalDefault: false,
    overdraftLimit: -600,
    bankruptcyGraceTicks: 45,
  },
  {
    id: 'hardcore',
    label: 'On-Call Hardcore',
    shortLabel: 'Hardcore',
    description:
      'Guardia sin red de seguridad: economía tensa, incidentes completos y bancarrota definitiva al agotar la línea de sobregiro.',
    allowFinancialRescue: false,
    allowBankruptcyGameOver: true,
    incidentProbMultiplier: 1.0,
    incidentCooldownMultiplier: 1.0,
    electricityCostMultiplier: 1.0,
    slaPenaltyMultiplier: 1.0,
    burnoutCostMultiplier: 1.0,
    autoPauseDefault: false,
    tacticalPauseOnCriticalDefault: false,
    overdraftLimit: -500,
    bankruptcyGraceTicks: 35,
  },
] as const;

export const DIFFICULTY_PROFILES_BY_ID: Readonly<
  Record<DifficultyId, DifficultyProfile>
> = {
  cozy: DIFFICULTY_PROFILES[0],
  standard: DIFFICULTY_PROFILES[1],
  hardcore: DIFFICULTY_PROFILES[2],
} as const;

/**
 * Financial Crisis Committee (Bailout / Restructuring) parameters replacing destructive
 * total-wipe bankruptcy in Cozy and Standard profiles.
 */
export const BAILOUT_CONFIG: BailoutConfig = {
  bridgeLoanBaseCash: 1800,
  bridgeLoanMinHeadroom: 1200,
  bridgeLoanInterestMultiplier: 1.15,
  bridgeLoanPositiveNetRepaymentRatio: 0.2,
  vcRoundBaseCash: 3000,
  vcRoundMinHeadroom: 2000,
  vcMilestoneDurationTicks: 120,
  vcMilestoneTargetSla: 0.88,
  vcMilestoneSuccessRep: 6,
  vcMilestoneFailRep: -5,
  restructuringBaseFloor: 900,
  restructuringSalvageRate: 0.75,
  restructuringBoostDurationTicks: 90,
} as const;
