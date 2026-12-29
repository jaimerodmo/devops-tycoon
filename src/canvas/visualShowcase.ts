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
  | 'phase4_news';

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
      raw === 'phase4_news'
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
    totalU: 5,
    usedU,
    freeU: Math.max(0, 5 - usedU),
    torCapacityU: 1,
    torUsedU,
    torFreeU: 1 - torUsedU,
    torSwitchId,
    hasOperationalTor: torSwitchId !== null,
    payloadCapacityU: 4,
    payloadUsedU,
    payloadFreeU: Math.max(0, 4 - payloadUsedU),
    installedHardwareIds,
    purchasedAtTick: 10,
    ecoModeActive,
  };
}

/**
 * Builds a complete, deterministic GameState showcasing Phase 2 pixel-art hardware,
 * state variants (ON / OFF / OC1 / OC2 / FAULT / BATTERY), cooling, yellow industrial
 * generators, cold aisle containment, and the DevOps Office — without touching saves.
 */
export function buildVisualShowcaseState(mode: VisualShowcaseMode): GameState {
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
