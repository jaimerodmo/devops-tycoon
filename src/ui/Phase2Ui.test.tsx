import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  ONBOARDING_STEP_ORDER,
  ROOM_EXPANSIONS_BY_LEVEL,
} from '../data/index.ts';
import {
  applyAction,
  createInitialState,
  stepTick,
} from '../engine/index.ts';
import type { ActiveIncident, GameState } from '../engine/index.ts';
import { ContractsPanel } from './ContractsPanel.tsx';
import { EquipmentFrontView } from './EquipmentFrontView.tsx';
import { EraProgressSheet } from './EraProgressSheet.tsx';
import { HudOverlay } from './HudOverlay.tsx';
import { OnboardingOverlay } from './OnboardingOverlay.tsx';
import { PowerPanelSheet } from './PowerPanelSheet.tsx';
import { RackFrontView } from './RackFrontView.tsx';
import { TelemetryCharts } from './TelemetryCharts.tsx';

function makeDiagnosticIncident(
  id: string,
  targetHardwareId: string,
  rootCause: 'DISK_FULL' | 'OOM',
): ActiveIncident {
  return {
    id,
    incidentId:
      rootCause === 'DISK_FULL' ? 'inc_disk_full_logs' : 'inc_memory_leak_hang',
    targetHardwareId,
    startedAtTick: 15,
    remainingTicks: null,
    trafficMultiplier: null,
    availabilitySum: 0,
    availabilitySamples: 0,
    watchdogTriggered: false,
    rootCause,
    isPowerOff: false,
    discoveredClues: [],
    symptomText: 'Caída de RPS detectada',
  };
}

