import { getEffectiveOverclockTier } from '../../engine/index.ts';
import type { HardwareInstance } from '../../engine/index.ts';
import { HALF_TILE_H, HALF_TILE_W, RACK_CABINET_HEIGHT, TILE_H, TILE_W } from '../isoMath.ts';
import { PALETTE } from '../palette.ts';
import type { PixelAtlas } from './pixelAtlas.ts';
import {
  DEFAULT_PIXEL_INK_RGBA,
  PixelBuffer,
  hexToRgba,
  hueShiftShade,
  rgbaAlpha,
  type RgbaColor,
} from './pixelBuffer.ts';

/**
 * Pure TypeScript Pixel-Art HD Hardware Bakery (Visual Refactor v3.0 — Phase 2).
 *
 * Strictly zero DOM, Canvas, PixiJS runtime, Math.random() or Date.now() dependencies
 * in buffer builders so every sprite and state variant is deterministic and testable in Vitest.
 *
 * Craft standards (02-PIXEL-ART-TECH-BIBLE.md & CEO mandate):
 * - Hue-shifted shading toward cool slate (#18222D / #1E3145) — never flat #000000
 * - Selective 1px outer outlines (sel-out #18222D)
 * - Coherent top-left zenith lighting (top bright, left/+gy mid, right/+gx cool shadow)
 * - Unmistakable visual differentiation across ON, OFF, OC1, OC2, FAULT (and BATTERY on UPS)
 */

export type HardwareVisualState = 'on' | 'off' | 'oc1' | 'oc2' | 'fault';
export type UpsVisualState = 'on' | 'off' | 'battery' | 'fault';
export type CoolingVisualState = 'on' | 'off' | 'fault';
export type RackShellVariant = 'normal' | 'eco' | 'selected' | 'tripped';
export type RackModuleVisualKind =
  | 'switch_basic'
  | 'switch_gigabit'
  | 'rack_1u'
  | 'rack_2u_ent'
  | 'ups_basic'
  | 'blade2u'
  | 'k8s_worker'
  | 'gpu_ai';
export type CoolingVisualKind = 'ac_basic' | 'crac' | 'chiller' | 'liquid_loop';

export const HARDWARE_VISUAL_STATES: readonly HardwareVisualState[] = [
  'on',
  'off',
  'oc1',
  'oc2',
  'fault',
];
export const UPS_VISUAL_STATES: readonly UpsVisualState[] = [
  'on',
  'off',
  'battery',
  'fault',
];
export const COOLING_VISUAL_STATES: readonly CoolingVisualState[] = [
  'on',
  'off',
  'fault',
];
export const RACK_SHELL_VARIANTS: readonly RackShellVariant[] = [
  'normal',
  'eco',
  'selected',
  'tripped',
];
export const RACK_MODULE_KINDS: readonly RackModuleVisualKind[] = [
  'switch_basic',
  'switch_gigabit',
  'rack_1u',
  'rack_2u_ent',
  'ups_basic',
  'blade2u',
  'k8s_worker',
  'gpu_ai',
];
export const COOLING_VISUAL_KINDS: readonly CoolingVisualKind[] = [
  'ac_basic',
  'crac',
  'chiller',
  'liquid_loop',
];

/**
 * Canonical 10U Rack Cabinet sprite geometry (exact 1-tile flush isometric footprint:
 * HALF_TILE_W=32, HALF_TILE_H=16 -> 0px lateral gap between adjacent racks in a row,
 * RACK_CABINET_HEIGHT=56 -> 5px exact integer pitch per U across 10U = 50px bay).
 */
export const RACK_SHELL_SPRITE_W = 68;
export const RACK_SHELL_SPRITE_H = 92;
export const RACK_SHELL_BASE_CX = 34;
export const RACK_SHELL_BASE_CY = 74;
export const RACK_SHELL_HALF_W = HALF_TILE_W;
export const RACK_SHELL_HALF_H = HALF_TILE_H;
export const RACK_BAY_LOCAL_X = 3;
export const RACK_BAY_WIDTH = 26;
export const RACK_SLOT_PITCH_PX = 5;
export const RACK_BAY_TOP_LOCAL_Y = -39;
export const RACK_MODULE_ISO_RISE = 13;

export function resolveHardwareVisualState(
  unit: HardwareInstance,
  hasIncident: boolean,
  ecoModeActive = false,
): HardwareVisualState {
  if (!unit.isPoweredOn || unit.status === 'OFFLINE_MANUAL') {
    return 'off';
  }
  if (
    hasIncident ||
    unit.status === 'OFFLINE_FAULT' ||
    unit.status === 'OFFLINE_BROKEN' ||
    unit.status === 'THERMAL_SHUTDOWN' ||
    unit.status === 'THERMAL_THROTTLED' ||
    unit.status === 'DISK_FULL' ||
    unit.status === 'HUNG' ||
    unit.status === 'NETWORK_ISOLATED' ||
    unit.status === 'POWER_OUTAGE'
  ) {
    return 'fault';
  }
  const ocTier = getEffectiveOverclockTier(unit, ecoModeActive);
  if (ocTier === 2) return 'oc2';
  if (ocTier === 1) return 'oc1';
  return 'on';
}

export function resolveUpsVisualState(
  unit: HardwareInstance,
  hasIncident: boolean,
  isBreakerTripped = false,
): UpsVisualState {
  if (!unit.isPoweredOn || unit.status === 'OFFLINE_MANUAL') {
    return 'off';
  }
  if (
    hasIncident ||
    unit.status === 'OFFLINE_FAULT' ||
    unit.status === 'OFFLINE_BROKEN' ||
    unit.status === 'THERMAL_SHUTDOWN'
  ) {
    return 'fault';
  }
  if (isBreakerTripped || unit.status === 'POWER_OUTAGE') {
    return 'battery';
  }
  return 'on';
}

export function resolveCoolingVisualState(
  unit: HardwareInstance,
  hasIncident: boolean,
): CoolingVisualState {
  if (!unit.isPoweredOn || unit.status === 'OFFLINE_MANUAL') {
    return 'off';
  }
  if (
    hasIncident ||
    unit.status === 'OFFLINE_FAULT' ||
    unit.status === 'OFFLINE_BROKEN' ||
    unit.status === 'THERMAL_SHUTDOWN' ||
    unit.status === 'THERMAL_THROTTLED' ||
    unit.status === 'POWER_OUTAGE'
  ) {
    return 'fault';
  }
  return 'on';
}

export function resolveRackModuleKind(
  hardwareId: HardwareInstance['hardwareId'],
): RackModuleVisualKind {
  switch (hardwareId) {
    case 'hw_switch_basic':
      return 'switch_basic';
    case 'hw_switch_gigabit':
      return 'switch_gigabit';
    case 'hw_rack_2u_ent':
      return 'rack_2u_ent';
    case 'hw_ups_basic':
      return 'ups_basic';
    case 'hw_blade_hypervisor':
      return 'blade2u';
    case 'hw_k8s_worker_node':
      return 'k8s_worker';
    case 'hw_gpu_ai_cluster':
      return 'gpu_ai';
    case 'hw_rack_1u':
    default:
      return 'rack_1u';
  }
}

