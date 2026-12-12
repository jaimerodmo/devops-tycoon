import { Container, Graphics, Rectangle, Text, TextStyle } from 'pixi.js';
import { HARDWARE_BY_ID } from '../data/index.ts';
import type { HardwareInstance, PendingDelivery } from '../engine/index.ts';
import {
  getHardwareAccentColor,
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

export interface AnimatedMachineHandle {
  readonly kind:
    | 'tower'
    | 'rack1u'
    | 'rack2u'
    | 'switch'
    | 'ac'
    | 'ups'
    | 'firewall'
    | 'crate';
  readonly hardwareInstanceId: string | null;
  readonly container: Container;
  readonly center: { readonly x: number; readonly y: number };
  readonly anchorX: number;
  readonly isOperational: boolean;
  readonly loadRatio: number;
  readonly hasIncident: boolean;
  readonly incidentKind: IncidentVisualKind | null;
  readonly fanRotor?: Container;
  readonly louver?: Graphics;
  readonly scanBar?: Graphics;
  readonly scanBounds?: { readonly minX: number; readonly maxX: number };
  readonly shieldArc?: Graphics;
  readonly pulseBar?: Graphics;
  readonly blinkLeds?: readonly Graphics[];
  readonly alertBadge?: Container;
  readonly danglingCable?: Container;
  readonly fxOrigin?: { readonly x: number; readonly y: number };
}

export interface SpriteTextStyles {
  readonly label: TextStyle;
  readonly mono: TextStyle;
  readonly smallMono: TextStyle;
  readonly dangerMono: TextStyle;
}

const MIN_TOUCH_SIZE = 44;

function applyTouchHitArea(
  container: Container,
  w: number,
  h: number,
  onTap: () => void,
): void {
  const padX = Math.max(0, (MIN_TOUCH_SIZE - w) / 2);
  const padY = Math.max(0, (MIN_TOUCH_SIZE - h) / 2);
  container.eventMode = 'static';
  container.cursor = 'pointer';
  container.hitArea = new Rectangle(-padX, -padY, w + padX * 2, h + padY * 2);
  container.on('pointerdown', onTap);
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
 * Draws a chunky vector incident badge with bold #111827 outline (zero emoji font variance).
 */
function createIncidentBadge(kind: IncidentVisualKind): Container {
  const badge = new Container();
  const g = new Graphics();

  const bgColor =
    kind === 'awaiting_install' || kind === 'hung'
      ? PALETTE.power
      : PALETTE.danger;

  g.circle(0, 0, 12)
    .fill({ color: bgColor })
    .stroke({ color: PALETTE.outline, width: STROKE_CHUNKY });

  if (kind === 'disk_full') {
    // Mini cylinder icon
    g.ellipse(0, -4, 5.5, 2.2)
      .fill({ color: 0xf8fafc })
      .stroke({ color: PALETTE.outline, width: 1.4 });
    g.rect(-5.5, -4, 11, 8).fill({ color: 0xf8fafc });
    g.ellipse(0, 4, 5.5, 2.2)
      .fill({ color: 0xf8fafc })
      .stroke({ color: PALETTE.outline, width: 1.4 });
    g.moveTo(-5.5, -4)
      .lineTo(-5.5, 4)
      .moveTo(5.5, -4)
      .lineTo(5.5, 4)
      .stroke({ color: PALETTE.outline, width: 1.4 });
  } else if (kind === 'psu_burnout') {
    // Chunky lightning bolt
    g.poly([1, -7, -4.5, 0.5, 0, 0.5, -1.5, 7, 4.5, -1, 0.2, -1])
      .fill({ color: 0xfef08a })
      .stroke({ color: PALETTE.outline, width: 1.3 });
  } else if (kind === 'cable_unplugged') {
    // Disconnected plug cross
    g.moveTo(-4.5, -4.5)
      .lineTo(4.5, 4.5)
      .moveTo(4.5, -4.5)
      .lineTo(-4.5, 4.5)
      .stroke({ color: 0xf8fafc, width: 2.5 });
  } else if (kind === 'hung') {
    // Hourglass icon
    g.poly([-4.5, -5.5, 4.5, -5.5, 0, 0, 4.5, 5.5, -4.5, 5.5, 0, 0])
      .fill({ color: 0x111827 });
  } else if (kind === 'overheat') {
    // Flame / thermometer drop
    g.circle(0, 3.5, 3.8).fill({ color: 0xfef08a });
    g.roundRect(-2, -6.5, 4, 9, 2).fill({ color: 0xfef08a });
  } else {
    // Wrench / install icon
    g.roundRect(-2, -6, 4, 12, 1.5)
      .fill({ color: 0x111827 });
    g.circle(0, -5, 3.5).fill({ color: 0x111827 });
  }

  badge.addChild(g);
  return badge;
}

/**
 * Draws a swinging loose RJ45 patch cable when a unit suffers NETWORK_ISOLATED.
 */
function createDanglingCable(): Container {
  const cable = new Container();
  const g = new Graphics();

  g.moveTo(0, 0)
    .bezierCurveTo(6, 10, -4, 20, 2, 28)
    .stroke({ color: PALETTE.outline, width: 5.5 });
  g.moveTo(0, 0)
    .bezierCurveTo(6, 10, -4, 20, 2, 28)
    .stroke({ color: PALETTE.danger, width: 2.5 });

  // RJ45 connector tip
  g.roundRect(-2.5, 26, 9, 8, 2)
    .fill({ color: 0xf8fafc })
    .stroke({ color: PALETTE.outline, width: 1.8 });
  g.rect(0, 31, 4, 2.5).fill({ color: PALETTE.gold });

  cable.addChild(g);
  return cable;
}

/**
 * Draws selection corners around a selected hardware machine (zero hover dependency).
 */
function drawSelectionHalo(g: Graphics, w: number, h: number): void {
  const pad = 4;
  const corner = 10;
  g.roundRect(-pad, -pad, w + pad * 2, h + pad * 2, 9).stroke({
    color: PALETTE.selected,
    width: 2.5,
    alpha: 0.92,
  });

  // Chunky bright corner ticks
  g.moveTo(-pad, corner)
    .lineTo(-pad, -pad)
    .lineTo(corner, -pad)
    .moveTo(w + pad - corner, -pad)
    .lineTo(w + pad, -pad)
    .lineTo(w + pad, corner)
    .moveTo(-pad, h + pad - corner)
    .lineTo(-pad, h + pad)
    .lineTo(corner, h + pad)
    .moveTo(w + pad - corner, h + pad)
    .lineTo(w + pad, h + pad)
    .lineTo(w + pad, h + pad - corner)
    .stroke({ color: 0xe0f2fe, width: 2.5 });
}

/**
 * 1. Recycled PC Tower (hw_tower_recycled) — chunky floor-standing 4U PC chassis with rotating fan.
 */
export function buildTowerServerSprite(params: {
  readonly unit: HardwareInstance;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly isSelected: boolean;
  readonly hasIncident: boolean;
  readonly styles: SpriteTextStyles;
  readonly onSelect: () => void;
}): AnimatedMachineHandle {
  const { unit, x, y, w, h, isSelected, hasIncident, styles, onSelect } = params;
  const container = new Container();
  container.position.set(x, y);
  applyTouchHitArea(container, w, h, onSelect);

  const running = isUnitRunning(unit);
  const incidentKind = resolveIncidentVisualKind(unit);
  const g = new Graphics();

  if (isSelected) {
    drawSelectionHalo(g, w, h);
  }

  // Rubber tower feet
  g.roundRect(6, h - 5, 12, 6, 2)
    .fill({ color: PALETTE.outline });
  g.roundRect(w - 18, h - 5, 12, 6, 2)
    .fill({ color: PALETTE.outline });

  // Main chunky tower body
  g.roundRect(0, 0, w, h - 3, 8)
    .fill({ color: PALETTE.towerBody })
    .stroke({
      color: hasIncident ? PALETTE.danger : PALETTE.outline,
      width: STROKE_HEAVY,
    });

  // Top & left metallic highlight bevel
  g.roundRect(3, 3, w - 6, 8, 4).fill({ color: 0x64748b, alpha: 0.45 });
  g.roundRect(3, 3, 5, h - 10, 3).fill({ color: PALETTE.compute, alpha: 0.85 });

  // Optical 5.25" drive bay + floppy slot
  const bayX = 12;
  const bayW = w - 20;
  g.roundRect(bayX, 11, bayW, 13, 3)
    .fill({ color: PALETTE.towerBezel })
    .stroke({ color: PALETTE.outline, width: 1.8 });
  g.roundRect(bayX + 4, 15, bayW - 18, 4, 1.5).fill({ color: 0x475569 });
  g.circle(bayX + bayW - 7, 17, 2.2).fill({ color: PALETTE.ledGreen });

  // Second drive bay / disk fill bar
  const barY = 29;
  g.roundRect(bayX, barY, bayW, 9, 3)
    .fill({ color: PALETTE.rackInner })
    .stroke({ color: PALETTE.outline, width: 1.6 });

  const diskPct = Math.max(0.05, Math.min(1, unit.diskUsedRatio));
  const diskColor =
    unit.diskUsedRatio >= 0.85 ? PALETTE.danger : PALETTE.compute;
  g.roundRect(bayX + 2, barY + 2, (bayW - 4) * diskPct, 5, 1.5).fill({
    color: diskColor,
  });

  // Chunky power button + status LED strip
  const midY = Math.min(h - 46, 48);
  g.circle(bayX + 7, midY, 5)
    .fill({ color: running ? PALETTE.ledGreen : PALETTE.ledOff })
    .stroke({ color: PALETTE.outline, width: 1.8 });

  // Lower circular intake fan housing
  const fanRadius = Math.max(12, Math.min(18, Math.floor((w - 24) / 2.2)));
  const fanCx = Math.round(w / 2 + 2);
  const fanCy = Math.round(h - fanRadius - 14);
  g.circle(fanCx, fanCy, fanRadius + 2)
    .fill({ color: PALETTE.rackInner })
    .stroke({ color: PALETTE.outline, width: 2.2 });

  // Caution stripe overlay if awaiting install
  if (unit.status === 'AWAITING_INSTALL') {
    g.roundRect(2, 2, w - 4, h - 7, 6).fill({
      color: PALETTE.power,
      alpha: 0.16,
    });
  }

  container.addChild(g);

  // Rotating fan blades (animated via fanRotor.rotation in ticker!)
  const fanRotor = new Container();
  fanRotor.position.set(fanCx, fanCy);
  const blades = new Graphics();
  const bladeLen = fanRadius - 2;
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const px = -dy * 3.2;
    const py = dx * 3.2;
    blades
      .poly([
        0,
        0,
        dx * bladeLen + px,
        dy * bladeLen + py,
        dx * bladeLen - px * 0.4,
        dy * bladeLen - py * 0.4,
      ])
      .fill({ color: running ? PALETTE.compute : 0x64748b, alpha: 0.9 })
      .stroke({ color: PALETTE.outline, width: 1.2 });
  }
  blades
    .circle(0, 0, 3.6)
    .fill({ color: PALETTE.chassisLight })
    .stroke({ color: PALETTE.outline, width: 1.4 });
  fanRotor.addChild(blades);
  container.addChild(fanRotor);

  // Protective fan grill crossbars over rotor
  const grill = new Graphics();
  grill
    .circle(fanCx, fanCy, fanRadius * 0.58)
    .stroke({ color: PALETTE.outline, width: 1.2, alpha: 0.7 });
  grill
    .moveTo(fanCx - fanRadius, fanCy)
    .lineTo(fanCx + fanRadius, fanCy)
    .moveTo(fanCx, fanCy - fanRadius)
    .lineTo(fanCx, fanCy + fanRadius)
    .stroke({ color: PALETTE.outline, width: 1.2, alpha: 0.55 });
  container.addChild(grill);

  // 4 animated status LEDs
  const leds = getLedColors(unit, hasIncident);
  const blinkLeds: Graphics[] = [];
  const ledStartX = bayX + 18;
  for (let i = 0; i < leds.length; i++) {
    const lx = ledStartX + i * 9;
    if (lx > w - 8) break;
    const led = new Graphics();
    led
      .circle(lx, midY, 2.8)
      .fill({ color: leds[i] })
      .stroke({ color: PALETTE.outline, width: 1 });
    container.addChild(led);
    blinkLeds.push(led);
  }

  // Compact RPS tag below fan / top badge
  const tag = new Text({
    text: `${unit.servedRps.toFixed(0)}/${unit.effectiveRps.toFixed(0)}`,
    style: hasIncident ? styles.dangerMono : styles.smallMono,
  });
  tag.position.set(10, Math.max(midY + 8, fanCy - fanRadius - 14));
  container.addChild(tag);

  let alertBadge: Container | undefined;
  let danglingCable: Container | undefined;
  if (incidentKind !== null) {
    alertBadge = createIncidentBadge(incidentKind);
    alertBadge.position.set(w - 8, 8);
    container.addChild(alertBadge);

    if (incidentKind === 'cable_unplugged') {
      danglingCable = createDanglingCable();
      danglingCable.position.set(w - 4, h * 0.45);
      container.addChild(danglingCable);
    }
  }

  return {
    kind: 'tower',
    hardwareInstanceId: unit.id,
    container,
    center: { x: x + w / 2, y: y + h / 2 },
    anchorX: x + w / 2,
    isOperational: running,
    loadRatio: unit.cpuLoadRatio,
    hasIncident,
    incidentKind,
    fanRotor,
    blinkLeds,
    alertBadge,
    danglingCable,
    fxOrigin: { x: x + w / 2, y: y + 10 },
  };
}

/**
 * 2. Rack 1U Standard & 3. Rack 2U Enterprise blades inside the industrial 12U rack.
 */
export function buildRackServerSprite(params: {
  readonly unit: HardwareInstance;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly isSelected: boolean;
  readonly hasIncident: boolean;
  readonly styles: SpriteTextStyles;
  readonly onSelect: () => void;
}): AnimatedMachineHandle {
  const { unit, x, y, w, h, isSelected, hasIncident, styles, onSelect } = params;
  const isEnterprise = unit.hardwareId === 'hw_rack_2u_ent';
  const running = isUnitRunning(unit);
  const incidentKind = resolveIncidentVisualKind(unit);

  const container = new Container();
  container.position.set(x, y);
  applyTouchHitArea(container, w, h, onSelect);

  const g = new Graphics();
  if (isSelected) {
    drawSelectionHalo(g, w, h);
  }

  // Rack mounting ears (left & right)
  g.roundRect(-5, 4, 6, h - 8, 2)
    .fill({ color: PALETTE.chassisLight })
    .stroke({ color: PALETTE.outline, width: 1.8 });
  g.roundRect(w - 1, 4, 6, h - 8, 2)
    .fill({ color: PALETTE.chassisLight })
    .stroke({ color: PALETTE.outline, width: 1.8 });

  // Main blade chassis
  g.roundRect(0, 0, w, h, 6)
    .fill({
      color: isEnterprise ? PALETTE.chassisEnterprise : PALETTE.chassisDark,
    })
    .stroke({
      color: hasIncident ? PALETTE.danger : PALETTE.outline,
      width: isEnterprise ? STROKE_HEAVY : STROKE_CHUNKY,
    });

  // Top glossy bezel strip
  g.roundRect(3, 2.5, w - 6, 4, 2).fill({
    color: isEnterprise ? PALETTE.gold : PALETTE.compute,
    alpha: isEnterprise ? 0.55 : 0.25,
  });

  // Left accent bar
  g.roundRect(3, 3, 5, h - 6, 2.5).fill({
    color: isEnterprise ? PALETTE.gold : getHardwareAccentColor(unit.category),
  });

  if (unit.status === 'AWAITING_INSTALL') {
    g.roundRect(2, 2, w - 4, h - 4, 5).fill({
      color: PALETTE.power,
      alpha: 0.16,
    });
  }

  const blinkLeds: Graphics[] = [];
  const pendingDriveLeds: Graphics[] = [];

  if (isEnterprise) {
    // 4 chunky hot-swap RAID-1 drive caddies on the right half
    const bayCount = 4;
    const bayAreaW = Math.min(110, Math.max(76, Math.floor(w * 0.38)));
    const bayStartX = w - bayAreaW - 8;
    const bayGap = 4;
    const bayW = Math.floor((bayAreaW - bayGap * (bayCount - 1)) / bayCount);
    const bayH = Math.max(16, h - 22);
    const bayY = Math.round((h - bayH) / 2);

    for (let i = 0; i < bayCount; i++) {
      const bx = bayStartX + i * (bayW + bayGap);
      g.roundRect(bx, bayY, bayW, bayH, 3)
        .fill({ color: PALETTE.rackInner })
        .stroke({ color: PALETTE.outline, width: 1.6 });
      // Caddy handle bar
      g.roundRect(bx + 2, bayY + bayH - 5, bayW - 4, 3, 1).fill({
        color: PALETTE.chassisLight,
      });

      const driveLed = new Graphics();
      driveLed
        .circle(bx + bayW / 2, bayY + 5, 2.2)
        .fill({ color: running ? PALETTE.networkBright : PALETTE.ledOff });
      pendingDriveLeds.push(driveLed);
      blinkLeds.push(driveLed);
    }
  } else {
    // Rack 1U honeycomb ventilation slots on the right
    const ventW = Math.min(62, Math.max(46, Math.floor(w * 0.24)));
    const ventX = w - ventW - 10;
    const rows = h >= 50 ? 3 : 2;
    for (let r = 0; r < rows; r++) {
      const vy = 9 + r * 7;
      g.roundRect(ventX, vy, ventW, 3.5, 1.5).fill({ color: PALETTE.rackInner });
    }
  }

  // CPU load progress track at bottom-left
  const barX = 14;
  const barW = Math.max(60, Math.min(126, w - (isEnterprise ? 140 : 95)));
  const barY = h - 10;
  g.roundRect(barX, barY, barW, 5, 2)
    .fill({ color: PALETTE.rackInner })
    .stroke({ color: PALETTE.outline, width: 1 });

  container.addChild(g);
  for (const driveLed of pendingDriveLeds) {
    container.addChild(driveLed);
  }

  // Animated CPU load bar fill (scaled smoothly in ticker!)
  const pulseBar = new Graphics();
  const loadPct = running ? Math.max(0.08, Math.min(1, unit.cpuLoadRatio)) : 0;
  const loadColor =
    unit.cpuLoadRatio >= 0.9
      ? PALETTE.power
      : isEnterprise
        ? PALETTE.gold
        : PALETTE.compute;
  pulseBar.roundRect(0, 0, Math.max(4, (barW - 2) * loadPct), 3, 1.5).fill({
    color: loadColor,
  });
  pulseBar.position.set(barX + 1, barY + 1);
  pulseBar.visible = running;
  container.addChild(pulseBar);

  // 4 live status LEDs (PWR, CPU, DISK, NET)
  const leds = getLedColors(unit, hasIncident);
  const ledStartX = w - 58;
  const ledY = h - 9;
  for (let i = 0; i < leds.length; i++) {
    const led = new Graphics();
    led
      .circle(ledStartX + i * 12, ledY, 3)
      .fill({ color: leds[i] })
      .stroke({ color: PALETTE.outline, width: 1 });
    container.addChild(led);
    blinkLeds.push(led);
  }

  // Hostname + concise telemetry
  const nameText = new Text({
    text: isEnterprise ? `${unit.hostname} [2U]` : unit.hostname,
    style: styles.label,
  });
  nameText.position.set(14, 6);
  container.addChild(nameText);

  const subText = new Text({
    text: hasIncident
      ? `⚠ ${unit.status}`
      : `${unit.servedRps.toFixed(0)}/${unit.effectiveRps.toFixed(0)} rps · D:${Math.round(unit.diskUsedRatio * 100)}%`,
    style: hasIncident ? styles.dangerMono : styles.mono,
  });
  subText.position.set(14, 22);
  container.addChild(subText);

  let alertBadge: Container | undefined;
  let danglingCable: Container | undefined;
  if (incidentKind !== null) {
    alertBadge = createIncidentBadge(incidentKind);
    alertBadge.position.set(w - 10, 10);
    container.addChild(alertBadge);

    if (incidentKind === 'cable_unplugged') {
      danglingCable = createDanglingCable();
      danglingCable.position.set(14, h - 4);
      container.addChild(danglingCable);
    }
  }

  return {
    kind: isEnterprise ? 'rack2u' : 'rack1u',
    hardwareInstanceId: unit.id,
    container,
    center: { x: x + w / 2, y: y + h / 2 },
    anchorX: x + w / 2,
    isOperational: running,
    loadRatio: unit.cpuLoadRatio,
    hasIncident,
    incidentKind,
    pulseBar,
    blinkLeds,
    alertBadge,
    danglingCable,
    fxOrigin: { x: x + w * 0.72, y: y + h / 2 },
  };
}

/**
 * 4. Network Switches (hw_switch_basic / hw_switch_gigabit) with animated RJ45 port bank.
 */
export function buildSwitchSprite(params: {
  readonly unit: HardwareInstance;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly routedRps: number;
  readonly maxRps: number;
  readonly isSelected: boolean;
  readonly hasIncident: boolean;
  readonly styles: SpriteTextStyles;
  readonly onSelect: () => void;
}): AnimatedMachineHandle {
  const {
    unit,
    x,
    y,
    w,
    h,
    routedRps,
    maxRps,
    isSelected,
    hasIncident,
    styles,
    onSelect,
  } = params;
  const isGigabit = unit.hardwareId === 'hw_switch_gigabit';
  const running = isUnitRunning(unit);
  const incidentKind = resolveIncidentVisualKind(unit);

  const container = new Container();
  container.position.set(x, y);
  applyTouchHitArea(container, w, h, onSelect);

  const g = new Graphics();
  if (isSelected) {
    drawSelectionHalo(g, w, h);
  }

  // Chassis
  g.roundRect(0, 0, w, h, 6)
    .fill({ color: isGigabit ? 0x162936 : PALETTE.chassisDark })
    .stroke({
      color: hasIncident ? PALETTE.danger : PALETTE.outline,
      width: STROKE_CHUNKY,
    });

  // Emerald / Cyan top faceband
  g.roundRect(3, 3, 5, h - 6, 2.5).fill({
    color: isGigabit ? PALETTE.networkBright : PALETTE.network,
  });

  // RJ45 port block on the right
  const portCount = isGigabit ? 8 : 6;
  const portW = 7;
  const portGap = 3;
  const bankW = portCount * portW + (portCount - 1) * portGap + 8;
  const bankX = w - bankW - 8;
  const bankY = Math.round((h - 16) / 2);

  g.roundRect(bankX, bankY, bankW, 16, 3)
    .fill({ color: PALETTE.rackInner })
    .stroke({ color: PALETTE.outline, width: 1.5 });

  const blinkLeds: Graphics[] = [];
  for (let i = 0; i < portCount; i++) {
    const px = bankX + 4 + i * (portW + portGap);
    g.rect(px, bankY + 6, portW, 7).fill({ color: 0x334155 });
  }

  container.addChild(g);

  for (let i = 0; i < portCount; i++) {
    const px = bankX + 4 + i * (portW + portGap);
    const portLed = new Graphics();
    portLed
      .circle(px + portW / 2, bankY + 3, 1.8)
      .fill({
        color: running
          ? isGigabit
            ? PALETTE.networkBright
            : PALETTE.ledGreen
          : PALETTE.ledOff,
      });
    container.addChild(portLed);
    blinkLeds.push(portLed);
  }

  const nameText = new Text({
    text: isGigabit ? `${unit.hostname} · GbE` : unit.hostname,
    style: styles.label,
  });
  nameText.position.set(14, 6);
  container.addChild(nameText);

  const subText = new Text({
    text: hasIncident
      ? `⚠ ${unit.status}`
      : `SW ${Math.round(routedRps)}/${maxRps} rps`,
    style: hasIncident ? styles.dangerMono : styles.mono,
  });
  subText.position.set(14, 23);
  container.addChild(subText);

  let alertBadge: Container | undefined;
  let danglingCable: Container | undefined;
  if (incidentKind !== null) {
    alertBadge = createIncidentBadge(incidentKind);
    alertBadge.position.set(w - 10, 10);
    container.addChild(alertBadge);
    if (incidentKind === 'cable_unplugged') {
      danglingCable = createDanglingCable();
      danglingCable.position.set(bankX + 6, bankY + 14);
      container.addChild(danglingCable);
    }
  }

  return {
    kind: 'switch',
    hardwareInstanceId: unit.id,
    container,
    center: { x: x + w / 2, y: y + h / 2 },
    anchorX: x + w / 2,
    isOperational: running,
    loadRatio: maxRps > 0 ? Math.min(1, routedRps / maxRps) : 0,
    hasIncident,
    incidentKind,
    blinkLeds,
    alertBadge,
    danglingCable,
  };
}

/**
 * 5. Physical Edge Firewall / Fiber Ingress Gateway with animated scanner bar & active shield barrier.
 */
export function buildFirewallGatewaySprite(params: {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly incomingRps: number;
  readonly networkDroppedRps: number;
  readonly rateLimitActive: boolean;
  readonly isGigabitUpgraded: boolean;
  readonly hasTrafficSpike: boolean;
  readonly styles: SpriteTextStyles;
  readonly onTap: () => void;
}): AnimatedMachineHandle {
  const {
    x,
    y,
    w,
    h,
    incomingRps,
    networkDroppedRps,
    rateLimitActive,
    isGigabitUpgraded,
    hasTrafficSpike,
    styles,
    onTap,
  } = params;

  const container = new Container();
  container.position.set(x, y);
  applyTouchHitArea(container, w, h, onTap);

  const isAlert = networkDroppedRps > 0.1 || hasTrafficSpike;
  const g = new Graphics();

  // Armored gateway mounting bracket + fiber conduit pipe from left edge
  g.rect(-14, h * 0.42, 16, 12)
    .fill({ color: PALETTE.chassisMid })
    .stroke({ color: PALETTE.outline, width: 2 });

  // Main chunky Firewall box
  g.roundRect(0, 0, w, h, 9)
    .fill({ color: 0x162234 })
    .stroke({
      color: rateLimitActive
        ? PALETTE.power
        : isAlert
          ? PALETTE.danger
          : PALETTE.outline,
      width: STROKE_HEAVY,
    });

  // Top metallic trim
  g.roundRect(3, 3, w - 6, 5, 2.5).fill({
    color: rateLimitActive
      ? PALETTE.power
      : isGigabitUpgraded
        ? PALETTE.networkBright
        : PALETTE.compute,
    alpha: 0.75,
  });

  // Scanner window screen
  const screenX = 32;
  const screenY = 13;
  const screenW = Math.max(30, w - 40);
  const screenH = Math.max(18, h - 34);
  g.roundRect(screenX, screenY, screenW, screenH, 4)
    .fill({ color: PALETTE.rackInner })
    .stroke({ color: PALETTE.outline, width: 1.8 });

  // Chunky vector Shield emblem on left of appliance
  const sx = 17;
  const sy = Math.round(h * 0.46);
  g.poly([sx, sy - 11, sx + 9, sy - 7, sx + 8, sy + 4, sx, sy + 11, sx - 8, sy + 4, sx - 9, sy - 7])
    .fill({
      color: rateLimitActive
        ? PALETTE.power
        : isGigabitUpgraded
          ? PALETTE.network
          : PALETTE.compute,
    })
    .stroke({ color: PALETTE.outline, width: 2 });
  // Inner shield highlight
  g.poly([sx, sy - 6, sx + 4, sy - 4, sx + 3.5, sy + 2, sx, sy + 6])
    .fill({ color: 0xf8fafc, alpha: 0.45 });

  container.addChild(g);

  // Sweeping packet-inspection laser scanner bar (animated in ticker!)
  const scanBar = new Graphics();
  scanBar
    .roundRect(0, 0, 4, screenH - 4, 2)
    .fill({
      color: rateLimitActive
        ? PALETTE.power
        : isAlert
          ? PALETTE.danger
          : PALETTE.networkBright,
    });
  scanBar.position.set(screenX + 3, screenY + 2);
  container.addChild(scanBar);

  // Protective energy shield arc on the right edge (bright when rate-limiting or defending spike!)
  const shieldArc = new Graphics();
  shieldArc
    .moveTo(w + 4, 6)
    .quadraticCurveTo(w + 14, h / 2, w + 4, h - 6)
    .stroke({
      color: rateLimitActive ? PALETTE.power : PALETTE.networkBright,
      width: rateLimitActive ? 4 : 2.5,
      alpha: rateLimitActive ? 0.9 : 0.4,
    });
  container.addChild(shieldArc);

  // Status LEDs
  const blinkLeds: Graphics[] = [];
  for (let i = 0; i < 3; i++) {
    const led = new Graphics();
    const color =
      i === 0
        ? PALETTE.ledGreen
        : i === 1
          ? rateLimitActive
            ? PALETTE.power
            : PALETTE.compute
          : isAlert
            ? PALETTE.danger
            : PALETTE.ledGreen;
    led
      .circle(10 + i * 9, h - 9, 2.5)
      .fill({ color })
      .stroke({ color: PALETTE.outline, width: 1 });
    container.addChild(led);
    blinkLeds.push(led);
  }

  const label = new Text({
    text: rateLimitActive
      ? 'FW · LIMIT'
      : `FW · ${incomingRps.toFixed(0)} rps`,
    style: isAlert ? styles.dangerMono : styles.smallMono,
  });
  label.position.set(screenX, h - 16);
  container.addChild(label);

  return {
    kind: 'firewall',
    hardwareInstanceId: null,
    container,
    center: { x: x + w, y: y + h / 2 },
    anchorX: x + w / 2,
    isOperational: true,
    loadRatio: Math.min(1, incomingRps / 250),
    hasIncident: isAlert,
    incidentKind: null,
    scanBar,
    scanBounds: { minX: screenX + 3, maxX: screenX + screenW - 7 },
    shieldArc,
    blinkLeds,
    fxOrigin: { x: x + w + 6, y: y + h / 2 },
  };
}

/**
 * 6. Physical Wall-Mounted Split A/C Unit (hw_cooling_ac_basic) with oscillating louver & cold airflow.
 */
export function buildAcUnitSprite(params: {
  readonly unit: HardwareInstance;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly roomTempC: number;
  readonly isSelected: boolean;
  readonly styles: SpriteTextStyles;
  readonly onSelect: () => void;
}): AnimatedMachineHandle {
  const { unit, x, y, w, h, roomTempC, isSelected, styles, onSelect } = params;
  const running = isUnitRunning(unit);
  const incidentKind = resolveIncidentVisualKind(unit);

  const container = new Container();
  container.position.set(x, y);
  applyTouchHitArea(container, w, h, onSelect);

  const g = new Graphics();
  if (isSelected) {
    drawSelectionHalo(g, w, h);
  }

  // Wall mount shadow
  g.roundRect(3, 5, w, h - 2, 10).fill({ color: PALETTE.outline, alpha: 0.45 });

  // Chunky white/cool-slate split A/C casing
  g.roundRect(0, 0, w, h - 4, 10)
    .fill({ color: PALETTE.acBody })
    .stroke({ color: PALETTE.outline, width: STROKE_HEAVY });

  // Lower sculpted shading band
  g.roundRect(3, h - 22, w - 6, 15, 5).fill({ color: PALETTE.acShade });

  // Top intake vents
  for (let i = 0; i < 4; i++) {
    const vx = 10 + i * ((w - 58) / 4);
    g.roundRect(vx, 6, 12, 3, 1.5).fill({ color: 0x94a3b8 });
  }

  // Digital temperature LED panel on right face
  const dispW = 36;
  const dispX = w - dispW - 8;
  g.roundRect(dispX, 8, dispW, 16, 4)
    .fill({ color: PALETTE.outline });

  // Bottom dark exhaust vent slot
  g.roundRect(8, h - 14, w - 16, 8, 3)
    .fill({ color: PALETTE.acVent })
    .stroke({ color: PALETTE.outline, width: 1.6 });

  if (unit.status === 'AWAITING_INSTALL') {
    g.roundRect(2, 2, w - 4, h - 8, 8).fill({
      color: PALETTE.power,
      alpha: 0.25,
    });
  }

  container.addChild(g);

  // Oscillating bottom louver flap (animated smoothly in ticker!)
  const louver = new Graphics();
  louver
    .roundRect(0, 0, w - 20, 4.5, 2)
    .fill({ color: running ? PALETTE.cooling : 0x94a3b8 })
    .stroke({ color: PALETTE.outline, width: 1.4 });
  louver.position.set(10, h - 11);
  container.addChild(louver);

  // Power LED
  const powerLed = new Graphics();
  powerLed
    .circle(14, 16, 3.2)
    .fill({ color: running ? PALETTE.cooling : PALETTE.ledOff })
    .stroke({ color: PALETTE.outline, width: 1.2 });
  container.addChild(powerLed);

  // Digital temp readout inside A/C bezel
  const tempLabel = new Text({
    text: running ? `${Math.round(roomTempC)}°` : 'OFF',
    style: new TextStyle({
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: 10,
      fontWeight: '700',
      fill: running ? PALETTE.coolingCold : PALETTE.ledOff,
    }),
  });
  tempLabel.position.set(dispX + 5, 10);
  container.addChild(tempLabel);

  const awaitingInstall = unit.status === 'AWAITING_INSTALL';
  const tagText =
    w < 130
      ? awaitingInstall
        ? 'INSTALAR'
        : 'A/C'
      : awaitingInstall
        ? 'INSTALAR A/C'
        : 'SPLIT A/C';
  const tag = new Text({
    text: tagText,
    style: styles.smallMono,
  });
  tag.position.set(21, 10);
  container.addChild(tag);

  let alertBadge: Container | undefined;
  if (incidentKind !== null) {
    alertBadge = createIncidentBadge(incidentKind);
    alertBadge.position.set(10, -2);
    container.addChild(alertBadge);
  }

  return {
    kind: 'ac',
    hardwareInstanceId: unit.id,
    container,
    center: { x: x + w / 2, y: y + h / 2 },
    anchorX: x + w / 2,
    isOperational: running,
    loadRatio: running ? 1 : 0,
    hasIncident: incidentKind !== null && incidentKind !== 'awaiting_install',
    incidentKind,
    louver,
    blinkLeds: [powerLed],
    alertBadge,
    fxOrigin: { x: x + w / 2, y: y + h - 4 },
  };
}

/**
 * 7. Rack-bottom SAI / UPS 2000VA (hw_ups_basic) with hazard stripes & animated charge pulse.
 */
export function buildUpsSprite(params: {
  readonly unit: HardwareInstance;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly isSelected: boolean;
  readonly styles: SpriteTextStyles;
  readonly onSelect: () => void;
}): AnimatedMachineHandle {
  const { unit, x, y, w, h, isSelected, styles, onSelect } = params;
  const running = isUnitRunning(unit);
  const incidentKind = resolveIncidentVisualKind(unit);

  const container = new Container();
  container.position.set(x, y);
  applyTouchHitArea(container, w, h, onSelect);

  const g = new Graphics();
  if (isSelected) {
    drawSelectionHalo(g, w, h);
  }

  // Heavy industrial UPS casing
  g.roundRect(0, 0, w, h, 7)
    .fill({ color: 0x262933 })
    .stroke({ color: PALETTE.outline, width: STROKE_HEAVY });

  // Left amber hazard stripe
  g.roundRect(3, 3, 7, h - 6, 3).fill({ color: PALETTE.power });

  // Lightning bolt badge
  const bx = 22;
  const by = Math.round(h / 2);
  g.circle(bx, by, 10)
    .fill({ color: PALETTE.rackInner })
    .stroke({ color: PALETTE.power, width: 1.8 });
  g.poly([bx + 1, by - 6, bx - 4, by + 0.5, bx, by + 0.5, bx - 1, by + 6, bx + 4, by - 0.5, bx + 0.5, by - 0.5])
    .fill({ color: PALETTE.power });

  // Segmented battery charge display on right
  const meterW = Math.min(86, Math.max(58, Math.floor(w * 0.34)));
  const meterX = w - meterW - 10;
  const meterY = Math.round((h - 14) / 2);
  g.roundRect(meterX, meterY, meterW, 14, 4)
    .fill({ color: PALETTE.rackInner })
    .stroke({ color: PALETTE.outline, width: 1.6 });

  container.addChild(g);

  // Animated battery charge segments
  const pulseBar = new Graphics();
  const segCount = 5;
  const segW = Math.floor((meterW - 14) / segCount);
  for (let i = 0; i < segCount; i++) {
    pulseBar
      .roundRect(i * (segW + 2), 0, segW, 8, 1.5)
      .fill({ color: i < 4 ? PALETTE.ledGreen : PALETTE.power });
  }
  pulseBar.position.set(meterX + 4, meterY + 3);
  pulseBar.visible = running;
  container.addChild(pulseBar);

  const nameText = new Text({
    text: `${unit.hostname} · UPS`,
    style: styles.label,
  });
  nameText.position.set(38, 7);
  container.addChild(nameText);

  const subText = new Text({
    text: running ? '2000VA · SURGE GUARD' : unit.status,
    style: styles.mono,
  });
  subText.position.set(38, 24);
  container.addChild(subText);

  let alertBadge: Container | undefined;
  if (incidentKind !== null) {
    alertBadge = createIncidentBadge(incidentKind);
    alertBadge.position.set(w - 10, 10);
    container.addChild(alertBadge);
  }

  return {
    kind: 'ups',
    hardwareInstanceId: unit.id,
    container,
    center: { x: x + w / 2, y: y + h / 2 },
    anchorX: x + w / 2,
    isOperational: running,
    loadRatio: running ? 0.8 : 0,
    hasIncident: false,
    incidentKind,
    pulseBar,
    alertBadge,
  };
}

/**
 * 8. Pending Hardware Delivery Shipping Crate (with progress bar & bouncing arrow).
 */
export function buildDeliveryCrateSprite(params: {
  readonly delivery: PendingDelivery;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly styles: SpriteTextStyles;
}): AnimatedMachineHandle {
  const { delivery, x, y, w, h, styles } = params;
  const item = HARDWARE_BY_ID[delivery.hardwareId];
  const pct = Math.max(
    0.05,
    Math.min(
      1,
      1 - delivery.remainingTicks / Math.max(1, delivery.totalDeliveryTicks),
    ),
  );

  const container = new Container();
  container.position.set(x, y);

  const g = new Graphics();
  // Chunky industrial cargo crate
  g.roundRect(0, 0, w, h, 7)
    .fill({ color: PALETTE.crateWood, alpha: 0.88 })
    .stroke({ color: PALETTE.outline, width: STROKE_CHUNKY });

  // Inner wooden crate frame + diagonal brace
  g.roundRect(4, 4, w - 8, h - 8, 4)
    .fill({ color: PALETTE.crateLight, alpha: 0.4 })
    .stroke({ color: PALETTE.outline, width: 1.5 });
  g.moveTo(6, 6)
    .lineTo(w - 6, h - 6)
    .stroke({ color: PALETTE.outline, width: 1.6, alpha: 0.35 });

  // Progress bar at bottom
  g.roundRect(8, h - 12, w - 16, 6, 3)
    .fill({ color: PALETTE.rackInner })
    .stroke({ color: PALETTE.outline, width: 1.2 });
  g.roundRect(9, h - 11, (w - 18) * pct, 4, 2).fill({ color: PALETTE.compute });

  container.addChild(g);

  const shortNameById: Record<PendingDelivery['hardwareId'], string> = {
    hw_tower_recycled: 'Torre 4U',
    hw_rack_1u: 'Rack 1U',
    hw_rack_2u_ent: 'Rack 2U',
    hw_switch_basic: 'Switch',
    hw_switch_gigabit: 'Sw GbE',
    hw_cooling_ac_basic: 'Split A/C',
    hw_ups_basic: 'UPS 2kVA',
  };
  const shortName = shortNameById[delivery.hardwareId] ?? item.name.slice(0, 8);
  const crateText =
    w < 105
      ? `${shortName.slice(0, 6)} ${delivery.remainingTicks}t`
      : `${shortName} (${delivery.remainingTicks}t)`;

  const label = new Text({
    text: crateText,
    style: new TextStyle({
      fontFamily: styles.smallMono.fontFamily,
      fontSize: w < 105 ? 9 : 10,
      fontWeight: '700',
      fill: 0xfef3c7,
    }),
  });
  label.position.set(7, 7);
  container.addChild(label);

  // Small bobbing arrow badge cleanly on right side
  const arrow = new Container();
  const ag = new Graphics();
  ag.poly([0, 5, -4.5, -1.5, -1.8, -1.5, -1.8, -5, 1.8, -5, 1.8, -1.5, 4.5, -1.5])
    .fill({ color: PALETTE.compute })
    .stroke({ color: PALETTE.outline, width: 1.4 });
  arrow.addChild(ag);
  arrow.position.set(w - 11, 13);
  container.addChild(arrow);

  return {
    kind: 'crate',
    hardwareInstanceId: null,
    container,
    center: { x: x + w / 2, y: y + h / 2 },
    anchorX: x + w / 2,
    isOperational: false,
    loadRatio: pct,
    hasIncident: false,
    incidentKind: null,
    alertBadge: arrow,
  };
}
