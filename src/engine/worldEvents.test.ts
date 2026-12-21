import { describe, expect, it } from 'vitest';
import {
  HARDWARE_BY_ID,
  RACK_CABINETS_BY_ID,
  WORLD_EVENTS,
  WORLD_EVENTS_BY_ID,
  WORLD_EVENTS_CONFIG,
} from '../data/index.ts';
import {
  applyAction,
  createInitialState,
  deserializeGameState,
  getEffectiveHardwarePrice,
  serializeGameState,
  stepTick,
} from './index.ts';
import type { GameState } from './index.ts';

function createDeterministicRng(seed = 1337): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('world events & tower shop integration', () => {
  it('rotates world events with 45-75 tick durations, never repeating the same event back-to-back, and bounds history', () => {
    let state = createInitialState({ initialBudget: 15000 });
    const rng = createDeterministicRng(2026);
    const seenIds = new Set<string>([state.activeWorldEvent.id]);
    const rotations: Array<{ prevId: string; nextId: string; totalTicks: number }> = [];

    for (let i = 0; i < 1500; i++) {
      const prevEvent = state.activeWorldEvent;
      state = stepTick(state, rng);
      const currEvent = state.activeWorldEvent;

      if (prevEvent.remainingTicks - 1 <= 0) {
        rotations.push({
          prevId: prevEvent.id,
          nextId: currEvent.id,
          totalTicks: currEvent.totalTicks,
        });
        expect(currEvent.id).not.toBe(prevEvent.id);
        expect(currEvent.totalTicks).toBeGreaterThanOrEqual(
          WORLD_EVENTS_CONFIG.minDurationTicks,
        );
        expect(currEvent.totalTicks).toBeLessThanOrEqual(
          WORLD_EVENTS_CONFIG.maxDurationTicks,
        );
        expect(currEvent.remainingTicks).toBe(currEvent.totalTicks);
        seenIds.add(currEvent.id);
      } else {
        expect(currEvent.id).toBe(prevEvent.id);
        expect(currEvent.remainingTicks).toBe(prevEvent.remainingTicks - 1);
      }

      expect(state.worldEventHistory.length).toBeLessThanOrEqual(
        WORLD_EVENTS_CONFIG.maxHistoryEntries,
      );
      // Verify room electricity multiplier stays synced with activeWorldEvent every tick
      expect(state.room.tariffMultiplier).toBeCloseTo(
        state.activeWorldEvent.electricityMultiplier,
        6,
      );
    }

    expect(rotations.length).toBeGreaterThanOrEqual(20);
    expect(seenIds.size).toBeGreaterThanOrEqual(WORLD_EVENTS.length);
  });

  it('applies hardwarePriceMultiplier to shop purchases and refunds exact paidCost on CANCEL_DELIVERY', () => {
    const bubbleDef = WORLD_EVENTS_BY_ID.evt_ai_bubble_pop; // 0.80x hardware
    const crisisDef = WORLD_EVENTS_BY_ID.evt_cargo_ship_drift; // 1.18x hardware

    let state: GameState = {
      ...createInitialState({ initialBudget: 10000 }),
      activeWorldEvent: {
        id: bubbleDef.id,
        headline: bubbleDef.headline,
        subheadline: bubbleDef.subheadline,
        illustrationKey: bubbleDef.illustrationKey,
        electricityMultiplier: bubbleDef.electricityMultiplier,
        hardwarePriceMultiplier: bubbleDef.hardwarePriceMultiplier,
        remainingTicks: 30,
        totalTicks: 50,
      },
    };

    const expectedDiscounted1u = getEffectiveHardwarePrice(
      HARDWARE_BY_ID.hw_rack_1u.purchaseCost,
      state.activeWorldEvent,
    );
    expect(expectedDiscounted1u).toBe(
      Math.round(HARDWARE_BY_ID.hw_rack_1u.purchaseCost * 0.8),
    );

    const startMoney = state.money;
    state = applyAction(state, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_rack_1u',
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.money).toBe(startMoney - expectedDiscounted1u);
    expect(state.pendingDeliveries[0].paidCost).toBe(expectedDiscounted1u);

    // Switch active world event to a 1.18x price spike before canceling the delivery:
    // refund must match paidCost, preventing arbitrage
    state = {
      ...state,
      activeWorldEvent: {
        id: crisisDef.id,
        headline: crisisDef.headline,
        subheadline: crisisDef.subheadline,
        illustrationKey: crisisDef.illustrationKey,
        electricityMultiplier: crisisDef.electricityMultiplier,
        hardwarePriceMultiplier: crisisDef.hardwarePriceMultiplier,
        remainingTicks: 30,
        totalTicks: 50,
      },
    };

    const inflatedCabinetPrice = getEffectiveHardwarePrice(
      RACK_CABINETS_BY_ID.hw_rack_cabinet_5u.purchaseCost,
      state.activeWorldEvent,
    );
    expect(inflatedCabinetPrice).toBeGreaterThan(
      RACK_CABINETS_BY_ID.hw_rack_cabinet_5u.purchaseCost,
    );

    const deliveryId = state.pendingDeliveries[0].id;
    state = applyAction(state, { type: 'CANCEL_DELIVERY', deliveryId });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.money).toBe(startMoney);
  });

  it('caps floor-standing Recycled Tower units at maxUnitsInRoom (4) across installed and pending deliveries', () => {
    let state = createInitialState({ initialBudget: 10000 });
    const towerSpec = HARDWARE_BY_ID.hw_tower_recycled;
    expect(towerSpec.specs.kind).toBe('compute');
    if (towerSpec.specs.kind === 'compute') {
      expect(towerSpec.specs.maxUnitsInRoom).toBe(4);
    }

    for (let i = 0; i < 4; i++) {
      state = applyAction(state, {
        type: 'BUY_HARDWARE',
        hardwareId: 'hw_tower_recycled',
      });
      expect(state.lastActionResult?.accepted).toBe(true);
    }

    const fifth = applyAction(state, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_tower_recycled',
    });
    expect(fifth.lastActionResult?.accepted).toBe(false);
    expect(fifth.lastActionResult?.reason).toMatch(/baldosas/i);
  });

  it('hydrates legacy Supabase saves missing activeWorldEvent, worldEventHistory, isPoweredOn, and overclockTier with safe defaults', () => {
    const modern = createInitialState({ initialBudget: 2500 });
    const parsed = JSON.parse(serializeGameState(modern)) as Record<string, unknown>;

    delete parsed.activeWorldEvent;
    delete parsed.worldEventHistory;
    delete parsed.saveVersion;

    const legacyHardware = (parsed.hardware as Array<Record<string, unknown>>).map(
      (unit) => {
        const clone = { ...unit };
        delete clone.isPoweredOn;
        delete clone.overclockTier;
        return clone;
      },
    );
    parsed.hardware = legacyHardware;

    const hydrated = deserializeGameState(JSON.stringify(parsed));

    expect(hydrated.activeWorldEvent.id).toBe(WORLD_EVENTS_CONFIG.initialEventId);
    expect(hydrated.activeWorldEvent.remainingTicks).toBeGreaterThanOrEqual(1);
    expect(hydrated.activeWorldEvent.totalTicks).toBe(
      WORLD_EVENTS_CONFIG.initialDurationTicks,
    );
    expect(hydrated.worldEventHistory).toEqual([]);
    for (const unit of hydrated.hardware) {
      expect(unit.isPoweredOn).toBe(true);
      expect(unit.overclockTier).toBe(0);
    }
  });
});
