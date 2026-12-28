import { describe, expect, it } from 'vitest';
import { createInitialState } from '../engine/index.ts';
import type { GameState } from '../engine/index.ts';
import { resolveIsoFacing } from './DevOpsEngineerSprite.ts';
import { createMaterialTextureAtlas } from './materialTextures.ts';
import { ERA_THEMES, PALETTE } from './palette.ts';
import { computeStructuralSpritesSignature } from './ServerRoomScene.ts';

async function readTextRelative(relPath: string): Promise<string> {
  const fsMod = (await import(/* @vite-ignore */ 'node:' + 'fs')) as {
    readonly readFileSync: (path: string, enc: 'utf8') => string;
  };
  const filePath = new URL(relPath, import.meta.url).pathname;
  return fsMod.readFileSync(filePath, 'utf8');
}

describe('Phase 2 PixiJS 8 Option A Redesign — Dirty Flags, 4-Dir Rig, Textures & Accessibility (Gate 2)', () => {
  it('keeps computeStructuralSpritesSignature 100% invariant to volatile telemetry (temp, load, drops, rate-limit)', () => {
    const base = createInitialState({ initialBudget: 10_000 });
    const sigBase = computeStructuralSpritesSignature(base, null, null);

    // Mutate temperature (+1°C, +5°C), CPU load (+25%, +50%), 503 drops, network drops, rate-limit ticks
    const mutatedTelemetry: GameState = {
      ...base,
      room: {
        ...base.room,
        temperatureC: base.room.temperatureC + 5,
      },
      traffic: {
        ...base.traffic,
        networkDroppedRps: 42.5,
        rateLimitRemainingTicks: 18,
      },
      hardware: base.hardware.map((hw, i) =>
        i === 0
          ? {
              ...hw,
              cpuLoadRatio: Math.min(1, hw.cpuLoadRatio + 0.5),
              dropped503Rps: 12.3,
            }
          : hw,
      ),
    };

    expect(computeStructuralSpritesSignature(mutatedTelemetry, null, null)).toBe(
      sigBase,
    );

    // Single +1°C step also yields identical signature (0 rebuilds)
    const plusOneDegree: GameState = {
      ...base,
      room: { ...base.room, temperatureC: base.room.temperatureC + 1 },
    };
    expect(computeStructuralSpritesSignature(plusOneDegree, null, null)).toBe(
      sigBase,
    );

    // Structural mutations DO invalidate the signature
    const hwId = base.hardware[0].id;
    expect(computeStructuralSpritesSignature(base, hwId, null)).not.toBe(sigBase);

    const tripped: GameState = {
      ...base,
      room: { ...base.room, isBreakerTripped: true },
    };
    expect(computeStructuralSpritesSignature(tripped, null, null)).not.toBe(
      sigBase,
    );

    const poweredOff: GameState = {
      ...base,
      hardware: base.hardware.map((hw, i) =>
        i === 0 ? { ...hw, isPoweredOn: false } : hw,
      ),
    };
    expect(computeStructuralSpritesSignature(poweredOff, null, null)).not.toBe(
      sigBase,
    );

    const withIncident: GameState = {
      ...base,
      activeIncidents: [
        {
          id: 'inc_sig_1',
          incidentId: 'inc_disk_full_logs',
          targetHardwareId: hwId,
          startedAtTick: 5,
          remainingTicks: null,
          trafficMultiplier: null,
          availabilitySum: 0,
          availabilitySamples: 0,
          watchdogTriggered: false,
          rootCause: 'DISK_FULL',
          isPowerOff: false,
          discoveredClues: [],
          symptomText: 'Logs llenos',
        },
      ],
    };
    expect(computeStructuralSpritesSignature(withIncident, null, null)).not.toBe(
      sigBase,
    );
  });

  it('resolves all 4 isometric engineer facing quadrants including back-3/4 view toward back walls', () => {
    const origin = { gx: 3, gy: 3 };

    // Toward front-right (+gx, 0)
    expect(resolveIsoFacing(origin, { gx: 4, gy: 3 })).toEqual({
      facingX: 1,
      facingBack: false,
    });
    // Toward front-left (0, +gy)
    expect(resolveIsoFacing(origin, { gx: 3, gy: 4 })).toEqual({
      facingX: -1,
      facingBack: false,
    });
    // Toward back-right (0, -gy) -> facingBack true
    expect(resolveIsoFacing(origin, { gx: 3, gy: 2 })).toEqual({
      facingX: 1,
      facingBack: true,
    });
    // Toward back-left (-gx, 0) -> facingBack true
    expect(resolveIsoFacing(origin, { gx: 2, gy: 3 })).toEqual({
      facingX: -1,
      facingBack: true,
    });
    // Straight toward back corner (-1, -1) -> facingBack true
    expect(resolveIsoFacing(origin, { gx: 2, gy: 2 }).facingBack).toBe(true);
    // Straight toward front corner (+1, +1) -> facingBack false
    expect(resolveIsoFacing(origin, { gx: 4, gy: 4 }).facingBack).toBe(false);
  });

  it('unifies v3.0 studio slate palette (#1E3145 / #263B52) across PALETTE, ERA_THEMES, and PixiCanvas', async () => {
    expect(PALETTE.bgDeep).toBe(0x1e3145);
    expect(PALETTE.bgMid).toBe(0x263b52);

    const scenarioNames = new Set([
      ERA_THEMES[1].scenarioName,
      ERA_THEMES[2].scenarioName,
      ERA_THEMES[3].scenarioName,
      ERA_THEMES[4].scenarioName,
    ]);
    expect(scenarioNames.size).toBe(4);

    const floorZones = new Set([
      ERA_THEMES[1].floorZoneA,
      ERA_THEMES[2].floorZoneA,
      ERA_THEMES[3].floorZoneA,
      ERA_THEMES[4].floorZoneA,
    ]);
    expect(floorZones.size).toBe(4);

    const pixiCanvas = await readTextRelative('./PixiCanvas.tsx');
    expect(pixiCanvas).toContain('#263B52');
    expect(pixiCanvas).not.toContain('#111827');
  });

  it('provides dedicated blade2u sprite without per-sprite TextStyle and headless-safe MaterialTextureAtlas', async () => {
    const hwSpritesSrc = await readTextRelative('./hardwareSprites.ts');
    expect(hwSpritesSrc).toContain('hw_blade_hypervisor');
    expect(hwSpritesSrc).toContain("'blade2u'");
    expect(hwSpritesSrc).not.toContain('new TextStyle(');

    const atlas = createMaterialTextureAtlas();
    expect(() => atlas.destroy()).not.toThrow();
  });

  it('guards overload/blackout strobes with prefersReducedMotion and removes duplicate headerPill', async () => {
    const sceneSrc = await readTextRelative('./ServerRoomScene.ts');
    expect(sceneSrc).toContain('syncSceneIncremental(');
    expect(sceneSrc).not.toContain('positionHeatWaves(');
    expect(sceneSrc).not.toContain('headerPill');
    expect(sceneSrc).toContain('updateWallEraPlaque');
    expect(sceneSrc).toContain('this.prefersReducedMotion');
    expect(sceneSrc).toContain('this.materialAtlas.destroy()');
    expect(sceneSrc).toContain('this.pixelAtlas.destroy()');
  });
});
