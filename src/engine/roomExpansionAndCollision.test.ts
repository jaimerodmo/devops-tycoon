import { describe, expect, it } from 'vitest';
import {
  CANONICAL_WING_UNLOCK_ORDER,
  ROOM_WINGS_BY_ID,
} from '../data/index.ts';
import type { RoomWingId } from '../data/index.ts';
import {
  findIsoPath,
  getActiveContainmentClusters,
  getCampusLayout,
  getRoomLayout,
  isOfficePartitionEdgeBlocked,
  isOfficeTileInLayout,
  isTileInCampus,
} from '../canvas/isoMath.ts';
import {
  applyAction,
  computeCampusCapacity,
  createInitialState,
  deserializeGameState,
  getNextPurchasableWings,
  serializeGameState,
} from './index.ts';
import type { GameState, HardwareInstance, RackCabinetInstance } from './index.ts';
import {
  getDefaultUxPreferences,
  loadUxPreferences,
  saveUxPreferences,
} from '../ui/uxPreferences.ts';

function makeRack(id: string, name: string): RackCabinetInstance {
  return {
    id,
    cabinetId: 'hw_rack_cabinet_5u',
    name,
    totalU: 5,
    usedU: 0,
    freeU: 5,
    torCapacityU: 1,
    torUsedU: 0,
    torFreeU: 1,
    torSwitchId: null,
    hasOperationalTor: false,
    payloadCapacityU: 4,
    payloadUsedU: 0,
    payloadFreeU: 4,
    installedHardwareIds: [],
    purchasedAtTick: 1,
    ecoModeActive: false,
  };
}

function makeFloorUnit(
  id: string,
  hardwareId: HardwareInstance['hardwareId'],
  category: HardwareInstance['category'],
): HardwareInstance {
  return {
    id,
    hardwareId,
    category,
    rackId: null,
    hostname: id,
    status: 'ONLINE',
    purchasedAtTick: 1,
    installedAtTick: 2,
    uptimeTicks: 10,
    diskUsedGb: 0,
    diskUsedRatio: 0,
    ramUsedRatio: 0,
    memoryLeakRatio: 0,
    cpuLoadRatio: 0.2,
    effectiveRps: 100,
    servedRps: 50,
    dropped503Rps: 0,
    rebootRemainingTicks: 0,
    diskWarningLogged: false,
    ramWarningLogged: false,
    maintenanceCooldownRemaining: 0,
    maintenanceBoostRemainingTicks: 0,
    batteryWh: 0,
    batteryChargeRatio: 0,
    filterHealth: 1,
    turboMode: false,
    isPoweredOn: true,
    overclockTier: 0,
    powerToggleCooldownRemaining: 0,
  };
}

function snapshotLayoutCoords(unlockedWings: readonly RoomWingId[]) {
  const layout = getCampusLayout(unlockedWings);
  return {
    officeBounds: layout.officeBounds,
    officeDoorGx: layout.officeDoorGx,
    deskTile: layout.deskTile,
    doorWallGy: layout.doorWallGy,
    electricalPanelGx: layout.electricalPanelGx,
    racks: new Map(layout.rackSlots.map((s) => [s.id, { gx: s.gx, gy: s.gy }])),
    towers: new Map(layout.towerSlots.map((s) => [s.id, { gx: s.gx, gy: s.gy }])),
    cooling: new Map(layout.coolingSlots.map((s) => [s.id, { gx: s.gx, gy: s.gy }])),
    power: new Map(layout.powerSlots.map((s) => [s.id, { gx: s.gx, gy: s.gy }])),
    network: new Map(layout.networkSlots.map((s) => [s.id, { gx: s.gx, gy: s.gy }])),
  };
}

