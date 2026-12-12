import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { Application } from 'pixi.js';
import { HARDWARE_BY_ID } from '../data/index.ts';
import type { GameState, HardwareInstance } from '../engine/index.ts';
import { DevOpsEngineerSprite } from './DevOpsEngineerSprite.ts';
import type { EngineerFxKind, EngineerTool } from './DevOpsEngineerSprite.ts';
import {
  buildAcUnitSprite,
  buildDeliveryCrateSprite,
  buildFirewallGatewaySprite,
  buildRackServerSprite,
  buildSwitchSprite,
  buildTowerServerSprite,
  buildUpsSprite,
} from './hardwareSprites.ts';
import type {
  AnimatedMachineHandle,
  SpriteTextStyles,
} from './hardwareSprites.ts';
import {
  getThermalVisual,
  PALETTE,
  STROKE_CHUNKY,
  STROKE_HEAVY,
} from './palette.ts';

interface Point2D {
  readonly x: number;
  readonly y: number;
}

interface TrafficParticle {
  readonly graphic: Graphics;
  progress: number;
  speed: number;
  routeIndex: number;
}

interface FxParticle {
  readonly graphic: Graphics;
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

interface RoomLayout {
  readonly width: number;
  readonly height: number;
  readonly isCompact: boolean;
  readonly roomLeft: number;
  readonly roomRight: number;
  readonly roomTop: number;
  readonly roomBottom: number;
  readonly floorY: number;
  readonly walkwayY: number;
  readonly firewallRect: {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  };
  readonly acSlots: readonly {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  }[];
  readonly towerZone: {
    readonly x: number;
    readonly w: number;
    readonly floorY: number;
  };
  readonly rackRect: {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  };
  readonly coffeeX: number;
}

// Strict mobile GPU particle cap: 18 traffic + 14 FX = 32 total particles max!
const MAX_TRAFFIC_PARTICLES = 18;
const MAX_FX_PARTICLES = 14;
const HEAT_WAVE_COUNT = 4;

/**
 * Side-view Jetpack Joyride-inspired 2D server room scene in PixiJS 8.
 * Renders every purchased machine physically with distinct silhouettes & live animations,
 * plus an animated DevOps Engineer who patrols the room and sprints to repair tapped machines.
 * Zero per-frame Graphics/Text allocations inside ticker; strict <= 32 particle cap.
 */
export class ServerRoomScene {
  private readonly app: Application;
  private readonly onSelectHardware: (id: string | null) => void;

  private readonly root = new Container();
  private readonly backgroundLayer = new Graphics();
  private readonly thermalOverlay = new Graphics();
  private readonly heatWavesLayer = new Container();
  private readonly rackLayer = new Graphics();
  private readonly cableLayer = new Graphics();
  private readonly hardwareLayer = new Container();
  private readonly particleLayer = new Container();
  private readonly engineerLayer = new Container();
  private readonly labelLayer = new Container();

  private readonly engineerSprite = new DevOpsEngineerSprite();
  private readonly trafficParticles: TrafficParticle[] = [];
  private readonly fxParticles: FxParticle[] = [];
  private readonly heatWaves: Graphics[] = [];

  private readonly titleStyle: TextStyle;
  private readonly spriteStyles: SpriteTextStyles;

  private state: GameState | null = null;
  private selectedHardwareId: string | null = null;
  private layout: RoomLayout;

  private machineHandles: AnimatedMachineHandle[] = [];
  private machineAnchorById = new Map<string, number>();
  private patrolWaypoints: number[] = [];
  private firewallTarget: Point2D = { x: 0, y: 0 };
  private switchTarget: Point2D = { x: 0, y: 0 };
  private serverTargets: Point2D[] = [];

  private animClock = 0;
  private acEmitClock = 0;
  private smokeEmitClock = 0;
  private fxRngStep = 1;
  private destroyed = false;

  constructor(
    app: Application,
    onSelectHardware: (id: string | null) => void,
  ) {
    this.app = app;
    this.onSelectHardware = onSelectHardware;

    this.titleStyle = new TextStyle({
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: 11,
      fontWeight: '700',
      fill: 0xcbd5e1,
      letterSpacing: 0.8,
    });

    this.spriteStyles = {
      label: new TextStyle({
        fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
        fontSize: 11.5,
        fontWeight: '700',
        fill: 0xf8fafc,
      }),
      mono: new TextStyle({
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: 10,
        fill: 0x94a3b8,
      }),
      smallMono: new TextStyle({
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: 9.5,
        fontWeight: '600',
        fill: 0x94a3b8,
      }),
      dangerMono: new TextStyle({
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: 10,
        fontWeight: '700',
        fill: PALETTE.dangerSoft,
      }),
    };

    this.engineerLayer.addChild(this.engineerSprite.container);

    this.root.addChild(
      this.backgroundLayer,
      this.thermalOverlay,
      this.heatWavesLayer,
      this.rackLayer,
      this.cableLayer,
      this.hardwareLayer,
      this.particleLayer,
      this.engineerLayer,
      this.labelLayer,
    );

    this.app.stage.addChild(this.root);

    this.layout = this.computeLayout(
      Math.max(1, app.renderer.width),
      Math.max(1, app.renderer.height),
    );

    this.initPools();
    this.app.ticker.add(this.handleTick);
  }

  private initPools(): void {
    // 1. Pooled traffic packets (white rounded capsule recolored via .tint — zero redraws!)
    for (let i = 0; i < MAX_TRAFFIC_PARTICLES; i++) {
      const g = new Graphics();
      g.roundRect(-4.5, -2.5, 9, 5, 2.5)
        .fill({ color: 0xffffff })
        .stroke({ color: PALETTE.outline, width: 1.4 });
      g.visible = false;
      this.particleLayer.addChild(g);
      this.trafficParticles.push({
        graphic: g,
        progress: (i / MAX_TRAFFIC_PARTICLES) % 1,
        speed: 0.36 + (i % 5) * 0.055,
        routeIndex: i,
      });
    }

    // 2. Pooled environmental & action FX sprites (A/C cold mist, PSU smoke/sparks, dust, steam)
    for (let i = 0; i < MAX_FX_PARTICLES; i++) {
      const g = new Graphics();
      g.circle(0, 0, 5)
        .fill({ color: 0xffffff })
        .stroke({ color: PALETTE.outline, width: 1.2, alpha: 0.45 });
      g.visible = false;
      this.particleLayer.addChild(g);
      this.fxParticles.push({
        graphic: g,
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        startScale: 1,
        endScale: 0.2,
      });
    }

    // 3. Pre-allocated heat shimmer waves (toggled when roomTempC >= 36°C)
    for (let i = 0; i < HEAT_WAVE_COUNT; i++) {
      const wave = new Graphics();
      wave
        .moveTo(0, 0)
        .bezierCurveTo(10, -8, -10, -18, 4, -28)
        .stroke({ color: 0xf97316, width: 2.5, alpha: 0.55 });
      wave.visible = false;
      this.heatWavesLayer.addChild(wave);
      this.heatWaves.push(wave);
    }
  }

