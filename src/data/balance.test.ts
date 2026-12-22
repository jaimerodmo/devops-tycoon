import { describe, expect, it } from 'vitest';
import {
  ALL_HARDWARE,
  ALL_TECH_TREE,
  BURNOUT_CONFIG,
  CLIENT_CONTRACTS,
  COMPUTE_RESOURCE_CONFIG,
  CONTRACTS_BY_ID,
  CONTRACTS_CONFIG,
  ECONOMY_CONFIG,
  ERA1_HARDWARE,
  ERA1_INCIDENTS,
  ERA1_INITIAL_INVENTORY,
  ERA1_RACK_CABINETS,
  ERA1_RACK_INITIAL_SETUP,
  ERA1_TECH_TREE,
  ERA1_TRAFFIC_CONFIG,
  ERA2_HARDWARE,
  ERA2_TECH_TREE,
  ERA2_UNLOCK_REQUIREMENT,
  ERA3_UNLOCK_REQUIREMENT,
  ERAS,
  GRID_TIERS,
  HARDWARE_BY_ID,
  INCIDENT_CONFIG,
  INCIDENT_FIX_BY_ROOT_CAUSE,
  INCIDENTS_BY_ID,
  ONBOARDING_STEP_ORDER,
  ONBOARDING_STEPS,
  POWER_CONFIG,
  POWER_ZONE_CONFIG,
  RACK_ARCHITECTURE_CONFIG,
  RACK_CABINETS_BY_ID,
  ROOM_TIERS,
  ROOM_TIERS_BY_TIER,
  SIMULATION_CONFIG,
  SLA_CONFIG,
  TECH_BY_ID,
  TELEMETRY_CONFIG,
  THERMAL_CONFIG,
  WORLD_EVENTS,
  WORLD_EVENTS_BY_ID,
  WORLD_EVENTS_CONFIG,
} from './index.ts';
import type {
  ComputeSpecs,
  HardwareId,
  HardwareItem,
  NetworkSpecs,
  TechId,
  TechNode,
} from './types.ts';

