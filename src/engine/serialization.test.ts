import { describe, expect, it } from 'vitest';
import {
  CURRENT_SAVE_VERSION,
  applyAction,
  createInitialState,
  deserializeGameState,
  serializeGameState,
  stepTick,
} from './index.ts';
import type { GameState } from './index.ts';

function assertAllFinite(value: unknown, path = 'state'): void {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`Non-finite number (${value}) at ${path}`);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, idx) => assertAllFinite(item, `${path}[${idx}]`));
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      assertAllFinite(v, `${path}.${k}`);
    }
  }
}

describe('GameState serialization & safe deserialization', () => {
  it('includes CURRENT_SAVE_VERSION and round-trips a live multi-tick state losslessly', () => {
    let state = createInitialState({ seed: 2026 });
    expect(state.saveVersion).toBe(CURRENT_SAVE_VERSION);

    state = applyAction(state, { type: 'BUY_HARDWARE', hardwareId: 'hw_rack_1u' });
    for (let i = 0; i < 40; i++) {
      state = stepTick(state);
    }

    const serialized = serializeGameState(state);
    const hydrated = deserializeGameState(serialized);

    expect(hydrated).toEqual(state);
    expect(hydrated.saveVersion).toBe(CURRENT_SAVE_VERSION);

    // Determinism check after hydration
    let fromOriginal = state;
    let fromHydrated = hydrated;
    for (let i = 0; i < 30; i++) {
      fromOriginal = stepTick(fromOriginal);
      fromHydrated = stepTick(fromHydrated);
    }
    expect(fromHydrated).toEqual(fromOriginal);
  });

  it('hydrates legacy or partial saves missing newer fields without crashing', () => {
    let state = createInitialState({ seed: 777 });
    for (let i = 0; i < 20; i++) {
      state = stepTick(state);
    }

    // Simulate an older v0 save missing newly added fields
    const legacy = JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
    delete legacy.saveVersion;
    delete legacy.trafficMetrics;
    delete legacy.recentFeedback;
    delete legacy.nextFeedbackId;
    delete legacy.totalPowerWatts;
    delete legacy.maxPowerWatts;
    delete legacy.energyCostPerTick;

    const legacyEngineer = legacy.engineer as Record<string, unknown>;
    delete legacyEngineer.deskRestCooldownRemaining;

    const legacyRoom = legacy.room as Record<string, unknown>;
    delete legacyRoom.powerZoneUnlocked;
    delete legacyRoom.powerLoadRatio;
    delete legacyRoom.powerOverloadActive;
    delete legacyRoom.totalPowerWatts;

    const legacyEconomy = legacy.economy as Record<string, unknown>;
    delete legacyEconomy.energyCostPerTick;

    const legacyHardware = legacy.hardware as Array<Record<string, unknown>>;
    for (const hw of legacyHardware) {
      delete hw.maintenanceCooldownRemaining;
      delete hw.maintenanceBoostRemainingTicks;
    }

    const hydrated = deserializeGameState(legacy);
    expect(hydrated.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(hydrated.tick).toBe(20);
    expect(hydrated.engineer.deskRestCooldownRemaining).toBe(0);
    expect(hydrated.recentFeedback).toEqual([]);
    expect(hydrated.trafficMetrics.incomingDemandRps).toBeGreaterThanOrEqual(0);
    expect(hydrated.hardware.length).toBe(state.hardware.length);
    for (const hw of hydrated.hardware) {
      expect(hw.maintenanceCooldownRemaining).toBe(0);
      expect(hw.maintenanceBoostRemainingTicks).toBe(0);
    }

    // Must continue simulating cleanly without NaN or runtime crashes
    let next: GameState = hydrated;
    for (let i = 0; i < 50; i++) {
      next = stepTick(next);
      assertAllFinite(next);
    }
    expect(next.tick).toBe(70);
  });

  it('falls back to a fresh initial state on corrupted JSON or non-object payloads', () => {
    const baseline = createInitialState();

    expect(deserializeGameState('{not valid json!!!')).toEqual(baseline);
    expect(deserializeGameState('')).toEqual(baseline);
    expect(deserializeGameState('   ')).toEqual(baseline);
    expect(deserializeGameState(null)).toEqual(baseline);
    expect(deserializeGameState(undefined)).toEqual(baseline);
    expect(deserializeGameState(42)).toEqual(baseline);
    expect(deserializeGameState(['invalid'])).toEqual(baseline);
    expect(deserializeGameState('"just a string"')).toEqual(baseline);
  });

  it('sanitizes out-of-range numbers, NaN/Infinity, and unknown catalog IDs', () => {
    const corruptPayload = {
      saveVersion: 0,
      tick: -50,
      currentEra: 99,
      status: 'BROKEN_STATUS',
      speed: 999,
      money: Number.NaN,
      rngState: Number.POSITIVE_INFINITY,
      racks: [
        { id: 'bad_rack', cabinetId: 'unknown_cabinet' },
        { id: 'rack_1', cabinetId: 'hw_rack_cabinet_5u' },
      ],
      hardware: [
        { id: 'bad_hw', hardwareId: 'hw_nonexistent' },
        {
          id: 'hw_1',
          hardwareId: 'hw_rack_1u',
          rackId: 'rack_1',
          status: 'INVALID_STATUS',
          diskUsedRatio: 5.5,
          ramUsedRatio: -2,
          cpuLoadRatio: Number.NaN,
        },
      ],
      activeIncidents: [
        { id: 'inc_bad', incidentId: 'inc_unknown' },
      ],
      engineer: {
        burnout: 500,
        stateId: 'invalid_band',
        activeTask: { kind: 'invalid_task', label: 'bad' },
      },
      room: {
        temperatureC: -100,
        thermalState: 'melting',
      },
      sla: {
        rollingSla: 42,
        reputation: -50,
        availabilityHistory: [1, Number.NaN, 2, -1, 0.5],
      },
      research: {
        completedTechIds: ['tech_cable_management', 'tech_fake', 'tech_cable_management'],
        activeResearch: { techId: 'tech_fake', totalTicks: 10, remainingTicks: 5 },
      },
    };

    const hydrated = deserializeGameState(corruptPayload);
    assertAllFinite(hydrated);

    expect(hydrated.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(hydrated.tick).toBe(0);
    expect(hydrated.currentEra).toBe(1);
    expect(hydrated.status).toBe('running');
    expect(hydrated.speed).toBe(1);
    expect(hydrated.racks).toHaveLength(1);
    expect(hydrated.hardware).toHaveLength(1);
    expect(hydrated.hardware[0].status).toBe('ONLINE');
    expect(hydrated.hardware[0].diskUsedRatio).toBe(1);
    expect(hydrated.hardware[0].ramUsedRatio).toBe(0);
    expect(hydrated.activeIncidents).toEqual([]);
    expect(hydrated.engineer.burnout).toBe(100);
    expect(hydrated.engineer.activeTask).toBeNull();
    expect(hydrated.room.temperatureC).toBeGreaterThanOrEqual(22);
    expect(hydrated.sla.rollingSla).toBe(1);
    expect(hydrated.sla.reputation).toBe(0);
    expect(hydrated.sla.availabilityHistory).toEqual([1, 1, 0, 0.5]);
    expect(hydrated.research.completedTechIds).toEqual(['tech_cable_management']);
    expect(hydrated.research.activeResearch).toBeNull();

    const stepped = stepTick(hydrated);
    assertAllFinite(stepped);
    expect(stepped.tick).toBe(1);
  });
});
