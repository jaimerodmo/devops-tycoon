import { Container, Graphics } from 'pixi.js';
import type { EngineerState } from '../engine/index.ts';
import {
  DESK_STAND_TILE,
  DESK_TILE,
  findIsoPath,
  isoToScreen,
} from './isoMath.ts';
import type { GridPoint } from './isoMath.ts';
import { PALETTE } from './palette.ts';

export type EngineerTool = 'wrench' | 'laptop' | 'coffee';
export type EngineerFxKind = 'dust' | 'spark' | 'steam' | 'code' | 'success';

type FacialExpression = 'neutral' | 'focused' | 'happy' | 'stressed' | 'lockout';

export type DeliveryInstallStage = 'idle' | 'to_door' | 'carrying' | 'installing';

export interface DeliveryInstallDirective {
  readonly deliveryId: string;
  readonly pickupStandTile: GridPoint;
  readonly pickupFaceTile: GridPoint;
  readonly destStandTile: GridPoint;
  readonly destFaceTile: GridPoint;
  readonly speedMultiplier: number;
}

export interface IsoEngineerUpdateParams {
  readonly dt: number;
  readonly engineer: EngineerState;
  readonly blockedTiles: ReadonlySet<string>;
  readonly taskStandTile: GridPoint | null;
  readonly taskFaceTile: GridPoint | null;
  readonly taskTool: EngineerTool | null;
  readonly deliveryInstall?: DeliveryInstallDirective | null;
  readonly debugAtDesk?: boolean;
  readonly patrolTiles: readonly GridPoint[];
  readonly isPaused: boolean;
  readonly onEmitFx: (kind: EngineerFxKind, x: number, y: number) => void;
  readonly onRepairComplete: (targetTile: GridPoint) => void;
  readonly onDeliveryStageChange?: (
    deliveryId: string,
    stage: 'picked_up' | 'placed_at_dest',
  ) => void;
}

const WALK_TILES_PER_SEC = 1.65;
const SPRINT_TILES_PER_SEC = 5.4;
const WAYPOINT_EPSILON = 0.06;
const STRIDE_RAD_PER_TILE = 5.4;
const CELEBRATION_DURATION_SEC = 0.78;

const HEAD_BASE_Y = -36.5;
const TORSO_BASE_Y = -17;
const FRONT_ARM_BASE_Y = -33.5;
const BACK_ARM_BASE_Y = -34;
const OUTLINE_CHAR = 2.2;
const OUTLINE_HEAD = 2.4;

/**
 * Modular, articulated Jetpack Joyride-style cartoon DevOps Engineer in PixiJS 8.
 * Features sharp #0f172a outlines, flat 2-tone shading, hierarchical limb/joint pivots,
 * expressive blinking/mood face states, contextual tools (laptop, wrench, coffee mug),
 * velocity-synced walk/run cycle, celebration jump feedback, and real isometric depth sorting.
 * Strictly ZERO per-frame allocations inside update().
 */
export class DevOpsEngineerSprite {
  public readonly container = new Container();

  // Dynamic ground shadow
  private readonly shadow = new Graphics();

  // Hierarchical articulated character rig (flipped via scale.x = facing)
  private readonly rig = new Container();

  // Articulated legs (hip -> thigh -> knee -> shin + chunky sneaker)
  private readonly backLegPivot = new Container();
  private readonly backShinPivot = new Container();
  private readonly frontLegPivot = new Container();
  private readonly frontShinPivot = new Container();

  // Articulated arms (shoulder -> upper sleeve -> elbow -> forearm + hand)
  private readonly backArmPivot = new Container();
  private readonly backForearmPivot = new Container();
  private readonly frontArmPivot = new Container();
  private readonly frontForearmPivot = new Container();

  // Torso module (backpack, 2-tone hoodie with >_ logo, utility belt, swinging ID badge, neck headphones)
  private readonly torsoGroup = new Container();
  private readonly backpackGroup = new Container();
  private readonly badgePivot = new Container();
  private readonly neckHeadphones = new Container();

  // Expressive head module (2-tone face, stylized hair, headphones, eyes/brows/mouths, sweat, dizzy stars)
  private readonly headGroup = new Container();
  private readonly faceGroup = new Container();
  private readonly eyesNormal = new Container();
  private readonly pupilsGroup = new Container();
  private readonly eyesBlink = new Graphics();
  private readonly eyesHappy = new Graphics();
  private readonly eyesStressed = new Graphics();
  private readonly eyesLockout = new Graphics();
  private readonly browsNeutral = new Graphics();
  private readonly browsFocused = new Graphics();
  private readonly browsStressed = new Graphics();
  private readonly mouthNeutral = new Graphics();
  private readonly mouthFocused = new Graphics();
  private readonly mouthHappy = new Graphics();
  private readonly mouthStressed = new Graphics();
  private readonly mouthLockout = new Graphics();
  private readonly headHeadphones = new Container();
  private readonly sweatProp = new Container();
  private readonly dizzyStars = new Container();

  // Contextual tool props
  private readonly laptopProp = new Container();
  private readonly laptopCodeBars: Graphics[] = [];
  private readonly wrenchProp = new Container();
  private readonly coffeeProp = new Container();
  private readonly carriedBoxProp = new Container();

  // Compact celebration check icon above character on task completion
  private readonly successBadge = new Container();

  // Isometric grid position & orientation
  private gx: number = DESK_STAND_TILE.gx;
  private gy: number = DESK_STAND_TILE.gy;
  private facing: 1 | -1 = 1;
  private clock = 0;
  private walkPhase = 0;
  private badgeAngle = 0;

  // Periodic natural blink timer (deterministic, zero Math.random)
  private blinkTimer = 2.4;
  private blinkDuration = 0;
  private blinkCycleIndex = 0;

  // Celebration jump state after finishing maintenance/repair
  private celebrationTimer = 0;

  // Corridor pathfinding state
  private activePath: GridPoint[] = [];
  private pathGoalKey = '';

  // Idle patrol state
  private patrolIndex = 0;
  private patrolPauseRemaining = 1.4;

  // Interactive tap-to-maintain command state
  private tapCommand: {
    readonly standTile: GridPoint;
    readonly faceTile: GridPoint;
    readonly tool: EngineerTool;
    readonly onWorkComplete?: () => void;
    workRemaining: number;
    arrived: boolean;
  } | null = null;

  // Multi-stage hardware delivery carry & install animation state
  private deliveryState: {
    readonly deliveryId: string;
    stage: 'to_door' | 'picking_up' | 'carrying' | 'installing';
    pickupTimer: number;
    destFaceTile: GridPoint;
  } | null = null;

  // Engine task completion tracking
  private lastEngineTaskFaceTile: GridPoint | null = null;
  private wasRunningEngineTask = false;

  // Pooled FX emission rate limiters
  private dustCooldown = 0;
  private sparkCooldown = 0;
  private codeCooldown = 0;
  private steamCooldown = 0;

  constructor() {
    this.buildCharacterRig();
    this.container.addChild(this.shadow, this.rig, this.successBadge);
    this.syncScreenTransform();
  }

  private buildCharacterRig(): void {
    // 1. Dynamic two-layer ground shadow (soft directional cast + tight contact AO)
    this.shadow
      .ellipse(5.5, 3, 17.5, 7)
      .fill({ color: PALETTE.outline, alpha: 0.15 });
    this.shadow
      .ellipse(0, 0.8, 13.5, 5.2)
      .fill({ color: PALETTE.outline, alpha: 0.34 });

    // 2. Build articulated limbs, torso, head, and tools
    this.buildLegs();
    this.buildArmsAndTools();
    this.buildTorso();
    this.buildHead();
    this.buildLaptopProp();
    this.buildCarriedBoxProp();
    this.buildSuccessBadge();

    // Assemble rig in strict back-to-front painter order
    this.rig.addChild(
      this.backArmPivot,
      this.backLegPivot,
      this.torsoGroup,
      this.frontLegPivot,
      this.headGroup,
      this.laptopProp,
      this.carriedBoxProp,
      this.frontArmPivot,
    );
  }

