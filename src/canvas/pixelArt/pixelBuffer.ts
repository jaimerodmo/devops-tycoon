/**
 * Pure TypeScript integer pixel buffer & rasterizer for the DevOps Tycoon v3.0 Pixel Bakery.
 *
 * Strictly zero DOM, Canvas, PixiJS, Math.random() or Date.now() dependencies so every sprite
 * and primitive can be verified deterministically in headless Vitest runs.
 *
 * Internal pixel packing format: 0xRRGGBBAA (big-endian channel layout in Uint32Array).
 * Use `toRgbaBytes()` when uploading to HTMLCanvasElement ImageData (endian-safe).
 */

export type RgbaColor = number;

export const DEFAULT_PIXEL_INK_HEX = 0x18222d;
export const DEFAULT_PIXEL_INK_RGBA: RgbaColor = 0x18222dff;

/**
 * 2x2 ordered Bayer dither matrix normalized to [0..3].
 */
const BAYER_2X2: readonly [readonly [number, number], readonly [number, number]] = [
  [0, 2],
  [3, 1],
];

function clampByte(v: number): number {
  if (v <= 0) return 0;
  if (v >= 255) return 255;
  return Math.round(v);
}

/**
 * Converts a 24-bit RGB hex value (0xRRGGBB) + alpha (0..255) to packed 0xRRGGBBAA.
 */
export function hexToRgba(hex: number, alpha = 255): RgbaColor {
  const r = (hex >>> 16) & 0xff;
  const g = (hex >>> 8) & 0xff;
  const b = hex & 0xff;
  const a = clampByte(alpha);
  return (((r << 24) | (g << 16) | (b << 8) | a) >>> 0) as RgbaColor;
}

/**
 * Extracts the 24-bit RGB hex value (0xRRGGBB) from a packed 0xRRGGBBAA color.
 */
export function rgbaToHex(rgba: RgbaColor): number {
  return (rgba >>> 8) & 0xffffff;
}

/**
 * Extracts the alpha channel (0..255) from a packed 0xRRGGBBAA color.
 */
export function rgbaAlpha(rgba: RgbaColor): number {
  return rgba & 0xff;
}

/**
 * Porter-Duff source-over alpha blending of two packed 0xRRGGBBAA colors.
 */
export function blendRgba(dst: RgbaColor, src: RgbaColor): RgbaColor {
  const sa = src & 0xff;
  if (sa === 0) return dst;
  if (sa === 255) return src;

  const da = dst & 0xff;
  if (da === 0) return src;

  const sr = (src >>> 24) & 0xff;
  const sg = (src >>> 16) & 0xff;
  const sb = (src >>> 8) & 0xff;

  const dr = (dst >>> 24) & 0xff;
  const dg = (dst >>> 16) & 0xff;
  const db = (dst >>> 8) & 0xff;

  const sAlpha = sa / 255;
  const dAlpha = da / 255;
  const outAlpha = sAlpha + dAlpha * (1 - sAlpha);

  if (outAlpha <= 0) return 0;

  const r = clampByte((sr * sAlpha + dr * dAlpha * (1 - sAlpha)) / outAlpha);
  const g = clampByte((sg * sAlpha + dg * dAlpha * (1 - sAlpha)) / outAlpha);
  const b = clampByte((sb * sAlpha + db * dAlpha * (1 - sAlpha)) / outAlpha);
  const a = clampByte(outAlpha * 255);

  return (((r << 24) | (g << 16) | (b << 8) | a) >>> 0) as RgbaColor;
}

/**
 * CEO Quality Mandate — Hue-shifted shading helper.
 *
 * - Negative `amount` (`-1..0`): shades toward cool slate-blue (#18222D / #1E3145),
 *   deliberately keeping blue channel ratio higher than red so shadows never look muddy
 *   or pure black (#000000).
 * - Positive `amount` (`0..+1`): lifts toward crisp warm-neutral specular daylight (#F4F8FC).
 */
export function hueShiftShade(hex: number, amount: number): number {
  const t = Math.max(-1, Math.min(1, amount));
  const r = (hex >>> 16) & 0xff;
  const g = (hex >>> 8) & 0xff;
  const b = hex & 0xff;

  if (t < 0) {
    const k = -t;
    // Target cool slate shadow (#18222D): higher B relative to R
    const targetR = 0x18;
    const targetG = 0x22;
    const targetB = 0x2d;
    const nr = clampByte(r + (targetR - r) * k);
    const ng = clampByte(g + (targetG - g) * k * 0.92);
    const nb = clampByte(b + (targetB - b) * k * 0.78);
    // Guarantee non-zero cool blue floor unless input was already darker
    return ((nr << 16) | (ng << 8) | Math.max(nb, nr + 4 <= 255 ? nr + 4 : nb)) & 0xffffff;
  }

  if (t > 0) {
    const k = t;
    // Target crisp cool-white studio highlight (#F4F8FC)
    const nr = clampByte(r + (0xf4 - r) * k);
    const ng = clampByte(g + (0xf8 - g) * k);
    const nb = clampByte(b + (0xfc - b) * k);
    return ((nr << 16) | (ng << 8) | nb) & 0xffffff;
  }

  return hex & 0xffffff;
}

