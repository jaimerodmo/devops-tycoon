import {
  HARDWARE_BY_ID,
  INCIDENTS_BY_ID,
  MAINTENANCE_CONFIG,
  POWER_CONFIG,
  RACK_CABINETS_BY_ID,
  THERMAL_CONFIG,
} from '../data/index.ts';
import type { ThermalBand } from '../data/index.ts';
import {
  appendLog,
  getEffectiveOverclockTier,
  getHardwarePowerWatts,
  getOverclockProfile,
  getThermalBand,
  isHardwareOperational,
} from './modifiers.ts';
import type {
  ActiveIncident,
  DerivedModifiers,
  HardwareInstance,
  LogEntry,
  RackCabinetInstance,
  RoomState,
} from './types.ts';

export interface ThermalStepResult {
  readonly room: RoomState;
  readonly hardware: readonly HardwareInstance[];
  readonly thermalBand: ThermalBand;
  readonly logs: readonly LogEntry[];
  readonly nextLogId: number;
}

/**
 * Computes effective filter efficiency multiplier in [minFilterCoolingEfficiency, 1.0]
 * from a cooling unit's filterHealth (0..100).
 */
export function computeCoolingFilterEfficiency(filterHealth: number): number {
  const clampedHealth = Math.max(0, Math.min(100, filterHealth));
  const minEff = THERMAL_CONFIG.minFilterCoolingEfficiency;
  return minEff + (1 - minEff) * (clampedHealth / 100);
}

/**
 * Executes Step 3: deterministic room thermodynamics (Newton's law ambient equilibrium),
 * IT-watt-coupled heat generation (compute, ToR, Edge, UPS, cabinets + Eco Mode),
 * Cold Aisle Containment (+35%), A/C filter wear & Turbo Mode, and thermal shutdown hysteresis.
 */