export function resolveCoolingVisualKind(
  hardwareId: HardwareInstance['hardwareId'],
): CoolingVisualKind {
  switch (hardwareId) {
    case 'hw_cooling_crac':
      return 'crac';
    case 'hw_cooling_chiller':
      return 'chiller';
    case 'hw_cooling_liquid_loop':
      return 'liquid_loop';
    case 'hw_cooling_ac_basic':
    default:
      return 'ac_basic';
  }
}

/**
 * Helper: fills a parallelogram aligned to the 2:1 isometric left-front (+gy) face.
 * `u` goes from 0 (left corner) to `spanW` (center vertical ridge).
 * `yAt(u)` increases downward at exact 2:1 slope (+0.5px per +1px right).
 */
function fillIsoLeftQuad(
  buf: PixelBuffer,
  x0: number,
  y0Top: number,
  spanW: number,
  h: number,
  rgba: RgbaColor,
): void {
  const w = Math.max(1, Math.round(spanW));
  const ht = Math.max(1, Math.round(h));
  for (let u = 0; u < w; u++) {
    const dy = Math.floor((u + 1) / 2);
    buf.drawVLine(x0 + u, y0Top + dy, y0Top + dy + ht - 1, rgba);
  }
}

/**
 * Helper: fills a parallelogram aligned to the 2:1 isometric right (+gx) face.
 * `u` goes from 0 (center ridge) to `spanW` (right corner).
 * `yAt(u)` decreases upward at exact 2:1 slope (-0.5px per +1px right).
 */
function fillIsoRightQuad(
  buf: PixelBuffer,
  x0: number,
  y0Top: number,
  spanW: number,
  h: number,
  rgba: RgbaColor,
): void {
  const w = Math.max(1, Math.round(spanW));
  const ht = Math.max(1, Math.round(h));
  for (let u = 0; u < w; u++) {
    const dy = -Math.floor((u + 1) / 2);
    buf.drawVLine(x0 + u, y0Top + dy, y0Top + dy + ht - 1, rgba);
  }
}

function getStateColors(state: HardwareVisualState): {
  readonly ledA: RgbaColor;
  readonly ledB: RgbaColor;
  readonly ledC: RgbaColor;
  readonly accent: RgbaColor;
  readonly shadeShift: number;
  readonly ventGlow: RgbaColor | null;
} {
  switch (state) {
    case 'off':
      return {
        ledA: hexToRgba(0x202a35),
        ledB: hexToRgba(0x1b242e),
        ledC: hexToRgba(0x202a35),
        accent: hexToRgba(0x2a3440),
        shadeShift: -0.42,
        ventGlow: null,
      };
    case 'oc1':
      return {
        ledA: hexToRgba(PALETTE.ocTier1Bright),
        ledB: hexToRgba(PALETTE.ocTier1),
        ledC: hexToRgba(PALETTE.ocTier1Glow),
        accent: hexToRgba(PALETTE.ocTier1),
        shadeShift: 0.04,
        ventGlow: hexToRgba(PALETTE.ocTier1, 90),
      };
    case 'oc2':
      return {
        ledA: hexToRgba(PALETTE.ocTier2),
        ledB: hexToRgba(PALETTE.ocTier2Glow),
        ledC: hexToRgba(0xff5252),
        accent: hexToRgba(PALETTE.ocTier2),
        shadeShift: 0.06,
        ventGlow: hexToRgba(0xf97316, 150),
      };
    case 'fault':
      return {
        ledA: hexToRgba(PALETTE.ledRed),
        ledB: hexToRgba(PALETTE.ledAmber),
        ledC: hexToRgba(PALETTE.ledRed),
        accent: hexToRgba(PALETTE.ledRed),
        shadeShift: -0.14,
        ventGlow: hexToRgba(PALETTE.ledRed, 110),
      };
    case 'on':
    default:
      return {
        ledA: hexToRgba(PALETTE.ledGreen),
        ledB: hexToRgba(PALETTE.cableCyan),
        ledC: hexToRgba(PALETTE.ledGreen),
        accent: hexToRgba(PALETTE.cableCyan),
        shadeShift: 0,
        ventGlow: null,
      };
  }
}

/**
 * 1. Flush 10U Isometric Rack Cabinet Shell (68x92 px, exact 1-tile base HALF_TILE_W=32,
 * HALF_TILE_H=16, height 56px -> 5px per U slot).
 * Strictly EMPTY by default: hollow dark cavity, subtle vertical mounting rails with
 * rack-nut holes every 5px, ZERO pre-filled server faceplates, and ZERO LEDs.
 */
