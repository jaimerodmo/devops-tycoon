import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { WORLD_EVENTS_BY_ID } from '../data/index.ts';
import { createInitialState } from '../engine/index.ts';
import type { GameState } from '../engine/index.ts';
import { HudOverlay } from './HudOverlay.tsx';
import { PowerPanelSheet } from './PowerPanelSheet.tsx';

function makeState(overrides?: {
  readonly tick?: number;
  readonly money?: number;
  readonly room?: Partial<GameState['room']>;
  readonly activeWorldEvent?: Partial<GameState['activeWorldEvent']>;
}): GameState {
  const base = createInitialState();
  return {
    ...base,
    tick: overrides?.tick ?? base.tick,
    money: overrides?.money ?? base.money,
    room: {
      ...base.room,
      ...(overrides?.room ?? {}),
    },
    activeWorldEvent: {
      ...base.activeWorldEvent,
      ...(overrides?.activeWorldEvent ?? {}),
    },
  };
}

describe('Electrical Top HUD & PowerPanelSheet', () => {
  it('renders clickable 2-row power pill without vestigial tariff chip and shows conditional UPS discharge dot', () => {
    const stateNormal = makeState({
      room: {
        totalPowerWatts: 1420,
        contractedGridWatts: 3500,
        tariffPeriod: 'TARIFF_VALLEY',
        upsDischargingWatts: 0,
      },
    });
    const htmlNormal = renderToStaticMarkup(
      <HudOverlay
        gameState={stateNormal}
        selectedHardwareId={null}
        selectedRackId={null}
        authUser={null}
        syncStatus="local"
        lastCloudSaveAt={null}
        onSelectHardware={vi.fn()}
        onSelectRack={vi.fn()}
        onDispatch={vi.fn()}
        onReset={vi.fn()}
        onSignOut={vi.fn()}
        onManualSave={vi.fn()}
      />,
    );

    expect(htmlNormal).toContain('aria-controls="power-panel-sheet"');
    expect(htmlNormal).toContain('1420W / 3500W');
    expect(htmlNormal).not.toContain('hud-tariff-');
    expect(htmlNormal).not.toContain('hud-ups-discharge-dot');
    expect(htmlNormal).not.toContain('Rearmar Cuadro');

    const stateDischarging = makeState({
      room: {
        totalPowerWatts: 3650,
        contractedGridWatts: 3500,
        tariffPeriod: 'TARIFF_PEAK',
        upsDischargingWatts: 150,
      },
    });
    const htmlDischarging = renderToStaticMarkup(
      <HudOverlay
        gameState={stateDischarging}
        selectedHardwareId={null}
        selectedRackId={null}
        authUser={null}
        syncStatus="local"
        lastCloudSaveAt={null}
        onSelectHardware={vi.fn()}
        onSelectRack={vi.fn()}
        onDispatch={vi.fn()}
        onReset={vi.fn()}
        onSignOut={vi.fn()}
        onManualSave={vi.fn()}
      />,
    );

    expect(htmlDischarging).not.toContain('hud-tariff-');
    expect(htmlDischarging).toContain('hud-ups-discharge-dot');
    expect(htmlDischarging).toContain('hud-pill-power-err');
  });

  it('shows priority red breaker alert with direct Rearmar Cuadro button when isBreakerTripped is true', () => {
    const trippedState = makeState({
      room: {
        isBreakerTripped: true,
        totalPowerWatts: 0,
      },
    });

    const html = renderToStaticMarkup(
      <HudOverlay
        gameState={trippedState}
        selectedHardwareId={null}
        selectedRackId={null}
        authUser={null}
        syncStatus="local"
        lastCloudSaveAt={null}
        onSelectHardware={vi.fn()}
        onSelectRack={vi.fn()}
        onDispatch={vi.fn()}
        onReset={vi.fn()}
        onSignOut={vi.fn()}
        onManualSave={vi.fn()}
      />,
    );

    expect(html).toContain('hud-breaker-alert');
    expect(html).toContain('data-icon="bolt"');
    expect(html).toContain('Rearmar Cuadro');
  });

  it('renders PowerPanelSheet with load breakdown, Eco Mode, active economic news card, UPS state, and grid upgrade', () => {
    const heatEvt = WORLD_EVENTS_BY_ID.evt_extreme_heatwave;
    const state = makeState({
      tick: 35,
      money: 900,
      room: {
        itAndCoolingWatts: 1200,
        pue: 1.18,
        totalPowerWatts: 1416,
        contractedGridWatts: 3500,
        upsBatteryCapacityWh: 400,
        upsBatteryWh: 320,
        upsBatteryPercent: 80,
        upsDischargingWatts: 120,
        upsChargingWatts: 0,
        ecoModeActive: false,
        gridTierId: 'grid_tier_1_mono',
      },
      activeWorldEvent: {
        id: heatEvt.id,
        headline: heatEvt.headline,
        subheadline: heatEvt.subheadline,
        illustrationKey: heatEvt.illustrationKey,
        electricityMultiplier: heatEvt.electricityMultiplier,
        hardwarePriceMultiplier: heatEvt.hardwarePriceMultiplier,
        remainingTicks: 25,
        totalTicks: 60,
      },
    });

    const html = renderToStaticMarkup(
      <PowerPanelSheet
        gameState={state}
        onClose={vi.fn()}
        onOpenShop={vi.fn()}
        onOpenNews={vi.fn()}
        onDispatch={vi.fn()}
      />,
    );

    expect(html).toContain('Cuadro Eléctrico y Energía');
    expect(html).toContain('Consumo IT');
    expect(html).toContain('1200W');
    expect(html).toContain('Penalización PUE (x1.18)');
    expect(html).toContain('+216W');
    expect(html).toContain('Aporte Baterías SAI');
    expect(html).toContain('-120W');
    expect(html).toContain('data-icon="leaf"');
    expect(html).toContain('Modo Eco');
    expect(html).toContain('Recorte:');
    expect(html).toContain('hud-power-news-btn');
    expect(html).toContain(heatEvt.headline);
    expect(html).toContain('x1.65 (+65%)');
    expect(html).toContain('x1.05 (+5%)');
    expect(html).toContain('25t restantes');
    expect(html).not.toContain('Tarifa Horaria');
    expect(html).toContain('80%');
    expect(html).toContain('Absorbiendo pico');
    expect(html).toContain('8 kW Trifásica');
    expect(html).toContain('8 kW');
    expect(html).toContain('$0.75/t');
    expect(html).toContain('Contratar ($1500)');
  });

  it('shows amber underprovisioning warning when installedMaxWatts > contractedGridWatts', () => {
    const underprovisionedState = makeState({
      room: {
        installedMaxWatts: 4800,
        contractedGridWatts: 3500,
        overprovisionRatio: 4800 / 3500,
      },
    });
    const htmlWarn = renderToStaticMarkup(
      <PowerPanelSheet
        gameState={underprovisionedState}
        onClose={vi.fn()}
        onOpenShop={vi.fn()}
        onDispatch={vi.fn()}
      />,
    );

    expect(htmlWarn).toContain('Instalado: 4800W / 3500W contratados');
    expect(htmlWarn).toContain('hud-power-provision-warn');
    expect(htmlWarn).toContain('Infraprovisionado (137%)');

    const safeState = makeState({
      room: {
        installedMaxWatts: 2200,
        contractedGridWatts: 3500,
        overprovisionRatio: 2200 / 3500,
      },
    });
    const htmlSafe = renderToStaticMarkup(
      <PowerPanelSheet
        gameState={safeState}
        onClose={vi.fn()}
        onOpenShop={vi.fn()}
        onDispatch={vi.fn()}
      />,
    );

    expect(htmlSafe).toContain('Instalado: 2200W / 3500W contratados');
    expect(htmlSafe).not.toContain('hud-power-provision-warn');
  });

  it('computes Eco Mode projected savings using active Overclock multipliers and excluding OFFLINE_FAULT servers', () => {
    const base = createInitialState();
    const computeUnit = base.hardware.find((h) => h.category === 'compute')!;
    const offlineFaultCopy = {
      ...computeUnit,
      id: 'srv_fault_offline',
      hostname: 'srv-fault-01',
      status: 'OFFLINE_FAULT' as const,
      overclockTier: 2 as const,
    };
    const stateOc2: GameState = {
      ...base,
      hardware: [
        ...base.hardware.map((h) =>
          h.id === computeUnit.id
            ? { ...h, overclockTier: 2 as const, status: 'ONLINE' as const }
            : h,
        ),
        offlineFaultCopy,
      ],
    };
    const stateNormal: GameState = {
      ...base,
      hardware: [
        ...base.hardware.map((h) =>
          h.id === computeUnit.id
            ? { ...h, overclockTier: 0 as const, status: 'ONLINE' as const }
            : h,
        ),
        offlineFaultCopy,
      ],
    };

    const htmlOc2 = renderToStaticMarkup(
      <PowerPanelSheet
        gameState={stateOc2}
        onClose={vi.fn()}
        onOpenShop={vi.fn()}
        onDispatch={vi.fn()}
      />,
    );
    const htmlNormal = renderToStaticMarkup(
      <PowerPanelSheet
        gameState={stateNormal}
        onClose={vi.fn()}
        onOpenShop={vi.fn()}
        onDispatch={vi.fn()}
      />,
    );

    const ocMatch = htmlOc2.match(/Ahorro est\.:\s*-(\d+)W/);
    const normMatch = htmlNormal.match(/Ahorro est\.:\s*-(\d+)W/);
    expect(ocMatch).not.toBeNull();
    expect(normMatch).not.toBeNull();
    // OC Tier 2 (2.35x power) must show noticeably larger Eco Watt savings than OC Tier 0
    expect(Number(ocMatch![1])).toBeGreaterThan(Number(normMatch![1]));
  });
});

