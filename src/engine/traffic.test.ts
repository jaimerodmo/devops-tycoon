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
    // Advance state to tick 350 with high compute capacity in Rack 1 + Basic ToR (120 req/s) + Perimeter FW (600 req/s)
    const server = base.hardware.find((h) => h.category === 'compute')!;
    const basicTor = base.hardware.find(
      (h) => h.hardwareId === 'hw_switch_basic',
    )!;
    const perimeterFw = base.hardware.find(
      (h) => h.hardwareId === 'hw_firewall_edge',
    )!;
    const highComputeState = {
      ...base,
      tick: 350,
      hardware: [
        perimeterFw,
        basicTor,
        { ...server, id: 'hw_c1', hardwareId: 'hw_rack_1u' as const },
        { ...server, id: 'hw_c2', hardwareId: 'hw_rack_1u' as const },
        { ...server, id: 'hw_c3', hardwareId: 'hw_rack_1u' as const },
      ],
    };

    const next = stepTick(highComputeState, NEUTRAL_RNG);
    expect(next.traffic.incomingRps).toBeGreaterThan(120);
    expect(next.traffic.perimeterCapacityRps).toBe(600);
    expect(next.traffic.switchCapacityRps).toBe(120);
    expect(next.traffic.routedRps).toBeCloseTo(120, 6);
    expect(next.traffic.networkDroppedRps).toBeGreaterThan(0);
    expect(next.traffic.servedRps).toBeCloseTo(120, 6);
    expect(next.traffic.tickAvailability).toBeLessThan(1);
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
});
