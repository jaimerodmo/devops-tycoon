import { HARDWARE_BY_ID, OVERCLOCK_TIERS_BY_TIER } from '../data/index.ts';
import type { GameState, HardwareInstance } from '../engine/index.ts';
import { GRID_SIZE } from './isoMath.ts';
import type { Point2D } from './isoMath.ts';
import { PALETTE } from './palette.ts';

export interface TacticalMachineSource {
  readonly id: string;
  readonly kind: 'rack' | 'tower' | 'ac' | 'ups' | 'network';
  readonly label: string;
  readonly gx: number;
  readonly gy: number;
  readonly anchor: Point2D;
  readonly units: readonly HardwareInstance[];
}

export interface ThermalTileSample {
  readonly gx: number;
  readonly gy: number;
  readonly localTempC: number;
  readonly intensity: number;
  readonly color: number;
  readonly alpha: number;
}

export interface ThermalHotspotLabel {
  readonly id: string;
  readonly gx: number;
  readonly gy: number;
  readonly heatUnits: number;
  readonly localTempC: number;
  readonly text: string;
  readonly color: number;
}

export interface CoolingFlowVector {
  readonly fromGx: number;
  readonly fromGy: number;
  readonly toGx: number;
  readonly toGy: number;
  readonly isTurbo: boolean;
}

export interface ThermalFieldResult {
  readonly tiles: readonly ThermalTileSample[];
  readonly hotspots: readonly ThermalHotspotLabel[];
  readonly coolingVectors: readonly CoolingFlowVector[];
}

export interface ElectricalBusSegment {
  readonly id: string;
  readonly from: Point2D;
  readonly to: Point2D;
  readonly watts: number;
  readonly sharePct: number;
  readonly loadRatio: number;
  readonly color: number;
  readonly label: string | null;
  readonly isPrimaryBus: boolean;
  readonly isUpsFeed: boolean;
}

export interface ElectricalOverlayResult {
  readonly segments: readonly ElectricalBusSegment[];
  readonly totalWatts: number;
  readonly contractedWatts: number;
  readonly roomLoadRatio: number;
  readonly isOverloaded: boolean;
  readonly isBreakerTripped: boolean;
}

function isUnitDrawingPower(unit: HardwareInstance): boolean {
  return (
    unit.isPoweredOn &&
    unit.status !== 'OFFLINE_MANUAL' &&
    unit.status !== 'OFFLINE_BROKEN' &&
    unit.status !== 'OFFLINE_FAULT' &&
    unit.status !== 'POWER_OUTAGE' &&
    unit.status !== 'THERMAL_SHUTDOWN'
  );
}

/**
 * Estimates live watts drawn by a hardware instance using the same proportional + OC profile
 * as the pure engine so tactical electrical lenses match the HUD & PowerPanelSheet.
 */
export function estimateLiveUnitWatts(
  unit: HardwareInstance,
  ecoModeActive: boolean,
): number {
  if (!isUnitDrawingPower(unit)) return 0;
  const spec = HARDWARE_BY_ID[unit.hardwareId];
  if (unit.category === 'compute') {
    const ocProfile = OVERCLOCK_TIERS_BY_TIER[unit.overclockTier];
    const idleW = spec.idlePowerDrawWatts;
    const activeW = spec.powerDrawWatts * ocProfile.powerMultiplier;
    const baseW = idleW + (activeW - idleW) * Math.max(0, Math.min(1, unit.cpuLoadRatio));
    return Math.round(ecoModeActive ? baseW * 0.72 : baseW);
  }
  if (unit.category === 'cooling') {
    return Math.round(unit.turboMode ? spec.powerDrawWatts * 1.4 : spec.powerDrawWatts);
  }
  return Math.round(spec.powerDrawWatts);
}

/**
 * Estimates live heat output (thermal units) emitted by a hardware instance.
 */
export function estimateLiveUnitHeat(
  unit: HardwareInstance,
  ecoModeActive: boolean,
): number {
  if (!isUnitDrawingPower(unit)) return 0;
  const spec = HARDWARE_BY_ID[unit.hardwareId];
  if (unit.category === 'compute') {
    const ocProfile = OVERCLOCK_TIERS_BY_TIER[unit.overclockTier];
    const loadMult = 0.35 + 0.65 * Math.max(0, Math.min(1, unit.cpuLoadRatio));
    const ecoMult = ecoModeActive ? 0.8 : 1.0;
    return spec.heatOutputUnits * ocProfile.heatMultiplier * loadMult * ecoMult;
  }
  return spec.heatOutputUnits;
}

/**
 * Maps local temperature (20°C..45°C+) into canonical heatmap palette
 * (cold blue #0284c7 -> cyan #22d3ee -> amber #f59e0b -> critical red #ef4444).
 */
