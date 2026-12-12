import type { HardwareInstance } from '../engine/index.ts';

/**
 * Chunky Jetpack Joyride-inspired palette with bold #111827 outlines
 * and high-contrast functional accents for mobile readability (390x844).
 */
export const PALETTE = {
  // Core outlines & architectural surfaces
  outline: 0x111827,
  bgDeep: 0x0f172a,
  wallBase: 0x172033,
  wallPanel: 0x1e293b,
  wallHighlight: 0x2c3b52,
  wallShadow: 0x0b1220,
  ceilingBeam: 0x263244,
  floorTop: 0x243247,
  floorTileAlt: 0x1d293b,
  floorEdge: 0x334155,
  hazardYellow: 0xf59e0b,
  hazardDark: 0x111827,

  // Metallic hardware surfaces
  rackFrame: 0x1a2333,
  rackInner: 0x0b1220,
  rackRail: 0x334155,
  chassisDark: 0x1e293b,
  chassisMid: 0x334155,
  chassisLight: 0x475569,
  chassisEnterprise: 0x263449,
  towerBody: 0x3b485c,
  towerBezel: 0x273244,
  acBody: 0xe2e8f0,
  acShade: 0xcbd5e1,
  acVent: 0x1e293b,
  crateWood: 0xb45309,
  crateLight: 0xd97706,

  // Functional accents
  compute: 0x38bdf8,
  network: 0x10b981,
  networkBright: 0x22d3ee,
  cooling: 0x60a5fa,
  coolingCold: 0xbae6fd,
  power: 0xf59e0b,
  danger: 0xef4444,
  dangerSoft: 0xfca5a5,
  gold: 0xfbbf24,
  selected: 0x38bdf8,

  // Status LEDs
  ledGreen: 0x22c55e,
  ledAmber: 0xf59e0b,
  ledRed: 0xef4444,
  ledOff: 0x475569,

  // Character colors
  skin: 0xfdba74,
  skinShade: 0xfb923c,
  hair: 0x3f2e21,
  hoodie: 0x0284c7,
  hoodieLight: 0x38bdf8,
  pants: 0x1e293b,
  boots: 0x475569,
  visor: 0x22d3ee,
  wrenchMetal: 0xcbd5e1,
  coffeeCup: 0xf8fafc,
} as const;

export const STROKE_CHUNKY = 2.5;
export const STROKE_HEAVY = 3;

export function getHardwareAccentColor(
  category: HardwareInstance['category'],
): number {
  switch (category) {
    case 'network':
      return PALETTE.network;
    case 'cooling':
      return PALETTE.cooling;
    case 'power':
      return PALETTE.power;
    case 'compute':
    default:
      return PALETTE.compute;
  }
}

export function getLedColors(
  unit: HardwareInstance,
  hasIncident: boolean,
): readonly [number, number, number, number] {
  if (
    unit.status === 'OFFLINE_MANUAL' ||
    unit.status === 'AWAITING_INSTALL' ||
    unit.status === 'INSTALLING'
  ) {
    return [PALETTE.ledOff, PALETTE.ledOff, PALETTE.ledOff, PALETTE.ledOff];
  }

  if (unit.status === 'OFFLINE_BROKEN' || unit.status === 'THERMAL_SHUTDOWN') {
    return [PALETTE.ledRed, PALETTE.ledOff, PALETTE.ledOff, PALETTE.ledOff];
  }

  const pwr = unit.status === 'REBOOTING' ? PALETTE.ledAmber : PALETTE.ledGreen;
  const cpu =
    unit.status === 'HUNG'
      ? PALETTE.ledAmber
      : unit.status === 'THERMAL_THROTTLED'
        ? PALETTE.ledRed
        : unit.ramUsedRatio >= 0.9 || unit.cpuLoadRatio >= 0.85
          ? PALETTE.ledAmber
          : PALETTE.ledGreen;
  const disk =
    unit.status === 'DISK_FULL'
      ? PALETTE.ledRed
      : unit.diskUsedRatio >= 0.85
        ? PALETTE.ledAmber
        : PALETTE.ledGreen;
  const net =
    unit.status === 'NETWORK_ISOLATED'
      ? PALETTE.ledRed
      : hasIncident || unit.dropped503Rps > 0.1
        ? PALETTE.ledAmber
        : PALETTE.ledGreen;

  return [pwr, cpu, disk, net];
}

export function getThermalVisual(tempC: number): {
  readonly tintColor: number;
  readonly tintAlpha: number;
  readonly label: string;
  readonly badgeColor: number;
  readonly isHot: boolean;
} {
  if (tempC >= 45) {
    return {
      tintColor: PALETTE.danger,
      tintAlpha: 0.17,
      label: 'APAGADO TÉRMICO',
      badgeColor: PALETTE.danger,
      isHot: true,
    };
  }
  if (tempC >= 36) {
    return {
      tintColor: 0xf97316,
      tintAlpha: 0.11,
      label: 'THROTTLING',
      badgeColor: 0xf97316,
      isHot: true,
    };
  }
  if (tempC >= 28) {
    return {
      tintColor: PALETTE.power,
      tintAlpha: 0.06,
      label: 'CALIENTE',
      badgeColor: PALETTE.power,
      isHot: false,
    };
  }
  return {
    tintColor: PALETTE.compute,
    tintAlpha: 0.025,
    label: 'ÓPTIMO',
    badgeColor: PALETTE.ledGreen,
    isHot: false,
  };
}
