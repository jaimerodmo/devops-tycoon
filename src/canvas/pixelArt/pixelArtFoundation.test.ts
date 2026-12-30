import { describe, expect, it } from 'vitest';
import {
  COLD_AISLE_BOUNDS,
  COMPUTE_SLOTS,
  computeRackRoofDropPoint,
  COOLING_SLOTS,
  DESK_STAND_TILE,
  DESK_TILE,
  GRID_SIZE,
  HALF_TILE_H,
  HALF_TILE_W,
  NETWORK_SLOTS,
  OFFICE_BOUNDS,
  OFFICE_TILES,
  OVERHEAD_TRAY_CONFIG,
  POWER_SLOTS,
  RACK_CABINET_HEIGHT,
  TILE_H,
  TILE_W,
  WALL_HEIGHT,
  findIsoPath,
  getRoomLayout,
  isColdAisleGrateTile,
  isOfficeTile,
  isoToScreen,
  screenToIso,
  tileKey,
} from '../isoMath.ts';
import { ERA_THEMES, PALETTE } from '../palette.ts';
import {
  DEFAULT_PIXEL_INK_HEX,
  DEFAULT_PIXEL_INK_RGBA,
  MAX_ATLAS_VRAM_BYTES,
  PixelAtlas,
  PixelBuffer,
  TRAY_WIRE_COLORS,
  bakeRoomAtlas,
  buildColdAisleGrateBuffer,
  buildElectricalPanelBuffer,
  buildExitSignBuffer,
  buildFloorTileBuffer,
  buildOfficeTileBuffer,
  buildOverheadDropChuteBuffer,
  buildOverheadTrayJunctionBuffer,
  buildOverheadTraySegmentBuffer,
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

    // Endian-safe RGBA byte export & clean 2x2px wire micro-pulse packet (zero thick black border)
    const bytes = prism.toRgbaBytes();
    expect(bytes).toHaveLength(32 * 32 * 4);
    const pkt = buildPacketBuffer(PALETTE.cableCyan);
    const pktBytes = pkt.toRgbaBytes();
    expect(pktBytes[(1 * 4 + 1) * 4 + 3]).toBe(255);
    expect(pkt.countOpaquePixels()).toBe(4);
    expect(rgbaAlpha(pkt.getPixel(0, 0))).toBe(0);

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

  it('bakes metallic pixel-art ladder cable trays (2:1 rungs + dark bed + thin 1px restrained wires, never solid rainbow)', () => {
    for (const axis of ['gx', 'gy'] as const) {
      const tray = buildOverheadTraySegmentBuffer(axis, 4, false);
      expect(tray.width).toBe(32);
      expect(tray.height).toBe(30);

      let inkPx = 0;
      let metalAndBedPx = 0;
      let wirePx = 0;
      const wireSet = new Set<number>(TRAY_WIRE_COLORS);
      for (let i = 0; i < tray.data.length; i++) {
        const px = tray.data[i];
        if (rgbaAlpha(px) === 0) continue;
        const hex = rgbaToHex(px);
        if (hex === DEFAULT_PIXEL_INK_HEX) inkPx++;
        else if (wireSet.has(hex)) wirePx++;
        else metalAndBedPx++;
      }

      // Steel frame + rungs + dark tray interior must clearly dominate over thin 1px wires
      expect(inkPx).toBeGreaterThanOrEqual(60);
      expect(wirePx).toBe(32 * 4);
      expect(metalAndBedPx).toBeGreaterThan(wirePx * 2);
    }

    expect(buildOverheadTrayJunctionBuffer('elbow').countOpaquePixels()).toBeGreaterThan(100);
    expect(buildOverheadTrayJunctionBuffer('endcap_gx').countOpaquePixels()).toBeGreaterThan(40);

    // Organic cable waterfall drop: colored strands + dark recessed roof grommet, zero rigid gray chimney rails
    const waterfall = buildOverheadDropChuteBuffer(
      TRAY_WIRE_COLORS[0],
      false,
      TRAY_WIRE_COLORS[1],
      TRAY_WIRE_COLORS[2],
    );
    expect(waterfall.countOpaquePixels()).toBeGreaterThan(60);
    let waterfallWirePx = 0;
    let waterfallGrommetPx = 0;
    let rigidMetalRailPx = 0;
    const waterfallWireSet = new Set<number>(TRAY_WIRE_COLORS);
    for (let i = 0; i < waterfall.data.length; i++) {
      const px = waterfall.data[i];
      if (rgbaAlpha(px) === 0) continue;
      const hex = rgbaToHex(px);
      if (waterfallWireSet.has(hex)) waterfallWirePx++;
      if (hex === 0x111a24) waterfallGrommetPx++;
      if (hex === PALETTE.trayMetalLight) rigidMetalRailPx++;
    }
    expect(waterfallWirePx).toBeGreaterThanOrEqual(24);
    expect(waterfallGrommetPx).toBeGreaterThanOrEqual(4);
    expect(rigidMetalRailPx).toBe(0);
  });

  it('packs the full Phase 1 room atlas headlessly with zero overlap and VRAM <= 4 MB', () => {
    const atlas = new PixelAtlas();
    expect(atlas.isHeadless()).toBe(true);

    bakeRoomAtlas(atlas);

    const ids = atlas.getSpriteIds();
    expect(ids.length).toBeGreaterThanOrEqual(45);
    expect(atlas.getVramBytes()).toBeLessThanOrEqual(MAX_ATLAS_VRAM_BYTES);
    expect(atlas.has('floor:e2:a')).toBe(true);
    expect(atlas.has('floor:e2:grate')).toBe(true);
    expect(atlas.has('floor:office:a')).toBe(true);
    expect(atlas.has('fixture:exit_sign:on')).toBe(true);
    expect(atlas.has('fixture:elec_panel:normal')).toBe(true);
    expect(atlas.has('tray:gx:c4')).toBe(true);
    expect(atlas.has('tray:gy:c4')).toBe(true);
    expect(atlas.has('tray:junction:elbow')).toBe(true);
    expect(atlas.has('tray:drop:0')).toBe(true);
    expect(atlas.has('packet:white')).toBe(true);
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

    // Cold aisle containment gy=[3.52..5.48] never cuts through Row 1 (gy=3) or Row 2 (gy=6)
    for (const c of COMPUTE_SLOTS) {
      const cutsAisle =
        c.gy > COLD_AISLE_BOUNDS.gyMin &&
        c.gy < COLD_AISLE_BOUNDS.gyMax &&
        c.gx > COLD_AISLE_BOUNDS.gxMin &&
        c.gx < COLD_AISLE_BOUNDS.gxMax;
      expect(cutsAisle, `${c.id} intersects cold aisle containment`).toBe(false);
    }

    // BFS reaches office from reception even with all 8 main rack slots blocked
    const blocked = new Set(COMPUTE_SLOTS.slice(0, 8).map((s) => tileKey(s.gx, s.gy)));
    const pathToOffice = findIsoPath({ gx: 2, gy: 5 }, DESK_STAND_TILE, blocked);
    expect(pathToOffice.length).toBeGreaterThan(2);
    expect(pathToOffice[pathToOffice.length - 1]).toEqual(DESK_STAND_TILE);

    // Every rack row (Row 1 gy=3, Row 2 gy=6, Row 3 gy=9) MUST be strictly contiguous (1-tile spacing, zero gaps)
    for (const rowGy of [3, 6, 9] as const) {
      const rowSlots = COMPUTE_SLOTS.filter((s) => s.gy === rowGy).sort((a, b) => a.gx - b.gx);
      expect(rowSlots).toHaveLength(4);
      for (let i = 1; i < rowSlots.length; i++) {
        expect(
          rowSlots[i].gx - rowSlots[i - 1].gx,
          `Row gy=${rowGy} racks must sit contiguously side-by-side`,
        ).toBe(1);
      }
    }

    // Cold aisle between Row 1 (gy=3) and Row 2 (gy=6) has 2 full free tiles (gy=4 & gy=5), both BFS-navigable
    for (const aisleGy of [4, 5] as const) {
      for (let gx = 5; gx <= 8; gx++) {
        expect(isColdAisleGrateTile(gx, aisleGy)).toBe(true);
        expect(blocked.has(tileKey(gx, aisleGy))).toBe(false);
      }
      const coldPath = findIsoPath({ gx: 4, gy: aisleGy }, { gx: 9, gy: aisleGy }, blocked);
      expect(coldPath[coldPath.length - 1]).toEqual({ gx: 9, gy: aisleGy });
      expect(coldPath.every((p) => p.gy === aisleGy)).toBe(true);
    }

    // Wide front walkway in front of Row 2 (gy=6) has >= 2 full free walkable tiles (gy=7 & gy=8) before Row 3 (gy=9)
    const blockedAllCompute = new Set(COMPUTE_SLOTS.map((s) => tileKey(s.gx, s.gy)));
    for (const frontGy of [7, 8] as const) {
      for (let gx = 5; gx <= 8; gx++) {
        expect(blockedAllCompute.has(tileKey(gx, frontGy))).toBe(false);
      }
      const legacy14Layout = {
        ...getRoomLayout(0),
        officeBounds: OFFICE_BOUNDS,
        officeDoorGx: 9,
      };
      const frontPath = findIsoPath(
        { gx: 4, gy: frontGy },
        { gx: 9, gy: frontGy },
        blockedAllCompute,
        legacy14Layout,
      );
      expect(frontPath[frontPath.length - 1]).toEqual({ gx: 9, gy: frontGy });
      expect(frontPath.every((p) => p.gy === frontGy)).toBe(true);
    }
  });

  it('enforces Cold Aisle rear zIndex strictly below front-row racks and tray drops landing strictly on rack roofY (never front doors)', () => {
    const row1Racks = COMPUTE_SLOTS.filter((s) => s.gy === 3);
    const frontRowRacks = COMPUTE_SLOTS.filter((s) => s.gy === 6);
    expect(row1Racks).toHaveLength(4);
    expect(frontRowRacks).toHaveLength(4);

    // 1. Cold Aisle Containment rear/interior structure MUST render behind every Row 2 front rack (R5..R8)
    for (const frontRack of frontRowRacks) {
      const rackZIndex = frontRack.gx + frontRack.gy;
      expect(
        COLD_AISLE_BOUNDS.backZIndex,
        `containmentBackLayer zIndex must stay strictly below ${frontRack.id} (${rackZIndex})`,
      ).toBeLessThan(rackZIndex);
    }
    // Flat skylight roof rests flush on rack roofY plane with subtle glazing (alpha <= 0.14)
    expect(COLD_AISLE_BOUNDS.roofElevation).toBe(RACK_CABINET_HEIGHT);
    expect(COLD_AISLE_BOUNDS.glassAlpha).toBeLessThanOrEqual(0.14);
    // Tightly matches the compact 4-rack block (gx = 5..8 -> 4.52..8.48) with zero lateral gaps
    expect(COLD_AISLE_BOUNDS.gxMin).toBeCloseTo(4.52, 2);
    expect(COLD_AISLE_BOUNDS.gxMax).toBeCloseTo(8.48, 2);

    // 2. Perimeter wall trays run in the upper third of walls; overhead rack trays run strictly above roofY
    expect(OVERHEAD_TRAY_CONFIG.wallElevation).toBeGreaterThanOrEqual(WALL_HEIGHT * (2 / 3));
    expect(OVERHEAD_TRAY_CONFIG.wallElevation + 14).toBeLessThan(WALL_HEIGHT);
    expect(OVERHEAD_TRAY_CONFIG.rackTrayElevation).toBeGreaterThan(RACK_CABINET_HEIGHT);
    expect(OVERHEAD_TRAY_CONFIG.dropTargetElevation).toBe(RACK_CABINET_HEIGHT);
    // Cross-row spine runs strictly outside the cold aisle glass enclosure
    expect(OVERHEAD_TRAY_CONFIG.spineGx).toBeLessThan(COLD_AISLE_BOUNDS.gxMin);

    // 3. Every rack cable drop-chute lands strictly on the rear-center of the rack's top roof diamond (roofY),
    //    never descending below roofY onto the front door face (+gy)
    const rackHalfW = 31;
    const rackHalfH = 15.5;
    for (const slot of [...row1Racks, ...frontRowRacks]) {
      const drop = computeRackRoofDropPoint(slot.gx, slot.gy);
      const roofCenter = isoToScreen(slot.gx, slot.gy, RACK_CABINET_HEIGHT);
      const frontDoorTop = isoToScreen(slot.gx, slot.gy + 0.48, RACK_CABINET_HEIGHT);

      expect(drop.landingElevation).toBe(RACK_CABINET_HEIGHT);
      expect(drop.topElevation).toBeGreaterThan(RACK_CABINET_HEIGHT);
      // Rear-center landing (gx < slot.gx) strictly inside rack top roof diamond (away from SE +gx front face)
      expect(drop.gx).toBeLessThan(slot.gx);
      const dx = Math.abs(drop.roofLanding.x - roofCenter.x);
      const dy = Math.abs(drop.roofLanding.y - roofCenter.y);
      expect(dx / rackHalfW + dy / rackHalfH).toBeLessThan(1);
      // Landing point sits strictly above the front door edge in screen space
      expect(drop.roofLanding.y).toBeLessThan(frontDoorTop.y);
      expect(drop.trayTop.y).toBeLessThan(drop.roofLanding.y);
    }
  });

  it('certifies PixiCanvas nearest-neighbor config, CSS crisp-edges, and ServerRoomScene v3.0 Gate 1 Final fixes', async () => {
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
    expect(sceneSrc).toContain('loadNanoBananaSpritesIntoAtlas(this.pixelAtlas)');
    expect(sceneSrc).toContain('this.overheadTrayLayer');
    expect(sceneSrc).toContain('this.wallTrayLayer');
    expect(sceneSrc).toContain('this.machineBadgeLayer');
    expect(sceneSrc).not.toContain('drawPixelGlassDoor');
    expect(sceneSrc).not.toContain('hw:containment:roof');
    expect(sceneSrc).not.toContain('hw:containment:door');
    expect(sceneSrc).toContain('getActiveContainmentClusters(');
    expect(sceneSrc).toContain('getRoomLayout(');
    expect(sceneSrc).toContain('tray:riser:');
    expect(sceneSrc).toContain('computeRackRoofDropPoint(');
    expect(sceneSrc).toContain('tray:gx:');
    expect(sceneSrc).toContain('tray:drop:');
    expect(sceneSrc).toContain('this.floorConduitLayer');
    expect(sceneSrc).toContain('this.roomTileLayer');
    expect(sceneSrc).toContain('0.25 : 1.0');
    expect(sceneSrc).toContain('this.pixelAtlas.destroy()');
    expect(sceneSrc).toContain('updateMachineBadgeVisibility');
    // Machine badges MUST render above overheadTrayLayer so trays/drops never slice label text
    const worldAddIdx = sceneSrc.indexOf('this.worldContainer.addChild(');
    const trayIdx = sceneSrc.indexOf('this.overheadTrayLayer,', worldAddIdx);
    const badgeIdx = sceneSrc.indexOf('this.machineBadgeLayer,', worldAddIdx);
    expect(trayIdx).toBeGreaterThan(worldAddIdx);
    expect(badgeIdx).toBeGreaterThan(trayIdx);
    // No legacy floating oval packet capsules or noisy aisle banner
    expect(sceneSrc).not.toContain('roundRect(-4.5, -2.5, 9, 5, 2.5)');
    expect(sceneSrc).not.toContain('❄ PASILLO FRÍO');
  });

  it('safely no-ops loadNanoBananaSpritesIntoAtlas in headless Vitest runs and tracks external overrides', async () => {
    const { EXTERNAL_SPRITE_MANIFEST, loadNanoBananaSpritesIntoAtlas } = await import(
      './externalSpriteLoader.ts'
    );
    expect(EXTERNAL_SPRITE_MANIFEST.length).toBeGreaterThanOrEqual(10);
    const atlas = new PixelAtlas();
    const res = await loadNanoBananaSpritesIntoAtlas(atlas);
    expect(res).toEqual({ loaded: 0, failed: [] });
    expect(atlas.getExternalOverrideCount()).toBe(0);
    expect(atlas.isExternal('hw:rack5u:shell:normal')).toBe(false);
    atlas.destroy();
  });
});
