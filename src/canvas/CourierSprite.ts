import { Container, Graphics } from 'pixi.js';
import {
  DOOR_ENTRY_TILE,
  DOOR_OUTSIDE_TILE,
  isoToScreen,
} from './isoMath.ts';
import type { GridPoint } from './isoMath.ts';
import { PALETTE } from './palette.ts';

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
const COURIER_WALK_SPEED = 2.65;
const OUTLINE_COURIER = 2.2;

/**
 * Chunky Jetpack Joyride-style cartoon delivery courier in PixiJS 8.
 * Wears a high-contrast courier cap & reflective delivery uniform, enters through
 * the CPD blast door carrying a hardware box, sets it down in the reception grid,
 * and exits as the blast door closes behind them.
 * Strictly ZERO per-frame allocations inside update().
 */
export class CourierSprite {
  public readonly container = new Container();

  private readonly shadow = new Graphics();
  private readonly rig = new Container();
  private readonly backLegPivot = new Container();
  private readonly frontLegPivot = new Container();
  private readonly backArmPivot = new Container();
  private readonly frontArmPivot = new Container();
  private readonly torsoGroup = new Container();
  private readonly headGroup = new Container();
  private readonly carriedBox = new Container();

  private readonly queue: CourierJob[] = [];
  private activeJob: CourierJob | null = null;
  private phase: CourierPhase = 'idle';
  private phaseTimer = 0;
  private doorOpenProgress = 0;

  private gx: number = DOOR_OUTSIDE_TILE.gx;
  private gy: number = DOOR_OUTSIDE_TILE.gy;
  private facing: 1 | -1 = 1;
  private walkPhase = 0;

  constructor() {
    this.buildRig();
    this.container.addChild(this.shadow, this.rig);
    this.container.visible = false;
    this.syncScreenTransform();
  }

