import type { Graphics } from 'pixi.js';
import type { RoomExpansionLevel } from '../data/index.ts';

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

export interface OfficeBounds {
  readonly minGx: number;
  readonly maxGx: number;
  readonly minGy: number;
  readonly maxGy: number;
}

export interface ColdAisleBounds {
  readonly gxMin: number;
  readonly gxMax: number;
  readonly gyMin: number;
  readonly gyMax: number;
  readonly roofElevation: number;
  readonly backZIndex: number;
  readonly glassAlpha: number;
}

export interface RoomLayout {
  readonly level: RoomExpansionLevel;
  readonly gridSize: number;
  readonly officeBounds: OfficeBounds;
  readonly officeDoorGx: number;
  readonly deskTile: GridPoint;
  readonly deskStandTile: GridPoint;
  readonly deskSeatTile: GridPoint;
  readonly doorWallGy: number;
  readonly doorOutsideTile: GridPoint;
  readonly doorEntryTile: GridPoint;
  readonly doorPickupTile: GridPoint;
  readonly doorReceptionSlots: readonly GridPoint[];
  readonly electricalPanelGx: number;
  readonly networkSlots: readonly FloorSlot[];
  readonly coolingSlots: readonly FloorSlot[];
  readonly rackSlots: readonly FloorSlot[];
  readonly towerSlots: readonly FloorSlot[];
  readonly powerSlots: readonly FloorSlot[];
  readonly coldAisleGrateTiles: readonly GridPoint[];
  readonly coldAisleBounds: ColdAisleBounds | null;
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
 * Canonical 5U Rack Cabinet vertical height in isometric world pixels (matches hardwareSprites.ts).
 */
export const RACK_CABINET_HEIGHT = 104;

function buildContiguousRackSlots(
  rows: readonly { readonly gy: number; readonly gxStart: number; readonly count: number; readonly rowLabel: string }[],
): readonly FloorSlot[] {
  const slots: FloorSlot[] = [];
  let idx = 1;
  for (const row of rows) {
    for (let i = 0; i < row.count; i++) {
      slots.push({
        id: `srv_${idx++}`,
        gx: row.gxStart + i,
        gy: row.gy,
        zone: 'compute',
        label: `${row.rowLabel}-${String.fromCharCode(65 + i)}`,
      });
    }
  }
  return slots;
}

function buildTowerSlots(coords: readonly [number, number][]): readonly FloorSlot[] {
  return coords.map(([gx, gy], i) => ({
    id: `twr_${i + 1}`,
    gx,
    gy,
    zone: 'compute',
    label: `T-${i + 1}`,
  }));
}

function buildGrateRects(
  rects: readonly { readonly gxStart: number; readonly gxEnd: number; readonly gyList: readonly number[] }[],
): readonly GridPoint[] {
  const out: GridPoint[] = [];
  for (const r of rects) {
    for (const gy of r.gyList) {
      for (let gx = r.gxStart; gx <= r.gxEnd; gx++) {
        out.push({ gx, gy });
      }
    }
  }
  return out;
}

const ROOM_LAYOUTS: Readonly<Record<RoomExpansionLevel, RoomLayout>> = {
  0: {
    level: 0,
    gridSize: 10,
    officeBounds: { minGx: 6, maxGx: 9, minGy: 7, maxGy: 9 },
    officeDoorGx: 6,
    deskTile: { gx: 8, gy: 8 },
    deskStandTile: { gx: 7, gy: 8 },
    deskSeatTile: { gx: 8.18, gy: 8.65 },
    doorWallGy: 5.0,
    doorOutsideTile: { gx: -0.62, gy: 5.0 },
    doorEntryTile: { gx: 0.15, gy: 5.0 },
    doorPickupTile: { gx: 2.0, gy: 5.0 },
    doorReceptionSlots: [
      { gx: 0.6, gy: 4.3 },
      { gx: 1.5, gy: 4.3 },
      { gx: 0.6, gy: 5.0 },
      { gx: 1.5, gy: 5.0 },
      { gx: 0.6, gy: 5.7 },
      { gx: 1.5, gy: 5.7 },
    ],
    electricalPanelGx: 2.0,
    networkSlots: [
      { id: 'net_1', gx: 0, gy: 1, zone: 'network', label: 'FW-1' },
      { id: 'net_2', gx: 0, gy: 2, zone: 'network', label: 'FW-2' },
    ],
    coolingSlots: [
      { id: 'ac_1', gx: 4, gy: 0, zone: 'cooling', label: 'A/C-1' },
      { id: 'ac_2', gx: 6, gy: 0, zone: 'cooling', label: 'A/C-2' },
    ],
    rackSlots: buildContiguousRackSlots([
      { gy: 2, gxStart: 3, count: 4, rowLabel: 'R1' },
    ]),
    towerSlots: buildTowerSlots([
      [3, 4],
      [4, 4],
      [5, 4],
      [6, 4],
    ]),
    powerSlots: [
      { id: 'ups_1', gx: 1, gy: 8, zone: 'power', label: 'SAI-1' },
      { id: 'ups_2', gx: 3, gy: 8, zone: 'power', label: 'SAI-2' },
    ],
    coldAisleGrateTiles: buildGrateRects([
      { gxStart: 3, gxEnd: 6, gyList: [3] },
    ]),
    coldAisleBounds: null,
  },
  1: {
    level: 1,
    gridSize: 12,
    officeBounds: { minGx: 8, maxGx: 11, minGy: 8, maxGy: 11 },
    officeDoorGx: 8,
    deskTile: { gx: 10, gy: 9 },
    deskStandTile: { gx: 9, gy: 9 },
    deskSeatTile: { gx: 10.18, gy: 9.65 },
    doorWallGy: 5.5,
    doorOutsideTile: { gx: -0.62, gy: 5.5 },
    doorEntryTile: { gx: 0.15, gy: 5.5 },
    doorPickupTile: { gx: 2.0, gy: 5.5 },
    doorReceptionSlots: [
      { gx: 0.6, gy: 4.5 },
      { gx: 1.5, gy: 4.5 },
      { gx: 0.6, gy: 5.4 },
      { gx: 1.5, gy: 5.4 },
      { gx: 0.6, gy: 6.3 },
      { gx: 1.5, gy: 6.3 },
    ],
    electricalPanelGx: 2.0,
    networkSlots: [
      { id: 'net_1', gx: 0, gy: 1, zone: 'network', label: 'FW-1' },
      { id: 'net_2', gx: 0, gy: 2, zone: 'network', label: 'FW-2' },
      { id: 'net_3', gx: 0, gy: 3, zone: 'network', label: 'FW-3' },
    ],
    coolingSlots: [
      { id: 'ac_1', gx: 4, gy: 0, zone: 'cooling', label: 'A/C-1' },
      { id: 'ac_2', gx: 6, gy: 0, zone: 'cooling', label: 'A/C-2' },
      { id: 'ac_3', gx: 8, gy: 0, zone: 'cooling', label: 'A/C-3' },
    ],
    rackSlots: buildContiguousRackSlots([
      { gy: 2, gxStart: 4, count: 4, rowLabel: 'R1' },
      { gy: 5, gxStart: 4, count: 4, rowLabel: 'R2' },
    ]),
    towerSlots: buildTowerSlots([
      [3, 7],
      [4, 7],
      [5, 7],
      [6, 7],
      [7, 7],
    ]),
    powerSlots: [
      { id: 'ups_1', gx: 1, gy: 8, zone: 'power', label: 'SAI-1' },
      { id: 'ups_2', gx: 1, gy: 10, zone: 'power', label: 'SAI-2' },
      { id: 'ups_3', gx: 4, gy: 10, zone: 'power', label: 'SAI-3' },
    ],
    coldAisleGrateTiles: buildGrateRects([
      { gxStart: 4, gxEnd: 7, gyList: [3, 4] },
    ]),
    coldAisleBounds: {
      gxMin: 3.52,
      gxMax: 7.48,
      gyMin: 2.52,
      gyMax: 4.48,
      roofElevation: RACK_CABINET_HEIGHT,
      backZIndex: 8.95,
      glassAlpha: 0.11,
    },
  },
  2: {
    level: 2,
    gridSize: 14,
    officeBounds: { minGx: 9, maxGx: 13, minGy: 10, maxGy: 13 },
    officeDoorGx: 9,
    deskTile: { gx: 11, gy: 11 },
    deskStandTile: { gx: 10, gy: 11 },
    deskSeatTile: { gx: 11.18, gy: 11.65 },
    doorWallGy: 6.5,
    doorOutsideTile: { gx: -0.62, gy: 6.5 },
    doorEntryTile: { gx: 0.15, gy: 6.5 },
    doorPickupTile: { gx: 2.2, gy: 6.5 },
    doorReceptionSlots: [
      { gx: 0.6, gy: 5.5 },
      { gx: 1.5, gy: 5.5 },
      { gx: 0.6, gy: 6.4 },
      { gx: 1.5, gy: 6.4 },
      { gx: 0.6, gy: 7.3 },
      { gx: 1.5, gy: 7.3 },
    ],
    electricalPanelGx: 2.0,
    networkSlots: [
      { id: 'net_1', gx: 0, gy: 1, zone: 'network', label: 'FW-1' },
      { id: 'net_2', gx: 0, gy: 2, zone: 'network', label: 'FW-2' },
      { id: 'net_3', gx: 0, gy: 3, zone: 'network', label: 'FW-3' },
      { id: 'net_4', gx: 0, gy: 4, zone: 'network', label: 'FW-4' },
    ],
    coolingSlots: [
      { id: 'ac_1', gx: 4, gy: 0, zone: 'cooling', label: 'A/C-1' },
      { id: 'ac_2', gx: 6, gy: 0, zone: 'cooling', label: 'A/C-2' },
      { id: 'ac_3', gx: 8, gy: 0, zone: 'cooling', label: 'A/C-3' },
      { id: 'ac_4', gx: 10, gy: 0, zone: 'cooling', label: 'A/C-4' },
    ],
    rackSlots: buildContiguousRackSlots([
      { gy: 3, gxStart: 5, count: 4, rowLabel: 'R1' },
      { gy: 6, gxStart: 5, count: 4, rowLabel: 'R2' },
      { gy: 8, gxStart: 5, count: 4, rowLabel: 'R3' },
    ]),
    towerSlots: buildTowerSlots([
      [10, 3],
      [10, 4],
      [10, 5],
      [10, 6],
      [10, 7],
      [10, 8],
    ]),
    powerSlots: [
      { id: 'ups_1', gx: 1, gy: 10, zone: 'power', label: 'SAI-1' },
      { id: 'ups_2', gx: 4, gy: 10, zone: 'power', label: 'SAI-2' },
      { id: 'ups_3', gx: 1, gy: 12, zone: 'power', label: 'SAI-3' },
      { id: 'ups_4', gx: 4, gy: 12, zone: 'power', label: 'SAI-4' },
    ],
    coldAisleGrateTiles: buildGrateRects([
      { gxStart: 5, gxEnd: 8, gyList: [4, 5, 7] },
    ]),
    coldAisleBounds: {
      gxMin: 4.52,
      gxMax: 8.48,
      gyMin: 3.52,
      gyMax: 5.48,
      roofElevation: RACK_CABINET_HEIGHT,
      backZIndex: 9.95,
      glassAlpha: 0.11,
    },
  },
  3: {
    level: 3,
    gridSize: 16,
    officeBounds: { minGx: 11, maxGx: 15, minGy: 12, maxGy: 15 },
    officeDoorGx: 11,
    deskTile: { gx: 13, gy: 13 },
    deskStandTile: { gx: 12, gy: 13 },
    deskSeatTile: { gx: 13.18, gy: 13.65 },
    doorWallGy: 7.0,
    doorOutsideTile: { gx: -0.62, gy: 7.0 },
    doorEntryTile: { gx: 0.15, gy: 7.0 },
    doorPickupTile: { gx: 2.2, gy: 7.0 },
    doorReceptionSlots: [
      { gx: 0.6, gy: 6.0 },
      { gx: 1.5, gy: 6.0 },
      { gx: 0.6, gy: 6.9 },
      { gx: 1.5, gy: 6.9 },
      { gx: 0.6, gy: 7.8 },
      { gx: 1.5, gy: 7.8 },
    ],
    electricalPanelGx: 2.0,
    networkSlots: [
      { id: 'net_1', gx: 0, gy: 1, zone: 'network', label: 'FW-1' },
      { id: 'net_2', gx: 0, gy: 2, zone: 'network', label: 'FW-2' },
      { id: 'net_3', gx: 0, gy: 3, zone: 'network', label: 'FW-3' },
      { id: 'net_4', gx: 0, gy: 4, zone: 'network', label: 'FW-4' },
    ],
    coolingSlots: [
      { id: 'ac_1', gx: 4, gy: 0, zone: 'cooling', label: 'A/C-1' },
      { id: 'ac_2', gx: 6, gy: 0, zone: 'cooling', label: 'A/C-2' },
      { id: 'ac_3', gx: 8, gy: 0, zone: 'cooling', label: 'A/C-3' },
      { id: 'ac_4', gx: 10, gy: 0, zone: 'cooling', label: 'A/C-4' },
      { id: 'ac_5', gx: 12, gy: 0, zone: 'cooling', label: 'A/C-5' },
      { id: 'ac_6', gx: 14, gy: 0, zone: 'cooling', label: 'A/C-6' },
    ],
    rackSlots: buildContiguousRackSlots([
      { gy: 2, gxStart: 5, count: 4, rowLabel: 'R1' },
      { gy: 5, gxStart: 5, count: 4, rowLabel: 'R2' },
      { gy: 7, gxStart: 5, count: 4, rowLabel: 'R3' },
      { gy: 9, gxStart: 5, count: 4, rowLabel: 'R4' },
    ]),
    towerSlots: buildTowerSlots([
      [11, 2],
      [11, 3],
      [11, 4],
      [11, 5],
      [11, 6],
      [11, 7],
      [11, 8],
      [11, 9],
    ]),
    powerSlots: [
      { id: 'ups_1', gx: 1, gy: 11, zone: 'power', label: 'SAI-1' },
      { id: 'ups_2', gx: 4, gy: 11, zone: 'power', label: 'SAI-2' },
      { id: 'ups_3', gx: 7, gy: 11, zone: 'power', label: 'SAI-3' },
      { id: 'ups_4', gx: 1, gy: 13, zone: 'power', label: 'SAI-4' },
      { id: 'ups_5', gx: 4, gy: 13, zone: 'power', label: 'SAI-5' },
      { id: 'ups_6', gx: 7, gy: 13, zone: 'power', label: 'SAI-6' },
    ],
    coldAisleGrateTiles: buildGrateRects([
      { gxStart: 5, gxEnd: 8, gyList: [3, 4, 8] },
    ]),
    coldAisleBounds: {
      gxMin: 4.52,
      gxMax: 8.48,
      gyMin: 2.52,
      gyMax: 4.48,
      roofElevation: RACK_CABINET_HEIGHT,
      backZIndex: 8.95,
      glassAlpha: 0.11,
    },
  },
};

export function getRoomLayout(level: RoomExpansionLevel): RoomLayout {
  return ROOM_LAYOUTS[level] ?? ROOM_LAYOUTS[0];
}

const DEFAULT_LAYOUT = ROOM_LAYOUTS[2];

/**
 * DevOps Office / Breakroom zone occupying the front-right corner of the default 14x14 diorama.
 */
export const OFFICE_BOUNDS = DEFAULT_LAYOUT.officeBounds;

export const OFFICE_TILES: readonly GridPoint[] = (() => {
  const tiles: GridPoint[] = [];
  for (let gx = OFFICE_BOUNDS.minGx; gx <= OFFICE_BOUNDS.maxGx; gx++) {
    for (let gy = OFFICE_BOUNDS.minGy; gy <= OFFICE_BOUNDS.maxGy; gy++) {
      tiles.push({ gx, gy });
    }
  }
  return tiles;
})();

export function isOfficeTileInLayout(
  gx: number,
  gy: number,
  layout: RoomLayout,
): boolean {
  return (
    gx >= layout.officeBounds.minGx &&
    gx <= layout.officeBounds.maxGx &&
    gy >= layout.officeBounds.minGy &&
    gy <= layout.officeBounds.maxGy
  );
}

export function isOfficeTile(gx: number, gy: number): boolean {
  return isOfficeTileInLayout(gx, gy, DEFAULT_LAYOUT);
}

/**
 * Returns true if stepping orthogonally from (ax, ay) to (bx, by) crosses a solid
 * DevOps Office partition wall. The ONLY permitted crossing between the CPD floor
 * and the Office interior is the exact doorway pair:
 * (layout.officeDoorGx, layout.officeBounds.minGy - 1) <-> (layout.officeDoorGx, layout.officeBounds.minGy).
 */
export function isOfficePartitionEdgeBlocked(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  layout: RoomLayout = DEFAULT_LAYOUT,
): boolean {
  const aIn = isOfficeTileInLayout(ax, ay, layout);
  const bIn = isOfficeTileInLayout(bx, by, layout);
  if (aIn === bIn) return false;
  const doorGx = layout.officeDoorGx;
  const minGy = layout.officeBounds.minGy;
  const isDoorPair =
    (ax === doorGx && ay === minGy - 1 && bx === doorGx && by === minGy) ||
    (ax === doorGx && ay === minGy && bx === doorGx && by === minGy - 1);
  return !isDoorPair;
}

export function isColdAisleGrateTileInLayout(
  gx: number,
  gy: number,
  layout: RoomLayout,
): boolean {
  return layout.coldAisleGrateTiles.some((t) => t.gx === gx && t.gy === gy);
}

/**
 * 2-tile wide perforated cold-aisle grates located strictly between Row 1 (gy=3) and Row 2 (gy=6)
 * contiguous rack blocks (gx = 5..8) in default 14x14 layout.
 */
export function isColdAisleGrateTile(gx: number, gy: number): boolean {
  return (gy === 4 || gy === 5) && gx >= 5 && gx <= 8;
}

/**
 * Exact Cold Aisle Containment geometry for default 14x14 layout.
 */
export const COLD_AISLE_BOUNDS: ColdAisleBounds = DEFAULT_LAYOUT.coldAisleBounds!;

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

export function getReceptionSlotPosition(
  index: number,
  slots: readonly GridPoint[] = DOOR_RECEPTION_SLOTS,
): ReceptionSlotPoint {
  const safeIdx = Math.max(0, Math.floor(index));
  const base = slots[safeIdx % slots.length];
  const layer = Math.floor(safeIdx / slots.length);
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
export const NETWORK_SLOTS: readonly FloorSlot[] = DEFAULT_LAYOUT.networkSlots;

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
  layout: RoomLayout = DEFAULT_LAYOUT,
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
      c.gx < layout.gridSize &&
      c.gy >= 0 &&
      c.gy < layout.gridSize &&
      !blocked.has(tileKey(c.gx, c.gy)) &&
      !isOfficePartitionEdgeBlocked(targetGx, targetGy, c.gx, c.gy, layout)
    ) {
      return c;
    }
  }

  return layout.deskStandTile;
}

/**
 * Lightweight orthogonal BFS pathfinder respecting blocked hardware tiles and solid
 * DevOps Office partition walls (only the exact office doorway edge is traversable).
 */
export function findIsoPath(
  start: GridPoint,
  goal: GridPoint,
  blocked: ReadonlySet<string>,
  layout: RoomLayout = DEFAULT_LAYOUT,
): readonly GridPoint[] {
  const maxCoord = layout.gridSize - 1;
  const sx = Math.max(0, Math.min(maxCoord, Math.round(start.gx)));
  const sy = Math.max(0, Math.min(maxCoord, Math.round(start.gy)));
  const gx = Math.max(0, Math.min(maxCoord, Math.round(goal.gx)));
  const gy = Math.max(0, Math.min(maxCoord, Math.round(goal.gy)));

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
      if (nx < 0 || nx >= layout.gridSize || ny < 0 || ny >= layout.gridSize) continue;
      if (isOfficePartitionEdgeBlocked(cur.gx, cur.gy, nx, ny, layout)) continue;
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