export function buildRackCabinet5uShellBuffer(variant: RackShellVariant): PixelBuffer {
  const buf = new PixelBuffer(RACK_SHELL_SPRITE_W, RACK_SHELL_SPRITE_H);
  const cx = RACK_SHELL_BASE_CX;
  const cy = RACK_SHELL_BASE_CY;
  const hw = RACK_SHELL_HALF_W;
  const hh = RACK_SHELL_HALF_H;
  const h = RACK_CABINET_HEIGHT;
  const topCy = cy - h;

  const isTripped = variant === 'tripped';
  const baseTop = isTripped ? 0x2c3540 : 0x455260;
  const baseLeft = isTripped ? 0x212a34 : 0x313d49;
  const baseRight = isTripped ? 0x1d2631 : 0x26323f;

  const topColor = hexToRgba(baseTop);
  const leftColor = hexToRgba(baseLeft);
  const rightColor = hexToRgba(baseRight);
  const ridgeColor = hexToRgba(hueShiftShade(baseRight, -0.25));
  const hiTop = hexToRgba(hueShiftShade(baseTop, 0.24));
  const cavityBg = hexToRgba(0x111923);
  const cavityShadow = hexToRgba(0x16202c);
  const railColor = hexToRgba(0x47586a);
  const railHole = hexToRgba(0x18222d);
  const railTick = hexToRgba(0x2c3947);

  // Main chassis prism (exact 1-tile footprint for 0px gap between adjacent racks)
  buf.fillIsoPrism({
    cx,
    cy,
    halfW: hw,
    halfH: hh,
    height: h,
    topColor,
    leftColor,
    rightColor,
    seamColor: ridgeColor,
  });

  // Top bezel crisp specular edges (top-left light source)
  buf.strokeIsoDiamond(cx, topCy, hw - 1, hh - 1, hexToRgba(hueShiftShade(baseTop, 0.14)));
  buf.drawIsoLine2to1(cx - hw + 2, topCy, Math.min(hh - 2, 13), 1, -1, hiTop);

  // Recessed rear-center roof cable-entry grommet (matches getRoofGrommetAnchor for rack10u)
  const gromX = cx - 7;
  const gromY = topCy - 4;
  buf.fillIsoDiamond(gromX, gromY, 6, 3, hexToRgba(0x141d28));
  buf.strokeIsoDiamond(gromX, gromY, 6, 3, hexToRgba(0x526478));

  // Optional variant trim on roof edge
  if (variant === 'eco') {
    buf.strokeIsoDiamond(cx, topCy, hw - 2, hh - 2, hexToRgba(0x34d399, 220));
  } else if (variant === 'selected') {
    buf.strokeIsoDiamond(cx, topCy, hw - 1, hh - 1, hexToRgba(PALETTE.cableCyan));
  } else if (variant === 'tripped') {
    buf.drawIsoLine2to1(cx - hw + 6, topCy + 3, 10, 1, 1, hexToRgba(PALETTE.ledAmber));
  }

  // Left (+gy) SW vented side panel
  const sideX = cx - hw + 3;
  const sideTopY = topCy + 7;
  const sideW = hw - 6;
  fillIsoLeftQuad(buf, sideX, sideTopY, sideW, h - 12, hexToRgba(0x232f3c));
  for (let row = 0; row < 2; row++) {
    const ventY = sideTopY + 7 + row * 22;
    for (let k = 0; k < 3; k++) {
      fillIsoLeftQuad(buf, sideX + 4, ventY + k * 3, sideW - 8, 1, hexToRgba(0x18222d));
    }
  }

  // Right (+gx) SE front face: HOLLOW 10U bay cavity (0 fake servers, 0 LEDs)
  const bayX = cx + RACK_BAY_LOCAL_X;
  const bayTopY = cy + RACK_BAY_TOP_LOCAL_Y; // 35
  const bayW = RACK_BAY_WIDTH; // 26
  const bayH = RACK_SLOT_PITCH_PX * 10; // 50
  fillIsoRightQuad(buf, bayX, bayTopY, bayW, bayH, cavityBg);
  // Subtle inner left vertical depth shadow inside the hollow cabinet
  fillIsoRightQuad(buf, bayX, bayTopY, 2, bayH, cavityShadow);

  // Subtle vertical metallic mounting rails at u = 2 (cx + 2) and u = 29 (cx + 29)
  const leftRailX = bayX - 1;
  const rightRailX = bayX + bayW;
  const rightRailTopY = bayTopY - Math.floor((bayW + 1) / 2);
  for (let y = 0; y < bayH; y++) {
    const isHole = y % RACK_SLOT_PITCH_PX === 2;
    buf.setPixel(leftRailX, bayTopY + y, isHole ? railHole : railColor);
    buf.setPixel(rightRailX, rightRailTopY + y, isHole ? railHole : railColor);
  }

  // Tiny 1px horizontal slot ticks ONLY on the side rails (keeps interior unmistakably hollow)
  for (let u = 0; u <= 10; u++) {
    const yTick = u * RACK_SLOT_PITCH_PX;
    buf.setPixel(bayX, bayTopY + yTick, railTick);
    buf.setPixel(bayX + bayW - 1, bayTopY + yTick - RACK_MODULE_ISO_RISE, railTick);
  }

  // Solid base plinth lip
  fillIsoLeftQuad(buf, cx - hw + 1, cy - 2, hw - 2, 3, hexToRgba(0x1b242f));
  fillIsoRightQuad(buf, cx, cy + hh - 3, hw - 1, 3, hexToRgba(0x18212b));

  // Selected corner ticks
  if (variant === 'selected') {
    const sel = hexToRgba(PALETTE.cableCyan);
    buf.fillRect(cx - hw, cy - 3, 2, 4, sel);
    buf.fillRect(cx + hw - 2, cy - 3, 2, 4, sel);
    buf.fillRect(cx - 2, cy + hh - 2, 4, 2, sel);
  }

  // Crisp 1px selective outer outline (#18222D)
  buf.applyOuterOutline(DEFAULT_PIXEL_INK_RGBA, hexToRgba(hueShiftShade(baseTop, -0.38)));

  return buf;
}

/**
 * 2. Pixel-Exact Modular Rack Bay Faceplates aligned to the SE (+gx) front face of the
 * 10U Rack Cabinet shell (`fillIsoRightQuad`, width = 26px):
 * - 1U (`rack_1u`, `switch_basic`, `switch_gigabit`): 26x18 buffer, hFace = 5px (1 slot)
 * - 2U (`rack_2u_ent`, `ups_basic`, `blade2u`, `k8s_worker`, `gpu_ai`): 26x23 buffer,
 *   hFace = 10px (2 contiguous slots, unified tall fascia with NO mid-split!)
 */
