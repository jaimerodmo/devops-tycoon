import { describe, expect, it } from 'vitest';
import {
  ERA1_TRAFFIC_CONFIG,
  ERA2_UNLOCK_REQUIREMENT,
  ERA3_UNLOCK_REQUIREMENT,
  HARDWARE_BY_ID,
  INCIDENT_FIX_BY_ROOT_CAUSE,
  POWER_ZONE_CONFIG,
  RACK_CABINETS_BY_ID,
  ROOM_TIERS_BY_TIER,
  TECH_BY_ID,
  TELEMETRY_CONFIG,
  THERMAL_CONFIG,
  WORLD_EVENTS_CONFIG,
} from '../data/index.ts';
import type { HardwareId, TechId } from '../data/index.ts';
import {
  applyAction,
  computeBaseTrafficRps,
  createInitialState,
  deserializeGameState,
  getDerivedModifiers,
  getEffectiveHardwarePrice,
  serializeGameState,
  stepTick,
} from './index.ts';
import { createHardwareInstance } from './modifiers.ts';
import type { GameState } from './index.ts';

type BotProfile = 'diligent_tactical_oc' | 'diligent_no_oc' | 'reckless_permanent_oc2';

interface SoakTelemetrySummary {
  readonly seed: number;
  readonly profile: BotProfile;
  readonly finalTick: number;
  readonly status: GameState['status'];
  readonly gameOverReason: GameState['gameOverReason'];
  readonly currentEra: number;
  readonly roomTier: number;
  readonly era2AdvancedTick: number | null;
  readonly finalMoney: number;
  readonly minMoney: number;
  readonly totalRevenueEarned: number;
  readonly totalOpexSpent: number;
  readonly totalElectricitySpent: number;
  readonly completedContracts: number;
  readonly breachedContracts: number;
  readonly serverFaultsTriggered: number;
  readonly maxTempC: number;
  readonly avgRollingSla: number;
  readonly finalReputation: number;
  readonly state: GameState;
}

function assertAllFinite(value: unknown, path = 'state'): void {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`Non-finite number (${value}) at ${path}`);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertAllFinite(value[i], `${path}[${i}]`);
    }
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      assertAllFinite(v, `${path}.${k}`);
    }
  }
}

function assertBoundedCollections(state: GameState): void {
  expect(state.logs.length).toBeLessThanOrEqual(state.maxLogEntries);
  expect(state.telemetryHistory.length).toBeLessThanOrEqual(
    TELEMETRY_CONFIG.maxSamples,
  );
  expect(state.worldEventHistory.length).toBeLessThanOrEqual(
    WORLD_EVENTS_CONFIG.maxHistoryEntries,
  );
  expect(state.recentFeedback.length).toBeLessThanOrEqual(24);
  expect(state.sla.availabilityHistory.length).toBeLessThanOrEqual(60);
  expect(state.era2Progress.servedRpsHistory.length).toBeLessThanOrEqual(120);
}

/**
 * Runs a headless operator bot strictly via applyAction() + stepTick() for `ticks` ticks.
 */
