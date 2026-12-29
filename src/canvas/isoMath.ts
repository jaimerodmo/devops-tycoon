import type { Graphics } from 'pixi.js';

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export interface GridPoint {
  readonly gx: number;
  readonly gy: number;
}

export interface FloorSlot {
  readonly id: string;
  readonly gx: number;
  readonly gy: number;
  readonly zone: 'compute' | 'network' | 'cooling' | 'power';
  readonly label: string;
}

/**
 * Official 2:1 isometric projection constants for DevOps Tycoon CPD.
 * Increasing gx moves down-right (+x, +y); increasing gy moves down-left (-x, +y).
 * Depth sorting invariant: zIndex = gx + gy.
 */
export const GRID_SIZE = 14;
export const TILE_W = 64;
export const TILE_H = 32;
export const HALF_TILE_W = TILE_W / 2;
export const HALF_TILE_H = TILE_H / 2;
export const WALL_HEIGHT = 96;

/**
 * DevOps Office / Breakroom zone occupying the front-right corner of the 14x14 diorama,
 * well separated from racks and the Power Bay by its cutaway partition wall & doorway.
 */
export const OFFICE_BOUNDS = {
  minGx: 9,
  maxGx: 13,
  minGy: 10,
  maxGy: 13,
} as const;

export const OFFICE_TILES: readonly GridPoint[] = (() => {
  const tiles: GridPoint[] = [];
  for (let gx = OFFICE_BOUNDS.minGx; gx <= OFFICE_BOUNDS.maxGx; gx++) {
    for (let gy = OFFICE_BOUNDS.minGy; gy <= OFFICE_BOUNDS.maxGy; gy++) {
      tiles.push({ gx, gy });
    }
  }
  return tiles;
})();

export function isOfficeTile(gx: number, gy: number): boolean {
  return (
    gx >= OFFICE_BOUNDS.minGx &&
    gx <= OFFICE_BOUNDS.maxGx &&
    gy >= OFFICE_BOUNDS.minGy &&
    gy <= OFFICE_BOUNDS.maxGy
  );
}

/**
 * 2-tile wide perforated cold-aisle grates located strictly between Row 1 (gy=3) and Row 2 (gy=6)
 * contiguous rack blocks (gx = 5..8).
 */
export function isColdAisleGrateTile(gx: number, gy: number): boolean {
  return (gy === 4 || gy === 5) && gx >= 5 && gx <= 8;
}

/**
 * Canonical 5U Rack Cabinet vertical height in isometric world pixels (matches hardwareSprites.ts).
 */
export const RACK_CABINET_HEIGHT = 104;

/**
 * Exact Cold Aisle Containment geometry strictly covering the 2-tile perforated aisle
 * between contiguous Row 1 (gy = 3, gx = 5..8) and Row 2 (gy = 6, gx = 5..8) rack blocks,
 * with zero lateral gaps and zero intrusion on front rack doors.
 * - `backZIndex` (9.95) is strictly below Row 2 front racks (R5=11, R6=12, R7=13, R8=14)
 *   so front racks naturally occlude the rear-left glass end door and interior rear frame.
 * - `roofElevation` rests flush on the rack `roofY` plane (`RACK_CABINET_HEIGHT = 104`).
 */
export const COLD_AISLE_BOUNDS = {
  gxMin: 4.52,
  gxMax: 8.48,
  gyMin: 3.52,
  gyMax: 5.48,
  roofElevation: RACK_CABINET_HEIGHT,
  backZIndex: 9.95,
  glassAlpha: 0.11,
} as const;

/**
 * Overhead metallic ladder cable tray elevations and rack roof drop geometry:
 * - Perimeter wall trays run along the upper third of both back walls (`wallElevation = 74`).
 * - Overhead rack trays cross strictly above `RACK_CABINET_HEIGHT` (`rackTrayElevation = 116`).
 * - Organic cable waterfalls peel from the tray underside into a recessed dark roof grommet
 *   at the rear-center of each rack (`rowGyOffset = -0.25`, `dropTargetElevation = 104`).
 */
export const OVERHEAD_TRAY_CONFIG = {
  wallElevation: 74,
  rackTrayElevation: 116,
  dropTargetElevation: RACK_CABINET_HEIGHT,
  rowGyOffset: -0.25,
  spineGx: 4.0,
} as const;

export interface RackDropAnchor {
  readonly gx: number;
  readonly gy: number;
  readonly trayTop: Point2D;
  readonly roofLanding: Point2D;
  readonly topElevation: number;
  readonly landingElevation: number;
}

/**
 * Computes the exact overhead tray attachment point and rack-roof landing point for a rack slot.
 * Guarantees the drop-chute lands on the rear-center of the rack top diamond (`roofY`) and
 * never crosses or invades the front rack door face (`+gy`).
 */
