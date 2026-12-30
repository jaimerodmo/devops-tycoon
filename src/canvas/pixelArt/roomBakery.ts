import type { EraId } from '../../data/index.ts';
import { HALF_TILE_H, HALF_TILE_W, TILE_H, TILE_W } from '../isoMath.ts';
import { ERA_THEMES, PALETTE } from '../palette.ts';
import type { PixelAtlas } from './pixelAtlas.ts';
import {
  DEFAULT_PIXEL_INK_RGBA,
  PixelBuffer,
  hexToRgba,
  hueShiftShade,
  rgbaAlpha,
} from './pixelBuffer.ts';

/**
 * Deterministic room bakery producing pixel-art architectural tiles, perforated cold-aisle
 * grates, warm DevOps Office flooring, wall fixtures, and overhead tray packet sprites.
 *
 * Strictly applies CEO quality mandates:
 * - Hue-shifted shading toward cool slate-blue (#18222D / #1E3145) — never muddy pure black
 * - Selective 1px outer outlines (`#18222D` sel-out)
 * - Micro-level pixel craft: seams, corner rivets, real perforated grate holes, bevels
 */

export function buildFloorTileBuffer(
  baseHex: number,
  seamHex: number,
  era: EraId,
  variant: 'a' | 'b',
): PixelBuffer {
  const buf = new PixelBuffer(TILE_W, TILE_H);
  const baseRgba = hexToRgba(baseHex);
  const seamRgba = hexToRgba(seamHex);
  const ditherRgba = hexToRgba(hueShiftShade(baseHex, variant === 'a' ? -0.05 : -0.08));
  const hiRgba = hexToRgba(hueShiftShade(baseHex, 0.22));
  const loRgba = hexToRgba(hueShiftShade(baseHex, -0.14));

  // Base seamless 64x32 diamond
  buf.fillIsoDiamond(HALF_TILE_W, HALF_TILE_H, HALF_TILE_W, HALF_TILE_H, baseRgba);

  // Subtle era-specific micro-texture inside the diamond
  if (era === 1) {
    // Concrete speckles (deterministic hash pattern)
    for (let y = 2; y < TILE_H - 2; y++) {
      for (let x = 4; x < TILE_W - 4; x++) {
        if (rgbaAlpha(buf.getPixel(x, y)) === 0) continue;
        const h = ((x * 73 + y * 151 + (variant === 'a' ? 11 : 29)) >>> 0) % 23;
        if (h === 0) buf.setPixel(x, y, ditherRgba);
        else if (h === 12) buf.setPixel(x, y, hiRgba);
      }
    }
  } else if (era === 2 || era === 3) {
    // Subtle Bayer 2x2 satin panel sheen across center of tile
    for (let y = 5; y < TILE_H - 5; y++) {
      for (let x = 10; x < TILE_W - 10; x++) {
        if (rgbaAlpha(buf.getPixel(x, y)) === 0) continue;
        if (((x + y) & 3) === 0 && (x & 1) === 0) {
          buf.setPixel(x, y, ditherRgba);
        }
      }
    }
  } else {
    // Era 4 crisp ceramic/graphite matte sheen with center specular strip
    for (let i = -8; i <= 8; i += 2) {
      const px = HALF_TILE_W + i;
      const py = HALF_TILE_H - Math.round(i * 0.25) - 2;
      if (rgbaAlpha(buf.getPixel(px, py)) > 0) {
        buf.setPixel(px, py, hexToRgba(hueShiftShade(baseHex, 0.14), 160));
      }
    }
  }

  // Crisp 1px stepped mortar / panel seam around the outer diamond
  buf.strokeIsoDiamond(HALF_TILE_W, HALF_TILE_H, HALF_TILE_W, HALF_TILE_H, seamRgba);

  // Subtle top-left bevel highlight (light comes from top-left)
  for (let i = 1; i < HALF_TILE_H - 1; i++) {
    const px = HALF_TILE_W - i * 2;
    const py = i + 1;
    if (rgbaAlpha(buf.getPixel(px, py)) > 0) {
      buf.setPixel(px, py, hiRgba);
    }
  }

  // Raised floor corner fasteners / mounting rivets (Era 2–4 technical tiles)
  if (era >= 2) {
    const rivets: readonly [number, number][] = [
      [HALF_TILE_W - 1, 3],
      [HALF_TILE_W, 3],
      [HALF_TILE_W - 1, TILE_H - 4],
      [HALF_TILE_W, TILE_H - 4],
      [6, HALF_TILE_H],
      [TILE_W - 7, HALF_TILE_H],
    ];
    for (const [rx, ry] of rivets) {
      buf.setPixel(rx, ry, loRgba);
    }
  }

  return buf;
}

