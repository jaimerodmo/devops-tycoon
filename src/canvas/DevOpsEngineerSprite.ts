import { Container, Sprite } from 'pixi.js';
import type { Texture } from 'pixi.js';
import type { EngineerState } from '../engine/index.ts';
import {
  DESK_SEAT_TILE,
  DESK_STAND_TILE,
  DESK_TILE,
  findIsoPath,
  isoToScreen,
} from './isoMath.ts';
import type { GridPoint, RoomLayout } from './isoMath.ts';
import {
  CHARACTER_ANCHOR_X,
  CHARACTER_ANCHOR_Y,
  getCharacterSpriteId,
  type CharacterDirection,
  type CharacterPersonaId,
  type CharacterPose,
  type PixelAtlas,
} from './pixelArt/index.ts';

export type EngineerTool = 'wrench' | 'laptop' | 'coffee';
export type EngineerFxKind = 'dust' | 'spark' | 'steam' | 'code' | 'success';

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
  readonly roomLayout?: RoomLayout;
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
const SPRINT_TILES_PER_SEC = 5.2;
const WAYPOINT_EPSILON = 0.06;
const CELEBRATION_DURATION_SEC = 0.72;

export interface IsoFacingResult {
  readonly facingX: 1 | -1;
  readonly facingBack: boolean;
}

/**
 * Resolves isometric 4-direction character orientation from movement/look vector.
 * Moving or facing toward the back walls (dx + dy < -0.001) activates back-3/4 view.
 */
export function resolveIsoFacing(from: GridPoint, to: GridPoint): IsoFacingResult {
  const dx = to.gx - from.gx;
  const dy = to.gy - from.gy;
  const fromScreen = isoToScreen(from.gx, from.gy);
  const toScreen = isoToScreen(to.gx, to.gy);
  const dScreenX = toScreen.x - fromScreen.x;
  const facingX: 1 | -1 = dScreenX >= 0 ? 1 : -1;
  const facingBack = dx + dy < -0.001;
  return { facingX, facingBack };
}

function toCharacterDirection(res: IsoFacingResult): CharacterDirection {
  if (res.facingBack) {
    return res.facingX === 1 ? 'ne' : 'nw';
  }
  return res.facingX === 1 ? 'se' : 'sw';
}

export interface DevOpsEngineerStyleOptions {
  readonly hoodieColor?: number;
  readonly hoodieLightColor?: number;
  readonly accentColor?: number;
  readonly personaId?: CharacterPersonaId;
  readonly atlas?: PixelAtlas;
}

/**
 * Pixel-Art HD 4-direction DevOps Engineer & Crew character sprite (Visual Refactor v3.0 — Phase 3).
 *
 * Replaces the legacy articulated vector rig entirely with pre-baked nearest-neighbor
 * sprite frames from `characterBakery.ts` + diegetic `bubble:check` confirmation from `vfxBakery.ts`.
 * Strictly ZERO per-frame allocations inside `update()`.
 */
export class DevOpsEngineerSprite {
  public readonly container = new Container();
  private readonly personaId: CharacterPersonaId;
  private readonly atlas: PixelAtlas | null;

  private readonly shadowSprite = new Sprite();
  private readonly bodySprite = new Sprite();
  private readonly successSprite = new Sprite();

  private gx: number = DESK_STAND_TILE.gx;
  private gy: number = DESK_STAND_TILE.gy;
  private activeRoomLayout?: RoomLayout;
  private dir: CharacterDirection = 'se';
  private lastTexId = '';

  private clock = 0;
  private walkPhase = 0;
  private celebrationTimer = 0;

  private activePath: GridPoint[] = [];
  private pathGoalKey = '';
  private patrolIndex = 0;
  private patrolPauseRemaining = 1.4;

  private tapCommand: {
    readonly standTile: GridPoint;
    readonly faceTile: GridPoint;
    readonly tool: EngineerTool;
    readonly onWorkComplete?: () => void;
    workRemaining: number;
    arrived: boolean;
  } | null = null;

  private deliveryState: {
    readonly deliveryId: string;
    stage: 'to_door' | 'picking_up' | 'carrying' | 'installing';
    pickupTimer: number;
    destFaceTile: GridPoint;
  } | null = null;

