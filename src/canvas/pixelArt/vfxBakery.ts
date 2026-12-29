import { HALF_TILE_H, HALF_TILE_W, TILE_H, TILE_W } from '../isoMath.ts';
import type { PixelAtlas } from './pixelAtlas.ts';
import {
  DEFAULT_PIXEL_INK_RGBA,
  PixelBuffer,
  hexToRgba,
  type RgbaColor,
} from './pixelBuffer.ts';

/**
 * Pure TypeScript Pixel-Art Diegetic Bubbles, Particle VFX & Tactical Tiles Bakery
 * (Visual Refactor v3.0 — Phase 3).
 *
 * Strictly zero DOM, Canvas, PixiJS runtime, Math.random() or Date.now() dependencies.
 * Matches the official reference style: crisp #F8FAFC speech bubbles with 1px #18222D
 * border and bottom pixel pointer, 2x2 / 3x3 pixelated flames/smoke/sparks/steam,
 * and Bayer 2x2 dithered 64x32 isometric tactical heatmap tiles.
 */

const INK = DEFAULT_PIXEL_INK_RGBA;
const BUBBLE_BG = hexToRgba(0xf8fafc);
const BUBBLE_SHADE = hexToRgba(0xdce6f0);
const BUBBLE_HILITE = hexToRgba(0xffffff);

export type TacticalHeatSpriteId =
  | 'tactical:heat_cool'
  | 'tactical:heat_mild'
  | 'tactical:heat_warn'
  | 'tactical:heat_hot';

/**
 * Draws a crisp rectangular pixel speech bubble with notched corners, subtle bottom bevel,
 * 1px #18222D border, and centered bottom triangular pointer.
 */
function drawSpeechBubbleShell(
  buf: PixelBuffer,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  // Inner crisp white fill (with 1px notched corners for clean pixel silhouette)
  buf.fillRect(x + 1, y, w - 2, h, INK);
  buf.fillRect(x, y + 1, w, h - 2, INK);
  buf.fillRect(x + 1, y + 1, w - 2, h - 2, BUBBLE_BG);
  buf.drawHLine(x + 2, x + w - 3, y + 1, BUBBLE_HILITE);
  buf.drawHLine(x + 1, x + w - 2, y + h - 2, BUBBLE_SHADE);

  // Centered bottom pixel pointer (5px wide at base tapering to 1px tip)
  const midX = x + Math.floor(w / 2);
  const py = y + h - 1;
  buf.fillRect(midX - 2, py, 5, 1, BUBBLE_BG);
  buf.setPixel(midX - 3, py, INK);
  buf.setPixel(midX + 3, py, INK);
  buf.fillRect(midX - 1, py + 1, 3, 1, BUBBLE_BG);
  buf.setPixel(midX - 2, py + 1, INK);
  buf.setPixel(midX + 2, py + 1, INK);
  buf.setPixel(midX, py + 2, BUBBLE_SHADE);
  buf.setPixel(midX - 1, py + 2, INK);
  buf.setPixel(midX + 1, py + 2, INK);
  buf.setPixel(midX, py + 3, INK);
}

/**
 * Builds a 24x24 pixel-art alert speech bubble with warning triangle & '!'.
 */
export function buildAlertBubbleBuffer(severity: 'warn' | 'danger'): PixelBuffer {
  const buf = new PixelBuffer(24, 24);
  drawSpeechBubbleShell(buf, 2, 1, 20, 18);

  const fillCol =
    severity === 'danger' ? hexToRgba(0xef4444) : hexToRgba(0xfacc15);
  const shadeCol =
    severity === 'danger' ? hexToRgba(0xdc2626) : hexToRgba(0xf59e0b);
  const bangCol = severity === 'danger' ? hexToRgba(0xf8fafc) : INK;

  // Pixel-stepped warning triangle centered inside bubble
  const cx = 11;
  for (let row = 0; row < 11; row++) {
    const half = Math.floor(row / 2) + 1;
    const py = 4 + row;
    buf.drawHLine(cx - half, cx + half, py, INK);
    if (row >= 1 && row <= 9) {
      const innerHalf = Math.max(0, half - 1);
      buf.drawHLine(cx - innerHalf, cx + innerHalf, py, row > 7 ? shadeCol : fillCol);
    }
  }
  buf.drawHLine(cx - 5, cx + 5, 14, INK);

  // Crisp '!' glyph inside triangle
  buf.fillRect(cx, 7, 2, 4, bangCol);
  buf.fillRect(cx, 12, 2, 1, bangCol);
  return buf;
}