export function mapTempToHeatmapColor(localTempC: number): {
  readonly color: number;
  readonly alpha: number;
  readonly intensity: number;
} {
  const intensity = Math.max(0, Math.min(1, (localTempC - 20) / 24));
  if (localTempC >= 36) {
    return {
      color: PALETTE.danger,
      alpha: 0.34 + Math.min(0.24, ((localTempC - 36) / 10) * 0.24),
      intensity,
    };
  }
  if (localTempC >= 30) {
    return {
      color: PALETTE.power,
      alpha: 0.24 + ((localTempC - 30) / 6) * 0.14,
      intensity,
    };
  }
  if (localTempC >= 25) {
    return {
      color: PALETTE.networkBright,
      alpha: 0.18 + ((localTempC - 25) / 5) * 0.08,
      intensity,
    };
  }
  return {
    color: 0x0284c7,
    alpha: 0.22,
    intensity,
  };
}

/**
 * Maps local temperature (°C) to a baked Bayer 2x2 dithered pixel-art thermal overlay tile ID.
 */
export function resolveThermalTileSpriteId(
  localTempC: number,
): 'tactical:heat_cool' | 'tactical:heat_mild' | 'tactical:heat_warn' | 'tactical:heat_hot' {
  if (localTempC >= 36) return 'tactical:heat_hot';
  if (localTempC >= 30) return 'tactical:heat_warn';
  if (localTempC >= 25) return 'tactical:heat_mild';
  return 'tactical:heat_cool';
}

/**
 * Maps circuit load ratio to canonical electrical bus color:
 * < 75% emerald (#22c55e), 75–95% amber (#f59e0b), > 95% / overload red (#ef4444).
 */
export function mapLoadRatioToBusColor(
  loadRatio: number,
  isBreakerTripped: boolean,
): number {
  if (isBreakerTripped) return 0x475569;
  if (loadRatio > 0.95) return PALETTE.danger;
  if (loadRatio >= 0.75) return PALETTE.power;
  return PALETTE.ledGreen;
}

/**
 * Pure computation of the 8x8 local thermal heatmap field, rack hotspot labels, and A/C cooling vectors.
 */
export function computeThermalField(
  state: GameState,
  sources: readonly TacticalMachineSource[],
  gridSize: number = GRID_SIZE,
  isTileValid?: (gx: number, gy: number) => boolean,
): ThermalFieldResult {
  const ambientRoomC = state.room.temperatureC;
  const rackEcoById = new Map(
    state.racks.map((r) => [r.id, r.ecoModeActive || state.room.ecoModeActive]),
  );

  const heatSources: Array<{
    readonly id: string;
    readonly gx: number;
    readonly gy: number;
    readonly heat: number;
    readonly isComputeContainer: boolean;
  }> = [];

  const coolSources: Array<{
    readonly gx: number;
    readonly gy: number;
    readonly cooling: number;
    readonly isTurbo: boolean;
  }> = [];

  for (const src of sources) {
    if (src.kind === 'ac') {
      let cooling = 0;
      let isTurbo = false;
      for (const u of src.units) {
        if (!isUnitDrawingPower(u)) continue;
        const spec = HARDWARE_BY_ID[u.hardwareId];
        cooling += spec.coolingCapacityUnits * (u.turboMode ? 1.35 : 1.0);
        if (u.turboMode) isTurbo = true;
      }
      if (cooling > 0) {
        coolSources.push({ gx: src.gx, gy: src.gy, cooling, isTurbo });
      }
      continue;
    }

    const eco =
      src.kind === 'rack'
        ? (rackEcoById.get(src.id) ?? state.room.ecoModeActive)
        : state.room.ecoModeActive;
    let heat = 0;
    for (const u of src.units) {
      heat += estimateLiveUnitHeat(u, eco);
    }
    if (heat > 0.05) {
      heatSources.push({
        id: src.id,
        gx: src.gx,
        gy: src.gy,
        heat,
        isComputeContainer: src.kind === 'rack' || src.kind === 'tower',
      });
    }
  }

  const evalTempAt = (gx: number, gy: number): number => {
    let deltaC = 0;
    for (const hs of heatSources) {
      const dx = gx - hs.gx;
      const dy = gy - hs.gy;
      const distSq = dx * dx + dy * dy;
      deltaC += (hs.heat * 1.45) / (1 + distSq * 0.65);
    }
    for (const cs of coolSources) {
      const dx = gx - cs.gx;
      const dy = gy - (cs.gy + 1.2);
      const distSq = dx * dx + dy * dy;
      deltaC -= (cs.cooling * 0.72) / (1 + distSq * 0.42);
    }
    const baseTemp = ambientRoomC - 2.0;
    return Math.max(18, Math.min(52, baseTemp + deltaC));
  };

  const tiles: ThermalTileSample[] = [];
  for (let gx = 0; gx < gridSize; gx++) {
    for (let gy = 0; gy < gridSize; gy++) {
      if (isTileValid && !isTileValid(gx, gy)) continue;
      const localTempC = evalTempAt(gx, gy);
      const mapped = mapTempToHeatmapColor(localTempC);
      tiles.push({
        gx,
        gy,
        localTempC,
        intensity: mapped.intensity,
        color: mapped.color,
        alpha: mapped.alpha,
      });
    }
  }

  const hotspots: ThermalHotspotLabel[] = [];
  for (const hs of heatSources) {
    if (!hs.isComputeContainer) continue;
    const localTempC = evalTempAt(hs.gx, hs.gy);
    const mapped = mapTempToHeatmapColor(localTempC);
    hotspots.push({
      id: hs.id,
      gx: hs.gx,
      gy: hs.gy,
      heatUnits: hs.heat,
      localTempC,
      text: `+${hs.heat.toFixed(1)}u · ${Math.round(localTempC)}°C`,
      color: mapped.color,
    });
  }

  const coolingVectors: CoolingFlowVector[] = coolSources.map((cs) => ({
    fromGx: cs.gx,
    fromGy: cs.gy + 0.35,
    toGx: cs.gx,
    toGy: Math.min(gridSize - 2, cs.gy + (cs.isTurbo ? 4.2 : 3.2)),
    isTurbo: cs.isTurbo,
  }));

  return { tiles, hotspots, coolingVectors };
}

