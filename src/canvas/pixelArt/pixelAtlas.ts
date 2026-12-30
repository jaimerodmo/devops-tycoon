import { CanvasSource, Rectangle, Texture } from 'pixi.js';
import type { PixelBuffer } from './pixelBuffer.ts';

export interface AtlasSpriteRect {
  readonly page: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface AtlasPage {
  readonly index: number;
  readonly size: number;
  readonly canvas: HTMLCanvasElement | null;
  readonly ctx: CanvasRenderingContext2D | null;
  readonly source: CanvasSource | null;
  cursorX: number;
  cursorY: number;
  shelfHeight: number;
  dirty: boolean;
}

export interface PixelAtlasOptions {
  readonly pageSize?: number;
  readonly maxPages?: number;
  readonly padding?: number;
}

/**
 * Strict GPU VRAM budget for all procedural pixel-art atlases (02-PIXEL-ART-TECH-BIBLE.md §4.3).
 * 3 pages of 512x512 RGBA8 = 3 * 1,048,576 = 3,145,728 bytes (3 MB <= 4 MB).
 */
export const MAX_ATLAS_VRAM_BYTES = 4 * 1024 * 1024;
export const DEFAULT_ATLAS_PAGE_SIZE = 512;
export const DEFAULT_ATLAS_MAX_PAGES = 3;
export const DEFAULT_ATLAS_PADDING = 1;

/**
 * Shelf-packing texture atlas for procedural PixelBuffer sprites with strict `nearest`
 * filtering, safe headless fallback for Vitest/Node, VRAM accounting, and hybrid D5 hook
 * allowing external PNG/Aseprite Textures to override any SpriteId.
 */
export class PixelAtlas {
  private readonly pageSize: number;
  private readonly maxPages: number;
  private readonly padding: number;
  private readonly pages: AtlasPage[] = [];
  private readonly rects = new Map<string, AtlasSpriteRect>();
  private readonly textures = new Map<string, Texture>();
  private readonly externalOverrides = new Set<string>();
  private readonly headless: boolean;
  private destroyed = false;

  constructor(options: PixelAtlasOptions = {}) {
    this.pageSize = options.pageSize ?? DEFAULT_ATLAS_PAGE_SIZE;
    this.maxPages = options.maxPages ?? DEFAULT_ATLAS_MAX_PAGES;
    this.padding = options.padding ?? DEFAULT_ATLAS_PADDING;
    this.headless = typeof document === 'undefined';
  }

  /**
   * Returns true if running without a DOM/Canvas2D context (e.g. Vitest/Node headless mode).
   */
  public isHeadless(): boolean {
    return this.headless;
  }

  /**
   * Packs a pure `PixelBuffer` into the atlas using shelf-packing with 1px transparent padding.
   * Returns the PixiJS `Texture` (`scaleMode: 'nearest'`), or `null` in headless mode.
   */
  public pack(id: string, buffer: PixelBuffer): Texture | null {
    if (this.destroyed) {
      throw new Error(`PixelAtlas is destroyed; cannot pack sprite "${id}".`);
    }
    // Preserve external PNG/Aseprite override if registered (Decision D5 hybrid hook)
    if (this.externalOverrides.has(id)) {
      return this.textures.get(id) ?? null;
    }
    // Idempotent overwrite returns existing texture if already packed
    if (this.rects.has(id)) {
      return this.textures.get(id) ?? null;
    }

    const w = buffer.width;
    const h = buffer.height;
    const pad = this.padding;
    const slotW = w + pad * 2;
    const slotH = h + pad * 2;

    if (slotW > this.pageSize || slotH > this.pageSize) {
      throw new Error(
        `Sprite "${id}" (${w}x${h}) exceeds atlas page size (${this.pageSize}x${this.pageSize}).`,
      );
    }

    const page = this.acquirePageFor(slotW, slotH);
    const x = page.cursorX + pad;
    const y = page.cursorY + pad;

    page.cursorX += slotW;
    page.shelfHeight = Math.max(page.shelfHeight, slotH);

    const rect: AtlasSpriteRect = { page: page.index, x, y, width: w, height: h };
    this.rects.set(id, rect);

    if (page.ctx && page.canvas) {
      const bytes = buffer.toRgbaBytes();
      const imageData = page.ctx.createImageData(w, h);
      imageData.data.set(bytes);
      page.ctx.putImageData(imageData, x, y);
      page.dirty = true;
    }

    if (page.source) {
      const tex = new Texture({
        source: page.source,
        frame: new Rectangle(x, y, w, h),
      });
      this.textures.set(id, tex);
      return tex;
    }

    return null;
  }