export function buildRackModuleFaceplateBuffer(
  kind: RackModuleVisualKind,
  state: HardwareVisualState,
): PixelBuffer {
  const is2u =
    kind === 'rack_2u_ent' ||
    kind === 'ups_basic' ||
    kind === 'blade2u' ||
    kind === 'k8s_worker' ||
    kind === 'gpu_ai';
  const w = RACK_BAY_WIDTH; // 26
  const hFace = is2u ? RACK_SLOT_PITCH_PX * 2 : RACK_SLOT_PITCH_PX; // 10 or 5
  const y0Top = RACK_MODULE_ISO_RISE; // 13
  const bufH = hFace + y0Top; // 23 or 18
  const buf = new PixelBuffer(w, bufH);
  const st = getStateColors(state);

  const baseBody =
    kind === 'switch_basic'
      ? 0x2b4b60
      : kind === 'switch_gigabit'
        ? 0x255069
        : kind === 'ups_basic'
          ? 0x303b48
          : kind === 'blade2u'
            ? 0x39506e
            : kind === 'k8s_worker'
              ? 0x2e4e6e
              : kind === 'gpu_ai'
                ? 0x443866
                : kind === 'rack_2u_ent'
                  ? 0x4c6076
                  : 0x44566a;

  const fasciaHex = hueShiftShade(baseBody, st.shadeShift);
  const fasciaRgba = hexToRgba(fasciaHex);
  const bezelDark = hexToRgba(hueShiftShade(fasciaHex, -0.45));
  const bezelHi = hexToRgba(
    state === 'off' ? hueShiftShade(fasciaHex, 0.1) : hueShiftShade(fasciaHex, 0.28),
  );
  const sepInk = hexToRgba(0x18222d);

  // Unified faceplate body
  fillIsoRightQuad(buf, 0, y0Top, w, hFace, fasciaRgba);
  // Crisp top highlight lip (row 0)
  for (let u = 0; u < w; u++) {
    buf.setPixel(u, y0Top - Math.floor((u + 1) / 2), bezelHi);
  }
  // Crisp bottom separator seam (last row) so stacked 1U/2U modules never visually merge
  for (let u = 0; u < w; u++) {
    buf.setPixel(u, y0Top - Math.floor((u + 1) / 2) + hFace - 1, sepInk);
  }

  // Overheat / OC subtle grille tint
  if (st.ventGlow !== null) {
    fillIsoRightQuad(buf, 1, y0Top + 1, w - 2, hFace - 2, st.ventGlow);
  }

  const pyAt = (u: number, row: number): number => y0Top - Math.floor((u + 1) / 2) + row;

  if (kind === 'switch_basic' || kind === 'switch_gigabit') {
    // 1U ToR Switch: crisp horizontal row of RJ45/SFP port LEDs
    const count = kind === 'switch_gigabit' ? 8 : 6;
    const step = kind === 'switch_gigabit' ? 2 : 3;
    for (let i = 0; i < count; i++) {
      const u = 2 + i * step;
      const ledCol =
        state === 'off'
          ? hexToRgba(0x1d2631)
          : state === 'fault' && i % 2 === 0
            ? hexToRgba(PALETTE.ledRed)
            : state === 'on'
              ? hexToRgba(kind === 'switch_gigabit' ? PALETTE.cableCyan : PALETTE.ledGreen)
              : st.ledA;
      buf.setPixel(u, pyAt(u, 1), sepInk);
      buf.setPixel(u, pyAt(u, 2), ledCol);
      buf.setPixel(u, pyAt(u, 3), sepInk);
    }
    // Right-edge status LED
    buf.setPixel(22, pyAt(22, 2), st.ledB);
    buf.setPixel(23, pyAt(23, 2), st.ledA);
  } else if (kind === 'rack_1u') {
    // 1U thin chassis: 3 recessed horizontal drive slots + crisp right-edge LED pair
    for (let b = 0; b < 3; b++) {
      const bx = 2 + b * 6;
      fillIsoRightQuad(buf, bx, pyAt(bx, 1), 4, 2, bezelDark);
      buf.setPixel(bx + 1, pyAt(bx + 1, 2), st.accent);
    }
    buf.setPixel(21, pyAt(21, 2), st.ledB);
    buf.setPixel(23, pyAt(23, 2), st.ledA);
    buf.setPixel(24, pyAt(24, 2), st.ledA);
  } else if (kind === 'rack_2u_ent') {
    // 2U unified tall chassis: 4 tall vertical hot-swap drive caddies + bold 2x3 LED cluster
    for (let c = 0; c < 4; c++) {
      const bx = 2 + c * 5;
      fillIsoRightQuad(buf, bx, pyAt(bx, 2), 3, 6, bezelDark);
      const latchCol = state === 'off' ? hexToRgba(0x2d3744) : c === 0 ? st.ledA : st.accent;
      buf.drawVLine(bx + 1, pyAt(bx + 1, 3), pyAt(bx + 1, 6), latchCol);
    }
    for (let r = 0; r < 3; r++) {
      buf.setPixel(22, pyAt(22, 2 + r * 2), r === 1 ? st.ledB : st.ledA);
      buf.setPixel(23, pyAt(23, 2 + r * 2), r === 0 ? st.ledC : st.ledA);
    }
  } else if (kind === 'blade2u') {
    // 2U Era 2 Blade Hypervisor: 4 tall vertical blade bays with sky-blue vertical accents
    for (let b = 0; b < 4; b++) {
      const bx = 2 + b * 5;
      fillIsoRightQuad(buf, bx, pyAt(bx, 1), 4, 7, bezelDark);
      const accent = state === 'off' ? bezelDark : hexToRgba(0x38bdf8);
      buf.drawVLine(bx + 1, pyAt(bx + 1, 2), pyAt(bx + 1, 6), accent);
      buf.setPixel(bx + 2, pyAt(bx + 2, 3), st.ledA);
    }
    buf.setPixel(23, pyAt(23, 2), st.ledA);
    buf.setPixel(23, pyAt(23, 5), st.ledB);
  } else if (kind === 'k8s_worker') {
    // 2U Era 3 K8s Worker Node: continuous cyan top header stripe + 2-row pod vents
    fillIsoRightQuad(buf, 1, pyAt(1, 1), w - 2, 2, state === 'off' ? bezelDark : st.accent);
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 5; col++) {
        const bx = 2 + col * 4;
        fillIsoRightQuad(buf, bx, pyAt(bx, 4 + row * 2), 3, 1, bezelDark);
        if ((row + col) % 2 === 0 && state !== 'off') {
          buf.setPixel(bx + 1, pyAt(bx + 1, 4 + row * 2), st.ledB);
        }
      }
    }
    buf.setPixel(23, pyAt(23, 5), st.ledA);
    buf.setPixel(23, pyAt(23, 7), st.ledC);
  } else if (kind === 'gpu_ai') {
    // 2U Era 4 Tensor GPU AI Cluster: 5 tall copper/magenta vertical heatsink fins
    for (let f = 0; f < 5; f++) {
      const bx = 2 + f * 4;
      fillIsoRightQuad(buf, bx, pyAt(bx, 2), 2, 6, bezelDark);
      const finCol =
        state === 'off'
          ? bezelDark
          : f % 2 === 0
            ? hexToRgba(PALETTE.ocTier2Glow)
            : hexToRgba(PALETTE.cableCyan);
      buf.drawVLine(bx + 2, pyAt(bx + 2, 2), pyAt(bx + 2, 6), finCol);
    }
    buf.setPixel(23, pyAt(23, 3), st.ledA);
    buf.setPixel(23, pyAt(23, 6), st.ledC);
  } else if (kind === 'ups_basic') {
    // 2U Rackmount Battery UPS: prominent 7x5 LCD readout + 3 vertical cooling louvers
    fillIsoRightQuad(buf, 2, pyAt(2, 2), 7, 5, hexToRgba(0x141d28));
    fillIsoRightQuad(
      buf,
      3,
      pyAt(3, 3),
      5,
      3,
      state === 'off' ? hexToRgba(0x212b36) : st.ledA,
    );
    for (let b = 0; b < 3; b++) {
      const bx = 12 + b * 3;
      fillIsoRightQuad(buf, bx, pyAt(bx, 2), 2, 6, bezelDark);
      buf.setPixel(bx, pyAt(bx, 4), st.ledB);
    }
    buf.setPixel(23, pyAt(23, 5), st.ledC);
  }

  // Distinct FAULT alert marker on left edge of fascia
  if (state === 'fault') {
    fillIsoRightQuad(buf, 1, pyAt(1, 1), 3, Math.min(3, hFace - 2), hexToRgba(PALETTE.ledRed));
    buf.setPixel(2, pyAt(2, 2), hexToRgba(PALETTE.ledAmber));
  }

  return buf;
}

/**
 * 3. Standalone Floor 1U/2U Server (rare fallback when compute unit has rackId === null).
 */
export function buildStandaloneServerBuffer(
  isEnterprise: boolean,
  state: HardwareVisualState,
): PixelBuffer {
  const buf = new PixelBuffer(52, 64);
  const cx = 26;
  const cy = 50;
  const hw = 20;
  const hh = 10;
  const h = isEnterprise ? 26 : 18;
  const st = getStateColors(state);

  const baseTop = isEnterprise ? 0x526478 : 0x4b5b6c;
  const top = hexToRgba(hueShiftShade(baseTop, st.shadeShift));
  const left = hexToRgba(hueShiftShade(baseTop, st.shadeShift - 0.18));
  const right = hexToRgba(hueShiftShade(baseTop, st.shadeShift - 0.34));

  buf.fillIsoPrism({
    cx,
    cy,
    halfW: hw,
    halfH: hh,
    height: h,
    topColor: top,
    leftColor: left,
    rightColor: right,
    seamColor: hexToRgba(0x1f2a36),
  });

  // Front-left drive bays & LEDs
  const bayTop = cy - h + 4;
  fillIsoLeftQuad(buf, cx - hw + 3, bayTop, hw - 5, h - 8, hexToRgba(0x1a232e));
  for (let i = 0; i < 4; i++) {
    const px = cx - hw + 5 + i * 3;
    const py = bayTop + 4 + Math.floor((i * 3) / 2);
    buf.setPixel(px, py, st.ledA);
    buf.setPixel(px, py + 4, st.ledB);
  }
  if (st.ventGlow !== null) {
    fillIsoLeftQuad(buf, cx - hw + 4, bayTop + 1, hw - 7, h - 10, st.ventGlow);
  }

  buf.applyOuterOutline(DEFAULT_PIXEL_INK_RGBA);
  return buf;
}

/**
 * 4. Compact Floor Tower Server (`hw_tower_recycled`, 44x70px) with front intake grille,
 * power button LED, side vents, and all 5 visual states.
 */