/**
 * Builds a 24x24 pixel-art speech bubble with metallic steel wrench icon.
 */
export function buildWrenchBubbleBuffer(): PixelBuffer {
  const buf = new PixelBuffer(24, 24);
  drawSpeechBubbleShell(buf, 2, 1, 20, 18);

  const metal = hexToRgba(0x94a3b8);
  const dark = hexToRgba(0x64748b);
  const hi = hexToRgba(0xe2e8f0);

  // Diagonal wrench handle
  buf.stampSprite(
    [
      '.......KKK..',
      '......KHHKK.',
      '.....KHH.K..',
      '.....KHMKK..',
      '....KMHDK...',
      '...KMHDK....',
      '..KMHDK.....',
      '.KHDMK......',
      '.KDDK.......',
      '..KK........',
    ],
    {
      K: INK,
      H: hi,
      M: metal,
      D: dark,
    },
    6,
    5,
  );
  return buf;
}

/**
 * Builds a 24x24 pixel-art speech bubble for DISK_FULL alerts.
 */
export function buildDiskBubbleBuffer(): PixelBuffer {
  const buf = new PixelBuffer(24, 24);
  drawSpeechBubbleShell(buf, 2, 1, 20, 18);

  const body = hexToRgba(0x94a3b8);
  const dark = hexToRgba(0x475569);
  const red = hexToRgba(0xef4444);

  buf.fillRect(7, 5, 10, 10, INK);
  buf.fillRect(8, 6, 8, 8, body);
  buf.drawHLine(8, 15, 8, dark);
  buf.drawHLine(8, 15, 11, dark);
  buf.fillRect(9, 12, 6, 2, red);
  buf.fillRect(9, 9, 4, 2, red);
  buf.setPixel(14, 7, hexToRgba(0xfef08a));
  return buf;
}

/**
 * Builds a 24x24 pixel-art speech bubble for disconnected network cable alerts.
 */
export function buildCableBubbleBuffer(): PixelBuffer {
  const buf = new PixelBuffer(24, 24);
  drawSpeechBubbleShell(buf, 2, 1, 20, 18);

  const red = hexToRgba(0xef4444);
  const hi = hexToRgba(0xfca5a5);
  buf.drawLine(8, 6, 15, 13, red);
  buf.drawLine(8, 7, 14, 13, red);
  buf.drawLine(15, 6, 8, 13, red);
  buf.drawLine(14, 6, 8, 12, red);
  buf.setPixel(9, 7, hi);
  buf.setPixel(14, 7, hi);
  return buf;
}

/**
 * Builds a 24x24 pixel-art emerald confirmation checkmark speech bubble.
 */
export function buildCheckBubbleBuffer(): PixelBuffer {
  const buf = new PixelBuffer(24, 24);
  drawSpeechBubbleShell(buf, 2, 1, 20, 18);

  const ok = hexToRgba(0x16a34a);
  const hi = hexToRgba(0x4ade80);
  buf.stampSprite(
    [
      '..........GG',
      '.........GHH',
      '........GHH.',
      '.GG....GHH..',
      '.GHH..GHH...',
      '..GHHGHH....',
      '...GHHH.....',
      '....GG......',
    ],
    { G: ok, H: hi },
    6,
    6,
  );
  return buf;
}

/**
 * Builds crisp #F8FAFC pixel speech bubble shells for floating economic payouts
 * (+$150, +$450) and tactical feedback notices.
 */
export function buildIncomeBubbleBuffer(size: 'sm' | 'lg'): PixelBuffer {
  const w = size === 'sm' ? 54 : 78;
  const h = 23;
  const buf = new PixelBuffer(w, h);
  drawSpeechBubbleShell(buf, 1, 1, w - 2, 17);
  return buf;
}

/**
 * Builds 4 animated pixel-art flame frames (12x14) matching the fiery faulty rack in the reference.
 */
