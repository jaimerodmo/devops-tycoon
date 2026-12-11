import { describe, expect, it } from 'vitest';
import {
  ECONOMY_CONFIG,
  HARDWARE_BY_ID,
  SIMULATION_CONFIG,
} from '../data/index.ts';
import { applyAction, createInitialState, stepTick } from './index.ts';

const QUIET_RNG = () => 0.9999;

describe('Hardware purchase, delivery, installation & decommissioning', () => {
  it('initializes with starter inventory fitting rack and electrical limits', () => {
    const state = createInitialState();

    expect(state.tick).toBe(0);
    expect(state.money).toBe(ECONOMY_CONFIG.initialBudget);
    expect(state.hardware.length).toBe(2);
    expect(state.hardware.some((h) => h.hardwareId === 'hw_tower_recycled')).toBe(
      true,
    );
    expect(state.hardware.some((h) => h.hardwareId === 'hw_switch_basic')).toBe(
      true,
    );
    expect(state.room.usedRackUnits).toBe(5);
    expect(state.room.maxRackUnits).toBe(SIMULATION_CONFIG.initialRackUnits);
    expect(state.room.currentPowerWatts).toBe(325);
  });

  it('orders hardware, counts down deliveryTicks, arrives as AWAITING_INSTALL, and installs online', () => {
    let state = createInitialState();
    const rack1u = HARDWARE_BY_ID.hw_rack_1u;

    state = applyAction(state, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_rack_1u',
    });

    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.money).toBe(ECONOMY_CONFIG.initialBudget - rack1u.purchaseCost);
    expect(state.pendingDeliveries.length).toBe(1);
    expect(state.pendingDeliveries[0].remainingTicks).toBe(rack1u.deliveryTicks);

    // Step until 1 tick before arrival
    for (let i = 0; i < rack1u.deliveryTicks - 1; i++) {
      state = stepTick(state, QUIET_RNG);
    }
    expect(state.pendingDeliveries.length).toBe(1);
    expect(state.hardware.length).toBe(2);

    // Final delivery tick
    state = stepTick(state, QUIET_RNG);
    expect(state.pendingDeliveries.length).toBe(0);
    expect(state.hardware.length).toBe(3);

    const delivered = state.hardware.find((h) => h.hardwareId === 'hw_rack_1u');
    expect(delivered).toBeDefined();
    expect(delivered!.status).toBe('AWAITING_INSTALL');

    // Start manual installation
    state = applyAction(state, {
      type: 'INSTALL_HARDWARE',
      instanceId: delivered!.id,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.engineer.burnout).toBe(rack1u.installBurnoutCost);
    expect(state.engineer.activeTask?.kind).toBe('install_hardware');
    expect(
      state.hardware.find((h) => h.id === delivered!.id)?.status,
    ).toBe('INSTALLING');

    // Advance installTicks to bring server online
    for (let i = 0; i < rack1u.installTicks; i++) {
      state = stepTick(state, QUIET_RNG);
    }
    const online = state.hardware.find((h) => h.id === delivered!.id);
    expect(online?.status).toBe('ONLINE');
    expect(state.engineer.activeTask).toBeNull();
  });

  it('rejects purchases when funds, tech unlocks, cooling cap, rack space, or power limit fail', () => {
    let state = createInitialState({ initialBudget: 100 });

    // Insufficient funds
    state = applyAction(state, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_rack_1u',
    });
    expect(state.lastActionResult?.accepted).toBe(false);
    expect(state.pendingDeliveries.length).toBe(0);

    // Tech-gated hardware rejected without tech
    state = createInitialState({ initialBudget: 10000 });
    state = applyAction(state, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_rack_2u_ent',
    });
    expect(state.lastActionResult?.accepted).toBe(false);
    expect(state.lastActionResult?.reason).toContain('tech_enterprise_hardware');

    // Cooling cap (max 2 A/C units)
    state = applyAction(state, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_cooling_ac_basic',
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    state = applyAction(state, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_cooling_ac_basic',
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    state = applyAction(state, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_cooling_ac_basic',
    });
    expect(state.lastActionResult?.accepted).toBe(false);
    expect(state.lastActionResult?.reason).toContain('Cooling');

    // Rack unit cap (starter uses 5U of 12U; 1 tower = +4U -> 9U; 2nd tower = +4U -> 13U > 12U)
    let rackState = createInitialState({ initialBudget: 10000 });
    rackState = applyAction(rackState, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_tower_recycled',
    });
    expect(rackState.lastActionResult?.accepted).toBe(true);
    rackState = applyAction(rackState, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_tower_recycled',
    });
    expect(rackState.lastActionResult?.accepted).toBe(false);
    expect(rackState.lastActionResult?.reason).toContain('rack space');

    // Power cap (3000W: starter 325W + 6x Rack 1U (2520W) = 2845W; 7th Rack 1U = 3265W > 3000W)
    let powerState = createInitialState({ initialBudget: 20000 });
    for (let i = 0; i < 6; i++) {
      powerState = applyAction(powerState, {
        type: 'BUY_HARDWARE',
        hardwareId: 'hw_rack_1u',
      });
      expect(powerState.lastActionResult?.accepted).toBe(true);
    }
    powerState = applyAction(powerState, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_rack_1u',
    });
    expect(powerState.lastActionResult?.accepted).toBe(false);
    expect(powerState.lastActionResult?.reason).toContain('electrical limit');
  });

  it('sells hardware for salvage refund and supports manual power toggling', () => {
    let state = createInitialState();
    const tower = state.hardware.find(
      (h) => h.hardwareId === 'hw_tower_recycled',
    )!;

    // Power off manually
    state = applyAction(state, {
      type: 'TOGGLE_HARDWARE_POWER',
      instanceId: tower.id,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.hardware.find((h) => h.id === tower.id)?.status).toBe(
      'OFFLINE_MANUAL',
    );
    expect(state.room.currentPowerWatts).toBe(
      HARDWARE_BY_ID.hw_switch_basic.powerDrawWatts,
    );

    // Power back on
    state = applyAction(state, {
      type: 'TOGGLE_HARDWARE_POWER',
      instanceId: tower.id,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.hardware.find((h) => h.id === tower.id)?.status).toBe('ONLINE');

    // Sell tower and verify 40% salvage refund + rack space freed
    const moneyBefore = state.money;
    state = applyAction(state, {
      type: 'SELL_HARDWARE',
      instanceId: tower.id,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.money).toBeCloseTo(
      moneyBefore +
        HARDWARE_BY_ID.hw_tower_recycled.purchaseCost *
          ECONOMY_CONFIG.salvageRefundRate,
      6,
    );
    expect(state.hardware.some((h) => h.id === tower.id)).toBe(false);
    expect(state.room.usedRackUnits).toBe(
      HARDWARE_BY_ID.hw_switch_basic.rackUnits,
    );
  });
});
