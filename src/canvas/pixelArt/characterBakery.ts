import type { CrewRoleId } from '../../data/index.ts';
import type { PixelAtlas } from './pixelAtlas.ts';
import {
  DEFAULT_PIXEL_INK_RGBA,
  PixelBuffer,
  hexToRgba,
  hueShiftShade,
  rgbaAlpha,
  type RgbaColor,
} from './pixelBuffer.ts';

/**
 * Pure TypeScript Pixel-Art HD 4-Direction Character & Courier Bakery
 * (Visual Refactor v3.0 — Phase 3).
 *
 * Strictly zero DOM, Canvas, PixiJS runtime, Math.random() or Date.now() dependencies
 * so every sprite, direction, pose, and indexed Crew palette is deterministic and
 * testable in headless Vitest runs.
 *
 * Craft standards:
 * - Hue-shifted cool slate shading (hueShiftShade) — never pure #000000
 * - 1px #18222D selective outer outline (sel-out)
 * - Clearly separated eyes on front-3/4 views (se/sw)
 * - Back-3/4 hair & headset band on rear views (ne/nw)
 * - Shared base geometry recolored via indexed palettes + role accessories for minimal VRAM
 */

export type CharacterDirection = 'se' | 'sw' | 'ne' | 'nw';
export type CharacterPersonaId = 'engineer' | CrewRoleId;
export type CharacterPose =
  | 'idle'
  | 'walk_0'
  | 'walk_1'
  | 'walk_2'
  | 'walk_3'
  | 'carry_0'
  | 'carry_1'
  | 'laptop_0'
  | 'laptop_1'
  | 'wrench_0'
  | 'wrench_1'
  | 'coffee_0'
  | 'coffee_1'
  | 'sit_debug_0'
  | 'sit_debug_1'
  | 'lockout';

export type CourierPose =
  | 'push_loaded_0'
  | 'push_loaded_1'
  | 'push_empty_0'
  | 'push_empty_1'
  | 'idle';

export const CHARACTER_DIRECTIONS: readonly CharacterDirection[] = [
  'se',
  'sw',
  'ne',
  'nw',
];

export const CHARACTER_PERSONA_IDS: readonly CharacterPersonaId[] = [
  'engineer',
  'junior_ops',
  'sre_oncall',
  'thermal_hw_eng',
  'cloud_architect',
];

export const BASE_CHARACTER_POSES: readonly CharacterPose[] = [
  'idle',
  'walk_0',
  'walk_1',
  'walk_2',
  'walk_3',
  'laptop_0',
  'laptop_1',
  'wrench_0',
  'wrench_1',
];

export const CHARACTER_SPRITE_W = 30;
export const CHARACTER_SPRITE_H = 44;
export const CHARACTER_ANCHOR_X = 0.5;
export const CHARACTER_ANCHOR_Y = 40 / 44;

export const COURIER_SPRITE_W = 48;
export const COURIER_SPRITE_H = 44;
export const COURIER_ANCHOR_X = 0.5;
export const COURIER_ANCHOR_Y = 40 / 44;

interface PersonaPalette {
  readonly skinLight: RgbaColor;
  readonly skinMid: RgbaColor;
  readonly skinShade: RgbaColor;
  readonly hairLight: RgbaColor;
  readonly hairMid: RgbaColor;
  readonly hairShade: RgbaColor;
  readonly hoodieLight: RgbaColor;
  readonly hoodieMid: RgbaColor;
  readonly hoodieShade: RgbaColor;
  readonly vestLight: RgbaColor;
  readonly vestMid: RgbaColor;
  readonly vestShade: RgbaColor;
  readonly accent: RgbaColor;
  readonly pantsLight: RgbaColor;
  readonly pantsMid: RgbaColor;
  readonly pantsShade: RgbaColor;
  readonly shoeUpper: RgbaColor;
  readonly shoeSole: RgbaColor;
  readonly headsetCup: RgbaColor;
  readonly headsetBand: RgbaColor;
  readonly accessory: 'headset_prompt' | 'cap_lanyard' | 'pager_headset' | 'goggles_vest' | 'glasses_ultrabook';
  readonly screenColor: RgbaColor;
}

function makeRolePalette(params: {
  readonly hoodie: number;
  readonly accent: number;
  readonly hair: number;
  readonly skin: number;
  readonly vest?: number;
  readonly screen: number;
  readonly accessory: PersonaPalette['accessory'];
}): PersonaPalette {
  const vestBase = params.vest ?? 0x2b3949;
  return {
    skinLight: hexToRgba(hueShiftShade(params.skin, 0.24)),
    skinMid: hexToRgba(params.skin),
    skinShade: hexToRgba(hueShiftShade(params.skin, -0.22)),
    hairLight: hexToRgba(hueShiftShade(params.hair, 0.22)),
    hairMid: hexToRgba(params.hair),
    hairShade: hexToRgba(hueShiftShade(params.hair, -0.32)),
    hoodieLight: hexToRgba(hueShiftShade(params.hoodie, 0.24)),
    hoodieMid: hexToRgba(params.hoodie),
    hoodieShade: hexToRgba(hueShiftShade(params.hoodie, -0.28)),
    vestLight: hexToRgba(hueShiftShade(vestBase, 0.2)),
    vestMid: hexToRgba(vestBase),
    vestShade: hexToRgba(hueShiftShade(vestBase, -0.3)),
    accent: hexToRgba(params.accent),
    pantsLight: hexToRgba(0x3a4a5e),
    pantsMid: hexToRgba(0x2c3a4a),
    pantsShade: hexToRgba(0x1f2b38),
    shoeUpper: hexToRgba(0x3c4d61),
    shoeSole: hexToRgba(0xe2e8f0),
    headsetCup: hexToRgba(0x2c3948),
    headsetBand: hexToRgba(0x455568),
    accessory: params.accessory,
    screenColor: hexToRgba(params.screen),
  };
}

