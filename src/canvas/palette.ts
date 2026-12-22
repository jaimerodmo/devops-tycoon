import type { EraId } from '../data/index.ts';
import type { HardwareInstance } from '../engine/index.ts';

/**
 * Luminous High-Contrast Diorama Palette (Jetpack Joyride chunky style).
 * Dark exterior canvas frames a brightly lit steel-blue isometric CPD island so
 * #0f172a-outlined machines with top-face lighting and soft ground shadows pop on mobile.
 */
export const PALETTE = {
  // Crisp dark outlines & warm slate exterior canvas framing the lit Option A diorama
  outline: 0x0f172a,
  bgDeep: 0x131822,
  bgMid: 0x1b2538,

  // Illuminated neo-industrial walls (Era 1 Garaje Startup warm concrete + soft daylight wash)
  wallLeft: 0x9aa6b4,
  wallLeftSeam: 0x7b8899,
  wallRight: 0xb2bcc8,
  wallRightSeam: 0x8f9dad,
  wallLedCore: 0xfef3c7,
  wallLedGlow: 0x22d3ee,
  wallShadow: 0x5c6878,

  // Illuminated raised technical floor (warm concrete / neo-industrial slate)
  floorAisleA: 0xe3e6ea,
  floorAisleB: 0xd3d8df,
  floorZoneA: 0xc5ccd6,
  floorZoneB: 0xb6beca,
  floorGridLine: 0x8c96a6,
  floorSlabLeft: 0x5c6878,
  floorSlabRight: 0x3f4959,

  // Hazard safety trim
  hazardYellow: 0xf59e0b,
  hazardDark: 0x0f172a,

  // High-contrast metallic hardware surfaces (top-face lighting)
  rackInner: 0x0f172a,
  chassisTop: 0x64748b,
  chassisMid: 0x3b4a62,
  chassisDark: 0x1e293b,
  chassisLight: 0x64748b,
  chassisEnterpriseTop: 0x5c7091,
  chassisEnterpriseLeft: 0x2d3f5e,
  chassisEnterpriseRight: 0x1b2840,
  towerTop: 0x93c5fd,
  towerBody: 0x486284,
  towerBezel: 0x293b54,
  acTop: 0xffffff,
  acBody: 0xf1f5f9,
  acShade: 0xcbd5e1,
  acVent: 0x1e293b,
  crateTop: 0xfbbf24,
  crateLight: 0xea8b1a,
  crateWood: 0xb45309,

  // Option A semantic accents (restrained, legible on mobile)
  compute: 0x22d3ee,
  computeBright: 0x67e8f9,
  network: 0x10b981,
  networkBright: 0x34d399,
  cooling: 0x22d3ee,
  coolingCold: 0xe0f2fe,
  power: 0xf59e0b,
  powerBright: 0xfbbf24,
  danger: 0xf43f5e,
  dangerSoft: 0xfecdd3,
  gold: 0xfbbf24,
  selected: 0x22d3ee,
  selectedGlow: 0xe0f2fe,

  // Pill badge styling for crisp mobile readability
  pillBg: 0x131822,
  pillBorder: 0x475569,
  pillText: 0xf1f5f9,

  // Status LEDs
  ledGreen: 0x22c55e,
  ledAmber: 0xf59e0b,
  ledRed: 0xef4444,
  ledOff: 0x64748b,
  ledExtinguished: 0x0f172a,

  // Character colors (flat 2-tone Jetpack Joyride cartoon shading)
  skin: 0xfdba74,
  skinShade: 0xf09451,
  skinHighlight: 0xffedd5,
  cheekBlush: 0xfb7185,
  hair: 0x3b2618,
  hairHighlight: 0x6b462b,
  hoodie: 0x0284c7,
  hoodieLight: 0x38bdf8,
  hoodieShade: 0x0369a1,
  hoodieCuff: 0x0c4a6e,
  pants: 0x1e293b,
  pantsLight: 0x334155,
  pantsShade: 0x0f172a,
  boots: 0x475569,
  sneakerSole: 0xf8fafc,
  backpackMain: 0x475569,
  backpackShade: 0x334155,
  backpackHighlight: 0x64748b,
  headphoneCup: 0x334155,
  headphoneBand: 0x1e293b,
  visor: 0x22d3ee,
  wrenchMetal: 0xf1f5f9,
  wrenchShade: 0x94a3b8,
  coffeeCup: 0xf8fafc,
  coffeeShade: 0xcbd5e1,
  coffeeLiquid: 0x451a03,

  // Delivery courier uniform & cap (high-contrast warm amber/orange + navy)
  courierVest: 0xf97316,
  courierVestLight: 0xfb923c,
  courierVestShade: 0xc2410c,
  courierStripe: 0xfef08a,
  courierCap: 0xea580c,
  courierCapBrim: 0x9a3412,
  courierShirt: 0x1e293b,
  parcelTop: 0xfcd34d,
  parcelLeft: 0xd97706,
  parcelRight: 0xb45309,
  parcelTape: 0xfef3c7,

  // Server Power-Off & Overclock visual accents
  serverOffFace: 0x131c2b,
  serverOffShade: 0x020617,
  towerOffTop: 0x334155,
  towerOffBody: 0x1e293b,
  towerOffBezel: 0x0f172a,
  ocTier1: 0xf59e0b,
  ocTier1Bright: 0xfbbf24,
  ocTier1Glow: 0xfde047,
  ocTier2: 0xf43f5e,
  ocTier2Glow: 0xe879f9,
  ocHeatWarm: 0xfb923c,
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
  effectiveOcTier: 0 | 1 | 2 = 0,
): readonly [number, number, number, number] {
  if (!unit.isPoweredOn || unit.status === 'OFFLINE_MANUAL') {
    return [
      PALETTE.ledExtinguished,
      PALETTE.ledExtinguished,
      PALETTE.ledExtinguished,
      PALETTE.ledExtinguished,
    ];
  }

  if (
    unit.status === 'AWAITING_INSTALL' ||
    unit.status === 'INSTALLING' ||
    unit.status === 'POWER_OUTAGE'
  ) {
    return [PALETTE.ledOff, PALETTE.ledOff, PALETTE.ledOff, PALETTE.ledOff];
  }

  if (
    unit.status === 'OFFLINE_BROKEN' ||
    unit.status === 'OFFLINE_FAULT' ||
    unit.status === 'THERMAL_SHUTDOWN'
  ) {
    return [PALETTE.ledRed, PALETTE.ledOff, PALETTE.ledOff, PALETTE.ledOff];
  }

  const pwr =
    unit.status === 'REBOOTING'
      ? PALETTE.ledAmber
      : effectiveOcTier === 2
        ? PALETTE.ocTier2
        : effectiveOcTier === 1
          ? PALETTE.ocTier1Bright
          : PALETTE.ledGreen;
  const cpu =
    unit.status === 'HUNG'
      ? PALETTE.ledAmber
      : unit.status === 'THERMAL_THROTTLED'
        ? PALETTE.ledRed
        : effectiveOcTier === 2
          ? PALETTE.ocTier2Glow
          : effectiveOcTier === 1
            ? PALETTE.ocTier1Bright
            : unit.ramUsedRatio >= 0.9 || unit.cpuLoadRatio >= 0.85
              ? PALETTE.ledAmber
              : PALETTE.ledGreen;
  const disk =
    unit.status === 'DISK_FULL'
      ? PALETTE.ledRed
      : effectiveOcTier === 2
        ? PALETTE.ocTier2
        : effectiveOcTier === 1
          ? PALETTE.ocTier1
          : unit.diskUsedRatio >= 0.85
            ? PALETTE.ledAmber
            : PALETTE.ledGreen;
  const net =
    unit.status === 'NETWORK_ISOLATED'
      ? PALETTE.ledRed
      : hasIncident || unit.dropped503Rps > 0.1
        ? PALETTE.ledAmber
        : effectiveOcTier === 2
          ? PALETTE.ocTier2Glow
          : effectiveOcTier === 1
            ? PALETTE.ocTier1Bright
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
      tintAlpha: 0.16,
      label: 'APAGADO TÉRMICO',
      badgeColor: PALETTE.danger,
      isHot: true,
    };
  }
  if (tempC >= 36) {
    return {
      tintColor: 0xf97316,
      tintAlpha: 0.1,
      label: 'THROTTLING',
      badgeColor: 0xf97316,
      isHot: true,
    };
  }
  if (tempC >= 28) {
    return {
      tintColor: PALETTE.power,
      tintAlpha: 0.05,
      label: 'CALIENTE',
      badgeColor: PALETTE.power,
      isHot: false,
    };
  }
  return {
    tintColor: PALETTE.compute,
    tintAlpha: 0.0,
    label: 'ÓPTIMO',
    badgeColor: PALETTE.ledGreen,
    isHot: false,
  };
}

