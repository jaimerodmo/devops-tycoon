import { describe, expect, it } from 'vitest';
import { CREW_ROLES } from '../../data/index.ts';
import { DESK_SEAT_TILE, DESK_TILE } from '../isoMath.ts';
import { resolveThermalTileSpriteId } from '../tacticalOverlay.ts';
import {
  BASE_CHARACTER_POSES,
  CHARACTER_DIRECTIONS,
  CHARACTER_PERSONA_IDS,
  DEFAULT_PIXEL_INK_HEX,
  MAX_ATLAS_VRAM_BYTES,
  PixelAtlas,
  bakeCharacterAtlas,
  bakeHardwareAtlas,
  bakeOfficeAtlas,
  bakeRoomAtlas,
  bakeVfxAtlas,
  buildAlertBubbleBuffer,
  buildArcBurstBuffer,
  buildBeaconHaloBuffer,
  buildCableBubbleBuffer,
  buildCharacterShadowBuffer,
  buildCharacterSpriteBuffer,
  buildCheckBubbleBuffer,
  buildCodeGlyphBuffer,
  buildCoolSpeckBuffer,
  buildCourierSpriteBuffer,
  buildDiskBubbleBuffer,
  buildDustSpeckBuffer,
  buildFlameFrameBuffer,
  buildHeatWaveStripBuffer,
  buildHeatWispFrameBuffer,
  buildIncomeBubbleBuffer,
  buildSmokeFrameBuffer,
  buildSparkFrameBuffer,
  buildStarParticleBuffer,
  buildSteamFrameBuffer,
  buildTacticalElecNodeBuffer,
  buildTacticalFlowDotBuffer,
  buildWrenchBubbleBuffer,
  getCharacterAtlasSpriteIds,
  getVfxAtlasSpriteIds,
  rgbaAlpha,
  rgbaToHex,
  type AtlasSpriteRect,
  type PixelBuffer,
} from './index.ts';

async function readTextRelative(relPath: string): Promise<string> {
  const fsMod = (await import(/* @vite-ignore */ 'node:' + 'fs')) as {
    readonly readFileSync: (path: string, enc: 'utf8') => string;
  };
  const filePath = new URL(relPath, import.meta.url).pathname;
  return fsMod.readFileSync(filePath, 'utf8');
}

function bufferSignature(buf: PixelBuffer): string {
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < buf.data.length; i++) {
    hash ^= buf.data[i];
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return `${buf.width}x${buf.height}:${buf.countOpaquePixels()}:${hash.toString(16)}`;
}

function countPureBlackOpaque(buf: PixelBuffer): number {
  let count = 0;
  for (let i = 0; i < buf.data.length; i++) {
    const px = buf.data[i];
    if (rgbaAlpha(px) > 0 && rgbaToHex(px) === 0x000000) {
      count++;
    }
  }
  return count;
}

function countInkPixels(buf: PixelBuffer): number {
  let count = 0;
  for (let i = 0; i < buf.data.length; i++) {
    const px = buf.data[i];
    if (rgbaAlpha(px) > 0 && rgbaToHex(px) === DEFAULT_PIXEL_INK_HEX) {
      count++;
    }
  }
  return count;
}

