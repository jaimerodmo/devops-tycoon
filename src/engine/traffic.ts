import {
  COMPUTE_RESOURCE_CONFIG,
  ERA1_TRAFFIC_CONFIG,
  HARDWARE_BY_ID,
  INCIDENTS_BY_ID,
  MAINTENANCE_CONFIG,
} from '../data/index.ts';
import type { ThermalBand } from '../data/index.ts';
import {
  appendLog,
  deriveHardwareStatus,
  isHardwareOperational,
} from './modifiers.ts';
import type {
  ActiveIncident,
  DerivedModifiers,
  HardwareInstance,
  LogEntry,
  Rng,
  TrafficState,
} from './types.ts';

/**
 * Exact normalized logistic base traffic curve from docs/ECONOMY.md Section 2.1.
 * Guarantees R_base(0, neutralReputation) === ERA1_TRAFFIC_CONFIG.initialBaseRps.
 */
export function computeBaseTrafficRps(
  tick: number,
  reputation: number,
): number {
  const {
    initialBaseRps,
    asymptoticCapRps,
    logisticSlope,
    logisticMidpointTick,
    reputationTrafficSensitivity,
    neutralReputation,
  } = ERA1_TRAFFIC_CONFIG;

  const logistic = (t: number) =>
    1 / (1 + Math.exp(-logisticSlope * (t - logisticMidpointTick)));
  const l0 = logistic(0);
  const normalized = (logistic(tick) - l0) / (1 - l0);
  const repMultiplier =
    1 +
    reputationTrafficSensitivity *
      ((reputation - neutralReputation) / neutralReputation);

  return (
    (initialBaseRps + (asymptoticCapRps - initialBaseRps) * normalized) *
    repMultiplier
  );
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
  readonly logs: readonly LogEntry[];
  readonly nextLogId: number;
}

/**
 * Executes Step 2 (traffic generation & routing) and compute resource updates
 * (disk /var/log growth, auto-logrotate, RAM usage, and progressive memory leak).
 */