  private nextPseudoRand(): number {
    // Deterministic lightweight LCG purely for cosmetic particle scatter (no Math.random dependency needed)
    this.fxRngStep = (this.fxRngStep * 1664525 + 1013904223) >>> 0;
    return this.fxRngStep / 0xffffffff;
  }

  private spawnFxParticle(config: {
    readonly x: number;
    readonly y: number;
    readonly vx: number;
    readonly vy: number;
    readonly tint: number;
    readonly maxLife: number;
    readonly startScale: number;
    readonly endScale: number;
  }): void {
    const slot = this.fxParticles.find((p) => !p.active);
    if (!slot) return;
    slot.active = true;
    slot.x = config.x;
    slot.y = config.y;
    slot.vx = config.vx;
    slot.vy = config.vy;
    slot.life = 0;
    slot.maxLife = config.maxLife;
    slot.startScale = config.startScale;
    slot.endScale = config.endScale;
    slot.graphic.tint = config.tint;
    slot.graphic.position.set(slot.x, slot.y);
    slot.graphic.scale.set(slot.startScale);
    slot.graphic.alpha = 0.85;
    slot.graphic.visible = true;
  }

  private readonly emitEngineerFx = (
    kind: EngineerFxKind,
    x: number,
    y: number,
  ): void => {
    const jitter = (this.nextPseudoRand() - 0.5) * 18;
    if (kind === 'dust') {
      this.spawnFxParticle({
        x,
        y,
        vx: jitter * 0.8,
        vy: -16 - this.nextPseudoRand() * 14,
        tint: 0x94a3b8,
        maxLife: 0.45,
        startScale: 0.8,
        endScale: 0.15,
      });
    } else if (kind === 'spark') {
      this.spawnFxParticle({
        x,
        y,
        vx: jitter * 2.6,
        vy: -42 - this.nextPseudoRand() * 30,
        tint: PALETTE.gold,
        maxLife: 0.35,
        startScale: 0.65,
        endScale: 0.1,
      });
    } else {
      // Coffee steam
      this.spawnFxParticle({
        x,
        y,
        vx: jitter * 0.4,
        vy: -24 - this.nextPseudoRand() * 10,
        tint: 0xe2e8f0,
        maxLife: 0.85,
        startScale: 0.55,
        endScale: 1.15,
      });
    }
  };

  private computeLayout(width: number, height: number): RoomLayout {
    const isCompact = width < 700;
    const topBand = isCompact ? 122 : 76;
    const bottomBand = isCompact ? 86 : 80;
    const usableH = Math.max(280, height - topBand - bottomBand);

    if (isCompact) {
      const roomLeft = 10;
      const roomRight = width - 10;
      const roomW = Math.max(260, roomRight - roomLeft);
      const roomTop = topBand + 4;
      const roomBottom = Math.min(height - bottomBand, roomTop + Math.min(620, usableH));
      const walkwayBand = 68;
      const floorY = roomBottom - walkwayBand;
      const walkwayY = roomBottom - 16;

      // Upper wall row: Firewall on left + 2 Wall Split A/C slots on right
      const upperY = roomTop + 30;
      const fwW = Math.min(108, Math.max(88, Math.round(roomW * 0.29)));
      const fwH = 54;
      const acAreaX = roomLeft + 8 + fwW + 8;
      const acAreaW = roomRight - 8 - acAreaX;
      const acGap = 8;
      const acW = Math.max(82, Math.floor((acAreaW - acGap) / 2));
      const acH = 50;

      // Floor bay on left (Recycled Towers) + 12U Rack on right
      const towerZoneW = Math.min(104, Math.max(84, Math.round(roomW * 0.28)));
      const rackX = roomLeft + 8 + towerZoneW + 8;
      const rackW = Math.max(168, roomRight - 8 - rackX);
      const rackTop = upperY + fwH + 12;
      const rackH = Math.max(210, floorY - rackTop);

      return {
        width,
        height,
        isCompact,
        roomLeft,
        roomRight,
        roomTop,
        roomBottom,
        floorY,
        walkwayY,
        firewallRect: { x: roomLeft + 8, y: upperY, w: fwW, h: fwH },
        acSlots: [
          { x: acAreaX, y: upperY + 2, w: acW, h: acH },
          { x: acAreaX + acW + acGap, y: upperY + 2, w: acW, h: acH },
        ],
        towerZone: {
          x: roomLeft + 8,
          w: towerZoneW,
          floorY,
        },
        rackRect: { x: rackX, y: rackTop, w: rackW, h: rackH },
        coffeeX: roomLeft + 34,
      };
    }

    // Desktop / tablet wide laboratory cutaway
    const roomW = Math.min(1060, Math.max(660, width - 48));
    const roomLeft = Math.round((width - roomW) / 2);
    const roomRight = roomLeft + roomW;
    const roomH = Math.min(560, Math.max(360, usableH - 12));
    const roomTop = Math.round(topBand + (usableH - roomH) / 2);
    const roomBottom = roomTop + roomH;
    const walkwayBand = 74;
    const floorY = roomBottom - walkwayBand;
    const walkwayY = roomBottom - 18;

    const fwW = 148;
    const fwH = 78;
    const fwX = roomLeft + 20;
    const fwY = Math.round(roomTop + 62);

    // 2 chunky wall A/C slots centered/right along upper wall
    const acW = 160;
    const acH = 54;
    const acY = roomTop + 34;
    const rackW = Math.min(410, Math.max(310, Math.round(roomW * 0.42)));
    const rackX = roomRight - rackW - 22;
    const rackTop = acY + acH + 18;
    const rackH = Math.max(240, floorY - rackTop);

    const towerZoneX = fwX + fwW + 18;
    const towerZoneW = Math.max(120, rackX - towerZoneX - 20);

    return {
      width,
      height,
      isCompact,
      roomLeft,
      roomRight,
      roomTop,
      roomBottom,
      floorY,
      walkwayY,
      firewallRect: { x: fwX, y: fwY, w: fwW, h: fwH },
      acSlots: [
        { x: Math.round(towerZoneX + 10), y: acY, w: acW, h: acH },
        { x: Math.round(rackX + rackW - acW - 14), y: acY, w: acW, h: acH },
      ],
      towerZone: {
        x: towerZoneX,
        w: towerZoneW,
        floorY,
      },
      rackRect: { x: rackX, y: rackTop, w: rackW, h: rackH },
      coffeeX: fwX + 38,
    };
  }

  public resize(width: number, height: number): void {
    if (this.destroyed || width <= 0 || height <= 0) return;
    this.layout = this.computeLayout(width, height);
    this.redrawAll();
  }

  public updateState(state: GameState, selectedHardwareId: string | null): void {
    if (this.destroyed) return;
    this.state = state;
    this.selectedHardwareId = selectedHardwareId;
    this.redrawAll();
  }

