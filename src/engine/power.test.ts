import { describe, expect, it } from 'vitest';
import {
  GRID_TIERS,
  GRID_TIERS_BY_ID,
  HARDWARE_BY_ID,
  POWER_CONFIG,
  RACK_CABINETS_BY_ID,
} from '../data/index.ts';
import {
  applyAction,
  computeThermalPue,
  createInitialState,
  getElectricityTariffForTick,
  stepTick,
} from './index.ts';
import type { GameState, HardwareInstance } from './index.ts';

const QUIET_RNG = () => 0.9999;

function makeServer(
  id: string,
  hardwareId: 'hw_rack_1u' | 'hw_rack_2u_ent' | 'hw_tower_recycled',
  rackId: string | null,
  overrides?: Partial<HardwareInstance>,
): HardwareInstance {
  const spec = HARDWARE_BY_ID[hardwareId];
  const diskGb = spec.specs.kind === 'compute' ? spec.specs.diskGb : 0;
  const baseDisk = spec.specs.kind === 'compute' ? spec.specs.baseDiskUsedRatio : 0;
  return {
    id,
    hardwareId,
    category: 'compute',
    rackId,
    hostname: `srv-${id}`,
    status: 'ONLINE',
    purchasedAtTick: 0,
    installedAtTick: 0,
    uptimeTicks: 0,
    diskUsedGb: diskGb * baseDisk,
    diskUsedRatio: baseDisk,
    ramUsedRatio: 0.2,
    memoryLeakRatio: 0,
    cpuLoadRatio: 0,
    effectiveRps: 0,
    servedRps: 0,
    dropped503Rps: 0,
    rebootRemainingTicks: 0,
    diskWarningLogged: false,
    ramWarningLogged: false,
    maintenanceCooldownRemaining: 0,
    maintenanceBoostRemainingTicks: 0,
    batteryWh: 0,
    batteryChargeRatio: 0,
    filterHealth: 0,
    turboMode: false,
    isPoweredOn: true,
    overclockTier: 0,
    powerToggleCooldownRemaining: 0,
    ...overrides,
  };
}

function makeUps(
  id: string,
  hardwareId: 'hw_ups_basic' | 'hw_ups_floor',
  rackId: string | null,
  batteryWh?: number,
): HardwareInstance {
  const spec = HARDWARE_BY_ID[hardwareId];
  const capWh = spec.specs.kind === 'power' ? spec.specs.batteryCapacityWh : 0;
  const currentWh = batteryWh ?? capWh;
  return {
    id,
    hardwareId,
    category: 'power',
    rackId,
    hostname: `ups-${id}`,
    status: 'ONLINE',
    purchasedAtTick: 0,
    installedAtTick: 0,
    uptimeTicks: 0,
    diskUsedGb: 0,
    diskUsedRatio: 0,
    ramUsedRatio: 0,
    memoryLeakRatio: 0,
    cpuLoadRatio: 0,
    effectiveRps: 0,
    servedRps: 0,
    dropped503Rps: 0,
    rebootRemainingTicks: 0,
    diskWarningLogged: false,
    ramWarningLogged: false,
    maintenanceCooldownRemaining: 0,
    maintenanceBoostRemainingTicks: 0,
    batteryWh: currentWh,
    batteryChargeRatio: capWh > 0 ? currentWh / capWh : 0,
    filterHealth: 0,
    turboMode: false,
    isPoweredOn: true,
    overclockTier: 0,
    powerToggleCooldownRemaining: 0,
  };
}

function makeOverloadedRoom(params: {
  readonly serverCount?: number;
  readonly upsUnits?: readonly HardwareInstance[];
  readonly contractedGridWatts?: number;
}): GameState {
  const base = createInitialState({ initialBudget: 50000 });
  const rack = base.racks[0];
  const fw = base.hardware.find((h) => h.hardwareId === 'hw_firewall_edge')!;
  const tor = {
    ...base.hardware.find((h) => h.hardwareId === 'hw_switch_basic')!,
    hardwareId: 'hw_switch_gigabit' as const,
  };
  const acSpec = HARDWARE_BY_ID.hw_cooling_ac_basic;
  // Two A/C units keep temperature cool at 22°C (PUE 1.15) while adding 900W base load
  const acUnits: HardwareInstance[] = [1, 2].map((n) => ({
    id: `ac_${n}`,
    hardwareId: 'hw_cooling_ac_basic',
    category: 'cooling',
    rackId: null,
    hostname: `ac-${n}`,
    status: 'ONLINE',
    purchasedAtTick: 0,
    installedAtTick: 0,
    uptimeTicks: 0,
    diskUsedGb: 0,
    diskUsedRatio: 0,
    ramUsedRatio: 0,
    memoryLeakRatio: 0,
    cpuLoadRatio: 0,
    effectiveRps: 0,
    servedRps: 0,
    dropped503Rps: 0,
    rebootRemainingTicks: 0,
    diskWarningLogged: false,
    ramWarningLogged: false,
    maintenanceCooldownRemaining: 0,
    maintenanceBoostRemainingTicks: 0,
    batteryWh: 0,
    batteryChargeRatio: 0,
    filterHealth: 100,
    turboMode: false,
    isPoweredOn: true,
    overclockTier: 0,
    powerToggleCooldownRemaining: 0,
  }));
  const count = params.serverCount ?? 14;
  // Standalone high-load 2U servers at tick 500 (~320+ RPS demand) to exceed 3500W reliably
  const servers: HardwareInstance[] = Array.from({ length: count }, (_, idx) =>
    makeServer(`ov_${idx}`, 'hw_rack_2u_ent', null),
  );
  // Ensure A/C spec is referenced
  expect(acSpec.powerDrawWatts).toBe(450);

  return {
    ...base,
    tick: 500,
    racks: [rack],
    hardware: [fw, tor, ...acUnits, ...servers, ...(params.upsUnits ?? [])],
    room: {
      ...base.room,
      contractedGridWatts: params.contractedGridWatts ?? 3500,
      maxPowerWatts: params.contractedGridWatts ?? 3500,
      temperatureC: 22.0,
    },
    research: {
      ...base.research,
      completedTechIds: ['tech_bash_logrotate', 'tech_enterprise_hardware'],
    },
  };
}