  private lastEngineTaskFaceTile: GridPoint | null = null;
  private wasRunningEngineTask = false;

  // Deterministic dev-only visual showcase pose lock
  private showcaseOverride: {
    readonly gx: number;
    readonly gy: number;
    readonly dir: CharacterDirection;
    readonly pose: CharacterPose;
    readonly zIndexOverride?: number;
  } | null = null;

  private dustCooldown = 0;
  private sparkCooldown = 0;
  private codeCooldown = 0;
  private steamCooldown = 0;

  constructor(style: DevOpsEngineerStyleOptions = {}) {
    this.personaId = style.personaId ?? 'engineer';
    this.atlas = style.atlas ?? null;

    this.shadowSprite.anchor.set(0.5, 0.5);
    this.shadowSprite.position.set(0, 1);
    const shadowTex = this.atlas?.getTexture('char:shadow');
    if (shadowTex) {
      this.shadowSprite.texture = shadowTex;
    }

    this.bodySprite.anchor.set(CHARACTER_ANCHOR_X, CHARACTER_ANCHOR_Y);
    this.bodySprite.position.set(0, 0);

    this.successSprite.anchor.set(0.5, 1);
    this.successSprite.position.set(0, -42);
    this.successSprite.visible = false;
    const checkTex = this.atlas?.getTexture('bubble:check');
    if (checkTex) {
      this.successSprite.texture = checkTex;
    }

    this.container.addChild(
      this.shadowSprite,
      this.bodySprite,
      this.successSprite,
    );
    this.applyFrame(this.dir, 'idle');
    this.syncScreenTransform();
  }

  public setGridPosition(gx: number, gy: number): void {
    this.gx = gx;
    this.gy = gy;
    this.activePath = [];
    this.pathGoalKey = '';
    this.syncScreenTransform();
  }