  private redrawAll(): void {
    this.drawRoomArchitecture();
    this.drawRackAndProps();
    this.drawMachinesAndCables();
    this.positionHeatWaves();
  }

  /**
   * Draws the Jetpack Joyride side-view datacenter cutaway: riveted lab wall panels,
   * overhead cable tray, ceiling lights, hazard strips, A/C wall brackets, and perforated floor walkway.
   */
  private drawRoomArchitecture(): void {
    const {
      width,
      height,
      roomLeft,
      roomRight,
      roomTop,
      roomBottom,
      floorY,
      acSlots,
      isCompact,
    } = this.layout;
    const roomW = roomRight - roomLeft;
    const roomH = roomBottom - roomTop;
    const g = this.backgroundLayer;
    g.clear();

    // Deep slate exterior background
    g.rect(0, 0, width, height).fill({ color: PALETTE.bgDeep });

    // Subtle exterior structural girders
    const girderStep = isCompact ? 42 : 64;
    for (let gx = 0; gx < width; gx += girderStep) {
      g.moveTo(gx, 0)
        .lineTo(gx, height)
        .stroke({ color: 0x162033, width: 1, alpha: 0.5 });
    }

    // Room cutaway interior wall
    g.roundRect(roomLeft, roomTop, roomW, roomH, 14)
      .fill({ color: PALETTE.wallBase })
      .stroke({ color: PALETTE.outline, width: STROKE_HEAVY });

    // Metallic back wall panel plates with chunky rivets
    const wallTop = roomTop + 26;
    const wallH = floorY - wallTop;
    const panelW = isCompact ? 74 : 112;
    for (let px = roomLeft + 6; px < roomRight - 10; px += panelW) {
      const pw = Math.min(panelW - 6, roomRight - 6 - px);
      if (pw < 20) continue;
      g.roundRect(px, wallTop + 6, pw, wallH - 16, 6)
        .fill({ color: PALETTE.wallPanel })
        .stroke({ color: PALETTE.outline, width: 1.8 });

      // Top highlight seam + corner bolts
      g.rect(px + 3, wallTop + 8, pw - 6, 3).fill({
        color: PALETTE.wallHighlight,
        alpha: 0.45,
      });
      g.circle(px + 7, wallTop + 14, 1.8).fill({ color: 0x475569 });
      g.circle(px + pw - 7, wallTop + 14, 1.8).fill({ color: 0x475569 });
      g.circle(px + 7, floorY - 18, 1.8).fill({ color: 0x475569 });
      g.circle(px + pw - 7, floorY - 18, 1.8).fill({ color: 0x475569 });
    }

    // Horizontal laboratory accent rail across mid-wall
    const midWallY = Math.round(wallTop + wallH * 0.52);
    g.rect(roomLeft + 3, midWallY, roomW - 6, 8)
      .fill({ color: PALETTE.ceilingBeam })
      .stroke({ color: PALETTE.outline, width: 1.8 });
    g.rect(roomLeft + 5, midWallY + 2, roomW - 10, 2).fill({
      color: PALETTE.compute,
      alpha: 0.25,
    });

    // Overhead industrial ceiling beam & cable ladder tray
    g.roundRect(roomLeft + 2, roomTop + 2, roomW - 4, 24, 10)
      .fill({ color: PALETTE.ceilingBeam })
      .stroke({ color: PALETTE.outline, width: STROKE_CHUNKY });

    // Overhead fluorescent light fixtures + soft light cones (zero filters!)
    const lightCount = isCompact ? 2 : 4;
    for (let i = 0; i < lightCount; i++) {
      const lx =
        roomLeft + Math.round(((i + 0.5) / lightCount) * roomW);
      const fixtureW = isCompact ? 42 : 56;
      g.roundRect(lx - fixtureW / 2, roomTop + 22, fixtureW, 6, 3)
        .fill({ color: 0xe0f2fe })
        .stroke({ color: PALETTE.outline, width: 1.8 });
      // Subtle translucent volumetric light beam cone
      g.poly([
        lx - fixtureW / 2 + 4,
        roomTop + 28,
        lx + fixtureW / 2 - 4,
        roomTop + 28,
        lx + fixtureW * 1.15,
        floorY,
        lx - fixtureW * 1.15,
        floorY,
      ]).fill({ color: 0x38bdf8, alpha: 0.03 });
    }

    // Empty A/C wall mounting bracket silhouettes (clearly shows where purchased A/C units bolt in!)
    for (const slot of acSlots) {
      g.roundRect(slot.x, slot.y, slot.w, slot.h, 8)
        .fill({ color: PALETTE.wallShadow, alpha: 0.35 })
        .stroke({ color: 0x334155, width: 1.5 });
      g.moveTo(slot.x + 12, slot.y + slot.h / 2)
        .lineTo(slot.x + slot.w - 12, slot.y + slot.h / 2)
        .stroke({ color: 0x334155, width: 2 });
    }

    // Baseboard industrial yellow/black hazard trim right above floor
    const hazardH = 9;
    g.rect(roomLeft + 2, floorY - hazardH, roomW - 4, hazardH)
      .fill({ color: PALETTE.hazardYellow })
      .stroke({ color: PALETTE.outline, width: 2 });
    const stripeW = 14;
    for (let sx = roomLeft + 4; sx < roomRight - 8; sx += stripeW * 2) {
      const sw = Math.min(stripeW, roomRight - 4 - sx);
      g.poly([
        sx,
        floorY - hazardH,
        sx + sw,
        floorY - hazardH,
        Math.min(roomRight - 4, sx + sw - 5),
        floorY,
        Math.max(roomLeft + 2, sx - 5),
        floorY,
      ]).fill({ color: PALETTE.hazardDark });
    }

    // Raised datacenter perforated floor walkway (where the DevOps character runs!)
    const floorH = roomBottom - floorY;
    g.roundRect(roomLeft + 2, floorY, roomW - 4, floorH - 2, 10)
      .fill({ color: PALETTE.floorTop })
      .stroke({ color: PALETTE.outline, width: STROKE_HEAVY });

    // Perspective floor tiles + highlight edge
    g.rect(roomLeft + 4, floorY + 2, roomW - 8, 5).fill({
      color: 0x475569,
      alpha: 0.55,
    });
    const tileStep = isCompact ? 46 : 64;
    for (let tx = roomLeft + tileStep; tx < roomRight - 8; tx += tileStep) {
      g.moveTo(tx, floorY + 2)
        .lineTo(tx - 10, roomBottom - 3)
        .stroke({ color: PALETTE.outline, width: 1.8, alpha: 0.6 });
    }
    // Mid-walkway horizontal tile seam
    const midFloorY = floorY + Math.round(floorH * 0.45);
    g.moveTo(roomLeft + 4, midFloorY)
      .lineTo(roomRight - 4, midFloorY)
      .stroke({ color: PALETTE.outline, width: 1.5, alpha: 0.45 });

    // Ambient thermal room tint
    const thermal = getThermalVisual(this.state?.room.temperatureC ?? 22);
    this.thermalOverlay.clear();
    this.thermalOverlay
      .roundRect(roomLeft + 2, roomTop + 2, roomW - 4, roomH - 4, 12)
      .fill({ color: thermal.tintColor, alpha: thermal.tintAlpha });
  }