function isUnitProbability(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

function getComputeSpecs(item: HardwareItem): ComputeSpecs {
  if (item.specs.kind !== 'compute') {
    throw new Error(`Expected compute specs for ${item.id}`);
  }
  return item.specs;
}

function getNetworkSpecs(item: HardwareItem): NetworkSpecs {
  if (item.specs.kind !== 'network') {
    throw new Error(`Expected network specs for ${item.id}`);
  }
  return item.specs;
}

function computeOpexPerTick(item: HardwareItem, powerMultiplier = 1): number {
  return (
    item.maintenanceCostPerTick +
    ((item.powerDrawWatts * powerMultiplier) / 1000) *
      ECONOMY_CONFIG.electricityCostPerKwTick
  );
}

function computeBaseTraffic(tick: number, reputation: number): number {
  const {
    initialBaseRps,
    asymptoticCapRps,
    logisticSlope,
    logisticMidpointTick,
    reputationTrafficSensitivity,
    neutralReputation,
  } = ERA1_TRAFFIC_CONFIG;

  const logistic = (t: number) =>
    1 / (1 + Math.exp(-logisticSlope * (t - logisticMidpointTick)));
  const l0 = logistic(0);
  const normalized = (logistic(tick) - l0) / (1 - l0);
  const repMultiplier =
    1 +
    reputationTrafficSensitivity *
      ((reputation - neutralReputation) / neutralReputation);

  return (
    (initialBaseRps + (asymptoticCapRps - initialBaseRps) * normalized) *
    repMultiplier
  );
}

function getThermalBand(roomTempC: number) {
  const band = THERMAL_CONFIG.bands.find(
    (entry) =>
      roomTempC >= entry.minTempC &&
      (entry.maxTempC === null || roomTempC < entry.maxTempC),
  );
  if (!band) {
    throw new Error(`No thermal band matched ${roomTempC} °C`);
  }
  return band;
}

function getSlaBand(rollingSla: number) {
  const clamped = Math.max(0, Math.min(1, rollingSla));
  const band = SLA_CONFIG.bands.find((entry) =>
    entry.maxSla === 1
      ? clamped >= entry.minSla && clamped <= entry.maxSla
      : clamped >= entry.minSla && clamped < entry.maxSla,
  );
  if (!band) {
    throw new Error(`No SLA band matched ${rollingSla}`);
  }
  return band;
}

type OpenerStrategy = 'rack1u' | 'towerFirst' | 'logrotateFirst';

interface ProgressionSimulationResult {
  readonly unlockedEra2: boolean;
  readonly capstoneStartTick: number | null;
  readonly capstoneCompleteTick: number | null;
  readonly finalBudget: number;
  readonly minBudget: number;
  readonly minRollingSlaAfterWarmup: number;
  readonly maxTempC: number;
  readonly maxRackUnitsUsed: number;
  readonly exceededPowerBudget: boolean;
  readonly finalReputation: number;
  readonly finalRollingSla: number;
  readonly sustainedTicksAchieved: number;
}

/**
 * Simplified headless Era 1 progression simulator consuming exclusively src/data/ constants.
 * Used to prove mathematical reachability of Era 2 within the 10-15 minute target window.
 */
function simulateEra1Progression(
  strategy: OpenerStrategy,
  incidentCostDragPerTick = 0,
): ProgressionSimulationResult {
  let budget = ECONOMY_CONFIG.initialBudget;
  let reputation = SLA_CONFIG.initialReputation;
  let slaTrafficMultiplier = SLA_CONFIG.initialTrafficMultiplier;
  let roomTempC = THERMAL_CONFIG.ambientTempC;

  const inventory: Record<HardwareId, number> = {
    hw_tower_recycled: 0,
    hw_rack_1u: 0,
    hw_rack_2u_ent: 0,
    hw_blade_hypervisor: 0,
    hw_firewall_edge: 0,
    hw_switch_basic: 0,
    hw_switch_gigabit: 0,
    hw_cooling_ac_basic: 0,
    hw_cooling_crac: 0,
    hw_cooling_chiller: 0,
    hw_ups_basic: 0,
    hw_ups_floor: 0,
  };
  for (const placement of ERA1_INITIAL_INVENTORY) {
    inventory[placement.hardwareId] += placement.quantity;
  }

  const pendingOrders: Array<{ hardwareId: HardwareId; arriveTick: number }> =
    [];
  const completedTechs = new Set<TechId>();
  let activeResearch: { techId: TechId; finishTick: number } | null = null;

  const techQueue: readonly TechId[] =
    strategy === 'logrotateFirst'
      ? [
          'tech_bash_logrotate',
          'tech_cable_management',
          'tech_gigabit_networking',
          'tech_ups_surge_protection',
          'tech_enterprise_hardware',
          'tech_basic_monitoring',
          'tech_watchdog_daemon',
          'tech_hot_cold_aisle',
        ]
      : [
          'tech_cable_management',
          'tech_gigabit_networking',
          'tech_bash_logrotate',
          'tech_ups_surge_protection',
          'tech_enterprise_hardware',
          'tech_basic_monitoring',
          'tech_watchdog_daemon',
          'tech_hot_cold_aisle',
        ];
  let nextTechIndex = 0;

  let capstoneStartTick: number | null = null;
  let capstoneCompleteTick: number | null = null;
  let sustainedTicks = 0;
  let maxSustainedTicks = 0;
  let cycleRevenue = 0;
  let minBudget = budget;
  let minRollingSlaAfterWarmup = 1.0;
  let maxTempC = roomTempC;
  let maxRackUnitsUsed = 0;
  let exceededPowerBudget = false;
  let lastRollingSla = 1.0;

  const availabilityWindow: number[] = [];
  const servedRpsWindow: number[] = [];

  const pendingCount = (id: HardwareId): number =>
    pendingOrders.filter((order) => order.hardwareId === id).length;

  const totalLeadTime = (id: HardwareId): number =>
    HARDWARE_BY_ID[id].deliveryTicks + HARDWARE_BY_ID[id].installTicks;

  const tryPurchase = (id: HardwareId, tick: number): boolean => {
    const item = HARDWARE_BY_ID[id];
    if (budget < item.purchaseCost) {
      return false;
    }
    budget -= item.purchaseCost;
    pendingOrders.push({
      hardwareId: id,
      arriveTick: tick + totalLeadTime(id),
    });
    return true;
  };

  const maxTicks = SIMULATION_CONFIG.era1TargetDurationMaxTicks;
  const towerSpecs = getComputeSpecs(HARDWARE_BY_ID.hw_tower_recycled);
  const rack1uSpecs = getComputeSpecs(HARDWARE_BY_ID.hw_rack_1u);
  const rack2uSpecs = getComputeSpecs(HARDWARE_BY_ID.hw_rack_2u_ent);
  const basicSwitchSpecs = getNetworkSpecs(HARDWARE_BY_ID.hw_switch_basic);
  const gigabitSwitchSpecs = getNetworkSpecs(HARDWARE_BY_ID.hw_switch_gigabit);

  for (let tick = 0; tick <= maxTicks; tick++) {
    // 1. Complete arriving deliveries and retire obsolete hardware when upgrading.
    for (let i = pendingOrders.length - 1; i >= 0; i--) {
      if (pendingOrders[i].arriveTick <= tick) {
        const arrived = pendingOrders.splice(i, 1)[0];
        inventory[arrived.hardwareId] += 1;

        if (
          arrived.hardwareId === 'hw_switch_gigabit' &&
          inventory.hw_switch_basic > 0
        ) {
          inventory.hw_switch_basic -= 1;
          budget +=
            HARDWARE_BY_ID.hw_switch_basic.purchaseCost *
            ECONOMY_CONFIG.salvageRefundRate;
        }

        if (
          arrived.hardwareId === 'hw_rack_1u' &&
          inventory.hw_rack_1u >= 3 &&
          inventory.hw_tower_recycled > 0
        ) {
          inventory.hw_tower_recycled -= 1;
          budget +=
            HARDWARE_BY_ID.hw_tower_recycled.purchaseCost *
            ECONOMY_CONFIG.salvageRefundRate;
        }

        if (
          arrived.hardwareId === 'hw_rack_2u_ent' &&
          inventory.hw_tower_recycled > 0
        ) {
          budget +=
            inventory.hw_tower_recycled *
            HARDWARE_BY_ID.hw_tower_recycled.purchaseCost *
            ECONOMY_CONFIG.salvageRefundRate;
          inventory.hw_tower_recycled = 0;
        }
      }
    }

    // 2. Complete active research.
    if (activeResearch && activeResearch.finishTick <= tick) {
      completedTechs.add(activeResearch.techId);
      if (activeResearch.techId === ERA2_UNLOCK_REQUIREMENT.requiredTechId) {
        capstoneCompleteTick = tick;
      }
      activeResearch = null;
    }

    // 3. Compute effective capacities and room constraints.
    const hasEnterprise = completedTechs.has('tech_enterprise_hardware');
    const hasHotCold = completedTechs.has('tech_hot_cold_aisle');
    const hasLogrotate = completedTechs.has('tech_bash_logrotate');
    const maxPowerWatts = hasEnterprise
      ? SIMULATION_CONFIG.upgradedMaxPowerWatts
      : SIMULATION_CONFIG.initialMaxPowerWatts;
    const acPowerMultiplier = hasHotCold ? 0.85 : 1.0;
    const acCoolingMultiplier = hasHotCold ? 1.25 : 1.0;
    const cpuOverheadMultiplier = hasLogrotate ? 0.98 : 1.0;

    const rackUnitsUsed = ERA1_HARDWARE.reduce(
      (sum, item) => sum + inventory[item.id] * item.rackUnits,
      0,
    );
    maxRackUnitsUsed = Math.max(maxRackUnitsUsed, rackUnitsUsed);

    const totalWatts = ERA1_HARDWARE.reduce((sum, item) => {
      const mult = item.category === 'cooling' ? acPowerMultiplier : 1.0;
      return sum + inventory[item.id] * item.powerDrawWatts * mult;
    }, 0);
    if (totalWatts > maxPowerWatts) {
      exceededPowerBudget = true;
    }

    const switchCapacityRps =
      inventory.hw_switch_gigabit > 0
        ? gigabitSwitchSpecs.maxRps
        : inventory.hw_switch_basic > 0
          ? basicSwitchSpecs.maxRps
          : 0;

    const nominalComputeRps =
      inventory.hw_tower_recycled * towerSpecs.nominalRps +
      inventory.hw_rack_1u * rack1uSpecs.nominalRps +
      inventory.hw_rack_2u_ent * rack2uSpecs.nominalRps;

    const thermalBand = getThermalBand(roomTempC);
    const effectiveComputeRps =
      nominalComputeRps *
      cpuOverheadMultiplier *
      thermalBand.performanceMultiplier;

    // 4. Traffic routing & tick availability (organic + starter SMB + Era 1 client contract).
    const starterContract = CONTRACTS_BY_ID.ctr_starter_smb;
    const activeStartupContract =
      tick >= 90 && effectiveComputeRps >= 140
        ? CONTRACTS_BY_ID.ctr_kebabdelivery
        : null;
    const activeEcomContract =
      tick >= 240 && effectiveComputeRps >= 320
        ? CONTRACTS_BY_ID.ctr_zapaflash
        : null;
    const contractDemandRps =
      starterContract.demandRps * slaTrafficMultiplier +
      (activeStartupContract?.demandRps ?? 0) +
      (activeEcomContract?.demandRps ?? 0);
    const waveMultiplier =
      1 +
      ERA1_TRAFFIC_CONFIG.cycleAmplitude *
        Math.sin((2 * Math.PI * tick) / ERA1_TRAFFIC_CONFIG.cyclePeriodTicks);
    const incomingRps =
      Math.max(
        ERA1_TRAFFIC_CONFIG.floorRps,
        computeBaseTraffic(tick, reputation) *
          slaTrafficMultiplier *
          waveMultiplier,
      ) + contractDemandRps;
    const routedRps = Math.min(incomingRps, switchCapacityRps);
    const servedRps = Math.min(routedRps, effectiveComputeRps);
    const tickAvailability = incomingRps > 0 ? servedRps / incomingRps : 1.0;

    // 5. Revenue & OPEX.
    const repRevenueMultiplier =
      1 +
      ECONOMY_CONFIG.reputationRevenueBonusMax *
        ((reputation - ECONOMY_CONFIG.neutralReputation) /
          ECONOMY_CONFIG.neutralReputation);
    const starterContractPayout =
      starterContract.payoutPerTick *
      Math.max(0.5, slaTrafficMultiplier) *
      tickAvailability;
    const clientContractPayout =
      ((activeStartupContract?.payoutPerTick ?? 0) +
        (activeEcomContract?.payoutPerTick ?? 0)) *
      tickAvailability;
    const tickRevenue =
      (ECONOMY_CONFIG.baseContractRevenuePerTick *
        tickAvailability *
        slaTrafficMultiplier +
        servedRps * ECONOMY_CONFIG.revenuePerRequest) *
        repRevenueMultiplier +
      starterContractPayout +
      clientContractPayout;

    const tickMaintenance = ERA1_HARDWARE.reduce(
      (sum, item) => sum + inventory[item.id] * item.maintenanceCostPerTick,
      0,
    );
    const tickElectricity =
      (totalWatts / 1000) * ECONOMY_CONFIG.electricityCostPerKwTick;
    const tickOpex =
      tickMaintenance + tickElectricity + incidentCostDragPerTick;

    budget += tickRevenue - tickOpex;
    cycleRevenue += tickRevenue;
    minBudget = Math.min(minBudget, budget);

    // 6. Thermal dynamics (Newton's law ambient equilibrium).
    const cpuLoadRatio =
      effectiveComputeRps > 0
        ? Math.min(1, servedRps / effectiveComputeRps)
        : 0;
    const computeHeatFactor =
      THERMAL_CONFIG.computeIdleHeatRatio +
      THERMAL_CONFIG.computeLoadHeatRatio * cpuLoadRatio;
    const computeHeat =
      (inventory.hw_tower_recycled *
        HARDWARE_BY_ID.hw_tower_recycled.heatOutputUnits +
        inventory.hw_rack_1u * HARDWARE_BY_ID.hw_rack_1u.heatOutputUnits +
        inventory.hw_rack_2u_ent *
          HARDWARE_BY_ID.hw_rack_2u_ent.heatOutputUnits) *
      computeHeatFactor;
    const nonComputeHeat =
      inventory.hw_switch_basic *
        HARDWARE_BY_ID.hw_switch_basic.heatOutputUnits +
      inventory.hw_switch_gigabit *
        HARDWARE_BY_ID.hw_switch_gigabit.heatOutputUnits +
      inventory.hw_ups_basic * HARDWARE_BY_ID.hw_ups_basic.heatOutputUnits;
    const activeCooling =
      inventory.hw_cooling_ac_basic *
      HARDWARE_BY_ID.hw_cooling_ac_basic.coolingCapacityUnits *
      acCoolingMultiplier;
    const ambientDissipation =
      THERMAL_CONFIG.ambientDissipationPerDegree *
      (roomTempC - THERMAL_CONFIG.ambientTempC);
    const deltaTempC =
      (computeHeat +
        nonComputeHeat -
        THERMAL_CONFIG.passiveCoolingUnits -
        activeCooling -
        ambientDissipation) *
      THERMAL_CONFIG.thermalInertia;
    roomTempC = Math.max(THERMAL_CONFIG.ambientTempC, roomTempC + deltaTempC);
    maxTempC = Math.max(maxTempC, roomTempC);

    // 7. Rolling SLA, dynamic SLA traffic multiplier & sustained RPS tracking.
    availabilityWindow.push(tickAvailability);
    if (availabilityWindow.length > SIMULATION_CONFIG.slaRollingWindowTicks) {
      availabilityWindow.shift();
    }
    const rollingSla =
      availabilityWindow.reduce((sum, value) => sum + value, 0) /
      availabilityWindow.length;
    lastRollingSla = rollingSla;
    if (tick >= 45) {
      minRollingSlaAfterWarmup = Math.min(minRollingSlaAfterWarmup, rollingSla);
    }

    const tickSlaBand = getSlaBand(rollingSla);
    slaTrafficMultiplier = Math.max(
      SLA_CONFIG.minTrafficMultiplier,
      Math.min(
        SLA_CONFIG.maxTrafficMultiplier,
        slaTrafficMultiplier + tickSlaBand.trafficMultiplierDeltaPerTick,
      ),
    );

    servedRpsWindow.push(servedRps);
    if (servedRpsWindow.length > SIMULATION_CONFIG.sustainedRpsWindowTicks) {
      servedRpsWindow.shift();
    }
    const rollingServedRps =
      servedRpsWindow.reduce((sum, value) => sum + value, 0) /
      servedRpsWindow.length;

    if (rollingServedRps >= ERA2_UNLOCK_REQUIREMENT.sustainedRpsThreshold) {
      sustainedTicks += 1;
      maxSustainedTicks = Math.max(maxSustainedTicks, sustainedTicks);
    } else {
      sustainedTicks = 0;
    }

    // 8. Billing cycle settlement.
    if (tick > 0 && tick % SIMULATION_CONFIG.billingCycleTicks === 0) {
      const slaBand = getSlaBand(rollingSla);
      budget += cycleRevenue * slaBand.cycleRevenueBonusRate;
      budget -= cycleRevenue * slaBand.cycleRevenuePenaltyRate;
      budget -= slaBand.flatFine;
      reputation = Math.max(
        SLA_CONFIG.minReputation,
        Math.min(SLA_CONFIG.maxReputation, reputation + slaBand.reputationDelta),
      );
      cycleRevenue = 0;
    }

    if (capstoneCompleteTick !== null) {
      break;
    }

    // 9. Competent player decisions (anticipating shipping lead times & tech DAG).
    const plannedComputeRps =
      ((inventory.hw_tower_recycled + pendingCount('hw_tower_recycled')) *
        towerSpecs.nominalRps +
        (inventory.hw_rack_1u + pendingCount('hw_rack_1u')) *
          rack1uSpecs.nominalRps +
        (inventory.hw_rack_2u_ent + pendingCount('hw_rack_2u_ent')) *
          rack2uSpecs.nominalRps) *
      cpuOverheadMultiplier;
    const totalAcUnits =
      inventory.hw_cooling_ac_basic + pendingCount('hw_cooling_ac_basic');
    const totalGigSwitches =
      inventory.hw_switch_gigabit + pendingCount('hw_switch_gigabit');
    const totalUpsUnits =
      inventory.hw_ups_basic + pendingCount('hw_ups_basic');
    const projectedWatts =
      totalWatts +
      pendingOrders.reduce((sum, order) => {
        const item = HARDWARE_BY_ID[order.hardwareId];
        const mult = item.category === 'cooling' ? acPowerMultiplier : 1.0;
        return sum + item.powerDrawWatts * mult;
      }, 0);

    if (tick === 0) {
      tryPurchase(
        strategy === 'rack1u' ? 'hw_rack_1u' : 'hw_tower_recycled',
        tick,
      );
    }

    const computeLookahead = hasEnterprise ? 65 : 42;
    const peakMultiplier = 1 + ERA1_TRAFFIC_CONFIG.cycleAmplitude;
    const needCompute =
      computeBaseTraffic(tick + computeLookahead, reputation) * peakMultiplier +
        contractDemandRps >
      plannedComputeRps * 0.94;
    const needGigabitSwitch =
      computeBaseTraffic(tick + 35, reputation) * peakMultiplier +
        contractDemandRps >
        basicSwitchSpecs.maxRps - 2 && totalGigSwitches === 0;
    const projectedPeakHeat =
      (inventory.hw_tower_recycled + pendingCount('hw_tower_recycled')) *
        HARDWARE_BY_ID.hw_tower_recycled.heatOutputUnits +
      (inventory.hw_rack_1u + pendingCount('hw_rack_1u')) *
        HARDWARE_BY_ID.hw_rack_1u.heatOutputUnits +
      (inventory.hw_rack_2u_ent + pendingCount('hw_rack_2u_ent')) *
        HARDWARE_BY_ID.hw_rack_2u_ent.heatOutputUnits +
      2.5;
    const acMaxRoomUnits =
      HARDWARE_BY_ID.hw_cooling_ac_basic.specs.kind === 'cooling'
        ? HARDWARE_BY_ID.hw_cooling_ac_basic.specs.maxUnitsInRoom
        : 2;
    const needAc =
      totalAcUnits < acMaxRoomUnits &&
      (roomTempC > 25.5 ||
        projectedPeakHeat >
          THERMAL_CONFIG.passiveCoolingUnits +
            totalAcUnits *
              HARDWARE_BY_ID.hw_cooling_ac_basic.coolingCapacityUnits *
              acCoolingMultiplier +
            3.5);

    if (needGigabitSwitch && completedTechs.has('tech_gigabit_networking')) {
      tryPurchase('hw_switch_gigabit', tick);
    }
    if (
      needCompute &&
      !(needGigabitSwitch && completedTechs.has('tech_gigabit_networking'))
    ) {
      const totalTowers =
        inventory.hw_tower_recycled + pendingCount('hw_tower_recycled');
      const maxTowers =
        towerSpecs.maxUnitsInRoom ?? 4;
      if (
        hasEnterprise &&
        projectedWatts + HARDWARE_BY_ID.hw_rack_2u_ent.powerDrawWatts <=
          maxPowerWatts
      ) {
        tryPurchase('hw_rack_2u_ent', tick);
      } else if (
        strategy !== 'rack1u' &&
        totalTowers < maxTowers &&
        projectedWatts + HARDWARE_BY_ID.hw_tower_recycled.powerDrawWatts <=
          maxPowerWatts
      ) {
        tryPurchase('hw_tower_recycled', tick);
      } else if (
        projectedWatts + HARDWARE_BY_ID.hw_rack_1u.powerDrawWatts <=
        maxPowerWatts
      ) {
        tryPurchase('hw_rack_1u', tick);
      }
    }
    if (
      needAc &&
      projectedWatts +
        HARDWARE_BY_ID.hw_cooling_ac_basic.powerDrawWatts * acPowerMultiplier <=
        maxPowerWatts
    ) {
      tryPurchase('hw_cooling_ac_basic', tick);
    }
    if (
      !needCompute &&
      !needAc &&
      !needGigabitSwitch &&
      completedTechs.has('tech_ups_surge_protection') &&
      totalUpsUnits === 0 &&
      budget >= HARDWARE_BY_ID.hw_ups_basic.purchaseCost + 250 &&
      projectedWatts + HARDWARE_BY_ID.hw_ups_basic.powerDrawWatts <=
        maxPowerWatts
    ) {
      tryPurchase('hw_ups_basic', tick);
    }

    if (!activeResearch && tick >= 45) {
      const capstoneNode: TechNode =
        TECH_BY_ID[ERA2_UNLOCK_REQUIREMENT.requiredTechId];
      const capstonePrereqsMet = capstoneNode.prerequisites.every((prereq) =>
        completedTechs.has(prereq),
      );
      if (
        !completedTechs.has(capstoneNode.id) &&
        capstonePrereqsMet &&
        sustainedTicks >= ERA2_UNLOCK_REQUIREMENT.sustainedTicks &&
        rollingSla >= ERA2_UNLOCK_REQUIREMENT.minRollingSla &&
        reputation >= ERA2_UNLOCK_REQUIREMENT.minReputation &&
        budget >= ERA2_UNLOCK_REQUIREMENT.minBudget
      ) {
        budget -= capstoneNode.moneyCost;
        activeResearch = {
          techId: capstoneNode.id,
          finishTick: tick + capstoneNode.researchTicks,
        };
        capstoneStartTick = tick;
      } else if (nextTechIndex < techQueue.length) {
        const candidateId = techQueue[nextTechIndex];
        const candidateNode = TECH_BY_ID[candidateId];
        const prereqsMet = candidateNode.prerequisites.every((prereq) =>
          completedTechs.has(prereq),
        );
        const prioritizeNetworkTech =
          (candidateId === 'tech_cable_management' ||
            candidateId === 'tech_gigabit_networking') &&
          computeBaseTraffic(tick + 100, reputation) * peakMultiplier >
            basicSwitchSpecs.maxRps - 5;
        const hardwareReserve = prioritizeNetworkTech
          ? 0
          : needGigabitSwitch && completedTechs.has('tech_gigabit_networking')
            ? HARDWARE_BY_ID.hw_switch_gigabit.purchaseCost
            : needCompute
              ? hasEnterprise
                ? HARDWARE_BY_ID.hw_rack_2u_ent.purchaseCost
                : HARDWARE_BY_ID.hw_rack_1u.purchaseCost
              : needAc
                ? HARDWARE_BY_ID.hw_cooling_ac_basic.purchaseCost
                : 0;
        if (prereqsMet && budget >= candidateNode.moneyCost + hardwareReserve) {
          budget -= candidateNode.moneyCost;
          activeResearch = {
            techId: candidateNode.id,
            finishTick: tick + candidateNode.researchTicks,
          };
          nextTechIndex += 1;
        }
      }
    }
  }

  return {
    unlockedEra2: capstoneCompleteTick !== null,
    capstoneStartTick,
    capstoneCompleteTick,
    finalBudget: budget,
    minBudget,
    minRollingSlaAfterWarmup,
    maxTempC,
    maxRackUnitsUsed,
    exceededPowerBudget,
    finalReputation: reputation,
    finalRollingSla: lastRollingSla,
    sustainedTicksAchieved: maxSustainedTicks,
  };
}

describe('Era 1 Data Invariants & Sanity', () => {
  it('validates non-negative costs, positive capacities, and bounded ranges across all hardware', () => {
    expect(ERA1_HARDWARE.length).toBeGreaterThanOrEqual(7);
    const seenIds = new Set<string>();

    for (const item of ERA1_HARDWARE) {
      expect(seenIds.has(item.id)).toBe(false);
      seenIds.add(item.id);
      expect(HARDWARE_BY_ID[item.id]).toBe(item);

      expect(item.era).toBe(1);
      expect(item.rackUnits).toBeGreaterThanOrEqual(0);
      expect(item.purchaseCost).toBeGreaterThan(0);
      expect(item.maintenanceCostPerTick).toBeGreaterThanOrEqual(0);
      expect(item.deliveryTicks).toBeGreaterThan(0);
      expect(item.installTicks).toBeGreaterThan(0);
      expect(item.installBurnoutCost).toBeGreaterThanOrEqual(0);
      expect(item.powerDrawWatts).toBeGreaterThanOrEqual(0);
      expect(item.heatOutputUnits).toBeGreaterThanOrEqual(0);
      expect(item.coolingCapacityUnits).toBeGreaterThanOrEqual(0);
      expect(item.failureRateMultiplier).toBeGreaterThan(0);

      if (item.requiredTechId !== null) {
        expect(TECH_BY_ID[item.requiredTechId]).toBeDefined();
      }

      switch (item.specs.kind) {
        case 'compute':
          expect(item.specs.nominalRps).toBeGreaterThan(0);
          expect(item.specs.cpuCores).toBeGreaterThan(0);
          expect(item.specs.ramGb).toBeGreaterThan(0);
          expect(item.specs.diskGb).toBeGreaterThan(0);
          expect(item.specs.baseDiskUsedRatio).toBeGreaterThanOrEqual(0);
          expect(item.specs.baseDiskUsedRatio).toBeLessThan(1);
          expect(item.specs.nicMbps).toBeGreaterThan(0);
          break;
        case 'network':
          expect(item.specs.ports).toBeGreaterThan(0);
          expect(item.specs.maxRps).toBeGreaterThan(0);
          expect(item.specs.portSpeedMbps).toBeGreaterThan(0);
          expect(isUnitProbability(item.specs.networkFaultMultiplier)).toBe(
            true,
          );
          break;
        case 'cooling':
          expect(item.specs.coolingCapacityUnits).toBeGreaterThan(0);
          expect(item.specs.coolingCapacityUnits).toBe(
            item.coolingCapacityUnits,
          );
          expect(item.specs.maxUnitsInRoom).toBeGreaterThan(0);
          break;
        case 'power':
          expect(item.specs.backupCapacityWatts).toBeGreaterThan(0);
          expect(item.specs.backupDurationTicks).toBeGreaterThan(0);
          expect(isUnitProbability(item.specs.psuFailureMultiplier)).toBe(true);
          break;
      }
    }
  });

  it('validates all incident probabilities are in [0, 1] and effects/costs are non-negative', () => {
    expect(ERA1_INCIDENTS.length).toBe(6);
    const seenIds = new Set<string>();

    for (const incident of ERA1_INCIDENTS) {
      expect(seenIds.has(incident.id)).toBe(false);
      seenIds.add(incident.id);
      expect(INCIDENTS_BY_ID[incident.id]).toBe(incident);

      expect(isUnitProbability(incident.trigger.baseProbPerTick)).toBe(true);
      expect(incident.trigger.minTick).toBeGreaterThanOrEqual(0);
      expect(incident.trigger.cooldownTicks).toBeGreaterThanOrEqual(0);

      if (incident.trigger.hardwareMitigationMultiplier !== undefined) {
        expect(
          isUnitProbability(incident.trigger.hardwareMitigationMultiplier),
        ).toBe(true);
      }
      if (incident.trigger.techMitigationMultiplier !== undefined) {
        expect(
          isUnitProbability(incident.trigger.techMitigationMultiplier),
        ).toBe(true);
      }
      if (incident.trigger.mitigatedByTechId !== undefined) {
        expect(TECH_BY_ID[incident.trigger.mitigatedByTechId]).toBeDefined();
      }

      expect(isUnitProbability(incident.effects.effectiveRpsMultiplier)).toBe(
        true,
      );
      expect(isUnitProbability(incident.effects.powerDrawMultiplier)).toBe(
        true,
      );
      expect(isUnitProbability(incident.effects.heatOutputMultiplier)).toBe(
        true,
      );
      if (incident.effects.switchUplinkFailureChance !== undefined) {
        expect(
          isUnitProbability(incident.effects.switchUplinkFailureChance),
        ).toBe(true);
      }
      if (incident.effects.surviveSlaThreshold !== undefined) {
        expect(isUnitProbability(incident.effects.surviveSlaThreshold)).toBe(
          true,
        );
      }
      if (
        incident.effects.trafficMultiplierMin !== undefined &&
        incident.effects.trafficMultiplierMax !== undefined
      ) {
        expect(incident.effects.trafficMultiplierMin).toBeGreaterThan(1);
        expect(incident.effects.trafficMultiplierMax).toBeGreaterThanOrEqual(
          incident.effects.trafficMultiplierMin,
        );
      }

      expect(incident.resolution.durationTicks).toBeGreaterThan(0);
      expect(incident.resolution.moneyCost).toBeGreaterThanOrEqual(0);
      expect(incident.resolution.burnoutCost).toBeGreaterThanOrEqual(0);
      if (incident.resolution.slaPenaltyReductionRatio !== undefined) {
        expect(
          isUnitProbability(incident.resolution.slaPenaltyReductionRatio),
        ).toBe(true);
      }
      if (incident.resolution.automatedByTechId !== undefined) {
        expect(TECH_BY_ID[incident.resolution.automatedByTechId]).toBeDefined();
      }
      if (incident.resolution.reducedBurnoutByTechId !== undefined) {
        expect(
          TECH_BY_ID[incident.resolution.reducedBurnoutByTechId],
        ).toBeDefined();
      }

      expect(incident.symptomText.length).toBeGreaterThan(0);
      if (incident.rootCause !== null) {
        expect(INCIDENT_FIX_BY_ROOT_CAUSE[incident.rootCause]).toBeDefined();
      }
    }

    expect(
      INCIDENT_CONFIG.globalCooldownTicksAfterResolution,
    ).toBeGreaterThanOrEqual(45);
    expect(
      INCIDENT_CONFIG.globalCooldownTicksAfterResolution,
    ).toBeLessThanOrEqual(60);
    expect(INCIDENT_CONFIG.wrongFixBurnoutPenalty).toBe(5);
    expect(INCIDENT_CONFIG.correctFixBurnoutRelief).toBeGreaterThan(0);
    expect(INCIDENT_CONFIG.replacePartMoneyCost).toBeGreaterThan(0);
    expect(
      INCIDENTS_BY_ID.inc_disk_full_logs.effects.effectiveRpsMultiplier,
    ).toBeGreaterThanOrEqual(0.3);
    expect(
      INCIDENTS_BY_ID.inc_disk_full_logs.effects.effectiveRpsMultiplier,
    ).toBeLessThanOrEqual(0.5);
  });

  it('validates the Era 1 tech tree is an acyclic DAG with bidirectional hardware unlocks', () => {
    expect(ERA1_TECH_TREE.length).toBe(13);

    // Check unique IDs, positive costs/ticks, and valid references
    const visiting = new Set<TechId>();
    const visited = new Set<TechId>();

    const checkAcyclic = (techId: TechId) => {
      if (visited.has(techId)) return;
      if (visiting.has(techId)) {
        throw new Error(`Cycle detected in tech tree at ${techId}`);
      }
      visiting.add(techId);
      const node = TECH_BY_ID[techId];
      expect(node).toBeDefined();
      expect(node.moneyCost).toBeGreaterThan(0);
      expect(node.researchTicks).toBeGreaterThan(0);

      for (const prereq of node.prerequisites) {
        expect(TECH_BY_ID[prereq]).toBeDefined();
        checkAcyclic(prereq);
      }
      for (const hwId of node.unlocksHardwareIds) {
        const hw = HARDWARE_BY_ID[hwId];
        expect(hw).toBeDefined();
        expect(hw.requiredTechId).toBe(node.id);
      }

      visiting.delete(techId);
      visited.add(techId);
    };

    for (const node of ERA1_TECH_TREE) {
      checkAcyclic(node.id);
    }

    // Verify Era 2 capstone link
    const capstone = TECH_BY_ID[ERA2_UNLOCK_REQUIREMENT.requiredTechId];
    expect(capstone).toBeDefined();
    expect(capstone.unlocksEraId).toBe(ERA2_UNLOCK_REQUIREMENT.targetEra);
    expect(ERAS.find((era) => era.id === 2)?.unlockRequirement).toEqual(
      ERA2_UNLOCK_REQUIREMENT,
    );
  });

  it('validates economy, traffic, thermal, burnout, SLA, and compute resource ranges & band continuity', () => {
    expect(SIMULATION_CONFIG.tickDurationRealSec).toBeGreaterThan(0);
    expect(SIMULATION_CONFIG.billingCycleTicks).toBeGreaterThan(0);
    expect(SIMULATION_CONFIG.era1TargetDurationMinTicks).toBeLessThan(
      SIMULATION_CONFIG.era1TargetDurationMaxTicks,
    );
    expect(SIMULATION_CONFIG.upgradedMaxPowerWatts).toBeGreaterThan(
      SIMULATION_CONFIG.initialMaxPowerWatts,
    );

    expect(ECONOMY_CONFIG.initialBudget).toBeGreaterThan(0);
    expect(ECONOMY_CONFIG.baseContractRevenuePerTick).toBeGreaterThanOrEqual(0);
    expect(ECONOMY_CONFIG.revenuePerRequest).toBeGreaterThan(0);
    expect(isUnitProbability(ECONOMY_CONFIG.reputationRevenueBonusMax)).toBe(
      true,
    );
    expect(ECONOMY_CONFIG.electricityCostPerKwTick).toBeGreaterThan(0);
    expect(isUnitProbability(ECONOMY_CONFIG.salvageRefundRate)).toBe(true);
    expect(ECONOMY_CONFIG.overdraftLimit).toBeLessThan(0);
    expect(ECONOMY_CONFIG.bankruptcyGraceTicks).toBeGreaterThan(0);

    // Traffic curve monotonicity & exact t=0 anchor
    expect(ERA1_TRAFFIC_CONFIG.initialBaseRps).toBeGreaterThan(0);
    expect(ERA1_TRAFFIC_CONFIG.asymptoticCapRps).toBeGreaterThan(
      ERA2_UNLOCK_REQUIREMENT.sustainedRpsThreshold,
    );
    expect(isUnitProbability(ERA1_TRAFFIC_CONFIG.cycleAmplitude)).toBe(true);
    expect(isUnitProbability(ERA1_TRAFFIC_CONFIG.noiseMaxAmplitude)).toBe(true);
    expect(computeBaseTraffic(0, SLA_CONFIG.initialReputation)).toBeCloseTo(
      ERA1_TRAFFIC_CONFIG.initialBaseRps,
      6,
    );
    expect(computeBaseTraffic(300, 50)).toBeGreaterThan(
      computeBaseTraffic(60, 50),
    );
    expect(computeBaseTraffic(600, 50)).toBeGreaterThan(
      computeBaseTraffic(300, 50),
    );

    // Thermal bands: contiguous & monotonic performance drop / wear rise
    expect(
      THERMAL_CONFIG.computeIdleHeatRatio + THERMAL_CONFIG.computeLoadHeatRatio,
    ).toBeCloseTo(1.0, 6);
    expect(THERMAL_CONFIG.ambientDissipationPerDegree).toBeGreaterThan(0);
    expect(THERMAL_CONFIG.thermalInertia).toBeGreaterThan(0);
    for (let i = 0; i < THERMAL_CONFIG.bands.length; i++) {
      const band = THERMAL_CONFIG.bands[i];
      expect(isUnitProbability(band.performanceMultiplier)).toBe(true);
      expect(band.wearMultiplier).toBeGreaterThanOrEqual(1);
      if (i > 0) {
        const prev = THERMAL_CONFIG.bands[i - 1];
        expect(prev.maxTempC).toBe(band.minTempC);
        expect(band.performanceMultiplier).toBeLessThanOrEqual(
          prev.performanceMultiplier,
        );
        expect(band.wearMultiplier).toBeGreaterThanOrEqual(prev.wearMultiplier);
      }
    }

    // Burnout bands: cover [0, 100] contiguously
    expect(BURNOUT_CONFIG.minBurnout).toBe(0);
    expect(BURNOUT_CONFIG.maxBurnout).toBe(100);
    expect(BURNOUT_CONFIG.bands[0].minBurnout).toBe(0);
    expect(
      BURNOUT_CONFIG.bands[BURNOUT_CONFIG.bands.length - 1].maxBurnout,
    ).toBe(100);
    for (let i = 0; i < BURNOUT_CONFIG.bands.length; i++) {
      const band = BURNOUT_CONFIG.bands[i];
      expect(isUnitProbability(band.humanMistakeChance)).toBe(true);
      if (i > 0) {
        expect(band.minBurnout).toBe(BURNOUT_CONFIG.bands[i - 1].maxBurnout + 1);
      }
    }

    // SLA bands: cover [0, 1] contiguously from highest to lowest & dynamic traffic multiplier bounds
    expect(SLA_CONFIG.minTrafficMultiplier).toBeGreaterThan(0);
    expect(SLA_CONFIG.minTrafficMultiplier).toBeLessThan(
      SLA_CONFIG.initialTrafficMultiplier,
    );
    expect(SLA_CONFIG.initialTrafficMultiplier).toBeLessThanOrEqual(
      SLA_CONFIG.maxTrafficMultiplier,
    );
    expect(SLA_CONFIG.maxTrafficMultiplier).toBe(1.0);
    expect(SLA_CONFIG.bands[0].maxSla).toBe(1);
    expect(SLA_CONFIG.bands[SLA_CONFIG.bands.length - 1].minSla).toBe(0);
    for (let i = 0; i < SLA_CONFIG.bands.length; i++) {
      const band = SLA_CONFIG.bands[i];
      expect(isUnitProbability(band.minSla)).toBe(true);
      expect(isUnitProbability(band.maxSla)).toBe(true);
      expect(isUnitProbability(band.cycleRevenueBonusRate)).toBe(true);
      expect(isUnitProbability(band.cycleRevenuePenaltyRate)).toBe(true);
      expect(band.flatFine).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(band.trafficMultiplierDeltaPerTick)).toBe(true);
      if (band.id === 'excellent' || band.id === 'met') {
        expect(band.trafficMultiplierDeltaPerTick).toBeGreaterThan(0);
      } else {
        expect(band.trafficMultiplierDeltaPerTick).toBeLessThan(0);
      }
      if (i > 0) {
        expect(band.maxSla).toBe(SLA_CONFIG.bands[i - 1].minSla);
        expect(band.reputationDelta).toBeLessThan(
          SLA_CONFIG.bands[i - 1].reputationDelta,
        );
        expect(band.trafficMultiplierDeltaPerTick).toBeLessThan(
          SLA_CONFIG.bands[i - 1].trafficMultiplierDeltaPerTick,
        );
      }
    }

    // Compute resource thresholds
    expect(isUnitProbability(COMPUTE_RESOURCE_CONFIG.baseRamRatio)).toBe(true);
    expect(isUnitProbability(COMPUTE_RESOURCE_CONFIG.ramSwapThresholdRatio)).toBe(
      true,
    );
    expect(
      isUnitProbability(COMPUTE_RESOURCE_CONFIG.ramSwapThroughputMultiplier),
    ).toBe(true);
    expect(
      COMPUTE_RESOURCE_CONFIG.diskWarningThresholdRatio,
    ).toBeLessThan(COMPUTE_RESOURCE_CONFIG.diskFullThresholdRatio);
    expect(COMPUTE_RESOURCE_CONFIG.logGrowthGbPerServedReq).toBeGreaterThan(0);
  });
});

