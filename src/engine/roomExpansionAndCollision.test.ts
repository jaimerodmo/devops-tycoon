import { describe, expect, it } from 'vitest';
import { ROOM_EXPANSIONS_BY_LEVEL } from '../data/index.ts';
import {
  findIsoPath,
  getRoomLayout,
  isOfficePartitionEdgeBlocked,
  isOfficeTileInLayout,
} from '../canvas/isoMath.ts';
import {
  applyAction,
  createInitialState,
  deserializeGameState,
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

describe('Purchasable CPD Expansions, Legacy Save Migration & BFS Office Wall Collisions', () => {
  it('progresses BUY_ROOM_EXPANSION cleanly 0 -> 1 -> 2 -> 3 with cost checks and capacity scaling', () => {
    let state = createInitialState({ seed: 101, initialBudget: 100_000 });
    expect(state.room.roomExpansionLevel).toBe(0);

    // Insufficient budget rejects expansion
    const broke = applyAction({ ...state, money: 10 }, { type: 'BUY_ROOM_EXPANSION' });
    expect(broke.lastActionResult?.accepted).toBe(false);
    expect(broke.room.roomExpansionLevel).toBe(0);

    for (const nextLevel of [1, 2, 3] as const) {
      const cfg = ROOM_EXPANSIONS_BY_LEVEL[nextLevel];
      const beforeMoney = state.money;
      state = applyAction(state, { type: 'BUY_ROOM_EXPANSION' });
      expect(state.lastActionResult?.accepted).toBe(true);
      expect(state.room.roomExpansionLevel).toBe(nextLevel);
      expect(state.money).toBe(beforeMoney - cfg.purchaseCost);
      expect(getRoomLayout(state.room.roomExpansionLevel).gridSize).toBe(cfg.gridSize);
    }

    // Cannot expand past level 3
    const capped = applyAction(state, { type: 'BUY_ROOM_EXPANSION' });
    expect(capped.lastActionResult?.accepted).toBe(false);
    expect(capped.room.roomExpansionLevel).toBe(3);
  });

  it('auto-computes minimum roomExpansionLevel on legacy saves missing the field without losing hardware', () => {
    const buildLegacySave = (rackCount: number, coolingCount: number, upsCount: number, fwCount: number): string => {
      const base = createInitialState({ seed: 42 });
      const racks = Array.from({ length: rackCount }, (_, i) => makeRack(`r_${i}`, `R${i + 1}`));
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
      delete parsed.room.roomExpansionLevel;
      return JSON.stringify(parsed);
    };

    const migratedL1 = deserializeGameState(buildLegacySave(6, 3, 3, 2));
    expect(migratedL1.room.roomExpansionLevel).toBeGreaterThanOrEqual(1);
    expect(migratedL1.racks).toHaveLength(6);
    expect(migratedL1.hardware.filter((h) => h.category === 'cooling')).toHaveLength(3);
    expect(migratedL1.hardware.filter((h) => h.category === 'power')).toHaveLength(3);

    const migratedL2 = deserializeGameState(buildLegacySave(10, 4, 4, 3));
    expect(migratedL2.room.roomExpansionLevel).toBeGreaterThanOrEqual(2);
    expect(migratedL2.racks).toHaveLength(10);

    const migratedL3 = deserializeGameState(buildLegacySave(13, 5, 5, 4));
    expect(migratedL3.room.roomExpansionLevel).toBe(3);
    expect(migratedL3.racks).toHaveLength(13);
  });

  it('blocks every DevOps Office partition wall edge except the exact doorway across all expansion levels 0..3', () => {
    for (const level of [0, 1, 2, 3] as const) {
      const layout = getRoomLayout(level);
      const { minGx, maxGx, minGy, maxGy } = layout.officeBounds;
      const doorGx = layout.officeDoorGx;

      // Verify exact edge blocking on north & west partition walls
      for (let gx = minGx; gx <= maxGx; gx++) {
        const expectedBlocked = gx !== doorGx;
        expect(
          isOfficePartitionEdgeBlocked(gx, minGy - 1, gx, minGy, layout),
          `L${level} north edge at gx=${gx}`,
        ).toBe(expectedBlocked);
        expect(
          isOfficePartitionEdgeBlocked(gx, minGy, gx, minGy - 1, layout),
          `L${level} north reverse edge at gx=${gx}`,
        ).toBe(expectedBlocked);
      }
      for (let gy = minGy; gy <= maxGy; gy++) {
        expect(
          isOfficePartitionEdgeBlocked(minGx - 1, gy, minGx, gy, layout),
          `L${level} west edge at gy=${gy}`,
        ).toBe(true);
        expect(
          isOfficePartitionEdgeBlocked(minGx, gy, minGx - 1, gy, layout),
          `L${level} west reverse edge at gy=${gy}`,
        ).toBe(true);
      }

      // BFS paths between main server room and office interior MUST cross strictly through doorway
      const starts = [
        { gx: 2, gy: 2 },
        { gx: Math.max(0, minGx - 1), gy: Math.min(maxGy, minGy + 1) },
        { gx: maxGx, gy: Math.max(0, minGy - 1) },
      ];
      const targets = [layout.deskStandTile, { gx: minGx, gy: maxGy }];

      for (const start of starts) {
        for (const goal of targets) {
          const path = findIsoPath(start, goal, new Set(), layout);
          expect(
            path.length,
            `L${level} path ${start.gx},${start.gy} -> ${goal.gx},${goal.gy}`,
          ).toBeGreaterThan(0);

          let prev = start;
          for (const step of path) {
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