/**
 * Pure computation of the electrical power bus overlay (Wall Panel -> SAIs -> Racks/Towers/A/C).
 */
export function computeElectricalBuses(
  state: GameState,
  panelPoint: Point2D,
  sources: readonly TacticalMachineSource[],
): ElectricalOverlayResult {
  const contractedWatts = Math.max(1, state.room.contractedGridWatts);
  const totalWatts = state.room.totalPowerWatts;
  const roomLoadRatio = totalWatts / contractedWatts;
  const isBreakerTripped = state.room.isBreakerTripped;
  const isOverloaded = !isBreakerTripped && totalWatts > contractedWatts + 1e-6;
  const rackEcoById = new Map(
    state.racks.map((r) => [r.id, r.ecoModeActive || state.room.ecoModeActive]),
  );

  const upsSources = sources.filter((s) => s.kind === 'ups');
  const consumerSources = sources.filter((s) => s.kind !== 'ups');
  const primaryBusColor = mapLoadRatioToBusColor(roomLoadRatio, isBreakerTripped);

  const segments: ElectricalBusSegment[] = [];

  // 1. Wall Electrical Panel -> Floor SAIs (high-capacity backup bus)
  for (const ups of upsSources) {
    const isDischarging = state.room.upsDischargingWatts > 0.01;
    const upsColor = isDischarging
      ? PALETTE.powerBright
      : isBreakerTripped
        ? PALETTE.power
        : primaryBusColor;
    segments.push({
      id: `bus_ups_${ups.id}`,
      from: panelPoint,
      to: ups.anchor,
      watts: Math.round(state.room.upsDischargingWatts || state.room.upsChargingWatts),
      sharePct: Math.round(state.room.upsBatteryPercent),
      loadRatio: roomLoadRatio,
      color: upsColor,
      label: `SAI ${Math.round(state.room.upsBatteryPercent)}%`,
      isPrimaryBus: true,
      isUpsFeed: true,
    });
  }

  // 2. Wall Electrical Panel (or SAI trunk if discharging) -> every consumer machine
  const trunkOrigin =
    state.room.upsDischargingWatts > 0.01 && upsSources.length > 0
      ? upsSources[0].anchor
      : panelPoint;

  for (const src of consumerSources) {
    const eco =
      src.kind === 'rack'
        ? (rackEcoById.get(src.id) ?? state.room.ecoModeActive)
        : state.room.ecoModeActive;
    let watts = 0;
    for (const u of src.units) {
      watts += estimateLiveUnitWatts(u, eco);
    }
    const sharePct = Math.round((watts / contractedWatts) * 100);
    // Highlight individual circuits that take > 35% of room grid or when room itself is strained
    const circuitLoad = Math.max(roomLoadRatio, sharePct / 45);
    const color =
      watts <= 0
        ? 0x475569
        : mapLoadRatioToBusColor(circuitLoad, isBreakerTripped);

    segments.push({
      id: `bus_load_${src.id}`,
      from: trunkOrigin,
      to: src.anchor,
      watts,
      sharePct,
      loadRatio: circuitLoad,
      color,
      label: watts > 0 ? `${watts}W · ${sharePct}%` : 'OFF · 0W',
      isPrimaryBus: src.kind === 'rack' || src.kind === 'ac',
      isUpsFeed: false,
    });
  }

  return {
    segments,
    totalWatts,
    contractedWatts,
    roomLoadRatio,
    isOverloaded,
    isBreakerTripped,
  };
}
