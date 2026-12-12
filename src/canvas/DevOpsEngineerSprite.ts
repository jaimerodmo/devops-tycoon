import { Container, Graphics } from 'pixi.js';
import type { EngineerState } from '../engine/index.ts';
import {
  DESK_STAND_TILE,
  DESK_TILE,
  findIsoPath,
  isoToScreen,
} from './isoMath.ts';
import type { GridPoint } from './isoMath.ts';
import { PALETTE, STROKE_CHUNKY } from './palette.ts';

export type EngineerTool = 'wrench' | 'laptop' | 'coffee';
export type EngineerFxKind = 'dust' | 'spark' | 'steam';

export interface IsoEngineerUpdateParams {
  readonly dt: number;
  readonly engineer: EngineerState;
  readonly blockedTiles: ReadonlySet<string>;
  readonly taskStandTile: GridPoint | null;
  readonly taskFaceTile: GridPoint | null;
  readonly taskTool: EngineerTool | null;
  readonly patrolTiles: readonly GridPoint[];
  readonly isPaused: boolean;
  readonly onEmitFx: (kind: EngineerFxKind, x: number, y: number) => void;
  readonly onRepairComplete: (targetTile: GridPoint) => void;
}

const WALK_TILES_PER_SEC = 1.65;
const SPRINT_TILES_PER_SEC = 5.4;
const WAYPOINT_EPSILON = 0.06;