  /**
   * Deterministically locks position, direction, and pose for dev visual QA screenshots.
   * Pass `null` to resume normal autonomous patrol/task animation.
   */
  public setPoseOverrideForShowcase(
    override: {
      readonly gx: number;
      readonly gy: number;
      readonly dir: CharacterDirection;
      readonly pose: CharacterPose;
      readonly zIndexOverride?: number;
    } | null,
  ): void {
    this.showcaseOverride = override;
    if (override) {
      this.gx = override.gx;
      this.gy = override.gy;
      this.dir = override.dir;
      this.applyFrame(override.dir, override.pose);
      const pos = isoToScreen(override.gx, override.gy);
      this.container.position.set(Math.round(pos.x), Math.round(pos.y));
      this.container.zIndex =
        override.zIndexOverride ?? override.gx + override.gy + 0.15;
    }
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

  /**
   * Forces the active sprite texture to re-resolve (called once external Nano Banana sprites load).
   */
  public refreshTexture(): void {
    this.lastTexId = '';
    this.applyFrame(this.dir, this.showcaseOverride?.pose ?? 'idle');
  }

  private resolveTextureWithFallback(
    dir: CharacterDirection,
    pose: CharacterPose,
  ): { readonly tex: Texture | null; readonly isExternal: boolean } {
    if (!this.atlas) return { tex: null, isExternal: false };
    const tryId = (id: string): { readonly tex: Texture | null; readonly isExternal: boolean } | null => {
      const tex = this.atlas?.getTexture(id);
      if (tex) {
        return { tex, isExternal: this.atlas?.isExternal(id) ?? false };
      }
      return null;
    };

    const direct = tryId(getCharacterSpriteId(this.personaId, dir, pose));
    if (direct) return direct;
    // Fallback for poses baked selectively (e.g. coffee ne/nw, carry on non-junior roles, sit_debug)
    if (pose === 'coffee_0' || pose === 'coffee_1') {
      const frontDir: CharacterDirection =
        dir === 'sw' || dir === 'nw' ? 'sw' : 'se';
      return (
        tryId(getCharacterSpriteId(this.personaId, frontDir, pose)) ??
        tryId(getCharacterSpriteId(this.personaId, dir, 'idle')) ?? {
          tex: null,
          isExternal: false,
        }
      );
    }
    if (pose === 'carry_0' || pose === 'carry_1') {
      return (
        tryId(getCharacterSpriteId('engineer', dir, pose)) ??
        tryId(getCharacterSpriteId(this.personaId, dir, 'idle')) ?? {
          tex: null,
          isExternal: false,
        }
      );
    }
    if (pose === 'sit_debug_0' || pose === 'sit_debug_1') {
      return (
        tryId(getCharacterSpriteId('engineer', 'ne', pose)) ?? {
          tex: null,
          isExternal: false,
        }
      );
    }
    return (
      tryId(getCharacterSpriteId(this.personaId, dir, 'idle')) ?? {
        tex: null,
        isExternal: false,
      }
    );
  }

  private applyFrame(dir: CharacterDirection, pose: CharacterPose): void {
    this.dir = dir;
    const nextId = `${dir}:${pose}`;
    if (nextId === this.lastTexId) return;
    this.lastTexId = nextId;
    const resolved = this.resolveTextureWithFallback(dir, pose);
    if (resolved.tex) {
      this.bodySprite.texture = resolved.tex;
      if (resolved.isExternal) {
        // Normalized Nano Banana character sprite: 38x50px, visible standing height 46px (feet at y=48)
        this.bodySprite.anchor.set(0.5, 48 / 50);
        this.bodySprite.scale.set(1, 1);
      } else {
        // Procedural fallback sprite: 30x44px, scaled lightly to match the exact 46px standing height
        this.bodySprite.anchor.set(CHARACTER_ANCHOR_X, CHARACTER_ANCHOR_Y);
        this.bodySprite.scale.set(1.15, 1.15);
      }
    }
  }

  private setPathTo(
    goal: GridPoint,
    blockedTiles: ReadonlySet<string>,
  ): void {
    const key = `${Math.round(goal.gx)},${Math.round(goal.gy)}`;
    if (this.pathGoalKey === key && this.activePath.length > 0) return;
    this.pathGoalKey = key;
    this.activePath = [
      ...findIsoPath(
        { gx: this.gx, gy: this.gy },
        goal,
        blockedTiles,
        this.activeRoomLayout,
      ),
    ];
  }

  private syncScreenTransform(zIndexOverride?: number): void {
    const pos = isoToScreen(this.gx, this.gy);
    this.container.position.set(Math.round(pos.x), Math.round(pos.y));
    this.container.zIndex =
      zIndexOverride !== undefined ? zIndexOverride : this.gx + this.gy + 0.15;
  }

  private faceTowardsTile(target: GridPoint): void {
    const res = resolveIsoFacing({ gx: this.gx, gy: this.gy }, target);
    this.dir = toCharacterDirection(res);
  }

  private triggerCelebration(
    targetTile: GridPoint,
    onEmitFx: (kind: EngineerFxKind, x: number, y: number) => void,
    onRepairComplete: (targetTile: GridPoint) => void,
  ): void {
    this.celebrationTimer = CELEBRATION_DURATION_SEC;
    onRepairComplete(targetTile);
    const pos = isoToScreen(this.gx, this.gy);
    onEmitFx('success', pos.x, pos.y - 38);
  }

  public update(params: IsoEngineerUpdateParams): void {
    const {
      dt,
      engineer,
      blockedTiles,
      roomLayout,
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

    if (roomLayout) {
      this.activeRoomLayout = roomLayout;
    }
    const deskTile = this.activeRoomLayout?.deskTile ?? DESK_TILE;
    const deskStandTile = this.activeRoomLayout?.deskStandTile ?? DESK_STAND_TILE;
    const deskSeatTile = this.activeRoomLayout?.deskSeatTile ?? DESK_SEAT_TILE;

    if (this.showcaseOverride !== null) {
      this.clock += dt;
      this.successSprite.visible = false;
      this.bodySprite.position.set(0, 0);
      this.applyFrame(this.showcaseOverride.dir, this.showcaseOverride.pose);
      const pos = isoToScreen(this.showcaseOverride.gx, this.showcaseOverride.gy);
      this.container.position.set(Math.round(pos.x), Math.round(pos.y));
      this.container.zIndex =
        this.showcaseOverride.zIndexOverride ??
        this.showcaseOverride.gx + this.showcaseOverride.gy + 0.15;
      return;
    }

    const animDt = isPaused && !debugAtDesk ? dt * 0.25 : dt;
    this.clock += animDt;
    this.dustCooldown = Math.max(0, this.dustCooldown - animDt);
    this.sparkCooldown = Math.max(0, this.sparkCooldown - animDt);
    this.codeCooldown = Math.max(0, this.codeCooldown - animDt);
    this.steamCooldown = Math.max(0, this.steamCooldown - animDt);

    const isLockedOut =
      engineer.lockoutRemainingTicks > 0 || engineer.stateId === 'lockout';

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

    this.successSprite.visible = false;
    this.bodySprite.position.set(0, 0);
    this.shadowSprite.scale.set(1, 1);

    // 1. Priority 1: Burnout lockout
    if (isLockedOut) {
      this.tapCommand = null;
      this.deliveryState = null;
      this.activePath = [];
      this.celebrationTimer = 0;
      this.applyFrame('se', 'lockout');
      this.syncScreenTransform();
      return;
    }

    // 1b. Priority 1b: Active Debug Terminal session -> sit on desk chair facing dual monitors
    if (debugAtDesk) {
      this.tapCommand = null;
      this.celebrationTimer = 0;
      const distToSeat = Math.hypot(
        this.gx - deskSeatTile.gx,
        this.gy - deskSeatTile.gy,
      );
      let arrived = distToSeat <= WAYPOINT_EPSILON;
      if (!arrived) {
        const distToStand = Math.hypot(
          this.gx - deskStandTile.gx,
          this.gy - deskStandTile.gy,
        );
        if (distToSeat > 0.95 && distToStand > 0.35) {
          this.setPathTo(deskStandTile, blockedTiles);
          this.stepAlongPath(
            SPRINT_TILES_PER_SEC * 1.4,
            dt,
            true,
            false,
            onEmitFx,
          );
        } else {
          this.activePath = [deskSeatTile];
          this.pathGoalKey = 'desk_seat';
          arrived = this.stepAlongPath(
            SPRINT_TILES_PER_SEC * 1.4,
            dt,
            true,
            false,
            onEmitFx,
          );
        }
      }
      if (arrived) {
        this.gx = deskSeatTile.gx;
        this.gy = deskSeatTile.gy;
        const typeFrame: CharacterPose =
          Math.floor(this.clock * 8) % 2 === 0 ? 'sit_debug_0' : 'sit_debug_1';
        this.applyFrame('ne', typeFrame);
        this.bodySprite.position.set(0, -1);
        if (this.codeCooldown <= 0) {
          this.codeCooldown = 0.28;
          const deskPos = isoToScreen(deskTile.gx, deskTile.gy);
          onEmitFx('code', deskPos.x + 10, deskPos.y - 44);
        }
        // Strictly between chairBase (deskZ + 0.12) and chairBack (deskZ + 0.62)
        this.syncScreenTransform(deskTile.gx + deskTile.gy + 0.36);
        return;
      }
      this.syncScreenTransform();
      return;
    }

    // 2a. Priority 2a: Delivery carry & install choreography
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
          ? 2.2
          : deliveryInstall.speedMultiplier >= 2
            ? 1.45
            : 1.05;
      const moveDt = isPaused ? 0 : dt;

      if (dState.stage === 'to_door') {
        this.setPathTo(deliveryInstall.pickupStandTile, blockedTiles);
        const reached = this.stepAlongPath(
          SPRINT_TILES_PER_SEC * speedBoost,
          moveDt,
          true,
          false,
          onEmitFx,
        );
        if (reached) {
          dState.stage = 'picking_up';
          dState.pickupTimer = 0;
          this.activePath = [];
          this.pathGoalKey = '';
        }
      } else if (dState.stage === 'picking_up') {
        this.faceTowardsTile(deliveryInstall.pickupFaceTile);
        dState.pickupTimer += moveDt * speedBoost;
        this.applyFrame(this.dir, 'carry_0');
        if (dState.pickupTimer >= 0.14) {
          dState.stage = 'carrying';
          this.pathGoalKey = '';
          this.activePath = [];
          onDeliveryStageChange?.(dState.deliveryId, 'picked_up');
        }
      } else if (dState.stage === 'carrying') {
        this.setPathTo(deliveryInstall.destStandTile, blockedTiles);
        const reached = this.stepAlongPath(
          SPRINT_TILES_PER_SEC * 0.92 * speedBoost,
          moveDt,
          true,
          true,
          onEmitFx,
        );
        if (reached) {
          dState.stage = 'installing';
          this.activePath = [];
          this.pathGoalKey = '';
          onDeliveryStageChange?.(dState.deliveryId, 'placed_at_dest');
        }
      } else {
        this.faceTowardsTile(deliveryInstall.destFaceTile);
        this.applyWorkingPose('wrench', deliveryInstall.destFaceTile, onEmitFx);
      }

      this.syncScreenTransform();
      return;
    }

    if (this.deliveryState !== null) {
      this.deliveryState = null;
    }

    // 2b. Priority 2b: Engine active task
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
        false,
        onEmitFx,
      );
      if (arrived) {
        const targetTile = taskFaceTile ?? deskTile;
        this.faceTowardsTile(targetTile);
        this.applyWorkingPose(taskTool, targetTile, onEmitFx);
      }
      this.syncScreenTransform();
      return;
    }

