import type { Graphics } from 'pixi.js';
import {
  CANONICAL_WING_UNLOCK_ORDER,
  ROOM_WINGS_BY_ID,
  WING_SIZE,
  type RoomExpansionLevel,
  type RoomWingId,
} from '../data/index.ts';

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
  readonly wingId?: RoomWingId;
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

export interface AisleCluster {
  readonly id: string;
  readonly wingId: RoomWingId;
  readonly backRowGx: number;
  readonly frontRowGx: number;
  readonly gyStart: number;
  readonly gyEnd: number;
  readonly backRowGy: number;
  readonly frontRowGy: number;
  readonly gxStart: number;
  readonly gxEnd: number;
  readonly backRowSlotIds: readonly string[];
  readonly frontRowSlotIds: readonly string[];
  readonly grateTiles: readonly GridPoint[];
  readonly containmentBounds: ColdAisleBounds;
}

export interface RoomLayout {
  readonly level: RoomExpansionLevel;
  readonly gridSize: number;
  readonly maxGx: number;
  readonly maxGy: number;
  readonly unlockedWings: readonly RoomWingId[];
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
  readonly aisleClusters: readonly AisleCluster[];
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
 * Canonical 10U Rack Cabinet vertical height in isometric world pixels.
 * Calibrated to 1.43x standing DevOps Engineer height (matches reference proportions).
 */
export const RACK_CABINET_HEIGHT = 56;

function buildGrateRects(
  rects: readonly {
    readonly gxList: readonly number[];
    readonly gyStart: number;
    readonly gyEnd: number;
  }[],
): readonly GridPoint[] {
  const out: GridPoint[] = [];
  for (const r of rects) {
    for (const gx of r.gxList) {
      for (let gy = r.gyStart; gy <= r.gyEnd; gy++) {
        out.push({ gx, gy });
      }
    }
  }
  return out;
}

interface WingLayoutSlice {
  readonly wingId: RoomWingId;
  readonly networkSlots: readonly FloorSlot[];
  readonly coolingSlots: readonly FloorSlot[];
  readonly towerSlots: readonly FloorSlot[];
  readonly powerSlots: readonly FloorSlot[];
  readonly rackSlots: readonly FloorSlot[];
  readonly cluster: AisleCluster;
}

function buildAisleClusterAndSlots(params: {
  readonly id: string;
  readonly wingId: RoomWingId;
  readonly backRowGx: number;
  readonly gyStart: number;
  readonly count: number;
  readonly backRowLabel: string;
  readonly frontRowLabel: string;
  readonly slotIndexStart: number;
}): { readonly cluster: AisleCluster; readonly slots: readonly FloorSlot[] } {
  const {
    id,
    wingId,
    backRowGx,
    gyStart,
    count,
    backRowLabel,
    frontRowLabel,
    slotIndexStart,
  } = params;
  // Wide-aisle perpendicular layout: rows stack along gy; exact 2-tile cold aisle between facing rows (frontRowGx = backRowGx + 3)
  const frontRowGx = backRowGx + 3;
  const gyEnd = gyStart + count - 1;
  const slots: FloorSlot[] = [];
  const backRowSlotIds: string[] = [];
  const frontRowSlotIds: string[] = [];
  let idx = slotIndexStart;

  for (let i = 0; i < count; i++) {
    const slotId = `srv_${idx++}`;
    backRowSlotIds.push(slotId);
    slots.push({
      id: slotId,
      gx: backRowGx,
      gy: gyStart + i,
      zone: 'compute',
      label: `${backRowLabel}-${String.fromCharCode(65 + i)}`,
      wingId,
    });
  }
  for (let i = 0; i < count; i++) {
    const slotId = `srv_${idx++}`;
    frontRowSlotIds.push(slotId);
    slots.push({
      id: slotId,
      gx: frontRowGx,
      gy: gyStart + i,
      zone: 'compute',
      label: `${frontRowLabel}-${String.fromCharCode(65 + i)}`,
      wingId,
    });
  }

  const grateTiles = buildGrateRects([
    { gxList: [backRowGx + 1, backRowGx + 2], gyStart, gyEnd },
  ]);

  const containmentBounds: ColdAisleBounds = {
    gxMin: backRowGx + 0.52,
    gxMax: frontRowGx - 0.52,
    gyMin: gyStart - 0.48,
    gyMax: gyEnd + 0.48,
    roofElevation: RACK_CABINET_HEIGHT,
    backZIndex: frontRowGx + gyStart - 0.05,
    glassAlpha: 0,
  };

  return {
    slots,
    cluster: {
      id,
      wingId,
      backRowGx,
      frontRowGx,
      gyStart,
      gyEnd,
      backRowGy: gyStart,
      frontRowGy: gyEnd,
      gxStart: backRowGx,
      gxEnd: frontRowGx,
      backRowSlotIds,
      frontRowSlotIds,
      grateTiles,
      containmentBounds,
    },
  };
}

const WING_CORE_CLUSTER = buildAisleClusterAndSlots({
  id: 'cluster_core_1',
  wingId: 'wing_core',
  backRowGx: 3,
  gyStart: 2,
  count: 4,
  backRowLabel: 'R1',
  frontRowLabel: 'R2',
  slotIndexStart: 1,
});

const WING_EAST_CLUSTER = buildAisleClusterAndSlots({
  id: 'cluster_east_1',
  wingId: 'wing_east',
  backRowGx: 14,
  gyStart: 2,
  count: 4,
  backRowLabel: 'R3',
  frontRowLabel: 'R4',
  slotIndexStart: 9,
});

const WING_SOUTH_CLUSTER = buildAisleClusterAndSlots({
  id: 'cluster_south_1',
  wingId: 'wing_south',
  backRowGx: 3,
  gyStart: 14,
  count: 4,
  backRowLabel: 'R5',
  frontRowLabel: 'R6',
  slotIndexStart: 17,
});

const WING_SE_CLUSTER = buildAisleClusterAndSlots({
  id: 'cluster_se_1',
  wingId: 'wing_southeast',
  backRowGx: 14,
  gyStart: 14,
  count: 4,
  backRowLabel: 'R7',
  frontRowLabel: 'R8',
  slotIndexStart: 25,
});

const WING_SLICES: Readonly<Record<RoomWingId, WingLayoutSlice>> = {
  wing_core: {
    wingId: 'wing_core',
    networkSlots: [
      { id: 'net_1', gx: 0, gy: 1, zone: 'network', label: 'FW-1', wingId: 'wing_core' },
      { id: 'net_2', gx: 0, gy: 2, zone: 'network', label: 'FW-2', wingId: 'wing_core' },
    ],
    coolingSlots: [
      { id: 'ac_1', gx: 4, gy: 0, zone: 'cooling', label: 'A/C-1', wingId: 'wing_core' },
      { id: 'ac_2', gx: 7, gy: 0, zone: 'cooling', label: 'A/C-2', wingId: 'wing_core' },
    ],
    towerSlots: [
      { id: 'twr_1', gx: 10, gy: 2, zone: 'compute', label: 'T-1', wingId: 'wing_core' },
      { id: 'twr_2', gx: 10, gy: 3, zone: 'compute', label: 'T-2', wingId: 'wing_core' },
      { id: 'twr_3', gx: 10, gy: 4, zone: 'compute', label: 'T-3', wingId: 'wing_core' },
      { id: 'twr_4', gx: 10, gy: 5, zone: 'compute', label: 'T-4', wingId: 'wing_core' },
    ],
    powerSlots: [
      { id: 'ups_1', gx: 1, gy: 9, zone: 'power', label: 'SAI-1', wingId: 'wing_core' },
      { id: 'ups_2', gx: 4, gy: 9, zone: 'power', label: 'SAI-2', wingId: 'wing_core' },
    ],
    rackSlots: WING_CORE_CLUSTER.slots,
    cluster: WING_CORE_CLUSTER.cluster,
  },
  wing_east: {
    wingId: 'wing_east',
    networkSlots: [],
    coolingSlots: [
      { id: 'ac_3', gx: 13, gy: 0, zone: 'cooling', label: 'A/C-3', wingId: 'wing_east' },
      { id: 'ac_4', gx: 16, gy: 0, zone: 'cooling', label: 'A/C-4', wingId: 'wing_east' },
      { id: 'ac_5', gx: 19, gy: 0, zone: 'cooling', label: 'A/C-5', wingId: 'wing_east' },
      { id: 'ac_6', gx: 22, gy: 0, zone: 'cooling', label: 'A/C-6', wingId: 'wing_east' },
    ],
    towerSlots: [
      { id: 'twr_5', gx: 21, gy: 2, zone: 'compute', label: 'T-5', wingId: 'wing_east' },
      { id: 'twr_6', gx: 21, gy: 3, zone: 'compute', label: 'T-6', wingId: 'wing_east' },
    ],
    powerSlots: [],
    rackSlots: WING_EAST_CLUSTER.slots,
    cluster: WING_EAST_CLUSTER.cluster,
  },
  wing_south: {
    wingId: 'wing_south',
    networkSlots: [
      { id: 'net_3', gx: 0, gy: 13, zone: 'network', label: 'FW-3', wingId: 'wing_south' },
      { id: 'net_4', gx: 0, gy: 14, zone: 'network', label: 'FW-4', wingId: 'wing_south' },
    ],
    coolingSlots: [],
    towerSlots: [
      { id: 'twr_7', gx: 10, gy: 14, zone: 'compute', label: 'T-7', wingId: 'wing_south' },
      { id: 'twr_8', gx: 10, gy: 15, zone: 'compute', label: 'T-8', wingId: 'wing_south' },
    ],
    powerSlots: [
      { id: 'ups_3', gx: 1, gy: 20, zone: 'power', label: 'SAI-3', wingId: 'wing_south' },
      { id: 'ups_4', gx: 4, gy: 20, zone: 'power', label: 'SAI-4', wingId: 'wing_south' },
      { id: 'ups_5', gx: 1, gy: 22, zone: 'power', label: 'SAI-5', wingId: 'wing_south' },
      { id: 'ups_6', gx: 4, gy: 22, zone: 'power', label: 'SAI-6', wingId: 'wing_south' },
    ],
    rackSlots: WING_SOUTH_CLUSTER.slots,
    cluster: WING_SOUTH_CLUSTER.cluster,
  },
  wing_southeast: {
    wingId: 'wing_southeast',
    networkSlots: [],
    coolingSlots: [],
    towerSlots: [
      { id: 'twr_9', gx: 21, gy: 14, zone: 'compute', label: 'T-9', wingId: 'wing_southeast' },
      { id: 'twr_10', gx: 21, gy: 15, zone: 'compute', label: 'T-10', wingId: 'wing_southeast' },
    ],
    powerSlots: [
      { id: 'ups_7', gx: 15, gy: 20, zone: 'power', label: 'SAI-7', wingId: 'wing_southeast' },
      { id: 'ups_8', gx: 18, gy: 20, zone: 'power', label: 'SAI-8', wingId: 'wing_southeast' },
    ],
    rackSlots: WING_SE_CLUSTER.slots,
    cluster: WING_SE_CLUSTER.cluster,
  },
};

function normalizeWingOrderForLayout(
  wings: readonly RoomWingId[],
): readonly RoomWingId[] {
  const ordered: RoomWingId[] = ['wing_core'];
  const seen = new Set<RoomWingId>(ordered);
  for (const w of wings) {
    if (w in WING_SLICES && !seen.has(w)) {
      ordered.push(w);
      seen.add(w);
    }
  }
  return ordered;
}

/**
 * Builds the immutable world-coordinate RoomLayout for any ordered list of unlocked wings.
 * ZERO SHIFT invariant: every wing appends its fixed slots in chronological unlock order,
 * so previously installed hardware NEVER moves when a new adjacent wing is purchased.
 */
export function getCampusLayout(unlockedWings: readonly RoomWingId[]): RoomLayout {
  const ordered = normalizeWingOrderForLayout(unlockedWings);
  const networkSlots: FloorSlot[] = [];
  const coolingSlots: FloorSlot[] = [];
  const rackSlots: FloorSlot[] = [];
  const towerSlots: FloorSlot[] = [];
  const powerSlots: FloorSlot[] = [];
  const aisleClusters: AisleCluster[] = [];
  const coldAisleGrateTiles: GridPoint[] = [];

  let maxGx = WING_SIZE;
  let maxGy = WING_SIZE;

  for (const wingId of ordered) {
    const def = ROOM_WINGS_BY_ID[wingId];
    maxGx = Math.max(maxGx, def.originGx + def.size);
    maxGy = Math.max(maxGy, def.originGy + def.size);

    const slice = WING_SLICES[wingId];
    networkSlots.push(...slice.networkSlots);
    coolingSlots.push(...slice.coolingSlots);
    rackSlots.push(...slice.rackSlots);
    towerSlots.push(...slice.towerSlots);
    powerSlots.push(...slice.powerSlots);
    aisleClusters.push(slice.cluster);
    coldAisleGrateTiles.push(...slice.cluster.grateTiles);
  }

  const level = Math.min(3, Math.max(0, ordered.length - 1)) as RoomExpansionLevel;

  return {
    level,
    gridSize: Math.max(maxGx, maxGy),
    maxGx,
    maxGy,
    unlockedWings: ordered,
    // Fixed DevOps Office inside Ala Core (immutable coordinates)
    officeBounds: { minGx: 8, maxGx: 11, minGy: 8, maxGy: 11 },
    officeDoorGx: 8,
    deskTile: { gx: 10, gy: 9 },
    deskStandTile: { gx: 9, gy: 9 },
    deskSeatTile: { gx: 10.18, gy: 9.65 },
    // Fixed Blast Door & Reception zone on Back-Left Wall of Ala Core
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
    electricalPanelGx: 0.95,
    networkSlots,
    coolingSlots,
    rackSlots,
    towerSlots,
    powerSlots,
    aisleClusters,
    coldAisleGrateTiles,
    coldAisleBounds: aisleClusters[0]?.containmentBounds ?? null,
  };
}

/**
 * Returns the fixed-coordinate campus layout for a legacy RoomExpansionLevel (0..3).
 */
export function getRoomLayout(level: RoomExpansionLevel): RoomLayout {
  const safeLevel = Math.max(0, Math.min(3, level));
  return getCampusLayout(CANONICAL_WING_UNLOCK_ORDER.slice(0, safeLevel + 1));
}

/**
 * Returns true iff continuous/integer tile (gx, gy) lies strictly within any unlocked wing.
 * Correctly handles the L-shaped campus (core + east + south without southeast).
 */
export function isTileInCampus(
  gx: number,
  gy: number,
  layout: RoomLayout,
): boolean {
  const rx = Math.round(gx);
  const ry = Math.round(gy);
  for (const wingId of layout.unlockedWings) {
    const def = ROOM_WINGS_BY_ID[wingId];
    if (
      rx >= def.originGx &&
      rx < def.originGx + def.size &&
      ry >= def.originGy &&
      ry < def.originGy + def.size
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Returns every AisleCluster in the unlocked campus that has racks installed in BOTH
 * its backRow and frontRow (eligible for Cold Aisle Containment glazing).
 */
export function getActiveContainmentClusters(
  layout: RoomLayout,
  installedRackCount: number,
  hasColdAisleContainment: boolean,
): readonly AisleCluster[] {
  if (!hasColdAisleContainment || installedRackCount <= 0) {
    return [];
  }
  const activeSlotIds = new Set(
    layout.rackSlots.slice(0, Math.min(installedRackCount, layout.rackSlots.length)).map((s) => s.id),
  );
  return layout.aisleClusters.filter(
    (cluster) =>
      cluster.backRowSlotIds.some((id) => activeSlotIds.has(id)) &&
      cluster.frontRowSlotIds.some((id) => activeSlotIds.has(id)),
  );
}

/**
 * Legacy default layout snapshot kept for compatibility with existing Phase 1/2/3 tests.
 */
const LEGACY_DEFAULT_OFFICE_BOUNDS: OfficeBounds = {
  minGx: 9,
  maxGx: 13,
  minGy: 10,
  maxGy: 13,
};

export const OFFICE_BOUNDS: OfficeBounds = LEGACY_DEFAULT_OFFICE_BOUNDS;

export const OFFICE_TILES: readonly GridPoint[] = (() => {
  const tiles: GridPoint[] = [];
  for (let gx = OFFICE_BOUNDS.minGx; gx <= OFFICE_BOUNDS.maxGx; gx++) {
    for (let gy = OFFICE_BOUNDS.minGy; gy <= OFFICE_BOUNDS.maxGy; gy++) {
      tiles.push({ gx, gy });
    }
  }
  return tiles;
})();

const LEGACY_DEFAULT_LAYOUT: RoomLayout = getCampusLayout(['wing_core']);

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
  return (
    gx >= LEGACY_DEFAULT_OFFICE_BOUNDS.minGx &&
    gx <= LEGACY_DEFAULT_OFFICE_BOUNDS.maxGx &&
    gy >= LEGACY_DEFAULT_OFFICE_BOUNDS.minGy &&
    gy <= LEGACY_DEFAULT_OFFICE_BOUNDS.maxGy
  );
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
  layout: RoomLayout = LEGACY_DEFAULT_LAYOUT,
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
 * Legacy helper for default 14x14 perforated cold-aisle grates.
 */
export function isColdAisleGrateTile(gx: number, gy: number): boolean {
  return (gy === 4 || gy === 5) && gx >= 5 && gx <= 8;
}

/**
 * Cold Aisle Containment geometry for Ala Core's primary cluster.
 */
export const COLD_AISLE_BOUNDS: ColdAisleBounds = {
  gxMin: 4.52,
  gxMax: 8.48,
  gyMin: 3.52,
  gyMax: 5.48,
  roofElevation: RACK_CABINET_HEIGHT,
  backZIndex: 9.95,
  glassAlpha: 0.11,
};

/**
 * Overhead metallic ladder cable tray elevations and rack roof drop geometry:
 * - Perimeter wall trays run along the upper third of both back walls (`wallElevation = 74`).
 * - Overhead rack trays cross strictly above `RACK_CABINET_HEIGHT` (`rackTrayElevation = 116`).
 * - Organic cable waterfalls peel from the tray underside into a recessed dark roof grommet
 *   at the rear-center of each rack (`rowGyOffset = -0.25`, `dropTargetElevation = 104`).
 */
export const FIREWALL_ROOF_ELEVATION = 55;

export const OVERHEAD_TRAY_CONFIG = {
  wallElevation: 74,
  rackTrayElevation: 74,
  dropTargetElevation: RACK_CABINET_HEIGHT,
  rowGxOffset: -0.22,
  rowGyOffset: 0,
  spineGx: 2.0,
} as const;

export interface RoofGrommetSpriteMetrics {
  readonly spriteHeight: number;
  readonly anchorY: number;
  readonly roofCenterPxFromTop: number;
  readonly roofOffsetX?: number;
}

export interface RoofGrommetNode {
  readonly kind: 'rack10u' | 'firewall_edge';
  readonly gx: number;
  readonly gy: number;
  readonly spriteMetrics?: RoofGrommetSpriteMetrics;
}

export interface RoofGrommetAnchor {
  readonly gx: number;
  readonly gy: number;
  readonly roofPoint: Point2D;
  readonly trayAttachPoint: Point2D;
  readonly verticalSpanPx: number;
  readonly roofElevation: number;
}

/**
 * Single source of truth for dynamic overhead cable drop / riser roof grommet coordinates.
 * Guarantees 0px gap between the cable drop endpoint and the physically rendered roof grommet
 * for both 10U Rack Cabinets and Edge Firewalls.
 */
export function getRoofGrommetAnchor(node: RoofGrommetNode): RoofGrommetAnchor {
  const dropGx =
    node.kind === 'rack10u' ? node.gx + OVERHEAD_TRAY_CONFIG.rowGxOffset : node.gx;
  const dropGy = node.gy;
  const defaultElev =
    node.kind === 'rack10u' ? RACK_CABINET_HEIGHT : FIREWALL_ROOF_ELEVATION;
  const roofElevation = node.spriteMetrics
    ? node.spriteMetrics.anchorY - node.spriteMetrics.roofCenterPxFromTop
    : defaultElev;
  const roofOffsetX = node.spriteMetrics?.roofOffsetX ?? 0;

  const baseRoof = isoToScreen(dropGx, dropGy, roofElevation);
  const baseTray = isoToScreen(dropGx, dropGy, OVERHEAD_TRAY_CONFIG.rackTrayElevation);
  const roofPoint: Point2D = { x: baseRoof.x + roofOffsetX, y: baseRoof.y };
  const trayAttachPoint: Point2D =
    node.kind === 'firewall_edge' && roofOffsetX !== 0
      ? { x: baseTray.x + roofOffsetX, y: baseTray.y }
      : baseTray;

  return {
    gx: dropGx,
    gy: dropGy,
    roofPoint,
    trayAttachPoint,
    verticalSpanPx: Math.max(1, roofPoint.y - trayAttachPoint.y),
    roofElevation,
  };
}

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
 * Delegates to `getRoofGrommetAnchor` so drop-chutes always land on the rear-center roof grommet
 * and never cross or invade the front SE rack door face (`+gx`).
 */
export function computeRackRoofDropPoint(gx: number, gy: number): RackDropAnchor {
  const anchor = getRoofGrommetAnchor({ kind: 'rack10u', gx, gy });
  return {
    gx: anchor.gx,
    gy: anchor.gy,
    trayTop: anchor.trayAttachPoint,
    roofLanding: anchor.roofPoint,
    topElevation: OVERHEAD_TRAY_CONFIG.rackTrayElevation,
    landingElevation: anchor.roofElevation,
  };
}

/**
 * Computes the exact 2D screen distance (in world px) between the adjacent lateral flanks
 * of two neighboring racks placed along a `gy` row (`slotB.gy = slotA.gy + 1`, same `gx`).
 * With flush 1-tile footprints (`rackHalfW = HALF_TILE_W`, `rackHalfH = HALF_TILE_H`), returns `0`.
 */
export function computeAdjacentRackFlankGapPx(
  slotA: GridPoint,
  slotB: GridPoint,
  rackHalfW = HALF_TILE_W,
  rackHalfH = HALF_TILE_H,
): number {
  const cA = isoToScreen(slotA.gx, slotA.gy);
  const cB = isoToScreen(slotB.gx, slotB.gy);
  // Ensure A is the upper-right rack (smaller gy) and B is lower-left (larger gy)
  const upper = slotA.gy <= slotB.gy ? cA : cB;
  const lower = slotA.gy <= slotB.gy ? cB : cA;
  // Upper rack SW edge midpoint (between W and S vertices) vs Lower rack NE edge midpoint (between N and E vertices)
  const upperSwMidX = upper.x - rackHalfW * 0.5;
  const upperSwMidY = upper.y + rackHalfH * 0.5;
  const lowerNeMidX = lower.x + rackHalfW * 0.5;
  const lowerNeMidY = lower.y - rackHalfH * 0.5;
  const dx = upperSwMidX - lowerNeMidX;
  const dy = upperSwMidY - lowerNeMidY;
  // Signed separation projected along the normal; clamp to 0 if flush or touching
  const dist = Math.hypot(dx, dy);
  return dist < 1e-6 ? 0 : dist;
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
export const NETWORK_SLOTS: readonly FloorSlot[] = LEGACY_DEFAULT_LAYOUT.networkSlots;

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
  layout: RoomLayout = LEGACY_DEFAULT_LAYOUT,
): GridPoint {
  const candidates: readonly GridPoint[] = [
    { gx: targetGx + 1, gy: targetGy },
    { gx: targetGx, gy: targetGy + 1 },
    { gx: targetGx, gy: targetGy - 1 },
    { gx: targetGx - 1, gy: targetGy },
    { gx: targetGx + 1, gy: targetGy + 1 },
    { gx: targetGx - 1, gy: targetGy + 1 },
  ];

  for (const c of candidates) {
    if (
      isTileInCampus(c.gx, c.gy, layout) &&
      !blocked.has(tileKey(c.gx, c.gy)) &&
      !isOfficePartitionEdgeBlocked(targetGx, targetGy, c.gx, c.gy, layout)
    ) {
      return c;
    }
  }

  return layout.deskStandTile;
}

/**
 * Lightweight orthogonal BFS pathfinder respecting unlocked wing boundaries (incl. L-shape),
 * blocked hardware tiles, and solid DevOps Office partition walls (only the exact office
 * doorway edge is traversable).
 */
export function findIsoPath(
  start: GridPoint,
  goal: GridPoint,
  blocked: ReadonlySet<string>,
  layout: RoomLayout = LEGACY_DEFAULT_LAYOUT,
): readonly GridPoint[] {
  const maxGx = layout.maxGx - 1;
  const maxGy = layout.maxGy - 1;
  const sx = Math.max(0, Math.min(maxGx, Math.round(start.gx)));
  const sy = Math.max(0, Math.min(maxGy, Math.round(start.gy)));
  const gx = Math.max(0, Math.min(maxGx, Math.round(goal.gx)));
  const gy = Math.max(0, Math.min(maxGy, Math.round(goal.gy)));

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
      if (!isTileInCampus(nx, ny, layout)) continue;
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