  private buildLegs(): void {
    // --- Back leg (slightly darker 2-tone for depth separation) ---
    const backThigh = new Graphics();
    backThigh
      .roundRect(-3.6, -1, 7.4, 9.5, 3.2)
      .fill({ color: PALETTE.pantsShade })
      .stroke({ color: PALETTE.outline, width: OUTLINE_CHAR });
    backThigh
      .roundRect(-0.2, 0.5, 2.8, 7, 1.4)
      .fill({ color: PALETTE.pants, alpha: 0.8 });
    this.backLegPivot.addChild(backThigh);

    const backShin = new Graphics();
    // Lower leg
    backShin
      .roundRect(-3.2, -1, 6.6, 7.6, 2.8)
      .fill({ color: PALETTE.pantsShade })
      .stroke({ color: PALETTE.outline, width: OUTLINE_CHAR });
    // Chunky cartoon sneaker (back)
    backShin
      .roundRect(-3.6, 4.4, 11.4, 5.2, 2.6)
      .fill({ color: PALETTE.pantsLight })
      .stroke({ color: PALETTE.outline, width: OUTLINE_CHAR });
    // White rubber sole
    backShin
      .roundRect(-4, 7.8, 12, 2.6, 1.3)
      .fill({ color: PALETTE.coffeeShade })
      .stroke({ color: PALETTE.outline, width: 1.7 });
    this.backShinPivot.addChild(backShin);
    this.backShinPivot.position.set(0, 7.2);
    this.backLegPivot.addChild(this.backShinPivot);
    this.backLegPivot.position.set(-2.6, TORSO_BASE_Y);

    // --- Front leg (2-tone pants + vibrant chunky sneaker) ---
    const frontThigh = new Graphics();
    frontThigh
      .roundRect(-3.8, -1, 7.8, 9.5, 3.2)
      .fill({ color: PALETTE.pants })
      .stroke({ color: PALETTE.outline, width: OUTLINE_CHAR });
    frontThigh
      .roundRect(0.4, 0.5, 2.8, 7.2, 1.4)
      .fill({ color: PALETTE.pantsLight });
    this.frontLegPivot.addChild(frontThigh);

    const frontShin = new Graphics();
    // Lower leg with 2-tone highlight
    frontShin
      .roundRect(-3.3, -1, 7, 7.6, 2.8)
      .fill({ color: PALETTE.pants })
      .stroke({ color: PALETTE.outline, width: OUTLINE_CHAR });
    frontShin
      .roundRect(0.4, 0.4, 2.4, 5.2, 1.2)
      .fill({ color: PALETTE.pantsLight });
    // Chunky sneaker upper
    frontShin
      .roundRect(-4, 4.2, 12.6, 5.6, 2.8)
      .fill({ color: PALETTE.boots })
      .stroke({ color: PALETTE.outline, width: OUTLINE_CHAR });
    // Sneaker sporty cyan side stripe + toe highlight
    frontShin
      .roundRect(-1.5, 5.6, 6.2, 2, 1)
      .fill({ color: PALETTE.hoodieLight });
    // Bright white chunky rubber sole
    frontShin
      .roundRect(-4.3, 7.9, 13.2, 2.8, 1.4)
      .fill({ color: PALETTE.sneakerSole })
      .stroke({ color: PALETTE.outline, width: 1.8 });
    this.frontShinPivot.addChild(frontShin);
    this.frontShinPivot.position.set(0, 7.2);
    this.frontLegPivot.addChild(this.frontShinPivot);
    this.frontLegPivot.position.set(2.8, TORSO_BASE_Y);
  }

  private buildTorso(): void {
    // --- Tech Backpack (mounted behind torso inside torsoGroup so it moves with breath/lean) ---
    const packG = new Graphics();
    // Main rounded pack silhouette
    packG
      .roundRect(-14.5, -19.5, 10.5, 17.5, 4.2)
      .fill({ color: PALETTE.backpackShade })
      .stroke({ color: PALETTE.outline, width: 2.4 });
    // Flat 2-tone lit top/front face
    packG
      .roundRect(-13.2, -18.2, 6.2, 13.5, 2.8)
      .fill({ color: PALETTE.backpackMain });
    packG
      .roundRect(-12.5, -17.5, 4.2, 4.5, 1.8)
      .fill({ color: PALETTE.backpackHighlight });
    // Side zip tool pouch with amber clasp
    packG
      .roundRect(-13.8, -11, 7.6, 6.2, 2)
      .fill({ color: PALETTE.backpackHighlight })
      .stroke({ color: PALETTE.outline, width: 1.6 });
    packG
      .roundRect(-11.8, -11.6, 3.6, 2.6, 1)
      .fill({ color: PALETTE.power })
      .stroke({ color: PALETTE.outline, width: 1.2 });
    // Tiny green telemetry LED + coiled cyan patch cable loop
    packG
      .circle(-9.8, -4.6, 1.8)
      .fill({ color: PALETTE.ledGreen })
      .stroke({ color: PALETTE.outline, width: 1 });
    packG
      .arc(-14.2, -14.5, 2.5, Math.PI * 0.5, Math.PI * 1.5)
      .stroke({ color: PALETTE.computeBright, width: 1.8 });
    this.backpackGroup.addChild(packG);
    this.torsoGroup.addChild(this.backpackGroup);

    // --- 2-Tone DevOps Tech Hoodie ---
    const torsoG = new Graphics();
    // Hood collar resting behind neck
    torsoG
      .roundRect(-10, -21.8, 16, 6.4, 3.2)
      .fill({ color: PALETTE.hoodieShade })
      .stroke({ color: PALETTE.outline, width: OUTLINE_CHAR });

    // Main chunky hoodie body (flat 2-tone shaded)
    torsoG
      .roundRect(-9.2, -19.5, 19.2, 20.5, 6.2)
      .fill({ color: PALETTE.hoodie })
      .stroke({ color: PALETTE.outline, width: 2.4 });
    // Back/bottom flat shadow band (2nd tone)
    torsoG
      .roundRect(-8.2, -17.5, 6.2, 17, 3)
      .fill({ color: PALETTE.hoodieShade, alpha: 0.92 });
    // Upper chest flat highlight (lit side)
    torsoG
      .roundRect(-1.5, -18, 9.8, 7.5, 3.2)
      .fill({ color: PALETTE.hoodieLight, alpha: 0.45 });

    // Hoodie collar V-trim & drawstrings
    torsoG
      .moveTo(-2, -19)
      .lineTo(2.5, -15.5)
      .lineTo(6.5, -19)
      .stroke({ color: PALETTE.hoodieCuff, width: 1.8 });
    torsoG
      .moveTo(0.8, -16.5)
      .lineTo(0.4, -12.5)
      .moveTo(4.2, -16.5)
      .lineTo(4.6, -12.8)
      .stroke({ color: PALETTE.wallLedCore, width: 1.3 });

    // Minimalist DevOps terminal prompt logo ">_" on chest
    torsoG
      .moveTo(0.2, -11.4)
      .lineTo(3.2, -9.6)
      .lineTo(0.2, -7.8)
      .stroke({ color: PALETTE.wallLedCore, width: 1.7 });
    torsoG
      .moveTo(4.2, -7.8)
      .lineTo(7.4, -7.8)
      .stroke({ color: PALETTE.visor, width: 1.7 });

    // Subtle front kangaroo pocket seam
    torsoG
      .moveTo(-3, -4.6)
      .lineTo(6.8, -4.6)
      .stroke({ color: PALETTE.hoodieCuff, width: 1.4, alpha: 0.8 });

    // Dark utility belt + metallic amber buckle + mini clip
    torsoG
      .roundRect(-9.2, -3.4, 19, 3.8, 1.5)
      .fill({ color: PALETTE.outline });
    torsoG
      .roundRect(-0.5, -4.2, 6, 5.2, 1.5)
      .fill({ color: PALETTE.power })
      .stroke({ color: PALETTE.outline, width: 1.6 });
    torsoG
      .roundRect(1, -2.9, 3, 2.4, 0.8)
      .fill({ color: PALETTE.powerBright });
    this.torsoGroup.addChild(torsoG);

    // --- Swinging Access Accreditation Badge (Lanyard / Hip Clip) ---
    const badgeG = new Graphics();
    // Short lanyard strap clip
    badgeG
      .moveTo(0, 0)
      .lineTo(0, 2.2)
      .stroke({ color: PALETTE.compute, width: 1.8 });
    // White laminated ID card
    badgeG
      .roundRect(-2.7, 2, 5.6, 6.8, 1.3)
      .fill({ color: PALETTE.sneakerSole })
      .stroke({ color: PALETTE.outline, width: 1.4 });
    // Cyan top stripe + tiny ID photo dot
    badgeG.rect(-2, 2.7, 4.2, 1.8).fill({ color: PALETTE.compute });
    badgeG.circle(-0.6, 6.1, 1.1).fill({ color: PALETTE.hoodie });
    badgeG.rect(1, 5.5, 1.4, 1.2).fill({ color: PALETTE.outline, alpha: 0.55 });
    this.badgePivot.addChild(badgeG);
    this.badgePivot.position.set(5.4, -1.2);
    this.torsoGroup.addChild(this.badgePivot);

    // --- Neck Headphones (worn around collar during relaxed coffee break / desk idle) ---
    const neckHpG = new Graphics();
    neckHpG
      .arc(1.2, -18.5, 7.6, 0.15, Math.PI - 0.15)
      .stroke({ color: PALETTE.outline, width: 3.6 });
    neckHpG
      .arc(1.2, -18.5, 7.6, 0.2, Math.PI - 0.2)
      .stroke({ color: PALETTE.headphoneBand, width: 2 });
    // Left resting earcup
    neckHpG
      .roundRect(-8.2, -19.2, 5.2, 6.6, 2.4)
      .fill({ color: PALETTE.headphoneCup })
      .stroke({ color: PALETTE.outline, width: 1.8 });
    neckHpG.circle(-5.6, -15.9, 1.5).fill({ color: PALETTE.compute });
    // Right resting earcup
    neckHpG
      .roundRect(5.2, -18.8, 5.2, 6.4, 2.4)
      .fill({ color: PALETTE.headphoneCup })
      .stroke({ color: PALETTE.outline, width: 1.8 });
    neckHpG.circle(7.8, -15.6, 1.5).fill({ color: PALETTE.compute });
    this.neckHeadphones.addChild(neckHpG);
    this.neckHeadphones.visible = false;
    this.torsoGroup.addChild(this.neckHeadphones);

    this.torsoGroup.position.set(0, TORSO_BASE_Y);
  }