/**
 * Chunky Jetpack Joyride-styled DevOps Engineer navigating the 2:1 isometric CPD grid
 * with real depth sorting (zIndex = gx + gy + 0.15) and BFS corridor pathfinding.
 * Zero per-frame allocations inside update().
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

  private gx: number = DESK_STAND_TILE.gx;
  private gy: number = DESK_STAND_TILE.gy;
  private facing: 1 | -1 = 1;
  private clock = 0;
  private walkPhase = 0;

  // Corridor pathfinding state
  private activePath: GridPoint[] = [];
  private pathGoalKey = '';

  // Idle patrol state
  private patrolIndex = 0;
  private patrolPauseRemaining = 0.9;

  // Interactive tap-to-maintain command state
  private tapCommand: {
    readonly standTile: GridPoint;
    readonly faceTile: GridPoint;
    readonly tool: EngineerTool;
    readonly onWorkComplete?: () => void;
    workRemaining: number;
    arrived: boolean;
  } | null = null;

  // Engine task completion tracking (fires green checkmark when task finishes)
  private lastEngineTaskFaceTile: GridPoint | null = null;
  private wasRunningEngineTask = false;

  // Pooled FX emission rate limiters
  private dustCooldown = 0;
  private sparkCooldown = 0;
  private steamCooldown = 0;

  constructor() {
    this.buildCharacterRig();
    this.container.addChild(this.shadow, this.rig, this.repairBadge);
    this.syncScreenTransform();
  }

  private buildCharacterRig(): void {
    // Soft directional projected shadow + tight contact shadow on bright technical floor
    this.shadow
      .ellipse(5, 3, 18, 7.5)
      .fill({ color: PALETTE.outline, alpha: 0.16 });
    this.shadow
      .ellipse(0, 0.5, 14, 5.5)
      .fill({ color: PALETTE.outline, alpha: 0.34 });

    // Back leg
    const backLegG = new Graphics();
    backLegG
      .roundRect(-4.5, 0, 9, 12, 3.5)
      .fill({ color: 0x162033 })
      .stroke({ color: PALETTE.outline, width: 2.2 });
    backLegG
      .roundRect(-5, 9, 12, 6, 3)
      .fill({ color: 0x334155 })
      .stroke({ color: PALETTE.outline, width: 2.2 });
    this.backLeg.addChild(backLegG);
    this.backLeg.position.set(-3, -15);

    // Front leg
    const frontLegG = new Graphics();
    frontLegG
      .roundRect(-4.5, 0, 9, 12, 3.5)
      .fill({ color: PALETTE.pants })
      .stroke({ color: PALETTE.outline, width: 2.2 });
    frontLegG
      .roundRect(-4.5, 9, 13, 6, 3)
      .fill({ color: PALETTE.boots })
      .stroke({ color: PALETTE.outline, width: 2.2 });
    this.frontLeg.addChild(frontLegG);
    this.frontLeg.position.set(3, -15);

    // Back arm
    const backArmG = new Graphics();
    backArmG
      .roundRect(-4, 0, 8, 13, 3.5)
      .fill({ color: 0x0369a1 })
      .stroke({ color: PALETTE.outline, width: 2.2 });
    backArmG
      .circle(0, 13, 3.5)
      .fill({ color: PALETTE.skinShade })
      .stroke({ color: PALETTE.outline, width: 1.8 });
    this.backArm.addChild(backArmG);
    this.backArm.position.set(-6, -31);

    // Torso + chunky DevOps tool backpack
    const torsoG = new Graphics();
    torsoG
      .roundRect(-14, -32, 9.5, 17, 4)
      .fill({ color: PALETTE.chassisLight })
      .stroke({ color: PALETTE.outline, width: STROKE_CHUNKY });
    torsoG.roundRect(-12, -29, 4.5, 3.5, 1.5).fill({ color: PALETTE.power });
    torsoG.circle(-9.5, -20.5, 2).fill({ color: PALETTE.ledGreen });

    // Tech hoodie torso
    torsoG
      .roundRect(-9, -33, 19, 20, 6)
      .fill({ color: PALETTE.hoodie })
      .stroke({ color: PALETTE.outline, width: STROKE_CHUNKY });
    torsoG
      .roundRect(-5, -30, 11, 5.5, 3)
      .fill({ color: PALETTE.hoodieLight, alpha: 0.45 });
    torsoG.rect(-8, -18.5, 17, 3).fill({ color: PALETTE.outline });
    torsoG
      .roundRect(-1, -19.5, 6, 4.5, 1.5)
      .fill({ color: PALETTE.power })
      .stroke({ color: PALETTE.outline, width: 1.5 });
    this.torsoGroup.addChild(torsoG);

    // Laptop prop held in front of torso
    const laptopG = new Graphics();
    laptopG
      .roundRect(7, -22, 14, 4, 1.5)
      .fill({ color: PALETTE.chassisLight })
      .stroke({ color: PALETTE.outline, width: 1.8 });
    laptopG
      .poly([17, -22, 23, -33, 20, -34, 14, -22])
      .fill({ color: PALETTE.visor })
      .stroke({ color: PALETTE.outline, width: 1.8 });
    this.laptopProp.addChild(laptopG);
    this.laptopProp.visible = false;
    this.torsoGroup.addChild(this.laptopProp);

    // Chunky head + visor + headset
    const headG = new Graphics();
    headG
      .roundRect(-11, -15, 22, 19, 8)
      .fill({ color: PALETTE.skin })
      .stroke({ color: PALETTE.outline, width: STROKE_CHUNKY });
    headG
      .poly([-11, -10, -8, -19, -1, -16, 4, -20, 9, -15, 11, -10])
      .fill({ color: PALETTE.hair })
      .stroke({ color: PALETTE.outline, width: 2.2 });
    headG
      .roundRect(-1, -10, 13, 7, 3)
      .fill({ color: PALETTE.visor })
      .stroke({ color: PALETTE.outline, width: 2 });
    headG
      .roundRect(1.5, -8.5, 5, 2, 1)
      .fill({ color: 0xf8fafc, alpha: 0.75 });
    headG
      .arc(0, -10, 12, Math.PI * 1.05, Math.PI * 1.95)
      .stroke({ color: PALETTE.outline, width: 3.2 });
    headG
      .roundRect(-13, -10, 6, 9, 3)
      .fill({ color: PALETTE.chassisMid })
      .stroke({ color: PALETTE.outline, width: 2 });
    headG.circle(-10, -5.5, 1.8).fill({ color: PALETTE.compute });
    headG
      .moveTo(-9, -2)
      .lineTo(3, 1)
      .stroke({ color: PALETTE.outline, width: 1.8 });
    this.headGroup.addChild(headG);
    this.headGroup.position.set(1, -34);

    // Sweat drops when fatigued / critical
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

    // Orbiting dizzy stars during burnout lockout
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
      .roundRect(-4, 0, 8, 13, 3.5)
      .fill({ color: PALETTE.hoodieLight })
      .stroke({ color: PALETTE.outline, width: 2.2 });
    frontArmG
      .circle(0, 13, 3.6)
      .fill({ color: PALETTE.skin })
      .stroke({ color: PALETTE.outline, width: 1.8 });
    this.frontArm.addChild(frontArmG);
    this.frontArm.position.set(5, -30);

    // Metallic wrench prop
    const wrenchG = new Graphics();
    wrenchG
      .roundRect(-2, 10, 16, 4.5, 2)
      .fill({ color: PALETTE.wrenchMetal })
      .stroke({ color: PALETTE.outline, width: 2 });
    wrenchG
      .circle(15, 12.2, 5.2)
      .fill({ color: PALETTE.wrenchMetal })
      .stroke({ color: PALETTE.outline, width: 2 });
    wrenchG.rect(15, 9.7, 6, 5).fill({ color: PALETTE.bgDeep });
    this.wrenchProp.addChild(wrenchG);
    this.wrenchProp.visible = false;
    this.frontArm.addChild(this.wrenchProp);

    // Coffee mug prop
    const coffeeG = new Graphics();
    coffeeG
      .roundRect(1, 8, 9, 10, 2.5)
      .fill({ color: PALETTE.coffeeCup })
      .stroke({ color: PALETTE.outline, width: 1.8 });
    coffeeG
      .arc(10, 13, 3, -Math.PI / 2, Math.PI / 2)
      .stroke({ color: PALETTE.outline, width: 1.8 });
    coffeeG.rect(2.5, 10, 6, 3).fill({ color: PALETTE.power });
    this.coffeeProp.addChild(coffeeG);
    this.coffeeProp.visible = false;
    this.frontArm.addChild(this.coffeeProp);

    // Floating compact working pill above head
    const badgeG = new Graphics();
    badgeG
      .roundRect(-11, -11, 22, 17, 6)
      .fill({ color: PALETTE.outline, alpha: 0.88 })
      .stroke({ color: PALETTE.compute, width: 1.8 });
    badgeG.roundRect(-5, -4, 10, 3.8, 1.5).fill({ color: PALETTE.power });
    badgeG.circle(5, -2, 2.6).fill({ color: PALETTE.wrenchMetal });
    this.repairBadge.addChild(badgeG);
    this.repairBadge.position.set(0, -66);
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
   * Sends the DevOps engineer sprinting along isometric aisles to the adjacent tile
   * of a tapped machine or desk, then invokes onWorkComplete to dispatch the real engine action.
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

  public update(params: IsoEngineerUpdateParams): void {
    const {
      dt,
      engineer,
      blockedTiles,
      taskStandTile,
      taskFaceTile,
      taskTool,
      patrolTiles,
      isPaused,
      onEmitFx,
      onRepairComplete,
    } = params;

    const animDt = isPaused ? dt * 0.25 : dt;
    this.clock += animDt;
    this.dustCooldown = Math.max(0, this.dustCooldown - animDt);
    this.sparkCooldown = Math.max(0, this.sparkCooldown - animDt);
    this.steamCooldown = Math.max(0, this.steamCooldown - animDt);

    const isLockedOut =
      engineer.lockoutRemainingTicks > 0 || engineer.stateId === 'lockout';
    const isStressed = engineer.burnout >= 50 && !isLockedOut;

    // Fire green checkmark when an engine task just finished!
    if (this.wasRunningEngineTask && engineer.activeTask === null) {
      this.wasRunningEngineTask = false;
      if (this.lastEngineTaskFaceTile !== null) {
        onRepairComplete(this.lastEngineTaskFaceTile);
        this.lastEngineTaskFaceTile = null;
      }
    }

    // Reset default prop visibility
    this.wrenchProp.visible = false;
    this.laptopProp.visible = false;
    this.coffeeProp.visible = false;
    this.sweatProp.visible = isStressed;
    this.dizzyStars.visible = isLockedOut;
    this.repairBadge.visible = false;

    if (isStressed) {
      const bounce = Math.abs(
        Math.sin(this.clock * (engineer.burnout >= 80 ? 8 : 5)),
      );
      this.sweatProp.position.y = bounce * 4;
      this.sweatProp.alpha = 0.6 + bounce * 0.4;
    }

    // 1. Priority 1: Burnout lockout
    if (isLockedOut) {
      this.tapCommand = null;
      this.activePath = [];
      this.applyLockoutPose();
      this.syncScreenTransform();
      return;
    }

    // 2. Priority 2: Engine active task (install / repair / clean logs / reboot / coffee)
    if (engineer.activeTask !== null && taskTool !== null && taskStandTile) {
      this.tapCommand = null;
      this.wasRunningEngineTask = taskTool !== 'coffee';
      this.lastEngineTaskFaceTile = taskFaceTile ?? taskStandTile;

      this.setPathTo(taskStandTile, blockedTiles);
      const arrived = this.stepAlongPath(
        SPRINT_TILES_PER_SEC,
        isPaused ? 0 : dt,
        true,
        onEmitFx,
      );

      if (arrived) {
        this.faceTowardsTile(taskFaceTile ?? DESK_TILE);
        this.applyWorkingPose(taskTool, onEmitFx);
      }
      this.repairBadge.visible = taskTool !== 'coffee';
      this.syncScreenTransform();
      return;
    }

    // 3. Priority 3: Player tapped a machine or desk -> sprint, work briefly, trigger real engine action!
    if (this.tapCommand !== null) {
      const cmd = this.tapCommand;
      if (!cmd.arrived) {
        this.setPathTo(cmd.standTile, blockedTiles);
        const reached = this.stepAlongPath(
          SPRINT_TILES_PER_SEC,
          dt,
          true,
          onEmitFx,
        );
        if (reached) {
          cmd.arrived = true;
        }
        this.repairBadge.visible = cmd.tool !== 'coffee';
      } else {
        cmd.workRemaining -= dt;
        this.faceTowardsTile(cmd.faceTile);
        this.applyWorkingPose(cmd.tool, onEmitFx);
        this.repairBadge.visible = cmd.tool !== 'coffee';
        if (cmd.workRemaining <= 0) {
          const callback = cmd.onWorkComplete;
          const faceTile = cmd.faceTile;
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

    // 4. Priority 4: Idle patrol between DevOps desk and installed equipment aisles
    if (patrolTiles.length > 0 && !isPaused) {
      const safeIndex = this.patrolIndex % patrolTiles.length;
      const targetTile = patrolTiles[safeIndex];
      this.setPathTo(targetTile, blockedTiles);

      const arrived = this.stepAlongPath(
        WALK_TILES_PER_SEC,
        dt,
        false,
        onEmitFx,
      );
      if (arrived) {
        this.patrolPauseRemaining -= dt;
        this.applyIdlePose();
        if (this.patrolPauseRemaining <= 0) {
          this.patrolIndex = (safeIndex + 1) % patrolTiles.length;
          this.patrolPauseRemaining = 1.2 + (this.patrolIndex % 3) * 0.45;
          this.pathGoalKey = '';
        }
      }
    } else {
      this.applyIdlePose();
    }

    this.syncScreenTransform();
  }

  private stepAlongPath(
    tilesPerSec: number,
    dt: number,
    isSprinting: boolean,
    onEmitFx: (kind: EngineerFxKind, x: number, y: number) => void,
  ): boolean {
    if (this.activePath.length === 0) return true;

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

    if (dt <= 0) return false;

    const step = Math.min(dist, tilesPerSec * dt);
    this.gx += (dgx / dist) * step;
    this.gy += (dgy / dist) * step;

    const dScreenX = dgx - dgy;
    if (Math.abs(dScreenX) > 0.01) {
      this.facing = dScreenX >= 0 ? 1 : -1;
    }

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
    this.headGroup.position.y = -34 - bounce * 1.2;
    this.shadow.scale.set(1 - bounce * 0.18, 1);

    if (isSprinting && this.dustCooldown <= 0) {
      this.dustCooldown = 0.15;
      const worldPos = isoToScreen(this.gx, this.gy);
      onEmitFx('dust', worldPos.x - this.facing * 8, worldPos.y - 2);
    }

    return false;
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
    this.headGroup.position.y = -34 + breath * 0.8;
    this.shadow.scale.set(1, 1);
  }

  private applyWorkingPose(
    tool: EngineerTool,
    onEmitFx: (kind: EngineerFxKind, x: number, y: number) => void,
  ): void {
    const worldPos = isoToScreen(this.gx, this.gy);
    this.rig.scale.x = this.facing;
    this.rig.position.y = 0;
    this.frontLeg.rotation = -0.12;
    this.backLeg.rotation = 0.12;
    this.shadow.scale.set(1.05, 1);

    if (tool === 'wrench') {
      this.wrenchProp.visible = true;
      const swing = Math.sin(this.clock * 16);
      this.rig.rotation = 0.06 + swing * 0.04;
      this.frontArm.rotation = -1.15 + swing * 0.68;
      this.backArm.rotation = -0.4;
      this.headGroup.rotation = -0.08 + swing * 0.05;
      this.headGroup.position.y = -34;
      this.repairBadge.position.y = -66 + Math.sin(this.clock * 8) * 3;

      if (swing > 0.8 && this.sparkCooldown <= 0) {
        this.sparkCooldown = 0.2;
        onEmitFx('spark', worldPos.x + this.facing * 18, worldPos.y - 32);
      }
    } else if (tool === 'laptop') {
      this.laptopProp.visible = true;
      const tap = Math.sin(this.clock * 24);
      this.rig.rotation = 0.04;
      this.frontArm.rotation = -0.78 + tap * 0.16;
      this.backArm.rotation = -0.72 - tap * 0.16;
      this.headGroup.rotation = 0.14;
      this.headGroup.position.y = -33.5 + Math.abs(tap) * 0.6;
      this.repairBadge.position.y = -66 + Math.sin(this.clock * 6) * 2.5;

      if (this.sparkCooldown <= 0) {
        this.sparkCooldown = 0.32;
        onEmitFx('spark', worldPos.x + this.facing * 16, worldPos.y - 30);
      }
    } else {
      this.coffeeProp.visible = true;
      const sip = Math.sin(this.clock * 2.4);
      this.rig.rotation = -0.04;
      this.frontArm.rotation = -0.7 - Math.max(0, sip) * 0.45;
      this.backArm.rotation = 0.1;
      this.headGroup.rotation = -0.05 + Math.max(0, sip) * 0.1;
      this.headGroup.position.y = -34 + sip * 0.8;

      if (this.steamCooldown <= 0) {
        this.steamCooldown = 0.35;
        onEmitFx('steam', worldPos.x + this.facing * 10, worldPos.y - 34);
      }
    }
  }

  private applyLockoutPose(): void {
    const slumpBreath = Math.sin(this.clock * 3.5);
    this.rig.scale.x = this.facing;
    this.rig.position.y = 9;
    this.rig.rotation = 0.35;
    this.frontLeg.rotation = -0.9;
    this.backLeg.rotation = -0.7;
    this.frontArm.rotation = 0.4;
    this.backArm.rotation = 0.3;
    this.headGroup.rotation = 0.25 + slumpBreath * 0.08;
    this.headGroup.position.y = -32 + slumpBreath * 1.2;
    this.dizzyStars.rotation = this.clock * 3.2;
    this.shadow.scale.set(1.25, 1);
  }
}
