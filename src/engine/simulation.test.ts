import { describe, expect, it } from 'vitest';
import {
  ERA1_TRAFFIC_CONFIG,
  ERA2_UNLOCK_REQUIREMENT,
  HARDWARE_BY_ID,
  SIMULATION_CONFIG,
  SLA_CONFIG,
  TECH_BY_ID,
  THERMAL_CONFIG,
} from '../data/index.ts';
import type { HardwareId, TechId } from '../data/index.ts';
import {
  applyAction,
  computeBaseTrafficRps,
  createInitialState,
  getDerivedModifiers,
  stepTick,
} from './index.ts';
import type { GameState } from './index.ts';

/**
 * Recursively asserts that no NaN or Infinity exists anywhere in the JSON state tree.
 */
function assertNoNonFiniteNumbers(value: unknown, path = 'state'): void {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`Non-finite number (${value}) detected at ${path}`);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertNoNonFiniteNumbers(value[i], `${path}[${i}]`);
    }
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, nested] of Object.entries(value)) {
      assertNoNonFiniteNumbers(nested, `${path}.${key}`);
    }
  }
}

/**
 * Asserts core domain invariants on every simulated tick (no illegal negatives, valid ranges).
 */
function assertStateInvariants(state: GameState): void {
  assertNoNonFiniteNumbers(state);

  expect(state.tick).toBeGreaterThanOrEqual(0);
  expect(state.engineer.burnout).toBeGreaterThanOrEqual(0);
  expect(state.engineer.burnout).toBeLessThanOrEqual(100);
  expect(state.sla.rollingSla).toBeGreaterThanOrEqual(0);
  expect(state.sla.rollingSla).toBeLessThanOrEqual(1);
  expect(state.sla.globalUptime).toBeGreaterThanOrEqual(0);
  expect(state.sla.globalUptime).toBeLessThanOrEqual(1);
  expect(state.sla.reputation).toBeGreaterThanOrEqual(0);
  expect(state.sla.reputation).toBeLessThanOrEqual(100);
  expect(state.sla.trafficMultiplier).toBeGreaterThanOrEqual(
    SLA_CONFIG.minTrafficMultiplier - 1e-9,
  );
  expect(state.sla.trafficMultiplier).toBeLessThanOrEqual(
    SLA_CONFIG.maxTrafficMultiplier + 1e-9,
  );
  expect(state.traffic.slaTrafficMultiplier).toBeGreaterThanOrEqual(
    SLA_CONFIG.minTrafficMultiplier - 1e-9,
  );
  expect(state.traffic.slaTrafficMultiplier).toBeLessThanOrEqual(
    SLA_CONFIG.maxTrafficMultiplier + 1e-9,
  );
  expect(state.room.temperatureC).toBeGreaterThanOrEqual(
    THERMAL_CONFIG.ambientTempC - 1e-6,
  );
  expect(state.room.usedRackUnits).toBeGreaterThanOrEqual(0);
  expect(state.room.usedRackUnits).toBeLessThanOrEqual(state.room.maxRackUnits);
  expect(state.totalPowerWatts).toBeCloseTo(state.room.currentPowerWatts, 6);
  expect(state.maxPowerWatts).toBe(state.room.maxPowerWatts);
  expect(state.energyCostPerTick).toBeCloseTo(
    state.economy.lastTickElectricity,
    6,
  );
  for (const rack of state.racks) {
    expect(rack.usedU).toBeGreaterThanOrEqual(0);
    expect(rack.usedU).toBeLessThanOrEqual(rack.totalU);
    expect(rack.usedU + rack.freeU).toBe(rack.totalU);
  }
  expect(state.room.currentPowerWatts).toBeGreaterThanOrEqual(0);
  expect(state.room.currentPowerWatts).toBeLessThanOrEqual(
    state.room.maxPowerWatts + 1e-6,
  );
  expect(state.traffic.incomingRps).toBeGreaterThanOrEqual(0);
  expect(state.traffic.servedRps).toBeGreaterThanOrEqual(0);
  expect(state.traffic.droppedRps).toBeGreaterThanOrEqual(0);
  expect(state.traffic.tickAvailability).toBeGreaterThanOrEqual(0);
  expect(state.traffic.tickAvailability).toBeLessThanOrEqual(1 + 1e-9);

  for (const unit of state.hardware) {
    expect(unit.diskUsedGb).toBeGreaterThanOrEqual(0);
    expect(unit.diskUsedRatio).toBeGreaterThanOrEqual(0);
    expect(unit.diskUsedRatio).toBeLessThanOrEqual(1 + 1e-9);
    expect(unit.ramUsedRatio).toBeGreaterThanOrEqual(0);
    expect(unit.ramUsedRatio).toBeLessThanOrEqual(1 + 1e-9);
    expect(unit.cpuLoadRatio).toBeGreaterThanOrEqual(0);
    expect(unit.cpuLoadRatio).toBeLessThanOrEqual(1 + 1e-9);
    expect(unit.effectiveRps).toBeGreaterThanOrEqual(0);
    expect(unit.servedRps).toBeGreaterThanOrEqual(0);
  }
}

