import { describe, expect, it } from 'vitest';
import {
  COMPUTE_SLOTS,
  COOLING_SLOTS,
  DESK_STAND_TILE,
  DESK_TILE,
  GRID_SIZE,
  HALF_TILE_H,
  HALF_TILE_W,
  NETWORK_SLOTS,
  OFFICE_BOUNDS,
  OFFICE_TILES,
  POWER_SLOTS,
  TILE_H,
  TILE_W,
  WALL_HEIGHT,
  findIsoPath,
  isColdAisleGrateTile,
  isOfficeTile,
  isoToScreen,
  screenToIso,
  tileKey,
} from '../isoMath.ts';
import { ERA_THEMES, PALETTE } from '../palette.ts';
import {
  DEFAULT_PIXEL_INK_RGBA,
  MAX_ATLAS_VRAM_BYTES,
  PixelAtlas,
  PixelBuffer,
  bakeRoomAtlas,
  buildColdAisleGrateBuffer,
  buildElectricalPanelBuffer,
  buildExitSignBuffer,
  buildFloorTileBuffer,
  buildOfficeTileBuffer,
  buildPacketBuffer,
  hexToRgba,
  hueShiftShade,
  rgbaAlpha,
  rgbaToHex,
} from './index.ts';

async function readTextRelative(relPath: string): Promise<string> {
  const fsMod = (await import(/* @vite-ignore */ 'node:' + 'fs')) as {
    readonly readFileSync: (path: string, enc: 'utf8') => string;
  };
  const filePath = new URL(relPath, import.meta.url).pathname;
  return fsMod.readFileSync(filePath, 'utf8');
}