/**
 * Builds a real perforated cold-aisle floor grate tile (64x32 exact) with recessed metal
 * frame bevel, dark cool-slate perforation holes, and crisp 1px metallic cross-ribs.
 */
export function buildColdAisleGrateBuffer(
  grateBaseHex: number,
  grateHoleHex: number,
  frameHex: number,
  accentHex: number,
  hasAccentTrim: boolean,
): PixelBuffer {
  const buf = new PixelBuffer(TILE_W, TILE_H);
  const frameRgba = hexToRgba(frameHex);
  const grateRgba = hexToRgba(grateBaseHex);
  const holeRgba = hexToRgba(grateHoleHex);
  const holeDeepRgba = hexToRgba(hueShiftShade(grateHoleHex, -0.35));
  const ribHiRgba = hexToRgba(hueShiftShade(grateBaseHex, 0.28));
  const innerBevelDark = hexToRgba(hueShiftShade(grateBaseHex, -0.32));
  const trimRgba = hexToRgba(accentHex, 200);

  // Outer raised tile rim
  buf.fillIsoDiamond(HALF_TILE_W, HALF_TILE_H, HALF_TILE_W, HALF_TILE_H, frameRgba);
  buf.strokeIsoDiamond(
    HALF_TILE_W,
    HALF_TILE_H,
    HALF_TILE_W,
    HALF_TILE_H,
    hexToRgba(hueShiftShade(frameHex, -0.36)),
  );

  // Recessed steel grate inset
  buf.fillIsoDiamond(HALF_TILE_W, HALF_TILE_H, HALF_TILE_W - 4, HALF_TILE_H - 2, innerBevelDark);
  buf.fillIsoDiamond(HALF_TILE_W, HALF_TILE_H, HALF_TILE_W - 6, HALF_TILE_H - 3, grateRgba);

  // Real isometric grid of perforated ventilation holes
  for (let u = -4; u <= 4; u++) {
    for (let v = -4; v <= 4; v++) {
      if (Math.abs(u) + Math.abs(v) > 5) continue;
      const hx = HALF_TILE_W + (u - v) * 4;
      const hy = HALF_TILE_H + (u + v) * 2;
      if (hx < 8 || hx >= TILE_W - 9 || hy < 4 || hy >= TILE_H - 5) continue;
      // 2x1 perforated slot with cool-dark interior + top shadow rim
      buf.setPixel(hx, hy - 1, holeDeepRgba);
      buf.setPixel(hx + 1, hy - 1, holeDeepRgba);
      buf.setPixel(hx, hy, holeRgba);
      buf.setPixel(hx + 1, hy, holeRgba);
      // 1px metallic catchlight on lower-right edge of rib
      buf.setPixel(hx + 2, hy, ribHiRgba);
    }
  }

  // Optional subtle cyan/emerald airflow accent bevel for Era 3–4
  if (hasAccentTrim) {
    buf.strokeIsoDiamond(HALF_TILE_W, HALF_TILE_H, HALF_TILE_W - 5, HALF_TILE_H - 2, trimRgba);
  }

  return buf;
}

/**
 * Builds warm DevOps Office / Breakroom floor tiles (64x32 exact) contrasting gently against
 * the cool industrial CPD technical floor.
 */
export function buildOfficeTileBuffer(variant: 'a' | 'b'): PixelBuffer {
  const baseHex = variant === 'a' ? PALETTE.officeTileA : PALETTE.officeTileB;
  const seamHex = hueShiftShade(baseHex, -0.22);
  const grainHex = hueShiftShade(baseHex, variant === 'a' ? -0.07 : 0.08);
  const hiHex = hueShiftShade(baseHex, 0.2);

  const buf = new PixelBuffer(TILE_W, TILE_H);
  buf.fillIsoDiamond(HALF_TILE_W, HALF_TILE_H, HALF_TILE_W, HALF_TILE_H, hexToRgba(baseHex));

  // Subtle warm laminate / ceramic speckle
  for (let y = 2; y < TILE_H - 2; y++) {
    for (let x = 4; x < TILE_W - 4; x++) {
      if (rgbaAlpha(buf.getPixel(x, y)) === 0) continue;
      if (((x + y * 3) & 7) === 0) {
        buf.setPixel(x, y, hexToRgba(grainHex));
      }
    }
  }

  // Top-left gentle light bevel
  for (let i = 1; i < HALF_TILE_H - 1; i++) {
    const px = HALF_TILE_W - i * 2;
    const py = i + 1;
    if (rgbaAlpha(buf.getPixel(px, py)) > 0) {
      buf.setPixel(px, py, hexToRgba(hiHex));
    }
  }

  buf.strokeIsoDiamond(HALF_TILE_W, HALF_TILE_H, HALF_TILE_W, HALF_TILE_H, hexToRgba(seamHex));
  return buf;
}