  /**
   * Draws the chunky 12U industrial server rack cabinet + coffee/tool station prop.
   */
  private drawRackAndProps(): void {
    const { rackRect, floorY, coffeeX, isCompact } = this.layout;
    const g = this.rackLayer;
    g.clear();

    // Chunky Coffee / DevOps Tool Station on far-left floor edge (visible on desktop or when tower bay has space)
    if (!isCompact) {
      const tableX = coffeeX - 24;
      const tableY = floorY - 38;
      // Steel workbench legs
      g.rect(tableX + 4, tableY + 10, 5, 28)
        .fill({ color: PALETTE.chassisMid })
        .stroke({ color: PALETTE.outline, width: 2 });
      g.rect(tableX + 39, tableY + 10, 5, 28)
        .fill({ color: PALETTE.chassisMid })
        .stroke({ color: PALETTE.outline, width: 2 });
      // Workbench top
      g.roundRect(tableX, tableY, 48, 10, 3)
        .fill({ color: PALETTE.chassisLight })
        .stroke({ color: PALETTE.outline, width: STROKE_CHUNKY });
      // Chunky Espresso / Coffee Maker on top
      g.roundRect(tableX + 10, tableY - 22, 22, 22, 4)
        .fill({ color: 0x334155 })
        .stroke({ color: PALETTE.outline, width: 2.2 });
      g.rect(tableX + 14, tableY - 12, 14, 10).fill({ color: PALETTE.rackInner });
      g.roundRect(tableX + 17, tableY - 9, 8, 7, 1.5).fill({
        color: PALETTE.coffeeCup,
      });
      g.circle(tableX + 16, tableY - 17, 2.2).fill({ color: PALETTE.ledGreen });
      g.circle(tableX + 24, tableY - 17, 2.2).fill({ color: PALETTE.power });
    }

    // Main 12U Industrial Server Rack Cabinet
    const { x, y, w, h } = rackRect;
    // Drop shadow behind rack
    g.roundRect(x + 5, y + 6, w, h, 10).fill({
      color: PALETTE.outline,
      alpha: 0.45,
    });

    // Heavy leveling feet resting on floorY
    g.roundRect(x + 10, y + h - 4, 22, 8, 3)
      .fill({ color: PALETTE.chassisMid })
      .stroke({ color: PALETTE.outline, width: 2 });
    g.roundRect(x + w - 32, y + h - 4, 22, 8, 3)
      .fill({ color: PALETTE.chassisMid })
      .stroke({ color: PALETTE.outline, width: 2 });

    // Outer steel rack cabinet body
    g.roundRect(x, y, w, h, 10)
      .fill({ color: PALETTE.rackFrame })
      .stroke({ color: PALETTE.outline, width: STROKE_HEAVY });

    // Top metallic cabinet cap highlight
    g.roundRect(x + 3, y + 3, w - 6, 20, 7).fill({
      color: PALETTE.ceilingBeam,
    });

    // Inner recessed rack bay
    const railW = isCompact ? 14 : 20;
    const headerH = 26;
    const innerX = x + railW;
    const innerY = y + headerH;
    const innerW = w - railW * 2;
    const innerH = h - headerH - 10;

    g.roundRect(innerX, innerY, innerW, innerH, 6)
      .fill({ color: PALETTE.rackInner })
      .stroke({ color: PALETTE.outline, width: 2 });

    // 12U tick marks and bolt holes along both steel mounting rails
    const totalU = this.state?.room.maxRackUnits ?? 12;
    const uHeight = innerH / totalU;
    for (let i = 0; i < totalU; i++) {
      const cy = innerY + i * uHeight + uHeight / 2;
      g.circle(x + railW / 2, cy, 2).fill({ color: 0x64748b });
      g.circle(x + w - railW / 2, cy, 2).fill({ color: 0x64748b });
      if (i > 0) {
        const ly = innerY + i * uHeight;
        g.moveTo(x + 3, ly)
          .lineTo(innerX - 2, ly)
          .moveTo(innerX + innerW + 2, ly)
          .lineTo(x + w - 3, ly)
          .stroke({ color: PALETTE.rackRail, width: 1 });
      }
    }
  }