describe('Strategic electrical system (rescaled power, dynamic load, Eco Mode, PUE, UPS, breaker, grid tiers, tariffs)', () => {
  it('scales server consumption dynamically between idleWatts (25%) at 0 RPS and maxWatts (100%) at full RPS', () => {
    const base = createInitialState({ initialBudget: 10000 });
    expect(base.room.contractedGridWatts).toBe(3500);
    expect(base.maxPowerWatts).toBe(3500);

    const srv1u = HARDWARE_BY_ID.hw_rack_1u;
    expect(srv1u.powerDrawWatts).toBe(160);
    expect(srv1u.idlePowerDrawWatts).toBe(40);
    expect(srv1u.idlePowerDrawWatts / srv1u.powerDrawWatts).toBeCloseTo(0.25, 6);

    // 0 RPS scenario: server mounted in a rack without operational ToR gets 0 RPS -> idleWatts (64W)
    const noTrafficState = stepTick(
      {
        ...base,
        hardware: base.hardware.map((u) =>
          u.hardwareId === 'hw_switch_basic'
            ? { ...u, status: 'OFFLINE_MANUAL' as const }
            : u,
        ),
      },
      QUIET_RNG,
    );
    const idleServer = noTrafficState.hardware.find(
      (h) => h.hardwareId === 'hw_rack_1u',
    )!;
    expect(idleServer.servedRps).toBe(0);
    expect(idleServer.cpuLoadRatio).toBe(0);
    const expectedIdleBaseWatts =
      RACK_CABINETS_BY_ID.hw_rack_cabinet_5u.powerDrawWatts +
      HARDWARE_BY_ID.hw_firewall_edge.powerDrawWatts +
      srv1u.idlePowerDrawWatts;
    expect(noTrafficState.room.itAndCoolingWatts).toBeCloseTo(
      expectedIdleBaseWatts,
      6,
    );

    // Full RPS scenario (tick 600 -> > 250 RPS incoming on single 80 RPS 1U server -> 100% CPU load -> 160W)
    const fullLoadState = stepTick(
      {
        ...base,
        tick: 600,
        room: { ...base.room, temperatureC: 22.0 },
      },
      QUIET_RNG,
    );
    const loadedServer = fullLoadState.hardware.find(
      (h) => h.hardwareId === 'hw_rack_1u',
    )!;
    expect(loadedServer.cpuLoadRatio).toBeCloseTo(1.0, 6);
    const expectedPeakBaseWatts =
      RACK_CABINETS_BY_ID.hw_rack_cabinet_5u.powerDrawWatts +
      HARDWARE_BY_ID.hw_firewall_edge.powerDrawWatts +
      HARDWARE_BY_ID.hw_switch_basic.powerDrawWatts +
      srv1u.powerDrawWatts;
    expect(fullLoadState.room.itAndCoolingWatts).toBeCloseTo(
      expectedPeakBaseWatts,
      6,
    );
    expect(fullLoadState.room.itAndCoolingWatts).toBeGreaterThan(
      noTrafficState.room.itAndCoolingWatts,
    );
  });

  it('applies TOGGLE_ECO_MODE (-30% server power, -25% max RPS) both globally and per-rack', () => {
    // Saturated single 1U server (80 RPS nominal, 160W peak) at tick 600
    const base = {
      ...createInitialState({ initialBudget: 10000 }),
      tick: 600,
      room: { ...createInitialState().room, temperatureC: 22.0 },
    };

    const normalStep = stepTick(base, () => 0.5);
    const ecoEnabled = applyAction(base, { type: 'TOGGLE_ECO_MODE' });
    expect(ecoEnabled.lastActionResult?.accepted).toBe(true);
    expect(ecoEnabled.room.ecoModeActive).toBe(true);

    const ecoStep = stepTick(ecoEnabled, () => 0.5);

    const normalSrv = normalStep.hardware.find((h) => h.hardwareId === 'hw_rack_1u')!;
    const ecoSrv = ecoStep.hardware.find((h) => h.hardwareId === 'hw_rack_1u')!;

    // -25% max RPS capacity: 80 -> 60 RPS
    expect(normalSrv.effectiveRps).toBeCloseTo(80, 6);
    expect(ecoSrv.effectiveRps).toBeCloseTo(80 * 0.75, 6);

    // -30% server watts at full load: 160W -> 112W (48W IT savings)
    expect(normalStep.room.itAndCoolingWatts - ecoStep.room.itAndCoolingWatts).toBeCloseTo(
      HARDWARE_BY_ID.hw_rack_1u.powerDrawWatts * 0.3,
      6,
    );

    // Per-rack Eco Mode: toggle only rack_2 while rack_1 stays at 100%
    let twoRack = createInitialState({ initialBudget: 20000 });
    twoRack = applyAction(twoRack, { type: 'BUY_RACK_CABINET' });
    const rack1Id = twoRack.racks[0].id;
    const rack2Id = twoRack.racks[1].id;
    const torTemplate = twoRack.hardware.find((h) => h.hardwareId === 'hw_switch_basic')!;
    const twoRackReady: GameState = {
      ...twoRack,
      tick: 600,
      hardware: [
        ...twoRack.hardware,
        { ...torTemplate, id: 'tor_2', rackId: rack2Id, hostname: 'tor-fe-02' },
        makeServer('r2_1u', 'hw_rack_1u', rack2Id),
      ],
    };
    const rack2Eco = applyAction(twoRackReady, {
      type: 'TOGGLE_ECO_MODE',
      rackId: rack2Id,
    });
    expect(rack2Eco.lastActionResult?.accepted).toBe(true);
    expect(rack2Eco.room.ecoModeActive).toBe(false);
    expect(rack2Eco.racks.find((r) => r.id === rack1Id)?.ecoModeActive).toBe(false);
    expect(rack2Eco.racks.find((r) => r.id === rack2Id)?.ecoModeActive).toBe(true);

    const steppedRackEco = stepTick(rack2Eco, () => 0.5);
    const srvInRack1 = steppedRackEco.hardware.find(
      (h) => h.category === 'compute' && h.rackId === rack1Id,
    )!;
    const srvInRack2 = steppedRackEco.hardware.find(
      (h) => h.category === 'compute' && h.rackId === rack2Id,
    )!;
    expect(srvInRack1.effectiveRps).toBeCloseTo(80, 6);
    expect(srvInRack2.effectiveRps).toBeCloseTo(60, 6);
  });

  it('couples room temperature to total facility watts via dynamic thermal PUE (1.15 <= 24°C to 1.50 >= 34°C)', () => {
    expect(computeThermalPue(20)).toBeCloseTo(1.15, 6);
    expect(computeThermalPue(24)).toBeCloseTo(1.15, 6);
    expect(computeThermalPue(29)).toBeCloseTo(1.325, 6);
    expect(computeThermalPue(34)).toBeCloseTo(1.5, 6);
    expect(computeThermalPue(42)).toBeCloseTo(1.5, 6);

    const base = createInitialState({ initialBudget: 10000 });
    const coolStep = stepTick(
      { ...base, room: { ...base.room, temperatureC: 22.0 } },
      QUIET_RNG,
    );
    const hotStep = stepTick(
      { ...base, room: { ...base.room, temperatureC: 35.0 } },
      QUIET_RNG,
    );

    expect(coolStep.room.pue).toBeCloseTo(1.15, 6);
    expect(hotStep.room.pue).toBeCloseTo(1.5, 6);
    expect(coolStep.room.currentPowerWatts).toBeCloseTo(
      coolStep.room.itAndCoolingWatts * coolStep.room.pue,
      6,
    );
    expect(hotStep.room.currentPowerWatts).toBeCloseTo(
      hotStep.room.itAndCoolingWatts * hotStep.room.pue,
      6,
    );
    // Hot room draws significantly more total watts and pays higher variable electricity cost
    expect(hotStep.room.currentPowerWatts).toBeGreaterThan(
      coolStep.room.currentPowerWatts * 1.25,
    );
    expect(hotStep.economy.lastTickVariableElectricity).toBeGreaterThan(
      coolStep.economy.lastTickVariableElectricity * 1.25,
    );
  });

  it('discharges Rack and Floor UPS batteries for Peak Shaving & micro-outages and recharges them when grid headroom returns', () => {
    // 1. Peak Shaving during overload (> 3500W) with a Rack UPS (1000 Wh / 2000 W max discharge)
    const rackUps = makeUps('ups_rack_1', 'hw_ups_basic', null);
    let state = makeOverloadedRoom({
      serverCount: 33,
      upsUnits: [rackUps],
      contractedGridWatts: 3500,
    });

    // Run 6 ticks (longer than 4-tick breaker trip delay) — UPS absorbs peak so breaker NEVER trips!
    for (let i = 0; i < 6; i++) {
      state = stepTick(state, QUIET_RNG);
      expect(state.room.isBreakerTripped).toBe(false);
      expect(state.room.overloadTicks).toBe(0);
      expect(state.room.currentPowerWatts).toBeGreaterThan(3500);
      expect(state.room.upsDischargingWatts).toBeGreaterThan(0);
      expect(state.room.gridPowerDrawWatts).toBeCloseTo(3500, 4);
    }

    const upsAfterPeak = state.hardware.find((u) => u.id === 'ups_rack_1')!;
    expect(upsAfterPeak.batteryWh).toBeLessThan(1000);
    expect(upsAfterPeak.batteryChargeRatio).toBeLessThan(1.0);
    expect(state.room.upsBatteryPercent).toBeLessThan(100);

    // 2. Shed load (Eco Mode + power off 10 excess servers) to drop totalWatts below 3500W -> UPS recharges gradually without exceeding grid limit
    state = applyAction(state, { type: 'TOGGLE_ECO_MODE' });
    for (let idx = 0; idx < 10; idx++) {
      state = applyAction(state, {
        type: 'TOGGLE_HARDWARE_POWER',
        instanceId: `ov_${idx}`,
      });
    }
    const whBeforeCharge = state.hardware.find((u) => u.id === 'ups_rack_1')!.batteryWh;

    for (let i = 0; i < 5; i++) {
      state = stepTick(state, QUIET_RNG);
      expect(state.room.currentPowerWatts).toBeLessThan(3500);
      expect(state.room.upsChargingWatts).toBeGreaterThan(0);
      expect(state.room.gridPowerDrawWatts).toBeLessThanOrEqual(3500 + 1e-6);
    }

    const whAfterCharge = state.hardware.find((u) => u.id === 'ups_rack_1')!.batteryWh;
    expect(whAfterCharge).toBeGreaterThan(whBeforeCharge);

    // 3. Micro-outage ride-through with Floor UPS (3000 Wh / 4000 W max discharge): zero blackout!
    const floorUps = makeUps('ups_floor_1', 'hw_ups_floor', null);
    let microOutageProtected: GameState = {
      ...createInitialState({ initialBudget: 10000 }),
      hardware: [...createInitialState().hardware, floorUps],
      room: {
        ...createInitialState().room,
        gridOutageRemainingTicks: 3,
      },
    };
    for (let i = 0; i < 3; i++) {
      microOutageProtected = stepTick(microOutageProtected, QUIET_RNG);
      expect(microOutageProtected.room.isBreakerTripped).toBe(false);
      expect(microOutageProtected.room.upsDischargingWatts).toBeGreaterThan(0);
      expect(microOutageProtected.room.gridPowerDrawWatts).toBeCloseTo(0, 6);
      expect(microOutageProtected.traffic.tickAvailability).toBeCloseTo(1.0, 6);
    }
    expect(
      microOutageProtected.hardware.find((u) => u.id === 'ups_floor_1')!.batteryWh,
    ).toBeLessThan(3000);

    // 4. Micro-outage WITHOUT UPS -> immediate blackout (breaker tripped)
    const microOutageUnprotected = stepTick(
      {
        ...createInitialState({ initialBudget: 10000 }),
        room: {
          ...createInitialState().room,
          gridOutageRemainingTicks: 2,
        },
      },
      QUIET_RNG,
    );
    expect(microOutageUnprotected.room.isBreakerTripped).toBe(true);
  });

  it('runs overload countdown, trips electrical breaker (dropping SLA), and recovers via Eco Mode + RESET_BREAKER', () => {
    let state = makeOverloadedRoom({
      serverCount: 28,
      upsUnits: [],
      contractedGridWatts: 3500,
    });

    // Rejects RESET_BREAKER when breaker is not tripped
    const prematureReset = applyAction(state, { type: 'RESET_BREAKER' });
    expect(prematureReset.lastActionResult?.accepted).toBe(false);

    // Ticks 1..3: overload countdown ticks down (4 -> 3 -> 2 -> 1), breaker not yet tripped
    for (let t = 1; t < POWER_CONFIG.breakerTripDelayTicks; t++) {
      state = stepTick(state, QUIET_RNG);
      expect(state.room.isBreakerTripped).toBe(false);
      expect(state.room.powerOverloadActive).toBe(true);
      expect(state.room.overloadTicks).toBe(t);
      expect(state.room.overloadCountdownTicks).toBe(
        POWER_CONFIG.breakerTripDelayTicks - t,
      );
    }

    // Tick 4: breaker trips!
    state = stepTick(state, QUIET_RNG);
    expect(state.room.isBreakerTripped).toBe(true);
    expect(state.room.currentPowerWatts).toBe(0);
    expect(
      state.hardware
        .filter((h) => h.category === 'compute')
        .every((h) => h.status === 'POWER_OUTAGE'),
    ).toBe(true);

    // Next tick while tripped: servers offline -> 0 RPS served, SLA drops, variable electricity = 0, fixed fee still paid
    const blackoutTick = stepTick(state, QUIET_RNG);
    expect(blackoutTick.traffic.servedRps).toBe(0);
    expect(blackoutTick.traffic.tickAvailability).toBe(0);
    expect(blackoutTick.sla.rollingSla).toBeLessThan(1.0);
    expect(blackoutTick.economy.lastTickVariableElectricity).toBe(0);
    expect(blackoutTick.economy.lastTickGridFixedCost).toBeCloseTo(
      GRID_TIERS_BY_ID.grid_tier_1_mono.gridFixedCostPerTick,
      6,
    );

    // Shed load via Eco Mode + powering off 10 excess servers, then reset breaker -> remaining servers come back online and serve traffic!
    let recovered = applyAction(blackoutTick, { type: 'TOGGLE_ECO_MODE' });
    expect(recovered.lastActionResult?.accepted).toBe(true);
    for (let idx = 0; idx < 10; idx++) {
      recovered = applyAction(recovered, {
        type: 'TOGGLE_HARDWARE_POWER',
        instanceId: `ov_${idx}`,
      });
      expect(recovered.lastActionResult?.accepted).toBe(true);
    }
    recovered = applyAction(recovered, { type: 'RESET_BREAKER' });
    expect(recovered.lastActionResult?.accepted).toBe(true);
    expect(recovered.room.isBreakerTripped).toBe(false);
    expect(recovered.room.overloadTicks).toBe(0);
    expect(
      recovered.hardware
        .filter((h) => h.category === 'compute' && h.status !== 'OFFLINE_MANUAL')
        .every((h) => h.status === 'ONLINE'),
    ).toBe(true);

    recovered = stepTick(recovered, QUIET_RNG);
    expect(recovered.room.isBreakerTripped).toBe(false);
    expect(recovered.room.currentPowerWatts).toBeLessThanOrEqual(3500);
    expect(recovered.traffic.servedRps).toBeGreaterThan(0);
    expect(recovered.traffic.tickAvailability).toBeGreaterThan(0.95);
  });

  it('supports UPGRADE_GRID_TIER (increasing contractedGridWatts and gridFixedCostPerTick) and periodic Valley/Flat/Peak tariff cycle', () => {
    let state = createInitialState({ initialBudget: 20000 });
    expect(state.room.gridTierId).toBe('grid_tier_1_mono');
    expect(state.room.contractedGridWatts).toBe(3500);
    expect(state.room.gridFixedCostPerTick).toBe(
      GRID_TIERS_BY_ID.grid_tier_1_mono.gridFixedCostPerTick,
    );

    // Upgrade through all remaining grid tiers sequentially
    for (let i = 1; i < GRID_TIERS.length; i++) {
      const prevFixed = state.room.gridFixedCostPerTick;
      const prevWatts = state.room.contractedGridWatts;
      const prevMoney = state.money;
      const expectedTier = GRID_TIERS[i];

      state = applyAction(state, { type: 'UPGRADE_GRID_TIER' });
      expect(state.lastActionResult?.accepted).toBe(true);
      expect(state.room.gridTierId).toBe(expectedTier.id);
      expect(state.room.contractedGridWatts).toBe(expectedTier.contractedGridWatts);
      expect(state.maxPowerWatts).toBe(expectedTier.contractedGridWatts);
      expect(state.room.contractedGridWatts).toBeGreaterThan(prevWatts);
      expect(state.room.gridFixedCostPerTick).toBe(expectedTier.gridFixedCostPerTick);
      expect(state.room.gridFixedCostPerTick).toBeGreaterThan(prevFixed);
      expect(state.money).toBeCloseTo(prevMoney - expectedTier.upgradeCost, 6);
    }

    // Cannot upgrade past maximum tier
    const overMax = applyAction(state, { type: 'UPGRADE_GRID_TIER' });
    expect(overMax.lastActionResult?.accepted).toBe(false);

    // Verify periodic 120-tick tariff schedule: FLAT (1.0x), PEAK (2.3x), VALLEY (0.8x)
    expect(getElectricityTariffForTick(0).period).toBe('TARIFF_FLAT');
    expect(getElectricityTariffForTick(0).multiplier).toBe(1.0);
    expect(getElectricityTariffForTick(35).period).toBe('TARIFF_PEAK');
    expect(getElectricityTariffForTick(35).multiplier).toBe(2.3);
    expect(getElectricityTariffForTick(65).period).toBe('TARIFF_FLAT');
    expect(getElectricityTariffForTick(65).multiplier).toBe(1.0);
    expect(getElectricityTariffForTick(100).period).toBe('TARIFF_VALLEY');
    expect(getElectricityTariffForTick(100).multiplier).toBe(0.8);
    // Wraps periodically after 120 ticks
    expect(getElectricityTariffForTick(155).period).toBe('TARIFF_PEAK');
    expect(getElectricityTariffForTick(220).period).toBe('TARIFF_VALLEY');

    // Verify variable electricity cost in stepTick scales directly with Valley (0.8x) vs Peak (2.3x)
    const staticBase: GameState = {
      ...createInitialState({ initialBudget: 10000 }),
      // Turn off compute server so power draw is identical constant Watts across ticks
      hardware: createInitialState().hardware.map((u) =>
        u.category === 'compute' ? { ...u, status: 'OFFLINE_MANUAL' as const } : u,
      ),
    };
    const flatStep = stepTick({ ...staticBase, tick: 5 }, QUIET_RNG); // tick 6 -> FLAT (1.0x)
    const peakStep = stepTick({ ...staticBase, tick: 35 }, QUIET_RNG); // tick 36 -> PEAK (2.3x)
    const valleyStep = stepTick({ ...staticBase, tick: 95 }, QUIET_RNG); // tick 96 -> VALLEY (0.8x)

    expect(flatStep.room.tariffPeriod).toBe('TARIFF_FLAT');
    expect(peakStep.room.tariffPeriod).toBe('TARIFF_PEAK');
    expect(valleyStep.room.tariffPeriod).toBe('TARIFF_VALLEY');
    expect(flatStep.room.currentPowerWatts).toBeCloseTo(
      peakStep.room.currentPowerWatts,
      6,
    );
    expect(peakStep.economy.lastTickVariableElectricity).toBeCloseTo(
      flatStep.economy.lastTickVariableElectricity * 2.3,
      6,
    );
    expect(valleyStep.economy.lastTickVariableElectricity).toBeCloseTo(
      flatStep.economy.lastTickVariableElectricity * 0.8,
      6,
    );
  });

  it('powers off individual servers to 0W via TOGGLE_SERVER_POWER (2-tick cooldown), redistributes load to ON servers, and blocks new incidents while OFF', () => {
    let state = createInitialState({ initialBudget: 10000 });
    const rackId = state.racks[0].id;
    const srv1 = state.hardware.find((h) => h.hardwareId === 'hw_rack_1u')!;
    const srv2 = makeServer('hw_srv_2', 'hw_rack_1u', rackId);

    state = {
      ...state,
      tick: 100, // ~50+ RPS demand -> split evenly between 2x 1U servers
      hardware: [...state.hardware, srv2],
    };

    // Baseline with both servers ON
    const bothOn = stepTick(state, QUIET_RNG);
    const onSrv1 = bothOn.hardware.find((h) => h.id === srv1.id)!;
    const onSrv2 = bothOn.hardware.find((h) => h.id === srv2.id)!;
    expect(onSrv1.isPoweredOn).toBe(true);
    expect(onSrv2.isPoweredOn).toBe(true);
    expect(onSrv1.servedRps).toBeCloseTo(onSrv2.servedRps, 6);
    expect(onSrv1.cpuLoadRatio).toBeLessThan(0.6);

    // Toggle srv2 OFF via TOGGLE_SERVER_POWER
    let afterOff = applyAction(bothOn, {
      type: 'TOGGLE_SERVER_POWER',
      nodeId: srv2.id,
    });
    expect(afterOff.lastActionResult?.accepted).toBe(true);
    const toggledOffSrv2 = afterOff.hardware.find((h) => h.id === srv2.id)!;
    expect(toggledOffSrv2.isPoweredOn).toBe(false);
    expect(toggledOffSrv2.status).toBe('OFFLINE_MANUAL');
    expect(toggledOffSrv2.powerToggleCooldownRemaining).toBe(2);

    // Cooldown of 2 ticks blocks immediate re-toggle on same tick and after 1 tick
    const blockedImmediate = applyAction(afterOff, {
      type: 'TOGGLE_SERVER_POWER',
      nodeId: srv2.id,
    });
    expect(blockedImmediate.lastActionResult?.accepted).toBe(false);

    // Step 1 tick: traffic redistributes 100% onto srv1, raising its load & power; srv2 draws 0W & 0 RPS
    let tick1 = stepTick(afterOff, QUIET_RNG);
    const srv1AfterRedist = tick1.hardware.find((h) => h.id === srv1.id)!;
    const srv2AfterRedist = tick1.hardware.find((h) => h.id === srv2.id)!;
    expect(srv2AfterRedist.servedRps).toBe(0);
    expect(srv2AfterRedist.effectiveRps).toBe(0);
    expect(srv2AfterRedist.cpuLoadRatio).toBe(0);
    expect(srv2AfterRedist.powerToggleCooldownRemaining).toBe(1);
    expect(srv1AfterRedist.servedRps).toBeCloseTo(tick1.traffic.incomingRps, 4);
    expect(srv1AfterRedist.cpuLoadRatio).toBeGreaterThan(onSrv1.cpuLoadRatio * 1.5);

    // Verify srv2 draws exactly 0W (room IT watts equals infra + srv1 dynamic watts only)
    const srv1Spec = HARDWARE_BY_ID.hw_rack_1u;
    const expectedSrv1Watts =
      srv1Spec.powerDrawWatts *
      (POWER_CONFIG.serverIdlePowerRatio +
        (1 - POWER_CONFIG.serverIdlePowerRatio) * srv1AfterRedist.cpuLoadRatio);
    const expectedInfraWatts =
      RACK_CABINETS_BY_ID.hw_rack_cabinet_5u.powerDrawWatts +
      HARDWARE_BY_ID.hw_firewall_edge.powerDrawWatts +
      HARDWARE_BY_ID.hw_switch_basic.powerDrawWatts;
    expect(tick1.room.itAndCoolingWatts).toBeCloseTo(
      expectedInfraWatts + expectedSrv1Watts,
      5,
    );

    // Still in cooldown after 1 tick
    const blockedAfter1Tick = applyAction(tick1, {
      type: 'TOGGLE_SERVER_POWER',
      nodeId: srv2.id,
    });
    expect(blockedAfter1Tick.lastActionResult?.accepted).toBe(false);

    // Powered-off server MUST NOT trigger new incidents even with full disk/RAM and ALWAYS_RNG (0.0)
    const alwaysTriggerRng = () => 0.0;
    const armedOffState: GameState = {
      ...tick1,
      globalIncidentCooldownTicks: 0,
      hardware: tick1.hardware.map((u) =>
        u.id === srv2.id
          ? {
              ...u,
              diskUsedGb: 500,
              diskUsedRatio: 1.0,
              ramUsedRatio: 1.0,
              uptimeTicks: 300,
            }
          : u,
      ),
    };
    const tick2 = stepTick(armedOffState, alwaysTriggerRng);
    expect(
      tick2.activeIncidents.some((inc) => inc.targetHardwareId === srv2.id),
    ).toBe(false);
    expect(
      tick2.hardware.find((h) => h.id === srv2.id)?.powerToggleCooldownRemaining,
    ).toBe(0);

    // After 2 ticks, cooldown expires and srv2 can be powered back ON
    const backOn = applyAction(tick2, {
      type: 'TOGGLE_SERVER_POWER',
      nodeId: srv2.id,
    });
    expect(backOn.lastActionResult?.accepted).toBe(true);
    expect(backOn.hardware.find((h) => h.id === srv2.id)?.isPoweredOn).toBe(
      true,
    );
  });

  it('allows underprovisioning (installedMaxWatts > contractedGridWatts): stable at medium load, overloads at 100% load', () => {
    let state = createInitialState({ initialBudget: 50000 });
    const fw = state.hardware.find((h) => h.hardwareId === 'hw_firewall_edge')!;
    const tor = {
      ...state.hardware.find((h) => h.hardwareId === 'hw_switch_basic')!,
      hardwareId: 'hw_switch_gigabit' as const,
    };

    // Install 20x 1U servers (20 * 160W = 3200W IT + 140W infra = 3340W IT; with PUE 1.15 -> 3841W > 3500W grid!)
    // Total compute capacity = 1600 RPS. OverprovisionRatio = 3841 / 3500 = 1.0974 > 1.0.
    const twentyServers = Array.from({ length: 20 }, (_, idx) =>
      makeServer(`op_${idx}`, 'hw_rack_1u', null),
    );

    // Verify buying/installing hardware is allowed even when installedMaxWatts > contractedGridWatts
    state = {
      ...state,
      tick: 300, // ~165 RPS incoming demand (~10% CPU load)
      room: {
        ...state.room,
        contractedGridWatts: 3500,
        maxPowerWatts: 3500,
        temperatureC: 22.0,
      },
      hardware: [fw, tor, ...twentyServers],
    };

    // Medium/low load (~10%): stable despite overprovisionRatio > 1.0
    const lowLoadTick = stepTick(state, QUIET_RNG);
    expect(lowLoadTick.room.installedMaxWatts).toBeGreaterThan(3500);
    expect(lowLoadTick.room.overprovisionRatio).toBeGreaterThan(1.0);
    expect(lowLoadTick.room.currentPowerWatts).toBeLessThan(3500);
    expect(lowLoadTick.room.powerOverloadActive).toBe(false);
    expect(lowLoadTick.room.isBreakerTripped).toBe(false);

    // Also test ~40% load (1600 RPS capacity, ~440+ RPS incoming at high tick + viral spike -> ~30-50% load):
    // 20 * (40 + 120 * 0.4) = 1760W + 140W = 1900W * 1.15 = 2185W < 3500W -> STILL stable!
    const midLoadSpike = {
      id: 'inc_mid_spike',
      incidentId: 'inc_traffic_spike' as const,
      targetHardwareId: null,
      startedAtTick: 650,
      remainingTicks: 10,
      trafficMultiplier: 1.6,
      availabilitySum: 0,
      availabilitySamples: 0,
      watchdogTriggered: false,
      rootCause: null,
      isPowerOff: false,
      discoveredClues: [] as const,
      symptomText: 'Pico de tráfico entrante',
    };
    const midLoadTick = stepTick(
      {
        ...state,
        tick: 650,
        activeIncidents: [midLoadSpike],
        hardware: [
          ...state.hardware,
          { ...fw, id: 'fw_2', hostname: 'fw-edge-02' },
        ],
      },
      QUIET_RNG,
    );
    expect(midLoadTick.room.overprovisionRatio).toBeGreaterThan(1.0);
    expect(midLoadTick.room.currentPowerWatts).toBeLessThan(3500);
    expect(midLoadTick.room.powerOverloadActive).toBe(false);

    // 100% load: huge viral spike saturates all 20 servers (1600 RPS) -> 3841W > 3500W -> OVERLOAD!
    const fullLoadSpike = {
      ...midLoadSpike,
      trafficMultiplier: 5.0,
    };
    const fullLoadTick = stepTick(
      {
        ...state,
        tick: 700,
        activeIncidents: [fullLoadSpike],
        hardware: [
          ...state.hardware,
          { ...fw, id: 'fw_2', hostname: 'fw-edge-02' },
          { ...fw, id: 'fw_3', hostname: 'fw-edge-03' },
          { ...fw, id: 'fw_4', hostname: 'fw-edge-04' },
        ],
      },
      QUIET_RNG,
    );
    const avgLoad =
      fullLoadTick.hardware
        .filter((h) => h.category === 'compute')
        .reduce((s, h) => s + h.cpuLoadRatio, 0) / 20;
    expect(avgLoad).toBeCloseTo(1.0, 4);
    expect(fullLoadTick.room.currentPowerWatts).toBeGreaterThan(3500);
    expect(fullLoadTick.room.powerOverloadActive).toBe(true);
  });

  it('applies linear RPS (1.0x/1.2x/1.4x) vs non-linear Watts (1.0x/1.45x/2.10x), Heat (1.0x/1.30x/1.75x), incident risk (+15%/+35%), and suspends OC in Eco/OFF', () => {
    const base = createInitialState({ initialBudget: 10000 });
    const srv = base.hardware.find((h) => h.hardwareId === 'hw_rack_1u')!;
    const infraWatts =
      RACK_CABINETS_BY_ID.hw_rack_cabinet_5u.powerDrawWatts +
      HARDWARE_BY_ID.hw_firewall_edge.powerDrawWatts +
      HARDWARE_BY_ID.hw_switch_basic.powerDrawWatts;
    const srvSpec = HARDWARE_BY_ID.hw_rack_1u;

    // Run saturated (tick 600 -> 100% load) for Tier 0, Tier 1, Tier 2
    const satBase: GameState = {
      ...base,
      tick: 600,
      room: { ...base.room, temperatureC: 22.0 },
    };
    const stepT0 = stepTick(satBase, QUIET_RNG);

    const stateT1 = applyAction(satBase, {
      type: 'SET_SERVER_OVERCLOCK',
      nodeId: srv.id,
      tier: 1,
    });
    expect(stateT1.lastActionResult?.accepted).toBe(true);
    const stepT1 = stepTick(stateT1, QUIET_RNG);

    const stateT2 = applyAction(satBase, {
      type: 'SET_SERVER_OVERCLOCK',
      nodeId: srv.id,
      tier: 2,
    });
    expect(stateT2.lastActionResult?.accepted).toBe(true);
    const stepT2 = stepTick(stateT2, QUIET_RNG);

    const srvT0 = stepT0.hardware.find((h) => h.id === srv.id)!;
    const srvT1 = stepT1.hardware.find((h) => h.id === srv.id)!;
    const srvT2 = stepT2.hardware.find((h) => h.id === srv.id)!;

    // Linear RPS: 80 -> 96 (1.20x) -> 112 (1.40x)
    expect(srvT0.effectiveRps).toBeCloseTo(80, 6);
    expect(srvT1.effectiveRps).toBeCloseTo(80 * 1.2, 6);
    expect(srvT2.effectiveRps).toBeCloseTo(80 * 1.4, 6);

    // Non-linear Watts: 160W -> 232W (1.45x) -> 336W (2.10x)
    const srvWattsT0 = stepT0.room.itAndCoolingWatts - infraWatts;
    const srvWattsT1 = stepT1.room.itAndCoolingWatts - infraWatts;
    const srvWattsT2 = stepT2.room.itAndCoolingWatts - infraWatts;
    expect(srvWattsT0).toBeCloseTo(srvSpec.powerDrawWatts * 1.0, 5);
    expect(srvWattsT1).toBeCloseTo(srvSpec.powerDrawWatts * 1.45, 5);
    expect(srvWattsT2).toBeCloseTo(srvSpec.powerDrawWatts * 2.1, 5);

    // Non-linear Heat: 1.00x -> 1.30x -> 1.75x
    const infraHeat = infraWatts * 0.018;
    const srvHeatT0 = stepT0.room.heatOutputUnits - infraHeat;
    const srvHeatT1 = stepT1.room.heatOutputUnits - infraHeat;
    const srvHeatT2 = stepT2.room.heatOutputUnits - infraHeat;
    expect(srvHeatT1 / srvHeatT0).toBeCloseTo(1.3, 5);
    expect(srvHeatT2 / srvHeatT0).toBeCloseTo(1.75, 5);

    // Incident risk scaling (+15% T1, +35% T2) on inc_psu_burnout (base 0.0004 -> T1 0.00046, T2 0.00054)
    const rngBetweenT0AndT1 = () => 0.00043;
    const psuT0 = stepTick({ ...satBase, tick: 60 }, rngBetweenT0AndT1);
    const psuT1 = stepTick({ ...stateT1, tick: 60 }, rngBetweenT0AndT1);
    expect(
      psuT0.activeIncidents.some((i) => i.incidentId === 'inc_psu_burnout'),
    ).toBe(false);
    expect(
      psuT1.activeIncidents.some((i) => i.incidentId === 'inc_psu_burnout'),
    ).toBe(true);

    const rngBetweenT1AndT2 = () => 0.0005;
    const psuT1Missed = stepTick({ ...stateT1, tick: 60 }, rngBetweenT1AndT2);
    const psuT2Hit = stepTick({ ...stateT2, tick: 60 }, rngBetweenT1AndT2);
    expect(
      psuT1Missed.activeIncidents.some((i) => i.incidentId === 'inc_psu_burnout'),
    ).toBe(false);
    expect(
      psuT2Hit.activeIncidents.some((i) => i.incidentId === 'inc_psu_burnout'),
    ).toBe(true);

    // Global Eco Mode suspends OC coherently (falls back to 0.75x stock RPS and 0.70x stock Watts)
    const ecoOnT2 = applyAction(stateT2, { type: 'TOGGLE_ECO_MODE' });
    expect(ecoOnT2.lastActionResult?.accepted).toBe(true);
    const stepEcoT2 = stepTick(ecoOnT2, QUIET_RNG);
    const srvEco = stepEcoT2.hardware.find((h) => h.id === srv.id)!;
    expect(srvEco.effectiveRps).toBeCloseTo(80 * 0.75, 6);
    expect(stepEcoT2.room.itAndCoolingWatts - infraWatts).toBeCloseTo(
      srvSpec.powerDrawWatts * 0.7,
      5,
    );
    // Rejects activating OC while Eco Mode is active
    const ocWhileEco = applyAction(ecoOnT2, {
      type: 'SET_SERVER_OVERCLOCK',
      nodeId: srv.id,
      tier: 1,
    });
    expect(ocWhileEco.lastActionResult?.accepted).toBe(false);

    // Turning server OFF suspends OC to 0W / 0 RPS and rejects OC while OFF
    const offT2 = applyAction(stateT2, {
      type: 'TOGGLE_SERVER_POWER',
      nodeId: srv.id,
    });
    expect(offT2.lastActionResult?.accepted).toBe(true);
    expect(
      applyAction(offT2, {
        type: 'SET_SERVER_OVERCLOCK',
        nodeId: srv.id,
        tier: 1,
      }).lastActionResult?.accepted,
    ).toBe(false);
    const stepOffT2 = stepTick(offT2, QUIET_RNG);
    expect(stepOffT2.room.itAndCoolingWatts).toBeCloseTo(infraWatts, 5);
    expect(stepOffT2.hardware.find((h) => h.id === srv.id)?.servedRps).toBe(0);
  });

  it('verifies in-engine that OC OpEx over dozens of ticks in Flat/Valley is far below new-server CapEx, turning expensive in Peak/high-PUE', () => {
    const base = createInitialState({ initialBudget: 10000 });
    const srv = base.hardware.find((h) => h.hardwareId === 'hw_rack_1u')!;
    const newServerCapex = HARDWARE_BY_ID.hw_rack_1u.purchaseCost; // $750

    // Measure exact per-tick variable electricity delta from OC Tier 2 in Flat (tick 10), Valley (tick 100), Peak (tick 40)
    const runAtTick = (tick: number, tier: 0 | 1 | 2, tempC: number) => {
      let s: GameState = {
        ...base,
        tick,
        room: { ...base.room, temperatureC: tempC },
      };
      if (tier > 0) {
        s = applyAction(s, { type: 'SET_SERVER_OVERCLOCK', nodeId: srv.id, tier });
      }
      // Keep tick high enough for 100% saturation (> 200 RPS) by shifting tick modulo 120 if needed
      const saturatedTick = 600 + (tick % 120);
      return stepTick({ ...s, tick: saturatedTick - 1 }, QUIET_RNG);
    };

    // Flat (cycleTick 5 -> 1.0x), Valley (cycleTick 100 -> 0.8x), Peak (cycleTick 40 -> 2.3x)
    const flatStock = runAtTick(5, 0, 22.0);
    const flatOc2 = runAtTick(5, 2, 22.0);
    const valleyStock = runAtTick(100, 0, 22.0);
    const valleyOc2 = runAtTick(100, 2, 22.0);
    const peakStock = runAtTick(40, 0, 22.0);
    const peakOc2Hot = runAtTick(40, 2, 35.0); // Peak (2.3x) + PUE max (1.50)

    const deltaFlatPerTick =
      flatOc2.economy.lastTickVariableElectricity -
      flatStock.economy.lastTickVariableElectricity;
    const deltaValleyPerTick =
      valleyOc2.economy.lastTickVariableElectricity -
      valleyStock.economy.lastTickVariableElectricity;
    const deltaPeakHotPerTick =
      peakOc2Hot.economy.lastTickVariableElectricity -
      peakStock.economy.lastTickVariableElectricity;

    // Over 60 ticks (a full billing cycle) in Flat or Valley, OC extra OpEx is < 10% of buying a new $750 1U server
    expect(deltaFlatPerTick * 60).toBeLessThan(newServerCapex * 0.1);
    expect(deltaValleyPerTick * 60).toBeLessThan(newServerCapex * 0.1);
    // And OC Tier 2 nets strongly positive cashflow in Flat/Valley
    expect(
      flatOc2.economy.lastTickNetIncome - flatStock.economy.lastTickNetIncome,
    ).toBeGreaterThan(3.0);

    // Peak (2.3x) + high PUE (1.50) multiplies the OC electricity surcharge dramatically
    expect(deltaPeakHotPerTick).toBeGreaterThan(deltaFlatPerTick * 2.5);
    expect(deltaPeakHotPerTick).toBeGreaterThan(deltaValleyPerTick * 3.0);
  });
});