/**
 * Glowing emerald `EXIT` sign mounted above the CPD security door.
 */
export function buildExitSignBuffer(isLit: boolean): PixelBuffer {
  const buf = new PixelBuffer(26, 12);
  const housingHex = isLit ? 0x22c55e : 0x3b4d5e;
  const housingShade = hueShiftShade(housingHex, -0.35);
  const textRgba = hexToRgba(isLit ? 0xf8fafc : 0x7c8e9e);

  buf.fillRect(1, 1, 24, 9, hexToRgba(housingHex));
  buf.drawHLine(1, 24, 9, hexToRgba(housingShade));
  buf.drawHLine(1, 24, 1, hexToRgba(hueShiftShade(housingHex, 0.35)));

  // Crisp 3x5 pixel letters: E X I T
  const glyph = [
    '###.#.#.###.###',
    '#...#.#..#...#.',
    '##...#...#...#.',
    '#...#.#..#...#.',
    '###.#.#.###..#.',
  ];
  buf.stampSprite(glyph, { '#': textRgba }, 5, 3);
  buf.applyOuterOutline(DEFAULT_PIXEL_INK_RGBA);
  return buf;
}

/**
 * Analog wall clock mounted in the CPD / NOC area.
 */
export function buildWallClockBuffer(): PixelBuffer {
  const buf = new PixelBuffer(16, 16);
  const bezel = hexToRgba(0x526478);
  const bezelHi = hexToRgba(0x9cb0c4);
  const face = hexToRgba(0xeef4fa);
  const faceShade = hexToRgba(0xcbd8e6);
  const hand = hexToRgba(0x18222d);
  const redSec = hexToRgba(0xef4444);

  const cx = 7.5;
  const cy = 7.5;
  for (let y = 1; y <= 14; y++) {
    for (let x = 1; x <= 14; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d <= 6.2) {
        if (d >= 4.8) {
          buf.setPixel(x, y, x + y < 14 ? bezelHi : bezel);
        } else {
          buf.setPixel(x, y, y < 5 ? faceShade : face);
        }
      }
    }
  }
  // Cardinal tick marks
  buf.setPixel(7, 3, hand);
  buf.setPixel(8, 3, hand);
  buf.setPixel(7, 12, hand);
  buf.setPixel(3, 7, hand);
  buf.setPixel(12, 7, hand);
  // Hour & minute hands (10:10 iconic pose)
  buf.drawLine(7, 7, 5, 5, hand);
  buf.drawLine(7, 7, 10, 5, hand);
  buf.setPixel(7, 8, redSec);
  buf.setPixel(7, 7, hand);
  buf.applyOuterOutline(DEFAULT_PIXEL_INK_RGBA);
  return buf;
}

/**
 * Wall-mounted red CO2 fire extinguisher with pressure gauge, hose, and metal bracket.
 */
export function buildFireExtinguisherBuffer(): PixelBuffer {
  const buf = new PixelBuffer(14, 22);
  const redBase = hexToRgba(0xde3b3b);
  const redHi = hexToRgba(0xff7878);
  const redShade = hexToRgba(hueShiftShade(0xde3b3b, -0.45));
  const metal = hexToRgba(0x8a9bad);
  const nozzle = hexToRgba(0x283545);
  const label = hexToRgba(0xf4f7fb);

  // Cylinder body
  buf.fillRect(4, 6, 6, 13, redBase);
  buf.drawVLine(4, 6, 18, redHi);
  buf.drawVLine(9, 6, 18, redShade);
  buf.fillRect(5, 5, 4, 1, redBase);
  // Label stripe
  buf.fillRect(5, 10, 4, 5, label);
  buf.drawHLine(5, 8, 12, hexToRgba(0xef4444));
  // Rounded base bevel
  buf.drawHLine(5, 8, 19, redShade);
  // Valve neck & lever
  buf.fillRect(6, 3, 2, 2, metal);
  buf.drawHLine(5, 9, 2, nozzle);
  // Side hose
  buf.drawVLine(10, 4, 11, nozzle);
  buf.setPixel(11, 11, nozzle);
  buf.setPixel(11, 12, nozzle);
  // Bracket
  buf.drawHLine(3, 10, 15, metal);

  buf.applyOuterOutline(DEFAULT_PIXEL_INK_RGBA);
  return buf;
}

/**
 * Wall exhaust louver / extractor fan (2-frame gentle spinning indicator).
 */