  /**
   * Instantiates physical sprites for every owned & in-transit machine + cables + minimal headers.
   * Only runs on state/resize updates (never inside app.ticker).
   */
  private drawMachinesAndCables(): void {
    for (const child of this.hardwareLayer.removeChildren()) {
      child.destroy({ children: true });
    }
    for (const child of this.labelLayer.removeChildren()) {
      child.destroy({ children: true });
    }
    this.cableLayer.clear();
    this.machineHandles = [];
    this.machineAnchorById.clear();
    this.serverTargets = [];

    const state = this.state;
    const {
      roomLeft,
      roomRight,
      roomTop,
      firewallRect,
      acSlots,
      towerZone,
      rackRect,
      isCompact,
    } = this.layout;

    // Ceiling status bar labels (Room telemetry & live thermometer)
    const tempC = state?.room.temperatureC ?? 22;
    const thermal = getThermalVisual(tempC);
    const usedU = state?.room.usedRackUnits ?? 0;
    const maxU = state?.room.maxRackUnits ?? 12;
    const powerW = Math.round(state?.room.currentPowerWatts ?? 0);

    const roomTitle = new Text({
      text: `SALA BARE METAL · ${usedU}/${maxU}U · ${powerW}W`,
      style: this.titleStyle,
    });
    roomTitle.position.set(roomLeft + 12, roomTop + 7);
    this.labelLayer.addChild(roomTitle);

    const tempBadge = new Text({
      text: `${tempC.toFixed(1)}°C ${thermal.label}`,
      style: new TextStyle({
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: 10.5,
        fontWeight: '700',
        fill: thermal.badgeColor,
      }),
    });
    tempBadge.anchor.set(1, 0);
    tempBadge.position.set(roomRight - 12, roomTop + 7);
    this.labelLayer.addChild(tempBadge);

    if (!state) return;

    const incidentHardwareIds = new Set(
      state.activeIncidents
        .map((inc) => inc.targetHardwareId)
        .filter((id): id is string => id !== null),
    );
    const hasTrafficSpike = state.activeIncidents.some(
      (inc) => inc.incidentId === 'inc_traffic_spike',
    );
    const hasGigabitSwitch = state.hardware.some(
      (u) => u.hardwareId === 'hw_switch_gigabit' && u.status === 'ONLINE',
    );
    const primarySwitch =
      state.hardware.find((u) => u.category === 'network') ?? null;

    // 1. Edge Firewall / Fiber Ingress Gateway (always visible on left bulkhead)
    const fwHandle = buildFirewallGatewaySprite({
      x: firewallRect.x,
      y: firewallRect.y,
      w: firewallRect.w,
      h: firewallRect.h,
      incomingRps: state.traffic.incomingRps,
      networkDroppedRps: state.traffic.networkDroppedRps,
      rateLimitActive: state.traffic.rateLimitRemainingTicks > 0,
      isGigabitUpgraded: hasGigabitSwitch,
      hasTrafficSpike,
      styles: this.spriteStyles,
      onTap: () => {
        if (primarySwitch) {
          this.onSelectHardware(primarySwitch.id);
        }
        this.engineerSprite.commandGoToMachine(
          firewallRect.x + firewallRect.w / 2,
          'laptop',
          2.6,
        );
      },
    });
    this.hardwareLayer.addChild(fwHandle.container);
    this.machineHandles.push(fwHandle);
    this.firewallTarget = fwHandle.center;

    // Helper for tapping any physical machine: selects it AND sends DevOps engineer sprinting to repair/inspect!
    const handleMachineTap = (
      unit: HardwareInstance,
      anchorX: number,
      hasIncident: boolean,
    ): void => {
      this.onSelectHardware(unit.id);
      const needsWrench =
        hasIncident ||
        unit.status === 'AWAITING_INSTALL' ||
        unit.status === 'OFFLINE_BROKEN' ||
        unit.status === 'NETWORK_ISOLATED' ||
        unit.status === 'THERMAL_THROTTLED' ||
        unit.status === 'THERMAL_SHUTDOWN';
      this.engineerSprite.commandGoToMachine(
        anchorX,
        needsWrench ? 'wrench' : 'laptop',
        2.8,
      );
    };

    // 2. Physical Wall-Mounted Split A/C Units (hw_cooling_ac_basic) + pending A/C crates
    const acUnits = state.hardware.filter((u) => u.category === 'cooling');
    const pendingAc = state.pendingDeliveries.filter(
      (d) => d.hardwareId === 'hw_cooling_ac_basic',
    );
    for (let i = 0; i < acSlots.length; i++) {
      const slot = acSlots[i];
      if (i < acUnits.length) {
        const unit = acUnits[i];
        const anchorX = slot.x + slot.w / 2;
        const handle = buildAcUnitSprite({
          unit,
          x: slot.x,
          y: slot.y,
          w: slot.w,
          h: slot.h,
          roomTempC: tempC,
          isSelected: unit.id === this.selectedHardwareId,
          styles: this.spriteStyles,
          onSelect: () => handleMachineTap(unit, anchorX, false),
        });
        this.hardwareLayer.addChild(handle.container);
        this.machineHandles.push(handle);
        this.machineAnchorById.set(unit.id, anchorX);
      } else {
        const pendingIdx = i - acUnits.length;
        if (pendingIdx >= 0 && pendingIdx < pendingAc.length) {
          const crate = buildDeliveryCrateSprite({
            delivery: pendingAc[pendingIdx],
            x: slot.x,
            y: slot.y,
            w: slot.w,
            h: slot.h,
            styles: this.spriteStyles,
          });
          this.hardwareLayer.addChild(crate.container);
          this.machineHandles.push(crate);
        } else {
          const emptyHint = new Text({
            text: `SLOT A/C #${i + 1}`,
            style: this.spriteStyles.smallMono,
          });
          emptyHint.alpha = 0.45;
          emptyHint.position.set(slot.x + 12, slot.y + slot.h / 2 - 6);
          this.labelLayer.addChild(emptyHint);
        }
      }
    }

    // 3. Floor-Standing Recycled Tower Servers (hw_tower_recycled)
    const floorTowers = state.hardware.filter(
      (u) => u.hardwareId === 'hw_tower_recycled',
    );
    const pendingTowers = state.pendingDeliveries.filter(
      (d) => d.hardwareId === 'hw_tower_recycled',
    );

    if (isCompact) {
      // Stack towers cleanly on industrial vertical shelves inside the left floor bay (always >= 84px wide)
      const towerW = Math.min(92, towerZone.w - 4);
      const towerH = floorTowers.length > 2 ? 96 : 114;
      const shelfGap = 12;
      for (let i = 0; i < floorTowers.length; i++) {
        const unit = floorTowers[i];
        const tx = towerZone.x + Math.round((towerZone.w - towerW) / 2);
        const ty = towerZone.floorY - towerH - i * (towerH + shelfGap);
        if (ty < rackRect.y - 10) break;

        // Draw chunky bolted industrial shelf bracket underneath upper-tier towers
        if (i >= 1) {
          const shelf = new Graphics();
          shelf
            .roundRect(tx - 4, ty + towerH - 2, towerW + 8, 7, 2.5)
            .fill({ color: PALETTE.chassisLight })
            .stroke({ color: PALETTE.outline, width: 2 });
          shelf
            .poly([tx + 2, ty + towerH + 5, tx + 14, ty + towerH + 5, tx + 2, ty + towerH + 14])
            .fill({ color: PALETTE.chassisMid })
            .stroke({ color: PALETTE.outline, width: 1.6 });
          shelf
            .poly([
              tx + towerW - 2,
              ty + towerH + 5,
              tx + towerW - 14,
              ty + towerH + 5,
              tx + towerW - 2,
              ty + towerH + 14,
            ])
            .fill({ color: PALETTE.chassisMid })
            .stroke({ color: PALETTE.outline, width: 1.6 });
          this.hardwareLayer.addChild(shelf);
        }

        const hasIncident = incidentHardwareIds.has(unit.id);
        const anchorX = tx + towerW / 2;
        const handle = buildTowerServerSprite({
          unit,
          x: tx,
          y: ty,
          w: towerW,
          h: towerH,
          isSelected: unit.id === this.selectedHardwareId,
          hasIncident,
          styles: this.spriteStyles,
          onSelect: () => handleMachineTap(unit, anchorX, hasIncident),
        });
        this.hardwareLayer.addChild(handle.container);
        this.machineHandles.push(handle);
        this.machineAnchorById.set(unit.id, anchorX);
        if (unit.status !== 'OFFLINE_MANUAL') {
          this.serverTargets.push(handle.center);
        }
      }

      if (pendingTowers.length > 0) {
        const crateW = Math.min(92, towerZone.w - 4);
        const crateH = 44;
        const cy =
          towerZone.floorY -
          crateH -
          floorTowers.length * ((floorTowers.length > 2 ? 96 : 114) + 12);
        if (cy >= rackRect.y) {
          const crate = buildDeliveryCrateSprite({
            delivery: pendingTowers[0],
            x: towerZone.x + Math.round((towerZone.w - crateW) / 2),
            y: cy,
            w: crateW,
            h: crateH,
            styles: this.spriteStyles,
          });
          this.hardwareLayer.addChild(crate.container);
          this.machineHandles.push(crate);
        }
      }
    } else {
      // Desktop wide: floor towers stand proudly side-by-side on the datacenter floor!
      const totalItems = floorTowers.length + Math.min(1, pendingTowers.length);
      const gap = 12;
      const maxTowerW = 92;
      const towerW =
        totalItems > 0
          ? Math.max(
              62,
              Math.min(
                maxTowerW,
                Math.floor((towerZone.w - gap * (totalItems - 1)) / totalItems),
              ),
            )
          : maxTowerW;
      const towerH = 126;
      const totalSpan =
        totalItems * towerW + Math.max(0, totalItems - 1) * gap;
      const startX =
        towerZone.x + Math.max(0, Math.round((towerZone.w - totalSpan) / 2));

      for (let i = 0; i < floorTowers.length; i++) {
        const unit = floorTowers[i];
        const tx = startX + i * (towerW + gap);
        const ty = towerZone.floorY - towerH;
        const hasIncident = incidentHardwareIds.has(unit.id);
        const anchorX = tx + towerW / 2;
        const handle = buildTowerServerSprite({
          unit,
          x: tx,
          y: ty,
          w: towerW,
          h: towerH,
          isSelected: unit.id === this.selectedHardwareId,
          hasIncident,
          styles: this.spriteStyles,
          onSelect: () => handleMachineTap(unit, anchorX, hasIncident),
        });
        this.hardwareLayer.addChild(handle.container);
        this.machineHandles.push(handle);
        this.machineAnchorById.set(unit.id, anchorX);
        if (unit.status !== 'OFFLINE_MANUAL') {
          this.serverTargets.push(handle.center);
        }
      }

      if (pendingTowers.length > 0) {
        const tx = startX + floorTowers.length * (towerW + gap);
        const crate = buildDeliveryCrateSprite({
          delivery: pendingTowers[0],
          x: tx,
          y: towerZone.floorY - 56,
          w: towerW,
          h: 56,
          styles: this.spriteStyles,
        });
        this.hardwareLayer.addChild(crate.container);
        this.machineHandles.push(crate);
      }
    }

    // 4. Rack-Mounted Hardware inside the 12U Cabinet (Switches -> Rack 1U/2U -> UPS -> Delivery Crates)
    const rackHardware = state.hardware
      .filter(
        (u) => u.category !== 'cooling' && u.hardwareId !== 'hw_tower_recycled',
      )
      .slice()
      .sort((a, b) => {
        const rank = (cat: HardwareInstance['category']): number => {
          if (cat === 'network') return 0;
          if (cat === 'compute') return 1;
          return 2;
        };
        return rank(a.category) - rank(b.category);
      });

    const railW = isCompact ? 14 : 20;
    const innerX = rackRect.x + railW + 6;
    const innerY = rackRect.y + 30;
    const innerW = rackRect.w - (railW + 6) * 2;
    const innerH = rackRect.h - 42;
    const slotGap = 6;

    // Rack title header
    const rackHeader = new Text({
      text: `RACK 12U`,
      style: this.spriteStyles.smallMono,
    });
    rackHeader.position.set(rackRect.x + railW + 4, rackRect.y + 7);
    this.labelLayer.addChild(rackHeader);

    this.switchTarget = { x: innerX + 18, y: innerY + 24 };
    let cursorY = innerY;

    // Fit dynamically while keeping every slot >= 44px touch target
    const totalRackUnitsCount = Math.max(1, rackHardware.length);
    const maxSlotBudget = Math.floor(
      (innerH - slotGap * Math.max(0, totalRackUnitsCount - 1)) /
        totalRackUnitsCount,
    );

    for (const unit of rackHardware) {
      const itemDef = HARDWARE_BY_ID[unit.hardwareId];
      const desiredH =
        unit.category === 'network'
          ? 46
          : unit.category === 'power'
            ? 50
            : itemDef.rackUnits >= 2
              ? 60
              : 48;
      const remaining = innerY + innerH - cursorY;
      if (remaining < 42) break;
      const slotH = Math.max(
        44,
        Math.min(desiredH, Math.min(remaining, Math.max(44, maxSlotBudget))),
      );

      const hasIncident = incidentHardwareIds.has(unit.id);
      const isSelected = unit.id === this.selectedHardwareId;
      const anchorX = innerX + innerW / 2;

      let handle: AnimatedMachineHandle;
      if (unit.category === 'network') {
        const netMax =
          itemDef.specs.kind === 'network' ? itemDef.specs.maxRps : 120;
        handle = buildSwitchSprite({
          unit,
          x: innerX,
          y: cursorY,
          w: innerW,
          h: slotH,
          routedRps: state.traffic.routedRps,
          maxRps: netMax,
          isSelected,
          hasIncident,
          styles: this.spriteStyles,
          onSelect: () => handleMachineTap(unit, anchorX, hasIncident),
        });
        this.switchTarget = { x: innerX + 12, y: cursorY + slotH / 2 };
      } else if (unit.category === 'power') {
        handle = buildUpsSprite({
          unit,
          x: innerX,
          y: cursorY,
          w: innerW,
          h: slotH,
          isSelected,
          styles: this.spriteStyles,
          onSelect: () => handleMachineTap(unit, anchorX, hasIncident),
        });
      } else {
        handle = buildRackServerSprite({
          unit,
          x: innerX,
          y: cursorY,
          w: innerW,
          h: slotH,
          isSelected,
          hasIncident,
          styles: this.spriteStyles,
          onSelect: () => handleMachineTap(unit, anchorX, hasIncident),
        });
        if (unit.status !== 'OFFLINE_MANUAL') {
          this.serverTargets.push(handle.center);
        }
      }

      this.hardwareLayer.addChild(handle.container);
      this.machineHandles.push(handle);
      this.machineAnchorById.set(unit.id, anchorX);
      cursorY += slotH + slotGap;
    }

    // Pending rack deliveries as chunky wooden/industrial shipping crates
    const pendingRackDeliveries = state.pendingDeliveries.filter(
      (d) =>
        d.hardwareId !== 'hw_cooling_ac_basic' &&
        d.hardwareId !== 'hw_tower_recycled',
    );
    for (const delivery of pendingRackDeliveries) {
      const remaining = innerY + innerH - cursorY;
      if (remaining < 42) break;
      const crateH = Math.min(46, remaining);
      const crate = buildDeliveryCrateSprite({
        delivery,
        x: innerX,
        y: cursorY,
        w: innerW,
        h: crateH,
        styles: this.spriteStyles,
      });
      this.hardwareLayer.addChild(crate.container);
      this.machineHandles.push(crate);
      cursorY += crateH + slotGap;
    }

    // 5. Build patrol waypoints across all physical zones so the DevOps character patrols the entire room!
    const rawWaypoints = new Set<number>();
    rawWaypoints.add(Math.round(firewallRect.x + firewallRect.w * 0.5));
    for (const handle of this.machineHandles) {
      if (handle.kind !== 'crate') {
        rawWaypoints.add(Math.round(handle.anchorX));
      }
    }
    rawWaypoints.add(Math.round(rackRect.x + rackRect.w * 0.35));
    rawWaypoints.add(Math.round(rackRect.x + rackRect.w * 0.72));
    this.patrolWaypoints = Array.from(rawWaypoints).sort((a, b) => a - b);

    // 6. Thick Jetpack Joyride cables with dark outlines: Firewall -> Switch -> Servers
    const cableColor =
      state.traffic.networkDroppedRps > 0.1
        ? PALETTE.danger
        : state.traffic.rateLimitRemainingTicks > 0
          ? PALETTE.power
          : PALETTE.networkBright;

    const midX = Math.round((this.firewallTarget.x + this.switchTarget.x) / 2);
    this.drawChunkyCable(
      this.firewallTarget.x,
      this.firewallTarget.y,
      midX,
      this.switchTarget.y,
      this.switchTarget.x,
      this.switchTarget.y,
      cableColor,
      3.2,
    );

    for (const target of this.serverTargets) {
      const isLeftOfSwitch = target.x < this.switchTarget.x;
      const bendX = isLeftOfSwitch
        ? Math.round(target.x + 16)
        : Math.round(this.switchTarget.x - 10);
      this.drawChunkyCable(
        this.switchTarget.x,
        this.switchTarget.y,
        bendX,
        target.y,
        target.x,
        target.y,
        PALETTE.compute,
        2.0,
      );
    }
  }

