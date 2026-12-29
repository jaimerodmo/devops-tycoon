import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_AUDIO_SETTINGS } from '../audio/index.ts';
import { applyAction, createInitialState } from '../engine/index.ts';
import type { GameState, HardwareInstance } from '../engine/index.ts';
import { HudOverlay } from '../ui/HudOverlay.tsx';
import { ProfileSheet } from '../ui/ProfileSheet.tsx';
import { resolveIncidentVisualKind } from './hardwareSprites.ts';
import {
  COOLING_SLOTS,
  POWER_SLOTS,
  cycleTacticalViewLens,
  easeInOutCubic,
  findIsoPath,
  isoToScreen,
  screenToIso,
  tileKey,
} from './isoMath.ts';
import {
  ERA_THEMES,
  PALETTE,
  getEraVisualTheme,
  getLedColors,
} from './palette.ts';
import {
  computeElectricalBuses,
  computeThermalField,
  mapLoadRatioToBusColor,
  mapTempToHeatmapColor,
  type TacticalMachineSource,
} from './tacticalOverlay.ts';

async function readTextRelative(relPath: string): Promise<string> {
  const fsMod = (await import(/* @vite-ignore */ 'node:' + 'fs')) as {
    readonly readFileSync: (path: string, enc: 'utf8') => string;
  };
  const filePath = new URL(relPath, import.meta.url).pathname;
  return fsMod.readFileSync(filePath, 'utf8');
}