  private buildRig(): void {
    // Soft ground shadow
    this.shadow
      .ellipse(4, 2.5, 15.5, 6.2)
      .fill({ color: PALETTE.outline, alpha: 0.16 });
    this.shadow
      .ellipse(0, 0.8, 12.2, 4.8)
      .fill({ color: PALETTE.outline, alpha: 0.34 });

    // Back leg
    const backLeg = new Graphics();
    backLeg
      .roundRect(-3.4, -1, 7, 13.5, 3)
      .fill({ color: PALETTE.pantsShade })
      .stroke({ color: PALETTE.outline, width: OUTLINE_COURIER });
    backLeg
      .roundRect(-3.6, 10.2, 10.6, 4.8, 2.2)
      .fill({ color: PALETTE.boots })
      .stroke({ color: PALETTE.outline, width: 1.8 });
    this.backLegPivot.addChild(backLeg);
    this.backLegPivot.position.set(-2.4, -15.5);

    // Front leg
    const frontLeg = new Graphics();
    frontLeg
      .roundRect(-3.5, -1, 7.2, 13.5, 3)
      .fill({ color: PALETTE.pants })
      .stroke({ color: PALETTE.outline, width: OUTLINE_COURIER });
    frontLeg
      .roundRect(0.2, 0.4, 2.4, 9.6, 1.2)
      .fill({ color: PALETTE.pantsLight });
    frontLeg
      .roundRect(-3.8, 10.2, 11.4, 5, 2.4)
      .fill({ color: PALETTE.boots })
      .stroke({ color: PALETTE.outline, width: 1.9 });
    frontLeg
      .roundRect(-4, 13.4, 11.8, 2.2, 1.1)
      .fill({ color: PALETTE.sneakerSole })
      .stroke({ color: PALETTE.outline, width: 1.5 });
    this.frontLegPivot.addChild(frontLeg);
    this.frontLegPivot.position.set(2.5, -15.5);

    // Back arm (dark uniform sleeve reaching forward to hold box)
    const backArm = new Graphics();
    backArm
      .roundRect(-3.2, -1, 6.4, 12.5, 3)
      .fill({ color: PALETTE.courierShirt })
      .stroke({ color: PALETTE.outline, width: OUTLINE_COURIER });
    backArm
      .circle(0, 12.5, 3.1)
      .fill({ color: PALETTE.skinShade })
      .stroke({ color: PALETTE.outline, width: 1.7 });
    this.backArmPivot.addChild(backArm);
    this.backArmPivot.position.set(-4.8, -32);

    // Torso: high-contrast courier vest over dark polo + reflective hi-vis bands
    const torsoG = new Graphics();
    torsoG
      .roundRect(-8.8, -18.5, 18.2, 19.5, 5.6)
      .fill({ color: PALETTE.courierVest })
      .stroke({ color: PALETTE.outline, width: 2.4 });
    // Flat 2-tone shade band
    torsoG
      .roundRect(-7.8, -16.8, 5.6, 16.2, 2.6)
      .fill({ color: PALETTE.courierVestShade, alpha: 0.92 });
    // Lit shoulder highlight
    torsoG
      .roundRect(-0.8, -17.2, 8.8, 6.4, 2.8)
      .fill({ color: PALETTE.courierVestLight, alpha: 0.55 });
    // Reflective yellow safety stripes
    torsoG
      .rect(-8.2, -7.2, 17, 2.6)
      .fill({ color: PALETTE.courierStripe })
      .stroke({ color: PALETTE.outline, width: 1 });
    torsoG
      .rect(1.4, -17.6, 2.8, 10.4)
      .fill({ color: PALETTE.courierStripe });
    // Navy shirt collar
    torsoG
      .roundRect(-4, -19.2, 10, 4.4, 2)
      .fill({ color: PALETTE.courierShirt })
      .stroke({ color: PALETTE.outline, width: 1.6 });
    // Belt
    torsoG
      .roundRect(-8.8, -3, 18, 3.4, 1.4)
      .fill({ color: PALETTE.outline });
    this.torsoGroup.addChild(torsoG);
    this.torsoGroup.position.set(0, -16);

    // Expressive cartoon head + courier baseball cap with brim
    const headG = new Graphics();
    headG
      .roundRect(-3.4, -2.2, 6.8, 5, 2)
      .fill({ color: PALETTE.skinShade })
      .stroke({ color: PALETTE.outline, width: 1.7 });
    headG
      .roundRect(-10.4, -18.6, 21.2, 18.2, 7.6)
      .fill({ color: PALETTE.skin })
      .stroke({ color: PALETTE.outline, width: 2.3 });
    headG
      .roundRect(-9, -16.6, 5.2, 14.6, 3)
      .fill({ color: PALETTE.skinShade, alpha: 0.72 });

    // Friendly focused eyes & smile
    headG
      .ellipse(1.4, -9.8, 2.6, 3.1)
      .fill({ color: PALETTE.sneakerSole })
      .stroke({ color: PALETTE.outline, width: 1.5 });
    headG
      .ellipse(7.4, -9.8, 2.4, 3)
      .fill({ color: PALETTE.sneakerSole })
      .stroke({ color: PALETTE.outline, width: 1.5 });
    headG.circle(2.1, -9.8, 1.4).fill({ color: PALETTE.outline });
    headG.circle(8, -9.8, 1.35).fill({ color: PALETTE.outline });
    headG
      .moveTo(1.8, -4.4)
      .quadraticCurveTo(4.6, -2.4, 7.4, -4.6)
      .stroke({ color: PALETTE.outline, width: 1.8 });

    // Chunky Courier Cap dome
    headG
      .arc(0, -14.2, 11.4, Math.PI * 1.02, Math.PI * 1.98)
      .lineTo(11.4, -14.2)
      .lineTo(-11.4, -14.2)
      .fill({ color: PALETTE.courierCap })
      .stroke({ color: PALETTE.outline, width: 2.3 });
    // White front patch emblem on cap
    headG
      .roundRect(1.5, -21.8, 6.4, 4.2, 1.4)
      .fill({ color: 0xf8fafc })
      .stroke({ color: PALETTE.outline, width: 1.3 });
    // Cap visor brim jutting forward
    headG
      .roundRect(1, -16.2, 15.2, 3.8, 1.8)
      .fill({ color: PALETTE.courierCapBrim })
      .stroke({ color: PALETTE.outline, width: 2 });
    this.headGroup.addChild(headG);
    this.headGroup.position.set(0.4, -34.5);

    // Chunky carried delivery box held in front of torso
    const boxG = new Graphics();
    boxG
      .roundRect(6, -34, 18.5, 15.5, 2.6)
      .fill({ color: PALETTE.parcelLeft })
      .stroke({ color: PALETTE.outline, width: 2.2 });
    // Top bright lid face
    boxG
      .poly([6, -34, 11.5, -38.5, 29, -38.5, 24.5, -34])
      .fill({ color: PALETTE.parcelTop })
      .stroke({ color: PALETTE.outline, width: 2 });
    // Right shaded side
    boxG
      .poly([24.5, -34, 29, -38.5, 29, -23.5, 24.5, -18.5])
      .fill({ color: PALETTE.parcelRight })
      .stroke({ color: PALETTE.outline, width: 2 });
    // Packing tape strip & cyan hardware label
    boxG
      .rect(13.2, -34, 4.2, 15.5)
      .fill({ color: PALETTE.parcelTape, alpha: 0.9 });
    boxG
      .roundRect(8.2, -26.5, 6.5, 4.2, 1)
      .fill({ color: PALETTE.sneakerSole })
      .stroke({ color: PALETTE.outline, width: 1.1 });
    boxG.rect(9.2, -25.1, 4.5, 1.4).fill({ color: PALETTE.compute });
    this.carriedBox.addChild(boxG);

    // Front arm (holding side of carried box)
    const frontArm = new Graphics();
    frontArm
      .roundRect(-3.3, -1, 6.6, 12.8, 3)
      .fill({ color: PALETTE.courierShirt })
      .stroke({ color: PALETTE.outline, width: OUTLINE_COURIER });
    frontArm
      .circle(0, 12.6, 3.2)
      .fill({ color: PALETTE.skin })
      .stroke({ color: PALETTE.outline, width: 1.7 });
    this.frontArmPivot.addChild(frontArm);
    this.frontArmPivot.position.set(4.5, -31.5);

    // Painter order: back arm -> back leg -> torso -> front leg -> head -> carried box -> front arm
    this.rig.addChild(
      this.backArmPivot,
      this.backLegPivot,
      this.torsoGroup,
      this.frontLegPivot,
      this.headGroup,
      this.carriedBox,
      this.frontArmPivot,
    );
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
      this.carriedBox.visible = false;
      if (this.phase === 'walking_in' || this.phase === 'dropping') {
        this.phase = 'walking_out';
        this.phaseTimer = 0;
      }
    }
  }

  private syncScreenTransform(): void {
    const pos = isoToScreen(this.gx, this.gy);
    this.container.position.set(pos.x, pos.y);
    this.container.zIndex = this.gx + this.gy + 0.14;
  }

  private stepToward(target: GridPoint, speed: number, dt: number): boolean {
    const dgx = target.gx - this.gx;
    const dgy = target.gy - this.gy;
    const dist = Math.hypot(dgx, dgy);
    if (dist <= 0.05) {
      this.gx = target.gx;
      this.gy = target.gy;
      return true;
    }
    const step = Math.min(dist, speed * dt);
    this.gx += (dgx / dist) * step;
    this.gy += (dgy / dist) * step;

    const dScreenX = dgx - dgy;
    if (Math.abs(dScreenX) > 0.01) {
      this.facing = dScreenX >= 0 ? 1 : -1;
    }

    this.walkPhase += step * 5.6;
    const swing = Math.sin(this.walkPhase);
    const bounce = Math.abs(Math.cos(this.walkPhase));

    this.rig.scale.set(this.facing, 1);
    this.rig.position.y = -bounce * 3.0;
    this.rig.rotation = 0.05;
    this.frontLegPivot.rotation = -swing * 0.56;
    this.backLegPivot.rotation = swing * 0.56;
    this.shadow.scale.set(1 - bounce * 0.14, 1 - bounce * 0.1);

    if (this.carriedBox.visible) {
      // Hold box securely with both arms bent forward
      this.frontArmPivot.rotation = -0.88;
      this.backArmPivot.rotation = -1.02;
      this.carriedBox.position.y = Math.sin(this.walkPhase * 2) * 1.1;
    } else {
      this.frontArmPivot.rotation = swing * 0.42;
      this.backArmPivot.rotation = -swing * 0.42;
    }
    return false;
  }

  public update(dt: number, speedMultiplier: number): CourierUpdateResult {
    const effectiveDt = dt * (speedMultiplier >= 4 ? 1.85 : speedMultiplier >= 2 ? 1.35 : 1);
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
        this.facing = 1;
        this.carriedBox.visible = true;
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
      this.rig.scale.set(1, 1);
      this.frontArmPivot.rotation = -0.88;
      this.backArmPivot.rotation = -1.02;
      if (t >= 1) {
        this.phase = 'walking_in';
        this.phaseTimer = 0;
        this.container.alpha = 1;
      }
    } else if (this.phase === 'walking_in' && this.activeJob) {
      this.doorOpenProgress = 1;
      this.container.alpha = 1;
      // Stand slightly toward the doorway side of the target drop slot
      const dropStand: GridPoint = {
        gx: Math.max(DOOR_ENTRY_TILE.gx, this.activeJob.dropGx - 0.12),
        gy: this.activeJob.dropGy + 0.16,
      };
      const arrived = this.stepToward(
        dropStand,
        COURIER_WALK_SPEED,
        effectiveDt,
      );
      if (arrived) {
        this.phase = 'dropping';
        this.phaseTimer = 0;
      }
    } else if (this.phase === 'dropping' && this.activeJob) {
      this.doorOpenProgress = 1;
      this.phaseTimer += effectiveDt;
      const t = Math.min(1, this.phaseTimer / DROP_PAUSE_SEC);
      // Slight bend down to place the crate
      this.rig.position.y = Math.sin(t * Math.PI) * 3.5;
      this.rig.rotation = 0.14 * Math.sin(t * Math.PI);
      this.frontLegPivot.rotation = -0.08;
      this.backLegPivot.rotation = 0.08;
      this.frontArmPivot.rotation = -0.75 + t * 0.35;
      this.backArmPivot.rotation = -0.85 + t * 0.35;

      if (t >= 1) {
        droppedDeliveryId = this.activeJob.deliveryId;
        const dropPos = isoToScreen(
          this.activeJob.dropGx,
          this.activeJob.dropGy,
        );
        dropWorldX = dropPos.x;
        dropWorldY = dropPos.y;
        this.carriedBox.visible = false;
        this.phase = 'walking_out';
        this.phaseTimer = 0;
      }
    } else if (this.phase === 'walking_out') {
      this.doorOpenProgress = 1;
      const arrived = this.stepToward(
        DOOR_OUTSIDE_TILE,
        COURIER_WALK_SPEED * 1.15,
        effectiveDt,
      );
      // Smooth fade as courier crosses back out through the blast door threshold
      const exitFade = Math.max(
        0,
        Math.min(1, (this.gx - DOOR_OUTSIDE_TILE.gx) / 0.45),
      );
      this.container.alpha = exitFade;
      if (arrived) {
        this.activeJob = null;
        if (this.queue.length > 0) {
          // Immediately bring in the next package while door is open!
          this.activeJob = this.queue.shift() ?? null;
          this.gx = DOOR_OUTSIDE_TILE.gx;
          this.gy = DOOR_OUTSIDE_TILE.gy;
          this.facing = 1;
          this.carriedBox.visible = true;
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
        this.facing = 1;
        this.carriedBox.visible = true;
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
