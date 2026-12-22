import {
  COMPUTE_RESOURCE_CONFIG,
  ERA1_TRAFFIC_CONFIG,
  HARDWARE_BY_ID,
  INCIDENTS_BY_ID,
  MAINTENANCE_CONFIG,
  POWER_CONFIG,
} from '../data/index.ts';
import type { ThermalBand } from '../data/index.ts';
import {
  appendLog,
  deriveHardwareStatus,
  getEffectiveOverclockTier,
  getOverclockProfile,
  isHardwareOperational,
} from './modifiers.ts';
import type {
  ActiveIncident,
  DerivedModifiers,
  HardwareInstance,
  LogEntry,
  RackCabinetInstance,
  Rng,
  TrafficBottleneck,
  TrafficMetrics,
  TrafficState,
} from './types.ts';

/**
 * Pure time-based logistic curve before reputation or SLA multipliers.
 */
export function computeRawCurveTrafficRps(tick: number): number {
  const {
    initialBaseRps,
    asymptoticCapRps,
    logisticSlope,
    logisticMidpointTick,
  } = ERA1_TRAFFIC_CONFIG;

  const logistic = (t: number) =>
    1 / (1 + Math.exp(-logisticSlope * (t - logisticMidpointTick)));
  const l0 = logistic(0);
  const normalized = (logistic(tick) - l0) / (1 - l0);

  return initialBaseRps + (asymptoticCapRps - initialBaseRps) * normalized;
}

/**
 * Direct reputation multiplier around neutralReputation (e.g. rep=80 -> 1.15x).
 */
export function computeReputationTrafficFactor(reputation: number): number {
  const { reputationTrafficSensitivity, neutralReputation } =
    ERA1_TRAFFIC_CONFIG;
  return (
    1 +
    reputationTrafficSensitivity *
      ((reputation - neutralReputation) / neutralReputation)
  );
}

/**
 * Exact normalized logistic base traffic curve from docs/ECONOMY.md Section 2.1.
 * Guarantees R_base(0, neutralReputation) === ERA1_TRAFFIC_CONFIG.initialBaseRps.
 */
export function computeBaseTrafficRps(
  tick: number,
  reputation: number,
): number {
  return (
    computeRawCurveTrafficRps(tick) * computeReputationTrafficFactor(reputation)
  );
}

/**
 * Distributes incoming CPD ingress traffic proportionally across active Edge/FW units.
 * Uses Hamilton largest-remainder allocation for rounded integer RPS so paired equal
 * Edge devices display clean split loads (e.g. 59 RPS -> 30/600 and 29/600) while
 * conserving exact floating-point flow sum === trafficEnteringCpdRps.
 */