  private drawChunkyCable(
    x0: number,
    y0: number,
    cx: number,
    cy: number,
    x1: number,
    y1: number,
    color: number,
    coreWidth: number,
  ): void {
    // Dark outline pass
    this.cableLayer
      .moveTo(x0, y0)
      .quadraticCurveTo(cx, cy, x1, y1)
      .stroke({ color: PALETTE.outline, width: coreWidth + 2.6, alpha: 0.75 });
    // Glowing inner core pass
    this.cableLayer
      .moveTo(x0, y0)
      .quadraticCurveTo(cx, cy, x1, y1)
      .stroke({ color, width: coreWidth, alpha: 0.75 });
  }

  private positionHeatWaves(): void {
    const { roomLeft, roomRight, floorY } = this.layout;
    const span = roomRight - roomLeft - 60;
    for (let i = 0; i < this.heatWaves.length; i++) {
      const wave = this.heatWaves[i];
      wave.x = roomLeft + 30 + ((i + 0.5) / this.heatWaves.length) * span;
      wave.y = floorY - 30 - (i % 2) * 50;
    }
  }

  private resolveActiveTaskTarget(): {
    readonly targetX: number | null;
    readonly tool: EngineerTool | null;
  } {
    const state = this.state;
    const task = state?.engineer.activeTask;
    if (!state || !task) {
      return { targetX: null, tool: null };
    }

    if (task.kind === 'micro_break') {
      return { targetX: this.layout.coffeeX, tool: 'coffee' };
    }

    if (task.kind === 'enable_rate_limit') {
      return {
        targetX: this.layout.firewallRect.x + this.layout.firewallRect.w / 2,
        tool: 'laptop',
      };
    }

    const mappedX =
      task.targetHardwareId !== null
        ? (this.machineAnchorById.get(task.targetHardwareId) ?? null)
        : null;

    if (task.kind === 'clean_logs' || task.kind === 'reboot_server') {
      return {
        targetX: mappedX ?? this.layout.rackRect.x + this.layout.rackRect.w / 2,
        tool: 'laptop',
      };
    }

    if (task.kind === 'install_hardware') {
      return {
        targetX: mappedX ?? this.layout.rackRect.x + this.layout.rackRect.w / 2,
        tool: 'wrench',
      };
    }

    // resolve_incident: check incident type for best location & tool
    const targetInc =
      task.targetIncidentId !== null
        ? state.activeIncidents.find((inc) => inc.id === task.targetIncidentId)
        : null;
    if (targetInc?.incidentId === 'inc_traffic_spike') {
      return {
        targetX: this.layout.firewallRect.x + this.layout.firewallRect.w / 2,
        tool: 'laptop',
      };
    }
    if (targetInc?.incidentId === 'inc_overheating') {
      const acSlot = this.layout.acSlots[0];
      return {
        targetX: acSlot.x + acSlot.w / 2,
        tool: 'wrench',
      };
    }
    if (targetInc?.incidentId === 'inc_disk_full_logs') {
      return {
        targetX: mappedX ?? this.layout.rackRect.x + this.layout.rackRect.w / 2,
        tool: 'laptop',
      };
    }

    return {
      targetX: mappedX ?? this.layout.rackRect.x + this.layout.rackRect.w / 2,
      tool: 'wrench',
    };
  }