describe('Startup Survivability & Hardware ROI Balance', () => {
  it('ensures initial budget and starter setup survive opening minutes with positive cashflow and safe heat', () => {
    // Initial inventory fits room limits
    const initialRackU = ERA1_INITIAL_INVENTORY.reduce(
      (sum, entry) => sum + HARDWARE_BY_ID[entry.hardwareId].rackUnits * entry.quantity,
      0,
    );
    const initialWatts = ERA1_INITIAL_INVENTORY.reduce(
      (sum, entry) =>
        sum + HARDWARE_BY_ID[entry.hardwareId].powerDrawWatts * entry.quantity,
      0,
    );
    expect(initialRackU).toBeLessThanOrEqual(SIMULATION_CONFIG.initialRackUnits);
    expect(initialWatts).toBeLessThanOrEqual(
      SIMULATION_CONFIG.initialMaxPowerWatts,
    );

    // Initial budget ($1,600) allows buying 1-3 Towers ($480) or 1x 1U ($1,250) while gating 2U Enterprise ($3,200)
    expect(ECONOMY_CONFIG.initialBudget).toBeGreaterThan(
      HARDWARE_BY_ID.hw_tower_recycled.purchaseCost * 2,
    );
    expect(ECONOMY_CONFIG.initialBudget).toBeGreaterThan(
      HARDWARE_BY_ID.hw_rack_1u.purchaseCost,
    );
    expect(HARDWARE_BY_ID.hw_rack_2u_ent.purchaseCost).toBeGreaterThan(
      ECONOMY_CONFIG.initialBudget,
    );

    // Starter compute & switch exceed initial demand
    const starterComputeRps = getComputeSpecs(
      HARDWARE_BY_ID.hw_tower_recycled,
    ).nominalRps;
    const starterSwitchRps = getNetworkSpecs(
      HARDWARE_BY_ID.hw_switch_basic,
    ).maxRps;
    expect(starterComputeRps).toBeGreaterThan(
      ERA1_TRAFFIC_CONFIG.initialBaseRps,
    );
    expect(starterSwitchRps).toBeGreaterThan(starterComputeRps);

    // Initial tick has positive net income (including starter SMB baseline contract) and stays below passive cooling limit
    const starterContract = CONTRACTS_BY_ID.ctr_starter_smb;
    const initialOpex = ERA1_INITIAL_INVENTORY.reduce(
      (sum, entry) =>
        sum + computeOpexPerTick(HARDWARE_BY_ID[entry.hardwareId]) * entry.quantity,
      0,
    );
    const initialRevenue =
      ECONOMY_CONFIG.baseContractRevenuePerTick +
      starterContract.payoutPerTick +
      (ERA1_TRAFFIC_CONFIG.initialBaseRps + starterContract.demandRps) *
        ECONOMY_CONFIG.revenuePerRequest;
    expect(initialRevenue).toBeGreaterThan(initialOpex);

    const maxInitialHeat = ERA1_INITIAL_INVENTORY.reduce(
      (sum, entry) =>
        sum + HARDWARE_BY_ID[entry.hardwareId].heatOutputUnits * entry.quantity,
      0,
    );
    expect(maxInitialHeat).toBeLessThanOrEqual(
      THERMAL_CONFIG.passiveCoolingUnits,
    );

    // Even with zero purchases for the first 120 ticks, the player never goes bankrupt
    let budget = ECONOMY_CONFIG.initialBudget;
    let minBudget = budget;
    for (let tick = 0; tick < 120; tick++) {
      const wave =
        1 +
        ERA1_TRAFFIC_CONFIG.cycleAmplitude *
          Math.sin((2 * Math.PI * tick) / ERA1_TRAFFIC_CONFIG.cyclePeriodTicks);
      const incoming =
        computeBaseTraffic(tick, 50) * wave + starterContract.demandRps;
      const served = Math.min(incoming, starterComputeRps);
      const avail = served / incoming;
      const rev =
        (ECONOMY_CONFIG.baseContractRevenuePerTick +
          starterContract.payoutPerTick) *
          avail +
        served * ECONOMY_CONFIG.revenuePerRequest;
      budget += rev - initialOpex;
      minBudget = Math.min(minBudget, budget);
    }
    expect(minBudget).toBeGreaterThan(ECONOMY_CONFIG.overdraftLimit);
    expect(budget).toBeGreaterThan(ECONOMY_CONFIG.initialBudget);
  });

  it('validates compute hardware ROI and non-degenerate strategic trade-offs (Tower initial RPS/$ lead vs 1U/2U density & Era 2 cap)', () => {
    const tower = HARDWARE_BY_ID.hw_tower_recycled;
    const rack1u = HARDWARE_BY_ID.hw_rack_1u;
    const rack2u = HARDWARE_BY_ID.hw_rack_2u_ent;

    const computeItems = [tower, rack1u, rack2u] as const;

    for (const item of computeItems) {
      const specs = getComputeSpecs(item);
      const opex = computeOpexPerTick(item);
      const netAt75 =
        specs.nominalRps * 0.75 * ECONOMY_CONFIG.revenuePerRequest - opex;
      const netAt100 =
        specs.nominalRps * ECONOMY_CONFIG.revenuePerRequest - opex;

      expect(netAt75).toBeGreaterThan(0);
      expect(netAt100).toBeGreaterThan(netAt75);

      const paybackTicks75 = item.purchaseCost / netAt75;
      expect(paybackTicks75).toBeGreaterThan(30);
      expect(paybackTicks75).toBeLessThan(300);
    }

    // Tower advantage: lowest upfront cost ($450-500), fastest delivery, 50 RPS, best initial RPS/$, no rack/ToR needed,
    // traded off against higher W/RPS (115W = 2.30 W/RPS) and higher failure rate (1.50x)
    const towerSpecs = getComputeSpecs(tower);
    const towerRps = towerSpecs.nominalRps;
    const rack1uRps = getComputeSpecs(rack1u).nominalRps;
    const rack2uRps = getComputeSpecs(rack2u).nominalRps;

    expect(tower.purchaseCost).toBeGreaterThanOrEqual(450);
    expect(tower.purchaseCost).toBeLessThanOrEqual(500);
    expect(tower.powerDrawWatts).toBe(115);
    expect(tower.failureRateMultiplier).toBeGreaterThan(
      rack1u.failureRateMultiplier,
    );
    expect(towerRps).toBe(50);
    expect(tower.mountType).toBe('floor');
    expect(towerSpecs.maxUnitsInRoom).toBe(4);
    expect(tower.deliveryTicks).toBeLessThan(rack1u.deliveryTicks);

    // Best initial RPS/$ ratio (lowest $/RPS) belongs to Tower, while floor tile limit caps total Tower RPS below Era 2's 300 RPS threshold
    expect(towerRps / tower.purchaseCost).toBeGreaterThan(
      rack1uRps / rack1u.purchaseCost,
    );
    expect(towerRps / tower.purchaseCost).toBeGreaterThan(
      rack2uRps / rack2u.purchaseCost,
    );
    expect(towerRps * (towerSpecs.maxUnitsInRoom ?? 4)).toBeLessThan(
      ERA2_UNLOCK_REQUIREMENT.sustainedRpsThreshold,
    );

    // Rack 1U scales inside 5U cabinets (360 RPS per single floor-tile cabinet vs 50 RPS per floor-tile Tower)
    expect(rack1uRps * 4).toBeGreaterThan(towerRps);

    // Rack 2U Enterprise beats Rack 1U on cabinet density (440 vs 360 RPS/rack), OPEX/RPS, W/RPS, Heat/RPS, and reliability
    // and beats Tower on W/RPS, Heat/RPS, OPEX/RPS, and reliability (gated by R&D + delivery)
    const cabCost = RACK_CABINETS_BY_ID.hw_rack_cabinet_5u.purchaseCost;
    expect((cabCost + 2 * rack2u.purchaseCost) / (2 * rack2uRps)).toBeLessThanOrEqual(
      (cabCost + 4 * rack1u.purchaseCost) / (4 * rack1uRps) + 0.5,
    );
    expect(computeOpexPerTick(rack2u) / rack2uRps).toBeLessThan(
      computeOpexPerTick(rack1u) / rack1uRps,
    );
    expect(computeOpexPerTick(rack2u) / rack2uRps).toBeLessThan(
      computeOpexPerTick(tower) / towerRps,
    );
    expect(rack2u.powerDrawWatts / rack2uRps).toBeLessThan(
      rack1u.powerDrawWatts / rack1uRps,
    );
    expect(rack2u.powerDrawWatts / rack2uRps).toBeLessThan(
      tower.powerDrawWatts / towerRps,
    );
    expect(rack2u.heatOutputUnits / rack2uRps).toBeLessThan(
      rack1u.heatOutputUnits / rack1uRps,
    );
    expect(rack2u.failureRateMultiplier).toBeLessThan(
      rack1u.failureRateMultiplier,
    );
    expect(rack2u.requiredTechId).toBe('tech_enterprise_hardware');
    expect(rack2u.deliveryTicks).toBeGreaterThan(rack1u.deliveryTicks);
  });

  it('ensures disk log growth makes /var/log saturation occur during early Era 1 without logrotate', () => {
    const towerSpecs = getComputeSpecs(HARDWARE_BY_ID.hw_tower_recycled);
    const freeDiskGb = towerSpecs.diskGb * (1 - towerSpecs.baseDiskUsedRatio);
    const avgEarlyRps = 20;
    const ticksToFull =
      freeDiskGb /
      (avgEarlyRps * COMPUTE_RESOURCE_CONFIG.logGrowthGbPerServedReq);

    expect(ticksToFull).toBeGreaterThan(60);
    expect(ticksToFull).toBeLessThan(200);
  });

  it('balances dynamic SLA traffic multiplier churn, recovery speed, and worst-case recoverability', () => {
    const excellentBand = getSlaBand(1.0);
    const metBand = getSlaBand(0.96);
    const minorBand = getSlaBand(0.9);
    const criticalBand = getSlaBand(0.5);

    const span =
      SLA_CONFIG.maxTrafficMultiplier - SLA_CONFIG.minTrafficMultiplier;
    const ticksToFloorCritical = Math.ceil(
      span / Math.abs(criticalBand.trafficMultiplierDeltaPerTick),
    );
    const ticksToRecoverExcellent = Math.ceil(
      span / excellentBand.trafficMultiplierDeltaPerTick,
    );
    const ticksToRecoverMet = Math.ceil(
      span / metBand.trafficMultiplierDeltaPerTick,
    );

    // Churn is fast enough to hurt (~1-2 cycles) while recovery takes meaningful sustained uptime (~2-3 cycles)
    expect(ticksToFloorCritical).toBeGreaterThanOrEqual(60);
    expect(ticksToFloorCritical).toBeLessThanOrEqual(120);
    expect(ticksToRecoverExcellent).toBeGreaterThanOrEqual(100);
    expect(ticksToRecoverExcellent).toBeLessThanOrEqual(240);
    expect(ticksToRecoverMet).toBeGreaterThan(ticksToRecoverExcellent);
    expect(Math.abs(criticalBand.trafficMultiplierDeltaPerTick)).toBeGreaterThan(
      Math.abs(minorBand.trafficMultiplierDeltaPerTick),
    );

    // Worst-case recoverability: even at minTrafficMultiplier and reputation 0,
    // starter hardware serving floorRps + scaled starter SMB stays cashflow positive once online
    const starterContract = CONTRACTS_BY_ID.ctr_starter_smb;
    const minRepRevMult =
      1 +
      ECONOMY_CONFIG.reputationRevenueBonusMax *
        ((SLA_CONFIG.minReputation - ECONOMY_CONFIG.neutralReputation) /
          ECONOMY_CONFIG.neutralReputation);
    const worstCaseRps =
      ERA1_TRAFFIC_CONFIG.floorRps +
      starterContract.demandRps * SLA_CONFIG.minTrafficMultiplier;
    const worstCaseFloorRev =
      (ECONOMY_CONFIG.baseContractRevenuePerTick *
        SLA_CONFIG.minTrafficMultiplier +
        worstCaseRps * ECONOMY_CONFIG.revenuePerRequest) *
        minRepRevMult +
      starterContract.payoutPerTick *
        Math.max(0.5, SLA_CONFIG.minTrafficMultiplier);
    const starterOpex = ERA1_INITIAL_INVENTORY.reduce(
      (sum, entry) =>
        sum + computeOpexPerTick(HARDWARE_BY_ID[entry.hardwareId]) * entry.quantity,
      0,
    );
    expect(worstCaseFloorRev).toBeGreaterThan(starterOpex);

    // Conversely, an over-expanded datacenter (3 Rack 1U + Gigabit + 1 A/C) bleeds cash at floor demand,
    // creating organic bankruptcy pressure if low SLA is left unresolved
    const heavyOpex =
      computeOpexPerTick(HARDWARE_BY_ID.hw_rack_1u) * 3 +
      computeOpexPerTick(HARDWARE_BY_ID.hw_switch_gigabit) +
      computeOpexPerTick(HARDWARE_BY_ID.hw_cooling_ac_basic);
    expect(worstCaseFloorRev).toBeLessThan(heavyOpex);
  });
});