export function distributeEdgeTraffic(
  incomingDemandRps: number,
  edgeCapacities: readonly number[],
): {
  readonly totalEdgeCapacityRps: number;
  readonly trafficEnteringCpdRps: number;
  readonly loadByEdge: readonly number[];
  readonly droppedByEdge: readonly number[];
} {
  const n = edgeCapacities.length;
  const loadByEdge = new Array<number>(n).fill(0);
  const droppedByEdge = new Array<number>(n).fill(0);

  const activeIndices: number[] = [];
  let totalEdgeCapacityRps = 0;
  for (let i = 0; i < n; i++) {
    const cap = edgeCapacities[i];
    if (cap > 0) {
      activeIndices.push(i);
      totalEdgeCapacityRps += cap;
    }
  }

  const clampedDemand = Math.max(0, incomingDemandRps);
  const trafficEnteringCpdRps = Math.min(clampedDemand, totalEdgeCapacityRps);
  const edgeDropped = Math.max(0, clampedDemand - trafficEnteringCpdRps);

  if (activeIndices.length === 0 || totalEdgeCapacityRps <= 0) {
    return {
      totalEdgeCapacityRps: 0,
      trafficEnteringCpdRps: 0,
      loadByEdge,
      droppedByEdge,
    };
  }

  if (trafficEnteringCpdRps > 0) {
    if (activeIndices.length === 1) {
      loadByEdge[activeIndices[0]] = trafficEnteringCpdRps;
    } else {
      const totalRounded = Math.round(trafficEnteringCpdRps);
      if (totalRounded === 0) {
        for (const idx of activeIndices) {
          loadByEdge[idx] =
            trafficEnteringCpdRps *
            (edgeCapacities[idx] / totalEdgeCapacityRps);
        }
      } else {
        const intShares = new Map<number, number>();
        const remainders: { readonly idx: number; readonly rem: number }[] = [];
        let floorSum = 0;

        for (const idx of activeIndices) {
          const exact =
            totalRounded * (edgeCapacities[idx] / totalEdgeCapacityRps);
          const floored = Math.floor(exact);
          intShares.set(idx, floored);
          floorSum += floored;
          remainders.push({ idx, rem: exact - floored });
        }

        remainders.sort((a, b) =>
          Math.abs(b.rem - a.rem) > 1e-12 ? b.rem - a.rem : a.idx - b.idx,
        );

        const leftover = totalRounded - floorSum;
        for (let r = 0; r < leftover && r < remainders.length; r++) {
          const idx = remainders[r].idx;
          intShares.set(idx, (intShares.get(idx) ?? 0) + 1);
        }

        const fracRem = trafficEnteringCpdRps - totalRounded;
        if (fracRem > 0) {
          let spareSum = 0;
          for (const idx of activeIndices) {
            spareSum += Math.max(
              0,
              edgeCapacities[idx] - (intShares.get(idx) ?? 0),
            );
          }
          for (const idx of activeIndices) {
            const base = intShares.get(idx) ?? 0;
            const spare = Math.max(0, edgeCapacities[idx] - base);
            loadByEdge[idx] =
              spareSum > 0 ? base + fracRem * (spare / spareSum) : base;
          }
        } else if (fracRem < 0) {
          for (const idx of activeIndices) {
            const base = intShares.get(idx) ?? 0;
            loadByEdge[idx] = Math.max(
              0,
              base + fracRem * (base / totalRounded),
            );
          }
        } else {
          for (const idx of activeIndices) {
            loadByEdge[idx] = intShares.get(idx) ?? 0;
          }
        }
      }
    }
  }

  if (edgeDropped > 0) {
    for (const idx of activeIndices) {
      droppedByEdge[idx] =
        edgeDropped * (edgeCapacities[idx] / totalEdgeCapacityRps);
    }
  }

  return {
    totalEdgeCapacityRps,
    trafficEnteringCpdRps,
    loadByEdge,
    droppedByEdge,
  };
}

/**
 * Water-filling equal-share round-robin traffic distribution across active compute servers.
 * Smaller servers saturate first while excess load spills over cleanly so total served
 * matches min(routedRps, sum(effectiveRps_i)) as specified in docs/ECONOMY.md.
 */
export function distributeRoundRobinTraffic(
  routedRps: number,
  capacities: readonly number[],
): {
  readonly servedByServer: readonly number[];
  readonly droppedByServer: readonly number[];
} {
  const n = capacities.length;
  const served = new Array<number>(n).fill(0);
  const dropped = new Array<number>(n).fill(0);

  if (n === 0 || routedRps <= 0) {
    return { servedByServer: served, droppedByServer: dropped };
  }

  let remaining = routedRps;
  const activeIndices: number[] = [];
  for (let i = 0; i < n; i++) {
    if (capacities[i] > 0) {
      activeIndices.push(i);
    }
  }

  let unsaturated = [...activeIndices];
  while (remaining > 1e-9 && unsaturated.length > 0) {
    const share = remaining / unsaturated.length;
    const nextUnsaturated: number[] = [];
    let consumed = 0;

    for (const idx of unsaturated) {
      const spare = capacities[idx] - served[idx];
      if (spare <= share + 1e-12) {
        served[idx] = capacities[idx];
        consumed += spare;
      } else {
        served[idx] += share;
        consumed += share;
        nextUnsaturated.push(idx);
      }
    }

    remaining = Math.max(0, remaining - consumed);
    if (consumed <= 1e-12) {
      break;
    }
    unsaturated = nextUnsaturated;
  }

  // Distribute compute-dropped HTTP 503 requests evenly across active servers for /var/log growth.
  if (remaining > 1e-9 && activeIndices.length > 0) {
    const perServerDrop = remaining / activeIndices.length;
    for (const idx of activeIndices) {
      dropped[idx] = perServerDrop;
    }
  }

  return { servedByServer: served, droppedByServer: dropped };
}