const PERSONA_PALETTES: Readonly<Record<CharacterPersonaId, PersonaPalette>> = {
  engineer: makeRolePalette({
    hoodie: 0x0284c7,
    accent: 0x38bdf8,
    hair: 0x523420,
    skin: 0xeeb37d,
    vest: 0x263445,
    screen: 0x38bdf8,
    accessory: 'headset_prompt',
  }),
  junior_ops: makeRolePalette({
    hoodie: 0x0e91cf,
    accent: 0x7dd3fc,
    hair: 0x3b2a1e,
    skin: 0xdca06f,
    vest: 0x2c3e52,
    screen: 0x38bdf8,
    accessory: 'cap_lanyard',
  }),
  sre_oncall: makeRolePalette({
    hoodie: 0x059669,
    accent: 0x34d399,
    hair: 0x2a2433,
    skin: 0xf1b987,
    vest: 0x1f3632,
    screen: 0x4ade80,
    accessory: 'pager_headset',
  }),
  thermal_hw_eng: makeRolePalette({
    hoodie: 0x374759,
    accent: 0xfbbf24,
    hair: 0x6b3e22,
    skin: 0xe3a673,
    vest: 0xd97706,
    screen: 0xfbbf24,
    accessory: 'goggles_vest',
  }),
  cloud_architect: makeRolePalette({
    hoodie: 0x7c3aed,
    accent: 0xc4b5fd,
    hair: 0x2d2438,
    skin: 0xf0bc8e,
    vest: 0x312a4d,
    screen: 0xa78bfa,
    accessory: 'glasses_ultrabook',
  }),
};

const COURIER_PALETTE = {
  skinLight: hexToRgba(0xf7c99b),
  skinMid: hexToRgba(0xe8a974),
  skinShade: hexToRgba(0xc7814e),
  hair: hexToRgba(0x402a1d),
  capTop: hexToRgba(0xf97316),
  capDark: hexToRgba(0xc2410c),
  vestLight: hexToRgba(0xfb923c),
  vestMid: hexToRgba(0xea580c),
  vestShade: hexToRgba(0xb8420c),
  stripe: hexToRgba(0xfef08a),
  shirtMid: hexToRgba(0x2d3f54),
  shirtShade: hexToRgba(0x1f2d3e),
  pantsMid: hexToRgba(0x2c3a4a),
  pantsShade: hexToRgba(0x1f2b38),
  shoeUpper: hexToRgba(0x3b495c),
  shoeSole: hexToRgba(0xe2e8f0),
  cartDeckTop: hexToRgba(0x6495c4),
  cartDeckEdge: hexToRgba(0x3f6b96),
  cartMetal: hexToRgba(0x94a3b8),
  cartDark: hexToRgba(0x475569),
  wheel: hexToRgba(0x1f2937),
  boxTop: hexToRgba(0xf4be5d),
  boxLeft: hexToRgba(0xd9922b),
  boxRight: hexToRgba(0xb36f17),
  boxTape: hexToRgba(0xfef3c7),
  boxLabel: hexToRgba(0xf8fafc),
  boxLabelStripe: hexToRgba(0x38bdf8),
} as const;

const INK = DEFAULT_PIXEL_INK_RGBA;
const CYAN_GLOW = hexToRgba(0x7dd3fc, 175);
const CYAN_RIM = hexToRgba(0x38bdf8, 125);
const WRENCH_LIGHT = hexToRgba(0xe2e8f0);
const WRENCH_MID = hexToRgba(0x94a3b8);
const WRENCH_DARK = hexToRgba(0x475569);
const PARCEL_TOP = hexToRgba(0xf4be5d);
const PARCEL_LEFT = hexToRgba(0xd9922b);
const PARCEL_RIGHT = hexToRgba(0xb36f17);
const PARCEL_TAPE = hexToRgba(0xfef3c7);
const PARCEL_LABEL = hexToRgba(0x38bdf8);
const LAPTOP_CASE = hexToRgba(0x64748b);
const LAPTOP_CASE_DARK = hexToRgba(0x334155);
const MUG_WHITE = hexToRgba(0xf8fafc);
const MUG_SHADE = hexToRgba(0xcbd5e1);
const COFFEE_DARK = hexToRgba(0x5c3416);

export function getCharacterSpriteId(
  personaId: CharacterPersonaId,
  dir: CharacterDirection,
  pose: CharacterPose,
): string {
  return `char:${personaId}:${dir}:${pose}`;
}

export function getCourierSpriteId(
  dir: CharacterDirection,
  pose: CourierPose,
): string {
  return `char:courier:${dir}:${pose}`;
}

/**
 * Crisp pixel-stepped oval ground shadow (22x10) rendered under every character.
 */
export function buildCharacterShadowBuffer(): PixelBuffer {
  const buf = new PixelBuffer(22, 10);
  const outer = hexToRgba(0x18222d, 52);
  const inner = hexToRgba(0x18222d, 86);
  buf.fillRect(5, 2, 12, 6, outer);
  buf.fillRect(3, 3, 16, 4, outer);
  buf.fillRect(2, 4, 18, 2, outer);
  buf.fillRect(6, 3, 10, 4, inner);
  buf.fillRect(4, 4, 14, 2, inner);
  return buf;
}

/**
 * Flips a PixelBuffer horizontally around its center X axis.
 */
function flipBufferHorizontal(src: PixelBuffer): PixelBuffer {
  const out = new PixelBuffer(src.width, src.height);
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      const px = src.getPixel(x, y);
      if (rgbaAlpha(px) > 0) {
        out.replacePixel(src.width - 1 - x, y, px);
      }
    }
  }
  return out;
}

/**
 * Renders the canonical front-3/4 or back-3/4 standing/working character facing right (+x).
 * Left-facing directions ('sw', 'nw') are mirrored cleanly so silhouettes remain razor sharp.
 */
