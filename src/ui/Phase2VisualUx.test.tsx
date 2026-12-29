// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '../engine/index.ts';
import type { ActiveIncident, GameState } from '../engine/index.ts';
import { DebugTerminalModal } from './DebugTerminalModal.tsx';
import { HudOverlay } from './HudOverlay.tsx';

afterEach(() => {
  cleanup();
});

async function readTextRelative(relPath: string): Promise<string> {
  const fsMod = (await import(/* @vite-ignore */ 'node:' + 'fs')) as {
    readonly readFileSync: (path: string, enc: 'utf8') => string;
  };
  const filePath = new URL(relPath, import.meta.url).pathname;
  return fsMod.readFileSync(filePath, 'utf8');
}

function makeIncident(hardwareId: string): ActiveIncident {
  return {
    id: 'inc_test_1',
    incidentId: 'inc_disk_full_logs',
    targetHardwareId: hardwareId,
    startedAtTick: 12,
    remainingTicks: null,
    trafficMultiplier: null,
    availabilitySum: 0,
    availabilitySamples: 0,
    watchdogTriggered: false,
    rootCause: 'DISK_FULL',
    isPowerOff: false,
    discoveredClues: [],
    symptomText: 'Disco lleno en /var/log',
  };
}

function renderHud(state: GameState, onDispatch = vi.fn()) {
  return {
    onDispatch,
    ...render(
      <HudOverlay
        gameState={state}
        selectedHardwareId={null}
        selectedRackId={null}
        authUser={null}
        syncStatus="local"
        lastCloudSaveAt={null}
        onSelectHardware={vi.fn()}
        onSelectRack={vi.fn()}
        onDispatch={onDispatch}
        onReset={vi.fn()}
        onSignOut={vi.fn()}
        onManualSave={vi.fn()}
      />,
    ),
  };
}