export function computeRackRoofDropPoint(gx: number, gy: number): RackDropAnchor {
  const dropGy = gy + OVERHEAD_TRAY_CONFIG.rowGyOffset;
  return {
    gx,
    gy: dropGy,
    trayTop: isoToScreen(gx, dropGy, OVERHEAD_TRAY_CONFIG.rackTrayElevation),
    roofLanding: isoToScreen(gx, dropGy, OVERHEAD_TRAY_CONFIG.dropTargetElevation),
    topElevation: OVERHEAD_TRAY_CONFIG.rackTrayElevation,
    landingElevation: OVERHEAD_TRAY_CONFIG.dropTargetElevation,
  };
}

export const DESK_TILE: GridPoint = { gx: 11, gy: 11 };
export const DESK_STAND_TILE: GridPoint = { gx: 10, gy: 11 };
export const DESK_SEAT_TILE: GridPoint = { gx: 11.18, gy: 11.65 };
export const DOOR_WALL_GY = 5.5;

/**
 * Threshold and reception zone coordinates beside the CPD Access Blast Door (Back-Left Wall).
 * Reception crates lay out in a non-overlapping 2x3 isometric grid (and neatly stack vertically if > 6).
 */
export const DOOR_OUTSIDE_TILE: GridPoint = { gx: -0.62, gy: 5.45 };
export const DOOR_ENTRY_TILE: GridPoint = { gx: 0.15, gy: 5.45 };
export const DOOR_PICKUP_TILE: GridPoint = { gx: 2.2, gy: 5.5 };

export interface ReceptionSlotPoint {
  readonly gx: number;
  readonly gy: number;
  readonly elevation: number;
  readonly layer: number;
}

export const DOOR_RECEPTION_SLOTS: readonly GridPoint[] = [
  { gx: 0.6, gy: 4.5 },
  { gx: 1.5, gy: 4.5 },
  { gx: 0.6, gy: 5.4 },
  { gx: 1.5, gy: 5.4 },
  { gx: 0.6, gy: 6.3 },
  { gx: 1.5, gy: 6.3 },
];

export function getReceptionSlotPosition(index: number): ReceptionSlotPoint {
  const safeIdx = Math.max(0, Math.floor(index));
  const base = DOOR_RECEPTION_SLOTS[safeIdx % DOOR_RECEPTION_SLOTS.length];
  const layer = Math.floor(safeIdx / DOOR_RECEPTION_SLOTS.length);
  return {
    gx: base.gx,
    gy: base.gy,
    elevation: layer * 18,
    layer,
  };
}

/**
 * Deterministic spacious 14x14 CPD slot map:
 * - Back-Left Wall (gx = 0): Fiber Ingress, Access Door, Electrical Panel & Perimeter Firewalls (gx = 1)
 * - Back-Right Wall (gy = 0): Wall-Mounted A/C / CRAC / Chiller units blowing into the cold aisle
 * - Central Compute Zone (gy = 3 & gy = 6, gx = 4, 6, 8, 10): 5U Racks framing the 2-tile perforated cold aisle (gy = 4..5)
 * - Front-Left Power Bay (gx = 2, 4; gy = 10, 12): Yellow generators / Floor UPS (0U), strictly >= 1 tile inside outer floor edges
 * - Front-Right Office (gx = 9..13, gy = 10..13): Warm DevOps Office / Breakroom with cutaway partition & doorway
 */
export const NETWORK_SLOTS: readonly FloorSlot[] = [
  { id: 'net_1', gx: 1, gy: 1, zone: 'network', label: 'FW-1' },
  { id: 'net_2', gx: 1, gy: 2, zone: 'network', label: 'FW-2' },
];

export type TacticalViewLens = 'normal' | 'thermal' | 'electrical';

export function cycleTacticalViewLens(
  current: TacticalViewLens,
): TacticalViewLens {
  if (current === 'normal') return 'thermal';
  if (current === 'thermal') return 'electrical';
  return 'normal';
}

/**
 * Smooth cinematic cubic ease-in-out curve for camera focus & restore tweens (04-ART-AUDIO-BIBLE.md §3.1).
 */
export function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export const COOLING_SLOTS: readonly FloorSlot[] = [
  { id: 'ac_1', gx: 4, gy: 0, zone: 'cooling', label: 'A/C-1' },
  { id: 'ac_2', gx: 6, gy: 0, zone: 'cooling', label: 'A/C-2' },
  { id: 'ac_3', gx: 8, gy: 0, zone: 'cooling', label: 'A/C-3' },
  { id: 'ac_4', gx: 10, gy: 0, zone: 'cooling', label: 'A/C-4' },
];

