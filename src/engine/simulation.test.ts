import { describe, expect, it } from 'vitest';
import {
  ERA1_TRAFFIC_CONFIG,
  ERA2_UNLOCK_REQUIREMENT,
  HARDWARE_BY_ID,
  INCIDENT_FIX_BY_ROOT_CAUSE,
  POWER_ZONE_CONFIG,
  RACK_CABINETS_BY_ID,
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
  getEffectiveHardwarePrice,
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
    expect(rack.torUsedU + rack.torFreeU).toBe(rack.torCapacityU);
    expect(rack.payloadUsedU + rack.payloadFreeU).toBe(rack.payloadCapacityU);
    expect(rack.torUsedU + rack.payloadUsedU).toBe(rack.usedU);
  }
  expect(state.room.currentPowerWatts).toBeGreaterThanOrEqual(0);
  expect(state.room.pue).toBeGreaterThanOrEqual(1.15 - 1e-9);
  expect(state.room.pue).toBeLessThanOrEqual(1.5 + 1e-9);
  expect(state.room.upsBatteryPercent).toBeGreaterThanOrEqual(0);
  expect(state.room.upsBatteryPercent).toBeLessThanOrEqual(100 + 1e-9);
  expect(state.traffic.incomingRps).toBeGreaterThanOrEqual(0);
  expect(state.traffic.servedRps).toBeGreaterThanOrEqual(0);
  expect(state.trafficMetrics.servedRps).toBeLessThanOrEqual(
    state.trafficMetrics.totalComputeCapacityRps + 1e-9,
  );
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
 * - Buys 5U rack cabinets whenever lower 4U payload space is needed and equips each rack with a Switch ToR
 * - Installs delivered hardware and upgrades Basic ToR switches to Gigabit ToR when traffic grows
 * - Resolves incidents by priority and takes micro-breaks before burning out
 * - Purchases compute, Gigabit networking, A/C cooling, and Power Zone / Floor UPS ahead of demand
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

  const tryBuy = (s: GameState, id: HardwareId, rackId?: string): GameState => {
    const item = HARDWARE_BY_ID[id];
    let current = s;
    let targetRackId = rackId;

    if (item.mountType === 'rack' && targetRackId === undefined) {
      const findBestRack = (st: GameState): string | undefined => {
        if (item.category !== 'compute') {
          return st.racks.find((r) => r.payloadFreeU >= item.rackUnits)?.id;
        }
        // Prefer a rack that has free payload U AND whose ToR switch is not already saturated
        const itemRps = item.specs.kind === 'compute' ? item.specs.nominalRps : 0;
        const candidates = st.racks
          .filter((r) => r.payloadFreeU >= item.rackUnits)
          .map((rack) => {
            const rackCompute =
              st.hardware
                .filter((u) => u.rackId === rack.id && u.category === 'compute')
                .reduce((sum, u) => {
                  const sp = HARDWARE_BY_ID[u.hardwareId].specs;
                  return sum + (sp.kind === 'compute' ? sp.nominalRps : 0);
                }, 0) +
              st.pendingDeliveries
                .filter(
                  (d) =>
                    d.targetRackId === rack.id &&
                    HARDWARE_BY_ID[d.hardwareId].category === 'compute',
                )
                .reduce((sum, d) => {
                  const sp = HARDWARE_BY_ID[d.hardwareId].specs;
                  return sum + (sp.kind === 'compute' ? sp.nominalRps : 0);
                }, 0);
            const rackTorCap =
              st.hardware
                .filter(
                  (u) =>
                    u.rackId === rack.id &&
                    HARDWARE_BY_ID[u.hardwareId].mountType === 'rack_tor',
                )
                .reduce((max, u) => {
                  const sp = HARDWARE_BY_ID[u.hardwareId].specs;
                  return Math.max(max, sp.kind === 'network' ? sp.maxRps : 0);
                }, 0) +
              st.pendingDeliveries
                .filter(
                  (d) =>
                    d.targetRackId === rack.id &&
                    HARDWARE_BY_ID[d.hardwareId].mountType === 'rack_tor',
                )
                .reduce((max, d) => {
                  const sp = HARDWARE_BY_ID[d.hardwareId].specs;
                  return Math.max(max, sp.kind === 'network' ? sp.maxRps : 0);
                }, 0);
            return {
              rack,
              headroom: rackTorCap === 0 ? 600 : rackTorCap - rackCompute,
              fitsTor: rackTorCap === 0 || rackCompute + itemRps <= rackTorCap + 40,
            };
          })
          .filter((entry) => entry.fitsTor)
          .sort((a, b) => b.headroom - a.headroom);
        return candidates[0]?.rack.id;
      };

      targetRackId = findBestRack(current);
      if (targetRackId === undefined) {
        const cabCost = getEffectiveHardwarePrice(
          RACK_CABINETS_BY_ID.hw_rack_cabinet_5u.purchaseCost,
          current.activeWorldEvent,
        );
        if (current.money < cabCost + 250) {
          return s;
        }
        const withRack = applyAction(current, { type: 'BUY_RACK_CABINET' });
        if (withRack.lastActionResult?.accepted) {
          current = withRack;
          targetRackId = current.racks[current.racks.length - 1]?.id;
        } else {
          return s;
        }
      }
    }

    const next = applyAction(current, {
      type: 'BUY_HARDWARE',
      hardwareId: id,
      rackId: targetRackId,
    });
    return next.lastActionResult?.accepted ? next : current;
  };

  for (let i = 0; i < maxTicks && state.status === 'running'; i++) {
    // Advance Era continuously as soon as Era 2 capstone & milestones complete
    if (state.eraProgress.canAdvance && state.currentEra < 2) {
      state = applyAction(state, { type: 'ADVANCE_ERA' });
      assertStateInvariants(state);
      break;
    }

    const modifiers = getDerivedModifiers(state.research.completedTechIds);
    const hasTech = (id: TechId) =>
      state.research.completedTechIds.includes(id);
    const shopPrice = (baseCost: number) =>
      getEffectiveHardwarePrice(baseCost, state.activeWorldEvent);

    // 1. Ensure every 5U rack that lacks a ToR switch gets one immediately
    const rackMissingTor = state.racks.find((r) => r.torFreeU > 0);
    if (rackMissingTor) {
      const torId: HardwareId = hasTech('tech_gigabit_networking')
        ? 'hw_switch_gigabit'
        : 'hw_switch_basic';
      if (state.money >= shopPrice(HARDWARE_BY_ID[torId].purchaseCost)) {
        state = tryBuy(state, torId, rackMissingTor.id);
      }
    }

    // 1b. Electrical resilience: upgrade contracted grid tier on sustained high load and reset breaker if tripped
    if (
      state.room.powerOverloadActive ||
      state.room.powerLoadRatio >= 0.85
    ) {
      state = applyAction(state, { type: 'UPGRADE_GRID_TIER' });
    }
    if (state.room.isBreakerTripped && state.room.gridOutageRemainingTicks === 0) {
      state = applyAction(state, { type: 'RESET_BREAKER' });
    }

    // 1c. Client Contracts: sign safe Startup / E-commerce / Fintech contracts when capacity & SLA headroom allow
    if (
      state.tick >= 30 &&
      state.sla.rollingSla >= 0.97 &&
      state.room.temperatureC < 27 &&
      state.activeIncidents.length === 0
    ) {
      const nonStarter = state.contracts.activeContracts.filter(
        (c) => !c.isStarterBaseline,
      );
      const maxSlots = state.room.roomTier >= 2 ? 3 : 2;
      if (
        nonStarter.length < maxSlots &&
        state.contracts.availableOffers.length > 0
      ) {
        const computeHeadroom =
          state.trafficMetrics.totalComputeCapacityRps -
          state.traffic.incomingRps;
        const edgeHeadroom =
          state.trafficMetrics.totalEdgeCapacityRps -
          state.traffic.incomingRps;
        const headroom = Math.min(computeHeadroom, edgeHeadroom);
        const hasUps =
          countOwnedAndPending(state, 'hw_ups_floor') > 0 ||
          countOwnedAndPending(state, 'hw_ups_basic') > 0;
        const viable = state.contracts.availableOffers
          .filter((o) => {
            if (
              o.archetype === 'fintech' &&
              (!hasUps || !hasTech('tech_watchdog_daemon'))
            ) {
              return false;
            }
            const peakAdd = o.demandRps * Math.max(1, o.surgeMultiplier);
            return peakAdd <= headroom * 0.72;
          })
          .sort((a, b) => b.payoutPerTick - a.payoutPerTick);
        if (viable[0]) {
          state = applyAction(state, {
            type: 'ACCEPT_CONTRACT',
            offerId: viable[0].offerId,
          });
        }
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
          (inc) => inc.incidentId === 'inc_memory_leak_hang',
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
        if (urgentIncident.rootCause !== null) {
          state = applyAction(state, {
            type: 'APPLY_INCIDENT_FIX',
            incidentId: urgentIncident.id,
            fixType: INCIDENT_FIX_BY_ROOT_CAUSE[urgentIncident.rootCause],
          });
        } else {
          state = applyAction(state, {
            type: 'RESOLVE_INCIDENT',
            incidentInstanceId: urgentIncident.id,
          });
        }
      } else {
        // 2b. Install arrived hardware deliveries at CPD door
        const atDoor = state.pendingDeliveries.find(
          (d) => d.status === 'DELIVERED_AT_DOOR',
        );
        if (atDoor) {
          state = applyAction(state, {
            type: 'START_INSTALL_DELIVERY',
            deliveryId: atDoor.id,
          });
        } else {
          const awaiting = state.hardware.find(
            (u) => u.status === 'AWAITING_INSTALL',
          );
          if (awaiting) {
            state = applyAction(state, {
              type: 'INSTALL_HARDWARE',
              instanceId: awaiting.id,
            });
          } else {
            const dirtyAc = state.hardware.find(
              (u) => u.category === 'cooling' && u.filterHealth < 68,
            );
            const nearFullDisk = !hasTech('tech_bash_logrotate')
              ? state.hardware.find(
                  (u) =>
                    u.category === 'compute' &&
                    u.status === 'ONLINE' &&
                    u.diskUsedRatio >= 0.8,
                )
              : undefined;
            const swappingNode = state.hardware.find(
              (u) =>
                u.category === 'compute' &&
                (u.status === 'DEGRADED' ||
                  (u.status === 'ONLINE' && u.ramUsedRatio >= 0.84)),
            );

            if (dirtyAc) {
              state = applyAction(state, {
                type: 'MAINTAIN_HARDWARE',
                instanceId: dirtyAc.id,
              });
            } else if (nearFullDisk) {
              state = applyAction(state, {
                type: 'CLEAN_LOGS',
                instanceId: nearFullDisk.id,
              });
            } else if (
              swappingNode &&
              state.traffic.effectiveComputeRps - swappingNode.effectiveRps >
                state.traffic.incomingRps * 1.05
            ) {
              state = applyAction(state, {
                type: 'REBOOT_SERVER',
                instanceId: swappingNode.id,
              });
            }
          }
        }
      }
    }

    // 3. Proactive CAPEX purchasing (anticipating delivery lead times + N+1 headroom)
    if (state.tick === 0) {
      state = tryBuy(state, 'hw_tower_recycled');
    }

    // Account for floor compute + each rack's ToR ceiling so capacity planning is accurate
    let plannedComputeRps =
      (state.hardware
        .filter((u) => u.rackId === null && u.category === 'compute')
        .reduce((sum, u) => {
          const spec = HARDWARE_BY_ID[u.hardwareId].specs;
          return sum + (spec.kind === 'compute' ? spec.nominalRps : 0);
        }, 0) +
        state.pendingDeliveries
          .filter(
            (d) =>
              d.targetRackId === null &&
              HARDWARE_BY_ID[d.hardwareId].category === 'compute',
          )
          .reduce((sum, d) => {
            const spec = HARDWARE_BY_ID[d.hardwareId].specs;
            return sum + (spec.kind === 'compute' ? spec.nominalRps : 0);
          }, 0)) *
      (1 - modifiers.serverCpuOverheadRatio);
    for (const rack of state.racks) {
      const rackCompute =
        state.hardware
          .filter((u) => u.rackId === rack.id && u.category === 'compute')
          .reduce((sum, u) => {
            const spec = HARDWARE_BY_ID[u.hardwareId].specs;
            return sum + (spec.kind === 'compute' ? spec.nominalRps : 0);
          }, 0) +
        state.pendingDeliveries
          .filter(
            (d) =>
              d.targetRackId === rack.id &&
              HARDWARE_BY_ID[d.hardwareId].category === 'compute',
          )
          .reduce((sum, d) => {
            const spec = HARDWARE_BY_ID[d.hardwareId].specs;
            return sum + (spec.kind === 'compute' ? spec.nominalRps : 0);
          }, 0);
      const rackTorCap =
        state.hardware
          .filter(
            (u) =>
              u.rackId === rack.id &&
              HARDWARE_BY_ID[u.hardwareId].mountType === 'rack_tor',
          )
          .reduce((max, u) => {
            const spec = HARDWARE_BY_ID[u.hardwareId].specs;
            return Math.max(max, spec.kind === 'network' ? spec.maxRps : 0);
          }, 0) +
        state.pendingDeliveries
          .filter(
            (d) =>
              d.targetRackId === rack.id &&
              HARDWARE_BY_ID[d.hardwareId].mountType === 'rack_tor',
          )
          .reduce((max, d) => {
            const spec = HARDWARE_BY_ID[d.hardwareId].specs;
            return Math.max(max, spec.kind === 'network' ? spec.maxRps : 0);
          }, 0);
      plannedComputeRps += Math.min(
        rackCompute * (1 - modifiers.serverCpuOverheadRatio),
        rackTorCap,
      );
    }

    const peakWave = 1 + ERA1_TRAFFIC_CONFIG.cycleAmplitude;
    const lookahead = hasTech('tech_enterprise_hardware') ? 72 : 52;
    const activeContractPeakRps = state.contracts.activeContracts.reduce(
      (sum, c) => sum + c.demandRps * Math.max(1, c.surgeMultiplier),
      0,
    );
    const projectedPeakRps =
      computeBaseTrafficRps(state.tick + lookahead, state.sla.reputation) *
        state.sla.trafficMultiplier *
        peakWave +
      activeContractPeakRps;
    const savingForCapstoneEarly =
      state.era2Progress.capstonePrereqsMet &&
      state.era2Progress.sustainedRpsMet &&
      !state.era2Progress.capstoneCompleted;
    const needCompute =
      (!savingForCapstoneEarly || state.traffic.tickAvailability < 0.96) &&
      (projectedPeakRps > plannedComputeRps * 0.78 ||
        (hasTech('tech_enterprise_hardware') &&
          !state.era2Progress.sustainedRpsMet &&
          countOwnedAndPending(state, 'hw_rack_2u_ent') < 1 &&
          state.money >=
            shopPrice(HARDWARE_BY_ID.hw_rack_2u_ent.purchaseCost) + 600));

    const totalGigabit = countOwnedAndPending(state, 'hw_switch_gigabit');
    const needGigabit =
      totalGigabit === 0 && projectedPeakRps > 280;

    // Reserve cash for Gigabit ToR upgrade once unlocked and needed
    const waitingToBuyGigabit = needGigabit && hasTech('tech_gigabit_networking');
    if (waitingToBuyGigabit) {
      let freeTorRack = state.racks.find((r) => r.torFreeU > 0);
      if (
        !freeTorRack &&
        state.money >=
          shopPrice(HARDWARE_BY_ID.hw_switch_gigabit.purchaseCost) +
            shopPrice(RACK_CABINETS_BY_ID.hw_rack_cabinet_5u.purchaseCost)
      ) {
        const withRack = applyAction(state, { type: 'BUY_RACK_CABINET' });
        if (withRack.lastActionResult?.accepted) {
          state = withRack;
          freeTorRack = state.racks.find((r) => r.torFreeU > 0);
        }
      }
      if (freeTorRack) {
        state = tryBuy(state, 'hw_switch_gigabit', freeTorRack.id);
      }
    }

    // Cooling check before adding more heat (sum all owned + pending hardware heat)
    const totalAc = countOwnedAndPending(state, 'hw_cooling_ac_basic');
    const projectedPeakHeat =
      state.hardware.reduce(
        (sum, u) => sum + HARDWARE_BY_ID[u.hardwareId].heatOutputUnits,
        0,
      ) +
      state.pendingDeliveries.reduce(
        (sum, d) => sum + HARDWARE_BY_ID[d.hardwareId].heatOutputUnits,
        0,
      );
    const projectedCooling =
      THERMAL_CONFIG.passiveCoolingUnits +
      totalAc *
        HARDWARE_BY_ID.hw_cooling_ac_basic.coolingCapacityUnits *
        modifiers.coolingCapacityMultiplier;

    const needAc =
      totalAc < 2 &&
      (state.room.temperatureC > 25.5 ||
        projectedPeakHeat > projectedCooling - 1.5);

    const gigabitReserve =
      needGigabit &&
      countOwnedAndPending(state, 'hw_switch_gigabit') === 0 &&
      hasTech('tech_gigabit_networking')
        ? shopPrice(HARDWARE_BY_ID.hw_switch_gigabit.purchaseCost)
        : 0;

    const towerCount = countOwnedAndPending(state, 'hw_tower_recycled');
    const cashBuffer = state.tick < 10 ? 0 : 250;
    if (needCompute && state.money >= gigabitReserve + cashBuffer) {
      if (hasTech('tech_enterprise_hardware')) {
        if (
          state.money >=
          shopPrice(HARDWARE_BY_ID.hw_rack_2u_ent.purchaseCost) +
            gigabitReserve +
            cashBuffer
        ) {
          const entPower = HARDWARE_BY_ID.hw_rack_2u_ent.powerDrawWatts;
          const entHeat = HARDWARE_BY_ID.hw_rack_2u_ent.heatOutputUnits;
          const pendingPower = state.pendingDeliveries.reduce(
            (sum, d) => sum + HARDWARE_BY_ID[d.hardwareId].powerDrawWatts,
            0,
          );
          if (
            state.room.currentPowerWatts + pendingPower + entPower + 120 >
              state.room.maxPowerWatts ||
            projectedPeakHeat + entHeat > projectedCooling
          ) {
            const legacy1u = state.hardware.find(
              (u) =>
                u.hardwareId === 'hw_rack_1u' &&
                state.engineer.activeTask?.targetHardwareId !== u.id,
            );
            if (legacy1u) {
              state = applyAction(state, {
                type: 'SELL_HARDWARE',
                instanceId: legacy1u.id,
              });
            }
          }
          state = tryBuy(state, 'hw_rack_2u_ent');
        }
      } else if (
        towerCount < 4 &&
        state.money >=
          shopPrice(HARDWARE_BY_ID.hw_tower_recycled.purchaseCost) +
            gigabitReserve +
            cashBuffer
      ) {
        state = tryBuy(state, 'hw_tower_recycled');
      } else if (
        state.money >=
        shopPrice(HARDWARE_BY_ID.hw_rack_1u.purchaseCost) +
          gigabitReserve +
          cashBuffer
      ) {
        state = tryBuy(state, 'hw_rack_1u');
      }
    }

    if (
      needAc &&
      state.money >=
        shopPrice(HARDWARE_BY_ID.hw_cooling_ac_basic.purchaseCost) +
          gigabitReserve +
          cashBuffer
    ) {
      state = tryBuy(state, 'hw_cooling_ac_basic');
    }

    // Power Zone + Floor UPS (0U) and redundant Perimeter Firewall proactively ahead of 600 RPS edge ceiling
    const savingForCapstone =
      state.era2Progress.capstonePrereqsMet &&
      state.era2Progress.sustainedRpsMet &&
      !state.era2Progress.capstoneCompleted;
    if (
      !savingForCapstone &&
      !needCompute &&
      !needAc &&
      !needGigabit &&
      !state.room.powerZoneUnlocked &&
      state.money >= POWER_ZONE_CONFIG.unlockCost + 400
    ) {
      state = applyAction(state, { type: 'BUY_POWER_ZONE_UPGRADE' });
    }
    if (
      !savingForCapstone &&
      !needCompute &&
      !needAc &&
      !needGigabit &&
      state.room.powerZoneUnlocked &&
      countOwnedAndPending(state, 'hw_ups_floor') === 0 &&
      state.money >= shopPrice(HARDWARE_BY_ID.hw_ups_floor.purchaseCost) + 250
    ) {
      state = tryBuy(state, 'hw_ups_floor');
    }
    if (
      countOwnedAndPending(state, 'hw_firewall_edge') < 2 &&
      (projectedPeakRps > 420 || state.tick >= 240) &&
      state.money >= shopPrice(HARDWARE_BY_ID.hw_firewall_edge.purchaseCost) + 300
    ) {
      state = tryBuy(state, 'hw_firewall_edge');
    }

    // 3b. Dynamic Overclocking: boost servers modestly during normal/cheap electricity news when saturated; dial back on heat/price spikes
    const evtElecMult = state.activeWorldEvent.electricityMultiplier;
    const isHighSaturation =
      state.traffic.incomingRps > Math.max(1, state.trafficMetrics.totalComputeCapacityRps) * 0.85;
    for (const unit of state.hardware) {
      if (
        unit.category !== 'compute' ||
        unit.status !== 'ONLINE' ||
        !unit.isPoweredOn
      ) {
        continue;
      }
      const desiredTier: 0 | 1 | 2 =
        state.room.temperatureC >= 27.5 ||
        evtElecMult >= 1.35 ||
        state.room.powerLoadRatio >= 0.85
          ? 0
          : isHighSaturation && evtElecMult <= 1.05 && state.room.temperatureC < 25.5
            ? 1
            : unit.overclockTier;
      if (desiredTier !== unit.overclockTier) {
        state = applyAction(state, {
          type: 'SET_SERVER_OVERCLOCK',
          nodeId: unit.id,
          tier: desiredTier,
        });
      }
    }

    // 4. Tech tree & Era 2 Capstone research (strictly follow ordered queue with CAPEX reserve)
    if (state.research.activeResearch === null && state.tick >= 20) {
      const capstoneId = ERA2_UNLOCK_REQUIREMENT.requiredTechId;
      if (
        !state.era2Progress.capstoneCompleted &&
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
      } else if (!state.era2Progress.capstonePrereqsMet) {
        const nextTech = techOrder.find((techId) => !hasTech(techId));
        if (nextTech) {
          const node = TECH_BY_ID[nextTech];
          const prereqsOk = node.prerequisites.every((p) => hasTech(p));
          const prioritizeNetworkTech =
            (nextTech === 'tech_cable_management' ||
              nextTech === 'tech_gigabit_networking') &&
            projectedPeakRps > 115;
          const prioritizePowerUpgrade =
            nextTech === 'tech_enterprise_hardware' ||
            nextTech === 'tech_ups_surge_protection';
          const operatingBuffer = 300;
          const hardwareReserve =
            prioritizeNetworkTech || prioritizePowerUpgrade
              ? 0
              : gigabitReserve > 0
                ? gigabitReserve
                : needCompute
                  ? hasTech('tech_enterprise_hardware')
                    ? shopPrice(HARDWARE_BY_ID.hw_rack_2u_ent.purchaseCost)
                    : towerCount < 4
                      ? shopPrice(HARDWARE_BY_ID.hw_tower_recycled.purchaseCost)
                      : shopPrice(HARDWARE_BY_ID.hw_rack_1u.purchaseCost)
                  : needAc
                    ? shopPrice(HARDWARE_BY_ID.hw_cooling_ac_basic.purchaseCost)
                    : 0;
          if (
            prereqsOk &&
            state.money >= node.moneyCost + Math.max(operatingBuffer, hardwareReserve)
          ) {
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
  it('progresses stably over hundreds of ticks with a basic bot, transitions continuously to Era 2 via ADVANCE_ERA, and remains JSON-serializable', () => {
    const finalState = runHeadlessEra1Bot(2026, 2200);

    expect(finalState.status).toBe('running');
    expect(finalState.currentEra).toBe(2);
    expect(finalState.room.roomTier).toBe(2);
    expect(finalState.gameOverReason).toBeNull();
    expect(finalState.era2Progress.capstoneCompleted).toBe(true);
    expect(finalState.tick).toBeGreaterThanOrEqual(
      SIMULATION_CONFIG.era1TargetDurationMinTicks,
    );
    expect(finalState.tick).toBeLessThanOrEqual(2200);
    expect(finalState.money).toBeGreaterThan(0);
    expect(finalState.racks.length).toBeGreaterThanOrEqual(2);
    expect(finalState.contracts.completedCount).toBeGreaterThanOrEqual(1);
    expect(finalState.telemetryHistory.length).toBeGreaterThan(10);
    expect(finalState.telemetryHistory.length).toBeLessThanOrEqual(120);
    expect(finalState.logs.length).toBeGreaterThan(10);
    expect(finalState.logs.length).toBeLessThanOrEqual(finalState.maxLogEntries);

    // JSON round-trip serializability check (for savegames & React/Pixi snapshots)
    const serialized = JSON.stringify(finalState);
    expect(typeof serialized).toBe('string');
    const deserialized = JSON.parse(serialized) as GameState;
    expect(deserialized).toEqual(finalState);
  });

  it(
    'produces identical end-to-end bot simulation results for the same seed (100% reproducible)',
    () => {
      const first = runHeadlessEra1Bot(1337, 2200);
      const second = runHeadlessEra1Bot(1337, 2200);

      expect(first.gameOverReason).toBeNull();
      expect(first.era2Progress.capstoneCompleted).toBe(true);
      expect(first.status).toBe('running');
      expect(first.currentEra).toBe(2);
      expect(first.room.roomTier).toBe(2);
      expect(first).toEqual(second);
    },
    15000,
  );
});