describe('Visual Refactor v3.0 Phase 3 — Characters, Diegetic Bubbles, Pixel VFX & Tactical Lenses (Gate 3)', () => {
  it('bakes 4-direction sprites for Engineer, 4 Crew roles & Courier with distinct palettes/poses, zero #000000, and 1px #18222D sel-out', () => {
    // 1. All 4 directions produce distinct buffers
    const dirSigs = new Set(
      CHARACTER_DIRECTIONS.map((dir) =>
        bufferSignature(buildCharacterSpriteBuffer('engineer', dir, 'idle')),
      ),
    );
    expect(dirSigs.size).toBe(4);

    // 2. All 5 personas (Engineer + 4 CREW_ROLES) have visually distinct indexed palettes & accessories
    expect(CHARACTER_PERSONA_IDS).toHaveLength(1 + CREW_ROLES.length);
    const personaSigs = new Set(
      CHARACTER_PERSONA_IDS.map((id) =>
        bufferSignature(buildCharacterSpriteBuffer(id, 'se', 'idle')),
      ),
    );
    expect(personaSigs.size).toBe(5);

    // 3. Key animation poses are visually distinct
    const poseSigs = new Set(
      [...BASE_CHARACTER_POSES, 'carry_0' as const, 'coffee_0' as const, 'lockout' as const].map(
        (pose) => bufferSignature(buildCharacterSpriteBuffer('engineer', 'se', pose)),
      ),
    );
    expect(poseSigs.size).toBe(BASE_CHARACTER_POSES.length + 3);

    // Seated Debug pose frames (ne facing dual monitors)
    const sit0 = buildCharacterSpriteBuffer('engineer', 'ne', 'sit_debug_0');
    const sit1 = buildCharacterSpriteBuffer('engineer', 'ne', 'sit_debug_1');
    expect(bufferSignature(sit0)).not.toBe(bufferSignature(sit1));
    expect(countPureBlackOpaque(sit0)).toBe(0);
    expect(countInkPixels(sit0)).toBeGreaterThan(30);

    // Zero pure black and crisp #18222D sel-out across every persona
    for (const id of CHARACTER_PERSONA_IDS) {
      const buf = buildCharacterSpriteBuffer(id, 'se', 'idle');
      expect(countPureBlackOpaque(buf), `Pure black found in ${id}`).toBe(0);
      expect(countInkPixels(buf), `Missing sel-out in ${id}`).toBeGreaterThan(30);
    }

    // Shadow buffer non-empty & zero pure black
    const shadow = buildCharacterShadowBuffer();
    expect(shadow.countOpaquePixels()).toBeGreaterThan(40);
    expect(countPureBlackOpaque(shadow)).toBe(0);

    // Courier with steel platform trolley cart: 4 directions + loaded vs empty distinct
    const courierDirSigs = new Set(
      CHARACTER_DIRECTIONS.map((dir) =>
        bufferSignature(buildCourierSpriteBuffer(dir, 'push_loaded_0')),
      ),
    );
    expect(courierDirSigs.size).toBe(4);
    const loadedSig = bufferSignature(buildCourierSpriteBuffer('se', 'push_loaded_0'));
    const emptySig = bufferSignature(buildCourierSpriteBuffer('se', 'push_empty_0'));
    expect(loadedSig).not.toBe(emptySig);
    expect(countPureBlackOpaque(buildCourierSpriteBuffer('se', 'push_loaded_0'))).toBe(0);
    expect(countInkPixels(buildCourierSpriteBuffer('se', 'push_loaded_0'))).toBeGreaterThan(40);
  });

  it('bakes crisp diegetic pixel speech bubbles, flames/smoke/sparks/heat/steam VFX, and Bayer-dithered tactical tiles with zero #000000', () => {
    const buffers: readonly [string, PixelBuffer][] = [
      ['alert_warn', buildAlertBubbleBuffer('warn')],
      ['alert_danger', buildAlertBubbleBuffer('danger')],
      ['wrench', buildWrenchBubbleBuffer()],
      ['disk', buildDiskBubbleBuffer()],
      ['cable', buildCableBubbleBuffer()],
      ['check', buildCheckBubbleBuffer()],
      ['income_sm', buildIncomeBubbleBuffer('sm')],
      ['income_lg', buildIncomeBubbleBuffer('lg')],
      ['flame_0', buildFlameFrameBuffer(0)],
      ['flame_1', buildFlameFrameBuffer(1)],
      ['flame_2', buildFlameFrameBuffer(2)],
      ['flame_3', buildFlameFrameBuffer(3)],
      ['smoke_0', buildSmokeFrameBuffer(0)],
      ['smoke_1', buildSmokeFrameBuffer(1)],
      ['smoke_2', buildSmokeFrameBuffer(2)],
      ['spark_0', buildSparkFrameBuffer(0)],
      ['spark_1', buildSparkFrameBuffer(1)],
      ['heat_0', buildHeatWispFrameBuffer(0)],
      ['heat_1', buildHeatWispFrameBuffer(1)],
      ['heat_wave_0', buildHeatWaveStripBuffer(0)],
      ['heat_wave_1', buildHeatWaveStripBuffer(1)],
      ['steam_0', buildSteamFrameBuffer(0)],
      ['steam_1', buildSteamFrameBuffer(1)],
      ['cool_0', buildCoolSpeckBuffer(0)],
      ['cool_1', buildCoolSpeckBuffer(1)],
      ['dust_0', buildDustSpeckBuffer(0)],
      ['dust_1', buildDustSpeckBuffer(1)],
      ['star_0', buildStarParticleBuffer()],
      ['code_0', buildCodeGlyphBuffer('0')],
      ['code_1', buildCodeGlyphBuffer('1')],
      ['beacon_red', buildBeaconHaloBuffer('red')],
      ['beacon_amber', buildBeaconHaloBuffer('amber')],
      ['arc_burst', buildArcBurstBuffer()],
      ['flow_dot', buildTacticalFlowDotBuffer()],
      ['elec_node', buildTacticalElecNodeBuffer()],
    ];

    for (const [name, buf] of buffers) {
      expect(buf.countOpaquePixels(), `Empty VFX buffer ${name}`).toBeGreaterThan(2);
      expect(countPureBlackOpaque(buf), `Pure black found in ${name}`).toBe(0);
    }

    // Flame frames must animate (all 4 distinct)
    expect(
      new Set([0, 1, 2, 3].map((f) => bufferSignature(buildFlameFrameBuffer(f as 0 | 1 | 2 | 3))))
        .size,
    ).toBe(4);

    // Thermal tactical tile mapping across all 4 tiers
    expect(resolveThermalTileSpriteId(21)).toBe('tactical:heat_cool');
    expect(resolveThermalTileSpriteId(27)).toBe('tactical:heat_mild');
    expect(resolveThermalTileSpriteId(33)).toBe('tactical:heat_warn');
    expect(resolveThermalTileSpriteId(39)).toBe('tactical:heat_hot');
  });

  it('packs ALL 5 bakeries (room + hardware + office + characters + vfx) into a single 1024x1024 atlas (<= 4 MB VRAM) with zero overlaps and clean destroy()', () => {
    const atlas = new PixelAtlas({ pageSize: 1024, maxPages: 1 });
    bakeRoomAtlas(atlas);
    bakeHardwareAtlas(atlas);
    bakeOfficeAtlas(atlas);
    bakeCharacterAtlas(atlas);
    bakeVfxAtlas(atlas);

    for (const id of getCharacterAtlasSpriteIds()) {
      expect(atlas.has(id), `Missing character sprite: ${id}`).toBe(true);
    }
    for (const id of getVfxAtlasSpriteIds()) {
      expect(atlas.has(id), `Missing VFX sprite: ${id}`).toBe(true);
    }

    expect(atlas.getPageCount()).toBe(1);
    expect(atlas.getVramBytes()).toBeLessThanOrEqual(MAX_ATLAS_VRAM_BYTES);

    // Verify zero overlapping rects
    const byPage = new Map<number, AtlasSpriteRect[]>();
    for (const id of atlas.getSpriteIds()) {
      const rect = atlas.getSpriteRect(id);
      if (!rect) continue;
      const list = byPage.get(rect.page) ?? [];
      list.push(rect);
      byPage.set(rect.page, list);
    }
    for (const [pageIdx, rects] of byPage.entries()) {
      for (let i = 0; i < rects.length; i++) {
        const a = rects[i];
        for (let j = i + 1; j < rects.length; j++) {
          const b = rects[j];
          const overlapX = a.x < b.x + b.width && a.x + a.width > b.x;
          const overlapY = a.y < b.y + b.height && a.y + a.height > b.y;
          expect(overlapX && overlapY, `Overlap on page ${pageIdx}`).toBe(false);
        }
      }
    }

    atlas.destroy();
    expect(atlas.getPageCount()).toBe(0);
    expect(atlas.getVramBytes()).toBe(0);
    expect(() => atlas.pack('post_destroy', buildStarParticleBuffer())).toThrow();
  });

  it('enforces zero legacy vector rigs, strict particle pool <= 40, chair alignment, and zero-alloc FX spawning', async () => {
    // Desk seat matches chair base coordinates exactly (gx + 0.18, gy + 0.65)
    expect(DESK_SEAT_TILE.gx).toBeCloseTo(DESK_TILE.gx + 0.18, 2);
    expect(DESK_SEAT_TILE.gy).toBeCloseTo(DESK_TILE.gy + 0.65, 2);

    const engSrc = await readTextRelative('../DevOpsEngineerSprite.ts');
    expect(engSrc).toContain('getCharacterSpriteId(');
    expect(engSrc).not.toContain('new Graphics(');
    expect(engSrc).not.toContain('backLegPivot');

    const courierSrc = await readTextRelative('../CourierSprite.ts');
    expect(courierSrc).toContain('getCourierSpriteId(');
    expect(courierSrc).not.toContain('new Graphics(');
    expect(courierSrc).not.toContain('backLegPivot');

    const sceneSrc = await readTextRelative('../ServerRoomScene.ts');
    const trafficCap = Number(sceneSrc.match(/MAX_TRAFFIC_PARTICLES\s*=\s*(\d+)/)?.[1] ?? 999);
    const fxCap = Number(sceneSrc.match(/MAX_FX_PARTICLES\s*=\s*(\d+)/)?.[1] ?? 999);
    const codeCap = Number(sceneSrc.match(/MAX_CODE_PARTICLES\s*=\s*(\d+)/)?.[1] ?? 999);
    expect(trafficCap + fxCap + codeCap).toBeLessThanOrEqual(40);
    expect(sceneSrc).toContain('bakeCharacterAtlas(this.pixelAtlas)');
    expect(sceneSrc).toContain('bakeVfxAtlas(this.pixelAtlas)');
    expect(sceneSrc).toContain('resolveThermalTileSpriteId(');
    expect(sceneSrc).toContain('this.prefersReducedMotion');
    // Verify spawnFxParticle uses pre-baked textures rather than Graphics redraws
    const spawnIdx = sceneSrc.indexOf('private spawnFxParticle(');
    const spawnEndIdx = sceneSrc.indexOf('private spawnCodeParticle(', spawnIdx);
    const spawnBody = sceneSrc.slice(spawnIdx, spawnEndIdx);
    expect(spawnBody).not.toContain('.clear(');
    expect(spawnBody).not.toContain('.circle(');
    expect(spawnBody).not.toContain('.poly(');
  });
});