  /**
   * Decision D5 hybrid hook: allows replacing any procedural `SpriteId` with an external
   * PNG/Aseprite `Texture` without modifying scene logic.
   */
  public registerExternalTexture(id: string, texture: Texture): void {
    if (this.destroyed) return;
    if (texture.source) {
      texture.source.scaleMode = 'nearest';
      texture.source.autoGenerateMipmaps = false;
    }
    const previous = this.textures.get(id);
    if (previous && previous !== texture && this.externalOverrides.has(id)) {
      previous.destroy(false);
    }
    this.textures.set(id, texture);
    this.externalOverrides.add(id);
  }

  /**
   * Retrieves the PixiJS Texture for `id`, or `null` in headless mode or if missing.
   */
  public getTexture(id: string): Texture | null {
    return this.textures.get(id) ?? null;
  }

  /**
   * Returns true if `id` is registered either via `pack()` or `registerExternalTexture()`.
   */
  public has(id: string): boolean {
    return this.rects.has(id) || this.textures.has(id);
  }

  /**
   * Returns true if `id` is currently overridden by an external PNG/Aseprite texture.
   */
  public isExternal(id: string): boolean {
    return this.externalOverrides.has(id);
  }

  /**
   * Returns the count of sprite IDs overridden by external textures.
   */
  public getExternalOverrideCount(): number {
    return this.externalOverrides.size;
  }

  /**
   * Returns the packed atlas coordinates for `id`, or `null` if not packed procedurally.
   */
  public getSpriteRect(id: string): AtlasSpriteRect | null {
    return this.rects.get(id) ?? null;
  }

  /**
   * Returns all packed and externally overridden sprite IDs.
   */
  public getSpriteIds(): readonly string[] {
    const ids = new Set<string>([...this.rects.keys(), ...this.textures.keys()]);
    return [...ids];
  }

  /**
   * Returns the number of allocated atlas pages.
   */
  public getPageCount(): number {
    return this.pages.length;
  }

  /**
   * Returns total estimated RGBA8 GPU VRAM usage across all allocated atlas pages in bytes.
   */
  public getVramBytes(): number {
    return this.pages.length * this.pageSize * this.pageSize * 4;
  }

  /**
   * Uploads all dirty canvas pages to GPU textures. Call once after baking batches.
   */
  public flush(): void {
    if (this.destroyed) return;
    for (const page of this.pages) {
      if (page.dirty && page.source) {
        page.source.update();
        page.dirty = false;
      }
    }
  }

  /**
   * Releases all PixiJS sub-textures and underlying atlas CanvasSources.
   */
  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    for (const [id, tex] of this.textures.entries()) {
      if (!this.externalOverrides.has(id)) {
        try {
          tex.destroy(false);
        } catch {
          // Safe cleanup when WebGL context is already lost
        }
      }
    }
    this.textures.clear();
    this.externalOverrides.clear();

    for (const page of this.pages) {
      if (page.source) {
        try {
          page.source.destroy();
        } catch {
          // Safe cleanup when WebGL context is already lost
        }
      }
    }
    this.pages.length = 0;
    this.rects.clear();
  }

  private acquirePageFor(slotW: number, slotH: number): AtlasPage {
    for (const page of this.pages) {
      if (page.cursorX + slotW <= page.size && page.cursorY + slotH <= page.size) {
        return page;
      }
      if (page.cursorY + page.shelfHeight + slotH <= page.size && slotW <= page.size) {
        page.cursorX = 0;
        page.cursorY += page.shelfHeight;
        page.shelfHeight = 0;
        return page;
      }
    }

    if (this.pages.length >= this.maxPages) {
      throw new Error(
        `PixelAtlas exceeded max pages (${this.maxPages}) / VRAM budget.`,
      );
    }

    const nextPage = this.createPage(this.pages.length);
    const projectedBytes = (this.pages.length + 1) * this.pageSize * this.pageSize * 4;
    if (projectedBytes > MAX_ATLAS_VRAM_BYTES) {
      throw new Error(
        `PixelAtlas VRAM budget exceeded (${projectedBytes} > ${MAX_ATLAS_VRAM_BYTES}).`,
      );
    }
    this.pages.push(nextPage);
    return nextPage;
  }

  private createPage(index: number): AtlasPage {
    if (this.headless) {
      return {
        index,
        size: this.pageSize,
        canvas: null,
        ctx: null,
        source: null,
        cursorX: 0,
        cursorY: 0,
        shelfHeight: 0,
        dirty: false,
      };
    }

    const canvas = document.createElement('canvas');
    canvas.width = this.pageSize;
    canvas.height = this.pageSize;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d', { willReadFrequently: false });
    } catch {
      ctx = null;
    }

    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, this.pageSize, this.pageSize);
    }

    const source = ctx
      ? new CanvasSource({
          resource: canvas,
          scaleMode: 'nearest',
          autoGenerateMipmaps: false,
          resolution: 1,
        })
      : null;

    return {
      index,
      size: this.pageSize,
      canvas,
      ctx,
      source,
      cursorX: 0,
      cursorY: 0,
      shelfHeight: 0,
      dirty: false,
    };
  }
}
