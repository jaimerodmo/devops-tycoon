import {
  HARDWARE_BY_ID,
  INCIDENTS_BY_ID,
  MAINTENANCE_CONFIG,
  RACK_CABINETS_BY_ID,
  THERMAL_CONFIG,
} from '../data/index.ts';
import type { ThermalBand } from '../data/index.ts';
import {
  appendLog,
  getHardwarePowerWatts,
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
  readonly thermalBand: ThermalBand;
  readonly logs: readonly LogEntry[];
  readonly nextLogId: number;
}

/**
 * Executes Step 3: deterministic room thermodynamics (Newton's law ambient equilibrium),
 * active A/C and emergency ventilation cooling, and thermal shutdown hysteresis.
 * Compute heat scales directly with live consumed Watts so energy-efficient 2U servers
 * generate less heat per RPS than 1U servers.
 */
export function simulateThermalStep(params: {
  readonly tick: number;
  readonly room: RoomState;
  readonly racks?: readonly RackCabinetInstance[];
  readonly hardware: readonly HardwareInstance[];
  readonly activeIncidents: readonly ActiveIncident[];
  readonly modifiers: DerivedModifiers;
  readonly logs: readonly LogEntry[];
  readonly nextLogId: number;
  readonly maxLogEntries: number;
}): ThermalStepResult {
  const {
    tick,
    room,
    racks = [],
    hardware,
    activeIncidents,
    modifiers,
    maxLogEntries,
  } = params;

  let logs = params.logs;
  let nextLogId = params.nextLogId;

  let heatOutputUnits = 0;
  let activeCoolingUnits = 0;

  for (const rack of racks) {
    heatOutputUnits += RACK_CABINETS_BY_ID[rack.cabinetId].heatOutputUnits;
  }

  for (const unit of hardware) {
    if (
      unit.status === 'AWAITING_INSTALL' ||
      unit.status === 'INSTALLING' ||
      unit.status === 'OFFLINE_MANUAL' ||
      unit.status === 'OFFLINE_BROKEN' ||
      unit.status === 'REBOOTING' ||
      unit.status === 'POWER_OUTAGE'
    ) {
      continue;
    }

    const spec = HARDWARE_BY_ID[unit.hardwareId];

    if (spec.category === 'cooling') {
      if (isHardwareOperational(unit.status) && !room.isBreakerTripped) {
        const boostMultiplier =
          unit.maintenanceBoostRemainingTicks > 0
            ? 1 + MAINTENANCE_CONFIG.coolingBonusRatio
            : 1.0;
        activeCoolingUnits +=
          spec.coolingCapacityUnits *
          modifiers.coolingCapacityMultiplier *
          boostMultiplier;
      }
      continue;
    }

    if (spec.category === 'compute') {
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
        heatOutputUnits += spec.heatOutputUnits * incidentHeatMultiplier;
      } else if (unit.status === 'THERMAL_SHUTDOWN') {
        // Emergency thermal shutdown drops compute load to idle heat so room can cool down.
        heatOutputUnits +=
          spec.heatOutputUnits * THERMAL_CONFIG.computeIdleHeatRatio;
      } else {
        // Link heat output directly to live consumed Watts relative to rated peak power
        const hostRack =
          unit.rackId !== null
            ? racks.find((r) => r.id === unit.rackId)
            : undefined;
        const ecoActive = room.ecoModeActive || (hostRack?.ecoModeActive ?? false);
        const liveWatts = getHardwarePowerWatts(
          unit,
          modifiers,
          activeIncidents,
          ecoActive,
        );
        const powerRatio =
          spec.powerDrawWatts > 0
            ? liveWatts / spec.powerDrawWatts
            : THERMAL_CONFIG.computeIdleHeatRatio +
              THERMAL_CONFIG.computeLoadHeatRatio * unit.cpuLoadRatio;
        heatOutputUnits += spec.heatOutputUnits * powerRatio;
      }
    } else if (!room.isBreakerTripped) {
      // Non-compute active hardware (switch, UPS)
      heatOutputUnits += spec.heatOutputUnits;
    }
  }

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
      emergencyVentRemainingTicks: Math.max(
        0,
        room.emergencyVentRemainingTicks - 1,
      ),
      tempWarningLogged,
    },
    thermalBand,
    logs,
    nextLogId,
  };
}
