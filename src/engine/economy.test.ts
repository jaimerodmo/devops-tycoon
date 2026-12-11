import { describe, expect, it } from 'vitest';
import {
  ECONOMY_CONFIG,
  SIMULATION_CONFIG,
  SLA_CONFIG,
} from '../data/index.ts';
import {
  applyAction,
  createInitialState,
  createSeededRng,
  stepTick,
} from './index.ts';

const QUIET_RNG = () => 0.9999;

describe('Economy, SLA billing cycles, speed/pause, defeat conditions, and determinism', () => {
  it('calculates positive starter cashflow and awards +15% SLA excellent bonus at tick 60', () => {
    let state = createInitialState();

    // Run 59 ticks with ample capacity (add a Rack 1U online so starter doesn't saturate around tick 40)
    const starterTower = state.hardware.find((h) => h.category === 'compute')!;
    state = {
      ...state,
      hardware: [
        ...state.hardware,
        {
          ...starterTower,
          id: 'hw_extra_1u',
          hardwareId: 'hw_rack_1u',
          hostname: 'srv-rack1u-03',
        },
      ],
    };

    for (let i = 0; i < SIMULATION_CONFIG.billingCycleTicks - 1; i++) {
      state = stepTick(state, QUIET_RNG);
    }
    expect(state.economy.lastTickNetIncome).toBeGreaterThan(0);
    const cycleRevBeforeClose = state.economy.cycleRevenue;
    const repBeforeClose = state.sla.reputation;

    // Tick 60 closes billing cycle #1 with ~100% rolling SLA -> excellent (+15% bonus, +3 rep)
    state = stepTick(state, QUIET_RNG);
    expect(state.economy.billingCycleCount).toBe(1);
    expect(state.sla.lastCycleTier).toBe('excellent');
    expect(state.sla.reputation).toBe(repBeforeClose + 3);
    expect(cycleRevBeforeClose).toBeGreaterThan(0);
    expect(state.economy.cycleRevenue).toBe(0);
  });

  it('reduces SLA cycle economic penalties when rate limiting was active in the cycle', () => {
    // Compare two identical degraded cycles: one without rate limiting, one with rate limiting
    const makeDegradedCycleEndState = (rateLimitUsed: boolean) => {
      const base = createInitialState({ initialBudget: 1000 });
      return {
        ...base,
        tick: 59,
        hardware: base.hardware.map((u) =>
          u.category === 'compute' ? { ...u, status: 'OFFLINE_MANUAL' as const } : u,
        ),
        economy: {
          ...base.economy,
          cycleRevenue: 400,
        },
        sla: {
          ...base.sla,
          rollingSla: 0.5,
          availabilityHistory: new Array<number>(59).fill(0.5),
        },
        traffic: {
          ...base.traffic,
          rateLimitUsedInCycle: rateLimitUsed,
        },
      };
    };

    const withoutRateLimit = stepTick(
      makeDegradedCycleEndState(false),
      QUIET_RNG,
    );
    const withRateLimit = stepTick(makeDegradedCycleEndState(true), QUIET_RNG);

    expect(withoutRateLimit.sla.lastCycleTier).toBe('critical_breach');
    expect(withRateLimit.sla.lastCycleTier).toBe('critical_breach');
    // Raw penalty = 400 * 0.5 + 150 = $350; with 40% reduction = $210 -> saves $140
    expect(withRateLimit.money - withoutRateLimit.money).toBeCloseTo(140, 2);
  });

  it('triggers game_over due to bankruptcy after bankruptcyGraceTicks below overdraftLimit', () => {
    let state = createInitialState({
      initialBudget: ECONOMY_CONFIG.overdraftLimit - 200,
    });
    // Shut down compute so revenue is 0 and money remains below overdraftLimit
    state = {
      ...state,
      hardware: state.hardware.map((u) =>
        u.category === 'compute' ? { ...u, status: 'OFFLINE_MANUAL' as const } : u,
      ),
    };

    for (let i = 0; i < ECONOMY_CONFIG.bankruptcyGraceTicks - 1; i++) {
      state = stepTick(state, QUIET_RNG);
      expect(state.status).toBe('running');
    }

    state = stepTick(state, QUIET_RNG);
    expect(state.status).toBe('game_over');
    expect(state.gameOverReason).toBe('bankruptcy');

    // Further ticks do not advance once game_over
    const frozen = stepTick(state, QUIET_RNG);
    expect(frozen.tick).toBe(state.tick);
  });

  it('triggers game_over after 3 consecutive critical SLA breach cycles (< 80%)', () => {
    let state = createInitialState({ initialBudget: 50000 });
    // Power off compute server so availability is 0% every tick
    state = {
      ...state,
      hardware: state.hardware.map((u) =>
        u.category === 'compute' ? { ...u, status: 'OFFLINE_MANUAL' as const } : u,
      ),
      sla: {
        ...state.sla,
        reputation: 90, // keep reputation > 0 so SLA streak triggers first
      },
    };

    for (let i = 0; i < SIMULATION_CONFIG.billingCycleTicks * 3; i++) {
      state = stepTick(state, QUIET_RNG);
    }

    expect(state.sla.consecutiveCriticalBreachCycles).toBe(
      SLA_CONFIG.consecutiveBreachCyclesForGameOver,
    );
    expect(state.status).toBe('game_over');
    expect(state.gameOverReason).toBe('sla_breach');
  });

  it('triggers game_over when reputation drops to 0', () => {
    const base = createInitialState({ initialBudget: 50000 });
    const aboutToChurn = {
      ...base,
      tick: 59,
      hardware: base.hardware.map((u) =>
        u.category === 'compute' ? { ...u, status: 'OFFLINE_MANUAL' as const } : u,
      ),
      sla: {
        ...base.sla,
        reputation: 10,
        availabilityHistory: new Array<number>(59).fill(0.0),
      },
    };

    const next = stepTick(aboutToChurn, QUIET_RNG);
    expect(next.sla.reputation).toBe(0);
    expect(next.status).toBe('game_over');
    expect(next.gameOverReason).toBe('reputation_depleted');
  });

  it('pauses and resumes cleanly via SET_SPEED, PAUSE, and RESUME', () => {
    let state = createInitialState();

    state = applyAction(state, { type: 'SET_SPEED', speed: 0 });
    expect(state.status).toBe('paused');
    expect(state.speed).toBe(0);

    const pausedStep = stepTick(state, QUIET_RNG);
    expect(pausedStep.tick).toBe(0);

    state = applyAction(state, { type: 'SET_SPEED', speed: 4 });
    expect(state.status).toBe('running');
    expect(state.speed).toBe(4);

    state = stepTick(state, QUIET_RNG);
    expect(state.tick).toBe(1);

    state = applyAction(state, { type: 'PAUSE' });
    expect(state.status).toBe('paused');
    state = applyAction(state, { type: 'RESUME' });
    expect(state.status).toBe('running');
    expect(state.speed).toBe(1);
  });

  it('is 100% deterministic with default seeded PRNG and with injected createSeededRng', () => {
    let runA = createInitialState({ seed: 2026 });
    let runB = createInitialState({ seed: 2026 });

    for (let i = 0; i < 150; i++) {
      runA = stepTick(runA);
      runB = stepTick(runB);
    }
    expect(runA).toEqual(runB);

    const rng1 = createSeededRng(999);
    const rng2 = createSeededRng(999);
    let injA = createInitialState({ seed: 1 });
    let injB = createInitialState({ seed: 2 });
    for (let i = 0; i < 100; i++) {
      injA = stepTick(injA, rng1);
      injB = stepTick(injB, rng2);
    }
    expect(injA.money).toBe(injB.money);
    expect(injA.traffic).toEqual(injB.traffic);
    expect(injA.activeIncidents).toEqual(injB.activeIncidents);
  });
});
