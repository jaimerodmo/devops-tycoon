import type { EraId } from '../../data/index.ts';
import {
  DESK_STAND_TILE,
  DESK_TILE,
  OFFICE_BOUNDS,
  getRoomLayout,
  type RoomLayout,
} from '../isoMath.ts';
import type { PixelAtlas } from './pixelAtlas.ts';
import {
  DEFAULT_PIXEL_INK_RGBA,
  PixelBuffer,
  hexToRgba,
  hueShiftShade,
  type RgbaColor,
} from './pixelBuffer.ts';

/**
 * Pure TypeScript Pixel-Art HD Office & Breakroom Bakery (Visual Refactor v3.0 — Phase 2).
 *
 * Includes the DevOps Desk (dual forward-facing lit monitors, keyboard, mouse, coffee mug),
 * ergonomic swivel chair split into depth-sorted base + backrest, and progressive Era 1–4
 * breakroom/office props (Decision D4) placed strictly inside `OFFICE_BOUNDS` without
 * blocking BFS paths or overlapping hardware slots.
 */

export interface OfficePropPlacement {
  readonly id: string;
  readonly spriteId: string;
  readonly gx: number;
  readonly gy: number;
  readonly minEra: EraId;
  readonly zOffset: number;
  readonly blocksTile: boolean;
}

/**
 * Computes progressive Era 1–4 office & breakroom prop coordinates dynamically inside
 * any expansion level's `layout.officeBounds`, strictly clear of the desk, stand tile, and doorway.
 */
export function getOfficePropPlacements(
  layout: RoomLayout,
): readonly OfficePropPlacement[] {
  const { minGx, maxGx, minGy, maxGy } = layout.officeBounds;
  const w = maxGx - minGx + 1;
  const h = maxGy - minGy + 1;
  const reserved = new Set<string>([
    `${layout.deskTile.gx},${layout.deskTile.gy}`,
    `${layout.deskStandTile.gx},${layout.deskStandTile.gy}`,
    `${layout.officeDoorGx},${minGy}`,
    `${layout.officeDoorGx + 1},${minGy}`,
  ]);

  const candidates: readonly OfficePropPlacement[] = [
    { id: 'coffee_station', spriteId: 'office:coffee_station', gx: maxGx, gy: minGy, minEra: 1, zOffset: -0.08, blocksTile: false },
    { id: 'parts_shelf', spriteId: 'office:parts_shelf', gx: minGx, gy: maxGy, minEra: 1, zOffset: -0.06, blocksTile: false },
    { id: 'whiteboard', spriteId: 'office:whiteboard', gx: Math.max(minGx + 1, maxGx - 1), gy: minGy, minEra: 2, zOffset: -0.1, blocksTile: false },
    { id: 'secondary_desk', spriteId: 'office:secondary_desk', gx: Math.min(maxGx - 1, minGx + 2), gy: maxGy, minEra: 2, zOffset: -0.02, blocksTile: false },
    { id: 'vending_machine', spriteId: 'office:vending_machine', gx: maxGx, gy: Math.min(maxGy, minGy + 1), minEra: 2, zOffset: -0.05, blocksTile: false },
    { id: 'trash_bin', spriteId: 'office:trash_bin', gx: maxGx, gy: Math.min(maxGy, minGy + 2), minEra: 2, zOffset: 0.02, blocksTile: false },
    { id: 'bookshelf', spriteId: 'office:bookshelf', gx: minGx, gy: Math.max(minGy + 1, maxGy - 1), minEra: 3, zOffset: -0.06, blocksTile: false },
    { id: 'water_cooler', spriteId: 'office:water_cooler', gx: maxGx, gy: maxGy, minEra: 4, zOffset: -0.04, blocksTile: false },
  ];

  // Compact L0 (4x3 office) skips props that would overlap reserved tiles
  const out: OfficePropPlacement[] = [];
  const used = new Set<string>();
  for (const prop of candidates) {
    if (prop.gx < minGx || prop.gx > maxGx || prop.gy < minGy || prop.gy > maxGy) continue;
    if (w < 4 || h < 3) continue;
    const key = `${prop.gx},${prop.gy}`;
    if (reserved.has(key) || used.has(key)) continue;
    used.add(key);
    out.push(prop);
  }
  return out;
}