  /**
   * 60 FPS animation loop — strictly ZERO new Graphics/Text/Texture allocations!
   */
  private readonly handleTick = (): void => {
    if (this.destroyed || !this.state) return;

    const dt = Math.min(0.05, this.app.ticker.deltaMS / 1000);
    const isPaused = this.state.speed === 0 || this.state.status !== 'running';
    const animDt = isPaused ? dt * 0.2 : dt;
    this.animClock += animDt;
    this.acEmitClock += animDt;
    this.smokeEmitClock += animDt;

    const speedFactor = isPaused ? 0.15 : 0.75 + this.state.speed * 0.3;

    // 1. Animate every physical machine uniquely!
    const hasTrafficSpike = this.state.activeIncidents.some(
      (inc) => inc.incidentId === 'inc_traffic_spike',
    );
    const rateLimitActive = this.state.traffic.rateLimitRemainingTicks > 0;
    const emergencyVentActive = this.state.room.emergencyVentRemainingTicks > 0;

    for (let mIdx = 0; mIdx < this.machineHandles.length; mIdx++) {
      const m = this.machineHandles[mIdx];

      // Spinning tower fan blades (speed scales with CPU load!)
      if (m.fanRotor) {
        if (m.isOperational) {
          const fanSpeed = 5.5 + m.loadRatio * 10;
          m.fanRotor.rotation = this.animClock * fanSpeed;
        } else if (m.incidentKind === 'hung') {
          m.fanRotor.rotation = Math.sin(this.animClock * 18) * 0.08;
        }
      }

      // Wall Split A/C oscillating louver flap & chilled air wisps
      if (m.louver) {
        if (m.isOperational) {
          const swing = Math.sin(this.animClock * (emergencyVentActive ? 6.5 : 2.8));
          m.louver.scale.y = 0.75 + (swing + 1) * 0.35;
          if (this.acEmitClock >= (emergencyVentActive ? 0.14 : 0.28) && m.fxOrigin) {
            this.spawnFxParticle({
              x: m.fxOrigin.x + (this.nextPseudoRand() - 0.5) * 44,
              y: m.fxOrigin.y + 2,
              vx: (this.nextPseudoRand() - 0.5) * 20,
              vy: 42 + this.nextPseudoRand() * 24,
              tint: PALETTE.coolingCold,
              maxLife: 0.75,
              startScale: 0.7,
              endScale: 0.2,
            });
          }
        } else {
          m.louver.scale.y = 0.4;
        }
      }

      // Edge Firewall sweeping scanner bar & protective energy shield
      if (m.scanBar && m.scanBounds) {
        const span = m.scanBounds.maxX - m.scanBounds.minX;
        const sweep = (Math.sin(this.animClock * (hasTrafficSpike ? 7.5 : 3.2)) + 1) / 2;
        m.scanBar.x = m.scanBounds.minX + sweep * span;
      }
      if (m.shieldArc) {
        const baseAlpha = rateLimitActive ? 0.85 : hasTrafficSpike ? 0.65 : 0.32;
        m.shieldArc.alpha =
          baseAlpha + Math.sin(this.animClock * (rateLimitActive ? 10 : 4)) * 0.18;
      }

      // Load bars / UPS battery pulse
      if (m.pulseBar && m.isOperational) {
        m.pulseBar.alpha =
          0.78 + Math.sin(this.animClock * 4.5 + mIdx) * 0.22;
      }

      // Staggered blinking LEDs (RAID drives, switch RJ45 ports, server status LEDs)
      if (m.blinkLeds && m.isOperational) {
        const rate = 5 + m.loadRatio * 10;
        for (let l = 0; l < m.blinkLeds.length; l++) {
          const wave = Math.sin(this.animClock * rate + l * 1.7 + mIdx);
          m.blinkLeds[l].alpha = wave > -0.25 ? 1 : 0.32;
        }
      }

      // Incident alert badges bobbing / pulsing
      if (m.alertBadge) {
        const pulse = 1 + Math.sin(this.animClock * 7 + mIdx) * 0.14;
        m.alertBadge.scale.set(pulse);
      }

      // Unplugged dangling RJ45 cable swinging pendulum
      if (m.danglingCable) {
        m.danglingCable.rotation = Math.sin(this.animClock * 4.2 + mIdx) * 0.26;
      }

      // PSU burnout dark smoke & electric sparks from broken servers!
      if (
        m.incidentKind === 'psu_burnout' &&
        m.fxOrigin &&
        this.smokeEmitClock >= 0.22
      ) {
        const isSpark = this.nextPseudoRand() < 0.35;
        this.spawnFxParticle({
          x: m.fxOrigin.x + (this.nextPseudoRand() - 0.5) * 14,
          y: m.fxOrigin.y,
          vx: (this.nextPseudoRand() - 0.5) * (isSpark ? 55 : 16),
          vy: isSpark ? -52 - this.nextPseudoRand() * 25 : -26 - this.nextPseudoRand() * 14,
          tint: isSpark ? PALETTE.gold : 0x334155,
          maxLife: isSpark ? 0.32 : 0.95,
          startScale: isSpark ? 0.55 : 0.75,
          endScale: isSpark ? 0.1 : 1.45,
        });
      }
    }

    if (this.acEmitClock >= (emergencyVentActive ? 0.14 : 0.28)) {
      this.acEmitClock = 0;
    }
    if (this.smokeEmitClock >= 0.22) {
      this.smokeEmitClock = 0;
    }

    // 2. Pooled Traffic Packets (Firewall -> Switch -> Servers, colored via .tint)
    const { incomingRps, droppedRps } = this.state.traffic;
    const activePackets = Math.min(
      MAX_TRAFFIC_PARTICLES,
      Math.max(4, Math.round(incomingRps / 5)),
    );
    const dropRatio = incomingRps > 0 ? droppedRps / incomingRps : 0;
    const origin = this.firewallTarget;
    const mid = this.switchTarget;
    const targets = this.serverTargets;

    for (let i = 0; i < this.trafficParticles.length; i++) {
      const p = this.trafficParticles[i];
      if (i >= activePackets) {
        p.graphic.visible = false;
        continue;
      }

      p.graphic.visible = true;
      p.progress =
        (p.progress + dt * p.speed * speedFactor * (hasTrafficSpike ? 1.45 : 1)) %
        1;

      const isError =
        dropRatio > 0.05 &&
        i % Math.max(2, Math.round(1 / Math.max(0.05, dropRatio))) === 0;
      p.graphic.tint = isError
        ? PALETTE.danger
        : hasTrafficSpike
          ? PALETTE.gold
          : PALETTE.compute;

      if (p.progress < 0.42 || targets.length === 0) {
        const seg = Math.min(1, p.progress / 0.42);
        const cx = (origin.x + mid.x) / 2;
        const cy = mid.y;
        const inv = 1 - seg;
        const px = inv * inv * origin.x + 2 * inv * seg * cx + seg * seg * mid.x;
        const py = inv * inv * origin.y + 2 * inv * seg * cy + seg * seg * mid.y;
        p.graphic.position.set(px, py);
      } else {
        const target = targets[p.routeIndex % targets.length];
        const seg = (p.progress - 0.42) / 0.58;
        const bounce = isError ? Math.sin(seg * Math.PI) * -24 : 0;
        p.graphic.position.set(
          mid.x + (target.x - mid.x) * seg,
          mid.y + (target.y - mid.y) * seg + bounce,
        );
      }
    }

    // 3. Advance Pooled FX Particles
    for (let i = 0; i < this.fxParticles.length; i++) {
      const p = this.fxParticles[i];
      if (!p.active) continue;
      p.life += animDt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.graphic.visible = false;
        continue;
      }
      const t = p.life / p.maxLife;
      p.x += p.vx * animDt;
      p.y += p.vy * animDt;
      p.graphic.position.set(p.x, p.y);
      const sc = p.startScale + (p.endScale - p.startScale) * t;
      p.graphic.scale.set(sc);
      p.graphic.alpha = (1 - t) * 0.85;
    }

