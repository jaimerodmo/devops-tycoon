import { describe, expect, it } from 'vitest';
import {
  HARDWARE_BY_ID,
  INCIDENT_CONFIG,
  INCIDENTS_BY_ID,
  RACK_CABINETS_BY_ID,
} from '../data/index.ts';
import { applyAction, createInitialState, stepTick } from './index.ts';
import type { GameState } from './index.ts';

const NEVER_RNG = () => 0.9999;
const ALWAYS_RNG = () => 0.0;

describe('Era 1 incident triggering, global cooldown, diagnostics, and fixes', () => {
  it('triggers inc_disk_full_logs deterministically at 100% disk with 30-50% degraded RPS, rejects legacy bypasses, and resolves via APPLY_INCIDENT_FIX (PURGE_LOGS)', () => {
    let state = createInitialState();
    const server = state.hardware.find((h) => h.category === 'compute')!;
    const spec = HARDWARE_BY_ID[server.hardwareId];
    const diskGb = spec.specs.kind === 'compute' ? spec.specs.diskGb : 500;
    const nominalRps = spec.specs.kind === 'compute' ? spec.specs.nominalRps : 80;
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
    expect(inc?.rootCause).toBe('DISK_FULL');
    expect(inc?.isPowerOff).toBe(false);
    expect(inc?.discoveredClues).toEqual([]);
    expect(inc?.symptomText).toBe('Caída de RPS detectada');
    expect(state.hardware.find((h) => h.id === server.id)?.status).toBe(
      'DEGRADED',
    );

    // Server stays powered ON with degraded RPS (30-50% of nominal)
    const nextWhileFull = stepTick(state, NEVER_RNG);
    const degradedServer = nextWhileFull.hardware.find((h) => h.id === server.id)!;
    expect(degradedServer.effectiveRps).toBeGreaterThanOrEqual(nominalRps * 0.3);
    expect(degradedServer.effectiveRps).toBeLessThanOrEqual(nominalRps * 0.5);
    expect(nextWhileFull.traffic.servedRps).toBeGreaterThan(0);

    // Legacy RESOLVE_INCIDENT, CLEAN_LOGS, and SMART_MAINTAIN must be rejected
    const legacyResolve = applyAction(state, {
      type: 'RESOLVE_INCIDENT',
      incidentInstanceId: inc!.id,
    });
    expect(legacyResolve.lastActionResult?.accepted).toBe(false);
    expect(legacyResolve.activeIncidents).toHaveLength(1);

    const legacyClean = applyAction(state, {
      type: 'CLEAN_LOGS',
      instanceId: server.id,
    });
    expect(legacyClean.lastActionResult?.accepted).toBe(false);
    expect(legacyClean.activeIncidents).toHaveLength(1);

    // Resolve incident strictly via APPLY_INCIDENT_FIX
    state = applyAction(state, {
      type: 'APPLY_INCIDENT_FIX',
      incidentId: inc!.id,
      fixType: 'PURGE_LOGS',
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.activeIncidents.length).toBe(0);
    const recovered = state.hardware.find((h) => h.id === server.id)!;
    expect(recovered.status).toBe('ONLINE');
    expect(recovered.diskUsedRatio).toBeLessThan(0.5);
  });

  it('triggers inc_psu_burnout as OFFLINE_FAULT, respects reduced base prob & UPS mitigation, and repairs only via APPLY_INCIDENT_FIX (REPLACE_PART)', () => {
    const base = createInitialState({ initialBudget: 1000 });
    const server = base.hardware.find((h) => h.category === 'compute')!;

    // Trigger PSU burnout at tick 60 with ALWAYS_RNG
    let state = stepTick({ ...base, tick: 60 }, ALWAYS_RNG);
    const psuInc = state.activeIncidents.find(
      (i) => i.incidentId === 'inc_psu_burnout',
    );
    expect(psuInc).toBeDefined();
    expect(psuInc?.rootCause).toBe('HARDWARE_FAULT');
    expect(psuInc?.isPowerOff).toBe(true);
    expect(psuInc?.symptomText).toBe('Host inaccesible (0 RPS)');
    expect(state.hardware.find((h) => h.id === server.id)?.status).toBe(
      'OFFLINE_FAULT',
    );
    // Powered-off fault draws 0 watts; remaining draw is (ToR + Perimeter FW + 5U cabinet) * PUE
    expect(state.room.currentPowerWatts).toBeCloseTo(
      (HARDWARE_BY_ID.hw_switch_basic.powerDrawWatts +
        HARDWARE_BY_ID.hw_firewall_edge.powerDrawWatts +
        RACK_CABINETS_BY_ID.hw_rack_cabinet_5u.powerDrawWatts) *
        state.room.pue,
      6,
    );

    // Legacy RESOLVE_INCIDENT is rejected on server faults
    const legacyAttempt = applyAction(state, {
      type: 'RESOLVE_INCIDENT',
      incidentInstanceId: psuInc!.id,
    });
    expect(legacyAttempt.lastActionResult?.accepted).toBe(false);
    expect(legacyAttempt.activeIncidents).toHaveLength(1);

    const moneyBefore = state.money;
    state = applyAction(state, {
      type: 'APPLY_INCIDENT_FIX',
      incidentId: psuInc!.id,
      fixType: 'REPLACE_PART',
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.money).toBeCloseTo(
      moneyBefore - INCIDENTS_BY_ID.inc_psu_burnout.resolution.moneyCost,
      6,
    );

    expect(state.hardware.find((h) => h.id === server.id)?.status).toBe('ONLINE');
    expect(
      state.activeIncidents.some((i) => i.incidentId === 'inc_psu_burnout'),
    ).toBe(false);

    // Verify reduced base probability (0.0004) and UPS 70% mitigation (0.3x -> 0.00012):
    // Using rng = 0.0003 triggers WITHOUT UPS, and does NOT trigger WITH UPS.
    const borderlineRng = () => 0.0003;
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
          rootCause: null,
          isPowerOff: false,
          discoveredClues: [],
          symptomText: 'Pico de tráfico entrante',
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

    // Resolving with tech_cable_management costs 8 - 2 = 6 burnout and $0 (anti-softlock)
    const moneyBefore = state.money;
    state = applyAction(state, {
      type: 'RESOLVE_INCIDENT',
      incidentInstanceId: cableInc!.id,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.engineer.burnout).toBe(6);
    expect(state.money).toBeCloseTo(moneyBefore, 6);

    for (let i = 0; i < 5; i++) {
      state = stepTick(state, NEVER_RNG);
    }
    expect(state.hardware.find((h) => h.id === target.id)?.status).toBe(
      'ONLINE',
    );
  });

  it('triggers inc_memory_leak_hang (OOM) at 100% RAM, stays persistent without watchdog, auto-restarts after 10t WITH tech_watchdog_daemon, and resolves manually via RESTART_OOM', () => {
    const base = createInitialState();
    const tower = base.hardware.find((h) => h.category === 'compute')!;

    // 1. Without Watchdog: stays persistent until APPLY_INCIDENT_FIX (RESTART_OOM)
    let state: GameState = {
      ...base,
      tick: 260,
      hardware: base.hardware.map((u) =>
        u.id === tower.id
          ? {
              ...u,
              uptimeTicks: 260,
              memoryLeakRatio: 0.9,
              ramUsedRatio: 1.0,
            }
          : u,
      ),
    };

    state = stepTick(state, NEVER_RNG);
    const oomInc = state.activeIncidents.find(
      (i) => i.incidentId === 'inc_memory_leak_hang',
    );
    expect(oomInc).toBeDefined();
    expect(oomInc?.rootCause).toBe('OOM');
    expect(oomInc?.isPowerOff).toBe(false);
    expect(state.hardware.find((h) => h.id === tower.id)?.status).toBe(
      'DEGRADED',
    );

    // Waiting 30 ticks without Watchdog must NOT auto-restart
    for (let i = 0; i < 30; i++) {
      state = stepTick(state, NEVER_RNG);
    }
    expect(
      state.activeIncidents.some((i) => i.id === oomInc!.id),
    ).toBe(true);
    expect(state.hardware.find((h) => h.id === tower.id)?.status).toBe(
      'DEGRADED',
    );

    // Legacy REBOOT_SERVER and RESOLVE_INCIDENT must be rejected
    expect(
      applyAction(state, { type: 'REBOOT_SERVER', instanceId: tower.id })
        .lastActionResult?.accepted,
    ).toBe(false);
    expect(
      applyAction(state, {
        type: 'RESOLVE_INCIDENT',
        incidentInstanceId: oomInc!.id,
      }).lastActionResult?.accepted,
    ).toBe(false);

    // Explicit APPLY_INCIDENT_FIX (RESTART_OOM) clears the incident and resets memory
    state = applyAction(state, {
      type: 'APPLY_INCIDENT_FIX',
      incidentId: oomInc!.id,
      fixType: 'RESTART_OOM',
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(
      state.activeIncidents.some((i) => i.id === oomInc!.id),
    ).toBe(false);
    const recovered = state.hardware.find((h) => h.id === tower.id)!;
    expect(recovered.status).toBe('ONLINE');
    expect(recovered.memoryLeakRatio).toBe(0);
    expect(recovered.uptimeTicks).toBe(0);

    // 2. With tech_watchdog_daemon: auto-restarts OOM cleanly after 10 ticks!
    let wdState: GameState = {
      ...base,
      tick: 260,
      research: {
        ...base.research,
        completedTechIds: ['tech_watchdog_daemon'],
      },
      hardware: base.hardware.map((u) =>
        u.id === tower.id
          ? {
              ...u,
              uptimeTicks: 260,
              memoryLeakRatio: 0.9,
              ramUsedRatio: 1.0,
            }
          : u,
      ),
    };
    wdState = stepTick(wdState, NEVER_RNG);
    expect(
      wdState.activeIncidents.some((i) => i.incidentId === 'inc_memory_leak_hang'),
    ).toBe(true);
    for (let i = 0; i < 11; i++) {
      wdState = stepTick(wdState, NEVER_RNG);
    }
    expect(
      wdState.activeIncidents.some((i) => i.incidentId === 'inc_memory_leak_hang'),
    ).toBe(false);
    const wdRecovered = wdState.hardware.find((h) => h.id === tower.id)!;
    expect(wdRecovered.status).toBe('ONLINE');
    expect(wdRecovered.memoryLeakRatio).toBe(0);
  });

  it('enforces reduced base probability and minimum global cooldown (>= 50 ticks, scaled by difficulty) with zero new faults after resolving one', () => {
    const base = createInitialState({ initialBudget: 5000, difficulty: 'hardcore' });
    const server = base.hardware.find((h) => h.category === 'compute')!;

    // Trigger a PSU fault at tick 60
    let state = stepTick({ ...base, tick: 60 }, ALWAYS_RNG);
    const firstInc = state.activeIncidents[0];
    expect(firstInc).toBeDefined();

    // Resolve it using APPLY_INCIDENT_FIX
    state = applyAction(state, {
      type: 'APPLY_INCIDENT_FIX',
      incidentId: firstInc.id,
      fixType: 'REPLACE_PART',
    });
    expect(state.activeIncidents).toHaveLength(0);
    expect(state.globalIncidentCooldownTicks).toBe(
      INCIDENT_CONFIG.globalCooldownTicksAfterResolution,
    );

    // Force disk 100% AND ALWAYS_RNG: global cooldown must block ANY new fault for all 50 cooldown ticks
    state = {
      ...state,
      hardware: state.hardware.map((u) =>
        u.id === server.id ? { ...u, diskUsedRatio: 1.0, diskUsedGb: 250 } : u,
      ),
    };

    for (
      let i = 0;
      i < INCIDENT_CONFIG.globalCooldownTicksAfterResolution;
      i++
    ) {
      state = stepTick(state, ALWAYS_RNG);
      const faultIncidents = state.activeIncidents.filter(
        (inc) => inc.incidentId !== 'inc_traffic_spike',
      );
      expect(faultIncidents).toHaveLength(0);
    }

    // Once global cooldown expires on the next tick, a new fault can trigger
    state = stepTick(state, ALWAYS_RNG);
    expect(
      state.activeIncidents.some((inc) => inc.incidentId !== 'inc_traffic_spike'),
    ).toBe(true);
  });

  it('supports SSH diagnostic commands (top, df, sensors) on powered-on servers and records discoveredClues', () => {
    const base = createInitialState();
    const server = base.hardware.find((h) => h.category === 'compute')!;

    // 1. OOM incident (server ON) -> top reveals OOM alert, df/sensors show OK
    let oomState: GameState = {
      ...base,
      tick: 260,
      hardware: base.hardware.map((u) =>
        u.id === server.id
          ? { ...u, uptimeTicks: 260, memoryLeakRatio: 0.85, ramUsedRatio: 0.98 }
          : u,
      ),
    };
    oomState = stepTick(oomState, NEVER_RNG);
    const oomInc = oomState.activeIncidents.find(
      (i) => i.incidentId === 'inc_memory_leak_hang',
    );
    expect(oomInc).toBeDefined();
    expect(oomInc?.symptomText).toBe('Caída de RPS detectada');

    // Run df -> OK
    oomState = applyAction(oomState, {
      type: 'RUN_DIAGNOSTIC_CMD',
      incidentId: oomInc!.id,
      cmd: 'df',
    });
    expect(oomState.lastActionResult?.accepted).toBe(true);
    expect(oomState.lastActionResult?.terminalOutput).toContain('Filesystem OK');

    // Run sensors -> nominal
    oomState = applyAction(oomState, {
      type: 'RUN_DIAGNOSTIC_CMD',
      incidentId: oomInc!.id,
      cmd: 'sensors',
    });
    expect(oomState.lastActionResult?.accepted).toBe(true);
    expect(oomState.lastActionResult?.terminalOutput).toContain('Thermal nominal');

    // Run top -> reveals OOM alert and records all 3 clues without duplicates
    oomState = applyAction(oomState, {
      type: 'RUN_DIAGNOSTIC_CMD',
      incidentId: oomInc!.id,
      cmd: 'top',
    });
    oomState = applyAction(oomState, {
      type: 'RUN_DIAGNOSTIC_CMD',
      incidentId: oomInc!.id,
      cmd: 'top',
    });
    expect(oomState.lastActionResult?.accepted).toBe(true);
    expect(oomState.lastActionResult?.terminalOutput).toContain('OOM');
    const updatedOomInc = oomState.activeIncidents.find((i) => i.id === oomInc!.id)!;
    expect(updatedOomInc.discoveredClues).toEqual(['df', 'sensors', 'top']);

    // 2. DISK_FULL incident -> df reports /var/log 100% ENOSPC
    const spec = HARDWARE_BY_ID[server.hardwareId];
    const diskGb = spec.specs.kind === 'compute' ? spec.specs.diskGb : 250;
    let diskState: GameState = {
      ...base,
      hardware: base.hardware.map((u) =>
        u.id === server.id
          ? { ...u, diskUsedGb: diskGb, diskUsedRatio: 1.0 }
          : u,
      ),
    };
    diskState = stepTick(diskState, NEVER_RNG);
    const diskInc = diskState.activeIncidents.find(
      (i) => i.incidentId === 'inc_disk_full_logs',
    )!;
    diskState = applyAction(diskState, {
      type: 'RUN_DIAGNOSTIC_CMD',
      incidentId: diskInc.id,
      cmd: 'df',
    });
    expect(diskState.lastActionResult?.accepted).toBe(true);
    expect(diskState.lastActionResult?.terminalOutput).toContain('/var/log 100%');

    // 3. Mild OVERHEAT (< 40°C) -> server stays ON in THERMAL_THROTTLED and sensors reports throttling
    let warmState: GameState = {
      ...base,
      tick: 30,
      room: { ...base.room, temperatureC: 37.5, thermalState: 'throttling' },
    };
    warmState = stepTick(warmState, ALWAYS_RNG);
    const heatInc = warmState.activeIncidents.find(
      (i) => i.incidentId === 'inc_overheating',
    )!;
    expect(heatInc.rootCause).toBe('OVERHEAT');
    expect(heatInc.isPowerOff).toBe(false);
    warmState = applyAction(warmState, {
      type: 'RUN_DIAGNOSTIC_CMD',
      incidentId: heatInc.id,
      cmd: 'sensors',
    });
    expect(warmState.lastActionResult?.accepted).toBe(true);
    expect(warmState.lastActionResult?.terminalOutput).toContain(
      'Thermal throttling',
    );
  });

  it('rejects SSH commands on powered-off OFFLINE_FAULT servers and uses out-of-band ipmi to distinguish THERMAL_SHUTDOWN vs HARDWARE_POST_ERROR', () => {
    const base = createInitialState();

    // Case A: HARDWARE_FAULT -> OFFLINE_FAULT
    let hwFaultState = stepTick({ ...base, tick: 60 }, ALWAYS_RNG);
    const hwInc = hwFaultState.activeIncidents.find(
      (i) => i.incidentId === 'inc_psu_burnout',
    )!;
    expect(hwInc.isPowerOff).toBe(true);
    expect(
      hwFaultState.hardware.find((h) => h.id === hwInc.targetHardwareId)?.status,
    ).toBe('OFFLINE_FAULT');

    for (const sshCmd of ['top', 'df', 'sensors'] as const) {
      hwFaultState = applyAction(hwFaultState, {
        type: 'RUN_DIAGNOSTIC_CMD',
        incidentId: hwInc.id,
        cmd: sshCmd,
      });
      expect(hwFaultState.lastActionResult?.accepted).toBe(false);
      expect(hwFaultState.lastActionResult?.terminalOutput).toContain(
        'powered off',
      );
    }
    expect(
      hwFaultState.activeIncidents.find((i) => i.id === hwInc.id)
        ?.discoveredClues,
    ).toEqual([]);

    // ipmi works out-of-band and reports HARDWARE_POST_ERROR
    hwFaultState = applyAction(hwFaultState, {
      type: 'RUN_DIAGNOSTIC_CMD',
      incidentId: hwInc.id,
      cmd: 'ipmi',
    });
    expect(hwFaultState.lastActionResult?.accepted).toBe(true);
    expect(hwFaultState.lastActionResult?.terminalOutput).toContain(
      'HARDWARE_POST_ERROR',
    );
    expect(
      hwFaultState.activeIncidents.find((i) => i.id === hwInc.id)
        ?.discoveredClues,
    ).toEqual(['ipmi']);

    // Case B: High-temp OVERHEAT (>= 40°C) -> OFFLINE_FAULT, ipmi reports THERMAL_SHUTDOWN
    let thermalOffState: GameState = {
      ...base,
      tick: 30,
      room: {
        ...base.room,
        temperatureC: 42.5,
        thermalState: 'throttling',
      },
    };
    thermalOffState = stepTick(thermalOffState, ALWAYS_RNG);
    const heatOffInc = thermalOffState.activeIncidents.find(
      (i) => i.incidentId === 'inc_overheating',
    )!;
    expect(heatOffInc.rootCause).toBe('OVERHEAT');
    expect(heatOffInc.isPowerOff).toBe(true);
    expect(heatOffInc.symptomText).toBe('Host inaccesible (0 RPS)');
    expect(
      thermalOffState.hardware.find((h) => h.id === heatOffInc.targetHardwareId)
        ?.status,
    ).toBe('OFFLINE_FAULT');

    thermalOffState = applyAction(thermalOffState, {
      type: 'RUN_DIAGNOSTIC_CMD',
      incidentId: heatOffInc.id,
      cmd: 'top',
    });
    expect(thermalOffState.lastActionResult?.accepted).toBe(false);

    thermalOffState = applyAction(thermalOffState, {
      type: 'RUN_DIAGNOSTIC_CMD',
      incidentId: heatOffInc.id,
      cmd: 'ipmi',
    });
    expect(thermalOffState.lastActionResult?.accepted).toBe(true);
    expect(thermalOffState.lastActionResult?.terminalOutput).toContain(
      'THERMAL_SHUTDOWN',
    );
  });

  it('handles APPLY_INCIDENT_FIX mismatch (+5% burnout, persistent incident, terminal error) and match (ONLINE, stress relief, REPLACE_PART funds check)', () => {
    const base = createInitialState({ initialBudget: 500 });
    const server = base.hardware.find((h) => h.category === 'compute')!;

    // Trigger DISK_FULL
    const spec = HARDWARE_BY_ID[server.hardwareId];
    const diskGb = spec.specs.kind === 'compute' ? spec.specs.diskGb : 250;
    let state: GameState = {
      ...base,
      engineer: { ...base.engineer, burnout: 20 },
      hardware: base.hardware.map((u) =>
        u.id === server.id
          ? { ...u, diskUsedGb: diskGb, diskUsedRatio: 1.0 }
          : u,
      ),
    };
    state = stepTick(state, NEVER_RNG);
    const diskInc = state.activeIncidents.find(
      (i) => i.incidentId === 'inc_disk_full_logs',
    )!;

    // 1. Wrong fix (RESTART_OOM on DISK_FULL) -> persists, +5% burnout, terminal error
    const burnoutBeforeWrong = state.engineer.burnout;
    state = applyAction(state, {
      type: 'APPLY_INCIDENT_FIX',
      incidentId: diskInc.id,
      fixType: 'RESTART_OOM',
    });
    expect(state.lastActionResult?.accepted).toBe(false);
    expect(state.lastActionResult?.terminalOutput).toContain('Fix incorrecto');
    expect(state.logs[state.logs.length - 1].level).toBe('ERR');
    expect(state.logs[state.logs.length - 1].message).toContain('Fix incorrecto');
    expect(state.activeIncidents).toHaveLength(1);
    expect(state.engineer.burnout).toBe(
      burnoutBeforeWrong + INCIDENT_CONFIG.wrongFixBurnoutPenalty,
    );

    // 2. Correct fix (PURGE_LOGS on DISK_FULL) -> resolves, restores ONLINE, gives stress relief
    const burnoutBeforeCorrect = state.engineer.burnout;
    state = applyAction(state, {
      type: 'APPLY_INCIDENT_FIX',
      incidentId: diskInc.id,
      fixType: 'PURGE_LOGS',
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.activeIncidents).toHaveLength(0);
    expect(state.hardware.find((h) => h.id === server.id)?.status).toBe(
      'ONLINE',
    );
    expect(state.hardware.find((h) => h.id === server.id)?.diskUsedRatio).toBeLessThan(
      0.5,
    );
    expect(state.engineer.burnout).toBe(
      burnoutBeforeCorrect - INCIDENT_CONFIG.correctFixBurnoutRelief,
    );

    // 3. REPLACE_PART rejects only when repair would breach overdraftLimit (-$500)
    const psuBase = stepTick({ ...base, tick: 60, money: -450 }, ALWAYS_RNG);
    const psuInc = psuBase.activeIncidents.find(
      (i) => i.incidentId === 'inc_psu_burnout',
    )!;
    const tooPoorState = applyAction(psuBase, {
      type: 'APPLY_INCIDENT_FIX',
      incidentId: psuInc.id,
      fixType: 'REPLACE_PART',
    });
    expect(tooPoorState.lastActionResult?.accepted).toBe(false);
    expect(tooPoorState.lastActionResult?.terminalOutput).toContain('insuficientes');
    expect(tooPoorState.activeIncidents).toHaveLength(1);

    // Anti-softlock: allows emergency overdraft credit at $50 (50 - 120 = -$70 >= -$500)
    const emergencyState = applyAction(
      { ...psuBase, money: 50 },
      {
        type: 'APPLY_INCIDENT_FIX',
        incidentId: psuInc.id,
        fixType: 'REPLACE_PART',
      },
    );
    expect(emergencyState.lastActionResult?.accepted).toBe(true);
    expect(emergencyState.money).toBeCloseTo(
      50 - INCIDENT_CONFIG.replacePartMoneyCost,
      6,
    );
    expect(emergencyState.activeIncidents).toHaveLength(0);

    // With sufficient funds, REPLACE_PART deducts $120 and restores ONLINE
    let fundedState = { ...psuBase, money: 300 };
    fundedState = applyAction(fundedState, {
      type: 'APPLY_INCIDENT_FIX',
      incidentId: psuInc.id,
      fixType: 'REPLACE_PART',
    });
    expect(fundedState.lastActionResult?.accepted).toBe(true);
    expect(fundedState.money).toBeCloseTo(
      300 - INCIDENT_CONFIG.replacePartMoneyCost,
      6,
    );
    expect(fundedState.activeIncidents).toHaveLength(0);
    expect(
      fundedState.hardware.find((h) => h.id === psuInc.targetHardwareId)?.status,
    ).toBe('ONLINE');
  });

  it('keeps active server incidents persistent across 120+ ticks without APPLY_INCIDENT_FIX or watchdog automation', () => {
    const base = createInitialState({ initialBudget: 10000 });
    const baseServer = base.hardware.find((h) => h.category === 'compute')!;
    const servers = [
      { ...baseServer, id: 'srv_disk', hostname: 'srv-disk-01' },
      { ...baseServer, id: 'srv_oom', hostname: 'srv-oom-02' },
      { ...baseServer, id: 'srv_heat', hostname: 'srv-heat-03' },
      { ...baseServer, id: 'srv_psu', hostname: 'srv-psu-04' },
    ];

    let state: GameState = {
      ...base,
      tick: 200,
      research: {
        ...base.research,
        completedTechIds: ['tech_bash_logrotate'],
      },
      room: {
        ...base.room,
        temperatureC: 24.0,
        thermalState: 'optimal',
      },
      hardware: [
        ...base.hardware.filter((h) => h.category !== 'compute'),
        ...servers,
      ],
      activeIncidents: [
        {
          id: 'inc_persist_disk',
          incidentId: 'inc_disk_full_logs',
          targetHardwareId: 'srv_disk',
          startedAtTick: 200,
          remainingTicks: null,
          trafficMultiplier: null,
          availabilitySum: 0,
          availabilitySamples: 0,
          watchdogTriggered: false,
          rootCause: 'DISK_FULL',
          isPowerOff: false,
          discoveredClues: [],
          symptomText: 'Caída de RPS detectada',
        },
        {
          id: 'inc_persist_oom',
          incidentId: 'inc_memory_leak_hang',
          targetHardwareId: 'srv_oom',
          startedAtTick: 200,
          remainingTicks: null,
          trafficMultiplier: null,
          availabilitySum: 0,
          availabilitySamples: 0,
          watchdogTriggered: false,
          rootCause: 'OOM',
          isPowerOff: false,
          discoveredClues: [],
          symptomText: 'Caída de RPS detectada',
        },
        {
          id: 'inc_persist_heat',
          incidentId: 'inc_overheating',
          targetHardwareId: 'srv_heat',
          startedAtTick: 200,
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
        {
          id: 'inc_persist_psu',
          incidentId: 'inc_psu_burnout',
          targetHardwareId: 'srv_psu',
          startedAtTick: 200,
          remainingTicks: null,
          trafficMultiplier: null,
          availabilitySum: 0,
          availabilitySamples: 0,
          watchdogTriggered: false,
          rootCause: 'HARDWARE_FAULT',
          isPowerOff: true,
          discoveredClues: [],
          symptomText: 'Host inaccesible (0 RPS)',
        },
      ],
    };

    // Inspecting via RUN_DIAGNOSTIC_CMD and trying legacy shortcuts must not resolve them
    state = applyAction(state, {
      type: 'RUN_DIAGNOSTIC_CMD',
      incidentId: 'inc_persist_disk',
      cmd: 'df',
    });
    expect(state.lastActionResult?.accepted).toBe(true);

    for (const id of [
      'inc_persist_disk',
      'inc_persist_oom',
      'inc_persist_heat',
      'inc_persist_psu',
    ]) {
      const res = applyAction(state, {
        type: 'RESOLVE_INCIDENT',
        incidentInstanceId: id,
      });
      expect(res.lastActionResult?.accepted).toBe(false);
    }
    for (const srvId of ['srv_disk', 'srv_oom', 'srv_heat', 'srv_psu']) {
      const tap = applyAction(state, {
        type: 'SMART_MAINTAIN',
        target: { kind: 'hardware', instanceId: srvId },
      });
      expect(tap.lastActionResult?.accepted).toBe(false);
    }

    // Advance 120 ticks without calling APPLY_INCIDENT_FIX
    for (let i = 0; i < 120; i++) {
      state = stepTick(state, NEVER_RNG);
    }

    expect(state.status).toBe('running');
    expect(state.tick).toBe(320);
    for (const id of [
      'inc_persist_disk',
      'inc_persist_oom',
      'inc_persist_heat',
      'inc_persist_psu',
    ]) {
      expect(state.activeIncidents.some((inc) => inc.id === id)).toBe(true);
    }
    expect(state.hardware.find((h) => h.id === 'srv_disk')?.status).toBe('DEGRADED');
    expect(state.hardware.find((h) => h.id === 'srv_oom')?.status).toBe('DEGRADED');
    expect(state.hardware.find((h) => h.id === 'srv_heat')?.status).toBe(
      'THERMAL_THROTTLED',
    );
    expect(state.hardware.find((h) => h.id === 'srv_psu')?.status).toBe(
      'OFFLINE_FAULT',
    );
  });

  it('supports multiple simultaneous incidents (OOM + DISK_FULL) on one server with full diagnostics, partial DEGRADED warning, and final ONLINE restoration', () => {
    const base = createInitialState({ seed: 42 });
    const srv = base.hardware.find((h) => h.category === 'compute')!;
    let state: GameState = {
      ...base,
      tick: 220,
      globalIncidentCooldownTicks: 0,
      hardware: base.hardware.map((h) =>
        h.id === srv.id
          ? {
              ...h,
              status: 'DEGRADED' as const,
              uptimeTicks: 200,
              ramUsedRatio: 1.0,
              diskUsedRatio: 1.0,
              diskUsedGb: 256,
            }
          : h,
      ),
      activeIncidents: [
        {
          id: 'inc_multi_oom',
          incidentId: 'inc_memory_leak_hang',
          targetHardwareId: srv.id,
          startedAtTick: 210,
          remainingTicks: null,
          trafficMultiplier: null,
          availabilitySum: 0,
          availabilitySamples: 0,
          watchdogTriggered: false,
          rootCause: 'OOM',
          isPowerOff: false,
          discoveredClues: [],
          symptomText: 'Caída de RPS detectada',
        },
        {
          id: 'inc_multi_disk',
          incidentId: 'inc_disk_full_logs',
          targetHardwareId: srv.id,
          startedAtTick: 215,
          remainingTicks: null,
          trafficMultiplier: null,
          availabilitySum: 0,
          availabilitySamples: 0,
          watchdogTriggered: false,
          rootCause: 'DISK_FULL',
          isPowerOff: false,
          discoveredClues: [],
          symptomText: 'Caída de RPS detectada',
        },
      ],
    };

    // 1. Stepping a tick must NOT duplicate OOM or DISK_FULL on the same nodeId
    state = stepTick(state, NEVER_RNG);
    const sameNodeOom = state.activeIncidents.filter(
      (inc) => inc.targetHardwareId === srv.id && inc.rootCause === 'OOM',
    );
    const sameNodeDisk = state.activeIncidents.filter(
      (inc) => inc.targetHardwareId === srv.id && inc.rootCause === 'DISK_FULL',
    );
    expect(sameNodeOom).toHaveLength(1);
    expect(sameNodeDisk).toHaveLength(1);

    // 2. Both diagnostic commands (top and df) detect their respective faults regardless of which incidentId is passed
    state = applyAction(state, {
      type: 'RUN_DIAGNOSTIC_CMD',
      incidentId: 'inc_multi_oom',
      cmd: 'top',
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.lastActionResult?.terminalOutput).toContain('ALERT: OOM');

    state = applyAction(state, {
      type: 'RUN_DIAGNOSTIC_CMD',
      incidentId: 'inc_multi_oom',
      cmd: 'df',
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.lastActionResult?.terminalOutput).toContain(
      'ALERT: /var/log 100% ENOSPC',
    );

    // 3. Wrong fix still fails with burnout penalty
    const burnoutBeforeWrong = state.engineer.burnout;
    state = applyAction(state, {
      type: 'APPLY_INCIDENT_FIX',
      incidentId: 'inc_multi_oom',
      fixType: 'COOL_SERVER',
    });
    expect(state.lastActionResult?.accepted).toBe(false);
    expect(state.engineer.burnout).toBeGreaterThan(burnoutBeforeWrong);

    // 4. Applying RESTART_OOM resolves OOM, leaves DISK_FULL active, keeps node DEGRADED with partial warning
    state = applyAction(state, {
      type: 'APPLY_INCIDENT_FIX',
      incidentId: 'inc_multi_oom',
      fixType: 'RESTART_OOM',
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.lastActionResult?.terminalOutput).toContain('⚠️');
    expect(state.lastActionResult?.terminalOutput).toContain('DEGRADADO');
    expect(
      state.activeIncidents.some((inc) => inc.id === 'inc_multi_oom'),
    ).toBe(false);
    expect(
      state.activeIncidents.some((inc) => inc.id === 'inc_multi_disk'),
    ).toBe(true);
    expect(state.hardware.find((h) => h.id === srv.id)?.status).toBe(
      'DEGRADED',
    );

    // 5. Applying PURGE_LOGS resolves the second incident and restores the server to ONLINE
    state = applyAction(state, {
      type: 'APPLY_INCIDENT_FIX',
      incidentId: 'inc_multi_disk',
      fixType: 'PURGE_LOGS',
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.lastActionResult?.terminalOutput).toContain(
      'restaurado a ONLINE',
    );
    expect(
      state.activeIncidents.filter((inc) => inc.targetHardwareId === srv.id),
    ).toHaveLength(0);
    expect(state.hardware.find((h) => h.id === srv.id)?.status).toBe('ONLINE');
  });
});
