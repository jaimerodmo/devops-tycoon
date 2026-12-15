import { describe, expect, it } from 'vitest';
import {
  HARDWARE_BY_ID,
  INCIDENTS_BY_ID,
  MAINTENANCE_CONFIG,
  THERMAL_CONFIG,
} from '../data/index.ts';
import { applyAction, createInitialState, stepTick } from './index.ts';
import type { GameState } from './index.ts';

describe('Smart Tap Maintenance, Priorities & Cooldowns', () => {
  it('Priority 1: SMART_MAINTAIN rejects server diagnostic incidents (requires Debug) and resolves non-diagnostic cable incidents before basic maintenance', () => {
    const base = createInitialState({ seed: 101 });
    const tower = base.hardware.find((h) => h.category === 'compute')!;
    let state: GameState = {
      ...base,
      hardware: base.hardware.map((u) =>
        u.id === tower.id
          ? { ...u, status: 'DEGRADED', diskUsedGb: 120, diskUsedRatio: 1.0 }
          : u,
      ),
      activeIncidents: [
        {
          id: 'inc_test_disk',
          incidentId: 'inc_disk_full_logs',
          targetHardwareId: tower.id,
          startedAtTick: 1,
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

    // Server diagnostic incident cannot be bypassed via SMART_MAINTAIN
    const rejected = applyAction(state, {
      type: 'SMART_MAINTAIN',
      target: { kind: 'hardware', instanceId: tower.id },
    });
    expect(rejected.lastActionResult?.accepted).toBe(false);
    expect(rejected.activeIncidents).toHaveLength(1);

    // Non-diagnostic cable incident (rootCause === null) resolves via SMART_MAINTAIN -> RESOLVE_INCIDENT
    state = {
      ...base,
      hardware: base.hardware.map((u) =>
        u.id === tower.id ? { ...u, status: 'NETWORK_ISOLATED' } : u,
      ),
      activeIncidents: [
        {
          id: 'inc_test_cable',
          incidentId: 'inc_network_cable_unplugged',
          targetHardwareId: tower.id,
          startedAtTick: 1,
          remainingTicks: null,
          trafficMultiplier: null,
          availabilitySum: 0,
          availabilitySamples: 0,
          watchdogTriggered: false,
          rootCause: null,
          isPowerOff: false,
          discoveredClues: [],
          symptomText: 'Pérdida de conectividad de enlace',
        },
      ],
    };

    state = applyAction(state, {
      type: 'SMART_MAINTAIN',
      target: { kind: 'hardware', instanceId: tower.id },
    });

    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.lastActionResult?.actionType).toBe('RESOLVE_INCIDENT');
    expect(state.engineer.activeTask?.kind).toBe('resolve_incident');
    expect(state.engineer.activeTask?.targetIncidentId).toBe('inc_test_cable');

    const resolveTicks =
      INCIDENTS_BY_ID.inc_network_cable_unplugged.resolution.durationTicks;
    for (let i = 0; i < resolveTicks; i++) {
      state = stepTick(state);
    }

    expect(state.activeIncidents).toHaveLength(0);
    const updatedTower = state.hardware.find((h) => h.id === tower.id)!;
    expect(updatedTower.status).toBe('ONLINE');
    const lastFb = state.recentFeedback[state.recentFeedback.length - 1];
    expect(lastFb?.text).toBe('Incidente resuelto');
    expect(lastFb?.targetHardwareId).toBe(tower.id);
  });

  it('Priority 1 (room & global): SMART_MAINTAIN on A/C runs filter maintenance without clearing overheating, while Firewall mitigates traffic spike', () => {
    let state = createInitialState({ seed: 202, initialBudget: 2000 });
    state = applyAction(state, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_cooling_ac_basic',
    });
    const acDeliveryTicks = HARDWARE_BY_ID.hw_cooling_ac_basic.deliveryTicks;
    for (let i = 0; i < acDeliveryTicks; i++) {
      state = stepTick(state);
    }
    const acDelivery = state.pendingDeliveries.find(
      (d) =>
        d.hardwareId === 'hw_cooling_ac_basic' &&
        d.status === 'DELIVERED_AT_DOOR',
    )!;
    expect(acDelivery).toBeDefined();
    state = applyAction(state, {
      type: 'START_INSTALL_DELIVERY',
      deliveryId: acDelivery.id,
    });
    expect(state.lastActionResult?.actionType).toBe('START_INSTALL_DELIVERY');
    for (let i = 0; i < HARDWARE_BY_ID.hw_cooling_ac_basic.installTicks; i++) {
      state = stepTick(state);
    }
    const ac = state.hardware.find((h) => h.category === 'cooling')!;

    // Trigger room overheating incident and tap A/C: performs filter maintenance only, incident persists until APPLY_INCIDENT_FIX
    state = {
      ...state,
      room: { ...state.room, temperatureC: 42.0 },
      activeIncidents: [
        {
          id: 'inc_heat_1',
          incidentId: 'inc_overheating',
          targetHardwareId: null,
          startedAtTick: state.tick,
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

    state = applyAction(state, {
      type: 'SMART_MAINTAIN',
      target: { kind: 'hardware', instanceId: ac.id },
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.lastActionResult?.actionType).toBe('MAINTAIN_HARDWARE');
    expect(state.activeIncidents).toHaveLength(1);

    // Resolve overheating via Debug Terminal APPLY_INCIDENT_FIX (COOL_SERVER)
    state = applyAction(state, {
      type: 'APPLY_INCIDENT_FIX',
      incidentId: 'inc_heat_1',
      fixType: 'COOL_SERVER',
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.activeIncidents).toHaveLength(0);

    // Trigger traffic spike and tap network switch/firewall
    const sw = state.hardware.find((h) => h.category === 'network')!;
    state = {
      ...state,
      activeIncidents: [
        {
          id: 'inc_spike_1',
          incidentId: 'inc_traffic_spike',
          targetHardwareId: null,
          startedAtTick: state.tick,
          remainingTicks: 30,
          trafficMultiplier: 3.0,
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
    state = applyAction(state, {
      type: 'SMART_MAINTAIN',
      target: { kind: 'hardware', instanceId: sw.id },
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.lastActionResult?.actionType).toBe('RESOLVE_INCIDENT');
    expect(state.engineer.activeTask?.targetIncidentId).toBe('inc_spike_1');
  });

  it('Priority 2 (Compute): cleans logs, boosts RPS efficiency, logs to syslog, and enforces cooldown', () => {
    const base = createInitialState({ seed: 303 });
    const tower = base.hardware.find((h) => h.category === 'compute')!;
    const spec = HARDWARE_BY_ID[tower.hardwareId];
    const nominalRps = spec.specs.kind === 'compute' ? spec.specs.nominalRps : 25;

    let state: GameState = {
      ...base,
      hardware: base.hardware.map((u) =>
        u.id === tower.id
          ? { ...u, diskUsedGb: 375, diskUsedRatio: 0.75, diskWarningLogged: true }
          : u,
      ),
    };

    const prevLogCount = state.logs.length;
    state = applyAction(state, {
      type: 'SMART_MAINTAIN',
      target: { kind: 'hardware', instanceId: tower.id },
    });

    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.lastActionResult?.actionType).toBe('MAINTAIN_HARDWARE');
    expect(state.logs.length).toBe(prevLogCount + 1);

    const maintained = state.hardware.find((h) => h.id === tower.id)!;
    expect(maintained.diskUsedRatio).toBeLessThan(0.5);
    expect(maintained.diskWarningLogged).toBe(false);
    expect(maintained.maintenanceCooldownRemaining).toBe(
      MAINTENANCE_CONFIG.computeCooldownTicks,
    );
    expect(maintained.maintenanceBoostRemainingTicks).toBe(
      MAINTENANCE_CONFIG.computeBoostDurationTicks,
    );

    const feedback = state.recentFeedback[state.recentFeedback.length - 1];
    expect(feedback?.text).toContain('Logs OK');
    expect(feedback?.targetHardwareId).toBe(tower.id);

    // Spam click immediately is rejected by cooldown
    const spammed = applyAction(state, {
      type: 'SMART_MAINTAIN',
      target: { kind: 'hardware', instanceId: tower.id },
    });
    expect(spammed.lastActionResult?.accepted).toBe(false);
    expect(spammed.lastActionResult?.reason).toContain('cooldown');

    // Step 1 tick: effectiveRps reflects temporary compute efficiency boost
    state = stepTick(state);
    const boostedTower = state.hardware.find((h) => h.id === tower.id)!;
    expect(boostedTower.effectiveRps).toBeCloseTo(
      nominalRps * (1 + MAINTENANCE_CONFIG.computeEfficiencyBonusRatio),
      2,
    );
    expect(boostedTower.maintenanceCooldownRemaining).toBe(
      MAINTENANCE_CONFIG.computeCooldownTicks - 1,
    );

    // Advance remaining cooldown ticks and verify maintenance is allowed again
    for (let i = 0; i < MAINTENANCE_CONFIG.computeCooldownTicks - 1; i++) {
      state = stepTick(state);
    }
    const readyAgain = applyAction(state, {
      type: 'SMART_MAINTAIN',
      target: { kind: 'hardware', instanceId: tower.id },
    });
    expect(readyAgain.lastActionResult?.accepted).toBe(true);
  });

  it('Priority 2 (Cooling A/C): cleans filters, drops room temperature immediately, and boosts active cooling', () => {
    let state = createInitialState({ seed: 404, initialBudget: 2000 });
    state = applyAction(state, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_cooling_ac_basic',
    });
    for (let i = 0; i < HARDWARE_BY_ID.hw_cooling_ac_basic.deliveryTicks; i++) {
      state = stepTick(state);
    }
    const acDelivery = state.pendingDeliveries.find(
      (d) =>
        d.hardwareId === 'hw_cooling_ac_basic' &&
        d.status === 'DELIVERED_AT_DOOR',
    )!;
    state = applyAction(state, {
      type: 'START_INSTALL_DELIVERY',
      deliveryId: acDelivery.id,
    });
    for (let i = 0; i < HARDWARE_BY_ID.hw_cooling_ac_basic.installTicks; i++) {
      state = stepTick(state);
    }
    const ac = state.hardware.find((h) => h.category === 'cooling')!;

    // Heat the room to 40°C and tap A/C
    state = {
      ...state,
      room: {
        ...state.room,
        temperatureC: 40.0,
        thermalShutdownActive: true,
        thermalState: 'shutdown',
      },
    };

    const beforeTemp = state.room.temperatureC;
    state = applyAction(state, {
      type: 'SMART_MAINTAIN',
      target: { kind: 'hardware', instanceId: ac.id },
    });

    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.room.temperatureC).toBeCloseTo(
      beforeTemp - MAINTENANCE_CONFIG.coolingTempDropC,
      2,
    );
    // Crossing below shutdownRecoveryTempC (38°C) clears shutdown immediately
    expect(state.room.thermalShutdownActive).toBe(false);
    expect(state.recentFeedback[state.recentFeedback.length - 1]?.text).toContain(
      `-${MAINTENANCE_CONFIG.coolingTempDropC.toFixed(1)}°C`,
    );

    // Step 1 tick and check boosted coolingCapacityUnits
    state = stepTick(state);
    const expectedCooling =
      THERMAL_CONFIG.passiveCoolingUnits +
      HARDWARE_BY_ID.hw_cooling_ac_basic.coolingCapacityUnits *
        (1 + MAINTENANCE_CONFIG.coolingBonusRatio);
    expect(state.room.coolingCapacityUnits).toBeCloseTo(expectedCooling, 2);
  });

  it('Priority 2 (Network Firewall/Switch): purges cache, boosts switch RPS ceiling, and damps traffic spikes', () => {
    const base = createInitialState({ seed: 505 });
    const sw = base.hardware.find((h) => h.hardwareId === 'hw_switch_basic')!;
    const swSpec = HARDWARE_BY_ID[sw.hardwareId].specs;
    const baseMaxRps = swSpec.kind === 'network' ? swSpec.maxRps : 120;

    // Compare incoming traffic during a spike with vs without network maintenance boost
    const withSpike: GameState = {
      ...base,
      activeIncidents: [
        {
          id: 'inc_spike_cmp',
          incidentId: 'inc_traffic_spike',
          targetHardwareId: null,
          startedAtTick: 0,
          remainingTicks: 20,
          trafficMultiplier: 3.0,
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

    const unboostedNext = stepTick(withSpike);
    const maintained = applyAction(withSpike, {
      type: 'MAINTAIN_HARDWARE',
      instanceId: sw.id,
    });
    expect(maintained.lastActionResult?.accepted).toBe(true);
    expect(
      maintained.recentFeedback[maintained.recentFeedback.length - 1]?.text,
    ).toContain('Caché OK');

    const boostedNext = stepTick(maintained);
    expect(boostedNext.traffic.switchCapacityRps).toBeCloseTo(
      baseMaxRps * (1 + MAINTENANCE_CONFIG.networkCapacityBonusRatio),
      2,
    );
    expect(boostedNext.traffic.incomingRps).toBeLessThan(
      unboostedNext.traffic.incomingRps,
    );
  });

  it('Priority 2 (UPS Power): reduces active room power draw while boost is active', () => {
    const base = createInitialState({ seed: 606, initialBudget: 3000 });
    let state: GameState = {
      ...base,
      research: {
        ...base.research,
        completedTechIds: ['tech_ups_surge_protection'],
      },
    };
    state = applyAction(state, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_ups_basic',
    });
    for (let i = 0; i < HARDWARE_BY_ID.hw_ups_basic.deliveryTicks; i++) {
      state = stepTick(state);
    }
    const upsDelivery = state.pendingDeliveries.find(
      (d) =>
        d.hardwareId === 'hw_ups_basic' && d.status === 'DELIVERED_AT_DOOR',
    )!;
    state = applyAction(state, {
      type: 'START_INSTALL_DELIVERY',
      deliveryId: upsDelivery.id,
    });
    for (let i = 0; i < HARDWARE_BY_ID.hw_ups_basic.installTicks; i++) {
      state = stepTick(state);
    }
    const ups = state.hardware.find((h) => h.category === 'power')!;

    const wattsBefore = state.room.currentPowerWatts;
    state = applyAction(state, {
      type: 'SMART_MAINTAIN',
      target: { kind: 'hardware', instanceId: ups.id },
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.room.currentPowerWatts).toBeCloseTo(
      wattsBefore * (1 - MAINTENANCE_CONFIG.powerDrawReductionRatio),
      2,
    );
    expect(state.recentFeedback[state.recentFeedback.length - 1]?.text).toContain(
      'UPS OK',
    );
  });

  it('Priority 2 (DevOps Desk): reduces engineer burnout, logs to syslog, emits feedback, and enforces cooldown', () => {
    const base = createInitialState({ seed: 707 });
    let state: GameState = {
      ...base,
      engineer: {
        ...base.engineer,
        burnout: 45,
      },
    };

    const prevLogs = state.logs.length;
    state = applyAction(state, {
      type: 'SMART_MAINTAIN',
      target: { kind: 'desk' },
    });

    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.lastActionResult?.actionType).toBe('DESK_QUICK_REST');
    expect(state.engineer.burnout).toBe(
      45 - MAINTENANCE_CONFIG.deskRestBurnoutReduction,
    );
    expect(state.engineer.deskRestCooldownRemaining).toBe(
      MAINTENANCE_CONFIG.deskRestCooldownTicks,
    );
    expect(state.logs.length).toBe(prevLogs + 1);
    const fb = state.recentFeedback[state.recentFeedback.length - 1];
    expect(fb?.targetKind).toBe('desk');
    expect(fb?.text).toBe(
      `-${MAINTENANCE_CONFIG.deskRestBurnoutReduction}% Estrés`,
    );

    // Immediate spam click on desk is rejected by cooldown
    const spammed = applyAction(state, {
      type: 'SMART_MAINTAIN',
      target: { kind: 'desk' },
    });
    expect(spammed.lastActionResult?.accepted).toBe(false);
    expect(spammed.lastActionResult?.reason).toContain('cooldown');

    // After cooldown ticks expire, desk quick rest works again
    for (let i = 0; i < MAINTENANCE_CONFIG.deskRestCooldownTicks; i++) {
      state = stepTick(state);
    }
    const restedAgain = applyAction(state, {
      type: 'SMART_MAINTAIN',
      target: { kind: 'desk' },
    });
    expect(restedAgain.lastActionResult?.accepted).toBe(true);
  });

  it('rejects maintenance during lockout/busy task and remains 100% deterministic and JSON-serializable', () => {
    const base = createInitialState({ seed: 808 });
    const tower = base.hardware.find((h) => h.category === 'compute')!;

    const lockedOut: GameState = {
      ...base,
      engineer: {
        ...base.engineer,
        burnout: 100,
        stateId: 'lockout',
        lockoutRemainingTicks: 10,
      },
    };
    const rejected = applyAction(lockedOut, {
      type: 'SMART_MAINTAIN',
      target: { kind: 'hardware', instanceId: tower.id },
    });
    expect(rejected.lastActionResult?.accepted).toBe(false);

    // Determinism & JSON round-trip check
    const runSequence = (seed: number): GameState => {
      let s = createInitialState({ seed });
      const srv = s.hardware.find((h) => h.category === 'compute')!;
      s = applyAction(s, {
        type: 'SMART_MAINTAIN',
        target: { kind: 'hardware', instanceId: srv.id },
      });
      s = stepTick(s);
      s = applyAction(s, {
        type: 'SMART_MAINTAIN',
        target: { kind: 'desk' },
      });
      return stepTick(s);
    };

    const runA = runSequence(909);
    const runB = runSequence(909);
    expect(runA).toEqual(runB);
    expect(JSON.parse(JSON.stringify(runA))).toEqual(runA);
  });
});
