import { describe, expect, it } from 'vitest';
import {
  HARDWARE_BY_ID,
  INCIDENTS_BY_ID,
  RACK_CABINETS_BY_ID,
} from '../data/index.ts';
import { applyAction, createInitialState, stepTick } from './index.ts';
import type { GameState } from './index.ts';

const NEVER_RNG = () => 0.9999;
const ALWAYS_RNG = () => 0.0;

describe('Era 1 realistic incident triggering, resolution, and automation', () => {
  it('triggers inc_disk_full_logs deterministically at 100% disk and resolves via RESOLVE_INCIDENT', () => {
    let state = createInitialState();
    const server = state.hardware.find((h) => h.category === 'compute')!;
    const spec = HARDWARE_BY_ID[server.hardwareId];
    const diskGb = spec.specs.kind === 'compute' ? spec.specs.diskGb : 500;
    state = {
      ...state,
      hardware: state.hardware.map((u) =>
        u.id === server.id
          ? { ...u, diskUsedGb: diskGb - 0.01, diskUsedRatio: (diskGb - 0.01) / diskGb }
          : u,
      ),
    };

    state = stepTick(state, NEVER_RNG);
    const inc = state.activeIncidents.find(
      (i) => i.incidentId === 'inc_disk_full_logs',
    );
    expect(inc).toBeDefined();
    expect(state.hardware.find((h) => h.id === server.id)?.status).toBe(
      'DISK_FULL',
    );

    // Server serves 0 RPS while disk is full
    const nextWhileFull = stepTick(state, NEVER_RNG);
    expect(nextWhileFull.traffic.servedRps).toBe(0);

    // Resolve incident
    state = applyAction(state, {
      type: 'RESOLVE_INCIDENT',
      incidentInstanceId: inc!.id,
    });
    expect(state.lastActionResult?.accepted).toBe(true);

    for (
      let i = 0;
      i < INCIDENTS_BY_ID.inc_disk_full_logs.resolution.durationTicks;
      i++
    ) {
      state = stepTick(state, NEVER_RNG);
    }

    expect(state.activeIncidents.length).toBe(0);
    const recovered = state.hardware.find((h) => h.id === server.id)!;
    expect(recovered.status).toBe('ONLINE');
    expect(recovered.diskUsedRatio).toBeLessThan(0.5);
  });

  it('triggers inc_psu_burnout, respects UPS mitigation, and repairs with spare parts cost', () => {
    const base = createInitialState({ initialBudget: 1000 });
    const server = base.hardware.find((h) => h.category === 'compute')!;

    // Trigger PSU burnout at tick 60 with ALWAYS_RNG
    let state = stepTick({ ...base, tick: 60 }, ALWAYS_RNG);
    const psuInc = state.activeIncidents.find(
      (i) => i.incidentId === 'inc_psu_burnout',
    );
    expect(psuInc).toBeDefined();
    expect(state.hardware.find((h) => h.id === server.id)?.status).toBe(
      'OFFLINE_BROKEN',
    );
    // Broken PSU draws 0 watts; remaining draw is (ToR + Perimeter FW + 5U cabinet) * PUE
    expect(state.room.currentPowerWatts).toBeCloseTo(
      (HARDWARE_BY_ID.hw_switch_basic.powerDrawWatts +
        HARDWARE_BY_ID.hw_firewall_edge.powerDrawWatts +
        RACK_CABINETS_BY_ID.hw_rack_cabinet_5u.powerDrawWatts) *
        state.room.pue,
      6,
    );

    const moneyBefore = state.money;
    state = applyAction(state, {
      type: 'RESOLVE_INCIDENT',
      incidentInstanceId: psuInc!.id,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.money).toBeCloseTo(
      moneyBefore - INCIDENTS_BY_ID.inc_psu_burnout.resolution.moneyCost,
      6,
    );

    for (
      let i = 0;
      i < INCIDENTS_BY_ID.inc_psu_burnout.resolution.durationTicks;
      i++
    ) {
      state = stepTick(state, NEVER_RNG);
    }
    expect(state.hardware.find((h) => h.id === server.id)?.status).toBe('ONLINE');
    expect(
      state.activeIncidents.some((i) => i.incidentId === 'inc_psu_burnout'),
    ).toBe(false);

    // Verify UPS reduces PSU failure probability by 70% (0.3x):
    // 1U server base prob at optimal temp = 0.0012; with UPS = 0.00036.
    // Using rng = 0.001 should trigger WITHOUT UPS, and NOT trigger WITH UPS.
    const borderlineRng = () => 0.001;
    const withoutUps = stepTick({ ...base, tick: 60 }, borderlineRng);
    expect(
      withoutUps.activeIncidents.some((i) => i.incidentId === 'inc_psu_burnout'),
    ).toBe(true);

    const upsUnit = {
      ...base.hardware[0],
      id: 'hw_ups1',
      hardwareId: 'hw_ups_basic' as const,
      category: 'power' as const,
      rackId: base.racks[0].id,
      hostname: 'ups-rack-01',
    };
    const withUps = stepTick(
      { ...base, tick: 60, hardware: [...base.hardware, upsUnit] },
      borderlineRng,
    );
    expect(
      withUps.activeIncidents.some((i) => i.incidentId === 'inc_psu_burnout'),
    ).toBe(false);
  });

  it('triggers inc_traffic_spike, multiplies demand, and awards +8 reputation when survived >= 95% SLA', () => {
    const base = createInitialState();
    const fw = base.hardware.find((h) => h.hardwareId === 'hw_firewall_edge')!;
    const sw = base.hardware.find((h) => h.hardwareId === 'hw_switch_basic')!;
    const compute = base.hardware.find((h) => h.category === 'compute')!;

    // Provision ample compute (2x Rack 1U + Gigabit ToR + Perimeter FW) so spike is survived at 100% SLA
    let state: GameState = {
      ...base,
      tick: 120,
      hardware: [
        fw,
        { ...sw, hardwareId: 'hw_switch_gigabit' as const },
        { ...compute, id: 'hw_r1', hardwareId: 'hw_rack_1u' as const },
        { ...compute, id: 'hw_r2', hardwareId: 'hw_rack_1u' as const },
      ],
    };

    // Inject active traffic spike manually with 3 ticks remaining so test stays focused
    state = {
      ...state,
      activeIncidents: [
        {
          id: 'inc_spike_1',
          incidentId: 'inc_traffic_spike',
          targetHardwareId: null,
          startedAtTick: 120,
          remainingTicks: 3,
          trafficMultiplier: 2.0,
          availabilitySum: 0,
          availabilitySamples: 0,
          watchdogTriggered: false,
        },
      ],
    };

    const repBefore = state.sla.reputation;
    state = stepTick(state, NEVER_RNG);
    expect(state.traffic.incomingRps).toBeGreaterThan(
      state.traffic.baseRps * 1.5,
    );
    expect(state.traffic.tickAvailability).toBeCloseTo(1.0, 6);

    state = stepTick(state, NEVER_RNG);
    state = stepTick(state, NEVER_RNG);

    expect(
      state.activeIncidents.some((i) => i.incidentId === 'inc_traffic_spike'),
    ).toBe(false);
    expect(state.sla.reputation).toBe(
      repBefore +
        (INCIDENTS_BY_ID.inc_traffic_spike.effects.surviveReputationBonus ?? 8),
    );
  });

  it('triggers inc_network_cable_unplugged with >= 3 connected devices and applies cable management burnout discount', () => {
    const base = createInitialState();
    const sw = base.hardware.find((h) => h.category === 'network')!;
    const compute = base.hardware.find((h) => h.category === 'compute')!;

    let state: GameState = {
      ...base,
      tick: 50,
      research: {
        ...base.research,
        completedTechIds: ['tech_cable_management'],
      },
      hardware: [
        sw,
        compute,
        { ...compute, id: 'hw_r2', hardwareId: 'hw_rack_1u' },
      ],
    };

    // Trigger cable unplug using ALWAYS_RNG (first rng calls pick switch uplink since 0 < 0.15)
    state = stepTick(state, ALWAYS_RNG);
    const cableInc = state.activeIncidents.find(
      (i) => i.incidentId === 'inc_network_cable_unplugged',
    );
    expect(cableInc).toBeDefined();

    const target = state.hardware.find(
      (h) => h.id === cableInc!.targetHardwareId,
    )!;
    expect(target.status).toBe('NETWORK_ISOLATED');

    // Resolving with tech_cable_management costs 8 - 2 = 6 burnout and $10
    const moneyBefore = state.money;
    state = applyAction(state, {
      type: 'RESOLVE_INCIDENT',
      incidentInstanceId: cableInc!.id,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.engineer.burnout).toBe(6);
    expect(state.money).toBeCloseTo(moneyBefore - 10, 6);

    for (let i = 0; i < 5; i++) {
      state = stepTick(state, NEVER_RNG);
    }
    expect(state.hardware.find((h) => h.id === target.id)?.status).toBe(
      'ONLINE',
    );
  });

  it('triggers inc_memory_leak_hang at 100% RAM and auto-restarts via tech_watchdog_daemon with zero burnout', () => {
    const base = createInitialState();
    const tower = base.hardware.find((h) => h.category === 'compute')!;

    let state: GameState = {
      ...base,
      tick: 160,
      research: {
        ...base.research,
        completedTechIds: ['tech_watchdog_daemon'],
      },
      hardware: base.hardware.map((u) =>
        u.id === tower.id
          ? {
              ...u,
              uptimeTicks: 200,
              memoryLeakRatio: 0.9,
              ramUsedRatio: 1.0,
            }
          : u,
      ),
    };

    // Guaranteed OOM hang trigger
    state = stepTick(state, NEVER_RNG);
    expect(
      state.activeIncidents.some((i) => i.incidentId === 'inc_memory_leak_hang'),
    ).toBe(true);
    expect(state.hardware.find((h) => h.id === tower.id)?.status).toBe('HUNG');

    // Wait 10 ticks for Watchdog auto-restart delay
    for (let i = 0; i < 10; i++) {
      state = stepTick(state, NEVER_RNG);
    }
    expect(state.hardware.find((h) => h.id === tower.id)?.status).toBe(
      'REBOOTING',
    );
    expect(state.engineer.burnout).toBe(0);

    // Wait 8 ticks for POST reboot completion
    for (let i = 0; i < 8; i++) {
      state = stepTick(state, NEVER_RNG);
    }
    const recovered = state.hardware.find((h) => h.id === tower.id)!;
    expect(recovered.status).toBe('ONLINE');
    expect(recovered.memoryLeakRatio).toBe(0);
    expect(recovered.uptimeTicks).toBeLessThanOrEqual(1);
    expect(state.engineer.burnout).toBe(0);
  });
});