describe('Modular 2x2 Adjacent Wings, Zero-Shift Invariant, AisleClusters & Inter-Wing BFS', () => {
  it('progresses BUY_ROOM_WING & BUY_ROOM_EXPANSION with prerequisite and budget checks', () => {
    let state = createInitialState({ seed: 101, initialBudget: 100_000 });
    expect(state.room.unlockedWings).toEqual(['wing_core']);
    expect(state.room.roomExpansionLevel).toBe(0);

    // Cannot buy wing_southeast before wing_east & wing_south
    const skipSe = applyAction(state, { type: 'BUY_ROOM_WING', wingId: 'wing_southeast' });
    expect(skipSe.lastActionResult?.accepted).toBe(false);

    // Insufficient budget rejects purchase
    const broke = applyAction(
      { ...state, money: 10 },
      { type: 'BUY_ROOM_WING', wingId: 'wing_east' },
    );
    expect(broke.lastActionResult?.accepted).toBe(false);
    expect(broke.room.unlockedWings).toEqual(['wing_core']);

    // Core initially exposes East and South
    expect(getNextPurchasableWings(state.room.unlockedWings).map((w) => w.id)).toEqual([
      'wing_east',
      'wing_south',
    ]);

    // Buy East, then South, then Southeast
    for (const wingId of ['wing_east', 'wing_south', 'wing_southeast'] as const) {
      const def = ROOM_WINGS_BY_ID[wingId];
      const beforeMoney = state.money;
      state = applyAction(state, { type: 'BUY_ROOM_WING', wingId });
      expect(state.lastActionResult?.accepted).toBe(true);
      expect(state.money).toBe(beforeMoney - def.purchaseCost);
      expect(state.room.unlockedWings).toContain(wingId);
    }

    expect(state.room.unlockedWings).toEqual([
      'wing_core',
      'wing_east',
      'wing_south',
      'wing_southeast',
    ]);
    expect(state.room.roomExpansionLevel).toBe(3);
    expect(computeCampusCapacity(state.room.unlockedWings).maxCabinets).toBe(32);

    // Capped at 4/4 wings
    const capped = applyAction(state, { type: 'BUY_ROOM_EXPANSION' });
    expect(capped.lastActionResult?.accepted).toBe(false);
  });

  it('enforces strict ZERO-SHIFT invariant for all installed hardware across BOTH east->south->se and south->east->se unlock orders', () => {
    const orders: readonly (readonly RoomWingId[])[] = [
      ['wing_core', 'wing_east', 'wing_south', 'wing_southeast'],
      ['wing_core', 'wing_south', 'wing_east', 'wing_southeast'],
    ];

    for (const order of orders) {
      for (let i = 1; i < order.length; i++) {
        const before = snapshotLayoutCoords(order.slice(0, i));
        const after = snapshotLayoutCoords(order.slice(0, i + 1));

        expect(after.officeBounds).toEqual(before.officeBounds);
        expect(after.officeDoorGx).toBe(before.officeDoorGx);
        expect(after.deskTile).toEqual(before.deskTile);
        expect(after.doorWallGy).toBe(before.doorWallGy);
        expect(after.electricalPanelGx).toBe(before.electricalPanelGx);

        for (const mapKey of ['racks', 'towers', 'cooling', 'power', 'network'] as const) {
          for (const [id, coord] of before[mapKey].entries()) {
            expect(
              after[mapKey].get(id),
              `Order ${order.join('->')} shifted ${mapKey}:${id}`,
            ).toEqual(coord);
          }
        }
      }
    }
  });

  it('guarantees exact 2-tile cold aisle, >= 2-tile inter-block separation, and automatic dynamic containment for ALL populated AisleClusters', () => {
    const fullLayout = getCampusLayout(CANONICAL_WING_UNLOCK_ORDER);
    expect(fullLayout.aisleClusters).toHaveLength(4);

    for (const cluster of fullLayout.aisleClusters) {
      // Facing rows separated by exact 2 free cold-aisle tiles (frontRowGx = backRowGx + 3)
      expect(cluster.frontRowGx - cluster.backRowGx).toBe(3);

      // Grates strictly cover all tiles between backRowGx and frontRowGx
      const expectedGrates = (cluster.gyEnd - cluster.gyStart + 1) * 2;
      expect(cluster.grateTiles).toHaveLength(expectedGrates);
      for (const g of cluster.grateTiles) {
        expect(g.gx === cluster.backRowGx + 1 || g.gx === cluster.backRowGx + 2).toBe(true);
        expect(g.gy).toBeGreaterThanOrEqual(cluster.gyStart);
        expect(g.gy).toBeLessThanOrEqual(cluster.gyEnd);
      }

      // Minimum 2-tile separation from Office bounds
      const ob = fullLayout.officeBounds;
      const dxOffice =
        cluster.frontRowGx < ob.minGx
          ? ob.minGx - cluster.frontRowGx - 1
          : cluster.backRowGx > ob.maxGx
            ? cluster.backRowGx - ob.maxGx - 1
            : 0;
      const dyOffice =
        cluster.gyEnd < ob.minGy
          ? ob.minGy - cluster.gyEnd - 1
          : cluster.gyStart > ob.maxGy
            ? cluster.gyStart - ob.maxGy - 1
            : 0;
      expect(Math.max(dxOffice, dyOffice)).toBeGreaterThanOrEqual(2);
    }

    // Inter-cluster clearance >= 2 free tiles
    for (let i = 0; i < fullLayout.aisleClusters.length; i++) {
      for (let j = i + 1; j < fullLayout.aisleClusters.length; j++) {
        const a = fullLayout.aisleClusters[i];
        const b = fullLayout.aisleClusters[j];
        const dx =
          a.frontRowGx < b.backRowGx
            ? b.backRowGx - a.frontRowGx - 1
            : b.frontRowGx < a.backRowGx
              ? a.backRowGx - b.frontRowGx - 1
              : 0;
        const dy =
          a.gyEnd < b.gyStart
            ? b.gyStart - a.gyEnd - 1
            : b.gyEnd < a.gyStart
              ? a.gyStart - b.gyEnd - 1
              : 0;
        expect(Math.max(dx, dy)).toBeGreaterThanOrEqual(2);
      }
    }

    // Dynamic containment activates automatically for EVERY cluster with both rows populated
    expect(getActiveContainmentClusters(fullLayout, 32, false)).toHaveLength(0);
    expect(getActiveContainmentClusters(fullLayout, 4, true)).toHaveLength(0);
    expect(getActiveContainmentClusters(fullLayout, 8, true)).toHaveLength(1);
    expect(getActiveContainmentClusters(fullLayout, 16, true)).toHaveLength(2);
    expect(getActiveContainmentClusters(fullLayout, 24, true)).toHaveLength(3);
    expect(getActiveContainmentClusters(fullLayout, 32, true)).toHaveLength(4);
  });

  it('migrates legacy v12 Supabase saves with roomExpansionLevel to unlockedWings without losing hardware', () => {
    const buildLegacyV12Save = (
      expansionLevel: number | undefined,
      rackCount: number,
      coolingCount: number,
      upsCount: number,
      fwCount: number,
    ): string => {
      const base = createInitialState({ seed: 42 });
      const racks = Array.from({ length: rackCount }, (_, i) =>
        makeRack(`r_${i}`, `R${i + 1}`),
      );
      const hw: HardwareInstance[] = [
        ...Array.from({ length: coolingCount }, (_, i) =>
          makeFloorUnit(`ac_${i}`, 'hw_cooling_ac_basic', 'cooling'),
        ),
        ...Array.from({ length: upsCount }, (_, i) =>
          makeFloorUnit(`ups_${i}`, 'hw_ups_floor', 'power'),
        ),
        ...Array.from({ length: fwCount }, (_, i) =>
          makeFloorUnit(`fw_${i}`, 'hw_firewall_edge', 'network'),
        ),
      ];
      const state: GameState = { ...base, racks, hardware: hw };
      const parsed = JSON.parse(serializeGameState(state)) as {
        saveVersion: number;
        room: Record<string, unknown>;
      };
      parsed.saveVersion = 12;
      delete parsed.room.unlockedWings;
      if (expansionLevel === undefined) {
        delete parsed.room.roomExpansionLevel;
      } else {
        parsed.room.roomExpansionLevel = expansionLevel;
      }
      return JSON.stringify(parsed);
    };

    const migratedL0 = deserializeGameState(buildLegacyV12Save(0, 4, 2, 2, 2));
    expect(migratedL0.room.unlockedWings).toEqual(['wing_core']);
    expect(migratedL0.racks).toHaveLength(4);

    const migratedL1 = deserializeGameState(buildLegacyV12Save(1, 12, 3, 2, 2));
    expect(migratedL1.room.unlockedWings).toEqual(['wing_core', 'wing_east']);
    expect(migratedL1.racks).toHaveLength(12);

    const migratedL2 = deserializeGameState(buildLegacyV12Save(2, 20, 4, 4, 3));
    expect(migratedL2.room.unlockedWings).toEqual([
      'wing_core',
      'wing_east',
      'wing_south',
    ]);
    expect(migratedL2.racks).toHaveLength(20);

    // Missing roomExpansionLevel auto-unlocks minimum wings for all hardware
    const migratedMissing = deserializeGameState(
      buildLegacyV12Save(undefined, 26, 5, 5, 4),
    );
    expect(migratedMissing.room.unlockedWings).toHaveLength(4);
    expect(migratedMissing.racks).toHaveLength(26);
    expect(migratedMissing.hardware.filter((h) => h.category === 'cooling')).toHaveLength(5);
    expect(migratedMissing.hardware.filter((h) => h.category === 'power')).toHaveLength(5);
  });

  it('routes BFS seamlessly across open inter-wing seams, blocks locked SE void in L-shape, and keeps Office walls intact', () => {
    // L-shape campus: Core + East + South (Southeast locked!)
    const lLayout = getCampusLayout(['wing_core', 'wing_east', 'wing_south']);
    expect(isTileInCampus(14, 4, lLayout)).toBe(true); // wing_east
    expect(isTileInCampus(4, 14, lLayout)).toBe(true); // wing_south
    expect(isTileInCampus(14, 14, lLayout)).toBe(false); // locked wing_southeast

    const pathToEast = findIsoPath(
      { gx: 2, gy: 5 },
      { gx: 16, gy: 3 },
      new Set(),
      lLayout,
    );
    expect(pathToEast.length).toBeGreaterThan(0);
    expect(pathToEast[pathToEast.length - 1]).toEqual({ gx: 16, gy: 3 });
    for (const step of pathToEast) {
      expect(isTileInCampus(step.gx, step.gy, lLayout)).toBe(true);
    }

    const pathToSouth = findIsoPath(
      { gx: 2, gy: 5 },
      { gx: 6, gy: 15 },
      new Set(),
      lLayout,
    );
    expect(pathToSouth.length).toBeGreaterThan(0);
    expect(pathToSouth[pathToSouth.length - 1]).toEqual({ gx: 6, gy: 15 });
    for (const step of pathToSouth) {
      expect(isTileInCampus(step.gx, step.gy, lLayout)).toBe(true);
    }

    // Full 2x2 campus: Door -> SE wing racks
    const fullLayout = getRoomLayout(3);
    const pathToSe = findIsoPath(
      { gx: 2, gy: 5 },
      { gx: 17, gy: 16 },
      new Set(),
      fullLayout,
    );
    expect(pathToSe.length).toBeGreaterThan(0);
    expect(pathToSe[pathToSe.length - 1]).toEqual({ gx: 17, gy: 16 });

    // Office partition wall edges remain strictly blocked except exact doorway across all levels
    for (const level of [0, 1, 2, 3] as const) {
      const layout = getRoomLayout(level);
      const { minGx, maxGx, minGy, maxGy } = layout.officeBounds;
      const doorGx = layout.officeDoorGx;

      for (let gx = minGx; gx <= maxGx; gx++) {
        expect(isOfficePartitionEdgeBlocked(gx, minGy - 1, gx, minGy, layout)).toBe(
          gx !== doorGx,
        );
      }
      for (let gy = minGy; gy <= maxGy; gy++) {
        expect(isOfficePartitionEdgeBlocked(minGx - 1, gy, minGx, gy, layout)).toBe(true);
      }

      const pathIntoOffice = findIsoPath(
        { gx: 2, gy: 2 },
        layout.deskStandTile,
        new Set(),
        layout,
      );
      expect(pathIntoOffice.length).toBeGreaterThan(0);
      let prev = { gx: 2, gy: 2 };
      for (const step of pathIntoOffice) {
        const wasIn = isOfficeTileInLayout(prev.gx, prev.gy, layout);
        const isIn = isOfficeTileInLayout(step.gx, step.gy, layout);
        if (wasIn !== isIn) {
          const outside = wasIn ? step : prev;
          const inside = wasIn ? prev : step;
          expect(outside).toEqual({ gx: doorGx, gy: minGy - 1 });
          expect(inside).toEqual({ gx: doorGx, gy: minGy });
        }
        prev = step;
      }
    }
  });

  it('defaults showServerTelemetryLabels to false and persists changes in uxPreferences', () => {
    const defaults = getDefaultUxPreferences();
    expect(defaults.showServerTelemetryLabels).toBe(false);

    const store = new Map<string, string>();
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
    };
    try {
      saveUxPreferences({ ...defaults, showServerTelemetryLabels: true });
      expect(loadUxPreferences().showServerTelemetryLabels).toBe(true);
      saveUxPreferences({ ...defaults, showServerTelemetryLabels: false });
      expect(loadUxPreferences().showServerTelemetryLabels).toBe(false);
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });
});