export function buildTowerServerBuffer(state: HardwareVisualState): PixelBuffer {
  const buf = new PixelBuffer(44, 70);
  const cx = 22;
  const cy = 57;
  const hw = 16;
  const hh = 8;
  const h = 42;
  const st = getStateColors(state);

  const baseTop = 0x738496;
  const baseLeft = 0x455668;
  const baseRight = 0x2c3a48;

  buf.fillIsoPrism({
    cx,
    cy,
    halfW: hw,
    halfH: hh,
    height: h,
    topColor: hexToRgba(hueShiftShade(baseTop, st.shadeShift)),
    leftColor: hexToRgba(hueShiftShade(baseLeft, st.shadeShift)),
    rightColor: hexToRgba(hueShiftShade(baseRight, st.shadeShift)),
    seamColor: hexToRgba(0x1c2632),
  });

  const topCy = cy - h;
  // Crisp top highlight bevel
  buf.drawIsoLine2to1(cx - hw + 2, topCy, 6, 1, -1, hexToRgba(hueShiftShade(baseTop, 0.24)));

  // Top front optical / USB bay accents on left face
  const faceX = cx - hw + 3;
  const faceY = topCy + 5;
  fillIsoLeftQuad(buf, faceX, faceY, hw - 5, 6, hexToRgba(0x1e2936));
  fillIsoLeftQuad(buf, faceX + 1, faceY + 2, hw - 8, 2, hexToRgba(0x3a4a5c));

  // Power button LED
  buf.fillRect(faceX + 2, faceY + 9, 2, 2, st.ledA);
  buf.setPixel(faceX + 6, faceY + 11, st.ledB);
  buf.setPixel(faceX + 8, faceY + 12, st.ledC);

  // Dark front circular fan intake housing (animated fan sprite overlays here)
  const fanCx = cx - 7;
  const fanCy = cy - 15;
  buf.fillRect(fanCx - 4, fanCy - 5, 9, 11, hexToRgba(0x18222d));
  buf.fillRect(fanCx - 3, fanCy - 4, 7, 9, hexToRgba(0x23303d));

  // Overheat / OC glow inside front intake
  if (st.ventGlow !== null) {
    buf.fillRect(fanCx - 3, fanCy - 4, 7, 9, st.ventGlow);
  }

  // Right side diagonal vent slots
  for (let i = 0; i < 4; i++) {
    fillIsoRightQuad(buf, cx + 3, topCy + 16 + i * 6, hw - 7, 2, hexToRgba(0x1b242f));
  }

  // Rubberized plinth feet
  buf.fillRect(cx - hw + 2, cy - 1, 3, 2, hexToRgba(0x19232e));
  buf.fillRect(cx - 1, cy + hh - 2, 3, 2, hexToRgba(0x19232e));

  buf.applyOuterOutline(DEFAULT_PIXEL_INK_RGBA);
  return buf;
}

/**
 * Animated pixelated intake fan rotor frames (0, 1, 2) for floor towers.
 */
export function buildTowerFanFrameBuffer(frame: 0 | 1 | 2): PixelBuffer {
  const buf = new PixelBuffer(12, 14);
  const cx = 6;
  const cy = 7;
  const blade = hexToRgba(0x8da0b3);
  const bladeDark = hexToRgba(0x5d7082);
  const hub = hexToRgba(0xd0dce8);

  if (frame === 0) {
    buf.drawVLine(cx, cy - 4, cy + 4, blade);
    buf.drawHLine(cx - 3, cx + 3, cy, bladeDark);
  } else if (frame === 1) {
    buf.drawLine(cx - 3, cy - 3, cx + 3, cy + 3, blade);
    buf.drawLine(cx + 3, cy - 3, cx - 3, cy + 3, bladeDark);
  } else {
    buf.drawLine(cx - 1, cy - 4, cx + 1, cy + 4, blade);
    buf.drawLine(cx - 3, cy + 2, cx + 3, cy - 2, bladeDark);
  }
  buf.fillRect(cx - 1, cy - 1, 2, 2, hub);
  return buf;
}

/**
 * 5. Perimeter Firewall / Edge Router (`hw_firewall_edge`, 52x80px).
 * Tall sleek network demarcation cabinet standing flush on the Back-Left wall (`gx = 0`)
 * with crisp fiber port LEDs, upper patch panel, and roof cable-riser grommet collar.
 */
export function buildFirewallEdgeBuffer(state: HardwareVisualState): PixelBuffer {
  const buf = new PixelBuffer(52, 80);
  const cx = 26;
  const cy = 67;
  const hw = 18;
  const hh = 9;
  const h = 52;
  const st = getStateColors(state);

  const baseTop = 0x4b6a7d;
  const baseLeft = 0x324c5c;
  const baseRight = 0x223644;

  // Solid steel plinth base
  buf.fillIsoPrism({
    cx,
    cy: cy + 1,
    halfW: hw + 1,
    halfH: hh + 1,
    height: 4,
    topColor: hexToRgba(0x2d3a48),
    leftColor: hexToRgba(0x202b36),
    rightColor: hexToRgba(0x18212b),
  });

  // Tall network chassis prism
  buf.fillIsoPrism({
    cx,
    cy: cy - 3,
    halfW: hw,
    halfH: hh,
    height: h,
    topColor: hexToRgba(hueShiftShade(baseTop, st.shadeShift)),
    leftColor: hexToRgba(hueShiftShade(baseLeft, st.shadeShift)),
    rightColor: hexToRgba(hueShiftShade(baseRight, st.shadeShift)),
    seamColor: hexToRgba(0x16242f),
  });

  const topCy = cy - 3 - h;

  // Roof highlight bevel & centered cable-riser grommet (exact match to getRoofGrommetAnchor)
  buf.drawIsoLine2to1(cx - hw + 2, topCy, 8, 1, -1, hexToRgba(hueShiftShade(baseTop, 0.25)));
  buf.fillIsoDiamond(cx, topCy, 6, 3, hexToRgba(0x141d28));
  buf.strokeIsoDiamond(cx, topCy, 6, 3, hexToRgba(0x64748b));

  // Right (+gx) face: recessed SFP fiber patch bay facing directly into the CPD
  fillIsoRightQuad(buf, cx + 2, topCy + hh + 5, hw - 5, 22, hexToRgba(0x16222d));
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 6; i++) {
      const px = cx + 4 + i * 2;
      const py = topCy + hh + 9 + row * 6 - Math.floor((i * 2) / 2);
      const col =
        state === 'off'
          ? hexToRgba(0x222e3a)
          : state === 'fault' && (i + row) % 2 === 0
            ? hexToRgba(PALETTE.ledRed)
            : row === 0
              ? st.ledB
              : st.ledA;
      buf.setPixel(px, py, col);
      buf.setPixel(px, py + 1, hexToRgba(0x1e2c3a));
    }
  }
  // Lower side vents on +gx face
  for (let v = 0; v < 4; v++) {
    fillIsoRightQuad(buf, cx + 3, topCy + hh + 33 + v * 4, hw - 7, 1, hexToRgba(0x1b2733));
  }

  // Left (+gy) face: crisp shield accent bar + status panel + vertical ventilation louvers
  fillIsoLeftQuad(
    buf,
    cx - hw + 3,
    topCy + 6,
    hw - 6,
    4,
    state === 'off' ? hexToRgba(0x1e2c36) : st.accent,
  );
  fillIsoLeftQuad(buf, cx - hw + 3, topCy + 13, hw - 6, 12, hexToRgba(0x182430));
  buf.fillRect(cx - hw + 6, topCy + 18, 2, 2, st.ledA);
  buf.fillRect(cx - hw + 10, topCy + 20, 2, 2, st.ledB);
  for (let v = 0; v < 4; v++) {
    fillIsoLeftQuad(buf, cx - hw + 3, topCy + 31 + v * 4, hw - 6, 1, hexToRgba(0x1e2b38));
  }

  buf.applyOuterOutline(DEFAULT_PIXEL_INK_RGBA);
  return buf;
}