export function buildFlameFrameBuffer(frame: 0 | 1 | 2 | 3): PixelBuffer {
  const buf = new PixelBuffer(12, 14);
  const red = hexToRgba(0xef4444);
  const org = hexToRgba(0xf97316);
  const amb = hexToRgba(0xfb923c);
  const yel = hexToRgba(0xfef08a);
  const palette: Readonly<Record<string, RgbaColor>> = {
    R: red,
    O: org,
    A: amb,
    Y: yel,
  };

  const frames: readonly (readonly string[])[] = [
    [
      '.....O......',
      '....OO..R...',
      '...OAO.OO...',
      '..OOAOOAO...',
      '..ORAAOOR...',
      '.RROYYAORR..',
      '.ROYYYYAOR..',
      '.ROAYYYAOR..',
      '..RYYYYYR...',
      '..ROYYOOR...',
      '...RRRRR....',
    ],
    [
      '....R...O...',
      '...OO..OO...',
      '..OAO.OAO...',
      '..OOAOOAOR..',
      '.RROAAOORR..',
      '.ROAYYYAOR..',
      '.ROYYYYAOR..',
      '..RYYYYYR...',
      '..ROYYOOR...',
      '..ROYYOOR...',
      '...RRRRR....',
    ],
    [
      '..O.....R...',
      '..OO...OO...',
      '..OAO.OAO...',
      '...OOAAOOR..',
      '..RROAAOOR..',
      '.ROAYYYAOR..',
      '.ROYYYYAOR..',
      '.ROAYYYAOR..',
      '..RYYYYYR...',
      '..RROOORR...',
      '...RRRRR....',
    ],
    [
      '......O.....',
      '..R..OO.....',
      '..O..OAO.R..',
      '..OOAOAAOO..',
      '.RROAAOORR..',
      '.ROYYYYAOR..',
      '.ROAYYYAOR..',
      '..RYYYYYR...',
      '..ROYYOOR...',
      '..RROOORR...',
      '...RRRRR....',
    ],
  ];
  buf.stampSprite(frames[frame], palette, 0, 2);
  return buf;
}

/**
 * Builds 3 rising pixel smoke puff frames (10x10) with cool slate tones (zero pure black).
 */
export function buildSmokeFrameBuffer(frame: 0 | 1 | 2): PixelBuffer {
  const buf = new PixelBuffer(10, 10);
  const dark = hexToRgba(0x475569, 215);
  const mid = hexToRgba(0x64748b, 195);
  const light = hexToRgba(0x94a3b8, 165);
  const pal = { D: dark, M: mid, L: light };

  const frames: readonly (readonly string[])[] = [
    [
      '..........',
      '...LLL....',
      '..LMMML...',
      '..MMMDM...',
      '..DDMDD...',
      '...DDD....',
    ],
    [
      '...LL.....',
      '..LMMML...',
      '.LMMMMML..',
      '.MMDMDDM..',
      '..DDMDD...',
      '...DDD....',
    ],
    [
      '..LL..L...',
      '.LMMMLML..',
      '.MMLMMMML.',
      '..MMMMMM..',
      '...MDMD...',
    ],
  ];
  buf.stampSprite(frames[frame], pal, 0, 2);
  return buf;
}

/**
 * Builds 2 crisp electric spark frames (6x6).
 */
export function buildSparkFrameBuffer(frame: 0 | 1): PixelBuffer {
  const buf = new PixelBuffer(6, 6);
  const core = hexToRgba(0xfef08a);
  const edge = hexToRgba(0xf97316);
  if (frame === 0) {
    buf.fillRect(2, 2, 2, 2, core);
    buf.setPixel(2, 0, edge);
    buf.setPixel(3, 5, edge);
    buf.setPixel(0, 3, edge);
    buf.setPixel(5, 2, edge);
  } else {
    buf.fillRect(2, 2, 2, 2, hexToRgba(0xffffff));
    buf.setPixel(1, 1, core);
    buf.setPixel(4, 1, core);
    buf.setPixel(1, 4, edge);
    buf.setPixel(4, 4, edge);
  }
  return buf;
}

/**
 * Builds 2 subtle warm air / OC Tier 2 particle frames (6x8).
 */
export function buildHeatWispFrameBuffer(frame: 0 | 1): PixelBuffer {
  const buf = new PixelBuffer(6, 8);
  const warm = hexToRgba(0xfb923c, 210);
  const oc = hexToRgba(0xe879f9, 185);
  if (frame === 0) {
    buf.fillRect(2, 1, 2, 2, warm);
    buf.fillRect(1, 3, 2, 2, oc);
    buf.fillRect(2, 5, 2, 2, warm);
  } else {
    buf.fillRect(1, 1, 2, 2, oc);
    buf.fillRect(2, 3, 2, 2, warm);
    buf.fillRect(3, 5, 2, 2, oc);
  }
  return buf;
}