export const COMPUTE_SLOTS: readonly FloorSlot[] = [
  // Row 1 (back central block, gy = 3) — 4 contiguous racks side-by-side (zero inter-rack gaps)
  { id: 'srv_1', gx: 5, gy: 3, zone: 'compute', label: 'R1-A' },
  { id: 'srv_2', gx: 6, gy: 3, zone: 'compute', label: 'R1-B' },
  { id: 'srv_3', gx: 7, gy: 3, zone: 'compute', label: 'R1-C' },
  { id: 'srv_4', gx: 8, gy: 3, zone: 'compute', label: 'R1-D' },
  // Row 2 (front central block, gy = 6) — separated by 2-tile perforated cold aisle gy = 4..5
  { id: 'srv_5', gx: 5, gy: 6, zone: 'compute', label: 'R2-A' },
  { id: 'srv_6', gx: 6, gy: 6, zone: 'compute', label: 'R2-B' },
  { id: 'srv_7', gx: 7, gy: 6, zone: 'compute', label: 'R2-C' },
  { id: 'srv_8', gx: 8, gy: 6, zone: 'compute', label: 'R2-D' },
  // Overflow Row 3 / Floor Towers (gy = 9) — 2 full free front aisle tiles (gy = 7..8), clear of Office & Power Bay
  { id: 'srv_9', gx: 5, gy: 9, zone: 'compute', label: 'R3-A' },
  { id: 'srv_10', gx: 6, gy: 9, zone: 'compute', label: 'R3-B' },
  { id: 'srv_11', gx: 7, gy: 9, zone: 'compute', label: 'R3-C' },
  { id: 'srv_12', gx: 8, gy: 9, zone: 'compute', label: 'R3-D' },
];

export const POWER_SLOTS: readonly FloorSlot[] = [
  { id: 'ups_1', gx: 2, gy: 10, zone: 'power', label: 'SAI-1' },
  { id: 'ups_2', gx: 4, gy: 10, zone: 'power', label: 'SAI-2' },
  { id: 'ups_3', gx: 2, gy: 12, zone: 'power', label: 'SAI-3' },
  { id: 'ups_4', gx: 4, gy: 12, zone: 'power', label: 'SAI-4' },
];

/**
 * Projects isometric tile center (gx, gy) + vertical elevation to 2D world coordinates.
 * Exact 2:1 isometric projection: TILE_W = 2 * TILE_H.
 */
export function isoToScreen(gx: number, gy: number, elevation = 0): Point2D {
  return {
    x: (gx - gy) * HALF_TILE_W,
    y: (gx + gy) * HALF_TILE_H - elevation,
  };
}

/**
 * Inverse projection from 2D world floor coordinates (elevation = 0) to continuous grid coordinates.
 */
export function screenToIso(sx: number, sy: number): GridPoint {
  return {
    gx: (sx / HALF_TILE_W + sy / HALF_TILE_H) / 2,
    gy: (sy / HALF_TILE_H - sx / HALF_TILE_W) / 2,
  };
}

export function tileKey(gx: number, gy: number): string {
  return `${Math.round(gx)},${Math.round(gy)}`;
}

/**
 * Draws a single 2:1 isometric diamond tile centered at (cx, cy).
 */
export function drawIsoDiamond(
  g: Graphics,
  cx: number,
  cy: number,
  halfW: number,
  halfH: number,
): Graphics {
  return g.poly([
    cx,
    cy - halfH,
    cx + halfW,
    cy,
    cx,
    cy + halfH,
    cx - halfW,
    cy,
  ]);
}

/**
 * Draws a crisp dashed 2:1 isometric diamond outline for subtle empty floor slots.
 */
export function drawDashedIsoDiamond(params: {
  readonly g: Graphics;
  readonly cx: number;
  readonly cy: number;
  readonly halfW: number;
  readonly halfH: number;
  readonly color: number;
  readonly width?: number;
  readonly alpha?: number;
  readonly dashesPerEdge?: number;
}): void {
  const {
    g,
    cx,
    cy,
    halfW,
    halfH,
    color,
    width = 1.4,
    alpha = 0.52,
    dashesPerEdge = 4,
  } = params;

  const verts: readonly [number, number][] = [
    [cx, cy - halfH],
    [cx + halfW, cy],
    [cx, cy + halfH],
    [cx - halfW, cy],
  ];

  for (let e = 0; e < 4; e++) {
    const [x0, y0] = verts[e];
    const [x1, y1] = verts[(e + 1) % 4];
    for (let d = 0; d < dashesPerEdge; d++) {
      const t0 = d / dashesPerEdge;
      const t1 = (d + 0.56) / dashesPerEdge;
      g.moveTo(x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0).lineTo(
        x0 + (x1 - x0) * t1,
        y0 + (y1 - y0) * t1,
      );
    }
  }
  g.stroke({ color, width, alpha });
}

