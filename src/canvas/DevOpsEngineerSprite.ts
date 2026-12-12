import { Container, Graphics } from 'pixi.js';
import type { EngineerState } from '../engine/index.ts';
import { PALETTE, STROKE_CHUNKY } from './palette.ts';

export type EngineerTool = 'wrench' | 'laptop' | 'coffee';
export type EngineerFxKind = 'dust' | 'spark' | 'steam';

export interface EngineerUpdateParams {
  readonly dt: number;
  readonly minX: number;
  readonly maxX: number;
  readonly floorY: number;
  readonly engineer: EngineerState;
  readonly taskTargetX: number | null;
  readonly taskTool: EngineerTool | null;
  readonly patrolWaypoints: readonly number[];
  readonly isPaused: boolean;
  readonly onEmitFx: (kind: EngineerFxKind, x: number, y: number) => void;
}

const WALK_SPEED = 72;
const SPRINT_SPEED = 225;
const ARRIVE_EPSILON = 6;

/**
 * Chunky Jetpack Joyride-styled DevOps Engineer character with bold #111827 outlines.
 * Zero per-frame allocations: all body parts and props are pre-built once and animated via transforms.
 */
export class DevOpsEngineerSprite {
  public readonly container = new Container();

  private readonly shadow = new Graphics();
  private readonly rig = new Container();
  private readonly backLeg = new Container();
  private readonly frontLeg = new Container();
  private readonly backArm = new Container();
  private readonly torsoGroup = new Container();
  private readonly headGroup = new Container();
  private readonly frontArm = new Container();

  private readonly wrenchProp = new Container();
  private readonly laptopProp = new Container();
  private readonly coffeeProp = new Container();
  private readonly sweatProp = new Container();
  private readonly dizzyStars = new Container();
  private readonly repairBadge = new Container();

  private x = 120;
  private initializedX = false;
  private facing: 1 | -1 = 1;
  private clock = 0;
  private walkPhase = 0;

  // Patrol state
  private patrolIndex = 0;
  private patrolPauseRemaining = 0.8;

  // Interactive tap-to-repair visual command
  private tapCommand: {
    targetX: number;
    tool: EngineerTool;
    workRemaining: number;
    arrived: boolean;
  } | null = null;

  // Rate limiters for pooled FX emission
  private dustCooldown = 0;
  private sparkCooldown = 0;
  private steamCooldown = 0;

  constructor() {
    this.buildCharacterRig();
    this.container.addChild(this.shadow, this.rig, this.repairBadge);
  }