/**
 * Progressive Era 1–4 office & breakroom layout for default Level 2 (14x14) layout.
 */
export const OFFICE_PROP_PLACEMENTS: readonly OfficePropPlacement[] =
  getOfficePropPlacements({
    ...getRoomLayout(0),
    officeBounds: OFFICE_BOUNDS,
    officeDoorGx: 9,
    deskTile: DESK_TILE,
    deskStandTile: DESK_STAND_TILE,
  });

export const DESK_SPRITE_W = 68;
export const DESK_SPRITE_H = 74;
export const DESK_BASE_CX = 34;
export const DESK_BASE_CY = 56;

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
 * 1. DevOps Technical Desk (68x74 px): warm wood tabletop, dark slate metal frame,
 * two lit forward-facing monitors (cyan terminal lines + green telemetry graph),
 * pixel keyboard, mouse, and coffee mug.
 */
export function buildDevOpsDeskBuffer(): PixelBuffer {
  const buf = new PixelBuffer(DESK_SPRITE_W, DESK_SPRITE_H);
  const cx = DESK_BASE_CX;
  const cy = DESK_BASE_CY;

  const woodTop = hexToRgba(0xc49460);
  const woodMid = hexToRgba(0x9e6e40);
  const woodDark = hexToRgba(0x7c532d);
  const legDark = hexToRgba(0x2d3742);
  const legShade = hexToRgba(0x202833);
  const monitorBezel = hexToRgba(0x222c38);
  const monitorBack = hexToRgba(0x364454);
  const screenDark = hexToRgba(0x13202e);
  const termCyan = hexToRgba(0x38bdf8);
  const graphGreen = hexToRgba(0x4ade80);
  const warnAmber = hexToRgba(0xfbbf24);

  // Metal legs (left & right corners + rear brace)
  buf.fillRect(cx - 24, cy - 18, 3, 21, legDark);
  buf.fillRect(cx - 2, cy - 6, 3, 21, legDark);
  buf.fillRect(cx + 21, cy - 18, 3, 21, legShade);
  buf.fillRect(cx - 2, cy - 28, 3, 18, legShade);

  // Crossbar strut
  buf.drawLine(cx - 22, cy - 6, cx, cy + 5, legDark);
  buf.drawLine(cx + 1, cy + 5, cx + 22, cy - 6, legShade);

  // Warm wood desktop prism
  buf.fillIsoPrism({
    cx,
    cy: cy - 16,
    halfW: 26,
    halfH: 13,
    height: 4,
    topColor: woodTop,
    leftColor: woodMid,
    rightColor: woodDark,
    seamColor: hexToRgba(0x694524),
  });

  const topY = cy - 20;

  // Dual forward-facing monitors (positioned along the rear edge facing toward the player/+gy)
  // Left Monitor: Cyan SSH terminal micro-lines
  const m1x = cx - 18;
  const m1y = topY - 19;
  buf.fillRect(m1x + 5, m1y + 13, 3, 6, monitorBack); // stand
  buf.fillRect(m1x + 2, m1y + 18, 9, 2, monitorBezel); // foot
  buf.fillRect(m1x, m1y, 16, 14, monitorBezel);
  buf.fillRect(m1x + 1, m1y + 1, 14, 11, screenDark);
  // Crisp cyan terminal lines
  buf.drawHLine(m1x + 2, m1x + 11, m1y + 3, termCyan);
  buf.drawHLine(m1x + 2, m1x + 8, m1y + 5, termCyan);
  buf.drawHLine(m1x + 2, m1x + 13, m1y + 7, hexToRgba(0x93c5fd));
  buf.drawHLine(m1x + 2, m1x + 6, m1y + 9, warnAmber);
  buf.setPixel(m1x + 8, m1y + 9, termCyan);

  // Right Monitor: Green uptime/telemetry graph
  const m2x = cx + 1;
  const m2y = topY - 17;
  buf.fillRect(m2x + 5, m2y + 13, 3, 6, monitorBack);
  buf.fillRect(m2x + 2, m2y + 18, 9, 2, monitorBezel);
  buf.fillRect(m2x, m2y, 16, 14, monitorBezel);
  buf.fillRect(m2x + 1, m2y + 1, 14, 11, screenDark);
  // Green chart bars & line
  buf.drawVLine(m2x + 3, m2y + 8, m2y + 10, graphGreen);
  buf.drawVLine(m2x + 5, m2y + 6, m2y + 10, graphGreen);
  buf.drawVLine(m2x + 7, m2y + 4, m2y + 10, graphGreen);
  buf.drawVLine(m2x + 9, m2y + 7, m2y + 10, graphGreen);
  buf.drawVLine(m2x + 11, m2y + 3, m2y + 10, graphGreen);
  buf.drawHLine(m2x + 2, m2x + 13, m2y + 2, hexToRgba(0x22c55e, 140));

  // Keyboard & mouse on front desktop
  buf.fillIsoDiamond(cx - 5, topY + 2, 7, 3, hexToRgba(0x2f3b48));
  buf.drawLine(cx - 9, topY + 2, cx - 2, topY + 4, hexToRgba(0x8899aa));
  buf.fillRect(cx + 5, topY + 3, 3, 2, hexToRgba(0x3a4959));

  // Ceramic coffee mug (with warm coffee inside)
  buf.fillRect(cx + 12, topY - 4, 5, 6, hexToRgba(0xf4f8fc));
  buf.fillRect(cx + 13, topY - 3, 3, 1, hexToRgba(0x5c3416));
  buf.setPixel(cx + 17, topY - 2, hexToRgba(0xcbd5e1));

  // Subtle top-left wood highlight edge
  buf.drawIsoLine2to1(cx - 24, topY, 12, 1, -1, hexToRgba(0xd9b184));

  buf.applyOuterOutline(DEFAULT_PIXEL_INK_RGBA);
  return buf;
}