/**
 * Draws a chunky 3-face isometric prism resting with its base diamond centered at (cx, cy).
 * Uses Jetpack Joyride bold #0f172a outlines and distinct top/left/right shading.
 */
export function drawIsoBox(params: {
  readonly g: Graphics;
  readonly cx: number;
  readonly cy: number;
  readonly halfW: number;
  readonly halfH: number;
  readonly height: number;
  readonly topColor: number;
  readonly leftColor: number;
  readonly rightColor: number;
  readonly outlineColor: number;
  readonly strokeWidth?: number;
}): void {
  const {
    g,
    cx,
    cy,
    halfW,
    halfH,
    height,
    topColor,
    leftColor,
    rightColor,
    outlineColor,
    strokeWidth = 2.4,
  } = params;

  const topY = cy - height;

  // Left vertical face (+gy side, facing down-left)
  g.poly([
    cx - halfW,
    topY,
    cx,
    topY + halfH,
    cx,
    cy + halfH,
    cx - halfW,
    cy,
  ])
    .fill({ color: leftColor })
    .stroke({ color: outlineColor, width: strokeWidth });

  // Right vertical face (+gx side, facing down-right)
  g.poly([
    cx,
    topY + halfH,
    cx + halfW,
    topY,
    cx + halfW,
    cy,
    cx,
    cy + halfH,
  ])
    .fill({ color: rightColor })
    .stroke({ color: outlineColor, width: strokeWidth });

  // Top horizontal diamond face
  drawIsoDiamond(g, cx, topY, halfW, halfH)
    .fill({ color: topColor })
    .stroke({ color: outlineColor, width: strokeWidth });
}

/**
 * Finds the best adjacent walkable aisle tile next to a machine at (targetGx, targetGy).
 * Prefers front-facing aisle tiles (+gy or +gx) so the DevOps engineer is clearly visible.
 */
export function findAdjacentWalkableTile(
  targetGx: number,
  targetGy: number,
  blocked: ReadonlySet<string>,
): GridPoint {
  const candidates: readonly GridPoint[] = [
    { gx: targetGx, gy: targetGy + 1 },
    { gx: targetGx + 1, gy: targetGy },
    { gx: targetGx - 1, gy: targetGy },
    { gx: targetGx, gy: targetGy - 1 },
    { gx: targetGx + 1, gy: targetGy + 1 },
    { gx: targetGx - 1, gy: targetGy + 1 },
  ];

  for (const c of candidates) {
    if (
      c.gx >= 0 &&
      c.gx < GRID_SIZE &&
      c.gy >= 0 &&
      c.gy < GRID_SIZE &&
      !blocked.has(tileKey(c.gx, c.gy))
    ) {
      return c;
    }
  }

  return DESK_STAND_TILE;
}

/**
 * Lightweight 8x8 BFS pathfinder along orthogonal isometric corridors so the DevOps
 * engineer walks cleanly around racks (never clipping through hardware).
 */
export function findIsoPath(
  start: GridPoint,
  goal: GridPoint,
  blocked: ReadonlySet<string>,
): readonly GridPoint[] {
  const sx = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(start.gx)));
  const sy = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(start.gy)));
  const gx = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(goal.gx)));
  const gy = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(goal.gy)));

  if (sx === gx && sy === gy) {
    return [{ gx, gy }];
  }

  const startKey = tileKey(sx, sy);
  const goalKey = tileKey(gx, gy);
  const queue: GridPoint[] = [{ gx: sx, gy: sy }];
  const parent = new Map<string, GridPoint | null>([[startKey, null]]);

  const dirs: readonly GridPoint[] = [
    { gx: 1, gy: 0 },
    { gx: -1, gy: 0 },
    { gx: 0, gy: 1 },
    { gx: 0, gy: -1 },
  ];

  let found = false;
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    if (cur.gx === gx && cur.gy === gy) {
      found = true;
      break;
    }

    for (const d of dirs) {
      const nx = cur.gx + d.gx;
      const ny = cur.gy + d.gy;
      if (nx < 0 || nx >= GRID_SIZE || ny < 0 || ny >= GRID_SIZE) continue;
      const key = tileKey(nx, ny);
      if (parent.has(key)) continue;
      if (key !== goalKey && blocked.has(key)) continue;
      parent.set(key, cur);
      queue.push({ gx: nx, gy: ny });
    }
  }

  if (!found) {
    return [{ gx, gy }];
  }

  const path: GridPoint[] = [];
  let cursor: GridPoint | null = { gx, gy };
  while (cursor !== null) {
    path.push(cursor);
    cursor = parent.get(tileKey(cursor.gx, cursor.gy)) ?? null;
  }
  path.reverse();
  // Drop current starting tile so movement begins immediately toward next step
  return path.length > 1 ? path.slice(1) : path;
}