/**
 * Builds 2 pixelated vertical wavy heat shimmer strips (8x24) for >= 36°C rooms.
 */
export function buildHeatWaveStripBuffer(frame: 0 | 1): PixelBuffer {
  const buf = new PixelBuffer(8, 24);
  const a = hexToRgba(0xf97316, 155);
  const b = hexToRgba(0xfbbf24, 120);
  for (let y = 0; y < 24; y += 2) {
    const wave = Math.round(Math.sin((y / 24) * Math.PI * 2 + (frame === 0 ? 0 : Math.PI)) * 1.8);
    const x = 3 + wave;
    buf.fillRect(x, y, 2, 2, y % 4 === 0 ? a : b);
  }
  return buf;
}

/**
 * Builds 2 delicate pixel coffee steam wisp frames (6x8).
 */
export function buildSteamFrameBuffer(frame: 0 | 1): PixelBuffer {
  const buf = new PixelBuffer(6, 8);
  const a = hexToRgba(0xf8fafc, 180);
  const b = hexToRgba(0xcbd5e1, 130);
  if (frame === 0) {
    buf.fillRect(2, 0, 2, 2, b);
    buf.fillRect(1, 2, 2, 2, a);
    buf.fillRect(2, 4, 2, 2, a);
  } else {
    buf.fillRect(1, 0, 2, 2, b);
    buf.fillRect(2, 2, 2, 2, a);
    buf.fillRect(3, 4, 2, 2, b);
  }
  return buf;
}

/**
 * Builds 2 crisp 2x2 / 3x3 pixel cooling airflow specks (4x4).
 */
export function buildCoolSpeckBuffer(frame: 0 | 1): PixelBuffer {
  const buf = new PixelBuffer(4, 4);
  if (frame === 0) {
    buf.fillRect(1, 1, 2, 2, hexToRgba(0xe0f2fe, 220));
    buf.setPixel(0, 2, hexToRgba(0x38bdf8, 180));
  } else {
    buf.fillRect(0, 1, 3, 2, hexToRgba(0x7dd3fc, 210));
  }
  return buf;
}

/**
 * Builds 2 crisp pixel dust puff frames (4x4).
 */
export function buildDustSpeckBuffer(frame: 0 | 1): PixelBuffer {
  const buf = new PixelBuffer(4, 4);
  if (frame === 0) {
    buf.fillRect(1, 1, 2, 2, hexToRgba(0xcbd5e1, 200));
  } else {
    buf.fillRect(0, 1, 3, 2, hexToRgba(0x94a3b8, 175));
    buf.setPixel(2, 0, hexToRgba(0xcbd5e1, 150));
  }
  return buf;
}

/**
 * Builds a crisp 8x8 pixel celebration star.
 */
export function buildStarParticleBuffer(): PixelBuffer {
  const buf = new PixelBuffer(8, 8);
  const core = hexToRgba(0xfef08a);
  const edge = hexToRgba(0x4ade80);
  buf.fillRect(3, 1, 2, 6, edge);
  buf.fillRect(1, 3, 6, 2, edge);
  buf.fillRect(3, 3, 2, 2, core);
  return buf;
}

/**
 * Builds crisp pixel binary '0' and '1' glyphs (7x9) with 1px #18222D outline.
 */
export function buildCodeGlyphBuffer(digit: '0' | '1'): PixelBuffer {
  const buf = new PixelBuffer(7, 9);
  const fg = hexToRgba(0x67e8f9);
  if (digit === '0') {
    buf.stampSprite(
      [
        '.CCC.',
        'C...C',
        'C..CC',
        'C.C.C',
        'CC..C',
        'C...C',
        '.CCC.',
      ],
      { C: fg },
      1,
      1,
    );
  } else {
    buf.stampSprite(
      [
        '..C..',
        '.CC..',
        '..C..',
        '..C..',
        '..C..',
        '..C..',
        '.CCC.',
      ],
      { C: fg },
      1,
      1,
    );
  }
  buf.applyOuterOutline(INK);
  return buf;
}