export function buildExtractorBuffer(frame: 0 | 1): PixelBuffer {
  const buf = new PixelBuffer(22, 18);
  const frameHex = 0x8ea0b2;
  const frameHi = hueShiftShade(frameHex, 0.28);
  const frameDark = hueShiftShade(frameHex, -0.35);
  const interior = hexToRgba(0x212f3f);
  const blade = hexToRgba(0x5b6e82);
  const bladeHi = hexToRgba(0x889cb0);

  buf.fillRect(1, 1, 20, 16, hexToRgba(frameHex));
  buf.drawHLine(1, 20, 1, hexToRgba(frameHi));
  buf.drawVLine(1, 1, 16, hexToRgba(frameHi));
  buf.drawHLine(1, 20, 16, hexToRgba(frameDark));
  buf.drawVLine(20, 1, 16, hexToRgba(frameDark));

  // Recessed vent chamber
  buf.fillRect(3, 3, 16, 12, interior);
  // Fan cross blades rotating between frame 0 and 1
  if (frame === 0) {
    buf.fillRect(9, 4, 4, 10, blade);
    buf.fillRect(5, 7, 12, 4, bladeHi);
  } else {
    buf.drawLine(6, 4, 15, 13, bladeHi);
    buf.drawLine(7, 4, 16, 13, blade);
    buf.drawLine(15, 4, 6, 13, bladeHi);
    buf.drawLine(14, 4, 5, 13, blade);
  }
  // Louver slats across the front
  for (const ly of [5, 8, 11, 13]) {
    buf.drawHLine(3, 18, ly, hexToRgba(0x6c7f92, 180));
  }
  buf.fillRect(9, 7, 4, 4, hexToRgba(0x3a4b5d));
  buf.setPixel(10, 8, bladeHi);

  buf.applyOuterOutline(DEFAULT_PIXEL_INK_RGBA);
  return buf;
}

/**
 * Industrial wall-mounted electrical panel ("Cuadro Eléctrico") aligned strictly to the
 * 2:1 isometric Back-Right wall plane (+gx down-right slope), with beveled top cap, side
 * depth return, yellow high-voltage lightning symbol, status LED, side breaker lever, and
 * short metallic wall conduit stubs.
 */
export function buildElectricalPanelBuffer(
  state: 'normal' | 'overload' | 'tripped',
): PixelBuffer {
  const buf = new PixelBuffer(36, 48);
  const bodyHex =
    state === 'overload' ? 0x6b4d2a : state === 'tripped' ? 0x425060 : 0x5c7084;
  const topHex = hueShiftShade(bodyHex, 0.3);
  const sideHex = hueShiftShade(bodyHex, -0.34);
  const doorHex = hueShiftShade(bodyHex, -0.08);
  const conduitHex = hexToRgba(0x748596);
  const conduitDark = hexToRgba(0x475569);
  const ledHex =
    state === 'tripped' ? 0xef4444 : state === 'overload' ? 0xfbbf24 : 0x22c55e;

  const ink = DEFAULT_PIXEL_INK_RGBA;
  const fillIsoDownRight = (
    x0: number,
    y0Top: number,
    spanW: number,
    h: number,
    rgba: ReturnType<typeof hexToRgba>,
  ): void => {
    for (let u = 0; u < spanW; u++) {
      const dy = Math.floor((u + 1) / 2);
      buf.drawVLine(x0 + u, y0Top + dy, y0Top + dy + h - 1, rgba);
    }
  };

  // Top & bottom short metallic wall conduit collars
  buf.fillRect(10, 1, 3, 7, conduitHex);
  buf.drawVLine(12, 1, 7, conduitDark);
  buf.fillRect(20, 5, 3, 7, conduitHex);
  buf.drawVLine(22, 5, 11, conduitDark);
  buf.fillRect(16, 37, 4, 8, conduitHex);
  buf.drawVLine(19, 37, 44, conduitDark);

  // Back-left depth return (-gx thickness protruding from wall)
  for (let u = 0; u < 5; u++) {
    const dy = -Math.floor((u + 1) / 2);
    buf.drawVLine(6 + u, 11 + dy, 35 + dy, hexToRgba(sideHex));
  }
  // Top beveled lid (2:1 slope matching Back-Right wall)
  for (let t = 0; t < 4; t++) {
    const bx = 6 + t;
    const by = 10 - Math.floor(t / 2);
    for (let u = 0; u < 20; u++) {
      buf.setPixel(bx + u, by + Math.floor((u + 1) / 2), hexToRgba(topHex));
    }
  }
  // Main front door face (2:1 slope +gx down-right)
  fillIsoDownRight(6, 11, 20, 26, hexToRgba(bodyHex));
  fillIsoDownRight(8, 13, 16, 22, hexToRgba(doorHex));
  // Subtle top-left bevel highlight on door
  for (let u = 0; u < 16; u++) {
    buf.setPixel(8 + u, 13 + Math.floor((u + 1) / 2), hexToRgba(hueShiftShade(bodyHex, 0.28)));
  }

  // Status LED + recessed dark voltage meter on upper door
  fillIsoDownRight(9, 15, 4, 3, hexToRgba(0x182430));
  buf.fillRect(10, 16, 2, 2, hexToRgba(ledHex));
  fillIsoDownRight(15, 18, 7, 3, hexToRgba(0x182430));
  fillIsoDownRight(16, 19, state === 'tripped' ? 2 : 5, 1, hexToRgba(ledHex));

  // Crisp centered yellow high-voltage lightning bolt
  const warnYel = hexToRgba(0xfacc15);
  buf.stampSprite(
    [
      '...##..',
      '..##...',
      '.#####.',
      '...###.',
      '..##...',
      '.##....',
      '.#.....',
    ],
    { '#': warnYel },
    12,
    24,
  );

  // Lower door ventilation louvers
  for (const ly of [31, 33]) {
    fillIsoDownRight(10, ly, 12, 1, hexToRgba(0x243140));
  }

  // Side breaker lever (UP green = ON, DOWN red = TRIPPED)
  const leverCol = hexToRgba(state === 'tripped' ? 0xef4444 : 0x22c55e);
  const leverY = state === 'tripped' ? 31 : 21;
  buf.fillRect(26, 25, 3, 3, hexToRgba(0x283645));
  buf.drawVLine(28, Math.min(25, leverY), Math.max(27, leverY), hexToRgba(0x94a3b8));
  buf.fillRect(27, leverY, 4, 3, leverCol);

  buf.applyOuterOutline(ink);
  return buf;
}