/**
 * Subtle cyan debug-mode screen glow overlay for the DevOps Desk.
 */
export function buildDevOpsDeskDebugGlowBuffer(): PixelBuffer {
  const buf = new PixelBuffer(44, 24);
  buf.fillRect(3, 3, 18, 16, hexToRgba(0x38bdf8, 85));
  buf.fillRect(22, 5, 18, 16, hexToRgba(0x4ade80, 70));
  buf.fillRect(6, 6, 12, 10, hexToRgba(0xbae6fd, 110));
  buf.fillRect(25, 8, 12, 10, hexToRgba(0xbbf7d0, 95));
  return buf;
}

/**
 * Ergonomic swivel chair base (wheel star + seat cushion), placed in front of the desk.
 */
export function buildOfficeChairBaseBuffer(): PixelBuffer {
  const buf = new PixelBuffer(28, 24);
  const cx = 14;
  const cy = 18;
  const metal = hexToRgba(0x384656);
  const seatTop = hexToRgba(0x2e6f9e);
  const seatSide = hexToRgba(0x1f4f73);

  // 4 caster legs
  buf.drawLine(cx, cy, cx - 7, cy + 3, metal);
  buf.drawLine(cx, cy, cx + 7, cy + 3, metal);
  buf.drawLine(cx, cy, cx - 5, cy - 2, metal);
  buf.drawLine(cx, cy, cx + 5, cy - 2, metal);
  buf.drawVLine(cx, cy - 7, cy, metal);

  // Seat cushion prism
  buf.fillIsoPrism({
    cx,
    cy: cy - 6,
    halfW: 7,
    halfH: 4,
    height: 3,
    topColor: seatTop,
    leftColor: seatSide,
    rightColor: hexToRgba(0x183c59),
  });

  buf.applyOuterOutline(DEFAULT_PIXEL_INK_RGBA);
  return buf;
}

/**
 * Ergonomic swivel chair backrest, depth-sorted in front of the seated engineer.
 */
export function buildOfficeChairBackBuffer(): PixelBuffer {
  const buf = new PixelBuffer(24, 28);
  const cx = 12;
  const cy = 22;
  const backMain = hexToRgba(0x2b6894);
  const backLight = hexToRgba(0x3f84b5);
  const backDark = hexToRgba(0x1c4666);

  buf.fillIsoPrism({
    cx,
    cy,
    halfW: 6,
    halfH: 3,
    height: 12,
    topColor: backLight,
    leftColor: backMain,
    rightColor: backDark,
  });
  buf.fillRect(cx - 2, cy - 13, 4, 2, hexToRgba(0x475569)); // subtle headrest bar

  buf.applyOuterOutline(DEFAULT_PIXEL_INK_RGBA);
  return buf;
}