describe('Era 1 → Era 2 Progression Reachability Simulation', () => {
  it('reaches Era 2 within the 10-15 minute target window with standard Rack 1U opener', () => {
    const result = simulateEra1Progression('rack1u');

    expect(result.unlockedEra2).toBe(true);
    expect(result.capstoneCompleteTick).not.toBeNull();
    expect(result.capstoneCompleteTick!).toBeGreaterThanOrEqual(
      SIMULATION_CONFIG.era1TargetDurationMinTicks,
    );
    expect(result.capstoneCompleteTick!).toBeLessThanOrEqual(
      SIMULATION_CONFIG.era1TargetDurationMaxTicks,
    );
    expect(result.minBudget).toBeGreaterThan(0);
    expect(result.maxRackUnitsUsed).toBeLessThanOrEqual(
      SIMULATION_CONFIG.initialRackUnits,
    );
    expect(result.exceededPowerBudget).toBe(false);
    expect(result.maxTempC).toBeLessThan(36.0);
    expect(result.finalReputation).toBeGreaterThanOrEqual(
      ERA2_UNLOCK_REQUIREMENT.minReputation,
    );
    expect(result.finalRollingSla).toBeGreaterThanOrEqual(
      ERA2_UNLOCK_REQUIREMENT.minRollingSla,
    );
    expect(result.sustainedTicksAchieved).toBeGreaterThanOrEqual(
      ERA2_UNLOCK_REQUIREMENT.sustainedTicks,
    );
  });

  it('supports alternative viable opening strategies (Tower-first and Logrotate-first)', () => {
    const towerFirst = simulateEra1Progression('towerFirst');
    const logrotateFirst = simulateEra1Progression('logrotateFirst');

    for (const result of [towerFirst, logrotateFirst]) {
      expect(result.unlockedEra2).toBe(true);
      expect(result.capstoneCompleteTick!).toBeGreaterThanOrEqual(
        SIMULATION_CONFIG.era1TargetDurationMinTicks,
      );
      expect(result.capstoneCompleteTick!).toBeLessThanOrEqual(
        SIMULATION_CONFIG.era1TargetDurationMaxTicks,
      );
      expect(result.minBudget).toBeGreaterThan(0);
      expect(result.exceededPowerBudget).toBe(false);
      expect(result.maxRackUnitsUsed).toBeLessThanOrEqual(
        SIMULATION_CONFIG.initialRackUnits,
      );
    }
  });

  it('remains achievable within 15 minutes even under sustained incident repair cost drag', () => {
    const stressedRun = simulateEra1Progression('rack1u', 1.2);

    expect(stressedRun.unlockedEra2).toBe(true);
    expect(stressedRun.capstoneCompleteTick!).toBeLessThanOrEqual(
      SIMULATION_CONFIG.era1TargetDurationMaxTicks,
    );
    expect(stressedRun.minBudget).toBeGreaterThan(ECONOMY_CONFIG.overdraftLimit);
    expect(stressedRun.exceededPowerBudget).toBe(false);
  });
});

