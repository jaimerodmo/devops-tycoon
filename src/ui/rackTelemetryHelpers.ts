import {
  COMPUTE_RESOURCE_CONFIG,
  HARDWARE_BY_ID,
  MAINTENANCE_CONFIG,
  POWER_CONFIG,
  THERMAL_CONFIG,
} from '../data/index.ts';
import type { OverclockTier } from '../data/index.ts';
import {
  getDerivedModifiers,
  getEffectiveOverclockTier,
  getOverclockProfile,
  getThermalBand,
  isServerInEcoMode,
} from '../engine/index.ts';
import { getHardwarePowerWatts } from '../engine/modifiers.ts';
import type {
  ActiveIncident,
  GameState,
  HardwareInstance,
} from '../engine/index.ts';

export function findServerDiagnosticIncident(
  gameState: GameState,
  unit: HardwareInstance,
): ActiveIncident | null {
  if (unit.category !== 'compute') return null;
  const firstComputeId =
    gameState.hardware.find((h) => h.category === 'compute')?.id ?? null;
  return (
    gameState.activeIncidents.find(
      (inc) =>
        inc.rootCause !== null &&
        (inc.targetHardwareId === unit.id ||
          (inc.targetHardwareId === null && firstComputeId === unit.id)),
    ) ?? null
  );
}

export function countServerDiagnosticIncidents(
  gameState: GameState,
  unit: HardwareInstance,
): number {
  if (unit.category !== 'compute') return 0;
  const firstComputeId =
    gameState.hardware.find((h) => h.category === 'compute')?.id ?? null;
  return gameState.activeIncidents.filter(
    (inc) =>
      inc.rootCause !== null &&
      (inc.targetHardwareId === unit.id ||
        (inc.targetHardwareId === null && firstComputeId === unit.id)),
  ).length;
}

export function estimateUnitDisplayWatts(
  unit: HardwareInstance,
  gameState?: GameState,
): number {
  if (gameState) {
    if (gameState.room.isBreakerTripped) return 0;
    const modifiers = getDerivedModifiers(gameState.research.completedTechIds);
    const ecoActive =
      unit.category === 'compute' &&
      isServerInEcoMode(unit, gameState.room.ecoModeActive, gameState.racks);
    return Math.round(
      getHardwarePowerWatts(
        unit,
        modifiers,
        gameState.activeIncidents,
        ecoActive,
      ),
    );
  }
  if (
    !unit.isPoweredOn ||
    unit.status === 'AWAITING_INSTALL' ||
    unit.status === 'INSTALLING' ||
    unit.status === 'OFFLINE_MANUAL' ||
    unit.status === 'OFFLINE_BROKEN' ||
    unit.status === 'OFFLINE_FAULT' ||
    unit.status === 'POWER_OUTAGE' ||
    unit.status === 'REBOOTING' ||
    unit.status === 'THERMAL_SHUTDOWN'
  ) {
    return 0;
  }
  const spec = HARDWARE_BY_ID[unit.hardwareId];
  if (spec.category === 'compute') {
    const ocPowerMult = getOverclockProfile(unit.overclockTier).powerMultiplier;
    const effectiveMaxWatts = spec.powerDrawWatts * ocPowerMult;
    const idleWatts = effectiveMaxWatts * POWER_CONFIG.serverIdlePowerRatio;
    const load = Math.max(0, Math.min(1, unit.cpuLoadRatio));
    return Math.round(idleWatts + (effectiveMaxWatts - idleWatts) * load);
  }
  if (spec.category === 'cooling' && unit.turboMode) {
    return Math.round(spec.powerDrawWatts * THERMAL_CONFIG.acTurboPowerMultiplier);
  }
  return Math.round(spec.powerDrawWatts);
}

export interface ComputeServerTelemetry {
  readonly isPoweredOn: boolean;
  readonly ecoActive: boolean;
  readonly effectiveOcTier: OverclockTier;
  readonly nextOcTier: OverclockTier;
  readonly ocShortLabel: '1.0x' | '+20%' | '+40%';
  readonly displayWatts: number;
  readonly effRps: number;
  readonly srvRps: number;
  readonly loadPct: number;
  readonly canTogglePower: boolean;
  readonly canCycleOverclock: boolean;
  readonly telemetryLabel: string;
}