/**
 * Simple headless Era 1 bot that plays DevOps Tycoon strictly via applyAction():
 * - Buys 4U rack cabinets whenever free U space is needed before ordering rack-mounted servers
 * - Installs delivered hardware and retires obsolete Basic Switch when upgrading
 * - Resolves incidents by priority and takes micro-breaks before burning out
 * - Purchases compute, Gigabit networking, A/C cooling, and UPS ahead of demand
 * - Researches the Era 1 tech tree and launches the Era 2 Capstone when milestones are met
 */
function runHeadlessEra1Bot(seed: number, maxTicks = 1200): GameState {
  let state = createInitialState({ seed });

  const techOrder: readonly TechId[] = [
    'tech_cable_management',
    'tech_gigabit_networking',
    'tech_bash_logrotate',
    'tech_ups_surge_protection',
    'tech_enterprise_hardware',
    'tech_basic_monitoring',
    'tech_watchdog_daemon',
    'tech_hot_cold_aisle',
  ];

  const countOwnedAndPending = (s: GameState, id: HardwareId): number =>
    s.hardware.filter((u) => u.hardwareId === id).length +
    s.pendingDeliveries.filter((d) => d.hardwareId === id).length;

  const tryBuy = (s: GameState, id: HardwareId): GameState => {
    const item = HARDWARE_BY_ID[id];
    let current = s;
    // Purchase a 4U rack cabinet first if this rack-mounted equipment has no free bay
    if (
      item.mountType === 'rack' &&
      !current.racks.some((rack) => rack.freeU >= item.rackUnits)
    ) {
      const withRack = applyAction(current, { type: 'BUY_RACK_CABINET' });
      if (withRack.lastActionResult?.accepted) {
        current = withRack;
      } else {
        return s;
      }
    }
    const next = applyAction(current, { type: 'BUY_HARDWARE', hardwareId: id });
    return next.lastActionResult?.accepted ? next : current;
  };

  for (let i = 0; i < maxTicks && state.status === 'running'; i++) {
    const modifiers = getDerivedModifiers(state.research.completedTechIds);
    const hasTech = (id: TechId) =>
      state.research.completedTechIds.includes(id);

    // 1. Decommission obsolete starter gear once replacements are online
    const hasOnlineGigabit = state.hardware.some(
      (u) => u.hardwareId === 'hw_switch_gigabit' && u.status === 'ONLINE',
    );
    if (hasOnlineGigabit) {
      const oldSwitch = state.hardware.find(
        (u) => u.hardwareId === 'hw_switch_basic',
      );
      if (oldSwitch) {
        state = applyAction(state, {
          type: 'SELL_HARDWARE',
          instanceId: oldSwitch.id,
        });
      }
    }

    const onlineRack1uCount = state.hardware.filter(
      (u) => u.hardwareId === 'hw_rack_1u' && u.status === 'ONLINE',
    ).length;
    const onlineEnt2uCount = state.hardware.filter(
      (u) => u.hardwareId === 'hw_rack_2u_ent' && u.status === 'ONLINE',
    ).length;
    if (onlineRack1uCount >= 3 || onlineEnt2uCount >= 1) {
      const oldTower = state.hardware.find(
        (u) => u.hardwareId === 'hw_tower_recycled',
      );
      if (oldTower && state.engineer.activeTask?.targetHardwareId !== oldTower.id) {
        state = applyAction(state, {
          type: 'SELL_HARDWARE',
          instanceId: oldTower.id,
        });
      }
    }

    // 2. Engineer manual actions (one task at a time)
    if (
      state.engineer.activeTask === null &&
      state.engineer.lockoutRemainingTicks === 0
    ) {
      // 2a. Prioritize critical incidents
      const urgentIncident =
        state.activeIncidents.find(
          (inc) => inc.incidentId === 'inc_network_cable_unplugged',
        ) ??
        state.activeIncidents.find(
          (inc) => inc.incidentId === 'inc_psu_burnout',
        ) ??
        state.activeIncidents.find(
          (inc) => inc.incidentId === 'inc_disk_full_logs',
        ) ??
        state.activeIncidents.find(
          (inc) => inc.incidentId === 'inc_overheating',
        ) ??
        state.activeIncidents.find(
          (inc) =>
            inc.incidentId === 'inc_memory_leak_hang' &&
            !hasTech('tech_watchdog_daemon'),
        ) ??
        state.activeIncidents.find(
          (inc) =>
            inc.incidentId === 'inc_traffic_spike' &&
            state.traffic.rateLimitRemainingTicks === 0,
        );

      // Take coffee break if burnout is getting dangerously high and cooldown allows
      if (
        state.engineer.burnout >= 65 &&
        state.engineer.microBreakCooldownRemaining === 0 &&
        (!urgentIncident || state.engineer.burnout >= 82)
      ) {
        state = applyAction(state, { type: 'TAKE_MICRO_BREAK' });
      } else if (urgentIncident) {
        state = applyAction(state, {
          type: 'RESOLVE_INCIDENT',
          incidentInstanceId: urgentIncident.id,
        });
      } else {
        // 2b. Install arrived hardware deliveries
        const awaiting = state.hardware.find(
          (u) => u.status === 'AWAITING_INSTALL',
        );
        if (awaiting) {
          state = applyAction(state, {
            type: 'INSTALL_HARDWARE',
            instanceId: awaiting.id,
          });
        } else if (!hasTech('tech_bash_logrotate')) {
          // 2c. Preventive log purge before disk hits 100%
          const nearFullDisk = state.hardware.find(
            (u) =>
              u.category === 'compute' &&
              u.status === 'ONLINE' &&
              u.diskUsedRatio >= 0.82,
          );
          if (nearFullDisk) {
            state = applyAction(state, {
              type: 'CLEAN_LOGS',
              instanceId: nearFullDisk.id,
            });
          }
        } else {
          // 2d. Rolling preventive reboot for swapping nodes when N+1 headroom exists
          const swappingNode = state.hardware.find(
            (u) => u.category === 'compute' && u.status === 'DEGRADED',
          );
          if (
            swappingNode &&
            state.traffic.effectiveComputeRps - swappingNode.effectiveRps >
              state.traffic.incomingRps * 1.1
          ) {
            state = applyAction(state, {
              type: 'REBOOT_SERVER',
              instanceId: swappingNode.id,
            });
          }
        }
      }
    }

    // 3. Proactive CAPEX purchasing (anticipating delivery lead times + N+1 headroom)
    if (state.tick === 0) {
      state = tryBuy(state, 'hw_rack_1u');
    }

    const plannedComputeRps =
      (countOwnedAndPending(state, 'hw_tower_recycled') * 25 +
        countOwnedAndPending(state, 'hw_rack_1u') * 80 +
        countOwnedAndPending(state, 'hw_rack_2u_ent') * 200) *
      (1 - modifiers.serverCpuOverheadRatio);

    const peakWave = 1 + ERA1_TRAFFIC_CONFIG.cycleAmplitude;
    const lookahead = hasTech('tech_enterprise_hardware') ? 68 : 44;
    const needCompute =
      computeBaseTrafficRps(state.tick + lookahead, state.sla.reputation) *
        peakWave >
        plannedComputeRps * 0.88 ||
      (hasTech('tech_enterprise_hardware') &&
        countOwnedAndPending(state, 'hw_rack_2u_ent') < 2 &&
        state.money >= 2500);

    const totalGigabit = countOwnedAndPending(state, 'hw_switch_gigabit');
    const needGigabit =
      totalGigabit === 0 &&
      computeBaseTrafficRps(state.tick + 40, state.sla.reputation) * peakWave >
        115;

    // Reserve cash for Gigabit switch once unlocked and needed
    const waitingToBuyGigabit = needGigabit && hasTech('tech_gigabit_networking');
    if (waitingToBuyGigabit) {
      state = tryBuy(state, 'hw_switch_gigabit');
    }

    // Cooling check before adding more heat
    const totalAc = countOwnedAndPending(state, 'hw_cooling_ac_basic');
    const projectedPeakHeat =
      countOwnedAndPending(state, 'hw_tower_recycled') *
        HARDWARE_BY_ID.hw_tower_recycled.heatOutputUnits +
      countOwnedAndPending(state, 'hw_rack_1u') *
        HARDWARE_BY_ID.hw_rack_1u.heatOutputUnits +
      countOwnedAndPending(state, 'hw_rack_2u_ent') *
        HARDWARE_BY_ID.hw_rack_2u_ent.heatOutputUnits +
      2.5;
    const projectedCooling =
      THERMAL_CONFIG.passiveCoolingUnits +
      totalAc *
        HARDWARE_BY_ID.hw_cooling_ac_basic.coolingCapacityUnits *
        modifiers.coolingCapacityMultiplier;

    const needAc =
      totalAc < 2 &&
      (state.room.temperatureC > 26.0 ||
        projectedPeakHeat > projectedCooling + 3.0);

    const gigabitReserve =
      needGigabit && countOwnedAndPending(state, 'hw_switch_gigabit') === 0 && hasTech('tech_gigabit_networking')
        ? HARDWARE_BY_ID.hw_switch_gigabit.purchaseCost
        : 0;

    if (needCompute && state.money >= gigabitReserve) {
      if (hasTech('tech_enterprise_hardware')) {
        if (state.money >= HARDWARE_BY_ID.hw_rack_2u_ent.purchaseCost + gigabitReserve) {
          state = tryBuy(state, 'hw_rack_2u_ent');
        }
      } else if (state.money >= HARDWARE_BY_ID.hw_rack_1u.purchaseCost + gigabitReserve) {
        state = tryBuy(state, 'hw_rack_1u');
      }
    }

    if (
      needAc &&
      state.money >= HARDWARE_BY_ID.hw_cooling_ac_basic.purchaseCost + gigabitReserve
    ) {
      state = tryBuy(state, 'hw_cooling_ac_basic');
    }

    // UPS for PSU reliability once unlocked and core capacity is covered
    if (
      !needCompute &&
      !needAc &&
      !needGigabit &&
      hasTech('tech_ups_surge_protection') &&
      countOwnedAndPending(state, 'hw_ups_basic') === 0 &&
      state.money >= 650
    ) {
      state = tryBuy(state, 'hw_ups_basic');
    }

    // 4. Tech tree & Era 2 Capstone research (strictly follow ordered queue with CAPEX reserve)
    if (state.research.activeResearch === null && state.tick >= 40) {
      const capstoneId = ERA2_UNLOCK_REQUIREMENT.requiredTechId;
      if (
        state.era2Progress.capstonePrereqsMet &&
        state.era2Progress.sustainedRpsMet &&
        state.era2Progress.slaMet &&
        state.era2Progress.reputationMet &&
        state.era2Progress.budgetMet
      ) {
        state = applyAction(state, {
          type: 'START_RESEARCH',
          techId: capstoneId,
        });
      } else {
        const nextTech = techOrder.find((techId) => !hasTech(techId));
        if (nextTech) {
          const node = TECH_BY_ID[nextTech];
          const prereqsOk = node.prerequisites.every((p) => hasTech(p));
          const prioritizeNetworkTech =
            (nextTech === 'tech_cable_management' ||
              nextTech === 'tech_gigabit_networking') &&
            computeBaseTrafficRps(state.tick + 100, state.sla.reputation) *
              peakWave >
              115;
          const hardwareReserve = prioritizeNetworkTech
            ? 0
            : gigabitReserve > 0
              ? gigabitReserve
              : needCompute
                ? hasTech('tech_enterprise_hardware')
                  ? HARDWARE_BY_ID.hw_rack_2u_ent.purchaseCost
                  : HARDWARE_BY_ID.hw_rack_1u.purchaseCost
                : needAc
                  ? HARDWARE_BY_ID.hw_cooling_ac_basic.purchaseCost
                  : 0;
          if (prereqsOk && state.money >= node.moneyCost + hardwareReserve) {
            state = applyAction(state, {
              type: 'START_RESEARCH',
              techId: nextTech,
            });
          }
        }
      }
    }

    // 5. Advance simulation 1 tick and assert invariants
    state = stepTick(state);
    assertStateInvariants(state);
  }

  return state;
}

