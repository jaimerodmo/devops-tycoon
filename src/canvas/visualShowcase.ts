import { HARDWARE_BY_ID } from '../data/index.ts';
import type { HardwareId, OverclockTier } from '../data/index.ts';
import { createInitialState } from '../engine/index.ts';
import type {
  GameState,
  HardwareInstance,
  HardwareStatus,
  RackCabinetInstance,
} from '../engine/index.ts';

export type VisualShowcaseMode =
  | 'era2'
  | 'era3'
  | 'phase3_crew'
  | 'phase3_debug'
  | 'phase3_blackout'
  | 'phase3_thermal'
  | 'phase4_gameplay'
  | 'phase4_auth'
  | 'phase4_rack'
  | 'phase4_ssh'
  | 'phase4_news'
  | 'fix_tier0'
  | 'fix_tier3'
  | 'wing_chars'
  | 'wing_core_plots'
  | 'wing_expanded_l'
  | 'wing_multi_aisle'
  | 'nb_full_cpd'
  | 'nb_scale_check'
  | 'nb_sprites_gallery'
  | 'nb_rack_10u_modal'
  | 'nb_wings_expansion'
  | 'precision_qa';

/**
 * Resolves the dev-only visual showcase mode from `?visualShowcase=...`.
 * Strictly returns `null` outside Vite dev builds or non-browser environments.
 */
export function resolveVisualShowcaseMode(): VisualShowcaseMode | null {
  if (!import.meta.env.DEV || typeof window === 'undefined') {
    return null;
  }
  try {
    const raw = new URLSearchParams(window.location.search).get('visualShowcase');
    if (
      raw === 'era2' ||
      raw === 'era3' ||
      raw === 'phase3_crew' ||
      raw === 'phase3_debug' ||
      raw === 'phase3_blackout' ||
      raw === 'phase3_thermal' ||
      raw === 'phase4_gameplay' ||
      raw === 'phase4_auth' ||
      raw === 'phase4_rack' ||
      raw === 'phase4_ssh' ||
      raw === 'phase4_news' ||
      raw === 'fix_tier0' ||
      raw === 'fix_tier3' ||
      raw === 'wing_chars' ||
      raw === 'wing_core_plots' ||
      raw === 'wing_expanded_l' ||
      raw === 'wing_multi_aisle' ||
      raw === 'nb_full_cpd' ||
      raw === 'nb_scale_check' ||
      raw === 'nb_sprites_gallery' ||
      raw === 'nb_rack_10u_modal' ||
      raw === 'nb_wings_expansion' ||
      raw === 'precision_qa'
    ) {
      return raw;
    }
  } catch {
    return null;
  }
  return null;
}

function makeHardwareUnit(params: {
  readonly id: string;
  readonly hardwareId: HardwareId;
  readonly rackId: string | null;
  readonly hostname: string;
  readonly status?: HardwareStatus;
  readonly isPoweredOn?: boolean;
  readonly overclockTier?: OverclockTier;
  readonly turboMode?: boolean;
  readonly cpuLoadRatio?: number;
  readonly servedRps?: number;
}): HardwareInstance {
  const {
    id,
    hardwareId,
    rackId,
    hostname,
    status = 'ONLINE',
    isPoweredOn = true,
    overclockTier = 0,
    turboMode = false,
    cpuLoadRatio = 0.54,
    servedRps = 120,
  } = params;
  const spec = HARDWARE_BY_ID[hardwareId];
  const effectiveRps =
    spec.specs.kind === 'compute'
      ? spec.specs.nominalRps
      : spec.specs.kind === 'network'
        ? spec.specs.maxRps
        : 0;
  const running = isPoweredOn && status === 'ONLINE';
  return {
    id,
    hardwareId,
    category: spec.category,
    rackId,
    hostname,
    status,
    purchasedAtTick: 12,
    installedAtTick: 18,
    uptimeTicks: 380,
    diskUsedGb: spec.specs.kind === 'compute' ? 42 : 0,
    diskUsedRatio: spec.specs.kind === 'compute' ? 0.34 : 0,
    ramUsedRatio: spec.specs.kind === 'compute' ? 0.58 : 0,
    memoryLeakRatio: 0,
    cpuLoadRatio: running ? cpuLoadRatio : 0,
    effectiveRps,
    servedRps: running ? servedRps : 0,
    dropped503Rps: 0,
    rebootRemainingTicks: 0,
    diskWarningLogged: false,
    ramWarningLogged: false,
    maintenanceCooldownRemaining: 0,
    maintenanceBoostRemainingTicks: 0,
    batteryWh: spec.specs.kind === 'power' ? spec.specs.batteryCapacityWh : 0,
    batteryChargeRatio: spec.specs.kind === 'power' ? 1 : 0,
    filterHealth: 0.92,
    turboMode,
    isPoweredOn,
    overclockTier,
    powerToggleCooldownRemaining: 0,
  };
}

function makeRackCabinet(
  id: string,
  name: string,
  torSwitchId: string | null,
  installedHardwareIds: readonly string[],
  payloadUsedU: number,
  ecoModeActive = false,
): RackCabinetInstance {
  const torUsedU = torSwitchId ? 1 : 0;
  const usedU = torUsedU + payloadUsedU;
  return {
    id,
    cabinetId: 'hw_rack_cabinet_5u',
    name,
    totalU: 10,
    usedU,
    freeU: Math.max(0, 10 - usedU),
    torCapacityU: 1,
    torUsedU,
    torFreeU: 1 - torUsedU,
    torSwitchId,
    hasOperationalTor: torSwitchId !== null,
    payloadCapacityU: 9,
    payloadUsedU,
    payloadFreeU: Math.max(0, 9 - payloadUsedU),
    installedHardwareIds,
    purchasedAtTick: 10,
    ecoModeActive,
  };
}

/**
 * Builds a complete, deterministic GameState showcasing Phase 2 pixel-art hardware,
 * state variants (ON / OFF / OC1 / OC2 / FAULT / BATTERY), cooling, yellow industrial
 * generators, perforated floor plenum, and the DevOps Office — without touching saves.
 */
