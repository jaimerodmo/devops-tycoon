import { Container, Sprite } from 'pixi.js';
import {
  DOOR_ENTRY_TILE,
  DOOR_OUTSIDE_TILE,
  isoToScreen,
} from './isoMath.ts';
import type { GridPoint } from './isoMath.ts';
import { resolveIsoFacing } from './DevOpsEngineerSprite.ts';
import {
  COURIER_ANCHOR_X,
  COURIER_ANCHOR_Y,
  getCourierSpriteId,
  type CharacterDirection,
  type CourierPose,
  type PixelAtlas,
} from './pixelArt/index.ts';

export interface CourierJob {
  readonly deliveryId: string;
  readonly dropGx: number;
  readonly dropGy: number;
}

export interface CourierUpdateResult {
  /** 0 = closed, 1 = fully open */
  readonly doorOpenProgress: number;
  /** Non-null on the exact frame the courier places a box on the floor */
  readonly droppedDeliveryId: string | null;
  readonly dropWorldX: number;
  readonly dropWorldY: number;
}

type CourierPhase =
  | 'idle'
  | 'opening_door'
  | 'walking_in'
  | 'dropping'
  | 'walking_out'
  | 'closing_door';

const DOOR_ANIM_SEC = 0.32;
const DROP_PAUSE_SEC = 0.22;
const COURIER_WALK_SPEED = 2.45;

/**
 * Pixel-Art HD 4-direction Delivery Courier pushing a wheeled platform trolley/cart
 * (Visual Refactor v3.0 — Phase 3).
 *
 * Replaces the legacy vector courier rig entirely with pre-baked nearest-neighbor
 * sprite frames from `characterBakery.ts`. Strictly ZERO per-frame allocations inside `update()`.
 */
export class CourierSprite {
  public readonly container = new Container();

  private readonly atlas: PixelAtlas | null;
  private readonly shadowSprite = new Sprite();
  private readonly bodySprite = new Sprite();

  private readonly queue: CourierJob[] = [];
  private activeJob: CourierJob | null = null;
  private phase: CourierPhase = 'idle';
  private phaseTimer = 0;
  private doorOpenProgress = 0;

  private gx: number = DOOR_OUTSIDE_TILE.gx;
  private gy: number = DOOR_OUTSIDE_TILE.gy;
  private dir: CharacterDirection = 'se';
  private lastTexId = '';
  private walkPhase = 0;

  private showcaseOverride: {
    readonly gx: number;
    readonly gy: number;
    readonly dir: CharacterDirection;
    readonly pose: CourierPose;
  } | null = null;

  constructor(atlas?: PixelAtlas) {
    this.atlas = atlas ?? null;

    this.shadowSprite.anchor.set(0.5, 0.5);
    this.shadowSprite.position.set(2, 1);
    this.shadowSprite.scale.set(1.55, 1.0);
    const shadowTex = this.atlas?.getTexture('char:shadow');
    if (shadowTex) {
      this.shadowSprite.texture = shadowTex;
    }

    this.bodySprite.anchor.set(COURIER_ANCHOR_X, COURIER_ANCHOR_Y);
    this.bodySprite.position.set(0, 0);

    this.container.addChild(this.shadowSprite, this.bodySprite);
    this.container.visible = false;
    this.applyFrame('se', 'push_loaded_0');
    this.syncScreenTransform();
  }

  /**
   * Deterministically positions the courier pushing a loaded trolley cart for dev visual QA.
   */
  public setShowcasePose(
    gx: number,
    gy: number,
    dir: CharacterDirection,
    pose: CourierPose = 'push_loaded_0',
  ): void {
    this.showcaseOverride = { gx, gy, dir, pose };
    this.gx = gx;
    this.gy = gy;
    this.dir = dir;
    this.container.visible = true;
    this.container.alpha = 1;
    this.applyFrame(dir, pose);
    this.syncScreenTransform();
  }

  public clearShowcasePose(): void {
    this.showcaseOverride = null;
  }

  public enqueueDelivery(job: CourierJob): void {
    if (
      this.activeJob?.deliveryId === job.deliveryId ||
      this.queue.some((q) => q.deliveryId === job.deliveryId)
    ) {
      return;
    }
    this.queue.push(job);
  }