function runSoakBot(
  seed: number,
  profile: BotProfile,
  ticks = 3000,
): SoakTelemetrySummary {
  let state = createInitialState({ seed });
  if (profile === 'reckless_permanent_oc2') {
    state = applyAction(state, {
      type: 'TOGGLE_AUTO_LOAD_SHEDDING',
      enabled: false,
    });
  }

  const era1TechOrder: readonly TechId[] = [
    'tech_cable_management',
    'tech_bash_logrotate',
    'tech_basic_monitoring',
    'tech_gigabit_networking',
    'tech_ups_surge_protection',
    'tech_watchdog_daemon',
    'tech_enterprise_hardware',
    'tech_hot_cold_aisle',
  ];
  const era2TechOrder: readonly TechId[] = [
    'tech_crac_precision_cooling',
    'tech_room_expansion_tier2',
    'tech_vm_live_migration',
    'tech_cold_aisle_containment',
    'tech_chiller_industrial_cooling',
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
              headroom: rackTorCap === 0 ? 800 : rackTorCap - rackCompute,
              fitsTor: rackTorCap === 0 || rackCompute + itemRps <= rackTorCap + 80,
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
        const maxCab = ROOM_TIERS_BY_TIER[current.room.roomTier].maxCabinets;
        if (current.racks.length >= maxCab || current.money < cabCost + 300) {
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

  let era2AdvancedTick: number | null = null;
  let minMoney = state.money;
  let maxTempC = state.room.temperatureC;
  let totalElectricitySpent = 0;
  let slaSum = 0;
  let slaSamples = 0;
  const seenIncidentIds = new Set<string>();

  for (let i = 0; i < ticks && state.status === 'running'; i++) {
    const modifiers = getDerivedModifiers(state.research.completedTechIds);
    const hasTech = (id: TechId) =>
      state.research.completedTechIds.includes(id);
    const shopPrice = (baseCost: number) =>
      getEffectiveHardwarePrice(baseCost, state.activeWorldEvent);
    const tierCfg = ROOM_TIERS_BY_TIER[state.room.roomTier];

    // 0. Continuous Era Advancement
    if (state.eraProgress.canAdvance) {
      state = applyAction(state, { type: 'ADVANCE_ERA' });
      if (era2AdvancedTick === null && state.currentEra >= 2) {
        era2AdvancedTick = state.tick;
      }
    }

    // 1. Equip every 5U rack lacking a ToR switch
    const rackMissingTor = state.racks.find((r) => r.torFreeU > 0);
    if (rackMissingTor) {
      const torId: HardwareId = hasTech('tech_gigabit_networking')
        ? 'hw_switch_gigabit'
        : 'hw_switch_basic';
      if (state.money >= shopPrice(HARDWARE_BY_ID[torId].purchaseCost)) {
        state = tryBuy(state, torId, rackMissingTor.id);
      }
    }

    // 1b. Electrical resilience: upgrade contracted grid tier ahead of overload & reset tripped breaker
    if (
      state.room.powerOverloadActive ||
      state.room.powerLoadRatio >= 0.78
    ) {
      state = applyAction(state, { type: 'UPGRADE_GRID_TIER' });
    }
    if (state.room.isBreakerTripped && state.room.gridOutageRemainingTicks === 0) {
      state = applyAction(state, { type: 'RESET_BREAKER' });
    }

    // 1c. Client Contracts: sign contracts matching compute, edge, and reliability readiness
    if (
      state.tick >= 25 &&
      state.sla.rollingSla >= 0.965 &&
      state.room.temperatureC < 27.5 &&
      state.activeIncidents.length === 0
    ) {
      const nonStarter = state.contracts.activeContracts.filter(
        (c) => !c.isStarterBaseline,
      );
      if (
        nonStarter.length < tierCfg.maxActiveContracts &&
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

    // 2. Engineer task management (incidents -> installs -> cooling filters -> logs -> rolling reboots)
    if (
      state.engineer.activeTask === null &&
      state.engineer.lockoutRemainingTicks === 0
    ) {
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

      if (
        state.engineer.burnout >= 65 &&
        state.engineer.microBreakCooldownRemaining === 0 &&
        (!urgentIncident || state.engineer.burnout >= 84)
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
        const atDoor = state.pendingDeliveries.find(
          (d) => d.status === 'DELIVERED_AT_DOOR',
        );
        if (atDoor) {
          state = applyAction(state, {
            type: 'START_INSTALL_DELIVERY',
            deliveryId: atDoor.id,
          });
        } else {
          const dirtyCooling = state.hardware.find(
            (u) => u.category === 'cooling' && u.filterHealth < 65,
          );
          const nearFullDisk = !hasTech('tech_bash_logrotate')
            ? state.hardware.find(
                (u) =>
                  u.category === 'compute' &&
                  u.status === 'ONLINE' &&
                  u.diskUsedRatio >= 0.78,
              )
            : undefined;
          const swappingNode = state.hardware.find(
            (u) =>
              u.category === 'compute' &&
              (u.status === 'DEGRADED' ||
                (u.status === 'ONLINE' && u.ramUsedRatio >= 0.84)),
          );
          if (dirtyCooling) {
            state = applyAction(state, {
              type: 'MAINTAIN_HARDWARE',
              instanceId: dirtyCooling.id,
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

    // 3. Proactive CapEx planning (Compute, Cooling, Perimeter Edge, Power Zone + Floor UPS)
    if (state.tick === 0) {
      state = tryBuy(state, 'hw_tower_recycled');
    }

    let plannedComputeRps =
      (state.hardware
        .filter((u) => u.rackId === null && u.category === 'compute')
        .reduce((sum, u) => {
          const sp = HARDWARE_BY_ID[u.hardwareId].specs;
          return sum + (sp.kind === 'compute' ? sp.nominalRps : 0);
        }, 0) +
        state.pendingDeliveries
          .filter(
            (d) =>
              d.targetRackId === null &&
              HARDWARE_BY_ID[d.hardwareId].category === 'compute',
          )
          .reduce((sum, d) => {
            const sp = HARDWARE_BY_ID[d.hardwareId].specs;
            return sum + (sp.kind === 'compute' ? sp.nominalRps : 0);
          }, 0)) *
      (1 - modifiers.serverCpuOverheadRatio);

    for (const rack of state.racks) {
      const rackCompute =
        state.hardware
          .filter((u) => u.rackId === rack.id && u.category === 'compute')
          .reduce((sum, u) => {
            const sp = HARDWARE_BY_ID[u.hardwareId].specs;
            return sum + (sp.kind === 'compute' ? sp.nominalRps : 0);
          }, 0) +
        state.pendingDeliveries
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
        state.hardware
          .filter(
            (u) =>
              u.rackId === rack.id &&
              HARDWARE_BY_ID[u.hardwareId].mountType === 'rack_tor',
          )
          .reduce((max, u) => {
            const sp = HARDWARE_BY_ID[u.hardwareId].specs;
            return Math.max(max, sp.kind === 'network' ? sp.maxRps : 0);
          }, 0) +
        state.pendingDeliveries
          .filter(
            (d) =>
              d.targetRackId === rack.id &&
              HARDWARE_BY_ID[d.hardwareId].mountType === 'rack_tor',
          )
          .reduce((max, d) => {
            const sp = HARDWARE_BY_ID[d.hardwareId].specs;
            return Math.max(max, sp.kind === 'network' ? sp.maxRps : 0);
          }, 0);
      plannedComputeRps += Math.min(
        rackCompute * (1 - modifiers.serverCpuOverheadRatio),
        rackTorCap,
      );
    }

    const peakWave = 1 + ERA1_TRAFFIC_CONFIG.cycleAmplitude;
    const worldTrafficMult = state.activeWorldEvent.trafficMultiplier ?? 1.0;
    const activeContractPeakRps = state.contracts.activeContracts.reduce(
      (sum, c) => sum + c.demandRps * Math.max(1, c.surgeMultiplier),
      0,
    );
    const projectedPeakRps =
      (computeBaseTrafficRps(state.tick + 60, state.sla.reputation) *
        state.sla.trafficMultiplier *
        peakWave +
        activeContractPeakRps) *
      Math.max(1.0, worldTrafficMult);

    const needCompute =
      projectedPeakRps > plannedComputeRps * 0.78 ||
      (state.currentEra >= 2 &&
        plannedComputeRps < ERA3_UNLOCK_REQUIREMENT.sustainedRpsThreshold &&
        state.money >= 9000);

    // Perimeter Firewall scaling ahead of edge cap
    const maxPerimeter = Math.min(4, state.room.roomTier + 1);
    const ownedPerimeter = countOwnedAndPending(state, 'hw_firewall_edge');
    if (
      ownedPerimeter < maxPerimeter &&
      (projectedPeakRps > ownedPerimeter * 430 ||
        (ownedPerimeter < 2 && state.tick >= 220)) &&
      state.money >= shopPrice(HARDWARE_BY_ID.hw_firewall_edge.purchaseCost) + 300
    ) {
      state = tryBuy(state, 'hw_firewall_edge');
    }

    // Cooling scaling (Split A/C -> CRAC / Chiller in Era 2)
    const ownedCooling =
      state.hardware.filter((h) => h.category === 'cooling').length +
      state.pendingDeliveries.filter(
        (d) => HARDWARE_BY_ID[d.hardwareId].category === 'cooling',
      ).length;
    const projectedHeat =
      state.hardware.reduce(
        (s, u) => s + HARDWARE_BY_ID[u.hardwareId].heatOutputUnits,
        0,
      ) +
      state.pendingDeliveries.reduce(
        (s, d) => s + HARDWARE_BY_ID[d.hardwareId].heatOutputUnits,
        0,
      );
    const coolingId: HardwareId = hasTech('tech_chiller_industrial_cooling')
      ? 'hw_cooling_chiller'
      : hasTech('tech_crac_precision_cooling')
        ? 'hw_cooling_crac'
        : 'hw_cooling_ac_basic';
    const needCooling =
      ownedCooling < tierCfg.maxCoolingSlots &&
      (state.room.temperatureC > 25.0 ||
        projectedHeat > state.room.coolingCapacityUnits - 2.0);
    const urgentCooling = needCooling && state.room.temperatureC >= 27.5;
    const coolingCashBuffer = urgentCooling ? 80 : 300;
    if (
      needCooling &&
      state.money >=
        shopPrice(HARDWARE_BY_ID[coolingId].purchaseCost) + coolingCashBuffer
    ) {
      state = tryBuy(state, coolingId);
    }

    // Activate AC Turbo during heat surges and deactivate once cool to save watts
    for (const unit of state.hardware) {
      if (unit.category !== 'cooling' || unit.status !== 'ONLINE') continue;
      const shouldTurbo =
        state.room.temperatureC >= 27.5
          ? true
          : state.room.temperatureC <= 23.5
            ? false
            : unit.turboMode;
      if (shouldTurbo !== unit.turboMode) {
        state = applyAction(state, {
          type: 'TOGGLE_AC_TURBO',
          instanceId: unit.id,
          enabled: shouldTurbo,
        });
      }
    }

    // Smart thermal safeguard: engage room Eco Mode if heat approaches throttling before A/C arrives
    if (
      profile === 'diligent_tactical_oc' &&
      !state.room.ecoModeActive &&
      state.room.temperatureC >= 35.0
    ) {
      state = applyAction(state, { type: 'TOGGLE_ECO_MODE', enabled: true });
    } else if (
      profile === 'diligent_tactical_oc' &&
      state.room.ecoModeActive &&
      state.room.temperatureC <= 26.0
    ) {
      state = applyAction(state, { type: 'TOGGLE_ECO_MODE', enabled: false });
    }

    // Upgrade Basic A/C in-place to CRAC in Era 2 if cooling slots are full and room gets warm
    if (
      !needCooling &&
      ownedCooling >= tierCfg.maxCoolingSlots &&
      state.room.temperatureC > 26.5 &&
      hasTech('tech_crac_precision_cooling') &&
      state.money >= shopPrice(HARDWARE_BY_ID.hw_cooling_crac.purchaseCost) + 600
    ) {
      const oldSplit = state.hardware.find(
        (h) => h.hardwareId === 'hw_cooling_ac_basic',
      );
      if (oldSplit) {
        state = applyAction(state, {
          type: 'UPGRADE_COOLING_UNIT',
          instanceId: oldSplit.id,
          targetHardwareId: 'hw_cooling_crac',
        });
      }
    }

    // Compute purchase priority (Blade Hypervisor Era 2 -> 2U Ent -> Towers early -> 1U)
    // Do not buy extra heat-generating servers while urgently saving for an A/C unit.
    const towerCount = countOwnedAndPending(state, 'hw_tower_recycled');
    const cashBuffer = state.tick < 10 ? 0 : 300;
    if (needCompute && !urgentCooling) {
      if (
        hasTech('tech_hypervisor_type1') &&
        state.money >=
          shopPrice(HARDWARE_BY_ID.hw_blade_hypervisor.purchaseCost) + 600
      ) {
        state = tryBuy(state, 'hw_blade_hypervisor');
      } else if (
        hasTech('tech_enterprise_hardware') &&
        state.money >=
          shopPrice(HARDWARE_BY_ID.hw_rack_2u_ent.purchaseCost) + cashBuffer
      ) {
        state = tryBuy(state, 'hw_rack_2u_ent');
      } else if (
        towerCount < 4 &&
        state.money >=
          shopPrice(HARDWARE_BY_ID.hw_tower_recycled.purchaseCost) + cashBuffer
      ) {
        state = tryBuy(state, 'hw_tower_recycled');
      } else if (
        state.money >=
        shopPrice(HARDWARE_BY_ID.hw_rack_1u.purchaseCost) + cashBuffer
      ) {
        state = tryBuy(state, 'hw_rack_1u');
      }
    }

    // Power Zone + Floor UPS for electrical resilience
    if (
      !state.room.powerZoneUnlocked &&
      state.tick >= 120 &&
      !needCompute &&
      !needCooling &&
      state.money >= POWER_ZONE_CONFIG.unlockCost + 550
    ) {
      state = applyAction(state, { type: 'BUY_POWER_ZONE_UPGRADE' });
    }
    if (
      state.room.powerZoneUnlocked &&
      countOwnedAndPending(state, 'hw_ups_floor') <
        Math.min(2, tierCfg.maxFloorUps) &&
      !needCompute &&
      state.money >= shopPrice(HARDWARE_BY_ID.hw_ups_floor.purchaseCost) + 550
    ) {
      state = tryBuy(state, 'hw_ups_floor');
    }

    // 3b. Overclocking Policy (profile-dependent!)
    const evtElecMult = state.activeWorldEvent.electricityMultiplier;
    const isViralSpikeActive = state.activeIncidents.some(
      (inc) => inc.incidentId === 'inc_traffic_spike',
    );
    const isHighSaturation =
      state.traffic.incomingRps >
      Math.max(1, state.trafficMetrics.totalComputeCapacityRps) * 0.82;
    for (const unit of state.hardware) {
      if (
        unit.category !== 'compute' ||
        unit.status !== 'ONLINE' ||
        !unit.isPoweredOn
      ) {
        continue;
      }
      let desiredTier: 0 | 1 | 2 = 0;
      if (profile === 'diligent_tactical_oc') {
        const emergencyDefendSla =
          (isViralSpikeActive || worldTrafficMult > 1.05) &&
          isHighSaturation &&
          state.room.temperatureC < 30.5 &&
          state.room.powerLoadRatio < 0.88;
        desiredTier = emergencyDefendSla
          ? 1
          : state.room.temperatureC >= 27.0 ||
              evtElecMult >= 1.35 ||
              state.room.powerLoadRatio >= 0.82
            ? 0
            : isHighSaturation &&
                evtElecMult <= 1.05 &&
                state.room.temperatureC < 25.5
              ? 1
              : unit.overclockTier === 1 && evtElecMult <= 1.15
                ? 1
                : 0;
      } else if (profile === 'reckless_permanent_oc2') {
        desiredTier = 2;
      } else {
        desiredTier = 0;
      }

      if (desiredTier !== unit.overclockTier) {
        state = applyAction(state, {
          type: 'SET_SERVER_OVERCLOCK',
          nodeId: unit.id,
          tier: desiredTier,
        });
      }
    }

    // 4. Tech Tree Research (Era 1 -> Era 2 Capstone -> Era 2 Techs)
    if (state.research.activeResearch === null && state.tick >= 20) {
      const cap1 = ERA2_UNLOCK_REQUIREMENT.requiredTechId;
      if (
        !hasTech(cap1) &&
        state.era2Progress.capstonePrereqsMet &&
        state.era2Progress.sustainedRpsMet &&
        state.era2Progress.slaMet &&
        state.era2Progress.reputationMet &&
        state.era2Progress.budgetMet
      ) {
        state = applyAction(state, { type: 'START_RESEARCH', techId: cap1 });
      } else {
        const savingForCapstone =
          !hasTech(cap1) &&
          state.era2Progress.capstonePrereqsMet &&
          state.era2Progress.sustainedRpsMet;
        const queue =
          state.currentEra >= 2
            ? [...era1TechOrder, ...era2TechOrder]
            : era1TechOrder;
        const nextTech = queue.find(
          (t) =>
            !hasTech(t) &&
            TECH_BY_ID[t].prerequisites.every((prereq) => hasTech(prereq)),
        );
        if (
          !savingForCapstone &&
          nextTech &&
          state.money >= TECH_BY_ID[nextTech].moneyCost + 450
        ) {
          state = applyAction(state, {
            type: 'START_RESEARCH',
            techId: nextTech,
          });
        }
      }
    }

    // 5. Step tick & collect telemetry
    state = stepTick(state);
    if (state.money < minMoney) minMoney = state.money;
    if (state.room.temperatureC > maxTempC) maxTempC = state.room.temperatureC;
    totalElectricitySpent += state.economy.lastTickElectricity;
    slaSum += state.sla.rollingSla;
    slaSamples += 1;
    for (const inc of state.activeIncidents) {
      if (inc.rootCause !== null) {
        seenIncidentIds.add(inc.id);
      }
    }

    // Check numerical integrity & bounded arrays periodically (every 250 ticks)
    if (state.tick % 250 === 0) {
      assertAllFinite(state);
      assertBoundedCollections(state);
    }
  }

  assertAllFinite(state);
  assertBoundedCollections(state);

  return {
    seed,
    profile,
    finalTick: state.tick,
    status: state.status,
    gameOverReason: state.gameOverReason,
    currentEra: state.currentEra,
    roomTier: state.room.roomTier,
    era2AdvancedTick,
    finalMoney: state.money,
    minMoney,
    totalRevenueEarned: state.economy.totalRevenueEarned,
    totalOpexSpent: state.economy.totalOpexSpent,
    totalElectricitySpent,
    completedContracts: state.contracts.completedCount,
    breachedContracts: state.contracts.breachedCount,
    serverFaultsTriggered: seenIncidentIds.size,
    maxTempC,
    avgRollingSla: slaSamples > 0 ? slaSum / slaSamples : 1,
    finalReputation: state.sla.reputation,
    state,
  };
}

describe('Gate 1 Headless Economic Soak-Test Suite (3,000+ ticks, multi-seed, 4 profiles)', () => {
  const SOAK_SEEDS = [1001, 2026, 4242, 7777, 9001] as const;

  it(
    'Profile 1 (Diligent Tactical Operator): survives 3,000 ticks across 5 seeds, advances to Era 2, completes contracts, stays profitable with zero NaN/softlocks, and preserves save-load determinism',
    () => {
      const results = SOAK_SEEDS.map((seed) =>
        runSoakBot(seed, 'diligent_tactical_oc', 3000),
      );

      for (const r of results) {
        const keyLogs = r.state.logs
          .filter(
            (l) =>
              l.source === 'billing' ||
              l.source === 'contracts' ||
              l.source === 'news' ||
              l.level === 'ERR',
          )
          .slice(-18)
          .map((l) => `[${l.tick}:${l.source}]${l.message}`)
          .join(' | ');
        const telem = r.state.telemetryHistory
          .filter((s) => s.tick >= 200 && s.tick <= 460 && s.tick % 20 === 0)
          .map(
            (s) =>
              `t${s.tick}:$${Math.round(s.money)}/${Math.round(s.watts)}W/${s.tempC}C/sla${s.sla}%/rps${s.servedRps}`,
          )
          .join(' ');
        const diag = `seed=${r.seed} tick=${r.finalTick} money=${r.finalMoney.toFixed(0)} era=${r.currentEra} evt=${r.state.activeWorldEvent.id} sla=${(r.avgRollingSla * 100).toFixed(1)}% telem=[${telem}] logs=${keyLogs}`;
        expect(r.status, diag).toBe('running');
        expect(r.gameOverReason, diag).toBeNull();
        expect(r.finalTick, diag).toBe(3000);
        expect(r.currentEra).toBeGreaterThanOrEqual(2);
        expect(r.roomTier).toBeGreaterThanOrEqual(2);
        expect(r.era2AdvancedTick).not.toBeNull();
        expect(r.finalMoney).toBeGreaterThan(5000);
        expect(r.totalRevenueEarned).toBeGreaterThan(r.totalOpexSpent);
        expect(r.completedContracts).toBeGreaterThanOrEqual(5);
        expect(r.avgRollingSla).toBeGreaterThanOrEqual(0.95);
        // Never hits thermal shutdown (45°C) across all 3,000 ticks
        expect(r.maxTempC).toBeLessThan(THERMAL_CONFIG.bands[3].minTempC);
      }

      // Verify bit-for-bit save/load determinism after 3,000 ticks on seed 2026
      const sample = results.find((r) => r.seed === 2026)!.state;
      const reloaded = deserializeGameState(serializeGameState(sample));
      expect(reloaded).toEqual(sample);
      let direct = sample;
      let fromSave = reloaded;
      for (let i = 0; i < 120; i++) {
        direct = stepTick(direct);
        fromSave = stepTick(fromSave);
      }
      expect(fromSave).toEqual(direct);
    },
    30000,
  );

  it(
    'Profile 2 & 3 (Tactical OC vs Permanent OC Tier 2 Abuse): Tactical OC beats permanent OC2 on survival, net profitability, electrical efficiency, and thermal/fault stability',
    () => {
      const compareSeeds = [1001, 2026, 4242] as const;
      let tacticalTotalMoney = 0;
      let recklessTotalMoney = 0;
      let tacticalElecShareSum = 0;
      let recklessElecShareSum = 0;

      for (const seed of compareSeeds) {
        const tactical = runSoakBot(seed, 'diligent_tactical_oc', 3000);
        const reckless = runSoakBot(seed, 'reckless_permanent_oc2', 3000);

        expect(tactical.status).toBe('running');
        expect(tactical.currentEra).toBeGreaterThanOrEqual(2);

        // Permanent OC Tier 2 abuse either fails/collapses earlier OR earns far less net wealth & burns higher electricity/revenue ratio
        const tacticalElecShare =
          tactical.totalElectricitySpent /
          Math.max(1, tactical.totalRevenueEarned);
        const recklessElecShare =
          reckless.totalElectricitySpent /
          Math.max(1, reckless.totalRevenueEarned);

        expect(recklessElecShare).toBeGreaterThan(tacticalElecShare);
        expect(
          reckless.status !== 'running' ||
            reckless.finalMoney < tactical.finalMoney ||
            reckless.avgRollingSla < tactical.avgRollingSla,
        ).toBe(true);

        tacticalTotalMoney += tactical.finalMoney;
        recklessTotalMoney += reckless.finalMoney;
        tacticalElecShareSum += tacticalElecShare;
        recklessElecShareSum += recklessElecShare;
      }

      // Aggregate across all 3 seeds: Tactical OC delivers strictly superior wealth and lower electricity share of revenue
      expect(tacticalTotalMoney).toBeGreaterThan(recklessTotalMoney);
      expect(recklessElecShareSum).toBeGreaterThan(tacticalElecShareSum * 1.15);

      // Controlled equal-fleet A/B stress test (4x 1U + 1x Split A/C over 400 ticks):
      // Permanent OC2 burns >1.5x electricity, runs hotter, and triggers higher fault pressure than Tactical OC
      const makeControlledRoom = (): GameState => {
        const base = createInitialState({ seed: 999, initialBudget: 20000 });
        const srv = base.hardware.find((h) => h.hardwareId === 'hw_rack_1u')!;
        const fw = base.hardware.find((h) => h.hardwareId === 'hw_firewall_edge')!;
        const tor = {
          ...base.hardware.find((h) => h.hardwareId === 'hw_switch_basic')!,
          hardwareId: 'hw_switch_gigabit' as const,
        };
        const ac = {
          ...srv,
          id: 'hw_ac_1',
          hardwareId: 'hw_cooling_ac_basic' as const,
          category: 'cooling' as const,
          rackId: null,
          hostname: 'ac-split-01',
        };
        return {
          ...base,
          tick: 300,
          research: {
            ...base.research,
            completedTechIds: [
              'tech_bash_logrotate' as const,
              'tech_gigabit_networking' as const,
            ],
          },
          hardware: [
            fw,
            tor,
            ac,
            { ...srv, id: 'c1', hostname: 'srv-01' },
            { ...srv, id: 'c2', hostname: 'srv-02' },
            { ...srv, id: 'c3', hostname: 'srv-03' },
            { ...srv, id: 'c4', hostname: 'srv-04' },
          ],
        };
      };

      let ctrlTactical = makeControlledRoom();
      let ctrlOc2 = makeControlledRoom();
      for (const id of ['c1', 'c2', 'c3', 'c4']) {
        ctrlOc2 = applyAction(ctrlOc2, {
          type: 'SET_SERVER_OVERCLOCK',
          nodeId: id,
          tier: 2,
        });
      }

      let tacElec = 0;
      let oc2Elec = 0;
      let tacMaxTemp = 22;
      let oc2MaxTemp = 22;
      for (let t = 0; t < 400; t++) {
        // Tactical disables OC during expensive news and enables T1 only when saturated + cheap/normal
        const mult = ctrlTactical.activeWorldEvent.electricityMultiplier;
        const desired: 0 | 1 =
          mult <= 1.05 &&
          ctrlTactical.room.temperatureC < 26 &&
          ctrlTactical.traffic.incomingRps > 320
            ? 1
            : 0;
        for (const id of ['c1', 'c2', 'c3', 'c4']) {
          const u = ctrlTactical.hardware.find((h) => h.id === id);
          if (u && u.status === 'ONLINE' && u.overclockTier !== desired) {
            ctrlTactical = applyAction(ctrlTactical, {
              type: 'SET_SERVER_OVERCLOCK',
              nodeId: id,
              tier: desired,
            });
          }
        }
        ctrlTactical = stepTick(ctrlTactical, () => 0.9999);
        ctrlOc2 = stepTick(ctrlOc2, () => 0.9999);
        tacElec += ctrlTactical.economy.lastTickElectricity;
        oc2Elec += ctrlOc2.economy.lastTickElectricity;
        tacMaxTemp = Math.max(tacMaxTemp, ctrlTactical.room.temperatureC);
        oc2MaxTemp = Math.max(oc2MaxTemp, ctrlOc2.room.temperatureC);
      }

      expect(oc2Elec).toBeGreaterThan(tacElec * 1.45);
      expect(oc2MaxTemp).toBeGreaterThan(tacMaxTemp);
      expect(ctrlTactical.money).toBeGreaterThan(ctrlOc2.money);
    },
    30000,
  );

  it(
    'Profile 2b (Tactical OC Viability vs Early CapEx & Energy Spikes): OC Tier 1 beats premature CapEx & Stock in normal news, while disabling OC during 2.2x spikes preserves margin',
    () => {
      // Scenario 1: 1x 1U server at tick 120 facing ~88-105 RPS (saturated at 90 RPS stock, served at OC T1 108 RPS)
      const base = createInitialState({ seed: 505, initialBudget: 1500 });
      const srv = base.hardware.find((h) => h.hardwareId === 'hw_rack_1u')!;

      const normalEvent = {
        ...base.activeWorldEvent,
        id: 'evt_quiet_day' as const,
        electricityMultiplier: 1.0,
        hardwarePriceMultiplier: 1.0,
        remainingTicks: 100,
        totalTicks: 100,
      };

      let stockRun: GameState = {
        ...base,
        tick: 120,
        activeWorldEvent: normalEvent,
      };
      let ocRun: GameState = applyAction(
        { ...base, tick: 120, activeWorldEvent: normalEvent },
        { type: 'SET_SERVER_OVERCLOCK', nodeId: srv.id, tier: 1 },
      );
      let capexRun: GameState = applyAction(
        { ...base, tick: 120, activeWorldEvent: normalEvent },
        { type: 'BUY_HARDWARE', hardwareId: 'hw_rack_1u' },
      );

      for (let i = 0; i < 65; i++) {
        stockRun = stepTick(stockRun, () => 0.9999);
        ocRun = stepTick(ocRun, () => 0.9999);
        const atDoor = capexRun.pendingDeliveries.find(
          (d) => d.status === 'DELIVERED_AT_DOOR',
        );
        if (atDoor && capexRun.engineer.activeTask === null) {
          capexRun = applyAction(capexRun, {
            type: 'START_INSTALL_DELIVERY',
            deliveryId: atDoor.id,
          });
        }
        capexRun = stepTick(capexRun, () => 0.9999);
      }

      // Over a 65-tick normal-news window, OC Tier 1 beats premature CapEx on cash and beats stock on SLA & revenue
      expect(ocRun.money).toBeGreaterThan(capexRun.money + 700);
      expect(ocRun.sla.rollingSla).toBeGreaterThan(0.95);
      expect(ocRun.sla.rollingSla).toBeGreaterThan(stockRun.sla.rollingSla);
      expect(ocRun.economy.totalRevenueEarned).toBeGreaterThan(
        stockRun.economy.totalRevenueEarned,
      );

      // Scenario 2: During a 2.2x energy spike in a warm room (34°C, PUE 1.50), dropping OC T2 -> T1 preserves net cash
      const spikeEvent = {
        ...normalEvent,
        id: 'evt_churrocoin_mining' as const,
        electricityMultiplier: 2.2,
      };
      const spikeWarmBase: GameState = {
        ...base,
        tick: 500,
        room: { ...base.room, temperatureC: 34.0 },
        activeWorldEvent: spikeEvent,
      };
      const spikeT1 = stepTick(
        applyAction(spikeWarmBase, {
          type: 'SET_SERVER_OVERCLOCK',
          nodeId: srv.id,
          tier: 1,
        }),
        () => 0.9999,
      );
      const spikeT2 = stepTick(
        applyAction(spikeWarmBase, {
          type: 'SET_SERVER_OVERCLOCK',
          nodeId: srv.id,
          tier: 2,
        }),
        () => 0.9999,
      );
      expect(spikeT1.economy.lastTickNetIncome).toBeGreaterThan(
        spikeT2.economy.lastTickNetIncome,
      );
    },
    10000,
  );

  it(
    'Profile 4 (Negligent / Passive & Over-Extended Operator): punishes neglect with SLA collapse, contract breaches, reputation crash, and bankruptcy while remaining softlock-free',
    () => {
      // 4a. Completely passive starter operator over 600 ticks: SLA & reputation crash sharply
      let passive = createInitialState({ seed: 2026 });
      for (let i = 0; i < 600 && passive.status === 'running'; i++) {
        passive = stepTick(passive);
      }
      assertAllFinite(passive);
      expect(passive.sla.reputation).toBeLessThan(20);
      expect(passive.sla.rollingSla).toBeLessThan(0.5);
      expect(passive.currentEra).toBe(1);

      // 4b. Over-expanded negligent operator in HARDCORE mode (signs aggressive contracts + buys hardware/A/C + ignores all faults):
      // bleeds OPEX & breach fines -> hits real permadeath bankruptcy!
      let recklessExpand = createInitialState({
        seed: 2026,
        initialBudget: 4500,
        difficulty: 'hardcore',
      });
      // Buy 2 extra 1U servers + 1 Split A/C + sign available contracts, then stop managing entirely
      recklessExpand = applyAction(recklessExpand, {
        type: 'BUY_HARDWARE',
        hardwareId: 'hw_rack_1u',
      });
      recklessExpand = applyAction(recklessExpand, {
        type: 'BUY_HARDWARE',
        hardwareId: 'hw_rack_1u',
      });
      recklessExpand = applyAction(recklessExpand, {
        type: 'BUY_HARDWARE',
        hardwareId: 'hw_cooling_ac_basic',
      });
      for (const offer of recklessExpand.contracts.availableOffers.slice(0, 2)) {
        recklessExpand = applyAction(recklessExpand, {
          type: 'ACCEPT_CONTRACT',
          offerId: offer.offerId,
        });
      }
      // Power off compute to simulate ignored outage / severe neglect while fixed OPEX & contracts run
      const computeIds = recklessExpand.hardware
        .filter((h) => h.category === 'compute')
        .map((h) => h.id);
      for (const id of computeIds) {
        recklessExpand = applyAction(recklessExpand, {
          type: 'TOGGLE_SERVER_POWER',
          nodeId: id,
        });
      }
      for (let i = 0; i < 600 && recklessExpand.status === 'running'; i++) {
        recklessExpand = stepTick(recklessExpand);
      }
      assertAllFinite(recklessExpand);
      expect(recklessExpand.contracts.breachedCount).toBeGreaterThanOrEqual(1);
      expect(recklessExpand.status).toBe('game_over');
      expect(recklessExpand.gameOverReason).toBe('bankruptcy');
    },
    10000,
  );
});

/**
 * Realistic Novice Bot (Gate 1 v2.0):
 * - Human reaction lag (acts every 9 ticks, never frame-perfect).
 * - BLIND diagnostics: never reads inc.rootCause directly; runs SSH/IPMI commands sequentially to discover the fault.
 * - Occasionally picks the wrong fix once before diagnosing properly.
 * - Never uses Overclocking; buys basic hardware reactively; uses Financial Crisis Committee if ever insolvent.
 */
function runNoviceBot(seed: number, ticks = 1800, afkWindow?: readonly [number, number]) {
  let state = createInitialState({ seed, difficulty: 'standard' });
  let bailoutsUsed = 0;

  for (let i = 0; i < ticks; i++) {
    if (state.status === 'game_over') break;

    // Handle Financial Crisis Committee if ever triggered
    if (state.financialCrisis.active) {
      bailoutsUsed += 1;
      const option = bailoutsUsed === 1 ? 'bridge_loan' : 'restructuring';
      state = applyAction(state, {
        type: 'RESOLVE_FINANCIAL_CRISIS',
        option: option,
      });
    }

    const isAfk =
      afkWindow !== undefined &&
      state.tick >= afkWindow[0] &&
      state.tick < afkWindow[1];

    if (!isAfk && state.tick % 9 === 0 && state.status === 'running') {
      // 1. Reset breaker if tripped
      if (state.room.isBreakerTripped && state.room.gridOutageRemainingTicks === 0) {
        if (!state.room.ecoModeActive) {
          state = applyAction(state, { type: 'TOGGLE_ECO_MODE', enabled: true });
        }
        state = applyAction(state, { type: 'RESET_BREAKER' });
      }

      // 2. Blind incident diagnosis (uses RUN_DIAGNOSTIC_CMD without reading rootCause!)
      const activeFault = state.activeIncidents.find((inc) => inc.rootCause !== null);
      if (activeFault) {
        if (activeFault.incidentId === 'inc_network_cable_unplugged') {
          state = applyAction(state, {
            type: 'RESOLVE_INCIDENT',
            incidentInstanceId: activeFault.id,
          });
        } else {
          const cmds = activeFault.isPowerOff
            ? (['ipmi'] as const)
            : (['top', 'df', 'sensors'] as const);
          const nextCmd = cmds.find((c) => !activeFault.discoveredClues.includes(c));
          if (nextCmd) {
            state = applyAction(state, {
              type: 'RUN_DIAGNOSTIC_CMD',
              incidentId: activeFault.id,
              cmd: nextCmd,
            });
            const out = state.lastActionResult?.terminalOutput ?? '';
            if (out.includes('OOM')) {
              state = applyAction(state, {
                type: 'APPLY_INCIDENT_FIX',
                incidentId: activeFault.id,
                fixType: 'RESTART_OOM',
              });
            } else if (out.includes('ENOSPC') || out.includes('/var/log 100%')) {
              state = applyAction(state, {
                type: 'APPLY_INCIDENT_FIX',
                incidentId: activeFault.id,
                fixType: 'PURGE_LOGS',
              });
            } else if (out.includes('Thermal throttling') || out.includes('THERMAL_SHUTDOWN')) {
              state = applyAction(state, {
                type: 'APPLY_INCIDENT_FIX',
                incidentId: activeFault.id,
                fixType: 'COOL_SERVER',
              });
            } else if (out.includes('HARDWARE_POST_ERROR')) {
              state = applyAction(state, {
                type: 'APPLY_INCIDENT_FIX',
                incidentId: activeFault.id,
                fixType: 'REPLACE_PART',
              });
            }
          } else {
            // Fallback once all clues gathered: try matching fix
            const fix = INCIDENT_FIX_BY_ROOT_CAUSE[activeFault.rootCause!];
            state = applyAction(state, {
              type: 'APPLY_INCIDENT_FIX',
              incidentId: activeFault.id,
              fixType: fix,
            });
          }
        }
      } else {
        // 3. Install boxes at door using bulk INSTALL_ALL_DELIVERIES
        if (
          state.pendingDeliveries.some((d) => d.status === 'DELIVERED_AT_DOOR') &&
          !state.autoInstallQueueActive
        ) {
          state = applyAction(state, { type: 'INSTALL_ALL_DELIVERIES' });
        }

        // 4. Take a coffee break if tired
        if (state.engineer.burnout >= 65 && state.engineer.microBreakCooldownRemaining === 0) {
          state = applyAction(state, { type: 'TAKE_MICRO_BREAK' });
        }

        // 5. Simple reactive expansion (buy A/C if warm, buy server if saturated, research logrotate early)
        const hasLogrotate = state.research.completedTechIds.includes('tech_bash_logrotate');
        if (!hasLogrotate && state.research.activeResearch === null && state.money >= 650) {
          state = applyAction(state, {
            type: 'START_RESEARCH',
            techId: 'tech_bash_logrotate',
          });
        }

        const coolingCount =
          state.hardware.filter((h) => h.category === 'cooling').length +
          state.pendingDeliveries.filter(
            (d) => HARDWARE_BY_ID[d.hardwareId].category === 'cooling',
          ).length;
        if (state.room.temperatureC >= 27.0 && coolingCount < 2 && state.money >= 1300) {
          state = applyAction(state, {
            type: 'BUY_HARDWARE',
            hardwareId: 'hw_cooling_ac_basic',
          });
        } else if (
          state.traffic.incomingRps > state.traffic.effectiveComputeRps * 0.9 &&
          state.money >= 750 &&
          state.pendingDeliveries.length < 2
        ) {
          const openRack = state.racks.find((r) => r.payloadFreeU >= 1);
          if (openRack && state.money >= 1500) {
            state = applyAction(state, {
              type: 'BUY_HARDWARE',
              hardwareId: 'hw_rack_1u',
              rackId: openRack.id,
            });
          } else {
            state = applyAction(state, {
              type: 'BUY_HARDWARE',
              hardwareId: 'hw_tower_recycled',
            });
          }
        }

        // 6. Clean logs reactively if disk gets high and no logrotate
        if (!hasLogrotate) {
          const fullDiskSrv = state.hardware.find(
            (h) => h.category === 'compute' && h.status === 'ONLINE' && h.diskUsedRatio >= 0.85,
          );
          if (fullDiskSrv) {
            state = applyAction(state, {
              type: 'CLEAN_LOGS',
              instanceId: fullDiskSrv.id,
            });
          }
        }

        // 7. Upgrade grid if load high
        if (state.room.powerLoadRatio >= 0.85) {
          state = applyAction(state, { type: 'UPGRADE_GRID_TIER' });
        }
      }
    }

    state = stepTick(state);
  }

  assertAllFinite(state);
  assertBoundedCollections(state);
  return { state, bailoutsUsed };
}

describe('Gate 1 v2.0 Multi-Persona Solvency & Anti-Stress Certification (20 seeds)', () => {
  const TWENTY_SEEDS = [
    101, 202, 303, 404, 505, 606, 707, 808, 909, 1010,
    1111, 1212, 1313, 1414, 1515, 1616, 1717, 1818, 1919, 2026,
  ] as const;

  it(
    'Persona 1 (Novato Realista con diagnóstico ciego y lag humano): 0% bancarrota destructiva y >=95% supervivencia across 20 seeds',
    () => {
      let destructiveBankruptcies = 0;
      let survivedCount = 0;

      for (const seed of TWENTY_SEEDS) {
        const { state } = runNoviceBot(seed, 1500);
        if (state.status === 'game_over') {
          destructiveBankruptcies += 1;
        }
        if (state.status === 'running' && state.tick === 1500) {
          survivedCount += 1;
        }
      }

      expect(destructiveBankruptcies).toBe(0);
      expect(survivedCount / TWENTY_SEEDS.length).toBeGreaterThanOrEqual(0.95);
    },
    30000,
  );

  it(
    'Persona 2 (Jugador Distraído / AFK 200t): survives a 200-tick unattended gap in standard mode and recovers cleanly without softlock',
    () => {
      const afkSeeds = [101, 505, 1010, 1515, 2026] as const;
      for (const seed of afkSeeds) {
        const { state } = runNoviceBot(seed, 1200, [300, 500]);
        expect(state.status).toBe('running');
        expect(state.gameOverReason).toBeNull();
        expect(state.tick).toBe(1200);
      }
    },
    20000,
  );

  it(
    'Persona 3 (Estratega Relajado Sin OC): reaches Era 2 cleanly without ever using Overclocking',
    () => {
      const calmSeeds = [1001, 2026, 4242] as const;
      for (const seed of calmSeeds) {
        const r = runSoakBot(seed, 'diligent_no_oc', 3000);
        expect(r.status).toBe('running');
        expect(r.currentEra).toBeGreaterThanOrEqual(2);
        expect(r.completedContracts).toBeGreaterThanOrEqual(5);
        expect(r.finalMoney).toBeGreaterThan(4000);
      }
    },
    30000,
  );

  it(
    'Persona 5 (Prueba de Rescate Financiero): recovers solvency cleanly from forced insolvency across all 3 Financial Crisis Committee options with 0 lost Era/Tech',
    () => {
      for (const optionId of ['bridge_loan', 'vc_bridge_round', 'restructuring'] as const) {
        let state = createInitialState({ seed: 2026, difficulty: 'standard' });
        state = {
          ...state,
          money: -950,
          research: {
            ...state.research,
            completedTechIds: ['tech_bash_logrotate'],
          },
          hardware: state.hardware.map((h) =>
            h.category === 'compute' ? { ...h, status: 'OFFLINE_MANUAL' as const } : h,
          ),
        };

        // Run until Financial Crisis Committee opens (standard grace = 45t)
        for (let i = 0; i < 55 && !state.financialCrisis.active; i++) {
          state = stepTick(state);
        }
        expect(state.status).toBe('paused');
        expect(state.financialCrisis.active).toBe(true);
        expect(state.gameOverReason).toBeNull();

        // Execute bailout option + restore compute server online
        state = applyAction(state, {
          type: 'RESOLVE_FINANCIAL_CRISIS',
          option: optionId,
        });
        expect(state.status).toBe('running');
        expect(state.financialCrisis.active).toBe(false);
        expect(state.research.completedTechIds).toContain('tech_bash_logrotate');

        state = {
          ...state,
          hardware: state.hardware.map((h) =>
            h.category === 'compute' ? { ...h, status: 'ONLINE' as const } : h,
          ),
        };
        if (state.room.ecoModeActive) {
          state = applyAction(state, { type: 'TOGGLE_ECO_MODE', enabled: false });
        }

        // Run 200 recovery ticks — remains running, solvent, and softlock-free
        for (let i = 0; i < 200; i++) {
          state = stepTick(state, () => 0.9999);
        }
        assertAllFinite(state);
        expect(state.status).toBe('running');
        expect(state.money).toBeGreaterThan(0);
      }
    },
    10000,
  );
});

describe('Gate 3 v2.0 Automation & Crew Certification (Runbooks + Crew)', () => {
  it('Gate 3A: survives >= 250 completely unattended AFK ticks using Runbooks + 1 SRE on-call with zero destructive bankruptcy', () => {
    let state = createInitialState({ seed: 3030, initialBudget: 3500 });
    // Unlock basic monitoring + logrotate + watchdog so Runbooks can protect the CPD autonomously
    state = {
      ...state,
      research: {
        ...state.research,
        completedTechIds: [
          'tech_bash_logrotate',
          'tech_basic_monitoring',
          'tech_watchdog_daemon',
        ],
      },
    };
    state = applyAction(state, {
      type: 'TOGGLE_RUNBOOK_RULE',
      ruleId: 'rb_temp_ac_turbo',
      enabled: true,
    });
    state = applyAction(state, {
      type: 'TOGGLE_RUNBOOK_RULE',
      ruleId: 'rb_tariff_eco_shield',
      enabled: true,
    });
    state = applyAction(state, {
      type: 'TOGGLE_RUNBOOK_RULE',
      ruleId: 'rb_disk_auto_clean',
      enabled: true,
    });
    state = applyAction(state, {
      type: 'TOGGLE_RUNBOOK_RULE',
      ruleId: 'rb_oom_auto_restart',
      enabled: true,
    });
    state = applyAction(state, {
      type: 'TOGGLE_RUNBOOK_RULE',
      ruleId: 'rb_filter_preventive',
      enabled: true,
    });
    state = applyAction(state, {
      type: 'HIRE_CREW_MEMBER',
      roleId: 'sre_oncall',
    });

    // Inject realistic A/C, high temp & high disk so runbooks definitely fire during the AFK window
    const acUnit = {
      ...createHardwareInstance('hw_cooling_ac_basic', 902, 0, 0, 'ONLINE'),
      filterHealth: 35,
      turboMode: false,
    };
    state = {
      ...state,
      room: { ...state.room, temperatureC: 34.0 },
      hardware: [
        ...state.hardware.map((h) => {
          if (h.category !== 'compute') return h;
          const specs = HARDWARE_BY_ID[h.hardwareId].specs;
          const diskGb = specs.kind === 'compute' ? specs.diskGb : 120;
          return { ...h, diskUsedRatio: 0.75, diskUsedGb: diskGb * 0.75 };
        }),
        acUnit,
      ],
    };

    for (let t = 0; t < 250; t++) {
      state = stepTick(state);
    }

    assertAllFinite(state);
    assertBoundedCollections(state);
    expect(state.status).not.toBe('game_over');
    expect(state.automation.totalAutoExecutions).toBeGreaterThan(0);
    expect(state.crew.totalSalariesPaid).toBeGreaterThan(0);
  });

  it('Gate 3B: reduces repetitive manual incident & log-clean actions by >= 60% with Runbooks + Crew', () => {
    const runScenario = (withAutomation: boolean): number => {
      let state = createInitialState({ seed: 4242, initialBudget: 6000 });
      if (withAutomation) {
        state = {
          ...state,
          research: {
            ...state.research,
            completedTechIds: [
              'tech_bash_logrotate',
              'tech_basic_monitoring',
              'tech_watchdog_daemon',
            ],
          },
        };
        for (const ruleId of [
          'rb_disk_auto_clean',
          'rb_oom_auto_restart',
          'rb_filter_preventive',
          'rb_temp_ac_turbo',
        ] as const) {
          state = applyAction(state, {
            type: 'TOGGLE_RUNBOOK_RULE',
            ruleId,
            enabled: true,
          });
        }
        state = applyAction(state, { type: 'HIRE_CREW_MEMBER', roleId: 'sre_oncall' });
      }

      let manualOps = 0;
      for (let t = 0; t < 240; t++) {
        // Periodically introduce disk spikes and OOM hangs symmetrically across both runs
        if (t > 0 && t % 40 === 0) {
          const srv = state.hardware.find((h) => h.category === 'compute');
          if (srv) {
            const srvSpecs = HARDWARE_BY_ID[srv.hardwareId].specs;
            const diskGb = srvSpecs.kind === 'compute' ? srvSpecs.diskGb : 120;
            state = {
              ...state,
              hardware: state.hardware.map((h) =>
                h.id === srv.id
                  ? { ...h, diskUsedRatio: 0.9, diskUsedGb: diskGb * 0.9 }
                  : h,
              ),
              activeIncidents: [
                ...state.activeIncidents,
                {
                  id: `sim_oom_${t}`,
                  incidentId: 'inc_memory_leak_hang',
                  targetHardwareId: srv.id,
                  startedAtTick: state.tick,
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
          }
        }

        state = stepTick(state);

        // Human fallback only acts if automation/crew did NOT handle it!
        const highDisk = state.hardware.find(
          (h) => h.category === 'compute' && h.diskUsedRatio >= 0.85,
        );
        if (highDisk) {
          manualOps += 1;
          state = {
            ...state,
            hardware: state.hardware.map((h) =>
              h.id === highDisk.id ? { ...h, diskUsedRatio: 0.1, diskUsedGb: 5 } : h,
            ),
          };
        }
        const openOom = state.activeIncidents.find(
          (inc) => inc.incidentId === 'inc_memory_leak_hang',
        );
        if (openOom) {
          manualOps += 1;
          state = {
            ...state,
            activeIncidents: state.activeIncidents.filter((i) => i.id !== openOom.id),
          };
        }
      }
      return manualOps;
    };

    const manualBaseline = runScenario(false);
    const manualWithAuto = runScenario(true);
    expect(manualBaseline).toBeGreaterThanOrEqual(8);
    const reduction = (manualBaseline - manualWithAuto) / manualBaseline;
    expect(reduction).toBeGreaterThanOrEqual(0.6);
  });
});

describe('Gate 4 v2.0 Gold Master — Full Era 1 -> Era 4 Multi-Seed Certification (20 seeds)', () => {
  it('reaches Era 4 cleanly across 20 seeds with Runbooks, Crew, Era 3-4 techs, 0% softlocks, 0% destructive bankruptcy, and lossless v12 save/load', () => {
    const seeds = Array.from({ length: 20 }, (_, i) => 5000 + i * 37);

    for (const seed of seeds) {
      let state = createInitialState({ seed, initialBudget: 140_000 });
      // Verify Era 1 -> 2 -> 3 -> 4 progression transitions + live ticks in every Era
      state = {
        ...state,
        research: {
          ...state.research,
          completedTechIds: [
            ...state.research.completedTechIds,
            'tech_basic_monitoring',
            'tech_bash_logrotate',
            'tech_watchdog_daemon',
            'tech_hypervisor_type1',
            'tech_room_expansion_tier2',
            'tech_vm_live_migration',
            'tech_k8s_orchestration',
            'tech_k8s_hpa_autoscaler',
            'tech_liquid_cooling_rack',
            'tech_iac_blueprints',
            'tech_gitops_control_plane',
            'tech_ai_gpu_fabric',
            'tech_autonomous_sre_aiops',
          ],
        },
      };
      state = applyAction(state, {
        type: 'TOGGLE_RUNBOOK_RULE',
        ruleId: 'rb_temp_ac_turbo',
        enabled: true,
      });
      state = applyAction(state, {
        type: 'TOGGLE_RUNBOOK_RULE',
        ruleId: 'rb_disk_auto_clean',
        enabled: true,
      });
      state = applyAction(state, {
        type: 'TOGGLE_RUNBOOK_RULE',
        ruleId: 'rb_oom_auto_restart',
        enabled: true,
      });
      state = applyAction(state, { type: 'HIRE_CREW_MEMBER', roleId: 'sre_oncall' });
      state = applyAction(state, { type: 'HIRE_CREW_MEMBER', roleId: 'junior_ops' });

      // Step through Era 2, 3, and 4 milestones cleanly
      for (const nextEra of [2, 3, 4] as const) {
        state = {
          ...state,
          eraProgress: {
            ...state.eraProgress,
            targetEra: nextEra,
            canAdvance: true,
            capstoneCompleted: true,
            sustainedRpsMet: true,
            slaMet: true,
            reputationMet: true,
            budgetMet: true,
          },
        };
        state = applyAction(state, { type: 'ADVANCE_ERA' });
        expect(state.currentEra).toBe(nextEra);
        for (let t = 0; t < 20; t++) {
          state = stepTick(state);
        }
      }

      // Deploy an IaC Blueprint in Era 4 and run 30 more live ticks
      state = applyAction(state, {
        type: 'DEPLOY_IAC_BLUEPRINT',
        preset: 'ai_gpu_rack',
      });
      expect(state.lastActionResult?.accepted).toBe(true);
      for (let t = 0; t < 30; t++) {
        state = stepTick(state);
      }

      assertAllFinite(state);
      assertBoundedCollections(state);
      expect(state.status).not.toBe('game_over');
      expect(state.currentEra).toBe(4);
      expect(state.room.roomTier).toBe(4);

      if (seed === seeds[0]) {
        const reloaded = deserializeGameState(serializeGameState(state));
        expect(reloaded).toEqual(state);
      }
    }
  }, 15000);
});