    // 3. Priority 3: Interactive tap-to-maintain command
    if (this.tapCommand !== null) {
      const cmd = this.tapCommand;
      if (!cmd.arrived) {
        this.setPathTo(cmd.standTile, blockedTiles);
        const reached = this.stepAlongPath(
          SPRINT_TILES_PER_SEC,
          dt,
          true,
          false,
          onEmitFx,
        );
        if (reached) {
          cmd.arrived = true;
        }
      } else {
        cmd.workRemaining -= dt;
        this.faceTowardsTile(cmd.faceTile);
        this.applyWorkingPose(cmd.tool, cmd.faceTile, onEmitFx);
        if (cmd.workRemaining <= 0) {
          const callback = cmd.onWorkComplete;
          const faceTile = cmd.faceTile;
          this.celebrationTimer = CELEBRATION_DURATION_SEC;
          const pos = isoToScreen(this.gx, this.gy);
          onEmitFx('success', pos.x, pos.y - 38);
          this.tapCommand = null;
          this.activePath = [];
          this.pathGoalKey = '';
          if (callback) callback();
          else onRepairComplete(faceTile);
        }
      }
      this.syncScreenTransform();
      return;
    }

    // 4. Priority 4: Celebration hop after task completion
    if (this.celebrationTimer > 0) {
      this.celebrationTimer = Math.max(0, this.celebrationTimer - animDt);
      const u = 1 - this.celebrationTimer / CELEBRATION_DURATION_SEC;
      const hop = Math.round(-Math.sin(u * Math.PI) * 8);
      this.bodySprite.position.set(0, hop);
      this.applyFrame(this.dir, 'idle');
      this.successSprite.visible = true;
      this.successSprite.position.set(0, -40 + hop);
      this.successSprite.alpha = u > 0.7 ? Math.max(0, 1 - (u - 0.7) / 0.3) : 1;
      this.syncScreenTransform();
      return;
    }