  private buildCharacterRig(): void {
    // Ground contact shadow
    this.shadow
      .ellipse(0, 0, 16, 5)
      .fill({ color: PALETTE.outline, alpha: 0.45 });

    // Back leg
    const backLegG = new Graphics();
    backLegG
      .roundRect(-4.5, 0, 9, 13, 3.5)
      .fill({ color: 0x162033 })
      .stroke({ color: PALETTE.outline, width: 2.2 });
    backLegG
      .roundRect(-5, 10, 12, 6, 3)
      .fill({ color: 0x334155 })
      .stroke({ color: PALETTE.outline, width: 2.2 });
    this.backLeg.addChild(backLegG);
    this.backLeg.position.set(-3, -16);

    // Front leg
    const frontLegG = new Graphics();
    frontLegG
      .roundRect(-4.5, 0, 9, 13, 3.5)
      .fill({ color: PALETTE.pants })
      .stroke({ color: PALETTE.outline, width: 2.2 });
    frontLegG
      .roundRect(-4.5, 10, 13, 6, 3)
      .fill({ color: PALETTE.boots })
      .stroke({ color: PALETTE.outline, width: 2.2 });
    this.frontLeg.addChild(frontLegG);
    this.frontLeg.position.set(3, -16);

    // Back arm
    const backArmG = new Graphics();
    backArmG
      .roundRect(-4, 0, 8, 14, 3.5)
      .fill({ color: 0x0369a1 })
      .stroke({ color: PALETTE.outline, width: 2.2 });
    backArmG
      .circle(0, 14, 3.6)
      .fill({ color: PALETTE.skinShade })
      .stroke({ color: PALETTE.outline, width: 1.8 });
    this.backArm.addChild(backArmG);
    this.backArm.position.set(-6, -32);

    // Torso + chunky DevOps tool backpack (Jetpack Joyride silhouette nod!)
    const torsoG = new Graphics();
    // Tool backpack behind torso
    torsoG
      .roundRect(-15, -33, 10, 18, 4)
      .fill({ color: PALETTE.chassisLight })
      .stroke({ color: PALETTE.outline, width: STROKE_CHUNKY });
    torsoG
      .roundRect(-13, -30, 5, 4, 1.5)
      .fill({ color: PALETTE.power });
    torsoG
      .circle(-10, -21, 2.2)
      .fill({ color: PALETTE.ledGreen });

    // Hoodie torso
    torsoG
      .roundRect(-9, -34, 19, 21, 6)
      .fill({ color: PALETTE.hoodie })
      .stroke({ color: PALETTE.outline, width: STROKE_CHUNKY });
    // Hoodie chest highlight & pocket stripe
    torsoG
      .roundRect(-5, -31, 11, 6, 3)
      .fill({ color: PALETTE.hoodieLight, alpha: 0.45 });
    torsoG
      .rect(-8, -19, 17, 3)
      .fill({ color: PALETTE.outline });
    // Tool belt buckle
    torsoG
      .roundRect(-1, -20, 6, 5, 1.5)
      .fill({ color: PALETTE.power })
      .stroke({ color: PALETTE.outline, width: 1.5 });
    this.torsoGroup.addChild(torsoG);

    // Laptop prop held in front of torso when typing/diagnosing
    const laptopG = new Graphics();
    // Base keyboard
    laptopG
      .roundRect(7, -23, 15, 4, 1.5)
      .fill({ color: PALETTE.chassisLight })
      .stroke({ color: PALETTE.outline, width: 1.8 });
    // Glowing angled screen
    laptopG
      .poly([18, -23, 24, -34, 21, -35, 15, -23])
      .fill({ color: PALETTE.visor })
      .stroke({ color: PALETTE.outline, width: 1.8 });
    this.laptopProp.addChild(laptopG);
    this.laptopProp.visible = false;
    this.torsoGroup.addChild(this.laptopProp);

    // Head group (oversized chunky head + headset + glowing visor)
    const headG = new Graphics();
    // Head base
    headG
      .roundRect(-11, -15, 22, 19, 8)
      .fill({ color: PALETTE.skin })
      .stroke({ color: PALETTE.outline, width: STROKE_CHUNKY });
    // Messy hair tuft on top
    headG
      .poly([-11, -10, -8, -19, -1, -16, 4, -20, 9, -15, 11, -10])
      .fill({ color: PALETTE.hair })
      .stroke({ color: PALETTE.outline, width: 2.2 });
    // Glowing DevOps visor/glasses
    headG
      .roundRect(-1, -10, 13, 7, 3)
      .fill({ color: PALETTE.visor })
      .stroke({ color: PALETTE.outline, width: 2 });
    // Visor glint
    headG
      .roundRect(1.5, -8.5, 5, 2, 1)
      .fill({ color: 0xf8fafc, alpha: 0.75 });
    // Headset band & earcup
    headG
      .arc(0, -10, 12, Math.PI * 1.05, Math.PI * 1.95)
      .stroke({ color: PALETTE.outline, width: 3.2 });
    headG
      .roundRect(-13, -10, 6, 9, 3)
      .fill({ color: PALETTE.chassisMid })
      .stroke({ color: PALETTE.outline, width: 2 });
    headG
      .circle(-10, -5.5, 1.8)
      .fill({ color: PALETTE.compute });
    // Boom mic
    headG
      .moveTo(-9, -2)
      .lineTo(3, 1)
      .stroke({ color: PALETTE.outline, width: 1.8 });
    this.headGroup.addChild(headG);
    this.headGroup.position.set(1, -35);

    // Sweat drops for fatigued / critical burnout (>= 50)
    const sweatG = new Graphics();
    sweatG
      .poly([-14, -14, -17, -7, -11, -7])
      .fill({ color: PALETTE.coolingCold })
      .stroke({ color: PALETTE.outline, width: 1.3 });
    sweatG
      .poly([14, -18, 11.5, -12, 16.5, -12])
      .fill({ color: PALETTE.cooling })
      .stroke({ color: PALETTE.outline, width: 1.3 });
    this.sweatProp.addChild(sweatG);
    this.sweatProp.visible = false;
    this.headGroup.addChild(this.sweatProp);

    // Dizzy orbiting stars for burnout lockout
    for (let i = 0; i < 3; i++) {
      const angle = (i * Math.PI * 2) / 3;
      const star = new Graphics();
      star
        .circle(Math.cos(angle) * 13, -24 + Math.sin(angle) * 4, 3.2)
        .fill({ color: PALETTE.gold })
        .stroke({ color: PALETTE.outline, width: 1.4 });
      this.dizzyStars.addChild(star);
    }
    this.dizzyStars.visible = false;
    this.headGroup.addChild(this.dizzyStars);

    // Front arm + wrench + coffee mug
    const frontArmG = new Graphics();
    frontArmG
      .roundRect(-4, 0, 8, 14, 3.5)
      .fill({ color: PALETTE.hoodieLight })
      .stroke({ color: PALETTE.outline, width: 2.2 });
    frontArmG
      .circle(0, 14, 3.8)
      .fill({ color: PALETTE.skin })
      .stroke({ color: PALETTE.outline, width: 1.8 });
    this.frontArm.addChild(frontArmG);
    this.frontArm.position.set(5, -31);

    // Chunky metallic wrench prop
    const wrenchG = new Graphics();
    wrenchG
      .roundRect(-2, 11, 16, 4.5, 2)
      .fill({ color: PALETTE.wrenchMetal })
      .stroke({ color: PALETTE.outline, width: 2 });
    // C-jaw head of wrench
    wrenchG
      .circle(15, 13.2, 5.5)
      .fill({ color: PALETTE.wrenchMetal })
      .stroke({ color: PALETTE.outline, width: 2 });
    wrenchG.rect(15, 10.7, 6, 5).fill({ color: PALETTE.bgDeep });
    this.wrenchProp.addChild(wrenchG);
    this.wrenchProp.visible = false;
    this.frontArm.addChild(this.wrenchProp);

    // Coffee mug prop for micro-breaks
    const coffeeG = new Graphics();
    coffeeG
      .roundRect(1, 9, 9, 10, 2.5)
      .fill({ color: PALETTE.coffeeCup })
      .stroke({ color: PALETTE.outline, width: 1.8 });
    coffeeG
      .arc(10, 14, 3, -Math.PI / 2, Math.PI / 2)
      .stroke({ color: PALETTE.outline, width: 1.8 });
    coffeeG.rect(2.5, 11, 6, 3).fill({ color: PALETTE.power });
    this.coffeeProp.addChild(coffeeG);
    this.coffeeProp.visible = false;
    this.frontArm.addChild(this.coffeeProp);

    // Floating compact action indicator pill above character when sprinting/repairing
    const badgeG = new Graphics();
    badgeG
      .roundRect(-11, -11, 22, 18, 6)
      .fill({ color: PALETTE.outline, alpha: 0.88 })
      .stroke({ color: PALETTE.compute, width: 1.8 });
    // Tiny vector bolt/gear dot
    badgeG
      .roundRect(-5, -4, 10, 4, 1.5)
      .fill({ color: PALETTE.power });
    badgeG
      .circle(5, -2, 2.8)
      .fill({ color: PALETTE.wrenchMetal });
    this.repairBadge.addChild(badgeG);
    this.repairBadge.position.set(0, -68);
    this.repairBadge.visible = false;

    this.rig.addChild(
      this.backArm,
      this.backLeg,
      this.torsoGroup,
      this.frontLeg,
      this.headGroup,
      this.frontArm,
    );
  }