function renderBaseCharacterRight(
  p: PersonaPalette,
  facingBack: boolean,
  pose: CharacterPose,
): PixelBuffer {
  const buf = new PixelBuffer(CHARACTER_SPRITE_W, CHARACTER_SPRITE_H);
  const cx = 14;
  const feetY = 39;

  // Special seated DevOps Debug pose facing monitors (+x, -y)
  if (pose === 'sit_debug_0' || pose === 'sit_debug_1') {
    const typeAlt = pose === 'sit_debug_1';
    const bob = typeAlt ? 1 : 0;

    // Legs bent sitting on chair cushion, shins angled down-right under desk
    buf.fillRect(cx - 4, feetY - 12, 8, 4, p.pantsShade); // back thigh
    buf.fillRect(cx + 1, feetY - 11, 5, 6, p.pantsMid); // front thigh
    buf.fillRect(cx + 3, feetY - 7, 3, 5, p.pantsMid); // front shin
    buf.fillRect(cx + 3, feetY - 2, 5, 2, p.shoeUpper);
    buf.drawHLine(cx + 3, cx + 8, feetY, p.shoeSole);

    // Back leg slightly tucked behind
    buf.fillRect(cx - 1, feetY - 7, 3, 5, p.pantsShade);
    buf.fillRect(cx - 1, feetY - 2, 4, 2, p.shoeUpper);

    // Back arm reaching up-right to mechanical keyboard
    const baY = feetY - 20 + (typeAlt ? 0 : 1);
    buf.fillRect(cx + 3, baY, 5, 3, p.hoodieShade);
    buf.fillRect(cx + 7, baY - 1, 2, 2, p.skinShade);

    // Seated torso leaning slightly forward toward the dual monitors
    const torsoY = feetY - 24 + bob;
    buf.fillRect(cx - 5, torsoY, 10, 12, p.hoodieMid);
    buf.fillRect(cx - 5, torsoY, 3, 12, p.hoodieShade);
    buf.fillRect(cx - 4, torsoY + 1, 8, 9, p.vestMid);
    buf.fillRect(cx + 1, torsoY + 1, 3, 8, p.vestLight);
    buf.drawVLine(cx, torsoY + 1, torsoY + 9, p.accent);
    // Hoodie hood folded at back of neck
    buf.fillRect(cx - 6, torsoY - 1, 4, 5, p.hoodieLight);
    // Belt
    buf.fillRect(cx - 5, torsoY + 10, 10, 2, p.pantsShade);

    // Front arm reaching up-right typing on keyboard (alternates with baY)
    const faY = feetY - 19 + (typeAlt ? 1 : 0);
    buf.fillRect(cx - 1, faY, 6, 3, p.hoodieMid);
    buf.fillRect(cx + 4, faY - 1, 3, 2, p.hoodieLight);
    buf.fillRect(cx + 6, faY - 1, 2, 2, p.skinLight);

    // Head in crisp 3/4 rear-right profile facing the glowing monitors
    const headY = torsoY - 11;
    buf.fillRect(cx - 5, headY + 1, 10, 10, p.hairMid);
    buf.fillRect(cx - 4, headY, 8, 10, p.hairMid);
    buf.fillRect(cx - 3, headY + 1, 6, 2, p.hairLight);
    // Face edge visible on right side with subtle cyan monitor bounce light
    buf.fillRect(cx + 2, headY + 3, 4, 6, p.skinMid);
    buf.fillRect(cx + 4, headY + 3, 2, 5, p.skinLight);
    // Crisp dark eye profile glancing forward at screen
    buf.fillRect(cx + 4, headY + 5, 1, 2, INK);
    // Cyan screen reflection glow kissing right profile & front collar
    buf.setPixel(cx + 5, headY + 4, CYAN_GLOW);
    buf.setPixel(cx + 5, headY + 6, CYAN_GLOW);
    buf.setPixel(cx + 5, headY + 7, CYAN_RIM);
    buf.setPixel(cx + 4, torsoY + 2, CYAN_RIM);

    // Crisp NOC headset on head
    buf.drawHLine(cx - 4, cx + 2, headY - 1, p.headsetBand);
    buf.fillRect(cx - 2, headY + 4, 3, 4, p.headsetCup);
    buf.setPixel(cx - 1, headY + 5, p.accent);
    buf.drawLine(cx + 1, headY + 7, cx + 5, headY + 8, p.headsetBand);

    buf.applyOuterOutline(INK);
    return buf;
  }

  // Lockout / exhausted slumped pose
  if (pose === 'lockout') {
    buf.fillRect(cx - 5, feetY - 6, 4, 5, p.pantsShade);
    buf.fillRect(cx + 1, feetY - 6, 4, 5, p.pantsMid);
    buf.fillRect(cx - 6, feetY - 2, 5, 2, p.shoeUpper);
    buf.fillRect(cx + 1, feetY - 2, 5, 2, p.shoeUpper);
    buf.fillRect(cx - 5, feetY - 16, 10, 10, p.hoodieShade);
    buf.fillRect(cx - 4, feetY - 15, 8, 8, p.vestMid);
    // Slumped head
    const hy = feetY - 25;
    buf.fillRect(cx - 5, hy, 11, 9, p.skinMid);
    buf.fillRect(cx - 5, hy - 2, 11, 4, p.hairMid);
    // X eyes well separated
    buf.setPixel(cx - 2, hy + 4, INK);
    buf.setPixel(cx - 1, hy + 5, INK);
    buf.setPixel(cx + 3, hy + 4, INK);
    buf.setPixel(cx + 2, hy + 5, INK);
    // Dizzy stars overhead
    buf.fillRect(cx - 6, hy - 6, 2, 2, hexToRgba(0xfacc15));
    buf.fillRect(cx + 4, hy - 5, 2, 2, hexToRgba(0xfbbf24));
    buf.applyOuterOutline(INK);
    return buf;
  }

  // Compute animation offsets for standard poses
  const isWalk =
    pose === 'walk_0' || pose === 'walk_1' || pose === 'walk_2' || pose === 'walk_3';
  const walkStep =
    pose === 'walk_0' ? -1 : pose === 'walk_2' ? 1 : 0;
  const bob =
    pose === 'walk_1' || pose === 'carry_1'
      ? -1
      : pose === 'walk_3'
        ? -2
        : pose === 'wrench_1'
          ? 1
          : 0;
  const crouchY = pose === 'wrench_0' || pose === 'wrench_1' ? 2 : 0;
  const baseFeet = feetY;
  const torsoY = baseFeet - 21 + bob + crouchY;
  const headY = torsoY - 11;

  // --- 1. Legs & Sneakers ---
  const leftLegX = cx - 4 + (isWalk ? walkStep * 2 : pose === 'carry_0' ? -1 : pose === 'carry_1' ? 1 : 0);
  const rightLegX = cx + 1 + (isWalk ? -walkStep * 2 : pose === 'carry_0' ? 1 : pose === 'carry_1' ? -1 : 0);
  const leftLift = pose === 'walk_0' ? -1 : pose === 'carry_1' ? -1 : 0;
  const rightLift = pose === 'walk_2' ? -1 : pose === 'carry_0' ? -1 : 0;

  // Back leg
  buf.fillRect(leftLegX, torsoY + 10, 4, baseFeet - (torsoY + 10) - 2 + leftLift, p.pantsShade);
  buf.fillRect(leftLegX, baseFeet - 2 + leftLift, 5, 2, p.shoeUpper);
  buf.drawHLine(leftLegX, leftLegX + 4, baseFeet - 1 + leftLift, p.shoeSole);

  // Front leg
  buf.fillRect(rightLegX, torsoY + 10, 4, baseFeet - (torsoY + 10) - 2 + rightLift, p.pantsMid);
  buf.drawVLine(rightLegX + 2, torsoY + 10, baseFeet - 3 + rightLift, p.pantsLight);
  buf.fillRect(rightLegX, baseFeet - 2 + rightLift, 5, 2, p.shoeUpper);
  buf.drawHLine(rightLegX, rightLegX + 4, baseFeet - 1 + rightLift, p.shoeSole);

  // --- 2. Back Arm ---
  const armSwing = isWalk ? -walkStep * 2 : 0;
  if (pose === 'carry_0' || pose === 'carry_1') {
    buf.fillRect(cx + 3, torsoY + 2, 5, 3, p.hoodieShade);
    buf.fillRect(cx + 7, torsoY + 3, 2, 2, p.skinShade);
  } else if (pose === 'laptop_0' || pose === 'laptop_1') {
    buf.fillRect(cx + 3, torsoY + 4, 4, 3, p.hoodieShade);
  } else {
    buf.fillRect(cx - 7, torsoY + 1 + Math.max(0, armSwing), 3, 8, p.hoodieShade);
    buf.fillRect(cx - 7, torsoY + 8 + Math.max(0, armSwing), 3, 2, p.skinShade);
  }

  // --- 3. Torso (Hoodie + Technical Vest / Back Backpack) ---
  // Collar
  buf.fillRect(cx - 4, torsoY - 1, 9, 2, p.hoodieLight);
  // Main hoodie body
  buf.fillRect(cx - 5, torsoY, 11, 11, p.hoodieMid);
  buf.fillRect(cx - 5, torsoY, 3, 11, p.hoodieShade);
  buf.fillRect(cx + 2, torsoY, 4, 4, p.hoodieLight);

  if (facingBack) {
    // Compact rear technical backpack on back-3/4 view
    buf.fillRect(cx - 4, torsoY + 1, 9, 9, p.vestShade);
    buf.fillRect(cx - 3, torsoY + 2, 7, 7, p.vestMid);
    buf.fillRect(cx - 2, torsoY + 2, 5, 2, p.vestLight);
    buf.fillRect(cx - 2, torsoY + 6, 5, 2, p.accent);
    // Hoodie hood draped at top of shoulders
    buf.fillRect(cx - 5, torsoY - 1, 10, 3, p.hoodieMid);
  } else {
    // Technical vest front panel
    buf.fillRect(cx - 4, torsoY + 1, 9, 8, p.vestMid);
    buf.fillRect(cx + 1, torsoY + 1, 4, 8, p.vestLight);
    // Role-specific torso detail
    buf.drawVLine(cx, torsoY + 1, torsoY + 8, p.accent);
    if (p.accessory === 'headset_prompt') {
      buf.setPixel(cx + 2, torsoY + 3, hexToRgba(0xf4f8fc));
      buf.setPixel(cx + 3, torsoY + 4, hexToRgba(0xf4f8fc));
      buf.setPixel(cx + 2, torsoY + 5, hexToRgba(0xf4f8fc));
    } else if (p.accessory === 'goggles_vest') {
      // High-visibility reflective chest stripe
      buf.drawHLine(cx - 4, cx + 4, torsoY + 6, hexToRgba(0xfef08a));
    } else if (p.accessory === 'cap_lanyard') {
      buf.fillRect(cx + 2, torsoY + 4, 2, 3, hexToRgba(0xf8fafc));
      buf.setPixel(cx + 2, torsoY + 4, p.accent);
    } else if (p.accessory === 'pager_headset') {
      buf.fillRect(cx - 3, torsoY + 7, 3, 2, hexToRgba(0x1e293b));
      buf.setPixel(cx - 2, torsoY + 7, hexToRgba(0x4ade80));
    }
  }
  // Utility belt
  buf.fillRect(cx - 5, torsoY + 9, 11, 2, p.pantsShade);
  if (!facingBack) {
    buf.fillRect(cx, torsoY + 9, 2, 2, p.accent);
  }

  // --- 4. Head (12x11 rounded chibi-isometric head with well-separated eyes) ---
  if (facingBack) {
    buf.fillRect(cx - 5, headY + 1, 11, 10, p.hairMid);
    buf.fillRect(cx - 4, headY, 9, 10, p.hairMid);
    buf.fillRect(cx - 5, headY + 1, 3, 8, p.hairShade);
    buf.fillRect(cx - 2, headY + 1, 6, 3, p.hairLight);
    buf.drawHLine(cx - 4, cx + 4, headY + 9, p.hairShade);
    // Ear side peek
    buf.fillRect(cx + 5, headY + 5, 1, 3, p.skinMid);
    // Headset band curving across back of head
    buf.drawHLine(cx - 4, cx + 4, headY - 1, p.headsetBand);
    buf.fillRect(cx - 5, headY + 3, 2, 4, p.headsetCup);
    buf.fillRect(cx + 4, headY + 3, 2, 4, p.headsetCup);
    buf.setPixel(cx + 5, headY + 4, p.accent);
  } else {
    // Rounded head skin
    buf.fillRect(cx - 5, headY + 1, 12, 10, p.skinMid);
    buf.fillRect(cx - 4, headY, 10, 11, p.skinMid);
    // Left cheek cool shadow & forehead highlight
    buf.fillRect(cx - 5, headY + 2, 2, 8, p.skinShade);
    buf.fillRect(cx - 1, headY + 3, 5, 2, p.skinLight);

    // Sculpted 2-tone hair cap
    buf.fillRect(cx - 5, headY - 1, 12, 4, p.hairMid);
    buf.fillRect(cx - 4, headY - 2, 9, 2, p.hairMid);
    buf.fillRect(cx - 5, headY, 3, 5, p.hairShade);
    buf.fillRect(cx - 1, headY - 1, 6, 2, p.hairLight);
    // Fringe detail
    buf.setPixel(cx + 6, headY + 2, p.hairMid);
    buf.setPixel(cx - 2, headY + 3, p.hairMid);

    // Clearly separated eyes (4px gap between left eye at cx-1 and right eye at cx+4)
    buf.fillRect(cx - 1, headY + 5, 2, 2, INK);
    buf.fillRect(cx + 4, headY + 5, 2, 2, INK);
    // Crisp specular eye shine pixels
    buf.setPixel(cx, headY + 5, hexToRgba(0xf8fafc));
    buf.setPixel(cx + 5, headY + 5, hexToRgba(0xf8fafc));
    // Subtle smile pixel line centered between eyes
    buf.drawHLine(cx + 1, cx + 3, headY + 9, p.skinShade);

    // Role distinctive headgear / eyewear
    if (p.accessory === 'cap_lanyard') {
      // Sporty technician cap with visor pointing forward (+x)
      buf.fillRect(cx - 5, headY - 2, 12, 4, p.hoodieMid);
      buf.fillRect(cx - 3, headY - 2, 6, 2, p.hoodieLight);
      buf.fillRect(cx + 1, headY + 1, 9, 2, p.hoodieShade);
      buf.setPixel(cx + 3, headY - 1, hexToRgba(0xf8fafc));
    } else if (p.accessory === 'goggles_vest') {
      // Protective safety goggles resting on forehead
      buf.fillRect(cx - 3, headY + 1, 9, 3, p.vestShade);
      buf.fillRect(cx - 2, headY + 1, 3, 2, hexToRgba(0x7dd3fc));
      buf.fillRect(cx + 2, headY + 1, 3, 2, hexToRgba(0x7dd3fc));
    } else if (p.accessory === 'glasses_ultrabook') {
      // Crisp designer glasses around well-separated eyes
      buf.drawHLine(cx - 2, cx + 1, headY + 4, INK);
      buf.drawHLine(cx + 3, cx + 6, headY + 4, INK);
      buf.setPixel(cx + 2, headY + 5, INK);
    }

    // Crisp NOC Headset with earcup & boom mic
    buf.drawHLine(cx - 4, cx + 4, headY - 2, p.headsetBand);
    buf.fillRect(cx - 6, headY + 3, 3, 5, p.headsetCup);
    buf.setPixel(cx - 5, headY + 5, p.accent);
    buf.drawLine(cx - 4, headY + 8, cx, headY + 9, p.headsetBand);
  }

  // --- 5. Front Arm & Contextual Props ---
  if (pose === 'carry_0' || pose === 'carry_1') {
    const boxY = torsoY - 1 + (pose === 'carry_1' ? 1 : 0);
    // Cardboard server parcel held cleanly in front of torso
    buf.fillRect(cx + 3, boxY, 10, 9, PARCEL_LEFT);
    buf.fillRect(cx + 3, boxY, 10, 3, PARCEL_TOP);
    buf.fillRect(cx + 10, boxY + 2, 3, 7, PARCEL_RIGHT);
    buf.drawVLine(cx + 7, boxY, boxY + 8, PARCEL_TAPE);
    buf.fillRect(cx + 4, boxY + 5, 3, 2, hexToRgba(0xf8fafc));
    buf.setPixel(cx + 5, boxY + 5, PARCEL_LABEL);
    // Front arm gripping box side
    buf.fillRect(cx - 1, torsoY + 3, 5, 3, p.hoodieMid);
    buf.fillRect(cx + 3, torsoY + 4, 2, 2, p.skinLight);
  } else if (pose === 'laptop_0' || pose === 'laptop_1') {
    const tap = pose === 'laptop_1' ? -1 : 0;
    // Front arm supporting laptop base
    buf.fillRect(cx + 1, torsoY + 4, 5, 3, p.hoodieMid);
    buf.fillRect(cx + 5, torsoY + 4 + tap, 2, 2, p.skinLight);
    // Open glowing laptop facing slightly toward character
    const lx = cx + 6;
    const ly = torsoY + 1;
    buf.fillRect(lx, ly + 4, 7, 2, LAPTOP_CASE_DARK); // keyboard base
    buf.fillRect(lx + 4, ly - 3, 3, 8, LAPTOP_CASE); // screen lid
    buf.fillRect(lx + 3, ly - 2, 2, 6, p.screenColor); // glowing screen face
    // Subtle screen bounce highlight on chin/face when facing front
    if (!facingBack) {
      buf.setPixel(cx + 5, headY + 7, CYAN_GLOW);
      buf.setPixel(cx + 5, headY + 8, CYAN_RIM);
    }
  } else if (pose === 'wrench_0' || pose === 'wrench_1') {
    const raised = pose === 'wrench_0';
    buf.fillRect(cx + 2, torsoY + (raised ? 1 : 3), 5, 3, p.hoodieMid);
    buf.fillRect(cx + 6, torsoY + (raised ? 0 : 3), 2, 2, p.skinLight);
    // Steel pixel wrench held up / swinging down
    const wx = cx + 8;
    const wy = torsoY + (raised ? -4 : 1);
    buf.fillRect(wx, wy + 2, 2, 6, WRENCH_MID);
    buf.drawVLine(wx, wy + 2, wy + 7, WRENCH_DARK);
    buf.fillRect(wx - 1, wy, 4, 3, WRENCH_LIGHT);
    buf.setPixel(wx, wy, INK); // wrench jaw notch
  } else if (pose === 'coffee_0' || pose === 'coffee_1') {
    const sip = pose === 'coffee_1' ? -3 : 0;
    buf.fillRect(cx + 2, torsoY + 3 + sip, 4, 3, p.hoodieMid);
    buf.fillRect(cx + 5, torsoY + 2 + sip, 2, 2, p.skinLight);
    // Ceramic mug
    buf.fillRect(cx + 6, torsoY + 1 + sip, 4, 4, MUG_WHITE);
    buf.drawHLine(cx + 6, cx + 9, torsoY + 4 + sip, MUG_SHADE);
    buf.drawHLine(cx + 7, cx + 8, torsoY + 1 + sip, COFFEE_DARK);
  } else {
    // Natural swinging front arm for idle/walk
    const faOff = isWalk ? -armSwing : 0;
    buf.fillRect(cx - 1, torsoY + 1 + Math.max(0, faOff), 3, 8, p.hoodieMid);
    buf.drawVLine(cx + 1, torsoY + 1 + Math.max(0, faOff), torsoY + 6 + Math.max(0, faOff), p.hoodieLight);
    buf.fillRect(cx - 1, torsoY + 8 + Math.max(0, faOff), 3, 2, p.skinLight);
  }

  buf.applyOuterOutline(INK);
  return buf;
}

