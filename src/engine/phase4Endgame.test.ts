import { describe, expect, it } from 'vitest';
import {
  ERA4_UNLOCK_REQUIREMENT,
  HARDWARE_BY_ID,
  IAC_BLUEPRINT_CONFIG,
  OFFLINE_HANDOVER_CONFIG,
  RACK_CABINETS_BY_ID,
} from '../data/index.ts';
import {
  CURRENT_SAVE_VERSION,
  applyAction,
  computeOfflineHandover,
  createInitialState,
  deserializeGameState,
  getAchievementPassiveBonuses,
  getNextEraRequirement,
  getPrestigeBonuses,
  serializeGameState,
  stepTick,
} from './index.ts';

const QUIET_RNG = () => 0.9999;

describe('Phase 4 v2.0 Gold Master — Eras 3-4, IaC Blueprints, Prestige, Offline Handover, OKRs & v12 Migrations', () => {
  it('progresses cleanly Era 2 -> Era 3 -> Era 4 with roomTier 4 and $8,000 milestone bonus', () => {
    expect(getNextEraRequirement(3)).toBe(ERA4_UNLOCK_REQUIREMENT);
    expect(getNextEraRequirement(4)).toBeNull();

    let state = createInitialState({ seed: 901, initialBudget: 80_000 });
    state = {
      ...state,
      currentEra: 3,
      room: { ...state.room, roomTier: 3 },
      research: {
        ...state.research,
        completedTechIds: [
          ...state.research.completedTechIds,
          'tech_hypervisor_type1',
          'tech_room_expansion_tier2',
          'tech_vm_live_migration',
          'tech_k8s_orchestration',
          'tech_k8s_hpa_autoscaler',
          'tech_liquid_cooling_rack',
          'tech_gitops_control_plane',
        ],
      },
      eraProgress: {
        ...state.eraProgress,
        targetEra: 4,
        canAdvance: true,
        capstoneCompleted: true,
        sustainedRpsMet: true,
        slaMet: true,
        reputationMet: true,
        budgetMet: true,
      },
    };

    const moneyBefore = state.money;
    state = applyAction(state, { type: 'ADVANCE_ERA' });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.currentEra).toBe(4);
    expect(state.room.roomTier).toBe(4);
    expect(state.money).toBe(moneyBefore + 8000);
    expect(getNextEraRequirement(4)).toBeNull();
  });

  it('deploys IaC Blueprints atomically with 10% bulk discount and 2x delivery speed', () => {
    let state = createInitialState({ seed: 902, initialBudget: 120_000 });
    // Locked until tech_iac_blueprints completed
    const rejected = applyAction(state, {
      type: 'DEPLOY_IAC_BLUEPRINT',
      preset: 'k8s_pod_rack',
    });
    expect(rejected.lastActionResult?.accepted).toBe(false);

    state = {
      ...state,
      currentEra: 3,
      room: { ...state.room, roomTier: 3 },
      research: {
        ...state.research,
        completedTechIds: [
          ...state.research.completedTechIds,
          'tech_k8s_orchestration',
          'tech_iac_blueprints',
        ],
      },
    };

    const rawTotal =
      RACK_CABINETS_BY_ID.hw_rack_cabinet_5u.purchaseCost +
      HARDWARE_BY_ID.hw_switch_gigabit.purchaseCost +
      HARDWARE_BY_ID.hw_k8s_worker_node.purchaseCost * 2;
    const expectedCost = Math.round(
      rawTotal * (1 - IAC_BLUEPRINT_CONFIG.discountRatio),
    );
    const moneyBefore = state.money;
    const racksBefore = state.racks.length;
    const deliveriesBefore = state.pendingDeliveries.length;

    const deployed = applyAction(state, {
      type: 'DEPLOY_IAC_BLUEPRINT',
      preset: 'k8s_pod_rack',
    });
    expect(deployed.lastActionResult?.accepted).toBe(true);
    expect(deployed.money).toBe(moneyBefore - expectedCost);
    expect(deployed.racks.length).toBe(racksBefore + 1);
    expect(deployed.pendingDeliveries.length).toBe(deliveriesBefore + 3);
    const added = deployed.pendingDeliveries.slice(deliveriesBefore);
    for (const deliv of added) {
      const baseTicks = HARDWARE_BY_ID[deliv.hardwareId].deliveryTicks;
      expect(deliv.totalDeliveryTicks).toBe(
        Math.max(
          2,
          Math.round(baseTicks * IAC_BLUEPRINT_CONFIG.deliverySpeedMultiplier),
        ),
      );
    }
  });

  it('supports Prestige (Nuevo Campus) keeping achievements and granting permanent +10% bonuses', () => {
    let state = createInitialState({ seed: 903, initialBudget: 100_000 });
    // Rejected before Era 4
    expect(
      applyAction(state, { type: 'PRESTIGE_NEW_CAMPUS' }).lastActionResult
        ?.accepted,
    ).toBe(false);

    state = {
      ...state,
      currentEra: 4,
      saveEpoch: 2,
      achievements: {
        ...state.achievements,
        unlocked: [{ id: 'ach_first_rack_server', unlockedAtTick: 50 }],
        totalPoints: 15,
      },
    };
    const next = applyAction(state, { type: 'PRESTIGE_NEW_CAMPUS' });
    expect(next.lastActionResult?.accepted).toBe(true);
    expect(next.currentEra).toBe(1);
    expect(next.tick).toBe(0);
    expect(next.saveEpoch).toBe(3);
    expect(next.prestige.campusCount).toBe(1);
    expect(next.achievements.unlocked).toHaveLength(1);
    const bonuses = getPrestigeBonuses(next.prestige);
    expect(bonuses.revenueMultiplier).toBe(1.1);
    expect(bonuses.researchSpeedMultiplier).toBe(1.1);
    expect(bonuses.startingBudgetBonus).toBe(250);
  });

  it('calculates respectful Offline Shift Handover bounded to 8h with zero catastrophes and I+D progress', () => {
    let state = createInitialState({ seed: 904, initialBudget: 5000 });
    for (let i = 0; i < 15; i++) {
      state = stepTick(state, QUIET_RNG);
    }
    state = {
      ...state,
      research: {
        ...state.research,
        activeResearch: {
          techId: 'tech_bash_logrotate',
          startedAtTick: 10,
          remainingTicks: 10,
          totalTicks: 15,
        },
      },
    };

    // Too short -> null
    expect(computeOfflineHandover(state, 30)).toBeNull();

    // 24 hours away -> clamped to 8h (28,800s -> 480 shift ticks)
    const after = applyAction(state, {
      type: 'APPLY_OFFLINE_HANDOVER',
      elapsedSeconds: 86_400,
    });
    expect(after.lastActionResult?.accepted).toBe(true);
    const rep = after.offlineHandover.pendingReport;
    expect(rep).not.toBeNull();
    expect(rep?.elapsedSeconds).toBe(OFFLINE_HANDOVER_CONFIG.maxAwaySeconds);
    expect(rep?.shiftTicks).toBe(480);
    expect(rep?.moneyEarned).toBeGreaterThanOrEqual(0);
    expect(rep?.incidentsPrevented).toBe(0);
    expect(after.activeIncidents.length).toBe(state.activeIncidents.length);
    expect(after.research.activeResearch).toBeNull();
    expect(after.research.completedTechIds).toContain('tech_bash_logrotate');
    expect(rep?.completedTechName).toBeTruthy();

    const dismissed = applyAction(after, { type: 'DISMISS_OFFLINE_HANDOVER' });
    expect(dismissed.offlineHandover.pendingReport).toBeNull();
  });

  it('tracks Sprint OKRs, grants CLAIM_OKR_REWARD, allows zero-penalty SKIP_OKR, and computes achievement passive bonuses', () => {
    // Zero bonuses with empty unlocked list
    expect(getAchievementPassiveBonuses([])).toEqual({
      revenueBonus: 0,
      incidentRiskReduction: 0,
      coolingEfficiencyBonus: 0,
    });
    const bonusSample = getAchievementPassiveBonuses([
      { id: 'ach_first_rack_server', unlockedAtTick: 1 },
      { id: 'ach_devops_zen', unlockedAtTick: 300 },
      { id: 'ach_cold_aisle_tier3', unlockedAtTick: 400 },
    ]);
    expect(bonusSample.revenueBonus).toBe(0.005);
    expect(bonusSample.incidentRiskReduction).toBe(0.025);
    expect(bonusSample.coolingEfficiencyBonus).toBe(0.025);

    let state = createInitialState({ seed: 905, initialBudget: 3000 });
    expect(state.okrs.activeOkr).not.toBeNull();
    const initialOkrId = state.okrs.activeOkr!.okrId;
    const repBefore = state.sla.reputation;

    // Skip without penalty
    const skipped = applyAction(state, { type: 'SKIP_OKR' });
    expect(skipped.lastActionResult?.accepted).toBe(true);
    expect(skipped.sla.reputation).toBe(repBefore);
    expect(skipped.okrs.activeOkr?.okrId).not.toBe(initialOkrId);

    // Complete SLA streak OKR over 30 quiet ticks and claim reward
    state = {
      ...state,
      okrs: {
        activeOkr: {
          okrId: 'okr_sla_steady_30',
          progress: 29,
          target: 30,
          completed: false,
          startedAtTick: 0,
          baselineValue: 0,
        },
        completedCount: 0,
        completedIds: [],
      },
    };
    state = stepTick(state, QUIET_RNG);
    expect(state.okrs.activeOkr?.completed).toBe(true);

    const moneyBefore = state.money;
    const claimed = applyAction(state, { type: 'CLAIM_OKR_REWARD' });
    expect(claimed.lastActionResult?.accepted).toBe(true);
    expect(claimed.money).toBeGreaterThan(moneyBefore);
    expect(claimed.okrs.completedCount).toBe(1);
    expect(claimed.okrs.completedIds).toContain('okr_sla_steady_30');
  });

  it('migrates legacy v0, v6, v8, v9, v10, and v11 Supabase-style payloads losslessly to v12', () => {
    expect(CURRENT_SAVE_VERSION).toBe(13);
    const live = stepTick(
      createInitialState({ seed: 906, initialBudget: 9500 }),
      QUIET_RNG,
    );
    const baseJson = JSON.parse(serializeGameState(live)) as Record<
      string,
      unknown
    >;

    for (const legacyVersion of [0, 6, 8, 9, 10, 11]) {
      const payload: Record<string, unknown> = {
        ...baseJson,
        saveVersion: legacyVersion,
      };
      delete payload.okrs;
      delete payload.prestige;
      delete payload.offlineHandover;
      if (legacyVersion < 11) {
        delete payload.automation;
        delete payload.crew;
        delete payload.postmortems;
      }
      if (legacyVersion < 10) {
        delete payload.difficulty;
        delete payload.financialCrisis;
        delete payload.upcomingWorldEvent;
      }

      const migrated = deserializeGameState(payload);
      expect(migrated.saveVersion).toBe(CURRENT_SAVE_VERSION);
      expect(migrated.money).toBe(live.money);
      expect(migrated.tick).toBe(live.tick);
      expect(migrated.okrs.activeOkr).not.toBeNull();
      expect(migrated.prestige.campusCount).toBe(0);
      expect(migrated.offlineHandover.pendingReport).toBeNull();
    }

    // Full v12 round-trip is bit-for-bit equal
    const rt = deserializeGameState(serializeGameState(live));
    expect(rt).toEqual(live);
  });
});