export const RISER_GROMMET_Y = 20;
export const RISER_HEIGHT = 24;

/**
 * Vertical pixel-art 4-strand multicolor cable riser bundle (14x24) calibrated to the
 * exact vertical span between the Edge Firewall roof grommet (y=20) and the overhead
 * ladder tray underside (y=0..1).
 */
export function buildOverheadRiserBuffer(dimmed = false): PixelBuffer {
  const buf = new PixelBuffer(14, RISER_HEIGHT);
  const ink = DEFAULT_PIXEL_INK_RGBA;
  const collar = hexToRgba(0x3a4a5c);
  const hole = hexToRgba(0x111a24);
  const tieWrap = hexToRgba(0x243140);
  const palette = dimmed ? TRAY_WIRE_COLORS_DIM : TRAY_WIRE_COLORS;

  // Dark recessed roof pass-through grommet collar centered at y=20 (matches getRoofGrommetAnchor)
  buf.fillRect(2, RISER_GROMMET_Y - 1, 10, 4, collar);
  buf.fillRect(3, RISER_GROMMET_Y, 8, 2, hole);

  // 4 vertical parallel strands rising continuously from grommet into overhead ladder tray underside
  for (let y = 0; y <= RISER_GROMMET_Y; y++) {
    const isTie = y === 6 || y === 13;
    for (let c = 0; c < 4; c++) {
      const col = isTie ? tieWrap : hexToRgba(palette[c]);
      buf.setPixel(4 + c * 2, y, col);
      if (!isTie && c < 3) {
        buf.setPixel(5 + c * 2, y, hexToRgba(0x1d2835));
      }
    }
  }

  buf.applyOuterOutline(ink);
  return buf;
}

/**
 * Restrained industrial wire palette nestled inside steel ladder trays (never neon rainbow blocks).
 * Each cable renders as a single 1px logical thread separated by dark tray bed and steel rungs.
 */
export const TRAY_WIRE_COLORS: readonly number[] = [
  0x3894cc, // Restrained steel-blue fiber
  0xd16136, // Restrained terracotta-orange trunk
  0xcda02d, // Restrained ochre-yellow power/mgmt
  0x2fa062, // Restrained emerald telemetry
] as const;

const TRAY_WIRE_COLORS_DIM: readonly number[] = [
  0x285674,
  0x7c402a,
  0x7a6226,
  0x245e3e,
] as const;

/**
 * Exact vertical row offsets (from top of 32x30 tray buffer) for the 4 individual 1px wires.
 * Used both by the pixel bakery and by 2x2px micro-pulse packet routing so pulses ride on exact wires.
 */
export const TRAY_WIRE_ROWS: readonly number[] = [4, 6, 8, 10] as const;