  public isBusy(): boolean {
    return this.phase !== 'idle' || this.queue.length > 0;
  }

  public getDoorOpenProgress(): number {
    return this.doorOpenProgress;
  }

  public cancelDelivery(deliveryId: string): void {
    for (let i = this.queue.length - 1; i >= 0; i--) {
      if (this.queue[i].deliveryId === deliveryId) {
        this.queue.splice(i, 1);
      }
    }
    if (this.activeJob?.deliveryId === deliveryId) {
      if (this.phase === 'walking_in' || this.phase === 'dropping') {
        this.phase = 'walking_out';
        this.phaseTimer = 0;
      }
    }
  }

  private applyFrame(dir: CharacterDirection, pose: CourierPose): void {
    this.dir = dir;
    const nextId = `${dir}:${pose}`;
    if (nextId === this.lastTexId) return;
    this.lastTexId = nextId;
    if (!this.atlas) return;
    const tex =
      this.atlas.getTexture(getCourierSpriteId(dir, pose)) ??
      this.atlas.getTexture(getCourierSpriteId('se', 'idle'));
    if (tex) {
      this.bodySprite.texture = tex;
    }
  }

  private syncScreenTransform(): void {
    const pos = isoToScreen(this.gx, this.gy);
    this.container.position.set(Math.round(pos.x), Math.round(pos.y));
    this.container.zIndex = this.gx + this.gy + 0.14;
  }

  private stepToward(
    target: GridPoint,
    speed: number,
    dt: number,
    loaded: boolean,
  ): boolean {
    const dgx = target.gx - this.gx;
    const dgy = target.gy - this.gy;
    const dist = Math.hypot(dgx, dgy);
    if (dist <= 0.05) {
      this.gx = target.gx;
      this.gy = target.gy;
      return true;
    }
    const prevGx = this.gx;
    const prevGy = this.gy;
    const step = Math.min(dist, speed * dt);
    this.gx += (dgx / dist) * step;
    this.gy += (dgy / dist) * step;

    const facingRes = resolveIsoFacing(
      { gx: prevGx, gy: prevGy },
      { gx: this.gx, gy: this.gy },
    );
    const nextDir: CharacterDirection = facingRes.facingBack
      ? facingRes.facingX === 1
        ? 'ne'
        : 'nw'
      : facingRes.facingX === 1
        ? 'se'
        : 'sw';

    this.walkPhase += step * 5.2;
    const alt = Math.floor(this.walkPhase) % 2 === 0;
    const pose: CourierPose = loaded
      ? alt
        ? 'push_loaded_0'
        : 'push_loaded_1'
      : alt
        ? 'push_empty_0'
        : 'push_empty_1';
    this.applyFrame(nextDir, pose);
    return false;
  }