  private buildHead(): void {
    // --- Chunky 2-Tone Cartoon Head Base ---
    const headBaseG = new Graphics();
    // Neck cylinder connecting head to hoodie
    headBaseG
      .roundRect(-3.6, -2.5, 7.4, 5.5, 2.2)
      .fill({ color: PALETTE.skinShade })
      .stroke({ color: PALETTE.outline, width: 1.8 });

    // Back ear
    headBaseG
      .circle(-10.4, -10.2, 3.6)
      .fill({ color: PALETTE.skinShade })
      .stroke({ color: PALETTE.outline, width: 2 });

    // Rounded square-chunky cartoon head (Jetpack Joyride hero silhouette)
    headBaseG
      .roundRect(-11.2, -20, 22.8, 19.6, 8.2)
      .fill({ color: PALETTE.skin })
      .stroke({ color: PALETTE.outline, width: OUTLINE_HEAD });
    // Flat 2-tone side/jaw shadow
    headBaseG
      .roundRect(-9.8, -17.8, 5.8, 15.8, 3.5)
      .fill({ color: PALETTE.skinShade, alpha: 0.75 });
    // Subtle forehead specular highlight
    headBaseG
      .roundRect(1, -18.2, 7.6, 3.4, 1.7)
      .fill({ color: PALETTE.skinHighlight, alpha: 0.55 });
    this.headGroup.addChild(headBaseG);

    // --- Expressive Face Module (shifts subtly to look toward racks!) ---
    // 1. Normal open eyes (white sclera + shiftable pupils)
    const scleraG = new Graphics();
    scleraG
      .ellipse(1.2, -10.5, 3, 3.6)
      .fill({ color: PALETTE.sneakerSole })
      .stroke({ color: PALETTE.outline, width: 1.6 });
    scleraG
      .ellipse(7.8, -10.5, 2.8, 3.5)
      .fill({ color: PALETTE.sneakerSole })
      .stroke({ color: PALETTE.outline, width: 1.6 });
    this.eyesNormal.addChild(scleraG);

    const pupilsG = new Graphics();
    pupilsG.circle(1.9, -10.4, 1.65).fill({ color: PALETTE.outline });
    pupilsG.circle(8.4, -10.4, 1.6).fill({ color: PALETTE.outline });
    // Bright cartoon specular catchlights
    pupilsG.circle(2.4, -11.3, 0.72).fill({ color: 0xffffff });
    pupilsG.circle(8.9, -11.3, 0.7).fill({ color: 0xffffff });
    this.pupilsGroup.addChild(pupilsG);
    this.eyesNormal.addChild(this.pupilsGroup);

    // 2. Blinking closed eyelids
    this.eyesBlink
      .moveTo(-1.4, -10.2)
      .quadraticCurveTo(1.2, -8.5, 3.8, -10.2)
      .moveTo(5.3, -10.2)
      .quadraticCurveTo(7.8, -8.5, 10.2, -10.2)
      .stroke({ color: PALETTE.outline, width: 2.1 });
    this.eyesBlink.visible = false;

    // 3. Happy "^ ^" celebratory eyes + warm cheek blush
    this.eyesHappy
      .moveTo(-1.3, -9.8)
      .quadraticCurveTo(1.2, -13.2, 3.7, -9.8)
      .moveTo(5.3, -9.8)
      .quadraticCurveTo(7.8, -13.2, 10.1, -9.8)
      .stroke({ color: PALETTE.outline, width: 2.2 });
    this.eyesHappy
      .ellipse(-1.4, -6.8, 2.2, 1.3)
      .fill({ color: PALETTE.cheekBlush, alpha: 0.58 });
    this.eyesHappy
      .ellipse(9.4, -6.8, 2, 1.2)
      .fill({ color: PALETTE.cheekBlush, alpha: 0.58 });
    this.eyesHappy.visible = false;

    // 4. Stressed wide eyes with tired under-eye lines (Burnout >= 50)
    this.eyesStressed
      .ellipse(1.2, -10.5, 3.3, 3.9)
      .fill({ color: PALETTE.sneakerSole })
      .stroke({ color: PALETTE.outline, width: 1.7 });
    this.eyesStressed
      .ellipse(7.8, -10.5, 3.1, 3.8)
      .fill({ color: PALETTE.sneakerSole })
      .stroke({ color: PALETTE.outline, width: 1.7 });
    this.eyesStressed.circle(1.8, -10.3, 1.15).fill({ color: PALETTE.outline });
    this.eyesStressed.circle(8.2, -10.3, 1.1).fill({ color: PALETTE.outline });
    // Under-eye fatigue marks
    this.eyesStressed
      .moveTo(-1.2, -6.2)
      .lineTo(2.8, -6.2)
      .moveTo(5.6, -6.2)
      .lineTo(9.4, -6.2)
      .stroke({ color: PALETTE.skinShade, width: 1.5 });
    this.eyesStressed.visible = false;

    // 5. Lockout "X X" exhausted eyes
    this.eyesLockout
      .moveTo(-0.8, -12.3)
      .lineTo(3.2, -8.5)
      .moveTo(3.2, -12.3)
      .lineTo(-0.8, -8.5)
      .moveTo(5.8, -12.3)
      .lineTo(9.6, -8.5)
      .moveTo(9.6, -12.3)
      .lineTo(5.8, -8.5)
      .stroke({ color: PALETTE.outline, width: 2.2 });
    this.eyesLockout.visible = false;

    // Eyebrows (neutral / focused / stressed)
    this.browsNeutral
      .moveTo(-1.2, -15)
      .quadraticCurveTo(1.2, -16, 3.6, -15)
      .moveTo(5.6, -15)
      .quadraticCurveTo(7.8, -16, 10, -15)
      .stroke({ color: PALETTE.hair, width: 1.8 });

    this.browsFocused
      .moveTo(-1.2, -15.6)
      .lineTo(3.8, -13.8)
      .moveTo(5.4, -13.8)
      .lineTo(10.2, -15.6)
      .stroke({ color: PALETTE.outline, width: 2.1 });
    this.browsFocused.visible = false;

    this.browsStressed
      .moveTo(-1.4, -14.2)
      .lineTo(3.4, -16.1)
      .moveTo(5.8, -16.1)
      .lineTo(10.2, -14.2)
      .stroke({ color: PALETTE.outline, width: 2 });
    this.browsStressed.visible = false;

    // Mouths (neutral / focused / happy / stressed / lockout)
    this.mouthNeutral
      .moveTo(1.5, -4.6)
      .quadraticCurveTo(4.6, -2.8, 7.6, -4.8)
      .stroke({ color: PALETTE.outline, width: 1.8 });

    this.mouthFocused
      .moveTo(1.8, -4.4)
      .lineTo(7.2, -4.4)
      .stroke({ color: PALETTE.outline, width: 2 });
    this.mouthFocused.visible = false;

    this.mouthHappy
      .moveTo(1.2, -5.2)
      .lineTo(8.2, -5.2)
      .quadraticCurveTo(4.8, -0.6, 1.2, -5.2)
      .fill({ color: PALETTE.outline })
      .stroke({ color: PALETTE.outline, width: 1.6 });
    this.mouthHappy
      .ellipse(4.8, -3.1, 2, 1.1)
      .fill({ color: PALETTE.cheekBlush });
    this.mouthHappy.visible = false;

    this.mouthStressed
      .moveTo(1.2, -4.2)
      .quadraticCurveTo(2.8, -5.6, 4.4, -4.2)
      .quadraticCurveTo(6, -2.8, 7.6, -4.2)
      .stroke({ color: PALETTE.outline, width: 1.9 });
    this.mouthStressed.visible = false;

    this.mouthLockout
      .ellipse(4.6, -4.1, 2.3, 1.9)
      .fill({ color: PALETTE.outline });
    this.mouthLockout.visible = false;

    this.faceGroup.addChild(
      this.eyesNormal,
      this.eyesBlink,
      this.eyesHappy,
      this.eyesStressed,
      this.eyesLockout,
      this.browsNeutral,
      this.browsFocused,
      this.browsStressed,
      this.mouthNeutral,
      this.mouthFocused,
      this.mouthHappy,
      this.mouthStressed,
      this.mouthLockout,
    );
    this.headGroup.addChild(this.faceGroup);

    // --- Stylized Chunky Swept-Forward Hair (2-Tone) ---
    const hairG = new Graphics();
    hairG
      .poly([
        -12, -12,
        -12.6, -18.5,
        -7.2, -24.2,
        0.8, -24.8,
        8.6, -23.4,
        13.2, -19.2,
        11.2, -15.6,
        6.5, -17.2,
        1.5, -15.6,
        -4.5, -16.8,
        -7.8, -13.2,
        -9.5, -9.8,
      ])
      .fill({ color: PALETTE.hair })
      .stroke({ color: PALETTE.outline, width: OUTLINE_HEAD });
    // Flat 2-tone top hair swoop highlight
    hairG
      .poly([-5.5, -22.2, 1.5, -22.8, 8.2, -21, 5.5, -19, -1.8, -19.8])
      .fill({ color: PALETTE.hairHighlight });
    this.headGroup.addChild(hairG);

    // --- Over-Ear DevOps Headphones (worn on head) ---
    const headHpG = new Graphics();
    // Padded dark headband arcing over hair
    headHpG
      .arc(-0.5, -12.2, 12.6, Math.PI * 1.06, Math.PI * 1.92)
      .stroke({ color: PALETTE.outline, width: 4.8 });
    headHpG
      .arc(-0.5, -12.2, 12.6, Math.PI * 1.09, Math.PI * 1.89)
      .stroke({ color: PALETTE.headphoneBand, width: 2.4 });
    // Top cyan band accent
    headHpG
      .arc(-0.5, -12.2, 12.6, Math.PI * 1.38, Math.PI * 1.62)
      .stroke({ color: PALETTE.compute, width: 2 });
    // Chunky over-ear padded cup (2-tone)
    headHpG
      .roundRect(-14, -14.2, 7.2, 10.4, 3.4)
      .fill({ color: PALETTE.headphoneCup })
      .stroke({ color: PALETTE.outline, width: 2.2 });
    headHpG
      .roundRect(-8.4, -13.2, 2.2, 8.4, 1.1)
      .fill({ color: PALETTE.outline });
    // Glowing cyan earcup ring LED
    headHpG
      .circle(-10.8, -9, 2.2)
      .fill({ color: PALETTE.compute })
      .stroke({ color: PALETTE.outline, width: 1.2 });
    // Sleek boom microphone curving toward mouth
    headHpG
      .moveTo(-9.5, -5.2)
      .quadraticCurveTo(-5, -1.8, 0.2, -3.2)
      .stroke({ color: PALETTE.outline, width: 1.8 });
    headHpG.circle(0.5, -3.2, 1.3).fill({ color: PALETTE.headphoneCup });
    this.headHeadphones.addChild(headHpG);
    this.headGroup.addChild(this.headHeadphones);

    // --- Cartoon Sweat Drops (when Burnout >= 50) ---
    const sweatG = new Graphics();
    // Forehead right sweat teardrop
    sweatG
      .poly([12.2, -20.5, 14.8, -14.8, 12.2, -13.2, 9.6, -14.8])
      .fill({ color: PALETTE.computeBright })
      .stroke({ color: PALETTE.outline, width: 1.4 });
    sweatG.circle(11.6, -15.6, 0.9).fill({ color: 0xffffff });
    // Temple left sweat teardrop
    sweatG
      .poly([-14.8, -16.8, -12.4, -11.6, -14.8, -10.2, -17.2, -11.6])
      .fill({ color: PALETTE.coolingCold })
      .stroke({ color: PALETTE.outline, width: 1.4 });
    this.sweatProp.addChild(sweatG);
    this.sweatProp.visible = false;
    this.headGroup.addChild(this.sweatProp);

    // --- Orbiting 4-Point Cartoon Dizzy Stars (Burnout Lockout) ---
    for (let i = 0; i < 3; i++) {
      const angle = (i * Math.PI * 2) / 3;
      const sx = Math.cos(angle) * 14;
      const sy = -27 + Math.sin(angle) * 4.2;
      const star = new Graphics();
      star
        .poly([
          sx,
          sy - 4.2,
          sx + 1.4,
          sy - 1.4,
          sx + 4.2,
          sy,
          sx + 1.4,
          sy + 1.4,
          sx,
          sy + 4.2,
          sx - 1.4,
          sy + 1.4,
          sx - 4.2,
          sy,
          sx - 1.4,
          sy - 1.4,
        ])
        .fill({ color: PALETTE.gold })
        .stroke({ color: PALETTE.outline, width: 1.3 });
      this.dizzyStars.addChild(star);
    }
    this.dizzyStars.visible = false;
    this.headGroup.addChild(this.dizzyStars);

    this.headGroup.position.set(0.5, HEAD_BASE_Y);
  }

