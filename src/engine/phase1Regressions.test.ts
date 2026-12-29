import { describe, expect, it } from 'vitest';
import {
  ECONOMY_CONFIG,
  ERA2_UNLOCK_REQUIREMENT,
  HARDWARE_BY_ID,
  POWER_CONFIG,
  POWER_ZONE_CONFIG,
  RACK_CABINETS_BY_ID,
  ROOM_EXPANSIONS_BY_LEVEL,
  TECH_BY_ID,
  TELEMETRY_CONFIG,
} from '../data/index.ts';
import {
  applyAction,
  createInitialState,
  getEffectiveHardwarePrice,
  stepTick,
} from './index.ts';
import type { GameState } from './index.ts';

const QUIET_RNG = () => 0.9999;

describe('Phase 1 Engine Causal Fixes, Anti-Softlock Guardrails, Watchdog & Continuous Eras', () => {
  it('nullifies traffic revenue and servedRps on the exact tick the electrical breaker trips (causal Power -> Economy)', () => {
    const base = createInitialState({ seed: 707, initialBudget: 10000 });
    const srv = base.hardware.find((h) => h.hardwareId === 'hw_rack_1u')!;
    const fw = base.hardware.find((h) => h.hardwareId === 'hw_firewall_edge')!;
    const tor = {
      ...base.hardware.find((h) => h.hardwareId === 'hw_switch_basic')!,
      hardwareId: 'hw_switch_gigabit' as const,
    };

    // 24x 1U servers -> >4,000W at full load > 3,500W contracted grid. Start 1 tick before breaker trip.
    const servers = Array.from({ length: 24 }, (_, idx) => ({
      ...srv,
      id: `hw_ovl_${idx}`,
      rackId: null,
      hostname: `srv-ovl-${idx}`,
    }));

    const preTripState: GameState = {
      ...base,
      tick: 700,
      room: {
        ...base.room,
        contractedGridWatts: 3500,
        maxPowerWatts: 3500,
        overloadTicks: POWER_CONFIG.breakerTripDelayTicks - 1,
        isBreakerTripped: false,
        autoLoadSheddingEnabled: false,
        temperatureC: 22.0,
      },
      activeIncidents: [
        {
          id: 'inc_huge_load',
          incidentId: 'inc_traffic_spike',
          targetHardwareId: null,
          startedAtTick: 699,
          remainingTicks: 10,
          trafficMultiplier: 7.0,
          availabilitySum: 0,
          availabilitySamples: 0,
          watchdogTriggered: false,
          rootCause: null,
          isPowerOff: false,
          discoveredClues: [],
          symptomText: 'Pico masivo',
        },
      ],
      hardware: [
        fw,
        { ...fw, id: 'fw_2', hostname: 'fw-edge-02' },
        { ...fw, id: 'fw_3', hostname: 'fw-edge-03' },
        { ...fw, id: 'fw_4', hostname: 'fw-edge-04' },
        tor,
        ...servers,
      ],
    };

    const tripped = stepTick(preTripState, QUIET_RNG);
    expect(tripped.room.isBreakerTripped).toBe(true);
    expect(tripped.traffic.servedRps).toBe(0);
    expect(tripped.traffic.tickAvailability).toBe(0);
    expect(tripped.economy.lastTickRevenue).toBe(0);
    expect(tripped.economy.lastTickContractRevenue).toBe(0);
    expect(tripped.economy.lastTickVariableElectricity).toBe(0);
  });

  it('supports SELL_RACK_CABINET only on empty racks when at least 1 rack remains, refunding 40% salvage', () => {
    let state = createInitialState({ seed: 22, initialBudget: 10000 });
    const rack1Id = state.racks[0].id;

    // Cannot sell the sole remaining rack (even if empty) or a non-empty rack
    const rejectSole = applyAction(state, {
      type: 'SELL_RACK_CABINET',
      rackId: rack1Id,
    });
    expect(rejectSole.lastActionResult?.accepted).toBe(false);

    // Buy a second 5U rack cabinet (initially empty)
    state = applyAction(state, { type: 'BUY_RACK_CABINET' });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.racks).toHaveLength(2);
    const rack2Id = state.racks[1].id;

    // Cannot sell non-empty rack_1
    const rejectNonEmpty = applyAction(state, {
      type: 'SELL_RACK_CABINET',
      rackId: rack1Id,
    });
    expect(rejectNonEmpty.lastActionResult?.accepted).toBe(false);

    // Can sell empty rack_2 for 40% salvage refund
    const moneyBefore = state.money;
    state = applyAction(state, {
      type: 'SELL_RACK_CABINET',
      rackId: rack2Id,
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.racks).toHaveLength(1);
    expect(state.money).toBeCloseTo(
      moneyBefore +
        RACK_CABINETS_BY_ID.hw_rack_cabinet_5u.purchaseCost *
          ECONOMY_CONFIG.salvageRefundRate,
      6,
    );
  });

  it('blocks selling the sole Firewall or sole ToR when player cannot afford replacement (anti-softlock), but allows it when affordable', () => {
    const base = createInitialState({ seed: 33, initialBudget: 100 });
    const fw = base.hardware.find((h) => h.hardwareId === 'hw_firewall_edge')!;
    const tor = base.hardware.find((h) => h.hardwareId === 'hw_switch_basic')!;

    // At $100, salvage + cash cannot buy a replacement Firewall ($950) or ToR ($500)
    const blockedFw = applyAction(base, {
      type: 'SELL_HARDWARE',
      instanceId: fw.id,
    });
    expect(blockedFw.lastActionResult?.accepted).toBe(false);

    const blockedTor = applyAction(base, {
      type: 'SELL_HARDWARE',
      instanceId: tor.id,
    });
    expect(blockedTor.lastActionResult?.accepted).toBe(false);

    // With sufficient funds to afford replacement, selling succeeds
    const rich = { ...base, money: 5000 };
    const soldTor = applyAction(rich, {
      type: 'SELL_HARDWARE',
      instanceId: tor.id,
    });
    expect(soldTor.lastActionResult?.accepted).toBe(true);
    expect(soldTor.hardware.some((h) => h.id === tor.id)).toBe(false);
  });

  it('prevents double-charging when BUY_POWER_ZONE_UPGRADE runs while tech_power_zone_ups is already in research', () => {
    let state = createInitialState({ seed: 44, initialBudget: 10000 });
    const techCost = TECH_BY_ID.tech_power_zone_ups.moneyCost;
    const upgradeCost = POWER_ZONE_CONFIG.unlockCost;

    state = applyAction(state, {
      type: 'START_RESEARCH',
      techId: 'tech_power_zone_ups',
    });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.money).toBe(10000 - techCost);
    expect(state.research.activeResearch?.techId).toBe('tech_power_zone_ups');

    // Executing BUY_POWER_ZONE_UPGRADE refunds the in-progress tech cost before charging unlockCost
    state = applyAction(state, { type: 'BUY_POWER_ZONE_UPGRADE' });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.room.powerZoneUnlocked).toBe(true);
    expect(state.research.activeResearch).toBeNull();
    expect(state.research.completedTechIds).toContain('tech_power_zone_ups');
    expect(state.money).toBe(10000 - upgradeCost);
  });

  it('gives tech_watchdog_daemon real OOM mitigation (0.70x RPS floor, 0.60x OOM prob, pre-captured top clue, and 10t auto-restart)', () => {
    const base = createInitialState({ seed: 55, initialBudget: 10000, difficulty: 'hardcore' });
    const server = base.hardware.find((h) => h.category === 'compute')!;

    // Force an active inc_memory_leak_hang on the starter 1U server (90 RPS nominal), age 3t (< 10t auto-restart delay)
    const oomIncident = {
      id: 'inc_oom_test',
      incidentId: 'inc_memory_leak_hang' as const,
      targetHardwareId: server.id,
      startedAtTick: 118,
      remainingTicks: null,
      trafficMultiplier: null,
      availabilitySum: 0,
      availabilitySamples: 0,
      watchdogTriggered: false,
      rootCause: 'OOM' as const,
      isPowerOff: false,
      discoveredClues: [] as const,
      symptomText: 'Latencia extrema / memoria saturada',
    };

    const withoutWatchdog = stepTick(
      {
        ...base,
        tick: 120,
        activeIncidents: [oomIncident],
      },
      QUIET_RNG,
    );
    const withWatchdog = stepTick(
      {
        ...base,
        tick: 120,
        activeIncidents: [oomIncident],
        research: {
          ...base.research,
          completedTechIds: [
            'tech_bash_logrotate',
            'tech_basic_monitoring',
            'tech_watchdog_daemon',
          ],
        },
      },
      QUIET_RNG,
    );

    const srvNoWd = withoutWatchdog.hardware.find((h) => h.id === server.id)!;
    const srvWithWd = withWatchdog.hardware.find((h) => h.id === server.id)!;
    // Without Watchdog: 0.45x of 90 = 40.5 RPS; With Watchdog: 0.70x of 90 * (1 - 0.02 logrotate overhead) = 61.74 RPS
    expect(srvWithWd.effectiveRps).toBeGreaterThan(srvNoWd.effectiveRps * 1.4);
    expect(srvWithWd.effectiveRps).toBeCloseTo(90 * 0.98 * 0.7, 4);

    // Watchdog reduces stochastic OOM probability by 40% (0.004 -> 0.0024) and pre-populates 'top' clue on spawn
    const baseHighRamState: GameState = {
      ...base,
      tick: 260,
      incidentCooldowns: {
        ...base.incidentCooldowns,
        inc_psu_burnout: 50,
        inc_network_cable_unplugged: 50,
        inc_disk_full_logs: 50,
        inc_overheating: 50,
        inc_traffic_spike: 50,
      },
      hardware: base.hardware.map((h) =>
        h.id === server.id
          ? {
              ...h,
              memoryLeakRatio: 0.24,
              ramUsedRatio: 0.92,
              uptimeTicks: 260,
            }
          : h,
      ),
    };
    const highRamWithWatchdog: GameState = {
      ...baseHighRamState,
      research: {
        ...base.research,
        completedTechIds: [
          'tech_bash_logrotate',
          'tech_basic_monitoring',
          'tech_watchdog_daemon',
        ],
      },
    };
    // rng = 0.003 is below 0.004 (triggers without Watchdog) and above 0.0024 (suppressed with Watchdog)
    const noWdRoll = stepTick(baseHighRamState, () => 0.003);
    const withWdRoll = stepTick(highRamWithWatchdog, () => 0.003);
    expect(
      noWdRoll.activeIncidents.some(
        (i) => i.incidentId === 'inc_memory_leak_hang',
      ),
    ).toBe(true);
    expect(
      withWdRoll.activeIncidents.some(
        (i) => i.incidentId === 'inc_memory_leak_hang',
      ),
    ).toBe(false);

    // When OOM does trigger with Watchdog (rng = 0.0005 < 0.0024), 'top' clue is pre-captured
    const spawned = stepTick(highRamWithWatchdog, () => 0.0005);
    const spawnedOom = spawned.activeIncidents.find(
      (i) => i.incidentId === 'inc_memory_leak_hang',
    );
    expect(spawnedOom).toBeDefined();
    expect(spawnedOom?.watchdogTriggered).toBe(true);
    expect(spawnedOom?.discoveredClues).toContain('top');
  });

  it('emits 0 heat from compute nodes in THERMAL_SHUTDOWN (coherent with 0W draw)', () => {
    const base = createInitialState({ seed: 66, initialBudget: 10000 });
    const hotShutdownState: GameState = {
      ...base,
      room: {
        ...base.room,
        temperatureC: 46.0,
        thermalShutdownActive: true,
      },
      hardware: base.hardware.map((h) =>
        h.category === 'compute'
          ? { ...h, status: 'THERMAL_SHUTDOWN' as const, cpuLoadRatio: 0 }
          : h,
      ),
    };

    const stepped = stepTick(hotShutdownState, QUIET_RNG);
    // Only non-compute infra (5U cabinet + Edge FW + Basic ToR) emits heat; compute in THERMAL_SHUTDOWN emits 0
    const infraOnlyHeat =
      (RACK_CABINETS_BY_ID.hw_rack_cabinet_5u.powerDrawWatts +
        HARDWARE_BY_ID.hw_firewall_edge.powerDrawWatts +
        HARDWARE_BY_ID.hw_switch_basic.powerDrawWatts) *
      0.018;
    expect(stepped.room.heatOutputUnits).toBeCloseTo(infraOnlyHeat, 5);
  });

  it('supports continuous ADVANCE_ERA transition from Era 1 to Era 2, expanding roomTier, caps, and Era 2 unlocks', () => {
    const base = createInitialState({ seed: 77, initialBudget: 20000 });

    // Rejected before Era 2 milestones are met
    const premature = applyAction(base, { type: 'ADVANCE_ERA' });
    expect(premature.lastActionResult?.accepted).toBe(false);
    expect(premature.currentEra).toBe(1);

    // Satisfy Era 2 milestones + capstone tech
    const ready: GameState = {
      ...base,
      research: {
        ...base.research,
        completedTechIds: [
          'tech_cable_management',
          'tech_bash_logrotate',
          'tech_basic_monitoring',
          'tech_ups_surge_protection',
          'tech_gigabit_networking',
          'tech_watchdog_daemon',
          'tech_enterprise_hardware',
          ERA2_UNLOCK_REQUIREMENT.requiredTechId,
        ],
      },
      era2Progress: {
        ...base.era2Progress,
        sustainedRpsMet: true,
        slaMet: true,
        reputationMet: true,
        budgetMet: true,
        capstonePrereqsMet: true,
        capstoneCompleted: true,
      },
      eraProgress: {
        currentEra: 1,
        targetEra: 2,
        rollingServedRps: 350,
        sustainedRpsTicks: ERA2_UNLOCK_REQUIREMENT.sustainedTicks,
        sustainedRpsThreshold: ERA2_UNLOCK_REQUIREMENT.sustainedRpsThreshold,
        sustainedTicksRequired: ERA2_UNLOCK_REQUIREMENT.sustainedTicks,
        canAdvance: true,
        capstoneCompleted: true,
        sustainedRpsMet: true,
        slaMet: true,
        reputationMet: true,
        budgetMet: true,
      },
    };

    const moneyBefore = ready.money;
    const advanced = applyAction(ready, { type: 'ADVANCE_ERA' });
    expect(advanced.lastActionResult?.accepted).toBe(true);
    expect(advanced.status).toBe('running');
    expect(advanced.currentEra).toBe(2);
    expect(advanced.room.roomTier).toBe(2);
    expect(advanced.money).toBeGreaterThan(moneyBefore); // Milestone bonus

    // Purchasing Room Expansion Level 1 allows buying up to 8 5U cabinets (beyond initial 4) and Era 2 hw_blade_hypervisor
    let expanded: GameState = { ...advanced, money: 50000 };
    expanded = applyAction(expanded, { type: 'BUY_ROOM_EXPANSION' });
    expect(expanded.lastActionResult?.accepted).toBe(true);
    expect(expanded.room.roomExpansionLevel).toBe(1);
    for (let i = 0; i < ROOM_EXPANSIONS_BY_LEVEL[1].maxCabinets - 1; i++) {
      expanded = applyAction(expanded, { type: 'BUY_RACK_CABINET' });
      expect(expanded.lastActionResult?.accepted).toBe(true);
    }
    expect(expanded.racks).toHaveLength(ROOM_EXPANSIONS_BY_LEVEL[1].maxCabinets);

    const bladeCost = getEffectiveHardwarePrice(
      HARDWARE_BY_ID.hw_blade_hypervisor.purchaseCost,
      expanded.activeWorldEvent,
    );
    const withBlade = applyAction(expanded, {
      type: 'BUY_HARDWARE',
      hardwareId: 'hw_blade_hypervisor',
      rackId: expanded.racks[0].id,
    });
    expect(withBlade.lastActionResult?.accepted).toBe(true);
    expect(withBlade.money).toBe(expanded.money - bladeCost);
  });

  it('samples telemetryHistory every 5 ticks and keeps it strictly bounded at maxSamples (120)', () => {
    let state = createInitialState({ seed: 88, initialBudget: 50000 });
    expect(state.telemetryHistory).toHaveLength(1);
    expect(state.telemetryHistory[0].tick).toBe(0);

    for (let i = 0; i < 650; i++) {
      state = stepTick(state, QUIET_RNG);
    }
    expect(state.telemetryHistory.length).toBe(TELEMETRY_CONFIG.maxSamples);
    const latest = state.telemetryHistory[state.telemetryHistory.length - 1];
    expect(latest.tick).toBe(650);
    expect(Number.isFinite(latest.money)).toBe(true);
    expect(Number.isFinite(latest.watts)).toBe(true);
    expect(Number.isFinite(latest.tempC)).toBe(true);
    expect(latest.sla).toBeGreaterThanOrEqual(0);
    expect(latest.sla).toBeLessThanOrEqual(100);
  });
});