/**
 * 6. Iconic Elongated Rectangular Industrial Yellow Generator / Floor UPS (`hw_ups_floor`, 84x68px).
 * Faithful to the CEO's reference image: long rectangular ochre-yellow diesel/UPS enclosure
 * (#F6C33D/#DF9F20/#B07814), dark recessed double louver bays, panel latches, control LEDs,
 * top exhaust muffler pipe, dark steel skid base, and red/charcoal power conduits.
 */
export function buildGeneratorUpsBuffer(state: UpsVisualState): PixelBuffer {
  const buf = new PixelBuffer(84, 68);
  const isOff = state === 'off';
  const isBattery = state === 'battery';
  const isFault = state === 'fault';

  const topHex = isOff ? 0x9b8347 : isFault ? 0xd9a82b : 0xf6c33d;
  const frontLongHex = isOff ? 0x7a6635 : isFault ? 0xb8841c : 0xdf9f20;
  const frontShortHex = isOff ? 0x5c4c26 : isFault ? 0x8f6212 : 0xb07814;

  // Elongated horizontal 2:1 isometric footprint faithful to reference image
  const gxLen = 36; // +36px x, +18px y along +gx
  const gxDy = 18;
  const gyLen = 20; // -20px x, +10px y along +gy
  const gyDy = 10;
  const baseBackX = 32;
  const baseBackY = 38;

  const drawAsymIsoPrism = (
    bx: number,
    by: number,
    height: number,
    cTop: number,
    cLeft: number,
    cRight: number,
  ): void => {
    const topRgba = hexToRgba(cTop);
    const leftRgba = hexToRgba(cLeft);
    const rightRgba = hexToRgba(cRight);
    const seamRgba = hexToRgba(hueShiftShade(cRight, -0.28));

    const leftX = bx - gyLen;
    const leftY = by + gyDy - height;
    fillIsoLeftQuad(buf, leftX, leftY, gxLen, height, leftRgba);

    const midX = leftX + gxLen;
    const midY = leftY + gxDy;
    fillIsoRightQuad(buf, midX, midY, gyLen, height, rightRgba);

    buf.drawVLine(midX, midY, midY + height - 1, seamRgba);

    for (let u = 0; u <= gxLen; u++) {
      const ux = bx + u;
      const uy = by - height + Math.floor((u + 1) / 2);
      for (let v = 0; v <= gyLen; v++) {
        const px = ux - v;
        const py = uy + Math.floor((v + 1) / 2);
        buf.setPixel(px, py, topRgba);
      }
    }
  };

  // Solid dark steel skid base
  drawAsymIsoPrism(baseBackX, baseBackY + 1, 5, 0x3b4856, 0x2a3542, 0x1e2731);

  // Main elongated ochre-yellow generator housing
  const bodyH = 22;
  const bodyBy = baseBackY - 4;
  drawAsymIsoPrism(baseBackX, bodyBy, bodyH, topHex, frontLongHex, frontShortHex);

  const topLeftX = baseBackX - gyLen;
  const topLeftY = bodyBy - bodyH + gyDy;

  // Top highlight rim along sunlit back-left edge
  buf.drawIsoLine2to1(
    topLeftX + 1,
    topLeftY - 1,
    9,
    1,
    -1,
    hexToRgba(hueShiftShade(topHex, 0.34)),
  );
  // Roof panel seam across midpoint
  const seamStartX = baseBackX + Math.floor(gxLen * 0.5);
  const seamStartY = bodyBy - bodyH + Math.floor(gxDy * 0.5);
  buf.drawIsoLine2to1(
    seamStartX,
    seamStartY,
    Math.floor(gyLen / 2) - 1,
    -1,
    1,
    hexToRgba(hueShiftShade(topHex, -0.25)),
  );

  // Low-profile metallic exhaust silencer tucked neatly onto roof
  const exX = baseBackX + 4;
  const exY = bodyBy - bodyH + 1;
  buf.fillRect(exX - 3, exY - 4, 8, 4, hexToRgba(0x414f5e));
  buf.fillRect(exX - 2, exY - 5, 6, 1, hexToRgba(0x64748b));
  buf.fillRect(exX, exY - 8, 2, 3, hexToRgba(0x2d3744));

  // Long front-left (+gx down-right) face: control panel + two wide recessed louver bays
  const ctrlX = topLeftX + 3;
  const ctrlY = topLeftY + 4;
  fillIsoLeftQuad(buf, ctrlX, ctrlY, 6, 10, hexToRgba(0x232f3b));
  const statusCol = isOff
    ? hexToRgba(0x3a4754)
    : isFault
      ? hexToRgba(PALETTE.ledRed)
      : isBattery
        ? hexToRgba(PALETTE.cableCyan)
        : hexToRgba(PALETTE.ledGreen);
  buf.fillRect(ctrlX + 2, ctrlY + 2, 2, 2, statusCol);
  buf.fillRect(
    ctrlX + 2,
    ctrlY + 6,
    2,
    2,
    isBattery ? hexToRgba(PALETTE.ocTier1Glow) : statusCol,
  );

  // Wide access bay 1 (middle recessed ventilation louvers)
  const bay1X = topLeftX + 11;
  const bay1Y = topLeftY + 8;
  fillIsoLeftQuad(buf, bay1X, bay1Y, 10, 12, hexToRgba(0x2b3642));
  for (let i = 0; i < 4; i++) {
    fillIsoLeftQuad(buf, bay1X + 1, bay1Y + 2 + i * 3, 8, 1, hexToRgba(0x1b242f));
  }

  // Wide access bay 2 (right recessed louvers)
  const bay2X = topLeftX + 23;
  const bay2Y = topLeftY + 14;
  fillIsoLeftQuad(buf, bay2X, bay2Y, 10, 12, hexToRgba(0x2b3642));
  for (let i = 0; i < 4; i++) {
    fillIsoLeftQuad(buf, bay2X + 1, bay2Y + 2 + i * 3, 8, 1, hexToRgba(0x1b242f));
  }

  // Short right-front end face: dark radiator intake grille
  const endX = topLeftX + gxLen;
  const endY = topLeftY + gxDy;
  fillIsoRightQuad(buf, endX + 4, endY + 4, 12, 13, hexToRgba(0x232f3b));
  for (let i = 0; i < 4; i++) {
    fillIsoRightQuad(buf, endX + 5, endY + 6 + i * 3, 10, 1, hexToRgba(0x18222d));
  }

  // Subtle dark high-voltage lightning emblem on roof near access seam
  const boltX = topLeftX + 24;
  const boltY = topLeftY + 1;
  const boltCol = isOff
    ? hexToRgba(0x504020)
    : isBattery
      ? hexToRgba(0xfff59d)
      : hexToRgba(0x18222d);
  buf.setPixel(boltX + 2, boltY, boltCol);
  buf.setPixel(boltX + 1, boltY + 1, boltCol);
  buf.drawHLine(boltX, boltX + 2, boltY + 2, boltCol);
  buf.setPixel(boltX + 1, boltY + 3, boltCol);
  buf.setPixel(boltX, boltY + 4, boltCol);

  // Battery discharge highlight or fault alert dot
  if (isBattery) {
    buf.drawIsoLine2to1(topLeftX + 1, topLeftY + 1, 18, 1, 1, hexToRgba(PALETTE.cableCyan, 230));
  }
  if (isFault) {
    buf.fillRect(baseBackX - 2, bodyBy - bodyH + 4, 4, 3, hexToRgba(PALETTE.ledRed));
  }

  buf.applyOuterOutline(DEFAULT_PIXEL_INK_RGBA);
  return buf;
}

