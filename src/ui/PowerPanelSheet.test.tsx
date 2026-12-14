import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { createInitialState } from '../engine/index.ts';
import type { GameState } from '../engine/index.ts';
import { HudOverlay } from './HudOverlay.tsx';
import { PowerPanelSheet } from './PowerPanelSheet.tsx';

function makeState(overrides?: {
  readonly tick?: number;
  readonly money?: number;
  readonly room?: Partial<GameState['room']>;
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
  };
}

describe('Electrical Top HUD & PowerPanelSheet', () => {
  it('renders clickable power pill with tariff indicator and conditional UPS discharge dot', () => {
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
    expect(htmlNormal).toContain('hud-tariff-valley');
    expect(htmlNormal).not.toContain('hud-ups-discharge-dot');
    expect(htmlNormal).not.toContain('⚡ Rearmar Cuadro');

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

    expect(htmlDischarging).toContain('hud-tariff-peak');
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
    expect(html).toContain('⚡ Rearmar Cuadro');
  });

  it('renders PowerPanelSheet with load breakdown, Eco Mode, tariff cycle, UPS state, and grid upgrade', () => {
    const state = makeState({
      tick: 35, // Inside TARIFF_PEAK (30..59 -> 25t remaining)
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
    });

    const html = renderToStaticMarkup(
      <PowerPanelSheet
        gameState={state}
        onClose={vi.fn()}
        onOpenShop={vi.fn()}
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
    expect(html).toContain('🌿 Modo Eco');
    expect(html).toContain('Recorte:');
    expect(html).toContain('Hora Punta');
    expect(html).toContain('x2.3');
    expect(html).toContain('25t');
    expect(html).toContain('80%');
    expect(html).toContain('Absorbiendo pico');
    expect(html).toContain('8 kW Trifásica');
    expect(html).toContain('8 kW');
    expect(html).toContain('$0.65/t');
    expect(html).toContain('Contratar ($650)');
  });
});
