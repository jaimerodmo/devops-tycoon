import { describe, expect, it, vi } from 'vitest';
import {
  BAILOUT_CONFIG,
  COMPUTE_RESOURCE_CONFIG,
  DIFFICULTY_PROFILES_BY_ID,
  HARDWARE_BY_ID,
  POWER_CONFIG,
  THERMAL_CONFIG,
} from '../data/index.ts';
import {
  CLOUD_AUTOSAVE_MIN_INTERVAL_MS,
  createCloudSaveThrottler,
  resolveSaveConflict,
} from '../services/persistence.ts';
import type { CloudSaveResult, SaveEnvelope } from '../services/persistence.ts';
import {
  CURRENT_SAVE_VERSION,
  applyAction,
  createInitialState,
  deserializeGameState,
  serializeGameState,
  stepTick,
} from './index.ts';
import { getDerivedModifiers, getHardwarePowerWatts } from './modifiers.ts';
import type { GameState } from './index.ts';

const QUIET_RNG = () => 0.9999;

function forceFinancialCrisis(base: GameState): GameState {
  let state: GameState = {
    ...base,
    difficulty: 'standard',
    money: -900,
    hardware: base.hardware.map((u) =>
      u.category === 'compute' ? { ...u, status: 'OFFLINE_MANUAL' as const } : u,
    ),
  };
  for (let i = 0; i < 55 && !state.financialCrisis.active; i++) {
    state = stepTick(state, QUIET_RNG);
  }
  return state;
}