/**
 * Builds stepped pixel-art beacon halos for blackout emergency light & backup UPS units.
 */
export function buildBeaconHaloBuffer(tone: 'red' | 'amber'): PixelBuffer {
  const buf = new PixelBuffer(20, 20);
  const outer = tone === 'red' ? hexToRgba(0xef4444, 64) : hexToRgba(0xf59e0b, 68);
  const mid = tone === 'red' ? hexToRgba(0xef4444, 138) : hexToRgba(0xfbbf24, 148);
  const core = tone === 'red' ? hexToRgba(0xfecdd3) : hexToRgba(0xfef3c7);

  buf.fillRect(4, 2, 12, 16, outer);
  buf.fillRect(2, 4, 16, 12, outer);
  buf.fillRect(6, 5, 8, 10, mid);
  buf.fillRect(5, 6, 10, 8, mid);
  buf.fillRect(8, 8, 4, 4, core);
  return buf;
}

/**
 * Builds a crisp pixel-art electrical arc burst (16x16) for overload flashes.
 */
export function buildArcBurstBuffer(): PixelBuffer {
  const buf = new PixelBuffer(16, 16);
  const yel = hexToRgba(0xfef08a);
  const amb = hexToRgba(0xf59e0b);
  buf.drawLine(8, 1, 6, 7, amb);
  buf.drawLine(6, 7, 10, 8, amb);
  buf.drawLine(10, 8, 7, 14, amb);
  buf.drawLine(2, 7, 7, 8, yel);
  buf.drawLine(9, 7, 14, 9, yel);
  buf.fillRect(7, 7, 2, 2, hexToRgba(0xffffff));
  buf.applyOuterOutline(INK);
  return buf;
}

/**
 * Builds a 64x32 Bayer 2x2 dithered pixel-art isometric thermal overlay tile.
 */
export function buildTacticalHeatTileBuffer(
  fillHex: number,
  fillAlpha: number,
  ditherHex: number,
  ditherAlpha: number,
  borderHex: number,
): PixelBuffer {
  const buf = new PixelBuffer(TILE_W, TILE_H);
  buf.fillIsoDiamond(
    HALF_TILE_W,
    HALF_TILE_H,
    HALF_TILE_W - 1,
    HALF_TILE_H - 1,
    hexToRgba(fillHex, fillAlpha),
  );
  buf.ditherBayer2x2(
    0,
    0,
    TILE_W,
    TILE_H,
    hexToRgba(0, 0),
    hexToRgba(ditherHex, ditherAlpha),
    2,
    true,
  );
  buf.strokeIsoDiamond(
    HALF_TILE_W,
    HALF_TILE_H,
    HALF_TILE_W - 1,
    HALF_TILE_H - 1,
    hexToRgba(borderHex, 195),
  );
  return buf;
}

/**
 * Builds a crisp 6x6 pixel flow dot for tactical cooling airflow and electrical bus current.
 */
export function buildTacticalFlowDotBuffer(): PixelBuffer {
  const buf = new PixelBuffer(6, 6);
  buf.fillRect(1, 1, 4, 4, hexToRgba(0xffffff));
  buf.applyOuterOutline(INK);
  return buf;
}

/**
 * Builds an 8x8 pixel diamond node endpoint for tactical electrical buses.
 */
export function buildTacticalElecNodeBuffer(): PixelBuffer {
  const buf = new PixelBuffer(8, 8);
  buf.fillIsoDiamond(4, 4, 3, 3, hexToRgba(0xffffff));
  buf.applyOuterOutline(INK);
  return buf;
}

export function getVfxAtlasSpriteIds(): readonly string[] {
  return [
    'bubble:alert_warn',
    'bubble:alert_danger',
    'bubble:wrench',
    'bubble:disk',
    'bubble:cable',
    'bubble:check',
    'bubble:income_sm',
    'bubble:income_lg',
    'fx:flame_0',
    'fx:flame_1',
    'fx:flame_2',
    'fx:flame_3',
    'fx:smoke_0',
    'fx:smoke_1',
    'fx:smoke_2',
    'fx:spark_0',
    'fx:spark_1',
    'fx:heat_0',
    'fx:heat_1',
    'fx:heat_wave_0',
    'fx:heat_wave_1',
    'fx:steam_0',
    'fx:steam_1',
    'fx:cool_0',
    'fx:cool_1',
    'fx:dust_0',
    'fx:dust_1',
    'fx:star_0',
    'fx:code_0',
    'fx:code_1',
    'fx:beacon_red',
    'fx:beacon_amber',
    'fx:arc_burst',
    'tactical:heat_cool',
    'tactical:heat_mild',
    'tactical:heat_warn',
    'tactical:heat_hot',
    'tactical:flow_dot',
    'tactical:elec_node',
  ];
}