/**
 * Progressive architectural theme across Eras 1–4 (04-ART-AUDIO-BIBLE.md §1.3).
 */
export interface EraVisualTheme {
  readonly era: EraId;
  readonly signPrefix: string;
  readonly scenarioName: string;
  readonly floorAisleA: number;
  readonly floorAisleB: number;
  readonly floorZoneA: number;
  readonly floorZoneB: number;
  readonly floorGridLine: number;
  readonly floorSlabLeft: number;
  readonly floorSlabRight: number;
  readonly wallLeft: number;
  readonly wallLeftSeam: number;
  readonly wallRight: number;
  readonly wallRightSeam: number;
  readonly wallLedCore: number;
  readonly wallLedGlow: number;
  readonly trimColor: number;
  readonly windowLightColor: number;
  readonly baseboardColor: number;
  readonly accentColor: number;
  readonly hasWallMoldings: boolean;
  readonly hasFloorChannels: boolean;
  readonly hasHolographicSloBar: boolean;
}

export const ERA_THEMES: Readonly<Record<EraId, EraVisualTheme>> = {
  1: {
    era: 1,
    signPrefix: 'CPD ERA 1 · GARAJE STARTUP',
    scenarioName: 'Garaje Startup',
    floorAisleA: PALETTE.floorAisleA,
    floorAisleB: PALETTE.floorAisleB,
    floorZoneA: PALETTE.floorZoneA,
    floorZoneB: PALETTE.floorZoneB,
    floorGridLine: PALETTE.floorGridLine,
    floorSlabLeft: PALETTE.floorSlabLeft,
    floorSlabRight: PALETTE.floorSlabRight,
    wallLeft: PALETTE.wallLeft,
    wallLeftSeam: PALETTE.wallLeftSeam,
    wallRight: PALETTE.wallRight,
    wallRightSeam: PALETTE.wallRightSeam,
    wallLedCore: 0xfef3c7,
    wallLedGlow: PALETTE.compute,
    trimColor: 0xb45309, // Warm timber shelf accent
    windowLightColor: 0xfde68a, // Daylight garage window beam
    baseboardColor: PALETTE.hazardYellow,
    accentColor: PALETTE.compute,
    hasWallMoldings: false,
    hasFloorChannels: false,
    hasHolographicSloBar: false,
  },
  2: {
    era: 2,
    signPrefix: 'CPD ERA 2 · OFICINA NOC',
    scenarioName: 'Oficina Tech + NOC',
    floorAisleA: 0xd0ddec,
    floorAisleB: 0xc2d2e4,
    floorZoneA: 0xb3c5da,
    floorZoneB: 0xa4b8cf,
    floorGridLine: 0x7b93ad,
    floorSlabLeft: 0x52647a,
    floorSlabRight: 0x39495c,
    wallLeft: 0x8798ad,
    wallLeftSeam: 0x6a7d94,
    wallRight: 0x9fb0c4,
    wallRightSeam: 0x8093aa,
    wallLedCore: 0xe0f2fe,
    wallLedGlow: 0x22d3ee,
    trimColor: 0x94a3b8, // Brushed aluminum NOC mullion
    windowLightColor: 0xbae6fd, // Glass NOC partition reflection
    baseboardColor: 0x22d3ee,
    accentColor: 0x22d3ee,
    hasWallMoldings: true,
    hasFloorChannels: false,
    hasHolographicSloBar: false,
  },
  3: {
    era: 3,
    signPrefix: 'CPD ERA 3 · NAVE DATACENTER',
    scenarioName: 'Nave Datacenter Modular',
    floorAisleA: 0x98a6b8,
    floorAisleB: 0x8897aa,
    floorZoneA: 0x748499,
    floorZoneB: 0x64748b,
    floorGridLine: 0x4b5c72,
    floorSlabLeft: 0x334155,
    floorSlabRight: 0x1e293b,
    wallLeft: 0x526074,
    wallLeftSeam: 0x3d4b5e,
    wallRight: 0x64748b,
    wallRightSeam: 0x4b5c72,
    wallLedCore: 0xd1fae5,
    wallLedGlow: 0x10b981,
    trimColor: 0xf59e0b, // Industrial safety stripe trim
    windowLightColor: 0x6ee7b7, // Overhead emerald/cyan fiber wash
    baseboardColor: 0x10b981,
    accentColor: 0x10b981,
    hasWallMoldings: true,
    hasFloorChannels: true,
    hasHolographicSloBar: false,
  },
  4: {
    era: 4,
    signPrefix: 'CPD ERA 4 · CAMPUS HYPERSCALER',
    scenarioName: 'Campus Hyperscaler',
    floorAisleA: 0xe6eaf0,
    floorAisleB: 0xd8dee6,
    floorZoneA: 0x334155,
    floorZoneB: 0x243044,
    floorGridLine: 0x475569,
    floorSlabLeft: 0x1e293b,
    floorSlabRight: 0x0f172a,
    wallLeft: 0x293548,
    wallLeftSeam: 0x3a485e,
    wallRight: 0x35445c,
    wallRightSeam: 0x4a5b75,
    wallLedCore: 0xfef3c7,
    wallLedGlow: 0x10b981,
    trimColor: 0xd4af37, // Brushed brass architectural accent
    windowLightColor: 0xe0f2fe, // Skylight beam
    baseboardColor: 0xfbbf24,
    accentColor: 0xfbbf24,
    hasWallMoldings: true,
    hasFloorChannels: true,
    hasHolographicSloBar: true,
  },
} as const;

export function getEraVisualTheme(era: EraId): EraVisualTheme {
  return ERA_THEMES[era] ?? ERA_THEMES[1];
}
