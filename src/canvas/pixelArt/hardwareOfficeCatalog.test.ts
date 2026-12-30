import { describe, expect, it } from 'vitest';
import { ALL_HARDWARE } from '../../data/index.ts';
import {
  COMPUTE_SLOTS,
  COOLING_SLOTS,
  DESK_STAND_TILE,
  DESK_TILE,
  GRID_SIZE,
  NETWORK_SLOTS,
  OFFICE_BOUNDS,
  POWER_SLOTS,
  findIsoPath,
  tileKey,
} from '../isoMath.ts';
import {
  COOLING_VISUAL_KINDS,
  COOLING_VISUAL_STATES,
  DEFAULT_PIXEL_INK_HEX,
  HARDWARE_VISUAL_STATES,
  MAX_ATLAS_VRAM_BYTES,
  OFFICE_PROP_PLACEMENTS,
  PixelAtlas,
  RACK_MODULE_KINDS,
  UPS_VISUAL_STATES,
  bakeHardwareAtlas,
  bakeOfficeAtlas,
  bakeRoomAtlas,
  buildContainmentDoorBuffer,
  buildContainmentRoofTileBuffer,
  buildCoolingUnitBuffer,
  buildDevOpsDeskBuffer,
  buildFirewallEdgeBuffer,
  buildGeneratorUpsBuffer,
  buildRackCabinet5uShellBuffer,
  buildRackModuleFaceplateBuffer,
  buildStandaloneServerBuffer,
  buildTowerServerBuffer,
  getHardwareAtlasSpriteIds,
  getOfficeAtlasSpriteIds,
  resolveCoolingVisualKind,
  resolveRackModuleKind,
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

describe('Visual Refactor v3.0 Phase 2 — Hardware Catalog, Office Props & Containment (Gate 2)', () => {
  it('bakes full room + hardware + office catalog within 4 MB VRAM, zero overlaps, and clean destroy()', () => {
    const atlas = new PixelAtlas();
    bakeRoomAtlas(atlas);
    bakeHardwareAtlas(atlas);
    bakeOfficeAtlas(atlas);

    // Every hardware ID in the catalog maps to a baked sprite
    for (const id of getHardwareAtlasSpriteIds()) {
      expect(atlas.has(id), `Missing hardware sprite: ${id}`).toBe(true);
    }
    for (const id of getOfficeAtlasSpriteIds()) {
      expect(atlas.has(id), `Missing office sprite: ${id}`).toBe(true);
    }

    // Verify every ALL_HARDWARE entry resolves to baked sprites
    for (const item of ALL_HARDWARE) {
      if (item.mountType === 'rack' || item.mountType === 'rack_tor') {
        const kind = resolveRackModuleKind(item.id);
        for (const state of HARDWARE_VISUAL_STATES) {
          expect(atlas.has(`hw:bay:${kind}:${state}`)).toBe(true);
        }
      } else if (item.id === 'hw_tower_recycled') {
        for (const state of HARDWARE_VISUAL_STATES) {
          expect(atlas.has(`hw:tower:${state}`)).toBe(true);
        }
      } else if (item.id === 'hw_firewall_edge') {
        for (const state of HARDWARE_VISUAL_STATES) {
          expect(atlas.has(`hw:firewall:${state}`)).toBe(true);
        }
      } else if (item.id === 'hw_ups_floor') {
        for (const state of UPS_VISUAL_STATES) {
          expect(atlas.has(`hw:ups_floor:${state}`)).toBe(true);
        }
      } else if (item.category === 'cooling') {
        const kind = resolveCoolingVisualKind(item.id);
        for (const state of COOLING_VISUAL_STATES) {
          expect(atlas.has(`hw:cooling:${kind}:${state}`)).toBe(true);
        }
      }
    }

    // Strict VRAM budget & page limit
    const vramBytes = atlas.getVramBytes();
    expect(vramBytes).toBeGreaterThan(0);
    expect(vramBytes).toBeLessThanOrEqual(MAX_ATLAS_VRAM_BYTES);
    expect(atlas.getPageCount()).toBeLessThanOrEqual(3);

    // Zero overlapping packed rects on every page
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
          expect(
            overlapX && overlapY,
            `Overlapping sprites on atlas page ${pageIdx}`,
          ).toBe(false);
        }
      }
    }

    // Clean destroy releases all pages and prevents post-destroy packing
    atlas.destroy();
    expect(atlas.getPageCount()).toBe(0);
    expect(atlas.getVramBytes()).toBe(0);
    expect(() => atlas.pack('post_destroy', buildDevOpsDeskBuffer())).toThrow();
  });

  it('produces visually distinct buffers across ON/OFF/OC1/OC2/FAULT (and BATTERY) with sel-out and zero pure black', () => {
    // 5U Rack shell variants
    const shellNormal = buildRackCabinet5uShellBuffer('normal');
    const shellEco = buildRackCabinet5uShellBuffer('eco');
    const shellSelected = buildRackCabinet5uShellBuffer('selected');
    const shellTripped = buildRackCabinet5uShellBuffer('tripped');
    expect(
      new Set([
        bufferSignature(shellNormal),
        bufferSignature(shellEco),
        bufferSignature(shellSelected),
        bufferSignature(shellTripped),
      ]).size,
    ).toBe(4);
    expect(countPureBlackOpaque(shellNormal)).toBe(0);
    expect(countInkPixels(shellNormal)).toBeGreaterThan(100);

    // Modular rack bay faceplates: all 5 states distinct for every module kind
    for (const kind of RACK_MODULE_KINDS) {
      const sigs = new Set(
        HARDWARE_VISUAL_STATES.map((st) =>
          bufferSignature(buildRackModuleFaceplateBuffer(kind, st)),
        ),
      );
      expect(sigs.size, `States must differ visually for bay kind ${kind}`).toBe(
        HARDWARE_VISUAL_STATES.length,
      );
    }

    // Tower, Standalone, Firewall: all 5 states distinct & zero pure black
    expect(
      new Set(
        HARDWARE_VISUAL_STATES.map((st) => bufferSignature(buildTowerServerBuffer(st))),
      ).size,
    ).toBe(5);
    expect(countPureBlackOpaque(buildTowerServerBuffer('on'))).toBe(0);

    expect(
      new Set(
        HARDWARE_VISUAL_STATES.map((st) => bufferSignature(buildFirewallEdgeBuffer(st))),
      ).size,
    ).toBe(5);
    expect(countPureBlackOpaque(buildFirewallEdgeBuffer('on'))).toBe(0);

    expect(
      new Set(
        HARDWARE_VISUAL_STATES.map((st) =>
          bufferSignature(buildStandaloneServerBuffer(true, st)),
        ),
      ).size,
    ).toBe(5);

    // Yellow industrial generator (hw_ups_floor): all 4 states distinct & contains yellow ochre
    expect(
      new Set(UPS_VISUAL_STATES.map((st) => bufferSignature(buildGeneratorUpsBuffer(st))))
        .size,
    ).toBe(4);
    const genOn = buildGeneratorUpsBuffer('on');
    expect(countPureBlackOpaque(genOn)).toBe(0);
    let yellowPixels = 0;
    for (let i = 0; i < genOn.data.length; i++) {
      const hex = rgbaToHex(genOn.data[i]);
      if (hex === 0xf6c33d || hex === 0xdf9f20) yellowPixels++;
    }
    expect(yellowPixels).toBeGreaterThan(150);

    // Cooling units: all 3 states distinct for every kind
    for (const kind of COOLING_VISUAL_KINDS) {
      const sigs = new Set(
        COOLING_VISUAL_STATES.map((st) =>
          bufferSignature(buildCoolingUnitBuffer(kind, st)),
        ),
      );
      expect(sigs.size, `Cooling states must differ for ${kind}`).toBe(
        COOLING_VISUAL_STATES.length,
      );
      expect(countPureBlackOpaque(buildCoolingUnitBuffer(kind, 'on'))).toBe(0);
    }

    // Containment glazing sprites non-empty
    expect(buildContainmentRoofTileBuffer().countOpaquePixels()).toBeGreaterThan(200);
    expect(buildContainmentDoorBuffer().countOpaquePixels()).toBeGreaterThan(1000);
  });

  it('places progressive Era 1-4 office props strictly inside OFFICE_BOUNDS without collisions or blocking BFS', () => {
    const reservedTiles = new Set<string>([
      tileKey(DESK_TILE.gx, DESK_TILE.gy),
      tileKey(DESK_STAND_TILE.gx, DESK_STAND_TILE.gy),
      tileKey(9, 10), // Office doorway entry
      tileKey(10, 10),
      ...COMPUTE_SLOTS.map((s) => tileKey(s.gx, s.gy)),
      ...COOLING_SLOTS.map((s) => tileKey(s.gx, s.gy)),
      ...POWER_SLOTS.map((s) => tileKey(s.gx, s.gy)),
      ...NETWORK_SLOTS.map((s) => tileKey(s.gx, s.gy)),
    ]);

    const seenPropTiles = new Set<string>();
    for (const prop of OFFICE_PROP_PLACEMENTS) {
      expect(prop.gx).toBeGreaterThanOrEqual(OFFICE_BOUNDS.minGx);
      expect(prop.gx).toBeLessThanOrEqual(OFFICE_BOUNDS.maxGx);
      expect(prop.gy).toBeGreaterThanOrEqual(OFFICE_BOUNDS.minGy);
      expect(prop.gy).toBeLessThanOrEqual(OFFICE_BOUNDS.maxGy);
      expect(prop.gx).toBeGreaterThanOrEqual(0);
      expect(prop.gx).toBeLessThan(GRID_SIZE);
      expect(prop.gy).toBeGreaterThanOrEqual(0);
      expect(prop.gy).toBeLessThan(GRID_SIZE);

      const key = tileKey(prop.gx, prop.gy);
      expect(reservedTiles.has(key), `Prop ${prop.id} collides with reserved tile ${key}`).toBe(
        false,
      );
      expect(seenPropTiles.has(key), `Prop ${prop.id} overlaps another prop at ${key}`).toBe(
        false,
      );
      seenPropTiles.add(key);
    }

    // Progressive density across Era 1 -> Era 4 (Decision D4)
    const countForEra = (era: number) =>
      OFFICE_PROP_PLACEMENTS.filter((p) => p.minEra <= era).length;
    expect(countForEra(1)).toBeGreaterThanOrEqual(2);
    expect(countForEra(2)).toBeGreaterThan(countForEra(1));
    expect(countForEra(3)).toBeGreaterThan(countForEra(2));
    expect(countForEra(4)).toBeGreaterThan(countForEra(3));

    // BFS reaches DESK_STAND_TILE cleanly with all 8 main rack slots + any blocking props blocked
    const blocked = new Set<string>([
      ...COMPUTE_SLOTS.slice(0, 8).map((s) => tileKey(s.gx, s.gy)),
      ...OFFICE_PROP_PLACEMENTS.filter((p) => p.blocksTile).map((p) =>
        tileKey(p.gx, p.gy),
      ),
    ]);
    const path = findIsoPath({ gx: 2, gy: 5 }, DESK_STAND_TILE, blocked);
    expect(path[path.length - 1]).toEqual(DESK_STAND_TILE);
  });

  it('removes legacy drawIsoBox vector code from hardwareSprites.ts and wires bakeries in ServerRoomScene.ts', async () => {
    const hwSpritesSrc = await readTextRelative('../hardwareSprites.ts');
    expect(hwSpritesSrc).toContain('atlas.getTexture(');
    expect(hwSpritesSrc).not.toContain('drawIsoBox(');
    expect(hwSpritesSrc).not.toContain('new TextStyle(');
    expect(hwSpritesSrc).toContain('animatedSprites');

    const sceneSrc = await readTextRelative('../ServerRoomScene.ts');
    expect(sceneSrc).toContain('bakeHardwareAtlas(this.pixelAtlas)');
    expect(sceneSrc).toContain('bakeOfficeAtlas(this.pixelAtlas)');
    expect(sceneSrc).toContain('loadNanoBananaSpritesIntoAtlas(this.pixelAtlas)');
    expect(sceneSrc).toContain('getOfficePropPlacements(');
    expect(sceneSrc).not.toContain('hw:containment:roof');
    expect(sceneSrc).not.toContain('hw:containment:door');
    expect(sceneSrc).toContain('m.animatedSprites');
  });

  it('bakes office:secondary_desk and produces deterministic Era 2 & Era 3 visual showcase states', async () => {
    const { buildVisualShowcaseState } = await import('../visualShowcase.ts');
    const atlas = new PixelAtlas();
    bakeRoomAtlas(atlas);
    bakeHardwareAtlas(atlas);
    bakeOfficeAtlas(atlas);

    expect(atlas.has('office:secondary_desk')).toBe(true);
    expect(atlas.getVramBytes()).toBeLessThanOrEqual(MAX_ATLAS_VRAM_BYTES);
    expect(atlas.getPageCount()).toBeLessThanOrEqual(3);
    atlas.destroy();

    const era2 = buildVisualShowcaseState('era2');
    const era3 = buildVisualShowcaseState('era3');
    expect(era2.currentEra).toBe(2);
    expect(era2.racks).toHaveLength(6);
    expect(era2.hasColdAisleContainment).toBe(true);
    expect(era2.activeIncidents).toHaveLength(0);
    expect(era3.currentEra).toBe(3);
    expect(era3.racks).toHaveLength(8);
    expect(era3.hardware.some((h) => h.hardwareId === 'hw_ups_floor')).toBe(true);
    expect(era3.hardware.some((h) => h.status === 'OFFLINE_FAULT')).toBe(true);
  });
});