/**
 * Bakes all Phase 3 diegetic speech bubbles, pixelated particles, beacons, and tactical tiles.
 */
export function bakeVfxAtlas(atlas: PixelAtlas): void {
  atlas.pack('bubble:alert_warn', buildAlertBubbleBuffer('warn'));
  atlas.pack('bubble:alert_danger', buildAlertBubbleBuffer('danger'));
  atlas.pack('bubble:wrench', buildWrenchBubbleBuffer());
  atlas.pack('bubble:disk', buildDiskBubbleBuffer());
  atlas.pack('bubble:cable', buildCableBubbleBuffer());
  atlas.pack('bubble:check', buildCheckBubbleBuffer());
  atlas.pack('bubble:income_sm', buildIncomeBubbleBuffer('sm'));
  atlas.pack('bubble:income_lg', buildIncomeBubbleBuffer('lg'));

  atlas.pack('fx:flame_0', buildFlameFrameBuffer(0));
  atlas.pack('fx:flame_1', buildFlameFrameBuffer(1));
  atlas.pack('fx:flame_2', buildFlameFrameBuffer(2));
  atlas.pack('fx:flame_3', buildFlameFrameBuffer(3));

  atlas.pack('fx:smoke_0', buildSmokeFrameBuffer(0));
  atlas.pack('fx:smoke_1', buildSmokeFrameBuffer(1));
  atlas.pack('fx:smoke_2', buildSmokeFrameBuffer(2));

  atlas.pack('fx:spark_0', buildSparkFrameBuffer(0));
  atlas.pack('fx:spark_1', buildSparkFrameBuffer(1));

  atlas.pack('fx:heat_0', buildHeatWispFrameBuffer(0));
  atlas.pack('fx:heat_1', buildHeatWispFrameBuffer(1));

  atlas.pack('fx:heat_wave_0', buildHeatWaveStripBuffer(0));
  atlas.pack('fx:heat_wave_1', buildHeatWaveStripBuffer(1));

  atlas.pack('fx:steam_0', buildSteamFrameBuffer(0));
  atlas.pack('fx:steam_1', buildSteamFrameBuffer(1));

  atlas.pack('fx:cool_0', buildCoolSpeckBuffer(0));
  atlas.pack('fx:cool_1', buildCoolSpeckBuffer(1));

  atlas.pack('fx:dust_0', buildDustSpeckBuffer(0));
  atlas.pack('fx:dust_1', buildDustSpeckBuffer(1));

  atlas.pack('fx:star_0', buildStarParticleBuffer());
  atlas.pack('fx:code_0', buildCodeGlyphBuffer('0'));
  atlas.pack('fx:code_1', buildCodeGlyphBuffer('1'));

  atlas.pack('fx:beacon_red', buildBeaconHaloBuffer('red'));
  atlas.pack('fx:beacon_amber', buildBeaconHaloBuffer('amber'));
  atlas.pack('fx:arc_burst', buildArcBurstBuffer());

  atlas.pack(
    'tactical:heat_cool',
    buildTacticalHeatTileBuffer(0x0284c7, 68, 0x38bdf8, 42, 0x38bdf8),
  );
  atlas.pack(
    'tactical:heat_mild',
    buildTacticalHeatTileBuffer(0x22d3ee, 72, 0x7dd3fc, 48, 0x67e8f9),
  );
  atlas.pack(
    'tactical:heat_warn',
    buildTacticalHeatTileBuffer(0xf59e0b, 92, 0xfef08a, 54, 0xfbbf24),
  );
  atlas.pack(
    'tactical:heat_hot',
    buildTacticalHeatTileBuffer(0xef4444, 118, 0xfb923c, 68, 0xfca5a5),
  );
  atlas.pack('tactical:flow_dot', buildTacticalFlowDotBuffer());
  atlas.pack('tactical:elec_node', buildTacticalElecNodeBuffer());
}
