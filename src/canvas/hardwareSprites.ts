import { Container, Graphics, Sprite, Text } from 'pixi.js';
import type { TextStyle, Texture } from 'pixi.js';
import { HARDWARE_BY_ID } from '../data/index.ts';
import type { OverclockTier } from '../data/index.ts';
import { getEffectiveOverclockTier } from '../engine/index.ts';
import type {
  HardwareInstance,
  PendingDelivery,
  RackCabinetInstance,
} from '../engine/index.ts';
import {
  drawIsoDiamond,
  HALF_TILE_W,
  isoToScreen,
  RACK_CABINET_HEIGHT,
} from './isoMath.ts';
import type { Point2D } from './isoMath.ts';
import {
  DESK_BASE_CX,
  DESK_BASE_CY,
  DESK_SPRITE_H,
  DESK_SPRITE_W,
  RACK_BAY_LOCAL_X,
  RACK_BAY_TOP_LOCAL_Y,
  RACK_BAY_WIDTH,
  RACK_MODULE_ISO_RISE,
  RACK_SHELL_BASE_CX,
  RACK_SHELL_BASE_CY,
  RACK_SHELL_HALF_H,
  RACK_SHELL_HALF_W,
  RACK_SHELL_SPRITE_H,
  RACK_SHELL_SPRITE_W,
  RACK_SLOT_PITCH_PX,
  resolveCoolingVisualKind,
  resolveCoolingVisualState,
  resolveHardwareVisualState,
  resolveRackModuleKind,
  resolveUpsVisualState,
  type HardwareVisualState,
  type PixelAtlas,
  type RackModuleVisualKind,
  type RackShellVariant,
} from './pixelArt/index.ts';
import {
  getLedColors,
  PALETTE,
} from './palette.ts';

export type IncidentVisualKind =
  | 'disk_full'
  | 'overheat'
  | 'psu_burnout'
  | 'cable_unplugged'
  | 'hung'
  | 'awaiting_install';

export interface IsoHitBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface OcPulseLed {
  readonly graphic: Graphics;
  readonly tier: 1 | 2;
  readonly phaseOffset: number;
}

export interface OcHeatOrigin {
  readonly x: number;
  readonly y: number;
}

/**
 * Zero-allocation sprite-frame animation handle driven by ServerRoomScene ticker.
 */
export interface PixelAnimatedSprite {
  readonly sprite: Sprite;
  readonly frames: readonly Texture[];
  readonly fps: number;
  readonly phaseOffset: number;
  readonly activeOnly?: boolean;
}

export interface IsoMachineHandle {
  readonly kind:
    | 'desk'
    | 'tower'
    | 'rackCabinet5u'
    | 'rack1u'
    | 'rack2u'
    | 'switch'
    | 'ac'
    | 'ups'
    | 'crate'
    | 'doorCrate'
    | 'reservedSlot';
  readonly entityKey: string;
  readonly hardwareInstanceId: string | null;
  readonly rackCabinetId?: string | null;
  readonly deliveryId?: string | null;
  readonly deliveryStatus?: PendingDelivery['status'] | null;
  readonly gx: number;
  readonly gy: number;
  readonly zIndex: number;
  readonly container: Container;
  readonly visualRoot: Container;
  readonly hitBox: IsoHitBox;
  readonly packetAnchor: Point2D;
  readonly fxOrigin: Point2D;
  readonly isOperational: boolean;
  readonly loadRatio: number;
  readonly hasIncident: boolean;
  readonly incidentKind: IncidentVisualKind | null;
  readonly overclockTier?: OverclockTier;
  readonly ocPulseLeds?: readonly OcPulseLed[];
  readonly ocHeatOrigins?: readonly OcHeatOrigin[];
  readonly selectionHalo?: Graphics;
  readonly fanRotor?: Container;
  readonly fanRotors?: readonly Container[];
  readonly animatedSprites?: readonly PixelAnimatedSprite[];
  readonly turboMode?: boolean;
  readonly louver?: Graphics;
  readonly scanBar?: Graphics;
  readonly scanBaseX?: number;
  readonly shieldArc?: Graphics;
  readonly pulseBar?: Graphics;
  readonly blinkLeds?: readonly Graphics[];
  readonly alertBadge?: Container;
  readonly danglingCable?: Container;
  readonly monitorGlow?: Sprite | Graphics;
  readonly coffeeSteam?: Graphics;
  readonly extraContainers?: readonly Container[];
  readonly labelBadge?: Container;
  readonly secondaryBadge?: Container;
}

export interface SpriteTextStyles {
  readonly label: TextStyle;
  readonly mono: TextStyle;
  readonly smallMono: TextStyle;
  readonly dangerMono: TextStyle;
  readonly pillMono: TextStyle;
  readonly pillDangerMono: TextStyle;
  readonly acDigitalTemp: TextStyle;
  readonly acDigitalTurbo: TextStyle;
  readonly acDigitalOff: TextStyle;
}

export function resolveIncidentVisualKind(
  unit: HardwareInstance,
): IncidentVisualKind | null {
  switch (unit.status) {
    case 'DISK_FULL':
      return 'disk_full';
    case 'OFFLINE_BROKEN':
    case 'OFFLINE_FAULT':
      return 'psu_burnout';
    case 'NETWORK_ISOLATED':
      return 'cable_unplugged';
    case 'HUNG':
      return 'hung';
    case 'THERMAL_THROTTLED':
    case 'THERMAL_SHUTDOWN':
      return 'overheat';
    case 'AWAITING_INSTALL':
      return 'awaiting_install';
    default:
      return null;
  }
}

function isUnitRunning(unit: HardwareInstance): boolean {
  return (
    unit.isPoweredOn &&
    (unit.status === 'ONLINE' ||
      unit.status === 'DEGRADED' ||
      unit.status === 'THERMAL_THROTTLED')
  );
}

function collectFrames(atlas: PixelAtlas, ids: readonly string[]): Texture[] {
  const frames: Texture[] = [];
  for (const id of ids) {
    const tex = atlas.getTexture(id);
    if (tex) frames.push(tex);
  }
  return frames;
}

function createPixelLedDot(x: number, y: number, color: number, size = 2): Graphics {
  const g = new Graphics();
  g.rect(Math.round(x), Math.round(y), size, size).fill({ color });
  return g;
}

/**
 * High-contrast dark semitransparent pill badge with crisp white text for instant
 * mobile legibility over illuminated steel-blue technical floor tiles.
 */
export function createPillBadge(params: {
  readonly text: string;
  readonly style: TextStyle;
  readonly borderColor?: number;
  readonly padX?: number;
  readonly padY?: number;
}): Container {
  const {
    text,
    style,
    borderColor = PALETTE.pillBorder,
    padX = 6,
    padY = 2.5,
  } = params;

  const pill = new Container();
  const label = new Text({ text, style });
  label.anchor.set(0.5, 0.5);

  const w = Math.ceil(label.width) + padX * 2;
  const h = Math.ceil(label.height) + padY * 2;

  const bg = new Graphics();
  bg.roundRect(-w / 2, -h / 2, w, h, h / 2)
    .fill({ color: PALETTE.pillBg, alpha: 0.88 })
    .stroke({ color: borderColor, width: 1.5 });

  pill.addChild(bg, label);
  return pill;
}