export function getComputeServerTelemetry(
  unit: HardwareInstance,
  gameState: GameState,
  hasIncident: boolean,
): ComputeServerTelemetry {
  const spec = HARDWARE_BY_ID[unit.hardwareId];
  const isPoweredOn = unit.isPoweredOn && unit.status !== 'OFFLINE_MANUAL';
  const ecoActive = isServerInEcoMode(
    unit,
    gameState.room.ecoModeActive,
    gameState.racks,
  );
  const effectiveOcTier = getEffectiveOverclockTier(unit, ecoActive);
  const nextOcTier: OverclockTier =
    effectiveOcTier === 0 ? 1 : effectiveOcTier === 1 ? 2 : 0;
  const ocShortLabel: '1.0x' | '+20%' | '+40%' =
    effectiveOcTier === 2 ? '+40%' : effectiveOcTier === 1 ? '+20%' : '1.0x';
  const displayWatts = estimateUnitDisplayWatts(unit, gameState);

  const nonConfigurableStatus =
    unit.status === 'AWAITING_INSTALL' ||
    unit.status === 'INSTALLING' ||
    unit.status === 'OFFLINE_BROKEN' ||
    unit.status === 'OFFLINE_FAULT' ||
    unit.status === 'REBOOTING';

  const canTogglePower =
    !nonConfigurableStatus &&
    unit.powerToggleCooldownRemaining === 0 &&
    (isPoweredOn || !gameState.room.isBreakerTripped);

  const canCycleOverclock =
    !nonConfigurableStatus &&
    isPoweredOn &&
    !ecoActive &&
    !gameState.room.isBreakerTripped;

  if (!isPoweredOn) {
    return {
      isPoweredOn: false,
      ecoActive,
      effectiveOcTier: 0,
      nextOcTier: 1,
      ocShortLabel: '1.0x',
      displayWatts: 0,
      effRps: 0,
      srvRps: 0,
      loadPct: 0,
      canTogglePower,
      canCycleOverclock: false,
      telemetryLabel: 'OFF · 0W',
    };
  }

  const nominalRps = spec.specs.kind === 'compute' ? spec.specs.nominalRps : 80;
  const modifiers = getDerivedModifiers(gameState.research.completedTechIds);
  const thermalBand = getThermalBand(
    gameState.room.temperatureC,
    gameState.room.thermalShutdownActive,
  );
  const ocRpsFactor = getOverclockProfile(effectiveOcTier).rpsMultiplier;
  const ecoRpsFactor = ecoActive ? POWER_CONFIG.ecoModeRpsMultiplier : 1.0;
  const maintenanceBoostFactor =
    unit.maintenanceBoostRemainingTicks > 0
      ? 1 + MAINTENANCE_CONFIG.computeEfficiencyBonusRatio
      : 1.0;
  const ramFactor =
    unit.ramUsedRatio >= COMPUTE_RESOURCE_CONFIG.ramSwapThresholdRatio
      ? COMPUTE_RESOURCE_CONFIG.ramSwapThroughputMultiplier
      : 1.0;

  const hostRack =
    unit.rackId !== null
      ? gameState.racks.find((r) => r.id === unit.rackId)
      : undefined;
  const rackMissingTor = hostRack !== undefined && !hostRack.hasOperationalTor;

  const instantEffRps =
    gameState.room.isBreakerTripped || rackMissingTor
      ? 0
      : !hasIncident && unit.status === 'ONLINE'
        ? Math.round(
            nominalRps *
              ocRpsFactor *
              (1 - modifiers.serverCpuOverheadRatio) *
              ramFactor *
              thermalBand.performanceMultiplier *
              maintenanceBoostFactor *
              ecoRpsFactor,
          )
        : Math.round(
            unit.effectiveRps > 0 ? unit.effectiveRps : nominalRps * ocRpsFactor,
          );

  const effRps = Math.max(0, instantEffRps);
  const srvRps = Math.round(unit.servedRps);
  const loadPct =
    effRps > 0
      ? Math.max(0, Math.min(100, Math.round((unit.servedRps / effRps) * 100)))
      : Math.max(0, Math.min(100, Math.round(unit.cpuLoadRatio * 100)));

  return {
    isPoweredOn: true,
    ecoActive,
    effectiveOcTier,
    nextOcTier,
    ocShortLabel,
    displayWatts,
    effRps,
    srvRps,
    loadPct,
    canTogglePower,
    canCycleOverclock,
    telemetryLabel: `${srvRps}/${effRps} RPS · ${loadPct}% · ${displayWatts}W`,
  };
}