export interface IsoPrismOptions {
  readonly cx: number;
  readonly cy: number;
  readonly halfW: number;
  readonly halfH: number;
  readonly height: number;
  readonly topColor: RgbaColor;
  readonly leftColor: RgbaColor;
  readonly rightColor: RgbaColor;
  readonly seamColor?: RgbaColor;
}

/**
 * Deterministic integer pixel buffer supporting 2:1 isometric pixel-art primitives.
 */
export class PixelBuffer {
  public readonly width: number;
  public readonly height: number;
  public readonly data: Uint32Array;

  constructor(width: number, height: number) {
    this.width = Math.max(1, Math.round(width));
    this.height = Math.max(1, Math.round(height));
    this.data = new Uint32Array(this.width * this.height);
  }

  /**
   * Clears the entire buffer to transparent (or the provided RGBA color).
   */
  public clear(rgba: RgbaColor = 0): void {
    this.data.fill(rgba >>> 0);
  }

  /**
   * Writes a pixel with source-over alpha blending. Out-of-bounds coordinates are ignored.
   */
  public setPixel(x: number, y: number, rgba: RgbaColor): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) return;
    const idx = iy * this.width + ix;
    this.data[idx] = blendRgba(this.data[idx], rgba >>> 0);
  }

  /**
   * Writes a pixel unconditionally without blending (useful for masks/carving).
   */
  public replacePixel(x: number, y: number, rgba: RgbaColor): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) return;
    this.data[iy * this.width + ix] = rgba >>> 0;
  }

  /**
   * Reads a packed 0xRRGGBBAA pixel. Returns 0 for out-of-bounds coordinates.
   */
  public getPixel(x: number, y: number): RgbaColor {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) return 0;
    return this.data[iy * this.width + ix] as RgbaColor;
  }

  /**
   * Draws an axis-aligned filled rectangle.
   */
  public fillRect(x: number, y: number, w: number, h: number, rgba: RgbaColor): void {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(this.width, Math.round(x + w));
    const y1 = Math.min(this.height, Math.round(y + h));
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        this.setPixel(px, py, rgba);
      }
    }
  }

  /**
   * Draws a horizontal pixel span inclusive of x0..x1.
   */
  public drawHLine(x0: number, x1: number, y: number, rgba: RgbaColor): void {
    const start = Math.min(Math.round(x0), Math.round(x1));
    const end = Math.max(Math.round(x0), Math.round(x1));
    const py = Math.round(y);
    for (let px = start; px <= end; px++) {
      this.setPixel(px, py, rgba);
    }
  }

  /**
   * Draws a vertical pixel span inclusive of y0..y1.
   */
  public drawVLine(x: number, y0: number, y1: number, rgba: RgbaColor): void {
    const px = Math.round(x);
    const start = Math.min(Math.round(y0), Math.round(y1));
    const end = Math.max(Math.round(y0), Math.round(y1));
    for (let py = start; py <= end; py++) {
      this.setPixel(px, py, rgba);
    }
  }

  /**
   * Draws a crisp Bresenham integer line with zero sub-pixel antialiasing.
   */
  public drawLine(x0: number, y0: number, x1: number, y1: number, rgba: RgbaColor): void {
    let cx = Math.round(x0);
    let cy = Math.round(y0);
    const tx = Math.round(x1);
    const ty = Math.round(y1);

    const dx = Math.abs(tx - cx);
    const sx = cx < tx ? 1 : -1;
    const dy = -Math.abs(ty - cy);
    const sy = cy < ty ? 1 : -1;
    let err = dx + dy;

    while (true) {
      this.setPixel(cx, cy, rgba);
      if (cx === tx && cy === ty) break;
      const e2 = err * 2;
      if (e2 >= dy) {
        err += dy;
        cx += sx;
      }
      if (e2 <= dx) {
        err += dx;
        cy += sy;
      }
    }
  }

  /**
   * Draws a canonical 2:1 isometric diagonal line (exact 2px horizontal step per 1px vertical step)
   * eliminating jaggies and pixel doubles on isometric edges.
   */
  public drawIsoLine2to1(
    x0: number,
    y0: number,
    stepsY: number,
    dirX: 1 | -1,
    dirY: 1 | -1,
    rgba: RgbaColor,
  ): void {
    const count = Math.max(0, Math.round(stepsY));
    const sx = Math.round(x0);
    const sy = Math.round(y0);
    for (let i = 0; i < count; i++) {
      const py = sy + i * dirY;
      const pxA = sx + i * 2 * dirX;
      const pxB = pxA + dirX;
      this.setPixel(pxA, py, rgba);
      this.setPixel(pxB, py, rgba);
    }
  }

  /**
   * Fills a canonical 2:1 isometric diamond centered at (cx, cy).
   * For a 64x32 tile buffer, call `fillIsoDiamond(32, 16, 32, 16, rgba)` to produce
   * seamless tiling rows with exact 2px horizontal steps per row.
   */
  public fillIsoDiamond(
    cx: number,
    cy: number,
    halfW: number,
    halfH: number,
    rgba: RgbaColor,
  ): void {
    const icx = Math.round(cx);
    const icy = Math.round(cy);
    const hw = Math.max(1, Math.round(halfW));
    const hh = Math.max(1, Math.round(halfH));

    // Upper half: row offsets [-hh .. -1]
    for (let dy = -hh; dy < 0; dy++) {
      const py = icy + dy;
      const rowFromApex = dy + hh; // 0 .. hh-1
      const span = Math.min(hw - 1, Math.round(((rowFromApex + 1) * hw) / hh) - 1);
      this.drawHLine(icx - span - 1, icx + span, py, rgba);
    }

    // Lower half: row offsets [0 .. hh-1]
    for (let dy = 0; dy < hh; dy++) {
      const py = icy + dy;
      const rowFromBottom = hh - 1 - dy; // hh-1 .. 0
      const span = Math.min(hw - 1, Math.round(((rowFromBottom + 1) * hw) / hh) - 1);
      this.drawHLine(icx - span - 1, icx + span, py, rgba);
    }
  }

  /**
   * Strokes the 1px stepped 2:1 outline of an isometric diamond matching `fillIsoDiamond`.
   */
  public strokeIsoDiamond(
    cx: number,
    cy: number,
    halfW: number,
    halfH: number,
    rgba: RgbaColor,
  ): void {
    const icx = Math.round(cx);
    const icy = Math.round(cy);
    const hw = Math.max(1, Math.round(halfW));
    const hh = Math.max(1, Math.round(halfH));

    for (let dy = -hh; dy < 0; dy++) {
      const py = icy + dy;
      const rowFromApex = dy + hh;
      const span = Math.min(hw - 1, Math.round(((rowFromApex + 1) * hw) / hh) - 1);
      const prevSpan =
        rowFromApex === 0
          ? -1
          : Math.min(hw - 1, Math.round((rowFromApex * hw) / hh) - 1);
      const xL = icx - span - 1;
      const xR = icx + span;
      const stepW = Math.max(1, span - prevSpan);
      for (let s = 0; s < stepW; s++) {
        this.setPixel(xL + s, py, rgba);
        this.setPixel(xR - s, py, rgba);
      }
    }

    for (let dy = 0; dy < hh; dy++) {
      const py = icy + dy;
      const rowFromBottom = hh - 1 - dy;
      const span = Math.min(hw - 1, Math.round(((rowFromBottom + 1) * hw) / hh) - 1);
      const nextSpan =
        rowFromBottom === 0
          ? -1
          : Math.min(hw - 1, Math.round((rowFromBottom * hw) / hh) - 1);
      const xL = icx - span - 1;
      const xR = icx + span;
      const stepW = Math.max(1, span - nextSpan);
      for (let s = 0; s < stepW; s++) {
        this.setPixel(xL + s, py, rgba);
        this.setPixel(xR - s, py, rgba);
      }
    }
  }

  /**
   * Fills a 3-face isometric prism resting with its bottom diamond centered at (cx, cy).
   * Top face receives full light, left face (+gy) mid-tone, right face (+gx) cool shadow.
   */
  public fillIsoPrism(opts: IsoPrismOptions): void {
    const icx = Math.round(opts.cx);
    const icy = Math.round(opts.cy);
    const hw = Math.max(1, Math.round(opts.halfW));
    const hh = Math.max(1, Math.round(opts.halfH));
    const h = Math.max(1, Math.round(opts.height));
    const topCy = icy - h;

    // Left vertical face (-hw .. -1)
    for (let dx = -hw; dx < 0; dx++) {
      const dist = dx + hw; // 0 .. hw-1
      const yOffset = Math.round((dist * hh) / hw);
      const yTop = topCy + yOffset;
      const yBot = icy + yOffset;
      this.drawVLine(icx + dx, yTop, yBot, opts.leftColor);
    }

    // Right vertical face (0 .. hw-1)
    for (let dx = 0; dx < hw; dx++) {
      const dist = hw - 1 - dx; // hw-1 .. 0
      const yOffset = Math.round((dist * hh) / hw);
      const yTop = topCy + yOffset;
      const yBot = icy + yOffset;
      this.drawVLine(icx + dx, yTop, yBot, opts.rightColor);
    }

    // Top diamond face
    this.fillIsoDiamond(icx, topCy, hw, hh, opts.topColor);

    if (opts.seamColor !== undefined) {
      this.drawVLine(icx - 1, topCy + hh, icy + hh, opts.seamColor);
    }
  }

  /**
   * Applies an ordered Bayer 2x2 dither across a rectangular region.
   * Only writes `colorB` over pixels where the threshold triggers (or optionally writes `colorA`).
   */
  public ditherBayer2x2(
    x: number,
    y: number,
    w: number,
    h: number,
    colorA: RgbaColor,
    colorB: RgbaColor,
    threshold = 2,
    respectOpaqueOnly = false,
  ): void {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(this.width, Math.round(x + w));
    const y1 = Math.min(this.height, Math.round(y + h));

    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        if (respectOpaqueOnly && rgbaAlpha(this.getPixel(px, py)) === 0) continue;
        const bayer = BAYER_2X2[py & 1][px & 1];
        const chosen = bayer < threshold ? colorB : colorA;
        if (rgbaAlpha(chosen) > 0) {
          this.setPixel(px, py, chosen);
        }
      }
    }
  }

  /**
   * Applies a 1px 4-neighbor outer outline (selective outline / sel-out).
   * If `topSelOutColor` is provided, pixels placed strictly above an opaque pixel (top edge facing
   * the studio light) use the lighter sel-out color for crisp AAA readability.
   */
  public applyOuterOutline(
    inkColor: RgbaColor = DEFAULT_PIXEL_INK_RGBA,
    topSelOutColor?: RgbaColor,
  ): void {
    const snapshot = new Uint32Array(this.data);
    const w = this.width;
    const h = this.height;

    const isOpaque = (x: number, y: number): boolean => {
      if (x < 0 || x >= w || y < 0 || y >= h) return false;
      return (snapshot[y * w + x] & 0xff) > 0;
    };

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if ((snapshot[y * w + x] & 0xff) > 0) continue;
        const hasDown = isOpaque(x, y + 1);
        const hasUp = isOpaque(x, y - 1);
        const hasLeft = isOpaque(x - 1, y);
        const hasRight = isOpaque(x + 1, y);
        if (hasDown || hasUp || hasLeft || hasRight) {
          const useTop =
            topSelOutColor !== undefined && hasDown && !hasUp && !hasLeft && !hasRight;
          this.data[y * w + x] = (useTop ? topSelOutColor : inkColor) >>> 0;
        }
      }
    }
  }

  /**
   * Stamps a character-indexed pixel sprite matrix onto this buffer using the given palette.
   * Spaces and '.' are treated as transparent.
   */
  public stampSprite(
    rows: readonly string[],
    palette: Readonly<Record<string, RgbaColor>>,
    ox = 0,
    oy = 0,
  ): void {
    for (let ry = 0; ry < rows.length; ry++) {
      const row = rows[ry];
      for (let rx = 0; rx < row.length; rx++) {
        const ch = row[rx];
        if (ch === '.' || ch === ' ') continue;
        const color = palette[ch];
        if (color !== undefined && rgbaAlpha(color) > 0) {
          this.setPixel(ox + rx, oy + ry, color);
        }
      }
    }
  }

  /**
   * Blits another PixelBuffer onto this buffer with alpha blending.
   */
  public blit(src: PixelBuffer, dx: number, dy: number): void {
    const ox = Math.round(dx);
    const oy = Math.round(dy);
    for (let sy = 0; sy < src.height; sy++) {
      for (let sx = 0; sx < src.width; sx++) {
        const px = src.getPixel(sx, sy);
        if (rgbaAlpha(px) > 0) {
          this.setPixel(ox + sx, oy + sy, px);
        }
      }
    }
  }

  /**
   * Counts non-transparent pixels in this buffer (useful for unit tests & verification).
   */
  public countOpaquePixels(): number {
    let count = 0;
    for (let i = 0; i < this.data.length; i++) {
      if ((this.data[i] & 0xff) > 0) count++;
    }
    return count;
  }

  /**
   * Converts packed 0xRRGGBBAA Uint32Array into endian-safe RGBA Uint8ClampedArray
   * ready for HTMLCanvasElement `ImageData`.
   */
  public toRgbaBytes(): Uint8ClampedArray {
    const out = new Uint8ClampedArray(this.data.length * 4);
    for (let i = 0; i < this.data.length; i++) {
      const px = this.data[i];
      const o = i * 4;
      out[o] = (px >>> 24) & 0xff;
      out[o + 1] = (px >>> 16) & 0xff;
      out[o + 2] = (px >>> 8) & 0xff;
      out[o + 3] = px & 0xff;
    }
    return out;
  }
}