/**
 * Builds a single deterministic 30x44 pixel-art character buffer for any persona,
 * 4 isometric directions ('se' | 'sw' | 'ne' | 'nw'), and pose.
 */
export function buildCharacterSpriteBuffer(
  personaId: CharacterPersonaId,
  dir: CharacterDirection,
  pose: CharacterPose,
): PixelBuffer {
  const palette = PERSONA_PALETTES[personaId];
  const facingBack = dir === 'ne' || dir === 'nw';
  const facingRight = dir === 'se' || dir === 'ne';
  const rightBuf = renderBaseCharacterRight(palette, facingBack, pose);
  return facingRight ? rightBuf : flipBufferHorizontal(rightBuf);
}

/**
 * Renders the pixel-art Courier pushing a 4-wheeled steel platform trolley/cart
 * facing right (+x). Left-facing directions ('sw', 'nw') are mirrored cleanly.
 */
function renderCourierRight(facingBack: boolean, pose: CourierPose): PixelBuffer {
  const buf = new PixelBuffer(COURIER_SPRITE_W, COURIER_SPRITE_H);
  const loaded = pose === 'push_loaded_0' || pose === 'push_loaded_1' || pose === 'idle';
  const stride = pose === 'push_loaded_1' || pose === 'push_empty_1' ? 1 : 0;
  const bob = stride === 1 ? -1 : 0;
  const feetY = 39;

  // Courier stands on left-rear side pushing the trolley rightward (+x)
  const cx = 13;
  const torsoY = feetY - 21 + bob;
  const headY = torsoY - 11;

  // 1. Courier Legs
  const lOff = stride === 0 ? -1 : 1;
  const rOff = stride === 0 ? 1 : -1;
  buf.fillRect(cx - 3 + lOff, torsoY + 10, 4, 9, COURIER_PALETTE.pantsShade);
  buf.fillRect(cx - 3 + lOff, feetY - 2, 5, 2, COURIER_PALETTE.shoeUpper);
  buf.drawHLine(cx - 3 + lOff, cx + 1 + lOff, feetY - 1, COURIER_PALETTE.shoeSole);

  buf.fillRect(cx + 1 + rOff, torsoY + 10, 4, 9, COURIER_PALETTE.pantsMid);
  buf.fillRect(cx + 1 + rOff, feetY - 2, 5, 2, COURIER_PALETTE.shoeUpper);
  buf.drawHLine(cx + 1 + rOff, cx + 5 + rOff, feetY - 1, COURIER_PALETTE.shoeSole);

  // 2. Courier Hi-Vis Vest Torso
  buf.fillRect(cx - 5, torsoY, 10, 11, COURIER_PALETTE.vestMid);
  buf.fillRect(cx - 5, torsoY, 3, 11, COURIER_PALETTE.vestShade);
  buf.fillRect(cx + 1, torsoY, 4, 5, COURIER_PALETTE.vestLight);
  // Reflective safety stripes
  buf.drawHLine(cx - 4, cx + 4, torsoY + 6, COURIER_PALETTE.stripe);
  if (!facingBack) {
    buf.drawVLine(cx + 1, torsoY + 1, torsoY + 8, COURIER_PALETTE.stripe);
  }
  // Navy shirt collar & belt
  buf.fillRect(cx - 3, torsoY - 1, 7, 2, COURIER_PALETTE.shirtMid);
  buf.fillRect(cx - 5, torsoY + 9, 10, 2, COURIER_PALETTE.shirtShade);

  // 3. Courier Head & Delivery Cap
  if (facingBack) {
    buf.fillRect(cx - 4, headY + 1, 9, 9, COURIER_PALETTE.hair);
    buf.fillRect(cx - 5, headY - 1, 11, 5, COURIER_PALETTE.capTop);
    buf.fillRect(cx - 5, headY + 2, 11, 2, COURIER_PALETTE.capDark);
  } else {
    buf.fillRect(cx - 4, headY + 1, 10, 9, COURIER_PALETTE.skinMid);
    buf.fillRect(cx - 4, headY + 2, 2, 7, COURIER_PALETTE.skinShade);
    buf.fillRect(cx + 1, headY + 3, 4, 2, COURIER_PALETTE.skinLight);
    // Clearly separated dark eyes
    buf.fillRect(cx - 1, headY + 5, 2, 2, INK);
    buf.fillRect(cx + 3, headY + 5, 2, 2, INK);
    buf.setPixel(cx, headY + 5, hexToRgba(0xf8fafc));
    buf.setPixel(cx + 4, headY + 5, hexToRgba(0xf8fafc));
    // Orange courier baseball cap + brim pointing right
    buf.fillRect(cx - 5, headY - 2, 11, 4, COURIER_PALETTE.capTop);
    buf.fillRect(cx, headY + 1, 9, 2, COURIER_PALETTE.capDark);
    buf.fillRect(cx + 2, headY - 1, 3, 2, COURIER_PALETTE.boxLabel);
  }

  // 4. Arms reaching forward gripping the cart push handle
  buf.fillRect(cx + 3, torsoY + 2, 7, 3, COURIER_PALETTE.shirtMid);
  buf.fillRect(cx + 9, torsoY + 2, 2, 2, COURIER_PALETTE.skinLight);

  // 5. Isometric 4-Wheeled Steel Platform Cart / Trolley (right side: x = 20..42)
  const deckX = 21;
  const deckY = feetY - 8;
  // Tubular push handle frame connected to courier hands
  buf.drawVLine(deckX, torsoY + 1, deckY + 1, COURIER_PALETTE.cartMetal);
  buf.drawVLine(deckX + 1, torsoY + 1, deckY + 1, COURIER_PALETTE.cartDark);
  buf.drawHLine(deckX - 2, deckX + 1, torsoY + 1, COURIER_PALETTE.cartMetal);

  // 4 caster wheels
  buf.fillRect(deckX + 2, feetY - 3, 3, 3, COURIER_PALETTE.wheel);
  buf.fillRect(deckX + 16, feetY - 3, 3, 3, COURIER_PALETTE.wheel);
  buf.setPixel(deckX + 3, feetY - 2, COURIER_PALETTE.cartMetal);
  buf.setPixel(deckX + 17, feetY - 2, COURIER_PALETTE.cartMetal);

  // Blue steel flat platform deck
  buf.fillRect(deckX, deckY, 21, 3, COURIER_PALETTE.cartDeckTop);
  buf.fillRect(deckX, deckY + 2, 21, 3, COURIER_PALETTE.cartDeckEdge);
  buf.drawHLine(deckX, deckX + 20, deckY, COURIER_PALETTE.cartMetal);

  // Stacked cardboard server boxes when loaded
  if (loaded) {
    // Bottom large box
    buf.fillRect(deckX + 2, deckY - 10, 16, 10, COURIER_PALETTE.boxLeft);
    buf.fillRect(deckX + 2, deckY - 10, 16, 3, COURIER_PALETTE.boxTop);
    buf.fillRect(deckX + 14, deckY - 7, 4, 7, COURIER_PALETTE.boxRight);
    buf.drawVLine(deckX + 8, deckY - 10, deckY - 1, COURIER_PALETTE.boxTape);
    buf.fillRect(deckX + 4, deckY - 5, 3, 2, COURIER_PALETTE.boxLabel);
    buf.setPixel(deckX + 5, deckY - 5, COURIER_PALETTE.boxLabelStripe);

    // Top smaller parcel
    buf.fillRect(deckX + 4, deckY - 17, 11, 7, COURIER_PALETTE.boxLeft);
    buf.fillRect(deckX + 4, deckY - 17, 11, 2, COURIER_PALETTE.boxTop);
    buf.fillRect(deckX + 12, deckY - 15, 3, 5, COURIER_PALETTE.boxRight);
    buf.drawVLine(deckX + 8, deckY - 17, deckY - 11, COURIER_PALETTE.boxTape);
  }

  buf.applyOuterOutline(INK);
  return buf;
}