describe('Visual Refactor v3.0 Phase 1 — Pixel Bakery, 10x10 Grid & Room Architecture (Gate 1)', () => {
  it('enforces hue-shifted cool slate shadows (never pure #000000) and crisp daylight highlights', () => {
    const shadedGray = hueShiftShade(0x909090, -0.5);
    const sr = (shadedGray >>> 16) & 0xff;
    const sb = shadedGray & 0xff;
    expect(shadedGray).not.toBe(0x000000);
    expect(sb).toBeGreaterThan(sr); // Cool blue-slate hue shift

    const shadedRed = hueShiftShade(0xde3b3b, -0.6);
    expect(shadedRed).not.toBe(0x000000);
    expect(shadedRed & 0xff).toBeGreaterThan(0);

    const lifted = hueShiftShade(0x405060, 0.4);
    expect((lifted >>> 16) & 0xff).toBeGreaterThan(0x40);
    expect(lifted & 0xff).toBeGreaterThan(0x60);
  });

  it('rasterizes exact 2:1 isometric primitives, Bayer dither, stamps, and 1px sel-out outlines', () => {
    const buf = new PixelBuffer(TILE_W, TILE_H);
    buf.drawIsoLine2to1(32, 0, 8, 1, 1, hexToRgba(0x38bdf8));
    // Verify 2px horizontal stepping per row
    expect(rgbaAlpha(buf.getPixel(32, 0))).toBe(255);
    expect(rgbaAlpha(buf.getPixel(33, 0))).toBe(255);
    expect(rgbaAlpha(buf.getPixel(34, 1))).toBe(255);
    expect(rgbaAlpha(buf.getPixel(35, 1))).toBe(255);

    const diamond = new PixelBuffer(TILE_W, TILE_H);
    diamond.fillIsoDiamond(HALF_TILE_W, HALF_TILE_H, HALF_TILE_W, HALF_TILE_H, hexToRgba(0xdde4eb));
    expect(diamond.countOpaquePixels()).toBeGreaterThan(900);
    expect(diamond.countOpaquePixels()).toBeLessThan(TILE_W * TILE_H);

    // Prism + outer sel-out outline
    const prism = new PixelBuffer(32, 32);
    prism.fillIsoPrism({
      cx: 16,
      cy: 22,
      halfW: 8,
      halfH: 4,
      height: 10,
      topColor: hexToRgba(0x768899),
      leftColor: hexToRgba(0x4a5b6c),
      rightColor: hexToRgba(0x2d3b49),
    });
    prism.applyOuterOutline(DEFAULT_PIXEL_INK_RGBA);
    expect(prism.countOpaquePixels()).toBeGreaterThan(150);

    // Endian-safe RGBA byte export
    const bytes = prism.toRgbaBytes();
    expect(bytes).toHaveLength(32 * 32 * 4);
    const pkt = buildPacketBuffer(PALETTE.cableCyan);
    const pktBytes = pkt.toRgbaBytes();
    expect(pktBytes[(1 * 4 + 1) * 4 + 3]).toBe(255);

    // Verify perforated cold-aisle grate contains real dark hole pixels distinct from frame
    const grate = buildColdAisleGrateBuffer(
      ERA_THEMES[2].grateBase,
      ERA_THEMES[2].grateHole,
      ERA_THEMES[2].floorAisleB,
      ERA_THEMES[2].accentColor,
      false,
    );
    let holePixels = 0;
    for (let i = 0; i < grate.data.length; i++) {
      if (rgbaToHex(grate.data[i]) === ERA_THEMES[2].grateHole) {
        holePixels++;
      }
    }
    expect(holePixels).toBeGreaterThan(16);

    // Smoke-check other baked buffers
    expect(buildFloorTileBuffer(0xdde4eb, 0xaebac7, 2, 'a').countOpaquePixels()).toBeGreaterThan(900);
    expect(buildOfficeTileBuffer('a').countOpaquePixels()).toBeGreaterThan(900);
    expect(buildExitSignBuffer(true).countOpaquePixels()).toBeGreaterThan(180);
    expect(buildElectricalPanelBuffer('normal').countOpaquePixels()).toBeGreaterThan(800);
  });

  it('packs the full Phase 1 room atlas headlessly with zero overlap and VRAM <= 4 MB', () => {
    const atlas = new PixelAtlas();
    expect(atlas.isHeadless()).toBe(true);

    bakeRoomAtlas(atlas);

    const ids = atlas.getSpriteIds();
    expect(ids.length).toBeGreaterThanOrEqual(30);
    expect(atlas.getVramBytes()).toBeLessThanOrEqual(MAX_ATLAS_VRAM_BYTES);
    expect(atlas.has('floor:e2:a')).toBe(true);
    expect(atlas.has('floor:e2:grate')).toBe(true);
    expect(atlas.has('floor:office:a')).toBe(true);
    expect(atlas.has('fixture:exit_sign:on')).toBe(true);
    expect(atlas.has('fixture:elec_panel:normal')).toBe(true);
    expect(atlas.has('packet:cyan')).toBe(true);

    // Verify zero overlapping packed rectangles inside each page
    const rects = ids
      .map((id) => ({ id, rect: atlas.getSpriteRect(id) }))
      .filter((entry): entry is { id: string; rect: NonNullable<typeof entry.rect> } => entry.rect !== null);

    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i].rect;
        const b = rects[j].rect;
        if (a.page !== b.page) continue;
        const overlaps =
          a.x < b.x + b.width &&
          a.x + a.width > b.x &&
          a.y < b.y + b.height &&
          a.y + a.height > b.y;
        expect(overlaps, `${rects[i].id} overlaps ${rects[j].id}`).toBe(false);
      }
    }

    expect(() => atlas.destroy()).not.toThrow();
  });

  it('enforces exact 64x32 (14x14) layout: 100% of hardware slots strictly inside floor bounds with zero overflow or overlap', () => {
    expect(GRID_SIZE).toBe(14);
    expect(TILE_W).toBe(64);
    expect(TILE_H).toBe(32);
    expect(HALF_TILE_W).toBe(32);
    expect(HALF_TILE_H).toBe(16);
    expect(WALL_HEIGHT).toBe(96);
    expect(OFFICE_TILES).toHaveLength(
      (OFFICE_BOUNDS.maxGx - OFFICE_BOUNDS.minGx + 1) *
        (OFFICE_BOUNDS.maxGy - OFFICE_BOUNDS.minGy + 1),
    );
    expect(isOfficeTile(DESK_TILE.gx, DESK_TILE.gy)).toBe(true);
    expect(isOfficeTile(4, 3)).toBe(false);
    // 2-tile perforated cold aisle strictly between Row 1 (gy=3) and Row 2 (gy=6)
    expect(isColdAisleGrateTile(6, 4)).toBe(true);
    expect(isColdAisleGrateTile(6, 5)).toBe(true);
    expect(isColdAisleGrateTile(6, 3)).toBe(false);
    expect(isColdAisleGrateTile(6, 6)).toBe(false);

    // 196-tile exact round-trip
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      for (let gy = 0; gy < GRID_SIZE; gy++) {
        const pt = isoToScreen(gx, gy);
        const inv = screenToIso(pt.x, pt.y);
        expect(inv.gx).toBeCloseTo(gx, 4);
        expect(inv.gy).toBeCloseTo(gy, 4);
      }
    }

    // 100% of hardware slots strictly inside interior floor bounds & never overlapping
    const allSlots = [
      ...NETWORK_SLOTS,
      ...COOLING_SLOTS,
      ...COMPUTE_SLOTS,
      ...POWER_SLOTS,
    ];
    const seen = new Set<string>();
    for (const s of allSlots) {
      expect(s.gx).toBeGreaterThanOrEqual(0);
      expect(s.gx).toBeLessThanOrEqual(GRID_SIZE - 1);
      expect(s.gy).toBeGreaterThanOrEqual(0);
      expect(s.gy).toBeLessThanOrEqual(GRID_SIZE - 1);
      // Zero hardware slots overlapping the DevOps Office
      expect(isOfficeTile(s.gx, s.gy), `${s.id} overlaps Office`).toBe(false);
      const k = `${s.gx},${s.gy}`;
      expect(seen.has(k), `Duplicate slot at ${k}`).toBe(false);
      seen.add(k);
    }

    // Power Bay (SAIs / Generators) MUST have >= 1 tile margin from all outer edges (zero overflow!)
    for (const p of POWER_SLOTS) {
      expect(p.gx, `${p.id} gx margin`).toBeGreaterThanOrEqual(1);
      expect(p.gx, `${p.id} gx margin`).toBeLessThanOrEqual(GRID_SIZE - 2);
      expect(p.gy, `${p.id} gy margin`).toBeGreaterThanOrEqual(1);
      expect(p.gy, `${p.id} gy margin`).toBeLessThanOrEqual(GRID_SIZE - 2);
    }

    // Desk & stand tile strictly inside Office
    expect(isOfficeTile(DESK_TILE.gx, DESK_TILE.gy)).toBe(true);
    expect(isOfficeTile(DESK_STAND_TILE.gx, DESK_STAND_TILE.gy)).toBe(true);

    // Cold aisle containment gy=[3.55..5.45] never cuts through Row 1 (gy=3) or Row 2 (gy=6)
    for (const c of COMPUTE_SLOTS) {
      const cutsAisle = c.gy > 3.55 && c.gy < 5.45 && c.gx > 3.5 && c.gx < 10.5;
      expect(cutsAisle, `${c.id} intersects cold aisle containment`).toBe(false);
    }

    // BFS reaches office from reception even with all 8 main rack slots blocked
    const blocked = new Set(COMPUTE_SLOTS.slice(0, 8).map((s) => tileKey(s.gx, s.gy)));
    const pathToOffice = findIsoPath({ gx: 2, gy: 5 }, DESK_STAND_TILE, blocked);
    expect(pathToOffice.length).toBeGreaterThan(2);
    expect(pathToOffice[pathToOffice.length - 1]).toEqual(DESK_STAND_TILE);
  });

  it('certifies PixiCanvas nearest-neighbor config, CSS crisp-edges, and ServerRoomScene v3.0 Gate 1 Revision fixes', async () => {
    const pixiCanvas = await readTextRelative('../PixiCanvas.tsx');
    expect(pixiCanvas).toContain("TextureSource.defaultOptions.scaleMode = 'nearest'");
    expect(pixiCanvas).toContain("background: '#263B52'");
    expect(pixiCanvas).toContain('antialias: false');
    expect(pixiCanvas).toContain('roundPixels: true');
    expect(pixiCanvas).toContain("canvasEl.style.imageRendering = 'pixelated'");

    const pixiCss = await readTextRelative('../pixiCanvas.css');
    expect(pixiCss).toContain('image-rendering: pixelated');
    expect(pixiCss).toContain('image-rendering: crisp-edges');
    expect(pixiCss.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/:hover\b/);

    const sceneSrc = await readTextRelative('../ServerRoomScene.ts');
    expect(sceneSrc).toContain('bakeRoomAtlas(this.pixelAtlas)');
    expect(sceneSrc).toContain('this.overheadTrayLayer');
    expect(sceneSrc).toContain('this.floorConduitLayer');
    expect(sceneSrc).toContain('this.roomTileLayer');
    expect(sceneSrc).toContain('0.25 : 1.0');
    expect(sceneSrc).toContain('this.pixelAtlas.destroy()');
    expect(sceneSrc).toContain('updateMachineBadgeVisibility');
    expect(sceneSrc).toContain('rungCount');
    expect(sceneSrc).not.toContain('❄ PASILLO FRÍO');
  });
});
