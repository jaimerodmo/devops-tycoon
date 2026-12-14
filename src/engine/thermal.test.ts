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
      THERMAL_CONFIG.passiveCoolingUnits + 14.0 * 1.25,
      6,
    );
    expect(withHotCold.room.currentPowerWatts).toBeLessThan(
      withAc.room.currentPowerWatts,
    );
    expect(withAc.room.currentPowerWatts - withHotCold.room.currentPowerWatts).toBeCloseTo(
      HARDWARE_BY_ID.hw_cooling_ac_basic.powerDrawWatts * 0.15 * withAc.room.pue,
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
        },
      ],
    };

    hotState = applyAction(hotState, {
      type: 'RESOLVE_INCIDENT',
      incidentInstanceId: 'inc_hot',
    });
    expect(hotState.lastActionResult?.accepted).toBe(true);

    for (let i = 0; i < 6; i++) {
      hotState = stepTick(hotState, NO_INCIDENT_RNG);
    }
    expect(hotState.room.emergencyVentRemainingTicks).toBeGreaterThan(0);
    expect(hotState.room.temperatureC).toBeLessThan(34.0);
    expect(
      hotState.activeIncidents.some((i) => i.incidentId === 'inc_overheating'),
    ).toBe(false);
  });
});
