import { describe, expect, it } from 'vitest';
import {
  COMPUTE_RESOURCE_CONFIG,
  ERA1_TRAFFIC_CONFIG,
  HARDWARE_BY_ID,
  SLA_CONFIG,
} from '../data/index.ts';
import {
  applyAction,
  computeBaseTrafficRps,
  computeNextSlaTrafficMultiplier,
  createInitialState,
  distributeEdgeTraffic,
  distributeRoundRobinTraffic,
  stepTick,
} from './index.ts';

const NEUTRAL_RNG = () => 0.5;

describe('Traffic generation, round-robin routing, RAM swapping, and disk logs', () => {
  it('anchors base traffic exactly at initialBaseRps at t=0 with neutral reputation and grows monotonically', () => {
    expect(computeBaseTrafficRps(0, SLA_CONFIG.initialReputation)).toBeCloseTo(
      ERA1_TRAFFIC_CONFIG.initialBaseRps,
      6,
    );
    expect(computeBaseTrafficRps(180, 50)).toBeGreaterThan(
      computeBaseTrafficRps(60, 50),
    );
    expect(computeBaseTrafficRps(600, 50)).toBeGreaterThan(
      computeBaseTrafficRps(300, 50),
    );
    expect(computeBaseTrafficRps(200, 80)).toBeGreaterThan(
      computeBaseTrafficRps(200, 50),
    );
  });

  it('scales incomingRps with the dynamic SLA traffic multiplier and clamps updates within configured bounds', () => {
    expect(computeNextSlaTrafficMultiplier(1.0, 0.7)).toBeLessThan(1.0);
    expect(computeNextSlaTrafficMultiplier(1.0, 0.9)).toBeLessThan(1.0);
    expect(computeNextSlaTrafficMultiplier(0.5, 0.96)).toBeGreaterThan(0.5);
    expect(computeNextSlaTrafficMultiplier(0.5, 1.0)).toBeGreaterThan(
      computeNextSlaTrafficMultiplier(0.5, 0.96),
    );
    expect(
      computeNextSlaTrafficMultiplier(SLA_CONFIG.minTrafficMultiplier, 0.0),
    ).toBe(SLA_CONFIG.minTrafficMultiplier);
    expect(
      computeNextSlaTrafficMultiplier(SLA_CONFIG.maxTrafficMultiplier, 1.0),
    ).toBe(SLA_CONFIG.maxTrafficMultiplier);

    const base = createInitialState();
    const atTick200Full = stepTick({ ...base, tick: 200 }, NEUTRAL_RNG);
    const atTick200Half = stepTick(
      {
        ...base,
        tick: 200,
        sla: { ...base.sla, trafficMultiplier: 0.5 },
      },
      NEUTRAL_RNG,
    );

    expect(atTick200Half.traffic.slaTrafficMultiplier).toBe(0.5);
    expect(atTick200Half.traffic.incomingRps).toBeCloseTo(
      atTick200Full.traffic.incomingRps * 0.5,
      6,
    );
  });

  it('distributes round-robin traffic with water-filling spillover across heterogeneous servers', () => {
    // 1 Tower (25) + 1 Rack 1U (80) = 105 capacity; 70 routed -> Tower saturates at 25, Rack serves 45
    const result = distributeRoundRobinTraffic(70, [25, 80]);
    expect(result.servedByServer[0]).toBeCloseTo(25, 6);
    expect(result.servedByServer[1]).toBeCloseTo(45, 6);
    expect(result.droppedByServer[0]).toBe(0);
    expect(result.droppedByServer[1]).toBe(0);

    // Overload: 130 routed -> both saturated, 25 dropped split evenly across active servers
    const overload = distributeRoundRobinTraffic(130, [25, 80]);
    expect(overload.servedByServer[0]).toBeCloseTo(25, 6);
    expect(overload.servedByServer[1]).toBeCloseTo(80, 6);
    expect(overload.droppedByServer[0]).toBeCloseTo(12.5, 6);
    expect(overload.droppedByServer[1]).toBeCloseTo(12.5, 6);
  });

  it('enforces the ToR switch network ceiling and Perimeter Firewall ingress before routing traffic to compute servers', () => {
    const base = createInitialState();
    // Advance state to tick 550 with 2x 2U Enterprise (400 RPS) in Rack 1 + Basic ToR (350 req/s) + Perimeter FW (600 req/s)
    const server = base.hardware.find((h) => h.category === 'compute')!;
    const basicTor = base.hardware.find(
      (h) => h.hardwareId === 'hw_switch_basic',
    )!;
    const perimeterFw = base.hardware.find(
      (h) => h.hardwareId === 'hw_firewall_edge',
    )!;
    const highComputeState = {
      ...base,
      tick: 630,
      sla: {
        ...base.sla,
        reputation: 90,
      },
      hardware: [
        perimeterFw,
        basicTor,
        { ...server, id: 'hw_c1', hardwareId: 'hw_rack_2u_ent' as const },
        { ...server, id: 'hw_c2', hardwareId: 'hw_rack_2u_ent' as const },
      ],
    };

    const next = stepTick(highComputeState, NEUTRAL_RNG);
    expect(next.traffic.incomingRps).toBeGreaterThan(350);
    expect(next.traffic.perimeterCapacityRps).toBe(600);
    expect(next.traffic.switchCapacityRps).toBe(350);
    expect(next.traffic.routedRps).toBeCloseTo(350, 6);
    expect(next.traffic.networkDroppedRps).toBeGreaterThan(0);
    expect(next.traffic.servedRps).toBeCloseTo(350, 6);
    expect(next.trafficMetrics.servedRps).toBeLessThanOrEqual(
      next.trafficMetrics.totalComputeCapacityRps + 1e-9,
    );
    expect(next.traffic.tickAvailability).toBeLessThan(1);
  });

  it('caps 4 basic 1U servers (360 RPS compute) cleanly at the 350 RPS Lvl 1 ToR switch ceiling', () => {
    const base = createInitialState();
    const server = base.hardware.find((h) => h.category === 'compute')!;
    const basicTor = base.hardware.find(
      (h) => h.hardwareId === 'hw_switch_basic',
    )!;
    const perimeterFw = base.hardware.find(
      (h) => h.hardwareId === 'hw_firewall_edge',
    )!;

    // 4x 1U servers (4 * 90 = 360 RPS) in Rack 1 behind ToR FE (350 RPS) -> rack cap = 350 RPS
    const fullRackState = {
      ...base,
      tick: 630,
      sla: {
        ...base.sla,
        reputation: 90,
      },
      hardware: [
        perimeterFw,
        basicTor,
        { ...server, id: 'hw_1u_1', hardwareId: 'hw_rack_1u' as const },
        { ...server, id: 'hw_1u_2', hardwareId: 'hw_rack_1u' as const },
        { ...server, id: 'hw_1u_3', hardwareId: 'hw_rack_1u' as const },
        { ...server, id: 'hw_1u_4', hardwareId: 'hw_rack_1u' as const },
      ],
    };

    const next = stepTick(fullRackState, NEUTRAL_RNG);
    const rackServers = next.hardware.filter(
      (h) => h.category === 'compute' && h.rackId === basicTor.rackId,
    );
    const rackServedSum = rackServers.reduce((s, u) => s + u.servedRps, 0);

    expect(next.trafficMetrics.incomingDemandRps).toBeGreaterThan(350);
    expect(next.trafficMetrics.totalComputeCapacityRps).toBeCloseTo(350, 6);
    expect(rackServedSum).toBeCloseTo(350, 6);
    for (const srv of rackServers) {
      expect(srv.servedRps).toBeCloseTo(350 / 4, 6);
      expect(srv.cpuLoadRatio).toBeCloseTo(350 / 360, 6);
    }
    expect(next.trafficMetrics.servedRps).toBeLessThanOrEqual(
      next.trafficMetrics.totalComputeCapacityRps + 1e-9,
    );
  });

  it('never exceeds per-rack ToR switch capacity or totalComputeCapacityRps when overloaded with mixed floor and rack compute', () => {
    const base = createInitialState();
    const server = base.hardware.find((h) => h.category === 'compute')!;
    const basicTor = base.hardware.find(
      (h) => h.hardwareId === 'hw_switch_basic',
    )!;
    const perimeterFw = base.hardware.find(
      (h) => h.hardwareId === 'hw_firewall_edge',
    )!;

    // Rack 1 has 2x 2U Enterprise (400 RPS) behind Basic ToR (350 RPS) -> rack cap = 350 RPS
    // Floor has 1x Recycled Tower (50 RPS) -> totalComputeCapacityRps = 400 RPS
    // Tick 650 demand (> 400 RPS) exceeds totalComputeCapacityRps (400 RPS) while Edge (600 RPS) lets it in.
    const mixedOverloadState = {
      ...base,
      tick: 650,
      sla: {
        ...base.sla,
        reputation: 90,
      },
      hardware: [
        perimeterFw,
        basicTor,
        { ...server, id: 'hw_ent_1', hardwareId: 'hw_rack_2u_ent' as const },
        { ...server, id: 'hw_ent_2', hardwareId: 'hw_rack_2u_ent' as const },
        {
          ...server,
          id: 'hw_floor_1',
          hardwareId: 'hw_tower_recycled' as const,
          rackId: null,
          hostname: 'tower-01',
        },
      ],
    };

    const next = stepTick(mixedOverloadState, NEUTRAL_RNG);
    const rackServers = next.hardware.filter(
      (h) => h.category === 'compute' && h.rackId === basicTor.rackId,
    );
    const rackServedSum = rackServers.reduce((s, u) => s + u.servedRps, 0);

    expect(next.trafficMetrics.incomingDemandRps).toBeGreaterThan(400);
    expect(next.trafficMetrics.totalComputeCapacityRps).toBeCloseTo(400, 6);
    expect(rackServedSum).toBeLessThanOrEqual(350 + 1e-9);
    expect(rackServedSum).toBeCloseTo(350, 6);
    expect(next.trafficMetrics.servedRps).toBeLessThanOrEqual(
      next.trafficMetrics.totalComputeCapacityRps + 1e-9,
    );
    expect(next.trafficMetrics.servedRps).toBeCloseTo(400, 6);
  });

  it('requires an operational Switch ToR inside each 5U rack for its mounted servers to receive traffic', () => {
    let state = createInitialState({ initialBudget: 10000 });
    // Buy a 2nd empty 5U rack cabinet (no ToR switch installed yet)
    state = applyAction(state, { type: 'BUY_RACK_CABINET' });
    const rack2 = state.racks[1];
    expect(rack2.hasOperationalTor).toBe(false);

    const starterServer = state.hardware.find((h) => h.category === 'compute')!;
    const rack2Server = {
      ...starterServer,
      id: 'hw_srv_r2',
      rackId: rack2.id,
      hostname: 'srv-rack1u-r2',
    };

    // High traffic tick where Rack 1 alone (80 RPS) is saturated, while Rack 2 has a server with NO ToR
    const withoutTor = stepTick(
      {
        ...state,
        tick: 250,
        hardware: [...state.hardware, rack2Server],
      },
      NEUTRAL_RNG,
    );
    const srvInRack2NoTor = withoutTor.hardware.find(
      (h) => h.id === 'hw_srv_r2',
    )!;
    expect(srvInRack2NoTor.effectiveRps).toBe(0);
    expect(srvInRack2NoTor.servedRps).toBe(0);

    // Now install an online ToR switch in Rack 2 -> Rack 2 server immediately receives traffic!
    const starterTor = state.hardware.find(
      (h) => h.hardwareId === 'hw_switch_basic',
    )!;
    const rack2Tor = {
      ...starterTor,
      id: 'hw_tor_r2',
      rackId: rack2.id,
      hostname: 'tor-fe-r2',
    };
    const withTor = stepTick(
      {
        ...state,
        tick: 250,
        hardware: [...state.hardware, rack2Server, rack2Tor],
      },
      NEUTRAL_RNG,
    );
    const srvInRack2WithTor = withTor.hardware.find(
      (h) => h.id === 'hw_srv_r2',
    )!;
    expect(srvInRack2WithTor.effectiveRps).toBeGreaterThan(0);
    expect(srvInRack2WithTor.servedRps).toBeGreaterThan(0);
    expect(withTor.racks[1].hasOperationalTor).toBe(true);
  });

  it('applies RAM swapping throughput penalty (-50%) when ramUsedRatio >= 90%', () => {
    const base = createInitialState();
    const swappedState = {
      ...base,
      hardware: base.hardware.map((unit) =>
        unit.category === 'compute'
          ? {
              ...unit,
              ramUsedRatio: COMPUTE_RESOURCE_CONFIG.ramSwapThresholdRatio,
            }
          : unit,
      ),
    };

    const next = stepTick(swappedState, NEUTRAL_RNG);
    const starter = next.hardware.find((h) => h.category === 'compute')!;
    const starterSpec = HARDWARE_BY_ID[starter.hardwareId];
    const nominal =
      starterSpec.specs.kind === 'compute' ? starterSpec.specs.nominalRps : 80;

    expect(starter.effectiveRps).toBeCloseTo(
      nominal * COMPUTE_RESOURCE_CONFIG.ramSwapThroughputMultiplier,
      6,
    );
  });

  it('accumulates /var/log on disk and auto-purges at 80% when tech_bash_logrotate is researched', () => {
    let state = createInitialState();
    const initialDisk = state.hardware.find((h) => h.category === 'compute')!
      .diskUsedGb;

    state = stepTick(state, NEUTRAL_RNG);
    const afterOneTick = state.hardware.find((h) => h.category === 'compute')!
      .diskUsedGb;
    expect(afterOneTick).toBeGreaterThan(initialDisk);

    // With tech_bash_logrotate completed, CPU overhead is 2% and disk auto-rotates at >= 80%
    const nearFullWithLogrotate = {
      ...state,
      research: {
        ...state.research,
        completedTechIds: ['tech_bash_logrotate' as const],
      },
      hardware: state.hardware.map((u) => {
        if (u.category !== 'compute') return u;
        const unitSpec = HARDWARE_BY_ID[u.hardwareId];
        const diskGb =
          unitSpec.specs.kind === 'compute' ? unitSpec.specs.diskGb : 500;
        return {
          ...u,
          diskUsedGb: diskGb * 0.7999,
          diskUsedRatio: 0.7999,
        };
      }),
    };

    const rotated = stepTick(nearFullWithLogrotate, NEUTRAL_RNG);
    const starter = rotated.hardware.find((h) => h.category === 'compute')!;
    const starterSpec = HARDWARE_BY_ID[starter.hardwareId];
    const nominal =
      starterSpec.specs.kind === 'compute' ? starterSpec.specs.nominalRps : 80;
    const baseDiskRatio =
      starterSpec.specs.kind === 'compute'
        ? starterSpec.specs.baseDiskUsedRatio
        : 0.2;
    expect(starter.effectiveRps).toBeCloseTo(nominal * 0.98, 6);
    expect(starter.diskUsedRatio).toBeCloseTo(baseDiskRatio, 6);
    expect(
      rotated.activeIncidents.some(
        (inc) => inc.incidentId === 'inc_disk_full_logs',
      ),
    ).toBe(false);
  });

  it('allows manual CLEAN_LOGS action to purge disk usage before hitting 100%', () => {
    let state = createInitialState();
    const tower = state.hardware.find((h) => h.category === 'compute')!;
    state = {
      ...state,
      hardware: state.hardware.map((u) =>
        u.id === tower.id ? { ...u, diskUsedGb: 100, diskUsedRatio: 100 / 120 } : u,
      ),
    };

    state = applyAction(state, { type: 'CLEAN_LOGS', instanceId: tower.id });
    expect(state.lastActionResult?.accepted).toBe(true);
    expect(state.engineer.activeTask?.kind).toBe('clean_logs');

    for (let i = 0; i < 4; i++) {
      state = stepTick(state, NEUTRAL_RNG);
    }
    const cleaned = state.hardware.find((h) => h.id === tower.id)!;
    expect(cleaned.diskUsedRatio).toBeLessThan(0.35);
    expect(state.engineer.activeTask).toBeNull();
  });

  it('balances incoming CPD traffic across active Edge/FWs proportionally without duplicating load', () => {
    // 2 equal 600 RPS Edges with 59 RPS -> 1200 total capacity, 30/600 + 29/600
    const equalSplit = distributeEdgeTraffic(59, [600, 600]);
    expect(equalSplit.totalEdgeCapacityRps).toBe(1200);
    expect(equalSplit.trafficEnteringCpdRps).toBe(59);
    expect(equalSplit.loadByEdge[0]).toBe(30);
    expect(equalSplit.loadByEdge[1]).toBe(29);
    expect(equalSplit.droppedByEdge).toEqual([0, 0]);

    // Fractional RPS preserves exact flow sum AND clean integer display split (30 + 29 = 59)
    const fracSplit = distributeEdgeTraffic(59.3, [600, 600]);
    expect(fracSplit.loadByEdge[0] + fracSplit.loadByEdge[1]).toBeCloseTo(59.3, 6);
    expect(Math.round(fracSplit.loadByEdge[0])).toBe(30);
    expect(Math.round(fracSplit.loadByEdge[1])).toBe(29);

    // Asymmetric capacities (e.g. boosted 720 vs 600) split proportionally
    const asymSplit = distributeEdgeTraffic(132, [600, 720]);
    expect(asymSplit.totalEdgeCapacityRps).toBe(1320);
    expect(asymSplit.loadByEdge[0]).toBeCloseTo(60, 6);
    expect(asymSplit.loadByEdge[1]).toBeCloseTo(72, 6);

    // Overload caps at 1200 and distributes edge-dropped RPS proportionally
    const overloaded = distributeEdgeTraffic(1400, [600, 600]);
    expect(overloaded.trafficEnteringCpdRps).toBe(1200);
    expect(overloaded.loadByEdge).toEqual([600, 600]);
    expect(overloaded.droppedByEdge).toEqual([100, 100]);
  });

  it('sums two active Edge/FWs to 1200 RPS in stepTick, splits individual Edge loads, and avoids Edge bottleneck under >600 RPS spikes', () => {
    let state = createInitialState({ initialBudget: 20000 });
    const fw1 = state.hardware.find((h) => h.hardwareId === 'hw_firewall_edge')!;
    const torTemplate = state.hardware.find(
      (h) => h.hardwareId === 'hw_switch_basic',
    )!;
    const srvTemplate = state.hardware.find((h) => h.category === 'compute')!;

    // Add a 2nd 5U rack so compute capacity exceeds 600 RPS (4x 2U Ent = 800 RPS across 2 Gigabit ToRs = 1200 RPS)
    state = applyAction(state, { type: 'BUY_RACK_CABINET' });
    const rack1 = state.racks[0];
    const rack2 = state.racks[1];

    const fw2 = {
      ...fw1,
      id: 'hw_fw_2',
      hostname: 'fw-edge-02',
    };
    const gigTor1 = {
      ...torTemplate,
      id: 'hw_tor_g1',
      hardwareId: 'hw_switch_gigabit' as const,
      rackId: rack1.id,
      hostname: 'tor-gbe-01',
    };
    const gigTor2 = {
      ...torTemplate,
      id: 'hw_tor_g2',
      hardwareId: 'hw_switch_gigabit' as const,
      rackId: rack2.id,
      hostname: 'tor-gbe-02',
    };
    const entServers = [0, 1, 2, 3].map((idx) => ({
      ...srvTemplate,
      id: `hw_ent_${idx}`,
      hardwareId: 'hw_rack_2u_ent' as const,
      rackId: idx < 2 ? rack1.id : rack2.id,
      hostname: `srv-ent2u-${idx + 1}`,
    }));

    // 1. Moderate traffic tick (~59-100 RPS) with 2 active Edges: totalEdgeCapacityRps = 1200 and load is split
    const twoEdgeModerate = stepTick(
      {
        ...state,
        tick: 150,
        hardware: [fw1, fw2, gigTor1, gigTor2, ...entServers],
      },
      NEUTRAL_RNG,
    );

    const outFw1 = twoEdgeModerate.hardware.find((h) => h.id === fw1.id)!;
    const outFw2 = twoEdgeModerate.hardware.find((h) => h.id === fw2.id)!;
    expect(twoEdgeModerate.trafficMetrics.totalEdgeCapacityRps).toBe(1200);
    expect(twoEdgeModerate.traffic.perimeterCapacityRps).toBe(1200);
    expect(outFw1.effectiveRps).toBe(600);
    expect(outFw2.effectiveRps).toBe(600);
    expect(outFw1.servedRps).toBeGreaterThan(0);
    expect(outFw2.servedRps).toBeGreaterThan(0);
    expect(outFw1.servedRps).toBeLessThan(
      twoEdgeModerate.trafficMetrics.trafficEnteringCpdRps,
    );
    expect(outFw1.servedRps + outFw2.servedRps).toBeCloseTo(
      twoEdgeModerate.trafficMetrics.trafficEnteringCpdRps,
      6,
    );
    expect(
      Math.round(outFw1.servedRps) + Math.round(outFw2.servedRps),
    ).toBe(Math.round(twoEdgeModerate.trafficMetrics.trafficEnteringCpdRps));
    expect(twoEdgeModerate.trafficMetrics.bottleneck).toBe('none');

    // 2. Viral spike > 600 RPS: 1 Edge hits 'edge' bottleneck, while 2 Edges absorb it cleanly
    const spikeIncident = {
      id: 'inc_viral_test',
      incidentId: 'inc_traffic_spike' as const,
      targetHardwareId: null,
      startedAtTick: 390,
      remainingTicks: 10,
      trafficMultiplier: 3.0,
      availabilitySum: 0,
      availabilitySamples: 0,
      watchdogTriggered: false,
      rootCause: null,
      isPowerOff: false,
      discoveredClues: [] as const,
      symptomText: 'Pico de tráfico entrante',
    };

    const oneEdgeSpike = stepTick(
      {
        ...state,
        tick: 400,
        activeIncidents: [spikeIncident],
        hardware: [fw1, gigTor1, gigTor2, ...entServers],
      },
      NEUTRAL_RNG,
    );
    expect(oneEdgeSpike.trafficMetrics.incomingDemandRps).toBeGreaterThan(600);
    expect(oneEdgeSpike.trafficMetrics.totalEdgeCapacityRps).toBe(600);
    expect(oneEdgeSpike.trafficMetrics.trafficEnteringCpdRps).toBe(600);
    expect(oneEdgeSpike.trafficMetrics.droppedRps).toBeGreaterThan(0);
    expect(oneEdgeSpike.trafficMetrics.bottleneck).toBe('edge');

    const twoEdgeSpike = stepTick(
      {
        ...state,
        tick: 400,
        activeIncidents: [spikeIncident],
        hardware: [fw1, fw2, gigTor1, gigTor2, ...entServers],
      },
      NEUTRAL_RNG,
    );
    expect(twoEdgeSpike.trafficMetrics.totalEdgeCapacityRps).toBe(1200);
    expect(twoEdgeSpike.trafficMetrics.trafficEnteringCpdRps).toBeGreaterThan(
      600,
    );
    expect(twoEdgeSpike.trafficMetrics.servedRps).toBeCloseTo(
      twoEdgeSpike.trafficMetrics.incomingDemandRps,
      6,
    );
    expect(twoEdgeSpike.trafficMetrics.droppedRps).toBe(0);
    expect(twoEdgeSpike.trafficMetrics.bottleneck).toBe('none');
  });

  it('exposes accurate 3-stage trafficMetrics for reputation scaling and compute vs edge bottlenecks', () => {
    const base = createInitialState();

    // Reputation 80 -> 1.15x demand boost
    const highRep = stepTick(
      {
        ...base,
        tick: 100,
        sla: { ...base.sla, reputation: 80, trafficMultiplier: 1.0 },
      },
      NEUTRAL_RNG,
    );
    expect(highRep.trafficMetrics.reputationMultiplier).toBeCloseTo(1.15, 6);
    expect(highRep.trafficMetrics.incomingDemandRps).toBeCloseTo(
      highRep.trafficMetrics.baseDemandRps * 1.15 +
        highRep.traffic.contractDemandRps,
      6,
    );

    // Compute bottleneck: Edge allows traffic in (600 RPS), starter Rack caps at 90 RPS
    const computeBottleneck = stepTick(
      {
        ...base,
        tick: 300,
      },
      NEUTRAL_RNG,
    );
    expect(computeBottleneck.trafficMetrics.totalEdgeCapacityRps).toBe(600);
    expect(computeBottleneck.trafficMetrics.totalComputeCapacityRps).toBe(90);
    expect(computeBottleneck.trafficMetrics.trafficEnteringCpdRps).toBeGreaterThan(
      90,
    );
    expect(computeBottleneck.trafficMetrics.servedRps).toBeCloseTo(90, 6);
    expect(computeBottleneck.trafficMetrics.droppedRps).toBeGreaterThan(0);
    expect(computeBottleneck.trafficMetrics.bottleneck).toBe('compute');

    // Offline Edge -> edge bottleneck while healthy Racks still report 90 RPS capacity
    const edgeOffline = stepTick(
      {
        ...base,
        tick: 100,
        hardware: base.hardware.map((u) =>
          u.hardwareId === 'hw_firewall_edge'
            ? { ...u, status: 'OFFLINE_MANUAL' as const }
            : u,
        ),
      },
      NEUTRAL_RNG,
    );
    expect(edgeOffline.trafficMetrics.totalEdgeCapacityRps).toBe(0);
    expect(edgeOffline.trafficMetrics.trafficEnteringCpdRps).toBe(0);
    expect(edgeOffline.trafficMetrics.totalComputeCapacityRps).toBe(90);
    expect(edgeOffline.trafficMetrics.servedRps).toBe(0);
    expect(edgeOffline.trafficMetrics.bottleneck).toBe('edge');
  });
});
