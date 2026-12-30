import { ImageSource, Texture } from 'pixi.js';
import type { PixelAtlas } from './pixelAtlas.ts';

export interface ExternalSpriteManifestEntry {
  readonly file: string;
  readonly spriteIds: readonly string[];
}

/**
 * Manifest mapping normalized Nano Banana PNG sprites in `public/assets/sprites/`
 * to the exact `PixelAtlas` sprite IDs they override via `registerExternalTexture`.
 */
export const EXTERNAL_SPRITE_MANIFEST: readonly ExternalSpriteManifestEntry[] = [
  {
    file: 'generator_ups.png',
    spriteIds: [
      'hw:ups_floor:on',
      'hw:ups_floor:off',
      'hw:ups_floor:battery',
      'hw:ups_floor:fault',
    ],
  },
  {
    file: 'ac_crac.png',
    spriteIds: [
      'hw:cooling:ac_basic:on',
      'hw:cooling:ac_basic:off',
      'hw:cooling:ac_basic:fault',
      'hw:cooling:crac:on',
      'hw:cooling:crac:off',
      'hw:cooling:crac:fault',
    ],
  },
  {
    file: 'tower_server.png',
    spriteIds: [
      'hw:tower:on',
      'hw:tower:off',
      'hw:tower:oc1',
      'hw:tower:oc2',
      'hw:tower:fault',
    ],
  },
  {
    file: 'devops_front.png',
    spriteIds: ['char:engineer:se:idle'],
  },
  {
    file: 'devops_front_sw.png',
    spriteIds: ['char:engineer:sw:idle'],
  },
  {
    file: 'devops_back.png',
    spriteIds: ['char:engineer:ne:idle'],
  },
  {
    file: 'devops_back_nw.png',
    spriteIds: ['char:engineer:nw:idle'],
  },
  {
    file: 'devops_laptop.png',
    spriteIds: ['char:engineer:nw:laptop_0', 'char:engineer:nw:laptop_1'],
  },
  {
    file: 'devops_laptop_ne.png',
    spriteIds: ['char:engineer:ne:laptop_0', 'char:engineer:ne:laptop_1'],
  },
  {
    file: 'office_desk.png',
    spriteIds: ['office:desk'],
  },
] as const;

export interface ExternalSpriteLoadResult {
  readonly loaded: number;
  readonly failed: readonly string[];
}

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load sprite: ${url}`));
    img.src = url;
  });
}

function resolveSpriteBaseUrl(): string {
  const base =
    typeof import.meta !== 'undefined' &&
    typeof import.meta.env !== 'undefined' &&
    typeof import.meta.env.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/';
  return base.endsWith('/') ? `${base}assets/sprites/` : `${base}/assets/sprites/`;
}

/**
 * Loads normalized Nano Banana PNG sprites into `PixelAtlas` with strict `scaleMode: 'nearest'`.
 * Safely no-ops in headless Vitest/Node environments where DOM `Image` is unavailable.
 */
export async function loadNanoBananaSpritesIntoAtlas(
  atlas: PixelAtlas,
): Promise<ExternalSpriteLoadResult> {
  if (
    typeof window === 'undefined' ||
    typeof Image === 'undefined' ||
    atlas.isHeadless()
  ) {
    return { loaded: 0, failed: [] };
  }

  const baseUrl = resolveSpriteBaseUrl();
  let loaded = 0;
  const failed: string[] = [];

  await Promise.all(
    EXTERNAL_SPRITE_MANIFEST.map(async (entry) => {
      const url = `${baseUrl}${entry.file}`;
      try {
        const img = await loadHtmlImage(url);
        const source = new ImageSource({
          resource: img,
          scaleMode: 'nearest',
          autoGenerateMipmaps: false,
          resolution: 1,
        });
        for (const spriteId of entry.spriteIds) {
          const tex = new Texture({ source });
          atlas.registerExternalTexture(spriteId, tex);
          loaded += 1;
        }
      } catch {
        failed.push(entry.file);
      }
    }),
  );

  return { loaded, failed };
}