export function simulateTrafficAndComputeStep(params: {
  readonly tick: number;
  readonly reputation: number;
  readonly slaTrafficMultiplier: number;
  readonly hardware: readonly HardwareInstance[];
  readonly activeIncidents: readonly ActiveIncident[];
  readonly thermalBand: ThermalBand;
  readonly thermalShutdownActive: boolean;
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
    activeIncidents,
    thermalBand,
    thermalShutdownActive,
    modifiers,
    maxLogEntries,
    rng,
  } = params;

  let logs = params.logs;
  let nextLogId = params.nextLogId;

  // 1. Network topology: Perimeter Firewall (global ingress) + per-rack ToR Switches
  let perimeterCapacityRps = 0;
  let networkBoostActive = false;
  let totalStandaloneFloorCompute = 0;
  const rackTorCapacityMap = new Map<string, number>();
  const rackTorPortsMap = new Map<string, number>();

  for (const unit of params.hardware) {
    if (unit.category === 'compute' && unit.rackId === null) {
      totalStandaloneFloorCompute += 1;
    }
    if (unit.category !== 'network' || !isHardwareOperational(unit.status)) {
      continue;
    }
    const spec = HARDWARE_BY_ID[unit.hardwareId];
    if (spec.specs.kind !== 'network') continue;

    const unitBoost =
      unit.maintenanceBoostRemainingTicks > 0
        ? 1 + MAINTENANCE_CONFIG.networkCapacityBonusRatio
        : 1.0;
    if (unit.maintenanceBoostRemainingTicks > 0) {
      networkBoostActive = true;
    }
    const unitMaxRps = spec.specs.maxRps * unitBoost;

    if (spec.specs.networkRole === 'perimeter') {
      perimeterCapacityRps += unitMaxRps;
    } else if (spec.specs.networkRole === 'tor' && unit.rackId !== null) {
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

  // Effective aggregate network ceiling:
  // Global ingress passes through Perimeter Firewall, then distributes to racks via their ToR switches
  // (plus direct perimeter connectivity for any floor-standing towers).
  const switchCapacityRps =
    perimeterCapacityRps <= 0
      ? 0
      : totalStandaloneFloorCompute > 0
        ? perimeterCapacityRps
        : Math.min(perimeterCapacityRps, totalTorCapacityRps);

  // 2. Incoming traffic generation (logistic base * SLA retention multiplier * wave * PRNG noise * damped viral spike)
  const baseRps = computeBaseTrafficRps(tick, reputation);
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

  const incomingRps = Math.max(
    ERA1_TRAFFIC_CONFIG.floorRps,
    baseRps *
      slaTrafficMultiplier *
      waveMultiplier *
      (1 + noise) *
      spikeMultiplier,
  );

  const routedRps = Math.min(incomingRps, switchCapacityRps);
  const networkDroppedRps = Math.max(0, incomingRps - routedRps);

  // 3. Compute effective capacity per server (racked servers require an operational ToR in their rack!)
  const isThermalThrottling =
    !thermalShutdownActive && thermalBand.id === 'throttling';
  const capacities: number[] = [];
  const computeIndices: number[] = [];
  const rackConnectedCount = new Map<string, number>();

  const workingHardware: HardwareInstance[] = params.hardware.map((unit) => {
    // Advance autonomous reboot countdowns (e.g. Watchdog daemon auto-restarts)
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
    );

    if (!isHardwareOperational(derivedStatus) || perimeterCapacityRps <= 0) {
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

    const ramFactor =
      unit.ramUsedRatio >= COMPUTE_RESOURCE_CONFIG.ramSwapThresholdRatio
        ? COMPUTE_RESOURCE_CONFIG.ramSwapThroughputMultiplier
        : 1.0;

    let serverIncidentFactor = 1.0;
    for (const inc of activeIncidents) {
      if (inc.targetHardwareId === unit.id) {
        serverIncidentFactor *=
          INCIDENTS_BY_ID[inc.incidentId].effects.effectiveRpsMultiplier;
      }
    }

    const maintenanceBoostFactor =
      unit.maintenanceBoostRemainingTicks > 0
        ? 1 + MAINTENANCE_CONFIG.computeEfficiencyBonusRatio
        : 1.0;

    const effectiveRps =
      spec.specs.nominalRps *
      (1 - modifiers.serverCpuOverheadRatio) *
      ramFactor *
      thermalBand.performanceMultiplier *
      serverIncidentFactor *
      maintenanceBoostFactor;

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
  for (const [rackId, memberPositions] of rackGroups.entries()) {
    const torCap = rackTorCapacityMap.get(rackId) ?? 0;
    const computeSum = memberPositions.reduce(
      (sum, pos) => sum + capacities[pos],
      0,
    );
    groups.push({
      memberPositions,
      maxDeliverableRps: Math.min(torCap, computeSum),
      computeCapacitySum: computeSum,
    });
  }
  if (floorPositions.length > 0) {
    const computeSum = floorPositions.reduce(
      (sum, pos) => sum + capacities[pos],
      0,
    );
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

  // Level 2: distribute each rack's allocated traffic across its own mounted servers
  for (let gIdx = 0; gIdx < groups.length; gIdx++) {
    const group = groups[gIdx];
    const groupCaps = group.memberPositions.map((pos) => capacities[pos]);
    const groupRouted =
      groupAlloc.servedByServer[gIdx] + groupAlloc.droppedByServer[gIdx];
    const memberDist = distributeRoundRobinTraffic(groupRouted, groupCaps);
    for (let m = 0; m < group.memberPositions.length; m++) {
      const pos = group.memberPositions[m];
      servedByServer[pos] = memberDist.servedByServer[m];
      droppedByServer[pos] = memberDist.droppedByServer[m];
    }
  }

  const servedRps = servedByServer.reduce((sum, value) => sum + value, 0);
  const droppedRps = Math.max(0, incomingRps - servedRps);
  const effectiveDroppedForSla =
    rateLimitActive && activeSpike !== undefined
      ? droppedRps * (1 - modifiers.rateLimitSlaPenaltyReduction)
      : droppedRps;
  const tickAvailability =
    incomingRps > 0
      ? Math.max(0, Math.min(1, 1 - effectiveDroppedForSla / incomingRps))
      : 1.0;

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

      // Progressive memory leak & RAM usage
      if (uptimeTicks > COMPUTE_RESOURCE_CONFIG.memoryLeakStartUptimeTicks) {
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
    logs,
    nextLogId,
  };
}