describe('Full Headless Era 1 Simulation (Bot Progression & Serialization)', () => {
  it('progresses stably over hundreds of ticks with a basic bot, unlocks Era 2, and remains JSON-serializable', () => {
    const finalState = runHeadlessEra1Bot(2026, 1800);

    expect(finalState.status).toBe('era_2_unlocked');
    expect(finalState.currentEra).toBe(2);
    expect(finalState.gameOverReason).toBeNull();
    expect(finalState.era2Progress.capstoneCompleted).toBe(true);
    expect(finalState.tick).toBeGreaterThanOrEqual(
      SIMULATION_CONFIG.era1TargetDurationMinTicks,
    );
    expect(finalState.tick).toBeLessThanOrEqual(1800);
    expect(finalState.money).toBeGreaterThan(0);
    expect(finalState.racks.length).toBeGreaterThanOrEqual(2);
    expect(finalState.logs.length).toBeGreaterThan(10);
    expect(finalState.logs.length).toBeLessThanOrEqual(finalState.maxLogEntries);

    // JSON round-trip serializability check (for savegames & React/Pixi snapshots)
    const serialized = JSON.stringify(finalState);
    expect(typeof serialized).toBe('string');
    const deserialized = JSON.parse(serialized) as GameState;
    expect(deserialized).toEqual(finalState);
  });

  it('produces identical end-to-end bot simulation results for the same seed (100% reproducible)', () => {
    const first = runHeadlessEra1Bot(1337, 1800);
    const second = runHeadlessEra1Bot(1337, 1800);

    expect(first.status).toBe('era_2_unlocked');
    expect(first.currentEra).toBe(2);
    expect(first).toEqual(second);
  });
});