describe('Phase 3 — Art Direction, Isometric Math, Tactical Overlays & Mobile GPU Guardrails', () => {
  it('maintains isometric projection round-trip, obstacle-aware BFS pathing, easeInOutCubic, and Tier 1-4 slot expansion', () => {
    // 2:1 projection round-trip (14x14)
    for (let gx = 0; gx < 14; gx++) {
      for (let gy = 0; gy < 14; gy++) {
        const pt = isoToScreen(gx, gy);
        const inv = screenToIso(pt.x, pt.y);
        expect(inv.gx).toBeCloseTo(gx, 4);
        expect(inv.gy).toBeCloseTo(gy, 4);
      }
    }

    // Obstacle-avoiding BFS path
    const blocked = new Set<string>([tileKey(3, 2), tileKey(4, 2)]);
    const path = findIsoPath({ gx: 2, gy: 2 }, { gx: 5, gy: 2 }, blocked);
    expect(path.length).toBeGreaterThan(2);
    for (const step of path) {
      expect(blocked.has(tileKey(step.gx, step.gy))).toBe(false);
    }

    // Easing curve bounds & symmetry
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 5);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.25) + easeInOutCubic(0.75)).toBeCloseTo(1, 5);

    // Tactical lens cycle
    expect(cycleTacticalViewLens('normal')).toBe('thermal');
    expect(cycleTacticalViewLens('thermal')).toBe('electrical');
    expect(cycleTacticalViewLens('electrical')).toBe('normal');

    // Tier 3–4 room expansion slots
    expect(COOLING_SLOTS).toHaveLength(4);
    expect(POWER_SLOTS).toHaveLength(4);
  });

  it('defines distinct Era 1-4 architectural visual themes and maps OFFLINE_FAULT sprites & LEDs accurately', () => {
    const e1 = getEraVisualTheme(1);
    const e2 = getEraVisualTheme(2);
    const e3 = getEraVisualTheme(3);
    const e4 = getEraVisualTheme(4);

    expect(Object.keys(ERA_THEMES)).toHaveLength(4);
    expect(e1.hasWallMoldings).toBe(false);
    expect(e2.hasWallMoldings).toBe(false);
    expect(e2.hasFloorChannels).toBe(false);
    expect(e3.hasFloorChannels).toBe(false);
    expect(e3.hasHolographicSloBar).toBe(false);
    expect(e4.hasHolographicSloBar).toBe(true);
    expect(new Set([e1.floorZoneA, e2.floorZoneA, e3.floorZoneA, e4.floorZoneA]).size).toBe(4);

    const state = createInitialState();
    const baseCompute = state.hardware.find((h) => h.category === 'compute')!;

    // Manually powered OFF -> all 4 LEDs extinguished
    const offUnit: HardwareInstance = {
      ...baseCompute,
      isPoweredOn: false,
      status: 'OFFLINE_MANUAL',
    };
    expect(getLedColors(offUnit, false, 0)).toEqual([
      PALETTE.ledExtinguished,
      PALETTE.ledExtinguished,
      PALETTE.ledExtinguished,
      PALETTE.ledExtinguished,
    ]);

    // OFFLINE_FAULT -> red fault LED + psu_burnout smoke/spark visual kind
    const faultUnit: HardwareInstance = {
      ...baseCompute,
      isPoweredOn: true,
      status: 'OFFLINE_FAULT',
    };
    expect(getLedColors(faultUnit, true, 0)[0]).toBe(PALETTE.ledRed);
    expect(resolveIncidentVisualKind(faultUnit)).toBe('psu_burnout');

    // Overclock Tier 1 & Tier 2 distinct LED accents
    const onlineUnit: HardwareInstance = {
      ...baseCompute,
      isPoweredOn: true,
      status: 'ONLINE',
    };
    expect(getLedColors(onlineUnit, false, 1)[0]).toBe(PALETTE.ocTier1Bright);
    expect(getLedColors(onlineUnit, false, 2)[0]).toBe(PALETTE.ocTier2);
  });

  it('computes accurate 8x8 thermal heatmaps and color-coded electrical bus overlays', () => {
    let state = createInitialState();
    const server = state.hardware.find((h) => h.category === 'compute')!;
    state = applyAction(state, {
      type: 'SET_SERVER_OVERCLOCK',
      nodeId: server.id,
      tier: 2,
    });
    const hotServer: HardwareInstance = {
      ...state.hardware.find((h) => h.id === server.id)!,
      cpuLoadRatio: 0.95,
    };
    const acUnit = state.hardware.find((h) => h.category === 'cooling');

    const hotState: GameState = {
      ...state,
      room: {
        ...state.room,
        temperatureC: 35,
        totalPowerWatts: 900,
        contractedGridWatts: 1000,
      },
      hardware: state.hardware.map((h) => (h.id === hotServer.id ? hotServer : h)),
    };

    const sources: TacticalMachineSource[] = [
      {
        id: 'rack-1',
        kind: 'rack',
        label: 'R1',
        gx: 3,
        gy: 2,
        anchor: isoToScreen(3, 2, 36),
        units: [hotServer],
      },
    ];
    if (acUnit) {
      sources.push({
        id: acUnit.id,
        kind: 'ac',
        label: 'AC-1',
        gx: 4,
        gy: 0,
        anchor: isoToScreen(4, 0, 56),
        units: [acUnit],
      });
    }

    const thermalField = computeThermalField(hotState, sources);
    expect(thermalField.tiles).toHaveLength(196);
    expect(thermalField.hotspots.length).toBeGreaterThanOrEqual(1);
    expect(thermalField.hotspots[0].text).toContain('°C');

    const rackTile = thermalField.tiles.find((t) => t.gx === 3 && t.gy === 2)!;
    const farTile = thermalField.tiles.find((t) => t.gx === 0 && t.gy === 13)!;
    expect(rackTile.localTempC).toBeGreaterThan(farTile.localTempC);

    expect(mapTempToHeatmapColor(22).color).toBe(0x0284c7);
    expect(mapTempToHeatmapColor(32).color).toBe(PALETTE.power);
    expect(mapTempToHeatmapColor(39).color).toBe(PALETTE.danger);

    // Electrical buses
    expect(mapLoadRatioToBusColor(0.5, false)).toBe(PALETTE.ledGreen);
    expect(mapLoadRatioToBusColor(0.82, false)).toBe(PALETTE.power);
    expect(mapLoadRatioToBusColor(1.05, false)).toBe(PALETTE.danger);
    expect(mapLoadRatioToBusColor(0.5, true)).toBe(0x475569);

    const panelPt = isoToScreen(1.89, -0.34, 70);
    const electrical = computeElectricalBuses(hotState, panelPt, sources);
    expect(electrical.segments.length).toBeGreaterThanOrEqual(1);
    expect(electrical.segments[0].label).toMatch(/W · \d+%/);
  });

  it('renders mobile-first Audio Procedural controls in ProfileSheet and Thermal Lens CTA in HudOverlay', () => {
    const profileHtml = renderToStaticMarkup(
      <ProfileSheet
        isOpen={true}
        authUser={{ id: 'u1', email: 'sre@cpd.dev', username: 'sre_lead' }}
        syncStatus="synced"
        lastCloudSaveAt="2026-12-22T06:00:00Z"
        currentTick={120}
        audioSettings={DEFAULT_AUDIO_SETTINGS}
        onUpdateAudioSettings={() => undefined}
        onTestAudio={() => undefined}
        onClose={() => undefined}
        onSignOut={async () => undefined}
        onManualSave={async () => undefined}
        onReset={() => undefined}
      />,
    );

    expect(profileHtml).toContain('Audio Procedural');
    expect(profileHtml).toContain('Sonido ON');
    expect(profileHtml).toContain('Volumen general');
    expect(profileHtml).toContain('Volumen de efectos SFX');
    expect(profileHtml).toContain('Volumen de ambiente de sala');
    expect(profileHtml).toContain('Probar');

    const hudHtml = renderToStaticMarkup(
      <HudOverlay
        gameState={createInitialState()}
        selectedHardwareId={null}
        selectedRackId={null}
        authUser={{ id: 'u1', email: 'sre@cpd.dev', username: 'sre_lead' }}
        syncStatus="synced"
        lastCloudSaveAt={null}
        viewLens="thermal"
        onSetViewLens={() => undefined}
        audioSettings={DEFAULT_AUDIO_SETTINGS}
        onUpdateAudioSettings={() => undefined}
        onPlaySfx={() => undefined}
        onSelectHardware={() => undefined}
        onSelectRack={() => undefined}
        onDispatch={() => undefined}
        onReset={() => undefined}
        onSignOut={async () => undefined}
        onManualSave={async () => undefined}
      />,
    );
    expect(hudHtml).toContain('hud-root');
  });

  it('certifies Phase 3 mobile GPU, particle pool <= 40, zero per-build TextStyle, #0f172a outline, and zero :hover invariants', async () => {
    const sceneSrc = await readTextRelative('./ServerRoomScene.ts');
    const spritesSrc = await readTextRelative('./hardwareSprites.ts');
    const pixiCanvasSrc = await readTextRelative('./PixiCanvas.tsx');
    const hudCss = await readTextRelative('../ui/hud.css');

    // 1. Strict particle pool <= 40 in ServerRoomScene.ts
    const trafficCap = Number(
      sceneSrc.match(/MAX_TRAFFIC_PARTICLES\s*=\s*(\d+)/)?.[1] ?? 999,
    );
    const fxCap = Number(
      sceneSrc.match(/MAX_FX_PARTICLES\s*=\s*(\d+)/)?.[1] ?? 999,
    );
    const codeCap = Number(
      sceneSrc.match(/MAX_CODE_PARTICLES\s*=\s*(\d+)/)?.[1] ?? 999,
    );
    expect(trafficCap + fxCap + codeCap).toBeLessThanOrEqual(40);

    // 2. Dirty-flag incremental rendering active & stuttering positionHeatWaves removed
    expect(sceneSrc).toContain('syncSceneIncremental(');
    expect(sceneSrc).not.toContain('positionHeatWaves(');

    // 3. Zero per-build `new TextStyle(` allocations in hardwareSprites.ts
    expect(spritesSrc).not.toContain('new TextStyle(');

    // 4. PixiCanvas mobile GPU caps, fallback, context recovery, and canonical #0f172a outline
    expect(pixiCanvasSrc).toContain(
      'resolution: Math.min(window.devicePixelRatio || 1, 2)',
    );
    expect(pixiCanvasSrc).toContain("preference: ['webgl', 'canvas']");
    expect(pixiCanvasSrc).toContain('forceResync()');
    expect(pixiCanvasSrc).not.toContain('#111827');

    // 5. Zero :hover selectors in hud.css (Mobile-First mandate)
    expect(hudCss).not.toContain(':hover');
  });
});
