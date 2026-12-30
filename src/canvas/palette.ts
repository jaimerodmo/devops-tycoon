import type { EraId } from '../data/index.ts';
import type { HardwareInstance } from '../engine/index.ts';

/**
 * Luminous High-Contrast Diorama Palette (Jetpack Joyride chunky style).
 * Dark exterior canvas frames a brightly lit steel-blue isometric CPD island so
 * #0f172a-outlined machines with top-face lighting and soft ground shadows pop on mobile.
 */
export const PALETTE = {
  // Crisp pixel-art ink & studio slate exterior canvas (never pure #000000)
  outline: 0x18222d,
  pixelInk: 0x18222d,
  bgDeep: 0x1e3145,
  bgMid: 0x263b52,

  // Illuminated architectural CPD walls (Era 2 reference baseline)
  wallCapTop: 0xdce4ec,
  wallLeft: 0xc2cedb,
  wallLeftSeam: 0x9eb0c2,
  wallRight: 0xadbaca,
  wallRightSeam: 0x899cb0,
  wallBaseboard: 0x7e8e9e,
  wallLedCore: 0xf4f8fc,
  wallLedGlow: 0x38bdf8,
  wallShadow: 0x4b5b6c,

  // Raised technical floor & perforated cold-aisle grates
  floorAisleA: 0xdde4eb,
  floorAisleB: 0xcfd8e2,
  floorZoneA: 0xd5dde6,
  floorZoneB: 0xc6d0dc,
  floorSeam: 0xaebac7,
  floorGridLine: 0xaebac7,
  floorSlabLeft: 0x5b6b7c,
  floorSlabRight: 0x415060,
  grateBase: 0x7a8896,
  grateHole: 0x4b5764,

  // Warm DevOps Office / Breakroom palette
  officeTileA: 0xddd0ba,
  officeTileB: 0xcfc0a6,
  woodLight: 0xb88655,
  woodDark: 0x8a5e36,

  // Overhead ladder cable trays & crisp multicolor bundles
  trayMetalLight: 0x95a3b0,
  trayMetalDark: 0x5f6e7d,
  cableCyan: 0x38bdf8,
  cableOrange: 0xf97316,
  cableYellow: 0xfacc15,
  cableGreen: 0x22c55e,
  cableRed: 0xef4444,

  // Hazard safety trim
  hazardYellow: 0xf6c33d,
  hazardDark: 0x18222d,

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
  readonly grateBase: number;
  readonly grateHole: number;
  readonly wallCapTop: number;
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
  readonly hasColdAisleGrates: boolean;
  readonly overheadCableCount: number;
}

