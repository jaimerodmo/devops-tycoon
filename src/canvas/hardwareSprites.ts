import { Container, Graphics, Text } from 'pixi.js';
import type { TextStyle } from 'pixi.js';
import { HARDWARE_BY_ID } from '../data/index.ts';
import type { OverclockTier } from '../data/index.ts';
import { getEffectiveOverclockTier } from '../engine/index.ts';
import type {
  HardwareInstance,
  PendingDelivery,
  RackCabinetInstance,
} from '../engine/index.ts';
import {
  drawIsoBox,
  drawIsoDiamond,
  HALF_TILE_W,
  isoToScreen,
  RACK_CABINET_HEIGHT,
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

export interface OcPulseLed {
  readonly graphic: Graphics;
  readonly tier: 1 | 2;
  readonly phaseOffset: number;
}

export interface OcHeatOrigin {
  readonly x: number;
  readonly y: number;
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
  readonly turboMode?: boolean;
  readonly louver?: Graphics;
  readonly scanBar?: Graphics;
  readonly scanBaseX?: number;
  readonly shieldArc?: Graphics;
  readonly pulseBar?: Graphics;
  readonly blinkLeds?: readonly Graphics[];
  readonly alertBadge?: Container;
  readonly danglingCable?: Container;
  readonly monitorGlow?: Graphics;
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

/**
 * Chunky vector incident badge with bold #0f172a outline.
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
  g.circle(0, 0, 13.5)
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

/**
 * Soft two-layer projected ground shadow (directional cast shadow + tight contact AO)
 * so every machine visibly sits on and pops above the bright raised technical floor.
 */
function drawProjectedIsoShadow(
  g: Graphics,
  halfW: number,
  halfH: number,
  castReach = 10,
): void {
  // Soft directional drop shadow projected down-right from upper-left room lighting
  drawIsoDiamond(
    g,
    castReach,
    castReach * 0.52,
    halfW + 5,
    halfH + 3,
  ).fill({ color: PALETTE.outline, alpha: 0.14 });

  // Grounded ambient occlusion contact shadow tightly hugging the base
  drawIsoDiamond(g, 1.5, 2.5, halfW + 3, halfH + 1.8).fill({
    color: PALETTE.outline,
    alpha: 0.28,
  });
}

/**
 * Bright luminous selection halo at the base of the slot (pulsed smoothly in ticker).
 */
function createIsoSelectionHalo(halfW: number, halfH: number): Graphics {
  const halo = new Graphics();
  // Illuminated base fill
  drawIsoDiamond(halo, 0, 0, halfW + 9, halfH + 4.5).fill({
    color: PALETTE.selected,
    alpha: 0.28,
  });
  // Crisp outer white-cyan luminous ring
  drawIsoDiamond(halo, 0, 0, halfW + 9, halfH + 4.5).stroke({
    color: PALETTE.selectedGlow,
    width: 3.4,
    alpha: 0.96,
  });
  // Inner vibrant cyan accent ring
  drawIsoDiamond(halo, 0, 0, halfW + 5, halfH + 2.5).stroke({
    color: PALETTE.selected,
    width: 2.4,
    alpha: 0.95,
  });
  return halo;
}

/**
 * High-detail 2:1 isometric L-shaped DevOps Workstation at (gx, gy).
 * Matches the 5U cabinet crispness (#0f172a chunky outlines, top-face lighting, soft shadows)
 * with an interior upper-left ergonomic chair, dark steel frame & cable tray, integrated mini
 * test-rack/toolbox underneath, two camera-facing panoramic monitors (green graphs + cyan terminal),
 * mechanical keyboard, mouse, steaming coffee mug, and pre-allocated Debug monitor glow.
 */
export function buildDevOpsDeskSprite(params: {
  readonly gx: number;
  readonly gy: number;
  readonly installedCount: number;
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  const { gx, gy, installedCount, styles } = params;
  const pos = isoToScreen(gx, gy);
  const container = new Container();
  container.position.set(pos.x, pos.y);
  container.zIndex = gx + gy;

  const visualRoot = new Container();
  container.addChild(visualRoot);

  // Exact local 2:1 isometric projection:
  // +u moves down-right (+gx), +v moves down-left (+gy), +z moves upward.
  const p = (u: number, v: number, z = 0): readonly [number, number] => [
    u - v,
    (u + v) * 0.5 - z,
  ];

  const drawCuboid = (
    target: Graphics,
    cfg: {
      readonly u0: number;
      readonly u1: number;
      readonly v0: number;
      readonly v1: number;
      readonly z0: number;
      readonly z1: number;
      readonly top: number;
      readonly left: number;
      readonly right: number;
      readonly stroke?: number;
      readonly strokeWidth?: number;
    },
  ): void => {
    const {
      u0,
      u1,
      v0,
      v1,
      z0,
      z1,
      top,
      left,
      right,
      stroke = PALETTE.outline,
      strokeWidth = 2.0,
    } = cfg;
    const p001 = p(u0, v0, z1);
    const p101 = p(u1, v0, z1);
    const p111 = p(u1, v1, z1);
    const p011 = p(u0, v1, z1);
    const p100 = p(u1, v0, z0);
    const p110 = p(u1, v1, z0);
    const p010 = p(u0, v1, z0);

    // Visible +v face (down-left)
    target
      .poly([
        p011[0],
        p011[1],
        p111[0],
        p111[1],
        p110[0],
        p110[1],
        p010[0],
        p010[1],
      ])
      .fill({ color: left })
      .stroke({ color: stroke, width: strokeWidth });

    // Visible +u face (down-right)
    target
      .poly([
        p101[0],
        p101[1],
        p111[0],
        p111[1],
        p110[0],
        p110[1],
        p100[0],
        p100[1],
      ])
      .fill({ color: right })
      .stroke({ color: stroke, width: strokeWidth });

    // Top horizontal face
    target
      .poly([
        p001[0],
        p001[1],
        p101[0],
        p101[1],
        p111[0],
        p111[1],
        p011[0],
        p011[1],
      ])
      .fill({ color: top })
      .stroke({ color: stroke, width: strokeWidth });
  };

  const g = new Graphics();

  // 1. Soft projected isometric floor shadow under L-desk & mini test-rack
  const shL0 = p(-17, -20, 0);
  const shL1 = p(21, -18, 0);
  const shL2 = p(21, 10, 0);
  const shL3 = p(6, 10, 0);
  const shL4 = p(6, 24, 0);
  const shL5 = p(-17, 24, 0);
  g.poly([
    shL0[0],
    shL0[1] + 3,
    shL1[0] + 5,
    shL1[1] + 4,
    shL2[0] + 5,
    shL2[1] + 4,
    shL3[0] + 4,
    shL3[1] + 4,
    shL4[0] + 4,
    shL4[1] + 4,
    shL5[0] + 2,
    shL5[1] + 3,
  ]).fill({ color: PALETTE.outline, alpha: 0.2 });

  // 2. Dark Steel Technical Frame (two clean right-side legs; left L-wing supported by mini test-rack)
  const drawSteelLeg = (u: number, v: number): void => {
    drawCuboid(g, {
      u0: u - 1.6,
      u1: u + 1.6,
      v0: v - 1.6,
      v1: v + 1.6,
      z0: 0,
      z1: 20.5,
      top: 0x475569,
      left: 0x334155,
      right: 0x1e293b,
      strokeWidth: 1.7,
    });
  };
  // Back-right leg (drawn behind cable tray)
  drawSteelLeg(15.5, -17.5);

  // Under-desk cable management tray (canaleta de cables) spanning the rear/side frame
  drawCuboid(g, {
    u0: -11,
    u1: 14,
    v0: -16.5,
    v1: -12.5,
    z0: 14,
    z1: 18.5,
    top: 0x334155,
    left: 0x1e293b,
    right: 0x0f172a,
    strokeWidth: 1.6,
  });
  // Bundled cyan & emerald patch cables neatly routed along the cable tray & down rear leg
  const c0 = p(-9, -12.4, 16.4);
  const c1 = p(13.5, -12.4, 16.4);
  const c2 = p(15.2, -16.0, 15.0);
  const c3 = p(15.2, -16.0, 2.5);
  g.moveTo(c0[0], c0[1])
    .lineTo(c1[0], c1[1])
    .lineTo(c2[0], c2[1])
    .lineTo(c3[0], c3[1])
    .stroke({ color: PALETTE.compute, width: 1.8 });
  g.moveTo(c0[0], c0[1] + 2)
    .lineTo(c1[0], c1[1] + 2)
    .lineTo(c2[0] + 1.2, c2[1] + 1.6)
    .lineTo(c3[0] + 1.2, c3[1])
    .stroke({ color: PALETTE.network, width: 1.5 });

  // Lower steel stabilizer crossbar along main wing right side
  const barA = p(15.5, -17.5, 3.2);
  const barB = p(15.5, 6.5, 3.2);
  g.moveTo(barA[0], barA[1])
    .lineTo(barB[0], barB[1])
    .stroke({ color: PALETTE.outline, width: 4.2 });
  g.moveTo(barA[0], barA[1])
    .lineTo(barB[0], barB[1])
    .stroke({ color: 0x334155, width: 2.0 });

  // 4. Integrated 3U Mini Test-Rack / Toolbox tucked cleanly underneath the L-return wing
  // (replaces loose floating orange crate with a cohesive 5U-style lab unit!)
  const mrU0 = -13.5;
  const mrU1 = 0.5;
  const mrV0 = 9.5;
  const mrV1 = 21.2;
  drawCuboid(g, {
    u0: mrU0,
    u1: mrU1,
    v0: mrV0,
    v1: mrV1,
    z0: 0.5,
    z1: 19.6,
    top: 0x64748b,
    left: 0x3b4a62,
    right: 0x263244,
    strokeWidth: 2.0,
  });
  // Recessed dark rack cavity on front-left (+v) face of mini test-rack
  const mrFacePt = (fu: number, fz: number): readonly [number, number] =>
    p(mrU0 + (mrU1 - mrU0) * fu, mrV1 + 0.1, 1.5 + fz * 17);
  const mrQuad = (
    fu0: number,
    fz0: number,
    fu1: number,
    fz1: number,
  ): Graphics => {
    const q0 = mrFacePt(fu0, fz1);
    const q1 = mrFacePt(fu1, fz1);
    const q2 = mrFacePt(fu1, fz0);
    const q3 = mrFacePt(fu0, fz0);
    return g.poly([q0[0], q0[1], q1[0], q1[1], q2[0], q2[1], q3[0], q3[1]]);
  };
  mrQuad(0.08, 0.06, 0.92, 0.94)
    .fill({ color: PALETTE.rackInner })
    .stroke({ color: PALETTE.outline, width: 1.2 });
  // Top 1U lab test switch blade with cyan & green LEDs
  mrQuad(0.12, 0.66, 0.88, 0.9)
    .fill({ color: 0x334155 })
    .stroke({ color: PALETTE.outline, width: 1 });
  const mrLed1 = mrFacePt(0.24, 0.78);
  const mrLed2 = mrFacePt(0.39, 0.78);
  const mrLed3 = mrFacePt(0.54, 0.78);
  g.circle(mrLed1[0], mrLed1[1], 1.15).fill({ color: PALETTE.ledGreen });
  g.circle(mrLed2[0], mrLed2[1], 1.15).fill({ color: PALETTE.computeBright });
  g.circle(mrLed3[0], mrLed3[1], 1.15).fill({ color: PALETTE.networkBright });
  // Middle 1U test node with vent grille
  mrQuad(0.12, 0.37, 0.88, 0.61)
    .fill({ color: 0x475569 })
    .stroke({ color: PALETTE.outline, width: 1 });
  const mrLed4 = mrFacePt(0.24, 0.49);
  g.circle(mrLed4[0], mrLed4[1], 1.15).fill({ color: PALETTE.compute });
  const mv0 = mrFacePt(0.42, 0.49);
  const mv1 = mrFacePt(0.82, 0.49);
  g.moveTo(mv0[0], mv0[1])
    .lineTo(mv1[0], mv1[1])
    .stroke({ color: 0x0f172a, width: 1.4 });
  // Bottom tool drawer with crisp amber pull handle
  mrQuad(0.12, 0.1, 0.88, 0.32)
    .fill({ color: 0x334155 })
    .stroke({ color: PALETTE.outline, width: 1 });
  const mh0 = mrFacePt(0.36, 0.21);
  const mh1 = mrFacePt(0.64, 0.21);
  g.moveTo(mh0[0], mh0[1])
    .lineTo(mh1[0], mh1[1])
    .stroke({ color: PALETTE.powerBright, width: 1.8 });
  // Right-face ventilation louvers matching 5U racks
  for (let lv = 0; lv < 3; lv++) {
    const la = p(mrU1 + 0.1, mrV0 + 2.2, 5 + lv * 4.5);
    const lb = p(mrU1 + 0.1, mrV1 - 2.2, 5 + lv * 4.5);
    g.moveTo(la[0], la[1])
      .lineTo(lb[0], lb[1])
      .stroke({ color: 0x0f172a, width: 1.4 });
  }

  // Front-right steel leg (left L-wing rests cleanly on the mini test-rack)
  drawSteelLeg(15.5, 6.5);

  // 5. Clean Technical L-Shaped Tabletop (z = 20..24.5)
  const zBot = 20;
  const zTop = 24.5;
  // L-polygon vertices clockwise from top-back (-15, -19):
  // A(-15,-19) -> B(17,-19) -> C(17,8) -> D(2,8) -> E(2,22) -> F(-15,22)
  const tA = p(-15, -19, zTop);
  const tB = p(17, -19, zTop);
  const tC = p(17, 8, zTop);
  const tD = p(2, 8, zTop);
  const tE = p(2, 22, zTop);
  const tF = p(-15, 22, zTop);

  const bB = p(17, -19, zBot);
  const bC = p(17, 8, zBot);
  const bD = p(2, 8, zBot);
  const bE = p(2, 22, zBot);
  const bF = p(-15, 22, zBot);

  // Visible front-right edge faces (+u): B->C and D->E
  g.poly([tB[0], tB[1], tC[0], tC[1], bC[0], bC[1], bB[0], bB[1]])
    .fill({ color: 0x475569 })
    .stroke({ color: PALETTE.outline, width: 2.3 });
  g.poly([tD[0], tD[1], tE[0], tE[1], bE[0], bE[1], bD[0], bD[1]])
    .fill({ color: 0x475569 })
    .stroke({ color: PALETTE.outline, width: 2.3 });
  // Visible front-left edge faces (+v): C->D and E->F
  g.poly([tC[0], tC[1], tD[0], tD[1], bD[0], bD[1], bC[0], bC[1]])
    .fill({ color: 0x64748b })
    .stroke({ color: PALETTE.outline, width: 2.3 });
  g.poly([tE[0], tE[1], tF[0], tF[1], bF[0], bF[1], bE[0], bE[1]])
    .fill({ color: 0x64748b })
    .stroke({ color: PALETTE.outline, width: 2.3 });
  // Clean bright top surface of L-shaped technical desk
  g.poly([
    tA[0],
    tA[1],
    tB[0],
    tB[1],
    tC[0],
    tC[1],
    tD[0],
    tD[1],
    tE[0],
    tE[1],
    tF[0],
    tF[1],
  ])
    .fill({ color: 0xdbe5f0 })
    .stroke({ color: PALETTE.outline, width: STROKE_CHUNKY });
  // Subtle rear cable grommet slot behind monitors
  const gr0 = p(-2, -17.5, zTop + 0.1);
  const gr1 = p(5, -17.5, zTop + 0.1);
  g.moveTo(gr0[0], gr0[1])
    .lineTo(gr1[0], gr1[1])
    .stroke({ color: 0x1e293b, width: 2.8, cap: 'round' });

  // Sleek dark matte carbon desk mat in front of monitors
  const m0 = p(-9.5, -7.5, zTop + 0.1);
  const m1 = p(14.5, -7.5, zTop + 0.1);
  const m2 = p(14.5, 4.5, zTop + 0.1);
  const m3 = p(-9.5, 4.5, zTop + 0.1);
  g.poly([m0[0], m0[1], m1[0], m1[1], m2[0], m2[1], m3[0], m3[1]])
    .fill({ color: 0x1e293b })
    .stroke({ color: 0x334155, width: 1.2 });

  // 6. Dual VESA Monitor Arm + Two Tilted Panoramic Monitors Facing Camera!
  // Articulated steel monitor arm post clamped to back-right desk edge
  const armBase = p(1.5, -17.2, zTop);
  const armTop = p(1.5, -17.2, zTop + 9.5);
  const armL = p(-6.5, -15.6, zTop + 9.5);
  const armR = p(9.5, -15.6, zTop + 9.5);
  g.moveTo(armBase[0], armBase[1])
    .lineTo(armTop[0], armTop[1])
    .moveTo(armL[0], armL[1])
    .lineTo(armTop[0], armTop[1])
    .lineTo(armR[0], armR[1])
    .stroke({ color: PALETTE.outline, width: 4.4, cap: 'round' });
  g.moveTo(armBase[0], armBase[1])
    .lineTo(armTop[0], armTop[1])
    .moveTo(armL[0], armL[1])
    .lineTo(armTop[0], armTop[1])
    .lineTo(armR[0], armR[1])
    .stroke({ color: 0x475569, width: 2.0, cap: 'round' });

  // Helper to draw a chunky 3D panoramic monitor whose lit front screen faces down-left (+v / camera)
  const drawPanoramicMonitor = (cfg: {
    readonly uL: number;
    readonly vL: number;
    readonly uR: number;
    readonly vR: number;
    readonly zB: number;
    readonly zT: number;
    readonly mode: 'graphs' | 'terminal';
  }): readonly [
    readonly [number, number],
    readonly [number, number],
    readonly [number, number],
    readonly [number, number],
  ] => {
    const { uL, vL, uR, vR, zB, zT, mode } = cfg;
    const depthV = -2.4;
    // Slight ergonomic backward screen tilt (+0.6 in -v at top edge)
    const tiltV = -0.8;

    const fLT = p(uL, vL + tiltV, zT);
    const fRT = p(uR, vR + tiltV, zT);
    const fRB = p(uR, vR, zB);
    const fLB = p(uL, vL, zB);

    const bLT = p(uL, vL + tiltV + depthV, zT);
    const bRT = p(uR, vR + tiltV + depthV, zT);
    const bRB = p(uR, vR + depthV, zB);

    // Top 3D metallic monitor casing edge
    g.poly([bLT[0], bLT[1], bRT[0], bRT[1], fRT[0], fRT[1], fLT[0], fLT[1]])
      .fill({ color: 0x475569 })
      .stroke({ color: PALETTE.outline, width: 1.7 });
    // Right 3D casing thickness
    g.poly([fRT[0], fRT[1], bRT[0], bRT[1], bRB[0], bRB[1], fRB[0], fRB[1]])
      .fill({ color: 0x1e293b })
      .stroke({ color: PALETTE.outline, width: 1.7 });
    // Front panoramic bezel frame
    g.poly([fLT[0], fLT[1], fRT[0], fRT[1], fRB[0], fRB[1], fLB[0], fLB[1]])
      .fill({ color: 0x1e293b })
      .stroke({ color: PALETTE.outline, width: 2.0 });

    // Screen UV projection inside the bezel
    const scrPt = (su: number, sv: number): readonly [number, number] => {
      const topX = fLT[0] + (fRT[0] - fLT[0]) * su;
      const topY = fLT[1] + (fRT[1] - fLT[1]) * su;
      const botX = fLB[0] + (fRB[0] - fLB[0]) * su;
      const botY = fLB[1] + (fRB[1] - fLB[1]) * su;
      return [topX + (botX - topX) * sv, topY + (botY - topY) * sv];
    };

    const s0 = scrPt(0.08, 0.11);
    const s1 = scrPt(0.92, 0.11);
    const s2 = scrPt(0.92, 0.87);
    const s3 = scrPt(0.08, 0.87);
    g.poly([s0[0], s0[1], s1[0], s1[1], s2[0], s2[1], s3[0], s3[1]]).fill({
      color: 0x071726,
    });

    if (mode === 'graphs') {
      // Subtle emerald glow wash + header bar
      g.poly([s0[0], s0[1], s1[0], s1[1], s2[0], s2[1], s3[0], s3[1]]).fill({
        color: PALETTE.network,
        alpha: 0.16,
      });
      const h0 = scrPt(0.12, 0.19);
      const h1 = scrPt(0.86, 0.19);
      g.moveTo(h0[0], h0[1])
        .lineTo(h1[0], h1[1])
        .stroke({ color: PALETTE.networkBright, width: 1.1, alpha: 0.8 });

      // Green telemetry micro-graph sparkline curve (left half)
      const gPts: readonly (readonly [number, number])[] = [
        scrPt(0.14, 0.68),
        scrPt(0.26, 0.46),
        scrPt(0.38, 0.56),
        scrPt(0.5, 0.32),
        scrPt(0.62, 0.42),
      ];
      g.moveTo(gPts[0][0], gPts[0][1]);
      for (let i = 1; i < gPts.length; i++) {
        g.lineTo(gPts[i][0], gPts[i][1]);
      }
      g.stroke({ color: 0x4ade80, width: 1.45, alpha: 0.96 });

      // 3 miniature green vertical metric bars (right half)
      const barHeights = [0.42, 0.64, 0.34];
      for (let b = 0; b < barHeights.length; b++) {
        const bu = 0.7 + b * 0.085;
        const bBot = scrPt(bu, 0.78);
        const bTop = scrPt(bu, 0.78 - barHeights[b] * 0.5);
        g.moveTo(bBot[0], bBot[1])
          .lineTo(bTop[0], bTop[1])
          .stroke({
            color: b === 1 ? PALETTE.ledGreen : 0x4ade80,
            width: 1.7,
            alpha: 0.95,
          });
      }
    } else {
      // Subtle cyan terminal backlight + crisp scrolling cyan code lines
      g.poly([s0[0], s0[1], s1[0], s1[1], s2[0], s2[1], s3[0], s3[1]]).fill({
        color: PALETTE.compute,
        alpha: 0.18,
      });
      const lines: readonly {
        readonly u0: number;
        readonly u1: number;
        readonly v: number;
        readonly color: number;
      }[] = [
        { u0: 0.14, u1: 0.58, v: 0.25, color: 0x22d3ee },
        { u0: 0.18, u1: 0.82, v: 0.42, color: 0x7dd3fc },
        { u0: 0.18, u1: 0.68, v: 0.58, color: 0x38bdf8 },
        { u0: 0.14, u1: 0.48, v: 0.74, color: 0xe0f2fe },
      ];
      for (const ln of lines) {
        const a = scrPt(ln.u0, ln.v);
        const b = scrPt(ln.u1, ln.v);
        g.moveTo(a[0], a[1])
          .lineTo(b[0], b[1])
          .stroke({ color: ln.color, width: 1.35, alpha: 0.95 });
      }
      // Crisp bright terminal cursor block
      const cur = scrPt(0.55, 0.74);
      g.circle(cur[0], cur[1], 1.1).fill({ color: 0x4ade80 });
    }

    // Tiny green monitor power LED on lower bezel lip
    const pwrLed = scrPt(0.86, 0.94);
    g.circle(pwrLed[0], pwrLed[1], 0.85).fill({ color: PALETTE.ledGreen });

    return [s0, s1, s2, s3];
  };

  // Monitor 1 (left panoramic, green telemetry micro-graphs) & Monitor 2 (right panoramic, cyan terminal)
  const mon1Screen = drawPanoramicMonitor({
    uL: -14.2,
    vL: -14.8,
    uR: 0.6,
    vR: -16.6,
    zB: zTop + 4.4,
    zT: zTop + 16.4,
    mode: 'graphs',
  });
  const mon2Screen = drawPanoramicMonitor({
    uL: 2.2,
    vL: -16.4,
    uR: 16.8,
    vR: -14.6,
    zB: zTop + 4.4,
    zT: zTop + 16.4,
    mode: 'terminal',
  });

  // 7. Mechanical Keyboard, Mouse & Steaming Coffee Mug on the Tabletop
  // Mechanical keyboard aligned in front of the dual monitors
  drawCuboid(g, {
    u0: -5.8,
    u1: 7.4,
    v0: -4.4,
    v1: 1.0,
    z0: zTop + 0.1,
    z1: zTop + 1.9,
    top: 0x334155,
    left: 0x1e293b,
    right: 0x0f172a,
    strokeWidth: 1.4,
  });
  // Crisp keycap rows & cyan ESC accent on mechanical keyboard
  for (let kr = 0; kr < 2; kr++) {
    const kv = -3.1 + kr * 2.2;
    const ka = p(-4.4, kv, zTop + 2.0);
    const kb = p(6.0, kv, zTop + 2.0);
    g.moveTo(ka[0], ka[1])
      .lineTo(kb[0], kb[1])
      .stroke({ color: 0x94a3b8, width: 1.35, alpha: 0.9 });
  }
  const escPt = p(-4.5, -3.2, zTop + 2.0);
  g.circle(escPt[0], escPt[1], 1.15).fill({ color: PALETTE.computeBright });

  // Ergonomic mouse right beside the keyboard
  drawCuboid(g, {
    u0: 9.8,
    u1: 13.4,
    v0: -2.0,
    v1: 1.8,
    z0: zTop + 0.1,
    z1: zTop + 1.7,
    top: 0x475569,
    left: 0x334155,
    right: 0x1e293b,
    strokeWidth: 1.3,
  });
  const scrollPt = p(11.3, -0.4, zTop + 1.8);
  g.circle(scrollPt[0], scrollPt[1], 0.9).fill({ color: PALETTE.visor });

  // Steaming Coffee Mug perched cleanly on the front-left tabletop wing
  const mugPos = p(-5.5, 11.2, zTop + 0.2);
  // Curved handle
  g.arc(mugPos[0] + 3.6, mugPos[1] - 3.2, 2.2, -Math.PI * 0.45, Math.PI * 0.45)
    .stroke({ color: PALETTE.outline, width: 2.6 });
  g.arc(mugPos[0] + 3.6, mugPos[1] - 3.2, 2.2, -Math.PI * 0.42, Math.PI * 0.42)
    .stroke({ color: PALETTE.coffeeCup, width: 1.2 });
  // Ceramic mug cylinder body + cyan DevOps band
  g.roundRect(mugPos[0] - 3.6, mugPos[1] - 6.8, 7.2, 7.2, 1.8)
    .fill({ color: PALETTE.coffeeCup })
    .stroke({ color: PALETTE.outline, width: 1.6 });
  g.rect(mugPos[0] - 2.9, mugPos[1] - 4.0, 5.8, 2.0).fill({
    color: PALETTE.compute,
  });
  // Hot dark coffee rim
  g.ellipse(mugPos[0], mugPos[1] - 6.4, 3.1, 1.3)
    .fill({ color: PALETTE.coffeeLiquid })
    .stroke({ color: PALETTE.outline, width: 1.2 });

  // 8. Clean Integrated Environmental Progression Props on the L-Return Wing
  if (installedCount >= 3) {
    // Neatly coiled cyan console patch cable on L-wing
    const coilPos = p(-10.5, 16.5, zTop + 0.4);
    g.ellipse(coilPos[0], coilPos[1], 5.2, 2.6).stroke({
      color: PALETTE.outline,
      width: 3.4,
    });
    g.ellipse(coilPos[0], coilPos[1], 5.2, 2.6).stroke({
      color: PALETTE.networkBright,
      width: 1.6,
    });
  }
  if (installedCount >= 5) {
    // Compact precision red/slate hardware tool case on L-wing edge
    drawCuboid(g, {
      u0: -13.2,
      u1: -7.2,
      v0: 15.2,
      v1: 20.2,
      z0: zTop + 0.1,
      z1: zTop + 3.6,
      top: 0xf87171,
      left: PALETTE.danger,
      right: 0xb91c1c,
      strokeWidth: 1.5,
    });
  }
  if (installedCount >= 7) {
    // Compact glowing telemetry status tablet propped on L-wing
    drawCuboid(g, {
      u0: -5.2,
      u1: 0.4,
      v0: 14.8,
      v1: 18.8,
      z0: zTop + 0.1,
      z1: zTop + 2.2,
      top: 0x0284c7,
      left: 0x1e293b,
      right: 0x0f172a,
      strokeWidth: 1.4,
    });
  }

  visualRoot.addChild(g);

  // Pre-allocated subtle animated steam wisps rising from the coffee mug (zero per-frame allocations)
  const coffeeSteam = new Graphics();
  coffeeSteam.position.set(mugPos[0], mugPos[1] - 8.5);
  coffeeSteam
    .moveTo(-1.6, 0)
    .bezierCurveTo(-3.4, -3.2, 0.2, -5.8, -1.2, -9.2)
    .moveTo(1.5, -0.8)
    .bezierCurveTo(3.2, -4.0, -0.2, -6.6, 1.4, -10.2)
    .stroke({ color: 0xe0f2fe, width: 1.45, alpha: 0.72, cap: 'round' });
  visualRoot.addChild(coffeeSteam);

  // Pre-allocated green/cyan terminal glow overlay (toggled & pulsed during Debug mode with zero allocations)
  const monitorGlow = new Graphics();
  const deskGlowC = p(2, -4, zTop + 1);
  monitorGlow
    .ellipse(deskGlowC[0], deskGlowC[1], 28, 12)
    .fill({ color: 0x22d3ee, alpha: 0.24 });
  monitorGlow
    .ellipse(deskGlowC[0] - 6, deskGlowC[1] - 3, 20, 9)
    .fill({ color: 0x4ade80, alpha: 0.22 });
  // Monitor 1 bright emerald boost overlay
  monitorGlow
    .poly([
      mon1Screen[0][0],
      mon1Screen[0][1],
      mon1Screen[1][0],
      mon1Screen[1][1],
      mon1Screen[2][0],
      mon1Screen[2][1],
      mon1Screen[3][0],
      mon1Screen[3][1],
    ])
    .fill({ color: 0x4ade80, alpha: 0.45 });
  // Monitor 2 bright cyan terminal boost overlay
  monitorGlow
    .poly([
      mon2Screen[0][0],
      mon2Screen[0][1],
      mon2Screen[1][0],
      mon2Screen[1][1],
      mon2Screen[2][0],
      mon2Screen[2][1],
      mon2Screen[3][0],
      mon2Screen[3][1],
    ])
    .fill({ color: 0x38bdf8, alpha: 0.52 });
  monitorGlow.visible = false;
  visualRoot.addChild(monitorGlow);

  // 9. Frontal Ergonomic DevOps Chair (bottom-right, in front of keyboard, partially tucked under desk)
  // Split into base/seat (behind seated DevOps) and backrest/headrest (in front of seated DevOps's back)
  // so depth sorting (7.0 desk < 7.35 seat < 7.83 seated DevOps < 7.95 backrest < 8.15 aisle) is exact!
  const chairBaseContainer = new Container();
  chairBaseContainer.position.set(pos.x, pos.y);
  chairBaseContainer.zIndex = gx + gy + 0.35;

  const chairBaseG = new Graphics();
  const chairBaseC = p(14.5, 13.5, 0);
  // Soft floor shadow under frontal chair
  chairBaseG
    .ellipse(chairBaseC[0] + 1.5, chairBaseC[1] + 2, 12.5, 6.2)
    .fill({ color: PALETTE.outline, alpha: 0.22 });
  // 5-spoke dark steel caster star base
  const spokeAngles = [0.25, 1.5, 2.75, 4.0, 5.25];
  for (const ang of spokeAngles) {
    const sx = chairBaseC[0] + Math.cos(ang) * 9.0;
    const sy = chairBaseC[1] + Math.sin(ang) * 4.5;
    chairBaseG
      .moveTo(chairBaseC[0], chairBaseC[1] - 1)
      .lineTo(sx, sy)
      .stroke({ color: PALETTE.outline, width: 3.3 });
    chairBaseG
      .moveTo(chairBaseC[0], chairBaseC[1] - 1)
      .lineTo(sx, sy)
      .stroke({ color: 0x475569, width: 1.5 });
    chairBaseG.circle(sx, sy + 0.8, 1.65).fill({ color: 0x1e293b });
  }
  // Pneumatic cylinder column
  chairBaseG
    .rect(chairBaseC[0] - 2.1, chairBaseC[1] - 12.5, 4.2, 12.0)
    .fill({ color: 0x334155 })
    .stroke({ color: PALETTE.outline, width: 1.7 });
  // Far/upper-right ergonomic armrest (behind seated engineer)
  drawCuboid(chairBaseG, {
    u0: 10.6,
    u1: 19.0,
    v0: 7.4,
    v1: 9.5,
    z0: 17.8,
    z1: 20.1,
    top: 0x475569,
    left: 0x1e293b,
    right: 0x334155,
    strokeWidth: 1.4,
  });
  // Contoured ergonomic seat cushion (tucked cleanly toward tabletop, oriented up-left toward monitors)
  drawCuboid(chairBaseG, {
    u0: 8.2,
    u1: 19.6,
    v0: 8.4,
    v1: 18.4,
    z0: 11.5,
    z1: 15.5,
    top: PALETTE.hoodieLight,
    left: PALETTE.hoodie,
    right: PALETTE.hoodieShade,
    strokeWidth: 1.9,
  });
  chairBaseContainer.addChild(chairBaseG);

  const chairBackContainer = new Container();
  chairBackContainer.position.set(pos.x, pos.y);
  chairBackContainer.zIndex = gx + gy + 0.95;

  const chairBackG = new Graphics();
  // Near/lower-left ergonomic armrest (in front of seated engineer's hip)
  drawCuboid(chairBackG, {
    u0: 10.6,
    u1: 19.0,
    v0: 17.3,
    v1: 19.4,
    z0: 17.8,
    z1: 20.1,
    top: 0x475569,
    left: 0x1e293b,
    right: 0x334155,
    strokeWidth: 1.4,
  });
  // Tall contoured ergonomic backrest on down-right (+u) side, facing up-left toward monitors
  drawCuboid(chairBackG, {
    u0: 17.6,
    u1: 21.6,
    v0: 8.8,
    v1: 18.2,
    z0: 15.0,
    z1: 31.2,
    top: 0x475569,
    left: 0x1e293b,
    right: 0x334155,
    strokeWidth: 2.0,
  });
  // Outer back-shell lumbar accent panel + cyan DevOps stripe facing down-right (+u)
  const bk0 = p(21.7, 10.1, 29.6);
  const bk1 = p(21.7, 16.9, 29.6);
  const bk2 = p(21.7, 16.9, 17.2);
  const bk3 = p(21.7, 10.1, 17.2);
  chairBackG
    .poly([bk0[0], bk0[1], bk1[0], bk1[1], bk2[0], bk2[1], bk3[0], bk3[1]])
    .fill({ color: PALETTE.hoodieShade })
    .stroke({ color: PALETTE.outline, width: 1.2 });
  const bl0 = p(21.8, 11.2, 26.8);
  const bl1 = p(21.8, 15.8, 26.8);
  chairBackG
    .moveTo(bl0[0], bl0[1])
    .lineTo(bl1[0], bl1[1])
    .stroke({ color: PALETTE.computeBright, width: 1.7, cap: 'round' });
  // Ergonomic headrest pillow
  drawCuboid(chairBackG, {
    u0: 17.9,
    u1: 21.4,
    v0: 10.2,
    v1: 16.8,
    z0: 31.7,
    z1: 36.2,
    top: PALETTE.computeBright,
    left: PALETTE.hoodieShade,
    right: PALETTE.hoodie,
    strokeWidth: 1.8,
  });
  chairBackContainer.addChild(chairBackG);

  const pill = createPillBadge({
    text: 'DEVOPS DESK',
    style: styles.pillMono,
    borderColor: PALETTE.compute,
  });
  pill.position.set(0, 30);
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
 * 1. Isometric Recycled PC Tower (hw_tower_recycled) with top-face lighting, soft shadow,
 * rotating intake fan, LEDs, and crisp dark pill label.
 */
export function buildIsoTowerSprite(params: {
  readonly unit: HardwareInstance;
  readonly gx: number;
  readonly gy: number;
  readonly isSelected: boolean;
  readonly hasIncident: boolean;
  readonly ecoModeActive?: boolean;
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  const { unit, gx, gy, isSelected, hasIncident, ecoModeActive = false, styles } =
    params;
  const pos = isoToScreen(gx, gy);
  const running = isUnitRunning(unit);
  const poweredOff = !unit.isPoweredOn || unit.status === 'OFFLINE_MANUAL';
  const effectiveOcTier: OverclockTier = running
    ? getEffectiveOverclockTier(unit, ecoModeActive)
    : 0;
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
  drawProjectedIsoShadow(g, halfW, halfH, 10);
  visualRoot.addChild(g);

  let selectionHalo: Graphics | undefined;
  if (isSelected) {
    selectionHalo = createIsoSelectionHalo(halfW, halfH);
    visualRoot.addChild(selectionHalo);
  }

  const body = new Graphics();
  drawIsoBox({
    g: body,
    cx: 0,
    cy: 0,
    halfW,
    halfH,
    height,
    topColor: poweredOff ? PALETTE.towerOffTop : PALETTE.towerTop,
    leftColor: poweredOff ? PALETTE.towerOffBody : PALETTE.towerBody,
    rightColor: poweredOff ? PALETTE.towerOffBezel : PALETTE.towerBezel,
    outlineColor: hasIncident ? PALETTE.danger : PALETTE.outline,
    strokeWidth: STROKE_CHUNKY,
  });

  // Bright cyan top racing accent (dimmed when powered off, tinted on OC)
  body
    .moveTo(-halfW + 6, -height + 3)
    .lineTo(0, -height + halfH - 3)
    .stroke({
      color: poweredOff
        ? 0x475569
        : effectiveOcTier === 2
          ? PALETTE.ocTier2
          : effectiveOcTier === 1
            ? PALETTE.ocTier1Bright
            : 0xe0f2fe,
      width: 3,
      alpha: poweredOff ? 0.45 : 1,
    });

  // Optical bay on front-right isometric face
  body
    .poly([4, -height + 14, 20, -height + 6, 20, -height + 12, 4, -height + 20])
    .fill({ color: PALETTE.rackInner })
    .stroke({ color: PALETTE.outline, width: 1.5 });

  // Disk fill bar on right face (extinguished when powered off)
  const diskPct = Math.max(0.1, Math.min(1, unit.diskUsedRatio));
  const diskColor =
    unit.diskUsedRatio >= 0.85 ? PALETTE.danger : PALETTE.compute;
  body
    .poly([4, -height + 24, 20, -height + 16, 20, -height + 20, 4, -height + 28])
    .fill({ color: PALETTE.rackInner })
    .stroke({ color: PALETTE.outline, width: 1.3 });
  if (!poweredOff) {
    body
      .poly([
        5,
        -height + 25,
        5 + 14 * diskPct,
        -height + 25 - 7 * diskPct,
        5 + 14 * diskPct,
        -height + 27 - 7 * diskPct,
        5,
        -height + 27,
      ])
      .fill({ color: diskColor });
  }

  // Intake fan housing circle on front-left face
  const fanCx = -12;
  const fanCy = -16;
  body
    .circle(fanCx, fanCy, 9.5)
    .fill({ color: PALETTE.rackInner })
    .stroke({ color: PALETTE.outline, width: 2 });

  // Darker shading veil across powered-off chassis so off machines stand out immediately
  if (poweredOff) {
    const shadeOverlay = new Graphics();
    drawIsoBox({
      g: shadeOverlay,
      cx: 0,
      cy: 0,
      halfW,
      halfH,
      height,
      topColor: PALETTE.serverOffShade,
      leftColor: PALETTE.serverOffShade,
      rightColor: PALETTE.serverOffShade,
      outlineColor: PALETTE.outline,
      strokeWidth: 0,
    });
    shadeOverlay.alpha = 0.28;
    visualRoot.addChild(body);
    visualRoot.addChild(shadeOverlay);
  } else {
    visualRoot.addChild(body);
  }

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
      .fill({
        color: !running
          ? 0x334155
          : effectiveOcTier === 2
            ? PALETTE.ocTier2
            : effectiveOcTier === 1
              ? PALETTE.ocTier1Bright
              : PALETTE.computeBright,
      });
  }
  blades.circle(0, 0, 2.5).fill({ color: poweredOff ? 0x334155 : 0xe2e8f0 });
  fanRotor.addChild(blades);
  visualRoot.addChild(fanRotor);

  // 4 status LEDs on right face (extinguished when off, bright amber T1, pulsing red/magenta T2)
  const leds = getLedColors(unit, hasIncident, effectiveOcTier);
  const blinkLeds: Graphics[] = [];
  const ocPulseLeds: OcPulseLed[] = [];
  const ocGlowColor =
    effectiveOcTier === 2 ? PALETTE.ocTier2Glow : PALETTE.ocTier1Glow;
  for (let i = 0; i < leds.length; i++) {
    const lx = 5 + i * 4.5;
    const ly = -8 - i * 2.2;
    if (running && effectiveOcTier > 0) {
      const glow = new Graphics();
      glow.circle(lx, ly, effectiveOcTier === 2 ? 5.0 : 4.4).fill({
        color: i % 2 === 0 ? ocGlowColor : leds[i],
        alpha: effectiveOcTier === 2 ? 0.68 : 0.56,
      });
      visualRoot.addChild(glow);
      ocPulseLeds.push({
        graphic: glow,
        tier: effectiveOcTier === 2 ? 2 : 1,
        phaseOffset: i * 1.15,
      });
    }
    const led = new Graphics();
    led
      .circle(lx, ly, 2.3)
      .fill({ color: leds[i] })
      .stroke({ color: PALETTE.outline, width: 1 });
    led.alpha = poweredOff ? 0.65 : 1;
    visualRoot.addChild(led);
    if (running) {
      if (effectiveOcTier === 2) {
        ocPulseLeds.push({ graphic: led, tier: 2, phaseOffset: i * 1.15 });
      } else if (effectiveOcTier === 0) {
        blinkLeds.push(led);
      }
    }
  }

  // Tier 2 (+40%) emits subtle warm air particles from the Tower's ventilation fan grille
  const ocHeatOrigins: OcHeatOrigin[] =
    running && effectiveOcTier === 2
      ? [{ x: pos.x + fanCx, y: pos.y + fanCy - 4 }]
      : [];

  const pill = createPillBadge({
    text: poweredOff
      ? 'OFF · 0W'
      : `${unit.servedRps.toFixed(0)}/${unit.effectiveRps.toFixed(0)} RPS`,
    style: hasIncident ? styles.pillDangerMono : styles.pillMono,
    borderColor: hasIncident
      ? PALETTE.danger
      : poweredOff
        ? 0x475569
        : effectiveOcTier === 2
          ? PALETTE.ocTier2
          : effectiveOcTier === 1
            ? PALETTE.ocTier1
            : PALETTE.compute,
    padX: 5,
  });
  pill.position.set(-10, halfH + 10);
  visualRoot.addChild(pill);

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
      h: height + halfH + 22,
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
    fanRotor,
    blinkLeds,
    alertBadge,
    danglingCable,
    labelBadge: pill,
  };
}

/**
 * 2. Isometric Rack 1U & 3. Rack 2U Enterprise Server Cabinets with top-face lighting & pills.
 */
export function buildIsoRackServerSprite(params: {
  readonly unit: HardwareInstance;
  readonly gx: number;
  readonly gy: number;
  readonly isSelected: boolean;
  readonly hasIncident: boolean;
  readonly ecoModeActive?: boolean;
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  const { unit, gx, gy, isSelected, hasIncident, ecoModeActive = false, styles } =
    params;
  const isEnterprise = unit.hardwareId === 'hw_rack_2u_ent';
  const pos = isoToScreen(gx, gy);
  const running = isUnitRunning(unit);
  const poweredOff = !unit.isPoweredOn || unit.status === 'OFFLINE_MANUAL';
  const effectiveOcTier: OverclockTier = running
    ? getEffectiveOverclockTier(unit, ecoModeActive)
    : 0;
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
  drawProjectedIsoShadow(g, halfW, halfH, isEnterprise ? 14 : 12);
  visualRoot.addChild(g);

  let selectionHalo: Graphics | undefined;
  if (isSelected) {
    selectionHalo = createIsoSelectionHalo(halfW, halfH);
    visualRoot.addChild(selectionHalo);
  }

  const body = new Graphics();
  drawIsoBox({
    g: body,
    cx: 0,
    cy: 0,
    halfW,
    halfH,
    height,
    topColor: poweredOff
      ? PALETTE.towerOffTop
      : isEnterprise
        ? 0x6b82a8
        : 0x7084a0,
    leftColor: poweredOff
      ? PALETTE.towerOffBody
      : isEnterprise
        ? PALETTE.chassisEnterpriseLeft
        : PALETTE.chassisMid,
    rightColor: poweredOff
      ? PALETTE.serverOffFace
      : isEnterprise
        ? PALETTE.chassisEnterpriseRight
        : PALETTE.chassisDark,
    outlineColor: hasIncident ? PALETTE.danger : PALETTE.outline,
    strokeWidth: isEnterprise ? STROKE_HEAVY : STROKE_CHUNKY,
  });

  // Bright glowing crown trim on top face
  const crownColor = poweredOff
    ? 0x475569
    : effectiveOcTier === 2
      ? PALETTE.ocTier2
      : effectiveOcTier === 1
        ? PALETTE.ocTier1Bright
        : isEnterprise
          ? PALETTE.gold
          : PALETTE.computeBright;
  drawIsoDiamond(body, 0, -height, halfW - 6, halfH - 3)
    .fill({
      color: crownColor,
      alpha: poweredOff ? 0.1 : 0.25,
    })
    .stroke({
      color: crownColor,
      width: 2.4,
      alpha: poweredOff ? 0.35 : 0.95,
    });

  // Horizontal blade grooves along front-left face
  const bladeCount = isEnterprise ? 5 : 4;
  const bladeStep = Math.floor((height - 14) / bladeCount);
  for (let i = 0; i < bladeCount; i++) {
    const by = -height + 10 + i * bladeStep;
    body
      .moveTo(-halfW + 4, by)
      .lineTo(-4, by + halfH - 2)
      .stroke({ color: PALETTE.rackInner, width: isEnterprise ? 4 : 3 });
  }

  // Right face ventilation louvers
  for (let i = 0; i < 4; i++) {
    const vy = -height + 16 + i * 11;
    body
      .moveTo(5, vy + halfH - 3)
      .lineTo(halfW - 5, vy + 2)
      .stroke({ color: poweredOff ? 0x1e293b : 0x475569, width: 2 });
  }

  visualRoot.addChild(body);

  // Darker shading veil across powered-off chassis so off machines stand out immediately
  if (poweredOff) {
    const shadeOverlay = new Graphics();
    drawIsoBox({
      g: shadeOverlay,
      cx: 0,
      cy: 0,
      halfW,
      halfH,
      height,
      topColor: PALETTE.serverOffShade,
      leftColor: PALETTE.serverOffShade,
      rightColor: PALETTE.serverOffShade,
      outlineColor: PALETTE.outline,
      strokeWidth: 0,
    });
    shadeOverlay.alpha = 0.3;
    visualRoot.addChild(shadeOverlay);
  }

  // Glowing animated CPU load bar along front-left bottom bezel
  const pulseBar = new Graphics();
  const loadPct = running ? Math.max(0.15, Math.min(1, unit.cpuLoadRatio)) : 0;
  const loadColor =
    effectiveOcTier === 2
      ? PALETTE.ocTier2
      : effectiveOcTier === 1 || unit.cpuLoadRatio >= 0.9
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
    .stroke({ color: loadColor, width: 3.8 });
  pulseBar.visible = running;
  visualRoot.addChild(pulseBar);

  // Animated LED matrix (extinguished when off, bright amber T1, pulsing red/magenta T2)
  const leds = getLedColors(unit, hasIncident, effectiveOcTier);
  const blinkLeds: Graphics[] = [];
  const ocPulseLeds: OcPulseLed[] = [];
  const ocGlowColor =
    effectiveOcTier === 2 ? PALETTE.ocTier2Glow : PALETTE.ocTier1Glow;
  for (let i = 0; i < leds.length; i++) {
    const lx = -halfW + 8 + i * 5.2;
    const ly = -height + 12 + i * 2.6;
    if (running && effectiveOcTier > 0) {
      const glow = new Graphics();
      glow.circle(lx, ly, effectiveOcTier === 2 ? 5.2 : 4.5).fill({
        color: i % 2 === 0 ? ocGlowColor : leds[i],
        alpha: effectiveOcTier === 2 ? 0.68 : 0.56,
      });
      visualRoot.addChild(glow);
      ocPulseLeds.push({
        graphic: glow,
        tier: effectiveOcTier === 2 ? 2 : 1,
        phaseOffset: i * 1.15,
      });
    }
    const led = new Graphics();
    led
      .circle(lx, ly, 2.4)
      .fill({ color: leds[i] })
      .stroke({ color: PALETTE.outline, width: 1 });
    led.alpha = poweredOff ? 0.65 : 1;
    visualRoot.addChild(led);
    if (running) {
      if (effectiveOcTier === 2) {
        ocPulseLeds.push({ graphic: led, tier: 2, phaseOffset: i * 1.15 });
      } else if (effectiveOcTier === 0) {
        blinkLeds.push(led);
      }
    }
  }

  if (isEnterprise) {
    for (let i = 0; i < 4; i++) {
      const lx = -halfW + 8 + i * 5.4;
      const ly = -24 + i * 2.7;
      const raidColor = poweredOff
        ? PALETTE.ledExtinguished
        : !running
          ? PALETTE.ledOff
          : effectiveOcTier === 2
            ? i % 2 === 0
              ? PALETTE.ocTier2
              : PALETTE.ocTier2Glow
            : effectiveOcTier === 1
              ? PALETTE.ocTier1Bright
              : PALETTE.networkBright;
      if (running && effectiveOcTier > 0) {
        const raidGlow = new Graphics();
        raidGlow.circle(lx, ly, effectiveOcTier === 2 ? 4.2 : 3.6).fill({
          color: effectiveOcTier === 2 ? PALETTE.ocTier2Glow : PALETTE.ocTier1Glow,
          alpha: effectiveOcTier === 2 ? 0.55 : 0.45,
        });
        visualRoot.addChild(raidGlow);
        ocPulseLeds.push({
          graphic: raidGlow,
          tier: effectiveOcTier === 2 ? 2 : 1,
          phaseOffset: (i + 2) * 1.15,
        });
      }
      const raidLed = new Graphics();
      raidLed
        .circle(lx, ly, 2.3)
        .fill({ color: raidColor })
        .stroke({ color: PALETTE.outline, width: 0.8 });
      raidLed.alpha = poweredOff ? 0.65 : 1;
      visualRoot.addChild(raidLed);
      if (running) {
        if (effectiveOcTier === 2) {
          ocPulseLeds.push({
            graphic: raidLed,
            tier: 2,
            phaseOffset: (i + 2) * 1.15,
          });
        } else if (effectiveOcTier === 0) {
          blinkLeds.push(raidLed);
        }
      }
    }
  }

  // Tier 2 (+40%) emits subtle warm air particles from the right-face ventilation louvers
  const ocHeatOrigins: OcHeatOrigin[] =
    running && effectiveOcTier === 2
      ? [{ x: pos.x + 14, y: pos.y - height + 26 }]
      : [];

  const pill = createPillBadge({
    text: poweredOff
      ? `${isEnterprise ? '2U' : '1U'} · OFF`
      : `${isEnterprise ? '2U' : '1U'} · ${unit.servedRps.toFixed(0)} RPS`,
    style: hasIncident ? styles.pillDangerMono : styles.pillMono,
    borderColor: hasIncident
      ? PALETTE.danger
      : poweredOff
        ? 0x475569
        : effectiveOcTier === 2
          ? PALETTE.ocTier2
          : effectiveOcTier === 1
            ? PALETTE.ocTier1
            : isEnterprise
              ? PALETTE.gold
              : PALETTE.compute,
    padX: 5,
  });
  pill.position.set(-10, halfH + 10);
  visualRoot.addChild(pill);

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
      h: height + halfH + 24,
    },
    packetAnchor: { x: pos.x, y: pos.y - height * 0.58 },
    fxOrigin: { x: pos.x, y: pos.y - height - 4 },
    isOperational: running,
    loadRatio: unit.cpuLoadRatio,
    hasIncident,
    incidentKind,
    overclockTier: effectiveOcTier,
    ocPulseLeds: ocPulseLeds.length > 0 ? ocPulseLeds : undefined,
    ocHeatOrigins: ocHeatOrigins.length > 0 ? ocHeatOrigins : undefined,
    selectionHalo,
    pulseBar,
    blinkLeds,
    alertBadge,
    danglingCable,
    labelBadge: pill,
  };
}

/**
 * 4. Isometric Network Switch & Edge Firewall Communications Rack with vibrant emerald/cyan top.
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
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  const {
    unit,
    gx,
    gy,
    routedRps,
    maxRps,
    badgePlacement = 'bottom',
    rateLimitActive,
    hasTrafficSpike,
    isSelected,
    hasIncident,
    styles,
  } = params;
  const isPerimeter = unit.hardwareId === 'hw_firewall_edge';
  const isGigabit = unit.hardwareId === 'hw_switch_gigabit' || isPerimeter;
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
  const height = isPerimeter ? 74 : 70;

  const g = new Graphics();
  drawProjectedIsoShadow(g, halfW, halfH, 13);
  visualRoot.addChild(g);

  let selectionHalo: Graphics | undefined;
  if (isSelected) {
    selectionHalo = createIsoSelectionHalo(halfW, halfH);
    visualRoot.addChild(selectionHalo);
  }

  const body = new Graphics();
  drawIsoBox({
    g: body,
    cx: 0,
    cy: 0,
    halfW,
    halfH,
    height,
    topColor: isPerimeter ? 0x14b8a6 : isGigabit ? 0x22d3ee : 0x34d399,
    leftColor: isPerimeter ? 0x164e63 : 0x1d404c,
    rightColor: 0x122b36,
    outlineColor: rateLimitActive
      ? PALETTE.power
      : hasIncident
        ? PALETTE.danger
        : PALETTE.outline,
    strokeWidth: STROKE_HEAVY,
  });

  // Chunky vector Firewall Shield emblem on front-right face
  const sx = 14;
  const sy = -height + 34;
  body
    .poly([sx, sy - 10, sx + 8, sy - 6, sx + 7, sy + 4, sx, sy + 10, sx - 7, sy + 4, sx - 8, sy - 6])
    .fill({
      color: rateLimitActive
        ? PALETTE.powerBright
        : isGigabit
          ? PALETTE.networkBright
          : PALETTE.network,
    })
    .stroke({ color: PALETTE.outline, width: 2 });
  body
    .poly([sx, sy - 5.5, sx + 3.5, sy - 3.5, sx + 3, sy + 2, sx, sy + 5.5])
    .fill({ color: 0xffffff, alpha: 0.5 });

  // Scanner window screen on front-left face
  body
    .poly([-23, -height + 16, -5, -height + 25, -5, -height + 37, -23, -height + 28])
    .fill({ color: PALETTE.rackInner })
    .stroke({ color: PALETTE.outline, width: 1.8 });

  visualRoot.addChild(body);

  // Sweeping Firewall packet-inspection scanner laser
  const scanBar = new Graphics();
  scanBar.roundRect(0, 0, 3.8, 11, 1.5).fill({
    color: rateLimitActive
      ? PALETTE.powerBright
      : hasTrafficSpike
        ? PALETTE.gold
        : PALETTE.networkBright,
  });
  scanBar.position.set(-20, -height + 20);
  visualRoot.addChild(scanBar);

  // Glowing translucent Firewall energy shield barrier
  const shieldArc = new Graphics();
  shieldArc
    .moveTo(halfW + 4, -height + 8)
    .quadraticCurveTo(halfW + 18, -height * 0.45, halfW + 4, -4)
    .stroke({
      color: rateLimitActive ? PALETTE.powerBright : PALETTE.networkBright,
      width: rateLimitActive ? 4.5 : 3,
      alpha: rateLimitActive ? 0.92 : 0.48,
    });
  visualRoot.addChild(shieldArc);

  // RJ45 / SFP uplink LED row along lower-left face
  const portCount = isGigabit ? 6 : 4;
  const blinkLeds: Graphics[] = [];
  for (let i = 0; i < portCount; i++) {
    const px = -22 + i * 3.8;
    const py = -16 + i * 1.9;
    const led = new Graphics();
    led.circle(px, py, 2.2).fill({
      color: running
        ? isGigabit
          ? PALETTE.networkBright
          : PALETTE.ledGreen
        : PALETTE.ledOff,
    });
    visualRoot.addChild(led);
    blinkLeds.push(led);
  }

  const pill = createPillBadge({
    text: rateLimitActive
      ? 'FW · LIMIT'
      : isPerimeter
        ? `FW ${Math.round(routedRps)}/${maxRps}`
        : `SW ${Math.round(routedRps)}/${maxRps}`,
    style: hasIncident ? styles.pillDangerMono : styles.pillMono,
    borderColor: rateLimitActive
      ? PALETTE.power
      : hasIncident
        ? PALETTE.danger
        : PALETTE.network,
  });
  pill.position.set(0, badgePlacement === 'top' ? -height - 14 : halfH + 14);
  visualRoot.addChild(pill);

  let alertBadge: Container | undefined;
  let danglingCable: Container | undefined;
  if (incidentKind !== null) {
    alertBadge = createIncidentBadge(incidentKind);
    alertBadge.position.set(
      badgePlacement === 'top' ? halfW - 4 : 0,
      badgePlacement === 'top' ? -height - 32 : -height - 16,
    );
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
      y: pos.y - height - (badgePlacement === 'top' ? 24 : 14),
      w: (halfW + 6) * 2,
      h: height + halfH + (badgePlacement === 'top' ? 34 : 26),
    },
    packetAnchor: { x: pos.x + 12, y: pos.y - height * 0.5 },
    fxOrigin: { x: pos.x + 16, y: pos.y - height * 0.5 },
    isOperational: running,
    loadRatio: maxRps > 0 ? Math.min(1, routedRps / maxRps) : 0,
    hasIncident,
    incidentKind,
    selectionHalo,
    scanBar,
    scanBaseX: -20,
    shieldArc,
    blinkLeds,
    alertBadge,
    danglingCable,
    labelBadge: pill,
  };
}

function createMiniCoolingFanRotor(
  cx: number,
  cy: number,
  radius: number,
  bladeColor: number,
): { readonly housing: Graphics; readonly rotor: Container } {
  const housing = new Graphics();
  housing
    .circle(cx, cy, radius + 2)
    .fill({ color: PALETTE.acVent })
    .stroke({ color: PALETTE.outline, width: 1.8 });
  housing
    .circle(cx, cy, radius)
    .stroke({ color: 0x475569, width: 1, alpha: 0.75 });

  const rotor = new Container();
  rotor.position.set(cx, cy);
  const blades = new Graphics();
  for (let b = 0; b < 4; b++) {
    const a = (b * Math.PI) / 2;
    const bx = Math.cos(a) * (radius - 1.4);
    const by = Math.sin(a) * (radius - 1.4);
    blades
      .moveTo(0, 0)
      .lineTo(bx, by)
      .stroke({ color: bladeColor, width: 2.3, cap: 'round' });
  }
  blades
    .circle(0, 0, 2.1)
    .fill({ color: PALETTE.acTop })
    .stroke({ color: PALETTE.outline, width: 1.1 });
  rotor.addChild(blades);

  return { housing, rotor };
}

/**
 * 5. Isometric Wall-Mounted Cooling Units:
 * - hw_cooling_ac_basic: Compact Split Básico with pure-white top lighting
 * - hw_cooling_crac: Robust CRAC Industrial with dual rotating fans & precision trim
 * - hw_cooling_chiller: Heavy-duty Chiller plant with twin condenser fans & insulated coolant pipes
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
  const isChiller = unit.hardwareId === 'hw_cooling_chiller';
  const isCrac = unit.hardwareId === 'hw_cooling_crac';
  const isTurbo = unit.turboMode;

  const elevation = isChiller ? 50 : isCrac ? 55 : 62;
  const pos = isoToScreen(gx, gy, elevation);
  const running = isUnitRunning(unit);
  const incidentKind = resolveIncidentVisualKind(unit);

  const container = new Container();
  container.position.set(pos.x, pos.y);
  container.zIndex = gx + gy + 0.05;

  const visualRoot = new Container();
  container.addChild(visualRoot);

  const halfW = isChiller ? 37 : isCrac ? 34 : 30;
  const halfH = isChiller ? 18.5 : isCrac ? 17 : 15;
  const height = isChiller ? 42 : isCrac ? 36 : 26;

  // Soft cast shadow on the light metallic wall behind & below the cooling unit
  const wallShadowG = new Graphics();
  wallShadowG
    .poly([
      -halfW + 5,
      8,
      halfW + 5,
      -halfH + 8,
      halfW + 5,
      -height - halfH + 10,
      -halfW + 5,
      -height + 10,
    ])
    .fill({ color: PALETTE.outline, alpha: 0.24 });
  visualRoot.addChild(wallShadowG);

  let selectionHalo: Graphics | undefined;
  if (isSelected) {
    selectionHalo = new Graphics();
    drawIsoDiamond(selectionHalo, 0, -height * 0.4, halfW + 9, halfH + 9)
      .fill({ color: PALETTE.selected, alpha: 0.2 })
      .stroke({ color: PALETTE.selectedGlow, width: 3.4, alpha: 0.96 });
    visualRoot.addChild(selectionHalo);
  }

  const topColor = isChiller
    ? 0xbae6fd
    : isCrac
      ? 0xe0f2fe
      : PALETTE.acTop;
  const leftColor = isChiller
    ? 0x475569
    : isCrac
      ? 0xcbd5e1
      : PALETTE.acBody;
  const rightColor = isChiller
    ? 0x334155
    : isCrac
      ? 0x94a3b8
      : PALETTE.acShade;
  const accentColor =
    isTurbo && running
      ? 0x22d3ee
      : isChiller
        ? 0x06b6d4
        : isCrac
          ? 0x0284c7
          : PALETTE.cooling;

  const body = new Graphics();
  drawIsoBox({
    g: body,
    cx: 0,
    cy: 0,
    halfW,
    halfH,
    height,
    topColor,
    leftColor,
    rightColor,
    outlineColor: PALETTE.outline,
    strokeWidth: STROKE_HEAVY,
  });

  const fanRotors: Container[] = [];

  if (isChiller) {
    // Heavy-duty insulated refrigerant pipes rising from top manifold
    body
      .moveTo(-16, -height - 3)
      .lineTo(-16, -height - 12)
      .lineTo(-4, -height - 17)
      .stroke({ color: PALETTE.outline, width: 6.5, cap: 'round', join: 'round' });
    body
      .moveTo(-16, -height - 3)
      .lineTo(-16, -height - 12)
      .lineTo(-4, -height - 17)
      .stroke({ color: 0x38bdf8, width: 3.2, cap: 'round', join: 'round' });

    body
      .moveTo(6, -height - 8)
      .lineTo(6, -height - 16)
      .lineTo(18, -height - 20)
      .stroke({ color: PALETTE.outline, width: 6.5, cap: 'round', join: 'round' });
    body
      .moveTo(6, -height - 8)
      .lineTo(6, -height - 16)
      .lineTo(18, -height - 20)
      .stroke({ color: 0x22d3ee, width: 3.2, cap: 'round', join: 'round' });

    // Cyan industrial accent band along left face
    body
      .poly([
        -halfW + 2,
        -height + 4,
        -2,
        -height + halfH + 3,
        -2,
        -height + halfH + 8,
        -halfW + 2,
        -height + 9,
      ])
      .fill({ color: accentColor })
      .stroke({ color: PALETTE.outline, width: 1.4 });

    // Heavy lower exhaust grille
    body
      .poly([-halfW + 5, -7, -4, halfH - 9, -4, halfH - 2, -halfW + 5, 0])
      .fill({ color: PALETTE.acVent })
      .stroke({ color: PALETTE.outline, width: 1.8 });

    // Side coolant pressure gauge / telemetry screen on right face
    body
      .poly([5, -height + 18, 28, -height + 8, 28, -height + 21, 5, -height + 31])
      .fill({ color: PALETTE.outline })
      .stroke({ color: running ? accentColor : 0x475569, width: 1.4 });

    visualRoot.addChild(body);

    // Twin heavy-duty condenser fans on left face
    const bladeColor = running
      ? isTurbo
        ? 0xa5f3fc
        : 0x38bdf8
      : 0x64748b;
    const fan1 = createMiniCoolingFanRotor(-halfW + 11, -height + 22, 6.2, bladeColor);
    const fan2 = createMiniCoolingFanRotor(-halfW + 25, -height + 29, 6.2, bladeColor);
    visualRoot.addChild(fan1.housing, fan1.rotor, fan2.housing, fan2.rotor);
    fanRotors.push(fan1.rotor, fan2.rotor);
  } else if (isCrac) {
    // Precision CRAC top intake grilles
    body
      .moveTo(-16, -height + 1)
      .lineTo(10, -height - 5)
      .moveTo(-10, -height + 5)
      .lineTo(16, -height - 1)
      .moveTo(-4, -height + 9)
      .lineTo(22, -height + 3)
      .stroke({ color: 0x64748b, width: 2 });

    // Blue industrial precision trim stripe
    body
      .poly([
        -halfW + 2,
        -height + 3,
        -2,
        -height + halfH + 2,
        -2,
        -height + halfH + 6,
        -halfW + 2,
        -height + 7,
      ])
      .fill({ color: accentColor })
      .stroke({ color: PALETTE.outline, width: 1.3 });

    // Lower exhaust louver recess
    body
      .poly([-halfW + 5, -6, -4, halfH - 8, -4, halfH - 2, -halfW + 5, 0])
      .fill({ color: PALETTE.acVent })
      .stroke({ color: PALETTE.outline, width: 1.6 });

    // Industrial telemetry display bezel on right face
    body
      .poly([5, -height + 17, 25, -height + 8, 25, -height + 19, 5, -height + 28])
      .fill({ color: PALETTE.outline })
      .stroke({ color: running ? accentColor : 0x475569, width: 1.2 });

    visualRoot.addChild(body);

    // Dual rotating precision fans on left face
    const bladeColor = running
      ? isTurbo
        ? 0xa5f3fc
        : 0x38bdf8
      : 0x64748b;
    const fan1 = createMiniCoolingFanRotor(-halfW + 10, -height + 19, 5.4, bladeColor);
    const fan2 = createMiniCoolingFanRotor(-halfW + 23, -height + 25.5, 5.4, bladeColor);
    visualRoot.addChild(fan1.housing, fan1.rotor, fan2.housing, fan2.rotor);
    fanRotors.push(fan1.rotor, fan2.rotor);
  } else {
    // Compact Split Básico
    // Top intake slats
    body
      .moveTo(-12, -height)
      .lineTo(10, -height - 4)
      .moveTo(-6, -height + 4)
      .lineTo(16, -height)
      .stroke({ color: 0x94a3b8, width: 2 });

    // Exhaust dark vent recess
    body
      .poly([-halfW + 5, -6, -4, halfH - 8, -4, halfH - 2, -halfW + 5, 0])
      .fill({ color: PALETTE.acVent })
      .stroke({ color: PALETTE.outline, width: 1.6 });

    // Mini digital display bezel
    body
      .poly([4, -height + 16, 22, -height + 8, 22, -height + 17, 4, -height + 25])
      .fill({ color: PALETTE.outline });

    visualRoot.addChild(body);
  }

  // Animated cool-blue louver flap (glows ice-cyan in Turbo Mode)
  const louver = new Graphics();
  louver
    .poly([-halfW + 6, -4, -5, halfH - 6, -5, halfH - 3, -halfW + 6, -1])
    .fill({ color: running ? accentColor : 0x94a3b8 })
    .stroke({ color: PALETTE.outline, width: 1.3 });
  visualRoot.addChild(louver);

  // Power / Turbo LED
  const powerLed = new Graphics();
  powerLed
    .circle(-halfW + 8, -height + 8, 3.1)
    .fill({ color: running ? accentColor : PALETTE.ledOff })
    .stroke({ color: PALETTE.outline, width: 1.2 });
  visualRoot.addChild(powerLed);

  const tempLabel = new Text({
    text: running ? `${Math.round(roomTempC)}°` : 'OFF',
    style: running
      ? isTurbo
        ? styles.acDigitalTurbo
        : styles.acDigitalTemp
      : styles.acDigitalOff,
  });
  tempLabel.anchor.set(0.5, 0.5);
  tempLabel.position.set(
    isChiller ? 16 : isCrac ? 15 : 13,
    isChiller ? -height + 19 : isCrac ? -height + 18 : -height + 16,
  );
  visualRoot.addChild(tempLabel);

  const tierPrefix = isChiller ? 'CHILLER' : isCrac ? 'CRAC' : 'A/C';
  const turboSuffix = running && isTurbo ? ' ❄T' : '';
  const pill = createPillBadge({
    text: running
      ? `${tierPrefix} ${Math.round(roomTempC)}°C${turboSuffix}`
      : `${tierPrefix} · OFF`,
    style: styles.pillMono,
    borderColor: isTurbo && running ? 0x22d3ee : PALETTE.cooling,
  });
  pill.position.set(0, halfH + 10);
  visualRoot.addChild(pill);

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
      y: pos.y - height - 14,
      w: (halfW + 6) * 2,
      h: height + halfH + 24,
    },
    packetAnchor: { x: pos.x, y: pos.y - 10 },
    fxOrigin: { x: pos.x - 14, y: pos.y + 4 },
    isOperational: running,
    loadRatio: running ? (isTurbo ? 1.4 : 1) : 0,
    hasIncident: incidentKind !== null && incidentKind !== 'awaiting_install',
    incidentKind,
    selectionHalo,
    fanRotors: fanRotors.length > 0 ? fanRotors : undefined,
    turboMode: isTurbo,
    louver,
    blinkLeds: [powerLed],
    alertBadge,
    labelBadge: pill,
  };
}

/**
 * 6. Isometric Industrial Floor Centralized UPS / Battery Cabinet (hw_ups_floor, 0U in Power Zone).
 */
export function buildIsoUpsSprite(params: {
  readonly unit: HardwareInstance;
  readonly gx: number;
  readonly gy: number;
  readonly isSelected: boolean;
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  const { unit, gx, gy, isSelected, styles } = params;
  const isFloorCentral = unit.hardwareId === 'hw_ups_floor';
  const pos = isoToScreen(gx, gy);
  const running = isUnitRunning(unit);
  const incidentKind = resolveIncidentVisualKind(unit);

  const container = new Container();
  container.position.set(pos.x, pos.y);
  container.zIndex = gx + gy;

  const visualRoot = new Container();
  container.addChild(visualRoot);

  const halfW = isFloorCentral ? 29 : 27;
  const halfH = isFloorCentral ? 14.5 : 13.5;
  const height = isFloorCentral ? 56 : 46;

  const g = new Graphics();
  drawProjectedIsoShadow(g, halfW, halfH, isFloorCentral ? 12 : 10);
  visualRoot.addChild(g);

  let selectionHalo: Graphics | undefined;
  if (isSelected) {
    selectionHalo = createIsoSelectionHalo(halfW, halfH);
    visualRoot.addChild(selectionHalo);
  }

  const body = new Graphics();
  drawIsoBox({
    g: body,
    cx: 0,
    cy: 0,
    halfW,
    halfH,
    height,
    topColor: PALETTE.powerBright,
    leftColor: 0x333c4d,
    rightColor: 0x1e2533,
    outlineColor: PALETTE.outline,
    strokeWidth: STROKE_HEAVY,
  });

  // Inner dark top inset so amber forms a crisp protective bumper frame
  drawIsoDiamond(body, 0, -height, halfW - 6, halfH - 3)
    .fill({ color: 0x475569 })
    .stroke({ color: PALETTE.outline, width: 1.6 });

  // Horizontal battery module seam on front-left face for centralized floor tower
  if (isFloorCentral) {
    body
      .moveTo(-halfW + 4, -height * 0.5)
      .lineTo(-3, -height * 0.5 + halfH - 2)
      .stroke({ color: PALETTE.power, width: 2.2, alpha: 0.9 });
  }

  // Lightning bolt emblem on right face
  const bx = 14;
  const by = -height * 0.5;
  body
    .circle(bx, by, 9)
    .fill({ color: PALETTE.rackInner })
    .stroke({ color: PALETTE.powerBright, width: 2.2 });
  body
    .poly([
      bx + 1.2,
      by - 5.5,
      bx - 3.8,
      by + 0.5,
      bx,
      by + 0.5,
      bx - 1.2,
      by + 5.5,
      bx + 3.8,
      by - 0.5,
      bx + 0.4,
      by - 0.5,
    ])
    .fill({ color: PALETTE.powerBright });

  visualRoot.addChild(body);

  // Pulsing segmented battery bar on left face
  const pulseBar = new Graphics();
  const segCount = isFloorCentral ? 5 : 4;
  for (let i = 0; i < segCount; i++) {
    const sx = -halfW + 6 + i * 4.4;
    const sy = -18 + i * 2.2;
    pulseBar
      .circle(sx, sy, 2.7)
      .fill({ color: i < segCount - 1 ? PALETTE.ledGreen : PALETTE.powerBright })
      .stroke({ color: PALETTE.outline, width: 0.9 });
  }
  pulseBar.visible = running;
  visualRoot.addChild(pulseBar);

  const pill = createPillBadge({
    text: isFloorCentral ? 'SAI 4kVA' : 'SAI 2kVA',
    style: styles.pillMono,
    borderColor: PALETTE.power,
  });
  pill.position.set(0, halfH + 11);
  visualRoot.addChild(pill);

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
      h: height + halfH + 22,
    },
    packetAnchor: { x: pos.x, y: pos.y - 24 },
    fxOrigin: { x: pos.x, y: pos.y - height },
    isOperational: running,
    loadRatio: running ? 0.8 : 0,
    hasIncident: false,
    incidentKind,
    selectionHalo,
    pulseBar,
    alertBadge,
    labelBadge: pill,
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

/**
 * High-contrast pulsing circular wrench badge (`🔧`) for DELIVERED_AT_DOOR crates.
 * Chunky #0f172a outline + luminous amber/gold core + crisp vector wrench icon.
 */
export function createWrenchInstallBadge(): Container {
  const badge = new Container();
  const g = new Graphics();

  // Outer luminous pulse ring
  g.circle(0, 0, 17.5).fill({ color: PALETTE.powerBright, alpha: 0.28 });
  // Main chunky amber-gold badge body with bold #0f172a contour
  g.circle(0, 0, 14)
    .fill({ color: PALETTE.powerBright })
    .stroke({ color: PALETTE.outline, width: 2.8 });
  // Bright inner rim highlight for crisp mobile pop
  g.circle(0, 0, 11.2).stroke({ color: 0xfef9c3, width: 1.5, alpha: 0.92 });

  // Crisp bold diagonal wrench silhouette in #0f172a + metallic shine
  g.poly([
    -6.5, 5.2,
    -4.2, 7.5,
    2.6, 0.7,
    5.8, 1.4,
    8.2, -1.0,
    7.6, -3.4,
    5.2, -1.6,
    3.6, -3.2,
    5.4, -5.6,
    3.0, -6.2,
    0.6, -3.8,
    1.3, -0.6,
  ])
    .fill({ color: PALETTE.outline });
  g.moveTo(-4.4, 5.1)
    .lineTo(1.2, -0.5)
    .stroke({ color: 0xf8fafc, width: 1.3, alpha: 0.85 });

  badge.addChild(g);
  return badge;
}

/**
 * 7a. Reception Door Hardware Crate (DELIVERED_AT_DOOR) placed in the non-overlapping
 * reception grid next to the CPD Blast Door, topped with a high-contrast pulsing wrench
 * badge and generous mobile touch target (>=44px).
 */
export function buildIsoDoorCrateSprite(params: {
  readonly delivery: PendingDelivery;
  readonly gx: number;
  readonly gy: number;
  readonly elevation?: number;
  readonly layer?: number;
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  const { delivery, gx, gy, elevation = 0, layer = 0, styles } = params;
  const pos = isoToScreen(gx, gy, elevation);

  const container = new Container();
  container.position.set(pos.x, pos.y);
  container.zIndex = gx + gy + 0.06 + layer * 0.08;

  const visualRoot = new Container();
  container.addChild(visualRoot);

  const halfW = 16;
  const halfH = 8;
  const height = 20;

  const g = new Graphics();
  if (elevation <= 0.1) {
    drawProjectedIsoShadow(g, halfW, halfH, 6);
  }

  // Subtle luminous amber ground ring signaling tap-to-install readiness
  if (elevation <= 0.1) {
    drawIsoDiamond(g, 0, 0, halfW + 5, halfH + 2.5)
      .fill({ color: PALETTE.powerBright, alpha: 0.18 })
      .stroke({ color: PALETTE.powerBright, width: 1.6, alpha: 0.85 });
  }

  drawIsoBox({
    g,
    cx: 0,
    cy: 0,
    halfW,
    halfH,
    height,
    topColor: PALETTE.parcelTop,
    leftColor: PALETTE.parcelLeft,
    rightColor: PALETTE.parcelRight,
    outlineColor: PALETTE.outline,
    strokeWidth: STROKE_CHUNKY,
  });

  // Cardboard packing tape across top & down left face
  g.moveTo(-halfW * 0.5, -height - halfH * 0.5)
    .lineTo(halfW * 0.5, -height + halfH * 0.5)
    .stroke({ color: PALETTE.parcelTape, width: 3.2, alpha: 0.92 });
  g.moveTo(-halfW * 0.5, -height + halfH * 0.5)
    .lineTo(-halfW * 0.5, -height + halfH * 0.5 + 8)
    .stroke({ color: PALETTE.parcelTape, width: 2.8, alpha: 0.88 });

  // Mini white shipping barcode sticker on front-right face
  g.poly([4, -12, 13, -16.5, 13, -9.5, 4, -5])
    .fill({ color: 0xf8fafc })
    .stroke({ color: PALETTE.outline, width: 1.1 });
  g.moveTo(6, -10.5)
    .lineTo(11, -13)
    .stroke({ color: PALETTE.compute, width: 1.8 });

  visualRoot.addChild(g);

  // High-contrast pulsing floating wrench badge (`🔧`) above the crate
  const wrenchBadge = createWrenchInstallBadge();
  wrenchBadge.position.set(0, -height - 20);
  visualRoot.addChild(wrenchBadge);

  // Compact item tag pill below crate so stacked deliveries stay distinguishable
  const itemPill = createPillBadge({
    text: getShortDeliveryLabel(delivery.hardwareId),
    style: styles.pillMono,
    borderColor: PALETTE.powerBright,
    padX: 4,
    padY: 1,
  });
  itemPill.position.set(0, halfH + 10);
  visualRoot.addChild(itemPill);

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
    // Generous hitBox spanning both the crate and its floating wrench badge
    hitBox: {
      x: pos.x - 28,
      y: pos.y - height - 38,
      w: 56,
      h: height + 54,
    },
    packetAnchor: { x: pos.x, y: pos.y - height * 0.5 },
    fxOrigin: { x: pos.x, y: pos.y - height - 8 },
    isOperational: false,
    loadRatio: 0,
    hasIncident: false,
    incidentKind: null,
    alertBadge: wrenchBadge,
  };
}

/**
 * 7b. Translucent holographic reserved floor/wall slot marker for standalone deliveries
 * (IN_TRANSIT / DELIVERED_AT_DOOR / INSTALLING) before the unit is physically mounted.
 */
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
  container.position.set(pos.x, pos.y);
  container.zIndex = gx + gy;

  const visualRoot = new Container();
  container.addChild(visualRoot);

  const isAtDoor = delivery.status === 'DELIVERED_AT_DOOR';
  const isInstalling = delivery.status === 'INSTALLING';
  const accent = isInstalling
    ? PALETTE.ledGreen
    : isAtDoor
      ? PALETTE.powerBright
      : PALETTE.compute;

  const g = new Graphics();
  const halfW = 24;
  const halfH = 12;

  drawIsoDiamond(g, 0, 0, halfW, halfH)
    .fill({ color: accent, alpha: 0.22 })
    .stroke({ color: accent, width: 2.2, alpha: 0.92 });
  drawIsoDiamond(g, 0, 0, halfW - 6, halfH - 3)
    .stroke({ color: PALETTE.outline, width: 1.5, alpha: 0.7 });

  visualRoot.addChild(g);

  const statusText = isInstalling
    ? `🔧 ${delivery.remainingInstallTicks}t`
    : isAtDoor
      ? `EN PUERTA 🔧`
      : `EN RUTA ${delivery.remainingTicks}t`;

  const pill = createPillBadge({
    text: `${getShortDeliveryLabel(delivery.hardwareId)} · ${statusText}`,
    style: styles.pillMono,
    borderColor: accent,
    padX: 5,
    padY: 1.5,
  });
  pill.position.set(0, isWallAc ? 14 : -14);
  visualRoot.addChild(pill);

  return {
    kind: 'reservedSlot',
    entityKey: `reserved_${delivery.id}`,
    hardwareInstanceId: null,
    deliveryId: isAtDoor ? delivery.id : null,
    deliveryStatus: delivery.status,
    gx,
    gy,
    zIndex: gx + gy,
    container,
    visualRoot,
    hitBox: {
      x: pos.x - HALF_TILE_W * 0.55,
      y: pos.y - 26,
      w: HALF_TILE_W * 1.1,
      h: 44,
    },
    packetAnchor: pos,
    fxOrigin: { x: pos.x, y: pos.y - 20 },
    isOperational: false,
    loadRatio: 0,
    hasIncident: false,
    incidentKind: null,
  };
}

/**
 * 7. Legacy Isometric Pending Delivery Cargo Crate sitting on its target tile.
 */
export function buildIsoDeliveryCrateSprite(params: {
  readonly delivery: PendingDelivery;
  readonly gx: number;
  readonly gy: number;
  readonly isWallAc: boolean;
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  return buildIsoReservedSlotSprite(params);
}

/**
 * 8. Structured Isometric 5U Rack Cabinet (hw_rack_cabinet_5u).
 * Draws a chunky metallic 5U frame divided into:
 * - Top 1U bay (index 4): dedicated exclusively to a Switch ToR (emerald/cyan RJ45 port row)
 * - Structural metallic divider separating network and payload zones
 * - Lower 4U bays (indices 0..3): stacks 2U Rack UPS (dark metallic battery unit with
 *   isometric green/amber LCD & 4 discrete charge segments), 2U Enterprise servers (double-row
 *   hot-swap bays, cyan-lit industrial vent grille & top LED load bar), and 1U servers.
 * Displays a crisp pill badge (e.g. `R1 · 2/5U` or `R2 · SIN ToR`) and supports pop animations.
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
  readonly styles: SpriteTextStyles;
}): IsoMachineHandle {
  const {
    rack,
    rackNumber,
    mountedUnits,
    pendingDeliveries,
    primaryHardwareId,
    gx,
    gy,
    isSelected,
    hasIncident,
    incidentKind,
    ecoModeActive = false,
    styles,
  } = params;
  const rackEcoActive = ecoModeActive || rack.ecoModeActive;

  const pos = isoToScreen(gx, gy);
  const container = new Container();
  container.position.set(pos.x, pos.y);
  container.zIndex = gx + gy;

  const visualRoot = new Container();
  container.addChild(visualRoot);

  const halfW = 31;
  const halfH = 15.5;
  const height = RACK_CABINET_HEIGHT;

  const g = new Graphics();
  drawProjectedIsoShadow(g, halfW, halfH, 16);
  visualRoot.addChild(g);

  let selectionHalo: Graphics | undefined;
  if (isSelected) {
    selectionHalo = createIsoSelectionHalo(halfW + 1, halfH + 0.5);
    visualRoot.addChild(selectionHalo);
  }

  const torMounted =
    mountedUnits.find(
      (u) => HARDWARE_BY_ID[u.hardwareId].mountType === 'rack_tor',
    ) ?? null;
  const torPending =
    pendingDeliveries.find(
      (d) => HARDWARE_BY_ID[d.hardwareId].mountType === 'rack_tor',
    ) ?? null;
  const payloadMounted = mountedUnits.filter(
    (u) => HARDWARE_BY_ID[u.hardwareId].mountType !== 'rack_tor',
  );
  const payloadPending = pendingDeliveries.filter(
    (d) => HARDWARE_BY_ID[d.hardwareId].mountType !== 'rack_tor',
  );
  const computeMounted = payloadMounted.filter((u) => u.category === 'compute');
  const missingOperationalTor =
    computeMounted.length > 0 && !rack.hasOperationalTor;

  // Outer chunky metallic 5U cabinet frame
  const body = new Graphics();
  drawIsoBox({
    g: body,
    cx: 0,
    cy: 0,
    halfW,
    halfH,
    height,
    topColor: 0x7b90ad,
    leftColor: 0x475569,
    rightColor: 0x334155,
    outlineColor: hasIncident
      ? PALETTE.danger
      : missingOperationalTor
        ? PALETTE.power
        : PALETTE.outline,
    strokeWidth: STROKE_HEAVY,
  });

  // Top-face metallic crown highlight (tinted emerald if ToR active, amber if missing ToR)
  drawIsoDiamond(body, 0, -height, halfW - 6, halfH - 3)
    .fill({
      color: missingOperationalTor
        ? PALETTE.power
        : rack.hasOperationalTor
          ? PALETTE.networkBright
          : PALETTE.computeBright,
      alpha: 0.22,
    })
    .stroke({
      color: hasIncident
        ? PALETTE.danger
        : missingOperationalTor
          ? PALETTE.power
          : rack.hasOperationalTor
            ? PALETTE.network
            : PALETTE.compute,
      width: 2.2,
      alpha: 0.92,
    });

  // Right face side ventilation louvers
  for (let i = 0; i < 6; i++) {
    const vy = -height + 16 + i * 13;
    body
      .moveTo(6, vy + halfH - 3)
      .lineTo(halfW - 5, vy + 2)
      .stroke({ color: 0x1e293b, width: 2.2 });
  }

  // Dark recessed front-left bay opening showing the 5U interior cavity
  const cavityLeftX = -halfW + 4;
  const cavityRightX = -3.5;
  const cavityTopYLeft = -height + 8;
  const cavityBottomYLeft = -6;
  const faceSlopeDy = halfH - 3.5;

  body
    .poly([
      cavityLeftX,
      cavityTopYLeft,
      cavityRightX,
      cavityTopYLeft + faceSlopeDy,
      cavityRightX,
      cavityBottomYLeft + faceSlopeDy,
      cavityLeftX,
      cavityBottomYLeft,
    ])
    .fill({ color: PALETTE.rackInner })
    .stroke({ color: PALETTE.outline, width: 1.8 });

  // 5 horizontal U bays (0..3 = lower 4U payload, 4 = top 1U ToR reserved)
  const totalBays = Math.max(5, rack.totalU);
  const payloadBays = Math.max(1, rack.payloadCapacityU);
  const cavityHeight = cavityBottomYLeft - cavityTopYLeft;
  const bayHeight = cavityHeight / totalBays;

  for (let b = 0; b < totalBays; b++) {
    const railY = cavityBottomYLeft - b * bayHeight;
    if (b > 0) {
      const isTorDivider = b === payloadBays;
      body
        .moveTo(cavityLeftX + 1.2, railY)
        .lineTo(cavityRightX - 1.2, railY + faceSlopeDy)
        .stroke({
          color: isTorDivider ? PALETTE.network : 0x334155,
          width: isTorDivider ? 2.2 : 1.1,
          alpha: isTorDivider ? 0.95 : 0.85,
        });
    }
    // Subtle empty bay slot indicator dot on left rail (emerald for top ToR slot)
    body
      .circle(cavityLeftX + 3, railY - bayHeight * 0.5 + 1.2, 1.15)
      .fill({
        color: b >= payloadBays ? PALETTE.network : 0x475569,
        alpha: 0.88,
      });
  }

  // Highlight empty ToR bay frame if compute servers need a ToR switch
  if (!torMounted && !torPending && computeMounted.length > 0) {
    const torBotY = cavityBottomYLeft - payloadBays * bayHeight - 1.5;
    const torTopY = cavityBottomYLeft - totalBays * bayHeight + 1.5;
    body
      .poly([
        cavityLeftX + 1.6,
        torTopY,
        cavityRightX - 1.6,
        torTopY + faceSlopeDy * 0.88,
        cavityRightX - 1.6,
        torBotY + faceSlopeDy * 0.88,
        cavityLeftX + 1.6,
        torBotY,
      ])
      .stroke({ color: PALETTE.powerBright, width: 1.6, alpha: 0.95 });
  }

  visualRoot.addChild(body);

  const blinkLeds: Graphics[] = [];
  const ocPulseLeds: OcPulseLed[] = [];
  const ocHeatOrigins: OcHeatOrigin[] = [];
  let maxOcTier: OverclockTier = 0;
  const serversLayer = new Graphics();
  visualRoot.addChild(serversLayer);

  const drawBayFace = (paramsBay: {
    readonly startBay: number;
    readonly spanU: number;
    readonly fillColor: number;
    readonly accentColor: number;
    readonly alpha?: number;
    readonly styleKind: 'tor' | 'ups2u' | 'ent2u' | 'blade2u' | 'srv1u' | 'pending';
    readonly unit?: HardwareInstance;
  }): void => {
    const {
      startBay,
      spanU,
      fillColor,
      accentColor,
      alpha = 1,
      styleKind,
      unit,
    } = paramsBay;
    if (startBay >= totalBays) return;
    const clampedSpan = Math.min(spanU, totalBays - startBay);
    const pad = 1.4;
    const yBotL = cavityBottomYLeft - startBay * bayHeight - pad;
    const yTopL = cavityBottomYLeft - (startBay + clampedSpan) * bayHeight + pad;
    const xL = cavityLeftX + 1.4;
    const xR = cavityRightX - 1.4;
    const faceW = xR - xL;
    const faceH = yBotL - yTopL;
    const dy = faceSlopeDy * (faceW / (cavityRightX - cavityLeftX));
    const isPending = styleKind === 'pending';

    // Exact isometric face projection helpers: u in [0, 1] (left->right), v in [0, 1] (top->bottom)
    const isoPt = (u: number, v: number): readonly [number, number] => [
      xL + faceW * u,
      yTopL + dy * u + faceH * v,
    ];
    const drawIsoQuad = (
      target: Graphics,
      u0: number,
      v0: number,
      u1: number,
      v1: number,
    ): Graphics => {
      const [x0, y0] = isoPt(u0, v0);
      const [x1, y1] = isoPt(u1, v0);
      const [x2, y2] = isoPt(u1, v1);
      const [x3, y3] = isoPt(u0, v1);
      return target.poly([x0, y0, x1, y1, x2, y2, x3, y3]);
    };
    const drawIsoLine = (
      target: Graphics,
      u0: number,
      v0: number,
      u1: number,
      v1: number,
    ): Graphics => {
      const [x0, y0] = isoPt(u0, v0);
      const [x1, y1] = isoPt(u1, v1);
      return target.moveTo(x0, y0).lineTo(x1, y1);
    };

    // Uniform chunky #0f172a bezel aligned to the rack cavity (1.5px keeps exact clearance across 1U/2U/ToR)
    serversLayer
      .poly([xL, yTopL, xR, yTopL + dy, xR, yBotL + dy, xL, yBotL])
      .fill({ color: fillColor, alpha })
      .stroke({
        color: isPending ? accentColor : PALETTE.outline,
        width: 1.5,
        alpha: isPending ? 0.88 : 1,
      });

    if (styleKind === 'tor') {
      // Top bezel accent strip for 1U Switch ToR
      serversLayer
        .moveTo(xL + 1.4, yTopL + 2.1)
        .lineTo(xR - 1.4, yTopL + dy + 2.1)
        .stroke({ color: accentColor, width: 1.9, alpha: 0.96 });

      // 1U Top-of-Rack Switch: dense row of miniature RJ45 switch port LEDs across the bezel
      const running = unit ? isUnitRunning(unit) : false;
      const isGb = unit?.hardwareId === 'hw_switch_gigabit';
      for (let p = 0; p < 5; p++) {
        const t = 0.14 + p * 0.17;
        const px = xL + faceW * t;
        const py = (yTopL + yBotL) * 0.5 + dy * t + 0.8;
        const led = new Graphics();
        led
          .circle(px, py, 1.55)
          .fill({
            color: running
              ? isGb
                ? 0x22d3ee
                : PALETTE.networkBright
              : PALETTE.ledOff,
          })
          .stroke({ color: PALETTE.outline, width: 0.7 });
        led.alpha = running ? 1 : 0.45;
        visualRoot.addChild(led);
        if (running && p % 2 === 1) {
          blinkLeds.push(led);
        }
      }
      return;
    }

    if (styleKind === 'ups2u') {
      // 2U Rackmount UPS: professional dark metallic battery unit with isometric green/amber LCD
      // and 4 discrete isometric charge level segments (no thick yellow borders)
      const running = unit ? isUnitRunning(unit) : false;
      const upsHasIncident =
        unit != null &&
        (unit.status === 'OFFLINE_BROKEN' ||
          unit.status === 'THERMAL_SHUTDOWN' ||
          unit.status === 'POWER_OUTAGE');
      const chargeRatio = unit
        ? Math.max(0, Math.min(1, unit.batteryChargeRatio))
        : 1;
      const isLowBattery = running && chargeRatio < 0.35;

      // Subtle metallic top bezel bevel
      drawIsoLine(serversLayer, 0.05, 0.07, 0.95, 0.07).stroke({
        color: 0x64748b,
        width: 1.1,
        alpha: 0.72,
      });

      // Isometric LCD status display (upper-left)
      drawIsoQuad(serversLayer, 0.08, 0.17, 0.48, 0.52)
        .fill({ color: PALETTE.rackInner, alpha: 0.96 })
        .stroke({ color: 0x64748b, width: 0.8, alpha: 0.88 });

      const lcdBacklight = upsHasIncident
        ? 0x450a0a
        : !running
          ? 0x1e293b
          : isLowBattery
            ? 0x451a03
            : 0x064e3b;
      drawIsoQuad(serversLayer, 0.11, 0.21, 0.45, 0.48).fill({
        color: lcdBacklight,
        alpha: 0.96,
      });

      const lcdPrimary = upsHasIncident
        ? PALETTE.danger
        : !running
          ? PALETTE.ledOff
          : isLowBattery
            ? PALETTE.powerBright
            : PALETTE.ledGreen;
      const lcdSecondary = upsHasIncident
        ? PALETTE.danger
        : !running
          ? PALETTE.ledOff
          : PALETTE.powerBright;
      drawIsoLine(serversLayer, 0.15, 0.31, 0.41, 0.31).stroke({
        color: lcdPrimary,
        width: 1.35,
        alpha: running || upsHasIncident ? 0.95 : 0.4,
      });
      drawIsoLine(serversLayer, 0.15, 0.4, 0.33, 0.4).stroke({
        color: lcdSecondary,
        width: 1.1,
        alpha: running || upsHasIncident ? 0.85 : 0.32,
      });

      // Lower-left industrial battery intake vent grooves
      for (let vIdx = 0; vIdx < 3; vIdx++) {
        const vRow = 0.64 + vIdx * 0.095;
        drawIsoLine(serversLayer, 0.09, vRow, 0.46, vRow).stroke({
          color: PALETTE.rackInner,
          width: 1.25,
          alpha: 0.88,
        });
      }

      // 4 discrete isometric charge level segments (right half)
      drawIsoQuad(serversLayer, 0.56, 0.17, 0.91, 0.86)
        .fill({ color: PALETTE.rackInner, alpha: 0.95 })
        .stroke({ color: 0x475569, width: 0.85, alpha: 0.9 });

      const litSegments =
        !running || upsHasIncident
          ? 0
          : Math.max(1, Math.min(4, Math.round(chargeRatio * 4)));
      for (let s = 0; s < 4; s++) {
        const segV1 = 0.81 - s * 0.155;
        const segV0 = segV1 - 0.11;
        const isLit = s < litSegments;
        const segColor = upsHasIncident
          ? s === 0
            ? PALETTE.danger
            : 0x1e293b
          : !isLit
            ? 0x1e293b
            : isLowBattery
              ? PALETTE.powerBright
              : s < 3
                ? PALETTE.ledGreen
                : PALETTE.powerBright;

        const isTopActiveSeg = running && !upsHasIncident && s === litSegments - 1;
        if (isTopActiveSeg) {
          const seg = new Graphics();
          drawIsoQuad(seg, 0.61, segV0, 0.86, segV1).fill({
            color: segColor,
            alpha: 0.96,
          });
          visualRoot.addChild(seg);
          blinkLeds.push(seg);
        } else {
          drawIsoQuad(serversLayer, 0.61, segV0, 0.86, segV1).fill({
            color: segColor,
            alpha: isLit || (upsHasIncident && s === 0) ? 0.95 : 0.72,
          });
        }
      }
      return;
    }

    if (styleKind === 'blade2u') {
      // Dedicated Era 2 Blade Hypervisor Chassis: brushed silver-anthracite 2U frame,
      // 8 vertical hot-plug blade cartridges, dual brushed handles, cyan/emerald status LEDs, and OC strip
      const running = unit ? isUnitRunning(unit) : false;
      const poweredOffBlade =
        unit != null && (!unit.isPoweredOn || unit.status === 'OFFLINE_MANUAL');
      const effectiveOcTier: OverclockTier =
        unit && running ? getEffectiveOverclockTier(unit, rackEcoActive) : 0;
      const bladeHasIncident =
        unit != null &&
        (unit.status === 'OFFLINE_BROKEN' ||
          unit.status === 'OFFLINE_FAULT' ||
          unit.status === 'DISK_FULL' ||
          unit.status === 'NETWORK_ISOLATED' ||
          unit.status === 'HUNG' ||
          unit.status === 'THERMAL_SHUTDOWN');

      // Top brushed-silver bezel edge
      drawIsoQuad(serversLayer, 0.04, 0.05, 0.96, 0.12).fill({
        color: poweredOffBlade ? 0x334155 : 0x94a3b8,
        alpha: 0.92,
      });

      // Subtle OC glow bar along chassis lip
      if (running && effectiveOcTier > 0) {
        drawIsoQuad(serversLayer, 0.06, 0.06, 0.94, 0.11).fill({
          color: effectiveOcTier === 2 ? PALETTE.ocTier2 : PALETTE.ocTier1Bright,
          alpha: 0.95,
        });
      }

      // 8 vertical blade cartridges with dark separators & individual status LEDs
      const blades = 8;
      const padU = 0.07;
      const usableU = 0.86;
      const gapU = 0.015;
      const bW = (usableU - gapU * (blades - 1)) / blades;
      for (let b = 0; b < blades; b++) {
        const u0 = padU + b * (bW + gapU);
        const u1 = u0 + bW;
        drawIsoQuad(serversLayer, u0, 0.17, u1, 0.85)
          .fill({
            color: poweredOffBlade ? 0x1e293b : b % 2 === 0 ? 0x475569 : 0x3b495e,
            alpha: 0.98,
          })
          .stroke({ color: PALETTE.outline, width: 0.75, alpha: 0.92 });

        // Top eject latch tab
        drawIsoQuad(serversLayer, u0 + bW * 0.18, 0.22, u1 - bW * 0.18, 0.3)
          .fill({ color: poweredOffBlade ? 0x334155 : 0xcbd5e1, alpha: 0.85 });

        // Individual blade cyan/emerald status LED
        const [bx, by] = isoPt((u0 + u1) * 0.5, 0.42);
        const ledColor = poweredOffBlade
          ? PALETTE.ledExtinguished
          : bladeHasIncident && b === 0
            ? PALETTE.danger
            : !running
              ? PALETTE.ledOff
              : effectiveOcTier === 2
                ? b % 2 === 0
                  ? PALETTE.ocTier2
                  : PALETTE.ocTier2Glow
                : b % 2 === 0
                  ? PALETTE.computeBright
                  : PALETTE.networkBright;
        if (running && effectiveOcTier === 2 && b % 2 === 0) {
          const glowLed = new Graphics();
          glowLed.circle(bx, by, 1.35).fill({ color: ledColor });
          visualRoot.addChild(glowLed);
          ocPulseLeds.push({
            graphic: glowLed,
            tier: 2,
            phaseOffset: b * 0.65 + startBay,
          });
        } else {
          serversLayer.circle(bx, by, 1.05).fill({
            color: ledColor,
            alpha: poweredOffBlade ? 0.55 : running ? 0.98 : 0.35,
          });
        }

        // Micro airflow perforation line at bottom of blade cartridge
        drawIsoLine(serversLayer, u0 + bW * 0.3, 0.56, u0 + bW * 0.3, 0.78).stroke({
          color: PALETTE.outline,
          width: 0.8,
          alpha: 0.72,
        });
      }

      // Dual brushed silver-anthracite rack handles
      drawIsoLine(serversLayer, 0.03, 0.2, 0.03, 0.8).stroke({
        color: poweredOffBlade ? 0x475569 : 0xe2e8f0,
        width: 1.6,
        alpha: 0.92,
      });
      drawIsoLine(serversLayer, 0.97, 0.2, 0.97, 0.8).stroke({
        color: poweredOffBlade ? 0x475569 : 0xe2e8f0,
        width: 1.6,
        alpha: 0.92,
      });

      if (poweredOffBlade) {
        serversLayer
          .poly([xL, yTopL, xR, yTopL + dy, xR, yBotL + dy, xL, yBotL])
          .fill({ color: PALETTE.serverOffShade, alpha: 0.34 });
      }
      return;
    }

    if (styleKind === 'ent2u') {
      // 2U High-Density Enterprise Server: clean slate/metallic chassis matching 1U style,
      // top horizontal LED load bar, 2x3 hot-swap drive bays on left, cyan-lit industrial vent grille on right
      const running = unit ? isUnitRunning(unit) : false;
      const poweredOff2u =
        unit != null && (!unit.isPoweredOn || unit.status === 'OFFLINE_MANUAL');
      const effectiveOcTier: OverclockTier =
        unit && running ? getEffectiveOverclockTier(unit, rackEcoActive) : 0;
      const unitHasIncident =
        unit != null &&
        (unit.status === 'OFFLINE_BROKEN' ||
          unit.status === 'DISK_FULL' ||
          unit.status === 'NETWORK_ISOLATED' ||
          unit.status === 'HUNG' ||
          unit.status === 'THERMAL_SHUTDOWN');

      // 1. Clean horizontal LED load bar along top bezel edge
      drawIsoQuad(serversLayer, 0.06, 0.07, 0.94, 0.16).fill({
        color: PALETTE.rackInner,
        alpha: 0.94,
      });
      const cpuLoad = unit ? Math.max(0.18, Math.min(1, unit.cpuLoadRatio)) : 0.35;
      const loadBarColor = unitHasIncident
        ? PALETTE.danger
        : !running
          ? PALETTE.ledExtinguished
          : effectiveOcTier === 2
            ? PALETTE.ocTier2
            : effectiveOcTier === 1 || (unit?.cpuLoadRatio ?? 0) >= 0.88
              ? PALETTE.ocTier1Bright
              : PALETTE.computeBright;
      if (!poweredOff2u && (running || unitHasIncident)) {
        const barEndU = 0.08 + 0.84 * (unitHasIncident ? 1 : cpuLoad);
        drawIsoQuad(serversLayer, 0.08, 0.09, barEndU, 0.14).fill({
          color: loadBarColor,
          alpha: 0.96,
        });
      }

      // Subtle metallic seam separating top load bar from drive/vent deck
      drawIsoLine(serversLayer, 0.05, 0.2, 0.95, 0.2).stroke({
        color: 0x64748b,
        width: 0.8,
        alpha: poweredOff2u ? 0.25 : 0.58,
      });

      // 2. Double row of hot-swap drive bays (2 rows x 3 columns) on left side
      const cols = 3;
      const rows = 2;
      const uStart = 0.07;
      const bayU = 0.135;
      const gapU = 0.032;
      const vStart = 0.25;
      const bayV = 0.28;
      const gapV = 0.07;

      for (let r = 0; r < rows; r++) {
        const v0 = vStart + r * (bayV + gapV);
        const v1 = v0 + bayV;
        for (let c = 0; c < cols; c++) {
          const u0 = uStart + c * (bayU + gapU);
          const u1 = u0 + bayU;

          // Recessed hot-swap caddy slot
          drawIsoQuad(serversLayer, u0, v0, u1, v1)
            .fill({ color: PALETTE.rackInner, alpha: 0.92 })
            .stroke({
              color: 0x64748b,
              width: 0.75,
              alpha: poweredOff2u ? 0.45 : 0.9,
            });

          // Subtle drive tray latch line
          drawIsoLine(
            serversLayer,
            u0 + 0.025,
            v0 + 0.19,
            u1 - 0.025,
            v0 + 0.19,
          ).stroke({ color: 0x475569, width: 0.8, alpha: poweredOff2u ? 0.4 : 0.85 });

          // Tiny drive activity LED (extinguished when off, amber T1, pulsing red/magenta T2)
          const [ledX, ledY] = isoPt(u1 - 0.038, v0 + 0.075);
          const driveLedColor = poweredOff2u
            ? PALETTE.ledExtinguished
            : !running
              ? PALETTE.ledOff
              : effectiveOcTier === 2
                ? (r + c) % 2 === 0
                  ? PALETTE.ocTier2
                  : PALETTE.ocTier2Glow
                : effectiveOcTier === 1
                  ? PALETTE.ocTier1Bright
                  : (r + c) % 2 === 0
                    ? PALETTE.networkBright
                    : PALETTE.ledGreen;
          if (running && effectiveOcTier === 2) {
            const dLed = new Graphics();
            dLed.circle(ledX, ledY, 1.05).fill({ color: driveLedColor });
            visualRoot.addChild(dLed);
            ocPulseLeds.push({
              graphic: dLed,
              tier: 2,
              phaseOffset: (r * cols + c) * 0.9 + startBay,
            });
          } else if (running && effectiveOcTier === 0 && (r + c) % 3 === 1) {
            const dLed = new Graphics();
            dLed.circle(ledX, ledY, 0.9).fill({ color: driveLedColor });
            visualRoot.addChild(dLed);
            blinkLeds.push(dLed);
          } else {
            serversLayer.circle(ledX, ledY, 0.9).fill({
              color: driveLedColor,
              alpha: poweredOff2u ? 0.65 : running ? 0.95 : 0.3,
            });
          }
        }
      }

      // 3. Industrial ventilation grille with internal glow on right side
      drawIsoQuad(serversLayer, 0.6, 0.25, 0.93, 0.69)
        .fill({ color: PALETTE.rackInner, alpha: 0.95 })
        .stroke({
          color: 0x475569,
          width: 0.85,
          alpha: poweredOff2u ? 0.45 : 0.92,
        });

      // Internal glow behind vent louvers (warm amber/magenta on OC, extinguished when powered off)
      if (!poweredOff2u) {
        const ventGlowColor = unitHasIncident
          ? PALETTE.danger
          : effectiveOcTier === 2
            ? PALETTE.ocTier2
            : effectiveOcTier === 1
              ? PALETTE.ocTier1
              : PALETTE.compute;
        const ventGlowAlpha = !running
          ? unitHasIncident
            ? 0.2
            : 0.02
          : effectiveOcTier === 2
            ? 0.48
            : effectiveOcTier === 1
              ? 0.38
              : 0.28;
        drawIsoQuad(serversLayer, 0.63, 0.29, 0.9, 0.65).fill({
          color: ventGlowColor,
          alpha: ventGlowAlpha,
        });
      }

      // 4 crisp isometric louver slats across the grille
      for (let slat = 0; slat < 4; slat++) {
        const sv = 0.34 + slat * 0.09;
        drawIsoLine(serversLayer, 0.62, sv, 0.91, sv).stroke({
          color: 0x1e293b,
          width: 1.15,
          alpha: 0.94,
        });
      }

      // Tier 2 (+40%) emits subtle warm air particles from the 2U ventilation grille
      if (running && effectiveOcTier === 2) {
        const [vx, vy] = isoPt(0.76, 0.46);
        ocHeatOrigins.push({
          x: pos.x + vx,
          y: pos.y + vy,
        });
      }

      // Darker shading veil over powered-off 2U bay face for immediate visual distinction
      if (poweredOff2u) {
        serversLayer
          .poly([xL, yTopL, xR, yTopL + dy, xR, yBotL + dy, xL, yBotL])
          .fill({ color: PALETTE.serverOffShade, alpha: 0.38 });
      }

      // 4. Compact status LEDs neatly aligned below the ventilation grille
      if (unit) {
        const leds = getLedColors(unit, unitHasIncident, effectiveOcTier);
        const ledColors = [leds[0], leds[1], leds[2]];
        const ocGlowColor =
          effectiveOcTier === 2 ? PALETTE.ocTier2Glow : PALETTE.ocTier1Glow;
        for (let l = 0; l < ledColors.length; l++) {
          const [lx, ly] = isoPt(0.65 + l * 0.12, 0.82);
          if (running && effectiveOcTier > 0) {
            const glow = new Graphics();
            glow
              .circle(lx, ly, effectiveOcTier === 2 ? 3.5 : 3.0)
              .fill({
                color: l % 2 === 0 ? ocGlowColor : ledColors[l],
                alpha: effectiveOcTier === 2 ? 0.7 : 0.58,
              });
            visualRoot.addChild(glow);
            ocPulseLeds.push({
              graphic: glow,
              tier: effectiveOcTier === 2 ? 2 : 1,
              phaseOffset: l * 1.15 + startBay * 0.8,
            });
          }
          const led = new Graphics();
          led
            .circle(lx, ly, 1.4)
            .fill({ color: ledColors[l] })
            .stroke({ color: PALETTE.outline, width: 0.75 });
          led.alpha = poweredOff2u ? 0.65 : running ? 1 : 0.35;
          visualRoot.addChild(led);
          if (running) {
            if (effectiveOcTier === 2) {
              ocPulseLeds.push({
                graphic: led,
                tier: 2,
                phaseOffset: l * 1.15 + startBay * 0.8,
              });
            } else if (effectiveOcTier === 0 && l > 0) {
              blinkLeds.push(led);
            }
          }
        }
      }
      return;
    }

    const poweredOff1u =
      unit != null && (!unit.isPoweredOn || unit.status === 'OFFLINE_MANUAL');

    // Top bezel accent strip for 1U servers and pending holographic bays
    serversLayer
      .moveTo(xL + 1.4, yTopL + 2.1)
      .lineTo(xR - 1.4, yTopL + dy + 2.1)
      .stroke({
        color: accentColor,
        width: 1.9,
        alpha: isPending ? 0.72 : poweredOff1u ? 0.22 : 0.96,
      });

    if (styleKind === 'srv1u') {
      // 1U Server sleek horizontal intake vent slit
      const midY = (yTopL + yBotL) * 0.5;
      serversLayer
        .moveTo(xL + 3, midY + 0.8)
        .lineTo(xL + faceW * 0.52, midY + dy * 0.52 + 0.8)
        .stroke({ color: 0x0f172a, width: 1.9, alpha: 0.82 });

      // Darker shading veil over powered-off 1U bay face for immediate visual distinction
      if (poweredOff1u) {
        serversLayer
          .poly([xL, yTopL, xR, yTopL + dy, xR, yBotL + dy, xL, yBotL])
          .fill({ color: PALETTE.serverOffShade, alpha: 0.38 });
      }
    }

    // Status LEDs on the right half of each mounted 1U compute server's bezel
    if (unit) {
      const unitHasIncident =
        unit.status === 'OFFLINE_BROKEN' ||
        unit.status === 'DISK_FULL' ||
        unit.status === 'NETWORK_ISOLATED' ||
        unit.status === 'HUNG' ||
        unit.status === 'THERMAL_SHUTDOWN';
      const running = isUnitRunning(unit);
      const effectiveOcTier: OverclockTier = running
        ? getEffectiveOverclockTier(unit, rackEcoActive)
        : 0;
      const leds = getLedColors(unit, unitHasIncident, effectiveOcTier);
      const ledColors = [leds[0], leds[1], leds[2]];
      const ocGlowColor =
        effectiveOcTier === 2 ? PALETTE.ocTier2Glow : PALETTE.ocTier1Glow;

      // Tier 2 (+40%) emits subtle warm air particles from the 1U ventilation slit
      if (running && effectiveOcTier === 2) {
        const ventX = xL + faceW * 0.3;
        const ventY = (yTopL + yBotL) * 0.5 + dy * 0.3;
        ocHeatOrigins.push({
          x: pos.x + ventX,
          y: pos.y + ventY,
        });
      }

      for (let l = 0; l < ledColors.length; l++) {
        const t = 0.65 + l * 0.125;
        const lx = xL + faceW * t;
        const ly = (yTopL + yBotL) * 0.5 + dy * t;
        if (running && effectiveOcTier > 0) {
          const glow = new Graphics();
          glow
            .circle(lx, ly, effectiveOcTier === 2 ? 3.8 : 3.2)
            .fill({
              color: l % 2 === 0 ? ocGlowColor : ledColors[l],
              alpha: effectiveOcTier === 2 ? 0.7 : 0.58,
            });
          visualRoot.addChild(glow);
          ocPulseLeds.push({
            graphic: glow,
            tier: effectiveOcTier === 2 ? 2 : 1,
            phaseOffset: l * 1.15 + startBay * 0.8,
          });
        }
        const led = new Graphics();
        led
          .circle(lx, ly, 1.65)
          .fill({ color: ledColors[l] })
          .stroke({ color: PALETTE.outline, width: 0.85 });
        led.alpha = poweredOff1u ? 0.65 : running ? 1 : 0.35;
        visualRoot.addChild(led);
        if (running) {
          if (effectiveOcTier === 2) {
            ocPulseLeds.push({
              graphic: led,
              tier: 2,
              phaseOffset: l * 1.15 + startBay * 0.8,
            });
          } else if (effectiveOcTier === 0 && l > 0) {
            blinkLeds.push(led);
          }
        }
      }
    }
  };

  // A. Render Top 1U ToR Switch (bay index = payloadBays, i.e., bay 4)
  if (torMounted) {
    const isGb = torMounted.hardwareId === 'hw_switch_gigabit';
    const running = isUnitRunning(torMounted);
    drawBayFace({
      startBay: payloadBays,
      spanU: 1,
      fillColor: isGb ? 0x164e63 : 0x1e4d46,
      accentColor: !running
        ? PALETTE.danger
        : isGb
          ? 0x22d3ee
          : PALETTE.networkBright,
      styleKind: 'tor',
      unit: torMounted,
    });
  } else if (torPending) {
    const isDoor = torPending.status === 'DELIVERED_AT_DOOR';
    const isInst = torPending.status === 'INSTALLING';
    drawBayFace({
      startBay: payloadBays,
      spanU: 1,
      fillColor: isInst
        ? PALETTE.ledGreen
        : isDoor
          ? PALETTE.power
          : PALETTE.network,
      accentColor: isInst
        ? PALETTE.ledGreen
        : isDoor
          ? PALETTE.powerBright
          : PALETTE.networkBright,
      alpha: isInst ? 0.52 : isDoor ? 0.44 : 0.34,
      styleKind: 'pending',
    });
  }

  // B. Render Lower 4U Payload Bays (bottom to top: 2U Rack UPS first at bottom, then 2U Blade/Ent, then 1U servers)
  const orderedPayload = [...payloadMounted].sort((a, b) => {
    const rank = (u: HardwareInstance): number => {
      if (u.category === 'power') return 0; // Heavy 2U battery UPS always sits at rack bottom
      if (
        u.hardwareId === 'hw_blade_hypervisor' ||
        u.hardwareId === 'hw_k8s_worker_node' ||
        u.hardwareId === 'hw_gpu_ai_cluster'
      ) {
        return 1;
      }
      if (u.hardwareId === 'hw_rack_2u_ent') return 1;
      return 2;
    };
    return rank(a) - rank(b);
  });

  let bayCursor = 0;
  for (const unit of orderedPayload) {
    const spec = HARDWARE_BY_ID[unit.hardwareId];
    const spanU = Math.max(1, spec.rackUnits);
    if (bayCursor + spanU > payloadBays) break;
    const isUps = unit.category === 'power';
    const isK8s = unit.hardwareId === 'hw_k8s_worker_node';
    const isGpuAi = unit.hardwareId === 'hw_gpu_ai_cluster';
    const isBlade =
      unit.hardwareId === 'hw_blade_hypervisor' || isK8s || isGpuAi;
    const is2uEnt = unit.hardwareId === 'hw_rack_2u_ent';
    const running = isUnitRunning(unit);
    const poweredOff = !unit.isPoweredOn || unit.status === 'OFFLINE_MANUAL';
    const effectiveOcTier: OverclockTier =
      !isUps && running
        ? getEffectiveOverclockTier(unit, rackEcoActive)
        : 0;
    if (effectiveOcTier > maxOcTier) {
      maxOcTier = effectiveOcTier;
    }

    const fillColor = poweredOff
      ? PALETTE.serverOffFace
      : isUps
        ? 0x243244
        : isGpuAi
          ? 0x3b1f4a
          : isK8s
            ? 0x1e3a52
            : isBlade
              ? 0x2f3f52
              : is2uEnt
                ? 0x36475e
                : 0x334155;
    const accentColor =
      unit.status === 'OFFLINE_BROKEN' || unit.status === 'DISK_FULL'
        ? PALETTE.danger
        : poweredOff
          ? 0x475569
          : !running
            ? 0x64748b
            : isUps
              ? PALETTE.ledGreen
              : effectiveOcTier === 2
                ? PALETTE.ocTier2
                : effectiveOcTier === 1
                  ? PALETTE.ocTier1Bright
                  : isGpuAi
                    ? 0xe879f9
                    : isK8s
                      ? 0x22d3ee
                      : PALETTE.computeBright;

    drawBayFace({
      startBay: bayCursor,
      spanU,
      fillColor,
      accentColor,
      styleKind: isUps
        ? 'ups2u'
        : isBlade
          ? 'blade2u'
          : is2uEnt
            ? 'ent2u'
            : 'srv1u',
      unit,
    });
    bayCursor += spanU;
  }

  // Pending lower-4U deliveries render as translucent holographic bays tinted by delivery status
  for (const delivery of payloadPending) {
    const spec = HARDWARE_BY_ID[delivery.hardwareId];
    const spanU = Math.max(1, spec.rackUnits);
    if (bayCursor + spanU > payloadBays) break;
    const isUps = spec.category === 'power';
    const isDoor = delivery.status === 'DELIVERED_AT_DOOR';
    const isInst = delivery.status === 'INSTALLING';
    drawBayFace({
      startBay: bayCursor,
      spanU,
      fillColor: isInst
        ? PALETTE.ledGreen
        : isDoor
          ? PALETTE.power
          : isUps
            ? PALETTE.power
            : PALETTE.compute,
      accentColor: isInst
        ? PALETTE.ledGreen
        : isDoor
          ? PALETTE.powerBright
          : isUps
            ? PALETTE.powerBright
            : PALETTE.computeBright,
      alpha: isInst ? 0.5 : isDoor ? 0.42 : 0.28,
      styleKind: 'pending',
    });
    bayCursor += spanU;
  }

  // Aggregate compute stats for the cabinet
  const anyOperational = mountedUnits.some((u) => isUnitRunning(u));
  const avgLoad =
    computeMounted.length > 0
      ? computeMounted.reduce((sum, u) => sum + u.cpuLoadRatio, 0) /
        computeMounted.length
      : 0;
  const totalServedRps = computeMounted.reduce((sum, u) => sum + u.servedRps, 0);

  // Floating pill badge above cabinet (e.g. "R1 · 2/5U" or "R2 · SIN ToR")
  const pillBorder = hasIncident
    ? PALETTE.danger
    : missingOperationalTor
      ? PALETTE.power
      : rack.freeU === 0
        ? PALETTE.power
        : PALETTE.compute;
  const rackBadge = createPillBadge({
    text: missingOperationalTor
      ? `R${rackNumber} · SIN ToR`
      : `R${rackNumber} · ${rack.usedU}/${rack.totalU}U`,
    style:
      hasIncident || missingOperationalTor
        ? styles.pillDangerMono
        : styles.pillMono,
    borderColor: pillBorder,
    padX: 6,
    padY: 2,
  });
  rackBadge.position.set(0, -height - 17);
  visualRoot.addChild(rackBadge);

  // Compact RPS pill below cabinet when servers are mounted
  let rpsPill: Container | undefined;
  if (computeMounted.length > 0) {
    const allComputeOff = computeMounted.every(
      (u) => !u.isPoweredOn || u.status === 'OFFLINE_MANUAL',
    );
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
          : maxOcTier === 2
            ? PALETTE.ocTier2
            : maxOcTier === 1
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
    alertBadge = createIncidentBadge(incidentKind);
    alertBadge.position.set(halfW - 4, -height - 32);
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
