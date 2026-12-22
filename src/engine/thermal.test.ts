import { describe, expect, it } from 'vitest';
import { HARDWARE_BY_ID, THERMAL_CONFIG } from '../data/index.ts';
import { applyAction, createInitialState, stepTick } from './index.ts';
import type { GameState } from './index.ts';

const NO_INCIDENT_RNG = () => 0.9999;

describe('Room thermodynamics, A/C cooling, and thermal shutdown hysteresis', () => {
  it('stays at optimal ambient temperature with starter inventory', () => {
    let state = createInitialState();
    for (let i = 0; i < 30; i++) {
      state = stepTick(state, NO_INCIDENT_RNG);
    }

    expect(state.room.temperatureC).toBeLessThan(24.0);
    expect(state.room.thermalState).toBe('optimal');
    expect(state.room.thermalShutdownActive).toBe(false);
  });

  it('heats up into throttling and triggers thermal shutdown >= 45C with hysteresis recovery < 38C', () => {
    const base = createInitialState();
    const fwUnit = base.hardware.find(
      (h) => h.hardwareId === 'hw_firewall_edge',
    )!;
    const switchUnit = base.hardware.find(
      (h) => h.hardwareId === 'hw_switch_basic',
    )!;
    const starterTower = base.hardware.find((h) => h.category === 'compute')!;

    // Pack 4 Rack 1U servers with NO A/C at high tick (full load heat ~23.4 > 4.5 passive cooling)
    let state: GameState = {
      ...base,
      tick: 400,
      hardware: [
        fwUnit,
        { ...switchUnit, hardwareId: 'hw_switch_gigabit' as const },
        { ...starterTower, id: 'hw_r1', hardwareId: 'hw_rack_1u' as const },
        { ...starterTower, id: 'hw_r2', hardwareId: 'hw_rack_1u' as const },
        { ...starterTower, id: 'hw_r3', hardwareId: 'hw_rack_1u' as const },
        { ...starterTower, id: 'hw_r4', hardwareId: 'hw_rack_1u' as const },
      ],
    };

    let sawWarm = false;
    let sawThrottling = false;
    let sawShutdown = false;

    for (let i = 0; i < 120; i++) {
      // Keep disks clean so servers keep generating heat
      state = {
        ...state,
        hardware: state.hardware.map((u) =>
          u.category === 'compute'
            ? { ...u, diskUsedGb: 100, diskUsedRatio: 0.2 }
            : u,
        ),
      };
      state = stepTick(state, NO_INCIDENT_RNG);
      if (state.room.thermalState === 'warm') sawWarm = true;
      if (state.room.thermalState === 'throttling') sawThrottling = true;
      if (state.room.thermalShutdownActive) {
        sawShutdown = true;
        break;
      }
    }

    expect(sawWarm).toBe(true);
    expect(sawThrottling).toBe(true);
    expect(sawShutdown).toBe(true);
    expect(state.room.thermalState).toBe('shutdown');

    // During shutdown, compute throughput drops to 0
    const duringShutdown = stepTick(state, NO_INCIDENT_RNG);
    expect(duringShutdown.traffic.effectiveComputeRps).toBe(0);

    // If temperature sits between 38C and 45C (e.g. 40C), hysteresis keeps shutdown active
    const midCool = {
      ...duringShutdown,
      room: {
        ...duringShutdown.room,
        temperatureC: 40.0,
        thermalShutdownActive: true,
      },
      // Add an A/C so it cools slightly from 40 -> ~39.x (still >= 38C)
      hardware: [
        ...duringShutdown.hardware,
        {
          ...switchUnit,
          id: 'hw_ac1',
          hardwareId: 'hw_cooling_ac_basic' as const,
          category: 'cooling' as const,
          hostname: 'ac-split-01',
          filterHealth: 100,
        },
      ],
    };
    const stillLocked = stepTick(midCool, NO_INCIDENT_RNG);
    expect(stillLocked.room.temperatureC).toBeGreaterThanOrEqual(
      THERMAL_CONFIG.shutdownRecoveryTempC,
    );
    expect(stillLocked.room.thermalShutdownActive).toBe(true);

    // Continue cooling with A/C until below 38C -> shutdown clears automatically
    let cooling = stillLocked;
    for (let i = 0; i < 40; i++) {
      cooling = stepTick(cooling, NO_INCIDENT_RNG);
      if (!cooling.room.thermalShutdownActive) break;
    }
    expect(cooling.room.thermalShutdownActive).toBe(false);
    expect(cooling.room.temperatureC).toBeLessThan(
      THERMAL_CONFIG.shutdownRecoveryTempC,
    );
  });

  it('applies tech_hot_cold_aisle (+25% A/C cooling, -15% A/C power draw) and emergency ventilation', () => {
    const base = createInitialState();
    const switchUnit = base.hardware.find((h) => h.category === 'network')!;
    const acUnit = {
      ...switchUnit,
      id: 'hw_ac1',
      hardwareId: 'hw_cooling_ac_basic' as const,
      category: 'cooling' as const,
      hostname: 'ac-split-01',
      filterHealth: 100,
    };

    const withAc = stepTick(
      { ...base, hardware: [...base.hardware, acUnit] },
      NO_INCIDENT_RNG,
    );
    const withHotCold = stepTick(
      {
        ...base,
        hardware: [...base.hardware, acUnit],
        research: {
          ...base.research,
          completedTechIds: ['tech_hot_cold_aisle'],
        },
      },
      NO_INCIDENT_RNG,
    );

    expect(withHotCold.room.coolingCapacityUnits).toBeCloseTo(
      THERMAL_CONFIG.passiveCoolingUnits +
        HARDWARE_BY_ID.hw_cooling_ac_basic.coolingCapacityUnits * 1.25,
      6,
    );
    expect(withHotCold.room.currentPowerWatts).toBeLessThan(
      withAc.room.currentPowerWatts,
    );
    expect(withAc.room.currentPowerWatts - withHotCold.room.currentPowerWatts).toBeCloseTo(
      HARDWARE_BY_ID.hw_cooling_ac_basic.idlePowerDrawWatts * 0.15 * withAc.room.pue,
      6,
    );

    // Emergency ventilation resolution drops room temperature immediately and grants 30t bonus cooling
    let hotState: GameState = {
      ...base,
      room: {
        ...base.room,
        temperatureC: 39.0,
        thermalState: 'throttling' as const,
      },
      activeIncidents: [
        {
          id: 'inc_hot',
          incidentId: 'inc_overheating' as const,
          targetHardwareId: null,
          startedAtTick: 10,
          remainingTicks: null,
          trafficMultiplier: null,
          availabilitySum: 0,
          availabilitySamples: 0,
          watchdogTriggered: false,
          rootCause: 'OVERHEAT',
          isPowerOff: false,
          discoveredClues: [],
          symptomText: 'Caída de RPS detectada',
        },
      ],
    };

    hotState = applyAction(hotState, {
      type: 'APPLY_INCIDENT_FIX',
      incidentId: 'inc_hot',
      fixType: 'COOL_SERVER',
    });
    expect(hotState.lastActionResult?.accepted).toBe(true);
    expect(hotState.room.emergencyVentRemainingTicks).toBeGreaterThan(0);
    expect(hotState.room.temperatureC).toBeLessThan(35.0);
    expect(
      hotState.activeIncidents.some((i) => i.incidentId === 'inc_overheating'),
    ).toBe(false);

    for (let i = 0; i < 6; i++) {
      hotState = stepTick(hotState, NO_INCIDENT_RNG);
    }
    expect(hotState.room.emergencyVentRemainingTicks).toBeGreaterThan(0);
    expect(hotState.room.temperatureC).toBeLessThan(34.0);
  });

  it('couples room heat generation directly to active IT Watts (Idle/Load & Eco Mode)', () => {
    const base = createInitialState({ initialBudget: 20000 });
    const srvTemplate = base.hardware.find((h) => h.hardwareId === 'hw_rack_1u')!;
    const fw = base.hardware.find((h) => h.hardwareId === 'hw_firewall_edge')!;
    const tor = base.hardware.find((h) => h.hardwareId === 'hw_switch_basic')!;

    // Same 1U server at tick 0 (low ~19% CPU load) vs tick 600 (100% CPU load)
    const lowLoad = stepTick({ ...base, tick: 0 }, NO_INCIDENT_RNG);
    const highLoad = stepTick({ ...base, tick: 600 }, NO_INCIDENT_RNG);
    expect(highLoad.room.heatOutputUnits).toBeGreaterThan(
      lowLoad.room.heatOutputUnits,
    );

    // Verify heatOutputUnits matches exact active IT Watts * itWattsToHeatFactor
    expect(highLoad.room.heatOutputUnits).toBeCloseTo(
      highLoad.room.itAndCoolingWatts * THERMAL_CONFIG.itWattsToHeatFactor,
      6,
    );

    // Enabling Eco Mode (-30% server power) directly reduces heatOutputUnits
    const ecoHigh = applyAction({ ...base, tick: 600 }, { type: 'TOGGLE_ECO_MODE' });
    const ecoStepped = stepTick(ecoHigh, NO_INCIDENT_RNG);
    const expectedServerSavingsHeat =
      HARDWARE_BY_ID.hw_rack_1u.powerDrawWatts *
      0.3 *
      THERMAL_CONFIG.itWattsToHeatFactor;
    expect(highLoad.room.heatOutputUnits - ecoStepped.room.heatOutputUnits).toBeCloseTo(
      expectedServerSavingsHeat,
      4,
    );
    expect(fw.category).toBe('network');
    expect(tor.category).toBe('network');
    expect(srvTemplate.category).toBe('compute');
  });

  it('maintains 1 full 1U rack in 21-23C with 1 A/C Split and comfortably supports 3 Era 1 racks with 2 Splits', () => {
    const base = createInitialState({ initialBudget: 50000 });
    const fw = base.hardware.find((h) => h.hardwareId === 'hw_firewall_edge')!;
    const torTemplate = base.hardware.find((h) => h.hardwareId === 'hw_switch_basic')!;
    const srvTemplate = base.hardware.find((h) => h.hardwareId === 'hw_rack_1u')!;
    const rackTemplate = base.racks[0];

    const makeAc = (id: string, hwId: 'hw_cooling_ac_basic' | 'hw_cooling_crac' | 'hw_cooling_chiller' = 'hw_cooling_ac_basic') => ({
      ...torTemplate,
      id,
      hardwareId: hwId,
      category: 'cooling' as const,
      rackId: null,
      hostname: id,
      filterHealth: 100,
      turboMode: false,
    });

    // 1. 1 full 1U rack (1x ToR GbE + 4x 1U + Edge FW) + 1 A/C Split Básico at full load (tick 600)
    let oneRackState: GameState = {
      ...base,
      tick: 600,
      racks: [rackTemplate],
      hardware: [
        fw,
        { ...torTemplate, hardwareId: 'hw_switch_gigabit' as const },
        ...Array.from({ length: 4 }, (_, i) => ({
          ...srvTemplate,
          id: `r1_srv_${i}`,
          rackId: rackTemplate.id,
          hostname: `srv-r1-${i}`,
        })),
        makeAc('ac_1'),
      ],
    };

    for (let i = 0; i < 60; i++) {
      oneRackState = {
        ...oneRackState,
        hardware: oneRackState.hardware.map((u) =>
          u.category === 'compute'
            ? { ...u, diskUsedGb: 100, diskUsedRatio: 0.2 }
            : u.category === 'cooling'
              ? { ...u, filterHealth: 100 }
              : u,
        ),
      };
      oneRackState = stepTick(oneRackState, NO_INCIDENT_RNG);
    }
    expect(oneRackState.room.temperatureC).toBeGreaterThanOrEqual(21.0);
    expect(oneRackState.room.temperatureC).toBeLessThanOrEqual(23.0);
    expect(oneRackState.room.thermalState).toBe('optimal');

    // 2. 3 standard Era 1 racks (3x ToR + 12x 1U + Edge FW) + 2 A/C Splits at high load
    const threeRacks = [0, 1, 2].map((rIdx) => ({
      ...rackTemplate,
      id: `rack_${rIdx + 1}`,
      name: `Rack-0${rIdx + 1}`,
    }));
    let threeRackState: GameState = {
      ...base,
      tick: 600,
      racks: threeRacks,
      room: {
        ...base.room,
        gridTierId: 'grid_tier_2_tri',
        contractedGridWatts: 8000,
        maxPowerWatts: 8000,
      },
      hardware: [
        fw,
        ...threeRacks.flatMap((rack, rIdx) => [
          {
            ...torTemplate,
            id: `tor_${rIdx}`,
            hardwareId: 'hw_switch_gigabit' as const,
            rackId: rack.id,
            hostname: `tor-${rIdx}`,
          },
          ...Array.from({ length: 4 }, (_, sIdx) => ({
            ...srvTemplate,
            id: `srv_${rIdx}_${sIdx}`,
            rackId: rack.id,
            hostname: `srv-${rIdx}-${sIdx}`,
          })),
        ]),
        makeAc('ac_1'),
        makeAc('ac_2'),
      ],
    };

    for (let i = 0; i < 60; i++) {
      threeRackState = {
        ...threeRackState,
        hardware: threeRackState.hardware.map((u) =>
          u.category === 'compute'
            ? { ...u, diskUsedGb: 100, diskUsedRatio: 0.2 }
            : u.category === 'cooling'
              ? { ...u, filterHealth: 100 }
              : u,
        ),
      };
      threeRackState = stepTick(threeRackState, NO_INCIDENT_RNG);
    }
    expect(threeRackState.room.thermalState).toBe('optimal');
    expect(threeRackState.room.temperatureC).toBeLessThan(28.0);
  });

  it('upgrades existing wall A/C slots to CRAC (~2.8x) and Chiller (~6x) and applies +35% Cold Aisle Containment', () => {
    let state = createInitialState({ initialBudget: 50000 });
    const tor = state.hardware.find((h) => h.hardwareId === 'hw_switch_basic')!;
    const ac1 = {
      ...tor,
      id: 'ac_wall_1',
      hardwareId: 'hw_cooling_ac_basic' as const,
      category: 'cooling' as const,
      rackId: null,
      hostname: 'ac-split-01',
      filterHealth: 100,
      turboMode: false,
    };
    const ac2 = { ...ac1, id: 'ac_wall_2', hostname: 'ac-split-02' };

    state = {
      ...state,
      hardware: [...state.hardware, ac1, ac2],
      research: {
        ...state.research,
        completedTechIds: [
          'tech_basic_monitoring',
          'tech_crac_precision_cooling',
          'tech_chiller_industrial_cooling',
          'tech_cold_aisle_containment',
        ],
      },
    };

    // Wall slots are full (2/2) -> buying a 3rd unit directly is rejected
    const thirdBuy = applyAction(state, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_cooling_crac',
    });
    expect(thirdBuy.lastActionResult?.accepted).toBe(false);

    // Upgrade existing ac_wall_1 in-place to CRAC without adding another wall unit
    const upgradedCrac = applyAction(state, {
      type: 'UPGRADE_COOLING_UNIT',
      instanceId: 'ac_wall_1',
      targetHardwareId: 'hw_cooling_crac',
    });
    expect(upgradedCrac.lastActionResult?.accepted).toBe(true);
    expect(
      upgradedCrac.hardware.filter((u) => u.category === 'cooling').length,
    ).toBe(2);
    expect(
      upgradedCrac.hardware.find((u) => u.id === 'ac_wall_1')?.hardwareId,
    ).toBe('hw_cooling_crac');

    // Step 1 tick -> CRAC + Split with Cold Aisle Containment (+35%)
    const steppedCrac = stepTick(upgradedCrac, NO_INCIDENT_RNG);
    expect(steppedCrac.hasColdAisleContainment).toBe(true);
    expect(steppedCrac.room.hasColdAisleContainment).toBe(true);
    const expectedCracPlusSplitCooling =
      THERMAL_CONFIG.passiveCoolingUnits +
      (HARDWARE_BY_ID.hw_cooling_crac.coolingCapacityUnits +
        HARDWARE_BY_ID.hw_cooling_ac_basic.coolingCapacityUnits) *
        THERMAL_CONFIG.coldAisleContainmentMultiplier;
    expect(steppedCrac.room.coolingCapacityUnits).toBeCloseTo(
      expectedCracPlusSplitCooling,
      4,
    );

    // Upgrade ac_wall_1 further to Chiller (~6x capacity)
    const upgradedChiller = applyAction(steppedCrac, {
      type: 'UPGRADE_COOLING_UNIT',
      instanceId: 'ac_wall_1',
      targetHardwareId: 'hw_cooling_chiller',
    });
    expect(upgradedChiller.lastActionResult?.accepted).toBe(true);
    expect(
      upgradedChiller.hardware.find((u) => u.id === 'ac_wall_1')?.hardwareId,
    ).toBe('hw_cooling_chiller');
  });

  it('degrades A/C filterHealth reducing cooling up to 50% and restores 100% via maintenance', () => {
    const base = createInitialState({ initialBudget: 10000 });
    const tor = base.hardware.find((h) => h.hardwareId === 'hw_switch_basic')!;
    const cleanAc = {
      ...tor,
      id: 'ac_test',
      hardwareId: 'hw_cooling_ac_basic' as const,
      category: 'cooling' as const,
      rackId: null,
      hostname: 'ac-split-01',
      filterHealth: 100,
      turboMode: false,
    };

    const cleanStep = stepTick(
      { ...base, hardware: [...base.hardware, cleanAc] },
      NO_INCIDENT_RNG,
    );
    const degradedUnit = cleanStep.hardware.find((u) => u.id === 'ac_test')!;
    expect(degradedUnit.filterHealth).toBeCloseTo(
      100 - THERMAL_CONFIG.filterDegradationPerTick,
      6,
    );

    // At 0% filterHealth, active cooling drops to minFilterCoolingEfficiency (65%) of nominal capacity
    const dirtyAc = { ...cleanAc, filterHealth: 0 };
    const dirtyStep = stepTick(
      { ...base, hardware: [...base.hardware, dirtyAc] },
      NO_INCIDENT_RNG,
    );
    const expectedDirtyCooling =
      THERMAL_CONFIG.passiveCoolingUnits +
      HARDWARE_BY_ID.hw_cooling_ac_basic.coolingCapacityUnits *
        THERMAL_CONFIG.minFilterCoolingEfficiency;
    expect(dirtyStep.room.coolingCapacityUnits).toBeCloseTo(
      expectedDirtyCooling,
      6,
    );

    // Running maintenance restores filterHealth to 100%
    const maintained = applyAction(dirtyStep, {
      type: 'MAINTAIN_HARDWARE',
      instanceId: 'ac_test',
    });
    expect(maintained.lastActionResult?.accepted).toBe(true);
    expect(
      maintained.hardware.find((u) => u.id === 'ac_test')?.filterHealth,
    ).toBe(100);
  });

  it('toggles TOGGLE_AC_TURBO per unit (+40% cooling capacity, +60% peak electrical power draw)', () => {
    const base = createInitialState({ initialBudget: 10000 });
    const tor = base.hardware.find((h) => h.hardwareId === 'hw_switch_basic')!;
    const ac = {
      ...tor,
      id: 'ac_turbo_test',
      hardwareId: 'hw_cooling_ac_basic' as const,
      category: 'cooling' as const,
      rackId: null,
      hostname: 'ac-split-01',
      filterHealth: 100,
      turboMode: false,
    };
    const withAcState: GameState = {
      ...base,
      hardware: [...base.hardware, ac],
    };

    const normalStep = stepTick(withAcState, NO_INCIDENT_RNG);
    const turboOn = applyAction(withAcState, {
      type: 'TOGGLE_AC_TURBO',
      instanceId: 'ac_turbo_test',
    });
    expect(turboOn.lastActionResult?.accepted).toBe(true);
    expect(
      turboOn.hardware.find((u) => u.id === 'ac_turbo_test')?.turboMode,
    ).toBe(true);

    const turboStep = stepTick(turboOn, NO_INCIDENT_RNG);

    // +40% cooling capacity from the A/C unit
    const expectedNormalAcCool = HARDWARE_BY_ID.hw_cooling_ac_basic.coolingCapacityUnits;
    const expectedTurboAcCool = expectedNormalAcCool * 1.4;
    expect(normalStep.room.coolingCapacityUnits).toBeCloseTo(
      THERMAL_CONFIG.passiveCoolingUnits + expectedNormalAcCool,
      6,
    );
    expect(turboStep.room.coolingCapacityUnits).toBeCloseTo(
      THERMAL_CONFIG.passiveCoolingUnits + expectedTurboAcCool,
      6,
    );

    // Turbo overrides 22°C inverter idle (180W) to full compressor peak * 1.6 (720W) -> +540W delta
    const expectedPowerDelta =
      HARDWARE_BY_ID.hw_cooling_ac_basic.powerDrawWatts *
        THERMAL_CONFIG.acTurboPowerMultiplier -
      HARDWARE_BY_ID.hw_cooling_ac_basic.idlePowerDrawWatts;
    expect(turboStep.room.itAndCoolingWatts - normalStep.room.itAndCoolingWatts).toBeCloseTo(
      expectedPowerDelta,
      4,
    );

    // Toggle back off
    const turboOff = applyAction(turboStep, {
      type: 'TOGGLE_AC_TURBO',
      instanceId: 'ac_turbo_test',
    });
    expect(turboOff.lastActionResult?.accepted).toBe(true);
    expect(
      turboOff.hardware.find((u) => u.id === 'ac_turbo_test')?.turboMode,
    ).toBe(false);
  });
});