/**
 * Builds a seamless 1-tile (32x16 iso step -> 32x30 buffer) pixel-art metallic ladder cable tray.
 * Steel rails and exact 2:1 isometric transverse rungs are the visual star; 1..4 restrained 1px
 * wires sit recessed inside the dark tray bed with 1px dark/rung separation between every wire.
 */
export function buildOverheadTraySegmentBuffer(
  axis: 'gx' | 'gy',
  cableCount: number,
  dimmed = false,
): PixelBuffer {
  const buf = new PixelBuffer(32, 30);
  const clampedCables = Math.max(1, Math.min(4, Math.round(cableCount)));
  const ink = DEFAULT_PIXEL_INK_RGBA;
  const railTopHi = hexToRgba(dimmed ? 0x7e8d9c : 0xb8c6d4);
  const railMid = hexToRgba(dimmed ? 0x647484 : PALETTE.trayMetalLight);
  const railDark = hexToRgba(dimmed ? 0x455464 : PALETTE.trayMetalDark);
  const railRivet = hexToRgba(0x364452);
  const bedDark = hexToRgba(0x1e2a38);
  const rungHi = hexToRgba(dimmed ? 0x677787 : 0x90a1b1);
  const rungShade = hexToRgba(dimmed ? 0x455464 : 0x566677);
  const wirePalette = dimmed ? TRAY_WIRE_COLORS_DIM : TRAY_WIRE_COLORS;

  for (let px = 0; px < 32; px++) {
    const step = axis === 'gx' ? Math.floor(px / 2) : Math.floor((31 - px) / 2);
    const baseY = step;

    for (let row = 0; row <= 14; row++) {
      const py = baseY + row;
      if (row === 0 || row === 14) {
        buf.setPixel(px, py, ink);
      } else if (row === 1) {
        buf.setPixel(px, py, railTopHi);
      } else if (row === 2) {
        buf.setPixel(px, py, railDark);
      } else if (row === 12) {
        buf.setPixel(px, py, railMid);
      } else if (row === 13) {
        // Front vertical steel rail lip with crisp mounting rivets every 16px
        const isRivet = (px & 15) === 7;
        buf.setPixel(px, py, isRivet ? railRivet : railDark);
      } else {
        // Recessed ladder tray interior (rows 3..11):
        // Exact 2:1 isometric transverse metallic rungs (64 mod 16 === 0 -> 100% seamless tiling)
        const phase =
          axis === 'gx'
            ? (px + 2 * py) & 15
            : (((px - 2 * py) % 16) + 16) % 16;
        let pixel = bedDark;
        if (phase === 0 || phase === 1) {
          pixel = rungHi;
        } else if (phase === 2 || phase === 3) {
          pixel = rungShade;
        }

        // 1px restrained wires nestled cleanly on even rows (4, 6, 8, 10), strictly separated
        // by dark tray bed & steel rungs on odd rows (3, 5, 7, 9, 11)
        const wireIdx = TRAY_WIRE_ROWS.indexOf(row);
        if (wireIdx >= 0 && wireIdx < clampedCables) {
          pixel = hexToRgba(wirePalette[wireIdx]);
        }
        buf.setPixel(px, py, pixel);
      }
    }
  }

  return buf;
}

/**
 * Builds a crisp pixel-art beveled steel junction gusset plate / end-cap for overhead tray corners
 * so no ladder tray ever looks abruptly cut off in mid-air.
 */
export function buildOverheadTrayJunctionBuffer(
  kind: 'elbow' | 'endcap_gx' | 'endcap_gy',
): PixelBuffer {
  const ink = DEFAULT_PIXEL_INK_RGBA;
  const hi = hexToRgba(0xb8c6d4);
  const mid = hexToRgba(PALETTE.trayMetalLight);
  const dark = hexToRgba(PALETTE.trayMetalDark);
  const rivet = hexToRgba(0x2d3b49);

  if (kind === 'elbow') {
    const buf = new PixelBuffer(24, 18);
    buf.fillIsoDiamond(12, 8, 10, 5, mid);
    // Top-left specular catchlight & lower side flange
    for (let dx = -9; dx <= 8; dx++) {
      const yEdge = 8 + Math.round((5 * (10 - Math.abs(dx))) / 10);
      buf.setPixel(12 + dx, yEdge, dark);
      buf.setPixel(12 + dx, yEdge + 1, dark);
    }
    buf.drawIsoLine2to1(12, 3, 5, -1, 1, hi);
    // Four corner mounting bolts
    buf.setPixel(12, 5, rivet);
    buf.setPixel(12, 10, rivet);
    buf.setPixel(6, 8, rivet);
    buf.setPixel(17, 8, rivet);
    buf.applyOuterOutline(ink);
    return buf;
  }

  // Steel end-cap flange sealing the termination of a ladder tray run
  const buf = new PixelBuffer(14, 16);
  const dirX: 1 | -1 = kind === 'endcap_gx' ? 1 : -1;
  const startX = kind === 'endcap_gx' ? 2 : 11;
  for (let row = 1; row <= 13; row++) {
    buf.setPixel(startX, row, row <= 2 ? hi : row >= 11 ? dark : mid);
    buf.setPixel(startX + dirX, row, row <= 2 ? mid : dark);
  }
  buf.setPixel(startX, 5, rivet);
  buf.setPixel(startX, 10, rivet);
  buf.applyOuterOutline(ink);
  return buf;
}