describe('Phase 1 v2.0 — Operación Respiro y Solvencia (Engine v10 + Persistence)', () => {
  it('supports difficulty profiles (cozy, standard, hardcore) and live SET_DIFFICULTY switching', () => {
    const def = createInitialState({ seed: 101 });
    expect(def.difficulty).toBe('standard');
    expect(def.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(CURRENT_SAVE_VERSION).toBeGreaterThanOrEqual(10);

    const cozy = applyAction(def, { type: 'SET_DIFFICULTY', difficulty: 'cozy' });
    expect(cozy.lastActionResult?.accepted).toBe(true);
    expect(cozy.difficulty).toBe('cozy');

    const hc = applyAction(cozy, { type: 'SET_DIFFICULTY', difficulty: 'hardcore' });
    expect(hc.lastActionResult?.accepted).toBe(true);
    expect(hc.difficulty).toBe('hardcore');

    // Verify cozy/standard have bailout enabled while hardcore has permadeath
    expect(DIFFICULTY_PROFILES_BY_ID.cozy.allowFinancialRescue).toBe(true);
    expect(DIFFICULTY_PROFILES_BY_ID.standard.allowFinancialRescue).toBe(true);
    expect(DIFFICULTY_PROFILES_BY_ID.hardcore.allowFinancialRescue).toBe(false);
    expect(DIFFICULTY_PROFILES_BY_ID.hardcore.allowBankruptcyGameOver).toBe(true);
  });

  it('migrates legacy v9 saves cleanly to CURRENT_SAVE_VERSION without losing progress, tech, era, or money', () => {
    let state = createInitialState({ seed: 2026, initialBudget: 4200 });
    state = applyAction(state, { type: 'BUY_RACK_CABINET' });
    for (let i = 0; i < 15; i++) {
      state = stepTick(state, QUIET_RNG);
    }

    const legacyV9 = JSON.parse(serializeGameState(state)) as Record<string, unknown>;
    legacyV9.saveVersion = 9;
    delete legacyV9.difficulty;
    delete legacyV9.saveEpoch;
    delete legacyV9.financialCrisis;
    delete legacyV9.upcomingWorldEvent;
    delete legacyV9.autoInstallQueueActive;

    const migrated = deserializeGameState(legacyV9);
    expect(migrated.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(migrated.tick).toBe(state.tick);
    expect(migrated.money).toBeCloseTo(state.money, 6);
    expect(migrated.racks.length).toBe(state.racks.length);
    expect(migrated.difficulty).toBe('standard');
    expect(migrated.saveEpoch).toBe(1);
    expect(migrated.room.autoLoadSheddingEnabled).toBe(true);
    expect(migrated.financialCrisis.active).toBe(false);
    expect(migrated.economy.activeLoanBalance).toBe(0);
    expect(migrated.economy.bailoutCount).toBe(0);
  });

  it('resolves cloud vs local save conflicts by saveEpoch first to prevent New Game resurrection', () => {
    const oldCloudState = { ...createInitialState({ seed: 1 }), tick: 1200, saveEpoch: 1 };
    const freshLocalReset = { ...createInitialState({ seed: 2 }), tick: 0, saveEpoch: 2 };

    const cloudEnv: SaveEnvelope = {
      saveVersion: CURRENT_SAVE_VERSION,
      state: oldCloudState,
      updatedAt: '2026-12-22T10:00:00.000Z',
      tick: 1200,
      saveEpoch: 1,
    };
    const localEnv: SaveEnvelope = {
      saveVersion: CURRENT_SAVE_VERSION,
      state: freshLocalReset,
      updatedAt: '2026-12-22T09:59:59.000Z',
      tick: 0,
      saveEpoch: 2,
    };

    const resolved = resolveSaveConflict(localEnv, cloudEnv);
    expect(resolved.source).toBe('local');
    expect(resolved.envelope?.state.tick).toBe(0);
    expect(resolved.envelope?.saveEpoch).toBe(2);

    // Within same saveEpoch, higher tick still wins cleanly
    const sameEpochOlderLocal: SaveEnvelope = {
      ...localEnv,
      saveEpoch: 1,
      tick: 400,
      state: { ...freshLocalReset, saveEpoch: 1, tick: 400 },
    };
    const resolvedSameEpoch = resolveSaveConflict(sameEpochOlderLocal, cloudEnv);
    expect(resolvedSameEpoch.source).toBe('cloud');
    expect(resolvedSameEpoch.envelope?.tick).toBe(1200);
  });

  it('throttles cloud writes to >=35s intervals, honors force=true, and guards concurrent in-flight writes', async () => {
    let now = 100_000;
    const deferred: { resolve: ((res: CloudSaveResult) => void) | null } = {
      resolve: null,
    };
    const saveFn = vi.fn(
      async (_state: GameState) =>
        new Promise<CloudSaveResult>((res) => {
          deferred.resolve = res;
        }),
    );

    const throttler = createCloudSaveThrottler({
      minIntervalMs: CLOUD_AUTOSAVE_MIN_INTERVAL_MS,
      nowMs: () => now,
      saveFn,
    });

    const s0 = createInitialState();

    // First write starts immediately
    const p1 = throttler.save(s0);
    expect(saveFn).toHaveBeenCalledTimes(1);

    // Concurrent non-forced call while in-flight is skipped
    const skippedWhileBusy = await throttler.save(s0);
    expect(skippedWhileBusy.skipped).toBe(true);
    expect(saveFn).toHaveBeenCalledTimes(1);

    // Finish first write
    deferred.resolve?.({ ok: true, updatedAt: '2026-12-22T10:00:00.000Z' });
    expect((await p1).ok).toBe(true);

    // Call 5 seconds later is throttled
    now += 5_000;
    const throttled = await throttler.save(s0);
    expect(throttled.skipped).toBe(true);
    expect(saveFn).toHaveBeenCalledTimes(1);

    // Forced save bypasses throttle immediately
    const pForced = throttler.save(s0, { force: true });
    expect(saveFn).toHaveBeenCalledTimes(2);
    deferred.resolve?.({ ok: true, updatedAt: '2026-12-22T10:00:05.000Z' });
    expect((await pForced).ok).toBe(true);

    // After minIntervalMs passes, normal save succeeds again
    now += CLOUD_AUTOSAVE_MIN_INTERVAL_MS + 100;
    const pNext = throttler.save(s0);
    expect(saveFn).toHaveBeenCalledTimes(3);
    deferred.resolve?.({ ok: true, updatedAt: '2026-12-22T10:00:45.000Z' });
    expect((await pNext).ok).toBe(true);
  });

  it('modulates A/C compressor power proportionally to room temperature (inverter curve) and overrides on Turbo', () => {
    const base = createInitialState();
    const acSpec = HARDWARE_BY_ID.hw_cooling_ac_basic;
    const modifiers = getDerivedModifiers([]);
    const acUnit = {
      ...base.hardware[0],
      id: 'ac_inv',
      hardwareId: 'hw_cooling_ac_basic' as const,
      category: 'cooling' as const,
      status: 'ONLINE' as const,
      turboMode: false,
    };

    const atAmbient = getHardwarePowerWatts(
      acUnit,
      modifiers,
      [],
      false,
      THERMAL_CONFIG.ambientTempC,
    );
    const atMid = getHardwarePowerWatts(
      acUnit,
      modifiers,
      [],
      false,
      THERMAL_CONFIG.ambientTempC + THERMAL_CONFIG.coolingInverterTempSpanC / 2,
    );
    const atHot = getHardwarePowerWatts(
      acUnit,
      modifiers,
      [],
      false,
      THERMAL_CONFIG.ambientTempC + THERMAL_CONFIG.coolingInverterTempSpanC,
    );
    const atTurbo = getHardwarePowerWatts(
      { ...acUnit, turboMode: true },
      modifiers,
      [],
      false,
      THERMAL_CONFIG.ambientTempC,
    );

    expect(atAmbient).toBeCloseTo(acSpec.idlePowerDrawWatts, 6);
    expect(atMid).toBeCloseTo(
      (acSpec.idlePowerDrawWatts + acSpec.powerDrawWatts) / 2,
      6,
    );
    expect(atHot).toBeCloseTo(acSpec.powerDrawWatts, 6);
    expect(atTurbo).toBeCloseTo(
      acSpec.powerDrawWatts * THERMAL_CONFIG.acTurboPowerMultiplier,
      6,
    );
  });

  it('prevents breaker trips via Auto Load-Shedding (drops OC to 0 and engages Eco Mode) and toggles cleanly', () => {
    const base = createInitialState({ seed: 77, initialBudget: 25_000 });
    const fw = base.hardware.find((h) => h.hardwareId === 'hw_firewall_edge')!;
    const tor = {
      ...base.hardware.find((h) => h.hardwareId === 'hw_switch_basic')!,
      hardwareId: 'hw_switch_gigabit' as const,
    };
    const srvTpl = base.hardware.find((h) => h.hardwareId === 'hw_rack_1u')!;

    // 20x 1U servers on OC1 at 100% load: OC1 draws ~4350W > 3500W, dropping OC + Eco drops to ~2400W < 3500W!
    const servers = Array.from({ length: 20 }, (_, i) => ({
      ...srvTpl,
      id: `srv_ls_${i}`,
      rackId: null,
      hostname: `srv-ls-${i}`,
      overclockTier: 1 as const,
    }));

    const overloaded: GameState = {
      ...base,
      tick: 700,
      room: {
        ...base.room,
        contractedGridWatts: 3500,
        maxPowerWatts: 3500,
        autoLoadSheddingEnabled: true,
        ecoModeActive: false,
        temperatureC: 22.0,
      },
      activeIncidents: [
        {
          id: 'inc_spike_ls',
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
        { ...fw, id: 'fw_2', hostname: 'fw-2' },
        { ...fw, id: 'fw_3', hostname: 'fw-3' },
        { ...fw, id: 'fw_4', hostname: 'fw-4' },
        tor,
        ...servers,
      ],
    };

    const shed = stepTick(overloaded, QUIET_RNG);
    expect(shed.room.isBreakerTripped).toBe(false);
    expect(shed.room.overloadTicks).toBe(0);
    expect(shed.room.ecoModeActive).toBe(true);
    expect(
      shed.hardware
        .filter((h) => h.category === 'compute')
        .every((h) => h.overclockTier === 0),
    ).toBe(true);

    // TOGGLE_AUTO_LOAD_SHEDDING switches cleanly
    const toggledOff = applyAction(shed, {
      type: 'TOGGLE_AUTO_LOAD_SHEDDING',
      enabled: false,
    });
    expect(toggledOff.lastActionResult?.accepted).toBe(true);
    expect(toggledOff.room.autoLoadSheddingEnabled).toBe(false);
  });

  it('rides through micro-outages in degraded Eco Mode when UPS covers >=40% of load', () => {
    const base = createInitialState({ seed: 88, initialBudget: 25_000 });
    const fw = base.hardware.find((h) => h.hardwareId === 'hw_firewall_edge')!;
    const srvTpl = base.hardware.find((h) => h.hardwareId === 'hw_rack_1u')!;
    const rackUpsSpec = HARDWARE_BY_ID.hw_ups_basic;
    // Rack UPS discharges up to 2000W. Saturate 16x 1U (~2800W total) so UPS covers ~71% (>=40% partial ride-through)
    const servers = Array.from({ length: 16 }, (_, i) => ({
      ...srvTpl,
      id: `srv_ups_${i}`,
      rackId: null,
      hostname: `srv-ups-${i}`,
    }));
    const rackUps = {
      ...srvTpl,
      id: 'ups_partial',
      hardwareId: 'hw_ups_basic' as const,
      category: 'power' as const,
      rackId: null,
      hostname: 'ups-01',
      batteryWh: rackUpsSpec.specs.kind === 'power' ? rackUpsSpec.specs.batteryCapacityWh : 1000,
      batteryChargeRatio: 1,
    };

    const outageState: GameState = {
      ...base,
      tick: 700,
      room: {
        ...base.room,
        gridOutageRemainingTicks: 2,
        ecoModeActive: false,
      },
      activeIncidents: [
        {
          id: 'inc_spike_ups',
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
        ...base.hardware,
        { ...fw, id: 'fw_u2', hostname: 'fw-u2' },
        { ...fw, id: 'fw_u3', hostname: 'fw-u3' },
        { ...fw, id: 'fw_u4', hostname: 'fw-u4' },
        ...servers,
        rackUps,
      ],
    };

    const survived = stepTick(outageState, QUIET_RNG);
    expect(POWER_CONFIG.upsPartialRideThroughMinRatio).toBeCloseTo(0.4, 6);
    expect(survived.room.isBreakerTripped).toBe(false);
    expect(survived.room.ecoModeActive).toBe(true);
    expect(survived.room.upsDischargingWatts).toBeGreaterThan(0);
  });

  it('only advances memory leak when cpuLoadRatio >= 0.70 and uptimeTicks > 240', () => {
    const base = createInitialState({ seed: 99, initialBudget: 10_000 });
    const srv = base.hardware.find((h) => h.category === 'compute')!;

    // Low load (< 70% CPU) at high uptime: leak MUST NOT grow
    const lowLoadState: GameState = {
      ...base,
      tick: 5, // very low traffic -> < 35% load
      hardware: base.hardware.map((h) =>
        h.id === srv.id
          ? {
              ...h,
              uptimeTicks: COMPUTE_RESOURCE_CONFIG.memoryLeakStartUptimeTicks + 40,
              memoryLeakRatio: 0.05,
            }
          : h,
      ),
    };
    const afterLowLoad = stepTick(lowLoadState, QUIET_RNG);
    const srvLow = afterLowLoad.hardware.find((h) => h.id === srv.id)!;
    expect(srvLow.cpuLoadRatio).toBeLessThan(
      COMPUTE_RESOURCE_CONFIG.memoryLeakMinCpuLoadRatio,
    );
    expect(srvLow.memoryLeakRatio).toBeCloseTo(0.05, 6);

    // High load (>= 70% CPU) at high uptime: leak grows deterministically
    const highLoadState: GameState = {
      ...lowLoadState,
      tick: 600, // saturated 100% CPU load
    };
    const afterHighLoad = stepTick(highLoadState, QUIET_RNG);
    const srvHigh = afterHighLoad.hardware.find((h) => h.id === srv.id)!;
    expect(srvHigh.cpuLoadRatio).toBeGreaterThanOrEqual(
      COMPUTE_RESOURCE_CONFIG.memoryLeakMinCpuLoadRatio,
    );
    expect(srvHigh.memoryLeakRatio).toBeGreaterThan(0.05);
  });

  it('pre-rolls upcomingWorldEvent 15-20 ticks ahead and transitions into that exact forecast', () => {
    let state = createInitialState({ seed: 31415 });
    state = {
      ...state,
      activeWorldEvent: {
        ...state.activeWorldEvent,
        remainingTicks: 22,
      },
      upcomingWorldEvent: null,
    };

    // At 21t remaining, forecast not yet rolled
    state = stepTick(state, QUIET_RNG);
    expect(state.activeWorldEvent.remainingTicks).toBe(21);
    expect(state.upcomingWorldEvent).toBeNull();

    // At 20t remaining, forecast is deterministically pre-rolled
    state = stepTick(state, QUIET_RNG);
    expect(state.activeWorldEvent.remainingTicks).toBe(20);
    expect(state.upcomingWorldEvent).not.toBeNull();
    const forecastedId = state.upcomingWorldEvent!.id;
    expect(forecastedId).not.toBe(state.activeWorldEvent.id);

    // Step remaining 20 ticks -> activeWorldEvent becomes the exact forecasted edition!
    for (let i = 0; i < 20; i++) {
      state = stepTick(state, QUIET_RNG);
    }
    expect(state.activeWorldEvent.id).toBe(forecastedId);
    expect(state.upcomingWorldEvent).toBeNull();
  });

  it('supports bulk operations: RESET_ALL_OVERCLOCK, INSTALL_ALL_DELIVERIES chaining, and MAINTAIN_RACK', () => {
    let state = createInitialState({ seed: 515, initialBudget: 10_000 });
    const srv = state.hardware.find((h) => h.category === 'compute')!;

    // 1. RESET_ALL_OVERCLOCK resets all OC tiers to 0 in one action
    state = applyAction(state, {
      type: 'SET_SERVER_OVERCLOCK',
      nodeId: srv.id,
      tier: 2,
    });
    expect(state.hardware.find((h) => h.id === srv.id)?.overclockTier).toBe(2);
    state = applyAction(state, { type: 'RESET_ALL_OVERCLOCK' });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.hardware.find((h) => h.id === srv.id)?.overclockTier).toBe(0);

    // 2. INSTALL_ALL_DELIVERIES queues and chains 2 boxes at door automatically
    state = applyAction(state, { type: 'BUY_HARDWARE', hardwareId: 'hw_tower_recycled' });
    state = applyAction(state, { type: 'BUY_HARDWARE', hardwareId: 'hw_tower_recycled' });
    // Advance until both boxes arrive at door
    for (let i = 0; i < 20; i++) {
      state = stepTick(state, QUIET_RNG);
    }
    expect(
      state.pendingDeliveries.filter((d) => d.status === 'DELIVERED_AT_DOOR'),
    ).toHaveLength(2);

    state = applyAction(state, { type: 'INSTALL_ALL_DELIVERIES' });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.autoInstallQueueActive).toBe(true);

    // Step until queue completes both installations automatically
    for (let i = 0; i < 40; i++) {
      state = stepTick(state, QUIET_RNG);
    }
    expect(state.pendingDeliveries).toHaveLength(0);
    expect(state.autoInstallQueueActive).toBe(false);
    expect(
      state.hardware.filter((h) => h.hardwareId === 'hw_tower_recycled'),
    ).toHaveLength(2);

    // 3. MAINTAIN_RACK cleans disk logs and refreshes maintenance across the entire rack
    const rackId = state.racks[0].id;
    state = {
      ...state,
      hardware: state.hardware.map((h) =>
        h.rackId === rackId && h.category === 'compute'
          ? { ...h, diskUsedRatio: 0.85, diskUsedGb: 200 }
          : h,
      ),
    };
    state = applyAction(state, { type: 'MAINTAIN_RACK', rackId });
    expect(state.lastActionResult?.accepted).toBe(true);
    const maintainedSrv = state.hardware.find((h) => h.id === srv.id)!;
    expect(maintainedSrv.diskUsedRatio).toBeLessThan(0.5);
    expect(maintainedSrv.maintenanceBoostRemainingTicks).toBeGreaterThan(0);
  });

  it('executes all 3 Financial Crisis Committee rescue paths cleanly and blocks RESUME until resolved', () => {
    const base = createInitialState({ seed: 777, initialBudget: 1600 });
    const crisis = forceFinancialCrisis(base);
    expect(crisis.status).toBe('paused');
    expect(crisis.financialCrisis.active).toBe(true);

    // Cannot unpause while crisis committee is unresolved
    expect(applyAction(crisis, { type: 'RESUME' }).lastActionResult?.accepted).toBe(
      false,
    );
    expect(
      applyAction(crisis, { type: 'SET_SPEED', speed: 1 }).lastActionResult?.accepted,
    ).toBe(false);

    // Path A: Bridge Loan (repaid only from positive net income)
    const afterLoan = applyAction(crisis, {
      type: 'RESOLVE_FINANCIAL_CRISIS',
      option: 'bridge_loan',
    });
    expect(afterLoan.lastActionResult?.accepted).toBe(true);
    expect(afterLoan.status).toBe('running');
    expect(afterLoan.financialCrisis.active).toBe(false);
    expect(afterLoan.money).toBeGreaterThanOrEqual(
      BAILOUT_CONFIG.bridgeLoanMinHeadroom,
    );
    expect(afterLoan.economy.activeLoanBalance).toBeGreaterThan(0);
    expect(afterLoan.economy.bailoutCount).toBe(1);

    const initialDebt = afterLoan.economy.activeLoanBalance;

    // While server is OFF (negative net income), loan repayment MUST be $0 (never pushes player back into deficit!)
    const negativeTick = stepTick(afterLoan, QUIET_RNG);
    expect(negativeTick.economy.activeLoanBalance).toBe(initialDebt);

    // Once compute is back ON (positive net income), 20% of positive net income pays down debt
    const positiveTick = stepTick(
      {
        ...afterLoan,
        hardware: afterLoan.hardware.map((u) =>
          u.category === 'compute' ? { ...u, status: 'ONLINE' as const } : u,
        ),
      },
      QUIET_RNG,
    );
    expect(positiveTick.economy.activeLoanBalance).toBeLessThan(initialDebt);

    // Path B: VC Bridge Round (zero debt + temporary board SLA milestone)
    const afterVc = applyAction(crisis, {
      type: 'RESOLVE_FINANCIAL_CRISIS',
      option: 'vc_bridge_round',
    });
    expect(afterVc.lastActionResult?.accepted).toBe(true);
    expect(afterVc.status).toBe('running');
    expect(afterVc.money).toBeGreaterThanOrEqual(
      BAILOUT_CONFIG.vcRoundMinHeadroom,
    );
    expect(afterVc.financialCrisis.vcMilestone?.remainingTicks).toBe(
      BAILOUT_CONFIG.vcMilestoneDurationTicks,
    );

    // Path C: Restructuring (0-penalty contract exit + 75% salvage window + Eco Mode)
    const crisisWithContract: GameState = {
      ...crisis,
      contracts: {
        ...crisis.contracts,
        activeContracts: [
          ...crisis.contracts.activeContracts,
          {
            id: 'ctr_heavy',
            templateId: 'ctr_kebabdelivery',
            archetype: 'startup',
            clientName: 'KebabDelivery',
            demandRps: 40,
            surgeMultiplier: 1,
            surgeDurationTicks: 0,
            surgeIntervalTicks: 0,
            varianceRatio: 0,
            targetSla: 0.96,
            payoutPerTick: 4,
            completionBonus: 400,
            breachPenalty: 500,
            reputationSuccess: 5,
            reputationFailure: -8,
            isStarterBaseline: false,
            startedAtTick: 0,
            totalTicks: 100,
            remainingTicks: 50,
            availabilitySum: 40,
            availabilitySamples: 50,
            currentSla: 0.8,
            isSurgeActive: false,
          },
        ],
      },
    };
    const afterRestr = applyAction(crisisWithContract, {
      type: 'RESOLVE_FINANCIAL_CRISIS',
      option: 'restructuring',
    });
    expect(afterRestr.lastActionResult?.accepted).toBe(true);
    expect(afterRestr.status).toBe('running');
    expect(afterRestr.room.ecoModeActive).toBe(true);
    expect(afterRestr.economy.restructuringBoostRemainingTicks).toBe(
      BAILOUT_CONFIG.restructuringBoostDurationTicks,
    );
    // Non-starter contracts terminated at $0 penalty, starter baseline preserved
    expect(
      afterRestr.contracts.activeContracts.every((c) => c.isStarterBaseline),
    ).toBe(true);
    expect(afterRestr.money).toBeGreaterThanOrEqual(
      BAILOUT_CONFIG.restructuringBaseFloor,
    );
  });
});