function createIncidentBadge(kind: IncidentVisualKind, atlas?: PixelAtlas): Container {
  const badge = new Container();
  const spriteId =
    kind === 'disk_full'
      ? 'bubble:disk'
      : kind === 'cable_unplugged'
        ? 'bubble:cable'
        : kind === 'awaiting_install'
          ? 'bubble:wrench'
          : kind === 'hung'
            ? 'bubble:alert_warn'
            : 'bubble:alert_danger';

  const tex = atlas?.getTexture(spriteId);
  if (tex) {
    const sp = new Sprite(tex);
    sp.anchor.set(0.5, 0.9);
    badge.addChild(sp);
    return badge;
  }

  // Headless / no-atlas fallback
  const g = new Graphics();
  const bgColor =
    kind === 'awaiting_install' || kind === 'hung'
      ? PALETTE.power
      : PALETTE.danger;
  g.rect(-10, -18, 20, 16)
    .fill({ color: 0xf8fafc })
    .stroke({ color: PALETTE.outline, width: 1.5 });
  g.poly([-5, -13, 5, -13, 0, -5]).fill({ color: bgColor });
  badge.addChild(g);
  return badge;
}

export function createGreenCheckmarkBadge(atlas?: PixelAtlas): Container {
  const badge = new Container();
  const tex = atlas?.getTexture('bubble:check');
  if (tex) {
    const sp = new Sprite(tex);
    sp.anchor.set(0.5, 0.9);
    badge.addChild(sp);
    badge.visible = false;
    return badge;
  }
  const g = new Graphics();
  g.rect(-10, -18, 20, 16)
    .fill({ color: 0xf8fafc })
    .stroke({ color: PALETTE.outline, width: 1.5 });
  g.moveTo(-4, -10)
    .lineTo(-1, -6)
    .lineTo(5, -14)
    .stroke({ color: PALETTE.ledGreen, width: 2.4 });
  badge.addChild(g);
  badge.visible = false;
  return badge;
}

function createDanglingCable(): Container {
  const cable = new Container();
  const g = new Graphics();
  g.moveTo(0, 0)
    .bezierCurveTo(6, 8, -4, 16, 2, 24)
    .stroke({ color: PALETTE.outline, width: 5 });
  g.moveTo(0, 0)
    .bezierCurveTo(6, 8, -4, 16, 2, 24)
    .stroke({ color: PALETTE.danger, width: 2.2 });
  g.roundRect(-2.5, 22, 8, 7, 2)
    .fill({ color: 0xf8fafc })
    .stroke({ color: PALETTE.outline, width: 1.6 });
  cable.addChild(g);
  return cable;
}

function drawProjectedIsoShadow(
  g: Graphics,
  halfW: number,
  halfH: number,
  castReach = 8,
): void {
  drawIsoDiamond(g, castReach, castReach * 0.5, halfW + 4, halfH + 2).fill({
    color: PALETTE.outline,
    alpha: 0.14,
  });
  drawIsoDiamond(g, 1, 2, halfW + 2, halfH + 1.5).fill({
    color: PALETTE.outline,
    alpha: 0.26,
  });
}

function createIsoSelectionHalo(halfW: number, halfH: number): Graphics {
  const halo = new Graphics();
  drawIsoDiamond(halo, 0, 0, halfW + 8, halfH + 4).fill({
    color: PALETTE.selected,
    alpha: 0.24,
  });
  drawIsoDiamond(halo, 0, 0, halfW + 8, halfH + 4).stroke({
    color: PALETTE.selectedGlow,
    width: 2.5,
    alpha: 0.94,
  });
  drawIsoDiamond(halo, 0, 0, halfW + 4, halfH + 2).stroke({
    color: PALETTE.selected,
    width: 1.8,
    alpha: 0.95,
  });
  return halo;
}

/**
 * 1. Pixel-Art HD DevOps Workstation (`office:desk` + forward-facing dual monitors +
 *    ergonomic swivel chair properly oriented in front of the desk).
 */