export const DROP_CHUTE_GROMMET_Y = 19;
export const DROP_CHUTE_HEIGHT = 22;

/**
 * Builds an organic pixel-art cable waterfall drop (12x22): a sleek curved 3-strand cable bundle
 * peeling cleanly off the underside of the overhead steel ladder tray (y=0..1) directly into a
 * dark recessed roof pass-through grommet (`pasacables oscuro`) centered at y=19 (exact match to
 * `getRoofGrommetAnchor` for 10U racks at RACK_CABINET_HEIGHT=56 and rackTrayElevation=74).
 */
export function buildOverheadDropChuteBuffer(
  cableHex: number,
  dimmed = false,
  secondaryHex?: number,
  tertiaryHex?: number,
): PixelBuffer {
  const buf = new PixelBuffer(12, DROP_CHUTE_HEIGHT);
  const ink = DEFAULT_PIXEL_INK_RGBA;
  const grommetRim = hexToRgba(0x2e3d4f);
  const grommetHole = hexToRgba(0x111a24);
  const tieWrap = hexToRgba(0x243140);

  const strandA = hexToRgba(
    dimmed ? hueShiftShade(cableHex, -0.45) : cableHex,
  );
  const strandBHex = secondaryHex ?? TRAY_WIRE_COLORS[0];
  const strandB = hexToRgba(
    dimmed ? hueShiftShade(strandBHex, -0.45) : strandBHex,
  );
  const strandCHex = tertiaryHex ?? TRAY_WIRE_COLORS[2];
  const strandC = hexToRgba(
    dimmed ? hueShiftShade(strandCHex, -0.45) : strandCHex,
  );

  // Dark recessed roof pass-through grommet (pasacables oscuro) flush at roofY (y = 18..20)
  buf.drawHLine(4, 8, DROP_CHUTE_GROMMET_Y - 1, grommetRim);
  buf.drawHLine(3, 9, DROP_CHUTE_GROMMET_Y, grommetRim);
  buf.drawHLine(4, 8, DROP_CHUTE_GROMMET_Y, grommetHole);
  buf.drawHLine(4, 8, DROP_CHUTE_GROMMET_Y + 1, grommetHole);
  buf.drawHLine(5, 7, DROP_CHUTE_GROMMET_Y + 2, grommetRim);

  // Organic 3-strand cable waterfall dropping straight out of tray underside (y = 0..1) into grommet (y = 19)
  for (let y = 0; y <= DROP_CHUTE_GROMMET_Y; y++) {
    const ox = y <= 1 ? 6 : 5;
    const isTie = y === 7 || y === 13;
    buf.setPixel(ox, y, isTie ? tieWrap : strandA);
    buf.setPixel(ox + 1, y, isTie ? tieWrap : strandB);
    buf.setPixel(ox + 2, y, isTie ? tieWrap : strandC);
  }

  // Subtle top highlight on the upper bend of the waterfall curve
  buf.setPixel(6, 1, hexToRgba(hueShiftShade(cableHex, dimmed ? -0.2 : 0.25)));
  buf.setPixel(5, 2, hexToRgba(hueShiftShade(strandBHex, dimmed ? -0.2 : 0.25)));

  buf.applyOuterOutline(ink);
  return buf;
}

/**
 * Clean 2x2px luminous data micro-pulse integrated onto 1px tray wires (stored inside a 4x4
 * atlas cell with transparent exterior — strictly zero thick dark border or oval capsule).
 */
export function buildPacketBuffer(colorHex: number): PixelBuffer {
  const buf = new PixelBuffer(4, 4);
  const hi = hexToRgba(hueShiftShade(colorHex, 0.52));
  const core = hexToRgba(colorHex);
  buf.setPixel(1, 1, hi);
  buf.setPixel(2, 1, core);
  buf.setPixel(1, 2, core);
  buf.setPixel(2, 2, core);
  return buf;
}

/**
 * Bakes all Phase 1 room architecture textures into the provided `PixelAtlas` and flushes once.
 */
