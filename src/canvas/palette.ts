import type { EraId } from '../data/index.ts';
import type { HardwareInstance } from '../engine/index.ts';

/**
 * Luminous High-Contrast Diorama Palette (Jetpack Joyride chunky style).
 * Dark exterior canvas frames a brightly lit steel-blue isometric CPD island so
 * #0f172a-outlined machines with top-face lighting and soft ground shadows pop on mobile.
 */
export const PALETTE = {
  // Crisp dark outlines & deep exterior canvas framing the lit CPD diorama
  outline: 0x0f172a,
  bgDeep: 0x0f172a,
  bgMid: 0x16243b,

  // Illuminated industrial walls (medium-light metallic grey-blue + top LED wash)
  wallLeft: 0x94a3b8,
  wallLeftSeam: 0x7689a3,
  wallRight: 0xaec0d4,
  wallRightSeam: 0x8ca1b8,
  wallLedCore: 0xe0f2fe,
  wallLedGlow: 0x38bdf8,
  wallShadow: 0x64748b,

  // Illuminated raised technical floor (high-luminosity steel-blue checkerboard)
  floorAisleA: 0xdce6f2,
  floorAisleB: 0xcbd8e8,
  floorZoneA: 0xc2d1e2,
  floorZoneB: 0xb5c6da,
  floorGridLine: 0x8ea3bc,
  floorSlabLeft: 0x64748b,
  floorSlabRight: 0x475569,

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

  // Vibrant category accents
  compute: 0x38bdf8,
  computeBright: 0x7dd3fc,
  network: 0x10b981,
  networkBright: 0x22d3ee,
  cooling: 0x38bdf8,
  coolingCold: 0xe0f2fe,
  power: 0xf59e0b,
  powerBright: 0xfbbf24,
  danger: 0xef4444,
  dangerSoft: 0xfecaca,
  gold: 0xfbbf24,
  selected: 0x38bdf8,
  selectedGlow: 0xe0f2fe,

  // Pill badge styling for crisp mobile readability
  pillBg: 0x0f172a,
  pillBorder: 0x475569,
  pillText: 0xf8fafc,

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
  readonly baseboardColor: number;
  readonly accentColor: number;
  readonly hasWallMoldings: boolean;
  readonly hasFloorChannels: boolean;
  readonly hasHolographicSloBar: boolean;
}

export const ERA_THEMES: Readonly<Record<EraId, EraVisualTheme>> = {
  1: {
    era: 1,
    signPrefix: 'CPD ERA 1 · BARE METAL',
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
    wallLedCore: PALETTE.wallLedCore,
    wallLedGlow: PALETTE.wallLedGlow,
    baseboardColor: PALETTE.hazardYellow,
    accentColor: PALETTE.compute,
    hasWallMoldings: false,
    hasFloorChannels: false,
    hasHolographicSloBar: false,
  },
  2: {
    era: 2,
    signPrefix: 'CPD ERA 2 · VIRTUALIZACIÓN',
    floorAisleA: 0xc8dcf0,
    floorAisleB: 0xbfd3e8,
    floorZoneA: 0xb0c7e0,
    floorZoneB: 0xa2bcd8,
    floorGridLine: 0x7b98b8,
    floorSlabLeft: 0x526a87,
    floorSlabRight: 0x3b506b,
    wallLeft: 0x7f97b5,
    wallLeftSeam: 0x627c9c,
    wallRight: 0x99b1ce,
    wallRightSeam: 0x7a93b3,
    wallLedCore: 0xe0f2fe,
    wallLedGlow: 0x22d3ee,
    baseboardColor: 0x38bdf8,
    accentColor: 0x22d3ee,
    hasWallMoldings: true,
    hasFloorChannels: false,
    hasHolographicSloBar: false,
  },
  3: {
    era: 3,
    signPrefix: 'CPD ERA 3 · KUBERNETES',
    floorAisleA: 0xafc3d9,
    floorAisleB: 0x9fb4cc,
    floorZoneA: 0x90a7c2,
    floorZoneB: 0x8299b5,
    floorGridLine: 0x627d9e,
    floorSlabLeft: 0x3f5570,
    floorSlabRight: 0x2c3f57,
    wallLeft: 0x647d99,
    wallLeftSeam: 0x4b637d,
    wallRight: 0x7d97b5,
    wallRightSeam: 0x617a96,
    wallLedCore: 0xd1fae5,
    wallLedGlow: 0x10b981,
    baseboardColor: 0x10b981,
    accentColor: 0x10b981,
    hasWallMoldings: true,
    hasFloorChannels: true,
    hasHolographicSloBar: false,
  },
  4: {
    era: 4,
    signPrefix: 'CPD ERA 4 · IAC & GITOPS',
    floorAisleA: 0x3b4d66,
    floorAisleB: 0x314259,
    floorZoneA: 0x27364a,
    floorZoneB: 0x1f2d3f,
    floorGridLine: 0x475569,
    floorSlabLeft: 0x1e293b,
    floorSlabRight: 0x0f172a,
    wallLeft: 0x243449,
    wallLeftSeam: 0x334155,
    wallRight: 0x2f4159,
    wallRightSeam: 0x475569,
    wallLedCore: 0xfef3c7,
    wallLedGlow: 0xfbbf24,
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