describe('Phase 2 UI Panels: Contracts, Telemetry SVG, Era Progress & Onboarding', () => {
  it('renders ContractsPanel with active starter + commercial contracts, ClientPortraitSvg, SLA bars, and offer board', () => {
    let state = createInitialState({ seed: 2026 });
    const firstOffer = state.contracts.availableOffers[0];
    expect(firstOffer).toBeDefined();
    state = applyAction(state, {
      type: 'ACCEPT_CONTRACT',
      offerId: firstOffer.offerId,
    });

    const html = renderToStaticMarkup(
      <ContractsPanel gameState={state} onDispatch={vi.fn()} />,
    );

    expect(html).toContain('data-testid="contracts-panel"');
    expect(html).toContain('CONTRATOS ACTIVOS');
    expect(html).toContain('TABLÓN DE OFERTAS');
    expect(html).toContain('1/2');
    expect(html).toContain('data-client-portrait="');
    expect(html).toContain('Rescindir');
    expect(html).toContain('Firmar');
    expect(html).toContain('Rechazar');
  });

  it('renders TelemetryCharts with 4 pure inline SVG sparklines and valid non-NaN geometry on both 1-sample and multi-tick states', () => {
    const fresh = createInitialState({ seed: 101 });
    const htmlFresh = renderToStaticMarkup(
      <TelemetryCharts gameState={fresh} />,
    );
    expect(htmlFresh).toContain('data-testid="telemetry-charts"');
    expect(htmlFresh).toContain('data-chart="money"');
    expect(htmlFresh).toContain('data-chart="power"');
    expect(htmlFresh).toContain('data-chart="temperature"');
    expect(htmlFresh).toContain('data-chart="sla"');
    expect(htmlFresh).toContain('data-icon="cash"');
    expect(htmlFresh).toContain('Caja');
    expect(htmlFresh).toContain('data-icon="bolt"');
    expect(htmlFresh).toContain('Potencia');
    expect(htmlFresh).toContain('data-icon="thermo"');
    expect(htmlFresh).toContain('Temp');
    expect(htmlFresh).toContain('data-icon="charts"');
    expect(htmlFresh).toContain('SLA');
    expect(htmlFresh).not.toContain('NaN');
    expect(htmlFresh).not.toContain('Infinity');

    let advanced = fresh;
    for (let i = 0; i < 65; i++) {
      advanced = stepTick(advanced);
    }
    const htmlAdvanced = renderToStaticMarkup(
      <TelemetryCharts gameState={advanced} />,
    );
    expect(htmlAdvanced).toContain('<polyline');
    expect(htmlAdvanced).toContain('<path');
    expect(htmlAdvanced).not.toContain('NaN');
    expect(htmlAdvanced).not.toContain('Infinity');
  });

  it('renders EraProgressSheet with room tier capacities, checklist, and enabled ADVANCE_ERA CTA when ready', () => {
    const base = createInitialState();
    const htmlLocked = renderToStaticMarkup(
      <EraProgressSheet
        gameState={base}
        onDispatch={vi.fn()}
        onOpenTech={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(htmlLocked).toContain('id="era-progress-sheet"');
    expect(htmlLocked).toContain('TIER 1');
    expect(htmlLocked).toContain('data-icon="research"');
    expect(htmlLocked).toContain('Abrir Árbol I+D');
    expect(htmlLocked).toContain('disabled=""');

    const readyState: GameState = {
      ...base,
      money: 15000,
      eraProgress: {
        ...base.eraProgress,
        sustainedRpsTicks: 180,
        sustainedTicksRequired: 180,
        sustainedRpsMet: true,
        slaMet: true,
        reputationMet: true,
        budgetMet: true,
        capstoneCompleted: true,
        canAdvance: true,
      },
    };
    const htmlReady = renderToStaticMarkup(
      <EraProgressSheet
        gameState={readyState}
        onDispatch={vi.fn()}
        onOpenTech={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(htmlReady).toContain('Avanzar a Era 2: Virtualización');
    expect(htmlReady).not.toContain('disabled=""');
  });

  it('renders OnboardingOverlay across all 5 steps and hides cleanly when completed or skipped', () => {
    const base = createInitialState();
    for (let i = 0; i < ONBOARDING_STEP_ORDER.length; i++) {
      const stepId = ONBOARDING_STEP_ORDER[i];
      const html = renderToStaticMarkup(
        <OnboardingOverlay
          onboarding={{
            completed: false,
            skipped: false,
            currentStepId: stepId,
            completedStepIds: ONBOARDING_STEP_ORDER.slice(0, i),
          }}
          onStepAction={vi.fn()}
          onSkip={vi.fn()}
        />,
      );
      expect(html).toContain(`data-onboarding-step="${stepId}"`);
      expect(html).toContain(`GUÍA ${i + 1}/5`);
      expect(html).toContain('Omitir');
    }

    const doneHtml = renderToStaticMarkup(
      <OnboardingOverlay
        onboarding={{
          ...base.onboarding,
          completed: true,
          currentStepId: null,
        }}
        onStepAction={vi.fn()}
        onSkip={vi.fn()}
      />,
    );
    expect(doneHtml).toBe('');

    const skippedHtml = renderToStaticMarkup(
      <OnboardingOverlay
        onboarding={{
          ...base.onboarding,
          skipped: true,
          currentStepId: null,
        }}
        onStepAction={vi.fn()}
        onSkip={vi.fn()}
      />,
    );
    expect(skippedHtml).toBe('');
  });
});

describe('Phase 2 Redesigned Mobile HUD, Operations 3-Tab Drawer, Diegetic Fronts & PowerPanel Fixes', () => {
  it('renders clean 2-row Top HUD, 3-tab Operations drawer, Era 2 Shop caps, and unified single-slot priority toast queue', () => {
    const base = createInitialState({ seed: 42 });
    const toastState: GameState = {
      ...base,
      tick: 30,
      engineer: {
        ...base.engineer,
        activeTask: {
          kind: 'install_hardware',
          label: 'Instalando Torre',
          targetHardwareId: null,
          targetDeliveryId: 'del_1',
          targetIncidentId: null,
          startedAtTick: 29,
          baseDurationTicks: 4,
          totalTicks: 4,
          remainingTicks: 3,
          hasRetried: false,
        },
      },
      lastActionResult: {
        accepted: false,
        actionType: 'BUY_SERVER',
        tick: 30,
        reason: 'Fondos insuficientes',
      },
    };

    const hudHtml = renderToStaticMarkup(
      <HudOverlay
        gameState={toastState}
        selectedHardwareId={null}
        selectedRackId={null}
        authUser={null}
        syncStatus="synced"
        lastCloudSaveAt={null}
        externalNotice="Contraseña actualizada correctamente."
        onDismissExternalNotice={vi.fn()}
        onSelectHardware={vi.fn()}
        onSelectRack={vi.fn()}
        onDispatch={vi.fn()}
        onReset={vi.fn()}
        onSignOut={vi.fn()}
        onManualSave={vi.fn()}
      />,
    );

    // 2-row Top HUD structure + unread news dot at tick > 0 + Era pill + Operations pill
    expect(hudHtml).toContain('hud-top-row-primary');
    expect(hudHtml).toContain('hud-top-row-secondary');
    expect(hudHtml).toContain('aria-controls="era-progress-sheet"');
    expect(hudHtml).toContain('aria-controls="traffic-monitor-sheet"');
    expect(hudHtml).toContain('hud-news-unread-dot');
    expect(hudHtml).not.toContain('hud-tariff-');

    // Unified single-slot priority toast queue: externalNotice wins, activeTask & rejected action are suppressed
    expect(hudHtml).toContain('data-testid="hud-toast-slot"');
    expect(hudHtml).toContain('Contraseña actualizada correctamente.');
    expect(hudHtml).not.toContain('Tarea: Instalando Torre');
    expect(hudHtml).not.toContain('Fondos insuficientes');

    // 3-tab Operations drawer rendering Contratos and Gráficas
    const opsContractsHtml = renderToStaticMarkup(
      <HudOverlay
        gameState={toastState}
        selectedHardwareId={null}
        selectedRackId={null}
        authUser={null}
        syncStatus="local"
        lastCloudSaveAt={null}
        initialOpenTab="ops"
        initialOpsSubTab="contracts"
        onSelectHardware={vi.fn()}
        onSelectRack={vi.fn()}
        onDispatch={vi.fn()}
        onReset={vi.fn()}
        onSignOut={vi.fn()}
        onManualSave={vi.fn()}
      />,
    );
    expect(opsContractsHtml).toContain('hud-ops-tabs');
    expect(opsContractsHtml).toContain('📊 Tráfico');
    expect(opsContractsHtml).toContain('📑 Contratos');
    expect(opsContractsHtml).toContain('📈 Gráficas');
    expect(opsContractsHtml).toContain('data-testid="contracts-panel"');

    const opsChartsHtml = renderToStaticMarkup(
      <HudOverlay
        gameState={toastState}
        selectedHardwareId={null}
        selectedRackId={null}
        authUser={null}
        syncStatus="local"
        lastCloudSaveAt={null}
        initialOpenTab="ops"
        initialOpsSubTab="charts"
        onSelectHardware={vi.fn()}
        onSelectRack={vi.fn()}
        onDispatch={vi.fn()}
        onReset={vi.fn()}
        onSignOut={vi.fn()}
        onManualSave={vi.fn()}
      />,
    );
    expect(opsChartsHtml).toContain('data-testid="telemetry-charts"');

    // Era 2 Shop shows Blade Hypervisor and dynamic Tier-II cabinet cap (6)
    const era2State: GameState = {
      ...base,
      currentEra: 2,
      room: { ...base.room, roomTier: 2 },
      research: {
        ...base.research,
        completedTechIds: ['tech_hypervisor_type1'],
      },
    };
    const shopEra2Html = renderToStaticMarkup(
      <HudOverlay
        gameState={era2State}
        selectedHardwareId={null}
        selectedRackId={null}
        authUser={null}
        syncStatus="local"
        lastCloudSaveAt={null}
        initialOpenTab="shop"
        onSelectHardware={vi.fn()}
        onSelectRack={vi.fn()}
        onDispatch={vi.fn()}
        onReset={vi.fn()}
        onSignOut={vi.fn()}
        onManualSave={vi.fn()}
      />,
    );
    expect(shopEra2Html).toContain('Tienda Era 2');
    expect(shopEra2Html).toContain('Host Blade Hipervisor');
    expect(shopEra2Html).toContain('shop-room-expansion-card');
    expect(shopEra2Html).toContain(
      `/${ROOM_EXPANSIONS_BY_LEVEL[era2State.room.roomExpansionLevel].maxCabinets} en sala`,
    );
  });

  it('shows Eco Rack toggle, real UPS battery %, and multi-incident chip in RackFrontView & EquipmentFrontView, plus grid CTA row in PowerPanelSheet', () => {
    const base = createInitialState();
    const rack = base.racks[0];
    const srv = base.hardware.find((h) => h.hardwareId === 'hw_rack_1u')!;
    const rackUps = {
      ...srv,
      id: 'ups_rack_1',
      hardwareId: 'hw_ups_basic' as const,
      category: 'power' as const,
      hostname: 'ups-2u-01',
      rackUnits: 2,
      status: 'ONLINE' as const,
    };
    const floorUps = {
      ...srv,
      id: 'ups_floor_1',
      hardwareId: 'hw_ups_floor' as const,
      category: 'power' as const,
      hostname: 'ups-floor-01',
      rackId: null,
      rackUnits: 0,
      status: 'ONLINE' as const,
    };
    const floorTower = {
      ...srv,
      id: 'tower_floor_1',
      hardwareId: 'hw_tower_recycled' as const,
      category: 'compute' as const,
      hostname: 'tower-01',
      rackId: null,
      rackUnits: 0,
      status: 'DEGRADED' as const,
    };

    const state: GameState = {
      ...base,
      racks: [
        {
          ...rack,
          installedHardwareIds: [...rack.installedHardwareIds, rackUps.id],
          payloadUsedU: 3,
          payloadFreeU: 1,
        },
      ],
      room: {
        ...base.room,
        upsBatteryPercent: 63,
        upsBatteryCapacityWh: 600,
        upsBatteryWh: 378,
        gridTierId: 'grid_tier_2_tri',
      },
      hardware: [...base.hardware, rackUps, floorUps, floorTower],
      activeIncidents: [
        makeDiagnosticIncident('inc_a', srv.id, 'DISK_FULL'),
        makeDiagnosticIncident('inc_b', srv.id, 'OOM'),
        makeDiagnosticIncident('inc_c', floorTower.id, 'DISK_FULL'),
        makeDiagnosticIncident('inc_d', floorTower.id, 'OOM'),
      ],
    };

    // RackFrontView: Eco Rack toggle, ⚠ 2 fallos chip, real 63% UPS LCD
    const rackHtml = renderToStaticMarkup(
      <RackFrontView
        gameState={state}
        rack={state.racks[0]}
        rackIndex={0}
        onSelectRack={vi.fn()}
        onClose={vi.fn()}
        onOpenTech={vi.fn()}
        onOpenDebug={vi.fn()}
        onDispatch={vi.fn()}
      />,
    );
    expect(rackHtml).toContain('🌿 Eco Rack');
    expect(rackHtml).toContain('⚠ 2 fallos');
    expect(rackHtml).toContain('63%');

    // EquipmentFrontView (Floor UPS): real 63% LCD
    const floorUpsHtml = renderToStaticMarkup(
      <EquipmentFrontView
        gameState={state}
        unit={floorUps}
        onSelectHardware={vi.fn()}
        onClose={vi.fn()}
        onOpenDebug={vi.fn()}
        onDispatch={vi.fn()}
      />,
    );
    expect(floorUpsHtml).toContain('63%');

    // EquipmentFrontView (Floor Tower): ⚠ 2 fallos multi-incident chip
    const floorTowerHtml = renderToStaticMarkup(
      <EquipmentFrontView
        gameState={state}
        unit={floorTower}
        onSelectHardware={vi.fn()}
        onClose={vi.fn()}
        onOpenDebug={vi.fn()}
        onDispatch={vi.fn()}
      />,
    );
    expect(floorTowerHtml).toContain('⚠ 2 fallos');

    // PowerPanelSheet: renders real 63% UPS reserve + grid upgrade CTA row cleanly
    const powerHtml = renderToStaticMarkup(
      <PowerPanelSheet
        gameState={state}
        onClose={vi.fn()}
        onOpenShop={vi.fn()}
        onOpenTech={vi.fn()}
        onDispatch={vi.fn()}
      />,
    );
    expect(powerHtml).toContain('63%');
    expect(powerHtml).toContain('hud-grid-cta-row');
  });
});

describe('Phase 2 Mobile-First CSS, Dead Code Removal, Z-Index Scale & PWA Asset Audit', () => {
  it('enforces zero :hover rules, zero ::after hitbox hacks, scroll containment, dead file deletion, and valid PNG PWA icons', async () => {
    const fsModName = 'node:' + 'fs';
    const nodeFs = (await import(/* @vite-ignore */ fsModName)) as {
      readFileSync(filePath: string, encoding?: string): string | Uint8Array;
      existsSync(filePath: string): boolean;
    };

    const readUtf8 = (relativeUrl: string): string =>
      nodeFs.readFileSync(
        new URL(relativeUrl, import.meta.url).pathname,
        'utf8',
      ) as string;

    const cssFiles = [
      './hud.css',
      './worldNewsModal.css',
      './contractsPanel.css',
      './telemetryCharts.css',
      './eraProgressSheet.css',
      './onboardingOverlay.css',
      './rackFrontView.css',
      './equipmentFrontView.css',
      './debugTerminal.css',
    ];

    for (const rel of cssFiles) {
      const css = readUtf8(rel);
      const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
      expect(css.length, `${rel} must be non-empty`).toBeGreaterThan(50);
      expect(cssNoComments, `${rel} must not depend on :hover`).not.toMatch(
        /:hover\b/,
      );
    }

    const hudCss = readUtf8('./hud.css');
    const debugCss = readUtf8('./debugTerminal.css');
    const shiftCss = readUtf8('./shiftHandoverModal.css');
    const pmCss = readUtf8('./postmortemModal.css');
    expect(hudCss).not.toContain('.hud-pill-btn::after');
    expect(hudCss).not.toContain('.hud-tariff-chip');
    expect(hudCss).toContain('overscroll-behavior: contain');
    expect(hudCss).toContain('touch-action: pan-y');
    expect(hudCss).toContain('z-index: 35');
    expect(hudCss).toContain('z-index: 50');
    expect(debugCss).toContain('z-index: 50');
    expect(shiftCss).toContain('pointer-events: auto;');
    expect(shiftCss).toContain('z-index: 110;');
    expect(pmCss).toContain('pointer-events: auto;');
    const hudRootBlock = hudCss.match(/\.hud-root\s*\{[^}]*\}/)?.[0] ?? '';
    expect(hudRootBlock).not.toContain('z-index:');

    // Dead files permanently removed
    expect(
      nodeFs.existsSync(new URL('../App.css', import.meta.url).pathname),
    ).toBe(false);
    expect(
      nodeFs.existsSync(new URL('./tariffMeta.ts', import.meta.url).pathname),
    ).toBe(false);

    // PWA manifest, index.html, and PNG icon files (valid PNG magic bytes)
    const indexHtml = readUtf8('../../index.html');
    const manifestJson = readUtf8('../../public/manifest.webmanifest');
    expect(indexHtml).toContain('/icon-180.png');
    expect(indexHtml).toContain('/icon-192.png');
    expect(manifestJson).toContain('/icon-192.png');
    expect(manifestJson).toContain('/icon-512.png');
    expect(manifestJson).toContain('"purpose": "maskable"');

    const expectedPngMagic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    for (const size of [180, 192, 512]) {
      const iconPath = new URL(
        `../../public/icon-${size}.png`,
        import.meta.url,
      ).pathname;
      expect(nodeFs.existsSync(iconPath), `Missing icon-${size}.png`).toBe(
        true,
      );
      const rawBytes = nodeFs.readFileSync(iconPath) as Uint8Array;
      expect(Array.from(rawBytes.slice(0, 8))).toEqual(expectedPngMagic);
    }
  });
});
