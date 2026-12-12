import { describe, expect, it } from 'vitest';
import {
  ECONOMY_CONFIG,
  HARDWARE_BY_ID,
  POWER_CONFIG,
  RACK_CABINETS_BY_ID,
} from '../data/index.ts';
import { applyAction, createInitialState, stepTick } from './index.ts';
import type { GameState } from './index.ts';

const QUIET_RNG = () => 0.9999;

describe('Hardware purchase, 4U rack cabinets, delivery, installation & decommissioning', () => {
  it('initializes with 1x 4U rack cabinet, 1x 1U server, and 1x basic switch fitting room limits', () => {
    const state = createInitialState();

    expect(state.tick).toBe(0);
    expect(state.money).toBe(ECONOMY_CONFIG.initialBudget);
    expect(state.racks.length).toBe(1);
    expect(state.racks[0].totalU).toBe(4);
    expect(state.racks[0].usedU).toBe(2);
    expect(state.racks[0].freeU).toBe(2);
    expect(state.racks[0].installedHardwareIds.length).toBe(2);

    expect(state.hardware.length).toBe(2);
    const starterServer = state.hardware.find(
      (h) => h.hardwareId === 'hw_rack_1u',
    );
    const starterSwitch = state.hardware.find(
      (h) => h.hardwareId === 'hw_switch_basic',
    );
    expect(starterServer).toBeDefined();
    expect(starterSwitch).toBeDefined();
    expect(starterServer!.rackId).toBe(state.racks[0].id);
    expect(starterSwitch!.rackId).toBe(state.racks[0].id);

    expect(state.room.usedRackUnits).toBe(2);
    expect(state.room.maxRackUnits).toBe(4);
    // At t=0 cpuLoadRatio=0 -> idle 1U (190W) + switch (45W) + 4U cabinet (25W) = 260W
    expect(state.room.currentPowerWatts).toBe(
      HARDWARE_BY_ID.hw_rack_1u.idlePowerDrawWatts +
        HARDWARE_BY_ID.hw_switch_basic.powerDrawWatts +
        RACK_CABINETS_BY_ID.hw_rack_cabinet_4u.powerDrawWatts,
    );
    expect(state.totalPowerWatts).toBe(state.room.currentPowerWatts);
    expect(state.maxPowerWatts).toBe(state.room.maxPowerWatts);
    expect(state.energyCostPerTick).toBeCloseTo(
      (state.totalPowerWatts / 1000) * POWER_CONFIG.electricityCostPerKwTick,
      6,
    );
  });

  it('orders hardware into a 4U cabinet, counts down deliveryTicks, arrives as AWAITING_INSTALL, and installs online', () => {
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
    expect(state.pendingDeliveries[0].targetRackId).toBe(state.racks[0].id);
    expect(state.racks[0].usedU).toBe(3);
    expect(state.racks[0].freeU).toBe(1);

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

    const delivered = state.hardware.find(
      (h) => h.hardwareId === 'hw_rack_1u' && h.status === 'AWAITING_INSTALL',
    );
    expect(delivered).toBeDefined();
    expect(delivered!.rackId).toBe(state.racks[0].id);
    expect(state.racks[0].installedHardwareIds).toContain(delivered!.id);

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

    // Rack space cap: starter 4U rack has 2U free -> 2x 1U fill it; 3rd 1U is rejected with [WARN]
    let rackState = createInitialState({ initialBudget: 10000 });
    rackState = applyAction(rackState, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_rack_1u',
    });
    expect(rackState.lastActionResult?.accepted).toBe(true);
    rackState = applyAction(rackState, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_rack_1u',
    });
    expect(rackState.lastActionResult?.accepted).toBe(true);
    rackState = applyAction(rackState, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_rack_1u',
    });
    expect(rackState.lastActionResult?.accepted).toBe(false);
    expect(rackState.lastActionResult?.reason).toContain('Armario 4U');
    const lastWarn = rackState.logs[rackState.logs.length - 1];
    expect(lastWarn.level).toBe('WARN');
    expect(lastWarn.message).toContain('Sin espacio en racks');

    // Power cap (3000W): buy 2 extra 4U racks (12U total) and fill with 1U servers until 3000W cap triggers
    let powerState = createInitialState({ initialBudget: 30000 });
    powerState = applyAction(powerState, { type: 'BUY_RACK_CABINET' });
    powerState = applyAction(powerState, { type: 'BUY_RACK_CABINET' });
    let rejectedByPower = false;
    for (let i = 0; i < 10; i++) {
      powerState = applyAction(powerState, {
        type: 'BUY_HARDWARE',
        hardwareId: 'hw_rack_1u',
      });
      if (!powerState.lastActionResult?.accepted) {
        expect(powerState.lastActionResult?.reason).toContain('electrical limit');
        rejectedByPower = true;
        break;
      }
    }
    expect(rejectedByPower).toBe(true);
  });

  it('validates 4U rack cabinet packing: 4x 1U, 2x 2U, and 1x 2U + 2x 1U fit; +1U fails cleanly', () => {
    const createEmptySingleRackState = (): GameState => {
      const base = createInitialState({ initialBudget: 50000 });
      const withEnterprise: GameState = {
        ...base,
        research: {
          ...base.research,
          completedTechIds: [
            'tech_cable_management',
            'tech_gigabit_networking',
            'tech_ups_surge_protection',
            'tech_enterprise_hardware',
          ],
        },
        // Keep only a fresh empty 4U rack to test exact 4U packing combinations
        racks: [
          {
            ...base.racks[0],
            usedU: 0,
            freeU: 4,
            installedHardwareIds: [],
          },
        ],
        hardware: [],
      };
      return withEnterprise;
    };

    // Case A: 4x 1U fits exactly (4U / 4U), 5th 1U fails
    let state4x1u = createEmptySingleRackState();
    for (let i = 0; i < 4; i++) {
      state4x1u = applyAction(state4x1u, {
        type: 'BUY_SERVER',
        hardwareId: 'hw_rack_1u',
        rackId: state4x1u.racks[0].id,
      });
      expect(state4x1u.lastActionResult?.accepted).toBe(true);
    }
    expect(state4x1u.racks[0].usedU).toBe(4);
    expect(state4x1u.racks[0].freeU).toBe(0);

    state4x1u = applyAction(state4x1u, {
      type: 'BUY_SERVER',
      hardwareId: 'hw_rack_1u',
    });
    expect(state4x1u.lastActionResult?.accepted).toBe(false);
    expect(state4x1u.logs[state4x1u.logs.length - 1].level).toBe('WARN');

    // Case B: 2x 2U fits exactly (4U / 4U), +1U fails
    let state2x2u = createEmptySingleRackState();
    for (let i = 0; i < 2; i++) {
      state2x2u = applyAction(state2x2u, {
        type: 'BUY_SERVER',
        hardwareId: 'hw_rack_2u_ent',
      });
      expect(state2x2u.lastActionResult?.accepted).toBe(true);
    }
    expect(state2x2u.racks[0].usedU).toBe(4);
    expect(state2x2u.racks[0].freeU).toBe(0);

    state2x2u = applyAction(state2x2u, {
      type: 'BUY_SERVER',
      hardwareId: 'hw_rack_1u',
    });
    expect(state2x2u.lastActionResult?.accepted).toBe(false);

    // Case C: 1x 2U + 2x 1U fits exactly (4U / 4U), +1U fails
    let stateMixed = createEmptySingleRackState();
    stateMixed = applyAction(stateMixed, {
      type: 'BUY_SERVER',
      hardwareId: 'hw_rack_2u_ent',
    });
    expect(stateMixed.lastActionResult?.accepted).toBe(true);
    stateMixed = applyAction(stateMixed, {
      type: 'BUY_SERVER',
      hardwareId: 'hw_rack_1u',
    });
    expect(stateMixed.lastActionResult?.accepted).toBe(true);
    stateMixed = applyAction(stateMixed, {
      type: 'BUY_SERVER',
      hardwareId: 'hw_rack_1u',
    });
    expect(stateMixed.lastActionResult?.accepted).toBe(true);
    expect(stateMixed.racks[0].usedU).toBe(4);
    expect(stateMixed.racks[0].freeU).toBe(0);

    stateMixed = applyAction(stateMixed, {
      type: 'BUY_SERVER',
      hardwareId: 'hw_rack_1u',
    });
    expect(stateMixed.lastActionResult?.accepted).toBe(false);

    // Buying a 2nd 4U cabinet unlocks 4U more immediately and allows the server purchase
    stateMixed = applyAction(stateMixed, { type: 'BUY_RACK_CABINET' });
    expect(stateMixed.lastActionResult?.accepted).toBe(true);
    expect(stateMixed.racks.length).toBe(2);
    expect(stateMixed.room.maxRackUnits).toBe(8);

    stateMixed = applyAction(stateMixed, {
      type: 'BUY_SERVER',
      hardwareId: 'hw_rack_1u',
    });
    expect(stateMixed.lastActionResult?.accepted).toBe(true);
    expect(stateMixed.pendingDeliveries[stateMixed.pendingDeliveries.length - 1].targetRackId).toBe(
      stateMixed.racks[1].id,
    );
  });

  it('proves 2U servers consume less power, cost less energy per tick, and generate less heat than 1U at equal RPS', () => {
    const base = createInitialState({ initialBudget: 50000 });
    const switchTemplate = base.hardware.find((h) => h.category === 'network')!;
    const serverTemplate = base.hardware.find((h) => h.category === 'compute')!;
    const gigSwitch = {
      ...switchTemplate,
      id: 'sw_gig',
      hardwareId: 'hw_switch_gigabit' as const,
      hostname: 'sw-gbe-01',
    };

    // High traffic tick (tick 600 -> ~340 req/s base) so both setups serve identical RPS
    // Setup 1U: 2x 4U cabinets + 5x 1U servers (400 RPS nominal)
    const rack2 = {
      ...base.racks[0],
      id: 'rack_99',
      name: 'Rack-02 (4U)',
      usedU: 0,
      freeU: 4,
      installedHardwareIds: [],
    };
    const five1u = Array.from({ length: 5 }, (_, idx) => ({
      ...serverTemplate,
      id: `srv_1u_${idx}`,
      hardwareId: 'hw_rack_1u' as const,
      rackId: idx < 3 ? base.racks[0].id : rack2.id,
      hostname: `srv-rack1u-${idx + 1}`,
    }));
    const state1u = stepTick(
      {
        ...base,
        tick: 600,
        racks: [base.racks[0], rack2],
        hardware: [gigSwitch, ...five1u],
      },
      () => 0.5,
    );

    // Setup 2U: 1x 4U cabinet + 2x 2U Enterprise servers (400 RPS nominal)
    const two2u = Array.from({ length: 2 }, (_, idx) => ({
      ...serverTemplate,
      id: `srv_2u_${idx}`,
      hardwareId: 'hw_rack_2u_ent' as const,
      rackId: base.racks[0].id,
      hostname: `srv-ent2u-${idx + 1}`,
    }));
    const state2u = stepTick(
      {
        ...base,
        tick: 600,
        racks: [base.racks[0]],
        hardware: [gigSwitch, ...two2u],
      },
      () => 0.5,
    );

    // Both serve the exact same incoming traffic
    expect(state1u.traffic.servedRps).toBeGreaterThan(250);
    expect(state2u.traffic.servedRps).toBeCloseTo(state1u.traffic.servedRps, 6);

    // 2U consumes strictly fewer Watts, costs less energy per tick, and generates less heat
    expect(state2u.totalPowerWatts).toBeLessThan(state1u.totalPowerWatts);
    expect(state2u.energyCostPerTick).toBeLessThan(state1u.energyCostPerTick);
    expect(state2u.economy.lastTickElectricity).toBeCloseTo(
      state2u.energyCostPerTick,
      6,
    );
    expect(state2u.room.heatOutputUnits).toBeLessThan(
      state1u.room.heatOutputUnits,
    );
    expect(state2u.room.temperatureC).toBeLessThan(state1u.room.temperatureC);
  });

  it('sells hardware for salvage refund, frees rack U, and supports manual power toggling & maintenance', () => {
    let state = createInitialState();
    const server = state.hardware.find((h) => h.hardwareId === 'hw_rack_1u')!;

    // Smart maintenance works on a server mounted inside a 4U rack
    state = applyAction(state, {
      type: 'SMART_MAINTAIN',
      target: { kind: 'hardware', instanceId: server.id },
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(
      state.hardware.find((h) => h.id === server.id)
        ?.maintenanceBoostRemainingTicks,
    ).toBeGreaterThan(0);

    // Power off manually
    state = applyAction(state, {
      type: 'TOGGLE_HARDWARE_POWER',
      instanceId: server.id,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.hardware.find((h) => h.id === server.id)?.status).toBe(
      'OFFLINE_MANUAL',
    );
    expect(state.room.currentPowerWatts).toBe(
      HARDWARE_BY_ID.hw_switch_basic.powerDrawWatts +
        RACK_CABINETS_BY_ID.hw_rack_cabinet_4u.powerDrawWatts,
    );

    // Power back on
    state = applyAction(state, {
      type: 'TOGGLE_HARDWARE_POWER',
      instanceId: server.id,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.hardware.find((h) => h.id === server.id)?.status).toBe('ONLINE');

    // Sell server and verify 40% salvage refund + rack U freed inside rack_1
    const moneyBefore = state.money;
    state = applyAction(state, {
      type: 'SELL_HARDWARE',
      instanceId: server.id,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.money).toBeCloseTo(
      moneyBefore +
        HARDWARE_BY_ID.hw_rack_1u.purchaseCost *
          ECONOMY_CONFIG.salvageRefundRate,
      6,
    );
    expect(state.hardware.some((h) => h.id === server.id)).toBe(false);
    expect(state.room.usedRackUnits).toBe(
      HARDWARE_BY_ID.hw_switch_basic.rackUnits,
    );
    expect(state.racks[0].usedU).toBe(1);
    expect(state.racks[0].freeU).toBe(3);
  });

  it('tracks full flow: buy empty 4U cabinet -> buy & install 1U -> buy & install 2U -> power & energyCostPerTick increase', () => {
    // Start with enough budget and enterprise tech unlocked so both 1U and 2U can be ordered
    const initial = createInitialState({ initialBudget: 25000 });
    let state: GameState = {
      ...initial,
      research: {
        ...initial.research,
        completedTechIds: [
          'tech_cable_management',
          'tech_gigabit_networking',
          'tech_ups_surge_protection',
          'tech_enterprise_hardware',
        ],
      },
    };

    // Baseline after 1 tick
    state = stepTick(state, QUIET_RNG);
    const baselineWatts = state.totalPowerWatts;
    const baselineEnergyCost = state.energyCostPerTick;
    expect(state.racks.length).toBe(1);

    // 1. Buy empty 4U rack cabinet -> immediately added on floor (+25W PDU/fans)
    state = applyAction(state, { type: 'BUY_RACK_CABINET' });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.racks.length).toBe(2);
    const newRackId = state.racks[1].id;
    expect(state.racks[1].usedU).toBe(0);
    expect(state.racks[1].freeU).toBe(4);
    state = stepTick(state, QUIET_RNG);
    const afterRackWatts = state.totalPowerWatts;
    const afterRackEnergyCost = state.energyCostPerTick;
    expect(afterRackWatts).toBeGreaterThan(baselineWatts);
    expect(afterRackEnergyCost).toBeGreaterThan(baselineEnergyCost);

    // 2. Buy 1U server directly into the new 4U cabinet, wait delivery, and install
    state = applyAction(state, {
      type: 'BUY_SERVER',
      hardwareId: 'hw_rack_1u',
      rackId: newRackId,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.racks.find((r) => r.id === newRackId)?.usedU).toBe(1);

    for (let i = 0; i < HARDWARE_BY_ID.hw_rack_1u.deliveryTicks; i++) {
      state = stepTick(state, QUIET_RNG);
    }
    const srv1u = state.hardware.find(
      (h) => h.rackId === newRackId && h.hardwareId === 'hw_rack_1u',
    )!;
    expect(srv1u).toBeDefined();
    state = applyAction(state, {
      type: 'INSTALL_HARDWARE',
      instanceId: srv1u.id,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    for (let i = 0; i < HARDWARE_BY_ID.hw_rack_1u.installTicks + 1; i++) {
      state = stepTick(state, QUIET_RNG);
    }
    const after1uWatts = state.totalPowerWatts;
    const after1uEnergyCost = state.energyCostPerTick;
    expect(after1uWatts).toBeGreaterThan(afterRackWatts);
    expect(after1uEnergyCost).toBeGreaterThan(afterRackEnergyCost);

    // 3. Buy 2U server directly into the same 4U cabinet (1U + 2U = 3U / 4U), wait delivery, and install
    state = applyAction(state, {
      type: 'BUY_SERVER',
      hardwareId: 'hw_rack_2u_ent',
      rackId: newRackId,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.racks.find((r) => r.id === newRackId)?.usedU).toBe(3);
    expect(state.racks.find((r) => r.id === newRackId)?.freeU).toBe(1);

    for (let i = 0; i < HARDWARE_BY_ID.hw_rack_2u_ent.deliveryTicks; i++) {
      state = stepTick(state, QUIET_RNG);
    }
    const srv2u = state.hardware.find(
      (h) => h.rackId === newRackId && h.hardwareId === 'hw_rack_2u_ent',
    )!;
    expect(srv2u).toBeDefined();
    state = applyAction(state, {
      type: 'INSTALL_HARDWARE',
      instanceId: srv2u.id,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    for (let i = 0; i < HARDWARE_BY_ID.hw_rack_2u_ent.installTicks + 1; i++) {
      state = stepTick(state, QUIET_RNG);
    }

    // Power & energy cost increased again and match room/economy fields cleanly
    expect(state.totalPowerWatts).toBeGreaterThan(after1uWatts);
    expect(state.energyCostPerTick).toBeGreaterThan(after1uEnergyCost);
    expect(state.totalPowerWatts).toBeCloseTo(state.room.currentPowerWatts, 6);
    expect(state.energyCostPerTick).toBeCloseTo(
      state.economy.lastTickElectricity,
      6,
    );
    expect(state.maxPowerWatts).toBe(state.room.maxPowerWatts);

    // 4. Retiring the 1U frees 1U so a second 2U fits in the same 4U cabinet (upgrade 1U -> 2U)
    state = applyAction(state, {
      type: 'SELL_HARDWARE',
      instanceId: srv1u.id,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.racks.find((r) => r.id === newRackId)?.usedU).toBe(2);
    expect(state.racks.find((r) => r.id === newRackId)?.freeU).toBe(2);

    state = applyAction(state, {
      type: 'BUY_SERVER',
      hardwareId: 'hw_rack_2u_ent',
      rackId: newRackId,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.racks.find((r) => r.id === newRackId)?.usedU).toBe(4);
    expect(state.racks.find((r) => r.id === newRackId)?.freeU).toBe(0);
  });
});