export interface TrafficComputeStepResult {
  readonly hardware: readonly HardwareInstance[];
  readonly traffic: TrafficState;
  readonly trafficMetrics: TrafficMetrics;
  readonly logs: readonly LogEntry[];
  readonly nextLogId: number;
}

/**
 * Executes the 3-stage traffic funnel (Demand -> Edge/FW -> Compute Racks)
 * and compute resource updates (disk /var/log growth, auto-logrotate, RAM & memory leak).
 */
export function simulateTrafficAndComputeStep(params: {
  readonly tick: number;
  readonly reputation: number;
  readonly slaTrafficMultiplier: number;
  readonly contractDemandRps?: number;
  readonly worldEventTrafficMultiplier?: number;
  readonly hardware: readonly HardwareInstance[];
  readonly racks?: readonly RackCabinetInstance[];
  readonly activeIncidents: readonly ActiveIncident[];
  readonly thermalBand: ThermalBand;
  readonly thermalShutdownActive: boolean;
  readonly roomEcoModeActive?: boolean;
  readonly isBreakerTripped?: boolean;
  readonly modifiers: DerivedModifiers;
  readonly rateLimitRemainingTicks: number;
  readonly rateLimitUsedInCycle: boolean;
  readonly logs: readonly LogEntry[];
  readonly nextLogId: number;
  readonly maxLogEntries: number;
  readonly rng: Rng;
}): TrafficComputeStepResult {
  const {
    tick,
    reputation,
    slaTrafficMultiplier,
    contractDemandRps = 0,
    worldEventTrafficMultiplier = 1.0,
    racks = [],
    activeIncidents,
    thermalBand,
    thermalShutdownActive,
    roomEcoModeActive = false,
    isBreakerTripped = false,
    modifiers,
    maxLogEntries,
    rng,
  } = params;

  let logs = params.logs;
  let nextLogId = params.nextLogId;

  const isThermalThrottling =
    !thermalShutdownActive && thermalBand.id === 'throttling';

  const workingHardware: HardwareInstance[] = params.hardware.map((unit) => {
    // Advance autonomous reboot countdowns
    if (unit.status === 'REBOOTING' && unit.rebootRemainingTicks > 0) {
      const nextRemaining = unit.rebootRemainingTicks - 1;
      if (nextRemaining <= 0) {
        const refreshed: HardwareInstance = {
          ...unit,
          status: 'ONLINE',
          uptimeTicks: 0,
          memoryLeakRatio: 0,
          ramUsedRatio: COMPUTE_RESOURCE_CONFIG.baseRamRatio,
          rebootRemainingTicks: 0,
          ramWarningLogged: false,
        };
        const logRes = appendLog(
          logs,
          nextLogId,
          maxLogEntries,
          tick,
          'INFO',
          unit.hostname,
          'Reboot completed. Node back online.',
        );
        logs = logRes.logs;
        nextLogId = logRes.nextLogId;
        return refreshed;
      }
      return {
        ...unit,
        rebootRemainingTicks: nextRemaining,
      };
    }
    return unit;
  });

  // 1. Network topology: Perimeter Edge/FW (global ingress) + per-rack ToR Switches
  let networkBoostActive = false;
  let totalStandaloneFloorCompute = 0;
  const edgeIndices: number[] = [];
  const edgeCapacities: number[] = [];
  const rackTorCapacityMap = new Map<string, number>();
  const rackTorPortsMap = new Map<string, number>();

  for (let i = 0; i < workingHardware.length; i++) {
    const unit = workingHardware[i];
    if (unit.category === 'compute' && unit.rackId === null) {
      totalStandaloneFloorCompute += 1;
    }
    if (unit.category !== 'network') {
      continue;
    }
    const spec = HARDWARE_BY_ID[unit.hardwareId];
    if (spec.specs.kind !== 'network') continue;

    const derivedNetStatus = deriveHardwareStatus(
      unit,
      activeIncidents,
      thermalShutdownActive,
      isThermalThrottling,
    );
    const operational = isHardwareOperational(derivedNetStatus);

    const unitBoost =
      unit.maintenanceBoostRemainingTicks > 0
        ? 1 + MAINTENANCE_CONFIG.networkCapacityBonusRatio
        : 1.0;
    if (operational && unit.maintenanceBoostRemainingTicks > 0) {
      networkBoostActive = true;
    }
    const unitMaxRps = operational ? spec.specs.maxRps * unitBoost : 0;

    if (spec.specs.networkRole === 'perimeter') {
      edgeIndices.push(i);
      edgeCapacities.push(unitMaxRps);
    } else if (operational && spec.specs.networkRole === 'tor' && unit.rackId !== null) {
      const prevCap = rackTorCapacityMap.get(unit.rackId) ?? 0;
      rackTorCapacityMap.set(unit.rackId, Math.max(prevCap, unitMaxRps));
      const prevPorts = rackTorPortsMap.get(unit.rackId) ?? 0;
      rackTorPortsMap.set(unit.rackId, prevPorts + spec.specs.ports);
    }
  }

  let totalTorCapacityRps = 0;
  for (const cap of rackTorCapacityMap.values()) {
    totalTorCapacityRps += cap;
  }

  // Stage 1: Exterior Demand = Organic Base Demand * Reputation/SLA + Additive Client Contract Demand
  const rawCurveRps = computeRawCurveTrafficRps(tick);
  const repFactor = computeReputationTrafficFactor(reputation);
  const baseRps = rawCurveRps * repFactor;
  const waveMultiplier =
    1 +
    ERA1_TRAFFIC_CONFIG.cycleAmplitude *
      Math.sin((2 * Math.PI * tick) / ERA1_TRAFFIC_CONFIG.cyclePeriodTicks);
  const noise = (rng() * 2 - 1) * ERA1_TRAFFIC_CONFIG.noiseMaxAmplitude;

  const activeSpike = activeIncidents.find(
    (inc) => inc.incidentId === 'inc_traffic_spike',
  );
  const rawSpikeMultiplier = activeSpike?.trafficMultiplier ?? 1.0;
  const spikeMultiplier =
    networkBoostActive && rawSpikeMultiplier > 1
      ? 1 +
        (rawSpikeMultiplier - 1) *
          (1 - MAINTENANCE_CONFIG.networkSpikeDampingRatio)
      : rawSpikeMultiplier;

  const safeWorldTrafficMult = Math.max(0.25, worldEventTrafficMultiplier);
  const baseDemandRps =
    rawCurveRps *
    waveMultiplier *
    (1 + noise) *
    spikeMultiplier *
    safeWorldTrafficMult;
  const reputationMultiplier = repFactor * slaTrafficMultiplier;
  const organicIncomingRps = Math.max(
    ERA1_TRAFFIC_CONFIG.floorRps,
    baseDemandRps * reputationMultiplier,
  );
  const safeContractDemandRps = Math.max(0, contractDemandRps);
  const incomingDemandRps = organicIncomingRps + safeContractDemandRps;
  const incomingRps = incomingDemandRps;

  // Stage 2 & 3: Edge Ingress capacity (sum of all active Edge/FWs) and balanced load per Edge
  const edgeDist = distributeEdgeTraffic(incomingDemandRps, edgeCapacities);
  const perimeterCapacityRps = edgeDist.totalEdgeCapacityRps;
  const totalEdgeCapacityRps = edgeDist.totalEdgeCapacityRps;
  const trafficEnteringCpdRps = edgeDist.trafficEnteringCpdRps;

  for (let e = 0; e < edgeIndices.length; e++) {
    const hwIndex = edgeIndices[e];
    const unit = workingHardware[hwIndex];
    const edgeCap = edgeCapacities[e];
    const edgeLoad = edgeDist.loadByEdge[e];
    const edgeDropped = edgeDist.droppedByEdge[e];
    workingHardware[hwIndex] = {
      ...unit,
      effectiveRps: edgeCap,
      servedRps: edgeLoad,
      dropped503Rps: edgeDropped,
      cpuLoadRatio: edgeCap > 0 ? Math.min(1, edgeLoad / edgeCap) : 0,
    };
  }

  // Effective aggregate network ceiling for ToR routing telemetry
  const switchCapacityRps =
    perimeterCapacityRps <= 0
      ? 0
      : totalStandaloneFloorCompute > 0
        ? perimeterCapacityRps
        : Math.min(perimeterCapacityRps, totalTorCapacityRps);

  const routedRps = Math.min(incomingRps, switchCapacityRps);
  const networkDroppedRps = Math.max(0, incomingRps - routedRps);

  // Stage 4: Compute effective capacity per server (racked servers require an operational ToR in their rack!)
  const capacities: number[] = [];
  const computeIndices: number[] = [];
  const rackConnectedCount = new Map<string, number>();

  for (let i = 0; i < workingHardware.length; i++) {
    const unit = workingHardware[i];
    if (unit.category !== 'compute') continue;
    computeIndices.push(i);

    const spec = HARDWARE_BY_ID[unit.hardwareId];
    if (spec.specs.kind !== 'compute') {
      capacities.push(0);
      continue;
    }

    const derivedStatus = deriveHardwareStatus(
      unit,
      activeIncidents,
      thermalShutdownActive,
      isThermalThrottling,
      isBreakerTripped,
    );

    if (!unit.isPoweredOn || !isHardwareOperational(derivedStatus)) {
      capacities.push(0);
      continue;
    }

    // Racked servers MUST have an operational ToR switch in the same 5U cabinet to receive traffic
    if (unit.rackId !== null) {
      const torPorts = rackTorPortsMap.get(unit.rackId) ?? 0;
      const usedPorts = rackConnectedCount.get(unit.rackId) ?? 0;
      if (torPorts <= 0 || usedPorts >= torPorts) {
        capacities.push(0);
        continue;
      }
      rackConnectedCount.set(unit.rackId, usedPorts + 1);
    }

    let hasOomIncident = false;
    let serverIncidentFactor = 1.0;
    for (const inc of activeIncidents) {
      if (inc.targetHardwareId === unit.id) {
        if (inc.isPowerOff) {
          serverIncidentFactor = 0;
          continue;
        }
        if (inc.rootCause === 'OOM') {
          hasOomIncident = true;
          // Deterministic intermittent/degraded throughput during OOM thrashing; Watchdog raises floor to 70%
          const oomBurstMultiplier = (tick + i) % 4 === 0 ? 0.25 : 0.45;
          const mitigatedOom =
            modifiers.oomRpsFloor !== null
              ? Math.max(oomBurstMultiplier, modifiers.oomRpsFloor)
              : oomBurstMultiplier;
          serverIncidentFactor *= mitigatedOom;
          continue;
        }
        if (inc.rootCause === 'OVERHEAT') {
          // Avoid compounding 0.55x twice when thermalBand is already 'throttling'
          if (!isThermalThrottling) {
            serverIncidentFactor *=
              INCIDENTS_BY_ID[inc.incidentId].effects.effectiveRpsMultiplier;
          }
          continue;
        }
        serverIncidentFactor *=
          INCIDENTS_BY_ID[inc.incidentId].effects.effectiveRpsMultiplier;
      }
    }

    if (
      serverIncidentFactor > 0 &&
      serverIncidentFactor < 1 &&
      modifiers.incidentMitigationBonus > 0
    ) {
      serverIncidentFactor =
        serverIncidentFactor +
        (1 - serverIncidentFactor) * modifiers.incidentMitigationBonus;
    }

    const ramFactor =
      !hasOomIncident &&
      unit.ramUsedRatio >= COMPUTE_RESOURCE_CONFIG.ramSwapThresholdRatio
        ? COMPUTE_RESOURCE_CONFIG.ramSwapThroughputMultiplier
        : 1.0;

    const maintenanceBoostFactor =
      unit.maintenanceBoostRemainingTicks > 0
        ? 1 + MAINTENANCE_CONFIG.computeEfficiencyBonusRatio
        : 1.0;

    const hostRack =
      unit.rackId !== null ? racks.find((r) => r.id === unit.rackId) : undefined;
    const ecoActive = roomEcoModeActive || (hostRack?.ecoModeActive ?? false);
    const ecoRpsFactor = ecoActive ? POWER_CONFIG.ecoModeRpsMultiplier : 1.0;
    const effectiveOcTier = getEffectiveOverclockTier(unit, ecoActive);
    const ocRpsFactor = getOverclockProfile(effectiveOcTier).rpsMultiplier;

    const effectiveRps =
      spec.specs.nominalRps *
      modifiers.virtualizationDensityMultiplier *
      ocRpsFactor *
      (1 - modifiers.serverCpuOverheadRatio) *
      ramFactor *
      thermalBand.performanceMultiplier *
      serverIncidentFactor *
      maintenanceBoostFactor *
      ecoRpsFactor;

    capacities.push(Math.max(0, effectiveRps));
  }

  // Group compute servers by routing domain (per-rack ToR switch vs standalone floor towers)
  // so each rack's ToR switch strictly caps the traffic entering that specific rack.
  const servedByServer = new Array<number>(computeIndices.length).fill(0);
  const droppedByServer = new Array<number>(computeIndices.length).fill(0);

  interface RoutingGroup {
    readonly memberPositions: number[];
    readonly maxDeliverableRps: number;
    readonly computeCapacitySum: number;
  }

  const rackGroups = new Map<string, number[]>();
  const floorPositions: number[] = [];

  for (let pos = 0; pos < computeIndices.length; pos++) {
    const unit = workingHardware[computeIndices[pos]];
    if (unit.rackId !== null) {
      const existing = rackGroups.get(unit.rackId);
      if (existing) {
        existing.push(pos);
      } else {
        rackGroups.set(unit.rackId, [pos]);
      }
    } else {
      floorPositions.push(pos);
    }
  }

  const groups: RoutingGroup[] = [];
  let totalComputeCapacityRps = 0;
  for (const [rackId, memberPositions] of rackGroups.entries()) {
    const torCap = rackTorCapacityMap.get(rackId) ?? 0;
    const computeSum = memberPositions.reduce(
      (sum, pos) => sum + capacities[pos],
      0,
    );
    const rackEffectiveCap = Math.min(torCap, computeSum);
    totalComputeCapacityRps += rackEffectiveCap;
    groups.push({
      memberPositions,
      maxDeliverableRps: rackEffectiveCap,
      computeCapacitySum: computeSum,
    });
  }
  if (floorPositions.length > 0) {
    const computeSum = floorPositions.reduce(
      (sum, pos) => sum + capacities[pos],
      0,
    );
    totalComputeCapacityRps += computeSum;
    groups.push({
      memberPositions: floorPositions,
      maxDeliverableRps: Math.min(perimeterCapacityRps, computeSum),
      computeCapacitySum: computeSum,
    });
  }

  const effectiveComputeRps = groups.reduce(
    (sum, g) => sum + g.computeCapacitySum,
    0,
  );
  const totalRoutableComputeRps = groups.reduce(
    (sum, g) => sum + g.maxDeliverableRps,
    0,
  );

  // If rate limiting is active, cap routed requests at routable compute capacity to avoid 503 log storms.
  const rateLimitActive = params.rateLimitRemainingTicks > 0;
  const effectiveRoutedForCompute = rateLimitActive
    ? Math.min(routedRps, totalRoutableComputeRps)
    : routedRps;

  // Level 1: distribute traffic across racks (each capped by its ToR switch) & floor towers
  const groupAlloc = distributeRoundRobinTraffic(
    effectiveRoutedForCompute,
    groups.map((g) => g.maxDeliverableRps),
  );

  // Level 2: distribute each rack's allocated traffic across its own mounted servers.
  // Never feed group-level dropped503 back into served traffic so per-rack ToR caps are strictly enforced.
  for (let gIdx = 0; gIdx < groups.length; gIdx++) {
    const group = groups[gIdx];
    const groupCaps = group.memberPositions.map((pos) => capacities[pos]);
    const groupRouted = groupAlloc.servedByServer[gIdx];
    const memberDist = distributeRoundRobinTraffic(groupRouted, groupCaps);
    const activeMembers = group.memberPositions.filter(
      (pos) => capacities[pos] > 0,
    );
    const groupDropped = groupAlloc.droppedByServer[gIdx];
    const perMemberDrop =
      groupDropped > 0 && activeMembers.length > 0
        ? groupDropped / activeMembers.length
        : 0;
    for (let m = 0; m < group.memberPositions.length; m++) {
      const pos = group.memberPositions[m];
      servedByServer[pos] = memberDist.servedByServer[m];
      droppedByServer[pos] =
        memberDist.droppedByServer[m] +
        (capacities[pos] > 0 ? perMemberDrop : 0);
    }
  }

  const servedRps = servedByServer.reduce((sum, value) => sum + value, 0);
  const rawDroppedRps = Math.max(0, incomingDemandRps - servedRps);
  const droppedRps = rawDroppedRps < 1e-6 ? 0 : rawDroppedRps;
  const effectiveDroppedForSla =
    rateLimitActive && activeSpike !== undefined
      ? droppedRps * (1 - modifiers.rateLimitSlaPenaltyReduction)
      : droppedRps;
  const tickAvailability =
    incomingDemandRps > 0
      ? Math.max(0, Math.min(1, 1 - effectiveDroppedForSla / incomingDemandRps))
      : 1.0;

  let bottleneck: TrafficBottleneck = 'none';
  if (droppedRps > 0) {
    if (
      incomingDemandRps > totalEdgeCapacityRps &&
      (trafficEnteringCpdRps <= totalComputeCapacityRps ||
        totalEdgeCapacityRps <= totalComputeCapacityRps)
    ) {
      bottleneck = 'edge';
    } else {
      bottleneck = 'compute';
    }
  }

  const trafficMetrics: TrafficMetrics = {
    baseDemandRps,
    reputationMultiplier,
    incomingDemandRps,
    totalEdgeCapacityRps,
    trafficEnteringCpdRps,
    totalComputeCapacityRps,
    servedRps,
    droppedRps,
    bottleneck,
  };

  // 4. Update per-server telemetry, disk /var/log growth, auto-logrotate, RAM & memory leak
  for (let c = 0; c < computeIndices.length; c++) {
    const hwIndex = computeIndices[c];
    const unit = workingHardware[hwIndex];
    const spec = HARDWARE_BY_ID[unit.hardwareId];
    if (spec.specs.kind !== 'compute') continue;

    const effectiveRps = capacities[c];
    const unitServedRps = servedByServer[c];
    const unitDropped503 = droppedByServer[c];
    const cpuLoadRatio =
      effectiveRps > 0 ? Math.min(1, unitServedRps / effectiveRps) : 0;

    let uptimeTicks = unit.uptimeTicks;
    let diskUsedGb = unit.diskUsedGb;
    let diskUsedRatio = unit.diskUsedRatio;
    let memoryLeakRatio = unit.memoryLeakRatio;
    let ramUsedRatio = unit.ramUsedRatio;
    let diskWarningLogged = unit.diskWarningLogged;
    let ramWarningLogged = unit.ramWarningLogged;

    const isRunningCompute = isHardwareOperational(
      deriveHardwareStatus(
        unit,
        activeIncidents,
        thermalShutdownActive,
        isThermalThrottling,
        isBreakerTripped,
      ),
    );

    if (isRunningCompute) {
      uptimeTicks += 1;

      // Disk /var/log accumulation
      const deltaDiskGb =
        (unitServedRps +
          COMPUTE_RESOURCE_CONFIG.error503LogMultiplier * unitDropped503) *
        COMPUTE_RESOURCE_CONFIG.logGrowthGbPerServedReq;
      diskUsedGb = Math.min(spec.specs.diskGb, diskUsedGb + deltaDiskGb);
      diskUsedRatio = diskUsedGb / spec.specs.diskGb;

      // Automated logrotate (tech_bash_logrotate)
      if (
        modifiers.autoLogRotateThresholdRatio !== null &&
        diskUsedRatio >= modifiers.autoLogRotateThresholdRatio
      ) {
        diskUsedGb = spec.specs.diskGb * spec.specs.baseDiskUsedRatio;
        diskUsedRatio = spec.specs.baseDiskUsedRatio;
        diskWarningLogged = false;
      } else if (
        diskUsedRatio >= modifiers.diskWarningThresholdRatio &&
        !diskWarningLogged
      ) {
        diskWarningLogged = true;
        const logRes = appendLog(
          logs,
          nextLogId,
          maxLogEntries,
          tick,
          'WARN',
          unit.hostname,
          `/var/log usage reached ${Math.round(diskUsedRatio * 100)}%`,
        );
        logs = logRes.logs;
        nextLogId = logRes.nextLogId;
      }

      // Progressive memory leak & RAM usage (only accumulates under sustained moderate/high load)
      if (
        uptimeTicks > COMPUTE_RESOURCE_CONFIG.memoryLeakStartUptimeTicks &&
        cpuLoadRatio >= COMPUTE_RESOURCE_CONFIG.memoryLeakMinCpuLoadRatio
      ) {
        memoryLeakRatio = Math.min(
          1,
          memoryLeakRatio + COMPUTE_RESOURCE_CONFIG.memoryLeakRatePerTick,
        );
      }
      ramUsedRatio = Math.min(
        1,
        COMPUTE_RESOURCE_CONFIG.baseRamRatio +
          COMPUTE_RESOURCE_CONFIG.loadRamWeight * cpuLoadRatio +
          memoryLeakRatio,
      );

      if (
        ramUsedRatio >= modifiers.ramWarningThresholdRatio &&
        !ramWarningLogged
      ) {
        ramWarningLogged = true;
        const logRes = appendLog(
          logs,
          nextLogId,
          maxLogEntries,
          tick,
          'WARN',
          unit.hostname,
          `RAM utilization high (${Math.round(ramUsedRatio * 100)}%) — risk of swapping/OOM`,
        );
        logs = logRes.logs;
        nextLogId = logRes.nextLogId;
      }
    }

    const updatedUnit: HardwareInstance = {
      ...unit,
      uptimeTicks,
      diskUsedGb,
      diskUsedRatio,
      ramUsedRatio,
      memoryLeakRatio,
      cpuLoadRatio,
      effectiveRps,
      servedRps: unitServedRps,
      dropped503Rps: unitDropped503,
      diskWarningLogged,
      ramWarningLogged,
    };

    workingHardware[hwIndex] = {
      ...updatedUnit,
      status: deriveHardwareStatus(
        updatedUnit,
        activeIncidents,
        thermalShutdownActive,
        isThermalThrottling,
        isBreakerTripped,
      ),
    };
  }

  if (networkDroppedRps > 1 && tick % 15 === 0) {
    const logRes = appendLog(
      logs,
      nextLogId,
      maxLogEntries,
      tick,
      'ERR',
      'network',
      `Switch dropped ${networkDroppedRps.toFixed(1)} req/s (ceiling ${switchCapacityRps} req/s)`,
    );
    logs = logRes.logs;
    nextLogId = logRes.nextLogId;
  }

  const nextRateLimitRemaining = Math.max(0, params.rateLimitRemainingTicks - 1);

  return {
    hardware: workingHardware,
    traffic: {
      baseRps,
      contractDemandRps: safeContractDemandRps,
      slaTrafficMultiplier,
      incomingRps,
      perimeterCapacityRps,
      switchCapacityRps,
      routedRps,
      networkDroppedRps,
      effectiveComputeRps,
      servedRps,
      droppedRps,
      tickAvailability,
      rateLimitRemainingTicks: nextRateLimitRemaining,
      rateLimitUsedInCycle: params.rateLimitUsedInCycle || rateLimitActive,
    },
    trafficMetrics,
    logs,
    nextLogId,
  };
}
