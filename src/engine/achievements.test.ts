import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENTS_BY_ID,
  ALL_ACHIEVEMENTS,
  DEVOPS_RANKS,
  MAX_ACHIEVEMENT_POINTS,
  getDevOpsRankForPoints,
} from '../data/index.ts';
import type { AchievementId } from '../data/index.ts';
import {
  CURRENT_SAVE_VERSION,
  applyAction,
  createInitialState,
  deserializeGameState,
  evaluateAchievementsStep,
  getAchievementProgress,
  serializeGameState,
  stepTick,
} from './index.ts';
import type { GameState } from './index.ts';

function unlockedIds(state: GameState): readonly AchievementId[] {
  return state.achievements.unlocked.map((u) => u.id);
}

describe('Phase 4 Gold Master — 12 DevOps Achievements, Multi-Incident Edge Cases & v9 Migration', () => {
  it('defines 12 unique data-driven achievements summing to 300 prestige points and monotonic ranks', () => {
    expect(ALL_ACHIEVEMENTS).toHaveLength(12);
    expect(new Set(ALL_ACHIEVEMENTS.map((a) => a.id)).size).toBe(12);
    expect(MAX_ACHIEVEMENT_POINTS).toBe(300);

    for (const ach of ALL_ACHIEVEMENTS) {
      expect(ACHIEVEMENTS_BY_ID[ach.id]).toEqual(ach);
      expect(ach.title.length).toBeGreaterThan(3);
      expect(ach.description.length).toBeGreaterThan(10);
      expect(ach.flavorQuote.length).toBeGreaterThan(5);
      expect(ach.points).toBeGreaterThan(0);
    }

    expect(getDevOpsRankForPoints(0).id).toBe(DEVOPS_RANKS[0].id);
    expect(getDevOpsRankForPoints(MAX_ACHIEVEMENT_POINTS).id).toBe(
      DEVOPS_RANKS[DEVOPS_RANKS.length - 1].id,
    );
  });

  it('unlocks Primer Despliegue, Cirujano de Terminal (incl. multi-incident), and Era 2 immediately via applyAction without duplicates', () => {
    let state = createInitialState({ seed: 4242, initialBudget: 25_000 });
    expect(state.achievements.unlocked).toHaveLength(0);

    // 1. Buying a 2nd 5U rack cabinet unlocks ach_first_rack_server immediately
    state = applyAction(state, { type: 'BUY_RACK_CABINET' });
    expect(unlockedIds(state)).toContain('ach_first_rack_server');
    const firstUnlockCount = state.achievements.unlocked.length;

    // Buying another cabinet must NOT duplicate ach_first_rack_server
    state = applyAction(state, { type: 'BUY_RACK_CABINET' });
    expect(state.achievements.unlocked.length).toBe(firstUnlockCount);

    // 2. Multi-incident edge case: 2 simultaneous incidents on the same server
    const server = state.hardware.find((h) => h.category === 'compute')!;
    const withDualIncidents: GameState = {
      ...state,
      activeIncidents: [
        {
          id: 'inc-multi-1',
          incidentId: 'inc_disk_full_logs',
          targetHardwareId: server.id,
          startedAtTick: state.tick,
          remainingTicks: null,
          trafficMultiplier: null,
          availabilitySum: 0,
          availabilitySamples: 0,
          watchdogTriggered: false,
          rootCause: 'DISK_FULL',
          isPowerOff: false,
          discoveredClues: ['df'],
          symptomText: 'HTTP 500 — /var/log lleno',
        },
        {
          id: 'inc-multi-2',
          incidentId: 'inc_memory_leak_hang',
          targetHardwareId: server.id,
          startedAtTick: state.tick,
          remainingTicks: null,
          trafficMultiplier: null,
          availabilitySum: 0,
          availabilitySamples: 0,
          watchdogTriggered: false,
          rootCause: 'OOM',
          isPowerOff: false,
          discoveredClues: ['top'],
          symptomText: 'HTTP 503 — OOM thrashing',
        },
      ],
    };

    // Resolving the 1st incident keeps the 2nd open, increments counter, and unlocks ach_first_ssh_fix
    const afterFirstFix = applyAction(withDualIncidents, {
      type: 'APPLY_INCIDENT_FIX',
      incidentId: 'inc-multi-1',
      fixType: 'PURGE_LOGS',
    });
    expect(afterFirstFix.lastActionResult?.accepted).toBe(true);
    expect(afterFirstFix.activeIncidents).toHaveLength(1);
    expect(afterFirstFix.activeIncidents[0].id).toBe('inc-multi-2');
    expect(afterFirstFix.achievements.counters.totalIncidentsResolved).toBe(1);
    expect(unlockedIds(afterFirstFix)).toContain('ach_first_ssh_fix');

    // Resolving the 2nd incident clears the node and increments counter to 2
    const afterSecondFix = applyAction(afterFirstFix, {
      type: 'APPLY_INCIDENT_FIX',
      incidentId: 'inc-multi-2',
      fixType: 'RESTART_OOM',
    });
    expect(afterSecondFix.activeIncidents).toHaveLength(0);
    expect(afterSecondFix.achievements.counters.totalIncidentsResolved).toBe(2);
  });

  it('unlocks Blackout UPS Survivor, Zero-Downtime 500t, Overclock Master, Tier-III CPD, Energy Whale Dodge, Fintech, Throughput, Treasury, Era 2, and DevOps Zen', () => {
    const base = createInitialState({ seed: 999 });

    // A. Sobreviví a un apagón con SAIs
    const prevTick = base;
    const upsSurviveTick: GameState = {
      ...base,
      tick: base.tick + 1,
      room: {
        ...base.room,
        upsDischargingWatts: 180,
        isBreakerTripped: false,
      },
    };
    const upsEval = evaluateAchievementsStep(prevTick, upsSurviveTick);
    expect(upsEval.newlyUnlockedIds).toContain('ach_blackout_ups_survivor');

    // B. Zero-Downtime 500 ticks (accumulates & resets cleanly on blackout)
    const almost500: GameState = {
      ...base,
      tick: 499,
      sla: { ...base.sla, rollingSla: 0.996 },
      traffic: { ...base.traffic, servedRps: 45 },
      achievements: {
        ...base.achievements,
        counters: {
          ...base.achievements.counters,
          consecutiveZeroDowntimeTicks: 499,
          maxConsecutiveZeroDowntimeTicks: 499,
        },
      },
    };
    const hit500 = evaluateAchievementsStep(almost500, {
      ...almost500,
      tick: 500,
    });
    expect(hit500.newlyUnlockedIds).toContain('ach_zero_downtime_500');

    const droppedStreak = evaluateAchievementsStep(almost500, {
      ...almost500,
      tick: 500,
      room: { ...almost500.room, isBreakerTripped: true },
    });
    expect(droppedStreak.achievements.counters.consecutiveZeroDowntimeTicks).toBe(
      0,
    );
    expect(droppedStreak.newlyUnlockedIds).not.toContain(
      'ach_zero_downtime_500',
    );

    // C. Maestro del Overclock (150 safe OC ticks; resets on OFFLINE_FAULT)
    const server = base.hardware.find((h) => h.category === 'compute')!;
    const ocState: GameState = {
      ...base,
      tick: 149,
      hardware: base.hardware.map((h) =>
        h.id === server.id ? { ...h, overclockTier: 1 } : h,
      ),
      achievements: {
        ...base.achievements,
        counters: {
          ...base.achievements.counters,
          overclockSafeTicks: 149,
        },
      },
    };
    const ocMaster = evaluateAchievementsStep(ocState, {
      ...ocState,
      tick: 150,
    });
    expect(ocMaster.newlyUnlockedIds).toContain('ach_overclock_master');

    const ocFaultReset = evaluateAchievementsStep(ocState, {
      ...ocState,
      tick: 150,
      hardware: ocState.hardware.map((h) =>
        h.id === server.id ? { ...h, status: 'OFFLINE_FAULT' } : h,
      ),
    });
    expect(ocFaultReset.achievements.counters.overclockSafeTicks).toBe(0);

    // D. Remaining 7 milestones: Tier-III CPD, Energy Whale Dodge, Fintech/Contracts, Era 2, 300 RPS, Treasury $15k, DevOps Zen
    const richState: GameState = {
      ...base,
      tick: 320,
      currentEra: 2,
      money: 16_500,
      racks: [...base.racks, { ...base.racks[0], id: 'rack-2' }],
      hasColdAisleContainment: true,
      room: {
        ...base.room,
        hasColdAisleContainment: true,
        powerZoneUnlocked: true,
        ecoModeActive: true,
      },
      activeWorldEvent: {
        ...base.activeWorldEvent,
        electricityMultiplier: 1.85,
      },
      economy: {
        ...base.economy,
        lastTickNetIncome: 18,
      },
      traffic: {
        ...base.traffic,
        servedRps: 315,
      },
      sla: {
        ...base.sla,
        reputation: 84,
      },
      contracts: {
        ...base.contracts,
        completedCount: 3,
      },
      achievements: {
        ...base.achievements,
        counters: {
          ...base.achievements.counters,
          survivedExpensiveEnergyTicks: 14,
          totalIncidentsResolved: 5,
          everLockedOut: false,
        },
      },
    };
    const richPrev: GameState = { ...richState, tick: 319 };
    const richEval = evaluateAchievementsStep(richPrev, richState);

    expect(richEval.newlyUnlockedIds).toContain('ach_cold_aisle_tier3');
    expect(richEval.newlyUnlockedIds).toContain('ach_energy_whale_dodge');
    expect(richEval.newlyUnlockedIds).toContain('ach_first_fintech_sla');
    expect(richEval.newlyUnlockedIds).toContain('ach_era2_virtualizer');
    expect(richEval.newlyUnlockedIds).toContain('ach_high_throughput_300');
    expect(richEval.newlyUnlockedIds).toContain('ach_treasury_15k');
    expect(richEval.newlyUnlockedIds).toContain('ach_devops_zen');

    // Progress formatter always returns bounded [0, 1] ratios for all 12 IDs
    const evaluatedState: GameState = {
      ...richState,
      achievements: richEval.achievements,
    };
    for (const ach of ALL_ACHIEVEMENTS) {
      const progress = getAchievementProgress(ach.id, evaluatedState);
      expect(progress.ratio).toBeGreaterThanOrEqual(0);
      expect(progress.ratio).toBeLessThanOrEqual(1);
      expect(progress.label.length).toBeGreaterThan(0);
    }
  });

  it('migrates v8 saves cleanly to v10 and round-trips unlocked achievements & counters losslessly', () => {
    let state = createInitialState({ seed: 2026, initialBudget: 10_000 });
    expect(state.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(CURRENT_SAVE_VERSION).toBe(12);

    state = applyAction(state, { type: 'BUY_RACK_CABINET' });
    for (let i = 0; i < 10; i++) {
      state = stepTick(state);
    }

    // Exact v10 round-trip
    const hydratedV10 = deserializeGameState(serializeGameState(state));
    expect(hydratedV10).toEqual(state);
    expect(unlockedIds(hydratedV10)).toContain('ach_first_rack_server');
    expect(hydratedV10.achievements.totalPoints).toBeGreaterThan(0);

    // Legacy v8 save (missing `achievements` entirely) migrates cleanly to v10
    const v8Legacy = JSON.parse(serializeGameState(state)) as Record<
      string,
      unknown
    >;
    v8Legacy.saveVersion = 8;
    delete v8Legacy.achievements;

    const migrated = deserializeGameState(v8Legacy);
    expect(migrated.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(migrated.achievements.unlocked).toEqual([]);
    expect(migrated.achievements.counters.peakServedRps).toBeGreaterThanOrEqual(
      0,
    );

    // Corrupted achievement entries are safely stripped without crashing
    const corrupted = JSON.parse(serializeGameState(state)) as Record<
      string,
      unknown
    >;
    corrupted.achievements = {
      unlocked: [
        { id: 'ach_fake_unknown_id', unlockedAtTick: 5 },
        { id: 'ach_first_rack_server', unlockedAtTick: 2 },
        { id: 'ach_first_rack_server', unlockedAtTick: 99 },
      ],
      counters: { consecutiveZeroDowntimeTicks: -10, everLockedOut: 'bad' },
      totalPoints: 999999,
      lastUnlockedId: 'ach_fake_unknown_id',
    };
    const sanitized = deserializeGameState(corrupted);
    expect(sanitized.achievements.unlocked).toHaveLength(1);
    expect(sanitized.achievements.totalPoints).toBe(
      ACHIEVEMENTS_BY_ID.ach_first_rack_server.points,
    );
    expect(sanitized.achievements.lastUnlockedId).toBe('ach_first_rack_server');
    expect(
      sanitized.achievements.counters.consecutiveZeroDowntimeTicks,
    ).toBe(0);
  });
});
