import { describe, expect, it } from 'vitest';
import {
  ECONOMY_CONFIG,
  HARDWARE_BY_ID,
  POWER_CONFIG,
  POWER_ZONE_CONFIG,
  RACK_CABINETS_BY_ID,
} from '../data/index.ts';
import { applyAction, createInitialState, stepTick } from './index.ts';
import type { GameState } from './index.ts';

const QUIET_RNG = () => 0.9999;

describe('Hardware purchase, 5U structured rack cabinets, ToR/Perimeter network & UPS progression', () => {
  it('initializes with 1x Perimeter Firewall (0U), 1x 5U rack cabinet (1U ToR + 4U payload), 1x Switch ToR (1U), and 1x 1U server', () => {
    const state = createInitialState();

    expect(state.tick).toBe(0);
    expect(state.money).toBe(ECONOMY_CONFIG.initialBudget);
    expect(state.room.powerZoneUnlocked).toBe(false);
    expect(state.racks.length).toBe(1);
    expect(state.racks[0].totalU).toBe(10);
    expect(state.racks[0].torCapacityU).toBe(1);
    expect(state.racks[0].torUsedU).toBe(1);
    expect(state.racks[0].torFreeU).toBe(0);
    expect(state.racks[0].hasOperationalTor).toBe(true);
    expect(state.racks[0].payloadCapacityU).toBe(9);
    expect(state.racks[0].payloadUsedU).toBe(1);
    expect(state.racks[0].payloadFreeU).toBe(8);
    expect(state.racks[0].usedU).toBe(2);
    expect(state.racks[0].freeU).toBe(8);
    expect(state.racks[0].installedHardwareIds.length).toBe(2);

    expect(state.hardware.length).toBe(3);
    const starterFirewall = state.hardware.find(
      (h) => h.hardwareId === 'hw_firewall_edge',
    );
    const starterServer = state.hardware.find(
      (h) => h.hardwareId === 'hw_rack_1u',
    );
    const starterSwitch = state.hardware.find(
      (h) => h.hardwareId === 'hw_switch_basic',
    );
    expect(starterFirewall).toBeDefined();
    expect(starterFirewall!.rackId).toBeNull();
    expect(starterServer).toBeDefined();
    expect(starterSwitch).toBeDefined();
    expect(starterServer!.rackId).toBe(state.racks[0].id);
    expect(starterSwitch!.rackId).toBe(state.racks[0].id);
    expect(state.racks[0].torSwitchId).toBe(starterSwitch!.id);

    expect(state.room.usedRackUnits).toBe(2);
    expect(state.room.maxRackUnits).toBe(10);
    // At t=0 cpuLoadRatio=0 -> (idle 1U + ToR + Perimeter FW + 10U cabinet) * PUE (1.15)
    const expectedBaseWatts =
      HARDWARE_BY_ID.hw_rack_1u.idlePowerDrawWatts +
      HARDWARE_BY_ID.hw_switch_basic.powerDrawWatts +
      HARDWARE_BY_ID.hw_firewall_edge.powerDrawWatts +
      RACK_CABINETS_BY_ID.hw_rack_cabinet_5u.powerDrawWatts;
    expect(state.room.pue).toBeCloseTo(POWER_CONFIG.pueMin, 6);
    expect(state.room.currentPowerWatts).toBeCloseTo(
      expectedBaseWatts * state.room.pue,
      6,
    );
    expect(state.totalPowerWatts).toBeCloseTo(state.room.currentPowerWatts, 6);
    expect(state.maxPowerWatts).toBe(3500);
    expect(state.maxPowerWatts).toBe(state.room.maxPowerWatts);
    expect(state.energyCostPerTick).toBeCloseTo(
      (state.totalPowerWatts / 1000) *
        POWER_CONFIG.electricityCostPerKwTick *
        state.room.tariffMultiplier +
        state.room.gridFixedCostPerTick,
      6,
    );
  });

  it('orders hardware into a 10U cabinet, counts down deliveryTicks, waits as DELIVERED_AT_DOOR, and installs online via START_INSTALL_DELIVERY', () => {
    let state = createInitialState({ initialBudget: 2000 });
    const rack1u = HARDWARE_BY_ID.hw_rack_1u;

    state = applyAction(state, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_rack_1u',
    });

    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.money).toBe(2000 - rack1u.purchaseCost);
    expect(state.pendingDeliveries.length).toBe(1);
    expect(state.pendingDeliveries[0].status).toBe('IN_TRANSIT');
    expect(state.pendingDeliveries[0].remainingTicks).toBe(rack1u.deliveryTicks);
    expect(state.pendingDeliveries[0].targetRackId).toBe(state.racks[0].id);
    expect(state.racks[0].payloadUsedU).toBe(2);
    expect(state.racks[0].payloadFreeU).toBe(7);
    expect(state.racks[0].usedU).toBe(3);
    expect(state.racks[0].freeU).toBe(7);

    // Step until 1 tick before arrival
    for (let i = 0; i < rack1u.deliveryTicks - 1; i++) {
      state = stepTick(state, QUIET_RNG);
    }
    expect(state.pendingDeliveries.length).toBe(1);
    expect(state.pendingDeliveries[0].status).toBe('IN_TRANSIT');
    expect(state.hardware.length).toBe(3);

    // Final delivery tick -> DELIVERED_AT_DOOR (still in pendingDeliveries, not yet in hardware)
    state = stepTick(state, QUIET_RNG);
    expect(state.pendingDeliveries.length).toBe(1);
    expect(state.hardware.length).toBe(3);

    const atDoor = state.pendingDeliveries.find(
      (d) =>
        d.hardwareId === 'hw_rack_1u' && d.status === 'DELIVERED_AT_DOOR',
    );
    expect(atDoor).toBeDefined();
    expect(atDoor!.remainingTicks).toBe(0);
    expect(atDoor!.targetRackId).toBe(state.racks[0].id);

    // Start manual installation via START_INSTALL_DELIVERY
    state = applyAction(state, {
      type: 'START_INSTALL_DELIVERY',
      deliveryId: atDoor!.id,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.engineer.burnout).toBe(rack1u.installBurnoutCost);
    expect(state.engineer.activeTask?.kind).toBe('install_hardware');
    expect(state.engineer.activeTask?.targetDeliveryId).toBe(atDoor!.id);
    expect(
      state.pendingDeliveries.find((d) => d.id === atDoor!.id)?.status,
    ).toBe('INSTALLING');

    // Advance installTicks to mount server online
    for (let i = 0; i < rack1u.installTicks; i++) {
      state = stepTick(state, QUIET_RNG);
    }
    expect(state.pendingDeliveries.length).toBe(0);
    expect(state.hardware.length).toBe(4);
    const online = state.hardware.find(
      (h) => h.hardwareId === 'hw_rack_1u' && h.id !== state.hardware[1].id,
    );
    expect(online?.status).toBe('ONLINE');
    expect(online?.rackId).toBe(state.racks[0].id);
    expect(state.racks[0].installedHardwareIds).toContain(online!.id);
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

    // Rack lower 9U space cap: starter 10U rack has 8U payload free -> 8x 1U fill all 9U; 9th fails
    let rackState = createInitialState({ initialBudget: 20000 });
    for (let i = 0; i < 8; i++) {
      rackState = applyAction(rackState, {
        type: 'BUY_HARDWARE',
        hardwareId: 'hw_rack_1u',
      });
      expect(rackState.lastActionResult?.accepted).toBe(true);
    }
    expect(rackState.racks[0].payloadUsedU).toBe(9);
    expect(rackState.racks[0].usedU).toBe(10);
    rackState = applyAction(rackState, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_rack_1u',
    });
    expect(rackState.lastActionResult?.accepted).toBe(false);
    expect(rackState.lastActionResult?.reason).toContain('Armario 10U');
    const lastWarn = rackState.logs[rackState.logs.length - 1];
    expect(lastWarn.level).toBe('WARN');
    expect(lastWarn.message).toContain('Sin espacio en racks');

    // Grid tier upgrade rejects when funds are insufficient or already at target/lower tier
    let gridState = createInitialState({ initialBudget: 100 });
    gridState = applyAction(gridState, { type: 'UPGRADE_GRID_TIER' });
    expect(gridState.lastActionResult?.accepted).toBe(false);
    expect(gridState.lastActionResult?.reason).toContain('Insufficient funds');

    gridState = applyAction(
      { ...gridState, money: 5000 },
      { type: 'UPGRADE_GRID_TIER', tierId: 'grid_tier_1_mono' },
    );
    expect(gridState.lastActionResult?.accepted).toBe(false);
    expect(gridState.lastActionResult?.reason).toContain('not higher');
  });

  it('enforces 10U structured packing: 1U ToR top slot + valid lower 9U combinations (incl. 2U Rack UPS + servers); overflow fails', () => {
    const createEmptySingleRackState = (): GameState => {
      const base = createInitialState({ initialBudget: 80000 });
      const fw = base.hardware.find((h) => h.hardwareId === 'hw_firewall_edge')!;
      return {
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
        racks: [
          {
            ...base.racks[0],
            totalU: 10,
            usedU: 0,
            freeU: 10,
            torCapacityU: 1,
            torUsedU: 0,
            torFreeU: 1,
            torSwitchId: null,
            hasOperationalTor: false,
            payloadCapacityU: 9,
            payloadUsedU: 0,
            payloadFreeU: 9,
            installedHardwareIds: [],
          },
        ],
        hardware: [fw],
      };
    };

    // Case A: 1x ToR (1U) + 1x SAI Rack (2U) + 7x Servers 1U (7U) = 10U; adding another 1U or 2nd ToR fails!
    let stateUpsAnd1u = createEmptySingleRackState();
    stateUpsAnd1u = applyAction(stateUpsAnd1u, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_switch_basic',
      rackId: stateUpsAnd1u.racks[0].id,
    });
    expect(stateUpsAnd1u.lastActionResult?.accepted).toBe(true);
    // Attempting a 2nd ToR switch in the same rack MUST fail even with 9U payload free
    stateUpsAnd1u = applyAction(stateUpsAnd1u, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_switch_gigabit',
      rackId: stateUpsAnd1u.racks[0].id,
    });
    expect(stateUpsAnd1u.lastActionResult?.accepted).toBe(false);

    // Mount 1x SAI Rack (2U) + 7x 1U Servers in lower 9U
    stateUpsAnd1u = applyAction(stateUpsAnd1u, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_ups_basic',
      rackId: stateUpsAnd1u.racks[0].id,
    });
    expect(stateUpsAnd1u.lastActionResult?.accepted).toBe(true);
    expect(stateUpsAnd1u.racks[0].payloadUsedU).toBe(2);
    expect(stateUpsAnd1u.racks[0].payloadFreeU).toBe(7);

    for (let i = 0; i < 7; i++) {
      stateUpsAnd1u = applyAction(stateUpsAnd1u, {
        type: 'BUY_SERVER',
        hardwareId: 'hw_rack_1u',
        rackId: stateUpsAnd1u.racks[0].id,
      });
      expect(stateUpsAnd1u.lastActionResult?.accepted).toBe(true);
    }
    expect(stateUpsAnd1u.racks[0].usedU).toBe(10);
    expect(stateUpsAnd1u.racks[0].freeU).toBe(0);

    // Overflow (+1U server) fails cleanly
    stateUpsAnd1u = applyAction(stateUpsAnd1u, {
      type: 'BUY_SERVER',
      hardwareId: 'hw_rack_1u',
      rackId: stateUpsAnd1u.racks[0].id,
    });
    expect(stateUpsAnd1u.lastActionResult?.accepted).toBe(false);

    // Case B: 1x ToR (1U) + 1x SAI Rack (2U) + 3x Server 2U (6U) + 1x Server 1U (1U) = 10U; +1U fails!
    let stateUpsAnd2u = createEmptySingleRackState();
    stateUpsAnd2u = applyAction(stateUpsAnd2u, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_switch_gigabit',
      rackId: stateUpsAnd2u.racks[0].id,
    });
    expect(stateUpsAnd2u.lastActionResult?.accepted).toBe(true);
    stateUpsAnd2u = applyAction(stateUpsAnd2u, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_ups_basic',
      rackId: stateUpsAnd2u.racks[0].id,
    });
    expect(stateUpsAnd2u.lastActionResult?.accepted).toBe(true);
    for (let i = 0; i < 3; i++) {
      stateUpsAnd2u = applyAction(stateUpsAnd2u, {
        type: 'BUY_SERVER',
        hardwareId: 'hw_rack_2u_ent',
        rackId: stateUpsAnd2u.racks[0].id,
      });
      expect(stateUpsAnd2u.lastActionResult?.accepted).toBe(true);
    }
    stateUpsAnd2u = applyAction(stateUpsAnd2u, {
      type: 'BUY_SERVER',
      hardwareId: 'hw_rack_1u',
      rackId: stateUpsAnd2u.racks[0].id,
    });
    expect(stateUpsAnd2u.lastActionResult?.accepted).toBe(true);
    expect(stateUpsAnd2u.racks[0].torUsedU).toBe(1);
    expect(stateUpsAnd2u.racks[0].payloadUsedU).toBe(9);
    expect(stateUpsAnd2u.racks[0].usedU).toBe(10);
    expect(stateUpsAnd2u.racks[0].freeU).toBe(0);

    stateUpsAnd2u = applyAction(stateUpsAnd2u, {
      type: 'BUY_SERVER',
      hardwareId: 'hw_rack_1u',
      rackId: stateUpsAnd2u.racks[0].id,
    });
    expect(stateUpsAnd2u.lastActionResult?.accepted).toBe(false);

    // Case C: Servers CANNOT invade the reserved 1U ToR slot even when ToR slot is empty!
    let stateNoTor = createEmptySingleRackState();
    for (let i = 0; i < 9; i++) {
      stateNoTor = applyAction(stateNoTor, {
        type: 'BUY_SERVER',
        hardwareId: 'hw_rack_1u',
        rackId: stateNoTor.racks[0].id,
      });
      expect(stateNoTor.lastActionResult?.accepted).toBe(true);
    }
    expect(stateNoTor.racks[0].torFreeU).toBe(1);
    expect(stateNoTor.racks[0].payloadFreeU).toBe(0);
    // 10th 1U server MUST be rejected despite 1U ToR slot being empty
    stateNoTor = applyAction(stateNoTor, {
      type: 'BUY_SERVER',
      hardwareId: 'hw_rack_1u',
      rackId: stateNoTor.racks[0].id,
    });
    expect(stateNoTor.lastActionResult?.accepted).toBe(false);
    // But a 1U Switch ToR fits right into that reserved top bay!
    stateNoTor = applyAction(stateNoTor, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_switch_basic',
      rackId: stateNoTor.racks[0].id,
    });
    expect(stateNoTor.lastActionResult?.accepted).toBe(true);
    expect(stateNoTor.racks[0].usedU).toBe(10);

    // Buying a 2nd 10U cabinet adds 10U total (1U ToR + 9U payload)
    stateNoTor = applyAction(stateNoTor, { type: 'BUY_RACK_CABINET' });
    expect(stateNoTor.lastActionResult?.accepted).toBe(true);
    expect(stateNoTor.racks.length).toBe(2);
    expect(stateNoTor.room.maxRackUnits).toBe(20);
    expect(stateNoTor.racks[1].torFreeU).toBe(1);
    expect(stateNoTor.racks[1].payloadFreeU).toBe(9);
  });

  it('blocks Floor UPS before unlocking Power Zone upgrade, and installs Floor UPS outside racks (0U) after unlocking', () => {
    let state = createInitialState({ initialBudget: 25000 });

    // Fill starter 10U rack completely: 1U ToR + 1U starter + 8x 1U = 10/10U (0U free anywhere in racks)
    for (let i = 0; i < 8; i++) {
      state = applyAction(state, {
        type: 'BUY_SERVER',
        hardwareId: 'hw_rack_1u',
      });
      expect(state.lastActionResult?.accepted).toBe(true);
    }
    expect(state.racks[0].usedU).toBe(10);
    expect(state.racks[0].freeU).toBe(0);
    expect(state.room.powerZoneUnlocked).toBe(false);

    // 1. Before buying the upgrade, Floor UPS MUST be rejected
    state = applyAction(state, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_ups_floor',
    });
    expect(state.lastActionResult?.accepted).toBe(false);
    expect(state.lastActionResult?.reason).toContain('Zona de Energía');

    // 2. Buy the Power Zone upgrade
    const moneyBeforeUpgrade = state.money;
    state = applyAction(state, { type: 'BUY_POWER_ZONE_UPGRADE' });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.room.powerZoneUnlocked).toBe(true);
    expect(state.research.completedTechIds).toContain(
      POWER_ZONE_CONFIG.upgradeTechId,
    );
    expect(state.money).toBe(moneyBeforeUpgrade - POWER_ZONE_CONFIG.unlockCost);

    // Re-buying the upgrade is rejected idempotently
    state = applyAction(state, { type: 'BUY_POWER_ZONE_UPGRADE' });
    expect(state.lastActionResult?.accepted).toBe(false);

    // 3. After buying the upgrade, Floor UPS succeeds even with 0U free in racks and consumes 0U!
    const usedRackUBefore = state.room.usedRackUnits;
    const pendingRackUBefore = state.room.pendingRackUnits;
    state = applyAction(state, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_ups_floor',
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    const floorUpsDelivery = state.pendingDeliveries.find(
      (d) => d.hardwareId === 'hw_ups_floor',
    );
    expect(floorUpsDelivery).toBeDefined();
    expect(floorUpsDelivery!.targetRackId).toBeNull();
    expect(state.room.usedRackUnits).toBe(usedRackUBefore);
    expect(state.room.pendingRackUnits).toBe(pendingRackUBefore);
    expect(state.racks[0].usedU).toBe(10);

    // Deliver and install Floor UPS and verify it stays outside all racks (rackId === null, 0U)
    for (let i = 0; i < HARDWARE_BY_ID.hw_ups_floor.deliveryTicks; i++) {
      state = stepTick(state, QUIET_RNG);
    }
    const arrivedFloorUps = state.pendingDeliveries.find(
      (d) =>
        d.hardwareId === 'hw_ups_floor' && d.status === 'DELIVERED_AT_DOOR',
    );
    expect(arrivedFloorUps).toBeDefined();
    expect(arrivedFloorUps!.targetRackId).toBeNull();

    state = applyAction(state, {
      type: 'START_INSTALL_DELIVERY',
      deliveryId: arrivedFloorUps!.id,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    for (let i = 0; i < HARDWARE_BY_ID.hw_ups_floor.installTicks; i++) {
      state = stepTick(state, QUIET_RNG);
    }
    const onlineFloorUps = state.hardware.find(
      (u) => u.hardwareId === 'hw_ups_floor',
    );
    expect(onlineFloorUps?.status).toBe('ONLINE');
    expect(onlineFloorUps?.rackId).toBeNull();
    expect(state.racks[0].installedHardwareIds).not.toContain(
      onlineFloorUps!.id,
    );
    // Total rack U usage (installed + pending) across all racks is still exactly 10U (0U consumed by Floor UPS!)
    expect(state.room.usedRackUnits + state.room.pendingRackUnits).toBe(10);
    expect(state.racks[0].usedU).toBe(10);
  });

  it('proves 2U servers consume less power, cost less energy per tick, and generate less heat than 1U at equal RPS', () => {
    const base = createInitialState({ initialBudget: 50000 });
    const fwUnit = base.hardware.find(
      (h) => h.hardwareId === 'hw_firewall_edge',
    )!;
    const switchTemplate = base.hardware.find(
      (h) => h.hardwareId === 'hw_switch_basic',
    )!;
    const serverTemplate = base.hardware.find((h) => h.category === 'compute')!;
    const gigSwitch1 = {
      ...switchTemplate,
      id: 'sw_gig_1',
      hardwareId: 'hw_switch_gigabit' as const,
      rackId: base.racks[0].id,
      hostname: 'tor-gbe-01',
    };
    const rack2 = {
      ...base.racks[0],
      id: 'rack_99',
      name: 'Rack-02 (5U)',
      usedU: 0,
      freeU: 5,
      torUsedU: 0,
      torFreeU: 1,
      torSwitchId: null,
      hasOperationalTor: false,
      payloadUsedU: 0,
      payloadFreeU: 4,
      installedHardwareIds: [],
    };
    const gigSwitch2 = {
      ...switchTemplate,
      id: 'sw_gig_2',
      hardwareId: 'hw_switch_gigabit' as const,
      rackId: rack2.id,
      hostname: 'tor-gbe-02',
    };

    // High traffic tick (tick 600 -> ~340 req/s base) so both setups serve identical RPS
    // Setup 1U: 2x 5U cabinets + 2x Gigabit ToR + 5x 1U servers (400 RPS nominal)
    const five1u = Array.from({ length: 5 }, (_, idx) => ({
      ...serverTemplate,
      id: `srv_1u_${idx}`,
      hardwareId: 'hw_rack_1u' as const,
      rackId: idx < 4 ? base.racks[0].id : rack2.id,
      hostname: `srv-rack1u-${idx + 1}`,
    }));
    const state1u = stepTick(
      {
        ...base,
        tick: 600,
        racks: [base.racks[0], rack2],
        hardware: [fwUnit, gigSwitch1, gigSwitch2, ...five1u],
      },
      () => 0.5,
    );

    // Setup 2U: 1x 5U cabinet + 1x Gigabit ToR + 2x 2U Enterprise servers (400 RPS nominal)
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
        hardware: [fwUnit, gigSwitch1, ...two2u],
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

  it('sells hardware for salvage refund, frees rack payload U, and supports manual power toggling & maintenance', () => {
    let state = createInitialState();
    const server = state.hardware.find((h) => h.hardwareId === 'hw_rack_1u')!;

    // Smart maintenance works on a server mounted inside a 5U rack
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
    expect(state.room.currentPowerWatts).toBeCloseTo(
      (HARDWARE_BY_ID.hw_switch_basic.powerDrawWatts +
        HARDWARE_BY_ID.hw_firewall_edge.powerDrawWatts +
        RACK_CABINETS_BY_ID.hw_rack_cabinet_5u.powerDrawWatts) *
        state.room.pue,
      6,
    );

    // Immediate power back on is blocked by the 2-tick server power toggle cooldown
    const rapidToggle = applyAction(state, {
      type: 'TOGGLE_HARDWARE_POWER',
      instanceId: server.id,
    });
    expect(rapidToggle.lastActionResult?.accepted).toBe(false);

    // Advance past 2-tick power toggle cooldown and power back on
    state = stepTick(stepTick(state, QUIET_RNG), QUIET_RNG);
    state = applyAction(state, {
      type: 'TOGGLE_HARDWARE_POWER',
      instanceId: server.id,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.hardware.find((h) => h.id === server.id)?.status).toBe('ONLINE');

    // Sell server and verify 40% salvage refund + payload U freed inside rack_1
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
    expect(state.racks[0].torUsedU).toBe(1);
    expect(state.racks[0].payloadUsedU).toBe(0);
    expect(state.racks[0].payloadFreeU).toBe(9);
    expect(state.racks[0].usedU).toBe(1);
    expect(state.racks[0].freeU).toBe(9);
  });

  it('completes full flow: buy empty 10U cabinet -> install ToR -> buy 1U server -> buy 2U server and increases power & energy cost', () => {
    let state = createInitialState({ initialBudget: 15000 });
    state = {
      ...state,
      research: {
        ...state.research,
        completedTechIds: [
          'tech_cable_management',
          'tech_gigabit_networking',
          'tech_ups_surge_protection',
          'tech_enterprise_hardware',
        ],
      },
    };

    const initialPowerW = state.totalPowerWatts;
    const initialEnergyCost = state.energyCostPerTick;

    // 1. Buy an empty 10U Rack Cabinet
    state = applyAction(state, {
      type: 'BUY_RACK_CABINET',
      cabinetId: 'hw_rack_cabinet_5u',
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.racks.length).toBe(2);
    const newRack = state.racks[1];
    expect(newRack.totalU).toBe(10);
    expect(newRack.torFreeU).toBe(1);
    expect(newRack.payloadFreeU).toBe(9);
    expect(state.totalPowerWatts).toBeGreaterThan(initialPowerW);
    expect(state.energyCostPerTick).toBeGreaterThan(initialEnergyCost);

    const powerAfterCabinetW = state.totalPowerWatts;
    const energyAfterCabinet = state.energyCostPerTick;

    // 2. Buy a 1U server directly into the new 10U rack, deliver & install it
    state = applyAction(state, {
      type: 'BUY_SERVER',
      hardwareId: 'hw_rack_1u',
      rackId: newRack.id,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.racks.find((r) => r.id === newRack.id)?.payloadUsedU).toBe(1);
    expect(state.racks.find((r) => r.id === newRack.id)?.payloadFreeU).toBe(8);

    for (let i = 0; i < HARDWARE_BY_ID.hw_rack_1u.deliveryTicks; i++) {
      state = stepTick(state, QUIET_RNG);
    }
    const server1uDelivery = state.pendingDeliveries.find(
      (d) =>
        d.targetRackId === newRack.id &&
        d.hardwareId === 'hw_rack_1u' &&
        d.status === 'DELIVERED_AT_DOOR',
    );
    expect(server1uDelivery).toBeDefined();

    state = applyAction(state, {
      type: 'START_INSTALL_DELIVERY',
      deliveryId: server1uDelivery!.id,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    for (let i = 0; i < HARDWARE_BY_ID.hw_rack_1u.installTicks + 1; i++) {
      state = stepTick(state, QUIET_RNG);
    }
    const server1u = state.hardware.find(
      (h) => h.rackId === newRack.id && h.hardwareId === 'hw_rack_1u',
    );
    expect(server1u?.status).toBe('ONLINE');
    expect(state.totalPowerWatts).toBeGreaterThan(powerAfterCabinetW);
    expect(state.energyCostPerTick).toBeGreaterThan(energyAfterCabinet);

    const powerAfter1uW = state.totalPowerWatts;
    const baseVarEnergyAfter1u =
      state.economy.lastTickVariableElectricity / state.room.tariffMultiplier;

    // 3. Buy a 2U Enterprise server directly into the same 10U rack (1U + 2U = 3U / 9U payload)
    state = applyAction(state, {
      type: 'BUY_SERVER',
      hardwareId: 'hw_rack_2u_ent',
      rackId: newRack.id,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.racks.find((r) => r.id === newRack.id)?.payloadUsedU).toBe(3);
    expect(state.racks.find((r) => r.id === newRack.id)?.payloadFreeU).toBe(6);

    for (let i = 0; i < HARDWARE_BY_ID.hw_rack_2u_ent.deliveryTicks; i++) {
      state = stepTick(state, QUIET_RNG);
    }
    const server2uDelivery = state.pendingDeliveries.find(
      (d) =>
        d.targetRackId === newRack.id &&
        d.hardwareId === 'hw_rack_2u_ent' &&
        d.status === 'DELIVERED_AT_DOOR',
    );
    expect(server2uDelivery).toBeDefined();

    state = applyAction(state, {
      type: 'START_INSTALL_DELIVERY',
      deliveryId: server2uDelivery!.id,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    for (let i = 0; i < HARDWARE_BY_ID.hw_rack_2u_ent.installTicks + 1; i++) {
      state = stepTick(state, QUIET_RNG);
    }
    const server2u = state.hardware.find(
      (h) => h.rackId === newRack.id && h.hardwareId === 'hw_rack_2u_ent',
    );
    expect(server2u?.status).toBe('ONLINE');
    expect(state.totalPowerWatts).toBeGreaterThan(powerAfter1uW);
    const baseVarEnergyAfter2u =
      state.economy.lastTickVariableElectricity / state.room.tariffMultiplier;
    expect(baseVarEnergyAfter2u).toBeGreaterThan(baseVarEnergyAfter1u);
    expect(state.totalPowerWatts).toBe(state.room.currentPowerWatts);
    expect(state.energyCostPerTick).toBeCloseTo(
      state.economy.energyCostPerTick,
      6,
    );
    expect(state.maxPowerWatts).toBe(state.room.maxPowerWatts);
  });

  it('consumes 0 live Watts and 0 RPS until INSTALLED, and prevents DevOps from installing two deliveries at once', () => {
    let state = createInitialState({ initialBudget: 10000 });
    let control = createInitialState({ initialBudget: 10000 });
    const acSpec = HARDWARE_BY_ID.hw_cooling_ac_basic;
    const swSpec = HARDWARE_BY_ID.hw_switch_basic;

    // Order an A/C (wall) and a ToR Switch (1U) — neither should draw live Watts until INSTALLED
    state = applyAction(state, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_cooling_ac_basic',
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    const acDeliveryId = state.pendingDeliveries[0].id;

    // Buy a second 5U rack in both state and control so rack power is identical
    state = applyAction(state, { type: 'BUY_RACK_CABINET' });
    control = applyAction(control, { type: 'BUY_RACK_CABINET' });
    const secondRackId = state.racks[1].id;
    state = applyAction(state, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_switch_basic',
      rackId: secondRackId,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    const swDeliveryId = state.pendingDeliveries[1].id;

    // Duplicate ToR purchase into the same reserved 1U ToR slot must be blocked
    state = applyAction(state, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_switch_basic',
      rackId: secondRackId,
    });
    expect(state.lastActionResult?.accepted).toBe(false);

    // Advance until both are DELIVERED_AT_DOOR
    const maxDelivery = Math.max(acSpec.deliveryTicks, swSpec.deliveryTicks);
    for (let i = 0; i < maxDelivery; i++) {
      state = stepTick(state, QUIET_RNG);
      control = stepTick(control, QUIET_RNG);
    }

    const acAtDoor = state.pendingDeliveries.find((d) => d.id === acDeliveryId);
    const swAtDoor = state.pendingDeliveries.find((d) => d.id === swDeliveryId);
    expect(acAtDoor?.status).toBe('DELIVERED_AT_DOOR');
    expect(swAtDoor?.status).toBe('DELIVERED_AT_DOOR');
    // Still 0 live Watts from either undelivered/uninstalled item
    expect(state.room.currentPowerWatts).toBeCloseTo(
      control.room.currentPowerWatts,
      6,
    );

    // Start installing A/C -> enters INSTALLING
    state = applyAction(state, {
      type: 'START_INSTALL_DELIVERY',
      deliveryId: acDeliveryId,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(
      state.pendingDeliveries.find((d) => d.id === acDeliveryId)?.status,
    ).toBe('INSTALLING');
    // Still 0 live Watts while INSTALLING
    expect(state.room.currentPowerWatts).toBeCloseTo(
      control.room.currentPowerWatts,
      6,
    );

    // Attempting to install the second box while DevOps is busy must be rejected with a clear warning
    state = applyAction(state, {
      type: 'START_INSTALL_DELIVERY',
      deliveryId: swDeliveryId,
    });
    expect(state.lastActionResult?.accepted).toBe(false);
    expect(state.lastActionResult?.reason).toContain('busy');
    expect(
      state.pendingDeliveries.find((d) => d.id === swDeliveryId)?.status,
    ).toBe('DELIVERED_AT_DOOR');

    // Finish A/C installation -> becomes ONLINE and starts drawing live Watts
    for (let i = 0; i < acSpec.installTicks; i++) {
      state = stepTick(state, QUIET_RNG);
      control = stepTick(control, QUIET_RNG);
    }
    expect(state.engineer.activeTask).toBeNull();
    expect(
      state.pendingDeliveries.find((d) => d.id === acDeliveryId),
    ).toBeUndefined();
    const installedAc = state.hardware.find(
      (h) => h.hardwareId === 'hw_cooling_ac_basic',
    );
    expect(installedAc?.status).toBe('ONLINE');
    expect(state.room.currentPowerWatts).toBeCloseTo(
      control.room.currentPowerWatts + acSpec.idlePowerDrawWatts * state.room.pue,
      6,
    );

    // Now DevOps is free and player can CANCEL_DELIVERY cleanly
    const moneyBeforeCancel = state.money;
    state = applyAction(state, {
      type: 'CANCEL_DELIVERY',
      deliveryId: swDeliveryId,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.money).toBe(moneyBeforeCancel + swSpec.purchaseCost);
    expect(state.pendingDeliveries.length).toBe(0);
    // Reserved ToR bay in secondRackId is freed cleanly
    expect(state.racks.find((r) => r.id === secondRackId)?.torFreeU).toBe(1);
  });
});