/**
 * 2. Breakroom Coffee Station (40x48 px): wood cabinet + espresso machine + cups.
 */
export function buildCoffeeStationBuffer(): PixelBuffer {
  const buf = new PixelBuffer(40, 48);
  const cx = 20;
  const cy = 40;

  buf.fillIsoPrism({
    cx,
    cy,
    halfW: 14,
    halfH: 7,
    height: 18,
    topColor: hexToRgba(0xc49460),
    leftColor: hexToRgba(0x9a6b3e),
    rightColor: hexToRgba(0x754e2a),
    seamColor: hexToRgba(0x5c3c1e),
  });

  // Cabinet doors
  fillIsoLeftQuad(buf, cx - 11, cy - 14, 9, 12, hexToRgba(0x8a5e36));
  buf.setPixel(cx - 5, cy - 7, hexToRgba(0xdce4ec));

  // Espresso machine on top
  buf.fillIsoPrism({
    cx: cx - 3,
    cy: cy - 19,
    halfW: 6,
    halfH: 3,
    height: 11,
    topColor: hexToRgba(0x6c7d8f),
    leftColor: hexToRgba(0x445363),
    rightColor: hexToRgba(0x2e3946),
  });
  buf.fillRect(cx - 6, cy - 23, 3, 2, hexToRgba(0x18222d));
  buf.setPixel(cx - 5, cy - 27, hexToRgba(0x4ade80));

  // Ceramic mugs stacked beside machine
  buf.fillRect(cx + 5, cy - 23, 3, 4, hexToRgba(0xf4f8fc));
  buf.fillRect(cx + 8, cy - 22, 3, 3, hexToRgba(0x38bdf8));

  buf.applyOuterOutline(DEFAULT_PIXEL_INK_RGBA);
  return buf;
}

/**
 * 3. Architectural Whiteboard (46x46 px): mounted flat against the gy=9.5 back office wall
 *    (sloping down-right parallel to the wall plane) with diagram boxes & sticky notes.
 */
export function buildWhiteboardBuffer(): PixelBuffer {
  const buf = new PixelBuffer(46, 46);
  const frame = hexToRgba(0x64748b);
  const board = hexToRgba(0xf1f5f9);
  const boardShade = hexToRgba(0xdce4ec);

  // Subtle wall-mount bracket tabs along lower edge
  buf.fillRect(10, 29, 2, 3, hexToRgba(0x475569));
  buf.fillRect(34, 41, 2, 3, hexToRgba(0x334155));

  // Angled whiteboard aligned to gy=9.5 back wall slope (down-right +gx)
  fillIsoLeftQuad(buf, 8, 7, 30, 22, frame);
  fillIsoLeftQuad(buf, 10, 9, 26, 18, board);
  fillIsoLeftQuad(buf, 10, 24, 26, 3, boardShade);

  // Crisp architecture diagram boxes + dark ink connector lines (following 2:1 slope)
  buf.fillRect(12, 13, 6, 5, hexToRgba(0x0284c7));
  buf.fillRect(13, 14, 4, 3, hexToRgba(0x38bdf8));
  buf.fillRect(21, 15, 6, 5, hexToRgba(0x16a34a));
  buf.fillRect(22, 16, 4, 3, hexToRgba(0x4ade80));
  buf.fillRect(21, 22, 6, 5, hexToRgba(0xd97706));
  buf.fillRect(22, 23, 4, 3, hexToRgba(0xfbbf24));
  buf.drawLine(18, 16, 21, 18, hexToRgba(0x334155));
  buf.drawLine(18, 18, 21, 24, hexToRgba(0x334155));

  // Sticky notes
  buf.fillRect(30, 22, 3, 3, hexToRgba(0xfef08a));
  buf.fillRect(30, 27, 3, 3, hexToRgba(0xfda4af));

  // Crisp marker tray along bottom-right edge
  buf.drawIsoLine2to1(11, 29, 12, 1, 1, hexToRgba(0x334155));
  buf.drawIsoLine2to1(11, 30, 12, 1, 1, hexToRgba(0x1e293b));
  buf.fillRect(17, 31, 2, 2, hexToRgba(0xef4444));
  buf.fillRect(21, 33, 2, 2, hexToRgba(0x0284c7));

  buf.applyOuterOutline(DEFAULT_PIXEL_INK_RGBA);
  return buf;
}