  private buildArmsAndTools(): void {
    // --- Back Arm (shoulder -> elbow -> forearm + hand) ---
    const backUpper = new Graphics();
    backUpper
      .roundRect(-3.5, -1, 7, 8.6, 3.2)
      .fill({ color: PALETTE.hoodieShade })
      .stroke({ color: PALETTE.outline, width: OUTLINE_CHAR });
    this.backArmPivot.addChild(backUpper);

    const backForearm = new Graphics();
    backForearm
      .roundRect(-3.1, -1, 6.2, 7.6, 2.8)
      .fill({ color: PALETTE.hoodieShade })
      .stroke({ color: PALETTE.outline, width: 2 });
    // Hoodie cuff
    backForearm
      .roundRect(-3.2, 4.4, 6.4, 2.4, 1)
      .fill({ color: PALETTE.hoodieCuff })
      .stroke({ color: PALETTE.outline, width: 1.4 });
    // Hand
    backForearm
      .circle(0, 8.2, 3.2)
      .fill({ color: PALETTE.skinShade })
      .stroke({ color: PALETTE.outline, width: 1.8 });
    this.backForearmPivot.addChild(backForearm);
    this.backForearmPivot.position.set(0, 6.6);
    this.backArmPivot.addChild(this.backForearmPivot);
    this.backArmPivot.position.set(-5.8, BACK_ARM_BASE_Y);

    // --- Front Arm (2-tone shoulder -> elbow -> forearm + hand + tools) ---
    const frontUpper = new Graphics();
    frontUpper
      .roundRect(-3.7, -1, 7.4, 8.8, 3.3)
      .fill({ color: PALETTE.hoodie })
      .stroke({ color: PALETTE.outline, width: OUTLINE_CHAR });
    frontUpper
      .roundRect(0.4, 0.2, 2.4, 6.4, 1.2)
      .fill({ color: PALETTE.hoodieLight, alpha: 0.7 });
    this.frontArmPivot.addChild(frontUpper);

    const frontForearm = new Graphics();
    frontForearm
      .roundRect(-3.2, -1, 6.6, 7.6, 2.8)
      .fill({ color: PALETTE.hoodie })
      .stroke({ color: PALETTE.outline, width: 2 });
    frontForearm
      .roundRect(0.3, 0, 2.2, 5.2, 1.1)
      .fill({ color: PALETTE.hoodieLight, alpha: 0.65 });
    // Darker hoodie wrist cuff
    frontForearm
      .roundRect(-3.3, 4.4, 6.8, 2.4, 1)
      .fill({ color: PALETTE.hoodieCuff })
      .stroke({ color: PALETTE.outline, width: 1.4 });
    // Warm 2-tone hand
    frontForearm
      .circle(0, 8.3, 3.4)
      .fill({ color: PALETTE.skin })
      .stroke({ color: PALETTE.outline, width: 1.8 });

    // --- Tool 1: Chunky 2-Tone Adjustable Wrench (clean C-jaw polygon, no bg cutout hack!) ---
    const wrenchG = new Graphics();
    // Rubberized amber grip handle
    wrenchG
      .roundRect(-1.5, 6.5, 9.5, 4.4, 2)
      .fill({ color: PALETTE.power })
      .stroke({ color: PALETTE.outline, width: 1.8 });
    // Metallic wrench shaft
    wrenchG
      .roundRect(6.5, 6.9, 9.5, 3.6, 1.4)
      .fill({ color: PALETTE.wrenchMetal })
      .stroke({ color: PALETTE.outline, width: 1.8 });
    wrenchG.rect(7.2, 8.8, 8.2, 1.4).fill({ color: PALETTE.wrenchShade });
    // Open C-jaw head polygon
    wrenchG
      .poly([
        14.2, 4.2,
        21.2, 3.6,
        23.2, 5.6,
        18.6, 7.4,
        18.6, 10.2,
        23.2, 11.8,
        21.2, 14,
        14.2, 13.4,
      ])
      .fill({ color: PALETTE.wrenchMetal })
      .stroke({ color: PALETTE.outline, width: 1.9 });
    // Metallic glint on upper jaw
    wrenchG
      .moveTo(15.6, 5.5)
      .lineTo(19.8, 5.2)
      .stroke({ color: 0xffffff, width: 1.2 });
    this.wrenchProp.addChild(wrenchG);
    this.wrenchProp.visible = false;

    // --- Tool 2: Chunky 2-Tone DevOps Coffee Mug ---
    const coffeeG = new Graphics();
    // Curved handle
    coffeeG
      .arc(10.2, 8.4, 3.1, -Math.PI * 0.48, Math.PI * 0.48)
      .stroke({ color: PALETTE.outline, width: 3.4 });
    coffeeG
      .arc(10.2, 8.4, 3.1, -Math.PI * 0.45, Math.PI * 0.45)
      .stroke({ color: PALETTE.coffeeCup, width: 1.6 });
    // Ceramic mug body (2-tone)
    coffeeG
      .roundRect(1.2, 3.2, 9.2, 10.2, 2.2)
      .fill({ color: PALETTE.coffeeCup })
      .stroke({ color: PALETTE.outline, width: 1.9 });
    // Right shade tone
    coffeeG
      .roundRect(1.9, 4, 3, 8.6, 1.2)
      .fill({ color: PALETTE.coffeeShade });
    // Vibrant tech band stripe on mug
    coffeeG.rect(2, 7.2, 7.6, 2.8).fill({ color: PALETTE.compute });
    coffeeG.rect(2, 7.2, 3, 2.8).fill({ color: PALETTE.hoodie });
    // Hot coffee rim ellipse
    coffeeG
      .ellipse(5.8, 3.6, 4.1, 1.5)
      .fill({ color: PALETTE.coffeeLiquid })
      .stroke({ color: PALETTE.outline, width: 1.4 });
    this.coffeeProp.addChild(coffeeG);
    this.coffeeProp.visible = false;

    this.frontForearmPivot.addChild(
      this.wrenchProp,
      this.coffeeProp,
      frontForearm,
    );
    this.frontForearmPivot.position.set(0, 6.6);
    this.frontArmPivot.addChild(this.frontForearmPivot);
    this.frontArmPivot.position.set(5.2, FRONT_ARM_BASE_Y);
  }

  private buildLaptopProp(): void {
    const laptopG = new Graphics();
    // Subtle translucent cyan screen light cone illuminating hands
    laptopG
      .poly([14, -27, 23, -38, 6, -34, 8, -24])
      .fill({ color: PALETTE.computeBright, alpha: 0.14 });

    // Laptop aluminum base deck (2-tone)
    laptopG
      .roundRect(7, -25.2, 14.5, 4.2, 1.5)
      .fill({ color: PALETTE.wrenchMetal })
      .stroke({ color: PALETTE.outline, width: 1.9 });
    laptopG.rect(8, -23.1, 12.5, 1.6).fill({ color: PALETTE.wrenchShade });
    // Dark keyboard strip
    laptopG.rect(9, -25, 9.5, 1.4).fill({ color: PALETTE.outline });

    // Tilted open lid chassis (facing the engineer + slightly angled toward viewer)
    laptopG
      .poly([18.4, -24.5, 25.4, -37.2, 22, -38.8, 15.2, -25.5])
      .fill({ color: PALETTE.headphoneCup })
      .stroke({ color: PALETTE.outline, width: 2 });
    // Glowing cyan terminal display inset
    laptopG
      .poly([17.4, -26.2, 23.2, -36.5, 21.1, -37.4, 15.5, -27])
      .fill({ color: PALETTE.visor });

    this.laptopProp.addChild(laptopG);

    // 3 pre-allocated animated terminal code bars on screen
    for (let i = 0; i < 3; i++) {
      const bar = new Graphics();
      const bx = 17.3 + i * 1.4;
      const by = -28.6 - i * 2.8;
      bar
        .moveTo(bx, by)
        .lineTo(bx + 2.4, by - 1.1)
        .stroke({ color: PALETTE.wallLedCore, width: 1.4 });
      this.laptopProp.addChild(bar);
      this.laptopCodeBars.push(bar);
    }

    this.laptopProp.visible = false;
  }