export function buildCourierSpriteBuffer(
  dir: CharacterDirection,
  pose: CourierPose,
): PixelBuffer {
  const facingBack = dir === 'ne' || dir === 'nw';
  const facingRight = dir === 'se' || dir === 'ne';
  const rightBuf = renderCourierRight(facingBack, pose);
  return facingRight ? rightBuf : flipBufferHorizontal(rightBuf);
}

/**
 * Enumerates every character and courier sprite ID baked into the atlas.
 */
export function getCharacterAtlasSpriteIds(): readonly string[] {
  const ids: string[] = ['char:shadow'];

  // Main DevOps Engineer (full pose coverage incl. carry, coffee, sit_debug, lockout)
  for (const dir of CHARACTER_DIRECTIONS) {
    for (const pose of BASE_CHARACTER_POSES) {
      ids.push(getCharacterSpriteId('engineer', dir, pose));
    }
    ids.push(getCharacterSpriteId('engineer', dir, 'carry_0'));
    ids.push(getCharacterSpriteId('engineer', dir, 'carry_1'));
  }
  for (const dir of ['se', 'sw'] as const) {
    ids.push(getCharacterSpriteId('engineer', dir, 'coffee_0'));
    ids.push(getCharacterSpriteId('engineer', dir, 'coffee_1'));
  }
  ids.push(getCharacterSpriteId('engineer', 'ne', 'sit_debug_0'));
  ids.push(getCharacterSpriteId('engineer', 'ne', 'sit_debug_1'));
  ids.push(getCharacterSpriteId('engineer', 'se', 'lockout'));

  // 4 Crew roles (indexed palette recolors + role accessories)
  const crewRoles: readonly CrewRoleId[] = [
    'junior_ops',
    'sre_oncall',
    'thermal_hw_eng',
    'cloud_architect',
  ];
  for (const roleId of crewRoles) {
    for (const dir of CHARACTER_DIRECTIONS) {
      for (const pose of BASE_CHARACTER_POSES) {
        ids.push(getCharacterSpriteId(roleId, dir, pose));
      }
      if (roleId === 'junior_ops') {
        ids.push(getCharacterSpriteId(roleId, dir, 'carry_0'));
        ids.push(getCharacterSpriteId(roleId, dir, 'carry_1'));
      }
    }
    for (const dir of ['se', 'sw'] as const) {
      ids.push(getCharacterSpriteId(roleId, dir, 'coffee_0'));
      ids.push(getCharacterSpriteId(roleId, dir, 'coffee_1'));
    }
  }

  // Delivery Courier with trolley cart (4 dirs × loaded/empty + idle)
  for (const dir of CHARACTER_DIRECTIONS) {
    ids.push(getCourierSpriteId(dir, 'push_loaded_0'));
    ids.push(getCourierSpriteId(dir, 'push_loaded_1'));
    ids.push(getCourierSpriteId(dir, 'push_empty_0'));
    ids.push(getCourierSpriteId(dir, 'push_empty_1'));
  }
  ids.push(getCourierSpriteId('se', 'idle'));

  return ids;
}