/**
 * 7. Industrial White-Steel HVAC / Cooling Units (faithful to CEO's reference image).
 * - `ac_basic`: compact wall split A/C (46x46)
 * - `crac`: tall dual-fan precision CRAC unit (52x64)
 * - `chiller`: heavy industrial dual-fan chiller (56x68)
 * - `liquid_loop`: DTC glycol manifold cabinet with cyan cooling pipes (52x64)
 */
export function buildCoolingUnitBuffer(
  kind: CoolingVisualKind,
  state: CoolingVisualState,
): PixelBuffer {
  const isOff = state === 'off';
  const isFault = state === 'fault';
  const shade = isOff ? -0.28 : isFault ? -0.1 : 0;

  const w = kind === 'ac_basic' ? 46 : kind === 'chiller' ? 56 : 52;
  const hBuf = kind === 'ac_basic' ? 46 : kind === 'chiller' ? 68 : 64;
  const buf = new PixelBuffer(w, hBuf);

  const cx = Math.floor(w / 2);
  const hw = kind === 'ac_basic' ? 17 : kind === 'chiller' ? 21 : 19;
  const hh = Math.round(hw / 2);
  const boxH = kind === 'ac_basic' ? 20 : kind === 'chiller' ? 38 : 34;
  const cy = hBuf - 6;
  const topCy = cy - boxH;

  const baseTop = kind === 'chiller' ? 0xd8e2ec : 0xedf2f7;
  const baseLeft = kind === 'chiller' ? 0xc0cdd9 : 0xd6e0ea;
  const baseRight = kind === 'chiller' ? 0x9eb0c2 : 0xb4c2d0;

  buf.fillIsoPrism({
    cx,
    cy,
    halfW: hw,
    halfH: hh,
    height: boxH,
    topColor: hexToRgba(hueShiftShade(baseTop, shade)),
    leftColor: hexToRgba(hueShiftShade(baseLeft, shade)),
    rightColor: hexToRgba(hueShiftShade(baseRight, shade)),
    seamColor: hexToRgba(hueShiftShade(baseRight, -0.3)),
  });

  // Top bezel specular rim
  buf.drawIsoLine2to1(cx - hw + 2, topCy, Math.max(4, hh - 2), 1, -1, hexToRgba(hueShiftShade(baseTop, 0.25)));

  const statusLed = isOff
    ? hexToRgba(0x475569)
    : isFault
      ? hexToRgba(PALETTE.ledRed)
      : hexToRgba(PALETTE.cableCyan);

  if (kind === 'ac_basic') {
    // Wall split A/C: horizontal intake grille + louver bar + status LED
    for (let i = 0; i < 3; i++) {
      fillIsoLeftQuad(buf, cx - hw + 3, topCy + 4 + i * 3, hw - 6, 1, hexToRgba(0x475569));
    }
    fillIsoLeftQuad(buf, cx - hw + 3, topCy + 14, hw - 6, 3, hexToRgba(0x283543));
    buf.fillRect(cx - 5, topCy + 11, 2, 2, statusLed);
  } else {
    // Dual circular dark fan housings (just like the reference image!)
    const fanHole = isFault ? hexToRgba(0x3a2a2a) : hexToRgba(0x1f2b38);
    const fanRim = hexToRgba(0x6c7d8f);
    // Upper & lower fan cavities on front-left (+gy) face
    const fanX = cx - 10;
    const f1y = topCy + 11;
    const f2y = topCy + 24;

    for (const fy of [f1y, f2y]) {
      buf.fillRect(fanX - 5, fy - 4, 11, 9, fanRim);
      buf.fillRect(fanX - 4, fy - 3, 9, 7, fanHole);
    }

    // Status LED + small digital gauge strip
    buf.fillRect(cx - hw + 3, topCy + 5, 3, 2, statusLed);
    buf.fillRect(cx + 3, topCy + hh + 5, 6, 4, hexToRgba(0x1e2936));
    buf.fillRect(cx + 4, topCy + hh + 6, 4, 2, isOff ? hexToRgba(0x334155) : isFault ? hexToRgba(PALETTE.ledAmber) : hexToRgba(PALETTE.ledGreen));

    // Side louvres on right (+gx) face
    for (let i = 0; i < 4; i++) {
      fillIsoRightQuad(buf, cx + 4, topCy + hh + 12 + i * 4, hw - 8, 2, hexToRgba(0x4f6072));
    }

    // DTC Liquid Cooling cyan glycol piping loops
    if (kind === 'liquid_loop') {
      const pipe = hexToRgba(isOff ? 0x3b6c85 : 0x38bdf8);
      const pipeHi = hexToRgba(isOff ? 0x528096 : 0xbae6fd);
      buf.drawVLine(cx + hw - 5, topCy - 4, cy - 8, pipe);
      buf.drawVLine(cx + hw - 3, topCy - 4, cy - 6, pipeHi);
      buf.drawHLine(cx + 6, cx + hw - 3, topCy - 4, pipe);
    }
  }

  // Dirty/fault dust-filter warning stripe
  if (isFault) {
    buf.fillRect(cx - 3, topCy + 1, 6, 3, hexToRgba(PALETTE.ledRed));
    buf.setPixel(cx - 1, topCy + 2, hexToRgba(PALETTE.ledAmber));
    buf.setPixel(cx + 1, topCy + 2, hexToRgba(PALETTE.ledAmber));
  }

  buf.applyOuterOutline(DEFAULT_PIXEL_INK_RGBA);
  return buf;
}

/**
 * Animated dual-fan rotor frames (0, 1, 2) for CRAC, Chiller & DTC cooling units.
 */
export function buildHvacFanFrameBuffer(frame: 0 | 1 | 2): PixelBuffer {
  const buf = new PixelBuffer(12, 10);
  const cx = 6;
  const cy = 5;
  const blade = hexToRgba(0x9cb0c4);
  const bladeDark = hexToRgba(0x63788c);
  const hub = hexToRgba(0xe2eaf2);

  if (frame === 0) {
    buf.drawVLine(cx, cy - 3, cy + 3, blade);
    buf.drawHLine(cx - 3, cx + 3, cy, bladeDark);
  } else if (frame === 1) {
    buf.drawLine(cx - 3, cy - 2, cx + 3, cy + 2, blade);
    buf.drawLine(cx + 3, cy - 2, cx - 3, cy + 2, bladeDark);
  } else {
    buf.drawLine(cx - 2, cy - 3, cx + 2, cy + 3, blade);
    buf.drawLine(cx - 3, cy + 1, cx + 3, cy - 1, bladeDark);
  }
  buf.fillRect(cx - 1, cy - 1, 2, 2, hub);
  return buf;
}