    // 5. Priority 5: Idle aisle patrol
    if (patrolTiles.length > 0 && !isPaused) {
      const safeIndex = this.patrolIndex % patrolTiles.length;
      const targetTile = patrolTiles[safeIndex];
      this.setPathTo(targetTile, blockedTiles);

      const arrived = this.stepAlongPath(
        WALK_TILES_PER_SEC,
        dt,
        false,
        false,
        onEmitFx,
      );
      if (arrived) {
        this.patrolPauseRemaining -= dt;
        const isAtDesk =
          Math.hypot(
            this.gx - deskStandTile.gx,
            this.gy - deskStandTile.gy,
          ) < 0.35;
        if (isAtDesk) {
          this.faceTowardsTile(deskTile);
          const coffeeFrame: CharacterPose =
            Math.floor(this.clock * 1.4) % 2 === 0 ? 'coffee_0' : 'coffee_1';
          this.applyFrame(this.dir, coffeeFrame);
          if (this.steamCooldown <= 0) {
            this.steamCooldown = 0.65;
            const pos = isoToScreen(this.gx, this.gy);
            onEmitFx('steam', pos.x + 6, pos.y - 24);
          }
        } else {
          this.applyFrame(this.dir, 'idle');
        }
        if (this.patrolPauseRemaining <= 0) {
          this.patrolIndex = (safeIndex + 1) % patrolTiles.length;
          this.patrolPauseRemaining = 1.6 + (this.patrolIndex % 3) * 0.55;
          this.pathGoalKey = '';
        }
      }
    } else {
      this.applyFrame(this.dir, 'idle');
    }