  public update(dt: number, speedMultiplier: number): CourierUpdateResult {
    if (this.showcaseOverride !== null) {
      this.gx = this.showcaseOverride.gx;
      this.gy = this.showcaseOverride.gy;
      this.container.visible = true;
      this.container.alpha = 1;
      this.applyFrame(this.showcaseOverride.dir, this.showcaseOverride.pose);
      this.syncScreenTransform();
      return {
        doorOpenProgress: 0.4,
        droppedDeliveryId: null,
        dropWorldX: 0,
        dropWorldY: 0,
      };
    }

    const effectiveDt =
      dt * (speedMultiplier >= 4 ? 1.85 : speedMultiplier >= 2 ? 1.35 : 1);
    let droppedDeliveryId: string | null = null;
    let dropWorldX = 0;
    let dropWorldY = 0;

    if (this.phase === 'idle') {
      if (this.queue.length > 0) {
        this.activeJob = this.queue.shift() ?? null;
        this.phase = 'opening_door';
        this.phaseTimer = 0;
        this.gx = DOOR_OUTSIDE_TILE.gx;
        this.gy = DOOR_OUTSIDE_TILE.gy;
        this.applyFrame('se', 'push_loaded_0');
        this.container.visible = true;
        this.container.alpha = 0;
      } else {
        this.container.visible = false;
        this.doorOpenProgress = 0;
        return {
          doorOpenProgress: 0,
          droppedDeliveryId: null,
          dropWorldX: 0,
          dropWorldY: 0,
        };
      }
    }

    if (this.phase === 'opening_door') {
      this.phaseTimer += effectiveDt;
      const t = Math.min(1, this.phaseTimer / DOOR_ANIM_SEC);
      this.doorOpenProgress = Math.max(this.doorOpenProgress, t);
      this.container.alpha = t;
      this.applyFrame('se', 'push_loaded_0');
      if (t >= 1) {
        this.phase = 'walking_in';
        this.phaseTimer = 0;
        this.container.alpha = 1;
      }
    } else if (this.phase === 'walking_in' && this.activeJob) {
      this.doorOpenProgress = 1;
      this.container.alpha = 1;
      const dropStand: GridPoint = {
        gx: Math.max(DOOR_ENTRY_TILE.gx, this.activeJob.dropGx - 0.12),
        gy: this.activeJob.dropGy + 0.16,
      };
      const arrived = this.stepToward(
        dropStand,
        COURIER_WALK_SPEED,
        effectiveDt,
        true,
      );
      if (arrived) {
        this.phase = 'dropping';
        this.phaseTimer = 0;
      }
    } else if (this.phase === 'dropping' && this.activeJob) {
      this.doorOpenProgress = 1;
      this.phaseTimer += effectiveDt;
      const t = Math.min(1, this.phaseTimer / DROP_PAUSE_SEC);
      this.applyFrame(this.dir, 'push_loaded_0');
      if (t >= 1) {
        droppedDeliveryId = this.activeJob.deliveryId;
        const dropPos = isoToScreen(
          this.activeJob.dropGx,
          this.activeJob.dropGy,
        );
        dropWorldX = dropPos.x;
        dropWorldY = dropPos.y;
        this.phase = 'walking_out';
        this.phaseTimer = 0;
        this.applyFrame('nw', 'push_empty_0');
      }
    } else if (this.phase === 'walking_out') {
      this.doorOpenProgress = 1;
      const arrived = this.stepToward(
        DOOR_OUTSIDE_TILE,
        COURIER_WALK_SPEED * 1.15,
        effectiveDt,
        false,
      );
      const exitFade = Math.max(
        0,
        Math.min(1, (this.gx - DOOR_OUTSIDE_TILE.gx) / 0.45),
      );
      this.container.alpha = exitFade;
      if (arrived) {
        this.activeJob = null;
        if (this.queue.length > 0) {
          this.activeJob = this.queue.shift() ?? null;
          this.gx = DOOR_OUTSIDE_TILE.gx;
          this.gy = DOOR_OUTSIDE_TILE.gy;
          this.applyFrame('se', 'push_loaded_0');
          this.container.alpha = 1;
          this.phase = 'walking_in';
          this.phaseTimer = 0;
        } else {
          this.container.visible = false;
          this.phase = 'closing_door';
          this.phaseTimer = 0;
        }
      }
    } else if (this.phase === 'closing_door') {
      if (this.queue.length > 0) {
        this.activeJob = this.queue.shift() ?? null;
        this.gx = DOOR_OUTSIDE_TILE.gx;
        this.gy = DOOR_OUTSIDE_TILE.gy;
        this.applyFrame('se', 'push_loaded_0');
        this.container.visible = true;
        this.phase = 'opening_door';
        this.phaseTimer = this.doorOpenProgress * DOOR_ANIM_SEC;
      } else {
        this.phaseTimer += effectiveDt;
        const t = Math.min(1, this.phaseTimer / DOOR_ANIM_SEC);
        this.doorOpenProgress = Math.max(0, 1 - t);
        if (t >= 1) {
          this.doorOpenProgress = 0;
          this.phase = 'idle';
          this.phaseTimer = 0;
        }
      }
    }

    this.syncScreenTransform();

    return {
      doorOpenProgress: this.doorOpenProgress,
      droppedDeliveryId,
      dropWorldX,
      dropWorldY,
    };
  }
}
