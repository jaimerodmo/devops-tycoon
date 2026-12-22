import { describe, expect, it } from 'vitest';
import { BURNOUT_CONFIG } from '../data/index.ts';
import { applyAction, createInitialState, stepTick } from './index.ts';

const NEVER_RNG = () => 0.9999;
const ALWAYS_MISTAKE_RNG = () => 0.0;

describe('Engineer burnout, combo stress, micro-breaks, fatigue mistakes, and lockout', () => {
  it('applies combo stress multiplier (1.25x) for rapid manual actions and passive recovery after idle delay', () => {
    let state = createInitialState();
    const tower = state.hardware.find((h) => h.category === 'compute')!;

    // First manual action: CLEAN_LOGS (+8 burnout, 4 ticks)
    state = applyAction(state, { type: 'CLEAN_LOGS', instanceId: tower.id });
    expect(state.engineer.burnout).toBe(8);

    // Finish task (4 ticks)
    for (let i = 0; i < 4; i++) {
      state = stepTick(state, NEVER_RNG);
    }
    expect(state.engineer.activeTask).toBeNull();
    // Still within 10-tick combo window (tick 4 - tick 0 = 4 <= 10)
    state = applyAction(state, { type: 'CLEAN_LOGS', instanceId: tower.id });
    expect(state.engineer.burnout).toBeCloseTo(
      8 + 8 * BURNOUT_CONFIG.comboStressMultiplier,
      6,
    );

    // Finish task (4 ticks -> tick 8, lastManualActionTick = 4)
    for (let i = 0; i < 4; i++) {
      state = stepTick(state, NEVER_RNG);
    }
    expect(state.engineer.activeTask).toBeNull();
    const burnoutAfterTask = state.engineer.burnout;

    // Wait 1 more tick (tick 9: 9 - 4 = 5 >= passiveRecoveryIdleDelayTicks) -> recovers -0.5
    state = stepTick(state, NEVER_RNG);
    expect(state.engineer.burnout).toBeCloseTo(
      burnoutAfterTask - BURNOUT_CONFIG.passiveRecoveryPerTick,
      6,
    );
  });

  it('reduces burnout via TAKE_MICRO_BREAK and enforces micro-break cooldown', () => {
    let state = createInitialState();
    state = {
      ...state,
      engineer: {
        ...state.engineer,
        burnout: 60,
        stateId: 'fatigued',
      },
    };

    state = applyAction(state, { type: 'TAKE_MICRO_BREAK' });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.engineer.activeTask?.kind).toBe('micro_break');

    // Cannot start another manual action during break
    const tower = state.hardware.find((h) => h.category === 'compute')!;
    const blocked = applyAction(state, {
      type: 'CLEAN_LOGS',
      instanceId: tower.id,
    });
    expect(blocked.lastActionResult?.accepted).toBe(false);

    for (let i = 0; i < BURNOUT_CONFIG.microBreakDurationTicks; i++) {
      state = stepTick(state, NEVER_RNG);
    }

    expect(state.engineer.activeTask).toBeNull();
    expect(state.engineer.burnout).toBe(
      60 - BURNOUT_CONFIG.microBreakBurnoutReduction,
    );
    expect(state.engineer.microBreakCooldownRemaining).toBe(
      BURNOUT_CONFIG.microBreakCooldownTicks,
    );

    // Immediate second break rejected due to cooldown
    const onCooldown = applyAction(state, { type: 'TAKE_MICRO_BREAK' });
    expect(onCooldown.lastActionResult?.accepted).toBe(false);
  });

  it('scales task duration when fatigued and triggers bounded human mistake retry', () => {
    let state = createInitialState();
    const tower = state.hardware.find((h) => h.category === 'compute')!;

    // Set fatigued state (50-79 -> 1.4x duration, 8% human mistake chance)
    state = {
      ...state,
      engineer: {
        ...state.engineer,
        burnout: 55,
        stateId: 'fatigued',
      },
    };

    // Base CLEAN_LOGS duration is 4 ticks -> ceil(4 * 1.4) = 6 ticks
    state = applyAction(state, { type: 'CLEAN_LOGS', instanceId: tower.id });
    expect(state.engineer.activeTask?.totalTicks).toBe(6);

    // Advance 6 ticks with ALWAYS_MISTAKE_RNG -> triggers exactly one retry (+ceil(4*0.5)=2 ticks)
    for (let i = 0; i < 6; i++) {
      state = stepTick(state, ALWAYS_MISTAKE_RNG);
    }
    expect(state.engineer.activeTask).not.toBeNull();
    expect(state.engineer.activeTask?.hasRetried).toBe(true);
    expect(state.engineer.activeTask?.remainingTicks).toBe(2);

    // Retry completes in 2 ticks without infinite loop even under ALWAYS_MISTAKE_RNG
    state = stepTick(state, ALWAYS_MISTAKE_RNG);
    state = stepTick(state, ALWAYS_MISTAKE_RNG);
    expect(state.engineer.activeTask).toBeNull();
  });

  it('triggers burnout lockout at 100, blocks manual actions, pauses research, and recovers to 60 after 20 ticks', () => {
    let state = createInitialState({ initialBudget: 2000 });
    const tower = state.hardware.find((h) => h.category === 'compute')!;

    // Start research so we can verify lockout pauses research
    state = applyAction(state, {
      type: 'START_RESEARCH',
      techId: 'tech_cable_management',
    });
    expect(state.research.activeResearch?.remainingTicks).toBe(20);

    // Push engineer to 96 burnout so next +8 action collapses to 100
    state = {
      ...state,
      engineer: {
        ...state.engineer,
        burnout: 96,
        stateId: 'critical',
      },
    };

    state = applyAction(state, { type: 'CLEAN_LOGS', instanceId: tower.id });
    expect(state.engineer.burnout).toBe(100);
    expect(state.engineer.stateId).toBe('lockout');
    expect(state.engineer.lockoutRemainingTicks).toBe(
      BURNOUT_CONFIG.lockoutDurationTicks,
    );

    // Manual actions rejected while locked out
    const blocked = applyAction(state, {
      type: 'REBOOT_SERVER',
      instanceId: tower.id,
    });
    expect(blocked.lastActionResult?.accepted).toBe(false);

    // Step 19 ticks: research must stay frozen at 20 remaining ticks
    for (let i = 0; i < BURNOUT_CONFIG.lockoutDurationTicks - 1; i++) {
      state = stepTick(state, NEVER_RNG);
    }
    expect(state.engineer.lockoutRemainingTicks).toBe(1);
    expect(state.research.activeResearch?.remainingTicks).toBe(20);

    // Final lockout tick recovers burnout to 35 (fresh) and resumes research on the next tick
    state = stepTick(state, NEVER_RNG);
    expect(state.engineer.lockoutRemainingTicks).toBe(0);
    expect(state.engineer.burnout).toBe(BURNOUT_CONFIG.lockoutRecoveryBurnout);
    expect(state.engineer.stateId).toBe('fresh');

    const afterRecovery = stepTick(state, NEVER_RNG);
    expect(afterRecovery.research.activeResearch?.remainingTicks).toBe(19);
  });
});