/**
 * 3b. Secondary DevOps Workstation (62x64 px) — compact desk + single lit monitor + chair
 *     so Era 2+ DevOps Office features multiple active workstations like the reference image.
 */
export function buildSecondaryDeskBuffer(): PixelBuffer {
  const buf = new PixelBuffer(62, 64);
  const cx = 31;
  const cy = 48;

  const woodTop = hexToRgba(0xc49460);
  const woodMid = hexToRgba(0x9e6e40);
  const woodDark = hexToRgba(0x7c532d);
  const legDark = hexToRgba(0x2d3742);
  const legShade = hexToRgba(0x202833);
  const bezel = hexToRgba(0x222c38);
  const screen = hexToRgba(0x13202e);
  const chairBlue = hexToRgba(0x2e6f9e);
  const chairDark = hexToRgba(0x1f4f73);

  // Metal desk legs
  buf.fillRect(cx - 20, cy - 16, 3, 18, legDark);
  buf.fillRect(cx - 1, cy - 6, 3, 18, legDark);
  buf.fillRect(cx + 17, cy - 16, 3, 18, legShade);

  // Warm wood desktop prism
  buf.fillIsoPrism({
    cx,
    cy: cy - 14,
    halfW: 21,
    halfH: 10,
    height: 4,
    topColor: woodTop,
    leftColor: woodMid,
    rightColor: woodDark,
    seamColor: hexToRgba(0x694524),
  });

  const topY = cy - 18;
  // Compact PC tower on right edge of desk
  buf.fillIsoPrism({
    cx: cx + 11,
    cy: topY - 1,
    halfW: 5,
    halfH: 3,
    height: 12,
    topColor: hexToRgba(0x4b5b6c),
    leftColor: hexToRgba(0x344352),
    rightColor: hexToRgba(0x25323f),
  });
  buf.setPixel(cx + 9, topY - 8, hexToRgba(0x4ade80));

  // Forward-facing lit monitor with telemetry lines
  const mx = cx - 12;
  const my = topY - 17;
  buf.fillRect(mx + 6, my + 12, 3, 6, legDark);
  buf.fillRect(mx + 3, my + 17, 9, 2, bezel);
  buf.fillRect(mx, my, 17, 13, bezel);
  buf.fillRect(mx + 1, my + 1, 15, 10, screen);
  buf.drawHLine(mx + 2, mx + 12, my + 3, hexToRgba(0x38bdf8));
  buf.drawHLine(mx + 2, mx + 9, my + 5, hexToRgba(0x4ade80));
  buf.drawHLine(mx + 2, mx + 14, my + 7, hexToRgba(0x93c5fd));
  buf.drawHLine(mx + 2, mx + 7, my + 9, hexToRgba(0xfbbf24));

  // Keyboard & mouse
  buf.fillIsoDiamond(cx - 5, topY + 2, 6, 3, hexToRgba(0x2f3b48));
  buf.drawLine(cx - 8, topY + 2, cx - 2, topY + 4, hexToRgba(0x8899aa));
  buf.fillRect(cx + 4, topY + 3, 3, 2, hexToRgba(0x3a4959));

  // Ergonomic swivel chair tucked neatly in front-left facing monitor
  const chX = cx - 10;
  const chY = cy + 6;
  buf.drawLine(chX, chY + 2, chX - 5, chY + 4, legDark);
  buf.drawLine(chX, chY + 2, chX + 5, chY + 4, legDark);
  buf.drawVLine(chX, chY - 4, chY + 2, legDark);
  buf.fillIsoPrism({
    cx: chX,
    cy: chY - 3,
    halfW: 5,
    halfH: 3,
    height: 3,
    topColor: chairBlue,
    leftColor: chairDark,
    rightColor: hexToRgba(0x183c59),
  });
  buf.fillIsoPrism({
    cx: chX - 1,
    cy: chY - 6,
    halfW: 4,
    halfH: 2,
    height: 9,
    topColor: hexToRgba(0x3f84b5),
    leftColor: chairBlue,
    rightColor: chairDark,
  });

  buf.applyOuterOutline(DEFAULT_PIXEL_INK_RGBA);
  return buf;
}

/**
 * 4. Retro Snack & Drink Vending Machine (42x58 px).
 */