export function buildVisualShowcaseState(mode: VisualShowcaseMode): GameState {
  if (mode === 'precision_qa') {
    const base = createInitialState({ seed: 202650, difficulty: 'standard' });
    const hw: HardwareInstance[] = [
      makeHardwareUnit({
        id: 'pq_fw_1',
        hardwareId: 'hw_firewall_edge',
        rackId: null,
        hostname: 'edge-fw-01',
        servedRps: 980,
        cpuLoadRatio: 0.46,
      }),
      makeHardwareUnit({
        id: 'pq_fw_2',
        hardwareId: 'hw_firewall_edge',
        rackId: null,
        hostname: 'edge-fw-02',
        servedRps: 860,
        cpuLoadRatio: 0.41,
      }),
      makeHardwareUnit({
        id: 'pq_ac_1',
        hardwareId: 'hw_cooling_ac_basic',
        rackId: null,
        hostname: 'ac-01',
      }),
      makeHardwareUnit({
        id: 'pq_ac_2',
        hardwareId: 'hw_cooling_crac',
        rackId: null,
        hostname: 'crac-01',
      }),
      makeHardwareUnit({
        id: 'pq_ups_1',
        hardwareId: 'hw_ups_floor',
        rackId: null,
        hostname: 'gen-01',
      }),
      makeHardwareUnit({
        id: 'pq_ups_2',
        hardwareId: 'hw_ups_floor',
        rackId: null,
        hostname: 'gen-02',
      }),
      makeHardwareUnit({
        id: 'pq_tw_1',
        hardwareId: 'hw_tower_recycled',
        rackId: null,
        hostname: 'tower-01',
        servedRps: 45,
      }),
      makeHardwareUnit({
        id: 'pq_tw_2',
        hardwareId: 'hw_tower_recycled',
        rackId: null,
        hostname: 'tower-02',
        servedRps: 42,
      }),
    ];

    const rks: RackCabinetInstance[] = [];

    // Rack 1 (gx=3, gy=2): EMPTY (0/10U)
    rks.push(makeRackCabinet('pq_r1', 'R1 (0/10U)', null, [], 0));

    // Rack 2 (gx=3, gy=3): Two 1U servers (2/10U)
    hw.push(
      makeHardwareUnit({ id: 'pq_r2_u1', hardwareId: 'hw_rack_1u', rackId: 'pq_r2', hostname: 'r2-web1', servedRps: 90 }),
      makeHardwareUnit({ id: 'pq_r2_u2', hardwareId: 'hw_rack_1u', rackId: 'pq_r2', hostname: 'r2-web2', servedRps: 92 }),
    );
    rks.push(makeRackCabinet('pq_r2', 'R2 (2/10U)', null, ['pq_r2_u1', 'pq_r2_u2'], 2));

    // Rack 3 (gx=3, gy=4): Two 2U + One 1U (5/10U)
    hw.push(
      makeHardwareUnit({ id: 'pq_r3_u1', hardwareId: 'hw_rack_2u_ent', rackId: 'pq_r3', hostname: 'r3-db1', servedRps: 240 }),
      makeHardwareUnit({ id: 'pq_r3_u2', hardwareId: 'hw_rack_2u_ent', rackId: 'pq_r3', hostname: 'r3-db2', servedRps: 240 }),
      makeHardwareUnit({ id: 'pq_r3_u3', hardwareId: 'hw_rack_1u', rackId: 'pq_r3', hostname: 'r3-api1', servedRps: 95 }),
    );
    rks.push(makeRackCabinet('pq_r3', 'R3 (5/10U)', null, ['pq_r3_u1', 'pq_r3_u2', 'pq_r3_u3'], 5));

    // Rack 4 (gx=3, gy=5): FULL 10/10U with ON / OC1 / OC2 / OFF / FAULT
    hw.push(
      makeHardwareUnit({ id: 'pq_r4_tor', hardwareId: 'hw_switch_gigabit', rackId: 'pq_r4', hostname: 'r4-tor', servedRps: 900 }),
      makeHardwareUnit({ id: 'pq_r4_u1', hardwareId: 'hw_rack_2u_ent', rackId: 'pq_r4', hostname: 'r4-db1', status: 'ONLINE', servedRps: 260 }),
      makeHardwareUnit({ id: 'pq_r4_u2', hardwareId: 'hw_blade_hypervisor', rackId: 'pq_r4', hostname: 'r4-blade1', status: 'ONLINE', overclockTier: 1, servedRps: 310 }),
      makeHardwareUnit({ id: 'pq_r4_u3', hardwareId: 'hw_k8s_worker_node', rackId: 'pq_r4', hostname: 'r4-k8s1', status: 'ONLINE', overclockTier: 2, servedRps: 420 }),
      makeHardwareUnit({ id: 'pq_r4_u4', hardwareId: 'hw_rack_1u', rackId: 'pq_r4', hostname: 'r4-off', status: 'OFFLINE_MANUAL', isPoweredOn: false, servedRps: 0, cpuLoadRatio: 0 }),
      makeHardwareUnit({ id: 'pq_r4_u5', hardwareId: 'hw_rack_1u', rackId: 'pq_r4', hostname: 'r4-err', status: 'DISK_FULL', servedRps: 20 }),
      makeHardwareUnit({ id: 'pq_r4_u6', hardwareId: 'hw_rack_1u', rackId: 'pq_r4', hostname: 'r4-edge', status: 'ONLINE', servedRps: 95 }),
    );
    rks.push(
      makeRackCabinet(
        'pq_r4',
        'R4 (10/10U)',
        'pq_r4_tor',
        ['pq_r4_tor', 'pq_r4_u1', 'pq_r4_u2', 'pq_r4_u3', 'pq_r4_u4', 'pq_r4_u5', 'pq_r4_u6'],
        9,
      ),
    );

    // Row 2 (gx=6, gy=2..5): Varied mix for realistic full CPD mobile shot
    rks.push(makeRackCabinet('pq_r5', 'R5 (0/10U)', null, [], 0));

    hw.push(
      makeHardwareUnit({ id: 'pq_r6_tor', hardwareId: 'hw_switch_basic', rackId: 'pq_r6', hostname: 'r6-tor', servedRps: 450 }),
      makeHardwareUnit({ id: 'pq_r6_u1', hardwareId: 'hw_rack_2u_ent', rackId: 'pq_r6', hostname: 'r6-db1', servedRps: 250 }),
      makeHardwareUnit({ id: 'pq_r6_u2', hardwareId: 'hw_rack_1u', rackId: 'pq_r6', hostname: 'r6-app1', servedRps: 95 }),
    );
    rks.push(makeRackCabinet('pq_r6', 'R6 (4/10U)', 'pq_r6_tor', ['pq_r6_tor', 'pq_r6_u1', 'pq_r6_u2'], 3));

    hw.push(
      makeHardwareUnit({ id: 'pq_r7_tor', hardwareId: 'hw_switch_gigabit', rackId: 'pq_r7', hostname: 'r7-tor', servedRps: 800 }),
      makeHardwareUnit({ id: 'pq_r7_u1', hardwareId: 'hw_gpu_ai_cluster', rackId: 'pq_r7', hostname: 'r7-gpu1', overclockTier: 1, servedRps: 500 }),
      makeHardwareUnit({ id: 'pq_r7_u2', hardwareId: 'hw_rack_2u_ent', rackId: 'pq_r7', hostname: 'r7-db1', servedRps: 240 }),
      makeHardwareUnit({ id: 'pq_r7_u3', hardwareId: 'hw_rack_1u', rackId: 'pq_r7', hostname: 'r7-app1', servedRps: 90 }),
    );
    rks.push(makeRackCabinet('pq_r7', 'R7 (6/10U)', 'pq_r7_tor', ['pq_r7_tor', 'pq_r7_u1', 'pq_r7_u2', 'pq_r7_u3'], 5));

    hw.push(
      makeHardwareUnit({ id: 'pq_r8_tor', hardwareId: 'hw_switch_gigabit', rackId: 'pq_r8', hostname: 'r8-tor', servedRps: 850 }),
      makeHardwareUnit({ id: 'pq_r8_u1', hardwareId: 'hw_k8s_worker_node', rackId: 'pq_r8', hostname: 'r8-k8s1', servedRps: 380 }),
      makeHardwareUnit({ id: 'pq_r8_u2', hardwareId: 'hw_blade_hypervisor', rackId: 'pq_r8', hostname: 'r8-bl1', servedRps: 310 }),
      makeHardwareUnit({ id: 'pq_r8_u3', hardwareId: 'hw_ups_basic', rackId: 'pq_r8', hostname: 'r8-ups1', servedRps: 0 }),
    );
    rks.push(makeRackCabinet('pq_r8', 'R8 (7/10U)', 'pq_r8_tor', ['pq_r8_tor', 'pq_r8_u1', 'pq_r8_u2', 'pq_r8_u3'], 6));

    return {
      ...base,
      tick: 380,
      currentEra: 3,
      status: 'paused',
      speed: 0,
      money: 48200,
      totalPowerWatts: 4100,
      maxPowerWatts: 18000,
      racks: rks,
      hardware: hw,
      activeIncidents: [],
      pendingDeliveries: [],
      hasColdAisleContainment: true,
      room: {
        ...base.room,
        roomTier: 2,
        roomExpansionLevel: 0,
        unlockedWings: ['wing_core'],
        temperatureC: 22.0,
        totalPowerWatts: 4100,
        contractedGridWatts: 18000,
        powerZoneUnlocked: true,
        hasColdAisleContainment: true,
      },
      onboarding: {
        completed: true,
        skipped: false,
        currentStepId: null,
        completedStepIds: base.onboarding.completedStepIds,
      },
      offlineHandover: { ...base.offlineHandover, pendingReport: null },
      postmortems: { ...base.postmortems, pending: null },
      financialCrisis: { ...base.financialCrisis, active: false },
    };
  }

  if (
    mode === 'nb_full_cpd' ||
    mode === 'nb_scale_check' ||
    mode === 'nb_sprites_gallery' ||
    mode === 'nb_rack_10u_modal' ||
    mode === 'nb_wings_expansion'
  ) {
    const base = createInitialState({ seed: 202640, difficulty: 'standard' });
    const isWings = mode === 'nb_wings_expansion';
    const unlockedWings: readonly ('wing_core' | 'wing_east' | 'wing_south' | 'wing_southeast')[] =
      isWings
        ? ['wing_core', 'wing_east', 'wing_south', 'wing_southeast']
        : ['wing_core'];
    const rackCount = isWings ? 32 : 8;
    const fwCount = isWings ? 4 : 2;
    const acCount = isWings ? 6 : 2;
    const upsCount = isWings ? 6 : 2;
    const towerCount = isWings ? 6 : 4;

    const hw: HardwareInstance[] = [];
    for (let i = 1; i <= fwCount; i++) {
      hw.push(
        makeHardwareUnit({
          id: `nb_fw_${i}`,
          hardwareId: 'hw_firewall_edge',
          rackId: null,
          hostname: `edge-fw-0${i}`,
          servedRps: 900,
          cpuLoadRatio: 0.45,
        }),
      );
    }
    for (let i = 1; i <= acCount; i++) {
      hw.push(
        makeHardwareUnit({
          id: `nb_ac_${i}`,
          hardwareId: i % 2 === 0 ? 'hw_cooling_crac' : 'hw_cooling_ac_basic',
          rackId: null,
          hostname: `crac-0${i}`,
          status: 'ONLINE',
        }),
      );
    }
    for (let i = 1; i <= upsCount; i++) {
      hw.push(
        makeHardwareUnit({
          id: `nb_ups_${i}`,
          hardwareId: 'hw_ups_floor',
          rackId: null,
          hostname: `gen-0${i}`,
          status: 'ONLINE',
        }),
      );
    }
    for (let i = 1; i <= towerCount; i++) {
      hw.push(
        makeHardwareUnit({
          id: `nb_tw_${i}`,
          hardwareId: 'hw_tower_recycled',
          rackId: null,
          hostname: `tower-0${i}`,
          servedRps: 45,
          cpuLoadRatio: 0.42,
        }),
      );
    }

    const rks: RackCabinetInstance[] = [];
    for (let i = 1; i <= rackCount; i++) {
      const rackId = `nb_r${i}`;
      const torId = `${rackId}_tor`;
      const u1 = `${rackId}_u1`;
      const u2 = `${rackId}_u2`;
      const u3 = `${rackId}_u3`;
      const u4 = `${rackId}_u4`;
      const u5 = `${rackId}_u5`;
      const u6 = `${rackId}_u6`;
      const isModalTarget = i === 1;
      hw.push(
        makeHardwareUnit({
          id: torId,
          hardwareId: 'hw_switch_gigabit',
          rackId,
          hostname: `r${i}-tor`,
          servedRps: 650,
        }),
        makeHardwareUnit({
          id: u1,
          hardwareId: 'hw_rack_2u_ent',
          rackId,
          hostname: `r${i}-db1`,
          status: 'ONLINE',
          overclockTier: isModalTarget || i === 5 ? 1 : 0,
          servedRps: 260,
          cpuLoadRatio: 0.72,
        }),
        makeHardwareUnit({
          id: u2,
          hardwareId: 'hw_rack_1u',
          rackId,
          hostname: `r${i}-api1`,
          status: 'ONLINE',
          overclockTier: isModalTarget || i === 6 ? 2 : 0,
          servedRps: 145,
          cpuLoadRatio: 0.88,
        }),
        makeHardwareUnit({
          id: u3,
          hardwareId: 'hw_rack_1u',
          rackId,
          hostname: `r${i}-web1`,
          status: 'ONLINE',
          servedRps: 90,
          cpuLoadRatio: 0.54,
        }),
        makeHardwareUnit({
          id: u4,
          hardwareId: 'hw_rack_1u',
          rackId,
          hostname: `r${i}-stby`,
          status: isModalTarget || i === 4 ? 'OFFLINE_MANUAL' : 'ONLINE',
          isPoweredOn: !(isModalTarget || i === 4),
          servedRps: isModalTarget || i === 4 ? 0 : 88,
          cpuLoadRatio: isModalTarget || i === 4 ? 0 : 0.48,
        }),
        makeHardwareUnit({
          id: u5,
          hardwareId: 'hw_rack_1u',
          rackId,
          hostname: `r${i}-wrkr`,
          status: isModalTarget || i === 7 ? 'DISK_FULL' : 'ONLINE',
          servedRps: isModalTarget || i === 7 ? 35 : 85,
          cpuLoadRatio: 0.65,
        }),
        makeHardwareUnit({
          id: u6,
          hardwareId: 'hw_rack_1u',
          rackId,
          hostname: `r${i}-edge`,
          status: 'ONLINE',
          servedRps: 92,
          cpuLoadRatio: 0.58,
        }),
      );
      rks.push(
        makeRackCabinet(
          rackId,
          `R${i} (10U)`,
          torId,
          [torId, u1, u2, u3, u4, u5, u6],
          7,
        ),
      );
    }

    return {
      ...base,
      tick: 320,
      currentEra: 2,
      status: 'paused',
      speed: 0,
      money: isWings ? 95000 : 28450,
      totalPowerWatts: isWings ? 12400 : 3200,
      maxPowerWatts: 18000,
      racks: rks,
      hardware: hw,
      activeIncidents: [],
      pendingDeliveries: [],
      hasColdAisleContainment: true,
      room: {
        ...base.room,
        roomTier: isWings ? 3 : 2,
        roomExpansionLevel: (unlockedWings.length - 1) as 0 | 1 | 2 | 3,
        unlockedWings,
        temperatureC: 22.1,
        totalPowerWatts: isWings ? 12400 : 3200,
        contractedGridWatts: 18000,
        powerZoneUnlocked: true,
        hasColdAisleContainment: true,
      },
      onboarding: {
        completed: true,
        skipped: false,
        currentStepId: null,
        completedStepIds: base.onboarding.completedStepIds,
      },
      offlineHandover: { ...base.offlineHandover, pendingReport: null },
      postmortems: { ...base.postmortems, pending: null },
      financialCrisis: { ...base.financialCrisis, active: false },
    };
  }

  if (
    mode === 'wing_chars' ||
    mode === 'wing_core_plots' ||
    mode === 'wing_expanded_l' ||
    mode === 'wing_multi_aisle'
  ) {
    const base = createInitialState({ seed: 202630, difficulty: 'standard' });
    const isChars = mode === 'wing_chars';
    const isCore = mode === 'wing_core_plots' || isChars;
    const isL = mode === 'wing_expanded_l';
    const isFull = mode === 'wing_multi_aisle';

    const unlockedWings: readonly ('wing_core' | 'wing_east' | 'wing_south' | 'wing_southeast')[] =
      isFull
        ? ['wing_core', 'wing_east', 'wing_south', 'wing_southeast']
        : isL
          ? ['wing_core', 'wing_east', 'wing_south']
          : ['wing_core'];

    const rackCount = isFull ? 32 : isL ? 20 : isChars ? 4 : 8;
    const fwCount = isFull || isL ? 4 : 2;
    const acCount = isFull || isL ? 6 : 2;
    const upsCount = isFull ? 6 : isL ? 4 : 2;
    const towerCount = isChars ? 0 : isFull ? 6 : isL ? 4 : 2;

    const hw: HardwareInstance[] = [];
    for (let i = 1; i <= fwCount; i++) {
      hw.push(
        makeHardwareUnit({
          id: `wg_fw_${i}`,
          hardwareId: 'hw_firewall_edge',
          rackId: null,
          hostname: `edge-fw-0${i}`,
          servedRps: 900,
          cpuLoadRatio: 0.48,
        }),
      );
    }
    for (let i = 1; i <= acCount; i++) {
      hw.push(
        makeHardwareUnit({
          id: `wg_ac_${i}`,
          hardwareId: i <= 2 ? 'hw_cooling_ac_basic' : 'hw_cooling_crac',
          rackId: null,
          hostname: `cool-0${i}`,
          status: 'ONLINE',
        }),
      );
    }
    for (let i = 1; i <= upsCount; i++) {
      hw.push(
        makeHardwareUnit({
          id: `wg_ups_${i}`,
          hardwareId: 'hw_ups_floor',
          rackId: null,
          hostname: `ups-0${i}`,
          status: 'ONLINE',
        }),
      );
    }
    for (let i = 1; i <= towerCount; i++) {
      hw.push(
        makeHardwareUnit({
          id: `wg_tw_${i}`,
          hardwareId: 'hw_tower_recycled',
          rackId: null,
          hostname: `tower-0${i}`,
          servedRps: 45,
          cpuLoadRatio: 0.42,
        }),
      );
    }

    const rks: RackCabinetInstance[] = [];
    for (let i = 1; i <= rackCount; i++) {
      const rackId = `wg_r${i}`;
      const torId = `${rackId}_tor`;
      const u1Id = `${rackId}_u1`;
      const u2Id = `${rackId}_u2`;
      hw.push(
        makeHardwareUnit({
          id: torId,
          hardwareId: 'hw_switch_gigabit',
          rackId,
          hostname: `r${i}-tor`,
          servedRps: 380,
        }),
        makeHardwareUnit({
          id: u1Id,
          hardwareId: i <= 8 ? 'hw_rack_1u' : 'hw_blade_hypervisor',
          rackId,
          hostname: `r${i}-n1`,
          servedRps: 240,
          cpuLoadRatio: 0.56,
        }),
        makeHardwareUnit({
          id: u2Id,
          hardwareId: 'hw_rack_1u',
          rackId,
          hostname: `r${i}-n2`,
          servedRps: 210,
          cpuLoadRatio: 0.51,
        }),
      );
      rks.push(
        makeRackCabinet(
          rackId,
          `R${i}`,
          torId,
          [torId, u1Id, u2Id],
          3,
        ),
      );
    }

    return {
      ...base,
      tick: 240,
      currentEra: isFull ? 3 : isL ? 2 : 1,
      status: 'paused',
      speed: 0,
      money: isCore ? 12000 : isL ? 18500 : 85000,
      totalPowerWatts: isFull ? 9400 : isL ? 5800 : 2100,
      maxPowerWatts: 18000,
      racks: rks,
      hardware: hw,
      crew: isChars
        ? {
            ...base.crew,
            members: [
              {
                id: 'wc_1',
                roleId: 'junior_ops' as const,
                name: 'Alex',
                hiredAtTick: 10,
                shiftMode: 'active' as const,
                fatigue: 12,
                onBreakTicks: 0,
                activeTaskKind: null,
                activeTaskLabel: null,
                targetHardwareId: null,
                taskRemainingTicks: 0,
              },
              {
                id: 'wc_2',
                roleId: 'sre_oncall' as const,
                name: 'Elena',
                hiredAtTick: 20,
                shiftMode: 'active' as const,
                fatigue: 18,
                onBreakTicks: 0,
                activeTaskKind: null,
                activeTaskLabel: null,
                targetHardwareId: null,
                taskRemainingTicks: 0,
              },
              {
                id: 'wc_3',
                roleId: 'thermal_hw_eng' as const,
                name: 'Marcos',
                hiredAtTick: 30,
                shiftMode: 'active' as const,
                fatigue: 15,
                onBreakTicks: 0,
                activeTaskKind: null,
                activeTaskLabel: null,
                targetHardwareId: null,
                taskRemainingTicks: 0,
              },
              {
                id: 'wc_4',
                roleId: 'cloud_architect' as const,
                name: 'Sofía',
                hiredAtTick: 40,
                shiftMode: 'active' as const,
                fatigue: 10,
                onBreakTicks: 0,
                activeTaskKind: null,
                activeTaskLabel: null,
                targetHardwareId: null,
                taskRemainingTicks: 0,
              },
            ],
          }
        : base.crew,
      activeIncidents: [],
      pendingDeliveries: [],
      hasColdAisleContainment: isFull || isL,
      room: {
        ...base.room,
        roomTier: isFull ? 3 : isL ? 2 : 1,
        roomExpansionLevel: (unlockedWings.length - 1) as 0 | 1 | 2 | 3,
        unlockedWings,
        temperatureC: 22.4,
        totalPowerWatts: isFull ? 9400 : isL ? 5800 : 2100,
        contractedGridWatts: 18000,
        powerZoneUnlocked: true,
        hasColdAisleContainment: isFull || isL,
      },
      onboarding: {
        completed: true,
        skipped: false,
        currentStepId: null,
        completedStepIds: base.onboarding.completedStepIds,
      },
      offlineHandover: { ...base.offlineHandover, pendingReport: null },
      postmortems: { ...base.postmortems, pending: null },
      financialCrisis: { ...base.financialCrisis, active: false },
    };
  }

  if (mode === 'fix_tier0') {
    const base = createInitialState({ seed: 202610, difficulty: 'standard' });
    const hw: HardwareInstance[] = [
      makeHardwareUnit({
        id: 't0_fw_1',
        hardwareId: 'hw_firewall_edge',
        rackId: null,
        hostname: 'edge-fw-01',
        servedRps: 210,
        cpuLoadRatio: 0.34,
      }),
      makeHardwareUnit({
        id: 't0_ac_1',
        hardwareId: 'hw_cooling_ac_basic',
        rackId: null,
        hostname: 'ac-split-01',
        status: 'ONLINE',
      }),
      makeHardwareUnit({
        id: 't0_tw_1',
        hardwareId: 'hw_tower_recycled',
        rackId: null,
        hostname: 'tower-01',
        servedRps: 42,
        cpuLoadRatio: 0.45,
      }),
      makeHardwareUnit({
        id: 't0_tw_2',
        hardwareId: 'hw_tower_recycled',
        rackId: null,
        hostname: 'tower-02',
        servedRps: 38,
        cpuLoadRatio: 0.41,
      }),
      makeHardwareUnit({
        id: 't0_r1_tor',
        hardwareId: 'hw_switch_basic',
        rackId: 't0_r1',
        hostname: 'r1-tor',
        servedRps: 180,
      }),
      makeHardwareUnit({
        id: 't0_r1_u1',
        hardwareId: 'hw_rack_1u',
        rackId: 't0_r1',
        hostname: 'r1-n1',
        servedRps: 110,
      }),
      makeHardwareUnit({
        id: 't0_r1_u2',
        hardwareId: 'hw_rack_1u',
        rackId: 't0_r1',
        hostname: 'r1-n2',
        servedRps: 98,
      }),
    ];
    const rks: RackCabinetInstance[] = [
      makeRackCabinet(
        't0_r1',
        'R1-A',
        't0_r1_tor',
        ['t0_r1_tor', 't0_r1_u1', 't0_r1_u2'],
        2,
      ),
    ];
    return {
      ...base,
      tick: 120,
      currentEra: 1,
      status: 'paused',
      speed: 0,
      money: 8450,
      totalPowerWatts: 980,
      maxPowerWatts: 3600,
      racks: rks,
      hardware: hw,
      activeIncidents: [],
      pendingDeliveries: [],
      room: {
        ...base.room,
        roomTier: 1,
        roomExpansionLevel: 0,
        unlockedWings: ['wing_core'],
        temperatureC: 23.1,
        totalPowerWatts: 980,
        contractedGridWatts: 3600,
        powerZoneUnlocked: false,
        hasColdAisleContainment: false,
      },
      onboarding: {
        completed: true,
        skipped: false,
        currentStepId: null,
        completedStepIds: base.onboarding.completedStepIds,
      },
      offlineHandover: { ...base.offlineHandover, pendingReport: null },
      postmortems: { ...base.postmortems, pending: null },
      financialCrisis: { ...base.financialCrisis, active: false },
    };
  }

  if (mode === 'fix_tier3') {
    const base = createInitialState({ seed: 202613, difficulty: 'standard' });
    const hw: HardwareInstance[] = [
      // 3 Edge Firewalls along Back-Left demarcation wall (gx = 0)
      makeHardwareUnit({
        id: 't3_fw_1',
        hardwareId: 'hw_firewall_edge',
        rackId: null,
        hostname: 'edge-fw-01',
        servedRps: 1120,
        cpuLoadRatio: 0.56,
      }),
      makeHardwareUnit({
        id: 't3_fw_2',
        hardwareId: 'hw_firewall_edge',
        rackId: null,
        hostname: 'edge-fw-02',
        servedRps: 980,
        cpuLoadRatio: 0.49,
      }),
      makeHardwareUnit({
        id: 't3_fw_3',
        hardwareId: 'hw_firewall_edge',
        rackId: null,
        hostname: 'edge-fw-03',
        servedRps: 840,
        cpuLoadRatio: 0.42,
      }),
      // 4 Cooling units along Back-Right wall (gy = 0)
      makeHardwareUnit({
        id: 't3_ac_1',
        hardwareId: 'hw_cooling_ac_basic',
        rackId: null,
        hostname: 'ac-01',
      }),
      makeHardwareUnit({
        id: 't3_ac_2',
        hardwareId: 'hw_cooling_crac',
        rackId: null,
        hostname: 'crac-01',
        turboMode: true,
      }),
      makeHardwareUnit({
        id: 't3_ac_3',
        hardwareId: 'hw_cooling_chiller',
        rackId: null,
        hostname: 'chiller-01',
      }),
      makeHardwareUnit({
        id: 't3_ac_4',
        hardwareId: 'hw_cooling_liquid_loop',
        rackId: null,
        hostname: 'liquid-01',
        turboMode: true,
      }),
      // 4 elongated yellow industrial generators (Front-Left Power Bay)
      makeHardwareUnit({
        id: 't3_ups_1',
        hardwareId: 'hw_ups_floor',
        rackId: null,
        hostname: 'gen-01',
      }),
      makeHardwareUnit({
        id: 't3_ups_2',
        hardwareId: 'hw_ups_floor',
        rackId: null,
        hostname: 'gen-02',
      }),
      makeHardwareUnit({
        id: 't3_ups_3',
        hardwareId: 'hw_ups_floor',
        rackId: null,
        hostname: 'gen-03',
      }),
      makeHardwareUnit({
        id: 't3_ups_4',
        hardwareId: 'hw_ups_floor',
        rackId: null,
        hostname: 'gen-04',
      }),
      // 2 Towers
      makeHardwareUnit({
        id: 't3_tw_1',
        hardwareId: 'hw_tower_recycled',
        rackId: null,
        hostname: 'tower-01',
        servedRps: 55,
      }),
      makeHardwareUnit({
        id: 't3_tw_2',
        hardwareId: 'hw_tower_recycled',
        rackId: null,
        hostname: 'tower-02',
        servedRps: 48,
      }),
    ];

    const rks: RackCabinetInstance[] = [];
    for (let r = 1; r <= 12; r++) {
      const rackId = `t3_r${r}`;
      const torId = `${rackId}_tor`;
      const u1Id = `${rackId}_u1`;
      const u2Id = `${rackId}_u2`;
      hw.push(
        makeHardwareUnit({
          id: torId,
          hardwareId: r % 2 === 0 ? 'hw_switch_gigabit' : 'hw_switch_basic',
          rackId,
          hostname: `${rackId}-tor`,
          servedRps: 300 + r * 12,
        }),
        makeHardwareUnit({
          id: u1Id,
          hardwareId: r % 3 === 0 ? 'hw_blade_hypervisor' : 'hw_rack_2u_ent',
          rackId,
          hostname: `${rackId}-n1`,
          overclockTier: r % 4 === 0 ? 1 : 0,
          servedRps: 260 + r * 14,
        }),
        makeHardwareUnit({
          id: u2Id,
          hardwareId: 'hw_rack_1u',
          rackId,
          hostname: `${rackId}-n2`,
          servedRps: 140 + r * 8,
        }),
      );
      rks.push(
        makeRackCabinet(
          rackId,
          `R${r}`,
          torId,
          [torId, u1Id, u2Id],
          3,
          r % 5 === 0,
        ),
      );
    }

    return {
      ...base,
      tick: 1640,
      currentEra: 3,
      status: 'paused',
      speed: 0,
      money: 842500,
      totalPowerWatts: 9400,
      maxPowerWatts: 24000,
      racks: rks,
      hardware: hw,
      crew: {
        ...base.crew,
        members: [
          {
            id: 'qa_crew_1',
            roleId: 'junior_ops' as const,
            name: 'Alex',
            hiredAtTick: 20,
            shiftMode: 'active' as const,
            fatigue: 12,
            onBreakTicks: 0,
            activeTaskKind: 'clean_filter' as const,
            activeTaskLabel: 'Limpiando filtro',
            targetHardwareId: 't3_r1_u1',
            taskRemainingTicks: 2,
          },
          {
            id: 'qa_crew_2',
            roleId: 'sre_oncall' as const,
            name: 'Nadia',
            hiredAtTick: 30,
            shiftMode: 'active' as const,
            fatigue: 18,
            onBreakTicks: 0,
            activeTaskKind: 'fix_incident' as const,
            activeTaskLabel: 'Revisando red',
            targetHardwareId: 't3_r5_u1',
            taskRemainingTicks: 3,
          },
        ],
      },
      activeIncidents: [],
      pendingDeliveries: [],
      hasColdAisleContainment: true,
      room: {
        ...base.room,
        roomTier: 3,
        roomExpansionLevel: 3,
        unlockedWings: ['wing_core', 'wing_east', 'wing_south', 'wing_southeast'],
        temperatureC: 22.4,
        totalPowerWatts: 9400,
        contractedGridWatts: 24000,
        powerZoneUnlocked: true,
        hasColdAisleContainment: true,
      },
      onboarding: {
        completed: true,
        skipped: false,
        currentStepId: null,
        completedStepIds: base.onboarding.completedStepIds,
      },
      offlineHandover: { ...base.offlineHandover, pendingReport: null },
      postmortems: { ...base.postmortems, pending: null },
      financialCrisis: { ...base.financialCrisis, active: false },
    };
  }

  const isEra3 = mode === 'era3';
  const base = createInitialState({
    seed: isEra3 ? 202603 : 202602,
    difficulty: 'standard',
  });

  const hardware: HardwareInstance[] = [];
  const racks: RackCabinetInstance[] = [];

  // 1. Perimeter Firewalls (2 units)
  hardware.push(
    makeHardwareUnit({
      id: 'qa_fw_1',
      hardwareId: 'hw_firewall_edge',
      rackId: null,
      hostname: 'edge-fw-01',
      servedRps: isEra3 ? 980 : 480,
      cpuLoadRatio: 0.48,
    }),
    makeHardwareUnit({
      id: 'qa_fw_2',
      hardwareId: 'hw_firewall_edge',
      rackId: null,
      hostname: 'edge-fw-02',
      servedRps: isEra3 ? 720 : 320,
      cpuLoadRatio: 0.36,
    }),
  );

  // 2. Cooling Units (Era 2: 3 units; Era 3: 4 units across all 4 cooling sprites)
  hardware.push(
    makeHardwareUnit({
      id: 'qa_ac_1',
      hardwareId: 'hw_cooling_ac_basic',
      rackId: null,
      hostname: 'ac-split-01',
      status: 'ONLINE',
    }),
    makeHardwareUnit({
      id: 'qa_ac_2',
      hardwareId: 'hw_cooling_crac',
      rackId: null,
      hostname: 'crac-01',
      status: 'ONLINE',
      turboMode: true,
    }),
    makeHardwareUnit({
      id: 'qa_ac_3',
      hardwareId: 'hw_cooling_chiller',
      rackId: null,
      hostname: 'chiller-01',
      status: 'ONLINE',
    }),
  );
  if (isEra3) {
    hardware.push(
      makeHardwareUnit({
        id: 'qa_ac_4',
        hardwareId: 'hw_cooling_liquid_loop',
        rackId: null,
        hostname: 'dtc-liq-01',
        status: 'ONLINE',
        turboMode: true,
      }),
    );
  }

  // 3. Central 5U Rack Cabinets (Era 2: 6 racks; Era 3: 8 racks)
  const addRack = (params: {
    readonly id: string;
    readonly name: string;
    readonly torId: HardwareId;
    readonly eco?: boolean;
    readonly bays: readonly {
      readonly hardwareId: HardwareId;
      readonly status?: HardwareStatus;
      readonly isPoweredOn?: boolean;
      readonly overclockTier?: OverclockTier;
      readonly servedRps?: number;
      readonly incident?: boolean;
    }[];
  }): void => {
    const torUnitId = `${params.id}_tor`;
    const torUnit = makeHardwareUnit({
      id: torUnitId,
      hardwareId: params.torId,
      rackId: params.id,
      hostname: `${params.id}-tor`,
      servedRps: 260,
    });
    hardware.push(torUnit);

    const installedIds: string[] = [torUnitId];
    let payloadUsedU = 0;

    params.bays.forEach((bay, idx) => {
      const unitId = `${params.id}_u${idx + 1}`;
      const unit = makeHardwareUnit({
        id: unitId,
        hardwareId: bay.hardwareId,
        rackId: params.id,
        hostname: `${params.id}-n${idx + 1}`,
        status: bay.status ?? 'ONLINE',
        isPoweredOn: bay.isPoweredOn ?? true,
        overclockTier: bay.overclockTier ?? 0,
        servedRps: bay.servedRps ?? 160,
      });
      hardware.push(unit);
      installedIds.push(unitId);
      payloadUsedU += HARDWARE_BY_ID[bay.hardwareId].rackUnits || 1;
      void bay.incident;
    });

    racks.push(
      makeRackCabinet(
        params.id,
        params.name,
        torUnitId,
        installedIds,
        payloadUsedU,
        params.eco ?? false,
      ),
    );
  };

  // Row 1 (gy = 3): R1..R4
  addRack({
    id: 'qa_r1',
    name: 'R1-A',
    torId: 'hw_switch_basic',
    bays: [
      { hardwareId: 'hw_rack_1u', servedRps: 90 },
      { hardwareId: 'hw_rack_1u', isPoweredOn: false, status: 'OFFLINE_MANUAL' },
      { hardwareId: 'hw_ups_basic' },
    ],
  });
  addRack({
    id: 'qa_r2',
    name: 'R1-B',
    torId: 'hw_switch_gigabit',
    bays: [
      { hardwareId: 'hw_rack_2u_ent', overclockTier: 1, servedRps: 240 },
      { hardwareId: 'hw_blade_hypervisor', servedRps: 310 },
    ],
  });
  addRack({
    id: 'qa_r3',
    name: 'R1-C',
    torId: 'hw_switch_gigabit',
    eco: true,
    bays: [
      { hardwareId: 'hw_blade_hypervisor', overclockTier: 2, servedRps: 380 },
      { hardwareId: 'hw_rack_2u_ent', servedRps: 220 },
    ],
  });
  addRack({
    id: 'qa_r4',
    name: 'R1-D',
    torId: 'hw_switch_gigabit',
    bays: [
      { hardwareId: 'hw_rack_1u', servedRps: 90 },
      { hardwareId: 'hw_rack_1u', overclockTier: 1, servedRps: 115 },
      { hardwareId: 'hw_ups_basic' },
    ],
  });

  // Row 2 (gy = 6): R5..R6 (Era 2) or R5..R8 (Era 3)
  addRack({
    id: 'qa_r5',
    name: 'R2-A',
    torId: 'hw_switch_gigabit',
    bays: [
      {
        hardwareId: 'hw_rack_2u_ent',
        status: 'OFFLINE_FAULT',
        incident: true,
      },
      { hardwareId: 'hw_rack_1u', servedRps: 90 },
      { hardwareId: 'hw_rack_1u', servedRps: 90 },
    ],
  });
  addRack({
    id: 'qa_r6',
    name: 'R2-B',
    torId: 'hw_switch_gigabit',
    bays: [
      { hardwareId: 'hw_blade_hypervisor', servedRps: 320 },
      { hardwareId: 'hw_ups_basic' },
    ],
  });

  if (isEra3) {
    addRack({
      id: 'qa_r7',
      name: 'R2-C',
      torId: 'hw_switch_gigabit',
      bays: [
        { hardwareId: 'hw_k8s_worker_node', servedRps: 420 },
        { hardwareId: 'hw_k8s_worker_node', overclockTier: 1, servedRps: 500 },
      ],
    });
    addRack({
      id: 'qa_r8',
      name: 'R2-D',
      torId: 'hw_switch_gigabit',
      bays: [
        { hardwareId: 'hw_gpu_ai_cluster', overclockTier: 2, servedRps: 650 },
        { hardwareId: 'hw_k8s_worker_node', servedRps: 420 },
      ],
    });
  }

  // 4. Standalone Floor Towers (Row 3 overflow)
  hardware.push(
    makeHardwareUnit({
      id: 'qa_tw_1',
      hardwareId: 'hw_tower_recycled',
      rackId: null,
      hostname: 'tower-01',
      servedRps: 45,
    }),
    makeHardwareUnit({
      id: 'qa_tw_2',
      hardwareId: 'hw_tower_recycled',
      rackId: null,
      hostname: 'tower-02',
      overclockTier: 1,
      servedRps: 60,
    }),
  );
  if (isEra3) {
    hardware.push(
      makeHardwareUnit({
        id: 'qa_tw_3',
        hardwareId: 'hw_tower_recycled',
        rackId: null,
        hostname: 'tower-03',
        isPoweredOn: false,
        status: 'OFFLINE_MANUAL',
      }),
      makeHardwareUnit({
        id: 'qa_tw_4',
        hardwareId: 'hw_tower_recycled',
        rackId: null,
        hostname: 'tower-04',
        status: 'OFFLINE_FAULT',
      }),
    );
  }

  // 5. Industrial Yellow Generators / Floor UPS (POWER_SLOTS)
  hardware.push(
    makeHardwareUnit({
      id: 'qa_ups_1',
      hardwareId: 'hw_ups_floor',
      rackId: null,
      hostname: 'gen-ups-01',
      status: 'ONLINE',
    }),
    makeHardwareUnit({
      id: 'qa_ups_2',
      hardwareId: 'hw_ups_floor',
      rackId: null,
      hostname: 'gen-ups-02',
      status: 'ONLINE',
    }),
    makeHardwareUnit({
      id: 'qa_ups_3',
      hardwareId: 'hw_ups_floor',
      rackId: null,
      hostname: 'gen-ups-03',
      status: isEra3 ? 'ONLINE' : 'POWER_OUTAGE',
    }),
  );
  if (isEra3) {
    hardware.push(
      makeHardwareUnit({
        id: 'qa_ups_4',
        hardwareId: 'hw_ups_floor',
        rackId: null,
        hostname: 'gen-ups-04',
        isPoweredOn: false,
        status: 'OFFLINE_MANUAL',
      }),
    );
  }

  const isPhase3Crew =
    mode === 'phase3_crew' ||
    mode === 'phase4_gameplay' ||
    mode === 'phase4_rack' ||
    mode === 'phase4_news';
  const isPhase3Blackout = mode === 'phase3_blackout';
  const isPhase3Thermal = mode === 'phase3_thermal';
  const isPhase4Ssh = mode === 'phase4_ssh';

  const hiredCrewMembers =
    isPhase3Crew || isPhase3Blackout || isPhase3Thermal || isPhase4Ssh
      ? [
          {
            id: 'qa_crew_1',
            roleId: 'junior_ops' as const,
            name: 'Alex',
            hiredAtTick: 20,
            shiftMode: 'active' as const,
            fatigue: 12,
            onBreakTicks: 0,
            activeTaskKind: 'clean_filter' as const,
            activeTaskLabel: 'Limpiando filtro',
            targetHardwareId: 'qa_r1_u1',
            targetDeliveryId: null,
            taskRemainingTicks: 2,
          },
          {
            id: 'qa_crew_2',
            roleId: 'sre_oncall' as const,
            name: 'Nadia',
            hiredAtTick: 30,
            shiftMode: 'active' as const,
            fatigue: 18,
            onBreakTicks: 0,
            activeTaskKind: 'fix_incident' as const,
            activeTaskLabel: 'Revisando incidente',
            targetHardwareId: 'qa_r2_u1',
            targetDeliveryId: null,
            taskRemainingTicks: 3,
          },
          {
            id: 'qa_crew_3',
            roleId: 'thermal_hw_eng' as const,
            name: 'Rafa',
            hiredAtTick: 40,
            shiftMode: 'active' as const,
            fatigue: 15,
            onBreakTicks: 0,
            activeTaskKind: 'fix_incident' as const,
            activeTaskLabel: 'Reparando PSU',
            targetHardwareId: 'qa_r5_u1',
            targetDeliveryId: null,
            taskRemainingTicks: 4,
          },
          {
            id: 'qa_crew_4',
            roleId: 'cloud_architect' as const,
            name: 'Sofía',
            hiredAtTick: 50,
            shiftMode: 'rest' as const,
            fatigue: 8,
            onBreakTicks: 5,
            activeTaskKind: null,
            activeTaskLabel: null,
            targetHardwareId: null,
            targetDeliveryId: null,
            taskRemainingTicks: 0,
          },
        ]
      : base.crew.members;

  const showcaseIncidents =
    mode === 'phase3_crew' || isPhase3Blackout || isPhase4Ssh
      ? [
          {
            id: 'qa_inc_psu',
            incidentId: 'inc_psu_burnout' as const,
            targetHardwareId: 'qa_r5_u1',
            startedAtTick: 410,
            remainingTicks: null,
            trafficMultiplier: null,
            availabilitySum: 0,
            availabilitySamples: 0,
            watchdogTriggered: false,
            rootCause: 'HARDWARE_FAULT' as const,
            isPowerOff: false,
            discoveredClues: [],
            symptomText: 'PSU dañada',
          },
        ]
      : [];

  const showcaseDeliveries = mode === 'phase3_crew'
    ? [
        {
          id: 'qa_del_1',
          hardwareId: 'hw_rack_1u' as const,
          targetRackId: 'qa_r4',
          status: 'DELIVERED_AT_DOOR' as const,
          orderedAtTick: 405,
          totalDeliveryTicks: 4,
          remainingTicks: 0,
          remainingInstallTicks: 3,
          totalInstallTicks: 3,
          deliveredAtTick: 409,
        },
      ]
    : [];

  const finalRoomTemp = isPhase3Thermal
    ? 31.8
    : isPhase3Blackout
      ? 28.4
      : isEra3
        ? 22.8
        : 23.4;

  return {
    ...base,
    tick: isEra3 ? 1280 : 420,
    currentEra: isEra3 || isPhase3Thermal ? 3 : 2,
    status: 'paused',
    speed: 0,
    money: isEra3 ? 612400 : 248550,
    totalPowerWatts: isEra3 ? 5420 : 2840,
    maxPowerWatts: isEra3 ? 18000 : 9000,
    racks,
    hardware,
    crew: {
      ...base.crew,
      members: hiredCrewMembers,
    },
    pendingDeliveries: showcaseDeliveries,
    activeIncidents: showcaseIncidents,
    hasColdAisleContainment: true,
    room: {
      ...base.room,
      roomTier: isEra3 || isPhase3Thermal ? 3 : 2,
      roomExpansionLevel: isEra3 || isPhase3Thermal ? 2 : 1,
      unlockedWings:
        isEra3 || isPhase3Thermal
          ? ['wing_core', 'wing_east', 'wing_south']
          : ['wing_core', 'wing_east'],
      temperatureC: finalRoomTemp,
      totalPowerWatts: isEra3 ? 5420 : 2840,
      contractedGridWatts: isEra3 ? 18000 : 9000,
      powerZoneUnlocked: true,
      hasColdAisleContainment: true,
      isBreakerTripped: isPhase3Blackout,
      upsBatteryPercent: isPhase3Blackout ? 82 : base.room.upsBatteryPercent,
      upsDischargingWatts: isPhase3Blackout ? 1850 : 0,
    },
    financialCrisis: {
      ...base.financialCrisis,
      active: false,
    },
    onboarding: {
      completed: true,
      skipped: false,
      currentStepId: null,
      completedStepIds: base.onboarding.completedStepIds,
    },
    offlineHandover: {
      ...base.offlineHandover,
      pendingReport: null,
    },
    okrs:
      base.okrs.activeOkr !== null && mode.startsWith('phase4_')
        ? {
            ...base.okrs,
            activeOkr: {
              ...base.okrs.activeOkr,
              progress: Math.max(
                1,
                Math.round(base.okrs.activeOkr.target * 0.65),
              ),
              completed: false,
            },
          }
        : base.okrs,
    worldEventHistory:
      mode === 'phase4_news'
        ? [
            {
              id: 'evt_oil_roundabout',
              headline: 'Subasta eléctrica récord en horario valle',
              subheadline: 'Excedente solar reduce tarifas industriales.',
              illustrationKey: 'oil_roundabout',
              startedAtTick: 320,
              endedAtTick: 380,
              totalTicks: 60,
              electricityMultiplier: 0.75,
              hardwarePriceMultiplier: 1.0,
              trafficMultiplier: 1.0,
            },
            {
              id: 'evt_ai_bubble_pop',
              headline: 'Estalla la burbuja de startups IA',
              subheadline: 'Liquidación masiva de chasis y racks.',
              illustrationKey: 'ai_bubble_sale',
              startedAtTick: 260,
              endedAtTick: 320,
              totalTicks: 60,
              electricityMultiplier: 1.0,
              hardwarePriceMultiplier: 0.85,
              trafficMultiplier: 1.0,
            },
          ]
        : base.worldEventHistory,
    postmortems: {
      ...base.postmortems,
      pending: null,
    },
  };
}
