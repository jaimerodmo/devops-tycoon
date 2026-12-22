import { Texture } from 'pixi.js';
import type { EraId } from '../data/index.ts';

/**
 * Pre-baked procedural material textures for the Option A
 * "Tactile Neo-Industrial Diorama" palette.
 * Generated once on scene construction (0 per-frame allocations, 0 GPU filters)
 * and safely degraded to null textures in headless Node/Vitest environments.
 */
export interface MaterialTextureAtlas {
  readonly shadowTexture: Texture | null;
  readonly glowTexture: Texture | null;
  readonly floorTextures: Readonly<Record<EraId, Texture | null>>;
  destroy(): void;
}

function createCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function buildRadialTexture(
  size: number,
  innerRgba: string,
  midRgba: string,
  outerRgba: string,
): Texture | null {
  const canvas = createCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, innerRgba);
  grad.addColorStop(0.52, midRgba);
  grad.addColorStop(1, outerRgba);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return Texture.from(canvas);
}

function buildFloorMaterialTexture(era: EraId): Texture | null {
  const size = 64;
  const canvas = createCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);

  if (era === 1) {
    // Era 1 Garaje Startup: subtle concrete aggregate speckle (deterministic LCG)
    let seed = 1337;
    for (let i = 0; i < 64; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const x = seed % size;
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const y = seed % size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(19, 24, 34, 0.14)' : 'rgba(255, 255, 255, 0.12)';
      ctx.fillRect(x, y, 2, 2);
    }
  } else if (era === 2) {
    // Era 2 Oficina Tech NOC: micro-perforated technical tile grid
    ctx.fillStyle = 'rgba(19, 24, 34, 0.16)';
    for (let y = 8; y < size; y += 16) {
      for (let x = 8; x < size; x += 16) {
        ctx.beginPath();
        ctx.arc(x, y, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (era === 3) {
    // Era 3 Nave Datacenter: brushed anthracite steel grain
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let y = 3; y < size; y += 6) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
  } else {
    // Era 4 Campus Hyperscaler: crisp matte ceramic diagonal shimmer
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.10)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, size);
    ctx.lineTo(size, 0);
    ctx.moveTo(-size * 0.5, size);
    ctx.lineTo(size * 0.5, 0);
    ctx.stroke();
  }

  return Texture.from(canvas);
}

/**
 * Instantiates the cached Option A material atlas.
 * Safe in headless Node/Vitest (returns null texture entries with working destroy()).
 */
export function createMaterialTextureAtlas(): MaterialTextureAtlas {
  const shadowTexture = buildRadialTexture(
    64,
    'rgba(9, 13, 20, 0.55)',
    'rgba(9, 13, 20, 0.24)',
    'rgba(9, 13, 20, 0)',
  );
  const glowTexture = buildRadialTexture(
    64,
    'rgba(255, 255, 255, 0.42)',
    'rgba(255, 255, 255, 0.12)',
    'rgba(255, 255, 255, 0)',
  );

  const floorTextures: Record<EraId, Texture | null> = {
    1: buildFloorMaterialTexture(1),
    2: buildFloorMaterialTexture(2),
    3: buildFloorMaterialTexture(3),
    4: buildFloorMaterialTexture(4),
  };

  let destroyed = false;
  return {
    shadowTexture,
    glowTexture,
    floorTextures,
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      shadowTexture?.destroy(true);
      glowTexture?.destroy(true);
      floorTextures[1]?.destroy(true);
      floorTextures[2]?.destroy(true);
      floorTextures[3]?.destroy(true);
      floorTextures[4]?.destroy(true);
    },
  };
}