describe('Era 1 5U Rack Cabinets, Perimeter/ToR Networking, UPS Progression & Energy ROI', () => {
  it('validates 5U rack cabinet structure (1U ToR + 4U payload), network roles, and valid packing combinations', () => {
    expect(ERA1_RACK_CABINETS.length).toBeGreaterThanOrEqual(1);
    const cabinet = RACK_CABINETS_BY_ID.hw_rack_cabinet_5u;

    expect(cabinet.capacityU).toBe(5);
    expect(cabinet.torSlotU).toBe(1);
    expect(cabinet.payloadCapacityU).toBe(4);
    expect(cabinet.torSlotU + cabinet.payloadCapacityU).toBe(cabinet.capacityU);
    expect(cabinet.nominalRps).toBe(0);
    expect(cabinet.floorSlotCost).toBe(1);
    expect(cabinet.maxCabinetsInRoom).toBe(
      RACK_ARCHITECTURE_CONFIG.maxCabinetsEra1,
    );
    expect(RACK_ARCHITECTURE_CONFIG.torSlotCapacityU).toBe(1);
    expect(RACK_ARCHITECTURE_CONFIG.payloadCapacityU).toBe(4);
    expect(cabinet.purchaseCost).toBeGreaterThan(0);
    expect(cabinet.maintenanceCostPerTick).toBeGreaterThan(0);
    expect(cabinet.deliveryTicks).toBeGreaterThan(0);
    expect(cabinet.installTicks).toBeGreaterThan(0);
    expect(Number.isInteger(cabinet.deliveryTicks)).toBe(true);
    expect(Number.isInteger(cabinet.installTicks)).toBe(true);
    expect(cabinet.idlePowerDrawWatts).toBeGreaterThan(0);
    expect(cabinet.idlePowerDrawWatts).toBeLessThanOrEqual(
      cabinet.powerDrawWatts,
    );

    const srv1u = HARDWARE_BY_ID.hw_rack_1u;
    const srv2u = HARDWARE_BY_ID.hw_rack_2u_ent;
    const upsRack = HARDWARE_BY_ID.hw_ups_basic;
    const upsFloor = HARDWARE_BY_ID.hw_ups_floor;
    const fwEdge = HARDWARE_BY_ID.hw_firewall_edge;
    const torBasic = HARDWARE_BY_ID.hw_switch_basic;
    const torGig = HARDWARE_BY_ID.hw_switch_gigabit;

    // Network role differentiation: Perimeter Firewall (0U floor) vs ToR Switches (1U rack_tor)
    expect(fwEdge.mountType).toBe('floor');
    expect(fwEdge.rackUnits).toBe(0);
    expect(getNetworkSpecs(fwEdge).networkRole).toBe('perimeter');

    expect(torBasic.mountType).toBe('rack_tor');
    expect(torBasic.rackUnits).toBe(cabinet.torSlotU);
    expect(getNetworkSpecs(torBasic).networkRole).toBe('tor');

    expect(torGig.mountType).toBe('rack_tor');
    expect(torGig.rackUnits).toBe(cabinet.torSlotU);
    expect(getNetworkSpecs(torGig).networkRole).toBe('tor');

    // Payload & UPS progression specs
    expect(srv1u.mountType).toBe('rack');
    expect(srv1u.rackUnits).toBe(1);
    expect(srv2u.mountType).toBe('rack');
    expect(srv2u.rackUnits).toBe(2);

    expect(upsRack.mountType).toBe('rack');
    expect(upsRack.rackUnits).toBe(2);
    expect(upsRack.requiredTechId).toBeNull();
    expect(upsRack.specs.kind).toBe('power');
    if (upsRack.specs.kind === 'power') {
      expect(upsRack.specs.upsPlacement).toBe('rack');
    }

    expect(upsFloor.mountType).toBe('power_zone');
    expect(upsFloor.rackUnits).toBe(0);
    expect(upsFloor.requiredTechId).toBe(POWER_ZONE_CONFIG.upgradeTechId);
    expect(upsFloor.specs.kind).toBe('power');
    if (upsFloor.specs.kind === 'power') {
      expect(upsFloor.specs.upsPlacement).toBe('floor');
      expect(upsFloor.specs.maxUnitsInRoom).toBeGreaterThanOrEqual(
        POWER_ZONE_CONFIG.maxFloorUpsUnits,
      );
      expect(ROOM_TIERS_BY_TIER[1].maxFloorUps).toBe(
        POWER_ZONE_CONFIG.maxFloorUpsUnits,
      );
      expect(upsFloor.specs.psuFailureMultiplier).toBeLessThan(
        upsRack.specs.kind === 'power' ? upsRack.specs.psuFailureMultiplier : 1,
      );
    }

    // Valid packing combinations inside the 4U lower payload bays (+ 1U ToR = 5U total)
    expect(torBasic.rackUnits + 4 * srv1u.rackUnits).toBe(cabinet.capacityU);
    expect(torBasic.rackUnits + 2 * srv2u.rackUnits).toBe(cabinet.capacityU);
    expect(torBasic.rackUnits + 1 * srv2u.rackUnits + 2 * srv1u.rackUnits).toBe(
      cabinet.capacityU,
    );
    expect(
      torBasic.rackUnits + upsRack.rackUnits + 2 * srv1u.rackUnits,
    ).toBe(cabinet.capacityU);
    expect(
      torBasic.rackUnits + upsRack.rackUnits + 1 * srv2u.rackUnits,
    ).toBe(cabinet.capacityU);

    // Total max Era 1 payload U capacity across cabinets covers at least initialRackUnits
    expect(
      cabinet.payloadCapacityU * cabinet.maxCabinetsInRoom,
    ).toBeGreaterThanOrEqual(SIMULATION_CONFIG.initialRackUnits);
  });

  it('validates idle vs peak power draw across all hardware and CPD power grid limits', () => {
    for (const item of ERA1_HARDWARE) {
      expect(item.idlePowerDrawWatts).toBeGreaterThan(0);
      expect(item.idlePowerDrawWatts).toBeLessThanOrEqual(item.powerDrawWatts);
    }

    expect(POWER_CONFIG.electricityCostPerKwTick).toBe(
      ECONOMY_CONFIG.electricityCostPerKwTick,
    );
    expect(POWER_CONFIG.baseGridLimitWatts).toBe(
      SIMULATION_CONFIG.initialMaxPowerWatts,
    );
    expect(POWER_CONFIG.upgradedGridLimitWatts).toBeGreaterThan(
      POWER_CONFIG.baseGridLimitWatts,
    );
    expect(POWER_CONFIG.warningLoadRatio).toBeGreaterThan(0);
    expect(POWER_CONFIG.warningLoadRatio).toBeLessThan(
      POWER_CONFIG.overloadThresholdRatio,
    );
    expect(POWER_CONFIG.overloadTariffMultiplier).toBeGreaterThan(1);
    expect(POWER_CONFIG.overloadPsuFailureMultiplier).toBeGreaterThan(1);
    expect(POWER_CONFIG.upsPeakShavingEnabled).toBe(true);

    // UPS backup capacity meaningfully covers starter/mid-game overload spikes
    const ups = HARDWARE_BY_ID.hw_ups_basic;
    expect(ups.specs.kind).toBe('power');
    if (ups.specs.kind === 'power') {
      expect(ups.specs.backupCapacityWatts).toBeGreaterThanOrEqual(1500);
      expect(ups.specs.backupDurationTicks).toBeGreaterThanOrEqual(20);
    }
    const floorUps = HARDWARE_BY_ID.hw_ups_floor;
    expect(floorUps.specs.kind).toBe('power');
    if (floorUps.specs.kind === 'power') {
      expect(floorUps.specs.backupCapacityWatts).toBeGreaterThanOrEqual(3500);
      expect(floorUps.specs.backupDurationTicks).toBeGreaterThanOrEqual(40);
    }
  });

  it('ensures ERA1_RACK_INITIAL_SETUP (1x Perimeter FW + 1x 5U Cabinet + 1x ToR + 1x 1U Server) starts viable at tick 0', () => {
    const totalCapacityU = ERA1_RACK_INITIAL_SETUP.cabinets.reduce(
      (sum, entry) =>
        sum + RACK_CABINETS_BY_ID[entry.cabinetId].capacityU * entry.quantity,
      0,
    );
    const usedU = ERA1_RACK_INITIAL_SETUP.mountedHardware.reduce(
      (sum, entry) =>
        sum + HARDWARE_BY_ID[entry.hardwareId].rackUnits * entry.quantity,
      0,
    );
    expect(totalCapacityU).toBe(5);
    expect(usedU).toBe(2); // 1U ToR + 1U Server -> 3U payload free!
    expect(ERA1_RACK_INITIAL_SETUP.floorHardware).toEqual([
      { hardwareId: 'hw_firewall_edge', quantity: 1 },
    ]);

    const starterCompute = HARDWARE_BY_ID.hw_rack_1u;
    const starterSwitch = HARDWARE_BY_ID.hw_switch_basic;
    const starterFirewall = HARDWARE_BY_ID.hw_firewall_edge;
    const starterCabinet = RACK_CABINETS_BY_ID.hw_rack_cabinet_5u;
    const starterContract = CONTRACTS_BY_ID.ctr_starter_smb;
    const starterRps = getComputeSpecs(starterCompute).nominalRps;
    const initialTotalRps =
      ERA1_TRAFFIC_CONFIG.initialBaseRps + starterContract.demandRps;
    const starterLoad = initialTotalRps / starterRps;

    // Dynamic power draw at t = 0
    const dynamicServerWatts =
      starterCompute.idlePowerDrawWatts +
      (starterCompute.powerDrawWatts - starterCompute.idlePowerDrawWatts) *
        starterLoad;
    const dynamicSwitchWatts =
      starterSwitch.idlePowerDrawWatts +
      (starterSwitch.powerDrawWatts - starterSwitch.idlePowerDrawWatts) *
        (initialTotalRps / getNetworkSpecs(starterSwitch).maxRps);
    const totalDynamicWatts =
      starterCabinet.powerDrawWatts +
      starterFirewall.powerDrawWatts +
      dynamicServerWatts +
      dynamicSwitchWatts;
    const totalPeakWatts =
      starterCabinet.powerDrawWatts +
      starterFirewall.powerDrawWatts +
      starterCompute.powerDrawWatts +
      starterSwitch.powerDrawWatts;

    expect(totalPeakWatts).toBeLessThan(
      POWER_CONFIG.baseGridLimitWatts * POWER_CONFIG.warningLoadRatio,
    );

    const tickMaintenance =
      starterCabinet.maintenanceCostPerTick +
      starterFirewall.maintenanceCostPerTick +
      starterCompute.maintenanceCostPerTick +
      starterSwitch.maintenanceCostPerTick;
    const tickElectricity =
      ((totalDynamicWatts * POWER_CONFIG.pueMin) / 1000) *
      POWER_CONFIG.electricityCostPerKwTick;
    const tickRevenue =
      ECONOMY_CONFIG.baseContractRevenuePerTick +
      starterContract.payoutPerTick +
      initialTotalRps * ECONOMY_CONFIG.revenuePerRequest;

    // Positive net margin from tick 1 (~+$4.8/t with starter SMB contract)
    expect(tickRevenue - (tickMaintenance + tickElectricity)).toBeGreaterThan(
      3.0,
    );

    // Thermally optimal at t = 0
    const initialHeat =
      starterCabinet.heatOutputUnits +
      starterFirewall.heatOutputUnits +
      starterSwitch.heatOutputUnits +
      starterCompute.heatOutputUnits *
        (THERMAL_CONFIG.computeIdleHeatRatio +
          THERMAL_CONFIG.computeLoadHeatRatio * starterLoad);
    expect(initialHeat).toBeLessThanOrEqual(THERMAL_CONFIG.passiveCoolingUnits);
  });

  it('proves 2U servers outperform 1U servers on electricity bill and medium-term ROI inside 5U cabinets (4U payload)', () => {
    const cabinet = RACK_CABINETS_BY_ID.hw_rack_cabinet_5u;
    const srv1u = HARDWARE_BY_ID.hw_rack_1u;
    const srv2u = HARDWARE_BY_ID.hw_rack_2u_ent;
    const rps1u = getComputeSpecs(srv1u).nominalRps; // 90
    const rps2u = getComputeSpecs(srv2u).nominalRps; // 220

    // Per-RPS efficiency: 2U beats 1U on idle W/RPS, peak W/RPS, and heat/RPS
    expect(srv2u.idlePowerDrawWatts / rps2u).toBeLessThan(
      srv1u.idlePowerDrawWatts / rps1u,
    );
    expect(srv2u.powerDrawWatts / rps2u).toBeLessThan(
      srv1u.powerDrawWatts / rps1u,
    );
    expect(srv2u.heatOutputUnits / rps2u).toBeLessThan(
      srv1u.heatOutputUnits / rps1u,
    );

    // Comparison 1: Full 4U payload inside 5U cabinet (2x 2U = 440 RPS vs 4x 1U = 360 RPS)
    const capexFull1u = cabinet.purchaseCost + 4 * srv1u.purchaseCost;
    const capexFull2u = cabinet.purchaseCost + 2 * srv2u.purchaseCost;
    const wattsFull1u = cabinet.powerDrawWatts + 4 * srv1u.powerDrawWatts;
    const wattsFull2u = cabinet.powerDrawWatts + 2 * srv2u.powerDrawWatts;
    const elecFull1u =
      (wattsFull1u / 1000) * POWER_CONFIG.electricityCostPerKwTick;
    const elecFull2u =
      (wattsFull2u / 1000) * POWER_CONFIG.electricityCostPerKwTick;
    const opexFull1u =
      cabinet.maintenanceCostPerTick +
      4 * srv1u.maintenanceCostPerTick +
      elecFull1u;
    const opexFull2u =
      cabinet.maintenanceCostPerTick +
      2 * srv2u.maintenanceCostPerTick +
      elecFull2u;
    const netFull1u = 4 * rps1u * ECONOMY_CONFIG.revenuePerRequest - opexFull1u;
    const netFull2u = 2 * rps2u * ECONOMY_CONFIG.revenuePerRequest - opexFull2u;

    expect(2 * rps2u).toBeGreaterThan(4 * rps1u);
    expect(wattsFull2u).toBeLessThan(wattsFull1u);
    expect(elecFull2u).toBeLessThan(elecFull1u);
    expect(netFull2u).toBeGreaterThan(netFull1u);
    // Upfront premium of 2x 2U over 4x 1U pays back rapidly (< 180 ticks at full load)
    const fullCabinetPremiumPaybackTicks =
      (capexFull2u - capexFull1u) / (netFull2u - netFull1u);
    expect(fullCabinetPremiumPaybackTicks).toBeGreaterThan(0);
    expect(fullCabinetPremiumPaybackTicks).toBeLessThan(180);

    // Comparison 2: Similar ~440-450 req/s capacity (1x Cabinet + 2x 2U [440 RPS] vs 2x Cabinets + 5x 1U [450 RPS])
    expect(2 * rps2u).toBe(440);
    expect(5 * rps1u).toBe(450);
    const capex450With1u = 2 * cabinet.purchaseCost + 5 * srv1u.purchaseCost;
    const capex440With2uPlusTech =
      capexFull2u + TECH_BY_ID.tech_enterprise_hardware.moneyCost;
    const watts450With1u =
      2 * cabinet.powerDrawWatts + 5 * srv1u.powerDrawWatts;
    const elec450With1u =
      (watts450With1u / 1000) * POWER_CONFIG.electricityCostPerKwTick;
    const opex450With1u =
      2 * cabinet.maintenanceCostPerTick +
      5 * srv1u.maintenanceCostPerTick +
      elec450With1u;

    // Electricity & total OPEX savings for 2U Enterprise over equivalent 1U fleet
    expect(elecFull2u).toBeLessThan(elec450With1u);
    expect(opexFull2u).toBeLessThan(opex450With1u);

    // Net OPEX savings are substantial (and 2U requires 1 fewer rack cabinet + 1 fewer ToR switch!)
    const opexSavingsPerTick = opex450With1u - opexFull2u;
    expect(opexSavingsPerTick).toBeGreaterThan(1.5);
    const savedTorCapex = HARDWARE_BY_ID.hw_switch_gigabit.purchaseCost;
    const netTechPremium = Math.max(
      1,
      capex440With2uPlusTech - (capex450With1u + savedTorCapex),
    );
    expect(netTechPremium / opexSavingsPerTick).toBeLessThan(
      SIMULATION_CONFIG.era1TargetDurationMaxTicks,
    );

    // Net margin after electricity bills stays healthy (> 75%) under hardcore pricing
    const gross440 = 440 * ECONOMY_CONFIG.revenuePerRequest;
    expect((gross440 - opexFull2u) / gross440).toBeGreaterThan(0.8);
    expect(
      (450 * ECONOMY_CONFIG.revenuePerRequest - opex450With1u) /
        (450 * ECONOMY_CONFIG.revenuePerRequest),
    ).toBeGreaterThan(0.75);
  });

  it('validates rescaled hardware wattage, 3500W initial grid, contractable GRID_TIERS, PUE, Eco Mode, UPS batteries, R&D scaling, and World Events catalog', () => {
    expect(HARDWARE_BY_ID.hw_rack_1u.powerDrawWatts).toBe(145);
    expect(HARDWARE_BY_ID.hw_rack_2u_ent.powerDrawWatts).toBe(250);
    expect(HARDWARE_BY_ID.hw_tower_recycled.powerDrawWatts).toBe(115);
    expect(HARDWARE_BY_ID.hw_blade_hypervisor.powerDrawWatts).toBe(360);
    expect(HARDWARE_BY_ID.hw_switch_basic.powerDrawWatts).toBe(35);
    expect(HARDWARE_BY_ID.hw_firewall_edge.powerDrawWatts).toBe(50);
    expect(HARDWARE_BY_ID.hw_cooling_ac_basic.powerDrawWatts).toBe(450);

    // Server idle draw is 25% of peak across all compute classes (Era 1 & Era 2)
    for (const id of [
      'hw_tower_recycled',
      'hw_rack_1u',
      'hw_rack_2u_ent',
      'hw_blade_hypervisor',
    ] as const) {
      const item = HARDWARE_BY_ID[id];
      expect(item.idlePowerDrawWatts / item.powerDrawWatts).toBeCloseTo(0.25, 2);
    }

    // Tower has lowest CapEx/RPS (early ROI) while 1U/2U/Blade have strictly better W/RPS efficiency
    const capexPerRps = (
      id:
        | 'hw_tower_recycled'
        | 'hw_rack_1u'
        | 'hw_rack_2u_ent'
        | 'hw_blade_hypervisor',
    ) =>
      HARDWARE_BY_ID[id].purchaseCost /
      getComputeSpecs(HARDWARE_BY_ID[id]).nominalRps;
    const wattsPerRps = (
      id:
        | 'hw_tower_recycled'
        | 'hw_rack_1u'
        | 'hw_rack_2u_ent'
        | 'hw_blade_hypervisor',
    ) =>
      HARDWARE_BY_ID[id].powerDrawWatts /
      getComputeSpecs(HARDWARE_BY_ID[id]).nominalRps;
    expect(capexPerRps('hw_tower_recycled')).toBeLessThan(
      capexPerRps('hw_rack_1u'),
    );
    expect(wattsPerRps('hw_rack_1u')).toBeLessThan(
      wattsPerRps('hw_tower_recycled'),
    );
    expect(wattsPerRps('hw_rack_2u_ent')).toBeLessThan(
      wattsPerRps('hw_rack_1u'),
    );
    expect(wattsPerRps('hw_blade_hypervisor')).toBeLessThan(
      wattsPerRps('hw_rack_2u_ent'),
    );

    // Rebalanced R&D tier totals ($2,500 -> $9,000 -> $25,000+)
    const tierSum = (tier: 1 | 2 | 3 | 'capstone') =>
      ERA1_TECH_TREE.filter((n) => n.tier === tier).reduce(
        (s, n) => s + n.moneyCost,
        0,
      );
    expect(tierSum(1)).toBe(2500);
    expect(tierSum(2)).toBe(9000);
    expect(tierSum(3) + tierSum('capstone')).toBeGreaterThanOrEqual(25000);

    expect(SIMULATION_CONFIG.initialMaxPowerWatts).toBe(3500);
    expect(POWER_CONFIG.baseGridLimitWatts).toBe(3500);
    expect(POWER_CONFIG.ecoModePowerMultiplier).toBeCloseTo(0.7, 6);
    expect(POWER_CONFIG.ecoModeRpsMultiplier).toBeCloseTo(0.75, 6);
    expect(POWER_CONFIG.pueMin).toBeCloseTo(1.15, 6);
    expect(POWER_CONFIG.pueMax).toBeCloseTo(1.5, 6);
    expect(POWER_CONFIG.pueOptimalTempC).toBe(24);
    expect(POWER_CONFIG.pueMaxTempC).toBe(34);
    expect(POWER_CONFIG.breakerTripDelayTicks).toBeGreaterThanOrEqual(3);

    // Monotonic GRID_TIERS (3.5 kW -> 8 kW -> 18 kW -> 40 kW)
    expect(GRID_TIERS.length).toBe(4);
    expect(GRID_TIERS[0].contractedGridWatts).toBe(3500);
    for (let i = 1; i < GRID_TIERS.length; i++) {
      expect(GRID_TIERS[i].contractedGridWatts).toBeGreaterThan(
        GRID_TIERS[i - 1].contractedGridWatts,
      );
      expect(GRID_TIERS[i].gridFixedCostPerTick).toBeGreaterThan(
        GRID_TIERS[i - 1].gridFixedCostPerTick,
      );
      expect(GRID_TIERS[i].upgradeCost).toBeGreaterThan(
        GRID_TIERS[i - 1].upgradeCost,
      );
    }

    // UPS battery capacities & discharge rates
    for (const upsId of ['hw_ups_basic', 'hw_ups_floor'] as const) {
      const ups = HARDWARE_BY_ID[upsId];
      expect(ups.specs.kind).toBe('power');
      if (ups.specs.kind === 'power') {
        expect(ups.specs.batteryCapacityWh).toBeGreaterThan(0);
        expect(ups.specs.maxDischargeWatts).toBeGreaterThan(0);
        expect(ups.specs.maxChargeWatts).toBeGreaterThan(0);
      }
    }

    // World Events / News catalog (>= 12 unique satirical events, 45-75t durations, zero cyclic tariffs)
    expect(WORLD_EVENTS.length).toBeGreaterThanOrEqual(12);
    expect(WORLD_EVENTS_CONFIG.minDurationTicks).toBe(45);
    expect(WORLD_EVENTS_CONFIG.maxDurationTicks).toBe(75);
    expect(WORLD_EVENTS_BY_ID[WORLD_EVENTS_CONFIG.initialEventId]).toBeDefined();
    const seenEventIds = new Set<string>();
    for (const evt of WORLD_EVENTS) {
      expect(seenEventIds.has(evt.id)).toBe(false);
      seenEventIds.add(evt.id);
      expect(evt.headline.length).toBeGreaterThan(10);
      expect(evt.subheadline.length).toBeGreaterThan(10);
      expect(evt.illustrationKey.length).toBeGreaterThan(0);
      expect(evt.electricityMultiplier).toBeGreaterThanOrEqual(0.4);
      expect(evt.electricityMultiplier).toBeLessThanOrEqual(2.5);
      expect(evt.hardwarePriceMultiplier).toBeGreaterThanOrEqual(0.75);
      expect(evt.hardwarePriceMultiplier).toBeLessThanOrEqual(1.25);
    }
    expect(WORLD_EVENTS.some((e) => e.electricityMultiplier <= 0.65)).toBe(true);
    expect(WORLD_EVENTS.some((e) => e.electricityMultiplier >= 1.8)).toBe(true);
    expect(WORLD_EVENTS.some((e) => e.hardwarePriceMultiplier <= 0.85)).toBe(true);
    expect(WORLD_EVENTS.some((e) => e.hardwarePriceMultiplier >= 1.15)).toBe(true);
    expect(
      WORLD_EVENTS_BY_ID.evt_quiet_day.electricityMultiplier,
    ).toBe(1.0);
    expect(
      WORLD_EVENTS_BY_ID.evt_quiet_day.hardwarePriceMultiplier,
    ).toBe(1.0);
  });

  it('validates IT-watt thermal coupling, calibrated 1-2 Split A/C capacities, and CRAC/Chiller W/cooling scaling', () => {
    expect(THERMAL_CONFIG.itWattsToHeatFactor).toBeGreaterThan(0);
    expect(THERMAL_CONFIG.coldAisleContainmentMultiplier).toBeCloseTo(1.35, 6);
    expect(THERMAL_CONFIG.filterDegradationPerTick).toBeGreaterThan(0);
    expect(THERMAL_CONFIG.minFilterCoolingEfficiency).toBeCloseTo(0.5, 6);
    expect(THERMAL_CONFIG.acTurboCoolingMultiplier).toBeCloseTo(1.4, 6);
    expect(THERMAL_CONFIG.acTurboPowerMultiplier).toBeCloseTo(1.6, 6);
    expect(THERMAL_CONFIG.coolingRoomMaxSlots).toBe(2);

    const split = HARDWARE_BY_ID.hw_cooling_ac_basic;
    const crac = HARDWARE_BY_ID.hw_cooling_crac;
    const chiller = HARDWARE_BY_ID.hw_cooling_chiller;

    // CRAC (~2.8x) and Chiller (~6x) cooling capacities
    expect(crac.coolingCapacityUnits / split.coolingCapacityUnits).toBeGreaterThanOrEqual(2.7);
    expect(crac.coolingCapacityUnits / split.coolingCapacityUnits).toBeLessThanOrEqual(2.9);
    expect(chiller.coolingCapacityUnits / split.coolingCapacityUnits).toBeCloseTo(6.0, 2);

    // Higher cooling tiers strictly improve W/cooling efficiency
    const splitWPerCool = split.powerDrawWatts / split.coolingCapacityUnits;
    const cracWPerCool = crac.powerDrawWatts / crac.coolingCapacityUnits;
    const chillerWPerCool = chiller.powerDrawWatts / chiller.coolingCapacityUnits;
    expect(cracWPerCool).toBeLessThan(splitWPerCool);
    expect(chillerWPerCool).toBeLessThan(cracWPerCool);

    // 1 Split A/C keeps 1 full 1U rack (4x 1U + ToR GbE + Edge FW + Rack 5U) <= 23°C
    const oneFull1uRackWatts =
      RACK_CABINETS_BY_ID.hw_rack_cabinet_5u.powerDrawWatts +
      HARDWARE_BY_ID.hw_firewall_edge.powerDrawWatts +
      HARDWARE_BY_ID.hw_switch_gigabit.powerDrawWatts +
      4 * HARDWARE_BY_ID.hw_rack_1u.powerDrawWatts;
    const oneRackHeat = oneFull1uRackWatts * THERMAL_CONFIG.itWattsToHeatFactor;
    const oneSplitCooling =
      THERMAL_CONFIG.passiveCoolingUnits + split.coolingCapacityUnits;
    const oneRackEqTemp =
      THERMAL_CONFIG.ambientTempC +
      Math.max(0, oneRackHeat - oneSplitCooling) /
        THERMAL_CONFIG.ambientDissipationPerDegree;
    expect(oneRackEqTemp).toBeGreaterThanOrEqual(21.0);
    expect(oneRackEqTemp).toBeLessThanOrEqual(23.0);

    // 2 Split A/Cs comfortably support 3 standard Era 1 racks (< 28°C optimal band)
    const threeStdRacksWatts =
      3 *
        (RACK_CABINETS_BY_ID.hw_rack_cabinet_5u.powerDrawWatts +
          HARDWARE_BY_ID.hw_switch_gigabit.powerDrawWatts +
          4 * HARDWARE_BY_ID.hw_rack_1u.powerDrawWatts) +
      HARDWARE_BY_ID.hw_firewall_edge.powerDrawWatts;
    const threeRacksHeat = threeStdRacksWatts * THERMAL_CONFIG.itWattsToHeatFactor;
    const twoSplitsCooling =
      THERMAL_CONFIG.passiveCoolingUnits + 2 * split.coolingCapacityUnits;
    const threeRacksEqTemp =
      THERMAL_CONFIG.ambientTempC +
      Math.max(0, threeRacksHeat - twoSplitsCooling) /
        THERMAL_CONFIG.ambientDissipationPerDegree;
    expect(threeRacksEqTemp).toBeLessThan(28.0);
  });

  it('calibrates Overclocking tiers and electricity/RPS economics so normal/cheap news OC OpEx beats new-server CapEx while energy-spike news penalizes heavy OC', () => {
    // 1. Validate OVERCLOCK_TIERS exact multipliers
    expect(POWER_CONFIG.serverIdlePowerRatio).toBeCloseTo(0.25, 6);
    expect(POWER_CONFIG.serverPowerToggleCooldownTicks).toBe(2);
    expect(POWER_CONFIG.overclockTiers).toHaveLength(3);

    const [t0, t1, t2] = POWER_CONFIG.overclockTiers;
    expect(t0).toMatchObject({
      tier: 0,
      rpsMultiplier: 1.0,
      powerMultiplier: 1.0,
      heatMultiplier: 1.0,
      incidentRiskMultiplier: 1.0,
    });
    expect(t1).toMatchObject({
      tier: 1,
      rpsMultiplier: 1.2,
      powerMultiplier: 1.5,
      heatMultiplier: 1.35,
      incidentRiskMultiplier: 1.25,
    });
    expect(t2).toMatchObject({
      tier: 2,
      rpsMultiplier: 1.4,
      powerMultiplier: 2.35,
      heatMultiplier: 1.9,
      incidentRiskMultiplier: 1.65,
    });

    // Linear RPS gain vs strictly super-linear (exponential-like) Watt draw
    const rpsGain1 = t1.rpsMultiplier - t0.rpsMultiplier;
    const rpsGain2 = t2.rpsMultiplier - t1.rpsMultiplier;
    const wattJump1 = t1.powerMultiplier - t0.powerMultiplier;
    const wattJump2 = t2.powerMultiplier - t1.powerMultiplier;
    expect(rpsGain1).toBeCloseTo(0.2, 6);
    expect(rpsGain2).toBeCloseTo(0.2, 6);
    expect(wattJump1).toBeGreaterThan(rpsGain1);
    expect(wattJump2).toBeGreaterThan(wattJump1);

    // 2. Economic calibration: Extra OC OpEx under normal (1.0x) and cheap-power (0.50x) news at PUE 1.15
    // stays vastly cheaper over 60-90 ticks than buying a new 1U ($1,250), while energy-spike news (2.20x) + high PUE makes Tier 2 marginal loss.
    const srv1u = HARDWARE_BY_ID.hw_rack_1u;
    const rps1u = getComputeSpecs(srv1u).nominalRps;
    const cheapMult = WORLD_EVENTS_BY_ID.evt_intern_cold_fusion.electricityMultiplier; // 0.50x
    const normalMult = WORLD_EVENTS_BY_ID.evt_quiet_day.electricityMultiplier; // 1.00x
    const spikeMult = WORLD_EVENTS_BY_ID.evt_churrocoin_mining.electricityMultiplier; // 2.20x

    const extraWattsT1Kw = (srv1u.powerDrawWatts * (t1.powerMultiplier - 1)) / 1000;
    const extraWattsT2Kw = (srv1u.powerDrawWatts * (t2.powerMultiplier - 1)) / 1000;
    const marginalWattsT2Kw =
      (srv1u.powerDrawWatts * (t2.powerMultiplier - t1.powerMultiplier)) / 1000;

    const extraOpexT1Normal =
      extraWattsT1Kw *
      POWER_CONFIG.pueMin *
      normalMult *
      ECONOMY_CONFIG.electricityCostPerKwTick;
    const extraOpexT2Normal =
      extraWattsT2Kw *
      POWER_CONFIG.pueMin *
      normalMult *
      ECONOMY_CONFIG.electricityCostPerKwTick;
    const extraOpexT2Cheap =
      extraWattsT2Kw *
      POWER_CONFIG.pueMin *
      cheapMult *
      ECONOMY_CONFIG.electricityCostPerKwTick;
    const extraOpexT2Spike =
      extraWattsT2Kw *
      POWER_CONFIG.pueMin *
      spikeMult *
      ECONOMY_CONFIG.electricityCostPerKwTick;
    const marginalOpexT2SpikeWarm =
      marginalWattsT2Kw *
      1.4 *
      spikeMult *
      ECONOMY_CONFIG.electricityCostPerKwTick;
    const extraOpexT2SpikeHot =
      extraWattsT2Kw *
      POWER_CONFIG.pueMax *
      spikeMult *
      ECONOMY_CONFIG.electricityCostPerKwTick;

    // Extra RPS revenue covers Normal OC OpEx cleanly (> 3x on T1, > 2.5x on T2)
    const extraRevT1 = rps1u * (t1.rpsMultiplier - 1) * ECONOMY_CONFIG.revenuePerRequest;
    const extraRevT2 = rps1u * (t2.rpsMultiplier - 1) * ECONOMY_CONFIG.revenuePerRequest;
    expect(extraRevT1).toBeGreaterThan(extraOpexT1Normal * 3);
    expect(extraRevT2).toBeGreaterThan(extraOpexT2Normal * 2.5);

    // Over 90 ticks in Normal/Cheap news, cumulative OC OpEx is < 12% of new 1U CapEx ($1,250)
    const horizonTicks = 90;
    expect(extraOpexT1Normal * horizonTicks).toBeLessThan(srv1u.purchaseCost * 0.06);
    expect(extraOpexT2Normal * horizonTicks).toBeLessThan(srv1u.purchaseCost * 0.12);
    expect(extraOpexT2Cheap * horizonTicks).toBeLessThan(srv1u.purchaseCost * 0.06);

    // In Normal news, OC Tier 1 extra OpEx/tick is far lower than running an additional 1U server at 40% load
    const second1uOpexAt40Pct =
      srv1u.maintenanceCostPerTick +
      (((srv1u.idlePowerDrawWatts + (srv1u.powerDrawWatts - srv1u.idlePowerDrawWatts) * 0.4) *
        POWER_CONFIG.pueMin) /
        1000) *
        normalMult *
        ECONOMY_CONFIG.electricityCostPerKwTick;
    expect(extraOpexT1Normal).toBeLessThan(second1uOpexAt40Pct);

    // During ChurroCoin spike (2.20x) + PUE 1.40, OC Tier 2 marginal step (+20% RPS) turns net NEGATIVE!
    expect(extraRevT1 - marginalOpexT2SpikeWarm).toBeLessThan(0);
    expect(extraOpexT2Spike).toBeGreaterThan(second1uOpexAt40Pct);
    expect(extraOpexT2SpikeHot).toBeGreaterThan(extraOpexT2Normal * 2.5);
  });

  it('validates Phase 1 Client Contracts, Room Tiers, Telemetry Config, and Era 2/3 Hardware & Tech DAG integrity', () => {
    // 1. Starter SMB baseline + all 4 client archetypes present
    expect(CONTRACTS_BY_ID[CONTRACTS_CONFIG.starterContractId]).toBeDefined();
    expect(CONTRACTS_BY_ID[CONTRACTS_CONFIG.starterContractId].isStarterBaseline).toBe(true);
    expect(CLIENT_CONTRACTS.length).toBeGreaterThanOrEqual(13);

    const archetypes = new Set(CLIENT_CONTRACTS.map((c) => c.archetype));
    expect(archetypes.has('starter_smb')).toBe(true);
    expect(archetypes.has('startup')).toBe(true);
    expect(archetypes.has('ecommerce')).toBe(true);
    expect(archetypes.has('fintech')).toBe(true);
    expect(archetypes.has('enterprise_stream')).toBe(true);

    for (const c of CLIENT_CONTRACTS) {
      expect(c.demandRps).toBeGreaterThan(0);
      expect(c.payoutPerTick).toBeGreaterThan(0);
      expect(c.targetSla).toBeGreaterThanOrEqual(0.8);
      expect(c.targetSla).toBeLessThanOrEqual(0.999);
      if (c.archetype === 'ecommerce') {
        expect(c.surgeMultiplier).toBeGreaterThanOrEqual(1.5);
        expect(c.surgeDurationTicks).toBeGreaterThan(0);
        expect(c.surgeIntervalTicks).toBeGreaterThan(c.surgeDurationTicks);
      }
      if (c.archetype === 'fintech') {
        expect(c.targetSla).toBeGreaterThanOrEqual(0.995);
        expect(c.minReputation).toBeGreaterThanOrEqual(60);
      }
      if (c.archetype === 'enterprise_stream') {
        expect(c.minEra).toBeGreaterThanOrEqual(2);
      }
    }

    // 2. Monotonic Room Tiers (1..4)
    expect(ROOM_TIERS).toHaveLength(4);
    for (let i = 1; i < ROOM_TIERS.length; i++) {
      expect(ROOM_TIERS[i].tier).toBe(ROOM_TIERS[i - 1].tier + 1);
      expect(ROOM_TIERS[i].maxCabinets).toBeGreaterThanOrEqual(
        ROOM_TIERS[i - 1].maxCabinets,
      );
      expect(ROOM_TIERS[i].maxCoolingSlots).toBeGreaterThanOrEqual(
        ROOM_TIERS[i - 1].maxCoolingSlots,
      );
      expect(ROOM_TIERS[i].maxFloorUps).toBeGreaterThanOrEqual(
        ROOM_TIERS[i - 1].maxFloorUps,
      );
      expect(ROOM_TIERS[i].maxActiveContracts).toBeGreaterThan(
        ROOM_TIERS[i - 1].maxActiveContracts,
      );
    }

    // 3. Era 2 Hardware & Tech Tree integrated cleanly into ALL_HARDWARE / ALL_TECH_TREE
    expect(ERA2_HARDWARE.length).toBeGreaterThanOrEqual(1);
    expect(ALL_HARDWARE.length).toBe(ERA1_HARDWARE.length + ERA2_HARDWARE.length);
    expect(ERA2_TECH_TREE.length).toBeGreaterThanOrEqual(3);
    expect(ALL_TECH_TREE.length).toBe(ERA1_TECH_TREE.length + ERA2_TECH_TREE.length);
    for (const node of ALL_TECH_TREE) {
      expect(TECH_BY_ID[node.id]).toBe(node);
      for (const prereq of node.prerequisites) {
        expect(TECH_BY_ID[prereq]).toBeDefined();
      }
    }
    expect(TECH_BY_ID[ERA3_UNLOCK_REQUIREMENT.requiredTechId]).toBeDefined();
    expect(ERA3_UNLOCK_REQUIREMENT.sustainedRpsThreshold).toBeGreaterThan(
      ERA2_UNLOCK_REQUIREMENT.sustainedRpsThreshold,
    );

    // 4. Bounded Telemetry config
    expect(TELEMETRY_CONFIG.sampleIntervalTicks).toBe(5);
    expect(TELEMETRY_CONFIG.maxSamples).toBe(120);

    // 5. Phase 2 narrative & onboarding invariants (16 World Events + 5 concise steps <= 140 chars)
    expect(WORLD_EVENTS.length).toBeGreaterThanOrEqual(16);
    expect(WORLD_EVENTS_BY_ID.evt_black_friday_hype.trafficMultiplier).toBe(1.25);
    expect(ONBOARDING_STEP_ORDER).toHaveLength(5);
    expect(ONBOARDING_STEPS).toHaveLength(5);
    for (const step of ONBOARDING_STEPS) {
      expect(step.copy.length).toBeLessThanOrEqual(140);
      expect(step.ctaLabel.length).toBeGreaterThan(0);
    }
  });
});
