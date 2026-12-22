import {
  GRID_TIERS,
  GRID_TIERS_BY_ID,
  HARDWARE_BY_ID,
  MAINTENANCE_CONFIG,
  POWER_CONFIG,
  RACK_CABINETS_BY_ID,
} from '../data/index.ts';
import type { GridTierDefinition, GridTierId } from '../data/index.ts';
import {
  appendLog,
  computeInstalledMaxWatts,
  getHardwarePowerWatts,
  isHardwareOperational,
} from './modifiers.ts';
import type {
  ActiveIncident,
  DerivedModifiers,
  HardwareInstance,
  LogEntry,
  PendingDelivery,
  RackCabinetInstance,
  Rng,
  RoomState,
} from './types.ts';
import { deriveTariffPeriodFromMultiplier } from './worldEvents.ts';

export interface PowerStepResult {
  readonly room: RoomState;
  readonly hardware: readonly HardwareInstance[];
  readonly variableElectricityCost: number;
  readonly gridFixedCostPerTick: number;
  readonly totalElectricityCost: number;
  readonly logs: readonly LogEntry[];
  readonly nextLogId: number;
}

/**
 * Dynamic thermal PUE factor coupling room temperature to total facility Watts:
 * - temp <= 24°C -> 1.15
 * - 24°C < temp < 34°C -> linear interpolation up to 1.50
 * - temp >= 34°C -> 1.50
 */