  /**
   * Sends the DevOps engineer sprinting to a tapped machine to repair or inspect it.
   */
  public commandGoToMachine(
    targetX: number,
    tool: 'wrench' | 'laptop',
    workDurationSec = 2.6,
  ): void {
    this.tapCommand = {
      targetX,
      tool,
      workRemaining: workDurationSec,
      arrived: false,
    };
  }

  public update(params: EngineerUpdateParams): void {
    const {
      dt,
      minX,
      maxX,
      floorY,
      engineer,
      taskTargetX,
      taskTool,
      patrolWaypoints,
      isPaused,
      onEmitFx,
    } = params;

    const clampedMin = Math.min(minX, maxX);
    const clampedMax = Math.max(minX, maxX);

    if (!this.initializedX) {
      this.x = (clampedMin + clampedMax) * 0.45;
      this.initializedX = true;
    } else {
      this.x = Math.max(clampedMin, Math.min(clampedMax, this.x));
    }

    const animDt = isPaused ? dt * 0.25 : dt;
    this.clock += animDt;
    this.dustCooldown = Math.max(0, this.dustCooldown - animDt);
    this.sparkCooldown = Math.max(0, this.sparkCooldown - animDt);
    this.steamCooldown = Math.max(0, this.steamCooldown - animDt);

    const isLockedOut =
      engineer.lockoutRemainingTicks > 0 || engineer.stateId === 'lockout';
    const isStressed = engineer.burnout >= 50 && !isLockedOut;

    // Reset default prop visibility
    this.wrenchProp.visible = false;
    this.laptopProp.visible = false;
    this.coffeeProp.visible = false;
    this.sweatProp.visible = isStressed;
    this.dizzyStars.visible = isLockedOut;
    this.repairBadge.visible = false;

    if (isStressed) {
      const sweatBounce = Math.abs(Math.sin(this.clock * (engineer.burnout >= 80 ? 8 : 5)));
      this.sweatProp.position.y = sweatBounce * 4;
      this.sweatProp.alpha = 0.6 + sweatBounce * 0.4;
    }

    // 1. Priority 1: Burnout Lockout (slumped on floor with orbiting dizzy stars)
    if (isLockedOut) {
      this.tapCommand = null;
      this.applyLockoutPose();
      this.container.position.set(this.x, floorY);
      return;
    }

    // 2. Priority 2: Engine Active Task (takes precedence over tap-inspect & patrol)
    if (engineer.activeTask !== null && taskTool !== null) {
      this.tapCommand = null;
      const targetX = Math.max(
        clampedMin,
        Math.min(clampedMax, taskTargetX ?? this.x),
      );
      const dx = targetX - this.x;

      if (Math.abs(dx) > ARRIVE_EPSILON && !isPaused) {
        this.moveTowards(targetX, SPRINT_SPEED, dt, true, floorY, onEmitFx);
        this.repairBadge.visible = taskTool !== 'coffee';
      } else {
        this.applyWorkingPose(taskTool, floorY, onEmitFx);
        this.repairBadge.visible = taskTool !== 'coffee';
      }
      this.container.position.set(this.x, floorY);
      return;
    }

    // 3. Priority 3: Player tapped a machine -> sprint & repair/inspect animation!
    if (this.tapCommand !== null) {
      const targetX = Math.max(
        clampedMin,
        Math.min(clampedMax, this.tapCommand.targetX),
      );
      const dx = targetX - this.x;

      if (!this.tapCommand.arrived && Math.abs(dx) > ARRIVE_EPSILON) {
        this.moveTowards(targetX, SPRINT_SPEED, dt, true, floorY, onEmitFx);
        this.repairBadge.visible = true;
      } else {
        this.tapCommand.arrived = true;
        this.tapCommand.workRemaining -= animDt;
        this.applyWorkingPose(this.tapCommand.tool, floorY, onEmitFx);
        this.repairBadge.visible = true;
        if (this.tapCommand.workRemaining <= 0) {
          this.tapCommand = null;
        }
      }
      this.container.position.set(this.x, floorY);
      return;
    }

    // 4. Priority 4: Autonomous Patrol across room machines
    if (patrolWaypoints.length > 0 && !isPaused) {
      const safeIndex = this.patrolIndex % patrolWaypoints.length;
      const targetX = Math.max(
        clampedMin,
        Math.min(clampedMax, patrolWaypoints[safeIndex]),
      );
      const dx = targetX - this.x;

      if (Math.abs(dx) > ARRIVE_EPSILON) {
        this.moveTowards(targetX, WALK_SPEED, dt, false, floorY, onEmitFx);
      } else {
        this.patrolPauseRemaining -= dt;
        this.applyIdlePose();
        if (this.patrolPauseRemaining <= 0) {
          this.patrolIndex = (safeIndex + 1) % patrolWaypoints.length;
          this.patrolPauseRemaining = 1.2 + (this.patrolIndex % 3) * 0.4;
        }
      }
    } else {
      this.applyIdlePose();
    }

    this.container.position.set(this.x, floorY);
  }