    // 4. Thermal shimmer waves & breathing ambient overlay when hot (>= 36°C)
    const isHot = this.state.room.temperatureC >= 36;
    if (isHot) {
      this.thermalOverlay.alpha = 0.72 + Math.sin(this.animClock * 4.5) * 0.28;
      for (let i = 0; i < this.heatWaves.length; i++) {
        const wave = this.heatWaves[i];
        wave.visible = true;
        const rise = (this.animClock * 26 + i * 24) % 70;
        wave.y = this.layout.floorY - 24 - rise;
        wave.alpha = Math.sin((rise / 70) * Math.PI) * 0.65;
      }
    } else {
      this.thermalOverlay.alpha = 1;
      for (let i = 0; i < this.heatWaves.length; i++) {
        this.heatWaves[i].visible = false;
      }
    }

    // 5. Update Chunky DevOps Engineer (patrol / sprint / repair / burnout / coffee)
    const taskTarget = this.resolveActiveTaskTarget();
    this.engineerSprite.update({
      dt,
      minX: this.layout.roomLeft + 26,
      maxX: this.layout.roomRight - 26,
      floorY: this.layout.walkwayY,
      engineer: this.state.engineer,
      taskTargetX: taskTarget.targetX,
      taskTool: taskTarget.tool,
      patrolWaypoints: this.patrolWaypoints,
      isPaused,
      onEmitFx: this.emitEngineerFx,
    });
  };

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.app.ticker.remove(this.handleTick);
    this.root.destroy({ children: true });
  }
}