describe('Phase 2 Visual & UX — Mobile-First Design System 2.0 (Gate 2)', () => {
  it('renders a single Unified Smart Alert Bar prioritizing blackout, dispatches RESET_BREAKER, and cycles via +N button', () => {
    const base = createInitialState({ initialBudget: 12_000 });
    const hwId = base.hardware[0].id;
    const state: GameState = {
      ...base,
      room: {
        ...base.room,
        isBreakerTripped: true,
        temperatureC: 72,
      },
      activeIncidents: [makeIncident(hwId)],
    };

    const { onDispatch } = renderHud(state);

    // Strictly ONE unified alert bar at a time (zero stacked alert banners)
    const bars = screen.getAllByTestId('hud-smart-alert-bar');
    expect(bars).toHaveLength(1);
    expect(bars[0].className).toContain('hud-breaker-alert');

    // Primary 1-tap blackout recovery dispatches RESET_BREAKER
    const resetBtn = within(bars[0]).getByRole('button', {
      name: /Rearmar Cuadro/i,
    });
    fireEvent.click(resetBtn);
    expect(onDispatch).toHaveBeenCalledWith({ type: 'RESET_BREAKER' });

    // Cycling button rotates to the next active alert
    const cycleBtn = screen.getByTestId('hud-alert-cycle-btn');
    fireEvent.click(cycleBtn);
    const cycledBar = screen.getByTestId('hud-smart-alert-bar');
    expect(cycledBar.className).not.toContain('hud-breaker-alert');
  });

  it('filters Shop catalog across all category tabs via real click interactions', () => {
    const state = createInitialState({ initialBudget: 20_000 });
    renderHud(state);

    fireEvent.click(screen.getByRole('button', { name: /Tienda/i }));
    const tablist = screen.getByRole('tablist');
    expect(tablist).toBeTruthy();

    for (const label of ['Servidores', 'Red', 'Clima', 'Energía', 'Racks']) {
      const tab = within(tablist).getByRole('tab', {
        name: new RegExp(label, 'i'),
      });
      fireEvent.click(tab);
      expect(tab.getAttribute('aria-selected')).toBe('true');
    }

    // Back to Racks tab shows rack cabinet purchase option
    expect(document.body.textContent).toContain('Armario Rack');
  });

  it('renders visual TechTreePanel with 4 DevOps branches, SVG connectors, and dispatches START_RESEARCH', () => {
    const state = createInitialState({ initialBudget: 20_000 });
    const { onDispatch } = renderHud(state);

    fireEvent.click(screen.getByRole('button', { name: /I\+D/i }));

    expect(document.body.textContent).toContain('Automatización & Scripts');
    expect(document.body.textContent).toContain('Hardware & Cómputo');
    expect(document.body.textContent).toContain('Energía & Clima');
    expect(document.body.textContent).toContain('Red & Escala');

    const connectors = document.querySelectorAll('svg.tt-connectors');
    expect(connectors.length).toBeGreaterThan(0);

    // Click first available research button
    const researchBtn = screen.getAllByRole('button', {
      name: /Investigar/i,
    })[0];
    fireEvent.click(researchBtn);
    expect(onDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'START_RESEARCH',
        techId: expect.any(String),
      }),
    );
  });

  it('filters Syslog entries by severity (ALL / INFO / WARN / ERR) with color-coded classes', () => {
    const base = createInitialState();
    const state: GameState = {
      ...base,
      logs: [
        { id: 1, tick: 1, level: 'INFO', source: 'boot', message: 'Sistema iniciado' },
        { id: 2, tick: 2, level: 'WARN', source: 'thermal', message: 'Temp elevada' },
        { id: 3, tick: 3, level: 'ERR', source: 'power', message: 'Disyuntor disparado' },
      ],
    };

    renderHud(state);
    fireEvent.click(screen.getByRole('button', { name: /Logs/i }));

    const filterGroup = screen.getByRole('group', {
      name: /Filtrar eventos de syslog/i,
    });
    expect(document.querySelectorAll('.hud-log-item')).toHaveLength(3);

    fireEvent.click(within(filterGroup).getByRole('button', { name: 'ERR' }));
    const errItems = document.querySelectorAll('.hud-log-item');
    expect(errItems).toHaveLength(1);
    expect(errItems[0].className).toContain('hud-log-err');
    expect(errItems[0].textContent).toContain('Disyuntor disparado');

    fireEvent.click(within(filterGroup).getByRole('button', { name: 'WARN' }));
    const warnItems = document.querySelectorAll('.hud-log-item');
    expect(warnItems).toHaveLength(1);
    expect(warnItems[0].className).toContain('hud-log-warn');

    fireEvent.click(within(filterGroup).getByRole('button', { name: 'INFO' }));
    const infoItems = document.querySelectorAll('.hud-log-item');
    expect(infoItems).toHaveLength(1);
    expect(infoItems[0].className).toContain('hud-log-info');
  });

  it('renders distinct multi-Era SSH terminal banners for Eras 1–4', () => {
    const expectedBanners: readonly { readonly era: 1 | 2 | 3 | 4; readonly banner: string }[] = [
      { era: 1, banner: 'Era 1 · Bare Metal Linux 5.15' },
      { era: 2, banner: 'Era 2 · Hypervisor KVM / Virtualización' },
      { era: 3, banner: 'Era 3 · Kubernetes Worker Node' },
      { era: 4, banner: 'Era 4 · GitOps Immutable Host' },
    ];

    for (const { era, banner } of expectedBanners) {
      const base = createInitialState();
      const hwId = base.hardware[0].id;
      const inc = makeIncident(hwId);
      const state: GameState = {
        ...base,
        currentEra: era,
        activeIncidents: [inc],
      };

      render(
        <DebugTerminalModal
          gameState={state}
          incidentId={inc.id}
          hardwareId={hwId}
          fallbackHostname="srv-01"
          onDispatch={vi.fn()}
          onClose={vi.fn()}
        />,
      );

      expect(document.body.textContent).toContain(banner);
      cleanup();
    }
  });

  it('verifies Slate-Steel Pixel Bevel v3.0 design tokens, reduced-motion CSS, top-right camera dock safe zone, and lens legend', async () => {
    const indexCss = await readTextRelative('../index.css');
    expect(indexCss).toContain('#1e3145');
    expect(indexCss).toContain('#263b52');
    expect(indexCss).toContain('--font-pixel');
    expect(indexCss).toContain('prefers-reduced-motion: reduce');

    const pixiCss = await readTextRelative('../canvas/pixiCanvas.css');
    expect(pixiCss).toContain('.pixi-camera-dock');
    expect(pixiCss).toContain('top: calc(104px + env(safe-area-inset-top))');
    expect(pixiCss.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/:hover\b/);

    const pixiTsx = await readTextRelative('../canvas/PixiCanvas.tsx');
    expect(pixiTsx).toContain('data-testid="pixi-lens-legend"');
    expect(pixiTsx).toContain('DevOpsIcons');
    expect(pixiTsx).toContain('#263B52');
    expect(pixiTsx).not.toContain('#111827');
  });
});
