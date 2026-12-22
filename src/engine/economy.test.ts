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
import type { GameState } from './index.ts';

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
    // Standard difficulty (0.70x SLA penalties): raw penalty = (400 * 0.25 + 75) * 0.70 = $122.50; 40% saved = $49
    expect(withRateLimit.money - withoutRateLimit.money).toBeCloseTo(49, 2);
  });

  it('opens Financial Crisis Committee in standard mode and triggers game_over bankruptcy in hardcore mode', () => {
    // 1. Standard mode: insolvency pauses for Financial Crisis Committee instead of destructive game_over
    let stdState = createInitialState({
      difficulty: 'standard',
      initialBudget: -900,
    });
    stdState = {
      ...stdState,
      hardware: stdState.hardware.map((u) =>
        u.category === 'compute' ? { ...u, status: 'OFFLINE_MANUAL' as const } : u,
      ),
    };
    for (let i = 0; i < 55 && stdState.status === 'running'; i++) {
      stdState = stepTick(stdState, QUIET_RNG);
    }
    expect(stdState.status).toBe('paused');
    expect(stdState.gameOverReason).toBeNull();
    expect(stdState.financialCrisis.active).toBe(true);

    // 2. Hardcore mode: insolvency triggers real permadeath game_over after bankruptcyGraceTicks
    let state = createInitialState({
      difficulty: 'hardcore',
      initialBudget: ECONOMY_CONFIG.overdraftLimit - 200,
    });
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

  it('does not trigger game_over under sustained low SLA or 0 reputation, instead reducing client traffic to the floor multiplier', () => {
    let state = createInitialState({ initialBudget: 50000 });
    // Power off compute server so availability stays at 0% across 5 full billing cycles (300 ticks, -10 rep/cycle -> 0)
    state = {
      ...state,
      hardware: state.hardware.map((u) =>
        u.category === 'compute' ? { ...u, status: 'OFFLINE_MANUAL' as const } : u,
      ),
    };

    for (let i = 0; i < SIMULATION_CONFIG.billingCycleTicks * 5; i++) {
      state = stepTick(state, QUIET_RNG);
    }

    expect(state.status).toBe('running');
    expect(state.gameOverReason).toBeNull();
    expect(state.sla.reputation).toBe(SLA_CONFIG.minReputation);
    expect(state.sla.lastCycleTier).toBe('critical_breach');
    expect(state.sla.trafficMultiplier).toBeCloseTo(
      SLA_CONFIG.minTrafficMultiplier,
      6,
    );
    expect(state.traffic.slaTrafficMultiplier).toBeCloseTo(
      SLA_CONFIG.minTrafficMultiplier,
      6,
    );
    expect(state.traffic.incomingRps).toBeLessThan(state.traffic.baseRps * 0.4);
  });

  it('reduces incoming clients and revenue when SLA is degraded and recovers both once high SLA is restored', () => {
    // Setup a well-provisioned room at tick 240 so organic demand is well above floorRps
    const makeHealthyRoom = (multiplier: number): GameState => {
      const base = createInitialState({ initialBudget: 50000 });
      const tower = base.hardware.find((h) => h.category === 'compute')!;
      const fw = base.hardware.find((h) => h.hardwareId === 'hw_firewall_edge')!;
      const basicSwitch = base.hardware.find(
        (h) => h.hardwareId === 'hw_switch_basic',
      )!;
      return {
        ...base,
        tick: 240,
        hardware: [
          fw,
          { ...basicSwitch, hardwareId: 'hw_switch_gigabit' as const },
          { ...tower, id: 'hw_c1', hardwareId: 'hw_rack_2u_ent' as const },
          { ...tower, id: 'hw_c2', hardwareId: 'hw_rack_2u_ent' as const },
        ],
        research: {
          ...base.research,
          completedTechIds: ['tech_bash_logrotate' as const],
        },
        sla: {
          ...base.sla,
          rollingSla: 1.0,
          trafficMultiplier: multiplier,
          availabilityHistory: new Array<number>(
            SIMULATION_CONFIG.slaRollingWindowTicks,
          ).fill(1.0),
        },
      };
    };

    // 1. Direct economic impact: low SLA traffic multiplier cuts incoming clients and tick revenue
    const fullDemandStep = stepTick(makeHealthyRoom(1.0), () => 0.5);
    const churnedDemandStep = stepTick(
      makeHealthyRoom(SLA_CONFIG.minTrafficMultiplier),
      () => 0.5,
    );

    expect(churnedDemandStep.traffic.incomingRps).toBeLessThan(
      fullDemandStep.traffic.incomingRps * 0.35,
    );
    expect(churnedDemandStep.economy.lastTickRevenue).toBeLessThan(
      fullDemandStep.economy.lastTickRevenue * 0.35,
    );

    // 2. End-to-end churn -> repair -> recovery cycle
    let state = makeHealthyRoom(1.0);
    // Shut down compute for 100 ticks to trigger severe SLA churn
    state = {
      ...state,
      hardware: state.hardware.map((u) =>
        u.category === 'compute' ? { ...u, status: 'OFFLINE_MANUAL' as const } : u,
      ),
    };
    for (let i = 0; i < 100; i++) {
      state = stepTick(state, QUIET_RNG);
    }
    expect(state.status).toBe('running');
    expect(state.sla.trafficMultiplier).toBeLessThan(0.5);

    const degradedMultiplier = state.sla.trafficMultiplier;

    // Bring compute back online with cooling so SLA recovers to ~100%
    state = {
      ...state,
      hardware: state.hardware.map((u) =>
        u.category === 'compute' ? { ...u, status: 'ONLINE' as const } : u,
      ),
      room: {
        ...state.room,
        temperatureC: 22.0,
        thermalShutdownActive: false,
      },
    };

    // Wait 1 tick online to measure initial post-outage revenue under degraded demand
    state = stepTick(state, () => 0.5);
    const revRightAfterFix = state.economy.lastTickRevenue;
    const rpsRightAfterFix = state.traffic.incomingRps;

    // Run 240 ticks of sustained high SLA (clears 60-tick window + recovers multiplier to 1.0)
    for (let i = 0; i < 240; i++) {
      // Keep room cool so thermal throttling doesn't interfere with SLA recovery test
      state = {
        ...state,
        room: { ...state.room, temperatureC: 22.0 },
      };
      state = stepTick(state, () => 0.5);
    }

    expect(state.status).toBe('running');
    expect(state.sla.rollingSla).toBeGreaterThanOrEqual(0.995);
    expect(state.sla.trafficMultiplier).toBeGreaterThan(degradedMultiplier);
    expect(state.sla.trafficMultiplier).toBeCloseTo(
      SLA_CONFIG.maxTrafficMultiplier,
      6,
    );
    expect(state.traffic.incomingRps).toBeGreaterThan(rpsRightAfterFix * 2);
    expect(state.economy.lastTickRevenue).toBeGreaterThan(revRightAfterFix * 2);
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
