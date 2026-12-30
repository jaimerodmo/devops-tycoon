import { describe, expect, it } from 'vitest';
import {
  CURRENT_SAVE_VERSION,
  applyAction,
  createInitialState,
  deserializeGameState,
  serializeGameState,
  stepTick,
} from './index.ts';
import type { GameState } from './index.ts';

function assertAllFinite(value: unknown, path = 'state'): void {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`Non-finite number (${value}) at ${path}`);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, idx) => assertAllFinite(item, `${path}[${idx}]`));
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      assertAllFinite(v, `${path}.${k}`);
    }
  }
}

describe('GameState serialization & safe deserialization', () => {
  it('includes CURRENT_SAVE_VERSION and round-trips a live multi-tick state losslessly', () => {
    let state = createInitialState({ seed: 2026 });
    expect(state.saveVersion).toBe(CURRENT_SAVE_VERSION);

    state = applyAction(state, { type: 'BUY_HARDWARE', hardwareId: 'hw_rack_1u' });
    for (let i = 0; i < 40; i++) {
      state = stepTick(state);
    }

    const serialized = serializeGameState(state);
    const hydrated = deserializeGameState(serialized);

    expect(hydrated).toEqual(state);
    expect(hydrated.saveVersion).toBe(CURRENT_SAVE_VERSION);

    // Determinism check after hydration
    let fromOriginal = state;
    let fromHydrated = hydrated;
    for (let i = 0; i < 30; i++) {
      fromOriginal = stepTick(fromOriginal);
      fromHydrated = stepTick(fromHydrated);
    }
    expect(fromHydrated).toEqual(fromOriginal);
  });

  it('hydrates legacy or partial saves missing newer fields without crashing', () => {
    let state = createInitialState({ seed: 777 });
    for (let i = 0; i < 20; i++) {
      state = stepTick(state);
    }

    // Simulate an older v0 save missing newly added fields
    const legacy = JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
    delete legacy.saveVersion;
    delete legacy.trafficMetrics;
    delete legacy.recentFeedback;
    delete legacy.nextFeedbackId;
    delete legacy.totalPowerWatts;
    delete legacy.maxPowerWatts;
    delete legacy.energyCostPerTick;

    const legacyEngineer = legacy.engineer as Record<string, unknown>;
    delete legacyEngineer.deskRestCooldownRemaining;

    const legacyRoom = legacy.room as Record<string, unknown>;
    delete legacyRoom.powerZoneUnlocked;
    delete legacyRoom.powerLoadRatio;
    delete legacyRoom.powerOverloadActive;
    delete legacyRoom.totalPowerWatts;

    const legacyEconomy = legacy.economy as Record<string, unknown>;
    delete legacyEconomy.energyCostPerTick;

    const legacyHardware = legacy.hardware as Array<Record<string, unknown>>;
    for (const hw of legacyHardware) {
      delete hw.maintenanceCooldownRemaining;
      delete hw.maintenanceBoostRemainingTicks;
    }

    const hydrated = deserializeGameState(legacy);
    expect(hydrated.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(hydrated.tick).toBe(20);
    expect(hydrated.engineer.deskRestCooldownRemaining).toBe(0);
    expect(hydrated.recentFeedback).toEqual([]);
    expect(hydrated.trafficMetrics.incomingDemandRps).toBeGreaterThanOrEqual(0);
    expect(hydrated.hardware.length).toBe(state.hardware.length);
    for (const hw of hydrated.hardware) {
      expect(hw.maintenanceCooldownRemaining).toBe(0);
      expect(hw.maintenanceBoostRemainingTicks).toBe(0);
    }

    // Must continue simulating cleanly without NaN or runtime crashes
    let next: GameState = hydrated;
    for (let i = 0; i < 50; i++) {
      next = stepTick(next);
      assertAllFinite(next);
    }
    expect(next.tick).toBe(70);
  });

  it('falls back to a fresh initial state on corrupted JSON or non-object payloads', () => {
    const baseline = createInitialState();

    expect(deserializeGameState('{not valid json!!!')).toEqual(baseline);
    expect(deserializeGameState('')).toEqual(baseline);
    expect(deserializeGameState('   ')).toEqual(baseline);
    expect(deserializeGameState(null)).toEqual(baseline);
    expect(deserializeGameState(undefined)).toEqual(baseline);
    expect(deserializeGameState(42)).toEqual(baseline);
    expect(deserializeGameState(['invalid'])).toEqual(baseline);
    expect(deserializeGameState('"just a string"')).toEqual(baseline);
  });

  it('sanitizes out-of-range numbers, NaN/Infinity, and unknown catalog IDs', () => {
    const corruptPayload = {
      saveVersion: 0,
      tick: -50,
      currentEra: 99,
      status: 'BROKEN_STATUS',
      speed: 999,
      money: Number.NaN,
      rngState: Number.POSITIVE_INFINITY,
      racks: [
        { id: 'bad_rack', cabinetId: 'unknown_cabinet' },
        { id: 'rack_1', cabinetId: 'hw_rack_cabinet_5u' },
      ],
      hardware: [
        { id: 'bad_hw', hardwareId: 'hw_nonexistent' },
        {
          id: 'hw_1',
          hardwareId: 'hw_rack_1u',
          rackId: 'rack_1',
          status: 'INVALID_STATUS',
          diskUsedRatio: 5.5,
          ramUsedRatio: -2,
          cpuLoadRatio: Number.NaN,
        },
      ],
      activeIncidents: [
        { id: 'inc_bad', incidentId: 'inc_unknown' },
      ],
      engineer: {
        burnout: 500,
        stateId: 'invalid_band',
        activeTask: { kind: 'invalid_task', label: 'bad' },
      },
      room: {
        temperatureC: -100,
        thermalState: 'melting',
      },
      sla: {
        rollingSla: 42,
        reputation: -50,
        availabilityHistory: [1, Number.NaN, 2, -1, 0.5],
      },
      research: {
        completedTechIds: ['tech_cable_management', 'tech_fake', 'tech_cable_management'],
        activeResearch: { techId: 'tech_fake', totalTicks: 10, remainingTicks: 5 },
      },
    };

    const hydrated = deserializeGameState(corruptPayload);
    assertAllFinite(hydrated);

    expect(hydrated.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(hydrated.tick).toBe(0);
    expect(hydrated.currentEra).toBe(1);
    expect(hydrated.status).toBe('running');
    expect(hydrated.speed).toBe(1);
    expect(hydrated.racks).toHaveLength(1);
    expect(hydrated.hardware).toHaveLength(1);
    expect(hydrated.hardware[0].status).toBe('ONLINE');
    expect(hydrated.hardware[0].diskUsedRatio).toBe(1);
    expect(hydrated.hardware[0].ramUsedRatio).toBe(0);
    expect(hydrated.activeIncidents).toEqual([]);
    expect(hydrated.engineer.burnout).toBe(100);
    expect(hydrated.engineer.activeTask).toBeNull();
    expect(hydrated.room.temperatureC).toBeGreaterThanOrEqual(22);
    expect(hydrated.sla.rollingSla).toBe(1);
    expect(hydrated.sla.reputation).toBe(0);
    expect(hydrated.sla.availabilityHistory).toEqual([1, 1, 0, 0.5]);
    expect(hydrated.research.completedTechIds).toEqual(['tech_cable_management']);
    expect(hydrated.research.activeResearch).toBeNull();

    const stepped = stepTick(hydrated);
    assertAllFinite(stepped);
    expect(stepped.tick).toBe(1);
  });

  it('hydrates legacy v1 saves missing all new electrical fields with safe defaults and round-trips electrical state', () => {
    let state = createInitialState({ seed: 42, initialBudget: 15000 });
    state = applyAction(state, { type: 'UPGRADE_GRID_TIER' });
    state = applyAction(state, { type: 'TOGGLE_ECO_MODE' });
    for (let i = 0; i < 35; i++) {
      state = stepTick(state);
    }

    // Full round-trip preserves new electrical fields identically
    const roundTripped = deserializeGameState(serializeGameState(state));
    expect(roundTripped).toEqual(state);
    expect(roundTripped.room.gridTierId).toBe('grid_tier_2_tri');
    expect(roundTripped.room.contractedGridWatts).toBe(8000);
    expect(roundTripped.room.ecoModeActive).toBe(true);
    expect(roundTripped.room.tariffPeriod).toBe('TARIFF_FLAT');

    // Simulate a legacy v1 Supabase snapshot (3000W old limit, none of the new electrical fields)
    const legacyV1 = JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
    legacyV1.saveVersion = 1;
    legacyV1.maxPowerWatts = 3000;

    const legacyRoom = legacyV1.room as Record<string, unknown>;
    legacyRoom.maxPowerWatts = 3000;
    delete legacyRoom.gridTierId;
    delete legacyRoom.contractedGridWatts;
    delete legacyRoom.gridFixedCostPerTick;
    delete legacyRoom.pue;
    delete legacyRoom.itAndCoolingWatts;
    delete legacyRoom.ecoModeActive;
    delete legacyRoom.upsBatteryWh;
    delete legacyRoom.upsBatteryCapacityWh;
    delete legacyRoom.upsBatteryPercent;
    delete legacyRoom.upsDischargingWatts;
    delete legacyRoom.upsChargingWatts;
    delete legacyRoom.gridPowerDrawWatts;
    delete legacyRoom.overloadTicks;
    delete legacyRoom.overloadCountdownTicks;
    delete legacyRoom.isBreakerTripped;
    delete legacyRoom.gridOutageRemainingTicks;
    delete legacyRoom.gridOutageCooldownTicks;
    delete legacyRoom.tariffPeriod;
    delete legacyRoom.tariffMultiplier;

    const legacyEconomy = legacyV1.economy as Record<string, unknown>;
    delete legacyEconomy.lastTickVariableElectricity;
    delete legacyEconomy.lastTickGridFixedCost;

    const legacyRacks = legacyV1.racks as Array<Record<string, unknown>>;
    for (const r of legacyRacks) {
      delete r.ecoModeActive;
    }

    const legacyHardware = legacyV1.hardware as Array<Record<string, unknown>>;
    legacyHardware.push({
      id: 'hw_legacy_ups',
      hardwareId: 'hw_ups_basic',
      category: 'power',
      rackId: legacyRacks[0].id,
      hostname: 'ups-rack-99',
      status: 'ONLINE',
    });
    for (const hw of legacyHardware) {
      delete hw.batteryWh;
      delete hw.batteryChargeRatio;
    }

    const migrated = deserializeGameState(legacyV1);
    assertAllFinite(migrated);

    expect(migrated.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(migrated.room.gridTierId).toBe('grid_tier_1_mono');
    expect(migrated.room.contractedGridWatts).toBe(3500);
    expect(migrated.room.maxPowerWatts).toBe(3500);
    expect(migrated.maxPowerWatts).toBe(3500);
    expect(migrated.room.ecoModeActive).toBe(false);
    expect(migrated.racks[0].ecoModeActive).toBe(false);
    expect(migrated.room.isBreakerTripped).toBe(false);
    expect(migrated.room.overloadTicks).toBe(0);
    expect(migrated.room.pue).toBeGreaterThanOrEqual(1.15);
    expect(migrated.room.pue).toBeLessThanOrEqual(1.5);
    expect(migrated.room.tariffPeriod).toBe('TARIFF_FLAT');
    expect(migrated.room.tariffMultiplier).toBe(1.0);

    // Legacy UPS without batteryWh defaults to 100% charged
    const migratedUps = migrated.hardware.find((h) => h.id === 'hw_legacy_ups')!;
    expect(migratedUps.batteryWh).toBe(1000);
    expect(migratedUps.batteryChargeRatio).toBe(1);

    // Migrated save continues simulating cleanly
    const steppedMigrated = stepTick(migrated);
    assertAllFinite(steppedMigrated);
    expect(steppedMigrated.tick).toBe(migrated.tick + 1);
  });

  it('hydrates legacy saves missing hasColdAisleContainment, filterHealth, and turboMode with safe defaults and round-trips thermal state', () => {
    let state = createInitialState({ seed: 99, initialBudget: 20000 });
    const tor = state.hardware.find((h) => h.hardwareId === 'hw_switch_basic')!;
    state = {
      ...state,
      hasColdAisleContainment: true,
      room: { ...state.room, hasColdAisleContainment: true },
      research: {
        ...state.research,
        completedTechIds: [
          'tech_basic_monitoring',
          'tech_crac_precision_cooling',
          'tech_cold_aisle_containment',
        ],
      },
      hardware: [
        ...state.hardware,
        {
          ...tor,
          id: 'hw_ac_legacy_test',
          hardwareId: 'hw_cooling_crac',
          category: 'cooling',
          rackId: null,
          hostname: 'crac-01',
          filterHealth: 72.5,
          turboMode: true,
        },
      ],
    };

    // Round-trip preserves new thermal fields
    const roundTripped = deserializeGameState(serializeGameState(state));
    expect(roundTripped.hasColdAisleContainment).toBe(true);
    expect(roundTripped.room.hasColdAisleContainment).toBe(true);
    const rtAc = roundTripped.hardware.find((h) => h.id === 'hw_ac_legacy_test')!;
    expect(rtAc.filterHealth).toBeCloseTo(72.5, 6);
    expect(rtAc.turboMode).toBe(true);

    // Strip new thermal fields to simulate pre-thermal-rescaling Supabase snapshot
    const legacy = JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
    delete legacy.hasColdAisleContainment;
    const legacyRoom = legacy.room as Record<string, unknown>;
    delete legacyRoom.hasColdAisleContainment;
    const legacyResearch = legacy.research as Record<string, unknown>;
    legacyResearch.completedTechIds = [];
    const legacyHardware = legacy.hardware as Array<Record<string, unknown>>;
    for (const hw of legacyHardware) {
      delete hw.filterHealth;
      delete hw.turboMode;
    }

    const hydrated = deserializeGameState(legacy);
    assertAllFinite(hydrated);
    expect(hydrated.hasColdAisleContainment).toBe(false);
    expect(hydrated.room.hasColdAisleContainment).toBe(false);
    const hydratedAc = hydrated.hardware.find((h) => h.id === 'hw_ac_legacy_test')!;
    expect(hydratedAc.filterHealth).toBe(100);
    expect(hydratedAc.turboMode).toBe(false);

    const stepped = stepTick(hydrated);
    assertAllFinite(stepped);
  });

  it('migrates legacy activeIncidents missing troubleshooting fields and cleans obsolete/orphaned incident states', () => {
    const base = createInitialState({ seed: 314 });
    const server = base.hardware.find((h) => h.category === 'compute')!;
    const legacyV3 = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
    legacyV3.saveVersion = 3;
    delete legacyV3.globalIncidentCooldownTicks;

    // Legacy v3 server marked OFFLINE_BROKEN from inc_psu_burnout + legacy incident without new fields + obsolete unknown incident
    legacyV3.hardware = (legacyV3.hardware as Array<Record<string, unknown>>).map(
      (hw) => (hw.id === server.id ? { ...hw, status: 'OFFLINE_BROKEN' } : hw),
    );
    legacyV3.activeIncidents = [
      {
        id: 'inc_legacy_psu',
        incidentId: 'inc_psu_burnout',
        targetHardwareId: server.id,
        startedAtTick: 50,
        remainingTicks: null,
        trafficMultiplier: null,
        availabilitySum: 0,
        availabilitySamples: 0,
        watchdogTriggered: false,
      },
      {
        id: 'inc_legacy_unknown',
        incidentId: 'inc_removed_in_v4',
        targetHardwareId: server.id,
        startedAtTick: 10,
      },
    ];

    const migrated = deserializeGameState(legacyV3);
    assertAllFinite(migrated);
    expect(migrated.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(migrated.globalIncidentCooldownTicks).toBe(0);
    expect(migrated.activeIncidents).toHaveLength(1);
    expect(migrated.activeIncidents[0]).toMatchObject({
      id: 'inc_legacy_psu',
      incidentId: 'inc_psu_burnout',
      rootCause: 'HARDWARE_FAULT',
      isPowerOff: true,
      discoveredClues: [],
      symptomText: 'Host inaccesible (0 RPS)',
    });
    // Legacy OFFLINE_BROKEN migrated seamlessly to OFFLINE_FAULT
    expect(migrated.hardware.find((h) => h.id === server.id)?.status).toBe(
      'OFFLINE_FAULT',
    );

    // Out-of-band ipmi & REPLACE_PART work immediately on the migrated save
    const afterIpmi = applyAction(migrated, {
      type: 'RUN_DIAGNOSTIC_CMD',
      incidentId: 'inc_legacy_psu',
      cmd: 'ipmi',
    });
    expect(afterIpmi.lastActionResult?.accepted).toBe(true);
    expect(afterIpmi.lastActionResult?.terminalOutput).toContain(
      'HARDWARE_POST_ERROR',
    );

    // Orphaned legacy incident status (no matching active incident) heals back to ONLINE
    const orphanedSave = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
    orphanedSave.hardware = (
      orphanedSave.hardware as Array<Record<string, unknown>>
    ).map((hw) => (hw.id === server.id ? { ...hw, status: 'DISK_FULL' } : hw));
    orphanedSave.activeIncidents = [
      { id: 'inc_bad', incidentId: 'inc_old_deleted', targetHardwareId: server.id },
    ];

    const healed = deserializeGameState(orphanedSave);
    expect(healed.activeIncidents).toEqual([]);
    expect(healed.hardware.find((h) => h.id === server.id)?.status).toBe(
      'ONLINE',
    );
  });

  it('assigns isPoweredOn: true and overclockTier: 0 to servers from prior saves and round-trips OC/power/overprovision fields', () => {
    let state = createInitialState({ seed: 515, initialBudget: 15000 });
    const srv1 = state.hardware.find((h) => h.category === 'compute')!;
    const srv2 = {
      ...srv1,
      id: 'hw_srv_oc',
      hostname: 'srv-rack1u-04',
    };
    state = {
      ...state,
      hardware: [...state.hardware, srv2],
    };

    // Set srv1 OFF and srv2 to OC Tier 2, then round-trip
    state = applyAction(state, { type: 'TOGGLE_SERVER_POWER', nodeId: srv1.id });
    state = applyAction(state, {
      type: 'SET_SERVER_OVERCLOCK',
      nodeId: srv2.id,
      tier: 2,
    });
    state = stepTick(state);

    const roundTripped = deserializeGameState(serializeGameState(state));
    expect(roundTripped).toEqual(state);
    expect(roundTripped.hardware.find((h) => h.id === srv1.id)?.isPoweredOn).toBe(
      false,
    );
    expect(roundTripped.hardware.find((h) => h.id === srv2.id)?.overclockTier).toBe(
      2,
    );
    expect(roundTripped.room.installedMaxWatts).toBeGreaterThan(0);
    expect(roundTripped.room.overprovisionRatio).toBeGreaterThan(0);

    // Strip v5 fields to simulate a v4 save
    const legacyV4 = JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
    legacyV4.saveVersion = 4;
    const legacyRoom = legacyV4.room as Record<string, unknown>;
    delete legacyRoom.installedMaxWatts;
    delete legacyRoom.overprovisionRatio;

    const legacyHardware = legacyV4.hardware as Array<Record<string, unknown>>;
    for (const hw of legacyHardware) {
      // Force ONLINE status on srv1 to test default isPoweredOn: true for prior active servers
      if (hw.id === srv1.id) {
        hw.status = 'ONLINE';
      }
      delete hw.isPoweredOn;
      delete hw.overclockTier;
      delete hw.powerToggleCooldownRemaining;
    }

    const hydrated = deserializeGameState(legacyV4);
    assertAllFinite(hydrated);
    expect(hydrated.saveVersion).toBe(CURRENT_SAVE_VERSION);
    for (const hw of hydrated.hardware) {
      expect(hw.isPoweredOn).toBe(true);
      expect(hw.overclockTier).toBe(0);
      expect(hw.powerToggleCooldownRemaining).toBe(0);
    }
    expect(hydrated.room.installedMaxWatts).toBeGreaterThan(0);
    expect(hydrated.room.overprovisionRatio).toBeGreaterThan(0);

    const stepped = stepTick(hydrated);
    assertAllFinite(stepped);
  });

  it('migrates v6 saves (including frozen era_2_unlocked saves) cleanly into v7 with hydrated contracts, roomTier, telemetryHistory, and eraProgress', () => {
    let state = createInitialState({ seed: 777, initialBudget: 25000 });
    // Accept a contract and advance several ticks so v7 fields are populated
    const firstOffer = state.contracts.availableOffers[0];
    state = applyAction(state, {
      type: 'ACCEPT_CONTRACT',
      offerId: firstOffer.offerId,
    });
    for (let i = 0; i < 12; i++) {
      state = stepTick(state);
    }

    // 1. Exact current save version round-trip
    expect(state.saveVersion).toBe(CURRENT_SAVE_VERSION);
    const rt = deserializeGameState(serializeGameState(state));
    expect(rt).toEqual(state);
    expect(rt.contracts.activeContracts.length).toBeGreaterThanOrEqual(2);
    expect(rt.telemetryHistory.length).toBeGreaterThanOrEqual(3);

    // 2. Simulate a v6 save frozen in legacy status: 'era_2_unlocked' without Phase 1 fields
    const legacyV6 = JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
    legacyV6.saveVersion = 6;
    legacyV6.status = 'era_2_unlocked';
    legacyV6.currentEra = 2;
    delete legacyV6.contracts;
    delete legacyV6.telemetryHistory;
    delete legacyV6.eraProgress;
    const legacyRoom = legacyV6.room as Record<string, unknown>;
    delete legacyRoom.roomTier;
    const legacyTraffic = legacyV6.traffic as Record<string, unknown>;
    delete legacyTraffic.contractDemandRps;
    const legacyEconomy = legacyV6.economy as Record<string, unknown>;
    delete legacyEconomy.lastTickContractRevenue;
    delete legacyEconomy.lastTickContractBonuses;
    delete legacyEconomy.lastTickContractPenalties;

    const migrated = deserializeGameState(legacyV6);
    assertAllFinite(migrated);
    expect(migrated.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(migrated.status).toBe('running');
    expect(migrated.currentEra).toBe(2);
    expect(migrated.room.roomTier).toBe(2);
    expect(migrated.contracts.activeContracts).toHaveLength(1);
    expect(migrated.contracts.activeContracts[0].templateId).toBe(
      'ctr_starter_smb',
    );
    expect(migrated.contracts.availableOffers.length).toBeGreaterThan(0);
    expect(Array.isArray(migrated.telemetryHistory)).toBe(true);
    expect(migrated.eraProgress.currentEra).toBe(2);
    expect(migrated.eraProgress.targetEra).toBe(3);

    // Revived Era 2 save must advance ticks cleanly without freezing
    const stepped = stepTick(migrated);
    assertAllFinite(stepped);
    expect(stepped.tick).toBe(migrated.tick + 1);
    expect(stepped.status).toBe('running');
  });

  it('migrates v7 saves to v8 (auto-completing onboarding for veteran tick > 20 saves and preserving new-player onboarding + trafficMultiplier)', () => {
    const fresh = createInitialState({ seed: 2026 });
    expect(fresh.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(fresh.onboarding.completed).toBe(false);
    expect(fresh.onboarding.currentStepId).toBe('step_inspect_rack');

    // 1. Veteran pre-v8 save (tick = 140 > 20, missing onboarding field) auto-completes onboarding
    const legacyVeteranV7 = JSON.parse(JSON.stringify(fresh)) as Record<
      string,
      unknown
    >;
    legacyVeteranV7.saveVersion = 7;
    legacyVeteranV7.tick = 140;
    delete legacyVeteranV7.onboarding;
    const migratedVeteran = deserializeGameState(legacyVeteranV7);
    assertAllFinite(migratedVeteran);
    expect(migratedVeteran.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(migratedVeteran.onboarding.completed).toBe(true);
    expect(migratedVeteran.onboarding.skipped).toBe(false);
    expect(migratedVeteran.onboarding.currentStepId).toBeNull();

    // 2. Early pre-v8 save (tick = 5 <= 20, missing onboarding field) keeps onboarding active at step 1
    const legacyNewV7 = JSON.parse(JSON.stringify(fresh)) as Record<
      string,
      unknown
    >;
    legacyNewV7.saveVersion = 7;
    legacyNewV7.tick = 5;
    delete legacyNewV7.onboarding;
    const migratedNew = deserializeGameState(legacyNewV7);
    expect(migratedNew.onboarding.completed).toBe(false);
    expect(migratedNew.onboarding.currentStepId).toBe('step_inspect_rack');

    // 3. Round-trips v8 onboarding progress and Black Friday trafficMultiplier losslessly
    let progressed = applyAction(fresh, {
      type: 'ADVANCE_ONBOARDING_STEP',
      stepId: 'step_inspect_rack',
    });
    progressed = {
      ...progressed,
      activeWorldEvent: {
        ...progressed.activeWorldEvent,
        id: 'evt_black_friday_hype',
        illustrationKey: 'black_friday_hype',
        electricityMultiplier: 1.65,
        hardwarePriceMultiplier: 0.95,
        trafficMultiplier: 1.25,
      },
    };
    const roundTrip = deserializeGameState(serializeGameState(progressed));
    expect(roundTrip.onboarding.completedStepIds).toContain('step_inspect_rack');
    expect(roundTrip.onboarding.currentStepId).toBe('step_order_install');
    expect(roundTrip.activeWorldEvent.trafficMultiplier).toBe(1.25);
  });

  it('migrates legacy v13 5U rack cabinets to 10U (1U ToR + 9U payload) preserving all mounted servers intact', () => {
    const base = createInitialState({ seed: 202614 });
    const raw = JSON.parse(serializeGameState(base)) as {
      saveVersion: number;
      racks: Array<Record<string, unknown>>;
    };
    raw.saveVersion = 13;
    raw.racks = raw.racks.map((r) => ({
      ...r,
      name: 'Rack-01 (5U)',
      totalU: 5,
      freeU: 3,
      payloadCapacityU: 4,
      payloadFreeU: 3,
    }));

    const originalHwIds = [...base.racks[0].installedHardwareIds];
    const migrated = deserializeGameState(JSON.stringify(raw));
    expect(migrated.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(migrated.racks[0].totalU).toBe(10);
    expect(migrated.racks[0].torCapacityU).toBe(1);
    expect(migrated.racks[0].payloadCapacityU).toBe(9);
    expect(migrated.racks[0].name).toBe('Rack-01 (10U)');
    expect(migrated.racks[0].installedHardwareIds).toEqual(originalHwIds);
    expect(migrated.racks[0].payloadUsedU).toBe(1);
    expect(migrated.racks[0].payloadFreeU).toBe(8);
    expect(migrated.racks[0].freeU).toBe(8);
  });
});