export const ERA_THEMES: Readonly<Record<EraId, EraVisualTheme>> = {
  1: {
    era: 1,
    signPrefix: 'CPD ERA 1 · GARAJE BARE METAL',
    scenarioName: 'Garaje Bare Metal',
    floorAisleA: 0xd2d7dc,
    floorAisleB: 0xc6ccd2,
    floorZoneA: 0xc7cdd4,
    floorZoneB: 0xbbc2ca,
    floorGridLine: 0x9ea7b2,
    floorSlabLeft: 0x5c6878,
    floorSlabRight: 0x414d5c,
    grateBase: 0x76828e,
    grateHole: 0x495460,
    wallCapTop: 0xd5dce3,
    wallLeft: 0xb7c0c9,
    wallLeftSeam: 0x95a0ac,
    wallRight: 0xa2acb7,
    wallRightSeam: 0x828e9b,
    wallLedCore: 0xfef3c7,
    wallLedGlow: 0x38bdf8,
    trimColor: 0xb88655, // Warm timber shelf accent
    windowLightColor: 0xfde68a, // Daylight garage window beam
    baseboardColor: 0x7e8e9e,
    accentColor: 0x38bdf8,
    hasWallMoldings: false,
    hasFloorChannels: false,
    hasHolographicSloBar: false,
    hasColdAisleGrates: false,
    overheadCableCount: 1,
  },
  2: {
    era: 2,
    signPrefix: 'CPD ERA 2 · CO-LOCATION NOC',
    scenarioName: 'Co-Location / NOC',
    floorAisleA: 0xdde4eb,
    floorAisleB: 0xcfd8e2,
    floorZoneA: 0xd5dde6,
    floorZoneB: 0xc6d0dc,
    floorGridLine: 0xaebac7,
    floorSlabLeft: 0x5b6b7c,
    floorSlabRight: 0x415060,
    grateBase: 0x7a8896,
    grateHole: 0x4b5764,
    wallCapTop: 0xdce4ec,
    wallLeft: 0xc2cedb,
    wallLeftSeam: 0x9eb0c2,
    wallRight: 0xadbaca,
    wallRightSeam: 0x899cb0,
    wallLedCore: 0xf4f8fc,
    wallLedGlow: 0x38bdf8,
    trimColor: 0x95a3b0, // Brushed aluminum NOC mullion
    windowLightColor: 0xbae6fd, // Glass NOC partition reflection
    baseboardColor: 0x7e8e9e,
    accentColor: 0x38bdf8,
    hasWallMoldings: false,
    hasFloorChannels: false,
    hasHolographicSloBar: false,
    hasColdAisleGrates: true,
    overheadCableCount: 4,
  },
  3: {
    era: 3,
    signPrefix: 'CPD ERA 3 · K8S TIER-III',
    scenarioName: 'Datacenter K8s Tier-III',
    floorAisleA: 0xc8d2dc,
    floorAisleB: 0xb9c5d2,
    floorZoneA: 0xbec9d4,
    floorZoneB: 0xb0bcc8,
    floorGridLine: 0x8e9dad,
    floorSlabLeft: 0x4b5c6e,
    floorSlabRight: 0x354454,
    grateBase: 0x6b7b8c,
    grateHole: 0x384654,
    wallCapTop: 0xcad4df,
    wallLeft: 0xaab7c4,
    wallLeftSeam: 0x8897a7,
    wallRight: 0x95a4b3,
    wallRightSeam: 0x748596,
    wallLedCore: 0xf4f8fc,
    wallLedGlow: 0x60a5fa,
    trimColor: 0x7e8e9e,
    windowLightColor: 0xbae6fd,
    baseboardColor: 0x526478,
    accentColor: 0x38bdf8,
    hasWallMoldings: false,
    hasFloorChannels: false,
    hasHolographicSloBar: false,
    hasColdAisleGrates: true,
    overheadCableCount: 4,
  },
  4: {
    era: 4,
    signPrefix: 'CPD ERA 4 · HYPERSCALER AI',
    scenarioName: 'Campus Hyperscaler AI',
    floorAisleA: 0xdce4ec,
    floorAisleB: 0xced8e2,
    floorZoneA: 0xd2dce6,
    floorZoneB: 0xc2cdd9,
    floorGridLine: 0x98a8b8,
    floorSlabLeft: 0x384658,
    floorSlabRight: 0x24303e,
    grateBase: 0x627282,
    grateHole: 0x2d3a48,
    wallCapTop: 0xe0b44c,
    wallLeft: 0x8e9eae,
    wallLeftSeam: 0x6f8092,
    wallRight: 0x7a8b9c,
    wallRightSeam: 0x5e6f81,
    wallLedCore: 0xfef3c7,
    wallLedGlow: 0xe0b44c,
    trimColor: 0xe0b44c, // Brushed brass architectural accent
    windowLightColor: 0xe0f2fe, // Skylight beam
    baseboardColor: 0x6c7a89,
    accentColor: 0xe0b44c,
    hasWallMoldings: false,
    hasFloorChannels: false,
    hasHolographicSloBar: true,
    hasColdAisleGrates: true,
    overheadCableCount: 4,
  },
} as const;

export function getEraVisualTheme(era: EraId): EraVisualTheme {
  return ERA_THEMES[era] ?? ERA_THEMES[1];
}