  private buildCarriedBoxProp(): void {
    const boxG = new Graphics();
    // Chunky cardboard hardware parcel held with both arms in front of chest
    boxG
      .roundRect(7, -34, 18.5, 15.5, 2.6)
      .fill({ color: PALETTE.parcelLeft })
      .stroke({ color: PALETTE.outline, width: 2.2 });
    // Bright lit top lid
    boxG
      .poly([7, -34, 12.5, -38.5, 30, -38.5, 25.5, -34])
      .fill({ color: PALETTE.parcelTop })
      .stroke({ color: PALETTE.outline, width: 2 });
    // Shaded right side
    boxG
      .poly([25.5, -34, 30, -38.5, 30, -23.5, 25.5, -18.5])
      .fill({ color: PALETTE.parcelRight })
      .stroke({ color: PALETTE.outline, width: 2 });
    // Tape stripe + cyan hardware shipping tag
    boxG
      .rect(14.2, -34, 4.2, 15.5)
      .fill({ color: PALETTE.parcelTape, alpha: 0.92 });
    boxG
      .roundRect(9.2, -26.5, 6.4, 4.2, 1)
      .fill({ color: PALETTE.sneakerSole })
      .stroke({ color: PALETTE.outline, width: 1.1 });
    boxG.rect(10.2, -25.1, 4.4, 1.4).fill({ color: PALETTE.compute });
    this.carriedBoxProp.addChild(boxG);
    this.carriedBoxProp.visible = false;
  }

  public getDeliveryInstallStatus(): {
    readonly deliveryId: string | null;
    readonly stage: DeliveryInstallStage;
  } {
    if (!this.deliveryState) {
      return { deliveryId: null, stage: 'idle' };
    }
    const stage: DeliveryInstallStage =
      this.deliveryState.stage === 'picking_up'
        ? 'to_door'
        : this.deliveryState.stage;
    return {
      deliveryId: this.deliveryState.deliveryId,
      stage,
    };
  }

  private buildSuccessBadge(): void {
    const g = new Graphics();
    // Soft glowing green outer halo
    g.circle(0, 0, 13.5).fill({ color: PALETTE.ledGreen, alpha: 0.25 });
    // Crisp bright green badge with #0f172a chunky outline
    g.circle(0, 0, 10.5)
      .fill({ color: PALETTE.ledGreen })
      .stroke({ color: PALETTE.outline, width: 2.3 });
    // Bright white checkmark
    g.moveTo(-4.4, 0.3)
      .lineTo(-1.2, 3.7)
      .lineTo(4.8, -3.7)
      .stroke({ color: 0xffffff, width: 2.8 });
    this.successBadge.addChild(g);
    this.successBadge.position.set(0, -68);
    this.successBadge.visible = false;
  }

  /**
   * Sends the DevOps engineer sprinting along isometric aisles to the adjacent tile
   * of a tapped machine or desk to perform a quick work animation with sparks/code & celebration,
   * then invokes onWorkComplete to dispatch the real engine action.
   */
  public commandRepairAt(
    standTile: GridPoint,
    faceTile: GridPoint,
    tool: EngineerTool,
    blockedTiles: ReadonlySet<string>,
    workDurationSec = 0.34,
    onWorkComplete?: () => void,
  ): void {
    this.tapCommand = {
      standTile,
      faceTile,
      tool,
      onWorkComplete,
      workRemaining: workDurationSec,
      arrived: false,
    };
    this.celebrationTimer = 0;
    this.setPathTo(standTile, blockedTiles);
  }

  private setPathTo(
    goal: GridPoint,
    blockedTiles: ReadonlySet<string>,
  ): void {
    const key = `${Math.round(goal.gx)},${Math.round(goal.gy)}`;
    if (this.pathGoalKey === key && this.activePath.length > 0) return;
    this.pathGoalKey = key;
    this.activePath = [
      ...findIsoPath({ gx: this.gx, gy: this.gy }, goal, blockedTiles),
    ];
  }

  private syncScreenTransform(): void {
    const pos = isoToScreen(this.gx, this.gy);
    this.container.position.set(pos.x, pos.y);
    // Depth sorting invariant: zIndex = gx + gy (+0.15 so character cleanly layers in aisles)
    this.container.zIndex = this.gx + this.gy + 0.15;
  }

  private faceTowardsTile(target: GridPoint): void {
    const dScreenX = target.gx - this.gx - (target.gy - this.gy);
    if (Math.abs(dScreenX) > 0.05) {
      this.facing = dScreenX >= 0 ? 1 : -1;
    }
  }

  private triggerCelebration(
    targetTile: GridPoint,
    onEmitFx: (kind: EngineerFxKind, x: number, y: number) => void,
    onRepairComplete: (targetTile: GridPoint) => void,
  ): void {
    this.celebrationTimer = CELEBRATION_DURATION_SEC;
    onRepairComplete(targetTile);
    const pos = isoToScreen(this.gx, this.gy);
    onEmitFx('success', pos.x, pos.y - 46);
  }

  private updateBlink(animDt: number): void {
    if (this.blinkDuration > 0) {
      this.blinkDuration = Math.max(0, this.blinkDuration - animDt);
    } else {
      this.blinkTimer -= animDt;
      if (this.blinkTimer <= 0) {
        this.blinkDuration = 0.13;
        this.blinkCycleIndex = (this.blinkCycleIndex + 1) % 4;
        // Organic deterministic cadence between 2.6s and 4.1s
        const intervals = [3.1, 2.6, 3.8, 4.1];
        this.blinkTimer = intervals[this.blinkCycleIndex];
      }
    }
  }

  private applyExpression(
    expression: FacialExpression,
    gazeX: number,
    gazeY: number,
    headTurnX: number,
  ): void {
    const isBlinking =
      this.blinkDuration > 0 &&
      (expression === 'neutral' || expression === 'focused');

    this.eyesNormal.visible =
      !isBlinking && (expression === 'neutral' || expression === 'focused');
    this.eyesBlink.visible = isBlinking;
    this.eyesHappy.visible = expression === 'happy';
    this.eyesStressed.visible = expression === 'stressed';
    this.eyesLockout.visible = expression === 'lockout';

    this.browsNeutral.visible =
      expression === 'neutral' || expression === 'happy';
    this.browsFocused.visible = expression === 'focused';
    this.browsStressed.visible =
      expression === 'stressed' || expression === 'lockout';

    this.mouthNeutral.visible = expression === 'neutral';
    this.mouthFocused.visible = expression === 'focused';
    this.mouthHappy.visible = expression === 'happy';
    this.mouthStressed.visible = expression === 'stressed';
    this.mouthLockout.visible = expression === 'lockout';

    this.faceGroup.position.set(headTurnX, 0);
    this.pupilsGroup.position.set(gazeX, gazeY);
  }

  private setHeadphonesMode(wornOnHead: boolean): void {
    this.headHeadphones.visible = wornOnHead;
    this.neckHeadphones.visible = !wornOnHead;
  }

  private updateBadgePendulum(targetAngle: number, dt: number): void {
    const blend = Math.min(1, dt * 11);
    this.badgeAngle += (targetAngle - this.badgeAngle) * blend;
    this.badgePivot.rotation = this.badgeAngle;
  }