export function computeThermalPue(temperatureC: number): number {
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
 * Resolves a contracted electrical grid tier definition with safe fallback to Tier 1.
 */
export function getGridTierDefinition(gridTierId: GridTierId): GridTierDefinition {
  return GRID_TIERS_BY_ID[gridTierId] ?? GRID_TIERS[0];
}

/**
 * Returns the next sequential upgrade tier above gridTierId, or null if already at max tier.
 */
export function getNextGridTierDefinition(
  gridTierId: GridTierId,
): GridTierDefinition | null {
  const current = getGridTierDefinition(gridTierId);
  return GRID_TIERS.find((candidate) => candidate.tier === current.tier + 1) ?? null;
}

/**
 * Returns whether a hardware instance (compute server) is currently governed by Eco Mode,
 * either via global room Eco Mode or via its hosting rack cabinet's Eco Mode toggle.
 */
export function isServerInEcoMode(
  unit: HardwareInstance,
  roomEcoModeActive: boolean,
  racks: readonly RackCabinetInstance[],
): boolean {
  if (unit.category !== 'compute') {
    return false;
  }
  if (roomEcoModeActive) {
    return true;
  }
  if (unit.rackId !== null) {
    const rack = racks.find((r) => r.id === unit.rackId);
    if (rack?.ecoModeActive) {
      return true;
    }
  }
  return false;
}

/**
 * Computes aggregate UPS battery energy (Wh), capacity (Wh), and percentage [0, 100]
 * across all operational Rack and Floor UPS units.
 */
export function computeUpsBatteryTotals(
  hardware: readonly HardwareInstance[],
): {
  readonly upsBatteryWh: number;
  readonly upsBatteryCapacityWh: number;
  readonly upsBatteryPercent: number;
} {
  let upsBatteryWh = 0;
  let upsBatteryCapacityWh = 0;

  for (const unit of hardware) {
    if (unit.category !== 'power' || !isHardwareOperational(unit.status)) {
      continue;
    }
    const spec = HARDWARE_BY_ID[unit.hardwareId];
    if (spec.specs.kind !== 'power') continue;
    const cap = spec.specs.batteryCapacityWh;
    upsBatteryCapacityWh += cap;
    upsBatteryWh += Math.max(0, Math.min(cap, unit.batteryWh));
  }

  const upsBatteryPercent =
    upsBatteryCapacityWh > 0
      ? Math.max(0, Math.min(100, (upsBatteryWh / upsBatteryCapacityWh) * 100))
      : 0;

  return {
    upsBatteryWh,
    upsBatteryCapacityWh,
    upsBatteryPercent,
  };
}

function tripServersToPowerOutage(
  hardware: readonly HardwareInstance[],
): HardwareInstance[] {
  return hardware.map((unit) => {
    if (unit.category !== 'compute') {
      return unit;
    }
    if (
      !unit.isPoweredOn ||
      unit.status === 'AWAITING_INSTALL' ||
      unit.status === 'INSTALLING' ||
      unit.status === 'OFFLINE_MANUAL' ||
      unit.status === 'OFFLINE_BROKEN' ||
      unit.status === 'OFFLINE_FAULT' ||
      unit.status === 'REBOOTING'
    ) {
      return unit;
    }
    return {
      ...unit,
      status: 'POWER_OUTAGE',
      effectiveRps: 0,
      servedRps: 0,
      dropped503Rps: 0,
      cpuLoadRatio: 0,
    };
  });
}

/**
 * Executes the deterministic electrical simulation phase for 1 tick:
 * 1. Thermal PUE multiplier (totalWatts = itAndCoolingWatts * pue)
 * 2. Active UPS battery Peak Shaving (overload) & micro-outage ride-through
 * 3. Gradual UPS recharge when grid headroom is available
 * 4. Sustained overload countdown & Breaker Trip (isBreakerTripped = true)
 * 5. World Event electricity multiplier & contracted grid fixed fee
 */
export function simulatePowerStep(params: {
  readonly tick: number;
  readonly room: RoomState;
  readonly racks: readonly RackCabinetInstance[];
  readonly hardware: readonly HardwareInstance[];
  readonly pendingDeliveries: readonly PendingDelivery[];
  readonly activeIncidents: readonly ActiveIncident[];
  readonly modifiers: DerivedModifiers;
  readonly electricityMultiplier?: number;
  readonly electricityCostMultiplier?: number;
  readonly logs: readonly LogEntry[];
  readonly nextLogId: number;
  readonly maxLogEntries: number;
  readonly rng: Rng;
}): PowerStepResult {
  const {
    tick,
    room,
    racks,
    pendingDeliveries,
    activeIncidents,
    modifiers,
    maxLogEntries,
    rng,
  } = params;

  let logs = params.logs;
  let nextLogId = params.nextLogId;
  let hardware = [...params.hardware];

  const electricityMultiplier = Math.max(0, params.electricityMultiplier ?? 1.0);
  const difficultyElecMult = Math.max(0.1, params.electricityCostMultiplier ?? 1.0);
  const tariffPeriod = deriveTariffPeriodFromMultiplier(electricityMultiplier);
  const gridTier = getGridTierDefinition(room.gridTierId);
  const contractedGridWatts = Math.max(
    gridTier.contractedGridWatts,
    modifiers.maxPowerWatts,
  );
  const gridFixedCostPerTick = gridTier.gridFixedCostPerTick;
  const pue = computeThermalPue(room.temperatureC);
  const { installedMaxWatts, overprovisionRatio } = computeInstalledMaxWatts({
    hardware,
    racks,
    modifiers,
    roomEcoModeActive: room.ecoModeActive,
    pue,
    contractedGridWatts,
  });

  // Pending rack/power telemetry
  let usedRackUnits = 0;
  let pendingRackUnits = 0;
  let pendingPowerWatts = 0;
  for (const unit of hardware) {
    const item = HARDWARE_BY_ID[unit.hardwareId];
    if (item.mountType === 'rack' || item.mountType === 'rack_tor') {
      usedRackUnits += item.rackUnits;
    }
    if (unit.status === 'AWAITING_INSTALL') {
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
      : room.maxRackUnits;

  // Grid micro-outage lifecycle
  let gridOutageRemainingTicks = room.gridOutageRemainingTicks;
  let gridOutageCooldownTicks = Math.max(0, room.gridOutageCooldownTicks - 1);
  let gridOutageActiveThisTick = false;

  if (gridOutageRemainingTicks > 0) {
    gridOutageActiveThisTick = true;
    gridOutageRemainingTicks -= 1;
    if (gridOutageRemainingTicks === 0) {
      gridOutageCooldownTicks = POWER_CONFIG.microOutageCooldownTicks;
      const logRes = appendLog(
        logs,
        nextLogId,
        maxLogEntries,
        tick,
        'INFO',
        'power',
        'Utility grid supply stabilized after micro-outage.',
      );
      logs = logRes.logs;
      nextLogId = logRes.nextLogId;
    }
  } else if (
    !room.isBreakerTripped &&
    tick >= POWER_CONFIG.microOutageMinTick &&
    gridOutageCooldownTicks <= 0 &&
    rng() < POWER_CONFIG.microOutageProbPerTick
  ) {
    const minDur = POWER_CONFIG.microOutageDurationTicksMin;
    const maxDur = POWER_CONFIG.microOutageDurationTicksMax;
    const duration = Math.max(
      1,
      Math.round(minDur + rng() * (maxDur - minDur)),
    );
    gridOutageActiveThisTick = true;
    gridOutageRemainingTicks = Math.max(0, duration - 1);
    if (gridOutageRemainingTicks === 0) {
      gridOutageCooldownTicks = POWER_CONFIG.microOutageCooldownTicks;
    }
    const logRes = appendLog(
      logs,
      nextLogId,
      maxLogEntries,
      tick,
      'WARN',
      'power',
      `Grid micro-outage detected (${duration}t)! Switching load to UPS batteries.`,
    );
    logs = logRes.logs;
    nextLogId = logRes.nextLogId;
  }

  // If main breaker is already tripped, circuit stays open until RESET_BREAKER
  if (room.isBreakerTripped) {
    hardware = tripServersToPowerOutage(hardware);
    const upsTotals = computeUpsBatteryTotals(hardware);
    return {
      room: {
        ...room,
        maxRackUnits,
        usedRackUnits,
        pendingRackUnits,
        maxPowerWatts: contractedGridWatts,
        contractedGridWatts,
        installedMaxWatts,
        overprovisionRatio,
        gridTierId: gridTier.id,
        gridFixedCostPerTick,
        pue,
        itAndCoolingWatts: 0,
        currentPowerWatts: 0,
        totalPowerWatts: 0,
        pendingPowerWatts,
        powerLoadRatio: 0,
        powerOverloadActive: false,
        upsBatteryWh: upsTotals.upsBatteryWh,
        upsBatteryCapacityWh: upsTotals.upsBatteryCapacityWh,
        upsBatteryPercent: upsTotals.upsBatteryPercent,
        upsDischargingWatts: 0,
        upsChargingWatts: 0,
        gridPowerDrawWatts: 0,
        overloadTicks: room.overloadTicks,
        overloadCountdownTicks: 0,
        isBreakerTripped: true,
        gridOutageRemainingTicks,
        gridOutageCooldownTicks,
        tariffPeriod,
        tariffMultiplier: electricityMultiplier,
      },
      hardware,
      variableElectricityCost: 0,
      gridFixedCostPerTick,
      totalElectricityCost: gridFixedCostPerTick,
      logs,
      nextLogId,
    };
  }

  const computeRawItAndCoolingWatts = (
    hwList: readonly HardwareInstance[],
    ecoFlag: boolean,
  ): number => {
    let watts = 0;
    let upsBoost = false;
    for (const rack of racks) {
      watts += RACK_CABINETS_BY_ID[rack.cabinetId].powerDrawWatts;
    }
    for (const unit of hwList) {
      const ecoActive = isServerInEcoMode(unit, ecoFlag, racks);
      watts += getHardwarePowerWatts(
        unit,
        modifiers,
        activeIncidents,
        ecoActive,
        room.temperatureC,
      );
      if (
        unit.category === 'power' &&
        isHardwareOperational(unit.status) &&
        unit.maintenanceBoostRemainingTicks > 0
      ) {
        upsBoost = true;
      }
    }
    if (upsBoost) {
      watts *= 1 - MAINTENANCE_CONFIG.powerDrawReductionRatio;
    }
    return watts;
  };

  let roomEcoModeActive = room.ecoModeActive;
  let itAndCoolingWatts = computeRawItAndCoolingWatts(
    hardware,
    roomEcoModeActive,
  );

  // Apply thermal PUE multiplier
  let totalWatts = itAndCoolingWatts * pue;
  const availableGridWatts = gridOutageActiveThisTick ? 0 : contractedGridWatts;
  const whPerWattTick = POWER_CONFIG.upsWhPerWattTick;

  // Auto Load-Shedding: if enabled and live grid is overloaded, automatically drop OC to 0
  // and enable Eco Mode before allowing overload penalties or breaker countdown to start.
  if (
    !gridOutageActiveThisTick &&
    room.autoLoadSheddingEnabled &&
    totalWatts > availableGridWatts + 1e-6
  ) {
    const hasOverclocked = hardware.some(
      (u) => u.category === 'compute' && u.overclockTier > 0,
    );
    if (hasOverclocked || !roomEcoModeActive) {
      hardware = hardware.map((u) =>
        u.category === 'compute' && u.overclockTier > 0
          ? { ...u, overclockTier: 0 }
          : u,
      );
      roomEcoModeActive = true;
      itAndCoolingWatts = computeRawItAndCoolingWatts(
        hardware,
        roomEcoModeActive,
      );
      totalWatts = itAndCoolingWatts * pue;
      const logRes = appendLog(
        logs,
        nextLogId,
        maxLogEntries,
        tick,
        'WARN',
        'power',
        `Auto Load-Shedding activado: OC reseteado a Stock y Modo Eco habilitado (${Math.round(totalWatts)}W / ${contractedGridWatts}W).`,
      );
      logs = logRes.logs;
      nextLogId = logRes.nextLogId;
    }
  }

  let upsDischargingWatts = 0;
  let upsChargingWatts = 0;
  let gridPowerDrawWatts = 0;
  let powerOverloadActive = false;
  let overloadTicks = room.overloadTicks;
  let overloadCountdownTicks = 0;
  let isBreakerTripped = false;

  if (totalWatts > availableGridWatts + 1e-6) {
    const deficitWatts = totalWatts - availableGridWatts;

    // Active UPS Peak Shaving / Micro-Outage Ride-Through
    if (POWER_CONFIG.upsPeakShavingEnabled) {
      const dischargeCandidates: {
        readonly idx: number;
        readonly capWh: number;
        readonly maxSupplyWatts: number;
      }[] = [];
      let totalMaxSupplyWatts = 0;

      for (let i = 0; i < hardware.length; i++) {
        const unit = hardware[i];
        if (unit.category !== 'power' || !isHardwareOperational(unit.status)) {
          continue;
        }
        const spec = HARDWARE_BY_ID[unit.hardwareId];
        if (spec.specs.kind !== 'power') continue;
        const availableWh = Math.max(0, unit.batteryWh);
        if (availableWh <= 1e-9) continue;
        const maxByBattery = availableWh / whPerWattTick;
        const maxSupplyWatts = Math.min(
          spec.specs.maxDischargeWatts,
          maxByBattery,
        );
        if (maxSupplyWatts > 1e-9) {
          dischargeCandidates.push({
            idx: i,
            capWh: spec.specs.batteryCapacityWh,
            maxSupplyWatts,
          });
          totalMaxSupplyWatts += maxSupplyWatts;
        }
      }

      if (totalMaxSupplyWatts > 0) {
        const suppliedTotal = Math.min(deficitWatts, totalMaxSupplyWatts);
        const dischargeShare = suppliedTotal / totalMaxSupplyWatts;
        for (const candidate of dischargeCandidates) {
          const unit = hardware[candidate.idx];
          const unitDischargeWatts = candidate.maxSupplyWatts * dischargeShare;
          const usedWh = unitDischargeWatts * whPerWattTick;
          const nextWh = Math.max(0, unit.batteryWh - usedWh);
          hardware[candidate.idx] = {
            ...unit,
            batteryWh: nextWh,
            batteryChargeRatio:
              candidate.capWh > 0
                ? Math.max(0, Math.min(1, nextWh / candidate.capWh))
                : 0,
          };
          upsDischargingWatts += unitDischargeWatts;
        }
      }
    }

    const uncoveredDeficitWatts = Math.max(0, deficitWatts - upsDischargingWatts);

    if (uncoveredDeficitWatts <= 1e-6) {
      // UPS fully absorbed the peak or micro-outage
      gridPowerDrawWatts = availableGridWatts;
      powerOverloadActive = false;
      overloadTicks = 0;
      overloadCountdownTicks = 0;
    } else if (gridOutageActiveThisTick) {
      // Partial UPS ride-through protection: if operational UPS covers >= 40% of load,
      // engage emergency Eco brownout ride-through instead of an abrupt 1-tick blackout.
      const upsCoverageRatio =
        totalWatts > 0 ? upsDischargingWatts / totalWatts : 0;
      if (upsCoverageRatio >= POWER_CONFIG.upsPartialRideThroughMinRatio) {
        roomEcoModeActive = true;
        gridPowerDrawWatts = 0;
        powerOverloadActive = false;
        overloadTicks = 0;
        overloadCountdownTicks = 0;
        const logRes = appendLog(
          logs,
          nextLogId,
          maxLogEntries,
          tick,
          'WARN',
          'power',
          `SAI absorbe micro-corte en modo emergencia (${Math.round(upsCoverageRatio * 100)}% cobertura; Eco activado).`,
        );
        logs = logRes.logs;
        nextLogId = logRes.nextLogId;
      } else {
        // Utility grid is at 0W and UPS could not hold the load -> blackout
        isBreakerTripped = true;
        overloadTicks = POWER_CONFIG.breakerTripDelayTicks;
        overloadCountdownTicks = 0;
        powerOverloadActive = false;
        gridPowerDrawWatts = 0;
        hardware = tripServersToPowerOutage(hardware);
        const logRes = appendLog(
          logs,
          nextLogId,
          maxLogEntries,
          tick,
          'ERR',
          'power',
          'BLACKOUT: Grid micro-outage exceeded UPS backup capacity — breaker tripped! Reset breaker after grid stabilizes.',
        );
        logs = logRes.logs;
        nextLogId = logRes.nextLogId;
      }
    } else {
      // Unmitigated overload on live grid -> countdown to breaker trip
      powerOverloadActive = true;
      gridPowerDrawWatts = contractedGridWatts + uncoveredDeficitWatts;
      overloadTicks = room.overloadTicks + 1;
      overloadCountdownTicks = Math.max(
        0,
        POWER_CONFIG.breakerTripDelayTicks - overloadTicks,
      );

      if (overloadTicks >= POWER_CONFIG.breakerTripDelayTicks) {
        isBreakerTripped = true;
        powerOverloadActive = false;
        gridPowerDrawWatts = 0;
        hardware = tripServersToPowerOutage(hardware);
        const logRes = appendLog(
          logs,
          nextLogId,
          maxLogEntries,
          tick,
          'ERR',
          'power',
          `BREAKER TRIPPED: Sustained overload (${Math.round(totalWatts)}W > ${contractedGridWatts}W) — servers offline! Shed load or enable Eco Mode and reset breaker.`,
        );
        logs = logRes.logs;
        nextLogId = logRes.nextLogId;
      } else {
        const logRes = appendLog(
          logs,
          nextLogId,
          maxLogEntries,
          tick,
          'WARN',
          'power',
          `ELECTRICAL OVERLOAD: ${Math.round(totalWatts)}W / ${contractedGridWatts}W — breaker trip in ${overloadCountdownTicks}t!`,
        );
        logs = logRes.logs;
        nextLogId = logRes.nextLogId;
      }
    }
  } else {
    // Normal operation with grid headroom: reset overload & recharge UPS batteries gradually
    overloadTicks = 0;
    overloadCountdownTicks = 0;
    powerOverloadActive = false;

    const headroomWatts = Math.max(0, availableGridWatts - totalWatts);
    if (headroomWatts > 1e-6) {
      const chargeCandidates: {
        readonly idx: number;
        readonly capWh: number;
        readonly desiredChargeWatts: number;
      }[] = [];
      let totalDesiredChargeWatts = 0;

      for (let i = 0; i < hardware.length; i++) {
        const unit = hardware[i];
        if (unit.category !== 'power' || !isHardwareOperational(unit.status)) {
          continue;
        }
        const spec = HARDWARE_BY_ID[unit.hardwareId];
        if (spec.specs.kind !== 'power') continue;
        const missingWh = Math.max(
          0,
          spec.specs.batteryCapacityWh - unit.batteryWh,
        );
        if (missingWh <= 1e-9) continue;
        const maxNeededWatts = missingWh / whPerWattTick;
        const desiredChargeWatts = Math.min(
          spec.specs.maxChargeWatts,
          maxNeededWatts,
        );
        if (desiredChargeWatts > 1e-9) {
          chargeCandidates.push({
            idx: i,
            capWh: spec.specs.batteryCapacityWh,
            desiredChargeWatts,
          });
          totalDesiredChargeWatts += desiredChargeWatts;
        }
      }

      if (totalDesiredChargeWatts > 0) {
        const actualTotalCharge = Math.min(headroomWatts, totalDesiredChargeWatts);
        const chargeShare = actualTotalCharge / totalDesiredChargeWatts;
        for (const candidate of chargeCandidates) {
          const unit = hardware[candidate.idx];
          const unitChargeWatts = candidate.desiredChargeWatts * chargeShare;
          const addedWh = unitChargeWatts * whPerWattTick;
          const nextWh = Math.min(candidate.capWh, unit.batteryWh + addedWh);
          hardware[candidate.idx] = {
            ...unit,
            batteryWh: nextWh,
            batteryChargeRatio:
              candidate.capWh > 0
                ? Math.max(0, Math.min(1, nextWh / candidate.capWh))
                : 0,
          };
          upsChargingWatts += unitChargeWatts;
        }
      }
    }

    gridPowerDrawWatts = totalWatts + upsChargingWatts;
  }

  const effectiveTotalPowerWatts = isBreakerTripped ? 0 : totalWatts;
  const effectiveItAndCoolingWatts = isBreakerTripped ? 0 : itAndCoolingWatts;
  const powerLoadRatio =
    contractedGridWatts > 0
      ? effectiveTotalPowerWatts / contractedGridWatts
      : 0;
  const overloadTariffMult = powerOverloadActive
    ? POWER_CONFIG.overloadTariffMultiplier
    : 1.0;
  const effectiveElectricityMult = Math.min(
    POWER_CONFIG.maxCombinedElectricityMultiplier,
    electricityMultiplier * overloadTariffMult,
  );
  const variableElectricityCost =
    (gridPowerDrawWatts / 1000) *
    POWER_CONFIG.electricityCostPerKwTick *
    effectiveElectricityMult *
    difficultyElecMult;
  const totalElectricityCost = variableElectricityCost + gridFixedCostPerTick;
  const upsTotals = computeUpsBatteryTotals(hardware);

  return {
    room: {
      ...room,
      ecoModeActive: roomEcoModeActive,
      maxRackUnits,
      usedRackUnits,
      pendingRackUnits,
      maxPowerWatts: contractedGridWatts,
      contractedGridWatts,
      installedMaxWatts,
      overprovisionRatio,
      gridTierId: gridTier.id,
      gridFixedCostPerTick,
      pue,
      itAndCoolingWatts: effectiveItAndCoolingWatts,
      currentPowerWatts: effectiveTotalPowerWatts,
      totalPowerWatts: effectiveTotalPowerWatts,
      pendingPowerWatts,
      powerLoadRatio,
      powerOverloadActive,
      upsBatteryWh: upsTotals.upsBatteryWh,
      upsBatteryCapacityWh: upsTotals.upsBatteryCapacityWh,
      upsBatteryPercent: upsTotals.upsBatteryPercent,
      upsDischargingWatts,
      upsChargingWatts,
      gridPowerDrawWatts,
      overloadTicks,
      overloadCountdownTicks,
      isBreakerTripped,
      gridOutageRemainingTicks,
      gridOutageCooldownTicks,
      tariffPeriod,
      tariffMultiplier: electricityMultiplier,
    },
    hardware,
    variableElectricityCost,
    gridFixedCostPerTick,
    totalElectricityCost,
    logs,
    nextLogId,
  };
}