export function bakeRoomAtlas(atlas: PixelAtlas): void {
  const eras: readonly EraId[] = [1, 2, 3, 4];

  for (const era of eras) {
    const theme = ERA_THEMES[era];
    atlas.pack(
      `floor:e${era}:a`,
      buildFloorTileBuffer(theme.floorAisleA, theme.floorGridLine, era, 'a'),
    );
    atlas.pack(
      `floor:e${era}:b`,
      buildFloorTileBuffer(theme.floorAisleB, theme.floorGridLine, era, 'b'),
    );
    atlas.pack(
      `floor:e${era}:zone_a`,
      buildFloorTileBuffer(theme.floorZoneA, theme.floorGridLine, era, 'a'),
    );
    atlas.pack(
      `floor:e${era}:zone_b`,
      buildFloorTileBuffer(theme.floorZoneB, theme.floorGridLine, era, 'b'),
    );
    atlas.pack(
      `floor:e${era}:grate`,
      buildColdAisleGrateBuffer(
        theme.grateBase,
        theme.grateHole,
        theme.floorAisleB,
        theme.accentColor,
        false,
      ),
    );
  }

  // DevOps Office warm tiles (shared across eras)
  atlas.pack('floor:office:a', buildOfficeTileBuffer('a'));
  atlas.pack('floor:office:b', buildOfficeTileBuffer('b'));

  // Architectural wall fixtures
  atlas.pack('fixture:exit_sign:on', buildExitSignBuffer(true));
  atlas.pack('fixture:exit_sign:off', buildExitSignBuffer(false));
  atlas.pack('fixture:clock', buildWallClockBuffer());
  atlas.pack('fixture:extinguisher', buildFireExtinguisherBuffer());
  atlas.pack('fixture:extractor:0', buildExtractorBuffer(0));
  atlas.pack('fixture:extractor:1', buildExtractorBuffer(1));
  atlas.pack('fixture:elec_panel:normal', buildElectricalPanelBuffer('normal'));
  atlas.pack('fixture:elec_panel:overload', buildElectricalPanelBuffer('overload'));
  atlas.pack('fixture:elec_panel:tripped', buildElectricalPanelBuffer('tripped'));

  // Pixel-art metallic ladder cable tray segments (exact 2:1 isometric tiling), junctions, risers & roof drops
  for (const cableCount of [1, 2, 3, 4] as const) {
    atlas.pack(
      `tray:gx:c${cableCount}`,
      buildOverheadTraySegmentBuffer('gx', cableCount, false),
    );
    atlas.pack(
      `tray:gy:c${cableCount}`,
      buildOverheadTraySegmentBuffer('gy', cableCount, false),
    );
  }
  atlas.pack('tray:gx:dim', buildOverheadTraySegmentBuffer('gx', 3, true));
  atlas.pack('tray:gy:dim', buildOverheadTraySegmentBuffer('gy', 3, true));
  atlas.pack('tray:junction:elbow', buildOverheadTrayJunctionBuffer('elbow'));
  atlas.pack('tray:junction:endcap_gx', buildOverheadTrayJunctionBuffer('endcap_gx'));
  atlas.pack('tray:junction:endcap_gy', buildOverheadTrayJunctionBuffer('endcap_gy'));
  atlas.pack('tray:riser:on', buildOverheadRiserBuffer(false));
  atlas.pack('tray:riser:dim', buildOverheadRiserBuffer(true));
  for (let i = 0; i < TRAY_WIRE_COLORS.length; i++) {
    atlas.pack(
      `tray:drop:${i}`,
      buildOverheadDropChuteBuffer(
        TRAY_WIRE_COLORS[i],
        false,
        TRAY_WIRE_COLORS[(i + 1) % TRAY_WIRE_COLORS.length],
        TRAY_WIRE_COLORS[(i + 2) % TRAY_WIRE_COLORS.length],
      ),
    );
  }
  atlas.pack(
    'tray:drop:dim',
    buildOverheadDropChuteBuffer(
      TRAY_WIRE_COLORS[0],
      true,
      TRAY_WIRE_COLORS[1],
      TRAY_WIRE_COLORS[2],
    ),
  );

  // Overhead tray 2x2px luminous micro-pulse packets
  atlas.pack('packet:white', buildPacketBuffer(0xf4f8fc));
  atlas.pack('packet:cyan', buildPacketBuffer(PALETTE.cableCyan));
  atlas.pack('packet:orange', buildPacketBuffer(PALETTE.cableOrange));
  atlas.pack('packet:yellow', buildPacketBuffer(PALETTE.cableYellow));
  atlas.pack('packet:green', buildPacketBuffer(PALETTE.cableGreen));
  atlas.pack('packet:red', buildPacketBuffer(PALETTE.cableRed));

  atlas.flush();
}