  public update(params: IsoEngineerUpdateParams): void {
    const {
      dt,
      engineer,
      blockedTiles,
      taskStandTile,
      taskFaceTile,
      taskTool,
      deliveryInstall = null,
      debugAtDesk = false,
      patrolTiles,
      isPaused,
      onEmitFx,
      onRepairComplete,
      onDeliveryStageChange,
    } = params;

    const animDt = isPaused && !debugAtDesk ? dt * 0.25 : dt;
    this.clock += animDt;
    this.dustCooldown = Math.max(0, this.dustCooldown - animDt);
    this.sparkCooldown = Math.max(0, this.sparkCooldown - animDt);
    this.codeCooldown = Math.max(0, this.codeCooldown - animDt);
    this.steamCooldown = Math.max(0, this.steamCooldown - animDt);
    this.updateBlink(animDt);

    const isLockedOut =
      engineer.lockoutRemainingTicks > 0 || engineer.stateId === 'lockout';
    const isStressed = engineer.burnout >= 50 && !isLockedOut;

    // Trigger celebration jump + green checkmark when an engine task completes!
    if (this.wasRunningEngineTask && engineer.activeTask === null) {
      this.wasRunningEngineTask = false;
      const doneTile =
        this.deliveryState?.destFaceTile ?? this.lastEngineTaskFaceTile;
      this.deliveryState = null;
      this.activePath = [];
      this.pathGoalKey = '';
      if (doneTile !== null) {
        this.triggerCelebration(doneTile, onEmitFx, onRepairComplete);
        this.lastEngineTaskFaceTile = null;
      }
    }

    // Reset default prop visibility
    this.wrenchProp.visible = false;
    this.laptopProp.visible = false;
    this.coffeeProp.visible = false;
    this.carriedBoxProp.visible = false;
    this.sweatProp.visible = isStressed;
    this.dizzyStars.visible = isLockedOut;
    this.successBadge.visible = false;
    this.rig.scale.set(this.facing, 1);
    this.torsoGroup.scale.set(1, 1);

    if (isStressed) {
      const rate = engineer.burnout >= 80 ? 8.5 : 5.2;
      const drip = (this.clock * rate) % Math.PI;
      const dropY = Math.sin(drip) * 4.5;
      this.sweatProp.position.y = dropY;
      this.sweatProp.alpha = 0.55 + Math.sin(drip) * 0.45;
    }

    // 1. Priority 1: Burnout lockout
    if (isLockedOut) {
      this.tapCommand = null;
      this.deliveryState = null;
      this.activePath = [];
      this.celebrationTimer = 0;
      this.applyLockoutPose(animDt);
      this.syncScreenTransform();
      return;
    }

    // 1b. Priority 1b: Active Debug Terminal session -> sprint to DevOps Desk and type rapidly
    if (debugAtDesk) {
      this.tapCommand = null;
      this.celebrationTimer = 0;
      const distToDesk = Math.hypot(
        this.gx - DESK_STAND_TILE.gx,
        this.gy - DESK_STAND_TILE.gy,
      );
      let arrived = distToDesk <= WAYPOINT_EPSILON;
      if (!arrived) {
        this.setPathTo(DESK_STAND_TILE, blockedTiles);
        arrived = this.stepAlongPath(
          SPRINT_TILES_PER_SEC * 1.45,
          dt,
          true,
          isStressed,
          onEmitFx,
          false,
        );
      }
      if (arrived) {
        this.gx = DESK_STAND_TILE.gx;
        this.gy = DESK_STAND_TILE.gy;
        this.faceTowardsTile(DESK_TILE);
        this.applyWorkingPose('laptop', DESK_TILE, isStressed, animDt, onEmitFx);
      }
      this.syncScreenTransform();
      return;
    }

    // 2a. Priority 2a: Delivery installation choreography
    // (walk to door -> pick up box with both arms -> carry across grid -> drop & wrench install)
    if (engineer.activeTask !== null && deliveryInstall !== null) {
      this.tapCommand = null;
      this.celebrationTimer = 0;
      this.wasRunningEngineTask = true;
      this.lastEngineTaskFaceTile = deliveryInstall.destFaceTile;

      if (
        this.deliveryState === null ||
        this.deliveryState.deliveryId !== deliveryInstall.deliveryId
      ) {
        this.deliveryState = {
          deliveryId: deliveryInstall.deliveryId,
          stage: 'to_door',
          pickupTimer: 0,
          destFaceTile: deliveryInstall.destFaceTile,
        };
        this.pathGoalKey = '';
        this.activePath = [];
      } else {
        this.deliveryState.destFaceTile = deliveryInstall.destFaceTile;
      }

      const dState = this.deliveryState;
      const speedBoost =
        deliveryInstall.speedMultiplier >= 4
          ? 2.25
          : deliveryInstall.speedMultiplier >= 2
            ? 1.45
            : 1.05;
      const moveDt = isPaused ? 0 : dt;

      if (dState.stage === 'to_door') {
        this.setPathTo(deliveryInstall.pickupStandTile, blockedTiles);
        const reachedDoor = this.stepAlongPath(
          SPRINT_TILES_PER_SEC * speedBoost,
          moveDt,
          true,
          isStressed,
          onEmitFx,
          false,
        );
        if (reachedDoor) {
          dState.stage = 'picking_up';
          dState.pickupTimer = 0;
          this.activePath = [];
          this.pathGoalKey = '';
        }
      } else if (dState.stage === 'picking_up') {
        this.faceTowardsTile(deliveryInstall.pickupFaceTile);
        dState.pickupTimer += moveDt * speedBoost;
        const bend = Math.sin(Math.min(1, dState.pickupTimer / 0.14) * Math.PI);
        this.rig.scale.set(this.facing, 1);
        this.rig.position.y = bend * 3.5;
        this.rig.rotation = bend * 0.14;
        this.frontArmPivot.position.y = FRONT_ARM_BASE_Y;
        this.backArmPivot.position.y = BACK_ARM_BASE_Y;
        this.frontArmPivot.rotation = -0.65;
        this.frontForearmPivot.rotation = -0.35;
        this.backArmPivot.rotation = -0.75;
        this.backForearmPivot.rotation = -0.35;
        this.setHeadphonesMode(true);
        this.applyExpression(isStressed ? 'stressed' : 'focused', 0.6, 0.5, 0.3);

        if (dState.pickupTimer >= 0.14) {
          dState.stage = 'carrying';
          this.pathGoalKey = '';
          this.activePath = [];
          onDeliveryStageChange?.(dState.deliveryId, 'picked_up');
        }
      } else if (dState.stage === 'carrying') {
        this.setPathTo(deliveryInstall.destStandTile, blockedTiles);
        const reachedDest = this.stepAlongPath(
          SPRINT_TILES_PER_SEC * 0.92 * speedBoost,
          moveDt,
          true,
          isStressed,
          onEmitFx,
          true,
        );
        if (reachedDest) {
          dState.stage = 'installing';
          this.activePath = [];
          this.pathGoalKey = '';
          onDeliveryStageChange?.(dState.deliveryId, 'placed_at_dest');
        }
      } else {
        // Installing at destination: wrench animation with sparks until installTicks finishes!
        this.faceTowardsTile(deliveryInstall.destFaceTile);
        this.applyWorkingPose(
          'wrench',
          deliveryInstall.destFaceTile,
          isStressed,
          animDt,
          onEmitFx,
        );
      }

      this.syncScreenTransform();
      return;
    }

    // Clear stale delivery state if no delivery task is active
    if (this.deliveryState !== null) {
      this.deliveryState = null;
    }

    // 2b. Priority 2b: Engine active task (repair / clean logs / reboot / firewall / coffee)
    if (engineer.activeTask !== null && taskTool !== null && taskStandTile) {
      this.tapCommand = null;
      this.celebrationTimer = 0;
      this.wasRunningEngineTask = taskTool !== 'coffee';
      this.lastEngineTaskFaceTile = taskFaceTile ?? taskStandTile;

      this.setPathTo(taskStandTile, blockedTiles);
      const arrived = this.stepAlongPath(
        SPRINT_TILES_PER_SEC,
        isPaused ? 0 : dt,
        true,
        isStressed,
        onEmitFx,
        false,
      );

      if (arrived) {
        const targetTile = taskFaceTile ?? DESK_TILE;
        this.faceTowardsTile(targetTile);
        this.applyWorkingPose(taskTool, targetTile, isStressed, animDt, onEmitFx);
      }
      this.syncScreenTransform();
      return;
    }

    // 3. Priority 3: Player tapped a machine or desk -> sprint, quick work with sparks/code,
    // celebration, then trigger the real engine action via onWorkComplete.
    if (this.tapCommand !== null) {
      const cmd = this.tapCommand;
      if (!cmd.arrived) {
        this.setPathTo(cmd.standTile, blockedTiles);
        const reached = this.stepAlongPath(
          SPRINT_TILES_PER_SEC,
          dt,
          true,
          isStressed,
          onEmitFx,
          false,
        );
        if (reached) {
          cmd.arrived = true;
        }
      } else {
        cmd.workRemaining -= dt;
        this.faceTowardsTile(cmd.faceTile);
        this.applyWorkingPose(cmd.tool, cmd.faceTile, isStressed, animDt, onEmitFx);
        if (cmd.workRemaining <= 0) {
          const callback = cmd.onWorkComplete;
          const faceTile = cmd.faceTile;
          // Celebration jump + success FX (floating text from the engine replaces the checkmark)
          this.celebrationTimer = CELEBRATION_DURATION_SEC;
          const pos = isoToScreen(this.gx, this.gy);
          onEmitFx('success', pos.x, pos.y - 46);
          this.tapCommand = null;
          this.activePath = [];
          this.pathGoalKey = '';
          if (callback) {
            callback();
          } else {
            onRepairComplete(faceTile);
          }
        }
      }
      this.syncScreenTransform();
      return;
    }

    // 4. Priority 4: Post-task celebration jump & bright green check feedback
    if (this.celebrationTimer > 0) {
      this.celebrationTimer = Math.max(0, this.celebrationTimer - animDt);
      this.applyCelebrationPose(animDt);
      this.syncScreenTransform();
      return;
    }

    // 5. Priority 5: Idle patrol between DevOps desk and installed equipment aisles
    if (patrolTiles.length > 0 && !isPaused) {
      const safeIndex = this.patrolIndex % patrolTiles.length;
      const targetTile = patrolTiles[safeIndex];
      this.setPathTo(targetTile, blockedTiles);

      const arrived = this.stepAlongPath(
        WALK_TILES_PER_SEC,
        dt,
        false,
        isStressed,
        onEmitFx,
        false,
      );
      if (arrived) {
        this.patrolPauseRemaining -= dt;
        const isAtDesk =
          Math.hypot(
            this.gx - DESK_STAND_TILE.gx,
            this.gy - DESK_STAND_TILE.gy,
          ) < 0.35;
        if (isAtDesk) {
          this.faceTowardsTile(DESK_TILE);
        }
        this.applyIdlePose(isAtDesk, isStressed, animDt, onEmitFx);
        if (this.patrolPauseRemaining <= 0) {
          this.patrolIndex = (safeIndex + 1) % patrolTiles.length;
          this.patrolPauseRemaining = 1.6 + (this.patrolIndex % 3) * 0.55;
          this.pathGoalKey = '';
        }
      }
    } else {
      const isAtDesk =
        Math.hypot(
          this.gx - DESK_STAND_TILE.gx,
          this.gy - DESK_STAND_TILE.gy,
        ) < 0.35;
      this.applyIdlePose(isAtDesk, isStressed, animDt, onEmitFx);
    }

    this.syncScreenTransform();
  }

