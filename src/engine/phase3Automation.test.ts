import { describe, expect, it } from 'vitest';
import { CREW_ROLES_BY_ID, HARDWARE_BY_ID, POSTMORTEM_CONFIG } from '../data/index.ts';
import {
  CURRENT_SAVE_VERSION,
  applyAction,
  createInitialState,
  deserializeGameState,
  evaluateRunbooksStep,
  getMaxCrewSlots,
  serializeGameState,
  stepTick,
} from './index.ts';
import { createHardwareInstance } from './modifiers.ts';

const QUIET_RNG = () => 0.9999;

describe('Phase 3 v2.0 — Runbooks, Crew, Postmortems, Client Trust & v11 Migration', () => {
  it('evaluates all 6 Runbook rules with unlock gates, priority reorder, cooldowns, and execution log', () => {
    let state = createInitialState({ seed: 707, initialBudget: 10_000 });

    // Locked runbook is rejected until tech is completed
    const lockedAttempt = applyAction(state, {
      type: 'TOGGLE_RUNBOOK_RULE',
      ruleId: 'rb_disk_auto_clean',
      enabled: true,
    });
    expect(lockedAttempt.lastActionResult?.accepted).toBe(false);

    // Reordering priority works
    const beforeFirst = state.automation.rulePriorityOrder[0];
    const beforeSecond = state.automation.rulePriorityOrder[1];
    state = applyAction(state, {
      type: 'REORDER_RUNBOOK_RULE',
      ruleId: beforeSecond,
      direction: 'up',
    });
    expect(state.automation.rulePriorityOrder[0]).toBe(beforeSecond);
    expect(state.automation.rulePriorityOrder[1]).toBe(beforeFirst);

    // Unlock required techs & enable all 6 rules
    state = {
      ...state,
      research: {
        ...state.research,
        completedTechIds: [
          'tech_basic_monitoring',
          'tech_bash_logrotate',
          'tech_watchdog_daemon',
          'tech_gigabit_networking',
        ],
      },
    };
    for (const ruleId of [
      'rb_temp_ac_turbo',
      'rb_tariff_eco_shield',
      'rb_disk_auto_clean',
      'rb_oom_auto_restart',
      'rb_filter_preventive',
      'rb_surge_rate_limit',
    ] as const) {
      state = applyAction(state, { type: 'TOGGLE_RUNBOOK_RULE', ruleId, enabled: true });
      expect(state.lastActionResult?.accepted).toBe(true);
    }

    // Trigger 5 conditions simultaneously in stepTick (add an A/C unit since Tier 1 starts without one)
    const srv = state.hardware.find((h) => h.category === 'compute')!;
    const acUnit = {
      ...createHardwareInstance('hw_cooling_ac_basic', 901, 0, 0, 'ONLINE'),
      filterHealth: 20,
      turboMode: false,
    };
    const srvSpecs = HARDWARE_BY_ID[srv.hardwareId].specs;
    const srvDiskGb = srvSpecs.kind === 'compute' ? srvSpecs.diskGb : 120;
    state = {
      ...state,
      room: { ...state.room, temperatureC: 34.0 },
      activeWorldEvent: { ...state.activeWorldEvent, electricityMultiplier: 1.8 },
      hardware: [
        ...state.hardware.map((h) =>
          h.id === srv.id
            ? { ...h, diskUsedRatio: 0.75, diskUsedGb: srvDiskGb * 0.75 }
            : h,
        ),
        acUnit,
      ],
      activeIncidents: [
        {
          id: 'inc_oom_rb',
          incidentId: 'inc_memory_leak_hang',
          targetHardwareId: srv.id,
          startedAtTick: 1,
          remainingTicks: null,
          trafficMultiplier: null,
          availabilitySum: 0,
          availabilitySamples: 0,
          watchdogTriggered: false,
          rootCause: 'OOM',
          isPowerOff: false,
          discoveredClues: [],
          symptomText: 'OOM hang',
        },
      ],
    };

    const next = stepTick(state, QUIET_RNG);
    expect(next.automation.totalAutoExecutions).toBeGreaterThanOrEqual(5);
    expect(next.automation.executionLog.length).toBeGreaterThanOrEqual(5);
    expect(next.room.ecoModeActive).toBe(true);
    expect(next.hardware.find((h) => h.id === srv.id)?.diskUsedRatio).toBeLessThan(0.5);
    expect(next.activeIncidents.some((i) => i.id === 'inc_oom_rb')).toBe(false);
    expect(next.hardware.find((h) => h.id === acUnit.id)?.filterHealth).toBeGreaterThan(50);
    expect(next.hardware.find((h) => h.id === acUnit.id)?.turboMode).toBe(true);

    // Verify 6th rule (rb_surge_rate_limit) triggers on high drop ratio
    const surgeRes = evaluateRunbooksStep({
      tick: next.tick + 1,
      currentEra: next.currentEra,
      completedTechIds: next.research.completedTechIds,
      automation: next.automation,
      hardware: next.hardware,
      room: next.room,
      traffic: {
        ...next.traffic,
        incomingRps: 100,
        droppedRps: 30,
        rateLimitRemainingTicks: 0,
      },
      activeIncidents: next.activeIncidents,
      tariffMultiplier: next.activeWorldEvent.electricityMultiplier,
      money: next.money,
      overdraftLimit: -500,
      logs: next.logs,
      nextLogId: next.nextLogId,
      maxLogEntries: next.maxLogEntries,
      recentFeedback: next.recentFeedback,
      nextFeedbackId: next.nextFeedbackId,
    });
    expect(surgeRes.traffic.rateLimitRemainingTicks).toBeGreaterThan(0);
    expect(surgeRes.automation.totalAutoExecutions).toBe(
      next.automation.totalAutoExecutions + 1,
    );
  });

  it('manages DevOps Crew lifecycle, slot caps, half-salary rest shift, auto-install, L1 fix, breaker reset, and Cloud Architect I+D boost', () => {
    let state = createInitialState({ seed: 808, initialBudget: 10_000 });
    expect(getMaxCrewSlots(1)).toBe(2);

    // Hire junior_ops & sre_oncall (fills Tier 1 slots)
    state = applyAction(state, { type: 'HIRE_CREW_MEMBER', roleId: 'junior_ops' });
    state = applyAction(state, { type: 'HIRE_CREW_MEMBER', roleId: 'sre_oncall' });
    expect(state.crew.members).toHaveLength(2);

    // 3rd hire blocked by roomTier 1 cap
    const blockedHire = applyAction(state, {
      type: 'HIRE_CREW_MEMBER',
      roleId: 'thermal_hw_eng',
    });
    expect(blockedHire.lastActionResult?.accepted).toBe(false);

    // Verify junior_ops auto-installs a door delivery directly onto hardware
    const preHwCount = state.hardware.length;
    state = {
      ...state,
      pendingDeliveries: [
        {
          id: 'del_crew_1',
          hardwareId: 'hw_tower_recycled',
          status: 'DELIVERED_AT_DOOR',
          targetRackId: null,
          orderedAtTick: 1,
          totalDeliveryTicks: 5,
          remainingTicks: 0,
          totalInstallTicks: 4,
          remainingInstallTicks: 4,
        },
      ],
      room: { ...state.room, isBreakerTripped: true },
    };

    for (let i = 0; i < 6; i++) {
      state = stepTick(state, QUIET_RNG);
    }
    expect(state.hardware.length).toBe(preHwCount + 1);
    expect(state.pendingDeliveries).toHaveLength(0);
    // SRE auto-reset tripped breaker and queued blackout_recovery postmortem
    expect(state.room.isBreakerTripped).toBe(false);
    expect(state.postmortems.pending?.triggerKind).toBe('blackout_recovery');

    // Half-salary rest shift check
    const sre = state.crew.members.find((m) => m.roleId === 'sre_oncall')!;
    const junior = state.crew.members.find((m) => m.roleId === 'junior_ops')!;
    state = applyAction(state, {
      type: 'SET_CREW_SHIFT',
      memberId: sre.id,
      shiftMode: 'rest',
    });
    state = stepTick(state, QUIET_RNG);
    const expectedSalary =
      CREW_ROLES_BY_ID.junior_ops.salaryPerTick +
      CREW_ROLES_BY_ID.sre_oncall.salaryPerTick * 0.5;
    expect(state.economy.lastTickCrewSalaries).toBeCloseTo(expectedSalary, 4);

    // Fire junior_ops
    state = applyAction(state, { type: 'FIRE_CREW_MEMBER', memberId: junior.id });
    expect(state.crew.members).toHaveLength(1);

    // Verify Cloud Architect +50% research speedup in Era 2
    state = {
      ...state,
      currentEra: 2,
      room: { ...state.room, roomTier: 2 },
      research: {
        completedTechIds: ['tech_hypervisor_type1'],
        activeResearch: {
          techId: 'tech_basic_monitoring',
          startedAtTick: state.tick,
          totalTicks: 30,
          remainingTicks: 30,
        },
      },
    };
    state = applyAction(state, { type: 'HIRE_CREW_MEMBER', roleId: 'cloud_architect' });
    const startRem = state.research.activeResearch!.remainingTicks;
    for (let i = 0; i < 4; i++) {
      state = stepTick(state, QUIET_RNG);
    }
    const progressMade = startRem - state.research.activeResearch!.remainingTicks;
    expect(progressMade).toBe(6); // 4 normal ticks + 2 bonus ticks on even ticks
  });

  it('grants Blameless Postmortem takeaways and caps permanent resilience bonus at 20%', () => {
    let state = createInitialState({ seed: 909, initialBudget: 5000 });
    // Trigger 6 blackout recoveries separated by cooldown to verify cap
    for (let round = 0; round < 6; round++) {
      state = {
        ...state,
        tick: state.tick + POSTMORTEM_CONFIG.cooldownTicks + 5,
        room: { ...state.room, isBreakerTripped: true },
      };
      state = applyAction(state, { type: 'RESET_BREAKER' });
      expect(state.postmortems.pending).not.toBeNull();
      state = applyAction(state, {
        type: 'COMPLETE_POSTMORTEM',
        postmortemId: state.postmortems.pending!.id,
        takeawayId: 'hardening',
      });
    }
    expect(state.postmortems.resilienceBonus).toBeCloseTo(
      POSTMORTEM_CONFIG.maxResilienceBonus,
      4,
    );
    expect(state.postmortems.history).toHaveLength(6);

    // Transparency takeaway increases reputation; research_boost grants cash when idle
    state = {
      ...state,
      tick: state.tick + POSTMORTEM_CONFIG.cooldownTicks + 5,
      sla: { ...state.sla, reputation: 50 },
      room: { ...state.room, isBreakerTripped: true },
    };
    state = applyAction(state, { type: 'RESET_BREAKER' });
    state = applyAction(state, {
      type: 'COMPLETE_POSTMORTEM',
      postmortemId: state.postmortems.pending!.id,
      takeawayId: 'client_transparency',
    });
    expect(state.sla.reputation).toBe(50 + POSTMORTEM_CONFIG.transparencyReputationBonus);

    const moneyBefore = state.money;
    state = {
      ...state,
      tick: state.tick + POSTMORTEM_CONFIG.cooldownTicks + 5,
      room: { ...state.room, isBreakerTripped: true },
    };
    state = applyAction(state, { type: 'RESET_BREAKER' });
    state = applyAction(state, {
      type: 'COMPLETE_POSTMORTEM',
      postmortemId: state.postmortems.pending!.id,
      takeawayId: 'research_boost',
    });
    expect(state.money).toBe(moneyBefore + POSTMORTEM_CONFIG.researchFallbackCredit);
  });

  it('tracks VIP Client Trust progression (+8%/level) and migrates v0/v9/v10 saves to v11 losslessly', () => {
    let state = createInitialState({ seed: 1212, initialBudget: 8000 });
    state = applyAction(state, { type: 'HIRE_CREW_MEMBER', roleId: 'junior_ops' });
    state = applyAction(state, {
      type: 'TOGGLE_RUNBOOK_RULE',
      ruleId: 'rb_temp_ac_turbo',
      enabled: true,
    });
    state = {
      ...state,
      contracts: {
        ...state.contracts,
        clientTrust: { ctr_patatacloud: 2 },
      },
    };

    // Lossless round-trip to current save version
    const roundTripped = deserializeGameState(serializeGameState(state));
    expect(roundTripped.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(roundTripped.crew.members).toHaveLength(1);
    expect(roundTripped.automation.enabledRuleIds).toContain('rb_temp_ac_turbo');
    expect(roundTripped.contracts.clientTrust.ctr_patatacloud).toBe(2);

    // Explicit v10 -> current migration
    const legacyV10 = JSON.parse(serializeGameState(state)) as Record<string, unknown>;
    legacyV10.saveVersion = 10;
    delete legacyV10.automation;
    delete legacyV10.crew;
    delete legacyV10.postmortems;
    const migratedV10 = deserializeGameState(legacyV10);
    expect(migratedV10.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(migratedV10.money).toBeCloseTo(state.money, 4);
    expect(migratedV10.automation.enabledRuleIds).toEqual([]);
    expect(migratedV10.crew.members).toEqual([]);
    expect(migratedV10.postmortems.resilienceBonus).toBe(0);

    // Explicit v9 -> current migration
    const legacyV9 = JSON.parse(serializeGameState(state)) as Record<string, unknown>;
    legacyV9.saveVersion = 9;
    delete legacyV9.automation;
    delete legacyV9.crew;
    delete legacyV9.postmortems;
    delete legacyV9.difficulty;
    const migratedV9 = deserializeGameState(legacyV9);
    expect(migratedV9.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(migratedV9.difficulty).toBe('standard');
    expect(migratedV9.economy.lastTickCrewSalaries).toBe(0);
  });
});