/**
 * 8. Cold Aisle Containment pixel-art skylight roof tile (64x32 exact).
 * Subtle cyan Bayer 2x2 glazing (alpha <= 36 / ~0.14) with 1px steel frame & #18222D sel-out.
 */
export function buildContainmentRoofTileBuffer(): PixelBuffer {
  const buf = new PixelBuffer(TILE_W, TILE_H);
  const glassA = hexToRgba(0x38bdf8, 22);
  const glassB = hexToRgba(0x7dd3fc, 34);
  const frame = hexToRgba(PALETTE.trayMetalLight, 230);
  const selOut = hexToRgba(PALETTE.pixelInk, 210);

  // Subtle Bayer-dithered cyan glass diamond
  buf.fillIsoDiamond(HALF_TILE_W, HALF_TILE_H, HALF_TILE_W - 1, HALF_TILE_H - 1, glassA);
  for (let y = 2; y < TILE_H - 2; y++) {
    for (let x = 4; x < TILE_W - 4; x++) {
      if (rgbaAlpha(buf.getPixel(x, y)) === 0) continue;
      if (((x & 1) === 0 && (y & 1) === 0) || ((x + y) % 7 === 0 && y < HALF_TILE_H)) {
        buf.replacePixel(x, y, glassB);
      }
    }
  }

  // Subtle diagonal 1px glass glint
  buf.drawIsoLine2to1(20, 8, 5, 1, 1, hexToRgba(0xe0f2fe, 56));

  // Crisp 1px steel perimeter + outer sel-out
  buf.strokeIsoDiamond(HALF_TILE_W, HALF_TILE_H, HALF_TILE_W, HALF_TILE_H, selOut);
  buf.strokeIsoDiamond(HALF_TILE_W, HALF_TILE_H, HALF_TILE_W - 1, HALF_TILE_H - 1, frame);
  return buf;
}

/**
 * 9. Cold Aisle Containment 2-tile-wide sliding glass door panel (68x124 px).
 * Exact 2:1 slope matching COLD_AISLE_BOUNDS height (104 px) with center vertical mullion.
 */
export function buildContainmentDoorBuffer(): PixelBuffer {
  const w = 68;
  const h = 136;
  const buf = new PixelBuffer(w, h);
  const glassA = hexToRgba(0x38bdf8, 22);
  const glassB = hexToRgba(0xbae6fd, 34);
  const frame = hexToRgba(PALETTE.trayMetalLight, 235);
  const ink = hexToRgba(PALETTE.pixelInk, 220);

  const span = 62;
  const xStart = 3;
  const yTopLeft = 34;
  const doorH = 98;

  // Glass interior aligned to constant-gx plane (rises up-right: dy = -floor(u / 2))
  for (let u = 0; u < span; u++) {
    const dy = -Math.floor(u / 2);
    for (let v = 0; v < doorH; v++) {
      const py = yTopLeft + dy + v;
      const isMullion = u === Math.floor(span / 2);
      const isOuter = u === 0 || u === span - 1 || v === 0 || v === doorH - 1;
      if (isOuter || isMullion) {
        buf.replacePixel(xStart + u, py, frame);
      } else {
        const useB = ((u + v) & 3) === 0;
        buf.replacePixel(xStart + u, py, useB ? glassB : glassA);
      }
    }
  }
  // Thin dark sel-out around outer frame
  buf.drawLine(xStart - 1, yTopLeft, xStart - 1, yTopLeft + doorH, ink);
  const rightTopY = yTopLeft - Math.floor(span / 2);
  buf.drawLine(xStart + span, rightTopY, xStart + span, rightTopY + doorH, ink);
  return buf;
}

/**
 * Returns every canonical SpriteId baked by `bakeHardwareAtlas`.
 */
export function getHardwareAtlasSpriteIds(): readonly string[] {
  const ids: string[] = [];
  for (const variant of RACK_SHELL_VARIANTS) {
    ids.push(`hw:rack5u:shell:${variant}`);
  }
  for (const kind of RACK_MODULE_KINDS) {
    for (const state of HARDWARE_VISUAL_STATES) {
      ids.push(`hw:bay:${kind}:${state}`);
    }
  }
  for (const form of ['1u', '2u'] as const) {
    for (const state of HARDWARE_VISUAL_STATES) {
      ids.push(`hw:standalone:${form}:${state}`);
    }
  }
  for (const state of HARDWARE_VISUAL_STATES) {
    ids.push(`hw:tower:${state}`);
    ids.push(`hw:firewall:${state}`);
  }
  for (const frame of [0, 1, 2] as const) {
    ids.push(`hw:tower_fan:${frame}`);
    ids.push(`hw:hvac_fan:${frame}`);
  }
  for (const state of UPS_VISUAL_STATES) {
    ids.push(`hw:ups_floor:${state}`);
  }
  for (const kind of COOLING_VISUAL_KINDS) {
    for (const state of COOLING_VISUAL_STATES) {
      ids.push(`hw:cooling:${kind}:${state}`);
    }
  }
  ids.push('hw:containment:roof');
  ids.push('hw:containment:door');
  return ids;
}

/**
 * Bakes the entire Phase 2 hardware catalog & containment glass into the shared PixelAtlas.
 */
export function bakeHardwareAtlas(atlas: PixelAtlas): void {
  for (const variant of RACK_SHELL_VARIANTS) {
    atlas.pack(`hw:rack5u:shell:${variant}`, buildRackCabinet5uShellBuffer(variant));
  }
  for (const kind of RACK_MODULE_KINDS) {
    for (const state of HARDWARE_VISUAL_STATES) {
      atlas.pack(`hw:bay:${kind}:${state}`, buildRackModuleFaceplateBuffer(kind, state));
    }
  }
  for (const state of HARDWARE_VISUAL_STATES) {
    atlas.pack(`hw:standalone:1u:${state}`, buildStandaloneServerBuffer(false, state));
    atlas.pack(`hw:standalone:2u:${state}`, buildStandaloneServerBuffer(true, state));
    atlas.pack(`hw:tower:${state}`, buildTowerServerBuffer(state));
    atlas.pack(`hw:firewall:${state}`, buildFirewallEdgeBuffer(state));
  }
  for (const frame of [0, 1, 2] as const) {
    atlas.pack(`hw:tower_fan:${frame}`, buildTowerFanFrameBuffer(frame));
    atlas.pack(`hw:hvac_fan:${frame}`, buildHvacFanFrameBuffer(frame));
  }
  for (const state of UPS_VISUAL_STATES) {
    atlas.pack(`hw:ups_floor:${state}`, buildGeneratorUpsBuffer(state));
  }
  for (const kind of COOLING_VISUAL_KINDS) {
    for (const state of COOLING_VISUAL_STATES) {
      atlas.pack(`hw:cooling:${kind}:${state}`, buildCoolingUnitBuffer(kind, state));
    }
  }
  atlas.pack('hw:containment:roof', buildContainmentRoofTileBuffer());
  atlas.pack('hw:containment:door', buildContainmentDoorBuffer());

  atlas.flush();
}