  private stepAlongPath(
    tilesPerSec: number,
    dt: number,
    isSprinting: boolean,
    isStressed: boolean,
    onEmitFx: (kind: EngineerFxKind, x: number, y: number) => void,
    carryingBox = false,
  ): boolean {
    if (this.activePath.length === 0) {
      if (carryingBox) {
        this.carriedBoxProp.visible = true;
      }
      return true;
    }

    const next = this.activePath[0];
    const dgx = next.gx - this.gx;
    const dgy = next.gy - this.gy;
    const dist = Math.hypot(dgx, dgy);

    if (dist <= WAYPOINT_EPSILON) {
      this.gx = next.gx;
      this.gy = next.gy;
      this.activePath.shift();
      if (carryingBox) {
        this.carriedBoxProp.visible = true;
      }
      return this.activePath.length === 0;
    }

    if (dt <= 0) {
      if (carryingBox) {
        this.carriedBoxProp.visible = true;
        this.rig.scale.set(this.facing, 1);
        this.frontArmPivot.position.y = FRONT_ARM_BASE_Y;
        this.backArmPivot.position.y = BACK_ARM_BASE_Y;
        this.frontArmPivot.rotation = -0.68;
        this.frontForearmPivot.rotation = -0.78;
        this.backArmPivot.rotation = -0.82;
        this.backForearmPivot.rotation = -0.74;
        this.carriedBoxProp.position.y = 0;
      } else {
        this.applyIdlePose(false, isStressed, 0, onEmitFx);
      }
      return false;
    }

    const step = Math.min(dist, tilesPerSec * dt);
    this.gx += (dgx / dist) * step;
    this.gy += (dgy / dist) * step;

    // Flip horizontally based on isometric screen velocity
    const dScreenX = dgx - dgy;
    if (Math.abs(dScreenX) > 0.01) {
      this.facing = dScreenX >= 0 ? 1 : -1;
    }

    // Advance stride phase strictly proportional to actual isometric distance traveled
    this.walkPhase += step * STRIDE_RAD_PER_TILE;
    const actualSpeed = step / dt;
    const speedNorm = Math.min(1, actualSpeed / SPRINT_TILES_PER_SEC);
    const sprintBlend = isSprinting ? Math.max(0.7, speedNorm) : speedNorm * 0.55;

    const swing = Math.sin(this.walkPhase);
    const swingCos = Math.cos(this.walkPhase);
    const bounce = Math.abs(swingCos);

    // Subtle squash on foot strike, stretch at stride apex
    const squashX = 1 + (1 - bounce) * (0.04 + sprintBlend * 0.04);
    const stretchY = 1 - (1 - bounce) * (0.04 + sprintBlend * 0.04);

    this.rig.scale.set(this.facing * squashX, stretchY);
    this.rig.rotation = carryingBox ? 0.03 : 0.04 + sprintBlend * 0.11;
    this.rig.position.y = -bounce * (carryingBox ? 2.6 : 2.4 + sprintBlend * 3.4);

    // Articulated leg hip + knee cycle (negative rotation swings limb forward in +x)
    const legAmp = carryingBox ? 0.58 : 0.42 + sprintBlend * 0.44;
    this.frontLegPivot.rotation = -swing * legAmp;
    this.backLegPivot.rotation = swing * legAmp;

    // Trailing knee bends backward (+rotation) as the foot lifts off the floor
    const frontKneeLift = Math.max(0, swing * 0.65 + (1 - bounce) * 0.25);
    const backKneeLift = Math.max(0, -swing * 0.65 + (1 - bounce) * 0.25);
    this.frontShinPivot.rotation = frontKneeLift * (0.45 + sprintBlend * 0.45);
    this.backShinPivot.rotation = backKneeLift * (0.45 + sprintBlend * 0.45);

    this.frontArmPivot.position.y = FRONT_ARM_BASE_Y;
    this.backArmPivot.position.y = BACK_ARM_BASE_Y;

    if (carryingBox) {
      // Both arms bent forward firmly cradling the hardware delivery box
      this.carriedBoxProp.visible = true;
      this.carriedBoxProp.position.y = -bounce * 1.4;
      this.frontArmPivot.rotation = -0.68 + bounce * 0.04;
      this.frontForearmPivot.rotation = -0.78;
      this.backArmPivot.rotation = -0.82 + bounce * 0.04;
      this.backForearmPivot.rotation = -0.74;
    } else {
      // Counter-swinging arms with natural elbow bend
      const armAmp = 0.36 + sprintBlend * 0.48;
      this.frontArmPivot.rotation = swing * armAmp;
      this.backArmPivot.rotation = -swing * armAmp;
      this.frontForearmPivot.rotation =
        -0.28 - Math.max(0, -swing) * 0.38 - sprintBlend * 0.42;
      this.backForearmPivot.rotation =
        -0.28 - Math.max(0, swing) * 0.38 - sprintBlend * 0.42;
    }

    // Stabilized head counter-lean & lively bounce
    this.torsoGroup.position.y = TORSO_BASE_Y;
    this.torsoGroup.rotation = swingCos * 0.03;
    this.headGroup.rotation = carryingBox
      ? -0.05 + swingCos * 0.02
      : -sprintBlend * 0.09 + swingCos * 0.025;
    this.headGroup.position.y = HEAD_BASE_Y - bounce * 1.1;

    // Wear headphones while actively patrolling/sprinting/carrying
    this.setHeadphonesMode(true);
    this.applyExpression(
      isStressed ? 'stressed' : isSprinting || carryingBox ? 'focused' : 'neutral',
      0.7,
      carryingBox ? 0.25 : 0,
      0.3,
    );

    // Dynamic ID badge pendulum lag & ground shadow scale
    this.updateBadgePendulum(-0.18 - sprintBlend * 0.25 + swing * 0.24, dt);
    this.shadow.scale.set(1 - bounce * 0.17, 1 - bounce * 0.12);

    if (isSprinting && !carryingBox && this.dustCooldown <= 0) {
      this.dustCooldown = 0.15;
      const worldPos = isoToScreen(this.gx, this.gy);
      onEmitFx('dust', worldPos.x - this.facing * 9, worldPos.y - 1);
    }

    return false;
  }

  private applyIdlePose(
    isAtDesk: boolean,
    isStressed: boolean,
    animDt: number,
    onEmitFx: (kind: EngineerFxKind, x: number, y: number) => void,
  ): void {
    const breath = Math.sin(this.clock * 2.5);
    const lookWave = Math.sin(this.clock * 0.85);
    // Subtle glance toward nearby racks (or gentle scan left/right)
    const subtleLookX = lookWave * 1.15;
    const pupilGazeX = lookWave * 1.1;

    this.rig.scale.set(this.facing, 1);
    this.rig.rotation = 0;
    this.rig.position.y = 0;

    // Gentle breathing expansion in torso & shoulders
    this.torsoGroup.position.y = TORSO_BASE_Y + breath * 0.75;
    this.torsoGroup.scale.set(1 - breath * 0.012, 1 + breath * 0.024);
    this.torsoGroup.rotation = 0;

    this.frontLegPivot.rotation = -0.04;
    this.backLegPivot.rotation = 0.05;
    this.frontShinPivot.rotation = 0.04;
    this.backShinPivot.rotation = 0.04;

    this.headGroup.position.y = HEAD_BASE_Y + breath * 1.05;
    this.headGroup.rotation = lookWave * 0.065;
    this.shadow.scale.set(1, 1);

    // Relaxed coffee sipping when idling by the DevOps desk (and not stressed)
    if (isAtDesk && !isStressed) {
      this.coffeeProp.visible = true;
      this.setHeadphonesMode(false); // Headphones resting casually around neck at desk!
      const sipWave = Math.max(0, Math.sin(this.clock * 1.7 - 0.6));
      const isSipping = sipWave > 0.55;

      this.frontArmPivot.position.y = FRONT_ARM_BASE_Y + breath * 0.7;
      this.backArmPivot.position.y = BACK_ARM_BASE_Y + breath * 0.7;
      this.frontArmPivot.rotation = -0.25 - sipWave * 0.25;
      this.frontForearmPivot.rotation = -0.85 - sipWave * 0.52;
      this.backArmPivot.rotation = 0.08 + breath * 0.04;
      this.backForearmPivot.rotation = -0.18;
      this.headGroup.rotation = -0.04 + sipWave * 0.1;

      this.applyExpression(
        isSipping ? 'happy' : 'neutral',
        pupilGazeX * 0.4,
        isSipping ? 0.3 : 0,
        0.2,
      );
      this.updateBadgePendulum(breath * 0.05, animDt || 0.016);

      if (this.steamCooldown <= 0) {
        this.steamCooldown = 0.52;
        const pos = isoToScreen(this.gx, this.gy);
        onEmitFx('steam', pos.x + this.facing * 11, pos.y - 31);
      }
      return;
    }

    // Standard alert idle near racks: breathing, blinking, subtly scanning racks
    this.setHeadphonesMode(true);
    this.frontArmPivot.position.y = FRONT_ARM_BASE_Y + breath * 0.75;
    this.backArmPivot.position.y = BACK_ARM_BASE_Y + breath * 0.75;
    this.frontArmPivot.rotation = 0.05 + breath * 0.045;
    this.frontForearmPivot.rotation = -0.22 - breath * 0.04;
    this.backArmPivot.rotation = -0.06 - breath * 0.045;
    this.backForearmPivot.rotation = -0.18;

    this.applyExpression(
      isStressed ? 'stressed' : 'neutral',
      pupilGazeX,
      -0.2,
      subtleLookX,
    );
    this.updateBadgePendulum(breath * 0.06, animDt || 0.016);
  }