export function buildVendingMachineBuffer(): PixelBuffer {
  const buf = new PixelBuffer(42, 58);
  const cx = 21;
  const cy = 50;

  buf.fillIsoPrism({
    cx,
    cy,
    halfW: 14,
    halfH: 7,
    height: 36,
    topColor: hexToRgba(0x52657a),
    leftColor: hexToRgba(0x334457),
    rightColor: hexToRgba(0x233140),
    seamColor: hexToRgba(0x1b2632),
  });

  // Lit glass display window on front-left (+gy) face
  fillIsoLeftQuad(buf, cx - 12, cy - 33, 10, 20, hexToRgba(0x182534));
  const rowColors = [0x38bdf8, 0x4ade80, 0xfbbf24, 0xf87171];
  for (let r = 0; r < 4; r++) {
    const col = hexToRgba(rowColors[r]);
    for (let c = 0; c < 3; c++) {
      const px = cx - 10 + c * 3;
      const py = cy - 30 + r * 4 + Math.floor(c * 1.5);
      buf.fillRect(px, py, 2, 2, col);
    }
  }

  // Dark pickup flap at bottom
  fillIsoLeftQuad(buf, cx - 11, cy - 9, 9, 5, hexToRgba(0x18222d));

  // Coin panel indicator
  buf.setPixel(cx + 3, cy - 22, hexToRgba(0x4ade80));
  buf.fillRect(cx + 3, cy - 18, 4, 3, hexToRgba(0x18222d));

  buf.applyOuterOutline(DEFAULT_PIXEL_INK_RGBA);
  return buf;
}

/**
 * 5. Metal Spare-Parts Shelf with Cardboard Boxes (44x52 px).
 */
export function buildPartsShelfBuffer(): PixelBuffer {
  const buf = new PixelBuffer(44, 52);
  const cx = 22;
  const cy = 44;
  const steel = hexToRgba(0x6c7d8f);
  const steelDark = hexToRgba(0x475569);

  // Solid 2px corner uprights (prevents 1px mobile shimmer)
  buf.fillRect(cx - 14, cy - 34, 2, 31, steel);
  buf.drawVLine(cx - 14, cy - 34, cy - 4, hexToRgba(0x8899aa));
  buf.fillRect(cx - 1, cy - 28, 2, 33, steelDark);
  buf.fillRect(cx + 13, cy - 34, 2, 31, steelDark);

  // 3 metallic shelf levels
  for (let s = 0; s < 3; s++) {
    const sy = cy - 6 - s * 11;
    buf.fillIsoPrism({
      cx,
      cy: sy,
      halfW: 15,
      halfH: 7,
      height: 2,
      topColor: hexToRgba(0x8899aa),
      leftColor: steel,
      rightColor: steelDark,
    });
  }

  // Cardboard spare-parts boxes
  buf.fillIsoPrism({
    cx: cx - 5,
    cy: cy - 9,
    halfW: 5,
    halfH: 3,
    height: 7,
    topColor: hexToRgba(0xd9a86c),
    leftColor: hexToRgba(0xb8864a),
    rightColor: hexToRgba(0x946834),
  });
  buf.fillIsoPrism({
    cx: cx + 5,
    cy: cy - 20,
    halfW: 6,
    halfH: 3,
    height: 6,
    topColor: hexToRgba(0xe0b57c),
    leftColor: hexToRgba(0xbe8d52),
    rightColor: hexToRgba(0x9a6d38),
  });
  // Coiled cyan patch cable on top shelf
  buf.fillIsoDiamond(cx - 4, cy - 31, 4, 2, hexToRgba(0x38bdf8));

  buf.applyOuterOutline(DEFAULT_PIXEL_INK_RGBA);
  return buf;
}

/**
 * 6. Compact Steel Office Trash Bin (20x26 px).
 */
export function buildTrashBinBuffer(): PixelBuffer {
  const buf = new PixelBuffer(20, 26);
  buf.fillIsoPrism({
    cx: 10,
    cy: 20,
    halfW: 6,
    halfH: 3,
    height: 11,
    topColor: hexToRgba(0x95a3b0),
    leftColor: hexToRgba(0x64748b),
    rightColor: hexToRgba(0x475569),
  });
  buf.fillIsoDiamond(10, 9, 4, 2, hexToRgba(0x283543));
  buf.applyOuterOutline(DEFAULT_PIXEL_INK_RGBA);
  return buf;
}