export function buildDevOpsDeskSprite(params: {
  readonly gx: number;
  readonly gy: number;
  readonly installedCount: number;
  readonly atlas: PixelAtlas;
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  const { gx, gy, atlas, styles } = params;
  const pos = isoToScreen(gx, gy);
  const container = new Container();
  container.position.set(Math.round(pos.x), Math.round(pos.y));
  container.zIndex = gx + gy;

  const visualRoot = new Container();
  container.addChild(visualRoot);

  const shadow = new Graphics();
  drawProjectedIsoShadow(shadow, 26, 13, 8);
  visualRoot.addChild(shadow);

  const deskTex = atlas.getTexture('office:desk');
  if (deskTex) {
    const deskSp = new Sprite(deskTex);
    if (atlas.isExternal('office:desk')) {
      deskSp.anchor.set(0.5, 56 / 64);
    } else {
      deskSp.anchor.set(DESK_BASE_CX / DESK_SPRITE_W, DESK_BASE_CY / DESK_SPRITE_H);
    }
    deskSp.position.set(0, 0);
    visualRoot.addChild(deskSp);
  }

  // Debug mode monitor glow overlay (aligned flush onto the dual monitors)
  let monitorGlow: Sprite | Graphics | undefined;
  const glowTex = atlas.getTexture('office:desk_debug_glow');
  if (glowTex) {
    const glowSp = new Sprite(glowTex);
    glowSp.anchor.set(0.5, 0.5);
    glowSp.position.set(0, -31);
    glowSp.visible = false;
    visualRoot.addChild(glowSp);
    monitorGlow = glowSp;
  }

  // Animated pixel coffee steam is emitted by ServerRoomScene's pooled FX system
  const coffeeSteam = new Graphics();
  coffeeSteam.visible = false;
  visualRoot.addChild(coffeeSteam);

  // Depth-split ergonomic chair positioned in front of the desk (+gy side facing the monitors)
  const chairPos = isoToScreen(gx + 0.18, gy + 0.65);
  const chairBaseContainer = new Container();
  chairBaseContainer.position.set(Math.round(chairPos.x), Math.round(chairPos.y));
  chairBaseContainer.zIndex = gx + gy + 0.12;
  const chairBaseTex = atlas.getTexture('office:chair_base');
  if (chairBaseTex) {
    const cb = new Sprite(chairBaseTex);
    cb.anchor.set(0.5, 18 / 24);
    chairBaseContainer.addChild(cb);
  }

  const chairBackContainer = new Container();
  chairBackContainer.position.set(Math.round(chairPos.x - 1), Math.round(chairPos.y + 1));
  chairBackContainer.zIndex = gx + gy + 0.62;
  const chairBackTex = atlas.getTexture('office:chair_back');
  if (chairBackTex) {
    const bk = new Sprite(chairBackTex);
    bk.anchor.set(0.5, 22 / 28);
    chairBackContainer.addChild(bk);
  }

  const pill = createPillBadge({
    text: 'DEVOPS DESK',
    style: styles.pillMono,
    borderColor: PALETTE.compute,
  });
  pill.position.set(0, 28);
  visualRoot.addChild(pill);

  return {
    kind: 'desk',
    entityKey: 'devops_desk',
    hardwareInstanceId: null,
    gx,
    gy,
    zIndex: gx + gy,
    container,
    visualRoot,
    hitBox: {
      x: pos.x - 44,
      y: pos.y - 54,
      w: 88,
      h: 94,
    },
    packetAnchor: { x: pos.x, y: pos.y - 26 },
    fxOrigin: { x: pos.x, y: pos.y - 50 },
    isOperational: true,
    loadRatio: 0,
    hasIncident: false,
    incidentKind: null,
    monitorGlow,
    coffeeSteam,
    extraContainers: [chairBaseContainer, chairBackContainer],
    labelBadge: pill,
  };
}

/**
 * 2. Pixel-Art HD Floor Tower Server (`hw_tower_recycled`).
 */
export function buildIsoTowerSprite(params: {
  readonly unit: HardwareInstance;
  readonly gx: number;
  readonly gy: number;
  readonly isSelected: boolean;
  readonly hasIncident: boolean;
  readonly ecoModeActive?: boolean;
  readonly atlas: PixelAtlas;
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  const {
    unit,
    gx,
    gy,
    isSelected,
    hasIncident,
    ecoModeActive = false,
    atlas,
    styles,
  } = params;
  const pos = isoToScreen(gx, gy);
  const running = isUnitRunning(unit);
  const effectiveOcTier: OverclockTier = running
    ? getEffectiveOverclockTier(unit, ecoModeActive)
    : 0;
  const incidentKind = resolveIncidentVisualKind(unit);
  const state = resolveHardwareVisualState(unit, hasIncident, ecoModeActive);
  const height = 42;

  const container = new Container();
  container.position.set(Math.round(pos.x), Math.round(pos.y));
  container.zIndex = gx + gy;

  const visualRoot = new Container();
  container.addChild(visualRoot);

  const shadow = new Graphics();
  drawProjectedIsoShadow(shadow, 16, 8, 6);
  visualRoot.addChild(shadow);

  let selectionHalo: Graphics | undefined;
  if (isSelected) {
    selectionHalo = createIsoSelectionHalo(18, 9);
    visualRoot.addChild(selectionHalo);
  }

  const towerTexId = `hw:tower:${state}`;
  const isTowerExternal = atlas.isExternal(towerTexId);
  const tex = atlas.getTexture(towerTexId);
  if (tex) {
    const sp = new Sprite(tex);
    sp.anchor.set(0.5, isTowerExternal ? 46 / 52 : 57 / 70);
    visualRoot.addChild(sp);
  }

  const animatedSprites: PixelAnimatedSprite[] = [];
  if (!isTowerExternal) {
    const fanFrames = collectFrames(atlas, [
      'hw:tower_fan:0',
      'hw:tower_fan:1',
      'hw:tower_fan:2',
    ]);
    if (fanFrames.length > 0) {
      const fanSp = new Sprite(fanFrames[0]);
      fanSp.anchor.set(0.5, 0.5);
      fanSp.position.set(-7, -15);
      visualRoot.addChild(fanSp);
      animatedSprites.push({
        sprite: fanSp,
        frames: fanFrames,
        fps: 8 + unit.cpuLoadRatio * 10,
        phaseOffset: gx * 0.4,
        activeOnly: true,
      });
    }
  }

  const blinkLeds: Graphics[] = [];
  const ocPulseLeds: OcPulseLed[] = [];
  const ocHeatOrigins: OcHeatOrigin[] = [];
  const leds = getLedColors(unit, hasIncident, effectiveOcTier);
  const ledDot = createPixelLedDot(-12, -31, leds[0], 2);
  visualRoot.addChild(ledDot);
  blinkLeds.push(ledDot);
  if (effectiveOcTier === 1 || effectiveOcTier === 2) {
    ocPulseLeds.push({ graphic: ledDot, tier: effectiveOcTier, phaseOffset: gx * 0.7 });
    if (effectiveOcTier === 2) {
      ocHeatOrigins.push({ x: pos.x - 7, y: pos.y - 36 });
    }
  }

  const labelBadge = createPillBadge({
    text: state === 'off' ? 'TORRE · OFF' : 'TORRE',
    style: state === 'fault' ? styles.pillDangerMono : styles.pillMono,
    borderColor:
      state === 'fault'
        ? PALETTE.danger
        : effectiveOcTier === 2
          ? PALETTE.ocTier2
          : effectiveOcTier === 1
            ? PALETTE.ocTier1
            : PALETTE.compute,
    padX: 5,
    padY: 1.5,
  });
  labelBadge.position.set(0, 16);
  visualRoot.addChild(labelBadge);

  let alertBadge: Container | undefined;
  let danglingCable: Container | undefined;
  if (incidentKind !== null) {
    alertBadge = createIncidentBadge(incidentKind, atlas);
    alertBadge.position.set(14, -height - 14);
    visualRoot.addChild(alertBadge);
    if (incidentKind === 'cable_unplugged') {
      danglingCable = createDanglingCable();
      danglingCable.position.set(-14, -14);
      visualRoot.addChild(danglingCable);
    }
  }

  return {
    kind: 'tower',
    entityKey: `hw_${unit.id}`,
    hardwareInstanceId: unit.id,
    gx,
    gy,
    zIndex: gx + gy,
    container,
    visualRoot,
    hitBox: {
      x: pos.x - 26,
      y: pos.y - height - 20,
      w: 52,
      h: height + 36,
    },
    packetAnchor: { x: pos.x, y: pos.y - height * 0.55 },
    fxOrigin: { x: pos.x, y: pos.y - height - 4 },
    isOperational: running,
    loadRatio: unit.cpuLoadRatio,
    hasIncident,
    incidentKind,
    overclockTier: effectiveOcTier,
    ocPulseLeds: ocPulseLeds.length > 0 ? ocPulseLeds : undefined,
    ocHeatOrigins: ocHeatOrigins.length > 0 ? ocHeatOrigins : undefined,
    selectionHalo,
    animatedSprites: animatedSprites.length > 0 ? animatedSprites : undefined,
    blinkLeds,
    alertBadge,
    danglingCable,
    labelBadge,
  };
}

/**
 * 3. Pixel-Art HD Standalone Floor 1U/2U Server (`hw_rack_1u` / `hw_rack_2u_ent` fallback).
 */
export function buildIsoRackServerSprite(params: {
  readonly unit: HardwareInstance;
  readonly gx: number;
  readonly gy: number;
  readonly isSelected: boolean;
  readonly hasIncident: boolean;
  readonly ecoModeActive?: boolean;
  readonly atlas: PixelAtlas;
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  const {
    unit,
    gx,
    gy,
    isSelected,
    hasIncident,
    ecoModeActive = false,
    atlas,
    styles,
  } = params;
  const isEnterprise = unit.hardwareId === 'hw_rack_2u_ent';
  const pos = isoToScreen(gx, gy);
  const running = isUnitRunning(unit);
  const effectiveOcTier: OverclockTier = running
    ? getEffectiveOverclockTier(unit, ecoModeActive)
    : 0;
  const incidentKind = resolveIncidentVisualKind(unit);
  const state = resolveHardwareVisualState(unit, hasIncident, ecoModeActive);
  const height = isEnterprise ? 26 : 18;

  const container = new Container();
  container.position.set(Math.round(pos.x), Math.round(pos.y));
  container.zIndex = gx + gy;

  const visualRoot = new Container();
  container.addChild(visualRoot);

  const shadow = new Graphics();
  drawProjectedIsoShadow(shadow, 20, 10, 6);
  visualRoot.addChild(shadow);

  let selectionHalo: Graphics | undefined;
  if (isSelected) {
    selectionHalo = createIsoSelectionHalo(22, 11);
    visualRoot.addChild(selectionHalo);
  }

  const form = isEnterprise ? '2u' : '1u';
  const tex = atlas.getTexture(`hw:standalone:${form}:${state}`);
  if (tex) {
    const sp = new Sprite(tex);
    sp.anchor.set(0.5, 50 / 64);
    visualRoot.addChild(sp);
  }

  const blinkLeds: Graphics[] = [];
  const ocPulseLeds: OcPulseLed[] = [];
  const leds = getLedColors(unit, hasIncident, effectiveOcTier);
  const dot = createPixelLedDot(-12, -height + 8, leds[0], 2);
  visualRoot.addChild(dot);
  blinkLeds.push(dot);
  if (effectiveOcTier === 1 || effectiveOcTier === 2) {
    ocPulseLeds.push({ graphic: dot, tier: effectiveOcTier, phaseOffset: gx * 0.5 });
  }

  const labelBadge = createPillBadge({
    text: isEnterprise ? 'SRV 2U' : 'SRV 1U',
    style: state === 'fault' ? styles.pillDangerMono : styles.pillMono,
    borderColor: state === 'fault' ? PALETTE.danger : PALETTE.compute,
    padX: 5,
    padY: 1.5,
  });
  labelBadge.position.set(0, 18);
  visualRoot.addChild(labelBadge);

  let alertBadge: Container | undefined;
  if (incidentKind !== null) {
    alertBadge = createIncidentBadge(incidentKind, atlas);
    alertBadge.position.set(14, -height - 16);
    visualRoot.addChild(alertBadge);
  }

  return {
    kind: isEnterprise ? 'rack2u' : 'rack1u',
    entityKey: `hw_${unit.id}`,
    hardwareInstanceId: unit.id,
    gx,
    gy,
    zIndex: gx + gy,
    container,
    visualRoot,
    hitBox: {
      x: pos.x - 28,
      y: pos.y - height - 20,
      w: 56,
      h: height + 38,
    },
    packetAnchor: { x: pos.x, y: pos.y - height * 0.58 },
    fxOrigin: { x: pos.x, y: pos.y - height - 4 },
    isOperational: running,
    loadRatio: unit.cpuLoadRatio,
    hasIncident,
    incidentKind,
    overclockTier: effectiveOcTier,
    ocPulseLeds: ocPulseLeds.length > 0 ? ocPulseLeds : undefined,
    selectionHalo,
    blinkLeds,
    alertBadge,
    labelBadge,
  };
}

/**
 * 4. Pixel-Art HD Perimeter Firewall / Edge Router (`hw_firewall_edge`).
 */
export function buildIsoNetworkFirewallSprite(params: {
  readonly unit: HardwareInstance;
  readonly gx: number;
  readonly gy: number;
  readonly routedRps: number;
  readonly maxRps: number;
  readonly badgePlacement?: 'top' | 'bottom';
  readonly rateLimitActive: boolean;
  readonly hasTrafficSpike: boolean;
  readonly isSelected: boolean;
  readonly hasIncident: boolean;
  readonly atlas: PixelAtlas;
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  const {
    unit,
    gx,
    gy,
    routedRps,
    badgePlacement = 'bottom',
    rateLimitActive,
    hasTrafficSpike,
    isSelected,
    hasIncident,
    atlas,
    styles,
  } = params;
  const pos = isoToScreen(gx, gy);
  const running = isUnitRunning(unit);
  const incidentKind = resolveIncidentVisualKind(unit);
  const state = resolveHardwareVisualState(unit, hasIncident, false);
  const height = 52;

  const container = new Container();
  container.position.set(Math.round(pos.x), Math.round(pos.y));
  container.zIndex = gx + gy;

  const visualRoot = new Container();
  container.addChild(visualRoot);

  const shadow = new Graphics();
  drawProjectedIsoShadow(shadow, 19, 9.5, 6);
  visualRoot.addChild(shadow);

  let selectionHalo: Graphics | undefined;
  if (isSelected) {
    selectionHalo = createIsoSelectionHalo(22, 11);
    visualRoot.addChild(selectionHalo);
  }

  const fwTexId = `hw:firewall:${state}`;
  const isFwExternal = atlas.isExternal(fwTexId);
  const tex = atlas.getTexture(fwTexId);
  if (tex) {
    const sp = new Sprite(tex);
    sp.anchor.set(0.5, isFwExternal ? 51 / 58 : 67 / 80);
    visualRoot.addChild(sp);
  }

  // Subtle cyan fiber activity LEDs + shield indicator when active
  const blinkLeds: Graphics[] = [];
  if (running) {
    for (let i = 0; i < 3; i++) {
      const dot = createPixelLedDot(4 + i * 4, -36 - i * 2, hasTrafficSpike ? PALETTE.ledAmber : PALETTE.cableCyan, 2);
      visualRoot.addChild(dot);
      blinkLeds.push(dot);
    }
  }

  const scanBar = new Graphics();
  if (running) {
    scanBar.rect(0, -40, 2, 14).fill({ color: rateLimitActive ? PALETTE.ledAmber : PALETTE.cableCyan, alpha: 0.78 });
    visualRoot.addChild(scanBar);
  }

  const shieldArc = new Graphics();
  if (running && (rateLimitActive || hasTrafficSpike)) {
    shieldArc
      .arc(10, -34, 16, -Math.PI * 0.4, Math.PI * 0.3)
      .stroke({ color: rateLimitActive ? PALETTE.ledAmber : PALETTE.cableCyan, width: 2, alpha: 0.65 });
    visualRoot.addChild(shieldArc);
  }

  const labelBadge = createPillBadge({
    text: running ? `FW · ${Math.round(routedRps)} RPS` : 'FW OFF',
    style: state === 'fault' ? styles.pillDangerMono : styles.pillMono,
    borderColor: state === 'fault' ? PALETTE.danger : PALETTE.network,
    padX: 5,
    padY: 1.5,
  });
  labelBadge.position.set(0, badgePlacement === 'top' ? -height - 20 : 18);
  visualRoot.addChild(labelBadge);

  let alertBadge: Container | undefined;
  if (incidentKind !== null) {
    alertBadge = createIncidentBadge(incidentKind, atlas);
    alertBadge.position.set(16, -height - 22);
    visualRoot.addChild(alertBadge);
  }

  return {
    kind: 'switch',
    entityKey: `hw_${unit.id}`,
    hardwareInstanceId: unit.id,
    gx,
    gy,
    zIndex: gx + gy,
    container,
    visualRoot,
    hitBox: {
      x: pos.x - 26,
      y: pos.y - height - 22,
      w: 52,
      h: height + 38,
    },
    packetAnchor: { x: pos.x, y: pos.y - height - 4 },
    fxOrigin: { x: pos.x + 16, y: pos.y - height * 0.6 },
    isOperational: running,
    loadRatio: unit.cpuLoadRatio,
    hasIncident,
    incidentKind,
    selectionHalo,
    scanBar: running ? scanBar : undefined,
    scanBaseX: 3,
    shieldArc: running && (rateLimitActive || hasTrafficSpike) ? shieldArc : undefined,
    blinkLeds,
    alertBadge,
    labelBadge,
  };
}

/**
 * 5. Pixel-Art HD Industrial Cooling Units (`A/C`, `CRAC`, `Chiller`, `DTC Liquid Loop`).
 */
export function buildIsoWallAcSprite(params: {
  readonly unit: HardwareInstance;
  readonly gx: number;
  readonly gy: number;
  readonly roomTempC: number;
  readonly isSelected: boolean;
  readonly hasIncident?: boolean;
  readonly atlas: PixelAtlas;
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  const { unit, gx, gy, isSelected, hasIncident = false, atlas, styles } = params;
  const kind = resolveCoolingVisualKind(unit.hardwareId);
  const state = resolveCoolingVisualState(unit, hasIncident);
  const isChiller = kind === 'chiller';
  const isCrac = kind === 'crac' || kind === 'liquid_loop';
  const isTurbo = unit.turboMode;

  const elevation = isChiller ? 4 : isCrac ? 4 : 38;
  const pos = isoToScreen(gx, gy, elevation);
  const running = isUnitRunning(unit);
  const incidentKind = resolveIncidentVisualKind(unit);

  const container = new Container();
  container.position.set(Math.round(pos.x), Math.round(pos.y));
  container.zIndex = gx + gy + 0.1;

  const visualRoot = new Container();
  container.addChild(visualRoot);

  if (isChiller || isCrac) {
    const shadow = new Graphics();
    drawProjectedIsoShadow(shadow, isChiller ? 21 : 19, isChiller ? 10 : 9, 6);
    visualRoot.addChild(shadow);
  }

  let selectionHalo: Graphics | undefined;
  if (isSelected) {
    selectionHalo = createIsoSelectionHalo(22, 11);
    selectionHalo.position.set(0, -10);
    visualRoot.addChild(selectionHalo);
  }

  const coolTexId = `hw:cooling:${kind}:${state}`;
  const isCoolExternal = atlas.isExternal(coolTexId);
  const tex = atlas.getTexture(coolTexId);
  if (tex) {
    const sp = new Sprite(tex);
    if (isCoolExternal) {
      sp.anchor.set(0.5, 50 / 62);
    } else {
      const bufH = kind === 'ac_basic' ? 46 : kind === 'chiller' ? 68 : 64;
      sp.anchor.set(0.5, (bufH - 6) / bufH);
    }
    visualRoot.addChild(sp);
  }

  const animatedSprites: PixelAnimatedSprite[] = [];
  if (kind !== 'ac_basic' && !isCoolExternal) {
    const fanFrames = collectFrames(atlas, [
      'hw:hvac_fan:0',
      'hw:hvac_fan:1',
      'hw:hvac_fan:2',
    ]);
    if (fanFrames.length > 0) {
      const boxH = kind === 'chiller' ? 38 : 34;
      const topCy = -boxH;
      const fps = isTurbo ? 14 : 7.5;
      for (const [idx, yOff] of [topCy + 11, topCy + 24].entries()) {
        const fSp = new Sprite(fanFrames[idx % fanFrames.length]);
        fSp.anchor.set(0.5, 0.5);
        fSp.position.set(-10, yOff);
        visualRoot.addChild(fSp);
        animatedSprites.push({
          sprite: fSp,
          frames: fanFrames,
          fps,
          phaseOffset: idx * 0.6 + gx * 0.25,
          activeOnly: true,
        });
      }
    }
  }

  const shortName =
    kind === 'chiller'
      ? 'CHILLER'
      : kind === 'liquid_loop'
        ? 'DTC LIQ'
        : kind === 'crac'
          ? 'CRAC'
          : 'A/C';

  const labelBadge = createPillBadge({
    text: state === 'off' ? `${shortName} OFF` : isTurbo ? `${shortName} ⚡` : shortName,
    style: state === 'fault' ? styles.pillDangerMono : styles.pillMono,
    borderColor: state === 'fault' ? PALETTE.danger : PALETTE.cooling,
    padX: 5,
    padY: 1.5,
  });
  labelBadge.position.set(0, -44);
  visualRoot.addChild(labelBadge);

  let alertBadge: Container | undefined;
  if (incidentKind !== null) {
    alertBadge = createIncidentBadge(incidentKind, atlas);
    alertBadge.position.set(18, -32);
    visualRoot.addChild(alertBadge);
  }

  return {
    kind: 'ac',
    entityKey: `hw_${unit.id}`,
    hardwareInstanceId: unit.id,
    gx,
    gy,
    zIndex: gx + gy,
    container,
    visualRoot,
    hitBox: {
      x: pos.x - 28,
      y: pos.y - 46,
      w: 56,
      h: 56,
    },
    packetAnchor: { x: pos.x, y: pos.y - 10 },
    fxOrigin: { x: pos.x - 14, y: pos.y + 4 },
    isOperational: running,
    loadRatio: isTurbo ? 1 : 0.6,
    hasIncident: hasIncident || incidentKind !== null,
    incidentKind,
    turboMode: isTurbo,
    selectionHalo,
    animatedSprites: animatedSprites.length > 0 ? animatedSprites : undefined,
    alertBadge,
    labelBadge,
  };
}

/**
 * 6. Pixel-Art HD Industrial Yellow Generator / Floor UPS (`hw_ups_floor`).
 */
export function buildIsoUpsSprite(params: {
  readonly unit: HardwareInstance;
  readonly gx: number;
  readonly gy: number;
  readonly isSelected: boolean;
  readonly hasIncident?: boolean;
  readonly isBreakerTripped?: boolean;
  readonly atlas: PixelAtlas;
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  const {
    unit,
    gx,
    gy,
    isSelected,
    hasIncident = false,
    isBreakerTripped = false,
    atlas,
    styles,
  } = params;
  const pos = isoToScreen(gx, gy);
  const running = isUnitRunning(unit);
  const incidentKind = resolveIncidentVisualKind(unit);
  const state = resolveUpsVisualState(unit, hasIncident, isBreakerTripped);
  const height = 30;

  const container = new Container();
  container.position.set(Math.round(pos.x), Math.round(pos.y));
  container.zIndex = gx + gy;

  const visualRoot = new Container();
  container.addChild(visualRoot);

  const shadow = new Graphics();
  drawProjectedIsoShadow(shadow, 30, 14, 10);
  visualRoot.addChild(shadow);

  let selectionHalo: Graphics | undefined;
  if (isSelected) {
    selectionHalo = createIsoSelectionHalo(32, 15);
    visualRoot.addChild(selectionHalo);
  }

  const upsTexId = `hw:ups_floor:${state}`;
  const isUpsExternal = atlas.isExternal(upsTexId);
  const tex = atlas.getTexture(upsTexId);
  if (tex) {
    const sp = new Sprite(tex);
    sp.anchor.set(0.5, isUpsExternal ? 50 / 58 : 48 / 68);
    visualRoot.addChild(sp);
  }

  const blinkLeds: Graphics[] = [];
  const ledColor =
    state === 'off'
      ? PALETTE.ledOff
      : state === 'fault'
        ? PALETTE.ledRed
        : state === 'battery'
          ? PALETTE.cableCyan
          : PALETTE.ledGreen;
  const dot = createPixelLedDot(-20, -24, ledColor, 2);
  visualRoot.addChild(dot);
  blinkLeds.push(dot);

  const labelBadge = createPillBadge({
    text:
      state === 'battery'
        ? 'SAI · BAT'
        : state === 'off'
          ? 'SAI · OFF'
          : state === 'fault'
            ? 'SAI · ERR'
            : 'SAI 4kVA',
    style: state === 'fault' ? styles.pillDangerMono : styles.pillMono,
    borderColor:
      state === 'fault'
        ? PALETTE.danger
        : state === 'battery'
          ? PALETTE.cableCyan
          : PALETTE.power,
    padX: 5,
    padY: 1.5,
  });
  labelBadge.position.set(0, 22);
  visualRoot.addChild(labelBadge);

  let alertBadge: Container | undefined;
  if (incidentKind !== null) {
    alertBadge = createIncidentBadge(incidentKind, atlas);
    alertBadge.position.set(18, -height - 18);
    visualRoot.addChild(alertBadge);
  }

  return {
    kind: 'ups',
    entityKey: `hw_${unit.id}`,
    hardwareInstanceId: unit.id,
    gx,
    gy,
    zIndex: gx + gy,
    container,
    visualRoot,
    hitBox: {
      x: pos.x - 40,
      y: pos.y - height - 18,
      w: 80,
      h: height + 42,
    },
    packetAnchor: { x: pos.x, y: pos.y - 24 },
    fxOrigin: { x: pos.x, y: pos.y - height },
    isOperational: running,
    loadRatio: unit.cpuLoadRatio,
    hasIncident: hasIncident || incidentKind !== null,
    incidentKind,
    selectionHalo,
    blinkLeds,
    alertBadge,
    labelBadge,
  };
}

/**
 * Short readable label for delivery crates and reserved slot pills on mobile screens.
 */
export function getShortDeliveryLabel(hardwareId: PendingDelivery['hardwareId']): string {
  switch (hardwareId) {
    case 'hw_rack_1u':
      return 'Srv 1U';
    case 'hw_rack_2u_ent':
      return 'Srv 2U';
    case 'hw_blade_hypervisor':
      return 'Blade 2U';
    case 'hw_k8s_worker_node':
      return 'K8s 2U';
    case 'hw_gpu_ai_cluster':
      return 'GPU AI 2U';
    case 'hw_tower_recycled':
      return 'Torre';
    case 'hw_switch_basic':
      return 'ToR FE';
    case 'hw_switch_gigabit':
      return 'ToR GbE';
    case 'hw_firewall_edge':
      return 'Edge FW';
    case 'hw_cooling_ac_basic':
      return 'A/C';
    case 'hw_cooling_crac':
      return 'CRAC';
    case 'hw_cooling_chiller':
      return 'Chiller';
    case 'hw_cooling_liquid_loop':
      return 'DTC Liq';
    case 'hw_ups_basic':
      return 'SAI 2U';
    case 'hw_ups_floor':
      return 'SAI 4kVA';
    default:
      return 'Equipo';
  }
}

export function createWrenchInstallBadge(atlas?: PixelAtlas): Container {
  const badge = new Container();
  const tex = atlas?.getTexture('bubble:wrench');
  if (tex) {
    const sp = new Sprite(tex);
    sp.anchor.set(0.5, 0.9);
    badge.addChild(sp);
    return badge;
  }
  const g = new Graphics();
  g.rect(-10, -18, 20, 16)
    .fill({ color: 0xf8fafc })
    .stroke({ color: PALETTE.outline, width: 1.5 });
  g.rect(-5, -13, 10, 6).fill({ color: 0x64748b });
  badge.addChild(g);
  return badge;
}

export function buildIsoDoorCrateSprite(params: {
  readonly delivery: PendingDelivery;
  readonly gx: number;
  readonly gy: number;
  readonly elevation?: number;
  readonly layer?: number;
  readonly atlas?: PixelAtlas;
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  const { delivery, gx, gy, elevation = 0, layer = 0, atlas, styles } = params;
  const pos = isoToScreen(gx, gy, elevation);
  const height = 18;

  const container = new Container();
  container.position.set(Math.round(pos.x), Math.round(pos.y));
  container.zIndex = gx + gy + 0.06 + layer * 0.08;

  const visualRoot = new Container();
  container.addChild(visualRoot);

  const g = new Graphics();
  drawProjectedIsoShadow(g, 16, 8, 4);
  // Crisp cardboard parcel silhouette
  g.poly([-14, -height, 0, -height + 7, 0, 7, -14, 0])
    .fill({ color: PALETTE.parcelLeft })
    .stroke({ color: PALETTE.outline, width: 1.6 });
  g.poly([0, -height + 7, 14, -height, 14, 0, 0, 7])
    .fill({ color: PALETTE.parcelRight })
    .stroke({ color: PALETTE.outline, width: 1.6 });
  g.poly([0, -height - 7, 14, -height, 0, -height + 7, -14, -height])
    .fill({ color: PALETTE.parcelTop })
    .stroke({ color: PALETTE.outline, width: 1.6 });
  g.moveTo(-7, -height - 3.5)
    .lineTo(7, -height + 3.5)
    .stroke({ color: PALETTE.parcelTape, width: 3 });
  visualRoot.addChild(g);

  const pill = createPillBadge({
    text: getShortDeliveryLabel(delivery.hardwareId),
    style: styles.pillMono,
    borderColor: PALETTE.power,
    padX: 4,
    padY: 1,
  });
  pill.position.set(0, 14);
  visualRoot.addChild(pill);

  const alertBadge = createWrenchInstallBadge(atlas);
  alertBadge.position.set(0, -34);
  visualRoot.addChild(alertBadge);

  return {
    kind: 'doorCrate',
    entityKey: `door_crate_${delivery.id}`,
    hardwareInstanceId: null,
    deliveryId: delivery.id,
    deliveryStatus: delivery.status,
    gx,
    gy,
    zIndex: gx + gy + 0.06 + layer * 0.08,
    container,
    visualRoot,
    hitBox: {
      x: pos.x - 26,
      y: pos.y - height - 38,
      w: 52,
      h: height + 54,
    },
    packetAnchor: { x: pos.x, y: pos.y - height * 0.5 },
    fxOrigin: { x: pos.x, y: pos.y - height - 8 },
    isOperational: false,
    loadRatio: 0,
    hasIncident: true,
    incidentKind: 'awaiting_install',
    alertBadge,
    labelBadge: pill,
  };
}

export function buildIsoReservedSlotSprite(params: {
  readonly delivery: PendingDelivery;
  readonly gx: number;
  readonly gy: number;
  readonly isWallAc: boolean;
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  const { delivery, gx, gy, isWallAc, styles } = params;
  const elevation = isWallAc ? 52 : 0;
  const pos = isoToScreen(gx, gy, elevation);

  const container = new Container();
  container.position.set(Math.round(pos.x), Math.round(pos.y));
  container.zIndex = gx + gy;

  const visualRoot = new Container();
  container.addChild(visualRoot);

  const g = new Graphics();
  drawIsoDiamond(g, 0, 0, HALF_TILE_W - 10, (HALF_TILE_W - 10) / 2)
    .fill({ color: PALETTE.power, alpha: 0.16 })
    .stroke({ color: PALETTE.powerBright, width: 1.5, alpha: 0.78 });
  visualRoot.addChild(g);

  const pill = createPillBadge({
    text: `⏳ ${getShortDeliveryLabel(delivery.hardwareId)}`,
    style: styles.pillMono,
    borderColor: PALETTE.power,
    padX: 4,
    padY: 1.5,
  });
  pill.position.set(0, 0);
  visualRoot.addChild(pill);

  return {
    kind: 'reservedSlot',
    entityKey: `reserved_${delivery.id}`,
    hardwareInstanceId: null,
    deliveryId: delivery.id,
    deliveryStatus: delivery.status,
    gx,
    gy,
    zIndex: gx + gy,
    container,
    visualRoot,
    hitBox: {
      x: pos.x - 26,
      y: pos.y - 24,
      w: 52,
      h: 48,
    },
    packetAnchor: pos,
    fxOrigin: { x: pos.x, y: pos.y - 20 },
    isOperational: false,
    loadRatio: 0,
    hasIncident: false,
    incidentKind: null,
    labelBadge: pill,
  };
}

export function buildIsoDeliveryCrateSprite(params: {
  readonly delivery: PendingDelivery;
  readonly gx: number;
  readonly gy: number;
  readonly isWallAc: boolean;
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  return buildIsoReservedSlotSprite(params);
}

export interface RackSlotOccupancyEntry {
  readonly slotIndex: number;
  readonly spanU: number;
  readonly unit: HardwareInstance;
  readonly kind: RackModuleVisualKind;
  readonly state: HardwareVisualState;
  readonly ocTier: OverclockTier;
  readonly hasIncident: boolean;
}

export interface RackSlotOccupancy {
  readonly occupiedSlots: readonly RackSlotOccupancyEntry[];
  readonly emptySlotIndices: readonly number[];
  readonly totalSlots: number;
  readonly occupiedU: number;
}

/**
 * Pure helper mapping a RackCabinetInstance's mounted units to exact physical U slots (`0..9`):
 * - Slot 0: ToR Switch (`mountType === 'rack_tor'`)
 * - Slots 1..9: Payload units respecting exact `rackUnits` (`1U` vs `2U` contiguous spans;
 *   `hw_blade_hypervisor` maps to `'blade2u'`).
 */
export function computeRackSlotOccupancy(
  rack: RackCabinetInstance,
  mountedUnits: readonly HardwareInstance[],
  ecoModeActive = false,
  isBreakerTripped = false,
): RackSlotOccupancy {
  const totalSlots = Math.max(10, rack.totalU);
  const payloadCapU = Math.max(9, rack.payloadCapacityU);
  const occupiedSlots: RackSlotOccupancyEntry[] = [];
  const occupiedSet = new Set<number>();

  const torUnits = mountedUnits.filter(
    (u) => HARDWARE_BY_ID[u.hardwareId].mountType === 'rack_tor',
  );
  const payloadUnits = mountedUnits.filter(
    (u) => HARDWARE_BY_ID[u.hardwareId].mountType !== 'rack_tor',
  );

  const pushEntry = (
    slotIndex: number,
    spanU: number,
    unit: HardwareInstance,
  ): void => {
    const running = isUnitRunning(unit);
    const ocTier: OverclockTier = running
      ? getEffectiveOverclockTier(unit, ecoModeActive)
      : 0;
    const unitHasIncident = resolveIncidentVisualKind(unit) !== null;
    const state: HardwareVisualState = isBreakerTripped
      ? 'off'
      : resolveHardwareVisualState(unit, unitHasIncident, ecoModeActive);
    const kind = resolveRackModuleKind(unit.hardwareId);
    occupiedSlots.push({
      slotIndex,
      spanU,
      unit,
      kind,
      state,
      ocTier,
      hasIncident: unitHasIncident,
    });
    for (let s = slotIndex; s < slotIndex + spanU; s++) {
      occupiedSet.add(s);
    }
  };

  if (torUnits.length > 0) {
    pushEntry(0, 1, torUnits[0]);
  }

  let usedU = 0;
  for (const unit of payloadUnits) {
    const uSize = Math.max(1, HARDWARE_BY_ID[unit.hardwareId].rackUnits || 1);
    if (usedU >= payloadCapU) break;
    const clampedSpan = Math.min(uSize, payloadCapU - usedU);
    pushEntry(1 + usedU, clampedSpan, unit);
    usedU += clampedSpan;
  }

  const emptySlotIndices: number[] = [];
  for (let s = 0; s < totalSlots; s++) {
    if (!occupiedSet.has(s)) {
      emptySlotIndices.push(s);
    }
  }

  return {
    occupiedSlots,
    emptySlotIndices,
    totalSlots,
    occupiedU: usedU + (torUnits.length > 0 ? 1 : 0),
  };
}

/**
 * 8. Pixel-Art HD 10U Rack Cabinet (`hw_rack_cabinet_5u`) with exact per-slot faceplates:
 * - Unoccupied cabinets render visibly hollow with mounting rails and ZERO LEDs
 * - Slot 0: Switch ToR (`hw_switch_basic` / `hw_switch_gigabit`)
 * - Slots 1..9: Exact `1U` and `2U` faceplates (`hw_rack_1u`, `hw_rack_2u_ent`, `hw_ups_basic`,
 *   `hw_blade_hypervisor` -> `'blade2u'`, `hw_k8s_worker_node`, `hw_gpu_ai_cluster`).
 */
export function buildIsoRackCabinet5uSprite(params: {
  readonly rack: RackCabinetInstance;
  readonly rackNumber: number;
  readonly mountedUnits: readonly HardwareInstance[];
  readonly pendingDeliveries: readonly PendingDelivery[];
  readonly primaryHardwareId: string | null;
  readonly gx: number;
  readonly gy: number;
  readonly isSelected: boolean;
  readonly hasIncident: boolean;
  readonly incidentKind: IncidentVisualKind | null;
  readonly ecoModeActive?: boolean;
  readonly isBreakerTripped?: boolean;
  readonly atlas: PixelAtlas;
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  const {
    rack,
    rackNumber,
    mountedUnits,
    primaryHardwareId,
    gx,
    gy,
    isSelected,
    hasIncident,
    incidentKind,
    ecoModeActive = false,
    isBreakerTripped = false,
    atlas,
    styles,
  } = params;

  const pos = isoToScreen(gx, gy);
  const halfW = RACK_SHELL_HALF_W;
  const halfH = RACK_SHELL_HALF_H;
  const height = RACK_CABINET_HEIGHT;

  const container = new Container();
  container.position.set(Math.round(pos.x), Math.round(pos.y));
  container.zIndex = gx + gy;

  const visualRoot = new Container();
  container.addChild(visualRoot);

  const shadow = new Graphics();
  drawProjectedIsoShadow(shadow, halfW - 1, halfH - 1, 5);
  visualRoot.addChild(shadow);

  let selectionHalo: Graphics | undefined;
  if (isSelected) {
    selectionHalo = createIsoSelectionHalo(halfW, halfH);
    visualRoot.addChild(selectionHalo);
  }

  const shellVariant: RackShellVariant = isBreakerTripped
    ? 'tripped'
    : isSelected
      ? 'selected'
      : ecoModeActive
        ? 'eco'
        : 'normal';

  const shellTexId = `hw:rack5u:shell:${shellVariant}`;
  const shellTex = atlas.getTexture(shellTexId);
  if (shellTex) {
    const shellSp = new Sprite(shellTex);
    shellSp.anchor.set(
      RACK_SHELL_BASE_CX / RACK_SHELL_SPRITE_W,
      RACK_SHELL_BASE_CY / RACK_SHELL_SPRITE_H,
    );
    visualRoot.addChild(shellSp);
  }

  const blinkLeds: Graphics[] = [];
  const ocPulseLeds: OcPulseLed[] = [];
  const ocHeatOrigins: OcHeatOrigin[] = [];

  let anyOperational = false;
  let loadSum = 0;
  let loadCount = 0;
  let totalServedRps = 0;
  let maxOcTier: OverclockTier = 0;

  const computeUnits = mountedUnits.filter((u) => u.category === 'compute');
  const allComputeOff =
    computeUnits.length > 0 &&
    computeUnits.every((u) => !u.isPoweredOn || u.status === 'OFFLINE_MANUAL');

  const occupancy = computeRackSlotOccupancy(
    rack,
    mountedUnits,
    ecoModeActive,
    isBreakerTripped,
  );
  const totalSlots = occupancy.totalSlots;
  const totalOccupiedU = occupancy.occupiedU;

  // Render ONLY occupied slots; empty slots leave the hollow shell & rails completely unobstructed.
  for (const entry of occupancy.occupiedSlots) {
    const { slotIndex, spanU, unit, kind, state, ocTier, hasIncident: unitHasIncident } = entry;
    const running = isUnitRunning(unit);
    if (running) anyOperational = true;
    if (ocTier > maxOcTier) maxOcTier = ocTier;
    if (unit.category === 'compute') {
      loadSum += unit.cpuLoadRatio;
      loadCount += 1;
      totalServedRps += unit.servedRps;
    }

    const modLocalY =
      RACK_BAY_TOP_LOCAL_Y + slotIndex * RACK_SLOT_PITCH_PX - RACK_MODULE_ISO_RISE;
    const modTex = atlas.getTexture(`hw:bay:${kind}:${state}`);
    if (modTex) {
      const modSp = new Sprite(modTex);
      modSp.anchor.set(0, 0);
      modSp.position.set(RACK_BAY_LOCAL_X, modLocalY);
      visualRoot.addChild(modSp);
    }

    // Dynamic animated status LED ONLY on powered/non-OFF modules (OFF modules stay dead dark!)
    if (state !== 'off') {
      const leds = getLedColors(unit, unitHasIncident, ocTier);
      const ledColor =
        state === 'fault'
          ? PALETTE.ledRed
          : ocTier === 2
            ? PALETTE.ocTier2Glow
            : ocTier === 1
              ? PALETTE.ocTier1Glow
              : unit.category === 'network'
                ? PALETTE.cableCyan
                : leds[0];
      const ledX = RACK_BAY_LOCAL_X + RACK_BAY_WIDTH - 4;
      const ledY =
        RACK_BAY_TOP_LOCAL_Y +
        slotIndex * RACK_SLOT_PITCH_PX -
        Math.floor((RACK_BAY_WIDTH - 3) / 2) +
        (spanU === 2 ? 3 : 1);
      const dot = createPixelLedDot(ledX, ledY, ledColor, 2);
      visualRoot.addChild(dot);
      blinkLeds.push(dot);

      if (ocTier === 1 || ocTier === 2) {
        ocPulseLeds.push({
          graphic: dot,
          tier: ocTier,
          phaseOffset: slotIndex * 0.25 + rackNumber * 0.5,
        });
        if (ocTier === 2) {
          ocHeatOrigins.push({
            x: pos.x + ledX - 6,
            y: pos.y + ledY - 1,
          });
        }
      }
    }
  }

  const resolvedMaxOc = maxOcTier as OverclockTier;
  const avgLoad = loadCount > 0 ? loadSum / loadCount : 0;
  const missingOperationalTor = !rack.hasOperationalTor;

  const rackBadge = createPillBadge({
    text: `R${rackNumber} · ${totalOccupiedU}/${totalSlots}U`,
    style: hasIncident ? styles.pillDangerMono : styles.pillMono,
    borderColor: hasIncident
      ? PALETTE.danger
      : missingOperationalTor
        ? PALETTE.power
        : resolvedMaxOc === 2
          ? PALETTE.ocTier2
          : resolvedMaxOc === 1
            ? PALETTE.ocTier1
            : PALETTE.compute,
    padX: 5,
    padY: 1.5,
  });
  rackBadge.position.set(0, -height - 22);
  visualRoot.addChild(rackBadge);

  let rpsPill: Container | undefined;
  if (computeUnits.length > 0 || missingOperationalTor) {
    rpsPill = createPillBadge({
      text: missingOperationalTor
        ? '0 RPS · SIN ToR'
        : allComputeOff
          ? 'OFF · 0W'
          : `${Math.round(totalServedRps)} RPS`,
      style: missingOperationalTor ? styles.pillDangerMono : styles.pillMono,
      borderColor: missingOperationalTor
        ? PALETTE.power
        : allComputeOff
          ? 0x475569
          : resolvedMaxOc === 2
            ? PALETTE.ocTier2
            : resolvedMaxOc === 1
              ? PALETTE.ocTier1
              : PALETTE.compute,
      padX: 5,
      padY: 1.5,
    });
    rpsPill.position.set(0, halfH + 10);
    visualRoot.addChild(rpsPill);
  }

  let alertBadge: Container | undefined;
  let danglingCable: Container | undefined;
  if (incidentKind !== null) {
    alertBadge = createIncidentBadge(incidentKind, atlas);
    alertBadge.position.set(0, -height - 20);
    visualRoot.addChild(alertBadge);

    if (incidentKind === 'cable_unplugged') {
      danglingCable = createDanglingCable();
      danglingCable.position.set(-halfW + 4, -22);
      visualRoot.addChild(danglingCable);
    }
  }

  return {
    kind: 'rackCabinet5u',
    entityKey: `rack_cab_${rack.id}`,
    hardwareInstanceId: primaryHardwareId,
    rackCabinetId: rack.id,
    gx,
    gy,
    zIndex: gx + gy,
    container,
    visualRoot,
    hitBox: {
      x: pos.x - halfW - 6,
      y: pos.y - height - 28,
      w: (halfW + 6) * 2,
      h: height + halfH + 46,
    },
    packetAnchor: { x: pos.x, y: pos.y - height * 0.58 },
    fxOrigin: { x: pos.x, y: pos.y - height - 8 },
    isOperational: anyOperational,
    loadRatio: avgLoad,
    hasIncident,
    incidentKind,
    overclockTier: maxOcTier,
    ocPulseLeds: ocPulseLeds.length > 0 ? ocPulseLeds : undefined,
    ocHeatOrigins: ocHeatOrigins.length > 0 ? ocHeatOrigins : undefined,
    selectionHalo,
    blinkLeds,
    alertBadge,
    danglingCable,
    labelBadge: rackBadge,
    secondaryBadge: rpsPill,
  };
}
