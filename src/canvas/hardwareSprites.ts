import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { HardwareInstance, PendingDelivery } from '../engine/index.ts';
import {
  drawIsoBox,
  drawIsoDiamond,
  HALF_TILE_H,
  HALF_TILE_W,
  isoToScreen,
} from './isoMath.ts';
import type { Point2D } from './isoMath.ts';
import {
  getLedColors,
  PALETTE,
  STROKE_CHUNKY,
  STROKE_HEAVY,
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

export interface IsoMachineHandle {
  readonly kind:
    | 'tower'
    | 'rack1u'
    | 'rack2u'
    | 'switch'
    | 'ac'
    | 'ups'
    | 'crate';
  readonly entityKey: string;
  readonly hardwareInstanceId: string | null;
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
  readonly fanRotor?: Container;
  readonly louver?: Graphics;
  readonly scanBar?: Graphics;
  readonly scanBaseX?: number;
  readonly shieldArc?: Graphics;
  readonly pulseBar?: Graphics;
  readonly blinkLeds?: readonly Graphics[];
  readonly alertBadge?: Container;
  readonly danglingCable?: Container;
}

export interface SpriteTextStyles {
  readonly label: TextStyle;
  readonly mono: TextStyle;
  readonly smallMono: TextStyle;
  readonly dangerMono: TextStyle;
}

export function resolveIncidentVisualKind(
  unit: HardwareInstance,
): IncidentVisualKind | null {
  switch (unit.status) {
    case 'DISK_FULL':
      return 'disk_full';
    case 'OFFLINE_BROKEN':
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
    unit.status === 'ONLINE' ||
    unit.status === 'DEGRADED' ||
    unit.status === 'THERMAL_THROTTLED'
  );
}

/**
 * Chunky vector incident badge with bold #111827 outline.
 */
function createIncidentBadge(kind: IncidentVisualKind): Container {
  const badge = new Container();
  const g = new Graphics();

  const bgColor =
    kind === 'awaiting_install' || kind === 'hung'
      ? PALETTE.power
      : PALETTE.danger;

  g.circle(0, 0, 11.5)
    .fill({ color: bgColor })
    .stroke({ color: PALETTE.outline, width: STROKE_CHUNKY });

  if (kind === 'disk_full') {
    g.ellipse(0, -3.5, 5, 2)
      .fill({ color: 0xf8fafc })
      .stroke({ color: PALETTE.outline, width: 1.3 });
    g.rect(-5, -3.5, 10, 7).fill({ color: 0xf8fafc });
    g.ellipse(0, 3.5, 5, 2)
      .fill({ color: 0xf8fafc })
      .stroke({ color: PALETTE.outline, width: 1.3 });
  } else if (kind === 'psu_burnout') {
    g.poly([1, -6.5, -4, 0.5, 0, 0.5, -1.5, 6.5, 4, -1, 0.2, -1])
      .fill({ color: 0xfef08a })
      .stroke({ color: PALETTE.outline, width: 1.2 });
  } else if (kind === 'cable_unplugged') {
    g.moveTo(-4, -4)
      .lineTo(4, 4)
      .moveTo(4, -4)
      .lineTo(-4, 4)
      .stroke({ color: 0xf8fafc, width: 2.4 });
  } else if (kind === 'hung') {
    g.poly([-4, -5, 4, -5, 0, 0, 4, 5, -4, 5, 0, 0]).fill({
      color: PALETTE.outline,
    });
  } else if (kind === 'overheat') {
    g.circle(0, 3, 3.5).fill({ color: 0xfef08a });
    g.roundRect(-2, -6, 4, 8, 2).fill({ color: 0xfef08a });
  } else {
    g.roundRect(-2, -5.5, 4, 11, 1.5).fill({ color: PALETTE.outline });
    g.circle(0, -4.5, 3.2).fill({ color: PALETTE.outline });
  }

  badge.addChild(g);
  return badge;
}

/**
 * Chunky green checkmark badge shown when the DevOps engineer completes a repair/action.
 */
export function createGreenCheckmarkBadge(): Container {
  const badge = new Container();
  const g = new Graphics();
  g.circle(0, 0, 13)
    .fill({ color: PALETTE.ledGreen })
    .stroke({ color: PALETTE.outline, width: STROKE_CHUNKY });
  g.moveTo(-5.5, 0.5)
    .lineTo(-1.5, 4.8)
    .lineTo(6, -4.8)
    .stroke({ color: 0xf8fafc, width: 3.2 });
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

function drawIsoSelectionRing(g: Graphics, halfW: number, halfH: number): void {
  drawIsoDiamond(g, 0, 0, halfW + 7, halfH + 3.5)
    .fill({ color: PALETTE.selected, alpha: 0.22 })
    .stroke({ color: PALETTE.selected, width: 3 });
}

function drawIsoShadow(g: Graphics, halfW: number, halfH: number): void {
  drawIsoDiamond(g, 2, 3, halfW + 3, halfH + 2).fill({
    color: PALETTE.outline,
    alpha: 0.42,
  });
}

/**
 * Starter DevOps Desk at (gx, gy) + automatic environmental progression clutter
 * (spare boxes, cable rolls, second coffee cup) as total installed equipment grows.
 */
export function buildDevOpsDeskSprite(params: {
  readonly gx: number;
  readonly gy: number;
  readonly installedCount: number;
  readonly styles: SpriteTextStyles;
}): Container {
  const { gx, gy, installedCount, styles } = params;
  const pos = isoToScreen(gx, gy);
  const container = new Container();
  container.position.set(pos.x, pos.y);
  container.zIndex = gx + gy;

  const g = new Graphics();
  drawIsoShadow(g, 32, 16);

  // Desk metal legs
  const legPoints: readonly [number, number][] = [
    [-22, 0],
    [22, 0],
    [0, 12],
    [0, -10],
  ];
  for (const [lx, ly] of legPoints) {
    g.rect(lx - 2.5, ly - 18, 5, 19)
      .fill({ color: PALETTE.chassisMid })
      .stroke({ color: PALETTE.outline, width: 1.8 });
  }

  // Desk tabletop (chunky iso slab)
  drawIsoBox({
    g,
    cx: 0,
    cy: -16,
    halfW: 32,
    halfH: 16,
    height: 7,
    topColor: 0x475569,
    leftColor: 0x334155,
    rightColor: 0x1e293b,
    outlineColor: PALETTE.outline,
    strokeWidth: 2.3,
  });

  // Left glowing dual-monitor setup
  drawIsoBox({
    g,
    cx: -8,
    cy: -24,
    halfW: 11,
    halfH: 5.5,
    height: 15,
    topColor: 0x334155,
    leftColor: 0x1e293b,
    rightColor: PALETTE.compute,
    outlineColor: PALETTE.outline,
    strokeWidth: 2,
  });
  // Secondary status monitor
  drawIsoBox({
    g,
    cx: 8,
    cy: -27,
    halfW: 9,
    halfH: 4.5,
    height: 13,
    topColor: 0x334155,
    leftColor: 0x1e293b,
    rightColor: PALETTE.network,
    outlineColor: PALETTE.outline,
    strokeWidth: 1.9,
  });

  // Keyboard pad
  drawIsoDiamond(g, 2, -20, 8, 4)
    .fill({ color: PALETTE.rackInner })
    .stroke({ color: PALETTE.outline, width: 1.4 });

  // Starter coffee mug on desk corner
  drawIsoBox({
    g,
    cx: 18,
    cy: -21,
    halfW: 4,
    halfH: 2,
    height: 6,
    topColor: PALETTE.power,
    leftColor: PALETTE.coffeeCup,
    rightColor: 0xcbd5e1,
    outlineColor: PALETTE.outline,
    strokeWidth: 1.4,
  });

  // Chunky DevOps swivel chair tucked near front-right
  g.circle(16, 6, 8)
    .fill({ color: PALETTE.chassisMid })
    .stroke({ color: PALETTE.outline, width: 2 });
  drawIsoBox({
    g,
    cx: 16,
    cy: -2,
    halfW: 9,
    halfH: 4.5,
    height: 5,
    topColor: PALETTE.hoodie,
    leftColor: 0x0369a1,
    rightColor: 0x075985,
    outlineColor: PALETTE.outline,
    strokeWidth: 1.8,
  });

  // Environmental progression #1 (>= 3 equipment): spare parts crate & coiled cyan cable
  if (installedCount >= 3) {
    drawIsoBox({
      g,
      cx: -34,
      cy: 6,
      halfW: 11,
      halfH: 5.5,
      height: 12,
      topColor: PALETTE.crateLight,
      leftColor: PALETTE.crateWood,
      rightColor: 0x92400e,
      outlineColor: PALETTE.outline,
      strokeWidth: 1.8,
    });
    g.ellipse(-20, 12, 8, 4)
      .stroke({ color: PALETTE.outline, width: 4.2 });
    g.ellipse(-20, 12, 8, 4)
      .stroke({ color: PALETTE.networkBright, width: 2 });
  }

  // Environmental progression #2 (>= 5 equipment): extra coffee mug + red tool caddy
  if (installedCount >= 5) {
    drawIsoBox({
      g,
      cx: -14,
      cy: -18,
      halfW: 3.5,
      halfH: 1.8,
      height: 5,
      topColor: PALETTE.power,
      leftColor: PALETTE.coffeeCup,
      rightColor: 0xcbd5e1,
      outlineColor: PALETTE.outline,
      strokeWidth: 1.3,
    });
    drawIsoBox({
      g,
      cx: -32,
      cy: -7,
      halfW: 9,
      halfH: 4.5,
      height: 9,
      topColor: 0xf87171,
      leftColor: PALETTE.danger,
      rightColor: 0x991b1b,
      outlineColor: PALETTE.outline,
      strokeWidth: 1.8,
    });
  }

  // Environmental progression #3 (>= 7 equipment): stacked deployment box
  if (installedCount >= 7) {
    drawIsoBox({
      g,
      cx: -34,
      cy: -6,
      halfW: 9,
      halfH: 4.5,
      height: 10,
      topColor: 0xf59e0b,
      leftColor: PALETTE.crateLight,
      rightColor: PALETTE.crateWood,
      outlineColor: PALETTE.outline,
      strokeWidth: 1.6,
    });
  }

  container.addChild(g);

  const tag = new Text({
    text: 'DEVOPS DESK',
    style: styles.smallMono,
  });
  tag.anchor.set(0.5, 0);
  tag.position.set(0, 16);
  container.addChild(tag);

  return container;
}

/**
 * 1. Isometric Recycled PC Tower (hw_tower_recycled) with rotating intake fan & LEDs.
 */
export function buildIsoTowerSprite(params: {
  readonly unit: HardwareInstance;
  readonly gx: number;
  readonly gy: number;
  readonly isSelected: boolean;
  readonly hasIncident: boolean;
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  const { unit, gx, gy, isSelected, hasIncident, styles } = params;
  const pos = isoToScreen(gx, gy);
  const running = isUnitRunning(unit);
  const incidentKind = resolveIncidentVisualKind(unit);

  const container = new Container();
  container.position.set(pos.x, pos.y);
  container.zIndex = gx + gy;

  const visualRoot = new Container();
  container.addChild(visualRoot);

  const halfW = 24;
  const halfH = 12;
  const height = 48;

  const g = new Graphics();
  drawIsoShadow(g, halfW, halfH);
  if (isSelected) {
    drawIsoSelectionRing(g, halfW, halfH);
  }

  drawIsoBox({
    g,
    cx: 0,
    cy: 0,
    halfW,
    halfH,
    height,
    topColor: 0x52637a,
    leftColor: PALETTE.towerBody,
    rightColor: PALETTE.towerBezel,
    outlineColor: hasIncident ? PALETTE.danger : PALETTE.outline,
    strokeWidth: STROKE_CHUNKY,
  });

  // Top cyan stripe accent
  g.moveTo(-halfW + 6, -height + 3)
    .lineTo(0, -height + halfH - 3)
    .stroke({ color: PALETTE.compute, width: 3 });

  // Optical bay & disk fill bar on front-right isometric face
  g.poly([4, -height + 14, 20, -height + 6, 20, -height + 12, 4, -height + 20])
    .fill({ color: PALETTE.rackInner })
    .stroke({ color: PALETTE.outline, width: 1.4 });

  // Disk bar on right face
  const diskPct = Math.max(0.1, Math.min(1, unit.diskUsedRatio));
  const diskColor = unit.diskUsedRatio >= 0.85 ? PALETTE.danger : PALETTE.compute;
  g.poly([4, -height + 24, 20, -height + 16, 20, -height + 20, 4, -height + 28])
    .fill({ color: PALETTE.rackInner })
    .stroke({ color: PALETTE.outline, width: 1.2 });
  g.poly([
    5,
    -height + 25,
    5 + 14 * diskPct,
    -height + 25 - 7 * diskPct,
    5 + 14 * diskPct,
    -height + 27 - 7 * diskPct,
    5,
    -height + 27,
  ]).fill({ color: diskColor });

  // Intake fan housing circle on front-left face
  const fanCx = -12;
  const fanCy = -16;
  g.circle(fanCx, fanCy, 9.5)
    .fill({ color: PALETTE.rackInner })
    .stroke({ color: PALETTE.outline, width: 1.8 });

  visualRoot.addChild(g);

  // Rotating fan blades on left face
  const fanRotor = new Container();
  fanRotor.position.set(fanCx, fanCy);
  const blades = new Graphics();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const dx = Math.cos(a) * 7.5;
    const dy = Math.sin(a) * 7.5;
    const px = -Math.sin(a) * 2.2;
    const py = Math.cos(a) * 2.2;
    blades
      .poly([0, 0, dx + px, dy + py, dx - px * 0.4, dy - py * 0.4])
      .fill({ color: running ? PALETTE.compute : 0x64748b });
  }
  blades.circle(0, 0, 2.5).fill({ color: PALETTE.chassisLight });
  fanRotor.addChild(blades);
  visualRoot.addChild(fanRotor);

  // 4 status LEDs climbing the front-right face
  const leds = getLedColors(unit, hasIncident);
  const blinkLeds: Graphics[] = [];
  for (let i = 0; i < leds.length; i++) {
    const lx = 5 + i * 4.5;
    const ly = -8 - i * 2.2;
    const led = new Graphics();
    led
      .circle(lx, ly, 2.2)
      .fill({ color: leds[i] })
      .stroke({ color: PALETTE.outline, width: 0.9 });
    visualRoot.addChild(led);
    blinkLeds.push(led);
  }

  const label = new Text({
    text: `${unit.servedRps.toFixed(0)}/${unit.effectiveRps.toFixed(0)}`,
    style: hasIncident ? styles.dangerMono : styles.smallMono,
  });
  label.anchor.set(0.5, 0);
  label.position.set(0, halfH + 2);
  visualRoot.addChild(label);

  let alertBadge: Container | undefined;
  let danglingCable: Container | undefined;
  if (incidentKind !== null) {
    alertBadge = createIncidentBadge(incidentKind);
    alertBadge.position.set(0, -height - 16);
    visualRoot.addChild(alertBadge);
    if (incidentKind === 'cable_unplugged') {
      danglingCable = createDanglingCable();
      danglingCable.position.set(halfW - 2, -20);
      visualRoot.addChild(danglingCable);
    }
  }

  return {
    kind: 'tower',
    entityKey: unit.id,
    hardwareInstanceId: unit.id,
    gx,
    gy,
    zIndex: gx + gy,
    container,
    visualRoot,
    hitBox: {
      x: pos.x - halfW - 6,
      y: pos.y - height - 12,
      w: (halfW + 6) * 2,
      h: height + halfH + 18,
    },
    packetAnchor: { x: pos.x, y: pos.y - height * 0.55 },
    fxOrigin: { x: pos.x, y: pos.y - height - 4 },
    isOperational: running,
    loadRatio: unit.cpuLoadRatio,
    hasIncident,
    incidentKind,
    fanRotor,
    blinkLeds,
    alertBadge,
    danglingCable,
  };
}

/**
 * 2. Isometric Rack 1U & 3. Rack 2U Enterprise Server Cabinets in central rows.
 */
export function buildIsoRackServerSprite(params: {
  readonly unit: HardwareInstance;
  readonly gx: number;
  readonly gy: number;
  readonly isSelected: boolean;
  readonly hasIncident: boolean;
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  const { unit, gx, gy, isSelected, hasIncident, styles } = params;
  const isEnterprise = unit.hardwareId === 'hw_rack_2u_ent';
  const pos = isoToScreen(gx, gy);
  const running = isUnitRunning(unit);
  const incidentKind = resolveIncidentVisualKind(unit);

  const container = new Container();
  container.position.set(pos.x, pos.y);
  container.zIndex = gx + gy;

  const visualRoot = new Container();
  container.addChild(visualRoot);

  const halfW = isEnterprise ? 30 : 28;
  const halfH = isEnterprise ? 15 : 14;
  const height = isEnterprise ? 78 : 62;

  const g = new Graphics();
  drawIsoShadow(g, halfW, halfH);
  if (isSelected) {
    drawIsoSelectionRing(g, halfW, halfH);
  }

  drawIsoBox({
    g,
    cx: 0,
    cy: 0,
    halfW,
    halfH,
    height,
    topColor: isEnterprise ? 0x3b4d68 : 0x334155,
    leftColor: isEnterprise ? PALETTE.chassisEnterprise : PALETTE.chassisDark,
    rightColor: 0x162033,
    outlineColor: hasIncident ? PALETTE.danger : PALETTE.outline,
    strokeWidth: isEnterprise ? STROKE_HEAVY : STROKE_CHUNKY,
  });

  // Top crown highlight trim
  drawIsoDiamond(g, 0, -height, halfW - 6, halfH - 3).stroke({
    color: isEnterprise ? PALETTE.gold : PALETTE.compute,
    width: 2.2,
    alpha: 0.8,
  });

  // Horizontal blade grooves along left face (front of rack facing central aisle)
  const bladeCount = isEnterprise ? 5 : 4;
  const bladeStep = Math.floor((height - 14) / bladeCount);
  for (let i = 0; i < bladeCount; i++) {
    const by = -height + 10 + i * bladeStep;
    g.moveTo(-halfW + 4, by)
      .lineTo(-4, by + halfH - 2)
      .stroke({ color: PALETTE.rackInner, width: isEnterprise ? 4 : 3 });
  }

  // Right face ventilation louvers
  for (let i = 0; i < 4; i++) {
    const vy = -height + 16 + i * 11;
    g.moveTo(5, vy + halfH - 3)
      .lineTo(halfW - 5, vy + 2)
      .stroke({ color: 0x334155, width: 2 });
  }

  visualRoot.addChild(g);

  // Glowing animated load bar along front-left bottom bezel
  const pulseBar = new Graphics();
  const loadPct = running ? Math.max(0.15, Math.min(1, unit.cpuLoadRatio)) : 0;
  const loadColor =
    unit.cpuLoadRatio >= 0.9
      ? PALETTE.power
      : isEnterprise
        ? PALETTE.gold
        : PALETTE.compute;
  pulseBar
    .moveTo(-halfW + 6, -5)
    .lineTo(
      -halfW + 6 + (halfW - 10) * loadPct,
      -5 + (halfH - 5) * loadPct,
    )
    .stroke({ color: loadColor, width: 3.5 });
  pulseBar.visible = running;
  visualRoot.addChild(pulseBar);

  // Animated LED matrix on front-left face (4 status LEDs + RAID bay LEDs for 2U Enterprise)
  const leds = getLedColors(unit, hasIncident);
  const blinkLeds: Graphics[] = [];
  for (let i = 0; i < leds.length; i++) {
    const lx = -halfW + 8 + i * 5.2;
    const ly = -height + 12 + i * 2.6;
    const led = new Graphics();
    led
      .circle(lx, ly, 2.3)
      .fill({ color: leds[i] })
      .stroke({ color: PALETTE.outline, width: 0.9 });
    visualRoot.addChild(led);
    blinkLeds.push(led);
  }

  if (isEnterprise) {
    // 4 hot-swap RAID-1 drive blinkers on lower-left face
    for (let i = 0; i < 4; i++) {
      const lx = -halfW + 8 + i * 5.4;
      const ly = -24 + i * 2.7;
      const raidLed = new Graphics();
      raidLed
        .circle(lx, ly, 2.2)
        .fill({ color: running ? PALETTE.networkBright : PALETTE.ledOff });
      visualRoot.addChild(raidLed);
      blinkLeds.push(raidLed);
    }
  }

  const label = new Text({
    text: `${isEnterprise ? '2U' : '1U'} · ${unit.servedRps.toFixed(0)}`,
    style: hasIncident ? styles.dangerMono : styles.smallMono,
  });
  label.anchor.set(0.5, 0);
  label.position.set(0, halfH + 2);
  visualRoot.addChild(label);

  let alertBadge: Container | undefined;
  let danglingCable: Container | undefined;
  if (incidentKind !== null) {
    alertBadge = createIncidentBadge(incidentKind);
    alertBadge.position.set(0, -height - 16);
    visualRoot.addChild(alertBadge);
    if (incidentKind === 'cable_unplugged') {
      danglingCable = createDanglingCable();
      danglingCable.position.set(-halfW + 4, -24);
      visualRoot.addChild(danglingCable);
    }
  }

  return {
    kind: isEnterprise ? 'rack2u' : 'rack1u',
    entityKey: unit.id,
    hardwareInstanceId: unit.id,
    gx,
    gy,
    zIndex: gx + gy,
    container,
    visualRoot,
    hitBox: {
      x: pos.x - halfW - 6,
      y: pos.y - height - 14,
      w: (halfW + 6) * 2,
      h: height + halfH + 20,
    },
    packetAnchor: { x: pos.x, y: pos.y - height * 0.58 },
    fxOrigin: { x: pos.x, y: pos.y - height - 4 },
    isOperational: running,
    loadRatio: unit.cpuLoadRatio,
    hasIncident,
    incidentKind,
    pulseBar,
    blinkLeds,
    alertBadge,
    danglingCable,
  };
}

/**
 * 4. Isometric Network Switch & Edge Firewall Communications Rack.
 */
export function buildIsoNetworkFirewallSprite(params: {
  readonly unit: HardwareInstance;
  readonly gx: number;
  readonly gy: number;
  readonly routedRps: number;
  readonly maxRps: number;
  readonly rateLimitActive: boolean;
  readonly hasTrafficSpike: boolean;
  readonly isSelected: boolean;
  readonly hasIncident: boolean;
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  const {
    unit,
    gx,
    gy,
    routedRps,
    maxRps,
    rateLimitActive,
    hasTrafficSpike,
    isSelected,
    hasIncident,
    styles,
  } = params;
  const isGigabit = unit.hardwareId === 'hw_switch_gigabit';
  const pos = isoToScreen(gx, gy);
  const running = isUnitRunning(unit);
  const incidentKind = resolveIncidentVisualKind(unit);

  const container = new Container();
  container.position.set(pos.x, pos.y);
  container.zIndex = gx + gy;

  const visualRoot = new Container();
  container.addChild(visualRoot);

  const halfW = 29;
  const halfH = 14.5;
  const height = 70;

  const g = new Graphics();
  drawIsoShadow(g, halfW, halfH);
  if (isSelected) {
    drawIsoSelectionRing(g, halfW, halfH);
  }

  drawIsoBox({
    g,
    cx: 0,
    cy: 0,
    halfW,
    halfH,
    height,
    topColor: isGigabit ? 0x0e7490 : 0x047857,
    leftColor: 0x162936,
    rightColor: 0x0f1d28,
    outlineColor: rateLimitActive
      ? PALETTE.power
      : hasIncident
        ? PALETTE.danger
        : PALETTE.outline,
    strokeWidth: STROKE_HEAVY,
  });

  // Chunky vector Firewall Shield emblem on front-right face (+gx facing servers)
  const sx = 14;
  const sy = -height + 34;
  g.poly([sx, sy - 10, sx + 8, sy - 6, sx + 7, sy + 4, sx, sy + 10, sx - 7, sy + 4, sx - 8, sy - 6])
    .fill({
      color: rateLimitActive
        ? PALETTE.power
        : isGigabit
          ? PALETTE.networkBright
          : PALETTE.network,
    })
    .stroke({ color: PALETTE.outline, width: 2 });
  g.poly([sx, sy - 5.5, sx + 3.5, sy - 3.5, sx + 3, sy + 2, sx, sy + 5.5]).fill({
    color: 0xf8fafc,
    alpha: 0.45,
  });

  // Scanner window screen on front-left face
  g.poly([-23, -height + 16, -5, -height + 25, -5, -height + 37, -23, -height + 28])
    .fill({ color: PALETTE.rackInner })
    .stroke({ color: PALETTE.outline, width: 1.6 });

  visualRoot.addChild(g);

  // Sweeping Firewall packet-inspection scanner laser (animated via scanBar.x in ticker!)
  const scanBar = new Graphics();
  scanBar
    .roundRect(0, 0, 3.5, 11, 1.5)
    .fill({
      color: rateLimitActive
        ? PALETTE.power
        : hasTrafficSpike
          ? PALETTE.gold
          : PALETTE.networkBright,
    });
  scanBar.position.set(-20, -height + 20);
  visualRoot.addChild(scanBar);

  // Glowing translucent Firewall energy shield barrier facing the room
  const shieldArc = new Graphics();
  shieldArc
    .moveTo(halfW + 4, -height + 8)
    .quadraticCurveTo(halfW + 18, -height * 0.45, halfW + 4, -4)
    .stroke({
      color: rateLimitActive ? PALETTE.power : PALETTE.networkBright,
      width: rateLimitActive ? 4.5 : 2.8,
      alpha: rateLimitActive ? 0.9 : 0.4,
    });
  visualRoot.addChild(shieldArc);

  // RJ45 port LED row along lower-left face
  const portCount = isGigabit ? 6 : 4;
  const blinkLeds: Graphics[] = [];
  for (let i = 0; i < portCount; i++) {
    const px = -22 + i * 3.8;
    const py = -16 + i * 1.9;
    const led = new Graphics();
    led
      .circle(px, py, 2)
      .fill({
        color: running
          ? isGigabit
            ? PALETTE.networkBright
            : PALETTE.ledGreen
          : PALETTE.ledOff,
      });
    visualRoot.addChild(led);
    blinkLeds.push(led);
  }

  const label = new Text({
    text: rateLimitActive
      ? 'FW · LIMIT'
      : `FW ${Math.round(routedRps)}/${maxRps}`,
    style: hasIncident ? styles.dangerMono : styles.smallMono,
  });
  label.anchor.set(0.5, 0);
  label.position.set(0, halfH + 2);
  visualRoot.addChild(label);

  let alertBadge: Container | undefined;
  let danglingCable: Container | undefined;
  if (incidentKind !== null) {
    alertBadge = createIncidentBadge(incidentKind);
    alertBadge.position.set(0, -height - 16);
    visualRoot.addChild(alertBadge);
    if (incidentKind === 'cable_unplugged') {
      danglingCable = createDanglingCable();
      danglingCable.position.set(halfW - 2, -26);
      visualRoot.addChild(danglingCable);
    }
  }

  return {
    kind: 'switch',
    entityKey: unit.id,
    hardwareInstanceId: unit.id,
    gx,
    gy,
    zIndex: gx + gy,
    container,
    visualRoot,
    hitBox: {
      x: pos.x - halfW - 6,
      y: pos.y - height - 14,
      w: (halfW + 6) * 2,
      h: height + halfH + 20,
    },
    packetAnchor: { x: pos.x + 12, y: pos.y - height * 0.5 },
    fxOrigin: { x: pos.x + 16, y: pos.y - height * 0.5 },
    isOperational: running,
    loadRatio: maxRps > 0 ? Math.min(1, routedRps / maxRps) : 0,
    hasIncident,
    incidentKind,
    scanBar,
    scanBaseX: -20,
    shieldArc,
    blinkLeds,
    alertBadge,
    danglingCable,
  };
}

/**
 * 5. Isometric Wall-Mounted Split A/C Unit (hw_cooling_ac_basic) bolted on back-right wall (gy = 0).
 */
export function buildIsoWallAcSprite(params: {
  readonly unit: HardwareInstance;
  readonly gx: number;
  readonly gy: number;
  readonly roomTempC: number;
  readonly isSelected: boolean;
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  const { unit, gx, gy, roomTempC, isSelected, styles } = params;
  const elevation = 62;
  const pos = isoToScreen(gx, gy, elevation);
  const running = isUnitRunning(unit);
  const incidentKind = resolveIncidentVisualKind(unit);

  const container = new Container();
  container.position.set(pos.x, pos.y);
  // Keep behind central racks while above back wall
  container.zIndex = gx + gy + 0.05;

  const visualRoot = new Container();
  container.addChild(visualRoot);

  const halfW = 30;
  const halfH = 15;
  const height = 26;

  const g = new Graphics();

  if (isSelected) {
    drawIsoDiamond(g, 0, 4, halfW + 7, halfH + 3.5).stroke({
      color: PALETTE.selected,
      width: 3,
    });
  }

  // Wall shadow behind unit
  g.poly([
    -halfW + 3,
    4,
    halfW + 3,
    -halfH + 4,
    halfW + 3,
    -height - halfH + 6,
    -halfW + 3,
    -height + 6,
  ]).fill({ color: PALETTE.outline, alpha: 0.35 });

  // Chunky white/cool-slate isometric Split A/C casing
  drawIsoBox({
    g,
    cx: 0,
    cy: 0,
    halfW,
    halfH,
    height,
    topColor: 0xf1f5f9,
    leftColor: PALETTE.acBody,
    rightColor: PALETTE.acShade,
    outlineColor: PALETTE.outline,
    strokeWidth: STROKE_HEAVY,
  });

  // Top intake slats
  g.moveTo(-12, -height)
    .lineTo(10, -height - 4)
    .moveTo(-6, -height + 4)
    .lineTo(16, -height)
    .stroke({ color: 0x94a3b8, width: 2 });

  // Exhaust dark vent recess along front-left face (facing down-left over server rows)
  g.poly([-halfW + 5, -6, -4, halfH - 8, -4, halfH - 2, -halfW + 5, 0])
    .fill({ color: PALETTE.acVent })
    .stroke({ color: PALETTE.outline, width: 1.5 });

  // Mini digital display on right-front corner
  g.poly([4, -height + 16, 22, -height + 8, 22, -height + 17, 4, -height + 25])
    .fill({ color: PALETTE.outline });

  visualRoot.addChild(g);

  // Animated cool-blue louver flap along left exhaust vent
  const louver = new Graphics();
  louver
    .poly([-halfW + 6, -4, -5, halfH - 6, -5, halfH - 3, -halfW + 6, -1])
    .fill({ color: running ? PALETTE.cooling : 0x94a3b8 })
    .stroke({ color: PALETTE.outline, width: 1.2 });
  visualRoot.addChild(louver);

  // Power LED
  const powerLed = new Graphics();
  powerLed
    .circle(-halfW + 8, -height + 8, 3)
    .fill({ color: running ? PALETTE.cooling : PALETTE.ledOff })
    .stroke({ color: PALETTE.outline, width: 1.2 });
  visualRoot.addChild(powerLed);

  const tempLabel = new Text({
    text: running ? `${Math.round(roomTempC)}°` : 'OFF',
    style: new TextStyle({
      fontFamily: styles.smallMono.fontFamily,
      fontSize: 9.5,
      fontWeight: '700',
      fill: running ? PALETTE.coolingCold : PALETTE.ledOff,
    }),
  });
  tempLabel.anchor.set(0.5, 0.5);
  tempLabel.position.set(13, -height + 16);
  visualRoot.addChild(tempLabel);

  let alertBadge: Container | undefined;
  if (incidentKind !== null) {
    alertBadge = createIncidentBadge(incidentKind);
    alertBadge.position.set(-halfW + 4, -height - 12);
    visualRoot.addChild(alertBadge);
  }

  return {
    kind: 'ac',
    entityKey: unit.id,
    hardwareInstanceId: unit.id,
    gx,
    gy,
    zIndex: gx + gy + 0.05,
    container,
    visualRoot,
    hitBox: {
      x: pos.x - halfW - 6,
      y: pos.y - height - 12,
      w: (halfW + 6) * 2,
      h: height + halfH + 18,
    },
    packetAnchor: { x: pos.x, y: pos.y - 10 },
    fxOrigin: { x: pos.x - 14, y: pos.y + 4 },
    isOperational: running,
    loadRatio: running ? 1 : 0,
    hasIncident: incidentKind !== null && incidentKind !== 'awaiting_install',
    incidentKind,
    louver,
    blinkLeds: [powerLed],
    alertBadge,
  };
}

/**
 * 6. Isometric Industrial UPS / Battery Backup Module (hw_ups_basic).
 */
export function buildIsoUpsSprite(params: {
  readonly unit: HardwareInstance;
  readonly gx: number;
  readonly gy: number;
  readonly isSelected: boolean;
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  const { unit, gx, gy, isSelected, styles } = params;
  const pos = isoToScreen(gx, gy);
  const running = isUnitRunning(unit);
  const incidentKind = resolveIncidentVisualKind(unit);

  const container = new Container();
  container.position.set(pos.x, pos.y);
  container.zIndex = gx + gy;

  const visualRoot = new Container();
  container.addChild(visualRoot);

  const halfW = 27;
  const halfH = 13.5;
  const height = 46;

  const g = new Graphics();
  drawIsoShadow(g, halfW, halfH);
  if (isSelected) {
    drawIsoSelectionRing(g, halfW, halfH);
  }

  drawIsoBox({
    g,
    cx: 0,
    cy: 0,
    halfW,
    halfH,
    height,
    topColor: 0x3b3f4c,
    leftColor: 0x272a34,
    rightColor: 0x1b1e26,
    outlineColor: PALETTE.outline,
    strokeWidth: STROKE_HEAVY,
  });

  // Amber hazard accent bar along top-left edge
  g.moveTo(-halfW + 4, -height + 2)
    .lineTo(-2, -height + halfH - 2)
    .stroke({ color: PALETTE.power, width: 4 });

  // Lightning bolt on right face
  const bx = 13;
  const by = -22;
  g.circle(bx, by, 8.5)
    .fill({ color: PALETTE.rackInner })
    .stroke({ color: PALETTE.power, width: 1.8 });
  g.poly([bx + 1, by - 5, bx - 3.5, by + 0.5, bx, by + 0.5, bx - 1, by + 5, bx + 3.5, by - 0.5, bx + 0.4, by - 0.5])
    .fill({ color: PALETTE.power });

  visualRoot.addChild(g);

  // Pulsing segmented battery bar on left face
  const pulseBar = new Graphics();
  for (let i = 0; i < 4; i++) {
    const sx = -halfW + 6 + i * 5;
    const sy = -18 + i * 2.5;
    pulseBar
      .circle(sx, sy, 2.8)
      .fill({ color: i < 3 ? PALETTE.ledGreen : PALETTE.power });
  }
  pulseBar.visible = running;
  visualRoot.addChild(pulseBar);

  const label = new Text({
    text: 'UPS 2kVA',
    style: styles.smallMono,
  });
  label.anchor.set(0.5, 0);
  label.position.set(0, halfH + 2);
  visualRoot.addChild(label);

  let alertBadge: Container | undefined;
  if (incidentKind !== null) {
    alertBadge = createIncidentBadge(incidentKind);
    alertBadge.position.set(0, -height - 14);
    visualRoot.addChild(alertBadge);
  }

  return {
    kind: 'ups',
    entityKey: unit.id,
    hardwareInstanceId: unit.id,
    gx,
    gy,
    zIndex: gx + gy,
    container,
    visualRoot,
    hitBox: {
      x: pos.x - halfW - 6,
      y: pos.y - height - 12,
      w: (halfW + 6) * 2,
      h: height + halfH + 18,
    },
    packetAnchor: { x: pos.x, y: pos.y - 22 },
    fxOrigin: { x: pos.x, y: pos.y - height },
    isOperational: running,
    loadRatio: running ? 0.8 : 0,
    hasIncident: false,
    incidentKind,
    pulseBar,
    alertBadge,
  };
}

/**
 * 7. Isometric Pending Delivery Cargo Crate sitting on its target tile.
 */
export function buildIsoDeliveryCrateSprite(params: {
  readonly delivery: PendingDelivery;
  readonly gx: number;
  readonly gy: number;
  readonly isWallAc: boolean;
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  const { delivery, gx, gy, isWallAc, styles } = params;
  const elevation = isWallAc ? 52 : 0;
  const pos = isoToScreen(gx, gy, elevation);
  const pct = Math.max(
    0.05,
    Math.min(
      1,
      1 - delivery.remainingTicks / Math.max(1, delivery.totalDeliveryTicks),
    ),
  );

  const container = new Container();
  container.position.set(pos.x, pos.y);
  container.zIndex = gx + gy;

  const visualRoot = new Container();
  container.addChild(visualRoot);

  const halfW = 22;
  const halfH = 11;
  const height = 28;

  const g = new Graphics();
  if (!isWallAc) {
    drawIsoShadow(g, halfW, halfH);
  }

  drawIsoBox({
    g,
    cx: 0,
    cy: 0,
    halfW,
    halfH,
    height,
    topColor: 0xf59e0b,
    leftColor: PALETTE.crateLight,
    rightColor: PALETTE.crateWood,
    outlineColor: PALETTE.outline,
    strokeWidth: STROKE_CHUNKY,
  });

  // Diagonal plank straps
  g.moveTo(-halfW + 3, -height + 3)
    .lineTo(-2, halfH - 3)
    .moveTo(2, halfH - 3)
    .lineTo(halfW - 3, -height + 3)
    .stroke({ color: PALETTE.outline, width: 1.6, alpha: 0.45 });

  // Cyan progress bar floating cleanly below crate
  g.roundRect(-20, halfH + 3, 40, 6, 3)
    .fill({ color: PALETTE.rackInner })
    .stroke({ color: PALETTE.outline, width: 1.3 });
  g.roundRect(-19, halfH + 4, 38 * pct, 4, 2).fill({ color: PALETTE.compute });

  visualRoot.addChild(g);

  // Bobbing cyan drop arrow above crate
  const arrow = new Container();
  const ag = new Graphics();
  ag.poly([0, 7, -6, -2, -2.5, -2, -2.5, -8, 2.5, -8, 2.5, -2, 6, -2])
    .fill({ color: PALETTE.compute })
    .stroke({ color: PALETTE.outline, width: 1.8 });
  arrow.addChild(ag);
  arrow.position.set(0, -height - 14);
  visualRoot.addChild(arrow);

  const label = new Text({
    text: `${delivery.remainingTicks}t`,
    style: new TextStyle({
      fontFamily: styles.smallMono.fontFamily,
      fontSize: 9.5,
      fontWeight: '700',
      fill: 0xfef3c7,
    }),
  });
  label.anchor.set(0.5, 0);
  label.position.set(0, halfH + 10);
  visualRoot.addChild(label);

  return {
    kind: 'crate',
    entityKey: `delivery_${delivery.id}`,
    hardwareInstanceId: null,
    gx,
    gy,
    zIndex: gx + gy,
    container,
    visualRoot,
    hitBox: {
      x: pos.x - HALF_TILE_W * 0.6,
      y: pos.y - height - 10,
      w: HALF_TILE_W * 1.2,
      h: height + HALF_TILE_H + 16,
    },
    packetAnchor: pos,
    fxOrigin: { x: pos.x, y: pos.y - height },
    isOperational: false,
    loadRatio: pct,
    hasIncident: false,
    incidentKind: null,
    alertBadge: arrow,
  };
}