  private applyWorkingPose(
    tool: EngineerTool,
    targetTile: GridPoint,
    isStressed: boolean,
    animDt: number,
    onEmitFx: (kind: EngineerFxKind, x: number, y: number) => void,
  ): void {
    const engineerPos = isoToScreen(this.gx, this.gy);
    const targetPos = isoToScreen(targetTile.gx, targetTile.gy);
    // Emit sparks & 0/1 particles directly from the equipment being worked on
    const equipFxX = engineerPos.x + (targetPos.x - engineerPos.x) * 0.65;
    const equipFxY = engineerPos.y + (targetPos.y - engineerPos.y) * 0.65 - 32;

    this.rig.scale.set(this.facing, 1);
    this.rig.position.y = 0;
    this.torsoGroup.position.y = TORSO_BASE_Y;
    this.torsoGroup.scale.set(1, 1);
    this.frontLegPivot.rotation = -0.14;
    this.backLegPivot.rotation = 0.14;
    this.frontShinPivot.rotation = 0.12;
    this.backShinPivot.rotation = 0.1;
    this.shadow.scale.set(1.06, 1);

    if (tool === 'wrench') {
      this.wrenchProp.visible = true;
      this.setHeadphonesMode(true);
      const swing = Math.sin(this.clock * 15.5);
      const impact = Math.max(0, swing);

      this.rig.rotation = 0.07 + swing * 0.045;
      this.torsoGroup.rotation = swing * 0.04;
      this.frontArmPivot.position.y = FRONT_ARM_BASE_Y;
      this.backArmPivot.position.y = BACK_ARM_BASE_Y;
      this.frontArmPivot.rotation = -0.92 + swing * 0.52;
      this.frontForearmPivot.rotation = -0.58 + swing * 0.44;
      this.backArmPivot.rotation = -0.42 - swing * 0.12;
      this.backForearmPivot.rotation = -0.52;
      this.headGroup.rotation = -0.05 + swing * 0.06;
      this.headGroup.position.y = HEAD_BASE_Y + impact * 0.8;

      this.applyExpression(
        isStressed ? 'stressed' : 'focused',
        0.9,
        0.2,
        0.5,
      );
      this.updateBadgePendulum(-0.12 - swing * 0.22, animDt || 0.016);

      if (swing > 0.78 && this.sparkCooldown <= 0) {
        this.sparkCooldown = 0.19;
        onEmitFx('spark', equipFxX, equipFxY);
      }
    } else if (tool === 'laptop') {
      this.laptopProp.visible = true;
      this.setHeadphonesMode(true);
      const tap = Math.sin(this.clock * 26);

      this.rig.rotation = 0.04;
      this.torsoGroup.rotation = 0.02;
      this.frontArmPivot.position.y = FRONT_ARM_BASE_Y;
      this.backArmPivot.position.y = BACK_ARM_BASE_Y;
      // Both forearms rapidly typing over the open laptop keyboard
      this.frontArmPivot.rotation = -0.44 + tap * 0.08;
      this.frontForearmPivot.rotation = -0.94 + tap * 0.24;
      this.backArmPivot.rotation = -0.46 - tap * 0.08;
      this.backForearmPivot.rotation = -0.92 - tap * 0.24;
      this.headGroup.rotation = 0.14 + Math.abs(tap) * 0.02;
      this.headGroup.position.y = HEAD_BASE_Y + 0.5 + Math.abs(tap) * 0.5;

      // Animate scrolling code bars on laptop screen
      for (let i = 0; i < this.laptopCodeBars.length; i++) {
        const wave = Math.sin(this.clock * 14 + i * 2.1);
        this.laptopCodeBars[i].alpha = wave > -0.2 ? 0.95 : 0.28;
      }

      this.applyExpression(
        isStressed ? 'stressed' : 'focused',
        0.8,
        0.9,
        0.5,
      );
      this.updateBadgePendulum(-0.06 + tap * 0.04, animDt || 0.016);

      if (this.codeCooldown <= 0) {
        this.codeCooldown = 0.28;
        onEmitFx('code', equipFxX, equipFxY);
      }
    } else {
      // Micro-break coffee sipping at desk
      this.coffeeProp.visible = true;
      this.setHeadphonesMode(false);
      const sip = Math.sin(this.clock * 2.3);
      const sipLift = Math.max(0, sip);

      this.rig.rotation = -0.04;
      this.torsoGroup.rotation = 0;
      this.frontArmPivot.position.y = FRONT_ARM_BASE_Y;
      this.backArmPivot.position.y = BACK_ARM_BASE_Y;
      this.frontArmPivot.rotation = -0.28 - sipLift * 0.28;
      this.frontForearmPivot.rotation = -0.88 - sipLift * 0.55;
      this.backArmPivot.rotation = 0.1;
      this.backForearmPivot.rotation = -0.2;
      this.headGroup.rotation = -0.05 + sipLift * 0.11;
      this.headGroup.position.y = HEAD_BASE_Y + sip * 0.7;

      this.applyExpression('happy', 0.2, 0.2, 0.2);
      this.updateBadgePendulum(sip * 0.06, animDt || 0.016);

      if (this.steamCooldown <= 0) {
        this.steamCooldown = 0.34;
        onEmitFx('steam', engineerPos.x + this.facing * 11, engineerPos.y - 33);
      }
    }
  }

  private applyCelebrationPose(animDt: number): void {
    const u = 1 - this.celebrationTimer / CELEBRATION_DURATION_SEC;
    // Crisp cartoon victory hop arc with squash-and-stretch takeoff & landing
    let hopY = 0;
    let sx = 1;
    let sy = 1;

    if (u < 0.14) {
      // Anticipation squash
      const p = u / 0.14;
      sx = 1 + p * 0.14;
      sy = 1 - p * 0.14;
    } else if (u < 0.74) {
      // Airborne joy jump
      const airU = (u - 0.14) / 0.6;
      const arc = Math.sin(airU * Math.PI);
      hopY = -arc * 15;
      sx = 1 - arc * 0.08;
      sy = 1 + arc * 0.09;
    } else {
      // Soft cartoon landing settle
      const landU = (u - 0.74) / 0.26;
      const settle = Math.sin(landU * Math.PI);
      sx = 1 + settle * 0.12;
      sy = 1 - settle * 0.11;
    }

    this.rig.scale.set(this.facing * sx, sy);
    this.rig.rotation = 0;
    this.rig.position.y = hopY;
    this.torsoGroup.position.y = TORSO_BASE_Y;
    this.torsoGroup.rotation = 0;

    const airRatio = Math.min(1, -hopY / 15);
    this.frontLegPivot.rotation = -0.22 * airRatio;
    this.backLegPivot.rotation = 0.24 * airRatio;
    this.frontShinPivot.rotation = 0.45 * airRatio;
    this.backShinPivot.rotation = 0.48 * airRatio;

    // Victory arms raised happily!
    this.frontArmPivot.position.y = FRONT_ARM_BASE_Y;
    this.backArmPivot.position.y = BACK_ARM_BASE_Y;
    this.frontArmPivot.rotation = -2.35 + (1 - airRatio) * 0.35;
    this.frontForearmPivot.rotation = -0.25;
    this.backArmPivot.rotation = -2.2 + (1 - airRatio) * 0.35;
    this.backForearmPivot.rotation = -0.25;

    this.headGroup.position.y = HEAD_BASE_Y - airRatio * 1.4;
    this.headGroup.rotation = -0.08 * airRatio;

    this.setHeadphonesMode(true);
    this.applyExpression('happy', 0, -0.4, 0.3);
    this.updateBadgePendulum(-0.35 * airRatio, animDt || 0.016);
    this.shadow.scale.set(1 - airRatio * 0.32, 1 - airRatio * 0.28);

    // Pop bright green check badge cleanly above head
    this.successBadge.visible = true;
    const badgePop = u < 0.22 ? 0.35 + (u / 0.22) * 0.78 : 1.13 - ((u - 0.22) / 0.78) * 0.18;
    this.successBadge.scale.set(badgePop);
    this.successBadge.position.set(0, -68 + hopY * 0.55 - u * 10);
    this.successBadge.alpha = u > 0.72 ? Math.max(0, 1 - (u - 0.72) / 0.28) : 1;
  }

  private applyLockoutPose(animDt: number): void {
    const slumpBreath = Math.sin(this.clock * 3.4);
    this.rig.scale.set(this.facing, 1);
    this.rig.position.y = 8;
    this.rig.rotation = 0.32;
    this.torsoGroup.position.y = TORSO_BASE_Y;
    this.torsoGroup.rotation = 0.06;

    this.frontLegPivot.rotation = -0.82;
    this.backLegPivot.rotation = -0.62;
    this.frontShinPivot.rotation = 0.55;
    this.backShinPivot.rotation = 0.45;

    this.frontArmPivot.position.y = FRONT_ARM_BASE_Y;
    this.backArmPivot.position.y = BACK_ARM_BASE_Y;
    this.frontArmPivot.rotation = 0.42;
    this.frontForearmPivot.rotation = -0.1;
    this.backArmPivot.rotation = 0.32;
    this.backForearmPivot.rotation = -0.1;

    this.headGroup.rotation = 0.26 + slumpBreath * 0.08;
    this.headGroup.position.y = HEAD_BASE_Y + 2 + slumpBreath * 1.1;
    this.dizzyStars.rotation = this.clock * 3.1;
    this.shadow.scale.set(1.24, 1);

    this.setHeadphonesMode(true);
    this.applyExpression('lockout', 0, 0, 0);
    this.updateBadgePendulum(0.28, animDt || 0.016);
  }
}