export function simulateThermalStep(params: {
  readonly tick: number;
  readonly room: RoomState;
  readonly racks?: readonly RackCabinetInstance[];
  readonly hardware: readonly HardwareInstance[];
  readonly activeIncidents: readonly ActiveIncident[];
  readonly modifiers: DerivedModifiers;
  readonly hasColdAisleContainment?: boolean;
  readonly logs: readonly LogEntry[];
  readonly nextLogId: number;
  readonly maxLogEntries: number;
}): ThermalStepResult {
  const {
    tick,
    room,
    racks = [],
    activeIncidents,
    modifiers,
    maxLogEntries,
  } = params;

  let logs = params.logs;
  let nextLogId = params.nextLogId;

  const coldAisleActive = Boolean(
    params.hasColdAisleContainment ||
      room.hasColdAisleContainment ||
      modifiers.coldAisleContainmentUnlocked,
  );
  const containmentMultiplier = coldAisleActive
    ? THERMAL_CONFIG.coldAisleContainmentMultiplier
    : 1.0;

  let heatOutputUnits = 0;
  let activeCoolingUnits = 0;

  if (!room.isBreakerTripped) {
    for (const rack of racks) {
      heatOutputUnits +=
        RACK_CABINETS_BY_ID[rack.cabinetId].powerDrawWatts *
        THERMAL_CONFIG.itWattsToHeatFactor;
    }
  }

  const nextHardware = params.hardware.map((unit) => {
    if (
      !unit.isPoweredOn ||
      unit.status === 'AWAITING_INSTALL' ||
      unit.status === 'INSTALLING' ||
      unit.status === 'OFFLINE_MANUAL' ||
      unit.status === 'OFFLINE_BROKEN' ||
      unit.status === 'OFFLINE_FAULT' ||
      unit.status === 'REBOOTING' ||
      unit.status === 'POWER_OUTAGE'
    ) {
      return unit;
    }

    const spec = HARDWARE_BY_ID[unit.hardwareId];

    if (spec.category === 'cooling') {
      if (isHardwareOperational(unit.status) && !room.isBreakerTripped) {
        const boostMultiplier =
          unit.maintenanceBoostRemainingTicks > 0
            ? 1 + MAINTENANCE_CONFIG.coolingBonusRatio
            : 1.0;
        const turboMultiplier = unit.turboMode
          ? THERMAL_CONFIG.acTurboCoolingMultiplier
          : 1.0;
        const filterFactor = computeCoolingFilterEfficiency(unit.filterHealth);
        activeCoolingUnits +=
          spec.coolingCapacityUnits *
          modifiers.coolingCapacityMultiplier *
          containmentMultiplier *
          filterFactor *
          turboMultiplier *
          boostMultiplier;

        const nextFilterHealth = Math.max(
          0,
          unit.filterHealth - THERMAL_CONFIG.filterDegradationPerTick,
        );
        if (nextFilterHealth !== unit.filterHealth) {
          return {
            ...unit,
            filterHealth: nextFilterHealth,
          };
        }
      }
      return unit;
    }

    if (room.isBreakerTripped) {
      return unit;
    }

    if (spec.category === 'compute') {
      const hostRack =
        unit.rackId !== null
          ? racks.find((r) => r.id === unit.rackId)
          : undefined;
      const ecoActive = room.ecoModeActive || (hostRack?.ecoModeActive ?? false);

      if (unit.status === 'THERMAL_SHUTDOWN') {
        // Standby residual heat during thermal shutdown so room cools smoothly across hysteresis band.
        heatOutputUnits +=
          spec.powerDrawWatts *
          POWER_CONFIG.serverIdlePowerRatio *
          THERMAL_CONFIG.itWattsToHeatFactor;
        return unit;
      }

      const liveWatts = getHardwarePowerWatts(
        unit,
        modifiers,
        activeIncidents,
        ecoActive,
      );
      const effectiveOcTier = getEffectiveOverclockTier(unit, ecoActive);
      const ocProfile = getOverclockProfile(effectiveOcTier);
      const thermalEquivalentWatts =
        ocProfile.powerMultiplier > 0
          ? (liveWatts / ocProfile.powerMultiplier) * ocProfile.heatMultiplier
          : liveWatts;

      const unitIncidents = activeIncidents.filter(
        (inc) => inc.targetHardwareId === unit.id,
      );
      if (unitIncidents.length > 0) {
        let incidentHeatMultiplier = 1.0;
        for (const inc of unitIncidents) {
          incidentHeatMultiplier = Math.min(
            incidentHeatMultiplier,
            INCIDENTS_BY_ID[inc.incidentId].effects.heatOutputMultiplier,
          );
        }
        heatOutputUnits +=
          thermalEquivalentWatts *
          incidentHeatMultiplier *
          THERMAL_CONFIG.itWattsToHeatFactor;
      } else {
        heatOutputUnits +=
          thermalEquivalentWatts * THERMAL_CONFIG.itWattsToHeatFactor;
      }
    } else {
      // Non-compute active IT hardware (ToR switches, Edge FW, Rack/Floor UPS)
      const liveWatts = getHardwarePowerWatts(
        unit,
        modifiers,
        activeIncidents,
        false,
      );
      heatOutputUnits += liveWatts * THERMAL_CONFIG.itWattsToHeatFactor;
    }

    return unit;
  });

  // Emergency ventilation provides sustained extra cooling matching emergencyVentTempDropC equilibrium shift
  const ventActive = room.emergencyVentRemainingTicks > 0;
  const emergencyVentCoolingUnits = ventActive
    ? THERMAL_CONFIG.emergencyVentTempDropC *
      THERMAL_CONFIG.ambientDissipationPerDegree
    : 0;

  const totalCoolingUnits =
    THERMAL_CONFIG.passiveCoolingUnits +
    activeCoolingUnits +
    emergencyVentCoolingUnits;

  const ambientDissipation =
    THERMAL_CONFIG.ambientDissipationPerDegree *
    (room.temperatureC - THERMAL_CONFIG.ambientTempC);

  const deltaTempC =
    (heatOutputUnits - totalCoolingUnits - ambientDissipation) *
    THERMAL_CONFIG.thermalInertia;

  const nextTempC = Math.max(
    THERMAL_CONFIG.ambientTempC,
    room.temperatureC + deltaTempC,
  );

  // Hysteresis for thermal shutdown: triggers at shutdown band minTempC (45°C), recovers below 38°C.
  const shutdownBand = THERMAL_CONFIG.bands.find(
    (band) => band.id === 'shutdown',
  );
  const shutdownTriggerTemp = shutdownBand?.minTempC ?? 45.0;

  let nextShutdownActive = room.thermalShutdownActive;
  if (!nextShutdownActive && nextTempC >= shutdownTriggerTemp) {
    nextShutdownActive = true;
    const logRes = appendLog(
      logs,
      nextLogId,
      maxLogEntries,
      tick,
      'ERR',
      'thermal',
      `CRITICAL: Room reached ${nextTempC.toFixed(1)} °C — Thermal Shutdown engaged until < ${THERMAL_CONFIG.shutdownRecoveryTempC} °C`,
    );
    logs = logRes.logs;
    nextLogId = logRes.nextLogId;
  } else if (
    nextShutdownActive &&
    nextTempC < THERMAL_CONFIG.shutdownRecoveryTempC
  ) {
    nextShutdownActive = false;
    const logRes = appendLog(
      logs,
      nextLogId,
      maxLogEntries,
      tick,
      'INFO',
      'thermal',
      `Room cooled to ${nextTempC.toFixed(1)} °C — Thermal Shutdown cleared`,
    );
    logs = logRes.logs;
    nextLogId = logRes.nextLogId;
  }

  let tempWarningLogged = room.tempWarningLogged;
  if (nextTempC >= modifiers.tempWarningThresholdC && !tempWarningLogged) {
    tempWarningLogged = true;
    const logRes = appendLog(
      logs,
      nextLogId,
      maxLogEntries,
      tick,
      'WARN',
      'thermal',
      `Room temperature reached ${nextTempC.toFixed(1)} °C — consider adding A/C`,
    );
    logs = logRes.logs;
    nextLogId = logRes.nextLogId;
  } else if (nextTempC < modifiers.tempWarningThresholdC - 1.0) {
    tempWarningLogged = false;
  }

  const thermalBand = getThermalBand(nextTempC, nextShutdownActive);

  return {
    room: {
      ...room,
      temperatureC: nextTempC,
      thermalState: thermalBand.id,
      thermalShutdownActive: nextShutdownActive,
      heatOutputUnits,
      coolingCapacityUnits: totalCoolingUnits,
      hasColdAisleContainment: coldAisleActive,
      emergencyVentRemainingTicks: Math.max(
        0,
        room.emergencyVentRemainingTicks - 1,
      ),
      tempWarningLogged,
    },
    hardware: nextHardware,
    thermalBand,
    logs,
    nextLogId,
  };
}