/**
 * Bakes all Phase 3 pixel-art 4-direction characters and courier sprites into the PixelAtlas.
 */
export function bakeCharacterAtlas(atlas: PixelAtlas): void {
  atlas.pack('char:shadow', buildCharacterShadowBuffer());

  for (const dir of CHARACTER_DIRECTIONS) {
    for (const pose of BASE_CHARACTER_POSES) {
      atlas.pack(
        getCharacterSpriteId('engineer', dir, pose),
        buildCharacterSpriteBuffer('engineer', dir, pose),
      );
    }
    atlas.pack(
      getCharacterSpriteId('engineer', dir, 'carry_0'),
      buildCharacterSpriteBuffer('engineer', dir, 'carry_0'),
    );
    atlas.pack(
      getCharacterSpriteId('engineer', dir, 'carry_1'),
      buildCharacterSpriteBuffer('engineer', dir, 'carry_1'),
    );
  }
  for (const dir of ['se', 'sw'] as const) {
    atlas.pack(
      getCharacterSpriteId('engineer', dir, 'coffee_0'),
      buildCharacterSpriteBuffer('engineer', dir, 'coffee_0'),
    );
    atlas.pack(
      getCharacterSpriteId('engineer', dir, 'coffee_1'),
      buildCharacterSpriteBuffer('engineer', dir, 'coffee_1'),
    );
  }
  atlas.pack(
    getCharacterSpriteId('engineer', 'ne', 'sit_debug_0'),
    buildCharacterSpriteBuffer('engineer', 'ne', 'sit_debug_0'),
  );
  atlas.pack(
    getCharacterSpriteId('engineer', 'ne', 'sit_debug_1'),
    buildCharacterSpriteBuffer('engineer', 'ne', 'sit_debug_1'),
  );
  atlas.pack(
    getCharacterSpriteId('engineer', 'se', 'lockout'),
    buildCharacterSpriteBuffer('engineer', 'se', 'lockout'),
  );

  const crewRoles: readonly CrewRoleId[] = [
    'junior_ops',
    'sre_oncall',
    'thermal_hw_eng',
    'cloud_architect',
  ];
  for (const roleId of crewRoles) {
    for (const dir of CHARACTER_DIRECTIONS) {
      for (const pose of BASE_CHARACTER_POSES) {
        atlas.pack(
          getCharacterSpriteId(roleId, dir, pose),
          buildCharacterSpriteBuffer(roleId, dir, pose),
        );
      }
      if (roleId === 'junior_ops') {
        atlas.pack(
          getCharacterSpriteId(roleId, dir, 'carry_0'),
          buildCharacterSpriteBuffer(roleId, dir, 'carry_0'),
        );
        atlas.pack(
          getCharacterSpriteId(roleId, dir, 'carry_1'),
          buildCharacterSpriteBuffer(roleId, dir, 'carry_1'),
        );
      }
    }
    for (const dir of ['se', 'sw'] as const) {
      atlas.pack(
        getCharacterSpriteId(roleId, dir, 'coffee_0'),
        buildCharacterSpriteBuffer(roleId, dir, 'coffee_0'),
      );
      atlas.pack(
        getCharacterSpriteId(roleId, dir, 'coffee_1'),
        buildCharacterSpriteBuffer(roleId, dir, 'coffee_1'),
      );
    }
  }

  for (const dir of CHARACTER_DIRECTIONS) {
    atlas.pack(
      getCourierSpriteId(dir, 'push_loaded_0'),
      buildCourierSpriteBuffer(dir, 'push_loaded_0'),
    );
    atlas.pack(
      getCourierSpriteId(dir, 'push_loaded_1'),
      buildCourierSpriteBuffer(dir, 'push_loaded_1'),
    );
    atlas.pack(
      getCourierSpriteId(dir, 'push_empty_0'),
      buildCourierSpriteBuffer(dir, 'push_empty_0'),
    );
    atlas.pack(
      getCourierSpriteId(dir, 'push_empty_1'),
      buildCourierSpriteBuffer(dir, 'push_empty_1'),
    );
  }
  atlas.pack(
    getCourierSpriteId('se', 'idle'),
    buildCourierSpriteBuffer('se', 'idle'),
  );
}