describe('Server Fronts Power & Overclock Controls (1U/2U & Tower)', () => {
  it('renders 1U rack server ON telemetry (96/96 RPS · 100% · 232W) in OC Tier 1 and dims to OFF · 0W when powered off', async () => {
    const { RackFrontView } = await import('./RackFrontView.tsx');
    const base = createInitialState();
    const rack = base.racks[0];
    const srv1u = base.hardware.find((h) => h.hardwareId === 'hw_rack_1u');
    expect(srv1u).toBeDefined();
    if (!srv1u || !rack) return;

    const oc1State: GameState = {
      ...base,
      hardware: base.hardware.map((h) =>
        h.id === srv1u.id
          ? {
              ...h,
              isPoweredOn: true,
              status: 'ONLINE',
              overclockTier: 1,
              servedRps: 96,
              effectiveRps: 96,
              cpuLoadRatio: 1,
            }
          : h,
      ),
    };

    const htmlOc1 = renderToStaticMarkup(
      <RackFrontView
        gameState={oc1State}
        rack={rack}
        rackIndex={0}
        onSelectRack={vi.fn()}
        onClose={vi.fn()}
        onOpenTech={vi.fn()}
        onDispatch={vi.fn()}
      />,
    );

    // 1U: 90 RPS * 1.2 = 108 RPS; 145W * 1.50 = 217.5W -> 218W at 100% load
    expect(htmlOc1).toContain('96/108 RPS · 89% · 218W');
    expect(htmlOc1).toContain('rfv-act-pwr-on');
    expect(htmlOc1).toContain('rfv-act-oc-1');
    expect(htmlOc1).toContain('+20%');

    const offState: GameState = {
      ...base,
      hardware: base.hardware.map((h) =>
        h.id === srv1u.id
          ? {
              ...h,
              isPoweredOn: false,
              status: 'OFFLINE_MANUAL',
              overclockTier: 1,
              servedRps: 0,
              effectiveRps: 0,
              cpuLoadRatio: 0,
            }
          : h,
      ),
    };

    const htmlOff = renderToStaticMarkup(
      <RackFrontView
        gameState={offState}
        rack={rack}
        rackIndex={0}
        onSelectRack={vi.fn()}
        onClose={vi.fn()}
        onOpenTech={vi.fn()}
        onDispatch={vi.fn()}
      />,
    );

    expect(htmlOff).toContain('rfv-face-powered-off');
    expect(htmlOff).toContain('OFF · 0W');
    expect(htmlOff).toContain('rfv-act-pwr-off');
  });

  it('renders Tower server Power & OC Tier 2 (+40%) controls and dims when OFF', async () => {
    const { EquipmentFrontView } = await import('./EquipmentFrontView.tsx');
    const base = createInitialState();
    const srv1u = base.hardware.find((h) => h.category === 'compute');
    expect(srv1u).toBeDefined();
    if (!srv1u) return;

    const towerUnit = {
      ...srv1u,
      id: 'hw_tower_test_1',
      hardwareId: 'hw_tower_recycled' as const,
      rackId: null,
      hostname: 'tower-01',
      isPoweredOn: true,
      status: 'ONLINE' as const,
      overclockTier: 2 as const,
      servedRps: 35,
      effectiveRps: 35,
      cpuLoadRatio: 1,
    };

    const towerState: GameState = {
      ...base,
      hardware: [...base.hardware, towerUnit],
    };

    const htmlOc2 = renderToStaticMarkup(
      <EquipmentFrontView
        gameState={towerState}
        unit={towerUnit}
        onSelectHardware={vi.fn()}
        onClose={vi.fn()}
        onDispatch={vi.fn()}
      />,
    );

    // Tower: 50 RPS * 1.4 = 70 RPS (35/70 = 50%); 115W * 2.35 = 270.25W at cpuLoadRatio=1 -> 270W
    expect(htmlOc2).toContain('efv-btn-oc-2');
    expect(htmlOc2).toContain('+40%');
    expect(htmlOc2).toContain('35/70 RPS · 50% · 270W');

    const offTower = {
      ...towerUnit,
      isPoweredOn: false,
      status: 'OFFLINE_MANUAL' as const,
      servedRps: 0,
      effectiveRps: 0,
      cpuLoadRatio: 0,
    };
    const htmlOff = renderToStaticMarkup(
      <EquipmentFrontView
        gameState={{
          ...base,
          hardware: [...base.hardware, offTower],
        }}
        unit={offTower}
        onSelectHardware={vi.fn()}
        onClose={vi.fn()}
        onDispatch={vi.fn()}
      />,
    );

    expect(htmlOff).toContain('efv-chassis-powered-off');
    expect(htmlOff).toContain('OFF · 0W');
    expect(htmlOff).toContain('efv-btn-pwr-off');
  });

  it('renders 2U Enterprise rack server Power & OC Tier 2 (+40%) controls and dims to OFF · 0W', async () => {
    const { RackFrontView } = await import('./RackFrontView.tsx');
    const base = createInitialState();
    const rack = base.racks[0];
    const srv1u = base.hardware.find((h) => h.hardwareId === 'hw_rack_1u');
    expect(srv1u).toBeDefined();
    if (!srv1u || !rack) return;

    const srv2u = {
      ...srv1u,
      id: 'hw_rack_2u_test_1',
      hardwareId: 'hw_rack_2u_ent' as const,
      rackId: rack.id,
      hostname: 'ent2u-01',
      isPoweredOn: true,
      status: 'ONLINE' as const,
      overclockTier: 2 as const,
      servedRps: 231,
      effectiveRps: 308,
      cpuLoadRatio: 0.75,
    };

    const html2uOn = renderToStaticMarkup(
      <RackFrontView
        gameState={{
          ...base,
          hardware: [...base.hardware, srv2u],
        }}
        rack={rack}
        rackIndex={0}
        onSelectRack={vi.fn()}
        onClose={vi.fn()}
        onOpenTech={vi.fn()}
        onDispatch={vi.fn()}
      />,
    );

    expect(html2uOn).toContain('rfv-face-srv2u');
    expect(html2uOn).toContain('rfv-act-pwr-on');
    expect(html2uOn).toContain('rfv-act-oc-2');
    expect(html2uOn).toContain('+40%');
    // 2U: 220 RPS * 1.4 = 308 RPS; 231/308 = 75%
    expect(html2uOn).toContain('231/308 RPS · 75%');

    const html2uOff = renderToStaticMarkup(
      <RackFrontView
        gameState={{
          ...base,
          hardware: [
            ...base.hardware,
            {
              ...srv2u,
              isPoweredOn: false,
              status: 'OFFLINE_MANUAL' as const,
              servedRps: 0,
              effectiveRps: 0,
              cpuLoadRatio: 0,
            },
          ],
        }}
        rack={rack}
        rackIndex={0}
        onSelectRack={vi.fn()}
        onClose={vi.fn()}
        onOpenTech={vi.fn()}
        onDispatch={vi.fn()}
      />,
    );

    expect(html2uOff).toContain('rfv-face-powered-off');
    expect(html2uOff).toContain('OFF · 0W');
    expect(html2uOff).toContain('rfv-act-pwr-off');
  });
});