  private moveTowards(
    targetX: number,
    speed: number,
    dt: number,
    isSprinting: boolean,
    floorY: number,
    onEmitFx: (kind: EngineerFxKind, x: number, y: number) => void,
  ): void {
    const dx = targetX - this.x;
    this.facing = dx >= 0 ? 1 : -1;
    const step = Math.min(Math.abs(dx), speed * dt);
    this.x += Math.sign(dx) * step;

    this.walkPhase += dt * (isSprinting ? 17 : 9.5);
    const swing = Math.sin(this.walkPhase);
    const bounce = Math.abs(Math.cos(this.walkPhase));

    this.rig.scale.x = this.facing;
    this.rig.rotation = isSprinting ? 0.14 : 0.04;
    this.rig.position.y = -bounce * (isSprinting ? 5.5 : 2.8);

    this.frontLeg.rotation = swing * (isSprinting ? 0.85 : 0.45);
    this.backLeg.rotation = -swing * (isSprinting ? 0.85 : 0.45);
    this.frontArm.rotation = -swing * (isSprinting ? 0.9 : 0.4);
    this.backArm.rotation = swing * (isSprinting ? 0.8 : 0.35);
    this.headGroup.rotation = isSprinting ? -0.08 : 0;
    this.headGroup.position.y = -35 - bounce * 1.2;

    this.shadow.scale.set(1 - bounce * 0.18, 1);

    if (isSprinting && this.dustCooldown <= 0) {
      this.dustCooldown = 0.16;
      onEmitFx('dust', this.x - this.facing * 10, floorY - 3);
    }
  }