/**
 * 7. Technical Manuals Bookshelf (44x56 px) — Era 3+ prop.
 */
export function buildBookshelfBuffer(): PixelBuffer {
  const buf = new PixelBuffer(44, 56);
  const cx = 22;
  const cy = 47;

  buf.fillIsoPrism({
    cx,
    cy,
    halfW: 15,
    halfH: 7,
    height: 32,
    topColor: hexToRgba(0xb88655),
    leftColor: hexToRgba(0x8a5e36),
    rightColor: hexToRgba(0x694524),
  });

  // 3 recessed book rows with colorful spines
  const bookColors = [0x38bdf8, 0xf87171, 0x4ade80, 0xfbbf24, 0xc084fc];
  for (let r = 0; r < 3; r++) {
    const sy = cy - 28 + r * 9;
    fillIsoLeftQuad(buf, cx - 12, sy, 10, 6, hexToRgba(0x2a1f16));
    for (let b = 0; b < 5; b++) {
      buf.drawVLine(cx - 11 + b * 2, sy + 1 + Math.floor(b * 0.5), sy + 5 + Math.floor(b * 0.5), hexToRgba(bookColors[(b + r) % bookColors.length]));
    }
  }

  buf.applyOuterOutline(DEFAULT_PIXEL_INK_RGBA);
  return buf;
}

/**
 * 8. Breakroom Water Cooler (26x44 px) — Era 4 prop.
 */
export function buildWaterCoolerBuffer(): PixelBuffer {
  const buf = new PixelBuffer(26, 44);
  const cx = 13;
  const cy = 37;

  buf.fillIsoPrism({
    cx,
    cy,
    halfW: 7,
    halfH: 4,
    height: 18,
    topColor: hexToRgba(0xedf2f7),
    leftColor: hexToRgba(0xd0dae4),
    rightColor: hexToRgba(hueShiftShade(0xd0dae4, -0.22)),
  });
  // Translucent cyan water jug on top
  buf.fillIsoPrism({
    cx,
    cy: cy - 19,
    halfW: 5,
    halfH: 3,
    height: 11,
    topColor: hexToRgba(0xbae6fd),
    leftColor: hexToRgba(0x38bdf8),
    rightColor: hexToRgba(0x0284c7),
  });
  // Dispenser taps
  buf.setPixel(cx - 3, cy - 12, hexToRgba(0xef4444));
  buf.setPixel(cx - 1, cy - 11, hexToRgba(0x38bdf8));

  buf.applyOuterOutline(DEFAULT_PIXEL_INK_RGBA);
  return buf;
}

/**
 * Returns every canonical SpriteId baked by `bakeOfficeAtlas`.
 */
export function getOfficeAtlasSpriteIds(): readonly string[] {
  return [
    'office:desk',
    'office:desk_debug_glow',
    'office:chair_base',
    'office:chair_back',
    'office:coffee_station',
    'office:whiteboard',
    'office:secondary_desk',
    'office:vending_machine',
    'office:parts_shelf',
    'office:trash_bin',
    'office:bookshelf',
    'office:water_cooler',
  ];
}

/**
 * Bakes the DevOps Desk, ergonomic chair, and all Era 1–4 office/breakroom props.
 */
export function bakeOfficeAtlas(atlas: PixelAtlas): void {
  atlas.pack('office:desk', buildDevOpsDeskBuffer());
  atlas.pack('office:desk_debug_glow', buildDevOpsDeskDebugGlowBuffer());
  atlas.pack('office:chair_base', buildOfficeChairBaseBuffer());
  atlas.pack('office:chair_back', buildOfficeChairBackBuffer());
  atlas.pack('office:coffee_station', buildCoffeeStationBuffer());
  atlas.pack('office:whiteboard', buildWhiteboardBuffer());
  atlas.pack('office:secondary_desk', buildSecondaryDeskBuffer());
  atlas.pack('office:vending_machine', buildVendingMachineBuffer());
  atlas.pack('office:parts_shelf', buildPartsShelfBuffer());
  atlas.pack('office:trash_bin', buildTrashBinBuffer());
  atlas.pack('office:bookshelf', buildBookshelfBuffer());
  atlas.pack('office:water_cooler', buildWaterCoolerBuffer());
  atlas.flush();
}