    this.syncScreenTransform();
  }

  private stepAlongPath(
    tilesPerSec: number,
    dt: number,
    isSprinting: boolean,
    carryingBox: boolean,
    onEmitFx: (kind: EngineerFxKind, x: number, y: number) => void,
  ): boolean {
    if (this.activePath.length === 0) {
      if (carryingBox) {
        this.applyFrame(this.dir, 'carry_0');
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
      return this.activePath.length === 0;
    }

    if (dt <= 0) {
      this.applyFrame(this.dir, carryingBox ? 'carry_0' : 'idle');
      return false;
    }

    const step = Math.min(dist, tilesPerSec * dt);
    const prevGx = this.gx;
    const prevGy = this.gy;
    this.gx += (dgx / dist) * step;
    this.gy += (dgy / dist) * step;

    const facingRes = resolveIsoFacing(
      { gx: prevGx, gy: prevGy },
      { gx: this.gx, gy: this.gy },
    );
    this.dir = toCharacterDirection(facingRes);

    this.walkPhase += step * (isSprinting ? 7.2 : 5.4);
    const frameIdx = Math.floor(this.walkPhase) % 4;
    if (carryingBox) {
      this.applyFrame(this.dir, frameIdx % 2 === 0 ? 'carry_0' : 'carry_1');
    } else {
      const walkPose: CharacterPose =
        frameIdx === 0
          ? 'walk_0'
          : frameIdx === 1
            ? 'walk_1'
            : frameIdx === 2
              ? 'walk_2'
              : 'walk_3';
      this.applyFrame(this.dir, walkPose);
    }

    if (isSprinting && !carryingBox && this.dustCooldown <= 0) {
      this.dustCooldown = 0.2;
      const worldPos = isoToScreen(this.gx, this.gy);
      onEmitFx('dust', worldPos.x, worldPos.y - 2);
    }

    return false;
  }

  private applyWorkingPose(
    tool: EngineerTool,
    targetTile: GridPoint,
    onEmitFx: (kind: EngineerFxKind, x: number, y: number) => void,
  ): void {
    const engineerPos = isoToScreen(this.gx, this.gy);
    const targetPos = isoToScreen(targetTile.gx, targetTile.gy);
    const fxX = engineerPos.x + (targetPos.x - engineerPos.x) * 0.55;
    const fxY = engineerPos.y + (targetPos.y - engineerPos.y) * 0.55 - 26;
    const alt = Math.floor(this.clock * 4) % 2 === 0;

    if (tool === 'wrench') {
      this.applyFrame(this.dir, alt ? 'wrench_0' : 'wrench_1');
      if (alt && this.sparkCooldown <= 0) {
        this.sparkCooldown = 0.28;
        onEmitFx('spark', fxX, fxY);
      }
    } else if (tool === 'laptop') {
      this.applyFrame(this.dir, alt ? 'laptop_0' : 'laptop_1');
      if (this.codeCooldown <= 0) {
        this.codeCooldown = 0.36;
        onEmitFx('code', fxX, fxY);
      }
    } else {
      this.applyFrame(this.dir, alt ? 'coffee_0' : 'coffee_1');
      if (this.steamCooldown <= 0) {
        this.steamCooldown = 0.45;
        onEmitFx('steam', engineerPos.x + 6, engineerPos.y - 26);
      }
    }
  }
}