  private applyIdlePose(): void {
    const breath = Math.sin(this.clock * 2.6);
    this.rig.scale.x = this.facing;
    this.rig.rotation = 0;
    this.rig.position.y = breath * 1.2;

    this.frontLeg.rotation = 0;
    this.backLeg.rotation = 0;
    this.frontArm.rotation = breath * 0.06;
    this.backArm.rotation = -breath * 0.06;
    this.headGroup.rotation = Math.sin(this.clock * 1.2) * 0.07;
    this.headGroup.position.y = -35 + breath * 0.8;
    this.shadow.scale.set(1, 1);
  }

  private applyWorkingPose(
    tool: EngineerTool,
    floorY: number,
    onEmitFx: (kind: EngineerFxKind, x: number, y: number) => void,
  ): void {
    this.rig.scale.x = this.facing;
    this.rig.position.y = 0;
    this.frontLeg.rotation = -0.12;
    this.backLeg.rotation = 0.12;
    this.shadow.scale.set(1.05, 1);

    if (tool === 'wrench') {
      this.wrenchProp.visible = true;
      const swing = Math.sin(this.clock * 15);
      this.rig.rotation = 0.06 + swing * 0.04;
      this.frontArm.rotation = -1.15 + swing * 0.65;
      this.backArm.rotation = -0.4;
      this.headGroup.rotation = -0.08 + swing * 0.05;
      this.headGroup.position.y = -35;
      this.repairBadge.position.y = -68 + Math.sin(this.clock * 8) * 3;

      if (swing > 0.85 && this.sparkCooldown <= 0) {
        this.sparkCooldown = 0.24;
        onEmitFx('spark', this.x + this.facing * 18, floorY - 34);
      }
    } else if (tool === 'laptop') {
      this.laptopProp.visible = true;
      const typeTap = Math.sin(this.clock * 24);
      this.rig.rotation = 0.04;
      this.frontArm.rotation = -0.78 + typeTap * 0.16;
      this.backArm.rotation = -0.72 - typeTap * 0.16;
      this.headGroup.rotation = 0.14;
      this.headGroup.position.y = -34.5 + Math.abs(typeTap) * 0.6;
      this.repairBadge.position.y = -68 + Math.sin(this.clock * 6) * 2.5;
    } else {
      // Coffee micro-break
      this.coffeeProp.visible = true;
      const sip = Math.sin(this.clock * 2.4);
      this.rig.rotation = -0.04;
      this.frontArm.rotation = -0.7 - Math.max(0, sip) * 0.45;
      this.backArm.rotation = 0.1;
      this.headGroup.rotation = -0.05 + Math.max(0, sip) * 0.1;
      this.headGroup.position.y = -35 + sip * 0.8;

      if (this.steamCooldown <= 0) {
        this.steamCooldown = 0.35;
        onEmitFx('steam', this.x + this.facing * 10, floorY - 34);
      }
    }
  }

  private applyLockoutPose(): void {
    const slumpBreath = Math.sin(this.clock * 3.5);
    this.rig.scale.x = this.facing;
    this.rig.position.y = 10;
    this.rig.rotation = 0.35;
    this.frontLeg.rotation = -0.9;
    this.backLeg.rotation = -0.7;
    this.frontArm.rotation = 0.4;
    this.backArm.rotation = 0.3;
    this.headGroup.rotation = 0.25 + slumpBreath * 0.08;
    this.headGroup.position.y = -33 + slumpBreath * 1.2;
    this.dizzyStars.rotation = this.clock * 3.2;
    this.shadow.scale.set(1.25, 1);
  }

  public destroy(): void {
    this.container.destroy({ children: true });
  }
}
